#!/usr/bin/env python3
"""Data files of the Inundation Viewer (massmarsh/tool-inundation.js) for one marsh complex (default: 3, the Great
Marsh, Massachusetts). William Speiser, 2026-12-06.

For every sensor it writes into data/inundation-viewer/:
  levels_<sensor>.json   one row per satellite pass that has data in the complex: day (days since 1984-01-01), platform,
                         UTC time of the pass, and the water level at that moment (tide prediction, and prediction plus
                         the measured Boston departure from its own prediction); for Landsat and Sentinel-2 also whether
                         the pass is usable (see "Pass check" below)
  grid_<sensor>.json     the cell grid of the sensor's pixel-series cube: pixel size, where the cells sit on the ground,
                         and a bitmap of the cells the cube holds for the complex (the tool draws and accepts only those)
  cells_<sensor>.json    one entry per cell of that bitmap (same order): 2021 lidar ground elevation, share of the cell
                         covered by a mapped pool, channel or ditch, distance along the water from the tide station and
                         the tidal delay estimated for the cell (written when the rasters below exist)
plus complex_<id>.geojson, the outline of the complex cut out of data/pool-viewer/ma_complexes.geojson, and index.json,
the list of sensors that have data (read first by the page).

Tidal delay: the marsh feels the tide later than the station at the mouth of the Sound: 10 to 30 minutes near the mouth,
60 to 80 minutes from about 8 km of water on. levels_<sensor>.json therefore carries the level of every pass at eleven
delays (0 to 150 minutes before the pass, the page interpolates), and cells_<sensor>.json the delay of each cell. Since
2026-12-07 that delay is the one found from the pixels' own readings, satellite by satellite (the delay that leaves the
least scatter, averaged over a 250 m box; no lidar; TidePixelExplorer/inundation_methods/RESULTS.md section 13). Before,
it was a straight line in distance fitted with lidar, which ran too long beyond 12 km.

Pass check (Landsat and Sentinel-2, since 2026-12-07): ground 1.9 to 3.0 m high with no mapped pool, channel or ditch is
never reached by the tide. For every pass the script takes the median over that ground of (MNDWI - the cell's own
May-October median). A pass is usable when at least 10 % of that ground is clear and the median lies within 0.10 of
what that ground usually reads in that calendar month (the lower quartile of the month over the years). The rest is
snow, ice, haze or cloud the masks let through; the page leaves those passes out of the plot and the fits unless asked.
levels_<sensor>.json gets two more columns: usable (1 / 0) and ref_dep_milli (that median minus the month's usual
value, x 1000; empty when too little reference ground was clear).
Since 2026-12-10 an MNDWI outside -1 to 1 (one of its two bands reads negative; 0.18 % of the Landsat readings, none
of Sentinel-2's) is read as -1 or +1 here, in the statewide run and in the page (William: such values are errors;
"Read as ±1").

Sensors
  landsat     the live Landsat cube (30 m, pixel_cube/ on the MassMarsh servers)
  sentinel2   the live Sentinel-2 cube (20 m, pixel_cube_s2/)
  sentinel1   the radar cube of this tool (10 m, pixel_cube_s1/; built by scripts/build_inundation_viewer_s1_cube.py). Not in
              the default list: ask for it with --sensors sentinel1 ONCE THE CUBE IS ON THE SERVERS, because listing a
              sensor in index.json switches it on in the page. Its tables are made from the local copy of the cube and
              the pass table next to it; nothing is downloaded. --s1-base writes another address for the cube into
              grid_sentinel1.json, for trying the page against a local copy.
The Landsat and Sentinel-2 cubes hold scene DATES only. The time of each pass is read from the tiles the cubes were built from (MassMarsh NAS,
<tile>.zarr: time, platform, scene_id per scene) and kept in <work>/scene_times_<sensor>.csv, so a later run works
without the NAS for scenes already seen.

Water level at each pass:
  h_pred  Plum Island Sound tide prediction (NOAA 8441241), cubic spline through the hourly values (a straight line
          between hours reads high water about 3 cm low), at its full size, with its mean sea level set to Boston's
          (-0.092 m NAVD88, NOAA datums 1983-2001): level = -0.092 + (predicted tide - the prediction's mean sea level)
  h_obs   h_pred plus the Boston (NOAA 8443970) observed-minus-predicted level at that moment; empty where Boston has a
          gap of more than three hours
  Until 2026-12-07 the levels came straight from the December recipe (great_marsh_dem_landsat.landsat_levels), which
  maps the prediction to NAVD88 through the datums of Riverside, 30 km up the Merrimack (mean sea level 0.427 m, mean
  high water 1.360 m). Riverside's tide is much smaller than the Sound's, so that recipe squeezed the tide by 29 %
  about 1.36 m: against the Boston gauge it rose 0.66 m per metre. The spline and the Boston departure are still taken
  from that recipe; only the squeeze is undone here (TidePixelExplorer/inundation_methods/RESULTS.md, section 15).
  No station in the Sound is tied to NAVD88, so the tie to Boston's mean sea level is good to a few centimetres only.

Steps: (1) download the cube blocks that touch the complex into <work>/cube_cache (8 threads, skipped when present and the
cube has not been rebuilt), (2) read every block header for the passes and the cells, (3) times, (4) levels, (5) write.
Run with the Chapter3 environment:  python -u scripts/build_inundation_viewer_data.py [--sensors landsat,sentinel2] [--refresh]
After a rerun of the statewide run (ma_marshes/ma_run.py) add --delay-rasters: the delay rasters of Landsat and Sentinel-2
are then written again from its results first, so that cells a cube gained since have a delay (delay_raster).
"""
import argparse
import base64
import datetime
import json
import os
import struct
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
from pyproj import Transformer
from rasterio import features
from rasterio.transform import Affine
from shapely import make_valid
from shapely.geometry import box, shape
from shapely.ops import transform as shp_transform
from shapely.prepared import prep

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, 'data', 'inundation-viewer')
WORK = '/home/williamcoast/Desktop/Projects/TidePixelExplorer'
COMPLEXES = os.path.join(REPO, 'data', 'pool-viewer', 'ma_complexes.geojson')
HOSTS = ['https://marsh01.ecs.umass.edu/share/massmarsh_rs/', 'https://marsh02.ecs.umass.edu:8443/share/massmarsh_rs/']
NAS = '/mnt/marshdata/projects/massmarsh_rs/data/satellite'
SET_CAL = '/home/williamcoast/Desktop/Projects/UMass_SaltMarsh/Data/Accretion_Correlations/set_calibration'
TILE_M = 30000.0
EPOCH = np.datetime64('1984-01-01')
EPOCH_UNIX = 441763200            # 1984-01-01T00:00:00Z in Unix seconds
N_FETCH = 8                       # download threads: I/O bound and gentle on the web server (20-thread cap in ~/CLAUDE.md)
MSL = -0.092                      # NAVD88 m: Boston's mean sea level (NOAA 8443970, datums 1983-2001), taken for Plum Island Sound
MHW = round(MSL + 1.340, 3)       # NOAA: mean high water of 8441241 lies 1.340 m above its mean sea level -> 1.248 m NAVD88
DEC_MSL, DEC_MHW = 0.427, 1.360   # Riverside's datums, through which the December recipe maps the prediction (see the docstring)
TIDE_STATION = 8441241
LEVEL_NOTE = ('predicted tide of NOAA 8441241 at full size, its mean sea level set to Boston\'s (-0.092 m NAVD88), plus for h_obs the Boston observed-minus-predicted level; '
              'until 2026-12-07 the tide was squeezed by 29 % about 1.36 m (mapped through the datums of Riverside on the Merrimack)')
