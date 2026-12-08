#!/usr/bin/env python3
"""Where on the ground does a cell of the Landsat pixel-series cube come from? A check against Earth Engine for the
Inundation Viewer. William Speiser, 2026-12-06.

Why: the cube lattice has cell edges at multiples of 30 m (tiles of 30 km), but Landsat Collection 2 pixels in UTM 19N
have their CENTRES at multiples of 30 m, so no cube cell coincides with a real Landsat pixel. Each scene reached the cube
through two nearest-neighbour steps (scene -> per path/row stack -> tile, ~/.cache/massmarsh_rs/tile_landsat.py), and
the stacks sit on grids of their own. This script measures the result instead of trusting the chain.

How: for a set of clear scenes (every source stack and every Landsat generation, plus the most recent scene), the true
pixels are read from Earth Engine on the scene's own lattice (no resampling), MNDWI is computed exactly as the cube
builder does, and the cube values of the same pass are compared with the true pixel displaced by each candidate offset
(-45, -15, +15, +45 m east and north of the cell centre). The offset whose values agree (within 1 count of the int16
scale) for nearly every cell is where the cell's value comes from.

Needs the cube blocks cached by build_inundation_viewer_data.py (<work>/cube_cache/pixel_cube) and <work>/scene_times_landsat.csv.
Env Chapter3:  python -u scripts/check_inundation_viewer_landsat_footprint.py
Writes <work>/landsat_footprint_check.csv and prints one line per scene.

Other tiles (added 2026-12-07, when the tool was taken to the other Massachusetts marshes):
    python -u scripts/check_inundation_viewer_landsat_footprint.py --tile z19_x12_y153 [--tile ...]
For the clearest passes of every source stack and Landsat generation in the tile, the cube cells are split by how the
block lists the pass (once, first of two listings, second of two) and each group is compared with every scene row of
that pass at every candidate offset. The answer says which scene row a listing holds and where its pixels sit, which
is what the build (ma_marshes/ma_build.py, build_inundation_viewer_data.py) needs to put every reading on one footprint.
Writes <work>/landsat_footprint_check_tiles.csv (rows of earlier tiles are kept).
"""
import glob
import json
import os
import re
import struct
import sys

import numpy as np
import pandas as pd

WORK = '/home/williamcoast/Desktop/Projects/TidePixelExplorer'
CUBE = os.path.join(WORK, 'cube_cache', 'pixel_cube')
RES = 30.0
TILE_M = 30000.0
NODATA = -32768
OFFSETS = (-45.0, -15.0, 15.0, 45.0)
BANDS = {5: ('SR_B2', 'SR_B5'), 7: ('SR_B2', 'SR_B5'), 8: ('SR_B3', 'SR_B6'), 9: ('SR_B3', 'SR_B6')}   # green, swir1


def read_block(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[:4])[0]
    h = json.loads(b[4:4 + n])
    a = np.frombuffer(b[4 + n:], '<i2').reshape(len(h['bands']), len(h['pixels']), len(h['days']))
    return h, a


def cube_pass(day, plat, which):
    """Cell centres (E, N) and MNDWI of one pass. which = 0: first listing of the pass in a block, 1: second listing
    (the next scene row of the same orbit). Also returns how many blocks list the pass once / twice."""
    E, N, V = [], [], []; once = twice = 0
    for tile_dir in sorted(glob.glob(os.path.join(CUBE, 'z19_*'))):
        tile = os.path.basename(tile_dir)
        x0 = int(tile.split('_x')[1].split('_')[0]) * TILE_M; y1 = (int(tile.split('_y')[1]) + 1) * TILE_M
        for p in glob.glob(os.path.join(tile_dir, '*.bin')):
            h, a = read_block(p)
            k = [i for i, (d, pl) in enumerate(zip(h['days'], h['plat'])) if d == day and pl == plat]
            if not k:
                continue
            once += len(k) == 1; twice += len(k) == 2
            if len(k) <= which:
                continue
            px = np.asarray(h['pixels'])
            v = a[h['bands'].index('mndwi'), :, k[which]]
            ok = v != NODATA
            E.append(x0 + (px[ok, 1] + 0.5) * RES); N.append(y1 - (px[ok, 0] + 0.5) * RES); V.append(v[ok])
    if not E:
        return np.array([]), np.array([]), np.array([]), once, twice
    return np.concatenate(E), np.concatenate(N), np.concatenate(V).astype(int), once, twice


