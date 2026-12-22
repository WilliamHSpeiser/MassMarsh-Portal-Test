#!/usr/bin/env python3
"""PlanetScope in the Inundation Viewer (experimental page): everything the page reads for it, written as ONE folder for the
data server, so that an update of the cube needs no page build and no push.
William Speiser, 2026-12-14 (map layer), 2026-12-15 (plots), 2026-12-21 (William: "update the pixel cube and also make the
massmarshviewer tool hardy to updates of the pixel cube so it doesnt take significant effort to update the inundation viewer").

Source: the pixel store of TidePixelExplorer/planet_cube/planet_cube.py (steps stack and fit): NDWI of every PASS (one
satellite on one UTC day, the frames of a strip merged) for every 3 m marsh pixel of a site, the pass check, the water
levels, and the fit (one flooding level and one slope a pixel, a dry NDWI for each group of passes: season x sensor kind).

Output: <out>/ (default /mnt/fastdata/planet_cube_server/pixel_cube_planet_v2/), to be copied to the data server as
massmarsh_rs/pixel_cube_planet_v2/ (the NAS web folder; planet_cube.py publish does it; only when William copies it or
approves the copy; MassMarsh data never go to a third-party host). EVERY MARSH HAS A FOLDER OF ITS OWN, and in it the pixel
series and the map layer in folders of their own, so that adding a marsh or new scenes of one marsh writes and copies that
marsh alone, and a new fit (another rule, new water levels) writes and copies the small layer folder alone:
  planetscope_index.json           the ONE file the page asks for by a fixed name, never cached: the marshes that have the
                                   layer, for each the folder of its layer in use (cube) and of its pixel series
                                   (blocks_cube), its lattice, counts and checks; how the level image is coded; the block size
  c<id>/b<stamp>/level.png         the LAYER. 8-bit grey, one image pixel per 3 m pixel of the lattice (cut to the marsh
                                   pixels): 0 = not a marsh pixel, 255 = marsh pixel without a level,
                                   1 ... 254 = level0_m + (value - 1) * step_m, m NAVD88
  c<id>/b<stamp>/passes.json       the passes of the marsh: day (days since 1984-01-01), satellite, time, first Planet item
                                   id, the pass check (usable, and how far never-flooded ground read from its usual value),
                                   its group in the fit (-1: not in the fit), the sensor kind, the number of frames, and the
                                   water level at the pass and at 49 delays (-60 to 180 min in steps of 5) as float32, the
                                   very numbers the fit used (tide tables alone, and with the weather effect). And "fit":
                                   the rule of the fit for this marsh (the candidate levels as the float32 numbers the
                                   analysis searched, the thresholds, the groups, and whether the departure of the
                                   never-flooded ground is taken out of each pass: corr_f32 then holds that number for
                                   every pass, as float32) so that the page can repeat the fit for one pixel
  c<id>/b<stamp>/entry.json        the marsh's entry of the index, written LAST: a layer folder without it is not complete.
                                   store_key: the fingerprint of what the layer was made from (pixel series, pass table, fit)
  c<id>/k<stamp>/c<id>/<block row>_<block col>.bin   the PIXEL SERIES, in the block format of the MassMarsh pixel cubes, read
                                   by the page's own reader: uint32 header length, JSON header, int16 [band][pixel][pass]. One
                                   band, NDWI x 10000 (-32768 = no reading). A block is BLOCK x BLOCK pixels of the site grid;
                                   the header lists its pixels as [row, column] of the site grid and gives for each the tide
                                   delay the fit used (lag_min, that of the Sentinel-2 cell it lies in) and the lidar ground
                                   height (elev_cm).
  c<id>/k<stamp>/cube_index.json, cube_meta.json, key.json   the grid, the build stamp and the list of blocks; what the cube
                                   is; key.json is written LAST and carries blocks_key, the fingerprint of the passes of the
                                   store: while it stays the same the blocks are not written again
The index is put together from the newest complete layer of every marsh folder and switched last, so the page never sees
half a build; older layers of a marsh are deleted (--keep N keeps the newest N, default 2) and with them the pixel series no
kept layer points to.
The cube is a derived product (NDWI arranged by pixel): no imagery.
Env Chapter3:  python -u scripts/build_inundation_viewer_planetscope.py [--out DIR] [--fit TAG] [--marshes 3,5] [--keep N] [--force]
  --marshes  the marshes to look at (default: every marsh of the store that has a fit); the others keep their build
  --fit TAG  which fit of the store the layer shows (planet_cube.py writes table_<TAG>.npz and fit_<TAG>.npz): all = every
             pass with a dry value per season and sensor kind; 8 = the 8-band passes alone; m = a dry value per month;
             c = the departure of the never-flooded ground taken out of each pass; joined with "_" (8_m, m_c, 8_m_c)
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
PN = PC.PN
OUT_DEFAULT = PC.LOCAL

NAMES = {3: 'Great Marsh', 5: 'Essex Bay', 48: 'Barnstable Harbor'}      # the page names marshes itself; this is for the reader of the index
LAYOUT = 4                      # raise it when what a marsh's folders hold changes: every marsh is then built again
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
    return s


def blocks_key(s):
    """the fingerprint of what the pixel-series blocks are made from: the passes of the store (name, size, time written) and the pixels."""
    h = hashlib.sha256(f'layout {LAYOUT}|block {BLOCK}|'.encode())
    for p in s['paths']:
        st = os.stat(p); h.update(f'{os.path.basename(p)}:{st.st_size}:{st.st_mtime_ns}|'.encode())
    for a in (s['day'], s['sec'], s['row'], s['col'], s['cell'], s['delay'], s['lidar']):
        h.update(np.ascontiguousarray(a).tobytes())
    h.update('|'.join(s['plat']).encode())
    return h.hexdigest()[:32]


def store_key(s, tag, bkey):
    """the fingerprint of what a marsh's layer is made from: its pixel series, the pass table and the fit."""
    h = hashlib.sha256(f"layout {LAYOUT}|fit {tag or 'all'}|{bkey}|{s['baseline']}|{s['corr']}|{s['kinds']}|".encode())
    for a in (s['usable'], s['gidx'], s['H'], s['Hpred'], s['dep'], s['grid'], s['frames'], s['fit']['accept'], s['fit']['level'], s['fit']['weak']):
        h.update(np.ascontiguousarray(a).tobytes())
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