LAGS_MIN = list(range(0, 151, 15))   # delays at which the level of every pass is stored (minutes before the pass)
S1_LAGS_MIN = [-30, -15] + LAGS_MIN  # the radar's own delay can be negative (the level AFTER the pass), so two later levels are stored too
S1_LAG_OFFSET = 60                   # radar delays are written as delay + 60 in the uint8 cell table (255 = none)
# 10 m rasters on the grid of the Sentinel-2 arrays (x0 342100, y1 4740160): December's lidar and feature share, and the
# distance raster of TidePixelExplorer/inundation_methods/point_lag.py
RASTERS = dict(elev=f'{SET_CAL}/great_marsh_dem/rasters/lidar_e2021_mean.tif', feature=f'{SET_CAL}/great_marsh_dem/rasters/frac_any.tif',
               dist=f'{WORK}/inundation_methods/dist_water_km.tif')
# the delay of every cell, per satellite, each found from that satellite's own readings: Landsat on its true 30 m footprints
# and Sentinel-2 on the 10 m grid (inundation_methods/delay_method_test.py), the radar on the 10 m grid (s1_point_lag.py)
# Landsat and Sentinel-2: since 2026-12-07 (evening) the delay of the statewide run (ma_marshes/ma_run.py): how long the tide takes to reach a
# stretch of marsh, from the pixels that flood often, both satellites together, pooled over 1 km. Before: lag_minutes_own_<sensor>.tif (the
# pixels of a 250 m box, each satellite alone), which ran to 60 - 100 minutes where pixels are seldom flooded (RESULTS.md section 19).
LAG_RASTERS = dict(landsat=f'{WORK}/inundation_methods/lag_minutes_joint_landsat.tif', sentinel2=f'{WORK}/inundation_methods/lag_minutes_joint_sentinel2.tif',
                   sentinel1=f'{WORK}/inundation_methods/lag_minutes_s1.tif')
REF_Z = (1.9, 3.0)                # m NAVD88: ground the tide never reaches (above every level a pass has seen)
REF_MIN, REF_SHARE = 50, 0.10     # clear reference cells a pass needs: at least 50 and at least 10 % of them
REF_TOL = 0.10                    # MNDWI: the reference ground may sit this far from its usual value of the month

# Where a cube cell's value really comes from on the ground, as an offset (east, north) in metres of the true pixel
# footprint from the cell of the cube lattice.
#   Sentinel-2: none, the 20 m lattice is the native one.
#   Landsat: the cube lattice has cell edges at multiples of 30 m while real Landsat pixels are centred on multiples of
#     30 m. scripts/check_inundation_viewer_landsat_footprint.py compared the cube with Earth Engine (2026-12-06, 12 scenes,
#     1984 to 2026, every source stack): a cell holds exactly the pixel lying 15 m east and 15 m south of it, except
#     for scenes of path 011 row 031, which hold the pixel 15 m east and 15 m NORTH (one pixel further north). Those are
#     the second listing of a pass inside a block, or passes that only have a row 031 scene (column north_pixel); the
#     tool leaves both out so that every point of a cell refers to the same piece of ground.
# dedupe: what the tool does when a block lists one pass twice (two scene rows of one orbit).
SENSORS = {
    'landsat': dict(label='Landsat', cube='pixel_cube/', res=30.0, nas='landsat/tiles', footprint_offset=[15.0, -15.0], dedupe='first_listing'),
    'sentinel2': dict(label='Sentinel-2', cube='pixel_cube_s2/', res=20.0, nas='sentinel2/tiles', footprint_offset=[0.0, 0.0], dedupe='first_valid'),
    # radar: cells of the 10 m grid of the Sentinel-2 arrays, each holding the nearest Sentinel-1 GRD pixel (no offset)
    'sentinel1': dict(label='Sentinel-1', cube='pixel_cube_s1/', res=10.0, footprint_offset=[0.0, 0.0], dedupe='first_valid'),
}
S1_GRID_NPZ = f'{SET_CAL}/great_marsh_dem/cache/grid.npz'      # rows / cols of the complex cells on the 10 m grid (x0, y1, shape)


def log(msg):
    print(f'{datetime.datetime.now():%H:%M:%S} {msg}', flush=True)


# ------------------------------------------------------------------ complex outline ------------------------------------------------------------------
def complex_feature(cid):
    fc = json.load(open(COMPLEXES))
    f = [x for x in fc['features'] if x['properties'].get('id') == cid]
    if len(f) != 1:
        sys.exit(f'complex {cid}: {len(f)} features in {COMPLEXES}')
    return f[0]


def complex_utm(feature):
    tr = Transformer.from_crs(4326, 32619, always_xy=True).transform
    return make_valid(shp_transform(tr, make_valid(shape(feature['geometry']))))