def tile_listings(tile):
    """Per pass (day, platform) of one tile: for each way a block lists it ('once', 'first of two', 'second of two') the
    cell centres and MNDWI values, and the number of blocks."""
    out = {}
    x0 = int(tile.split('_x')[1].split('_')[0]) * TILE_M; y1 = (int(tile.split('_y')[1]) + 1) * TILE_M
    for p in glob.glob(os.path.join(CUBE, tile, '*.bin')):
        h, a = read_block(p); px = np.asarray(h['pixels']); m = a[h['bands'].index('mndwi')]
        seen = {}
        for i, key in enumerate(zip(h['days'], h['plat'])):
            seen.setdefault((int(key[0]), int(key[1])), []).append(i)
        for key, ks in seen.items():
            for n, k in enumerate(ks[:2]):
                group = 'once' if len(ks) == 1 else ('first of two' if n == 0 else 'second of two')
                v = m[:, k]; ok = v != NODATA
                if ok.any():
                    g = out.setdefault(key, {}).setdefault(group, [[], [], [], 0])
                    g[0].append(x0 + (px[ok, 1] + 0.5) * RES); g[1].append(y1 - (px[ok, 0] + 0.5) * RES); g[2].append(v[ok].astype(int)); g[3] += 1
    return {k: {grp: (np.concatenate(g[0]), np.concatenate(g[1]), np.concatenate(g[2]), g[3]) for grp, g in v.items()} for k, v in out.items()}


def compare(nat, E, N, V):
    """Best candidate offset of cube cells against one scene: (east, north, share agreeing, cells compared, next best share)."""
    res = {}
    for dx in OFFSETS:
        for dy in OFFSETS:
            fi = (E + dx - nat['xe']) / RES - 0.5; fj = (nat['yn'] - (N + dy)) / RES - 0.5
            if np.abs(fi - np.round(fi)).max() > 1e-6 or np.abs(fj - np.round(fj)).max() > 1e-6:
                continue                                        # this offset does not land on scene pixel centres
            nv = nat['v'][np.round(fj).astype(int), np.round(fi).astype(int)]; ok = nv != NODATA
            res[(dx, dy)] = (float((np.abs(nv[ok] - V[ok]) <= 1).mean()) if ok.sum() >= 50 else 0.0, int(ok.sum()))
    if not res:
        return None
    best = max(res, key=lambda k: res[k][0]); second = sorted((v[0] for k, v in res.items() if k != best), reverse=True)
    return best[0], best[1], res[best][0], res[best][1], second[0] if second else 0.0


def check_tile(ee, tile, per_stack=2):
    sc = pd.read_csv(os.path.join(WORK, 'scene_times_landsat.csv')); sc = sc[sc.tile == tile].copy()
    L = tile_listings(tile)
    nblk = {k: sum(g[3] for g in v.values()) for k, v in L.items()}
    sc['blocks'] = [nblk.get((int(d), int(p)), 0) for d, p in zip(sc.day, sc.plat)]
    sc['rows_in_pass'] = sc.groupby(['day', 'plat']).scene_id.transform('size')
    picks = set()
    for _, g in sc[sc.blocks > 0].groupby(['source', 'plat', 'rows_in_pass']):       # the clearest passes of every stack, generation and listing pattern
        for r in g.sort_values('blocks', ascending=False).head(per_stack).itertuples():
            picks.add((int(r.day), int(r.plat)))
    rows = []
    for day, plat in sorted(picks):
        scenes = sc[(sc.day == day) & (sc.plat == plat)].sort_values('sec'); groups = L.get((day, plat), {})
        allE = np.concatenate([g[0] for g in groups.values()]); allN = np.concatenate([g[1] for g in groups.values()])
        nats = {}
        for r in scenes.itertuples():
            try:
                nat, proj = native_mndwi(ee, r.scene_id, plat, (allE.min(), allN.min(), allE.max(), allN.max()))
            except Exception as e:                              # a scene Earth Engine does not hold under this id
                print(f'{tile} {r.scene_id}: Earth Engine: {str(e)[:90]}', flush=True); continue
            if nat is not None:
                nats[r.source] = nat
        for grp, (E, N, V, nb) in sorted(groups.items()):
            if len(V) < 200:
                continue
            best = None
            for src, nat in nats.items():
                c = compare(nat, E, N, V)
                if c is not None and (best is None or c[2] > best[1][2]):
                    best = (src, c)
            if best is None:
                continue
            src, (dx, dy, agree, n, second) = best
            others = {s2: round(compare(nat, E, N, V)[2], 3) for s2, nat in nats.items() if s2 != src}
            rows.append(dict(tile=tile, day=day, plat=plat, date=str(pd.Timestamp(scenes.time.iloc[0]).date()), path=int(scenes.path.iloc[0]), stacks_in_tile='+'.join(scenes.source.str.replace('MA/', '')),
                             listing=grp, blocks=nb, cube_cells=len(V), holds=src, east_m=dx, north_m=dy, agree=round(agree, 4), compared=n, next_best_offset=round(second, 4), other_stack_best=str(others)))
            print(f"{tile} {rows[-1]['date']} L{plat} path {rows[-1]['path']} ({rows[-1]['stacks_in_tile']}), listed {grp} in {nb} blocks: holds {src}, the cell moved {dx:+.0f} m east, {dy:+.0f} m north "
                  f"({agree:.1%} of {n} cells agree; next best offset {second:.1%}; other stack {others})", flush=True)
    return rows


