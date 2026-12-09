#!/usr/bin/env python3
"""The "Change since 1984" map layers of the Inundation Viewer: data/inundation-viewer/m/c<id>_trend_landsat.json for
every marsh with a result, and m/trend_landsat_index.json.
William Speiser, 2026-12-09 (William: "Yes, trend layer", and: "I also want a layer that just says a increasing, no
change, decreasing ... since it hard to know how accurate the actual changes detected are").

What the layers show: for every Landsat pixel that follows the tide, how the water level at which it floods has
drifted since 1984, in cm per decade. The drift is fitted inside each Landsat satellite on its own (5, 7, 8/9), so
that no difference between satellites can enter it, and the three are combined by their weights. A pixel's
give-or-take is the spread of the same number over 24 runs with the years of the passes shuffled. "Rising" or
"falling": beyond twice that give-or-take; otherwise "no clear change". Analysis and write-up:
TidePixelExplorer/ma_marshes/change_pooled.py and inundation_methods/RESULTS.md section 25.

Nothing is fitted here. The script reads the per-pixel table of change_pooled.py (report) and writes, per marsh and in
the order of the tool's own per-cell tables, the trend (mm per decade, int16, -32768 = none), its give-or-take
(mm per decade, uint8, 255 = none) and its class (int8: 1 rising, 0 no clear change, -1 falling, -128 none). The index lists the marshes that have a table and carries the numbers the legend
quotes. Checks (the script stops if one fails): every pixel with a trend is a data cell of the tool's Landsat grid of
its marsh, and its whole-record flooding level equals the one in the tool's cell table (the same pixel in both).

Run after change_pooled.py (fit, report) and after scripts/build_inundation_viewer_marshes.py, in the Chapter3
environment:  python -u scripts/build_inundation_viewer_trend.py

Sentinel-2 (William, 2026-12-09: "add the change maps for sentinel 2 as well on massmarshviewer.com/experimental"):
    python -u scripts/build_inundation_viewer_trend.py sentinel2
writes m/c<id>_trend_sentinel2.json and m/trend_sentinel2_index.json from the table of change_pooled.py s2 all (2015 to
2026, October to March passes; the trend inside Sentinel-2A and inside 2B, combined by their weights). The same
layout, with two differences: the give-or-take is a uint16 (mm per decade, 65535 = none), because a Sentinel-2
pixel's give-or-take is several times Landsat's and often beyond the 25 cm a byte holds; and a pixel whose trend
is beyond WILD_CM (10 m per decade) is left out: such a number is a fit without information, not a change of a
flooding level. Checks as for Landsat: every pixel with a trend is a data cell of the tool's Sentinel-2 grid, and
the flooding level of the run at that pixel equals the one in the tool's cell table.
"""
import base64
import json
import os
import time

import sys

import numpy as np
import pandas as pd

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = f'{SITE}/data/inundation-viewer'
MA = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/ma_marshes'
GREAT = 3                                            # the Great Marsh keeps its grid in data/inundation-viewer/ itself
RANGE_CM = 8                                         # the colours of the cm-per-decade layer run from -RANGE_CM to +RANGE_CM
RANGE_CM_S2 = 15                                     # Sentinel-2: a pixel is good to about 12 cm per decade, so a wider scale (the one of the slide figures of 2026-12-09)
WILD_CM = 1000.0                                     # Sentinel-2: a trend beyond 10 m per decade is no change of a flooding level; such pixels are left out


def tool_grid(cid, sensor='landsat'):
    """the tool's grid of a marsh for one satellite: the table, the bitmap of the cells that hold data, and the whole-record
    flooding level (m) of those cells in the order of the per-cell table (row by row)."""
    g = json.load(open(f'{DATA}/grid_{sensor}.json' if cid == GREAT else f'{DATA}/m/c{cid}_grid_{sensor}.json'))
    bits = np.unpackbits(np.frombuffer(base64.b64decode(g['mask']), np.uint8))[:g['ncol'] * g['nrow']].reshape(g['nrow'], g['ncol']).astype(bool)
    c = json.load(open(f'{DATA}/m/c{cid}_overlay_{sensor}.json' if cid == GREAT else f'{DATA}/m/c{cid}_cells_{sensor}.json'))
    start = np.frombuffer(base64.b64decode(c['start_cm_int16']), '<i2').astype(float); start[start == -32768] = np.nan
    assert len(start) == int(bits.sum()), f'marsh {cid}: the cell table holds {len(start)} cells, the grid {int(bits.sum())}'
    return g, bits, start / 100


