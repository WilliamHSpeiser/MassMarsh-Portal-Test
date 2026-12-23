#!/usr/bin/env python3
"""The weak class of flooding levels for the Inundation Viewer, Landsat and Sentinel-2:
data/inundation-viewer/m/c<id>_weak_<satellite>.json for every marsh that has such pixels, and
m/weak_<satellite>_index.json.
William Speiser, 2026-12-09 (William pointed at a Landsat pixel drawn without a flooding level: "that looks pretty
strong/clear to me ... see if we can make detection better"; after the test: "Yes, weak class"); the upturn rule and
Sentinel-2 since 2026-12-22 ("expand out any improvements you can to fill more pixels for the tide delay maps": the
delay layer draws a pixel only where it has a flooding level).

The flooding-level layer colors a pixel when the break of its fitted line (flat, then rising) passes the rule of the
state-wide run: a rise of 0.25 MNDWI at the highest pass and R2 of 0.25. Two rules find a level for others:
  looser rule   Landsat only: the same line with a rise of 0.15 and R2 of 0.15 (TidePixelExplorer/ma_marshes/
                ma_weak.py; RESULTS.md section 29). The same loosening makes the Sentinel-2 levels clearly worse.
  upturn rule   both satellites, asked where the others give no level: nearly every pass with water above the level
                reads wetter than the pixel's dry value of the same month (ma_marshes/ma_steady.py, the rule of the
                PlanetScope layer: planet_cube/steady_rise.py).
Both kinds are of the weak class: a level, less exact than the others.

Nothing is fitted here. The script reads results/<satellite>/c<id>_weak.npz and c<id>_steady.npz and writes, per marsh
and in the order of the tool's own per-cell table, the level of the weak-class pixels (cm NAVD88, int16, -32768 = the
pixel is not of the weak class) and, where a marsh has both kinds, one bit per pixel: 1 = by the upturn rule. The cell
tables of the tool are not touched: the layer adds the weak levels on top.
Checks (the script stops if one fails): every pixel of the weak class is a data cell of the tool's grid of its marsh
and has no flooding level in the tool's cell table; no pixel has a level by two rules; and the levels of the run, read
through the same geometry, equal the tool's own (the same pixel in both).

Run after ma_weak.py, ma_steady.py and scripts/build_inundation_viewer_marshes.py, in the Chapter3 environment:
    python -u scripts/build_inundation_viewer_weak.py
"""
import base64
import json
import os
import sys
import time

import numpy as np
import pandas as pd

from build_inundation_viewer_trend import DATA, MA, tool_grid

sys.path[:0] = [MA, os.path.join(os.path.dirname(MA), 'planet_cube')]
import ma_steady as MS                               # noqa: E402  (the scale of the upturn rule)
import steady_rise as SR                             # noqa: E402  (its limits)

RISE_WEAK, R2_WEAK, RISE_RUN, R2_RUN = 0.15, 0.15, 0.25, 0.25      # as ma_weak.py and ma_run.py
LABEL = {'landsat': 'Landsat', 'sentinel2': 'Sentinel-2'}


def b64(a):
    return base64.b64encode(a.tobytes()).decode()


def levels_of(cid, sensor):
    """the levels of a marsh in the order of the analysis: of the run, of the looser rule, of the upturn rule (nan: none)"""
    d = f'{MA}/results/{sensor}/c{cid}'; run = np.load(f'{d}.npz')['start'].astype(float); none = np.full(len(run), np.nan)
    loose = np.load(f'{d}_weak.npz')['start_weak'].astype(float) if sensor == 'landsat' and os.path.exists(f'{d}_weak.npz') else none; up = np.load(f'{d}_steady.npz')['start_steady'].astype(float) if os.path.exists(f'{d}_steady.npz') else none
    assert (np.isfinite(run).astype(int) + np.isfinite(loose) + np.isfinite(up)).max(initial=0) <= 1, f'marsh {cid}, {sensor}: a pixel has a level by two rules'
    return run, loose, up


def within15(table, tag):
    """share of the levels within 15 cm of the lidar ground, every marsh, all ground with lidar (a summary table of ma_weak.py or ma_steady.py)"""
    n = table[f'{tag}_all_n']; return int(round(float((table[f'{tag}_all_within15'] * n).sum() / n.sum())))