def level_image(s, which, path):
    """the levels of the pixels `which` as the 8-bit image of the page -> path. Returns its three check sums."""
    row, col = s['row'], s['col']; L = s['fit']['level']; r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max())
    code = np.full((r1 - r0 + 1, c1 - c0 + 1), OUTSIDE, np.uint8); code[row - r0, col - c0] = NONE
    if which.any():
        v = 1 + np.rint((L[which].astype(np.float64) - LEVEL0) / STEP).astype(np.int64); assert v.min() >= 1 and v.max() <= 254, (v.min(), v.max())
        code[row[which] - r0, col[which] - c0] = v.astype(np.uint8)
    Image.fromarray(code).save(path, optimize=True)
    back = np.asarray(Image.open(path)); assert back.dtype == np.uint8 and np.array_equal(back, code)                          # the file holds exactly these values
    return dict(sum=int(code.astype(np.int64).sum()), none=int((code == NONE).sum()), levels=int(((code > 0) & (code < NONE)).sum())), int((code != OUTSIDE).sum())


def layer(cid, s, out):
    """the map layer: the image of the flooding levels (and, where the fit has a weak class, a second image with the levels of that
    class alone) and what the index says about the marsh."""
    row, col, T = s['row'], s['col'], s['transform']                                   # a, b, c, d, e, f of the affine
    a = s['fit']['accept']; L = s['fit']['level']; w = s['fit']['weak']
    r0, r1, c0, c1 = int(row.min()), int(row.max()), int(col.min()), int(col.max()); nrow, ncol = r1 - r0 + 1, c1 - c0 + 1
    name = 'level.png'; check, pixels = level_image(s, a, os.path.join(out, name)); extra = {}
    if w.any():
        assert not (a & w).any(); cw, _ = level_image(s, w, os.path.join(out, 'level_weak.png'))
        extra = dict(image_weak='level_weak.png', with_weak=int(w.sum()), check_weak=cw, bytes_weak=os.path.getsize(os.path.join(out, 'level_weak.png')))
    infit = s['infit']; hmax = float(np.nanmax(s['H'][PN.lag_of(np.median(s['delay']))][infit])); lv = L[a]; assert np.isfinite(hmax)
    return dict(id=cid, name=NAMES.get(cid, f'Marsh {cid}'), image=name, ncol=ncol, nrow=nrow, row0=r0, col0=c0,
                west=round(float(T[2] + c0 * T[0]), 9), north=round(float(T[5] + r0 * T[4]), 9), dlon=float(T[0]), dlat=float(-T[4]),
                pixels=pixels, with_level=int(a.sum()), passes_all=int(len(infit)), scenes=int(infit.sum()),
                first=str(s['item'][infit][0])[:8], last=str(s['item'][infit][-1])[:8],
                highest_water_m=round(hmax, 2), level_min_m=round(float(lv.min()), 2) if len(lv) else None, level_max_m=round(float(lv.max()), 2) if len(lv) else None,
                level_median_m=round(float(np.median(lv)), 2) if len(lv) else None, check=check, bytes=os.path.getsize(os.path.join(out, name)), **extra)