# ------------------------------------------------------------------- cube blocks -------------------------------------------------------------------
def get(url, timeout=60):
    err = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            err = e; time.sleep(1 + 2 * attempt)
    raise RuntimeError(f'{url}: {err}')


def get_from_hosts(path):
    """First MassMarsh web server that answers (marsh01, then its mirror marsh02)."""
    err = None
    for h in HOSTS:
        try:
            return get(h + path)
        except Exception as e:
            err = e
    raise err


def tile_origin(tile):
    xi, yi = int(tile.split('_x')[1].split('_')[0]), int(tile.split('_y')[1])
    return xi * TILE_M, (yi + 1) * TILE_M          # west edge, north edge


def fetch_blocks(sensor, geom, refresh):
    """Download the blocks of the live cube that touch the complex. Returns {tile: [(by, bx, path)]} and the cube index."""
    C = SENSORS[sensor]; res = C['res']; B = 8 * res
    cache = os.path.join(WORK, 'cube_cache', C['cube'].strip('/'))
    os.makedirs(cache, exist_ok=True)
    index = json.loads(get_from_hosts(C['cube'] + f'cube_index.json?t={int(time.time())}'))
    old = json.load(open(os.path.join(cache, 'cube_index.json'))) if os.path.exists(os.path.join(cache, 'cube_index.json')) else {}
    pg = prep(geom.buffer(res))                     # one pixel of slack: the true footprint can sit half a pixel off the lattice
    minx, miny, maxx, maxy = geom.bounds
    out = {}; todo = []
    for tile, T in index.items():
        if not T.get('blocks') or T.get('crs') != 'EPSG:32619':
            continue
        x0, y1 = tile_origin(tile)
        if x0 > maxx + B or x0 + TILE_M < minx - B or y1 < miny - B or y1 - TILE_M > maxy + B:
            continue
        rebuilt = old.get(tile, {}).get('built') != T.get('built')
        for by, bx in T['blocks']:
            bb = box(x0 + bx * B, y1 - (by + 1) * B, x0 + (bx + 1) * B, y1 - by * B)
            if not pg.intersects(bb):
                continue
            p = os.path.join(cache, tile, f'{by}_{bx}.bin')
            out.setdefault(tile, []).append((by, bx, p))
            if refresh or rebuilt or not os.path.exists(p):
                todo.append((tile, by, bx, p))
    for tile in out:
        os.makedirs(os.path.join(cache, tile), exist_ok=True)

    def one(job):
        tile, by, bx, p = job
        data = get_from_hosts(f"{C['cube']}{tile}/{by}_{bx}.bin")
        with open(p + '.tmp', 'wb') as fh:
            fh.write(data)
        os.replace(p + '.tmp', p)
        return len(data)
    if todo:
        t0 = time.time()
        with ThreadPoolExecutor(max_workers=N_FETCH) as ex:      # 8 threads, I/O bound
            nbytes = sum(ex.map(one, todo))
        log(f'{sensor}: downloaded {len(todo)} blocks, {nbytes / 1e6:.1f} MB, {time.time() - t0:.0f} s')
    json.dump({t: {k: v for k, v in index[t].items() if k != 'blocks'} for t in out}, open(os.path.join(cache, 'cube_index.json'), 'w'))
    log(f'{sensor}: {sum(len(v) for v in out.values())} blocks touch the complex in tiles {sorted(out)} (cache {cache})')
    return out, index


def fingerprint(entry):
    """One line that identifies a tile's build in a cube index: every text or number field plus the block count. The page
    computes the same line (massmarsh/tool-inundation.js, fingerprint) for the mirror server and uses the mirror only
    when the lines agree. Found necessary on 2026-12-06: marsh02 still served the Sentinel-2 cube from before the
    December scene screen (same 'built' stamp, twice the scenes)."""
    parts = []
    for k in sorted(entry):
        v = entry[k]
        if isinstance(v, bool) or isinstance(v, (list, dict)) or v is None:
            continue
        if isinstance(v, (int, float)):
            v = ('%.6f' % v).rstrip('0').rstrip('.')
        parts.append(f'{k}={v}')
    return ';'.join(parts) + f";blocks={len(entry.get('blocks', []))}"


def read_header(path):
    with open(path, 'rb') as fh:
        n = struct.unpack('<I', fh.read(4))[0]
        return json.loads(fh.read(n))


# --------------------------------------------------------------- passes and cells in the cube ---------------------------------------------------------------
def inventory(sensor, blocks, geom):
    """Passes (day, platform) with data in the complex, and the bitmap of cube cells that belong to the complex."""
    C = SENSORS[sensor]; res = C['res']
    minx, miny, maxx, maxy = geom.bounds
    e0 = np.floor(minx / res) * res - res; n1 = np.ceil(maxy / res) * res + res
    ncol = int(round((np.ceil(maxx / res) * res + res - e0) / res)); nrow = int(round((n1 - (np.floor(miny / res) * res - res)) / res))
    # same rule as the cube builder (rasterize, all_touched), restricted to this complex
    touched = features.rasterize([(geom, 1)], out_shape=(nrow, ncol), transform=Affine(res, 0, e0, 0, -res, n1), all_touched=True, dtype='uint8').astype(bool)
    in_cube = np.zeros((nrow, ncol), bool)
    passes = {}                                     # (day, plat) -> number of blocks holding it
    dup_blocks = 0; nblocks = 0
    for tile, lst in blocks.items():
        x0, y1 = tile_origin(tile)
        for by, bx, p in lst:
            h = read_header(p)
            px = np.asarray(h['pixels'], dtype=np.int64)
            i = np.round((x0 + px[:, 1] * res - e0) / res).astype(int); j = np.round((n1 - (y1 - px[:, 0] * res)) / res).astype(int)
            ok = (i >= 0) & (i < ncol) & (j >= 0) & (j < nrow)
            sel = ok.copy(); sel[ok] = touched[j[ok], i[ok]]
            if not sel.any():
                continue
            in_cube[j[sel], i[sel]] = True
            nblocks += 1
            keys = list(zip(h['days'], h['plat']))
            dup_blocks += len(keys) != len(set(keys))
            for k in set(keys):
                passes[k] = passes.get(k, 0) + 1
    log(f'{sensor}: {int(in_cube.sum())} cells of the complex in {nblocks} blocks ({int(touched.sum())} lattice cells touch the outline); '
        f'{len(passes)} passes; {dup_blocks} blocks list a pass twice (two scene rows of one orbit)')
    grid = dict(res=res, e0=float(e0), n1=float(n1), ncol=ncol, nrow=nrow, cells=int(in_cube.sum()),
                mask=base64.b64encode(np.packbits(in_cube, axis=None).tobytes()).decode())
    return passes, grid, nblocks, in_cube


