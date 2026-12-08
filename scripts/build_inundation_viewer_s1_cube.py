#!/usr/bin/env python3
"""Sentinel-1 pixel-series cube of the Great Marsh for the Inundation Viewer (massmarsh/tool-inundation.js).
William Speiser, 2026-12-06.

Writes the radar history of every 10 m cell of marsh complex 3 in the block format of the MassMarsh pixel cubes, so the
page reads it with the reader it already has:
    <out>/<tile>/<block row>_<block col>.bin   uint32 header length, JSON header, int16 [band][pixel][pass]
    <out>/cube_index.json                      per tile: bounds, build stamp, list of blocks
Tiles are the 30 km UTM 19N tiles of the other cubes (z19_x11_y157, z19_x11_y158); a block is 8 x 8 cells (80 m).
Bands (dB x 100, -32768 = no data):
    vv, vh      the single 10 m cell (nearest Sentinel-1 GRD pixel; scripts/inundation_viewer_s1_pull.py)
    vv3, vh3    mean of the 3 x 3 cells around it, taken in linear power and turned back into dB
Passes: one per platform and orbit (the two slices of a pass are merged), keyed by day (days since 1984-01-01) and
platform letter like the other cubes; the pass time, orbit and water level are in data/inundation-viewer/
levels_sentinel1.json (scripts/build_inundation_viewer_data.py --sensors sentinel1).

Input: the [pass, cell] arrays and passes.csv made from the pulled slices by
/home/williamcoast/Desktop/Projects/TidePixelExplorer/inundation_methods/s1_stack.py (the same arrays the method
comparison in inundation_methods/RESULTS.md, section 6, was run on).

The cube is written to the work folder, NOT to a web server. It goes on the marsh01 web share (as pixel_cube_s1/) only
when William copies it or approves the copy; MassMarsh data never go to a third-party host.

Memory: the four arrays are read whole (2.4 GB). Single process, about a minute.
Env Chapter3:  python -u scripts/build_inundation_viewer_s1_cube.py [--stack DIR] [--out DIR]
"""
import argparse
import datetime
import json
import os
import struct
import sys
import time

import numpy as np
import pandas as pd

WORK = '/home/williamcoast/Desktop/Projects/TidePixelExplorer'
GRID_NPZ = ('/home/williamcoast/Desktop/Projects/UMass_SaltMarsh/Data/Accretion_Correlations/set_calibration/'
            'great_marsh_dem/cache/grid.npz')