def main():
    P = pd.read_pickle(f'{MA}/change_pooled_pixel_trend.pkl'); P = P[P.ok]; info = json.load(open(f'{MA}/change_pooled_pixel_trend.json')); stamp = time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())
    b64 = lambda a: base64.b64encode(a.tobytes()).decode(); marshes = {}; worst = 0.0; compared = 0; nbytes = 0
    for cid, q in P.groupby('id'):
        cid = int(cid); z = np.load(f'{MA}/change_credible/c{cid}.npz'); g, bits, start = tool_grid(cid); dx, dy = g['footprint_offset_m']; res = g['res']; off = z['footprint_offset']
        E = float(z['e0']) + float(off[0]) + (z['ii'][q.cell.values] + 0.5) * float(z['res']); N = float(z['n1']) + float(off[1]) - (z['jj'][q.cell.values] + 0.5) * float(z['res'])
        fi = (E - dx - g['e0']) / res - 0.5; fj = (g['n1'] + dy - N) / res - 0.5; i = np.rint(fi).astype(int); j = np.rint(fj).astype(int)
        assert np.abs(fi - i).max() < 1e-6 and np.abs(fj - j).max() < 1e-6, f'marsh {cid}: a pixel centre is not a footprint centre of the tool grid'
        assert (i >= 0).all() and (i < g['ncol']).all() and (j >= 0).all() and (j < g['nrow']).all() and bits[j, i].all(), f'marsh {cid}: a pixel is not a data cell of the tool grid'
        rank = (np.cumsum(bits.ravel()) - 1)[j * g['ncol'] + i]; assert len(np.unique(rank)) == len(rank)
        a, b = start[rank], z['start_all'][q.cell.values].astype(float); both = np.isfinite(a) & np.isfinite(b)
        assert (np.isfinite(a) == np.isfinite(b)).all(), f'marsh {cid}: a flooding level is in one table and not in the other'
        if both.any():
            worst = max(worst, float(np.abs(a[both] - b[both]).max())); compared += int(both.sum())
        n = int(bits.sum()); tr = np.full(n, -32768, '<i2'); sd = np.full(n, 255, np.uint8); cl = np.full(n, -128, np.int8)
        tr[rank] = np.clip(np.rint(10 * q.trend.values), -3000, 3000).astype('<i2'); sd[rank] = np.clip(np.rint(10 * q.give_or_take.values), 1, 254).astype(np.uint8); cl[rank] = q.cls.values.astype(np.int8)
        out = dict(sensor='Landsat', complex=cid, generated=stamp, cells=n, with_trend=int(len(q)), trend_mm_per_decade_int16=b64(tr), give_or_take_mm_per_decade_uint8=b64(sd), class_int8=b64(cl),
                   note='in the order of the cells that hold data (as c<id>_cells_landsat.json). trend: mm per decade, -32768 = none. give_or_take: mm per decade, 255 = none. '
                        'class: 1 rising, 0 no clear change, -1 falling, -128 none (judged on the unrounded numbers: beyond the rule times the give-or-take).')
        path = f'{DATA}/m/c{cid}_trend_landsat.json'; json.dump(out, open(path, 'w'), separators=(',', ':')); nbytes += os.path.getsize(path); marshes[str(cid)] = int(len(q))
    assert worst <= 0.0051, f'whole-record flooding levels differ by {100 * worst:.1f} cm between the analysis and the tool tables'
    index = dict(generated=stamp, sensor='Landsat', years='1984 to 2026', rule=info['rule'], range_cm=RANGE_CM, pixels=info['pixels'], rising=info['rising'], falling=info['falling'], no_clear_change=info['no_clear_change'],
                 by_chance_rising_pct=info['by_chance_rising_pct'], by_chance_falling_pct=info['by_chance_falling_pct'], give_or_take_median_cm=info['give_or_take_median'], shuffled_runs=info['shuffled_runs'], levels=info['levels'],
                 source='TidePixelExplorer/ma_marshes/change_pooled.py (fit, report); inundation_methods/RESULTS.md section 25', marshes=marshes)
    json.dump(index, open(f'{DATA}/m/trend_landsat_index.json', 'w'), separators=(',', ':'))
    print(f'{len(marshes)} marshes, {len(P):,} pixels with a trend: rising {info["rising"]:,}, falling {info["falling"]:,}, no clear change {info["no_clear_change"]:,}')
    print(f'checked against the tool tables: every pixel is a data cell of its marsh\'s Landsat grid; whole-record flooding level compared on {compared:,} pixels, largest difference {100 * worst:.2f} cm')
    print(f'wrote {len(marshes)} files c<id>_trend_landsat.json ({nbytes / 1024:.0f} kB) and trend_landsat_index.json in {DATA}/m/')


