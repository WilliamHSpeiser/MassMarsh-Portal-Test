#!/usr/bin/env python3
"""PlanetScope and the change through the years in the Inundation Viewer (experimental page): everything the page reads for them,
written as ONE folder for the data server, so that an update of the cube needs no page build and no push.
William Speiser, 2026-12-14 (map layer), 2026-12-15 (plots), 2026-12-21 (William: "update the pixel cube and also make the
massmarshviewer tool hardy to updates of the pixel cube so it doesnt take significant effort to update the inundation viewer"),
2026-12-22 (William, "Yes, both": the levels and the change maps of the marsh gauge).

Source: the pixel store of TidePixelExplorer/planet_cube/: NDWI of every PASS (one satellite on one UTC day, the frames of a strip
merged) for every 3 m marsh pixel of a site, and
  planet_cube.py    the pass check, the water levels at the tide station, and the first fit (one flooding level and one slope a
                    pixel, a dry NDWI for each group of passes). Marshes too small for the marsh gauge show this one.
  planet_lag.py     the marsh as its own tide gauge: the water level of every pass at every 250 m block, the tide delay, and the
                    flooding level of every pixel on them, with its class or the reason why it has none (logs_classes.py)
  marsh_change.py   the flooding level of every year since 1984 at 30 m, from Landsat, Sentinel-2 and PlanetScope together

Output: <out>/ (default /mnt/fastdata/planet_cube_server/pixel_cube_planet_v2/), to be copied to the data server as
massmarsh_rs/pixel_cube_planet_v2/ (the NAS web folder; planet_cube.py publish does it; only when William copies it or
approves the copy; MassMarsh data never go to a third-party host). EVERY MARSH HAS A FOLDER OF ITS OWN, and in it the pixel
series and the map layers in folders of their own, so that adding a marsh or new scenes of one marsh writes and copies that
marsh alone, and a new fit (another rule, new water levels) writes and copies the small layer folder alone:
  inundation_index.json            the ONE file the page asks for by a fixed name, never cached: the marshes that have the
                                   layers, for each the folder of its layers in use (cube) and of its pixel series
                                   (blocks_cube), its lattice, counts and checks; how the level image is coded; the block size.
                                   (planetscope_index.json, in the folder until 2026-12-22, was read by the page 20261221a)
  c<id>/b<stamp>/level.png         the LEVELS. RGB, 8 bits each, one image pixel per 3 m pixel of the lattice (cut to the marsh
                                   pixels). Green = what the pixel is: 0 not a marsh pixel, 3 strong, 2 moderate, 1 weak level,
                                   4 floods only under the highest tides, 5 no water seen, 6 reads wet at most tides, 7 too few
                                   readings, 8 no level (marshes with the first fit: reason not worked out), 9 its ground lies below
                                   high water, but its reading does not change. Red = its level (codes 1 to 4) or the highest water
                                   under which it still read dry (codes 5 and 9): level0_m + (value - 1) * step_m,
                                   m NAVD88, 255 = none. Blue = its tide delay in minutes + lag_offset, 255 = none
  c<id>/b<stamp>/passes.json       the passes of the marsh: day (days since 1984-01-01), satellite, time, first Planet item
                                   id, the pass check (usable, and how far never-flooded ground read from its usual value),
                                   its group in the fit (-1: not in the fit), the sensor kind, the number of frames, its column in
                                   the water files and the half of the passes it belongs to, and the water level at the tide
                                   station at the pass and at 49 delays (-60 to 180 min in steps of 5) as float32 (tide tables
                                   alone, and with the weather effect). And "fit": the rule of the fit for this marsh (the
                                   candidate levels as the float32 numbers the analysis searched, the thresholds, the groups, the
                                   classes) so that the page can repeat the fit for one pixel
  c<id>/b<stamp>/water/<a>_<b>.bin the MARSH GAUGE, one file per square of 16 x 16 tiles (a tile is 20 x 20 pixels, a square 960 m):
                                   water level and offset of every pass at the 250 m blocks its tiles read from, and for each tile
                                   the four blocks with their weights and the block that says which passes count there
  c<id>/b<stamp>/change.bin        the CHANGE MAPS: for every Landsat pixel of the marsh the change of its flooding level in the last
                                   ten years and over the long record, with error and class
  c<id>/b<stamp>/years/<a>_<b>.bin the level of every year with its error, what every satellite read on its own, and the lidar surveys,
                                   one file per square of 32 x 32 Landsat pixels (960 m)
  c<id>/b<stamp>/own.png           the change from PLANETSCOPE ALONE (year_bins.py), on the lattice of level.png: how fast the flooding level of every
                                   3 m pixel changes against the marsh around, in steps of own.step_m a decade. Red = its error, green = the
                                   low 8 bits of the rate + own.zero, blue = its high 2 bits, + 4 x class (3 strong, 2 moderate, 1 weak),
                                   + 16 x number of bins. Class 0 = no rate, and red says why: 1 no flooding level to follow, 2 its readings
                                   rise too little with the water, 3 too few bins of years
  c<id>/b<stamp>/own/<a>_<b>.bin   the bins of years behind it, one file per square of 64 x 64 pixels: for every pixel with a rate its place in the
                                   square, the number of its bins and the height of its line in the middle of the record; for every bin its
                                   shift, error, middle, first and last year and sensor kind
  c<id>/b<stamp>/entry.json        the marsh's entry of the index, written LAST: a layer folder without it is not complete.
                                   store_key: the fingerprint of what the layers were made from
  c<id>/k<stamp>/c<id>/<block row>_<block col>.bin   the PIXEL SERIES, in the block format of the MassMarsh pixel cubes, read
                                   by the page's own reader: uint32 header length, JSON header, int16 [band][pixel][pass]. One
                                   band, NDWI x 10000 (-32768 = no reading). A block is BLOCK x BLOCK pixels of the site grid;
                                   the header lists its pixels as [row, column] of the site grid and gives for each the tide
                                   delay of the first fit (lag_min, that of the Sentinel-2 cell it lies in) and the lidar ground
                                   height (elev_cm).
  c<id>/k<stamp>/cube_index.json, cube_meta.json, key.json   the grid, the build stamp and the list of blocks; what the cube
                                   is; key.json is written LAST and carries blocks_key, the fingerprint of the passes of the
                                   store: while it stays the same the blocks are not written again
The files of water/, years/, own/ and change.bin are "packed" (pack below): uint32 header length, JSON header (arrays: name -> [type,
shape, start]), then the numbers, little-endian, each array on a multiple of 8 bytes.
The index is put together from the newest complete layer of every marsh folder and switched last, so the page never sees
half a build; older layers of a marsh are deleted (--keep N keeps the newest N, default 2) and with them the pixel series no
kept layer points to.
The cube is a derived product (NDWI arranged by pixel): no imagery.
Env Chapter3:  python -u scripts/build_inundation_viewer_planetscope.py [--out DIR] [--fit TAG] [--marshes 3,5] [--keep N] [--force]
  --marshes  the marshes to look at (default: every marsh of the store that has a fit); the others keep their build
  --fit TAG  which first fit of the store the layer rests on (planet_cube.py writes table_<TAG>.npz and fit_<TAG>.npz): all = every
             pass with a dry value per season and sensor kind; 8 = the 8-band passes alone; m = a dry value per month;
             c = the departure of the never-flooded ground taken out of each pass; joined with "_" (8_m, m_c, 8_m_c). A marsh that
             has the levels of the marsh gauge (planet_lag.py, made on the "m" fit's passes) shows those
  --force    build a marsh again although its keys have not changed
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import re
import shutil
import struct
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(SITE, 'data', 'inundation-viewer')
MDATA = os.path.join(DATA, 'm')
PC_DIR = '/home/williamcoast/Desktop/Projects/TidePixelExplorer/planet_cube'
sys.path.insert(0, PC_DIR)
import planet_cube as PC        # noqa: E402
import logs_classes as LC       # noqa: E402
import steady_rise as SR        # noqa: E402
PN = PC.PN
OUT_DEFAULT = PC.LOCAL

NAMES = {3: 'Great Marsh', 5: 'Essex Bay', 48: 'Barnstable Harbor'}      # the page names marshes itself; this is for the reader of the index
LAYOUT = 7                      # raise it when what a marsh's LAYER folder holds changes: every layer is then built again
SERIES_LAYOUT = 4               # the same for the pixel series (23 GB: raise it only when the blocks themselves change)
INDEX = PC.INDEX                # the file the page asks for
LAG_OFFSET = 60                 # the delay is written as minutes + 60 (255 = none)
TILE, SQUARE = 20, 16           # pixels a tile of the marsh gauge is wide (planet_lag.TILE); tiles a file of water/ is wide
SQUARE_30 = 32                  # Landsat pixels a file of years/ is wide
STEP = 0.02                     # m: the step of the level search (planet_cube.GRID)
LEVEL0 = float(np.float32(-1.4))   # m: the level of code 1 in the level image, for every marsh (254 codes: up to 3.66 m)
NONE, OUTSIDE = 255, 0
GREAT = 3                       # the Great Marsh keeps water-level tables of its own in the viewer
FOLDER = 'pixel_cube_planet_v2/'   # folder on the MassMarsh servers (massmarsh_rs/); the first cube, pixel_cube_planet/, is what the page of 2026-12-16 reads
BLOCK = 16                      # pixels along one side of a block: 256 pixels x 1,300 passes is about 0.7 MB a click
SCALE = 10000
EPOCH_DAY = 5113                # 1984-01-01 in days since 1970-01-01
WORKERS = 8                     # processes writing blocks (each holds the readings of a few thousand pixels)
CREDIT = 'Includes copyrighted material of Planet Labs PBC. All rights reserved.'
ATTRIBUTION = CREDIT + ' Derived map by the MassMarsh project.'
SEASON_LABEL = {'dormant': 'Dormant season (Oct-Apr)', 'growing': 'Growing season (Jun-Sep)', 'other': 'May'}
MONTH = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
SENSOR_LABEL = {'8': '8-band', '4': '4-band'}
G = {}


def stack_of(cid, tag):
    """the store of one site: its pixels, the passes with their check and levels, and the fit. None when the store has no fit for it."""
    d = f'{PC.STORE}/c{cid}'
    if not (os.path.exists(f'{d}/table{tag}.npz') and os.path.exists(f'{d}/fit{tag}.npz')):
        print(f'complex {cid}: no fit in the store (planet_cube.py fit {cid}); left as it is', flush=True); return None
    s = PC.site(cid); t = np.load(f'{d}/table{tag}.npz'); f = np.load(f'{d}/fit{tag}.npz')
    for k in ('day', 'plat', 'sec', 'sensor', 'month', 'season', 'item', 'frames', 'dep', 'usable', 'infit', 'gidx', 'H', 'Hpred', 'groups', 'grid', 'paths'):
        s[k] = t[k]
    for k in ('plat', 'sensor', 'season', 'item', 'groups', 'paths'):
        s[k] = s[k].astype(str)
    s['fit'] = {k: f[k] for k in ('accept', 'level')}; parts = tag.split('_')
    s['fit']['weak'] = f['weak'] if 'weak' in f.files else np.zeros(len(f['accept']), bool); s['t_weak'] = float(t['t_weak']) if 't_weak' in t.files and s['fit']['weak'].any() else 0.0
    s['baseline'] = str(t['baseline']) if 'baseline' in t.files else 'month' if 'm' in parts else 'season'          # how the dry value goes: by season or by month
    s['corr'] = bool(t['corr']) if 'corr' in t.files else 'c' in parts                                               # the departure of the never-flooded ground taken out of each pass
    s['kinds'] = [str(k) for k in t['sensors']] if 'sensors' in t.files else ['8'] if '8' in parts else ['8', '4']
    have = sorted(os.path.basename(p) for p in s['paths']); now = sorted(x for x in os.listdir(f'{d}/passes') if x.endswith('.npy') and '.tmp' not in x)
    if have != now:
        sys.exit(f'complex {cid}: the store holds {len(now)} passes, the fit was made on {len(have)}; run planet_cube.py fit {cid} again')
    k = (s['grid'].astype(np.float64) - LEVEL0) / STEP
    assert len(s['lidar']) == len(s['row']) == len(s['fit']['level']) and abs(float(s['grid'][1] - s['grid'][0]) - STEP) < 1e-6 and k.min() > -1e-3 and np.abs(k - np.rint(k)).max() < 1e-3
    if not s['infit'].any():
        print(f'complex {cid}: no pass of the store is in the fit; left as it is', flush=True); return None
    s['gauge'] = gauge_of(cid, s) if tag == '_m' else None
    if s['gauge'] is None:                                                                # a small marsh: the first fit, with the delay of the Sentinel-2 cell a pixel lies in
        s['kind'] = np.where(s['fit']['accept'], 3, np.where(s['fit']['weak'], 1, LC.UNKNOWN)).astype(np.uint8); s['level'] = s['fit']['level']; s['dry_to'] = np.full(len(s['row']), np.nan, 'float32'); s['lag'] = PN.STEPS[PN.lag_of(s['delay'][s['cell']])].astype('float32')
    else:
        g = s['gauge']; s['kind'], s['level'], s['dry_to'], s['lag'] = g['kind'], g['level'], g['dry_to'], g['lag'][g['tile_of']]
    return s


def own_change_of(d):
    """the rates of PlanetScope alone (year_bins.py); None where they could not be worked out"""
    p = f'{d}/year_bins.npz'
    if not os.path.exists(p):
        return None
    z = np.load(p); return {k: z[k] for k in ('rate', 'error', 'cls', 'why', 'base', 'start', 'shift', 'shift_error', 'middle', 'first', 'last', 'kind', 'year0', 'years', 'strong_by_chance', 'moderate_by_chance')}


def gauge_of(cid, s):
    """what the marsh gauge says of a marsh (planet_lag.py levels, marsh_change.py years): class and level of every pixel, the water level of every pass at every
    block, the tiles that read them, the yearly levels. None for a marsh it was not run for (planet_lag.state)."""
    import planet_lag as PL
    d = f'{PC.STORE}/c{cid}'; need = [f'{d}/levels.npz', f'{d}/tiles.npz', f'{d}/lag/fields_planet.npz']; state = PL.state(cid)
    if state == 'none':
        return None
    f = np.load(need[2]) if state == 'current' else None; keep = np.isfinite(s['H']).all(0)
    if f is None or not (np.array_equal(s['sec'][keep], f['sec']) and np.array_equal(s['usable'][keep], f['good']) and np.array_equal(s['H'][:, keep], f['H'])):
        sys.exit(f'complex {cid}: the marsh gauge was run on other passes or water levels than the last fit, or its last run was cut off; run planet_lag.py update {cid}')
    n = np.load(need[0]); t = np.load(need[1]); arr = {k: n[k] for k in ('level', 'amp', 'edge', 'half', 'r2', 't', 'nab', 'n', 'dry_to', 'dry')}; T = {k: t[k] for k in ('tile_of', 'W', 'own', 'lag', 'order', 'cut')}
    first = T['order'][T['cut'][:-1]]; rc = np.stack([s['row'][first] // TILE, s['col'][first] // TILE], 1).astype(np.int64); assert len(arr['level']) == len(s['row']) and np.array_equal(rc[T['tile_of']], np.stack([s['row'] // TILE, s['col'] // TILE], 1))
    st = np.load(f'{d}/steady.npz'); st = {k: st[k] for k in ('level', 'few')}; main = LC.kinds(arr, t['groups'], s['lidar']); kind, level = LC.with_steady(main, arr['level'], st)      # levels of the main rule, and of the steady rise where that one has none
    g = dict(kind=kind, level=level, steady=int(((main > LC.HIGHEST - 1) & (kind == 1)).sum()), dry_to=arr['dry_to'], tile_of=T['tile_of'], tiles=rc, W=T['W'], own=T['own'], lag=T['lag'], column=np.where(keep, np.cumsum(keep) - 1, -1), infit=f['good'] & (f['gi'] >= 0),
             own_change=own_change_of(d),
             gi=np.where(f['good'], f['gi'], -1), fold=f['fold'], groups=f['groups'].astype(str), X=f['X'], O=f['O'], use=f['use'], change=None)
    y, q = f'{d}/change_years.npz', f'{d}/change_points.npz'                          # not there where the change could not be worked out
    if os.path.exists(y) and os.path.exists(q):
        a, b = np.load(y), np.load(q); g['change'] = {k: a[k] for k in a.files}; g['points'] = {k: b[k] for k in b.files}
    return g


def blocks_key(s):
    """the fingerprint of what the pixel-series blocks are made from: the passes of the store (name, size, time written) and the pixels."""
    h = hashlib.sha256(f'layout {SERIES_LAYOUT}|block {BLOCK}|'.encode())
    for p in s['paths']:
        st = os.stat(p); h.update(f'{os.path.basename(p)}:{st.st_size}:{st.st_mtime_ns}|'.encode())
    for a in (s['day'], s['sec'], s['row'], s['col'], s['cell'], s['delay'], s['lidar']):
        h.update(np.ascontiguousarray(a).tobytes())
    h.update('|'.join(s['plat']).encode())
    return h.hexdigest()[:32]


def store_key(s, tag, bkey):
    """the fingerprint of what a marsh's layer is made from: its pixel series, the pass table and the fit."""
    h = hashlib.sha256(f"layout {LAYOUT}|fit {tag or 'all'}|{bkey}|{s['baseline']}|{s['corr']}|{s['kinds']}|".encode())
    for a in (s['usable'], s['gidx'], s['H'], s['Hpred'], s['dep'], s['grid'], s['frames'], s['kind'], s['level'], s['dry_to'], s['lag']):
        h.update(np.ascontiguousarray(a).tobytes())
    g = s['gauge']
    if g is not None:
        for a in [g[k] for k in ('W', 'own', 'column', 'gi', 'fold', 'X', 'O', 'use')] + ([v for part in ('change', 'points') for _, v in sorted(g[part].items())] if g['change'] is not None else []) + ([v for _, v in sorted(g['own_change'].items())] if g['own_change'] is not None else []):
            h.update(np.ascontiguousarray(a).tobytes())
        h.update('|'.join(g['groups']).encode())
    h.update('|'.join(s['groups']).encode()); h.update('|'.join(s['item']).encode()); h.update(f"|{s['t_weak']}".encode())
    return h.hexdigest()[:32]


