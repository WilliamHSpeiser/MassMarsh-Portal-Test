#!/usr/bin/env python3
"""The weak class of flooding levels for the Inundation Viewer: data/inundation-viewer/m/c<id>_weak_landsat.json for
every marsh that has such pixels, and m/weak_landsat_index.json.
William Speiser, 2026-12-09 (William pointed at a Landsat pixel drawn without a flooding level: "that looks pretty
strong/clear to me ... see if we can make detection better"; after the test: "Yes, weak class").

What it is: the flooding-level layer colours a Landsat pixel when the break of its fitted line (flat, then rising)
passes the rule of the state-wide run: a rise of 0.25 MNDWI at the highest pass and R2 of 0.25. The weak class holds
the pixels that fail that rule and pass a looser one (rise 0.15, R2 0.15; otherwise the same). Tested on nine marshes
and then run for every marsh: about 13 % more Landsat pixels get a level, a little less exact against lidar than the
others (52 % within 15 cm of the ground, the run's levels 58 %; 14 % and 51 % before 2026-12-10, when index readings
outside -1 to 1 began to be read as -1 or +1), with no false levels. Landsat only: the same
loosening makes the Sentinel-2 levels clearly worse. Analysis and write-up: TidePixelExplorer/ma_marshes/ma_weak.py,
detect_rule_test.py and inundation_methods/RESULTS.md section 29.

Nothing is fitted here. The script reads results/landsat/c<id>_weak.npz of ma_weak.py and writes, per marsh and in
the order of the tool's own per-cell table, the level of the weak-class pixels (cm NAVD88, int16, -32768 = the pixel
is not of the weak class). The cell tables of the tool are not touched: the layer adds the weak levels on top.
Checks (the script stops if one fails): every pixel of the weak class is a data cell of the tool's Landsat grid of
its marsh and has no flooding level in the tool's cell table; and the levels of the run, read through the same
geometry, equal the tool's own (the same pixel in both).

Run after ma_weak.py and after scripts/build_inundation_viewer_marshes.py, in the Chapter3 environment:
    python -u scripts/build_inundation_viewer_weak.py
"""
import base64
import json
import os
import time

import numpy as np
import pandas as pd

from build_inundation_viewer_trend import DATA, MA, tool_grid

RISE_WEAK, R2_WEAK, RISE_RUN, R2_RUN = 0.15, 0.15, 0.25, 0.25      # as ma_weak.py and ma_run.py