def build(sensor):
    stamp = time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime()); marshes = {}; worst = 0.0; compared = nbytes = level_pixels = n_up = 0; S = pd.read_csv(f'{MA}/ma_steady_summary.csv'); S = S[S.sensor == sensor]
    for cid in sorted(int(f[1:-4]) for f in os.listdir(f'{MA}/results/{sensor}') if f[1:-4].isdigit()):
        run, loose, up = levels_of(cid, sensor); w = np.where(np.isfinite(loose), loose, up); level_pixels += int(np.isfinite(run).sum()); use = np.flatnonzero(np.isfinite(w) | np.isfinite(run)); path = f'{DATA}/m/c{cid}_weak_{sensor}.json'
        if not np.isfinite(w).any():
            if os.path.exists(path):
                os.remove(path)
            continue
        if not (os.path.exists(f'{DATA}/m/c{cid}_grid_{sensor}.json') or cid == 3):
            print(f'marsh {cid}: {int(np.isfinite(w).sum())} weak pixels, and the tool has no {LABEL[sensor]} grid for it: left out', flush=True); continue
        z = np.load(f'{MA}/data/{sensor}/c{cid}.npz', allow_pickle=True); g, bits, start = tool_grid(cid, sensor); dx, dy = g['footprint_offset_m']; res = g['res']; off = z['footprint_offset']; assert abs(float(z['res']) - res) < 1e-9
        E = float(z['e0']) + float(off[0]) + (z['ii'][use] + 0.5) * res; N = float(z['n1']) + float(off[1]) - (z['jj'][use] + 0.5) * res
        fi = (E - dx - g['e0']) / res - 0.5; fj = (g['n1'] + dy - N) / res - 0.5; i = np.rint(fi).astype(int); j = np.rint(fj).astype(int)
        assert np.abs(fi - i).max() < 1e-6 and np.abs(fj - j).max() < 1e-6, f'marsh {cid}: a pixel center is not a footprint center of the tool grid'
        assert (i >= 0).all() and (i < g['ncol']).all() and (j >= 0).all() and (j < g['nrow']).all() and bits[j, i].all(), f'marsh {cid}: a pixel is not a data cell of the tool grid'
        rank = (np.cumsum(bits.ravel()) - 1)[j * g['ncol'] + i]; assert len(np.unique(rank)) == len(rank)
        a, b = start[rank], run[use]; both = np.isfinite(a) & np.isfinite(b)
        assert (np.isfinite(a) == np.isfinite(b)).all(), f'marsh {cid}: a flooding level of the run is in one table and not in the other'      # so every weak pixel has no level in the tool's table
        if both.any():
            worst = max(worst, float(np.abs(a[both] - b[both]).max())); compared += int(both.sum())
        n = int(bits.sum()); out = np.full(n, -32768, '<i2'); k = np.isfinite(w[use]); out[rank[k]] = np.clip(np.rint(100 * w[use][k]), -32000, 32000).astype('<i2'); by_up = np.zeros(n, bool); by_up[rank[np.isfinite(up[use])]] = True; u = int(by_up.sum())
        doc = dict(sensor=LABEL[sensor], complex=cid, generated=stamp, cells=n, weak=int(k.sum()), upturn=u, weak_cm_int16=b64(out),
                   note=f'in the order of the cells that hold data (as c<id>_cells_{sensor}.json). weak_cm_int16: the flooding level of a pixel of the weak class, cm NAVD88; -32768 = the pixel is not of the weak class. '
                        f'Weak class: no level under the rule of the run (rise {RISE_RUN} MNDWI, R2 {R2_RUN}) and one under a looser rule (rise {RISE_WEAK}, R2 {R2_WEAK}; Landsat only) or under the upturn rule. '
                        'upturn: how many of them have it from the upturn rule; upturn_bits, only where some have and some have not: a bit per cell, the first cell the highest bit of the first byte.')
        if 0 < u < k.sum():
            doc['upturn_bits'] = b64(np.packbits(by_up))
        json.dump(doc, open(path, 'w'), separators=(',', ':')); nbytes += os.path.getsize(path); marshes[str(cid)] = int(k.sum()); n_up += u
    assert worst <= 0.0051, f'the levels of the run differ by {100 * worst:.1f} cm between the analysis and the tool tables'
    share = dict(run=within15(S, 'level'), upturn=within15(S, 'steady'))
    if sensor == 'landsat':
        share['weak'] = within15(pd.read_csv(f'{MA}/ma_weak_summary.csv'), 'weak')
    index = dict(generated=stamp, sensor=LABEL[sensor], rule=dict(rise=RISE_WEAK, r2=R2_WEAK, run_rise=RISE_RUN, run_r2=R2_RUN) if sensor == 'landsat' else None,
                 upturn=dict(SR.RULE, mhw_ref_m=MS.MHW_REF, reach_ref_m=MS.REACH_REF, step_m=MS.STEP, by_chance_pct=round(100 * float(S.chance.sum() / S.steady.sum()), 1)), pixels=int(sum(marshes.values())), upturn_pixels=n_up, level_pixels=level_pixels,
                 within_15cm_of_lidar_pct=share, source='TidePixelExplorer/ma_marshes/ma_weak.py (inundation_methods/RESULTS.md section 29) and ma_steady.py', marshes=marshes)
    json.dump(index, open(f'{DATA}/m/weak_{sensor}_index.json', 'w'), separators=(',', ':'))
    print(f'{LABEL[sensor]}: {len(marshes)} marshes with pixels of the weak class: {index["pixels"]:,} pixels, {n_up:,} of them by the upturn rule (the run gave {level_pixels:,} pixels a level); within 15 cm of the lidar ground: {share}')
    print(f'   checked against the tool tables: every weak pixel is a data cell of its marsh without a level there; levels of the run compared on {compared:,} pixels, largest difference {100 * worst:.2f} cm')
    print(f'   wrote {len(marshes)} files c<id>_weak_{sensor}.json ({nbytes / 1024:.0f} kB) and weak_{sensor}_index.json in {DATA}/m/', flush=True)


if __name__ == '__main__':
    for s in LABEL:
        build(s)