def series_of(out, cid):
    """the complete pixel-series folders of a marsh in <out>, oldest first: (folder name, key.json)."""
    d = os.path.join(out, f'c{cid}'); got = []
    for b in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        p = os.path.join(d, b, 'key.json')
        if re.fullmatch(r'k\d{14}', b) and os.path.exists(p):
            got.append((b, json.load(open(p))))
    return got


def builds_of(out, cid):
    """the complete builds of a marsh in <out>, oldest first: (folder name, entry)."""
    d = os.path.join(out, f'c{cid}'); got = []
    for b in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        p = os.path.join(d, b, 'entry.json')
        if re.fullmatch(r'b\d{14}', b) and os.path.exists(p):
            got.append((b, json.load(open(p))))
    return got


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


def level_image(s, path):
    """class, level and tide delay of every pixel as the RGB image of the page -> path. Returns the sums the page checks after decoding it."""
    row, col, k = s['row'], s['col'], s['kind']; r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); v = np.full(len(k), NONE, np.int64); has = (k >= 1) & (k <= LC.HIGHEST)
    lv = (s['level'][has].astype(np.float64) - LEVEL0) / STEP; assert np.abs(lv - np.rint(lv)).max(initial=0) < 1e-3; v[has] = 1 + np.rint(lv).astype(np.int64); dry = (k == LC.DRY) | (k == LC.HIDDEN)
    v[dry] = 1 + np.floor((s['dry_to'][dry].astype(np.float64) - LEVEL0) / STEP + 1e-6).astype(np.int64)                    # "no water seen up to": rounded down
    assert v[has | dry].min(initial=1) >= 1 and v[has | dry].max(initial=1) <= 254; lag = np.rint(s['lag']).astype(np.int64) + LAG_OFFSET; assert lag.min() >= 0 and lag.max() <= 254 and 1 <= k.min() and k.max() <= LC.HIDDEN
    im = np.zeros((r1 - r0 + 1, c1 - c0 + 1, 3), np.uint8); im[row - r0, col - c0] = np.stack([v, k.astype(np.int64), lag], 1).astype(np.uint8); Image.fromarray(im).save(path, optimize=True)
    back = np.asarray(Image.open(path)); assert back.dtype == np.uint8 and np.array_equal(back, im)                                # the file holds exactly these values
    return dict(sums=[int(im[:, :, q].astype(np.int64).sum()) for q in range(3)], kinds=np.bincount(k, minlength=LC.HIDDEN + 1).astype(int).tolist())