TILE_M = 30000.0
RES = 10.0
BLOCK = 8
BANDS = ['vv', 'vh', 'vv3', 'vh3']
SCALE = 100
NODATA = -32768
EPOCH = np.datetime64('1984-01-01')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--stack', default=f'{WORK}/s1_stack')
    ap.add_argument('--out', default=f'{WORK}/s1_cube/pixel_cube_s1')
    A = ap.parse_args()
    t0 = time.time()
    g = np.load(GRID_NPZ); rows, cols = g['rows'].astype(np.int64), g['cols'].astype(np.int64); x0, y1 = float(g['x0']), float(g['y1'])
    ps = pd.read_csv(f'{A.stack}/passes.csv')
    when = pd.to_datetime(ps.time_ms, unit='ms')
    days = (when.values.astype('datetime64[D]') - EPOCH).astype(int)
    plat = ps.platform.astype(str).tolist()
    if len(set(zip(days.tolist(), plat))) != len(ps):
        sys.exit('two passes of one platform on one day: the (day, platform) key of the cube format would not be unique')
    arr = {b: np.load(f'{A.stack}/{b}.npy') for b in BANDS}          # [pass, cell] int16, read whole (4 x 0.6 GB)
    P = len(rows)
    assert all(a.shape == (len(ps), P) for a in arr.values()), 'stack arrays do not match passes.csv and the cell list'
    # where each cell sits in the tile / block layout of the cubes (cell centre decides, as in the page's cellAddress)
    ec = x0 + (cols + 0.5) * RES; nc = y1 - (rows + 0.5) * RES
    xi = np.floor(ec / TILE_M).astype(np.int64); yi = np.floor(nc / TILE_M).astype(np.int64)
    tcol = np.floor((ec - xi * TILE_M) / RES).astype(np.int64); trow = np.floor(((yi + 1) * TILE_M - nc) / RES).astype(np.int64)
    by = trow // BLOCK; bx = tcol // BLOCK
    order = np.lexsort((tcol, trow, bx, by, yi, xi))
    key = np.stack([xi, yi, by, bx], 1)[order]
    starts = np.flatnonzero(np.r_[True, np.any(key[1:] != key[:-1], 1)]); ends = np.r_[starts[1:], len(order)]
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S')
    index = {}; nbytes = 0
    for s, e in zip(starts, ends):
        idx = order[s:e]
        tile = f'z19_x{int(xi[idx[0]])}_y{int(yi[idx[0]])}'
        b_r, b_c = int(by[idx[0]]), int(bx[idx[0]])
        data = np.stack([arr[b][:, idx].T for b in BANDS]).astype('<i2')          # [band, pixel, pass]
        hdr = dict(sensor='S1', tile=tile, block=[b_r, b_c], pixels=[[int(r), int(c)] for r, c in zip(trow[idx], tcol[idx])],
                   days=days.tolist(), plat=plat, bands=BANDS, scale=SCALE, nodata=NODATA, units='dB')
        hb = json.dumps(hdr, separators=(',', ':')).encode()
        d = os.path.join(A.out, tile); os.makedirs(d, exist_ok=True)
        p = os.path.join(d, f'{b_r}_{b_c}.bin')
        with open(p + '.tmp', 'wb') as fh:
            fh.write(struct.pack('<I', len(hb))); fh.write(hb); fh.write(data.tobytes())
        os.replace(p + '.tmp', p)
        nbytes += 4 + len(hb) + data.nbytes
        T = index.setdefault(tile, dict(crs='EPSG:32619', bounds=[int(xi[idx[0]]) * TILE_M, int(yi[idx[0]]) * TILE_M, (int(xi[idx[0]]) + 1) * TILE_M, (int(yi[idx[0]]) + 1) * TILE_M],
                                        transform=[RES, 0, int(xi[idx[0]]) * TILE_M, 0, -RES, (int(yi[idx[0]]) + 1) * TILE_M], res=RES, npix=int(TILE_M / RES),
                                        nscenes=len(ps), marsh_pixels=0, mask='complex 3 (Great Marsh)', bands='+'.join(BANDS), built=stamp,
                                        source='COPERNICUS/S1_GRD, IW, VV+VH, 10 m; nearest pixel on the 10 m UTM 19N grid', blocks=[]))
        T['blocks'].append([b_r, b_c]); T['marsh_pixels'] += len(idx)
    with open(os.path.join(A.out, 'cube_index.json'), 'w') as fh:
        json.dump(index, fh, separators=(',', ':'))
    nb = sum(len(T['blocks']) for T in index.values())
    print(f'{P} cells, {len(ps)} passes ({when.min():%Y-%m-%d} to {when.max():%Y-%m-%d}), bands {BANDS}: {nb} blocks in tiles '
          f'{ {t: len(T["blocks"]) for t, T in index.items()} }, {nbytes / 1e9:.2f} GB -> {A.out} ({time.time() - t0:.0f} s)')
    # read one block back and compare it with the arrays
    s, e = starts[len(starts) // 2], ends[len(starts) // 2]; idx = order[s:e]
    p = os.path.join(A.out, f'z19_x{int(xi[idx[0]])}_y{int(yi[idx[0]])}', f'{int(by[idx[0]])}_{int(bx[idx[0]])}.bin')
    with open(p, 'rb') as fh:
        n = struct.unpack('<I', fh.read(4))[0]; h = json.loads(fh.read(n)); d = np.frombuffer(fh.read(), '<i2').reshape(len(BANDS), len(h['pixels']), len(h['days']))
    same = all(np.array_equal(d[k], arr[b][:, idx].T) for k, b in enumerate(BANDS)) and h['pixels'] == [[int(r), int(c)] for r, c in zip(trow[idx], tcol[idx])]
    print(f'read-back check of {p}: {"identical to the arrays" if same else "MISMATCH"}')
    return 0 if same else 1


if __name__ == '__main__':
    sys.exit(main())