# ---------------------------------------------------------------------- pass times ----------------------------------------------------------------------
def tile_scenes(sensor, tiles):
    """Scene table of the NAS tiles (time, platform, scene id), cached in <work>; the cache is used when the NAS is away."""
    C = SENSORS[sensor]
    cache = os.path.join(WORK, f'scene_times_{sensor}.csv')
    frames = []
    try:
        import xarray as xr
        for tile in tiles:
            ds = xr.open_zarr(os.path.join(NAS, C['nas'], f'{tile}.zarr'), consolidated=True, mask_and_scale=False)
            d = pd.DataFrame({'tile': tile, 'time': pd.to_datetime(ds.time.values), 'platform': ds.platform.values.astype(str),
                              'scene_id': ds.scene_id.values.astype(str)})
            if 'source' in ds:
                d['source'] = ds.source.values.astype(str)
            if 'orbit' in ds:
                d['orbit'] = ds.orbit.values.astype(int)
            frames.append(d); ds.close()
        df = pd.concat(frames, ignore_index=True)
        df['day'] = (df.time.values.astype('datetime64[D]') - EPOCH).astype(int)
        df['sec'] = (df.time - pd.Timestamp('1970-01-01')).dt.total_seconds()
        if sensor == 'landsat':
            df['plat'] = df.platform.str.replace('LANDSAT_', '').astype(int)
            df['path'] = df.scene_id.str.extract(r'_(\d{3})\d{3}_')[0].astype(int)
            df['row'] = df.scene_id.str.extract(r'_\d{3}(\d{3})_')[0].astype(int)
        else:
            df['plat'] = df.platform.str.replace('Sentinel-2', '').str.strip()
        if os.path.exists(cache):                   # keep scenes seen earlier that a tile no longer lists
            prev = pd.read_csv(cache)
            prev = prev[~prev.scene_id.isin(df.scene_id)]
            if len(prev):
                df = pd.concat([df, prev], ignore_index=True)
        df.to_csv(cache, index=False)
        log(f'{sensor}: {len(df)} scene rows read from the NAS tiles {tiles} -> {cache}')
    except Exception as e:
        if not os.path.exists(cache):
            sys.exit(f'{sensor}: the NAS tiles are not readable ({e}) and there is no cached scene table at {cache}')
        df = pd.read_csv(cache)
        log(f'{sensor}: NAS tiles not readable ({str(e)[:80]}); using the cached scene table {cache} ({len(df)} rows)')
    df['plat'] = df['plat'].astype(str)
    return df


def pass_table(sensor, passes, scenes):
    """One row per (day, platform) pass of the cube: time of the first scene row of that pass, plus path or orbit."""
    rows = []; missing = []
    g = {k: v for k, v in scenes.sort_values('sec').groupby(['day', 'plat'])}
    for (day, plat), nb in sorted(passes.items(), key=lambda kv: (kv[0][0], str(kv[0][1]))):
        v = g.get((int(day), str(plat)))
        if v is None:
            missing.append((day, plat)); continue
        r = dict(day=int(day), plat=plat, sec=float(v.sec.iloc[0]), blocks=nb, spread_s=float(v.sec.max() - v.sec.min()), scene_rows=len(v))
        if sensor == 'landsat':
            r['path'] = int(v.path.iloc[0]); r['paths'] = v.path.nunique()
            r['scene_rows_wrs'] = '+'.join(str(x) for x in sorted(set(v.row)))
            r['north_pixel'] = int(r['path'] == 11 and set(v.row) == {31})      # only a path 011 row 031 scene: the pixel one further north
        else:
            r['orbit'] = int(v.orbit.iloc[0]); r['orbits'] = v.orbit.nunique()
        rows.append(r)
    df = pd.DataFrame(rows)
    log(f'{sensor}: {len(df)} passes timed, {len(missing)} without a time {missing[:5]}; '
        f'largest time spread inside one pass {df.spread_s.max():.0f} s; passes spanning more than one path / orbit: '
        f'{int((df["paths" if sensor == "landsat" else "orbits"] > 1).sum())}')
    return df, missing


# ---------------------------------------------------------------------- water level ----------------------------------------------------------------------
_SCALE = {}


def water_levels(sec):
    """(h_pred, h_obs) in m NAVD88 at Unix times sec: the spline and the Boston departure of the December recipe, with
    the predicted tide at full size about Boston's mean sea level (see the docstring)."""
    for p in (os.path.dirname(SET_CAL), SET_CAL):
        if p not in sys.path:
            sys.path.insert(0, p)
    cwd = os.getcwd()
    import great_marsh_dem_landsat as L          # noqa: E402
    os.chdir(cwd)
    if 'k' not in _SCALE:                        # how much the December recipe squeezes the prediction: 0.933 m / (its mean high water - its mean sea level)
        sd = pd.read_csv(f'{SET_CAL}/features/inundation_threshold_station_datums_from_predictions.csv').set_index('station').loc[TIDE_STATION]
        _SCALE['k'] = (DEC_MHW - DEC_MSL) / float(sd.stn_mhw_pred - sd.stn_msl_pred)
    p, o = L.landsat_levels(np.asarray(sec, dtype=float))
    pn = MSL + (p - DEC_MSL) / _SCALE['k']
    return pn, pn + (o - p)