def layer(cid, s, out):
    """the map layers: the image of class, level and delay, and what the index says about the marsh."""
    row, col, T = s['row'], s['col'], s['transform']; g = s['gauge']                 # a, b, c, d, e, f of the affine
    r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); name = 'level.png'; check = level_image(s, os.path.join(out, name)); infit = s['infit']
    if g is None:
        infit = infit & np.isfinite(s['H']).all(0); hmax = float(np.nanmax(s['H'][PN.lag_of(np.median(s['delay']))][infit]))        # a pass without a measured water level yet counts for nothing
    else:                                                                             # the passes of the fit are the good ones that have a water level at every delay; the highest water is the middle of the blocks'
        infit = g['column'] >= 0; infit[infit] = g['infit']; hmax = float(np.median(np.where(g['use'][:, g['infit']], g['X'][:, g['infit']], -9).max(1)))
    n = check['kinds']; dry = (s['kind'] == LC.DRY) | (s['kind'] == LC.HIDDEN); assert np.isfinite(hmax)
    return dict(id=cid, name=NAMES.get(cid, f'Marsh {cid}'), layout=LAYOUT, image=name, ncol=c1 - c0 + 1, nrow=r1 - r0 + 1, row0=r0, col0=c0,
                west=round(float(T[2] + c0 * T[0]), 9), north=round(float(T[5] + r0 * T[4]), 9), dlon=float(T[0]), dlat=float(-T[4]),
                pixels=len(row), counts=dict(strong=n[3], moderate=n[2], weak=n[1], highest=n[LC.HIGHEST], dry=n[LC.DRY], hidden=n[LC.HIDDEN], wet=n[LC.WET], few=n[LC.FEW], unknown=n[LC.UNKNOWN]), dry_to_m=round(float(np.median(s['dry_to'][dry])), 2) if dry.any() else None,
                gauge=g is not None, passes_all=int(len(infit)), scenes=int(infit.sum()), first=str(s['item'][infit][0])[:8], last=str(s['item'][infit][-1])[:8], highest_water_m=round(hmax, 2), check=check, bytes=os.path.getsize(os.path.join(out, name)))


# ---------------------------------------------------------------- the change from PlanetScope alone
OWN_STEP, OWN_ZERO, OWN_SQUARE = 0.002, 511, 64      # m a decade: step of the rates and errors in own.png; the code of a rate of zero; 3 m pixels along one side of a file of own/


def own_image(s, path):
    """rate, error, class and number of bins of every pixel as the RGB image of the page -> path. Returns the sums the page checks after decoding it."""
    row, col, o = s['row'], s['col'], s['gauge']['own_change']; r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); k = o['cls'].astype(np.int64); on = k > 0
    rate = np.clip(np.rint(np.nan_to_num(o['rate'].astype(np.float64)) / OWN_STEP), -OWN_ZERO, OWN_ZERO).astype(np.int64) + OWN_ZERO; err = np.clip(np.rint(np.nan_to_num(o['error'].astype(np.float64)) / OWN_STEP), 1, 255).astype(np.int64); bins = np.minimum(np.diff(o['start']), 15)
    assert np.isfinite(o['rate'][on]).all() and np.isfinite(o['error'][on]).all() and (bins[on] >= 2).all() and (o['why'][~on] >= 1).all() and k.max(initial=0) <= 3
    im = np.zeros((r1 - r0 + 1, c1 - c0 + 1, 3), np.uint8); im[row - r0, col - c0] = np.stack([np.where(on, err, o['why']), np.where(on, rate & 255, 0), np.where(on, rate >> 8 | k << 2 | bins << 4, 0)], 1).astype(np.uint8); Image.fromarray(im).save(path, optimize=True)
    back = np.asarray(Image.open(path)); assert back.dtype == np.uint8 and np.array_equal(back, im)
    return dict(sums=[int(im[:, :, q].astype(np.int64).sum()) for q in range(3)], classes=np.bincount(k, minlength=4).astype(int).tolist())