def main_s2():
    """the same tables for Sentinel-2 (see the top of the file)."""
    P = pd.read_pickle(f'{MA}/change_pooled_s2_pixel_trend.pkl'); P = P[P.ok]; info = json.load(open(f'{MA}/change_pooled_s2_pixel_trend.json'))['all']; stamp = time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())
    wild = P.trend.abs() > WILD_CM; left = int(wild.sum()); P = P[~wild]; b64 = lambda a: base64.b64encode(a.tobytes()).decode(); marshes = {}; worst = 0.0; compared = 0; nbytes = 0; skipped = []
    for cid, q in P.groupby('id'):
        cid = int(cid)
        if not (os.path.exists(f'{DATA}/m/c{cid}_grid_sentinel2.json') or cid == GREAT):
            skipped.append(cid); continue
        z = np.load(f'{MA}/change_pooled/s2/c{cid}.npz'); g, bits, start = tool_grid(cid, 'sentinel2'); dx, dy = g['footprint_offset_m']; res = g['res']; E = z['E'][q.cell.values]; N = z['N'][q.cell.values]
        fi = (E - dx - g['e0']) / res - 0.5; fj = (g['n1'] + dy - N) / res - 0.5; i = np.rint(fi).astype(int); j = np.rint(fj).astype(int)
        assert np.abs(fi - i).max() < 1e-6 and np.abs(fj - j).max() < 1e-6, f'marsh {cid}: a pixel centre is not a footprint centre of the tool grid'
        assert (i >= 0).all() and (i < g['ncol']).all() and (j >= 0).all() and (j < g['nrow']).all() and bits[j, i].all(), f'marsh {cid}: a pixel is not a data cell of the tool grid'
        rank = (np.cumsum(bits.ravel()) - 1)[j * g['ncol'] + i]; assert len(np.unique(rank)) == len(rank)
        a, b = start[rank], np.load(f'{MA}/results/sentinel2/c{cid}.npz')['start'][q.cell.values].astype(float); both = np.isfinite(a) & np.isfinite(b)
        assert (np.isfinite(a) == np.isfinite(b)).all(), f'marsh {cid}: a flooding level is in one table and not in the other'
        if both.any():
            worst = max(worst, float(np.abs(a[both] - b[both]).max())); compared += int(both.sum())
        n = int(bits.sum()); tr = np.full(n, -32768, '<i2'); sd = np.full(n, 65535, '<u2'); cl = np.full(n, -128, np.int8)
        tr[rank] = np.clip(np.rint(10 * q.trend.values), -30000, 30000).astype('<i2'); sd[rank] = np.clip(np.rint(10 * q.give_or_take.values), 1, 65534).astype('<u2'); cl[rank] = q.cls.values.astype(np.int8)
        out = dict(sensor='Sentinel-2', complex=cid, generated=stamp, cells=n, with_trend=int(len(q)), trend_mm_per_decade_int16=b64(tr), give_or_take_mm_per_decade_uint16=b64(sd), class_int8=b64(cl),
                   note='in the order of the cells that hold data (as c<id>_cells_sentinel2.json). trend: mm per decade, -32768 = none. give_or_take: mm per decade, uint16, 65535 = none. '
                        'class: 1 floods higher, 0 weak, -1 floods lower, -128 none (judged on the unrounded numbers: beyond the rule times the give-or-take).')
        path = f'{DATA}/m/c{cid}_trend_sentinel2.json'; json.dump(out, open(path, 'w'), separators=(',', ':')); nbytes += os.path.getsize(path); marshes[str(cid)] = int(len(q))
    assert worst <= 0.0051, f'flooding levels differ by {100 * worst:.1f} cm between the analysis and the tool tables'
    W = P[P.id.astype(int).astype(str).isin(marshes)]; up = int((W.cls == 1).sum()); dn = int((W.cls == -1).sum())
    index = dict(generated=stamp, sensor='Sentinel-2', years='2015 to 2026', rule=info['rule'], range_cm=RANGE_CM_S2, pixels=int(len(W)), rising=up, falling=dn, no_clear_change=int(len(W)) - up - dn,
                 by_chance_rising_pct=info['by_chance_rising_pct'], by_chance_falling_pct=info['by_chance_falling_pct'], give_or_take_median_cm=round(float(W.give_or_take.median()), 1), shuffled_runs=info['shuffled_runs'], levels=info['levels'],
                 left_out_beyond_10_m_per_decade=left, source='TidePixelExplorer/ma_marshes/change_pooled.py (s2 all); inundation_methods/RESULTS.md sections 28 and 30', marshes=marshes)
    json.dump(index, open(f'{DATA}/m/trend_sentinel2_index.json', 'w'), separators=(',', ':'))
    print(f'{len(marshes)} marshes, {len(W):,} pixels with a trend: floods higher {up:,}, floods lower {dn:,}, weak {len(W) - up - dn:,}; left out as beyond {WILD_CM / 100:g} m per decade: {left:,}; marshes without a tool grid: {skipped}')
    print(f'checked against the tool tables: every pixel is a data cell of its marsh\'s Sentinel-2 grid; flooding level compared on {compared:,} pixels, largest difference {100 * worst:.2f} cm')
    print(f'wrote {len(marshes)} files c<id>_trend_sentinel2.json ({nbytes / 1024:.0f} kB) and trend_sentinel2_index.json in {DATA}/m/')


if __name__ == '__main__':
    main_s2() if sys.argv[1:2] == ['sentinel2'] else main()