def delay_raster(sensor, cid):
    """Write LAG_RASTERS[sensor] (Landsat, Sentinel-2) again from the statewide run: the delay ma_marshes/ma_run.py found for
    every cell of the complex (results/<sensor>/c<id>.npz), laid on the true footprints of the cells of
    data/<sensor>/c<id>.npz. Needed after every statewide rerun and before the tables are built (--delay-rasters): a cell
    the cube gained since has no value in the old raster. A raster that would not change is left alone; one that changes
    is first copied to inundation_methods/.backups/. (First done by hand on 2026-12-07 and again on 2026-12-08, when
    ground was added to the Sentinel-2 cube.)"""
    import shutil
    import rasterio
    from rasterio.transform import from_origin
    ma = os.path.join(WORK, 'ma_marshes'); path = LAG_RASTERS[sensor]
    d = np.load(f'{ma}/data/{sensor}/c{cid}.npz', allow_pickle=True); r = np.load(f'{ma}/results/{sensor}/c{cid}.npz')
    res = float(d['res']); dx, dy = d['footprint_offset']
    a = np.full((int(d['nrow']), int(d['ncol'])), np.nan, 'float32'); a[d['jj'], d['ii']] = r['delay']
    tr = from_origin(float(d['e0']) + float(dx), float(d['n1']) + float(dy), res, res)
    if os.path.exists(path):
        with rasterio.open(path) as ds:
            if ds.transform.almost_equals(tr) and ds.shape == a.shape and np.array_equal(ds.read(1), a, equal_nan=True):
                log(f'{sensor}: delay raster {path} already holds the delays of the statewide run ({int(np.isfinite(a).sum())} cells)')
                return
        bk = os.path.join(os.path.dirname(path), '.backups'); os.makedirs(bk, exist_ok=True)
        shutil.copy2(path, os.path.join(bk, f'{os.path.basename(path)[:-4]}_{datetime.datetime.now():%Y%m%d_%H%M%S}.tif'))
    with rasterio.open(path, 'w', driver='GTiff', height=a.shape[0], width=a.shape[1], count=1, dtype='float32', crs='EPSG:32619', transform=tr, nodata=np.nan, compress='deflate') as ds:
        ds.write(a, 1)
        ds.update_tags(note=f'tidal delay (minutes) of the cells of complex {cid} in the {sensor} cube: pixels that flood often, both satellites together, '
                            'Gaussian pooling of 1 km (ma_marshes/ma_run.py), written by scripts/build_inundation_viewer_data.py --delay-rasters')
    log(f'{sensor}: delay raster written from the statewide run: {path} ({int(np.isfinite(a).sum())} cells, '
        f'{np.nanpercentile(a, 5):.0f} / {np.nanmedian(a):.0f} / {np.nanpercentile(a, 95):.0f} min at the 5th / 50th / 95th percentile)')


def cell_table(sensor, grid_json, in_cube):
    """Per-cell ground elevation, feature share, distance along the water and tidal delay, averaged over the true
    footprint of every cell of the bitmap. The rasters (10 m, or 30 m for the Landsat delay) are split into 5 m cells
    first so that a footprint (edges on multiples of 5 m for Landsat) always covers whole cells; sums come from
    summed-area tables. Returns the table for the page and the averages themselves (for the pass check)."""
    import rasterio
    rasters = dict(RASTERS, lag=LAG_RASTERS[sensor]); radar = sensor == 'sentinel1'
    if not all(os.path.exists(p) for p in rasters.values()):
        log(f'{sensor}: no cell table (rasters missing: {[k for k, p in rasters.items() if not os.path.exists(p)]})')
        return None, None
    res = grid_json['res']; dx, dy = SENSORS[sensor]['footprint_offset']
    jj, ii = np.nonzero(in_cube)                                   # row-major: the order of the set bits of the bitmap
    out = {}
    for key, path in rasters.items():
        with rasterio.open(path) as ds:
            a = ds.read(1).astype('float64'); x0, y1 = ds.transform.c, ds.transform.f; k5 = int(round(ds.res[0] / 5))
        a5 = np.repeat(np.repeat(a, k5, 0), k5, 1); ok = np.isfinite(a5)
        S = np.zeros((a5.shape[0] + 1, a5.shape[1] + 1)); S[1:, 1:] = np.cumsum(np.cumsum(np.where(ok, a5, 0), 0), 1)
        C = np.zeros_like(S); C[1:, 1:] = np.cumsum(np.cumsum(ok, 0), 1)
        c0 = np.rint((grid_json['e0'] + ii * res + dx - x0) / 5).astype(int); c1 = c0 + int(round(res / 5))
        r0 = np.rint((y1 - (grid_json['n1'] - jj * res + dy)) / 5).astype(int); r1 = r0 + int(round(res / 5))
        inside = (c0 >= 0) & (r0 >= 0) & (c1 <= a5.shape[1]) & (r1 <= a5.shape[0])
        c0, c1, r0, r1 = (np.clip(v, 0, lim) for v, lim in ((c0, a5.shape[1]), (c1, a5.shape[1]), (r0, a5.shape[0]), (r1, a5.shape[0])))
        box = lambda T: T[r1, c1] - T[r0, c1] - T[r1, c0] + T[r0, c0]
        n = box(C); full = (res / 5) ** 2
        with np.errstate(divide='ignore', invalid='ignore'):
            out[key] = np.where(inside & (n >= 0.5 * full), box(S) / n, np.nan)
    elev = np.where(np.isfinite(out['elev']), np.clip(np.rint(out['elev'] * 100), -32000, 32000), -32768).astype('<i2')
    u8 = lambda v, k: np.where(np.isfinite(v), np.clip(np.rint(v * k), 0, 254), 255).astype(np.uint8)
    b64 = lambda v: base64.b64encode(v.tobytes()).decode()
    log(f'{sensor}: cell table for {len(ii)} cells; lidar on {int(np.isfinite(out["elev"]).sum())}; delay {np.nanpercentile(out["lag"], 5):.0f} / {np.nanmedian(out["lag"]):.0f} / '
        f'{np.nanpercentile(out["lag"], 95):.0f} min (5th / 50th / 95th percentile)')
    table = dict(sensor=SENSORS[sensor]['label'], cells=int(len(ii)), order='row-major over the set bits of the grid bitmap',
                 elev_cm_int16=b64(elev), feature_pct_uint8=b64(u8(out['feature'], 100)), dist_100m_uint8=b64(u8(out['dist'], 10)),
                 lag_min_uint8=b64(u8(out['lag'] + (S1_LAG_OFFSET if radar else 0), 1)),
                 none=dict(elev_cm_int16=-32768, uint8=255), sources=dict(elev='USGS 2021 lidar (1 m) averaged over the cell', feature='share covered by a mapped pool, channel or ditch',
                 dist='distance along open water, channels and ditches from NOAA 8441241',
                 lag='how long the tide takes to reach the cell: the delay that fits the readings of the often-flooded pixels within about 1 km best (pixels wet on 15 passes or more), '
                     'Landsat and Sentinel-2 together, usable passes of April to November; no lidar (ma_marshes/ma_run.py, 2026-12-07)'))
    if radar:
        table['lag_offset_min'] = S1_LAG_OFFSET              # the page subtracts it: delay = stored value - 60 (negative = the level after the pass)
        table['sources']['lag'] = ('the radar\'s own delay by distance along the water, from the fit of its own passes (inundation_methods/s1_point_lag.py, 2026-12-07): '
                                   '-15 min near the mouth, 0 from 4 to 7 km, +15 min beyond 11 km; stored as delay + 60')
    return table, out