def own_files(cid, s, out):
    """the rates of PlanetScope alone -> own.png, the bins they rest on -> own/<a>_<b>.bin (row and column of the site grid // OWN_SQUARE)"""
    o = s['gauge']['own_change']; row, col = s['row'].astype(np.int64), s['col'].astype(np.int64); name = 'own.png'; check = own_image(s, os.path.join(out, name)); y0 = int(o['year0']); have = np.flatnonzero(o['cls'] > 0); total = 0; k, why, nb = o['cls'], o['why'], np.diff(o['start'])
    key = np.stack([row[have] // OWN_SQUARE, col[have] // OWN_SQUARE], 1); u, inv = np.unique(key, axis=0, return_inverse=True); order = np.lexsort((col[have], row[have], inv.ravel())); have = have[order]; cut = np.r_[0, np.cumsum(np.bincount(inv.ravel(), minlength=len(u)))]
    mm = lambda v, lo, hi: np.clip(np.rint(v.astype(np.float64) * 1000), lo, hi).astype(np.int64)                                                # noqa: E731
    shift, error, middle, first, last = mm(o['shift'], -32767, 32767), mm(o['shift_error'], 1, 255), np.rint((o['middle'].astype(np.float64) - y0) * 100).astype(np.int64), o['first'].astype(np.int64) - y0, o['last'].astype(np.int64) - o['first']
    assert middle.min(initial=0) >= 0 and middle.max(initial=0) < 32768 and first.min(initial=0) >= 0 and max(first.max(initial=0), last.max(initial=0)) <= 15
    for q, (a, b) in enumerate(u):
        i = have[cut[q]:cut[q + 1]]; n = nb[i]; at = np.repeat(o['start'][i], n) + np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
        total += pack(os.path.join(out, 'own', f'{a}_{b}.bin'), dict(what='flooding level of every bin of years against the level of the whole record, mm (shift), its error (mm), the middle of its flooded passes (mid: hundredths of a year since year0, + 32768 for the 4-band sensors), its first year since year0 + 16 x '
                      '(last - first year); px = (row % square) x square + (column % square) of the site grid; n = bins of the pixel; base = height of its line, mm, five years after year0', marsh=cid, year0=y0, square=OWN_SQUARE),
                      dict(px=('u2', (row[i] % OWN_SQUARE) * OWN_SQUARE + col[i] % OWN_SQUARE), base=('i2', mm(o['base'][i], -32767, 32767)), shift=('i2', shift[at]), mid=('u2', middle[at] + 32768 * (o['kind'][at] == 1)), n=('u1', n), error=('u1', error[at]), years=('u1', first[at] + 16 * last[at])))
    c = [int((k == j).sum()) for j in range(4)]; sure = k >= 2; on = k > 0
    return dict(image=name, bytes=os.path.getsize(os.path.join(out, name)), folder='own/', square=OWN_SQUARE, files=len(u), bytes_bins=int(total), step_m=OWN_STEP, zero=OWN_ZERO, year0=y0, last=y0 + int(o['years']) - 1, check=check,
                counts=dict(strong=c[3], moderate=c[2], weak=c[1], higher=int((sure & (o['rate'] > 0)).sum()), lower=int((sure & (o['rate'] < 0)).sum())), none=dict(level=int((why == 1).sum()), rise=int((why == 2).sum()), bins=int((why == 3).sum())),
                by_chance=dict(strong=round(float(o['strong_by_chance'])), moderate=round(float(o['moderate_by_chance']))), error_m=round(float(np.median(o['error'][on])), 3) if on.any() else None, bins=int(np.median(nb[on])) if on.any() else None)


# ---------------------------------------------------------------- the packed files: the marsh gauge, the change
KINDS = {'f4': '<f4', 'i2': '<i2', 'u2': '<u2', 'u4': '<u4', 'u1': 'u1'}


def pack(path, head, arrays):
    """small tables of numbers in one file: uint32 header length, JSON header, the arrays. arrays: name -> (type, array); the header says for each its type, its shape and where it starts (bytes after the
    header). Header and arrays start on multiples of 8 bytes, so the page can lay its number arrays over the file without copying."""
    at = 0; lay = {}; parts = []
    for name, (kind, a) in arrays.items():
        a = np.ascontiguousarray(a); b = a.astype(KINDS[kind]); assert np.array_equal(b.astype(np.float64), a.astype(np.float64), equal_nan=True), (path, name)          # nothing is cut off by the type
        raw = b.tobytes(); lay[name] = [kind, list(a.shape), at]; pad = -len(raw) % 8; parts.append(raw + bytes(pad)); at += len(raw) + pad
    hb = json.dumps(dict(head, arrays=lay), separators=(',', ':')).encode(); hb += b' ' * (-(4 + len(hb)) % 8); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<I', len(hb)) + hb + b''.join(parts))
    return 4 + len(hb) + at


def unpack(path):
    raw = open(path, 'rb').read(); m = struct.unpack('<I', raw[:4])[0]; h = json.loads(raw[4:4 + m]); return h, {k: np.frombuffer(raw, KINDS[t], int(np.prod(sh)), 4 + m + at).reshape(sh) for k, (t, sh, at) in h['arrays'].items()}


def water_files(cid, s, out):
    """the marsh gauge -> water/<a>_<b>.bin, a and b = tile row and column // SQUARE. A tile's water level on a pass = sum of weight x X over its blocks (float32, as in planet_lag.tile_fields), its offset
    likewise from O; use of the block `own` says which passes count there."""
    g = s['gauge']; W = g['W']; key = g['tiles'] // SQUARE; u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); total = 0
    for q, (a, b) in enumerate(u):
        t = np.flatnonzero(inv == q); w = W[t]; blocks = np.unique(np.r_[np.flatnonzero((w > 0).any(0)), g['own'][t]]); at = np.full(W.shape[1], -1); at[blocks] = np.arange(len(blocks)); wi = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, wi, 1)
        assert (w > 0).sum(1).max() <= 4 and np.allclose(ww.sum(1), 1, atol=1e-5); wi = np.where(ww > 0, at[wi], 0)
        total += pack(os.path.join(out, 'water', f'{a}_{b}.bin'), dict(what='water level (X, m NAVD88) and offset of the readings (O, NDWI) of every pass at the 250 m blocks, from the blocks around each', marsh=cid, tile_px=TILE),
                      dict(w=('f4', ww), X=('f4', g['X'][blocks]), O=('f4', g['O'][blocks]), tile=('u2', g['tiles'][t]), wi=('u2', wi), own=('u2', at[g['own'][t]]), use=('u1', g['use'][blocks].astype(np.uint8))))
    return dict(folder='water/', tile_px=TILE, square=SQUARE, files=len(u), bytes=int(total))


def change_files(cid, s, out):
    """the change maps -> change.bin, the yearly levels -> years/<a>_<b>.bin (row and column of the Landsat pixel // SQUARE_30)"""
    z, p = s['gauge']['change'], s['gauge']['points']; E, N = z['E'], z['N']; e0, n1 = float(E.min()) - 15, float(N.max()) + 15; col, row = np.rint((E - 15 - e0) / 30).astype(int), np.rint((n1 - 15 - N) / 30).astype(int); order = np.lexsort((col, row)); mm = lambda v: np.where(np.isfinite(v), np.rint(np.nan_to_num(v) * 1000), -32768).astype(np.int64); er = lambda v: np.where(np.isfinite(v), np.minimum(np.rint(np.nan_to_num(v) * 1000), 254), 255).astype(np.int64)      # noqa: E731
    grid = dict(e0=e0, n1=n1, res=30, ncol=int(col.max()) + 1, nrow=int(row.max()) + 1); cell = row * grid['ncol'] + col; assert len(np.unique(cell)) == len(cell); spans = {}; from_sat = np.isfinite(z['ref_level']) & (z['ref_from'] >= 1) & (z['ref_from'] <= 3); arr = dict(cell=('u4', cell[order]), has=('u1', np.isfinite(z['level']).any(1).astype(np.uint8)[order]), ref_from=('u1', np.where(from_sat, z['ref_from'], 0).astype(np.uint8)[order]), ref=('i2', np.where(from_sat, np.rint(np.nan_to_num(z['ref_level']) * 100), -32768).astype(np.int64)[order]))
    for k in ('long', 'ten'):
        early, late = z[k + '_years'].tolist(); c = z[k + '_class']; x = z[k]; n = int((c > 0).sum()); f = z[k + '_false']; spans[k] = dict(early=list(early), late=list(late), no_level=int(((c == 0) & ~np.isfinite(z['level']).any(1) & ~from_sat).sum()), counts=dict(strong=int((c == 3).sum()), moderate=int((c == 2).sum()), weak=int((c == 1).sum()), higher=int(((c >= 2) & (x > 0)).sum()), lower=int(((c >= 2) & (x < 0)).sum())), by_chance=dict(strong=round(float(f[0]) * n), moderate=round(float(f[1]) * n)), error_m=round(float(np.nanmedian(z[k + '_error'])), 4))
        arr.update({k: ('i2', mm(x)[order]), k + '_error': ('u1', er(z[k + '_error'])[order]), k + '_class': ('u1', c[order])})
    kinds = [k[5:] for k in p if k.startswith('dots_')]; years = z['years']; first, last = int(years[0]), int(years[-1]); have = np.flatnonzero(np.isfinite(z['level']).any(1)); key = np.stack([row // SQUARE_30, col // SQUARE_30], 1); u, inv = np.unique(key[have], axis=0, return_inverse=True); total = 0
    sats = [dict(key=k, first=int(p['y0_' + k]), years=int(p['dots_' + k].shape[1])) for k in kinds]; lid = [round(float(v), 1) for v in p['lidar_year']] if 'lidar' in p else []
    for q, (a, b) in enumerate(u):
        i = have[inv.ravel() == q]; i = i[np.argsort(cell[i])]; A = dict(cell=('u4', cell[i]), level=('i2', mm(z['level'][i])), error=('u1', er(z['error'][i])))
        for k in kinds:
            A['dots_' + k] = ('i2', mm(p['dots_' + k][i]))
        if lid:
            A['lidar'] = ('i2', mm(p['lidar'][i]))
        total += pack(os.path.join(out, 'years', f'{a}_{b}.bin'), dict(what='flooding level of every year against its mean of the last ten years, mm (error: 255 = none; -32768 = none), what every satellite read on its own, and the lidar height of the ground', marsh=cid, first=first, last=last, sats=sats, lidar_years=lid), A)
    nb = pack(os.path.join(out, 'change.bin'), dict(what='change of the flooding level against the rest of the marsh, mm, at 30 m (Landsat pixels), with error (255 = none) and class (3 strong, 2 moderate, 1 weak, 0 no value); ref: flooding level of the place from Landsat, PlanetScope or Sentinel-2, cm (-32768: none of them has one); ref_from: 1 Landsat, 2 PlanetScope, 3 Sentinel-2; has: 1 where the place has yearly levels', marsh=cid, grid=grid, first=first, last=last, spans=spans, pixels=len(cell), with_years=len(have)), arr)
    return dict(map='change.bin', folder='years/', square=SQUARE_30, files=len(u), bytes=int(nb), bytes_years=int(total), first=first, last=last)


def pass_keys(s):
    """day (days since 1984-01-01, UTC), satellite and second of the day of every pass; (day, satellite) is the key of a pass in the cube format."""
    day = s['day'].astype(np.int64); sod = np.rint(s['sec'] - day * 86400).astype(np.int64); plat = [str(p) for p in s['plat']]
    assert len(set(zip(day.tolist(), plat))) == len(plat) and (sod >= 0).all() and (sod < 86400).all()
    return (day - EPOCH_DAY).astype(int).tolist(), plat, sod.astype(int).tolist()


def b64f32(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()


def passes(cid, s, out, generated, rule):
    """the pass table of one marsh -> passes.json. The levels are those of the store's first fit: ma_common.Levels of the marsh's tide
    station at each delay before the pass; 'obs' (tide tables plus the weather effect measured at the long gauge) is the array the fit used."""
    MC = PN.MC; st = int(s['station']); days, plat, sod = pass_keys(s); pred = s['Hpred'].astype('float32'); obs = s['H'].astype('float32')   # [delay, pass]
    ref_table = os.path.join(DATA, 'levels_sentinel2.json') if cid == GREAT else os.path.join(MDATA, f'levels_sentinel2_{st}.json')        # the datums the page shows for this station
    R = json.load(open(ref_table)); assert str(st) in R['tide_station'], (st, R['tide_station'])
    assert abs(R['msl'] - MC.STATIONS[st]['msl']) < 1e-6, (R['msl'], MC.STATIONS[st]['msl'])
    z = int(np.flatnonzero(PN.STEPS == 0)[0]); dep = s['dep']; ok = s['usable']
    num = lambda v: None if not np.isfinite(v) else round(float(v), 3)                 # noqa: E731
    g = s['gauge']; group = s['gidx'].astype(int); column = fold = np.full(len(plat), -1)
    if g is not None:                                                                  # the groups of the marsh gauge's fit, the column of the pass in the files of water/, and the half of the passes it is in
        column = g['column']; group, fold = (np.where(column >= 0, a[np.maximum(column, 0)], -1) for a in (g['gi'], g['fold'])); at = {x: i for i, x in enumerate(g['groups'])}
        for k in np.flatnonzero((column < 0) & ok):                                    # no measured level yet: the pass keeps the group of its month and kind, for the plot on the tide tables alone
            group[k] = at.get(f"{s['sensor'][k]} {int(s['month'][k]):02d}", -1)
    group = np.where(PC.storm_tides(s['H'], s['sec'], ok), -2, group)                  # left out for its water, not for its group: the page says so
    rows = [[days[k], plat[k], sod[k], num(pred[z, k]), num(obs[z, k]), str(s['item'][k]), int(ok[k]), None if not np.isfinite(dep[k]) else int(round(float(dep[k]) * 1000)),
             int(group[k]), str(s['sensor'][k]), int(s['frames'][k]), int(column[k]), int(fold[k])] for k in range(len(plat))]
    doc = dict(sensor='PlanetScope', complex=cid, station=st, generated=generated, day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=R['mhw'], msl=R['msl'],
               tide_station=R['tide_station'], residual_station=R['residual_station'],
               level_note='Water level of the marsh\'s tide station (ma_common.Levels): the tide tables, and the tide tables plus the departure measured at the long gauge. '
                          'float32, m NAVD88, one row of delays per pass; NaN where the gauge record has a gap.',
               lags_min=[int(m) for m in PN.STEPS], lag_note='minutes before the pass (negative: after it), the delays of the state-wide run',
               fit=rule, pred_f32=b64f32(pred.T), obs_f32=b64f32(obs.T),
               **(dict(corr_f32=b64f32(np.where(np.isfinite(dep), dep, 0.0)), corr_note='the departure of never-flooded ground from its usual value in each pass (float32, NDWI): '
                       'the fit takes it out of every reading of the pass') if rule['pass_correction'] else {}),
               columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs', 'item', 'usable', 'ref_dep_milli', 'group', 'kind', 'frames', 'water', 'fold'], scenes=rows,
               check=dict(usable=int(ok.sum()), in_fit=int(((group >= 0) & ((column >= 0) | (g is None))).sum()), passes=len(rows), ground_m=[PN.REF_LO, PN.REF_HI], limit=PN.CHECK_MAX,
                          note='A pass = one satellite on one UTC day (the frames of its strip merged; item is the first). usable = 1 when ground the tide never reaches '
                               '(lidar 1.9 to 3.0 m) read within 0.10 NDWI of the median of the passes of the same group (planet_cube.fit); ref_dep_milli is that '
                               'departure x 1000. group: the group of the fit the pass belongs to (index into fit.groups of this file), -1 when the fit leaves it out, -2 when it does so because '
                               'the pass is under a storm tide far above all others (planet_cube.storm_tides). '
                               'water: the column of the pass in the files of water/ (-1: no water level at some delay, not in them). fold: the half of the passes it is in when the level is '
                               'found twice to see whether it repeats.'))
    name = 'passes.json'; json.dump(doc, open(os.path.join(out, name), 'w'), separators=(',', ':'))
    return name, days, plat


def cube_init(paths, days, plat, row, col, lag, elev, tile, d):
    G.update(paths=paths, days=days, plat=plat, row=row, col=col, lag=lag, elev=elev, tile=tile, d=d)


def cube_task(task):
    """a run of blocks: read their pixels from every pass of the store, write the block files."""
    idx_all, cuts = task; Y = np.stack([np.load(p, mmap_mode='r')[idx_all] for p in G['paths']], 1); nbytes = 0; n = 0      # [pixel, pass]
    for a, b in zip(cuts[:-1], cuts[1:]):
        idx = idx_all[a:b]; b_r, b_c = int(G['row'][idx[0]] // BLOCK), int(G['col'][idx[0]] // BLOCK)
        data = np.ascontiguousarray(Y[a:b][None, :, :], dtype='<i2')                   # [band, pixel, pass]
        hdr = dict(sensor='PlanetScope', tile=G['tile'], block=[b_r, b_c], block_px=BLOCK, pixels=[[int(r), int(c)] for r, c in zip(G['row'][idx], G['col'][idx])],
                   days=G['days'], plat=G['plat'], bands=['ndwi'], scale=SCALE, nodata=PN.NODATA, units='NDWI',
                   lag_min=[int(v) for v in G['lag'][idx]], elev_cm=[None if v == -99999 else int(v) for v in G['elev'][idx]])
        hb = json.dumps(hdr, separators=(',', ':')).encode(); p = os.path.join(G['d'], f'{b_r}_{b_c}.bin')
        with open(p + '.tmp', 'wb') as fh:
            fh.write(struct.pack('<I', len(hb))); fh.write(hb); fh.write(data.tobytes())
        os.replace(p + '.tmp', p); nbytes += 4 + len(hb) + data.nbytes; n += 1
    return nbytes, n


def cube(cid, s, days, plat, out, stamp):
    """the pixel-series blocks of one marsh -> <out>/c<id>/. Returns the entry of the cube index."""
    row = s['row'].astype(np.int64); col = s['col'].astype(np.int64); P = len(row); tile = f'c{cid}'; d = os.path.join(out, tile); os.makedirs(d, exist_ok=True)
    by = row // BLOCK; bx = col // BLOCK; order = np.lexsort((col, row, bx, by)); key = np.stack([by, bx], 1)[order]
    starts = np.flatnonzero(np.r_[True, np.any(key[1:] != key[:-1], 1)]); ends = np.r_[starts[1:], P]
    lag = PN.STEPS[PN.lag_of(s['delay'][s['cell']])].astype(int)                       # the delay the fit used for the pixel
    z = s['lidar']; elev = np.where(np.isfinite(z), np.rint(np.where(np.isfinite(z), z, 0) * 100), -99999).astype(np.int64)
    T = s['transform']; blocks = [[int(key[a][0]), int(key[a][1])] for a in starts]; paths = list(s['paths']); per = max(1, 60000 // BLOCK ** 2); tasks = []
    for q in range(0, len(starts), per):                                               # about 60,000 pixels a task: 60,000 x 1,300 passes x 2 bytes = 160 MB
        a = starts[q]; last = min(q + per, len(starts)) - 1; b = ends[last]; tasks.append((order[a:b], (np.r_[starts[q:last + 1], b] - a).tolist()))
    nbytes = 0; n = 0; t0 = time.time()
    with ProcessPoolExecutor(WORKERS, initializer=cube_init, initargs=(paths, days, plat, row, col, lag, elev, tile, d)) as ex:
        for k, (nb, nn) in enumerate(ex.map(cube_task, tasks, chunksize=1)):
            nbytes += nb; n += nn
            if (k + 1) % 20 == 0 or k + 1 == len(tasks):
                print(f'    {tile}: {n:,} of {len(starts):,} blocks, {nbytes / 1e9:.2f} GB, {time.time() - t0:.0f} s', flush=True)
    assert n == len(starts) == len([f for f in os.listdir(d) if f.endswith('.bin')])
    entry = dict(crs='EPSG:4326', west=round(float(T[2]), 9), north=round(float(T[5]), 9), dlon=float(T[0]), dlat=float(-T[4]), width=int(s['width']), height=int(s['height']),
                 res_m=3, block_px=BLOCK, nscenes=len(days), marsh_pixels=P, mask=f'complex {cid}: the 3 m pixels inside a Sentinel-2 cell of the marsh', bands='ndwi', built=stamp,
                 source='PlanetScope surface reflectance (8-band SuperDove and 4-band Dove), NDWI = (green - NIR) / (green + NIR), usable-data mask applied (scenes with more than 0.5 % cloud: cloud and shadow by OmniCloudMask, snow by the usable-data mask); one reading a pass '
                        '(a satellite on a day, the frames of its strip merged)', blocks=blocks)
    for q in (0, len(starts) // 2, len(starts) - 1):                                   # read three blocks back and compare them with the store
        idx = order[starts[q]:ends[q]]; p = os.path.join(d, f'{int(by[idx[0]])}_{int(bx[idx[0]])}.bin')
        with open(p, 'rb') as fh:
            m = struct.unpack('<I', fh.read(4))[0]; h = json.loads(fh.read(m)); back = np.frombuffer(fh.read(), '<i2').reshape(1, len(h['pixels']), len(h['days']))
        want = np.stack([np.load(x, mmap_mode='r')[idx] for x in paths], 1)
        if not (np.array_equal(back[0], want) and h['pixels'] == [[int(r), int(c)] for r, c in zip(row[idx], col[idx])] and h['lag_min'] == [int(v) for v in lag[idx]]):
            sys.exit(f'read-back check of {p}: MISMATCH')
    print(f'  {tile}: {len(starts):,} blocks of {BLOCK} x {BLOCK} pixels, {P:,} pixels x {len(days)} passes, {nbytes / 1e9:.2f} GB; three blocks read back identical', flush=True)
    return entry, nbytes


def group_list(names):
    """the groups of the fit for the page: 'dormant 8' (a season and a sensor kind) or 'dormant 8 03' (a month as well)."""
    out = []
    for g in names:
        parts = g.split(' '); season, kind = parts[0], parts[1]; month = int(parts[2]) if len(parts) > 2 else None
        out.append(dict(key=g, season=season, kind=kind, **({'month': month} if month else {}),
                        label=f"{MONTH[month] if month else SEASON_LABEL[season]}, {SENSOR_LABEL.get(kind, kind)}"))
    return out


def rule_of(s):
    g = s['gauge']; head = dict(grid_m=[float(v) for v in s['grid']], r2_min=PC.R2_MIN, rise_min=PC.AMP_MIN, min_above=PC.MIN_ABOVE, min_below=PC.MIN_BELOW, growing_months=list(PN.GROWING), dormant_months=list(PN.DORMANT))
    note = ('NDWI = dry value of the pass\'s group + slope x (water level - flooding level, where positive); one level and one slope, a dry value per group (a season or a month, and a sensor kind). grid_m: the '
            'candidate levels as the float32 numbers of the search. A pass is in the fit when the pass table gives it a group. weak: a level whose rise is at least t_min times its uncertainty (t = root of: '
            'scatter explained / scatter left x (passes - groups that have passes - 2)) though the fit explains less than r2_min of the scatter. ')
    if g is None:
        return dict(head, min_per_season=2, groups=group_list(list(s['groups'])), kinds=s['kinds'], baseline=s['baseline'], pass_correction=s['corr'], weak=dict(t_min=s['t_weak'], rise_min=PC.AMP_MIN) if s['t_weak'] > 0 else None,
                    note='planet_cube.fit: ' + note + 'pass_correction: the departure of never-flooded ground in the pass (corr_f32 of the pass table) is taken out of every reading of that pass before the fit.')
    season = lambda m: PN.season_of(int(m))                                            # noqa: E731
    return dict(head, min_per_season=0, groups=group_list([f'{season(x.split()[1])} {x}' for x in g['groups']]), kinds=sorted({x.split()[0] for x in g['groups']}, reverse=True), baseline='month', pass_correction=False, weak=dict(t_min=7, rise_min=PC.AMP_MIN),
                gauge=True, halves_m=0.101, above=list(LC.ABOVE), steady=SR.RULE, note='planet_lag.levels: ' + note + 'The water level of a pass is the one of the marsh gauge at the pixel\'s tile, and the offset of the pass there is taken out of the reading first (the files of water/). Classes '
                '(logs_classes.py): strong = the fit explains r2_min or more AND the two halves of the passes give the level within halves_m of each other; moderate = one of the two (the repeat with t_min or more); weak = t_min alone. '
                'Fewer than above[1] passes above the level: weak at most; fewer than above[0]: no level, the pixel floods only under the highest tides. '
                'steady: where this gives no level and the pixel does not read wet at low water, the steady rise (planet_cube/steady_rise.py) is asked. The dry value of a group is its middle reading at water below low_m; a reading counts clip scatters at most; a level '
                'counts when shares[0] or more (where no level does: shares[1] or more) of the passes with water over tol_m above it, above or more of them, read more than up scatters wetter than dry; the best of those explains evidence scatters squared or more; class weak. '
                'Where no level counts, but the look highest passes read over look_up scatters wetter than dry (their middle value), the pixel floods only under the highest tides, from about the water of the last of them.')


def build_series(cid, s, bkey, root, build, generated):
    """the pixel series of one marsh -> <root>/c<id>/k<stamp>/. Returns (folder name, key.json)."""
    name = 'k' + build[1:]; d = os.path.join(root, f'c{cid}', name); os.makedirs(d, exist_ok=True); days, plat, _ = pass_keys(s)
    entry, nbytes = cube(cid, s, days, plat, d, generated)
    json.dump({f'c{cid}': entry}, open(os.path.join(d, 'cube_index.json'), 'w'), separators=(',', ':'))
    json.dump(dict(generated=generated, sensor='PlanetScope', res_m=3, block_px=BLOCK, bands=['ndwi'], scale=SCALE, nodata=PN.NODATA, pixels=entry['marsh_pixels'], passes=entry['nscenes'],
                   blocks=len(entry['blocks']), what='NDWI of every PlanetScope pass for every 3 m marsh pixel, arranged by pixel for the Inundation Viewer (MassMarsh-Portal-Test, '
                   'scripts/build_inundation_viewer_planetscope.py). A derived product; no imagery.', attribution=ATTRIBUTION), open(os.path.join(d, 'cube_meta.json'), 'w'), indent=1)
    key = dict(blocks_key=bkey, built=generated, folder=name, blocks=len(entry['blocks']), block_bytes=int(nbytes), passes=entry['nscenes'], pixels=entry['marsh_pixels'],
               fingerprint=fingerprint(entry), cube_built=entry['built'])
    tmp = os.path.join(d, 'key.json.tmp'); json.dump(key, open(tmp, 'w'), indent=1); os.replace(tmp, os.path.join(d, 'key.json'))               # last: the series is complete
    return name, key


def build_marsh(cid, s, key, tag, root, build, generated, series):
    """the layers of one marsh -> <root>/c<id>/<build>/. Returns its entry of the index."""
    d = os.path.join(root, f'c{cid}', build); os.makedirs(d, exist_ok=True); kname, K = series; g = s['gauge']; m = layer(cid, s, d); m['fit'] = tag[1:] or 'all'; c = m['counts']; P = m['pixels']
    print(f"complex {cid} ({m['name']}, {'marsh gauge' if m['gauge'] else 'first fit'}): {m['ncol']} x {m['nrow']} pixels of 3 m, {P:,} marsh pixels: strong {100 * c['strong'] / P:.1f} %, moderate {100 * c['moderate'] / P:.1f}, weak {100 * c['weak'] / P:.1f}; only the highest tides "
          f"{100 * c['highest'] / P:.1f}, no water seen {100 * c['dry'] / P:.1f}, below high water but unchanged {100 * c['hidden'] / P:.1f}, mostly wet {100 * c['wet'] / P:.1f}; {m['passes_all']} passes, {m['scenes']} in the fit, highest water {m['highest_water_m']} m; {m['image']} {m['bytes'] / 1e6:.2f} MB", flush=True)
    m['passes'], days, plat = passes(cid, s, d, generated, rule_of(s))
    if g is not None:
        m['water'] = water_files(cid, s, d); print(f"  marsh gauge: {m['water']['files']} files, {m['water']['bytes'] / 1e6:.1f} MB", flush=True)
        if g['change'] is not None:
            m['change'] = change_files(cid, s, d); print(f"  change: maps {m['change']['bytes'] / 1e6:.2f} MB, yearly levels {m['change']['files']} files, {m['change']['bytes_years'] / 1e6:.1f} MB", flush=True)
        if g['own_change'] is not None:
            m['own'] = own_files(cid, s, d); o = m['own']; c = o['counts']; print(f"  PlanetScope alone: {c['strong']:,} strong, {c['moderate']:,} moderate, {c['weak']:,} weak, error {100 * o['error_m']:.1f} cm a decade from {o['bins']} bins; {o['image']} {o['bytes'] / 1e6:.2f} MB, bins {o['files']:,} files, {o['bytes_bins'] / 1e6:.0f} MB", flush=True)
    read_back(cid, s, m, d)
    m.update(cube=f'{FOLDER}c{cid}/{build}/', blocks_cube=f'{FOLDER}c{cid}/{kname}/', build=build, built=generated, tile=f'c{cid}', blocks=K['blocks'], block_bytes=K['block_bytes'],
             fingerprint=K['fingerprint'], cube_built=K['cube_built'], series=kname, blocks_key=K['blocks_key'], store_key=key)
    tmp = os.path.join(d, 'entry.json.tmp'); json.dump(m, open(tmp, 'w'), indent=1); os.replace(tmp, os.path.join(d, 'entry.json'))          # last: the layer is complete
    return m


def read_back(cid, s, m, d):
    """the files as the page reads them against the store: the water level of 200 pixels' tiles on every pass, and the yearly levels and changes of 200 Landsat pixels"""
    rng = np.random.default_rng(cid); g = s['gauge']
    if g is None:
        return
    want = g['W'] @ g['X']; off = g['W'] @ g['O']; worst = 0.0
    for i in rng.integers(0, len(s['row']), 200):
        tr, tc = int(s['row'][i]) // TILE, int(s['col'][i]) // TILE; h, a = unpack(os.path.join(d, 'water', f'{tr // SQUARE}_{tc // SQUARE}.bin')); t = int(np.flatnonzero((a['tile'] == [tr, tc]).all(1))[0]); k = int(g['tile_of'][i])
        x = (a['w'][t][:, None] * a['X'][a['wi'][t]].astype(np.float64)).sum(0); o = (a['w'][t][:, None] * a['O'][a['wi'][t]].astype(np.float64)).sum(0); worst = max(worst, float(np.abs(x - want[k]).max()), float(np.abs(o - off[k]).max())); assert np.array_equal(a['use'][a['own'][t]].astype(bool), g['use'][g['own'][k]])
    assert worst < 2e-6, worst
    if g['change'] is not None:
        z = g['change']; h, a = unpack(os.path.join(d, 'change.bin')); G = h['grid']; pos = {int(v): j for j, v in enumerate(a['cell'])}
        for i in rng.integers(0, len(z['E']), 200):
            c, r = int((z['E'][i] - G['e0']) // 30), int((G['n1'] - z['N'][i]) // 30); j = pos[r * G['ncol'] + c]
            for k in h['spans']:
                assert (a[k][j] == -32768 and not np.isfinite(z[k][i])) or abs(a[k][j] / 1000 - z[k][i]) <= 0.00051; assert a[k + '_class'][j] == z[k + '_class'][i]
            p = os.path.join(d, 'years', f'{r // SQUARE_30}_{c // SQUARE_30}.bin'); fin = np.isfinite(z['level'][i])
            if fin.any():
                h2, b = unpack(p); j = int(np.flatnonzero(b['cell'] == r * G['ncol'] + c)[0]); assert np.array_equal(b['level'][j] != -32768, fin) and np.abs(b['level'][j][fin] / 1000 - z['level'][i][fin]).max() <= 0.00051
    if g['own_change'] is not None:
        o = g['own_change']; im = np.asarray(Image.open(os.path.join(d, 'own.png'))).astype(np.int64)
        for i in rng.integers(0, len(s['row']), 200):
            r, c = int(s['row'][i]), int(s['col'][i]); e, lo, hi = im[r - m['row0'], c - m['col0']]; k = hi >> 2 & 3; assert k == o['cls'][i]
            if not k:
                assert e == o['why'][i]; continue
            a, b = o['start'][i:i + 2]; h, z = unpack(os.path.join(d, 'own', f'{r // OWN_SQUARE}_{c // OWN_SQUARE}.bin')); j = int(np.flatnonzero(z['px'] == r % OWN_SQUARE * OWN_SQUARE + c % OWN_SQUARE)[0]); at = int(z['n'][:j].sum()); q = slice(at, at + int(z['n'][j]))
            assert z['n'][j] == b - a and hi >> 4 == min(b - a, 15) and abs((lo | (hi & 3) << 8) - OWN_ZERO - np.clip(o['rate'][i] / OWN_STEP, -OWN_ZERO, OWN_ZERO)) <= 0.51 and abs(e - o['error'][i] / OWN_STEP) <= 0.51 + (o['error'][i] < OWN_STEP / 2)
            assert np.abs(z['shift'][q] / 1000 - o['shift'][a:b]).max() < 0.00051 and np.abs(z['error'][q] / 1000 - o['shift_error'][a:b]).max() < 0.00051 and np.abs((z['mid'][q] & 32767) / 100 + h['year0'] - o['middle'][a:b]).max() < 0.0052 and np.array_equal(z['mid'][q] >> 15, o['kind'][a:b]) and np.array_equal(h['year0'] + (z['years'][q].astype(int) & 15), o['first'][a:b]) and np.array_equal(z['years'][q] >> 4, o['last'][a:b] - o['first'][a:b])
    print(f'  read back: 200 pixels\' water levels within {worst:.1e} m of the analysis' + ('; 200 places\' changes and yearly levels equal' if g['change'] is not None else '') + ('; 200 pixels\' rates and bins equal' if g['own_change'] is not None else ''), flush=True)


def prune(root, cid, keep):
    """delete the layers of a marsh older than its newest `keep` complete ones, the pixel series no kept layer points to (the newest
    complete one always stays), and what an interrupted build left behind them."""
    d = os.path.join(root, f'c{cid}'); done = builds_of(root, cid); stay = {b for b, _ in done[-max(1, keep):]}; n = 0
    ser = series_of(root, cid); used = {e.get('series') for b, e in done if b in stay} | ({ser[-1][0]} if ser else set())
    for b in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if (re.fullmatch(r'b\d{14}', b) and b not in stay and done and b < done[-1][0]) or (re.fullmatch(r'k\d{14}', b) and b not in used and ser and b < ser[-1][0]):
            shutil.rmtree(os.path.join(d, b)); n += 1
    return n


def write_index(root, generated):
    """INDEX from the newest complete build (of this LAYOUT) of every marsh folder. Left as it is when nothing changed. Returns (changed, marshes)."""
    marshes = {}
    for name in sorted((x for x in os.listdir(root) if re.fullmatch(r'c\d+', x)), key=lambda x: int(x[1:])):
        every = [e for _, e in builds_of(root, int(name[1:]))]; got = [e for e in every if e.get('layout') == LAYOUT]
        if got:
            marshes[name[1:]] = got[-1]
        elif every:
            print(f'complex {name[1:]}: only layers of an older layout: NOT in the index until it is built again', flush=True)
    head = dict(format=3, pixel_m=3, index='NDWI', level0_m=LEVEL0, step_m=STEP, none=NONE, outside=OUTSIDE, lag_offset=LAG_OFFSET, block=BLOCK, folder=FOLDER,
                kinds={'3': 'strong', '2': 'moderate', '1': 'weak', '4': 'floods only under the highest tides', '5': 'no water seen', '6': 'reads wet at most tides', '7': 'too few readings', '8': 'no level', '9': 'ground lies below high water, but its reading does not change'},
                source='TidePixelExplorer/planet_cube (RESULTS.md section 44)', attribution=ATTRIBUTION, credit=CREDIT,
                note='every marsh has builds of its own: marshes.<id>.cube is the folder of its layers on the data server, with the level image (image), the pass table (passes, which also holds the rule of the '
                     'fit), the water levels of the marsh gauge (water), the change through the years (change) and the change from PlanetScope alone (own); marshes.<id>.blocks_cube is the folder of its pixel series, blocks '
                     '<blocks_cube><tile>/<block row>_<block col>.bin, rows and columns of the site grid (row0, col0 of a marsh: where its image starts on that grid)')
    p = os.path.join(root, INDEX)
    if os.path.exists(p):
        old = json.load(open(p))
        if old.get('marshes') == marshes and all(old.get(k) == v for k, v in head.items()):
            return False, marshes
    idx = dict(format=head['format'], generated=generated); idx.update({k: v for k, v in head.items() if k != 'format'}); idx['marshes'] = marshes
    json.dump(idx, open(p + '.tmp', 'w'), indent=1); os.replace(p + '.tmp', p)                                                           # switched last
    return True, marshes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=OUT_DEFAULT, help='the folder for the data server (not a web server itself)')
    ap.add_argument('--fit', default='all', help='which fit of the store the layer shows: all, 8, m, c or a join of them such as 8_m_c (see the head of this file)')
    ap.add_argument('--marshes', default='', help='marsh ids, comma separated (default: every marsh of the store)')
    ap.add_argument('--keep', type=int, default=2, help='builds of a marsh kept in the folder, the newest ones'); ap.add_argument('--force', action='store_true')
    A = ap.parse_args(); t0 = time.time(); tag = '' if A.fit == 'all' else '_' + A.fit
    now = datetime.datetime.now(datetime.timezone.utc); generated = now.strftime('%Y-%m-%dT%H:%M:%S'); build = 'b' + now.strftime('%Y%m%d%H%M%S')
    os.makedirs(A.out, exist_ok=True); ids = [int(c) for c in A.marshes.split(',')] if A.marshes else PC.all_sites(); built = []; same = []; wrote = []
    for cid in ids:
        s = stack_of(cid, tag)
        if s is None:
            continue
        bkey = blocks_key(s); ser = series_of(A.out, cid); t1 = time.time()
        if ser and ser[-1][1]['blocks_key'] == bkey and not A.force:
            series = ser[-1]
        else:
            series = build_series(cid, s, bkey, A.out, build, generated); wrote.append(cid)
            print(f"  complex {cid}: pixel series {series[0]} complete, {series[1]['block_bytes'] / 1e9:.2f} GB in {series[1]['blocks']:,} blocks, {time.time() - t1:.0f} s", flush=True)
        key = store_key(s, tag, bkey); got = builds_of(A.out, cid)
        if got and got[-1][1].get('store_key') == key and not A.force:
            same.append(cid); continue
        build_marsh(cid, s, key, tag, A.out, build, generated, series); built.append(cid); prune(A.out, cid, A.keep)
    changed, marshes = write_index(A.out, generated)
    print(f"{build}: pixel series written for {wrote or 'no marsh'}; layer built for {built or 'no marsh'}; unchanged {same or 'none'}; {INDEX} {'switched' if changed else 'left as it is'}: "
          f"{len(marshes)} marshes ({', '.join(marshes)}) ({time.time() - t0:.0f} s)", flush=True)


if __name__ == '__main__':
    main()
