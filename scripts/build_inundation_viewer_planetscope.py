#!/usr/bin/env python3
"""PlanetScope in the Inundation Viewer (experimental page), for the marsh complexes that have PlanetScope scenes (on
2026-12-14 the Great Marsh, complex 3, and Barnstable Harbor, complex 48): the map layer (the water level at which each
3 m pixel starts to flood), and since 2026-12-15 the history of every pixel for the plot of a clicked pixel.
William Speiser, 2026-12-14 (William: "can you push the maps to the massmarshviewer.com/experimental tool under a new
satellite choice (planetscope)") and 2026-12-15 (his "Yes, add charts" to a pixel cube on marsh01).

Source: TidePixelExplorer/planet_ndwi (planet_ndwi.py; write-up inundation_methods/RESULTS.md section 44). NDWI of the
8-band surface reflectance of every delivered scene on one 3 m longitude / latitude grid per site, the pixels that lie in
a Sentinel-2 cell of the pixel-series cube, and for each a hinge of NDWI against the water level of the marsh's tide
station (one flooding level and one slope, a dry NDWI for March and one for June to September). A level is kept where
the hinge explains half or more of what the season means leave, lifts NDWI by 0.15 or more at the highest water, has
three scenes on each side and does not sit at the end of its range. A first look from few scenes: no scene has water
over the marsh platform, so only low ground has a level.

Output in the repo (data/inundation-viewer/m/):
  planetscope_index.json           the marshes that have the layer; per marsh the lattice (west and north edge, pixel
                                   size in degrees, columns, rows), the counts, the scenes used, the coding of the image
                                   and three sums the page checks after decoding it; where the cube is, how it is cut
                                   into blocks, and the rule of the fit (the candidate levels as the float32 numbers the
                                   analysis searched, the thresholds), so that the page can repeat the fit for one pixel
  c<id>_planetscope_level.png      8-bit grey, one image pixel per 3 m pixel of the lattice (cut to the marsh pixels):
                                   0 = not a marsh pixel, 255 = marsh pixel without a level,
                                   1 ... 254 = level0_m + (value - 1) * step_m, m NAVD88
  c<id>_planetscope_passes.json    the scenes of the marsh: day (days since 1984-01-01), satellite, time, Planet item id,
                                   the scene check (usable, and how far never-flooded ground read from its usual value),
                                   and the water level at the scene and at 49 delays (-60 to 180 min in steps of 5) as
                                   float32, the very numbers the fit used (tide tables alone, and with the weather effect)
Output outside the repo (--cube DIR; it goes on the marsh01 web share as massmarsh_rs/pixel_cube_planet/ only when
William copies it or approves the copy; MassMarsh data never go to a third-party host):
  c<id>/<block row>_<block col>.bin   the block format of the MassMarsh pixel cubes, read by the page's own reader:
                                   uint32 header length, JSON header, int16 [band][pixel][scene]. One band, NDWI x 10000
                                   (-32768 = no reading). A block is 32 x 32 pixels of the site grid (96 m); the header
                                   lists its pixels as [row, column] of the site grid and gives for each the tide delay
                                   the fit used (lag_min, that of the Sentinel-2 cell it lies in) and the lidar ground
                                   height (elev_cm, null where the mosaic has none).
  cube_index.json                  per marsh: the grid, the build stamp, the list of blocks (the page compares a line
                                   made of it with the one in planetscope_index.json before it uses a mirror server)
  cube_meta.json                   what the cube is and where it comes from
The cube holds the same per-scene NDWI the Planet Viewer products already serve from marsh01 (planet/complex<N>/idx/),
arranged by pixel: a derived product, no imagery.
Env Chapter3:  python -u scripts/build_inundation_viewer_planetscope.py [--cube DIR] [--no-cube]
  --no-cube   leaves the block files as they are (they must be there, from the same stacks) and writes the tables only
"""
import argparse
import base64
import datetime
import json
import os
import struct
import sys
import time

import numpy as np
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(SITE, 'data', 'inundation-viewer')
OUT = os.path.join(DATA, 'm')
PN_DIR = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/planet_ndwi'
CUBE_DEFAULT = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/planet_cube/pixel_cube_planet'
sys.path.insert(0, PN_DIR)
import planet_ndwi as PN        # noqa: E402