def native_mndwi(ee, scene_id, plat, bounds):
    """MNDWI x 10000 on the scene's own lattice from Earth Engine (cube builder arithmetic), with the lattice origin."""
    m = re.match(r'(L[A-Z]\d\d)_L2SP_(\d{6})_(\d{8})_\d{8}_02_(T\d)', scene_id)
    sat, pr, date, tier = m.groups()
    img = ee.Image(f'LANDSAT/{sat}/C02/{tier}_L2/{sat}_{pr}_{date}')
    gb, sb = BANDS[plat]
    proj = img.select(gb).projection().getInfo()
    t = proj['transform']
    if proj['crs'] != 'EPSG:32619' or abs(t[0] - 30) > 1e-9:
        return None, proj
    minx, miny, maxx, maxy = bounds
    c0 = int(np.floor((minx - t[2]) / RES)) - 3; r0 = int(np.floor((t[5] - maxy) / RES)) - 3
    w = int(np.ceil((maxx - t[2]) / RES)) + 3 - c0; hgt = int(np.ceil((t[5] - miny) / RES)) + 3 - r0
    xe, yn = t[2] + c0 * RES, t[5] - r0 * RES                   # west / north edge of the window, on the scene lattice
    a = ee.data.computePixels({'expression': img.select([gb, sb, 'QA_PIXEL']).unmask(0, False).toUint16(), 'fileFormat': 'NUMPY_NDARRAY',
                               'grid': {'dimensions': {'width': w, 'height': hgt}, 'crsCode': 'EPSG:32619',
                                        'affineTransform': {'scaleX': RES, 'shearX': 0, 'translateX': xe, 'shearY': 0, 'scaleY': -RES, 'translateY': yn}}})
    if not isinstance(a, np.ndarray):
        import io
        a = np.load(io.BytesIO(a))
    g = a[gb].astype(np.float32); s = a[sb].astype(np.float32); qa = a['QA_PIXEL'].astype(np.uint16)
    bad = (g == 0) | (s == 0) | ((qa & 0b111000) != 0)
    g *= 0.0000275; g -= 0.2; s *= 0.0000275; s -= 0.2
    with np.errstate(divide='ignore', invalid='ignore'):
        v = (g - s) / (g + s)
    out = np.where(np.isfinite(v), np.clip(np.round(v * 10000), -32767, 32767), NODATA).astype(int)
    out[bad] = NODATA
    return dict(v=out, xe=xe, yn=yn, proj=proj, time=img.get('system:time_start').getInfo()), proj


