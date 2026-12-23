# MassMarsh Viewer

Served at https://www.massmarshviewer.com/ (released from /beta/ on 2026-10-23; legacy/index.html is the previous Earth Engine portal page).
Heavy data (pixel cubes, series, pool files, imagery, LiDAR, rasters, PlanetScope products) is read from the MassMarsh servers.

Since 2026-11-18 this repo is the viewer's source: the portal modules were removed from enviroviewer-site on 2026-11-13, so edit
massmarsh/*.js and index.html here. After any change run `python scripts/build_experimental.py` (rebuilds experimental/index.html
from index.html and bumps the cache-busting version of every module on index.html and pool-viewer.html), then commit and push.

- index.html, pool-viewer.html: the released pages.
- experimental/index.html: the same page plus the tools under development (massmarsh/tool-planet.js, the Planet Viewer;
  massmarsh/tool-channel.js, the Channel Viewer; massmarsh/tool-inundation.js, the Inundation Viewer, see its section below); the
  landing page and the tool switcher list every tool registered with group "experimental".
- massmarsh/tool-planet.js reads planet/index.json and the per-date / trend rasters from marsh01; the pictures are packs of
  PNG tiles read by byte range (a passphrase-locked mode exists for packs built with --encrypt). Products are built by
  ~/massmarsh_update/planet/planet_products.py.

Local testing: `python scripts/local_server.py . 8792` (and the products folder on 8793), see the script header.

## Inundation Viewer (experimental page)

`massmarsh/tool-inundation.js` (with `massmarsh/tool-inundation.css`): click one satellite pixel of a Massachusetts salt marsh
and plot its MNDWI / NDWI / NDVI / TMII on every clear pass (Landsat, Sentinel-2), or its radar brightness (VH or VV) on
every pass (Sentinel-1, Great Marsh only), against the water level at the marsh's tide station. It started on the Great
Marsh (marsh complex 3); the other 459 complexes and two map layers were added on 2026-12-07 (see "Other marshes and
map layers" below). For the Great Marsh the level is that of Plum Island Sound (the tide predicted for NOAA 8441241 at full size,
set on Boston's mean sea level, -0.092 m NAVD88, plus the Boston gauge's departure from its own prediction; until
2026-12-07 the tide was squeezed by 29 % because it was mapped through the datums of Riverside on the Merrimack, see
`scripts/build_inundation_viewer_data.py`). For Landsat and Sentinel-2 the level is taken at
the tidal delay estimated for the pixel (the marsh fills later than the Sound); the radar has a much smaller delay of
its own (15 minutes ahead of the tide station at the mouth to 15 minutes behind it far up the creeks).
Landsat and Sentinel-2 passes in which ground that never floods reads wrong (snow, ice, haze) are left out of the plot
and the fits; a switch shows them as grey crosses.
The 2021 lidar ground height is drawn on the plot, and four ways of marking the level at which the pixel floods can be
switched on.

It is listed under Experimental Tools on https://www.massmarshviewer.com/experimental/ and opens directly with
`?tool=inundation_viewer` (a shared link carries the view in the URL hash behind it). Until 2026-12-08 it was the
unlinked "Tide vs Wetness" page of enviroviewer.com (`tools/tide-pixel-explorer.html`, which now only redirects here);
William asked for the move and the name on 2026-12-08. The tables and the series it plots are the same as there.

- In the portal. The module registers itself with `MM.registerTool` (id `inundation_viewer`, group `experimental`,
  `noSelection`: its marshes are picked on the map, so the area-selection step is skipped). It runs on the portal's map,
  canvas renderer and side panel: `start()` writes the panel block (`PANEL`, every id prefixed `iv-`), adds the map
  notes and binds the map events; `clear()` takes all of it off again (layers, canvases, notes, charts, the address).
  The pixel grid and the map layer are canvases in two panes of their own (`tpGrid`, `tpOverlay`), hidden while the
  tool is closed. Clicks come through `MM.setClickHandler`, so the portal's measuring tools keep working. From another
  tool, the tool switcher opens it on the marsh complex of the selected area (`switchIn`, `marshOfSelection`); the
  complex ids are the portal's. The script and the stylesheet are on the experimental page only
  (`EXTRA_TOOLS`, `EXTRA_CSS` in `scripts/build_experimental.py`). `window.InundationViewer` is a handle for the
  browser console and for tests (state, `setMarsh`, `selectAt`, `cellInfo`, `noData`, `overlay`).
- The panel has no marsh list and no background switch (William took both out on 2026-12-08): a click inside an
  outline picks the marsh, the note under the introduction names it, and the map is always the portal's imagery.

- Pixel histories are read from the MassMarsh pixel cubes on marsh01 (mirror marsh02, used only when its copy of the cube
  is the same one). Nothing heavy is in this repo.
- `data/inundation-viewer/` (27 MB) holds the small tables the tool needs: `index.json` (which satellites have data),
  `levels_<sensor>.json` (time of every pass, the water level at the pass and at ten delays before it, 15 to 150
  minutes, and for Landsat and Sentinel-2 whether the pass is usable: columns `usable` and `ref_dep_milli`, explained
  in the file's `check` entry), `grid_<sensor>.json` (the pixel grid and the cells that hold data), `cells_<sensor>.json` (per cell: 2021 lidar
  ground height, share covered by a mapped pool / channel / ditch, distance along the water from the tide station, and the
  tidal delay estimated for the cell) and `complex_3.geojson`. Rebuild them whenever the cubes change (Chapter3
  environment; the NAS must be mounted the first time a new scene appears): `python -u scripts/build_inundation_viewer_data.py`
- The tidal delay, the flooding-point methods and the index comparison come from an analysis of ten years of Sentinel-2
  10 m scenes against the 2021 lidar. Its scripts and write-up are outside the repo:
  `/home/williamcoast/Desktop/Projects/TidePixelExplorer/inundation_methods/` (`RESULTS.md`, 2026-12-06). The build script
  reads from there `dist_water_km.tif` and one delay raster per satellite: `lag_minutes_joint_landsat.tif` and
  `lag_minutes_joint_sentinel2.tif` (since the evening of 2026-12-07 the delay of the statewide run: how long the tide
  takes to reach a stretch of marsh, from the pixels that flood often, Landsat and Sentinel-2 together, pooled over
  1 km; RESULTS.md section 19. Before that `lag_minutes_own_<sensor>.tif`, the pixels of a 250 m box, which ran to 60 to
  100 minutes where pixels are seldom flooded, and before that a straight line in distance) and for the radar
  `lag_minutes_s1.tif` (its own delay, `s1_point_lag.py`, RESULTS.md section 9). After a rerun of the statewide run,
  build with `--delay-rasters`: the two joint rasters are then written again from its results first (a cell the cube
  gained since has no delay in the old raster; the raster replaced is copied to `inundation_methods/.backups/`).
  Running this build rewrites `<work>/scene_times_<sensor>.csv` with the two Great Marsh tiles only; the statewide
  scripts keep copies of their own in `ma_marshes/`.
  The pass check (which Landsat and Sentinel-2 passes are usable) is worked out by the build script itself from the
  cube: what cells with lidar ground 1.9 to 3.0 m and no mapped feature read on each pass against their usual value of
  the month (RESULTS.md section 13b). The radar delay can be negative (the level after the pass), so
  `cells_sentinel1.json` stores it as delay + 60 (`lag_offset_min`) and `levels_sentinel1.json` also carries the level
  15 and 30 minutes after each pass.
- Checks: `scripts/check_inundation_viewer_landsat_footprint.py` (where the cells of the Landsat cube sit on the ground, measured
  against Earth Engine) and `scripts/check_inundation_viewer_series.py` (an independent read of one pixel of any of the three
  satellites to compare with the page; for the radar, `--stack` also compares the pixel with the arrays the cube was cut from).
- Sentinel-1 radar (VH / VV brightness in place of an index), switched on 2026-12-07. Its pixel cube is `pixel_cube_s1/`
  on the marsh01 web share, next to `pixel_cube/` (2.4 GB, 7,659 blocks, 783 passes from March 2015 to December 2026,
  same block format as the other cubes). marsh02 holds no copy of it, so the radar has no backup server: when marsh01
  does not answer, the page asks the reader to try again later. Pipeline: `scripts/inundation_viewer_s1_pull.py` pulls the
  scenes from Earth Engine; `inundation_methods/s1_stack.py` (work folder, outside the repo) merges the slices into
  passes and adds the 3 x 3 mean; `scripts/build_inundation_viewer_s1_cube.py` writes the cube into the work folder.
  - To update it: rebuild the stack and the cube, copy `pixel_cube_s1/` to the MassMarsh web share (William does or
    approves the copy; MassMarsh data never go to a third-party host), then run
    `python -u scripts/build_inundation_viewer_data.py --sensors sentinel1` and commit `levels_sentinel1.json`,
    `grid_sentinel1.json`, `cells_sentinel1.json` and `index.json`. The page switches a satellite on when `index.json`
    lists it, so never commit an `index.json` that lists a satellite whose cube is not reachable. The page asks for
    blocks under the `data` stamp of the share's `version.json` followed by the build time of the tool's own grid
    table (`tablesStamp` in `fetchBlock`, since 2026-12-08): when blocks are replaced on the share, rebuilding and
    publishing the tables is what makes a browser that has read them before fetch them again. The tool does not
    need `version.json` to change, and this repo's sessions do not write to the share.
  - Local trial of a rebuilt cube before it is copied: `ln -s /home/williamcoast/Desktop/Projects/TidePixelExplorer/s1_cube
    _s1cube` in the site folder, run the build with `--sensors sentinel1 --s1-base /_s1cube/`, serve the folder locally.
    Do not commit the files of a trial run (`grid_sentinel1.json` then points at the local copy).
  - Check after a copy (reads the pixel from marsh01, compares it with the stack, prints the digest the page gives):
    `python scripts/check_inundation_viewer_series.py --sensor sentinel1 --lat 42.720349 --lon -70.818984 --stack /home/williamcoast/Desktop/Projects/TidePixelExplorer/s1_stack`
- Working files (cube cache, Sentinel-1 scenes, logs) live outside the repo in
  `/home/williamcoast/Desktop/Projects/TidePixelExplorer`. The scripts there depend on this repo: `ma_marshes/ma_common.py`
  and `ma_fetch_blocks.py` import `scripts/build_inundation_viewer_data.py` and read
  `data/pool-viewer/ma_complexes.geojson`, and `inundation_methods/threshold_agreement.py` reads
  `data/inundation-viewer/`. Search that folder before moving or renaming any of these.
- Other marshes and map layers (2026-12-07). `data/inundation-viewer/m/` (18.0 MB, 1,911 files) is written by
  `python -u scripts/build_inundation_viewer_marshes.py` from the statewide run in
  `/home/williamcoast/Desktop/Projects/TidePixelExplorer/ma_marshes/` (`ma_build.py`, `ma_run.py`, `ma_features.py`;
  write-up: `inundation_methods/RESULTS.md` sections 17 and 18). Nothing is fetched by that script.
  - `marshes.json` (the list: stretch of coast, tide station, mean sea level and mean high water of each station's
    level series, which satellites have tables) and `outlines.geojson`. Landsat: 460 complexes (complex 362,
    0.001 km2, has no Landsat reading the run can use); Sentinel-2: all 461 since 2026-12-08 (123 until the ground
    missing from the 20 m cube was added, see "Sentinel-2 gap fill" below); radar: the Great Marsh only.
  - `c<id>_grid_<sensor>.json` and `c<id>_cells_<sensor>.json` per complex, in the formats of the Great Marsh tables,
    with two more columns per cell: `start_cm_int16` (the water level at which the cell starts to flood) and the delay
    stored as delay + 60. Feature shares come from William's pool and channel / ditch layers (`ma_features.py`).
  - `levels_<sensor>_<station>.json`: one table per tide station (34), shared by the complexes on that station; the
    levels at 17 delays (-60 to 180 minutes) are stored as base64 int16 millimetres (`pred_i16`, `obs_i16`).
  - `c3_overlay_<sensor>.json`: the flooding level of the Great Marsh cells, for the map layer only. The Great Marsh
    keeps its own tables for everything else, so its plots are unchanged (same series digests as before).
  - The tool: a click inside any outline switches the marsh (`setMarsh`); "Map layer" colours the
    pixels by their flooding level or their tide delay on a canvas of its own (`overlayData`, `drawOverlay`); links carry
    `mx=<complex id>` and `ov=level|delay`. Since 2026-12-08 (William: "leave those pixels blank on the lag layer") the
    delay is drawn only on pixels that have a flooding level (`overlayValue`). The tables still hold a delay for every
    pixel, which the plot of a pixel uses; it is the value of the often-flooded pixels within about 1 km, not a result
    of the pixel itself (only 16 % of the Sentinel-2 and 22 % of the Landsat pixels have a say in it). The radar has
    no flooding-level table, so its delay layer is not offered. Since 2026-12-22 (William: "fill more pixels for the tide
    delay maps") a weak level counts too, and so does a PlanetScope pixel that floods only under the highest tides; where no
    flooding was seen it stays blank.
  - Change (2026-12-09, William: "Yes, trend layer", and "a layer that just says a increasing, no change,
    decreasing"; then: "Floods higher" and "Floods lower"; then: "Just make the map layer name "Change""). A fourth
    choice under "Map layer", for Landsat (1984 to 2026) and Sentinel-2 (2015 to 2026), with two views: floods
    higher / weak / floods lower (`ov=dir`) and cm per decade (`ov=trend`).
    `data/inundation-viewer/m/c<id>_trend_landsat.json` (231 marshes) and `m/c<id>_trend_sentinel2.json` (250 marshes)
    hold per cell the change in flood level (mm per decade) and its uncertainty (the fields keep their first name,
    `give_or_take_...`: a byte for Landsat, a uint16 for Sentinel-2); `m/trend_landsat_index.json` and
    `m/trend_sentinel2_index.json` list the marshes that have a table and carry the rule and the numbers the texts
    quote. They are written by `python -u scripts/build_inundation_viewer_trend.py` (Landsat) and the same with
    `sentinel2`, from the per-pixel tables of
    `/home/williamcoast/Desktop/Projects/TidePixelExplorer/ma_marshes/change_pooled.py` (steps `fit`, `report` and
    `s2 all`; write-up `inundation_methods/RESULTS.md` sections 25, 28 and 30); the script fits nothing and stops
    unless every pixel is a data cell of the tool's grid with the same whole-record flooding level in both. The
    change is fitted inside each satellite on its own (Landsat 5, 7, 8 and 9; Sentinel-2A and 2B) and combined; a
    pixel's uncertainty is the spread over 24 runs with the years of the passes shuffled; "floods higher" or "floods
    lower" means a change beyond twice that uncertainty. Landsat: 97,556 pixels have a result, 16,270 higher and
    4,337 lower, about 6 in 100 expected by chance. Sentinel-2: 239,579 pixels, 12,006 higher and 8,104 lower, about
    6 in 100 expected by chance, so most of its layer is noise for now; 1,163 pixels whose change or uncertainty is
    beyond 10 m per decade are excluded. In the tool: `trendOf`, `overlayValue`, `overlayData` (kinds `dir`,
    `trend`), `renderTrendLegend`; the pointer and the pixel information give the change as value ± uncertainty,
    in cm per decade. Not offered for the radar. Rebuild after a rerun of `change_pooled.py` or of the statewide
    tables.
    "Show" (`su=2|3|unsure`, William: "filters for our map so we can filter certain and uncertain pixels"; the only
    words for it are Strong / Moderate / Weak) leaves out pixels by the size of their change against their own
    uncertainty: High confidence = strong and moderate, beyond twice (about 7 in 10 of the marked Landsat pixels are
    real, from the shuffled runs; about 3 in 10 for Sentinel-2), Strong = beyond three times (about 8 or 9 in 10 for
    Landsat), Weak = the rest (`overlayValue`, `SURE_WORD`; the index carries the numbers in `levels`). Change lines
    (William: "if we click on a pixel it will show the lines of change for mndwi vs tide"): while a change layer is
    on, the plot of a pixel colours its passes by period (Landsat 1984-1997, 1998-2011, 2012-2026; Sentinel-2
    2015-2020, 2021-2026) and draws the start of the change fitted on each period alone as a line of that colour
    (`PERIODS_OF`, `changeView`, `view.periods`).
  - Weak class of flooding levels (2026-12-09, William: "Yes, weak class"), Landsat only. Pixels without a level
    under the rule of the state-wide run (a rise of 0.25 MNDWI, R2 of 0.25) and with one under a looser rule (0.15,
    0.15) are coloured in the flooding-level layer too: 15,715 pixels in 242 marshes, about 13 % more, a little less
    exact (52 % within 15 cm of the lidar ground, the run's levels 58 %). `m/c<id>_weak_landsat.json` and
    `m/weak_landsat_index.json` are written by `python -u scripts/build_inundation_viewer_weak.py` from
    `TidePixelExplorer/ma_marshes/ma_weak.py` (`RESULTS.md` section 29); the cell tables are untouched. In the tool:
    `isWeakCell`, "Show: All / Strong and moderate / Weak" (`wk=no|only`).
    Since 2026-12-22 the class also holds the pixels with a level under the UPTURN RULE, for Landsat and Sentinel-2: a rise too
    small for the other rules that nearly every pass with higher water shows (the rule of the PlanetScope layer, below, with the
    tide of the station scaled to the North Shore's; `TidePixelExplorer/ma_marshes/ma_steady.py`). Pixels with a level, all
    marshes: Landsat 119,499 of the run and 55,157 weak (39,430 by the upturn rule), Sentinel-2 304,693 and 119,805. Within
    15 cm of the lidar ground: Landsat 60 % of the run's levels, 55 % of the weak ones; Sentinel-2 58 % and 43 %.
    `m/c<id>_weak_<satellite>.json` marks the pixels of the upturn rule (`upturn_bits`, or `upturn` = how many when it is all or
    none), and `m/weak_<satellite>_index.json` carries the rule and these numbers for the help text (`weakShare`). The plot repeats
    the rule (`upturnFit`); with the settings of the map its line starts at the level of the map, because the page holds 4 to
    18 passes fewer than the analysis.
  - Pixels without readings (2026-12-08). Where the cube holds no reading at all for marsh cells of a complex, its
    grid table carries a second bitmap on the same lattice window: `nodata_mask` (with `nodata_cells`, and
    `nodata_in_grid` = how many of them are cells of `mask`). A cell is in it when it touches the outline and is not
    in the cube, or is in the cube and empty on every pass (`no_readings` in the build script; the count of
    `ma_marshes/cube_holes_check.py`). The Great Marsh takes the bitmap from `c3_overlay_<sensor>.json`. Sentinel-2:
    4,056 of 633,638 marsh cells (0.6 %) since the gap fill of 2026-12-08, every one a square whose centre lies
    outside the outline, nearly all single (before: 117,509, 18.5 % of the state's marsh cells; its imagery had been
    downloaded around pool clusters only, and the downloader blanked ground where two download boxes overlap);
    Landsat: 2,202 of 307,399 (0.7 %; 97 % of them on the rim of
    an outline, mostly single cells). The page draws them as a plain see-through grey in both map layers
    (`GAP_WASH`, `gapImage`, `drawOverlay`; hatched for a few hours on 2026-12-08, which William found ugly), lists
    them in the legend, and a click on one says that the data set holds no readings there (`gapText`). The grey is
    only 8 to 10 OKLab units from the nearest layer colour, so it leans on the legend row, the missing square lines
    and the pointer text. The radar cube was not checked for such cells.
  - Landsat footprints. The Landsat cube holds readings on two footprints: the stacks of path 011 rows 031 and 032
    put a reading one pixel (30 m) north of where every other stack puts it. Measured against Earth Engine in six
    tiles (`python -u scripts/check_inundation_viewer_landsat_footprint.py --tile <tile>`, 211 comparisons, all exact). South
    of about 42.3 N path 011 arrives only through row 031, so a cube cell there mixes its own ground with the pixel to
    the north. The Great Marsh tables leave the few affected passes out (`north_pixel`); for the other marshes
    `m/landsat_stacks.json` lists the affected passes per cube tile and the page reads them from the pixel one row
    south (`stackPicks`, `pixelSeriesStacks`; the same rule as `ma_build.landsat_listing`). Eight test pixels in eight
    marshes gave the same series in the page and in the Python build (2026-12-07).
  - Blank pixels, missing period lines and noise patches (2026-12-10; William pointed at Sentinel-2 pixels in the
    Great Marsh and at Barnstable: a period without a line although its points rise, a patch of flat blue, a pixel
    without a change colour: "why isnt the pixel color/change mapped there?"). Three changes (stamps 20261210e, f):
    (1) the pixel information says why a period has no line ("no line: best break 1.56 m, only 1 pass above it, 6
    needed"; `fitOne` keeps `nab`, `need`); (2) a period whose break the rule turns down, but which has 3 or more
    passes above it and meets the looser rule of the weak class (rise 0.15 MNDWI, R2 0.15), gets a dashed line called
    tentative (`tentative`; never a level of the map); (3) Sentinel-2's change needs 20 clear
    October to March passes of a satellite, not 30 (`S2_MIN_PASSES` in `ma_marshes/change_pooled.py`): 30 sat at the
    median of what a Barnstable pixel has, so 56 % of that marsh's pixels with a flood level had no estimate.
    Sentinel-2 tables rebuilt: 250 marshes (204), 239,579 pixels (224,791); the 15,069 added pixels are thin (median
    uncertainty ±32 cm per decade) and nearly all weak. `RESULTS.md` sections 34 and 35. For three hours on
    2026-12-10 (stamp 20261210e) the cm per decade view also drew the weak pixels pale; William had it taken out the
    same afternoon ("it looks like even more pixels are missing now ... dont do the pale/weak thing"): every pixel
    with a value is drawn at full strength, and "Show" is the way to leave the weak ones out.
  - Index readings outside -1 to 1 (2026-12-10, William: "filter out any indice values that's absolute value is
    greater than 1 - these are errors"; asked whether to take them out or to read them as -1 / +1: "Read as ±1"). A
    normalised difference leaves -1 to 1 only when one of its two bands reads negative: 0.18 % of the Landsat MNDWI
    readings, most of them of a flooded pixel, none of Sentinel-2's. Such a value is read as -1 or +1 in the page
    (`stored`, for MNDWI, NDWI and NDVI; radar brightness is taken as stored), in the Great Marsh pass check
    (`scripts/build_inundation_viewer_data.py`), in `scripts/check_inundation_viewer_series.py` (its digest follows the
    page) and in the statewide run (`ma_run.in_range`, through which every step of `ma_marshes/` loads its readings).
    All tables were built again that day from the rerun (`RESULTS.md` section 32; `ma_marshes/index_in_range_compare.py`
    sets before and now side by side): Landsat levels 116,915 -> 119,015 pixels (2,280 gained, 180 lost; 88.5 % of
    the others identical, 3,444 moved by more than 5 cm), agreement with lidar unchanged (58 % within 15 cm); the tide
    delay changed for 2.7 % of the pixels of both satellites, by 5 minutes in the median, so Sentinel-2 levels moved
    a little although its readings did not (304,028 -> 303,823; 98.0 % identical); no pass verdict changed; weak class
    16,040 -> 15,715; Landsat change 94,265 -> 97,556 pixels. Two tables lost their marsh and were removed
    (`c389_weak_landsat.json`, `c461_trend_sentinel2.json`).
  - Rebuild after a change of a cube, in this order (all in the Chapter3 environment; about 15 minutes, most of it the
    download): in `ma_marshes/` (1) delete `cube_index_<sensor>.json`, the statewide scripts' own copy of the cube's
    block list (left in place, blocks the cube gained are skipped without a word); (2) `python -u ma_fetch_blocks.py`
    (a tile is downloaded again only when its `built` stamp differs from the one noted in
    `<work>/cube_cache/<cube>/cube_index.json`; blocks corrected on the server under an unchanged stamp are not
    picked up, so delete that file first when in doubt, and compare the cache with the source cube byte for byte);
    (3) `python -u ma_build.py <sensor>`; (4) `python -u ma_features.py <sensor>`; (5) `python -u ma_run.py` for both
    satellites (the delay is worked out from both together); (6) `python -u ma_report.py` and
    `python -u cube_holes_check.py`. Then here (7) `python -u scripts/build_inundation_viewer_data.py --sensors <sensor>
    --delay-rasters` (the Great Marsh tables; before the next step, which checks that both grids agree);
    (8) `python -u scripts/build_inundation_viewer_marshes.py`; (9) the page with
    `python scripts/build_experimental.py <version> --experimental-only`; commit `data/inundation-viewer/`.
  - Tide stations of eight marshes (2026-12-14; write-up: `inundation_methods/RESULTS.md` sections 38 to 40 of the work
    folder). The delay of every marsh was set against NOAA's own tide tables (`ma_marshes/delay_noaa_test.py`): it
    follows them, and it showed marshes on a wrong or mismatched tide station. Eight complexes now take another
    station (`ma_common.STATION_OF`): 139 Hix Bridge on the Westport River, 90 Falmouth Heights, 112 and 111 Gray
    Gables, 109 Monument Beach, 113 the canal railroad bridge (the last three had been put on Woods Hole, 20 to 26 km
    away, by a wrong line in the rule of the stretches of coast), 72 and 70 Stage Harbor (they had been put on
    Chatham's ocean-side station). NOAA predicts Hix Bridge, Falmouth Heights and Monument Beach at high and low water
    only, and Gray Gables' hourly curve was not fetched: `ma_marshes/ma_tide_curves.py` builds their hourly curves from
    the curve of NOAA's reference station through NOAA's high and low waters, and their mean high water is that of
    the built curve (`station_mhw` in `scripts/build_inundation_viewer_marshes.py`). Eleven more moves were tried and
    put back: they ran to the end of the range of delays, lost flood levels or moved away from lidar (Bass River among
    them). Every other marsh is unchanged pixel for pixel; of the marsh tables 50 changed in content and 8 are new (the
    level tables of the four new stations). When a marsh changes station, `scripts/build_inundation_viewer_marshes.py`
    has to run before `change_pooled.py report` and `change_pooled.py s2 all`: both read the station's mean high water
    from `m/marshes.json`.
    The same day the south shore of the Cape between Falmouth and Waquoit Bay followed (RESULTS.md section 41):
    complexes 87, 88, 89, 91 and 92 now take Falmouth Heights as 90 does. They had run on Woods Hole, which stands at
    the passage to Buzzards Bay with its high water 167 min before Falmouth Heights'. Waquoit Bay (87): delay 175 min
    before (the end of the range), 30 after; Sentinel-2 flood levels 1,442 before, 1,616 after; Landsat 33 before, 245
    after; flood level against lidar +16.5 cm before, +0.3 after. Sentinel-2's change layer there went from 744
    pixels to 74: the 744 rested on levels that were off in time (median uncertainty ±66 cm per decade), and with
    the right station few pixels have 4 passes above the middle of their curve.
    Last that day, complexes 107 and 108 on the Cape's shore of Buzzards Bay went from the canal railroad bridge
    station to Monument Beach (RESULTS.md section 43). This one is a weak case, kept on William's word: the delay
    reads +5 and +20 min in place of -50 and -35 (mostly because NOAA puts Monument Beach 62 min ahead of the canal
    station), but no flood levels were gained (Sentinel-2 709 before, 679 after; Landsat 388 before, 387 after) and
    Sentinel-2's change layer there has 654 pixels, 684 before. Of 26 moves tried that day 11 were put back; 15
    complexes are in `ma_common.STATION_OF`.
  - Sentinel-2 gap fill (2026-12-08). The 20 m cube had been built from imagery downloaded around pool clusters only.
    The missing ground was downloaded and added to `pixel_cube_s2/` on marsh01 by another session (its notes:
    `ma_marshes/s2_gapfill/` in the work folder): every pixel that held readings keeps its passes and values (checked
    here on 121,307,550 readings of 524,603 cells: none differs), and the added ground has its readings on the passes
    its tile already kept. (An hour after the copy that session corrected 1,718 of the new blocks, which listed one
    overpass twice on six dates; the tables here were built again from the corrected cube: 328 single readings fewer,
    21 flooding levels different.) Cells 524,603 -> 629,582, complexes 123 -> 461, cells with a flooding level
    272,901 -> 304,028. What changed for pixels that had data: the pass check of Buzzards Bay and of Nantucket Sound can now
    judge 264 and 44 more passes (more never-flooded ground to judge them on), so Sentinel-2 flooding levels there
    moved (Westport River, complex 139: 3.6 cm in the median). Over the state, 95 % of the Sentinel-2 levels and 97 %
    of the Landsat levels of pixels that had one are identical; the rest moved with the pass check or with the delay
    the two satellites share (within 5 cm for 98.5 % and 99.8 %). None of the 2,808 cells added in the Great
    Marsh (one patch at its western end, 42.753 N 70.917 W) has a flooding level, and neither do the Landsat cells
    on that ground.
- PlanetScope (2026-12-14 a map layer; plots since 2026-12-15; fed from the data server since 2026-12-21; the marsh gauge
  since 2026-12-22): a fourth satellite choice, for the marshes the project holds scenes of. Map layers: the water level at
  which each 3 m pixel floods, and its tide delay. The pixels sit on a longitude / latitude lattice (`latticeLL`,
  `latticeXY` in the tool).
  - Nothing of it is in this repository. The page asks the data server for ONE file by a fixed name at every page load,
    uncached: `massmarsh_rs/pixel_cube_planet_v2/inundation_index.json` (`PLANET_INDEX`, `loadPlanetIndex`). It lists
    the marshes and for each the folder of its LAYERS in use (`cube`, e.g. `pixel_cube_planet_v2/c3/b<stamp>/`) and of its
    PIXEL SERIES (`blocks_cube`, `.../c3/k<stamp>/`), its lattice and check sums. In the layer folder:
    - `level.png` (RGB, one image pixel per 3 m pixel). Green says what the pixel is: 3 strong, 2 moderate, 1 weak level,
      4 floods only under the highest tides, 5 no water seen, 6 reads wet at most tides, 7 too few readings, 8 no level
      (marshes with the first fit), 9 its ground lies below high water but its reading does not change. Red is its level, or for 5
      and 9 the highest water under which it still read dry: `level0_m + (value - 1) * step_m`, 255 none. Blue is its tide
      delay in minutes + `lag_offset`. The page checks sums after decoding it.
    - `passes.json`: the passes, the pass check, the water levels of the tide station at 49 delays as float32, and `fit`,
      the rule of the fit for this marsh.
    - `water/`: the marsh gauge, i.e. the water level and the offset of every pass at every 250 m block, in files of 960 m
      (`gaugeAt`); `change.bin` and `years/`: the change through the years; `own.png` and `own/`: the change from PlanetScope
      alone (both below).
    In the series folder: the blocks `c<id>/<row>_<col>.bin` (16 x 16 pixels, the block format of the other cubes; a header
    also gives each pixel's lidar height). So a new marsh, new scenes of a marsh or a new fit show on the page with NO page
    build and NO push, and a new fit copies only the small layer folder. Without an answer from the server within 8 s the
    satellite is not offered. The folder also holds `planetscope_index.json`, the index the page 20261221a read; nothing
    writes it any more, and `publish` keeps the folders it names for two weeks after its last change.
  - A pass is one satellite on one UTC day (the frames of its strip merged). The fit gives each GROUP of passes a dry NDWI
    of its own (a month and a sensor kind: the 8-band SuperDoves and the older 4-band Doves read NDWI on different bands)
    and all of them the same flooding level and the same rise (`planetHinge`, `planetFit`, `planetGroups`). The plot shows
    NDWI above the dry value of the pass's group, so one line fits all (`planetAdjust`).
  - Marshes large enough for it (complexes 1 to 6) rest on the MARSH GAUGE (`fit.gauge`): the water level of a pass is the
    one the marsh around the pixel reports, the pass's offset there is taken out of the reading. Strong = the fit explains
    half or more of the scatter and two halves of the passes give the level within 10 cm; moderate = one of the two; weak =
    a clear turn alone (its rise at least 7 times its uncertainty); fewer than 8 passes above the level: no level, fewer
    than 11: weak at most. Where that gives no level, the STEADY RISE is asked (2026-12-22; William pointed at a pixel with "a clear
    upturn in the water level vs ndwi map, but you list it as "no water seen""): a rise however small counts, always as weak,
    when four of five passes above a level (two of three where that finds none) read wetter than the pixel's usual scatter
    (`TidePixelExplorer/planet_cube/steady_rise.py`; `planetSteady` in the tool; `fit.steady` holds its numbers). It gave the Great
    Marsh a level on 76 % of its pixels instead of 62 %. "Water level" offers the tide tables instead. The other marshes (7, 8, 155, 156 are too small, 48
    has too few scenes) keep the level of the station at the delay of the Sentinel-2 pixel and one fit: a level, or the weak
    class; the words strong and moderate are not used there. With the settings the page opens on, the plot
    repeats the calculation of the map layer, class included. (The map is computed in single precision, where two candidate
    levels that fit equally well can change places; such ties go the way of the map, see the comment in `planetFit`.) The
    four general flooding-point fits and "take the season out" are not offered for PlanetScope.
  - The data: `TidePixelExplorer/planet_cube/`. `planet_cube.py` keeps a pixel store (NDWI of every pass for every 3 m
    marsh pixel) from the scene archives and makes the first fit; `planet_lag.py` runs the marsh gauge, the levels and
    their classes (`logs_classes.py`), then `steady_rise.py`, and `year_bins.py` for the change from PlanetScope alone;
    `marsh_change.py` works out the change through the years;
    `scripts/build_inundation_viewer_planetscope.py` writes the server folder (a folder per marsh; a pixel series is written
    again only when its passes changed, a layer folder only when something in it changed). **To update after new scenes have
    arrived: `python -u planet_cube.py update`** (Chapter3 env; it sets up marshes new to the archive, reads only the new
    passes, runs again only what changed, copies only what the server lacks to
    `/mnt/marshdata/web/massmarsh_rs/pixel_cube_planet_v2/`, switches the index last and reads the result back over HTTPS).
    `--no-publish` stops before the server. Writing to the server is William's to run or approve.
  - The first cube (`massmarsh_rs/pixel_cube_planet/`, 27 + 26 scenes) is what the page of 2026-12-16 read; the page no
    longer uses it.
  - No imagery is in the repo or in the cube. Values of single passes are in the cube only (derived NDWI). Scenes come
    from Planet's Education and Research Program and, since December 2026, the NASA Commercial SmallSat Data Acquisition
    Program.
- Change through the years (2026-12-22; complexes 1 to 6): under "Change" these marshes compare years from Landsat,
  Sentinel-2 and PlanetScope together, at 30 m: 2016-2018 to 2024-2026 ("Last ten
  years") and 1984-1995 to 2017-2026 ("Since 1984"), in cm. It is the change against the marsh around the place (about 1 km)
  and the marsh as a whole. It belongs to the marsh, whichever satellite is in use
  (`changeOf`, `span`, `changeData`); a click plots the level of every year with its error, what every satellite read on its
  own and the lidar surveys (`renderYears`). The years follow the record: a year counts once it has passes of October or
  later (`marsh_change.years_to`), and the files name the years compared. Strong: beyond three times its error, and beyond
  twice whichever satellite is left out; moderate: beyond twice, and beyond once. "Landsat alone" and "Sentinel-2 alone" are the state-wide layers of
  `m/c<id>_trend_<satellite>.json`, which every other marsh shows. Address: `yr=ten`, `yr=long`; a link with `ov=trend` and no
  `yr` opens the satellite alone. Data: the layer folder of the marsh on the server (`change.bin`, `years/`), written from
  `marsh_change.py`; write-up `inundation_methods/RESULTS.md` sections 44o to 44s.
- PlanetScope alone (2026-12-22; complexes 1 to 6; William: "a change product for planet scope at the planet scope resolution
  that works the same way as our "sentinel 2 alone" or "landsat alone" product where you find the most amount of binning years
  possible"): under "Change", with PlanetScope in use, the rate at which the flooding level of every 3 m pixel changes, in cm per
  decade against ground of the same height in the same marsh (`ownView`, `ownData`, `loadOwn`). The curve of the pixel is held and slid along the water axis year
  by year, and one straight line through all years at once gives the rate (since 2026-12-23; until then the line ran through bins of
  years, whose borders a few new passes could draw anew). A click plots the years behind it with their errors: a year is a bin of its
  own as soon as its error is 10 cm or less, otherwise it is joined with the next. Every canopy season has a rise of its own (low marsh
  reads the same water wetter in March than in August), and every pass is moved to the mean image position first (images lie up
  to 2 m beside each other, which had colored opposite creek banks in opposite colors). A mark is a patch: ten pixels
  or more that touch and change the same way, as large as it takes for at most one in ten (strong) or one in three (moderate) of its
  like to be chance, counted with whole months dealt out at random; the legend says how many. (Until 2026-12-23 every pixel was
  classed by itself, and 22 new passes left only 45 % of the strong or moderate ones in their class; now 89 %.) Data: `own.png` and `own/` of the layer folder,
  from `TidePixelExplorer/planet_cube/year_bins.py`; its checks: `planet_cube/logs/year_bins/README.md` there.
- Transparency of the map layers (2026-12-15): one slider under the layer buttons, for every layer and satellite (`S.fade`,
  per cent; `tp=` in the address; 15 % is what the layers had until then). The grey of the pixels without readings fades
  with the layer.