NAMES = {3: 'Great Marsh', 48: 'Barnstable Harbor'}
STEP = 0.02                     # m: the step of the level search (planet_ndwi.GRID)
NONE, OUTSIDE = 255, 0
GREAT = 3                       # the Great Marsh keeps water-level tables of its own in the viewer
CUBE = 'pixel_cube_planet/'     # folder of the cube on the MassMarsh servers (massmarsh_rs/)
BLOCK = 32                      # pixels along one side of a block: 1,024 pixels x 27 scenes is about 70 kB a click
SCALE = 10000
EPOCH_DAY = 5113                # 1984-01-01 in days since 1970-01-01
CREDIT = 'Includes copyrighted material of Planet Labs PBC. All rights reserved.'
ATTRIBUTION = CREDIT + ' Derived map by the MassMarsh project.'


def stack_of(cid):
    """the arrays of one site, each read once (an .npz gives an array anew at every access)."""
    d = PN.load(cid); keys = ('row', 'col', 'cell', 'Y', 'H', 'sec', 'item', 'month', 'season', 'delay', 'station', 'gauge', 'transform', 'width', 'height')
    s = {k: d[k] for k in keys}; s['item'] = s['item'].astype(str); s['season'] = s['season'].astype(str)
    s['lidar'] = np.load(f'{PN_DIR}/lidar_c{cid}.npy'); s['fit'] = dict(np.load(f'{PN_DIR}/fit_c{cid}_rho1.0.npz'))
    ref, dep, usable = PN.scene_check(cid); s['dep'] = dep; s['usable'] = usable
    assert len(s['lidar']) == len(s['row']) == len(s['fit']['level']) and s['Y'].shape == (len(s['row']), len(s['item']))
    return s


def fingerprint(entry):
    """the line that identifies a tile's build (scripts/build_inundation_viewer_data.py, fingerprint; the page computes the same)."""
    parts = []
    for k in sorted(entry):
        v = entry[k]
        if isinstance(v, bool) or isinstance(v, (list, dict)) or v is None:
            continue
        if isinstance(v, (int, float)):
            v = ('%.6f' % v).rstrip('0').rstrip('.')
        parts.append(f'{k}={v}')
    return ';'.join(parts) + f";blocks={len(entry.get('blocks', []))}"


def layer(cid, s):
    """the map layer: the image of the flooding levels and what the index says about the marsh."""
    row, col, T = s['row'], s['col'], s['transform']                                   # a, b, c, d, e, f of the affine
    a = s['fit']['accept']; L = s['fit']['level']; level0 = float(PN.GRID[0]); assert abs(float(PN.GRID[1] - PN.GRID[0]) - STEP) < 1e-6
    r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); nrow, ncol = r1 - r0 + 1, c1 - c0 + 1
    code = np.full((nrow, ncol), OUTSIDE, np.uint8); code[row - r0, col - c0] = NONE
    v = 1 + np.rint((L[a] - level0) / STEP).astype(np.int64); assert v.min() >= 1 and v.max() <= 254, (v.min(), v.max())
    code[row[a] - r0, col[a] - c0] = v.astype(np.uint8)
    name = f'c{cid}_planetscope_level.png'; Image.fromarray(code).save(os.path.join(OUT, name), optimize=True)
    back = np.asarray(Image.open(os.path.join(OUT, name))); assert back.dtype == np.uint8 and np.array_equal(back, code)       # the file holds exactly these values
    usable = s['usable']; season = s['season']
    hmax = float(np.nanmax(s['H'][PN.lag_of(np.median(s['delay']))][usable])); lv = L[a]
    return dict(id=cid, name=NAMES.get(cid, f'Marsh {cid}'), image=name, ncol=ncol, nrow=nrow, row0=r0, col0=c0,
                west=round(float(T[2] + c0 * T[0]), 9), north=round(float(T[5] + r0 * T[4]), 9), dlon=float(T[0]), dlat=float(-T[4]),
                pixels=int((code != OUTSIDE).sum()), with_level=int(a.sum()), scenes=int(usable.sum()), scenes_march=int((usable & (season == 'dormant')).sum()),
                scenes_june_september=int((usable & (season == 'growing')).sum()), first=str(s['item'][usable][0])[:8], last=str(s['item'][usable][-1])[:8],
                highest_water_m=round(hmax, 2), level_min_m=round(float(lv.min()), 2), level_max_m=round(float(lv.max()), 2), level_median_m=round(float(np.median(lv)), 2),
                check=dict(sum=int(code.astype(np.int64).sum()), none=int((code == NONE).sum()), levels=int(((code > 0) & (code < NONE)).sum())),
                bytes=os.path.getsize(os.path.join(OUT, name)))


