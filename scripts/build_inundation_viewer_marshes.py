#!/usr/bin/env python3
"""Tables of the Inundation Viewer for the marsh complexes of Massachusetts other than the Great Marsh, and the
two map layers (flooding level, tide delay) for all of them.  William Speiser, 2026-12-07.

The Great Marsh keeps the tables of build_inundation_viewer_data.py (its own delay rasters, the radar, the water distance).
Every other complex takes its tables from the statewide run in TidePixelExplorer/ma_marshes (ma_build.py, ma_run.py,
ma_features.py; write-up: inundation_methods/RESULTS.md sections 17 and 18):

  data/inundation-viewer/m/marshes.json            the list the page reads: every complex with its stretch of coast,
                                                     tide station, mean sea level and mean high water of its level
                                                     series, and which satellites have tables
  .../m/outlines.geojson                             the outlines, coordinates rounded to 1e-5 degrees
  .../m/c<id>_grid_<sensor>.json                     lattice window and bitmap of the cube cells of the complex; where
                                                     the cube holds no reading at all for marsh cells of the complex, a
                                                     second bitmap of those cells (nodata_mask, see no_readings)
  .../m/c<id>_cells_<sensor>.json                    per cell: 2021 lidar height, share covered by a mapped pool,
                                                     channel or ditch (William's layers), the tidal delay the pixels
                                                     pick themselves, and the water level at which the cell starts to
                                                     flood (the two map layers)
  .../m/levels_<sensor>_<station>.json               per pass of the complexes on one tide station: time, level at the
                                                     pass and at 17 delays (-60 ... 180 min), whether the pass is usable
  .../m/landsat_stacks.json                          which Landsat passes of which cube tile hold readings one pixel
                                                     north of the standard footprint (see ma_build.py)
  .../m/c3_overlay_<sensor>.json                     the flooding level of the Great Marsh cells (statewide run), for
                                                     the map layer only, and its bitmap of cells without a reading;
                                                     its plots keep their own tables

Water level of a complex: the hourly tide prediction of the nearest NOAA station on its own stretch of coast, at full
size, on the mean sea level of a NAVD88-tied station of the same water, plus the measured departure from prediction at
Boston or at Woods Hole (ma_common.Levels). Mean high water = that mean sea level + (MHW - MSL) of NOAA's datums of the
station. Absolute levels carry an offset of their own in each marsh (RESULTS.md 17); differences in time do not.
Since 2026-12-14 eight complexes take another station (ma_common.STATION_OF; RESULTS.md 38 to 40): NOAA's own station
beside them or the station of the stretch they really lie on. Four of those stations have no hourly curve on disk
(NOAA predicts three of them at high and low water only); ma_marshes/ma_tide_curves.py builds one, and their mean high
water is that of the built curve (station_mhw).

Nothing is fetched: the cube blocks, scene tables and tide predictions are the ones cached by the statewide run.
Env Chapter3:  python -u scripts/build_inundation_viewer_marshes.py [--only id,id]
"""
import argparse
import base64
import datetime
import glob
import json
import os
import sys

import numpy as np
import pandas as pd
from affine import Affine
from rasterio import features

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MA = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/ma_marshes'
sys.path.insert(0, MA)
import ma_common as MC          # noqa: E402
import ma_build as MB           # noqa: E402

B = MC.B
OUT = os.path.join(SITE, 'data', 'inundation-viewer', 'm')
GREAT_MARSH = 3
SENSORS = ('landsat', 'sentinel2')
LAGS = list(range(-60, 181, 15))        # delays at which the level of every pass is stored (minutes before the pass; negative = after it)
LAG_OFFSET = 60                         # delays are written as delay + 60 in the uint8 cell table (255 = none)
GAUGE = {MC.BOSTON: 'NOAA 8443970 Boston', MC.WOODS_HOLE: 'NOAA 8447930 Woods Hole'}
NODATA = -32768                         # no reading, in the series of the statewide run (ma_build.py)
GAP_NOTE = ('nodata_mask: bitmap over the lattice window (row-major, most significant bit first, as mask) of the marsh cells the cube holds no reading for: '
            'cells that touch the outline of the complex and are not in the cube, and cube cells whose series is empty on every pass. '
            'nodata_cells counts them; nodata_in_grid of them are cells of mask. The page draws them a plain grey in its map layers. '
            'Since 2026-12-08, when the ground missing from the Sentinel-2 download was added to its cube, these are for both satellites squares that an outline '
            'only touches (their centre lies outside it), nearly all single. Before, Sentinel-2 lacked 18.5 % of the marsh cells of the state: its imagery '
            'had been downloaded around clusters of pools only, and the downloader blanked ground where two download boxes overlap '
            '(TidePixelExplorer/inundation_methods/RESULTS.md section 20)')