def pass_check(sensor, blocks, grid_json, in_cube, raw, pt):
    """Which passes read wrong on ground the tide never reaches (snow, ice, haze, cloud the masks let through)?
    Adds ref_n, ref_dep and usable to the pass table and returns the note for levels_<sensor>.json (None when the
    complex has too little such ground to judge). Reads the MNDWI of the reference cells from the cached blocks, with
    the page's rule for a pass listed twice in a block."""
    import warnings
    C = SENSORS[sensor]; res = grid_json['res']; first_only = C['dedupe'] == 'first_listing'
    ref_cell = np.isfinite(raw['elev']) & (raw['elev'] >= REF_Z[0]) & (raw['elev'] < REF_Z[1]) & (raw['feature'] == 0)
    nref = int(ref_cell.sum())
    if nref < 4 * REF_MIN:
        log(f'{sensor}: no pass check ({nref} reference cells)')
        return None
    refrow = -np.ones(len(ref_cell), np.int64); refrow[ref_cell] = np.arange(nref)
    rank = (np.cumsum(in_cube.ravel()) - 1).reshape(in_cube.shape)
    col = {(int(d), str(p)): k for k, (d, p) in enumerate(zip(pt.day, pt.plat))}
    Y = np.full((nref, len(pt)), np.nan, 'float32')
    for tile, lst in blocks.items():
        x0, y1 = tile_origin(tile)
        for by, bx, p in lst:
            buf = open(p, 'rb').read(); n = struct.unpack('<I', buf[:4])[0]; h = json.loads(buf[4:4 + n])
            px = np.asarray(h['pixels'], dtype=np.int64)
            i = np.round((x0 + px[:, 1] * res - grid_json['e0']) / res).astype(int); j = np.round((grid_json['n1'] - (y1 - px[:, 0] * res)) / res).astype(int)
            ok = (i >= 0) & (i < grid_json['ncol']) & (j >= 0) & (j < grid_json['nrow']); ok[ok] = in_cube[j[ok], i[ok]]
            row = np.full(len(px), -1, np.int64); row[ok] = refrow[rank[j[ok], i[ok]]]
            sel = np.flatnonzero(row >= 0)
            if not sel.size:
                continue
            a = np.frombuffer(buf[4 + n:], '<i2').reshape(len(h['bands']), len(h['pixels']), len(h['days']))[h['bands'].index('mndwi')][sel].astype('float32')
            a[a == h['nodata']] = np.nan; a /= h['scale']; np.clip(a, -1, 1, out=a)      # a reading outside -1 to 1 is read as -1 or +1 (as ma_run.in_range and the page)
            listed = {}
            for k, key in enumerate(zip(h['days'], h['plat'])):
                listed.setdefault((int(key[0]), str(key[1])), []).append(k)
            for key, ks in listed.items():
                c = col.get(key)
                if c is None:
                    continue
                v = a[:, ks[0]].copy()
                if not first_only:                      # Sentinel-2: same ground in both listings, the first that is clear
                    for k2 in ks[1:]:
                        v = np.where(np.isfinite(v), v, a[:, k2])
                Y[row[sel], c] = v
    month = pd.to_datetime(pt.sec.values, unit='s').month.values
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')                 # cells or passes with no clear reading
        base = np.nanmedian(np.where(np.isin(month, (5, 6, 7, 8, 9, 10))[None, :], Y, np.nan), 1)
        an = np.nanmedian(Y - base[:, None], 0)
    n = np.isfinite(Y).sum(0); need = max(REF_MIN, REF_SHARE * nref)
    seen = (n >= need) & np.isfinite(an)
    norm = pd.Series(an[seen]).groupby(month[seen]).quantile(0.25)
    usual = np.array([norm.get(m, np.nan) for m in month])
    dep = np.where(seen, an - usual, np.nan)
    usable = seen & (np.abs(dep) <= REF_TOL)
    pt['ref_n'] = n; pt['ref_dep'] = np.round(dep, 4); pt['usable'] = usable.astype(int)
    by = lambda ms: f'{int(usable[np.isin(month, ms)].sum())} of {int(np.isin(month, ms).sum())}'
    log(f'{sensor}: pass check on {nref} reference cells ({REF_Z[0]} to {REF_Z[1]} m, no mapped feature): {int(usable.sum())} of {len(pt)} passes usable '
        f'({int((~seen).sum())} with too little reference ground clear, {int((seen & ~usable).sum())} read wrong); December-February {by((12, 1, 2))}, March {by((3,))}, '
        f'April-May {by((4, 5))}, June-September {by((6, 7, 8, 9))}, October-November {by((10, 11))}')
    return dict(reference_cells=nref, reference='cells with 2021 lidar ground %.1f to %.1f m and no mapped pool, channel or ditch: never reached by the tide' % REF_Z,
                clear_cells_needed=int(np.ceil(need)), tolerance=REF_TOL, usable=int(usable.sum()), passes=len(pt),
                usual_by_month={str(int(m)): round(float(v), 4) for m, v in norm.items()},
                note='usable = 1 when the median over the reference cells of (MNDWI - the cell\'s own May-October median) lies within the tolerance of its usual value of that calendar month '
                     '(lower quartile of the month over the years); 0 = snow, ice, haze or cloud, or too little reference ground clear. ref_dep_milli = that departure x 1000.')


