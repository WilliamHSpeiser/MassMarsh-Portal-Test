#!/usr/bin/env python3
"""Sentinel-1 backscatter of every Great Marsh cell, pulled from Earth Engine for the Inundation Viewer
(massmarsh/tool-inundation.js). William Speiser, 2026-12-06.

What it pulls: COPERNICUS/S1_GRD, IW mode, 10 m product, scenes that carry both VV and VH, every date Earth Engine holds,
over the bounding box of marsh complex 3 (the Great Marsh, Massachusetts). Each scene is requested on the 10 m UTM 19N
grid of the Sentinel-2 arrays (x0 342100, y1 4740160, 1240 x 1197 cells; great_marsh_dem/cache/grid.npz), so radar,
Sentinel-2 and lidar share the same cells.

Sentinel-1 scenes have no fixed pixel lattice (every scene has its own origin and a 10.00128 m spacing), so this grid is
a resampling: Earth Engine's default nearest neighbour, i.e. each cell gets the value of the scene pixel nearest to its
centre. Values are never averaged here. (An average over neighbours has to be taken in linear power, not in dB; the tool
does that on request from these single-pixel values.)

Per scene only the 375,566 cells inside the complex are kept:
    <work>/s1_scenes/px/<scene id>.npy      int16 [2, cells]: VV and VH in dB x 100, -32768 = no data
    <work>/s1_scenes/meta/<scene id>.json   start time (UTC), orbit pass, relative and absolute orbit, platform, slice,
                                            valid cell count, mean incidence angle and mean VV / VH of the valid cells
    <work>/s1_scenes/scene_list.csv         every scene Earth Engine lists for the box (rewritten on every run)
Resumable: a scene whose two files exist is skipped. A file named STOP in <work> ends the run after the scenes in flight.

Resources: 6 threads (the Earth Engine cap used in this project; the threads only wait on the network), about 9 MB per
request, well under 1 GB of RAM, about 1.5 MB on disk per scene (about 1.3 GB for 850 scenes). Written to the system
drive, not /mnt/fastdata (99 % full).

Env Chapter3:  python -u scripts/inundation_viewer_s1_pull.py [--limit N] [--quicklook] [--work DIR]
"""
import argparse
import csv
import datetime
import io
import json
import os
import random
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import numpy as np
import psutil

GRID_NPZ = ('/home/williamcoast/Desktop/Projects/UMass_SaltMarsh/Data/Accretion_Correlations/set_calibration/'
            'great_marsh_dem/cache/grid.npz')
WORK = '/home/williamcoast/Desktop/Projects/TidePixelExplorer'
COLLECTION = 'COPERNICUS/S1_GRD'
EE_PROJECT = 'massmarsh'
EE_URL = 'https://earthengine-highvolume.googleapis.com'
N_THREADS = 6            # Earth Engine cap for this project; I/O bound, each thread holds one 9 MB response
SCALE = 100              # dB x 100 as int16
NODATA = -32768
RES = 10.0
PROPS = ['system:index', 'system:time_start', 'orbitProperties_pass', 'relativeOrbitNumber_start', 'orbitNumber_start',
         'platform_number', 'sliceNumber']     # system:time_end is absent on 165 of 848 scenes; a slice lasts about 25 s
RAM_PAUSE_PCT = 90       # ~/CLAUDE.md: never let a batch job push the machine into swap


def log(msg):
    print(f'{datetime.datetime.now():%H:%M:%S} {msg}', flush=True)