def log(msg):
    print(f'{datetime.datetime.now():%H:%M:%S} {msg}', flush=True)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def r3(v):
    return None if v is None or not np.isfinite(v) else round(float(v), 3)


def dump(name, obj, indent=None):
    p = os.path.join(OUT, name)
    with open(p, 'w') as fh:
        json.dump(obj, fh, separators=(',', ':') if indent is None else None, indent=indent)
    return os.path.getsize(p)


def built(st):
    """True for a station whose hourly curve was built by ma_marshes/ma_tide_curves.py (NOAA predicts it at high and low water only, or its curve was not fetched)."""
    return bool(glob.glob(f'{MA}/noaa_tides_built/{st}_*.csv'))


def station_mhw(st):
    """mean high water of a station's level series: its mean sea level (NAVD88 tie) + NOAA's MHW - MSL. A built station has no datums on disk:
    the mean of the high waters of its own curve above the curve's mean stands in (the same quantity, from the prediction)."""
    p = f'{MA}/noaa_datums/{st}.json'
    d = {x['name']: x['value'] for x in (json.load(open(p)).get('datums') or [])} if os.path.exists(p) else {}
    if 'MHW' in d and 'MSL' in d:
        return round(MC.STATIONS[st]['msl'] + float(d['MHW']) - float(d['MSL']), 3)
    if not built(st):
        return None
    import ma_tide_curves as TC
    from scipy.interpolate import CubicSpline
    t, h = MC.Levels._hourly(MC.TIDE_DIRS, st, 'Prediction'); ok = np.isfinite(h) & (t >= MC.MSL_T0) & (t < MC.MSL_T1); t, h = t[ok], h[ok]      # the years of the mean sea level, whatever later ones are on disk
    T, H, K = TC.extremes(CubicSpline(t, h), t[0] + 86400, t[-1] - 86400)
    return round(MC.STATIONS[st]['msl'] + float(H[K > 0].mean() - h.mean()), 3)


def no_readings(geom, d, in_cube):
    """Marsh cells of a complex the cube holds no reading for, on the lattice window of the grid table: cells that touch
    the outline (the rule of the cube builder: rasterize, all_touched) and are not in the cube, plus cube cells whose
    series is empty on every pass. The same count as ma_marshes/cube_holes_check.py."""
    nrow, ncol = in_cube.shape; res = float(d['res'])
    touched = features.rasterize([(geom, 1)], out_shape=(nrow, ncol), transform=Affine(res, 0, float(d['e0']), 0, -res, float(d['n1'])), all_touched=True, dtype='uint8').astype(bool)
    read = (d['Y'] != NODATA).any(1)
    has = np.zeros((nrow, ncol), bool); has[d['jj'][read], d['ii'][read]] = True
    return (touched | in_cube) & ~has, int((touched | in_cube).sum())


def gap_fields(hole, in_cube):
    """the fields of a grid table that say which marsh cells have no reading; nothing when every cell has one."""
    n = int(hole.sum())
    return {} if n == 0 else dict(nodata_cells=n, nodata_in_grid=int((hole & in_cube).sum()), nodata_mask=b64(np.packbits(hole, axis=None)), nodata_note=GAP_NOTE)