def pass_keys(s):
    """day (days since 1984-01-01, UTC), satellite and second of the day of every pass; (day, satellite) is the key of a pass in the cube format."""
    day = s['day'].astype(np.int64); sod = np.rint(s['sec'] - day * 86400).astype(np.int64); plat = [str(p) for p in s['plat']]
    assert len(set(zip(day.tolist(), plat))) == len(plat) and (sod >= 0).all() and (sod < 86400).all()
    return (day - EPOCH_DAY).astype(int).tolist(), plat, sod.astype(int).tolist()


def b64f32(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()


def passes(cid, s, out, generated, rule):
    """the pass table of one marsh -> c<id>_passes.json. The levels are those of the store's fit: ma_common.Levels of the marsh's tide
    station at each delay before the pass; 'obs' (tide tables plus the weather effect measured at the long gauge) is the array the fit used."""
    MC = PN.MC; st = int(s['station']); days, plat, sod = pass_keys(s); pred = s['Hpred'].astype('float32'); obs = s['H'].astype('float32')   # [delay, pass]
    ref_table = os.path.join(DATA, 'levels_sentinel2.json') if cid == GREAT else os.path.join(MDATA, f'levels_sentinel2_{st}.json')        # the datums the page shows for this station
    R = json.load(open(ref_table)); assert str(st) in R['tide_station'], (st, R['tide_station'])
    assert abs(R['msl'] - MC.STATIONS[st]['msl']) < 1e-6, (R['msl'], MC.STATIONS[st]['msl'])
    z = int(np.flatnonzero(PN.STEPS == 0)[0]); dep = s['dep']; ok = s['usable']
    num = lambda v: None if not np.isfinite(v) else round(float(v), 3)                 # noqa: E731
    rows = [[days[k], plat[k], sod[k], num(pred[z, k]), num(obs[z, k]), str(s['item'][k]), int(ok[k]), None if not np.isfinite(dep[k]) else int(round(float(dep[k]) * 1000)),
             int(s['gidx'][k]), str(s['sensor'][k]), int(s['frames'][k])] for k in range(len(plat))]
    doc = dict(sensor='PlanetScope', complex=cid, station=st, generated=generated, day_epoch='1984-01-01', datum='NAVD88', units='m', mhw=R['mhw'], msl=R['msl'],
               tide_station=R['tide_station'], residual_station=R['residual_station'],
               level_note='Water level of the marsh\'s tide station (ma_common.Levels): the tide tables, and the tide tables plus the departure measured at the long gauge. '
                          'float32, m NAVD88, one row of delays per pass; NaN where the gauge record has a gap.',
               lags_min=[int(m) for m in PN.STEPS], lag_note='minutes before the pass (negative: after it), the delays of the state-wide run',
               fit=rule, pred_f32=b64f32(pred.T), obs_f32=b64f32(obs.T),
               **(dict(corr_f32=b64f32(np.where(np.isfinite(dep), dep, 0.0)), corr_note='the departure of never-flooded ground from its usual value in each pass (float32, NDWI): '
                       'the fit takes it out of every reading of the pass') if rule['pass_correction'] else {}),
               columns=['day', 'plat', 'sec_of_day_utc', 'h_pred', 'h_obs', 'item', 'usable', 'ref_dep_milli', 'group', 'kind', 'frames'], scenes=rows,
               check=dict(usable=int(ok.sum()), in_fit=int(s['infit'].sum()), passes=len(rows), ground_m=[PN.REF_LO, PN.REF_HI], limit=PN.CHECK_MAX,
                          note='A pass = one satellite on one UTC day (the frames of its strip merged; item is the first). usable = 1 when ground the tide never reaches '
                               '(lidar 1.9 to 3.0 m) read within 0.10 NDWI of the median of the passes of the same group (planet_cube.fit); ref_dep_milli is that '
                               'departure x 1000. group: the group of the fit the pass belongs to (index into fit.groups of this file), -1 when the fit leaves it out.'))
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
                 source='PlanetScope surface reflectance (8-band SuperDove and 4-band Dove), NDWI = (green - NIR) / (green + NIR), usable-data mask applied; one reading a pass '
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
    return dict(grid_m=[float(v) for v in s['grid']], r2_min=PC.R2_MIN, rise_min=PC.AMP_MIN, min_above=PC.MIN_ABOVE, min_below=PC.MIN_BELOW, min_per_season=2,
                growing_months=list(PN.GROWING), dormant_months=list(PN.DORMANT), groups=group_list(list(s['groups'])), kinds=s['kinds'], baseline=s['baseline'],
                pass_correction=s['corr'], weak=dict(t_min=s['t_weak'], rise_min=PC.AMP_MIN) if s['t_weak'] > 0 else None,
                note='planet_cube.fit: NDWI = dry value of the pass\'s group + slope x (water level - flooding level, where positive); one level and one slope, a dry '
                     'value per group (a season or a month, and a sensor kind). grid_m: the candidate levels as the float32 numbers of the search. A pass is in the fit '
                     'when the pass table gives it a group. pass_correction: the departure of never-flooded ground in the pass (corr_f32 of the pass table) is taken '
                     'out of every reading of that pass before the fit. weak: the weak class, a level whose fit explains less than r2_min of the scatter but whose rise is '
                     'at least t_min times its uncertainty (t = root of: scatter explained / scatter left x (passes - groups that have passes - 2)); its levels are in image_weak.')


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
    """the layer of one marsh -> <root>/c<id>/<build>/. Returns its entry of the index."""
    d = os.path.join(root, f'c{cid}', build); os.makedirs(d, exist_ok=True); kname, K = series
    m = layer(cid, s, d); m['by_group'] = {g: int((s['gidx'] == i).sum()) for i, g in enumerate(s['groups'])}; m['kinds'] = s['kinds']; m['fit'] = tag[1:] or 'all'
    print(f"complex {cid} ({m['name']}): {m['ncol']} x {m['nrow']} pixels of 3 m, {m['pixels']:,} marsh pixels, {m['with_level']:,} with a level "
          f"({100 * m['with_level'] / m['pixels']:.1f} %), weak class {m.get('with_weak', 0):,} ({100 * m.get('with_weak', 0) / m['pixels']:.1f} %), {m['passes_all']} passes, {m['scenes']} in the fit, highest water {m['highest_water_m']} m; {m['image']} {m['bytes'] / 1e6:.2f} MB", flush=True)
    name, days, plat = passes(cid, s, d, generated, rule_of(s))
    m.update(cube=f'{FOLDER}c{cid}/{build}/', blocks_cube=f'{FOLDER}c{cid}/{kname}/', build=build, built=generated, tile=f'c{cid}', passes=name, blocks=K['blocks'], block_bytes=K['block_bytes'],
             fingerprint=K['fingerprint'], cube_built=K['cube_built'], series=kname, blocks_key=K['blocks_key'], store_key=key)
    tmp = os.path.join(d, 'entry.json.tmp'); json.dump(m, open(tmp, 'w'), indent=1); os.replace(tmp, os.path.join(d, 'entry.json'))          # last: the layer is complete
    return m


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
    """planetscope_index.json from the newest complete build of every marsh folder. Left as it is when nothing changed. Returns (changed, marshes)."""
    marshes = {}
    for name in sorted((x for x in os.listdir(root) if re.fullmatch(r'c\d+', x)), key=lambda x: int(x[1:])):
        got = builds_of(root, int(name[1:]))
        if got:
            marshes[name[1:]] = got[-1][1]
    head = dict(format=2, pixel_m=3, index='NDWI', level0_m=LEVEL0, step_m=STEP, none=NONE, outside=OUTSIDE, block=BLOCK, folder=FOLDER,
                source='TidePixelExplorer/planet_cube (RESULTS.md section 44)', attribution=ATTRIBUTION, credit=CREDIT,
                note='every marsh has builds of its own: marshes.<id>.cube is the folder of its layer on the data server, with the level image (image) and the pass table '
                     '(passes, which also holds the rule of the fit); marshes.<id>.blocks_cube is the folder of its pixel series, blocks <blocks_cube><tile>/<block row>_<block col>.bin, '
                     'rows and columns of the site grid (row0, col0 of a marsh: where its image starts on that grid)')
    p = os.path.join(root, 'planetscope_index.json')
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
    print(f"{build}: pixel series written for {wrote or 'no marsh'}; layer built for {built or 'no marsh'}; unchanged {same or 'none'}; planetscope_index.json {'switched' if changed else 'left as it is'}: "
          f"{len(marshes)} marshes ({', '.join(marshes)}) ({time.time() - t0:.0f} s)", flush=True)


if __name__ == '__main__':
    main()