def main():
    import ee
    ee.Initialize(project='massmarsh', opt_url='https://earthengine-highvolume.googleapis.com')
    tiles = [sys.argv[i + 1] for i, a in enumerate(sys.argv[:-1]) if a == '--tile']
    if tiles:
        out = os.path.join(WORK, 'landsat_footprint_check_tiles.csv'); rows = []
        for t in tiles:
            rows += check_tile(ee, t)
        df = pd.DataFrame(rows)
        if os.path.exists(out):
            old = pd.read_csv(out); df = pd.concat([old[~old.tile.isin(tiles)], df], ignore_index=True)
        df.to_csv(out, index=False)
        print('\nwhat a listing holds, by tile, stacks of the pass and listing:')
        print(df.groupby(['tile', 'stacks_in_tile', 'listing', 'holds', 'east_m', 'north_m']).agg(passes=('day', 'size'), min_agree=('agree', 'min'), max_next_best=('next_best_offset', 'max')).to_string())
        return 0
    sc = pd.read_csv(os.path.join(WORK, 'scene_times_landsat.csv'))
    lv = pd.read_csv(os.path.join(WORK, 'levels_landsat.csv'))          # passes with data in the complex and their block counts
    sc = sc[sc.tile == 'z19_x11_y157'].merge(lv[['day', 'plat', 'blocks']], on=['day', 'plat'])
    sc['which'] = sc.groupby(['day', 'plat']).sec.rank(method='first').astype(int) - 1      # 0 = first scene row of the orbit, 1 = second
    sc['rows_in_pass'] = sc.groupby(['day', 'plat']).scene_id.transform('size')
    picks = []
    for (src, plat), g in sc.groupby(['source', 'plat']):
        picks.append(g.sort_values('blocks', ascending=False).iloc[0])           # the pass with data in the most blocks (clearest)
    picks.append(sc.sort_values('sec').iloc[-1]); picks.append(sc[sc.source == 'MA/012_030'].sort_values('sec').iloc[-1])
    lone = sc[(sc.rows_in_pass == 1) & (sc.row == 31)]                           # passes whose only scene row is row 031
    for _, g in lone.groupby('source'):
        picks.extend(r for _, r in g.sort_values('blocks', ascending=False).head(3).iterrows())
    picks = pd.DataFrame(picks).drop_duplicates('scene_id').sort_values(['source', 'sec'])
    rows = []
    for r in picks.itertuples():
        E, N, V, once, twice = cube_pass(int(r.day), int(r.plat), int(r.which))
        if int(r.which) == 0 and r.rows_in_pass == 2:
            note = 'first of two scene rows'
        elif int(r.which) == 1:
            note = 'second of two scene rows'
        else:
            note = 'only scene row'
        if len(V) < 200:
            print(f'{r.scene_id} ({r.source}, {note}): only {len(V)} cube cells with this listing, skipped', flush=True); continue
        nat, proj = native_mndwi(ee, r.scene_id, int(r.plat), (E.min(), N.min(), E.max(), N.max()))
        if nat is None:
            print(f'{r.scene_id}: scene lattice is {proj}, skipped', flush=True); continue
        best = None; res = {}
        for dx in OFFSETS:
            for dy in OFFSETS:
                fi = (E + dx - nat['xe']) / RES - 0.5; fj = (nat['yn'] - (N + dy)) / RES - 0.5
                if np.abs(fi - np.round(fi)).max() > 1e-6 or np.abs(fj - np.round(fj)).max() > 1e-6:
                    continue                                    # this offset does not land on scene pixel centres
                nv = nat['v'][np.round(fj).astype(int), np.round(fi).astype(int)]
                ok = nv != NODATA
                agree = float((np.abs(nv[ok] - V[ok]) <= 1).mean()) if ok.any() else np.nan
                res[(dx, dy)] = (agree, int(ok.sum()), float(np.median(np.abs(nv[ok] - V[ok]))) if ok.any() else np.nan)
                if best is None or agree > res[best][0]:
                    best = (dx, dy)
        second = sorted((v[0] for k, v in res.items() if k != best), reverse=True)[0]
        dt = nat['time'] / 1000 - r.sec
        rows.append(dict(scene_id=r.scene_id, source=r.source, plat=int(r.plat), date=str(pd.Timestamp(r.time).date()), listing=note,
                         cube_cells=len(V), east_m=best[0], north_m=best[1], agree=round(res[best][0], 4), compared=res[best][1],
                         next_best_agree=round(second, 4), scene_origin_x_mod30=nat['proj']['transform'][2] % 30, scene_origin_y_mod30=nat['proj']['transform'][5] % 30,
                         time_minus_tile_s=round(dt, 1), blocks_once=once, blocks_twice=twice))
        print(f"{r.scene_id} ({r.source}, L{int(r.plat)}, {note}): {len(V)} cube cells; true pixel is the cell moved "
              f"{best[0]:+.0f} m east, {best[1]:+.0f} m north: {res[best][0]:.1%} of {res[best][1]} cells agree (next best offset {second:.1%}); "
              f"scene lattice origin mod 30 = ({nat['proj']['transform'][2] % 30:.0f}, {nat['proj']['transform'][5] % 30:.0f}); Earth Engine time minus tile time {dt:+.1f} s", flush=True)
    df = pd.DataFrame(rows)
    df.to_csv(os.path.join(WORK, 'landsat_footprint_check.csv'), index=False)
    print('\noffsets found (east, north) per source stack:')
    print(df.groupby(['source', 'east_m', 'north_m']).agg(scenes=('scene_id', 'size'), min_agree=('agree', 'min'), max_next_best=('next_best_agree', 'max')).to_string())


if __name__ == '__main__':
    sys.exit(main())
