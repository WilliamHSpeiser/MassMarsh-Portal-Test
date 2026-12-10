#!/usr/bin/env python3
"""Independent read of one pixel of the Inundation Viewer, to compare with what the page plots.
William Speiser, 2026-12-06.

Given a sensor and the latitude / longitude the page shows for a selected pixel, this script works out by itself which
cube cell holds that spot, downloads that block from the MassMarsh server, joins every clear pass to the water-level
table (<work>/levels_<sensor>.csv, the unrounded table written by build_inundation_viewer_data.py) and prints
  - where the cell is (tile, row, column, block; centre of the true footprint),
  - the number of points and a SHA-256 of the whole series written as integers
    day:platform:second-of-day:h_pred mm:h_obs mm:every stored band as the cube holds it (index x 10000; radar dB x 100;
    n = no value; since 2026-12-10 an index outside -1 to 1 counts as -1 or +1, as the page reads it)
    ... (the page computes the same digest in the browser console: see the comment at the end of this file),
  - a few sample rows,
and, with --ee N (Landsat only), reads the same ground pixel straight from the original scenes on Earth Engine for N of
the passes and compares the three indices.

Sentinel-1 (radar): the block is read from pixel_cube_s1/ on the server like the others. With --stack DIR it is also
compared, pass by pass, with the arrays the cube was cut from (<DIR>/{vv,vh,vv3,vh3}.npy, one column per 10 m cell of
the grid in set_calibration/great_marsh_dem/cache/grid.npz), which checks the cube build and the copy to the server.

It does not import the page's code or the build script, so agreement means two separate implementations agree.
Env Chapter3:  python scripts/check_inundation_viewer_series.py --sensor landsat --lat 42.740216 --lon -70.840883 --ee 6
               python scripts/check_inundation_viewer_series.py --sensor sentinel1 --lat 42.720349 --lon -70.818984 \
                      --stack /home/williamcoast/Desktop/Projects/TidePixelExplorer/s1_stack
"""
import argparse
import hashlib
import json
import re
import struct
import urllib.request

import numpy as np
import pandas as pd
from pyproj import Transformer

WORK = '/home/williamcoast/Desktop/Projects/TidePixelExplorer'
SERVER = 'https://marsh01.ecs.umass.edu/share/massmarsh_rs/'
SENSORS = {   # cube folder, pixel size, offset of the true footprint from the lattice cell (east, north), repeat-listing rule
    'landsat': ('pixel_cube/', 30.0, (15.0, -15.0), 'first_listing'),
    'sentinel2': ('pixel_cube_s2/', 20.0, (0.0, 0.0), 'first_valid'),
    'sentinel1': ('pixel_cube_s1/', 10.0, (0.0, 0.0), 'first_valid'),
}
S1_GRID_NPZ = ('/home/williamcoast/Desktop/Projects/UMass_SaltMarsh/Data/Accretion_Correlations/set_calibration/'
               'great_marsh_dem/cache/grid.npz')     # the 10 m cells of the complex: rows, cols, x0 (west edge), y1 (north edge)
TILE_M = 30000.0
LANDSAT_BANDS = {5: ('SR_B2', 'SR_B3', 'SR_B4', 'SR_B5'), 7: ('SR_B2', 'SR_B3', 'SR_B4', 'SR_B5'),
                 8: ('SR_B3', 'SR_B4', 'SR_B5', 'SR_B6'), 9: ('SR_B3', 'SR_B4', 'SR_B5', 'SR_B6')}     # green, red, nir, swir1


