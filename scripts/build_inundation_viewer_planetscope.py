#!/usr/bin/env python3
"""PlanetScope map layer of the Inundation Viewer (experimental page): the water level at which each 3 m PlanetScope pixel
starts to flood, for the marsh complexes that have PlanetScope scenes (on 2026-12-14 the Great Marsh, complex 3, and
Barnstable Harbor, complex 48).  William Speiser, 2026-12-14 (William: "can you push the maps to the
massmarshviewer.com/experimental tool under a new satellite choice (planetscope)").

Source: TidePixelExplorer/planet_ndwi (planet_ndwi.py; write-up inundation_methods/RESULTS.md section 44). NDWI of the
8-band surface reflectance of every delivered scene on one 3 m longitude / latitude grid per site, the pixels that lie in
a Sentinel-2 cell of the pixel-series cube, and for each a hinge of NDWI against the water level of the marsh's tide
station (one flooding level and one slope, a dry NDWI for March and one for June to September). A level is kept where
the hinge explains half or more of what the season means leave, lifts NDWI by 0.15 or more at the highest water, has
three scenes on each side and does not sit at the end of its range. A first look from few scenes: no scene has water
over the marsh platform, so only low ground has a level.

Output (data/inundation-viewer/m/):
  planetscope_index.json           the marshes that have the layer; per marsh the lattice (west and north edge, pixel
                                   size in degrees, columns, rows), the counts, the scenes used, the coding of the image
                                   and three sums the page checks after decoding it
  c<id>_planetscope_level.png      8-bit grey, one image pixel per 3 m pixel of the lattice (cut to the marsh pixels):
                                   0 = not a marsh pixel, 255 = marsh pixel without a level,
                                   1 ... 254 = level0_m + (value - 1) * step_m, m NAVD88
A derived map only: no imagery and no index values of single scenes are written.
Env Chapter3:  python -u scripts/build_inundation_viewer_planetscope.py
"""
import datetime
import json
import os
import sys

import numpy as np
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(SITE, 'data', 'inundation-viewer', 'm')
PN_DIR = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/planet_ndwi'
sys.path.insert(0, PN_DIR)
import planet_ndwi as PN        # noqa: E402

NAMES = {3: 'Great Marsh', 48: 'Barnstable Harbor'}
STEP = 0.02                     # m: the step of the level search (planet_ndwi.GRID)
NONE, OUTSIDE = 255, 0


def one(cid):
    d = PN.load(cid); f = np.load(f'{PN_DIR}/fit_c{cid}_rho1.0.npz'); row, col = d['row'], d['col']; T = d['transform']      # a, b, c, d, e, f of the affine
    a = f['accept']; L = f['level']; level0 = float(PN.GRID[0]); assert abs(float(PN.GRID[1] - PN.GRID[0]) - STEP) < 1e-6
    r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); nrow, ncol = r1 - r0 + 1, c1 - c0 + 1
    code = np.full((nrow, ncol), OUTSIDE, np.uint8); code[row - r0, col - c0] = NONE
    v = 1 + np.rint((L[a] - level0) / STEP).astype(np.int64); assert v.min() >= 1 and v.max() <= 254, (v.min(), v.max())
    code[row[a] - r0, col[a] - c0] = v.astype(np.uint8)
    name = f'c{cid}_planetscope_level.png'; Image.fromarray(code, mode='L').save(os.path.join(OUT, name), optimize=True)
    back = np.asarray(Image.open(os.path.join(OUT, name))); assert back.dtype == np.uint8 and np.array_equal(back, code)       # the file holds exactly these values
    ref, dep, usable = PN.scene_check(cid); season = d['season'].astype(str)
    hmax = float(np.nanmax(d['H'][PN.lag_of(np.median(d['delay']))][usable])); lv = L[a]
    return dict(id=cid, name=NAMES.get(cid, f'Marsh {cid}'), image=name, ncol=ncol, nrow=nrow,
                west=round(float(T[2] + c0 * T[0]), 9), north=round(float(T[5] + r0 * T[4]), 9), dlon=float(T[0]), dlat=float(-T[4]),
                pixels=int((code != OUTSIDE).sum()), with_level=int(a.sum()), scenes=int(usable.sum()), scenes_march=int((usable & (season == 'dormant')).sum()),
                scenes_june_september=int((usable & (season == 'growing')).sum()), first=str(d['item'][usable][0])[:8], last=str(d['item'][usable][-1])[:8],
                highest_water_m=round(hmax, 2), level_min_m=round(float(lv.min()), 2), level_max_m=round(float(lv.max()), 2), level_median_m=round(float(np.median(lv)), 2),
                check=dict(sum=int(code.astype(np.int64).sum()), none=int((code == NONE).sum()), levels=int(((code > 0) & (code < NONE)).sum())),
                bytes=os.path.getsize(os.path.join(OUT, name)))


def main():
    marshes = {}
    for cid in PN.SITES:
        m = one(cid); marshes[str(cid)] = m
        print(f"complex {cid} ({m['name']}): {m['ncol']} x {m['nrow']} pixels of 3 m, {m['pixels']:,} marsh pixels, {m['with_level']:,} with a level "
              f"({100 * m['with_level'] / m['pixels']:.1f} %), {m['scenes']} scenes, highest water {m['highest_water_m']} m; {m['image']} {m['bytes'] / 1e6:.2f} MB", flush=True)
    idx = dict(generated=datetime.datetime.now().strftime('%Y-%m-%dT%H:%M:%S'), pixel_m=3, index='NDWI', level0_m=float(PN.GRID[0]), step_m=STEP, none=NONE, outside=OUTSIDE,
               source='TidePixelExplorer/planet_ndwi (RESULTS.md section 44)', attribution='Includes copyrighted material of Planet Labs PBC. All rights reserved. Derived map by the MassMarsh project.',
               marshes=marshes)
    json.dump(idx, open(os.path.join(OUT, 'planetscope_index.json'), 'w'), indent=1)
    print('planetscope_index.json written', flush=True)


if __name__ == '__main__':
    main()