def scene_keys(s):
    """day (days since 1984-01-01, UTC), satellite and second of the day of every scene; the (day, satellite) pair is the key of a pass in the cube format."""
    sec = s['sec'].astype(np.float64); day = np.floor(sec / 86400).astype(np.int64); sod = np.rint(sec - day * 86400).astype(np.int64)
    plat = [i.split('_')[-1] for i in s['item']]
    for k, i in enumerate(s['item']):                                                  # a PSScene id begins with the UTC date and time of the scene
        when = datetime.datetime(1970, 1, 1) + datetime.timedelta(days=int(day[k]), seconds=int(sod[k]))
        assert i[:8] == when.strftime('%Y%m%d') and abs(int(i[9:11]) * 3600 + int(i[11:13]) * 60 + int(i[13:15]) - int(sod[k])) <= 1, (i, when)
    if len(set(zip(day.tolist(), plat))) != len(plat):
        sys.exit('two scenes of one satellite on one day: the (day, satellite) key of the cube format would not be unique')
    return (day - EPOCH_DAY).astype(int).tolist(), plat, sod.astype(int).tolist()


def b64f32(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()


def passes(cid, s, generated):
    """the pass table of one marsh -> c<id>_planetscope_passes.json. The levels are those of planet_ndwi.stack: ma_common.Levels
    of the marsh's tide station at each delay before the scene; 'obs' (tide tables plus the weather effect measured at the long
    gauge) is the array the fit used, bit for bit."""
    MC = PN.MC; lv = MC.Levels(); st, gauge = int(s['station']), int(s['gauge']); days, plat, sod = scene_keys(s)
    both = [lv.at(st, s['sec'] - m * 60.0, gauge) for m in PN.STEPS]
    pred = np.stack([b[0] for b in both]).astype('float32'); obs = np.stack([b[1] for b in both]).astype('float32')                  # [delay, scene]
    assert np.array_equal(obs, s['H'].astype('float32'), equal_nan=True), 'the water levels differ from those of the stack the fit was run on'
    ref_table = os.path.join(DATA, 'levels_sentinel2.json') if cid == GREAT else os.path.join(OUT, f'levels_sentinel2_{st}.json')    # the datums the page shows for this station
    R = json.load(open(ref_table)); assert str(st) in R['tide_station'], (st, R['tide_station'])
    assert abs(R['msl'] - MC.STATIONS[st]['msl']) < 1e-6, (R['msl'], MC.STATIONS[st]['msl'])
    z = int(np.flatnonzero(PN.STEPS == 0)[0]); dep = s['dep']; ok = np.abs(dep) <= PN.CHECK_MAX
    num = lambda v: None if not np.isfinite(v) else round(float(v), 3)                 # noqa: E731
    rows = [[days[k], plat[k], sod[k], num(pred[z, k]), num(obs[z, k]), str(s['item'][k]), int(ok[k]), int(round(float(dep[k]) * 1000))] for k in range(len(plat))]
    out = dict(sensor='PlanetScope', complex=cid, station=st, generated=generated, day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=R['mhw'], msl=R['msl'],
               tide_station=R['tide_station'], residual_station=R['residual_station'],
               level_note='Water level of the marsh\'s tide station (ma_common.Levels): the tide tables, and the tide tables plus the departure measured at the long gauge. '
                          'float32, m NAVD88, one row of delays per scene; NaN where the gauge record has a gap.',
               lags_min=[int(m) for m in PN.STEPS], lag_note='minutes before the scene (negative: after it), the delays of the state-wide run',
               pred_f32=b64f32(pred.T), obs_f32=b64f32(obs.T),
               columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs', 'item', 'usable', 'ref_dep_milli'], scenes=rows,
               check=dict(usable=int(ok.sum()), passes=len(rows), ground_m=[PN.REF_LO, PN.REF_HI], limit=PN.CHECK_MAX,
                          note='usable = 1 when ground the tide never reaches (lidar 1.9 to 3.0 m) read within 0.10 NDWI of the median of the scenes of the same season '
                               '(planet_ndwi.scene_check); ref_dep_milli is that departure x 1000. The fit also leaves out a scene of May, which is in neither season.'))
    name = f'c{cid}_planetscope_passes.json'; json.dump(out, open(os.path.join(OUT, name), 'w'), separators=(',', ':'))
    return name, days, plat


def cube(cid, s, days, plat, out, stamp, write=True):
    """the pixel-series blocks of one marsh -> <out>/c<id>/. Returns the entry of the cube index. write=False: nothing is written,
    the entry is rebuilt from what is on disk and the block list is checked against it."""
    row = s['row'].astype(np.int64); col = s['col'].astype(np.int64); P = len(row); tile = f'c{cid}'; d = os.path.join(out, tile)
    by = row // BLOCK; bx = col // BLOCK; order = np.lexsort((col, row, bx, by)); key = np.stack([by, bx], 1)[order]
    starts = np.flatnonzero(np.r_[True, np.any(key[1:] != key[:-1], 1)]); ends = np.r_[starts[1:], P]
    lag = PN.STEPS[PN.lag_of(s['delay'][s['cell']])].astype(int)                       # the delay the fit used for the pixel
    z = s['lidar']; elev = np.where(np.isfinite(z), np.rint(np.where(np.isfinite(z), z, 0) * 100), -99999).astype(np.int64)
    T = s['transform']; blocks = [[int(key[a][0]), int(key[a][1])] for a in starts]
    old = None
    if os.path.exists(os.path.join(out, 'cube_index.json')):
        old = json.load(open(os.path.join(out, 'cube_index.json'))).get(tile)
    if not write:
        if old is None or old['blocks'] != blocks or old['marsh_pixels'] != P or old['nscenes'] != len(days):
            sys.exit(f'{tile}: the cube in {out} is not the one of these stacks; run without --no-cube')
        return old, 0
    os.makedirs(d, exist_ok=True); Y = s['Y']; nbytes = 0; keep = set()
    for a, b in zip(starts, ends):
        idx = order[a:b]; b_r, b_c = int(by[idx[0]]), int(bx[idx[0]])
        data = np.ascontiguousarray(Y[idx][None, :, :], dtype='<i2')                   # [band, pixel, scene]
        hdr = dict(sensor='PlanetScope', tile=tile, block=[b_r, b_c], block_px=BLOCK, pixels=[[int(r), int(c)] for r, c in zip(row[idx], col[idx])],
                   days=days, plat=plat, bands=['ndwi'], scale=SCALE, nodata=PN.NODATA, units='NDWI',
                   lag_min=[int(v) for v in lag[idx]], elev_cm=[None if v == -99999 else int(v) for v in elev[idx]])
        hb = json.dumps(hdr, separators=(',', ':')).encode(); p = os.path.join(d, f'{b_r}_{b_c}.bin'); keep.add(f'{b_r}_{b_c}.bin')
        with open(p + '.tmp', 'wb') as fh:
            fh.write(struct.pack('<I', len(hb))); fh.write(hb); fh.write(data.tobytes())
        os.replace(p + '.tmp', p); nbytes += 4 + len(hb) + data.nbytes
    stale = [f for f in os.listdir(d) if f.endswith('.bin') and f not in keep]          # blocks of an earlier build that no longer hold a marsh pixel
    for f in stale:
        os.remove(os.path.join(d, f))
    entry = dict(crs='EPSG:4326', west=round(float(T[2]), 9), north=round(float(T[5]), 9), dlon=float(T[0]), dlat=float(-T[4]), width=int(s['width']), height=int(s['height']),
                 res_m=3, block_px=BLOCK, nscenes=len(days), marsh_pixels=P, mask=f'complex {cid}: the 3 m pixels inside a Sentinel-2 cell of the marsh', bands='ndwi', built=stamp,
                 source='PlanetScope 8-band surface reflectance (SuperDove), NDWI = (green - NIR) / (green + NIR), usable-data mask applied; the per-date rasters of the Planet Viewer products',
                 blocks=blocks)
    # read three blocks back and compare them with the stack
    for q in (0, len(starts) // 2, len(starts) - 1):
        idx = order[starts[q]:ends[q]]; p = os.path.join(d, f'{int(by[idx[0]])}_{int(bx[idx[0]])}.bin')
        with open(p, 'rb') as fh:
            n = struct.unpack('<I', fh.read(4))[0]; h = json.loads(fh.read(n)); back = np.frombuffer(fh.read(), '<i2').reshape(1, len(h['pixels']), len(h['days']))
        if not (np.array_equal(back[0], Y[idx]) and h['pixels'] == [[int(r), int(c)] for r, c in zip(row[idx], col[idx])] and h['lag_min'] == [int(v) for v in lag[idx]]):
            sys.exit(f'read-back check of {p}: MISMATCH')
    print(f'  {tile}: {len(starts):,} blocks of {BLOCK} x {BLOCK} pixels, {P:,} pixels x {len(days)} scenes, {nbytes / 1e6:.0f} MB, {len(stale)} stale blocks removed; three blocks read back identical', flush=True)
    return entry, nbytes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cube', default=CUBE_DEFAULT, help='folder the pixel-series cube is written to (not a web server)')
    ap.add_argument('--no-cube', action='store_true', help='leave the block files as they are and write the tables only')
    A = ap.parse_args(); t0 = time.time()
    generated = datetime.datetime.now().strftime('%Y-%m-%dT%H:%M:%S'); stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S')
    os.makedirs(A.cube, exist_ok=True); marshes = {}; index = {}; total = 0
    for cid in PN.SITES:
        s = stack_of(cid); m = layer(cid, s)
        print(f"complex {cid} ({m['name']}): {m['ncol']} x {m['nrow']} pixels of 3 m, {m['pixels']:,} marsh pixels, {m['with_level']:,} with a level "
              f"({100 * m['with_level'] / m['pixels']:.1f} %), {m['scenes']} scenes, highest water {m['highest_water_m']} m; {m['image']} {m['bytes'] / 1e6:.2f} MB", flush=True)
        name, days, plat = passes(cid, s, generated)
        entry, nbytes = cube(cid, s, days, plat, A.cube, stamp, write=not A.no_cube); index[f'c{cid}'] = entry; total += nbytes
        m.update(tile=f'c{cid}', passes=name, blocks=len(entry['blocks']), fingerprint=fingerprint(entry), cube_built=entry['built'])
        marshes[str(cid)] = m
        print(f"  {name}: {len(days)} scenes, {int(s['usable'].sum())} in the fit; tile c{cid}: {m['blocks']:,} blocks", flush=True)
    if not A.no_cube:
        json.dump(index, open(os.path.join(A.cube, 'cube_index.json'), 'w'), separators=(',', ':'))
        json.dump(dict(generated=stamp, sensor='PlanetScope', res_m=3, tiles=len(index), block_px=BLOCK, bands=['ndwi'], scale=SCALE, nodata=PN.NODATA,
                       marshes={k: dict(pixels=v['marsh_pixels'], scenes=v['nscenes'], blocks=len(v['blocks'])) for k, v in index.items()},
                       what='NDWI of every delivered PlanetScope scene for every 3 m marsh pixel, arranged by pixel for the Inundation Viewer '
                            '(MassMarsh-Portal-Test, scripts/build_inundation_viewer_planetscope.py). A derived product; no imagery.',
                       attribution=ATTRIBUTION), open(os.path.join(A.cube, 'cube_meta.json'), 'w'), indent=1)
    idx = dict(generated=generated, pixel_m=3, index='NDWI', level0_m=float(PN.GRID[0]), step_m=STEP, none=NONE, outside=OUTSIDE,
               source='TidePixelExplorer/planet_ndwi (RESULTS.md section 44)', attribution=ATTRIBUTION, credit=CREDIT,
               cube=CUBE, block=BLOCK, cube_note='pixel-series blocks on the MassMarsh servers: <cube>c<id>/<block row>_<block col>.bin, rows and columns of the site grid '
                                                 '(row0, col0 of a marsh: where its image starts on that grid)',
               fit=dict(grid_m=[float(v) for v in PN.GRID], r2_min=PN.R2_MIN, rise_min=PN.AMP_MIN, min_above=PN.MIN_ABOVE, min_below=PN.MIN_BELOW, min_per_season=2,
                        growing_months=list(PN.GROWING), dormant_months=list(PN.DORMANT),
                        note='planet_ndwi.fit: NDWI = dry value of the season + slope x (water level - flooding level, where positive); one level and one slope, a dry value '
                             'per season. grid_m: the candidate levels as the float32 numbers of the search.'),
               marshes=marshes)
    json.dump(idx, open(os.path.join(OUT, 'planetscope_index.json'), 'w'), indent=1)
    print(f'planetscope_index.json written; cube {"left as it is" if A.no_cube else f"{total / 1e6:.0f} MB in {A.cube}"} ({time.time() - t0:.0f} s)', flush=True)


if __name__ == '__main__':
    main()