def main():
    stamp = time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()); b64 = lambda a: base64.b64encode(a.tobytes()).decode(); marshes = {}; worst = 0.0; compared = 0; nbytes = 0; level_pixels = 0
    ids = sorted(int(f[1:-9]) for f in os.listdir(f'{MA}/results/landsat') if f.endswith('_weak.npz'))
    # share within 15 cm of the lidar ground, all ground with lidar, every marsh: the line "every marsh" of ma_weak_summary.txt
    W = pd.read_csv(f'{MA}/ma_weak_summary.csv'); share = lambda tag: int(round(float((W[f'{tag}_all_within15'] * W[f'{tag}_all_n']).sum() / W[f'{tag}_all_n'].sum())))
    for cid in ids:
        w = np.load(f'{MA}/results/landsat/c{cid}_weak.npz')['start_weak'].astype(float); run = np.load(f'{MA}/results/landsat/c{cid}.npz')['start'].astype(float)
        assert not (np.isfinite(w) & np.isfinite(run)).any(), f'marsh {cid}: a pixel has a level of the run and one of the weak class'
        level_pixels += int(np.isfinite(run).sum()); use = np.flatnonzero(np.isfinite(w) | np.isfinite(run))
        if not np.isfinite(w).any():
            continue
        if not (os.path.exists(f'{DATA}/m/c{cid}_grid_landsat.json') or cid == 3):
            print(f'marsh {cid}: {int(np.isfinite(w).sum())} weak pixels, and the tool has no Landsat grid for it: left out', flush=True); continue
        z = np.load(f'{MA}/data/landsat/c{cid}.npz', allow_pickle=True); g, bits, start = tool_grid(cid); dx, dy = g['footprint_offset_m']; res = g['res']; off = z['footprint_offset']; assert abs(float(z['res']) - res) < 1e-9
        E = float(z['e0']) + float(off[0]) + (z['ii'][use] + 0.5) * res; N = float(z['n1']) + float(off[1]) - (z['jj'][use] + 0.5) * res
        fi = (E - dx - g['e0']) / res - 0.5; fj = (g['n1'] + dy - N) / res - 0.5; i = np.rint(fi).astype(int); j = np.rint(fj).astype(int)
        assert np.abs(fi - i).max() < 1e-6 and np.abs(fj - j).max() < 1e-6, f'marsh {cid}: a pixel centre is not a footprint centre of the tool grid'
        assert (i >= 0).all() and (i < g['ncol']).all() and (j >= 0).all() and (j < g['nrow']).all() and bits[j, i].all(), f'marsh {cid}: a pixel is not a data cell of the tool grid'
        rank = (np.cumsum(bits.ravel()) - 1)[j * g['ncol'] + i]; assert len(np.unique(rank)) == len(rank)
        a, b = start[rank], run[use]; both = np.isfinite(a) & np.isfinite(b)
        assert (np.isfinite(a) == np.isfinite(b)).all(), f'marsh {cid}: a flooding level of the run is in one table and not in the other'      # so every weak pixel has no level in the tool's table
        if both.any():
            worst = max(worst, float(np.abs(a[both] - b[both]).max())); compared += int(both.sum())
        n = int(bits.sum()); out = np.full(n, -32768, '<i2'); k = np.isfinite(w[use]); out[rank[k]] = np.clip(np.rint(100 * w[use][k]), -32000, 32000).astype('<i2')
        doc = dict(sensor='Landsat', complex=cid, generated=stamp, cells=n, weak=int(k.sum()), weak_cm_int16=b64(out),
                   note='in the order of the cells that hold data (as c<id>_cells_landsat.json). weak_cm_int16: the flooding level of a pixel of the weak class, cm NAVD88; -32768 = the pixel is not of the weak class. '
                        f'Weak class: no level under the rule of the run (rise {RISE_RUN} MNDWI, R2 {R2_RUN}) and one under rise {RISE_WEAK}, R2 {R2_WEAK}.')
        path = f'{DATA}/m/c{cid}_weak_landsat.json'; json.dump(doc, open(path, 'w'), separators=(',', ':')); nbytes += os.path.getsize(path); marshes[str(cid)] = int(k.sum())
    assert worst <= 0.0051, f'the levels of the run differ by {100 * worst:.1f} cm between the analysis and the tool tables'
    index = dict(generated=stamp, sensor='Landsat', rule=dict(rise=RISE_WEAK, r2=R2_WEAK, run_rise=RISE_RUN, run_r2=R2_RUN), pixels=int(sum(marshes.values())), level_pixels=level_pixels,
                 within_15cm_of_lidar_pct=dict(weak=share('weak'), run=share('level')), source='TidePixelExplorer/ma_marshes/ma_weak.py; inundation_methods/RESULTS.md section 29', marshes=marshes)
    json.dump(index, open(f'{DATA}/m/weak_landsat_index.json', 'w'), separators=(',', ':'))
    print(f'{len(marshes)} marshes with pixels of the weak class: {index["pixels"]:,} pixels (the run gave {level_pixels:,} pixels a level in the {len(ids)} marshes read)')
    print(f'checked against the tool tables: every weak pixel is a data cell of its marsh\'s Landsat grid without a level there; levels of the run compared on {compared:,} pixels, largest difference {100 * worst:.2f} cm')
    print(f'wrote {len(marshes)} files c<id>_weak_landsat.json ({nbytes / 1024:.0f} kB) and weak_landsat_index.json in {DATA}/m/')


if __name__ == '__main__':
    main()