def r3mm(v):
    """Level in mm as the page sees it: the table is published rounded to 3 decimals."""
    return 'n' if not np.isfinite(v) else str(int(round(round(float(v), 3) * 1000)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sensor', choices=sorted(SENSORS), default='landsat')
    ap.add_argument('--lat', type=float, required=True); ap.add_argument('--lon', type=float, required=True)
    ap.add_argument('--ee', type=int, default=0, help='Landsat: compare this many passes with the original scenes on Earth Engine')
    ap.add_argument('--stack', default='', help='Sentinel-1: folder of the [pass, cell] arrays the cube was cut from; compares the block with them')
    A = ap.parse_args()
    cube, res, (dx, dy), rule = SENSORS[A.sensor]

    to_utm = Transformer.from_crs(4326, 32619, always_xy=True); to_ll = Transformer.from_crs(32619, 4326, always_xy=True)
    E, N = to_utm.transform(A.lon, A.lat)
    El, Nl = E - dx, N - dy                                  # the same spot on the cube lattice
    xi, yi = int(np.floor(El / TILE_M)), int(np.floor(Nl / TILE_M))
    col, row = int(np.floor((El - xi * TILE_M) / res)), int(np.floor(((yi + 1) * TILE_M - Nl) / res))
    tile = f'z19_x{xi}_y{yi}'; block = f'{row // 8}_{col // 8}'
    cE, cN = xi * TILE_M + (col + 0.5) * res + dx, (yi + 1) * TILE_M - (row + 0.5) * res + dy
    clon, clat = to_ll.transform(cE, cN)
    print(f'{A.sensor}: tile {tile}, row {row}, col {col}, block {block}; footprint centre {clat:.6f}, {clon:.6f} (UTM 19N {cE:.1f} E, {cN:.1f} N)')

    raw = urllib.request.urlopen(f'{SERVER}{cube}{tile}/{block}.bin', timeout=60).read()
    n = struct.unpack('<I', raw[:4])[0]; h = json.loads(raw[4:4 + n])
    a = np.frombuffer(raw[4 + n:], '<i2').reshape(len(h['bands']), len(h['pixels']), len(h['days']))
    pi = [i for i, rc in enumerate(h['pixels']) if rc == [row, col]]
    if not pi:
        raise SystemExit('the block holds no such pixel')
    v = a[:, pi[0], :]                                       # [band, scene]
    lv = pd.read_csv(f'{WORK}/levels_{A.sensor}.csv'); lv['plat'] = lv['plat'].astype(str)
    lv = lv.set_index(['day', 'plat'])
    rows = []; seen = {}
    for k, (day, plat) in enumerate(zip(h['days'], h['plat'])):
        key = (day, str(plat)); prev = seen.get(key)
        if prev and (rule == 'first_listing' or prev == 2):
            continue
        ok = v[:, k] != h['nodata']
        seen[key] = 2 if ok.any() else 1
        if not ok.any():
            continue
        L = lv.loc[key]
        if A.sensor == 'landsat' and int(L.north_pixel) == 1:
            continue
        sod = int(round(L.sec - (441763200 + day * 86400)))
        rows.append(dict(day=day, plat=plat, sod=sod, h_pred=L.h_pred, h_obs=L.h_obs, **{b: int(v[i, k]) for i, b in enumerate(h['bands'])}))
    df = pd.DataFrame(rows).sort_values(['day', 'sod']).reset_index(drop=True)
    bands = list(h['bands']); nd = int(h['nodata'])
    # what the page plots: an index outside -1 to 1 is read as -1 or +1 (since 2026-12-10); radar brightness is taken as stored
    lim = int(h['scale']) if A.sensor in ('landsat', 'sentinel2') else None; shown = (lambda x: x if lim is None else max(-lim, min(lim, x)))
    outside = 0 if lim is None else int(sum(1 for r in df.to_dict('records') for b in bands if r[b] != nd and abs(r[b]) > lim))
    canon = ','.join(':'.join([str(r['day']), str(r['plat']), str(r['sod']), r3mm(r['h_pred']), r3mm(r['h_obs'])]
                              + ['n' if r[b] == nd else str(shown(r[b])) for b in bands]) for r in df.to_dict('records'))
    if lim is not None:
        print(f'{outside} stored index values outside -1 to 1 (read as -1 or +1 in the digest, as the page does; the table below shows them as stored)')
    print(f'{len(df)} points; bands {bands}; sha256 {hashlib.sha256(canon.encode()).hexdigest()}')
    df['date'] = (np.datetime64('1984-01-01') + df.day.values.astype('timedelta64[D]')).astype(str)
    print(df.iloc[[i for i in (0, 50, 150, 250, 350, len(df) - 1) if i < len(df)]][['date', 'plat', 'sod', 'h_pred', 'h_obs'] + bands].to_string())

    if A.stack and A.sensor == 'sentinel1':
        # the same cell in the arrays the cube was cut from: its column is found from the 10 m grid, not from the cube
        g = np.load(S1_GRID_NPZ)
        gr, gc = int(np.floor((float(g['y1']) - N) / res)), int(np.floor((E - float(g['x0'])) / res))
        cell = np.flatnonzero((g['rows'] == gr) & (g['cols'] == gc))
        if cell.size != 1:
            raise SystemExit(f'grid row {gr}, col {gc} is not a cell of the complex')
        ps = pd.read_csv(f'{A.stack}/passes.csv')
        pday = (pd.to_datetime(ps.time_ms, unit='ms').values.astype('datetime64[D]') - np.datetime64('1984-01-01')).astype(int)
        where = {(int(d), str(p)): i for i, (d, p) in enumerate(zip(pday, ps.platform.astype(str)))}
        at = [where[(int(d), str(p))] for d, p in zip(h['days'], h['plat'])]
        worst = 0
        for i, b in enumerate(bands):
            col = np.load(f'{A.stack}/{b}.npy', mmap_mode='r')[:, int(cell[0])]      # one column, read through a memory map
            worst = max(worst, int(np.abs(col[at].astype(np.int64) - v[i].astype(np.int64)).max()))
        print(f'against the stack ({A.stack}), grid row {gr}, col {gc}, cell {int(cell[0])}: {len(at)} passes x {len(bands)} bands, '
              f'largest difference {worst} (in units of 0.01 dB; 0 = identical)')

    if A.ee and A.sensor == 'landsat':
        import ee
        ee.Initialize(project='massmarsh', opt_url='https://earthengine-highvolume.googleapis.com')
        sc = pd.read_csv(f'{WORK}/scene_times_landsat.csv'); sc = sc[sc.tile == tile].sort_values('sec').drop_duplicates(['day', 'plat'])   # first scene row of each pass
        sc = sc.set_index(['day', 'plat'])
        pick = df.iloc[np.linspace(0, len(df) - 1, A.ee).round().astype(int)]
        pt = ee.Geometry.Point([cE, cN], 'EPSG:32619')
        worst = 0
        for r in pick.itertuples():
            sid = sc.loc[(r.day, int(r.plat))].scene_id
            sat, pr, date, tier = re.match(r'(L[A-Z]\d\d)_L2SP_(\d{6})_(\d{8})_\d{8}_02_(T\d)', sid).groups()
            img = ee.Image(f'LANDSAT/{sat}/C02/{tier}_L2/{sat}_{pr}_{date}')
            gb, rb, nb, sb = LANDSAT_BANDS[int(r.plat)]
            d = img.select([gb, rb, nb, sb]).reduceRegion(ee.Reducer.first(), pt, crs=img.select(gb).projection()).getInfo()
            g, rd, nr, sw = (np.float32(d[b]) * np.float32(0.0000275) - np.float32(0.2) for b in (gb, rb, nb, sb))
            idx = [int(np.clip(np.round(x * 10000), -32767, 32767)) for x in ((g - sw) / (g + sw), (g - nr) / (g + nr), (nr - rd) / (nr + rd))]
            diff = max(abs(idx[0] - r.mndwi), abs(idx[1] - r.ndwi), abs(idx[2] - r.ndvi)); worst = max(worst, diff)
            print(f'  {r.date} L{r.plat} {sid}: cube mndwi/ndwi/ndvi {r.mndwi}/{r.ndwi}/{r.ndvi}; Earth Engine at the footprint centre {idx[0]}/{idx[1]}/{idx[2]}; largest difference {diff}')
        print(f'largest difference over {len(pick)} passes: {worst} (in units of 0.0001)')


if __name__ == '__main__':
    main()

# The same digest in the browser console of the Inundation Viewer (massmarsh/tool-inundation.js, experimental page), with the pixel selected
# (bands and their scale: Landsat and Sentinel-2  ['mndwi', 'ndwi', 'ndvi'], 10000;  Sentinel-1  ['vv', 'vh', 'vv3', 'vh3'], 100):
#   (async () => { const se = InundationViewer.state.series, bands = ['mndwi', 'ndwi', 'ndvi'], scale = 10000;
#     const canon = se.pts.map(p => [p.day, p.plat, p.sod, Math.round(p.hPred * 1000), p.hObs === null ? 'n' : Math.round(p.hObs * 1000)]
#       .concat(bands.map(b => p.v[b] === undefined ? 'n' : Math.round(p.v[b] * scale))).join(':')).join(',');
#     const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canon));
#     return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join(''); })()