def cells_table(sensor, cid, d, res, how):
    """the per-cell table of one complex, in the row-major order of the cells (the order of the grid bitmap)."""
    z = d['z']; cov = d['lidar_share']
    elev = np.where(np.isfinite(z) & (cov >= 0.5), np.clip(np.rint(z * 100), -32000, 32000), -32768).astype('<i2')
    fp = f'{MA}/data/{sensor}/features_c{cid}.npz'
    if os.path.exists(fp):
        F = np.load(fp); share = np.clip(F['pool'] + F['channel'] + F['ditch'], 0, 1)
        touch = F['touch_pool'] | F['touch_channel'] | F['touch_ditch']
        feat = np.where(touch, np.maximum(1, np.rint(share * 100)), 0).astype(np.uint8)       # a cell a feature touches never reads 0
    else:
        feat = np.full(len(z), 255, np.uint8)
    own = how != 'no pixel responds: level at the pass'                # a delay only where the pixels could pick one
    lag = np.clip(np.rint(res['delay'] + LAG_OFFSET), 0, 254).astype(np.uint8) if own else np.full(len(z), 255, np.uint8)
    start = np.where(np.isfinite(res['start']), np.clip(np.rint(res['start'] * 100), -32000, 32000), -32768).astype('<i2')
    return dict(sensor=B.SENSORS[sensor]['label'], complex=cid, cells=int(len(z)), order='row-major over the set bits of the grid bitmap',
                elev_cm_int16=b64(elev), feature_pct_uint8=b64(feat), lag_min_uint8=b64(lag), lag_offset_min=LAG_OFFSET, start_cm_int16=b64(start),
                none=dict(elev_cm_int16=-32768, start_cm_int16=-32768, uint8=255),
                sources=dict(elev='USGS 2021 lidar (statewide mosaic) averaged over the cell',
                             feature='share covered by a mapped pool (ne_flagship_2of3_8state_bldgfiltered), channel or ditch (MA_2021_ditch_vs_channel ... no_straggler_rule); at least 1 when one touches the cell',
                             lag='how long the tide takes to reach the cell: the delay that fits the readings of the often-flooded pixels within about 1 km best (pixels wet on 15 passes or more), '
                                 'Landsat and Sentinel-2 together, usable passes of April to November; no lidar; stored as delay + 60; none where no pixel of the complex responds to the tide '
                                 '(ma_marshes/ma_run.py, 2026-12-07)',
                             start='water level (cm NAVD88, level series of the complex\'s tide station) at which the reading starts to change: the hinge of ma_marshes/ma_run.py')), start, lag


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default='', help='complex ids, comma separated (for a trial; the lists and level tables then cover only these)')
    A = ap.parse_args(); only = {int(x) for x in A.only.split(',') if x}
    os.makedirs(OUT, exist_ok=True)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    C = MC.complexes(); L = MC.Levels(); total = 0
    if only:
        C = C[C.id.isin(only)]
    summ = {s: pd.read_csv(f'{MA}/ma_summary_{s}.csv').set_index('id') for s in SENSORS}
    index = {s: MC.cube_index(s) for s in SENSORS}
    marsh = {int(r.id): dict(id=int(r.id), region=r.region, km2=round(float(r.km2), 3), lat=round(float(r.lat), 5), lon=round(float(r.lon), 5), station=int(r.station),
                             station_km=round(float(r.station_km), 1), sensors={}) for r in C.itertuples()}
    passes = {}                                                         # (sensor, station) -> {(day, plat): sec}
    tiles_used = set()
    for sensor in SENSORS:
        res_m = B.SENSORS[sensor]['res']; n = 0; gaps = 0; marsh_cells = 0
        for r in C.itertuples():
            cid = int(r.id); dp = f'{MA}/data/{sensor}/c{cid}.npz'; rp = f'{MA}/results/{sensor}/c{cid}.npz'
            if not (os.path.exists(dp) and os.path.exists(rp)) or cid not in summ[sensor].index:
                continue
            d = np.load(dp, allow_pickle=True); res = np.load(rp); row = summ[sensor].loc[cid]
            nrow, ncol = int(d['nrow']), int(d['ncol']); jj, ii = d['jj'], d['ii']
            in_cube = np.zeros((nrow, ncol), bool); in_cube[jj, ii] = True
            e0, n1 = float(d['e0']), float(d['n1'])
            hole, touching = no_readings(r.geom, d, in_cube); gap = gap_fields(hole, in_cube); gaps += int(hole.sum()); marsh_cells += touching
            E = e0 + (ii + 0.5) * res_m; N = n1 - (jj + 0.5) * res_m
            tiles = sorted({'z19_x%d_y%d' % (int(a), int(b)) for a, b in zip(np.floor(E / B.TILE_M), np.floor(N / B.TILE_M))})
            T = {t: dict(fingerprint=B.fingerprint(index[sensor][t])) for t in tiles}
            if sensor == 'landsat':
                tiles_used.update(tiles)
            for k in zip(d['day'].tolist(), d['plat'].astype(str).tolist(), d['sec'].tolist()):
                passes.setdefault((sensor, int(r.station)), {})[(int(k[0]), k[1])] = float(k[2])
            if cid == GREAT_MARSH:                                      # the Great Marsh keeps its own tables: only the flooding level, for the map layer
                gp = os.path.join(SITE, 'data', 'inundation-viewer', f'grid_{sensor}.json'); g0 = json.load(open(gp))
                same = (g0['ncol'], g0['nrow'], g0['e0'], g0['n1']) == (ncol, nrow, e0, n1) and g0['mask'] == b64(np.packbits(in_cube, axis=None))
                if not same:
                    sys.exit(f'{sensor}: the Great Marsh grid of the statewide run is not the grid of the tool ({gp})')
                start = np.where(np.isfinite(res['start']), np.clip(np.rint(res['start'] * 100), -32000, 32000), -32768).astype('<i2')
                total += dump(f'c{cid}_overlay_{sensor}.json', dict(sensor=B.SENSORS[sensor]['label'], complex=cid, generated=stamp, cells=int(len(start)), ncol=ncol, nrow=nrow, start_cm_int16=b64(start),
                              note='flooding level of the statewide run on the cells of the tool\'s own grid (same bitmap, checked at build time); the tool\'s plots keep their own tables', **gap))
                marsh[cid]['sensors'][sensor] = dict(own_tables=True, with_level=int((start != -32768).sum()), no_readings=int(hole.sum()))
                n += 1; continue
            g = dict(sensor=B.SENSORS[sensor]['label'], complex=cid, generated=stamp, crs='EPSG:32619', cube=B.SENSORS[sensor]['cube'], tile_m=B.TILE_M, block=8,
                     footprint_offset_m=B.SENSORS[sensor]['footprint_offset'], dedupe='landsat_stacks' if sensor == 'landsat' else B.SENSORS[sensor]['dedupe'], tiles=T,
                     res=res_m, e0=e0, n1=n1, ncol=ncol, nrow=nrow, cells=int(in_cube.sum()), mask=b64(np.packbits(in_cube, axis=None)), **gap)
            total += dump(f'c{cid}_grid_{sensor}.json', g)
            ct, start, lag = cells_table(sensor, cid, d, res, str(row.delay_from))
            total += dump(f'c{cid}_cells_{sensor}.json', dict(ct, generated=stamp))
            lg = lag[lag != 255].astype(float) - LAG_OFFSET; sv = start[start != -32768] / 100.0
            marsh[cid]['sensors'][sensor] = dict(cells=int(len(start)), no_readings=int(hole.sum()), passes=int(row.passes), passes_usable=int(row.passes_usable), responding=int(row.responding), with_level=int(len(sv)),
                                                 delay_median=None if not len(lg) else float(np.median(lg)), level_range=None if len(sv) < 20 else [round(float(np.percentile(sv, 2)), 2), round(float(np.percentile(sv, 98)), 2)],
                                                 delay_range=None if len(lg) < 20 else [float(np.percentile(lg, 2)), float(np.percentile(lg, 98))])
            n += 1
        log(f'{sensor}: grid and cell tables for {n} complexes; {gaps:,} of their {marsh_cells:,} marsh cells have no reading ({100.0 * gaps / max(marsh_cells, 1):.1f} %)')
    # ---------------------------------------------------------------- water levels per tide station
    # the statewide scene tables kept by ma_build.py. NOT <work>/scene_times_<sensor>.csv: build_inundation_viewer_data.py rewrites that one
    # with the tiles of the Great Marsh only (found 2026-12-07)
    scenes = {s: pd.read_csv(f'{MA}/scene_times_{s}.csv') for s in SENSORS}
    for s in SENSORS:
        scenes[s]['plat'] = scenes[s]['plat'].astype(str)
    extra_col = {'landsat': 'path', 'sentinel2': 'orbit'}
    stations = {}
    for (sensor, st), P in sorted(passes.items()):
        region = MC.REGION[st]; gauge = MC.REGIONS[region][0]
        keys = sorted(P, key=lambda k: (k[0], k[1])); sec = np.array([P[k] for k in keys])
        chk = pd.read_csv(f'{MA}/pass_check_{sensor}.csv'); chk = chk[chk.region == region]; usable = {(int(a), str(b)): int(u) for a, b, u in zip(chk.day, chk.plat, chk.usable)}
        first = scenes[sensor].sort_values('sec').drop_duplicates(['day', 'plat']).set_index(['day', 'plat'])[extra_col[sensor]].to_dict()
        pred = np.full((len(keys), len(LAGS)), -32768, '<i2'); obs = np.full((len(keys), len(LAGS)), -32768, '<i2')
        for j, m in enumerate(LAGS):
            hp, ho = L.at(st, sec - m * 60.0, gauge)
            pred[:, j] = np.where(np.isfinite(hp), np.clip(np.rint(hp * 1000), -32000, 32000), -32768); obs[:, j] = np.where(np.isfinite(ho), np.clip(np.rint(ho * 1000), -32000, 32000), -32768)
        z = LAGS.index(0); mm = lambda v: None if v == -32768 else round(v / 1000.0, 3)
        mhw = station_mhw(st); msl = MC.STATIONS[st]['msl']
        stations[st] = dict(name=MC.STATIONS[st]['name'], region=region, msl=msl, mhw=mhw, tie=MC.STATIONS[st]['tie'], gauge=GAUGE[gauge])
        rows = [[int(k[0]), (int(k[1]) if sensor == 'landsat' else k[1]), int(round(P[k] - (B.EPOCH_UNIX + k[0] * 86400))), mm(int(pred[i, z])), mm(int(obs[i, z])),
                 int(first.get(k, -1)), (usable.get(k, 0) if usable else None)] for i, k in enumerate(keys)]
        # usable: where the stretch has a pass check, a pass it does not list counts as not usable, as in ma_run.usable_passes. Until 2026-12-14 every pass of a station's
        # complexes was in the table of the station's stretch; since then 72 and 70 (Stage Harbor) take the verdicts of Nantucket Sound, which lacks one of their Sentinel-2 passes
        nu = sum(1 for r in rows if r[6] == 1); nc = sum(1 for r in rows if r[6] is not None)
        out = dict(sensor=B.SENSORS[sensor]['label'], station=st, generated=stamp, day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=mhw, msl=msl,
                   tide_station=f'NOAA {st} {MC.STATIONS[st]["name"]} (predictions)', residual_station=f'{GAUGE[gauge]} (observed minus predicted)',
                   level_note=('hourly tide prediction of the station at full size, on mean sea level %.3f m NAVD88 (%s), plus the departure measured at the gauge' % (msl, 'the station\'s own NOAA tie' if MC.STATIONS[st]['tie'] == 'own' else 'tie of ' + MC.STATIONS[st]['tie']))
                   + ('. NOAA gives this station\'s high and low waters; the hourly curve between them was built from the curve of a reference station (ma_marshes/ma_tide_curves.py)' if built(st) else ''),
                   lags_min=LAGS, lag_note='pred_i16 / obs_i16: base64 of little-endian int16, level in mm NAVD88 of every pass (same order as scenes) at each delay in lags_min (minutes BEFORE the pass; negative: AFTER it); -32768 = none',
                   pred_i16=b64(pred), obs_i16=b64(obs), columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs', extra_col[sensor], 'usable'], scenes=rows)
        if nc:
            out['check'] = dict(region=region, usable=nu, passes=nc, note='usable = 1 when never-flooded ground of the marshes of this stretch of coast read as it usually does in that month (ma_marshes/ma_run.py); '
                                'null = not checked (no such ground in the record)')
        total += dump(f'levels_{sensor}_{st}.json', out)
    log(f'water levels for {len(passes)} satellite and station pairs ({len(stations)} stations)')
    # ---------------------------------------------------------------- Landsat: which passes sit one pixel north, per tile
    SRC = MB.landsat_sources(scenes['landsat']); st_tiles = {}
    for (tile, day, plat), srcs in SRC.items():
        if tile not in tiles_used:
            continue
        north = [MB.STACK_NORTH.get(x) for x in srcs]
        if any(v is None for v in north):
            code = 'x'                                                  # a stack that was not measured: the pass is left out
        elif not any(north):
            continue                                                    # every row on the standard footprint: nothing to say
        elif all(north):
            code = '1'
        elif set(srcs) == {'MA/011_030', 'MA/011_031'} and north == [0, 1]:
            code = '01'
        else:
            code = 'x'
        st_tiles.setdefault(tile, {}).setdefault(code, []).append(f'{day}|{plat}')
    total += dump('landsat_stacks.json', dict(generated=stamp, tiles=st_tiles, split_row=157,
                  note='Landsat passes whose readings do not all sit on the standard footprint (lattice cell + 15 m east, 15 m south), by cube tile and "day|platform". '
                       '"1": every listing of the pass holds the pixel one row north (stacks 011_031, 011_032): the reading of a cell is stored in the pixel one row south of it. '
                       '"01": the tile has rows 030 (standard) and 031 (north) of path 011; a block that lists the pass twice holds them in that order; a block that lists it once '
                       'holds row 030 in tiles y157 and up and row 031 below. "x": a stack whose footprint was not measured, left out. Everything else: first listing, standard footprint. '
                       'Measured against Earth Engine: scripts/check_inundation_viewer_landsat_footprint.py --tile.'))
    # ---------------------------------------------------------------- outlines and the list
    fc = json.load(open(B.COMPLEXES)); feats = []
    def rnd(c):
        return [rnd(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 5), round(c[1], 5)]
    def bbox(c, bb):
        if isinstance(c[0], (list, tuple)):
            for x in c:
                bbox(x, bb)
        else:
            bb[0] = min(bb[0], c[0]); bb[1] = min(bb[1], c[1]); bb[2] = max(bb[2], c[0]); bb[3] = max(bb[3], c[1])
    for f in fc['features']:
        cid = int(f['properties']['id'])
        if cid not in marsh or (not marsh[cid]['sensors'] and cid != GREAT_MARSH):
            continue
        bb = [180.0, 90.0, -180.0, -90.0]; bbox(f['geometry']['coordinates'], bb); marsh[cid]['bbox'] = [round(v, 5) for v in bb]
        feats.append(dict(type='Feature', properties=dict(id=cid), geometry=dict(type=f['geometry']['type'], coordinates=rnd(f['geometry']['coordinates']))))
    total += dump('outlines.geojson', dict(type='FeatureCollection', features=feats))
    lst = [m for m in marsh.values() if 'bbox' in m and (m['sensors'] or m['id'] == GREAT_MARSH)]
    lst.sort(key=lambda m: -m['km2'])
    total += dump('marshes.json', dict(generated=stamp, datum='NAVD88', units='m', great_marsh=GREAT_MARSH, lag_offset_min=LAG_OFFSET, stations={str(k): v for k, v in sorted(stations.items())}, marshes=lst), indent=None)
    log(f'{len(lst)} complexes listed ({sum(1 for m in lst if "landsat" in m["sensors"])} with Landsat, {sum(1 for m in lst if "sentinel2" in m["sensors"])} with Sentinel-2); '
        f'{len(glob.glob(os.path.join(OUT, "*")))} files, {total / 1e6:.1f} MB written to {OUT}')
    log('DONE')


if __name__ == '__main__':
    main()