def r3(v):
    return None if v is None or not np.isfinite(v) else round(float(v), 3)


def sentinel1_tables(A, stamp):
    """levels / grid / cells tables of the radar cube, from its local copy (cube_index.json) and the pass table of the
    stack it was cut from. Returns the entry for index.json."""
    sensor = 'sentinel1'; C = SENSORS[sensor]; res = C['res']
    index = json.load(open(os.path.join(A.s1_cube, 'cube_index.json')))
    ps = pd.read_csv(os.path.join(A.s1_stack, 'passes.csv'))
    g = np.load(S1_GRID_NPZ); rows, cols = g['rows'], g['cols']; H, W = (int(v) for v in g['shape'])
    in_cube = np.zeros((H, W), bool); in_cube[rows, cols] = True
    grid = dict(res=res, e0=float(g['x0']), n1=float(g['y1']), ncol=W, nrow=H, cells=int(in_cube.sum()),
                mask=base64.b64encode(np.packbits(in_cube, axis=None).tobytes()).decode())
    when = pd.to_datetime(ps.time_ms, unit='ms')
    pt = pd.DataFrame(dict(day=(when.values.astype('datetime64[D]') - EPOCH).astype(int), plat=ps.platform.astype(str), sec=ps.time_ms.values / 1000.0,
                           orbit=ps.relative_orbit.astype(int), asc=(ps.orbit_pass == 'ASCENDING').astype(int)))
    if pt.duplicated(['day', 'plat']).any():
        sys.exit('sentinel1: two passes of one platform on one day; the (day, platform) key would not be unique')
    h_pred, h_obs = water_levels(pt.sec.values)
    pt['h_pred'] = h_pred; pt['h_obs'] = h_obs
    log(f'{sensor}: {len(pt)} passes (the pass table of the stack carries the levels of the December recipe; they are not used here)')
    lagged = [water_levels(pt.sec.values - m * 60.0) for m in S1_LAGS_MIN]
    mm = lambda v: None if not np.isfinite(v) else int(round(float(v) * 1000))
    pt.to_csv(os.path.join(WORK, f'levels_{sensor}.csv'), index=False)
    date = lambda d: str(EPOCH + int(d))
    out = dict(sensor=C['label'], complex=A.complex, generated=stamp, day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=MHW, msl=MSL,
               tide_station='NOAA 8441241 Plum Island Sound (predictions)', residual_station='NOAA 8443970 Boston (observed minus predicted)', level_note=LEVEL_NOTE,
               first=date(pt.day.min()), last=date(pt.day.max()),
               lags_min=S1_LAGS_MIN, lag_note='pred_mm / obs_mm: level in mm NAVD88 of every pass (same order as scenes) at each delay in lags_min, i.e. that many minutes BEFORE the pass (negative: AFTER it)',
               pred_mm=[[mm(lagged[k][0][i]) for k in range(len(S1_LAGS_MIN))] for i in range(len(pt))],
               obs_mm=[[mm(lagged[k][1][i]) for k in range(len(S1_LAGS_MIN))] for i in range(len(pt))],
               columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs', 'orbit', 'asc'],
               orbit_note='orbit = relative orbit (62 and 135 ascending, about 22:40 UTC; 40 descending, about 10:48 UTC); asc = 1 for an ascending pass',
               scenes=[[int(r.day), str(r.plat), int(round(r.sec - (EPOCH_UNIX + r.day * 86400))), r3(r.h_pred), r3(r.h_obs), int(r.orbit), int(r.asc)] for r in pt.itertuples()])
    with open(os.path.join(OUT, f'levels_{sensor}.json'), 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))
    T = {t: dict(bounds=index[t]['bounds'], built=index[t].get('built'), fingerprint=fingerprint(index[t])) for t in sorted(index)}
    nblocks = sum(len(index[t]['blocks']) for t in index)
    gj = dict(sensor=C['label'], complex=A.complex, generated=stamp, crs='EPSG:32619', cube=C['cube'], tile_m=TILE_M, block=8,
              footprint_offset_m=C['footprint_offset'], dedupe=C['dedupe'], tiles=T, blocks=nblocks, **grid)
    if A.s1_base:
        gj['base'] = A.s1_base                      # the page reads the cube from here instead of the MassMarsh servers (local trial only)
    with open(os.path.join(OUT, f'grid_{sensor}.json'), 'w') as fh:
        json.dump(gj, fh, separators=(',', ':'))
    cells, _ = cell_table(sensor, grid, in_cube)
    if cells is not None:
        with open(os.path.join(OUT, f'cells_{sensor}.json'), 'w') as fh:
            json.dump(dict(cells, complex=A.complex, generated=stamp), fh, separators=(',', ':'))
    log(f'{sensor}: wrote levels_{sensor}.json ({len(pt)} passes {out["first"]} to {out["last"]}; h_obs missing {int((~np.isfinite(pt.h_obs)).sum())}; '
        f'h_obs {pt.h_obs.min():.2f} to {pt.h_obs.max():.2f} m, {int((pt.h_obs > MHW).sum())} above mean high water), grid_{sensor}.json '
        f'({W} x {H} cells, {grid["cells"]} in the complex, {nblocks} blocks' + (f', cube read from {A.s1_base}' if A.s1_base else '') + ')')
    return dict(label=C['label'], pixel_m=res, passes=len(pt), first=out['first'], last=out['last'], cells=grid['cells'], cell_table=cells is not None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--complex', type=int, default=3)
    ap.add_argument('--sensors', default='landsat,sentinel2')
    ap.add_argument('--refresh', action='store_true', help='download every block again')
    ap.add_argument('--delay-rasters', action='store_true', help='write the delay rasters of Landsat and Sentinel-2 again from the statewide run before building (after a rerun of ma_marshes/ma_run.py)')
    ap.add_argument('--s1-cube', default=os.path.join(WORK, 's1_cube', 'pixel_cube_s1'), help='local copy of the radar cube (cube_index.json)')
    ap.add_argument('--s1-stack', default=os.path.join(WORK, 's1_stack'), help='folder holding passes.csv of the radar stack')
    ap.add_argument('--s1-base', default='', help='address the page should read the radar cube from instead of the servers (local trial only)')
    A = ap.parse_args()
    os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True)

    feat = complex_feature(A.complex)
    geom = complex_utm(feat)
    with open(os.path.join(OUT, f'complex_{A.complex}.geojson'), 'w') as fh:
        json.dump({'type': 'FeatureCollection', 'features': [feat]}, fh, separators=(',', ':'))
    log(f'complex {A.complex}: {geom.area / 1e6:.1f} km2, UTM 19N bounds {[round(v) for v in geom.bounds]}')

    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    summary = {}
    for sensor in A.sensors.split(','):
        C = SENSORS[sensor]
        if sensor == 'sentinel1':
            summary[sensor] = sentinel1_tables(A, stamp)
            continue
        if A.delay_rasters:
            delay_raster(sensor, A.complex)
        blocks, index = fetch_blocks(sensor, geom, A.refresh)
        passes, grid, nblocks, in_cube = inventory(sensor, blocks, geom)
        scenes = tile_scenes(sensor, sorted(blocks))
        pt, missing = pass_table(sensor, passes, scenes)
        h_pred, h_obs = water_levels(pt.sec.values)
        pt['h_pred'] = h_pred; pt['h_obs'] = h_obs
        lagged = [water_levels(pt.sec.values - m * 60.0) for m in LAGS_MIN]      # the level m minutes before each pass
        mm = lambda v: None if not np.isfinite(v) else int(round(float(v) * 1000))
        cells, raw = cell_table(sensor, grid, in_cube)
        check = pass_check(sensor, blocks, grid, in_cube, raw, pt) if raw is not None else None
        pt.to_csv(os.path.join(WORK, f'levels_{sensor}.csv'), index=False)
        extra = ['path', 'north_pixel'] if sensor == 'landsat' else ['orbit']
        ck_cols = ['usable', 'ref_dep_milli'] if check else []
        ck = (lambda r: [int(r.usable), None if not np.isfinite(r.ref_dep) else int(round(r.ref_dep * 1000))]) if check else (lambda r: [])
        date = lambda d: str(EPOCH + int(d))
        out = dict(sensor=C['label'], complex=A.complex, generated=stamp,
                   day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=MHW, msl=MSL,
                   tide_station='NOAA 8441241 Plum Island Sound (predictions)', residual_station='NOAA 8443970 Boston (observed minus predicted)', level_note=LEVEL_NOTE,
                   first=date(pt.day.min()), last=date(pt.day.max()),
                   lags_min=LAGS_MIN, lag_note='pred_mm / obs_mm: level in mm NAVD88 of every pass (same order as scenes) at each delay in lags_min, i.e. that many minutes BEFORE the pass',
                   pred_mm=[[mm(lagged[k][0][i]) for k in range(len(LAGS_MIN))] for i in range(len(pt))],
                   obs_mm=[[mm(lagged[k][1][i]) for k in range(len(LAGS_MIN))] for i in range(len(pt))],
                   columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs'] + extra + ck_cols,
                   scenes=[[int(r.day), (int(r.plat) if sensor == 'landsat' else str(r.plat)), int(round(r.sec - (EPOCH_UNIX + r.day * 86400))),
                            r3(r.h_pred), r3(r.h_obs)] + [int(getattr(r, e)) for e in extra] + ck(r) for r in pt.itertuples()])
        if check:
            out['check'] = check
        with open(os.path.join(OUT, f'levels_{sensor}.json'), 'w') as fh:
            json.dump(out, fh, separators=(',', ':'))
        T = {t: dict(bounds=index[t]['bounds'], built=index[t].get('built'), fingerprint=fingerprint(index[t])) for t in sorted(blocks)}
        g = dict(sensor=C['label'], complex=A.complex, generated=out['generated'], crs='EPSG:32619', cube=C['cube'], tile_m=TILE_M, block=8,
                 footprint_offset_m=C['footprint_offset'], dedupe=C['dedupe'], tiles=T, blocks=nblocks, **grid)
        with open(os.path.join(OUT, f'grid_{sensor}.json'), 'w') as fh:
            json.dump(g, fh, separators=(',', ':'))
        if cells is not None:
            with open(os.path.join(OUT, f'cells_{sensor}.json'), 'w') as fh:
                json.dump(dict(cells, complex=A.complex, generated=stamp), fh, separators=(',', ':'))
        ok = np.isfinite(pt.h_obs)
        log(f'{sensor}: wrote levels_{sensor}.json ({len(pt)} passes {out["first"]} to {out["last"]}; h_pred missing {int((~np.isfinite(pt.h_pred)).sum())}, '
            f'h_obs missing {int((~ok).sum())}; h_obs {pt.h_obs.min():.2f} to {pt.h_obs.max():.2f} m, {int((pt.h_obs > MHW).sum())} above mean high water) '
            f'and grid_{sensor}.json ({grid["ncol"]} x {grid["nrow"]} cells, {grid["cells"]} in the complex)')
        summary[sensor] = dict(label=C['label'], pixel_m=C['res'], passes=len(pt), first=out['first'], last=out['last'], cells=grid['cells'], cell_table=cells is not None)
        if check:
            summary[sensor]['passes_usable'] = check['usable']

    # index.json: what the page reads first. It lists the sensors that have data files (the page switches a satellite on
    # when it is listed) and carries the build stamp the page uses to refresh its cached copies of the other files.
    idx_path = os.path.join(OUT, 'index.json')
    old = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    sensors = dict(old.get('sensors', {})) if old.get('complex') == A.complex else {}
    sensors.update(summary)
    with open(idx_path, 'w') as fh:
        json.dump(dict(complex=A.complex, name='Great Marsh, Massachusetts', generated=stamp, datum='NAVD88', units='m', mhw=MHW, msl=MSL, sensors=sensors), fh, indent=1)
    log(f'wrote {idx_path}: sensors {sorted(sensors)}')


if __name__ == '__main__':
    main()