def list_scenes(ee, grid):
    x0, y1, (H, W) = grid['x0'], grid['y1'], grid['shape']
    box = ee.Geometry.Rectangle([x0, y1 - H * RES, x0 + W * RES, y1], 'EPSG:32619', False)
    c = (ee.ImageCollection(COLLECTION).filterBounds(box)
         .filter(ee.Filter.eq('instrumentMode', 'IW')).filter(ee.Filter.eq('resolution_meters', 10))
         .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV'))
         .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH')))
    n = c.size().getInfo()
    rows = c.reduceColumns(ee.Reducer.toList(len(PROPS)), PROPS).get('list').getInfo()
    if len(rows) != n:
        sys.exit(f'scene list has {len(rows)} rows but the collection holds {n} scenes (a property is missing somewhere)')
    out = []
    for r in rows:
        d = dict(zip(PROPS, r))
        out.append(dict(id=d['system:index'], time_start_ms=int(d['system:time_start']),
                        time_utc=datetime.datetime.fromtimestamp(d['system:time_start'] / 1000, datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%S'),
                        orbit_pass=d['orbitProperties_pass'], relative_orbit=int(d['relativeOrbitNumber_start']),
                        absolute_orbit=int(d['orbitNumber_start']), platform=str(d['platform_number']), slice=int(d['sliceNumber'])))
    out.sort(key=lambda s: (s['time_start_ms'], s['id']))
    return out


def fetch(ee, sid, request_grid):
    """VV, VH (dB x 100) and incidence angle (degrees x 100) of one scene on the cell grid, int16, -32768 where masked."""
    img = ee.Image(f'{COLLECTION}/{sid}')
    db = img.select(['VV', 'VH']).multiply(SCALE).round().clamp(-32767, 32767)
    ang = img.select('angle').resample('bilinear').multiply(SCALE).round().clamp(-32767, 32767)   # coarse tie-point band
    expr = db.addBands(ang).unmask(NODATA, False).toInt16()      # sameFootprint=False: cells outside the scene are no data too
    return ee.data.computePixels({'expression': expr, 'fileFormat': 'NUMPY_NDARRAY', 'grid': request_grid})


def as_array(raw):
    """earthengine-api 1.x hands back the structured array itself, older versions the bytes of an .npy file."""
    return raw if isinstance(raw, np.ndarray) else np.load(io.BytesIO(raw))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', default=WORK)
    ap.add_argument('--limit', type=int, default=0, help='pull only the first N scenes still missing (for a test)')
    ap.add_argument('--quicklook', action='store_true', help='also save a PNG of VV over the whole box for each scene pulled')
    A = ap.parse_args()

    g = np.load(GRID_NPZ)
    grid = dict(x0=float(g['x0']), y1=float(g['y1']), shape=tuple(int(v) for v in g['shape']))
    rows, cols = g['rows'], g['cols']
    H, W = grid['shape']
    request_grid = {'dimensions': {'width': W, 'height': H},
                    'affineTransform': {'scaleX': RES, 'shearX': 0, 'translateX': grid['x0'],
                                        'shearY': 0, 'scaleY': -RES, 'translateY': grid['y1']},
                    'crsCode': 'EPSG:32619'}
    out = os.path.join(A.work, 's1_scenes')
    for d in ('px', 'meta'):
        os.makedirs(os.path.join(out, d), exist_ok=True)

    import ee
    ee.Initialize(project=EE_PROJECT, opt_url=EE_URL)
    scenes = list_scenes(ee, grid)
    with open(os.path.join(out, 'scene_list.csv'), 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(scenes[0].keys())); w.writeheader(); w.writerows(scenes)
    done = lambda s: os.path.exists(os.path.join(out, 'px', s['id'] + '.npy')) and os.path.exists(os.path.join(out, 'meta', s['id'] + '.json'))
    todo = [s for s in scenes if not done(s)]
    log(f'{len(scenes)} scenes listed ({scenes[0]["time_utc"]} to {scenes[-1]["time_utc"]}); {len(scenes) - len(todo)} already pulled, '
        f'{len(todo)} to pull; grid {W} x {H} at {RES:.0f} m, {len(rows)} cells kept per scene; {N_THREADS} threads')
    if A.limit:
        todo = todo[:A.limit]
    stop_file = os.path.join(A.work, 'STOP')

    def work(s):
        if os.path.exists(stop_file):
            return s['id'], 'not started (STOP file)'
        while psutil.virtual_memory().percent > RAM_PAUSE_PCT:
            time.sleep(30)
        err = None
        for attempt in range(7):
            try:
                raw = fetch(ee, s['id'], request_grid)
                break
            except Exception as e:                       # quota, timeouts, transient server errors: back off and retry
                err = str(e)[:300]
                time.sleep(min(90, 3 * 2 ** attempt) + random.random() * 3)
        else:
            return s['id'], 'failed: ' + err
        try:                                             # a reply that cannot be read is not retried: it would fail again
            a = as_array(raw)
            vv, vh, ang = a['VV'], a['VH'], a['angle']
        except Exception as e:
            return s['id'], 'failed: unreadable reply: ' + str(e)[:200]
        if vv.shape != (H, W):
            return s['id'], f'failed: unexpected shape {vv.shape}'
        px = np.stack([vv[rows, cols], vh[rows, cols]]).astype('<i2')
        ok = (px[0] != NODATA) & (px[1] != NODATA)
        a = ang[rows, cols][ok]
        a = a[a != NODATA]
        meta = dict(s, cells=int(len(rows)), valid_cells=int(ok.sum()), valid_share=round(float(ok.mean()), 4),
                    box_valid_share=round(float(((vv != NODATA) & (vh != NODATA)).mean()), 4),
                    angle_mean_deg=round(float(a.mean()) / SCALE, 2) if a.size else None,
                    vv_mean_db=round(float(px[0][ok].mean()) / SCALE, 2) if ok.any() else None,
                    vh_mean_db=round(float(px[1][ok].mean()) / SCALE, 2) if ok.any() else None,
                    pulled=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC'))
        tmp = os.path.join(out, 'px', s['id'] + '.tmp.npy')
        np.save(tmp, px); os.replace(tmp, os.path.join(out, 'px', s['id'] + '.npy'))
        if A.quicklook:
            import matplotlib
            matplotlib.use('Agg')
            import matplotlib.pyplot as plt
            fig, ax = plt.subplots(figsize=(11, 10.6))
            im = ax.imshow(np.where(vv == NODATA, np.nan, vv / SCALE), cmap='gray', vmin=-25, vmax=-3,
                           extent=[grid['x0'], grid['x0'] + W * RES, grid['y1'] - H * RES, grid['y1']])
            inside = np.zeros((H, W), bool); inside[rows, cols] = True
            ax.contour(np.linspace(grid['x0'] + 5, grid['x0'] + W * RES - 5, W), np.linspace(grid['y1'] - 5, grid['y1'] - H * RES + 5, H),
                       inside, levels=[0.5], colors='#E69F00', linewidths=0.4)
            ax.set_title(f"{s['id']}\nVV (dB), {s['orbit_pass'].lower()} orbit {s['relative_orbit']}, {s['time_utc']} UTC; orange = complex 3 cells")
            fig.colorbar(im, ax=ax, shrink=0.7, label='VV (dB)')
            fig.savefig(os.path.join(out, f"quicklook_{s['id']}.png"), dpi=110, bbox_inches='tight'); plt.close(fig)
        with open(os.path.join(out, 'meta', s['id'] + '.json'), 'w') as fh:    # written last: marks the scene as complete
            json.dump(meta, fh)
        return s['id'], 'ok'

    t0 = time.time(); n_ok = 0; failed = []
    # 6 threads: I/O-bound requests to Earth Engine, each holding about 9 MB; far below the 20-thread cap in ~/CLAUDE.md
    with ThreadPoolExecutor(max_workers=N_THREADS) as ex:
        futs = [ex.submit(work, s) for s in todo]
        for i, f in enumerate(as_completed(futs), 1):
            sid, status = f.result()
            if status == 'ok':
                n_ok += 1
            else:
                failed.append((sid, status))
                log(f'{sid}: {status}')
            if i % 10 == 0 or i == len(futs):
                el = time.time() - t0
                log(f'{i}/{len(futs)} scenes, {n_ok} ok, {len(failed)} not pulled; {el / i:.1f} s per scene; '
                    f'about {(len(futs) - i) * el / i / 60:.0f} min left; RAM {psutil.virtual_memory().percent:.0f} %')
    log(f'finished: {n_ok} pulled, {len(failed)} not pulled, {time.time() - t0:.0f} s')
    for sid, status in failed:
        log(f'  {sid}: {status}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
