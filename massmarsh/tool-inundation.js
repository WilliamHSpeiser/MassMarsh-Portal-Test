/* Inundation Viewer (experimental page only). Until 2026-12-08 this was the "Tide vs Wetness" page of enviroviewer.com
   (tools/inundation-viewer.js there); moved here as a tool of the portal at William's request.
   Click one satellite pixel of a Massachusetts salt marsh and see its index on every clear pass against the water
   level at the marsh's tide station at the moment of the pass. Started on the Great Marsh (2026-12-06); the other
   marsh complexes of the state and the two map layers (flooding level, tide delay of every pixel) came 2026-12-07.

   - Grid: the cells of the sensor's pixel-series cube, drawn in UTM 19N through proj4 on a canvas of their own (the
     grid is slightly rotated against Web Mercator, so it cannot be a tile overlay). data/inundation-viewer/
     grid_<sensor>.json gives the lattice, a bitmap of the cells that hold data for the complex, and how far the true
     pixel footprint sits from the lattice cell (Landsat: 15 m east, 15 m south; measured against Earth Engine by
     scripts/check_inundation_viewer_landsat_footprint.py).
   - Pixel history: the MassMarsh pixel-series cubes (marsh01, mirror marsh02): one small binary file per 8 x 8 pixel
     block, uint32 header length + JSON header + int16 [band][pixel][scene]. The reader is a copy of core.js loadBlock /
     pixelSeriesFromBlock with a check of its own that the mirror server holds the same build of a tile.
   - Water level: levels_<sensor>.json, one row per pass (day, platform) with the UTC time and the level at the pass and
     at ten delays before it, built by scripts/build_inundation_viewer_data.py. The marsh feels the tide later than the
     station at the mouth of the Sound (about 6 minutes per km of water); cells_<sensor>.json gives the delay estimated
     for each cell, its 2021 lidar ground height and the share of it covered by a mapped pool, channel or ditch.
   - Flooding point: four ways of marking where the index turns (start of the change, crossing a cut-off, S-curve, single
     step), the ones compared in TidePixelExplorer/inundation_methods/RESULTS.md (2026-12-06), fitted here for one pixel.
   - Sentinel-1 (radar): the same page with radar brightness (VH or VV, in dB) in place of an index. Its cube
     (pixel_cube_s1/, scripts/build_inundation_viewer_s1_cube.py) holds the single 10 m cell and the mean of the 3 x 3 cells
     around it (taken in linear power). The radar record shows no clear tidal delay, so its default is the level at the
     pass; "dry value" takes out the pixel's usual low-water brightness for each orbit (the three orbits look down at
     different angles). RESULTS.md section 6.
   - Other marshes: data/inundation-viewer/m/ (scripts/build_inundation_viewer_marshes.py) holds the same three kinds of
     table for every complex, from the statewide run, with water levels per tide station. The Great Marsh keeps its
     own tables (radar, water distance). In the Landsat cube the readings of path 011 rows 031 and 032 sit one pixel
     north of all others (measured against Earth Engine); in the other marshes the reading of a square on such a pass
     is taken from the pixel one row south (stackPicks, pixelSeriesStacks; the rule of ma_marshes/ma_build.py).
   - Map layer: the water level at which each pixel starts to flood, or its tide delay (drawn only on pixels that have
     a flooding level, since 2026-12-08: elsewhere the delay is the value of the surroundings), colored on a canvas of its
     own from the per-cell tables (one image per marsh and satellite, drawn through the same grid corners as the lines).
     Marsh pixels the data set holds no reading for (nodata_mask of the grid table: not in the cube, or in it and empty
     on every pass) are drawn as a plain see-through gray in both layers, so a gap in the data is not read as "no
     flooding level found" (2026-12-08; hatched at first, which William found ugly). They were mostly gaps in the
     Sentinel-2 download; since the missing ground was added to its cube (2026-12-08, evening) they are single squares
     on the rim of an outline, under 1 % of the marsh pixels for either satellite.
   - Change (2026-12-09, two more map layers; Landsat 1984 to 2026 and, from the evening of that day, Sentinel-2 2015 to
     2026: William, "add the change maps for sentinel 2 as well ... Just make the map layer name Change"): the change in
     the flooding level of a pixel, in cm per decade (ov=trend; the view the layer opens on since 2026-12-10, William: "make
     the change layer default the cm/decade layer") or as floods higher / weak / floods lower (ov=dir).
     data/inundation-viewer/m/c<id>_trend_<satellite>.json holds, per cell, the trend and its uncertainty;
     m/trend_<satellite>_index.json lists the marshes that have one, the years and the numbers the legend quotes
     (scripts/build_inundation_viewer_trend.py, from TidePixelExplorer/ma_marshes/change_pooled.py; RESULTS.md sections
     25, 28 and 30). The trend is fitted inside each satellite on its own. The words are William's: a pixel is strong
     beyond three times its own uncertainty, moderate beyond twice, weak otherwise; "Show" (su=2, 3, unsure) keeps the
     high-confidence pixels (strong and moderate), the strong ones or the weak ones. Sentinel-2's 11 years leave about
     7 in 10 of its marked pixels to chance; the note under the layer says so.
   - Weak class of flooding levels (2026-12-09, Landsat only; William: "Yes, weak class"): pixels without a level under
     the rule of the state-wide run (rise 0.25 MNDWI, R2 0.25) and with one under a looser rule (0.15, 0.15) are
     colored in the flooding-level layer too; "Show" (wk=no, only) leaves them out or shows them alone.
     Since 2026-12-22 (William: "expand out any improvements you can to fill more pixels for the tide delay maps") the class
     also holds, for Landsat and Sentinel-2, the pixels with a level under the upturn rule of the PlanetScope layer (upturnFit),
     and the delay layer draws every pixel that has a level, the weak class included.
     m/c<id>_weak_<satellite>.json and m/weak_<satellite>_index.json (scripts/build_inundation_viewer_weak.py, from
     TidePixelExplorer/ma_marshes/ma_weak.py and ma_steady.py; RESULTS.md section 29). The cell tables are untouched.
   - PlanetScope (2026-12-14; William: "push the maps ... under a new satellite choice (planetscope)"): a fourth satellite, for the
     marshes the project holds scenes of. Its map layer is the water level at which the NDWI of each 3 m pixel starts to rise. Its
     pixels are on a longitude / latitude lattice (latticeLL, latticeXY). Plots since 2026-12-15 (William: "Yes, add charts"): NDWI
     against water level with the fit of the map layer drawn in (planetFit).
     Since 2026-12-21 (William: "make the massmarshviewer tool hardy to updates of the pixel cube") nothing of it is in the repository:
     the page asks the data server for one index by a fixed name at every load (PLANET_INDEX, loadPlanetIndex). The index
     lists the marshes that have the satellite and for each the folder of its build in use: level.png, passes.json (the passes, the
     water levels as the float32 numbers of the analysis, and the rule of the fit with its groups), the marsh gauge, the change through the
     years, and the pixel-series blocks (16 x 16 pixels in the block format of the other cubes; a block also gives each pixel's lidar height). A new marsh, new
     scenes or a new fit therefore show without a page build (TidePixelExplorer/planet_cube/planet_cube.py update;
     scripts/build_inundation_viewer_planetscope.py; RESULTS.md section 44). A pass is one satellite on one day; the fit gives each
     group of passes (season: growing June to September, dormant October to April; and sensor kind: 8-band or 4-band) a dry value of
     its own and all of them one flooding level and one rise; the points are colored by group.
   - Marsh gauge and change through the years (2026-12-22; William, "Yes, both"): in the marshes large enough for it the PlanetScope levels rest on the
     water level the marsh itself reports (TidePixelExplorer/planet_cube/planet_lag.py), with three classes (strong, moderate, weak) and, for a pixel
     without a level, the reason (KIND, whyText). The plot reads the same water levels (gaugeAt, gaugeOn; "Water level" picks the tide tables instead) and
     repeats the fit, class included (planetFit). The change layer of these marshes compares years from all satellites together (marsh_change.py; span(),
     changeData, renderYears): it belongs to the marsh, whichever satellite is in use, and a click plots the level of every year. "This satellite alone" is
     the layer of before, which every other marsh keeps. RESULTS.md 44o to 44s.
   - Transparency (2026-12-15; William: "please add a transparency slider for all the layers in inundation viewer"): one slider under
     the layer buttons sets how see-through the map layer in view is, whichever layer and satellite (S.fade, percent; tp= in the
     address). 15 % is what the layers had until then.
   - State (marsh, satellite, index, pixel, filters, map layer, map view) lives in the URL hash so a view can be shared;
     the address also names the tool (?tool=inundation_viewer), which makes the portal open it at page load.
   - In the portal: registered with MM.registerTool (group experimental, no area-selection step). It runs on the
     portal's map, canvas renderer and side panel. start() builds the panel (PANEL, ids prefixed iv-) and the map notes
     and binds the map; clear() takes all of it off again and drops what is in
     flight, so nothing of the tool is left on the map or in the address when another tool starts.
   William Speiser, 2026-12-06. */
(function (MM) {
  'use strict';

  // ---------- constants ----------
  var HOSTS = ['https://marsh01.ecs.umass.edu/web/massmarsh_rs/', 'https://marsh02.ecs.umass.edu:8443/share/massmarsh_rs/'];   // marsh01 serves the NAS folder U:\web\massmarsh_rs (since 2026-12-17); marsh02 mirrors the older SSD copy
  var PLANET_INDEX = 'pixel_cube_planet_v2/inundation_index.json';       // PlanetScope and the change through the years: the one file asked for by a fixed name, on the data server. It lists the marshes that
                                // have them and for each the folder of its build in use (scripts/build_inundation_viewer_planetscope.py), so a new marsh or a new build shows without a new page.
  var PLANET_HOST = HOSTS[0];   // where that file and the builds lie. A trial on this computer may name a local copy of the folder (localStorage ivPlanetHost; localhost only).
  try { if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem('ivPlanetHost')) PLANET_HOST = localStorage.getItem('ivPlanetHost'); } catch (e0) { /* no storage */ }
  var TOOL_ID = 'inundation_viewer';
  var DATA = MM.DATA.base + 'inundation-viewer/';        // the repo's data folder, relative to the page
  var MDATA = DATA + 'm/';      // tables of the other marshes and the map layers (scripts/build_inundation_viewer_marshes.py)
  var GREAT = 3;                // the Great Marsh (portal complex 3) keeps tables of its own
  var EPOCH_MS = Date.UTC(1984, 0, 1), DAY_MS = 86400000;
  var MIN_CELL_PX = 5.5;        // the grid appears once a pixel is about 6 screen pixels wide
  var NODE_STEP = 8;            // grid corners are projected exactly every 8 cells and interpolated in between
  var MAX_BLOCKS = 200;         // pixel-history blocks kept in memory
  var LOW_WATER = 0.0;          // m NAVD88 (about 0.1 m above mean sea level): passes below it give a pixel's usual dry value.
                                // The same tide as the 0.5 m used until 2026-12-07, when the level series was still squeezed (see the About text).
  var DEFAULT_LAG = 30;         // minutes, used where a pixel has no estimate of its own
  var LAYER_FADE = 15;          // percent: how see-through a map layer is until the slider is moved (the 0.85 opacity the layers always had)
  var DEFAULT_VIEW = { lat: 42.7405, lon: -70.8405, zoom: 15 };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Okabe-Ito colors. Both sets pass the color-blind separation check for scatter plots (any two can be neighbors);
  // marker shapes repeat the grouping so it never rests on color alone.
  var OI = { blue: '#0072B2', green: '#009E73', orange: '#E69F00', vermillion: '#D55E00', sky: '#56B4E9', grey: '#777777' };
  var SEASONS = [
    { label: 'Winter (Dec-Feb)', color: OI.blue, shape: 'circle' },
    { label: 'Spring (Mar-May)', color: OI.green, shape: 'triangle' },
    { label: 'Summer (Jun-Aug)', color: OI.orange, shape: 'rect' },
    { label: 'Fall (Sep-Nov)', color: OI.vermillion, shape: 'rectRot' }
  ];
  // up: the index rises when the pixel floods. cut / cutAdj: usual cut-off for "flooded", raw and with the season taken
  // out. rise: smallest change that counts as a flooding signal (the values used in the method comparison).
  var INDEXES = {
    MNDWI: { band: 'mndwi', sub: 'water', ends: ['Drier', 'Wetter'], zero: true, fixed: [-1, 1], decimals: 3, up: true, cut: 0, cutAdj: 0.2, rise: 0.25,
      note: 'MNDWI is a water index (green light against shortwave infrared). Open water reads above zero, dry marsh well below.' },
    NDWI: { band: 'ndwi', sub: 'water + plants', ends: ['Drier', 'Wetter'], zero: true, fixed: [-1, 1], decimals: 3, up: true, cut: 0, cutAdj: 0.15, rise: 0.25,
      note: 'NDWI compares green light with near infrared. Water and bare mud read high, dense plants read low.' },
    NDVI: { band: 'ndvi', sub: 'plants', ends: ['Sparse', 'Dense'], zero: true, fixed: [-1, 1], decimals: 3, up: false, cut: 0.2, cutAdj: -0.12, rise: 0.15,
      note: 'NDVI is the usual greenness index. Water standing over the plants pulls it down.' },
    TMII: { band: 'tmii', sub: 'flood index', ends: ['Dry', 'Flooded'], zero: false, fixed: [0, 1], decimals: 3, up: true, cut: 0.2, cutAdj: null, rise: 0.2, noSeason: true,
      note: 'TMII (Tidal Marsh Inundation Index, O\'Connell et al. 2017): MNDWI weighed against the pixel\'s recent plant signal; above 0.2 counts as flooded. Built for MODIS; here its nearest Landsat / Sentinel-2 bands stand in.' },
    // radar brightness in dB (band name + '3' = mean of the 3 x 3 cells). It FALLS when the plants go under water.
    // cut: raw value that best split flooded from dry in the method comparison; cutAdj: the same as a drop below the dry value.
    VH: { band: 'vh', radar: true, sub: 'cross-polarised', ends: ['Darker', 'Brighter'], zero: false, fixed: [-32, -10], decimals: 1, unit: ' dB', up: false, cut: -23.5, cutAdj: -4, rise: 2.5,
      note: 'VH is how bright the square looks to the radar in its cross-polarised channel, in decibels. Standing plants keep it bright; once water covers them it drops by several decibels. The better radar channel for flooding.' },
    VV: { band: 'vv', radar: true, sub: 'like-polarised', ends: ['Darker', 'Brighter'], zero: false, fixed: [-26, -4], decimals: 1, unit: ' dB', up: false, cut: -16.5, cutAdj: -2.5, rise: 2,
      note: 'VV is the like-polarised radar channel. Wind-ruffled water is about as bright as marsh in VV, so it shows flooding poorly. It is here for comparison.' }
  };
  function bandOf(idx) { return idx.radar ? idx.band + (S.avg3 ? '3' : '') : idx.band; }
  // A stored index outside -1 to 1 is an error of the imagery: a normalized difference leaves that range only when one of
  // its two bands reads negative. It is read as -1 or +1 (that band read as zero), as in the state-wide run since
  // 2026-12-10 (William: such values are errors; "Read as ±1"). 0.18 % of the Landsat MNDWI readings, most of them of
  // flooded pixels; none of Sentinel-2's. Radar brightness (dB) has no such range and is taken as stored.
  var UNIT_BANDS = {}; Object.keys(INDEXES).forEach(function (k) { var x = INDEXES[k]; if (!x.radar && x.fixed[0] === -1 && x.fixed[1] === 1) UNIT_BANDS[x.band] = true; });
  function stored(band, v, scale) { var x = v / scale; return UNIT_BANDS[band] ? (x > 1 ? 1 : x < -1 ? -1 : x) : x; }
  var SENSORS = {
    landsat: { name: 'Landsat', title: 'Landsat 5-9', pixel: '30 m', indexes: ['MNDWI', 'NDWI', 'NDVI', 'TMII'],
      platName: function (p) { return 'Landsat ' + p; },
      groups: [{ plat: '5', label: 'Landsat 5', color: OI.blue, shape: 'circle' }, { plat: '7', label: 'Landsat 7', color: OI.green, shape: 'triangle' },
        { plat: '8', label: 'Landsat 8', color: OI.orange, shape: 'rect' }, { plat: '9', label: 'Landsat 9', color: OI.vermillion, shape: 'rectRot' }] },
    sentinel2: { name: 'Sentinel-2', title: 'Sentinel-2', pixel: '20 m', indexes: ['MNDWI', 'NDWI', 'NDVI', 'TMII'],
      platName: function (p) { return 'Sentinel-2' + p; },
      groups: [{ plat: 'A', label: 'Sentinel-2A', color: OI.blue, shape: 'circle' }, { plat: 'B', label: 'Sentinel-2B', color: OI.vermillion, shape: 'triangle' },
        { plat: 'C', label: 'Sentinel-2C', color: OI.green, shape: 'rect' }] },
    // radar: brightness instead of an index, grouped by orbit instead of satellite, no tidal delay unless one is chosen
    sentinel1: { name: 'Sentinel-1', title: 'Sentinel-1 radar', pixel: '10 m', radar: true, indexes: ['VH', 'VV'], passWord: 'passes', defaultLag: 0, groupWord: 'Orbit',
      platName: function (p) { return 'Sentinel-1' + p; }, groupOf: function (p) { return String(p.orbit); },
      csv: [['vh', 'vh_db'], ['vv', 'vv_db'], ['vh3', 'vh_3x3_mean_db'], ['vv3', 'vv_3x3_mean_db']],
      groups: [{ plat: '62', label: 'Evening, orbit 62', color: OI.blue, shape: 'circle' }, { plat: '135', label: 'Evening, orbit 135', color: OI.vermillion, shape: 'triangle' },
        { plat: '40', label: 'Morning, orbit 40', color: OI.green, shape: 'rect' }] },
    // PlanetScope (2026-12-14, plots since 2026-12-15): few scenes so far. Its 3 m pixels sit on a longitude / latitude lattice of their own and it has
    // a loader of its own (planet: loadPlanet). Its only map layer is the flooding level; its plot is NDWI with the fit of that layer (planetFit).
    planetscope: { name: 'PlanetScope', title: 'PlanetScope', pixel: '3 m', planet: true, indexes: ['NDWI'], platName: function (p) { return 'PlanetScope ' + p; }, groups: [],
      csvExtra: ['planet_item_id', 'item'] }
  };
  // the four ways of marking the flooding point; all drawn in dark neutral ink so they never compete with the point colors
  var FITS = {
    hinge: { letter: 'h', label: 'Start of the change', dash: [], word: 'change starts' },
    logit: { letter: 'l', label: 'Crossing the cut-off', dash: [8, 3, 2, 3], word: 'crosses the cut-off' },
    sigmoid: { letter: 's', label: 'S-curve, middle of the change', dash: [7, 4], word: 'middle of the change' },
    step: { letter: 't', label: 'Single step', dash: [2, 3], word: 'step' }
  };
  var LAG_CHOICES = [0, 15, 30, 45, 60, 75, 90, 120];
  var ICON_EXPAND = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" fill="currentColor"/></svg>';
  var ICON_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.5"/></svg>';

  // ---------- state ----------
  var S = { sensor: 'landsat', index: 'MNDWI', level: 'obs', colorBy: 'season', months: MONTHS.map(function () { return true; }), yMode: 'fit',
    lag: 'auto', deseason: false, avg3: true, bad: false, fits: {}, cut: null, cell: null, point: null, info: null, series: null, req: 0,
    marsh: GREAT, overlay: 'none', sure: 'all', weak: 'all', fade: LAYER_FADE, gauge: true, span: 'ten' };
  var INDEX = null;          // data/inundation-viewer/index.json: which sensors have data, datums, build stamp
  var MARSH = null;          // data/inundation-viewer/m/marshes.json: every marsh complex with tables, and its tide station
  var marshOf = {}, outlineOf = {};       // by complex id: its entry in the list, the geometry of its outline
  var cur = null;            // data of the active sensor: { key, grid, levels, meta, nodes, cells }
  var view = null;           // what is plotted right now: { pts: [{p, x, y}], fits: [...], note }

  // ---------- small helpers ----------
  var $ = function (id) { return document.getElementById('iv-' + id); };       // every id of the tool carries iv-, so none can meet an id of the portal
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
  function fmtDateLong(ms) { var d = new Date(ms); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function fmtUtc(sod) { return pad2(Math.floor(sod / 3600)) + ':' + pad2(Math.floor(sod % 3600 / 60)); }
  function fmtLocal(ms) { try { return new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  function signed(v, d) { return (v >= 0 ? '+' : '') + v.toFixed(d); }
  function seasonOf(month) { return month === 11 || month < 2 ? 0 : month < 5 ? 1 : month < 8 ? 2 : 3; }
  function status(text, kind) { var s = $('status'); if (!s) return; s.textContent = text || ''; s.className = 'tp-status' + (kind ? ' ' + kind : ''); }
  function getJSON(url, opt) { return fetch(url, opt).then(function (r) { if (!r.ok) throw new Error(r.status + ' ' + url.split('?')[0]); return r.json(); }); }
  function b64ToBytes(s) { var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function downloadBlob(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); }

  proj4.defs('EPSG:32619', '+proj=utm +zone=19 +datum=WGS84 +units=m +no_defs');
  var P = proj4('EPSG:4326', 'EPSG:32619');      // P.forward([lon, lat]) -> [E, N];  P.inverse([E, N]) -> [lon, lat]
  // A grid is a lattice in UTM 19N (the pixel-series cubes) or, for PlanetScope, in longitude and latitude (g.ll: west and north edge,
  // pixel size in degrees). latticeLL: a lattice position (columns and rows from the top-left corner, fractions allowed) -> [lon, lat]
  // of the true footprint; latticeXY: the reverse.
  function latticeLL(g, x, y) { return g.ll ? [g.west + x * g.dlon, g.north - y * g.dlat] : P.inverse([g.e0 + x * g.res + g.dx, g.n1 - y * g.res + g.dy]); }
  function latticeXY(g, lng, lat) { if (g.ll) return [(lng - g.west) / g.dlon, (g.north - lat) / g.dlat]; var u = P.forward([lng, lat]); return [(u[0] - g.dx - g.e0) / g.res, (g.n1 - (u[1] - g.dy)) / g.res]; }

  // ---------- map ----------
  // The portal's map and its ONE canvas renderer: a path added without an explicit renderer makes Leaflet create a second
  // canvas above the first, and that empty canvas swallows the clicks (seen in the viewer in October 2026).
  var map = MM.map, canvas = MM.canvas;
  var active = false;        // the tool is on screen: true between start() and clear()
  var session = 0;           // goes up at every start and clear; what was started before is dropped when it comes back
  var scaleCtl = L.control.scale({ imperial: false, position: 'bottomright' });
  // the marsh in use is drawn stronger than the others
  function outlineStyle(f) {
    var active = !f || !f.properties || f.properties.id === undefined || f.properties.id === S.marsh;
    return { color: '#00e5ff', weight: active ? 1.5 : 1, opacity: active ? 0.9 : 0.5, fill: false };
  }
  var layers = { outline: null, sel: null, selDot: null, hover: null, place: null };

  // the grid has a pane and a canvas of its own, below the vector canvas; it never takes pointer events
  var gridPane = map.createPane('tpGrid'); gridPane.style.zIndex = 350; gridPane.style.pointerEvents = 'none';
  var gridCanvas = L.DomUtil.create('canvas', 'tp-grid-canvas leaflet-zoom-hide', gridPane);
  var gridShown = false, placesWere = false, gridRaf = null;
  // the map layer (flooding level or tide delay of every pixel) has a canvas of its own under the grid lines
  var ovPane = map.createPane('tpOverlay'); ovPane.style.zIndex = 340; ovPane.style.pointerEvents = 'none';
  var ovCanvas = L.DomUtil.create('canvas', 'tp-grid-canvas leaflet-zoom-hide', ovPane);
  gridPane.style.display = 'none'; ovPane.style.display = 'none';       // shown by start(), hidden again by clear()

  function cellPxAt(g, zoom) { return g.res * 256 * Math.pow(2, zoom) / (40075016.686 * Math.cos(map.getCenter().lat * Math.PI / 180)); }
  function zoomForGrid(g) { for (var z = map.getMinZoom(); z <= map.getMaxZoom(); z++) if (cellPxAt(g, z) >= MIN_CELL_PX) return z; return map.getMaxZoom(); }
  function scheduleGrid() { if (!active || gridRaf) return; gridRaf = requestAnimationFrame(function () { gridRaf = null; drawGrid(); drawOverlay(); }); }

  // exact Web Mercator position (256 px world at zoom 0) of every 8th lattice corner, shifted to the true pixel footprint
  function buildNodes(g) {
    var K = NODE_STEP, ni = Math.ceil(g.ncol / K) + 1, nj = Math.ceil(g.nrow / K) + 1, X = new Float64Array(ni * nj), Y = new Float64Array(ni * nj);
    for (var b = 0; b < nj; b++) for (var a = 0; a < ni; a++) {
      var ll = latticeLL(g, a * K, b * K), s = Math.sin(ll[1] * Math.PI / 180);
      X[b * ni + a] = 256 * (ll[0] + 180) / 360;
      Y[b * ni + a] = 256 * (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI));
    }
    return { K: K, ni: ni, nj: nj, X: X, Y: Y };
  }
  function inMask(g, i, j) { if (i < 0 || j < 0 || i >= g.ncol || j >= g.nrow) return false; var k = j * g.ncol + i; return ((g.bits[k >> 3] >> (7 - (k & 7))) & 1) === 1; }
  // a marsh cell the data set holds no reading for (a gap in the stored imagery); it may or may not be a cell of the grid bitmap
  function noData(g, i, j) { if (!g.nobits || i < 0 || j < 0 || i >= g.ncol || j >= g.nrow) return false; var k = j * g.ncol + i; return ((g.nobits[k >> 3] >> (7 - (k & 7))) & 1) === 1; }
  function gapText(sd) { return 'The data set holds no ' + SENSORS[sd.key].name + ' readings for this pixel: a gap in the stored imagery, not a result.' + (sd.key === 'sentinel2' ? ' Try Landsat for this spot.' : ''); }
  // position of a cell among the cells that hold data, in row order: the order of the per-cell table
  function cellRank(g, i, j) {
    if (!g.rowStart) { g.rowStart = new Int32Array(g.nrow + 1); for (var r = 0; r < g.nrow; r++) { var n = 0; for (var c = 0; c < g.ncol; c++) if (inMask(g, c, r)) n++; g.rowStart[r + 1] = g.rowStart[r] + n; } }
    var k = g.rowStart[j]; for (var c2 = 0; c2 < i; c2++) if (inMask(g, c2, j)) k++; return k;
  }
  // cell (column i, row j of the lattice window) whose true footprint holds a point
  function cellAt(g, latlng) { var u = latticeXY(g, latlng.lng, latlng.lat); return { i: Math.floor(u[0]), j: Math.floor(u[1]) }; }
  function cellRing(g, i, j) {
    return [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(function (c) { var ll = latticeLL(g, c[0], c[1]); return [ll[1], ll[0]]; });
  }
  function cellCentre(g, i, j) { return latticeLL(g, i + 0.5, j + 0.5); }   // [lon, lat] of the footprint center
  // where the cell's history is stored: tile, pixel row / column inside the tile, block file (lattice position, not the footprint)
  function cellAddress(g, i, j) {
    if (g.ll) {                                      // PlanetScope: one tile per marsh, rows and columns of the site grid (row0, col0: where the marsh's image starts on it)
      var R = j + g.row0, C = i + g.col0;
      return { tile: g.tile, row: R, col: C, block: g.tile + '/' + Math.floor(R / g.block) + '_' + Math.floor(C / g.block) };
    }
    var E = g.e0 + (i + 0.5) * g.res, N = g.n1 - (j + 0.5) * g.res, xi = Math.floor(E / g.tile_m), yi = Math.floor(N / g.tile_m);
    var col = Math.floor((E - xi * g.tile_m) / g.res), row = Math.floor(((yi + 1) * g.tile_m - N) / g.res), tile = 'z19_x' + xi + '_y' + yi;
    return { tile: tile, row: row, col: col, block: tile + '/' + Math.floor(row / g.block) + '_' + Math.floor(col / g.block) };
  }

  function drawGrid() {
    if (!active) return;
    var size = map.getSize(), dpr = window.devicePixelRatio || 1;
    if (gridCanvas.width !== Math.round(size.x * dpr) || gridCanvas.height !== Math.round(size.y * dpr)) {
      gridCanvas.width = Math.round(size.x * dpr); gridCanvas.height = Math.round(size.y * dpr); gridCanvas.style.width = size.x + 'px'; gridCanvas.style.height = size.y + 'px';
    }
    L.DomUtil.setPosition(gridCanvas, map.containerPointToLayerPoint([0, 0]));
    var ctx = gridCanvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size.x, size.y);
    var was = gridShown; gridShown = !!cur && cellPxAt(cur.grid, map.getZoom()) >= MIN_CELL_PX;
    var pl = placesShown(); if (was !== gridShown || pl !== placesWere) { placesWere = pl; updateMapNotes(); drawSelection(); }
    if (!gridShown) return;
    var g = cur.grid, N = cur.nodes, K = N.K;
    // lattice cells in view (the four corners of the map, with a margin of one cell)
    var i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    [[0, 0], [size.x, 0], [0, size.y], [size.x, size.y]].forEach(function (c) {
      var ll = map.containerPointToLatLng(c), u = latticeXY(g, ll.lng, ll.lat), fi = u[0], fj = u[1];
      i0 = Math.min(i0, fi); i1 = Math.max(i1, fi); j0 = Math.min(j0, fj); j1 = Math.max(j1, fj);
    });
    i0 = Math.max(0, Math.floor(i0) - 1); i1 = Math.min(g.ncol - 1, Math.ceil(i1) + 1); j0 = Math.max(0, Math.floor(j0) - 1); j1 = Math.min(g.nrow - 1, Math.ceil(j1) + 1);
    if (i1 < i0 || j1 < j0) return;
    // screen position of every lattice corner in view: bilinear between the exactly projected nodes
    var scale = Math.pow(2, map.getZoom()), pb = map.getPixelBounds().min, nx = i1 - i0 + 2, ny = j1 - j0 + 2, CX = new Float32Array(nx * ny), CY = new Float32Array(nx * ny);
    for (var jj = 0; jj < ny; jj++) {
      var j = j0 + jj, b = Math.min(N.nj - 2, Math.floor(j / K)), v = (j - b * K) / K;
      for (var ii = 0; ii < nx; ii++) {
        var i = i0 + ii, a = Math.min(N.ni - 2, Math.floor(i / K)), u = (i - a * K) / K, q = b * N.ni + a;
        CX[jj * nx + ii] = ((N.X[q] * (1 - u) + N.X[q + 1] * u) * (1 - v) + (N.X[q + N.ni] * (1 - u) + N.X[q + N.ni + 1] * u) * v) * scale - pb.x;
        CY[jj * nx + ii] = ((N.Y[q] * (1 - u) + N.Y[q + 1] * u) * (1 - v) + (N.Y[q + N.ni] * (1 - u) + N.Y[q + N.ni + 1] * u) * v) * scale - pb.y;
      }
    }
    var greyed = S.overlay !== 'none' && !yearsView();      // with a map layer on, the pixels without readings are a flat gray: no square lines over it
    function has(ci, cj) { return ci >= i0 && ci <= i1 && cj >= j0 && cj <= j1 && inMask(g, ci, cj) && !(greyed && noData(g, ci, cj)); }
    function seg(ia, ja, ib, jb) { var p = (ja - j0) * nx + (ia - i0), q2 = (jb - j0) * nx + (ib - i0); ctx.moveTo(CX[p], CY[p]); ctx.lineTo(CX[q2], CY[q2]); }
    ctx.beginPath();
    var run, c2;
    for (c2 = j0; c2 <= j1 + 1; c2++) {            // edges along a row of corners: drawn where the cell above or below holds data; runs are merged
      run = -1;
      for (var ci = i0; ci <= i1 + 1; ci++) {
        var on = ci <= i1 && (has(ci, c2 - 1) || has(ci, c2));
        if (on && run < 0) run = ci;
        if (!on && run >= 0) { seg(run, c2, ci, c2); run = -1; }
      }
    }
    for (c2 = i0; c2 <= i1 + 1; c2++) {            // edges along a column of corners: the cell to the left or right holds data
      run = -1;
      for (var cj = j0; cj <= j1 + 1; cj++) {
        var on2 = cj <= j1 && (has(c2 - 1, cj) || has(c2, cj));
        if (on2 && run < 0) run = cj;
        if (!on2 && run >= 0) { seg(c2, run, c2, cj); run = -1; }
      }
    }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  }

  // ---------- map layer: the flooding level or the tide delay of every pixel ----------
  // one hue each, light to dark (a level and a delay must not be mistaken for one another)
  var RAMPS = { level: [[222, 235, 247], [158, 202, 225], [66, 146, 198], [8, 81, 156], [8, 48, 107]],
    delay: [[255, 247, 215], [254, 217, 142], [230, 159, 0], [166, 97, 0], [94, 53, 0]],
    trend: [[0, 114, 178], [140, 190, 220], [240, 240, 240], [240, 170, 120], [213, 94, 0]] };      // two hues about a neutral middle: falling, no change, rising
  var OVERLAYS = { level: { title: 'Water level at which a pixel starts to flood (m NAVD88)', unit: ' m', dec: 2 },
    delay: { title: 'Tide delay (minutes behind the tide station)', unit: ' min', dec: 0 },
    trend: { title: 'Change in flood level', unit: ' cm per decade', dec: 1 },
    dir: { title: 'Change in flood level', unit: '', dec: 0 } };
  // PlanetScope: what a pixel is (the green band of its image; logs_classes.py). 3, 2, 1 have a level; the others say why there is none, in quiet flat colors of their own
  // (checked against the level colors and against each other, color-blind simulation included).
  var KIND = { STRONG: 3, MODERATE: 2, WEAK: 1, HIGHEST: 4, DRY: 5, WET: 6, FEW: 7, UNKNOWN: 8, HIDDEN: 9 };
  var CLASS_WORD = { 3: 'strong', 2: 'moderate', 1: 'weak' };
  var WHY_RGB = { 4: [143, 130, 181], 5: [207, 196, 165], 6: [127, 143, 63], 9: [208, 160, 96] };
  function whyText(kind, upto) { return kind === KIND.HIGHEST ? 'floods only under the highest tides' : kind === KIND.DRY ? 'no water seen up to ' + upto.toFixed(2) + ' m' : kind === KIND.HIDDEN ? 'its reading does not change up to ' + upto.toFixed(2) + ' m, though its ground lies lower' : kind === KIND.WET ? 'reads wet at most tides (pool, creek or flat)' : kind === KIND.FEW ? 'too few readings' : 'none'; }
  // Change (Landsat 1984 to 2026, Sentinel-2 2015 to 2026): the change in a pixel's flooding level, as three classes (dir) or in cm per decade (trend).
  // Floods higher in Okabe-Ito vermillion, floods lower in blue; "weak" is a thin gray so that the changes stand out.
  var TRENDS = {};           // per satellite, data/inundation-viewer/m/trend_<satellite>_index.json: which marshes have a table, the years, the rule, the numbers of the legend
  function trendIdx(key) { key = key || (cur ? cur.key : S.sensor); var o = key === 'planetscope' ? planetOwn() : null; return key === 'planetscope' ? (o ? { years: o.year0 + ' to ' + o.last, range_cm: OWN_RANGE } : null) : TRENDS[key] || null; }
  var WEAK = {};             // per satellite, m/weak_<satellite>_index.json: the marshes that have flooding levels of the weak class (a level under a looser rule, Landsat only, or under the upturn rule), and the limits of the upturn rule
  var PLANET = null;         // planetscope_index.json of the data server (loadPlanetIndex): the marshes that have a PlanetScope flooding-level layer, their 3 m lattice and how its image is coded
  var DIR_RGB = { '1': [213, 94, 0], '0': [205, 205, 205], '-1': [0, 114, 178] }, DIR_ALPHA = { '1': 255, '0': 120, '-1': 255 };
  var DIR_WORD = { '1': 'floods higher', '0': 'weak', '-1': 'floods lower' };      // William's words, 2026-12-09: strong, moderate, weak and nothing else
  function isTrend(kind) { return kind === 'trend' || kind === 'dir'; }
  var SURE_WORD = { all: 'all pixels with a result', '2': 'high confidence: strong and moderate only (beyond twice their uncertainty)', '3': 'strong only (beyond three times their uncertainty)', unsure: 'weak only (within twice their uncertainty)' };
  var WEAK_WORD = { all: 'all', no: 'strong and moderate', strong: 'strong', only: 'weak' };
  // Change lines: with a change layer on, the plot of a pixel is split into periods (Landsat three, Sentinel-2 two), each with its own fitted line
  var PERIODS_OF = { landsat: [{ label: '1984 to 1997', y0: 1984, y1: 1997, color: OI.blue, shape: 'circle' }, { label: '1998 to 2011', y0: 1998, y1: 2011, color: OI.green, shape: 'triangle' },
    { label: '2012 to 2026', y0: 2012, y1: 2100, color: OI.vermillion, shape: 'rect' }],
    sentinel2: [{ label: '2015 to 2020', y0: 2015, y1: 2020, color: OI.blue, shape: 'circle' }, { label: '2021 to 2026', y0: 2021, y1: 2100, color: OI.vermillion, shape: 'rect' }] };
  function periods() { return PERIODS_OF[S.sensor] || []; }
  // The change through the years (2026-12-22): a flooding level for every year since 1984 at 30 m, from Landsat, Sentinel-2 and PlanetScope together (TidePixelExplorer/planet_cube/marsh_change.py, RESULTS.md 44r).
  // It belongs to the marsh, whichever satellite is in use. S.span: 'ten' the last ten years, 'long' the long record, 'own' the satellite in use on its own (cm per decade; the layer every other marsh has).
  var SPAN_RANGE = { ten: 5, long: 10 };                          // cm: the ends of the colors
  function changeOf(id) { var M = PLANET && PLANET.marshes ? PLANET.marshes[id] : null; return M && M.change ? M : null; }
  // PlanetScope alone: how fast the flooding level of every 3 m pixel changes against ground of the same height, a straight line through all its years at once (TidePixelExplorer/planet_cube/year_bins.py)
  var OWN_RANGE = 15;                                             // cm per decade: the ends of the colors, as for Sentinel-2 alone
  var OWN_WHY = { 1: 'no flooding level to follow', 2: 'its readings rise too little with the water to follow it through the years', 3: 'high-water passes in too few years' };
  function planetOwn() { var M = PLANET && PLANET.marshes ? PLANET.marshes[S.marsh] : null; return M && M.own ? M.own : null; }
  function ownTrend() { if (S.sensor === 'planetscope') return !!planetOwn(); var T = TRENDS[S.sensor]; return !!(PERIODS_OF[S.sensor] && T && T.marshes && T.marshes[S.marsh]); }      // has the satellite in use a change layer of its own in this marsh?
  function span() { return !changeOf(S.marsh) ? 'own' : S.span === 'own' && !ownTrend() ? 'ten' : S.span; }
  function yearsView() { return isTrend(S.overlay) && span() !== 'own'; }
  function ownView() { return isTrend(S.overlay) && span() === 'own' && S.sensor === 'planetscope' && ownTrend(); }      // the change from PlanetScope alone is on
  function yearsWord(ab) { return ab[0] + '-' + ab[1]; }
  function changeView() { return isTrend(S.overlay) && periods().length > 0; }
  function periodOf(p) { var y = new Date(p.ms).getUTCFullYear(), P = periods(); for (var k = 0; k < P.length - 1; k++) if (y <= P[k].y1) return k; return P.length - 1; }
  // the change of the cell at position k of the per-cell table: cm per decade, its uncertainty, its class (1 floods higher, 0 weak, -1 floods lower), its strength, or null
  function trendOf(sd, k) {
    var c = sd.cells; if (!c || !c.trend || c.trend[k] === -32768) return null;
    if (c.trendClass) return { v: c.trend[k] / 10, sd: c.trendSd[k] / 10, cls: c.trendClass[k] < 2 ? 0 : c.trend[k] > 0 ? 1 : -1, strength: CLASS_WORD[c.trendClass[k]], bins: c.trendBins[k], over: c.trendSd[k] >= c.sdMost };      // PlanetScope: the class as the analysis judged it
    var v = c.trend[k], g = c.trendSd[k], q = c.trendCls[k];      // the class as the analysis judged it on the unrounded numbers (int8 read as a byte: 255 is -1)
    var cls = q === 255 ? -1 : q === 1 ? 1 : 0;     // strong: beyond three times the uncertainty; moderate: beyond twice; weak: the rest
    return { v: v / 10, sd: g / 10, cls: cls, strength: cls === 0 ? 'weak' : Math.abs(v) > 3 * g ? 'strong' : 'moderate' };
  }
  function sdWord(t) { return t.sd.toFixed(1) + (t.over ? ' or more' : ''); }      // the image of the change from PlanetScope alone holds errors up to 51 cm per decade
  function trendText(t) { return t === null ? 'no change worked out' : (t.cls === 0 ? 'weak' : t.strength + ', ' + DIR_WORD[t.cls]) + ': ' + signed(t.v, 1) + ' \u00b1 ' + sdWord(t) + ' cm per decade'; }
  // a pixel of the weak class: no flooding level under the rule of the run, one under the looser rule (Landsat) or the upturn rule
  function isWeakCell(sd, k) { var c = sd.cells; return !!(c && c.weak && c.weak[k] !== -32768 && (!c.start || c.start[k] === -32768)); }
  // "Show" for the levels as it holds for these tables: everything where there is no weak class (its row is hidden there), strong and moderate where "Strong" alone is not offered
  function hasWeakClass(sd) { var c = sd && sd.cells; return !!(c && c.weak) && (!c.kind || sd.meta.planet.gauge || sd.meta.planet.counts.weak > 0); }
  function weakNow(sd) { return !hasWeakClass(sd) ? 'all' : S.weak === 'strong' && !(sd.cells.kind && sd.meta.planet.gauge) ? 'no' : S.weak; }
  function overlayValue(sd, kind, k) {               // value of the cell at position k of the per-cell table, or null
    var c = sd.cells; if (!c) return null;
    if (isTrend(kind)) {                               // "Show" (S.sure) leaves out the pixels on the other side of the rule
      var t = trendOf(sd, k); if (t === null) return null;
      if ((S.sure === '2' && t.cls === 0) || (S.sure === '3' && t.strength !== 'strong') || (S.sure === 'unsure' && t.cls !== 0)) return null;      // strong is never a pixel the analysis left without a direction (a Landsat uncertainty beyond the 25.4 cm a byte holds is stored as 25.4)
      return kind === 'trend' ? t.v : t.cls;
    }
    var start = !c.start || c.start[k] === -32768 ? null : c.start[k] / 100, weak = isWeakCell(sd, k) ? c.weak[k] / 100 : null;
    var show = kind === 'level' ? weakNow(sd) : '';
    if (kind === 'level') return show === 'only' ? weak : show === 'strong' ? (c.kind[k] === KIND.STRONG ? start : null) : show !== 'all' || start !== null ? start : weak;      // the weak class is drawn with the others unless "Show" says otherwise
    if (start === null) start = weak;                  // the delay on every pixel with a level, whatever its class
    if (start === null && c.kind && c.kind[k] === KIND.HIGHEST) start = 0;      // PlanetScope saw it flood, under the highest tides only: too few passes to say from which level
    // The delay is drawn only on pixels that have a flooding level (William, 2026-12-08). The tables hold a delay for
    // every pixel, but it is worked out from the pixels around it that flood often; on a pixel without a flooding
    // level nothing of the tide is detected, so a delay drawn there would be the value of its surroundings, not a result.
    return start === null || !c.lag || c.lag[k] === 255 ? null : c.lag[k] - c.lagOff;
  }
  // the layer of one marsh and satellite as an image with one pixel per grid cell, with its color range
  function overlayData(sd, kind) {
    if (isTrend(kind) && span() !== 'own') return CHANGE[S.marsh] ? changeData(CHANGE[S.marsh], kind) : null;      // the change through the years: a table of the marsh, not of the satellite
    if (isTrend(kind) && sd && sd.cells && sd.cells.kind) return sd.cells.trend ? ownData(sd, kind) : null;      // PlanetScope alone: read when the layer is picked (loadOwn)
    if (!sd || !sd.cells || (isTrend(kind) ? !sd.cells.trend : !sd.cells.start) || (kind === 'delay' && !sd.cells.lag)) return null;      // level and delay need the flooding level (the delay is drawn only where there is one); the change has a table of its own
    var key = isTrend(kind) ? kind + '|' + S.sure : kind === 'level' ? kind + '|' + weakNow(sd) : kind;      // the change layers are kept per setting of "Show", the level layer per setting of the weak class
    if (sd.ov[key]) return sd.ov[key];
    var g = sd.grid, n = isTrend(kind) ? sd.cells.trend.length : kind === 'level' ? sd.cells.start.length : sd.cells.lag.length, vals = [], k = 0, v, i, j, nweak = 0, why = kind === 'level' && weakNow(sd) === 'all' ? sd.cells.kind : null;
    // a pixel without any reading is drawn as a gap, whatever the table holds for it (it has the delay of its stretch of marsh)
    for (j = 0; j < g.nrow; j++) for (i = 0; i < g.ncol; i++) { if (!inMask(g, i, j)) continue; v = overlayValue(sd, kind, k); if (v !== null && !noData(g, i, j)) { vals.push(v); if (kind === 'level' && isWeakCell(sd, k)) nweak++; } k++; }
    var TR = isTrend(kind) ? trendIdx(sd.key) : null, span0 = TR && TR.range_cm ? TR.range_cm : 8;
    var out = { kind: kind, count: vals.length, cells: n - g.gapsIn, gaps: g.gaps, canvas: null, lo: kind === 'trend' ? -span0 : 0, hi: kind === 'trend' ? span0 : 1, weak: nweak, classes: { '1': 0, '0': 0, '-1': 0 } };      // a legend is drawn also when "Show" leaves no pixel
    if (vals.length) {
      vals = Float32Array.from(vals).sort();         // numbers in a typed array: millions of 3 m pixels sort in a fraction of the time of a compare function
      var p2 = vals[Math.floor(0.02 * (vals.length - 1))], p98 = vals[Math.ceil(0.98 * (vals.length - 1))], p25 = vals[Math.floor(0.25 * (vals.length - 1))];
      // level: the top 0.6 m below the 98th percentile, where the marsh surface lies; flats and creek edges, which flood far lower, all take the lightest color
      if (kind === 'level') { out.hi = Math.ceil(p98 * 10 - 1e-9) / 10; out.lo = SENSORS[sd.key].planet ? Math.min(Math.floor(p25 * 10 + 1e-9) / 10, Math.round((out.hi - 0.6) * 10) / 10) : Math.max(Math.floor(p2 * 10 + 1e-9) / 10, Math.round((out.hi - 0.6) * 10) / 10);   /* PlanetScope: where it has levels on low ground only (few passes at high water) the colors span its upper three quarters; where the marsh surface has levels too, the top 0.6 m as for the others */ if (out.hi - out.lo < 0.2) out.lo = Math.round((out.hi - 0.2) * 10) / 10; }
      else if (kind === 'delay') { out.lo = Math.min(0, Math.floor(p2 / 30) * 30); out.hi = Math.max(out.lo + 30, Math.ceil(p98 / 30) * 30); }      // whole half hours, so the middle of the bar is a round number
      else if (kind === 'trend') { var TI = trendIdx(sd.key); out.hi = TI && TI.range_cm ? TI.range_cm : 8; out.lo = -out.hi; }      // the same colors in every marsh, zero in the middle
      else { out.lo = -1; out.hi = 1; vals.forEach(function (x) { out.classes[x]++; }); }
      var cv = document.createElement('canvas'); cv.width = g.ncol; cv.height = g.nrow;
      var ctx = cv.getContext('2d'), img = ctx.createImageData(g.ncol, g.nrow), d = img.data, stops = RAMPS[kind] || RAMPS.trend, last = stops.length - 1; k = 0;
      for (j = 0; j < g.nrow; j++) for (i = 0; i < g.ncol; i++) {
        if (!inMask(g, i, j)) continue;
        var q = 4 * (j * g.ncol + i), w = why ? WHY_RGB[why[k]] : null;
        v = overlayValue(sd, kind, k++);
        if (v === null && w) { d[q] = w[0]; d[q + 1] = w[1]; d[q + 2] = w[2]; d[q + 3] = 255; continue; }      // PlanetScope: a pixel without a level says why
        if (v === null || noData(g, i, j)) continue;
        if (kind === 'dir') { d[q] = DIR_RGB[v][0]; d[q + 1] = DIR_RGB[v][1]; d[q + 2] = DIR_RGB[v][2]; d[q + 3] = DIR_ALPHA[v]; continue; }
        var t = Math.max(0, Math.min(1, (v - out.lo) / (out.hi - out.lo))) * last, a = Math.min(last - 1, Math.floor(t)), f = t - a;
        d[q] = stops[a][0] + (stops[a + 1][0] - stops[a][0]) * f; d[q + 1] = stops[a][1] + (stops[a + 1][1] - stops[a][1]) * f;
        d[q + 2] = stops[a][2] + (stops[a + 1][2] - stops[a][2]) * f; d[q + 3] = 255;
      }
      ctx.putImageData(img, 0, 0); out.canvas = cv;
    }
    sd.ov[key] = out; return out;
  }
  // the change through the years as an image with one pixel per 30 m place; "Show" picks the classes as for the other change layer
  function changeData(t, kind) {
    var sp = span(), key = sp + '|' + kind + '|' + S.sure; if (t.ov[key]) return t.ov[key];
    var v = t[sp], cl = t[sp + '_class'], hi = SPAN_RANGE[sp], g = t.g, out = { kind: kind, span: sp, count: 0, cells: v.length, values: 0, gaps: 0, canvas: null, lo: -hi, hi: hi, classes: { '1': 0, '0': 0, '-1': 0 }, grid: g, nodes: t.nodes };
    var cv = document.createElement('canvas'); cv.width = g.ncol; cv.height = g.nrow; var ctx = cv.getContext('2d'), img = ctx.createImageData(g.ncol, g.nrow), d = img.data, stops = RAMPS.trend, last = stops.length - 1;
    for (var k = 0; k < v.length; k++) {
      var c = cl[k]; if (!c) continue; out.values++;
      if ((S.sure === '2' && c < 2) || (S.sure === '3' && c < 3) || (S.sure === 'unsure' && c > 1)) continue;
      var dir = c < 2 ? 0 : v[k] > 0 ? 1 : -1, q = 4 * t.cell[k]; out.count++; out.classes[dir]++;
      if (kind === 'dir') { d[q] = DIR_RGB[dir][0]; d[q + 1] = DIR_RGB[dir][1]; d[q + 2] = DIR_RGB[dir][2]; d[q + 3] = DIR_ALPHA[dir]; continue; }
      var x = Math.max(0, Math.min(1, (v[k] / 10 + hi) / (2 * hi))) * last, a = Math.min(last - 1, Math.floor(x)), f = x - a;
      for (var b = 0; b < 3; b++) d[q + b] = stops[a][b] + (stops[a + 1][b] - stops[a][b]) * f;
      d[q + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); if (out.count) out.canvas = cv; t.ov[key] = out; return out;
  }
  // the change from PlanetScope alone as an image with one pixel per 3 m pixel, by the same rules
  function ownData(sd, kind) {
    var key = kind + '|' + S.sure; if (sd.ov[key]) return sd.ov[key];
    var c = sd.cells, g = sd.grid, hi = OWN_RANGE, out = { kind: kind, count: 0, cells: c.trend.length, values: 0, gaps: 0, canvas: null, lo: -hi, hi: hi, classes: { '1': 0, '0': 0, '-1': 0 } };
    var cv = document.createElement('canvas'); cv.width = g.ncol; cv.height = g.nrow; var ctx = cv.getContext('2d'), img = ctx.createImageData(g.ncol, g.nrow), d = img.data, stops = RAMPS.trend, last = stops.length - 1, n = g.ncol * g.nrow, k = -1;
    for (var q = 0; q < n; q++) {
      if (!(g.bits[q >> 3] & (1 << (7 - (q & 7))))) continue; k++;
      var cl = c.trendClass[k]; if (!cl) continue; out.values++;
      if ((S.sure === '2' && cl < 2) || (S.sure === '3' && cl < 3) || (S.sure === 'unsure' && cl > 1)) continue;
      var dir = cl < 2 ? 0 : c.trend[k] > 0 ? 1 : -1, w = 4 * q; out.count++; out.classes[dir]++;
      if (kind === 'dir') { d[w] = DIR_RGB[dir][0]; d[w + 1] = DIR_RGB[dir][1]; d[w + 2] = DIR_RGB[dir][2]; d[w + 3] = DIR_ALPHA[dir]; continue; }
      var x = Math.max(0, Math.min(1, (c.trend[k] / 10 + hi) / (2 * hi))) * last, a = Math.min(last - 1, Math.floor(x)), f = x - a;
      for (var b = 0; b < 3; b++) d[w + b] = stops[a][b] + (stops[a + 1][b] - stops[a][b]) * f;
      d[w + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); if (out.count) out.canvas = cv; sd.ov[key] = out; return out;
  }
  // the 30 m place of the change map that holds a point (its number in the table), or -1; and what the map says of it
  function placeAt(t, lng, lat) { var u = latticeXY(t.g, lng, lat), i = Math.floor(u[0]), j = Math.floor(u[1]); return i < 0 || j < 0 || i >= t.g.ncol || j >= t.g.nrow ? -1 : t.at[j * t.g.ncol + i]; }
  function placeText(t, k, sp) {
    if (k < 0) return 'no place of the change map'; var c = t[sp + '_class'][k], v = t[sp][k] / 10; if (!c) return t.has[k] || t.ref[k] !== -32768 ? 'no value: too few high-water passes in these years' : 'no value: no flooding level to follow here';
    return (c < 2 ? 'weak' : CLASS_WORD[c] + ', floods ' + (v > 0 ? 'higher' : 'lower')) + ': ' + signed(v, 1) + ' \u00b1 ' + (t[sp + '_error'][k] / 10).toFixed(1) + ' cm';
  }
  // screen position of lattice corner (i, j): bilinear between the exactly projected nodes, as the grid lines
  function cornerXY(N, i, j, scale, pb) {
    var K = N.K, a = Math.max(0, Math.min(N.ni - 2, Math.floor(i / K))), b = Math.max(0, Math.min(N.nj - 2, Math.floor(j / K))), u = (i - a * K) / K, v = (j - b * K) / K, q = b * N.ni + a;
    return [((N.X[q] * (1 - u) + N.X[q + 1] * u) * (1 - v) + (N.X[q + N.ni] * (1 - u) + N.X[q + N.ni + 1] * u) * v) * scale - pb.x,
      ((N.Y[q] * (1 - u) + N.Y[q + 1] * u) * (1 - v) + (N.Y[q + N.ni] * (1 - u) + N.Y[q + N.ni + 1] * u) * v) * scale - pb.y];
  }
  // The pixels without readings: a plain see-through gray over the imagery. Measured (OKLab x 100, flat colors over
  // typical ground): 12 to 22 from bare marsh and water, but only 8 to 10 from the nearest color of a layer. So the
  // gray does not carry the meaning alone: these pixels get no square lines, the legend names them, and the pointer
  // and a click say so. (Until 2026-12-08 a street map could be laid under the layers, with a darker gray of its own.)
  var GAP_WASH = { rgb: [160, 160, 160], alpha: 0.6 };
  // as an image with one pixel per grid cell (the gray where there is no reading), or null
  function gapImage(g, rgb) {
    if (!g.gaps) return null;
    var key = rgb.join(','); g.gapCanvas = g.gapCanvas || {};
    if (!g.gapCanvas[key]) {
      var cv = document.createElement('canvas'); cv.width = g.ncol; cv.height = g.nrow;
      var ctx = cv.getContext('2d'), img = ctx.createImageData(g.ncol, g.nrow), d = img.data;
      for (var j = 0; j < g.nrow; j++) for (var i = 0; i < g.ncol; i++) if (noData(g, i, j)) { var q = 4 * (j * g.ncol + i); d[q] = rgb[0]; d[q + 1] = rgb[1]; d[q + 2] = rgb[2]; d[q + 3] = 255; }
      ctx.putImageData(img, 0, 0); g.gapCanvas[key] = cv;
    }
    return g.gapCanvas[key];
  }
  function drawOverlay() {
    if (!active) return;
    var size = map.getSize(), dpr = window.devicePixelRatio || 1;
    if (ovCanvas.width !== Math.round(size.x * dpr) || ovCanvas.height !== Math.round(size.y * dpr)) {
      ovCanvas.width = Math.round(size.x * dpr); ovCanvas.height = Math.round(size.y * dpr); ovCanvas.style.width = size.x + 'px'; ovCanvas.style.height = size.y + 'px';
    }
    L.DomUtil.setPosition(ovCanvas, map.containerPointToLayerPoint([0, 0]));
    var ctx = ovCanvas.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ovCanvas.width, ovCanvas.height);
    var ov = cur && S.overlay !== 'none' ? overlayData(cur, S.overlay) : null, wash = GAP_WASH, gaps = ov ? gapImage(cur.grid, wash.rgb) : null;
    if (!ov || (!ov.canvas && !gaps)) return;
    if (ov.grid) gaps = null;                        // the change through the years lies on the Landsat lattice, whichever satellite is in use
    var g = ov.grid || cur.grid, nodes = ov.nodes || cur.nodes, i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
    [[0, 0], [size.x, 0], [0, size.y], [size.x, size.y]].forEach(function (c) {          // the cells in view
      var ll = map.containerPointToLatLng(c), u = latticeXY(g, ll.lng, ll.lat), fi = u[0], fj = u[1];
      i0 = Math.min(i0, fi); i1 = Math.max(i1, fi); j0 = Math.min(j0, fj); j1 = Math.max(j1, fj);
    });
    i0 = Math.max(0, Math.floor(i0) - 1); i1 = Math.min(g.ncol - 1, Math.ceil(i1) + 1); j0 = Math.max(0, Math.floor(j0) - 1); j1 = Math.min(g.nrow - 1, Math.ceil(j1) + 1);
    if (i1 < i0 || j1 < j0) return;
    // the part of the image in view goes on the map through its three corners. Over the cells in view the grid is
    // straight to well under a screen pixel (a few meters over the whole of the largest marsh).
    var w = i1 - i0 + 1, h = j1 - j0 + 1, scale = Math.pow(2, map.getZoom()), pb = map.getPixelBounds().min;
    var a = cornerXY(nodes, i0, j0, scale, pb), b = cornerXY(nodes, i1 + 1, j0, scale, pb), c2 = cornerXY(nodes, i0, j1 + 1, scale, pb);
    ctx.setTransform(dpr * (b[0] - a[0]) / w, dpr * (b[1] - a[1]) / w, dpr * (c2[0] - a[0]) / h, dpr * (c2[1] - a[1]) / h, dpr * a[0], dpr * a[1]);
    ctx.imageSmoothingEnabled = false;
    var op = 1 - S.fade / 100;                       // the transparency slider; the gray of the pixels without readings fades with the layer
    if (ov.canvas) { ctx.globalAlpha = op; ctx.drawImage(ov.canvas, i0, j0, w, h, 0, 0, w, h); }
    if (gaps) { ctx.globalAlpha = Math.min(1, wash.alpha * op / (1 - LAYER_FADE / 100)); ctx.drawImage(gaps, i0, j0, w, h, 0, 0, w, h); }
    ctx.globalAlpha = 1;
  }
  function renderTrendLegend(box, kind, ov) {
    var note = function (t) { box.appendChild(el('div', 'tp-legend-note', t)); }, num = function (n) { return n.toLocaleString('en-US'); }, years = yearsView();
    if (!ov && years) { note(changeFailed[S.marsh] || 'Loading...'); return; }
    if (!ov && ownView()) { note(ownFailed[S.marsh] || 'Loading...'); return; }
    if (!ov) { note(!PERIODS_OF[cur.key] ? 'Worked out from Landsat and Sentinel-2. Switch to one of them to see it.' : 'Not worked out for ' + SENSORS[cur.key].name + ' in this marsh: too few of its pixels follow the tide.'); return; }
    if (kind === 'dir') {
      [['1', 'Floods higher'], ['0', 'Weak: no change shown'], ['-1', 'Floods lower']].forEach(function (r) {
        if (!ov.classes[r[0]] && S.sure !== 'all') return;
        var row = el('div', 'tp-legend-key'), sw = el('span', 'sw'); sw.style.background = 'rgba(' + DIR_RGB[r[0]].join(',') + ',' + (DIR_ALPHA[r[0]] / 255).toFixed(2) + ')'; row.appendChild(sw);
        row.appendChild(el('span', '', r[1] + ' (' + num(ov.classes[r[0]]) + ')')); box.appendChild(row);
      });
    } else {
      var bar = el('div', 'tp-legend-bar'); bar.style.background = 'linear-gradient(to right, ' + RAMPS.trend.map(function (c) { return 'rgb(' + c.join(',') + ')'; }).join(', ') + ')'; box.appendChild(bar);
      var ticks = el('div', 'tp-legend-ticks'); ticks.appendChild(el('span', '', '-' + ov.hi + ' or less')); ticks.appendChild(el('span', '', '0')); ticks.appendChild(el('span', '', '+' + ov.hi + ' or more')); box.appendChild(ticks);
      var ends = el('div', 'tp-legend-ticks'); ends.appendChild(el('span', '', 'Floods lower')); ends.appendChild(el('span', '', 'Floods higher')); box.appendChild(ends);
    }
    if (years) {                                     // the change through the years: how many places of each class, and how many of them chance alone would give
      var sp = CHANGE[S.marsh].spans[ov.span], n3 = sp.counts.strong, n2 = sp.counts.moderate, ch = sp.by_chance.strong + sp.by_chance.moderate;
      note(num(n3) + ' strong and ' + num(n2) + ' moderate (about ' + num(Math.min(ch, n3 + n2)) + ' of them by chance), ' + num(sp.counts.weak) + ' weak' + (S.sure === 'all' ? '' : '. Shown: ' + { '2': 'strong and moderate', '3': 'strong', unsure: 'weak' }[S.sure]) + '. Clear: ' + num(sp.no_level) + ' places have no flooding level to follow, ' + num(ov.cells - ov.values - sp.no_level) + ' too few high-water passes in these years');
    } else if (ownView()) {
      var o = planetOwn(), c3 = o.counts.strong, c2 = o.counts.moderate, by = o.by_chance.strong + o.by_chance.moderate;
      note(num(c3) + ' strong and ' + num(c2) + ' moderate (about ' + num(Math.min(by, c3 + c2)) + ' of them by chance), ' + num(o.counts.weak) + ' weak' + (S.sure === 'all' ? '' : '. Shown: ' + { '2': 'strong and moderate', '3': 'strong', unsure: 'weak' }[S.sure]) +
        '. Clear: ' + num(o.none.level) + ' pixels have no flooding level to follow, ' + num(o.none.rise) + ' rise too little with the water, ' + num(o.none.bins) + ' have high-water passes in too few years');
    } else note(S.sure === 'all' ? num(ov.count) + ' of ' + (ov.gaps ? 'the ' : '') + num(ov.cells) + ' pixels' + (ov.gaps ? ' with readings' : '') + ' have a result; the others stay clear'
      : num(ov.count) + ' pixels shown: ' + SURE_WORD[S.sure]);
    var rd = el('div', 'tp-legend-read'); rd.id = 'iv-legend-read'; box.appendChild(rd);
  }
  function renderLegend() {
    var box = $('map-legend'), kind = S.overlay; if (!box) return;
    if (kind === 'none' || !cur) { box.hidden = true; return; }
    var ov = overlayData(cur, kind), O = OVERLAYS[kind]; box.hidden = false; box.innerHTML = '';
    var TI = isTrend(kind) ? trendIdx(cur.key) : null, YR = yearsView() ? CHANGE[S.marsh] : null, ys = YR ? YR.spans[span()] : null;
    box.appendChild(el('div', 'tp-legend-title', yearsView() ? 'Change in flood level against the marsh around' + (ys ? ', ' + yearsWord(ys.early) + ' to ' + yearsWord(ys.late) : '') + (kind === 'trend' ? ' (cm)' : '')
      : O.title + (ownView() ? ' against ground of the same height, PlanetScope alone' : '') + (TI && TI.years ? ', ' + TI.years : '') + (kind === 'trend' ? ' (cm per decade)' : '')));
    if (isTrend(kind)) { renderTrendLegend(box, kind, ov); return; }
    if (!ov) { box.appendChild(el('div', 'tp-legend-note', kind === 'delay' && cur.cells ? 'Not shown for this satellite here: a delay is drawn only on pixels with a flooding level, and none is mapped for it.' : 'Not worked out for this satellite here.')); return; }
    if (!ov.count) box.appendChild(el('div', 'tp-legend-note', kind !== 'delay' ? 'No pixel of this marsh has one.'
      : (overlayData(cur, 'level') || {}).count ? 'No tide delay could be worked out for this marsh.' : 'No pixel of this marsh has a flooding level, so no delay is shown.'));
    else {
      var bar = el('div', 'tp-legend-bar'); bar.style.background = 'linear-gradient(to right, ' + RAMPS[kind].map(function (c) { return 'rgb(' + c.join(',') + ')'; }).join(', ') + ')'; box.appendChild(bar);
      var ticks = el('div', 'tp-legend-ticks'), fmt = function (v) { return kind === 'level' ? v.toFixed(1) : String(Math.round(v)); };
      ticks.appendChild(el('span', '', fmt(ov.lo) + ' or less')); ticks.appendChild(el('span', '', kind === 'level' ? ((ov.lo + ov.hi) / 2).toFixed(2) : fmt((ov.lo + ov.hi) / 2)));
      ticks.appendChild(el('span', '', fmt(ov.hi) + ' or more')); box.appendChild(ticks);
      var pc = cur.meta.planet && cur.meta.planet.counts, gauged = !!(pc && cur.meta.planet.gauge), num = function (n) { return n.toLocaleString('en-US'); };
      if (gauged && kind === 'level') {
        var show = weakNow(cur); box.appendChild(el('div', 'tp-legend-note', show === 'all' ? num(ov.count) + ' of ' + num(ov.cells) + ' pixels have one: strong ' + num(pc.strong) + ', moderate ' + num(pc.moderate) + ', weak ' + num(pc.weak) : num(ov.count) + ' pixels shown: ' + WEAK_WORD[show]));
        if (show === 'all') [[KIND.HIGHEST, pc.highest, 'floods only under the highest tides'], [KIND.DRY, pc.dry, 'no water seen (up to about ' + (cur.meta.planet.dry_to_m || 0).toFixed(1) + ' m)'], [KIND.HIDDEN, pc.hidden, 'ground lies below high water, yet its reading does not change'], [KIND.WET, pc.wet, 'reads wet at most tides']].forEach(function (r) {
          if (!r[1]) return; var row = el('div', 'tp-legend-key'), sw = el('span', 'sw'); sw.style.background = 'rgb(' + WHY_RGB[r[0]].join(',') + ')'; row.appendChild(sw); row.appendChild(el('span', '', num(r[1]) + ': ' + r[2])); box.appendChild(row);
        });
      } else box.appendChild(el('div', 'tp-legend-note', ov.count.toLocaleString('en-US') + ' of ' + (ov.gaps ? 'the ' : '') + ov.cells.toLocaleString('en-US') + ' pixels' + (ov.gaps ? ' with readings' : '') +
        (kind === 'delay' ? (gauged ? ' were seen to flood' : ' have a flooding level') + ', and only those show a delay; the others stay clear' : ' have one' + (ov.weak ? ' (' + ov.weak.toLocaleString('en-US') + (weakNow(cur) === 'only' ? ', all' : '') + ' of the weak class)' : '') + '; the others stay clear')));
    }
    if (ov.gaps) {                                   // the pixels the data set holds nothing for: the gray of the map
      var gp = el('div', 'tp-legend-gap'); gp.appendChild(el('span', 'sw'));
      gp.appendChild(el('span', '', ov.gaps.toLocaleString('en-US') + (ov.gaps === 1 ? ' pixel' : ' pixels') + ': no ' + SENSORS[cur.key].name + ' readings on file')); box.appendChild(gp);
    }
    var rd = el('div', 'tp-legend-read'); rd.id = 'iv-legend-read'; box.appendChild(rd);
  }

  function updateMapNotes() {
    var hint = $('map-hint'), cap = $('map-cap'); if (!hint || !cap) return;
    if (!cur) { hint.hidden = true; cap.hidden = true; return; }
    var places = !gridShown && placesShown(); hint.hidden = gridShown || places; hint.textContent = 'Zoom in to see the pixel squares (a click zooms in)';
    cap.hidden = !(gridShown || places); cap.innerHTML = '';
    cap.appendChild(document.createTextNode(places ? 'Each square of the change map is 30 m' : 'Each square is one ' + SENSORS[cur.key].pixel + ' ' + SENSORS[cur.key].name + ' pixel'));
    if (S.cell) { cap.appendChild(el('span', 'sw')); cap.appendChild(document.createTextNode('selected')); }
  }

  function drawSelection() {
    ['sel', 'selDot', 'place'].forEach(function (k) { if (layers[k]) { map.removeLayer(layers[k]); layers[k] = null; } });
    var CT = cur && yearsView() ? CHANGE[S.marsh] : null, spot = S.place || S.point, pk = CT && spot ? placeAt(CT, spot.lon, spot.lat) : -1;
    if (pk >= 0) layers.place = L.polygon(placeRing(CT, pk), { renderer: canvas, interactive: false, color: '#111', weight: 1.5, dashArray: '4 3', fill: false }).addTo(map);      // the 30 m place whose years are plotted
    if (!cur || !S.cell) { updateMapNotes(); return; }
    var ring = cellRing(cur.grid, S.cell.i, S.cell.j);
    layers.sel = L.featureGroup([
      L.polygon(ring, { renderer: canvas, interactive: false, color: '#000', weight: 5, opacity: 0.55, fill: false }),
      L.polygon(ring, { renderer: canvas, interactive: false, color: '#ffe600', weight: 2.5, opacity: 1, fillColor: '#ffe600', fillOpacity: 0.12 })
    ]).addTo(map);
    if (!gridShown) {                                // zoomed out: the square is a speck, so mark the spot
      var c = cellCentre(cur.grid, S.cell.i, S.cell.j);
      layers.selDot = L.circleMarker([c[1], c[0]], { renderer: canvas, interactive: false, radius: 8, color: '#ffe600', weight: 2.5, fill: false }).addTo(map);
    }
    updateMapNotes();
  }

  // With the change through the years on, a click picks a 30 m place: that works from the zoom at which the places can be told apart, before the squares of a finer satellite can be
  function placesShown() { var t = yearsView() ? CHANGE[S.marsh] : null; return !!t && cellPxAt(t.g, map.getZoom()) >= MIN_CELL_PX; }
  // the square under the pointer, so it is clear what a click will pick
  var hoverKey = null;
  function hoverRing(key, ring) {                    // the outline under the pointer; key: what it is of, null for nothing. Returns false when it is there already
    if (key === hoverKey) return false; hoverKey = key;
    if (layers.hover) { map.removeLayer(layers.hover); layers.hover = null; }
    map.getContainer().classList.toggle('tp-over-cell', key !== null);
    if (key !== null) layers.hover = L.polygon(ring(), { renderer: canvas, interactive: false, color: '#ffffff', weight: 2, opacity: 0.95, fillColor: '#ffffff', fillOpacity: 0.18 }).addTo(map);
    return true;
  }
  function underPointer(text) { var rd = $('legend-read'); if (rd) rd.textContent = text ? 'Under the pointer: ' + text : ''; }
  function placeRing(t, k) { return cellRing(t.g, t.cell[k] % t.g.ncol, Math.floor(t.cell[k] / t.g.ncol)); }
  function hoverPlace(k) {                           // a 30 m place of the change map, whichever satellite is in use
    var t = CHANGE[S.marsh]; if (!hoverRing(k < 0 ? null : 'place ' + k, function () { return placeRing(t, k); })) return;
    underPointer(k < 0 ? '' : placeText(t, k, span()));
  }
  function setHover(c) {
    if (!hoverRing(c ? c.i + ',' + c.j : null, function () { return cellRing(cur.grid, c.i, c.j); })) return;
    if (!c || S.overlay === 'none') { underPointer(''); return; }
    var gap = noData(cur.grid, c.i, c.j), k = gap ? -1 : cellRank(cur.grid, c.i, c.j), val = gap ? null : overlayValue(cur, S.overlay, k), kd = !gap && cur.cells && cur.cells.kind ? cur.cells.kind[k] : 0;      // kd: PlanetScope, what the pixel is
    underPointer(gap ? 'no ' + SENSORS[cur.key].name + ' readings on file' : isTrend(S.overlay) ? (yearsView() || (ownView() && !cur.cells.trend) ? '' : val === null && ownView() && cur.cells.trendWhy[k] ? 'no rate: ' + OWN_WHY[cur.cells.trendWhy[k]] : trendText(trendOf(cur, k)))
      : val === null ? (kd && !CLASS_WORD[kd] ? whyText(kd, cur.cells.upto[k] / 100) : kd && S.overlay === 'level' ? CLASS_WORD[kd] + ', not shown' : 'none')
        : val.toFixed(OVERLAYS[S.overlay].dec) + OVERLAYS[S.overlay].unit + (S.overlay !== 'level' ? '' : kd && cur.meta.planet.gauge ? ' (' + CLASS_WORD[kd] + ')' : isWeakCell(cur, k) ? ' (weak)' : ''));
  }
  function onMove(e) {
    if (cur && yearsView() && CHANGE[S.marsh]) { hoverPlace(placesShown() ? placeAt(CHANGE[S.marsh], e.latlng.lng, e.latlng.lat) : -1); return; }
    if (!cur || !gridShown) { setHover(null); return; }
    var c = cellAt(cur.grid, e.latlng);                // with a map layer on, a pixel without readings is a square of its own
    setHover(inMask(cur.grid, c.i, c.j) || (S.overlay !== 'none' && noData(cur.grid, c.i, c.j)) ? c : null);
  }
  function onOut() { setHover(null); }
  var waiting = null;        // a click made while the tables of the satellite or marsh just picked are on their way: it is picked when they are here
  function onClick(e) {                                // through the portal's click handler: no pick while one of its measuring tools is drawing
    if (!INDEX) return;
    if (!cur || cur.key !== S.sensor || cur.marsh !== S.marsh) { waiting = e.latlng; if (!/busy/.test($('status').className)) setSensor(S.sensor, S.point || S.place); return; }      // nothing on its way: they failed to load, so they are asked for again
    if (!/busy/.test($('status').className)) status('');
    var t = yearsView() ? CHANGE[S.marsh] : null, c = cellAt(cur.grid, e.latlng), other = inMask(cur.grid, c.i, c.j) || noData(cur.grid, c.i, c.j) || (t && placeAt(t, e.latlng.lng, e.latlng.lat) >= 0) ? null : marshAt(e.latlng);
    if (other === null || other === S.marsh) { pick(e.latlng, true); return; }
    setMarsh(other, null).then(function () { return yearsView() ? loadChange(other).catch(function () { return null; }) : null; })      // a click inside another marsh's outline switches to it; the change map is waited for, since a click picks one of its places
      .then(function () { if (active && cur && cur.marsh === other && S.marsh === other) pick(e.latlng, false); });
  }
  // What lies at a spot: the 30 m place of the change map while it is on, and the pixel of the satellite in use. Where neither can be told apart yet, the map zooms in first.
  function pick(ll, say) {
    var t = yearsView() ? CHANGE[S.marsh] : null, k = t ? placeAt(t, ll.lng, ll.lat) : -1;
    if (!(gridShown || placesShown())) { map.setView(ll, zoomForGrid(t ? t.g : cur.grid)); return; }
    var c = cellAt(cur.grid, ll), here = inMask(cur.grid, c.i, c.j), gap = noData(cur.grid, c.i, c.j);
    if (!here && k < 0) { if (say) status(gap ? gapText(cur) : 'That spot is outside the marsh squares. Click a square inside an outline.'); return; }
    S.place = { lat: ll.lat, lon: ll.lng };
    if (here) { selectCell(c.i, c.j); return; }
    clearPixel(); renderYears(); writeHash(); status(gap ? gapText(cur) : 'The ' + SENSORS[cur.key].name + ' record has no pixel at this spot.');
  }
  function onMoveEnd() { writeHash(); }
  function bindMap(on) {
    var f = on ? 'on' : 'off';
    map[f]('move zoomend resize', scheduleGrid); map[f]('mousemove', onMove); map[f]('mouseout zoomstart', onOut); map[f]('moveend', onMoveEnd);
    MM.setClickHandler(on ? onClick : null);
  }

  // ---------- data: repo tables ----------
  var sensorData = {}, stacksFile = null;
  function int16s(text) { var b = b64ToBytes(text), dv = new DataView(b.buffer), out = new Int16Array(b.length / 2); for (var i = 0; i < out.length; i++) out[i] = dv.getInt16(2 * i, true); return out; }
  function uint16s(text) { var b = b64ToBytes(text), dv = new DataView(b.buffer), out = new Uint16Array(b.length / 2); for (var i = 0; i < out.length; i++) out[i] = dv.getUint16(2 * i, true); return out; }
  // The tables of the marsh in use for one satellite. The Great Marsh has tables of its own in DATA (and takes only
  // the flooding level for the map layer from MDATA); every other marsh has grid and cell tables of its own and
  // shares the water-level table of its tide station.
  // PlanetScope: class, flooding level and tide delay of every 3 m pixel as an RGB image (scripts/build_inundation_viewer_planetscope.py). Green: 0 not a marsh pixel, else what the pixel is (KIND).
  // Red: its level, or the highest water under which it still read dry, level0_m + (value - 1) * step_m, 255 none. Blue: the tide delay in minutes + lag_offset, 255 none. The image must decode to exactly
  // the stored values (the sum of every band and the pixels of every kind say so), or nothing is drawn. The index names the folder of the marsh's build (cube): in it lie the image, the pass
  // table (passes.json: its passes, the water level of each at 49 delays as float32, and the rule of the fit), the water levels of the marsh gauge and the change through the years; a click draws the plot.
  function f32s(text) { var b = b64ToBytes(text), dv = new DataView(b.buffer), out = new Float32Array(b.length / 4); for (var i = 0; i < out.length; i++) out[i] = dv.getFloat32(4 * i, true); return out; }
  function loadPlanet(id) {
    var ck = id + '|planetscope', M = PLANET && PLANET.marshes ? PLANET.marshes[id] : null;
    if (!M) return Promise.reject(new Error('no PlanetScope layer for this marsh'));
    if (!sensorData[ck]) {
      var built = M.built || PLANET.generated, stamp = '?v=' + encodeURIComponent(built);
      // the pass table of the marsh (its scenes, the scene check, the water levels, the rule of the fit). null when the table cannot be read: the map layer alone
      var base = PLANET_HOST + M.cube, failed = 0, passes = M.passes ? getJSON(base + M.passes + stamp).catch(function () { failed = Date.now(); return null; }) : Promise.resolve(null);
      var image = fetch(base + M.image + stamp).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(function (blob) { return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); });
      var decode = function (bmp) {
        if (bmp.width !== M.ncol || bmp.height !== M.nrow) throw new Error('the PlanetScope image has another size than its index says');
        var cv = document.createElement('canvas'); cv.width = M.ncol; cv.height = M.nrow; var ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
        var d = ctx.getImageData(0, 0, M.ncol, M.nrow).data, n = M.ncol * M.nrow, bits = new Uint8Array(Math.ceil(n / 8)), P0 = M.pixels, k = 0, sums = [0, 0, 0], kinds = M.check.kinds.map(function () { return 0; });
        // start: the level of a strong or moderate pixel; weak: that of a weak one; upto: of the others the highest water under which it read dry (or, under the highest tides, its best level). cm, -32768 none
        var c = { kind: new Uint8Array(P0), start: new Int16Array(P0).fill(-32768), weak: new Int16Array(P0).fill(-32768), upto: new Int16Array(P0).fill(-32768), lag: new Uint8Array(P0), lagOff: PLANET.lag_offset };
        for (var q = 0; q < n; q++) {
          var g = d[4 * q + 1]; if (g === PLANET.outside) continue; var v = d[4 * q], l = d[4 * q + 2];
          bits[q >> 3] |= 1 << (7 - (q & 7)); sums[0] += v; sums[1] += g; sums[2] += l; kinds[g]++;
          if (k < P0) { c.kind[k] = g; c.lag[k] = l; if (v !== PLANET.none) (g === KIND.STRONG || g === KIND.MODERATE ? c.start : g === KIND.WEAK ? c.weak : c.upto)[k] = Math.round((PLANET.level0_m + (v - 1) * PLANET.step_m) * 100); }
          k++;
        }
        if (k !== P0 || sums.some(function (x, i) { return x !== M.check.sums[i]; }) || kinds.some(function (x, i) { return x !== M.check.kinds[i]; })) throw new Error('the PlanetScope image did not decode to its stored values');
        return { cells: c, bits: bits };
      };
      sensorData[ck] = Promise.all([image, passes]).then(function (both) {
        var lv = both[1], A = decode(both[0]);
        var g = { ll: true, west: M.west, north: M.north, dlon: M.dlon, dlat: M.dlat, ncol: M.ncol, nrow: M.nrow, res: PLANET.pixel_m, dx: 0, dy: 0, bits: A.bits, nobits: null, gaps: 0, gapsIn: 0, generated: built };
        var levels = {}, meta = { planet: M };
        if (lv && lv.scenes && lv.lags_min && lv.obs_f32 && lv.pred_f32 && lv.fit && lv.fit.grid_m && lv.fit.groups) {      // with a pass table the satellite has plots: every scene with its water levels, and where the blocks are
          var nl = lv.lags_min.length, rowsOf = function (a) {      // one row of delays per scene, in mm like the other tables. A float32 times 1000 is exact, so the plot reads back the float32 itself.
            var rows = [];
            for (var sc = 0; sc < a.length / nl; sc++) { var row = new Array(nl); for (var w = 0; w < nl; w++) { var x = a[sc * nl + w]; row[w] = isNaN(x) ? null : x * 1000; } rows.push(row); }
            return rows;
          };
          lv.pred_mm = rowsOf(f32s(lv.pred_f32)); lv.obs_mm = rowsOf(f32s(lv.obs_f32)); delete lv.pred_f32; delete lv.obs_f32;
          if (lv.corr_f32) { lv.corr = f32s(lv.corr_f32); delete lv.corr_f32; }      // what the fit takes out of every reading of a pass: the departure of never-flooded ground in it
          lv.scenes.forEach(function (row, k2) { var o = { k: k2 }; lv.columns.forEach(function (c, i) { o[c] = row[i]; }); levels[o.day + '|' + o.plat] = o; });
          lv.planet = M; meta = lv;
          // the pixel series lies in a folder of its own (blocks_cube), so a new fit of the layer leaves it in place
          g.cube = M.blocks_cube || M.cube; g.block = PLANET.block; g.tile = M.tile; g.row0 = M.row0; g.col0 = M.col0; g.tiles = {}; g.tiles[M.tile] = { fingerprint: M.fingerprint };
          if (PLANET_HOST !== HOSTS[0]) g.base = PLANET_HOST;                    // a local trial reads its blocks from the same place as its index
        }
        return { key: 'planetscope', marsh: id, grid: g, levels: levels, meta: meta, nodes: buildNodes(g), cells: A.cells, stacks: null, ov: {}, noPasses: failed,
          mhw: meta.mhw === undefined || meta.mhw === null ? null : meta.mhw, msl: meta.msl === undefined || meta.msl === null ? null : meta.msl };
      }).catch(function (e) { delete sensorData[ck]; throw e; });
    }
    return sensorData[ck];
  }
  // Small tables of numbers in one file (scripts/build_inundation_viewer_planetscope.py, pack): uint32 header length, JSON header, then the arrays its field "arrays" lists as name: [type, shape, start].
  // The arrays are laid over the file by name. Files of a build never change, so the last ones asked for are kept.
  var PACK = { f4: Float32Array, i2: Int16Array, u2: Uint16Array, u4: Uint32Array, u1: Uint8Array }, packs = {}, packOrder = [];
  function packedOf(M, name) {
    var path = M.cube + name;
    if (!packs[path]) {
      packs[path] = fetch(PLANET_HOST + path + '?v=' + encodeURIComponent(M.built)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
        var hl = new DataView(buf).getUint32(0, true), t = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
        Object.keys(t.arrays).forEach(function (k) { var a = t.arrays[k]; t[k] = new PACK[a[0]](buf, 4 + hl + a[2], a[1].reduce(function (x, y) { return x * y; }, 1)); });
        return t;
      }).catch(function (e) { delete packs[path]; throw e; });
      packOrder.push(path); if (packOrder.length > 40) delete packs[packOrder.shift()];
    }
    return packs[path];
  }
  // A layer folder is taken off the server two updates later. A page that was open all that time asks for files that are gone: the index is asked again, and when the marsh has a newer build the reader is told.
  function gone(id, e) {
    if (!/HTTP 404/.test(e.message)) return Promise.resolve(null);
    return loadPlanetIndex().then(function (idx) { var a = PLANET && PLANET.marshes[id], b = idx && idx.marshes[id]; return a && b && a.cube !== b.cube ? 'The data of this marsh were updated while this page was open. Reload the page.' : null; });
  }
  // the change through the years of one marsh: its map (change.bin), kept once loaded
  var CHANGE = {}, changeFailed = {};      // by marsh; changeFailed: the last try to load it did not work, so the legend does not go on promising it
  function loadChange(id) {
    if (CHANGE[id]) return Promise.resolve(CHANGE[id]);
    var M = changeOf(id); if (!M) return Promise.reject(new Error('no change map for this marsh'));
    function shown() { if (active && id === S.marsh && yearsView() && cur) { renderLegend(); scheduleGrid(); drawSelection(); } }
    return packedOf(M, M.change.map).then(function (t) {
      if (CHANGE[id]) return CHANGE[id];
      var G = t.grid; t.g = { e0: G.e0, n1: G.n1, res: G.res, ncol: G.ncol, nrow: G.nrow, dx: 0, dy: 0 }; t.nodes = buildNodes(t.g); t.ov = {};
      t.at = new Int32Array(G.ncol * G.nrow).fill(-1); for (var k = 0; k < t.cell.length; k++) t.at[t.cell[k]] = k;
      CHANGE[id] = t; changeFailed[id] = ''; shown(); return t;
    }).catch(function (e) {
      changeFailed[id] = 'The change map could not be loaded (' + e.message + '). Pick "Change" again to retry.'; shown();
      gone(id, e).then(function (t) { if (t) { changeFailed[id] = t; shown(); } }); throw e;
    });
  }
  function needChange() {                            // the change map is asked for when its layer is on
    if (yearsView() && !CHANGE[S.marsh]) loadChange(S.marsh).catch(function () { /* the legend says it */ });
    if (ownView() && cur && cur.marsh === S.marsh && cur.cells && cur.cells.kind && !cur.cells.trend && !ownFailed[S.marsh]) loadOwn(cur).catch(function () { /* the legend says it */ });
  }
  // The change from PlanetScope alone: an image on the lattice of the level image (own.png). Class 0: no rate, red = why (OWN_WHY). Else red = error, green + the low 2 bits of blue x 256 = rate + zero, both in steps of
  // step_m a decade; blue also holds the class (x 4) and the number of bins of years (x 16). It must decode to exactly the stored values, as the level image.
  var ownFailed = {};        // by marsh: the last try to load it did not work
  function loadOwn(sd) {
    var id = sd.marsh, M = sd.meta.planet, o = M && M.own; if (!o) return Promise.reject(new Error('no change from PlanetScope alone for this marsh'));
    if (sd.cells.trend) return Promise.resolve(sd);
    function shown() { if (active && cur === sd && ownView()) { renderLegend(); scheduleGrid(); } }
    if (!sd.ownAsked) sd.ownAsked = fetch(PLANET_HOST + M.cube + o.image + '?v=' + encodeURIComponent(M.built)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then(function (blob) { return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }).then(function (bmp) {
        if (bmp.width !== M.ncol || bmp.height !== M.nrow) throw new Error('its image has another size than the index says');
        var cv = document.createElement('canvas'); cv.width = M.ncol; cv.height = M.nrow; var ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
        var d = ctx.getImageData(0, 0, M.ncol, M.nrow).data, n = M.ncol * M.nrow, P0 = M.pixels, bits = sd.grid.bits, mm = o.step_m * 1000, sums = [0, 0, 0], classes = [0, 0, 0, 0], k = 0;
        var t = { trend: new Int16Array(P0).fill(-32768), trendSd: new Uint16Array(P0), trendClass: new Uint8Array(P0), trendBins: new Uint8Array(P0), trendWhy: new Uint8Array(P0) };      // rate and error in mm per decade
        for (var q = 0; q < n; q++) {
          if (!(bits[q >> 3] & (1 << (7 - (q & 7))))) continue;
          var r = d[4 * q], g = d[4 * q + 1], b = d[4 * q + 2], cl = b >> 2 & 3; sums[0] += r; sums[1] += g; sums[2] += b; classes[cl]++; t.trendClass[k] = cl;
          if (cl) { t.trend[k] = Math.round(((g | (b & 3) << 8) - o.zero) * mm); t.trendSd[k] = Math.round(r * mm); t.trendBins[k] = b >> 4; } else t.trendWhy[k] = r;
          k++;
        }
        if (k !== P0 || sums.some(function (x, i) { return x !== o.check.sums[i]; }) || classes.some(function (x, i) { return x !== o.check.classes[i]; })) throw new Error('its image did not decode to its stored values');
        Object.keys(t).forEach(function (f) { sd.cells[f] = t[f]; }); sd.cells.sdMost = Math.round(255 * mm); ownFailed[id] = ''; shown(); return sd;
      }).catch(function (e) {
        delete sd.ownAsked; ownFailed[id] = 'The change from PlanetScope alone could not be loaded (' + e.message + '). Pick "Change" again to retry.'; shown();
        gone(id, e).then(function (w) { if (w) { ownFailed[id] = w; shown(); } }); throw e;
      });
    return sd.ownAsked;
  }
  // The marsh gauge at a PlanetScope pixel (water/<a>_<b>.bin; TidePixelExplorer/planet_cube/planet_lag.py): for every pass of the water files the water level at the pixel's 60 m tile, read between the centers of
  // the 250 m blocks around it, the offset of the pass's readings there, and whether the pass counts there. The sums of planet_lag.tile_fields with its own weights. null for a marsh without one.
  function gaugeAt(sd, row, col) {
    var M = sd.meta.planet, W = M && M.water; if (!W || !sd.meta.fit || !sd.meta.fit.gauge) return Promise.resolve(null);
    var tr = Math.floor(row / W.tile_px), tc = Math.floor(col / W.tile_px);
    return packedOf(M, W.folder + Math.floor(tr / W.square) + '_' + Math.floor(tc / W.square) + '.bin').then(function (t) {
      var k = -1, i, q, p, np = t.arrays.X[1][1]; for (i = 0; i < t.own.length; i++) if (t.tile[2 * i] === tr && t.tile[2 * i + 1] === tc) { k = i; break; }
      if (k < 0) throw new Error('no water level for this spot');
      var x = new Float64Array(np), o = new Float64Array(np);
      for (q = 0; q < 4; q++) { var w = t.w[4 * k + q], b = t.wi[4 * k + q] * np; if (w) for (p = 0; p < np; p++) { x[p] += w * t.X[b + p]; o[p] += w * t.O[b + p]; } }
      return { x: x, o: o, use: t.use.subarray(t.own[k] * np, (t.own[k] + 1) * np) };
    });
  }
  function loadSensor(key) {
    if (SENSORS[key].planet) return loadPlanet(S.marsh);
    var id = S.marsh, ck = id + '|' + key, own = id === GREAT, M = marshOf[id];
    if (!sensorData[ck]) {
      var v = '?v=' + encodeURIComponent(INDEX.generated), vm = '?v=' + encodeURIComponent(MARSH.generated), none = Promise.resolve(null);
      var files = own
        ? [getJSON(DATA + 'grid_' + key + '.json' + v), getJSON(DATA + 'levels_' + key + '.json' + v),
          INDEX.sensors[key].cell_table ? getJSON(DATA + 'cells_' + key + '.json' + v).catch(function () { return null; }) : none,
          M && M.sensors[key] ? getJSON(MDATA + 'c' + id + '_overlay_' + key + '.json' + vm).catch(function () { return null; }) : none, none]
        : [getJSON(MDATA + 'c' + id + '_grid_' + key + '.json' + vm), getJSON(MDATA + 'levels_' + key + '_' + M.station + '.json' + vm), getJSON(MDATA + 'c' + id + '_cells_' + key + '.json' + vm), none,
          key === 'landsat' ? (stacksFile = stacksFile || getJSON(MDATA + 'landsat_stacks.json' + vm)) : none];
      // the change in the flooding level (Landsat, Sentinel-2), for the marshes the satellite's index lists; then the levels of the weak class
      var TI = TRENDS[key]; files.push(TI && TI.marshes && TI.marshes[id] ? getJSON(MDATA + 'c' + id + '_trend_' + key + '.json?v=' + encodeURIComponent(TI.generated)).catch(function () { return null; }) : none);
      var WI = WEAK[key]; files.push(WI && WI.marshes && WI.marshes[id] ? getJSON(MDATA + 'c' + id + '_weak_' + key + '.json?v=' + encodeURIComponent(WI.generated)).catch(function () { return null; }) : none);
      sensorData[ck] = Promise.all(files).then(function (r) {
        var g = r[0], lv = r[1], ct = r[2], extra = r[3], stacks = null, levels = {};
        g.bits = b64ToBytes(g.mask); delete g.mask; g.dx = g.footprint_offset_m[0]; g.dy = g.footprint_offset_m[1];
        // marsh cells the data set holds no reading for. The Great Marsh takes them from its map-layer table, which is on its own grid.
        var gapSrc = own ? (extra && extra.ncol === g.ncol && extra.nrow === g.nrow ? extra : null) : g;
        g.nobits = gapSrc && gapSrc.nodata_mask ? b64ToBytes(gapSrc.nodata_mask) : null; g.gaps = g.nobits ? gapSrc.nodata_cells : 0; g.gapsIn = g.nobits ? gapSrc.nodata_in_grid : 0; delete g.nodata_mask;
        if (lv.pred_i16) {                            // the compact level tables of the other marshes: int16 mm, one row of delays per pass
          var nl = lv.lags_min.length, rowsOf = function (a) {
            var out = [];
            for (var q = 0; q < a.length / nl; q++) { var row = new Array(nl); for (var w = 0; w < nl; w++) { var x = a[q * nl + w]; row[w] = x === -32768 ? null : x; } out.push(row); }
            return out;
          };
          lv.pred_mm = rowsOf(int16s(lv.pred_i16)); lv.obs_mm = rowsOf(int16s(lv.obs_i16)); delete lv.pred_i16; delete lv.obs_i16;
        }
        lv.scenes.forEach(function (row, k) { var o = { k: k }; lv.columns.forEach(function (c, i) { o[c] = row[i]; }); levels[o.day + '|' + o.plat] = o; });
        var cells = null;
        if (ct) {                                     // per-cell table, in the order of the cells that hold data
          cells = { elev: int16s(ct.elev_cm_int16), feature: b64ToBytes(ct.feature_pct_uint8), dist: ct.dist_100m_uint8 ? b64ToBytes(ct.dist_100m_uint8) : null,
            lag: b64ToBytes(ct.lag_min_uint8), lagOff: ct.lag_offset_min || 0,      // delays that can be negative are stored with an offset
            start: ct.start_cm_int16 ? int16s(ct.start_cm_int16) : null };
          if (extra && extra.start_cm_int16 && extra.cells === cells.elev.length) cells.start = int16s(extra.start_cm_int16);
          if (r[5] && r[5].cells === cells.elev.length && r[5].class_int8) {      // the uncertainty: a byte for Landsat, two for Sentinel-2 (often beyond 25 cm per decade)
            cells.trend = int16s(r[5].trend_mm_per_decade_int16); cells.trendSd = r[5].give_or_take_mm_per_decade_uint16 ? uint16s(r[5].give_or_take_mm_per_decade_uint16) : b64ToBytes(r[5].give_or_take_mm_per_decade_uint8); cells.trendCls = b64ToBytes(r[5].class_int8);
          }
          if (r[6] && r[6].cells === cells.elev.length && r[6].weak_cm_int16 && cells.start) {
            cells.weak = int16s(r[6].weak_cm_int16); cells.upturn = r[6].upturn_bits ? b64ToBytes(r[6].upturn_bits) : r[6].upturn > 0;      // which of them the upturn rule gave: a bit per cell, or all or none
          }
        }
        if (r[4]) {                                   // Landsat passes that do not sit on the standard footprint, for the tiles of this grid
          stacks = {};
          Object.keys(g.tiles).forEach(function (t) {
            var o = stacks[t] = {}, T = r[4].tiles[t] || {};
            Object.keys(T).forEach(function (code) { T[code].forEach(function (pk) { o[pk] = code; }); });
          });
          stacks.split = r[4].split_row;
        }
        return { key: key, marsh: id, grid: g, levels: levels, meta: lv, nodes: buildNodes(g), cells: cells, stacks: stacks, ov: {},
          mhw: lv.mhw === undefined || lv.mhw === null ? null : lv.mhw, msl: lv.msl === undefined || lv.msl === null ? null : lv.msl };
      }).catch(function (e) { delete sensorData[ck]; throw e; });
    }
    return sensorData[ck];
  }
  // what is known about one cell: ground height (m), share with a mapped pool / channel / ditch (%), km of water from the
  // tide station (Great Marsh only), delay (min), and the water level at which it starts to flood (m, the map layer)
  function cellInfo(sd, i, j) {
    if (!sd.cells) return { elev: null, feature: null, dist: null, lag: null, start: null, weak: null, trend: null };
    var k = cellRank(sd.grid, i, j), c = sd.cells;
    if (c.kind) return { elev: null, feature: null, dist: null, lag: c.lag[k] === 255 ? null : c.lag[k] - c.lagOff, start: c.start[k] === -32768 ? null : c.start[k] / 100, weak: c.weak[k] === -32768 ? null : c.weak[k] / 100,
      kind: c.kind[k], upto: c.upto[k] === -32768 ? null : c.upto[k] / 100, trend: null };      // PlanetScope: what its image says; the ground height comes with the pixel's block
    return { elev: c.elev[k] === -32768 ? null : c.elev[k] / 100, feature: c.feature[k] === 255 ? null : c.feature[k], dist: !c.dist || c.dist[k] === 255 ? null : c.dist[k] / 10,
      lag: c.lag[k] === 255 ? null : c.lag[k] - c.lagOff, start: !c.start || c.start[k] === -32768 ? null : c.start[k] / 100, weak: isWeakCell(sd, k) ? c.weak[k] / 100 : null,
      upturn: isWeakCell(sd, k) && (typeof c.upturn === 'object' ? (c.upturn[k >> 3] >> (7 - (k & 7)) & 1) === 1 : !!c.upturn), trend: trendOf(sd, k) };
  }

  // ---------- data: pixel-series cubes on the MassMarsh servers ----------
  // First server that answers (its version.json is the probe and gives the data stamp used to bust caches).
  var server = { base: HOSTS[0], stamp: '0', ready: null };
  function serverReady() { if (!server.ready) server.ready = (function tryHost(i) {
    return getJSON(HOSTS[i] + 'version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (v) { server.base = HOSTS[i]; server.stamp = String(v.data || '0'); })
      .catch(function () { if (i + 1 < HOSTS.length) return tryHost(i + 1); });
  })(0); return server.ready; }
  // One line that identifies a tile's build in a cube index (the same line scripts/build_inundation_viewer_data.py stores in
  // grid_<sensor>.json): every text or number field plus the block count.
  function fingerprint(entry) {
    var parts = [];
    Object.keys(entry).sort().forEach(function (k) {
      var v = entry[k];
      if (typeof v === 'number') v = v.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
      else if (typeof v !== 'string') return;
      parts.push(k + '=' + v);
    });
    return parts.join(';') + ';blocks=' + (entry.blocks ? entry.blocks.length : 0);
  }
  // marsh01 is the source. The mirror is used only when its copy of the cube is the build the water-level table was made
  // for: in December 2026 marsh02 still held the Sentinel-2 cube from before the cloud screen, twice the scenes.
  var hostChecks = {};
  function hostHolds(base, g) {
    if (base === HOSTS[0]) return Promise.resolve(true);
    var ck = base + g.cube;
    if (!hostChecks[ck]) hostChecks[ck] = getJSON(base + g.cube + 'cube_index.json?t=' + Date.now(), { cache: 'no-store' }).then(function (idx) {
      return Object.keys(g.tiles).every(function (t) { return !!idx[t] && fingerprint(idx[t]) === g.tiles[t].fingerprint; });
    }).catch(function () { delete hostChecks[ck]; return false; });
    return hostChecks[ck];
  }
  // A block is asked for under the servers' data stamp AND the build time of the tool's own tables. The tables are rebuilt
  // whenever a cube changes, so a browser never reuses its old copy of a block that changed on the servers (2026-12-08:
  // ground was added to the Sentinel-2 cube, and blocks that existed gained pixels, while the servers' stamp stayed).
  function tablesStamp(g) { var d = String(g.generated || '').replace(/\D/g, ''); return d ? '.' + d : ''; }
  function fetchBlock(g, key) {
    var path = g.cube + key + '.bin';
    // grid.base: another address for a cube, written by the build script for a local trial before the cube is on the servers
    if (g.base) return fetch(g.base + path + '?v=' + encodeURIComponent(g.generated || '0')).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
    function grab(base) {
      return hostHolds(base, g).then(function (ok) { if (!ok) throw new Error('OLD COPY'); return fetch(base + path + '?v=' + server.stamp + tablesStamp(g)); })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); });
    }
    return serverReady().then(function () { return grab(server.base); }).catch(function (e) {
      // the server in use stopped answering (network error or 5xx) or holds an old copy: try the other one and stay on it
      if (/^HTTP 4/.test(e.message)) throw e;
      var other = HOSTS.filter(function (h) { return h !== server.base; })[0]; if (!other) throw e;
      return grab(other).then(function (buf) { console.warn('MassMarsh server switched to ' + other); server.base = other; return buf; },
        function (e2) { throw (e.message === 'OLD COPY' || e2.message === 'OLD COPY') ? new Error('OLD COPY') : e2; });
    });
  }
  var blockCache = {};
  function loadBlock(g, key) {                      // copied from core.js loadBlock
    var ck = g.cube + key;
    if (blockCache[ck]) { blockCache[ck]._t = Date.now(); return blockCache[ck]; }
    var keys = Object.keys(blockCache);
    if (keys.length > MAX_BLOCKS) { keys.sort(function (a, b) { return blockCache[a]._t - blockCache[b]._t; }); keys.slice(0, keys.length - MAX_BLOCKS).forEach(function (k) { delete blockCache[k]; }); }
    var p = fetchBlock(g, key).then(function (buf) {
      var dv = new DataView(buf), hl = dv.getUint32(0, true), hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
      hdr.data = new Int16Array(buf.slice(4 + hl)); hdr.npix = hdr.pixels.length; hdr.nsc = hdr.days.length;
      hdr.lookup = {}; hdr.pixels.forEach(function (rc, i) { hdr.lookup[rc[0] * 4096 + rc[1]] = i; });
      return hdr;
    }).catch(function (e) { delete blockCache[ck]; throw e; });
    p._t = Date.now(); blockCache[ck] = p; return p;
  }
  // every clear pass of one pixel, joined to the time and water levels of the pass
  function pixelSeries(sd, hdr, row, col) {
    var pi = hdr.lookup[row * 4096 + col]; if (pi === undefined) return null;
    var pts = [], seen = {}, firstOnly = sd.grid.dedupe === 'first_listing', nb = hdr.bands.length, noLevel = 0, otherPixel = 0, m = sd.meta;
    for (var k = 0; k < hdr.nsc; k++) {
      var key = hdr.days[k] + '|' + hdr.plat[k], prev = seen[key];
      // A pass listed twice in a block is two scene rows of one orbit. Landsat: only the first listing refers to this
      // piece of ground (the second is the pixel one further north). Sentinel-2: same ground, take the first that is clear.
      if (prev && (firstOnly || prev === 2)) continue;
      var vals = {}, any = false;
      for (var b = 0; b < nb; b++) { var v = hdr.data[(b * hdr.npix + pi) * hdr.nsc + k]; if (v !== hdr.nodata) { vals[hdr.bands[b]] = stored(hdr.bands[b], v, hdr.scale); any = true; } }
      seen[key] = any ? 2 : 1;
      if (!any) continue;
      var L = sd.levels[key];
      if (!L) { noLevel++; continue; }
      if (L.north_pixel) { otherPixel++; continue; }
      var ms = EPOCH_MS + hdr.days[k] * DAY_MS;
      pts.push({ day: hdr.days[k], ms: ms, month: new Date(ms).getUTCMonth(), plat: hdr.plat[k], sod: L.sec_of_day_utc, hPred: L.h_pred, hObs: L.h_obs,
        lp: m.pred_mm ? m.pred_mm[L.k] : [L.h_pred === null ? null : L.h_pred * 1000], lo: m.obs_mm ? m.obs_mm[L.k] : [L.h_obs === null ? null : L.h_obs * 1000],
        grp: L.group, kind: L.kind, corr: m.corr ? m.corr[L.k] : 0, wk: L.water, fold: L.fold, path: L.path, orbit: L.orbit, item: L.item, v: vals,
        // pass check of the data tables: 0 when ground that never floods read wrong on this pass (snow, ice, haze). The radar has no check.
        ok: L.usable === undefined || L.usable === null || L.usable === 1, ref: L.ref_dep_milli === undefined ? null : L.ref_dep_milli });
    }
    pts.sort(function (a, b) { return a.day - b.day || a.sod - b.sod; });
    addTmii(pts);
    return { pts: pts, noLevel: noLevel, otherPixel: otherPixel };
  }
  // Landsat in the other marshes. What the listings of a pass in a block hold, as [listing, rows north of the standard
  // footprint] (the rule of ma_marshes/ma_build.py landsat_listing; codes from m/landsat_stacks.json):
  //   no code  every scene row of the pass sits on the standard footprint
  //   '1'      every row sits one pixel north (path 011 rows 031 and 032)
  //   '01'     rows 030 (standard) and 031 (north) of path 011: listed twice, in that order; listed once, it is row 030
  //            in tiles y157 and up and row 031 below
  //   'x'      a stack whose footprint was not measured: left out
  function stackPicks(sd, tile, key, nlist) {
    var code = sd.stacks && sd.stacks[tile] ? sd.stacks[tile][key] : undefined, out = [], i;
    if (code === 'x') return out;
    if (code === undefined || code === '1') { for (i = 0; i < nlist; i++) out.push([i, code === '1' ? 1 : 0]); return out; }
    if (code === '01') {
      if (nlist === 2) return [[0, 0], [1, 1]];
      if (nlist === 1) return [[0, parseInt(tile.split('_y')[1], 10) >= (sd.stacks.split || 157) ? 0 : 1]];
    }
    return out;
  }
  // Every clear pass of one square where readings sit on two footprints: the square's own pixel gives the readings on
  // the standard footprint, the pixel one row south gives those that sit one pixel north. Its own reading comes first.
  // own / south = { hdr, row, col, tile }; south is null when the pixel to the south is not a square of the marsh.
  function pixelSeriesStacks(sd, own, south) {
    var pi = own.hdr.lookup[own.row * 4096 + own.col]; if (pi === undefined) return null;
    var vals = {}, pts = [], noLevel = 0, m = sd.meta;
    function take(blk, pix, north) {
      var lists = {}, k, key, picks, i;
      for (k = 0; k < blk.hdr.nsc; k++) { key = blk.hdr.days[k] + '|' + blk.hdr.plat[k]; (lists[key] = lists[key] || []).push(k); }
      for (key in lists) {
        if (vals[key]) continue;
        picks = stackPicks(sd, blk.tile, key, lists[key].length);
        for (i = 0; i < picks.length && !vals[key]; i++) {
          if (picks[i][1] !== north) continue;
          var v = {}, any = false, sc = lists[key][picks[i][0]];
          for (var b = 0; b < blk.hdr.bands.length; b++) { var x = blk.hdr.data[(b * blk.hdr.npix + pix) * blk.hdr.nsc + sc]; if (x !== blk.hdr.nodata) { v[blk.hdr.bands[b]] = stored(blk.hdr.bands[b], x, blk.hdr.scale); any = true; } }
          if (any) vals[key] = { v: v, day: blk.hdr.days[sc], plat: blk.hdr.plat[sc] };
        }
      }
    }
    take(own, pi, 0);
    if (south) { var ps = south.hdr.lookup[south.row * 4096 + south.col]; if (ps !== undefined) take(south, ps, 1); }
    Object.keys(vals).forEach(function (key) {
      var L = sd.levels[key], r = vals[key];
      if (!L) { noLevel++; return; }
      var ms = EPOCH_MS + r.day * DAY_MS;
      pts.push({ day: r.day, ms: ms, month: new Date(ms).getUTCMonth(), plat: r.plat, sod: L.sec_of_day_utc, hPred: L.h_pred, hObs: L.h_obs,
        lp: m.pred_mm ? m.pred_mm[L.k] : [L.h_pred === null ? null : L.h_pred * 1000], lo: m.obs_mm ? m.obs_mm[L.k] : [L.h_obs === null ? null : L.h_obs * 1000],
        grp: L.group, kind: L.kind, path: L.path, orbit: L.orbit, v: r.v, ok: L.usable === undefined || L.usable === null || L.usable === 1, ref: null });
    });
    pts.sort(function (a, b) { return a.day - b.day || a.sod - b.sod; });
    addTmii(pts);
    return { pts: pts, noLevel: noLevel, otherPixel: 0 };
  }
  // TMII (O'Connell et al. 2017, Eq. 2 in its logistic form): 1 - 1 / (1 + exp(0.3 + 16.6 NDWI(green, SWIR) - 25.2 x rolling mean
  // of the NIR / SWIR index)). MODIS used 859 and 1240 nm for the second index; Landsat and Sentinel-2 have no 1240 nm band,
  // so NIR and the 1610 nm band stand in. Both indices follow from the stored ones: SWIR / green = (1 - MNDWI) / (1 + MNDWI),
  // NIR / green = (1 - NDWI) / (1 + NDWI). Rolling mean: passes within 20 days either side (45 days when fewer than two).
  function addTmii(pts) {
    var lswi = pts.map(function (p) {
      var m = p.v.mndwi, w = p.v.ndwi; if (m === undefined || w === undefined || m <= -1 || w <= -1) return null;
      var s = (1 - m) / (1 + m), n = (1 - w) / (1 + w); return n + s > 0 ? (n - s) / (n + s) : null;
    });
    pts.forEach(function (p, i) {
      if (lswi[i] === null) return;
      var roll = null;
      [20, 45].some(function (win) {
        var sum = 0, cnt = 0;
        for (var j = 0; j < pts.length; j++) if (lswi[j] !== null && Math.abs(pts[j].day - p.day) <= win) { sum += lswi[j]; cnt++; }
        if (cnt >= 2) { roll = sum / cnt; return true; }
        return false;
      });
      if (roll !== null) p.v.tmii = 1 - 1 / (1 + Math.exp(0.3 + 16.6 * p.v.mndwi - 25.2 * roll));
    });
  }

  // ---------- selection ----------
  // S.place: the spot that was asked for (a click, a link); S.point: the center of the satellite's pixel there. The change through the years goes by the spot, so it stays when the satellite changes or has no pixel there.
  function clearPixel() {
    S.cell = null; S.point = null; S.info = null; S.series = null; view = null; S.req++;
    $('result').hidden = true; $('prompt').hidden = !!S.place && yearsView(); drawSelection();
  }
  function clearSelection() { S.place = null; clearPixel(); renderYears(); }
  function selectAt(point) {                         // pick the square of the active sensor that holds a lat / lon (shared link, satellite switch)
    if (!S.place) S.place = { lat: point.lat, lon: point.lon };
    var c = cellAt(cur.grid, L.latLng(point.lat, point.lon));
    if (inMask(cur.grid, c.i, c.j)) { selectCell(c.i, c.j); return; }
    if (yearsView()) { clearPixel(); renderYears(); writeHash(); } else clearSelection();
    status(noData(cur.grid, c.i, c.j) ? gapText(cur) : 'The ' + SENSORS[cur.key].name + ' record has no pixel at the spot that was selected. Click another square.');
  }
  // the spot a link carries: the pixel's center as ever, or the spot itself where the two lie in different places of the change map
  function linkPoint() {
    var t = yearsView() ? CHANGE[S.marsh] : null; if (!S.point || !S.place || !t) return S.point || (yearsView() ? S.place : null);
    return placeAt(t, S.place.lon, S.place.lat) === placeAt(t, S.point.lon, S.point.lat) ? S.point : S.place;
  }
  function selectCell(i, j) {
    var sd = cur, g = sd.grid, req = ++S.req, c = cellCentre(g, i, j), ad = cellAddress(g, i, j);
    if (!g.cube) {                                   // the pass table of the marsh could not be read: the click reads the map layer, and asks for the table again when some seconds have passed
      if (sd.noPasses && Date.now() - sd.noPasses > 8000) { delete sensorData[sd.marsh + '|' + sd.key]; setSensor(sd.key, { lat: c[1], lon: c[0] }); return; }
      S.cell = { i: i, j: j }; S.point = { lat: c[1], lon: c[0] }; S.info = cellInfo(sd, i, j); S.series = null; view = null;
      drawSelection(); writeHash(); $('result').hidden = true; $('prompt').hidden = false; renderYears(); var nf = S.info, lvl = nf.start !== null ? nf.start : nf.weak;
      status(SENSORS[sd.key].pixel + ' ' + SENSORS[sd.key].name + ' pixel at ' + S.point.lat.toFixed(5) + ', ' + S.point.lon.toFixed(5) + ': ' + (lvl !== null ? 'floods from ' + lvl.toFixed(2) + ' m NAVD88' + (sd.meta.planet.gauge ? ' (' + CLASS_WORD[nf.kind] + ')' : '')
        : nf.kind === KIND.UNKNOWN ? 'no flooding level' : whyText(nf.kind, nf.upto === null ? 0 : nf.upto)) + '. Its plot could not be loaded: the data server did not send the passes. Click again in a few seconds.');
      return;
    }
    S.cell = { i: i, j: j }; S.point = { lat: c[1], lon: c[0] }; S.info = cellInfo(sd, i, j);
    drawSelection(); writeHash();
    $('prompt').hidden = true; $('result').style.opacity = '0.45';        // keep the previous plot in place while the new pixel loads
    status('Loading the history of this pixel...', 'busy');
    var stacks = g.dedupe === 'landsat_stacks', adS = stacks && inMask(g, i, j + 1) ? cellAddress(g, i, j + 1) : null;
    renderYears();                                   // the change through the years has a plot of its own above the satellite's
    Promise.all([loadBlock(g, ad.block), adS ? loadBlock(g, adS.block) : Promise.resolve(null), g.ll ? gaugeAt(sd, ad.row, ad.col) : Promise.resolve(null)]).then(function (hh) {
      if (req !== S.req) return;
      var hdr = hh[0], se = stacks ? pixelSeriesStacks(sd, { hdr: hdr, row: ad.row, col: ad.col, tile: ad.tile }, adS ? { hdr: hh[1], row: adS.row, col: adS.col, tile: adS.tile } : null)
        : pixelSeries(sd, hdr, ad.row, ad.col);
      $('result').style.opacity = '';
      if (!se || !se.pts.length) { S.series = null; view = null; $('result').hidden = true; status(noData(g, i, j) ? gapText(sd) : 'This square has no ' + passWord().replace(/es$/, '') + ' in the record. Try a neighbor.'); return; }
      if (g.ll) {                                    // PlanetScope: the tide delay the fit used for this pixel and its lidar ground height come with its block
        var pi = hdr.lookup[ad.row * 4096 + ad.col];
        if (pi !== undefined && hdr.lag_min && !hh[2]) S.info.lag = hdr.lag_min[pi];
        if (pi !== undefined && hdr.elev_cm && hdr.elev_cm[pi] !== null) S.info.elev = hdr.elev_cm[pi] / 100;
        se.gauge = hh[2];                            // the marsh gauge: the water level at the pixel on every pass, what the pass reads off there, and whether it counts there
        if (hh[2]) se.pts.forEach(function (p) { var at = p.wk >= 0; p.hg = at ? hh[2].x[p.wk] : null; p.off = at ? hh[2].o[p.wk] : 0; p.here = at && hh[2].use[p.wk] === 1; });
      }
      se.address = ad; S.series = se; status(''); $('result').hidden = false; renderAll();
    }).catch(function (e) {
      if (req !== S.req) return;
      S.series = null; view = null; $('result').style.opacity = ''; $('result').hidden = true;
      if (sd.grid.ll) gone(sd.marsh, e).then(function (t) { if (t && active && req === S.req) status(t, 'err'); });
      status(e.message === 'OLD COPY' ? 'The main MassMarsh server is not answering, and the backup server holds an older copy of the ' + SENSORS[sd.key].name + ' record. Try again in a while.'
        : 'Could not load this pixel (' + e.message + '). The MassMarsh data servers may be out of reach; try again in a moment.', 'err');
    });
  }

  // ---------- what is plotted ----------
  function lagMinutes() {
    if (gaugeOn() && S.info && S.info.lag !== null && S.info.lag !== undefined) return S.info.lag;       // the marsh gauge has its own delay, whatever was tried with the tide tables
    if (S.lag !== 'auto') return S.lag;
    if (S.info && S.info.lag !== null && S.info.lag !== undefined) return S.info.lag;       // the pixel's own estimate; the radar's can be negative (level after the pass)
    var d = S.marsh !== GREAT ? 0 : SENSORS[S.sensor].defaultLag; return d !== undefined ? d : DEFAULT_LAG;      // the marsh-wide 30 minutes are the Great Marsh's
  }
  function lagText(lag) { return lag > 0 ? lag + ' min before the pass' : lag < 0 ? (-lag) + ' min after the pass' : 'at the pass'; }
  function passWord() { return SENSORS[S.sensor].passWord || 'clear passes'; }
  function isRadar() { return !!SENSORS[S.sensor].radar; }
  function isPlanet() { return !!SENSORS[S.sensor].planet; }
  // PlanetScope without a pixel-series cube: a map layer only (known from the tables of the marsh once they are loaded, from the index before)
  function noPlot() { if (!isPlanet()) return false; return cur && cur.key === S.sensor && cur.marsh === S.marsh ? !cur.grid.cube : !(PLANET && PLANET.marshes && PLANET.marshes[S.marsh] && PLANET.marshes[S.marsh].cube); }
  // "take the usual seasonal value out" is not offered for TMII, and not for PlanetScope: its fit gives each season a dry value of its own
  function noSeason(idx) { return !!idx.noSeason || isPlanet(); }
  // PlanetScope: the two seasons of its fit (the seasons of the MassMarsh Satellite Update app: growing June to September, dormant October to April; May is in neither)
  var PLANET_SEASONS = [{ key: 'dormant', label: 'Dormant season (Oct-Apr)', fit: 'Fit, dormant season', color: OI.blue, shape: 'circle', color2: OI.sky, shape2: 'triangle' },
    { key: 'growing', label: 'Growing season (Jun-Sep)', fit: 'Fit, growing season', color: OI.vermillion, shape: 'rect', color2: OI.orange, shape2: 'rectRot' },
    { key: 'other', label: 'May', fit: 'Fit, May', color: OI.green, shape: 'rectRounded', color2: OI.green, shape2: 'rectRounded' }];      // May is in neither season; with a dry value per month it is a group of its own
  // the rule of the fit comes with the pass table of the marsh on screen (its candidate levels, thresholds, seasons and groups): every marsh has a build of its own
  function planetRule() { return cur && cur.key === 'planetscope' && cur.meta && cur.meta.fit ? cur.meta.fit : null; }
  function planetSeason(month) { var F = planetRule(); return !F ? null : F.growing_months.indexOf(month + 1) >= 0 ? 'growing' : F.dormant_months.indexOf(month + 1) >= 0 ? 'dormant' : null; }
  // The groups of the fit: a pass belongs to one (its own dry NDWI) or to none. The pass table of the marsh lists them (season x sensor kind: the 8-band SuperDoves
  // and the older 4-band Doves read NDWI on different bands) and says which group a pass is in; without that list the two seasons are the groups.
  function planetGroups() {
    var F = planetRule();
    if (F && F.groups && F.groups.length) return F.groups.map(function (g, i) {
      var se = PLANET_SEASONS[g.season === 'dormant' ? 0 : g.season === 'growing' ? 1 : 2], old = g.kind !== '8', kind = g.kind === '8' ? '8-band' : g.kind === '4' ? '4-band' : g.kind;
      return { i: i, key: g.key, season: g.season, kind: String(g.kind), month: g.month || null, label: g.label, wide: se.label + ', ' + kind, short: g.season + ', ' + kind, fit: 'Fit, ' + g.season + ' season, ' + kind,
        color: old ? se.color2 : se.color, shape: old ? se.shape2 : se.shape };
    });
    return PLANET_SEASONS.map(function (se, i) { return { i: i, key: se.key, season: se.key, label: se.label, short: se.key, fit: se.fit, color: se.color, shape: se.shape }; });
  }
  function planetGroupOf(p) {                        // index of the pass's group; below 0 when the fit leaves the pass out (-2: a storm tide)
    var F = planetRule();
    if (F && F.groups && F.groups.length) return typeof p.grp === 'number' ? p.grp : -1;
    var se = planetSeason(p.month); return se === 'dormant' ? 0 : se === 'growing' ? 1 : -1;
  }
  // low water for the whole 2.5 hours before the pass: every stored delay below the low-water line
  function lowBefore(p) {
    var Lg = cur.meta.lags_min || [0], before = function (a) { return a.filter(function (v, i) { return !(Lg[i] < 0); }); };      // delays after the pass do not count
    var lo = before(p.lo), arr = S.level === 'obs' && lo.every(function (v) { return v !== null; }) ? lo : before(p.lp);
    return arr.length > 0 && arr.every(function (v) { return v !== null && v / 1000 < LOW_WATER; });
  }
  // level felt by the pixel: the level `lag` minutes before the pass, read between the stored delays
  function levelAt(p, lag, kind) {
    var arr = kind === 'obs' ? p.lo : p.lp, Lg = cur.meta.lags_min;
    if (!Lg || arr.length < 2) return arr[0] === null ? null : arr[0] / 1000;
    var x = Math.min(Math.max(lag, Lg[0]), Lg[Lg.length - 1]), k = 0;
    while (k < Lg.length - 2 && Lg[k + 1] < x) k++;
    if (arr[k] === null || arr[k + 1] === null) return null;
    return (arr[k] + (arr[k + 1] - arr[k]) * (x - Lg[k]) / (Lg[k + 1] - Lg[k])) / 1000;
  }
  // PlanetScope, in the marshes that have one: the marsh gauge, i.e. the water level at the pixel itself as the marsh around it reports it (S.gauge; the water level the map layer was made with)
  function hasGauge() { return isPlanet() && !!(cur && cur.key === 'planetscope' && cur.meta.fit && cur.meta.fit.gauge); }
  function gaugeOn() { return S.gauge && hasGauge(); }
  function levelOf(p) { return gaugeOn() ? (p.hg === undefined ? null : p.hg) : levelAt(p, lagMinutes(), S.level); }
  // a pass counts when it passed the marsh-wide check and, with the marsh gauge, read like a clear look at this spot too
  function counts(p) { return p.ok && (!gaugeOn() || p.here); }
  function cutOff() {
    var idx = INDEXES[S.index]; if (S.cut !== null) return S.cut;
    var adjusted = view ? view.adjusted : (S.deseason && !noSeason(idx));       // the adjusted cut-off only when the values really were adjusted
    return adjusted ? idx.cutAdj : idx.cut;
  }
  // solve a small linear system (Gauss with pivoting); null when it is singular
  function solve(A, b) {
    var n = b.length, i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[piv][i])) piv = j;
      if (Math.abs(A[piv][i]) < 1e-12) return null;
      var t = A[i]; A[i] = A[piv]; A[piv] = t; var tb = b[i]; b[i] = b[piv]; b[piv] = tb;
      for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; for (k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = b[i]; for (j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }
  function yearWave(ms) { var d = new Date(ms), a = (ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / (365.25 * DAY_MS) * 2 * Math.PI; return [1, Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)]; }
  // Everything the charts, the table and the fits use, for the current settings: level felt (x), index (y, with the pixel's
  // usual value for the time of year taken out when asked), month filter, and the flooding-point fits.
  function buildView() {
    var idx = INDEXES[S.index], band = bandOf(idx), all = [], note = '';
    S.series.pts.forEach(function (p) { var x = levelOf(p), y = p.v[band]; if (x !== null && x !== undefined && y !== undefined) all.push({ p: p, x: x, y: y }); });
    var adjusted = false, PF = isPlanet() ? planetRule() : null;
    // PlanetScope, where the rule of the marsh says so: the departure of never-flooded ground in a pass is taken out of every reading of that pass, as the fit of the map did
    if (PF && PF.pass_correction) { all.forEach(function (q) { if (q.p.corr) q.y = q.y - q.p.corr; }); note = 'The whole-pass shift that never-flooded ground shows in a pass is taken out of its readings.'; }
    if (gaugeOn()) all.forEach(function (q) { q.y = q.y - q.p.off; });      // what the whole pass reads off around this spot (haze, sun), as the marsh gauge found it
    if (S.deseason && idx.radar) {
      // radar: the pixel's usual dry brightness for each orbit, i.e. the median of its passes that had low water for the whole
      // 2.5 hours before them (the rule of the method comparison). An orbit with fewer than 8 such passes is left out.
      var byOrbit = {}, med = {};
      all.forEach(function (q) { if (lowBefore(q.p)) (byOrbit[q.p.orbit] = byOrbit[q.p.orbit] || []).push(q.y); });
      Object.keys(byOrbit).forEach(function (o) { var v = byOrbit[o].sort(function (a, b) { return a - b; }), n = v.length; if (n >= 8) med[o] = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; });
      var kept = all.filter(function (q) { return med[q.p.orbit] !== undefined; });
      if (kept.length) {
        kept.forEach(function (q) { q.y = q.y - med[q.p.orbit]; });
        if (kept.length < all.length) note = (all.length - kept.length) + ' passes of an orbit with too few low-water passes are left out.';
        all = kept; adjusted = true;
      } else note = 'Too few low-water passes to work out this pixel\'s dry value; raw values are shown.';
    } else if (S.deseason && !noSeason(idx)) {
      // usual dry value through the year: an annual plus a half-yearly wave through this pixel's low-water passes
      var low = all.filter(function (q) { return q.x < LOW_WATER && q.p.ok; });
      if (low.length >= 20) {
        var A = [0, 1, 2, 3, 4].map(function () { return [0, 0, 0, 0, 0]; }), b = [0, 0, 0, 0, 0];
        low.forEach(function (q) { var w = yearWave(q.p.ms); for (var i = 0; i < 5; i++) { b[i] += w[i] * q.y; for (var j = 0; j < 5; j++) A[i][j] += w[i] * w[j]; } });
        var beta = solve(A, b);
        if (beta) { all.forEach(function (q) { var w = yearWave(q.p.ms), base = 0; for (var i = 0; i < 5; i++) base += beta[i] * w[i]; q.y = q.y - base; }); adjusted = true; }
      }
      if (!adjusted) note = 'Too few low-water passes to work out this pixel\'s usual value through the year; raw values are shown.';
    }
    // Passes in which ground that never floods read wrong (snow, ice, haze) are left out of the plot and of every fit.
    // They can be drawn as gray crosses on request (S.bad); they never enter a fit.
    var inMonths = all.filter(function (q) { return S.months[q.p.month]; });
    var pts = inMonths.filter(function (q) { return counts(q.p); }), left = inMonths.filter(function (q) { return !counts(q.p); });
    view = { pts: pts, left: left, total: S.series.pts.length, adjusted: adjusted, note: note, fits: [] };
    // PlanetScope: the fit of its map layer, always drawn. The four general ways need 27 passes, more than it has, so they are not offered for it.
    if (isPlanet()) {      // the map's level (of the strong or of the weak class, or null) with the settings of the map
      var asMap = S.months.indexOf(false) < 0 && S.info && (hasGauge() ? gaugeOn() : S.level === 'obs' && S.lag === 'auto');
      view.planet = planetFit(pts, asMap ? { level: S.info.start !== null && S.info.start !== undefined ? S.info.start : S.info.weak !== undefined ? S.info.weak : null, kind: S.info.kind, upto: S.info.upto } : undefined);
      if (view.planet.monthly) planetAdjust(view);
    }
    else Object.keys(FITS).forEach(function (m) { if (S.fits[m]) view.fits.push(m === 'hinge' ? asMapFit(fitOne(m, pts, idx), pts) : fitOne(m, pts, idx)); });
    // change lines: the start of the change fitted on the passes of each period alone (only while a change layer is on)
    view.periods = changeView() ? periods().map(function (P, k) { var f = fitOne('hinge', pts.filter(function (q) { return periodOf(q.p) === k; }), idx); f.period = k; return f; }) : [];
    return view;
  }
  function groups() {                                // color follows the group, never the order of what happens to be present
    var gs, sen = SENSORS[S.sensor], other = 'Other';
    if (sen.planet) {
      var PG = planetGroups(), F = planetRule();
      if (F && F.baseline === 'month') {             // a dry value per month: the points go by season and sensor kind, or the legend would run to two dozen lines
        var seenG = {}; gs = [];
        PG.forEach(function (g) {
          var key = g.season + '|' + g.kind; if (seenG[key]) return; seenG[key] = 1;
          var members = PG.filter(function (h) { return h.season === g.season && h.kind === g.kind; }).map(function (h) { return h.i; });
          gs.push({ label: g.wide, color: g.color, shape: g.shape, test: function (p) { return members.indexOf(planetGroupOf(p)) >= 0; } });
        });
      } else gs = PG.map(function (g) { return { label: g.label, color: g.color, shape: g.shape, test: function (p) { return planetGroupOf(p) === g.i; } }; });
      other = 'Not in the fit';
    }
    else if (changeView()) gs = periods().map(function (P, k) { return { label: P.label, color: P.color, shape: P.shape, test: function (p) { return periodOf(p) === k; } }; });
    else if (S.colorBy === 'sat') gs = sen.groups.map(function (g) { return { label: g.label, color: g.color, shape: g.shape, test: function (p) { return (sen.groupOf ? sen.groupOf(p) : String(p.plat)) === g.plat; } }; });
    else gs = SEASONS.map(function (s, k) { return { label: s.label, color: s.color, shape: s.shape, test: function (p) { return seasonOf(p.month) === k; } }; });
    var known = gs.slice();
    gs.push({ label: other, color: OI.grey, shape: 'star', test: function (p) { return !known.some(function (g) { return g.test(p); }); } });
    return gs;
  }
  function platLabel(p) { return SENSORS[S.sensor].platName(p.plat) + (isRadar() ? ', orbit ' + p.orbit : ''); }
  function unitWord() { return INDEXES[S.index].unit ? ' (dB)' : ''; }
  function indexWord() { return S.index + (view && view.adjusted ? (isRadar() || isPlanet() ? ' minus dry value' : ' minus usual') : ''); }
  function chartTitle() {
    return S.index + ' of this pixel' + (view && view.adjusted ? (isRadar() ? ', dry value taken out,' : isPlanet() ? ', dry value of its month taken out,' : ', season taken out,') : '') + ' against water level (' + SENSORS[S.sensor].title +
      (isRadar() && S.avg3 ? ', 3 x 3 mean' : '') + ')';
  }
  function levelWord() { var lag = lagMinutes(); if (gaugeOn()) return 'marsh gauge, ' + (lag < 0 ? -lag + ' min ahead of' : lag + ' min behind') + ' the tide station'; return (S.level === 'obs' ? 'tide tables + measured weather effect' : 'tide tables only') + ', ' + lagText(lag); }
  // a long title goes on two lines in the narrow panel chart (the expanded chart has room for one)
  function wrapTitle(t, wide) { var k = t.indexOf(' against water level'); return wide || t.length <= 64 || k < 0 ? t : [t.slice(0, k), t.slice(k + 1)]; }
  function marshName(id) { return id === GREAT ? 'Great Marsh' : 'Marsh ' + id; }
  function marshWord() { var M = marshOf[S.marsh]; return S.marsh === GREAT ? 'Great Marsh, MA' : 'marsh ' + S.marsh + (M ? ', ' + M.region : '') + ', MA'; }
  function stationOf(id) { var M = marshOf[id]; return M && MARSH.stations ? MARSH.stations[M.station] : null; }
  function captionText() {
    return SENSORS[S.sensor].pixel + ' ' + SENSORS[S.sensor].name + ' pixel at ' + S.point.lat.toFixed(5) + ', ' + S.point.lon.toFixed(5) + ' (' + marshWord() + ') | water level: ' + levelWord() +
      ' | ' + view.pts.length + ' ' + passWord();
  }

  // ---------- flooding point: four ways of marking where the index turns (one pixel) ----------
  // best least-squares fit y = L + K * shape(x, g) over a list of candidate shapes g, K > 0
  function shapeFit(xs, ys, cands, shape) {
    var n = xs.length, Sy = 0, Syy = 0, i; for (i = 0; i < n; i++) { Sy += ys[i]; Syy += ys[i] * ys[i]; }
    var best = null;
    cands.forEach(function (g) {
      var Ss = 0, Sss = 0, Sys = 0;
      for (var k = 0; k < n; k++) { var s = shape(xs[k], g); Ss += s; Sss += s * s; Sys += ys[k] * s; }
      var den = n * Sss - Ss * Ss; if (den <= 1e-9 * Math.max(n * Sss, 1e-12)) return;
      var K = (n * Sys - Ss * Sy) / den; if (!(K > 0)) return;
      var Lv = (Sy - K * Ss) / n, sse = Syy - Lv * Sy - K * Sys;
      if (!best || sse < best.sse) best = { g: g, L: Lv, K: K, sse: sse };
    });
    if (best) { var sst = Syy - Sy * Sy / n; best.r2 = 1 - best.sse / Math.max(sst, 1e-12); best.rmse = Math.sqrt(Math.max(best.sse, 0) / Math.max(n - 2, 1)); }
    return best;
  }
  function fitOne(method, pts, idx) {
    var F = FITS[method], out = { method: method, label: F.label, ok: false, level: null, value: null, why: '', curve: null };
    if (pts.length < 27) { out.why = 'fewer than 27 ' + passWord(); return out; }
    var noTurn = 'the ' + (idx.radar ? 'brightness' : 'index') + ' does not ' + (idx.up ? 'rise' : 'fall') + ' with water level';
    var sgn = idx.up ? 1 : -1, xs = pts.map(function (q) { return q.x; }), ys = pts.map(function (q) { return sgn * q.y; });
    var lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs), grid = [], i;
    for (i = 0; i <= 60; i++) grid.push(lo + (hi - lo) * i / 60);
    function above(c) { var n = 0; for (var k = 0; k < xs.length; k++) if (xs[k] > c) n++; return n; }
    function edge(c) { return c <= grid[0] + 1e-9 || c >= grid[60] - 1e-9; }
    if (method === 'logit') {                         // wet / dry at the cut-off, logistic regression on level, level at an even chance
      var cut = cutOff(); out.cut = cut;
      var w = ys.map(function (y) { return y > sgn * cut ? 1 : 0; }), n1 = w.reduce(function (a, b) { return a + b; }, 0), n0 = w.length - n1;
      if (n1 < 3 || n0 < 3) { out.why = n1 < 3 ? 'fewer than 3 passes on the flooded side of the cut-off' : 'fewer than 3 passes on the dry side of the cut-off'; return out; }
      var xm = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, a = 0, b = 0;
      for (var it = 0; it < 60; it++) {
        var g0 = 0, g1 = 0, H00 = 0, H01 = 0, H11 = 0;
        for (i = 0; i < xs.length; i++) { var x = xs[i] - xm, p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, a + b * x)))), W = Math.max(p * (1 - p), 1e-9), r = w[i] - p; g0 += r; g1 += r * x; H00 += W; H01 += W * x; H11 += W * x * x; }
        var det = Math.max(H00 * H11 - H01 * H01, 1e-12), da = Math.max(-5, Math.min(5, (H11 * g0 - H01 * g1) / det)), db = Math.max(-20, Math.min(20, (-H01 * g0 + H00 * g1) / det));
        a += da; b += db; if (Math.max(Math.abs(da), Math.abs(db)) < 1e-6) break;
      }
      var wetMin = Infinity, dryMax = -Infinity; for (i = 0; i < xs.length; i++) { if (w[i]) wetMin = Math.min(wetMin, xs[i]); else dryMax = Math.max(dryMax, xs[i]); }
      var Z = wetMin > dryMax ? (wetMin + dryMax) / 2 : (b > 0 ? -a / b + xm : NaN);        // cleanly separated: half way between the two groups
      if (!isFinite(Z) || Z < lo || Z > hi) { out.why = 'flooded passes do not sit at higher water than dry ones'; return out; }
      var rw = 0, rl = 0; for (i = 0; i < xs.length; i++) { if (w[i] && xs[i] >= Z) rw++; if (!w[i] && xs[i] < Z) rl++; }
      out.level = Z; out.value = cut; out.detail = n1 + ' passes on the flooded side of the cut-off, ' + n0 + ' on the dry side';
      if (0.5 * rw / n1 + 0.5 * rl / n0 < 0.6) { out.why = 'flooded and dry passes overlap too much in water level'; return out; }
      out.ok = true; out.curve = [{ x: lo, y: cut }, { x: hi, y: cut }]; return out;
    }
    var f, c, minAbove;
    if (method === 'hinge') {                         // flat, then rising: the break is where the rise starts
      f = shapeFit(xs, ys, grid, function (x, g) { return Math.max(0, x - g); }); if (!f) { out.why = noTurn; return out; }
      c = f.g; out.level = c; out.value = sgn * f.L; f.total = f.K * (hi - c); minAbove = 6;
      out.curve = [{ x: lo, y: sgn * f.L }, { x: c, y: sgn * f.L }, { x: hi, y: sgn * (f.L + f.total) }];
    } else if (method === 'sigmoid') {                // S-curve: the middle of the rise
      var cands = []; grid.forEach(function (g) { [3, 5, 8, 12, 20, 40].forEach(function (s) { cands.push([g, s]); }); });
      f = shapeFit(xs, ys, cands, function (x, g) { return 1 / (1 + Math.exp(-Math.max(-40, Math.min(40, g[1] * (x - g[0]))))); }); if (!f) { out.why = noTurn; return out; }
      c = f.g[0]; out.level = c; out.value = sgn * (f.L + f.K / 2); f.total = f.K; minAbove = 4; out.curve = [];
      for (i = 0; i <= 60; i++) { var gx = grid[i]; out.curve.push({ x: gx, y: sgn * (f.L + f.K / (1 + Math.exp(-Math.max(-40, Math.min(40, f.g[1] * (gx - c)))))) }); }
    } else {                                          // one jump in the mean
      f = shapeFit(xs, ys, grid, function (x, g) { return x >= g ? 1 : 0; }); if (!f) { out.why = noTurn; return out; }
      c = f.g; out.level = c; out.value = sgn * (f.L + f.K / 2); f.total = f.K; minAbove = 4;
      out.curve = [{ x: lo, y: sgn * f.L }, { x: c, y: sgn * f.L }, { x: c, y: sgn * (f.L + f.K) }, { x: hi, y: sgn * (f.L + f.K) }];
    }
    var nab = above(c), rise = idx.rise; out.nab = nab; out.need = minAbove;
    out.detail = nab + ' passes above it, fit explains ' + Math.round(100 * Math.max(0, f.r2)) + ' % of the scatter';
    if (edge(c)) out.why = 'no turn inside the water levels sampled';
    else if (nab < minAbove) out.why = 'only ' + nab + (nab === 1 ? ' pass' : ' passes') + ' above it';
    else if (f.total < rise) out.why = 'the change (' + f.total.toFixed(2) + ') is too small to tell from scatter';
    else if (method === 'step' ? f.K < 3 * f.rmse : f.r2 < 0.25) out.why = 'the scatter is too large for a clear turn';
    else out.ok = true;
    // tentative (the period lines of the change view; William, 2026-12-10: "i can visually see a 2015 to 2020 trend in the plots but you werent able to find
    // them"): a break the rule turns down for too few passes above it or a little too much scatter, when it still has 3 passes above it and meets the
    // looser rule of the weak class (rise 0.15 MNDWI, R2 0.15). Drawn dashed and called tentative; never a level of the map.
    if (!out.ok && method === 'hinge' && !edge(c) && nab >= 3 && f.total >= 0.6 * rise && f.r2 >= 0.15) out.tentative = true;
    return out;
  }

  // "Start of the change" for a pixel of the weak class: the rule that gave the map its level. With the settings of the map the line starts at the level of the map: the analysis has a few passes more than the
  // page (6 to 18 of some 350 for Landsat, 4 for Sentinel-2), and on a small rise they can move the start by some centimeters. With other settings it is worked out on the points shown.
  function asMapFit(f, pts) {
    var I = S.info; if (!I || I.weak === null || I.weak === undefined || S.index !== 'MNDWI' || view.adjusted || pts.length < 27) return f;
    var same = S.level === 'obs' && S.lag === 'auto' && S.months.indexOf(false) < 0; if (!same && f.ok) return f;
    if (I.upturn) {
      var u = upturnFit(pts, same ? I.weak : null); if (!u) return f;
      f.level = u.level; f.value = u.dry; f.nab = u.nab; f.curve = u.curve;
      f.detail = u.up + ' of the ' + u.nab + ' passes with water above it read wetter than the dry value of their month; the line rises by ' + u.rise.toFixed(2) + ' up to the highest water';
    } else if (same) {
      var xs = pts.map(function (q) { return q.x; }), lo = Math.min.apply(null, xs), hi = Math.max.apply(null, xs), h = shapeFit(xs, pts.map(function (q) { return q.y; }), [I.weak], function (x, g) { return Math.max(0, x - g); }); if (!h) return f;
      f.level = I.weak; f.value = h.L; f.nab = xs.filter(function (x) { return x > I.weak; }).length; f.curve = [{ x: lo, y: h.L }, { x: I.weak, y: h.L }, { x: hi, y: h.L + h.K * (hi - I.weak) }];
      f.detail = f.nab + ' passes above it, fit explains ' + Math.round(100 * Math.max(0, h.r2)) + ' % of the scatter; it passes only the looser rule';
    } else return f;      // the looser rule with other settings: fitOne has said what it makes of it
    f.ok = f.weak = true; f.label = 'Start of the change (weak)'; return f;
  }
  // The upturn rule on a Sentinel-2 or Landsat pixel (TidePixelExplorer/ma_marshes/ma_steady.py): the rule of planetSteady with a dry value for each month (Landsat 5 apart from 7, 8 and 9). Its water levels are
  // heights in the Great Marsh; elsewhere the height above mean high water counts, scaled where the tide is smaller. level: the level the rise starts from, or null to look for it.
  function upturnFit(pts, level) {
    var T = WEAK[cur.key] && WEAK[cur.key].upturn; if (!T || cur.mhw === null || cur.msl === null) return null;
    var f = Math.min(1, (cur.mhw - cur.msl) / T.reach_ref_m), up = function (h) { return (h - cur.mhw) / f + T.mhw_ref_m; }, down = function (x) { return (x - T.mhw_ref_m) * f + cur.mhw; }, keys = [], xs = [], ys = [], ss = [], hi = -Infinity, grid = [], i;
    pts.forEach(function (q) { var k = q.p.month + (cur.key === 'landsat' && String(q.p.plat) === '5' ? '|5' : '|'), g = keys.indexOf(k); if (g < 0) g = keys.push(k) - 1; xs.push(up(q.x)); ys.push(q.y); ss.push(g); if (up(q.x) > hi) hi = up(q.x); });
    if (level !== null) { grid = [Math.max(T.from_m, up(level))]; T = Object.assign({}, T, { evidence: 0, shares: [0], above: 1 }); } else for (i = 0; T.from_m + i * T.step_m < hi; i++) grid.push(T.from_m + i * T.step_m);
    var r = grid.length ? planetSteady(xs, ys, ss, keys.length, { steady: T, grid_m: grid }) : null; if (!r || r.few) return null;
    var low = ys.filter(function (y, k) { return xs[k] < T.low_m; }).sort(function (a, b) { return a - b; }), dry = low.length % 2 ? low[low.length >> 1] : (low[(low.length >> 1) - 1] + low[low.length >> 1]) / 2, L = level !== null ? level : down(r.level), rise = r.rise1 * (hi - r.level);
    return { level: L, dry: dry, rise: rise, nab: r.nab, up: r.up, curve: [{ x: down(Math.min.apply(null, xs)), y: dry }, { x: L, y: dry }, { x: down(hi), y: dry + rise }] };
  }

  // PlanetScope: the fit of the map layer, for the points shown (TidePixelExplorer/planet_ndwi/planet_ndwi.py, fit). NDWI = dry value of the season
  // + rise x (water level - flooding level, where positive): one flooding level and one rise for both seasons, a dry value for each (William, 2026-12-14:
  // each season should turn up at the same tidal level, with its baseline shifted). The level is searched over the candidate levels of the analysis
  // (fit.grid_m of the marsh's pass table, the float32 numbers themselves); at each candidate the two dry values and the rise are least squares. A candidate counts with a
  // rise above zero, 3 passes above it and 3 at or below it, and 2 passes in each season. The best one is kept as the flooding level when it explains half
  // or more of the scatter the season means leave, lifts NDWI by 0.15 or more at the highest water of the usable passes, and is neither the first nor the
  // last candidate that counts. With the settings the page opens on (measured level, the pixel's own delay, all months) this is the calculation of the map layer.
  // Marshes with the marsh gauge (2026-12-22; TidePixelExplorer/planet_cube/planet_lag.py, levels): the water level of a pass is the one the marsh around the pixel reports, the pass's offset there is taken
  // out of the reading, a dry value per month and sensor kind, and the class asks for more (F.halves_m, F.above).
  function planetTop() {                             // highest water among the scenes the fit may use (usable, in one of the two seasons, in the months shown), as the plot reads the level
    var m = cur.meta, top = -Infinity, lag = lagMinutes(), GA = gaugeOn() && S.series ? S.series.gauge : null;
    Object.keys(cur.levels).forEach(function (key) {
      var L = cur.levels[key], month = new Date(EPOCH_MS + L.day * DAY_MS).getUTCMonth();
      if (L.usable !== 1 || planetGroupOf({ grp: L.group, month: month }) < 0 || !S.months[month]) return;
      var x = GA ? (L.water >= 0 && GA.use[L.water] === 1 ? GA.x[L.water] : null) : levelAt({ lp: m.pred_mm[L.k], lo: m.obs_mm[L.k] }, lag, S.level);
      if (x !== null && x > top) top = x;
    });
    return top;
  }
  // The hinge: least squares over the candidate levels, a dry value for each group of passes. null when no candidate counts. xs water level, ys reading, ss group of every pass, NG groups.
  function planetHinge(xs, ys, ss, NG, F) {
    var G = F.grid_m, n = xs.length, cnt = [], Sy = [], Syy = 0, i, g, k; for (g = 0; g < NG; g++) { cnt.push(0); Sy.push(0); }
    for (i = 0; i < n; i++) { cnt[ss[i]]++; Sy[ss[i]] += ys[i]; Syy += ys[i] * ys[i]; }
    var sse0 = Syy, used = 0; for (g = 0; g < NG; g++) if (cnt[g]) { sse0 -= Sy[g] * Sy[g] / cnt[g]; used++; }
    function cand(c) {                               // the candidate level G[c]: its rise and sums, or null when it does not count
      var Sr = cnt.map(function () { return 0; }), Srr = 0, Syr = 0, nab = 0, j;
      for (var q = 0; q < n; q++) { var r = xs[q] - G[c]; if (r > 0) { nab++; Sr[ss[q]] += r; Srr += r * r; Syr += ys[q] * r; } }
      var den = Srr, num = Syr; for (j = 0; j < NG; j++) if (cnt[j]) { den -= Sr[j] * Sr[j] / cnt[j]; num -= Sy[j] * Sr[j] / cnt[j]; }
      if (!(den > 1e-6)) return null;
      var sl = num / den; if (!(sl > 0) || nab < F.min_above || n - nab < F.min_below) return null;
      return { k: c, sse: sse0 - sl * num, sl: sl, Sr: Sr, nab: nab };
    }
    var best = null, first = null, last = null;
    for (k = 0; k < G.length; k++) { var c = cand(k); if (!c) continue; if (!first) first = c; last = c; if (!best || c.sse < best.sse) best = c; }
    return best ? { best: best, first: first, last: last, cand: cand, sse0: sse0, used: used, n: n, cnt: cnt, Sy: Sy } : null;
  }
  // The level again from one half of the passes: does it repeat? null when that half has no turn inside its water levels.
  function planetHalf(pts, f, NG, F) {
    var xs = [], ys = [], ss = []; pts.forEach(function (q) { var w = planetGroupOf(q.p); if (w >= 0 && w < NG && q.p.fold === f) { xs.push(q.x); ys.push(q.y); ss.push(w); } });
    var h = xs.length ? planetHinge(xs, ys, ss, NG, F) : null; return h && h.best.k !== h.first.k && h.best.k !== h.last.k ? F.grid_m[h.best.k] : null;
  }
  // The steady rise (planet_cube/steady_rise.py), asked where the rule of planetFit gives no level: grass that stands above the water rises too little for that rule, and a few odd
  // days blur the turn. Dry value of a group = its middle reading at low water; a level counts only when nearly every pass with water above it reads wetter than dry; of those, the
  // one whose straight rise explains most, a reading counting T.clip scatters at most. want: the level of the map, which wins a tie (see planetFit). null when there is none.
  function planetSteady(xs, ys, ss, NG, F, want) {
    var T = F.steady, n = xs.length, low = [], dep = [], hs = [], zs = [], i, g;
    var middle = function (a) { var b = a.slice().sort(function (p, q) { return p - q; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
    for (g = 0; g < NG; g++) low.push([]);
    for (i = 0; i < n; i++) if (xs[i] < T.low_m) low[ss[i]].push(ys[i]);
    var dry = low.map(function (a) { return a.length >= T.min_low ? middle(a) : null; });
    for (i = 0; i < n; i++) if (xs[i] < T.low_m && dry[ss[i]] !== null) dep.push(Math.abs(ys[i] - dry[ss[i]]));
    if (!dep.length) return null;
    var sc = Math.max(1.4826 * middle(dep), T.floor);
    for (i = 0; i < n; i++) if (xs[i] > T.from_m && dry[ss[i]] !== null) { hs.push(xs[i]); zs.push((ys[i] - dry[ss[i]]) / sc); }
    var cand = F.grid_m.filter(function (L) { return L >= T.from_m - 1e-6; }).map(function (L) {
      var num = 0, den = 0, nab = 0, up = 0;
      for (var q = 0; q < hs.length; q++) { var r = hs[q] - L; if (r > 0) { num += r * Math.max(-T.clip, Math.min(T.clip, zs[q])); den += r * r; } if (r > T.tol_m) { nab++; if (zs[q] > T.up) up++; } }
      return { level: L, sl: den > 1e-12 ? num / den : 0, gain: num > 0 && den > 1e-12 ? num * num / den : 0, nab: nab, up: up };
    });
    var pick = function (share) {
      var b = null, counts = function (c) { return c.nab >= T.above && c.up >= share * c.nab - 1e-9; }; cand.forEach(function (c) { if (counts(c) && c.gain > (b ? b.gain : 0)) b = c; });
      if (b && want !== undefined && want !== null) cand.forEach(function (c) { if (Math.abs(c.level - want) < 1e-4 && counts(c) && b.gain - c.gain <= 1e-4 * b.gain) b = c; });
      return b && b.gain >= T.evidence * (1 - 1e-6) ? b : null;
    };
    var b = null; T.shares.forEach(function (share) { if (!b) b = pick(share); });
    if (b) return { level: b.level, rise1: b.sl * sc, dry: dry, scatter: sc, nab: b.nab, up: b.up, few: false };
    // no level, but the passes with the highest water read wetter than dry: the pixel floods only under the highest tides, from about the water of the last of them
    var o = hs.map(function (h, q) { return q; }).sort(function (p, q) { return hs[q] - hs[p] || p - q; }).slice(0, T.look); if (o.length < T.look || !(middle(o.map(function (q) { return zs[q]; })) > T.look_up)) return null;
    var last = hs[o[o.length - 1]], L0 = cand[0].level; cand.forEach(function (c) { if (c.level <= last + 1e-6) L0 = c.level; });
    return { level: L0, rise1: null, dry: dry, scatter: sc, nab: T.look, up: null, few: true };
  }
  // map: what the map says of the pixel ({level, kind}) when the settings are those of the map, else undefined
  function planetFit(pts, map) {
    var F = planetRule(), G = F.grid_m, GR = planetGroups(), NG = GR.length, zeros = function () { return GR.map(function () { return 0; }); };
    var out = { ok: false, level: null, rise1: null, dry: GR.map(function () { return null; }), groups: GR, cnt: zeros(), r2: null, rise: null, nab: null, n: 0, why: '', detail: '', curves: [], cls: 0 };
    var xs = [], ys = [], ss = [], cnt = out.cnt, Sy = zeros();
    pts.forEach(function (q) { var w = planetGroupOf(q.p); if (w < 0 || w >= NG) return; xs.push(q.x); ys.push(q.y); ss.push(w); cnt[w]++; Sy[w] += q.y; });
    var n = xs.length, nd = 0, ng = 0; out.n = n; GR.forEach(function (gr, i) { if (gr.season === 'dormant') nd += cnt[i]; else if (gr.season === 'growing') ng += cnt[i]; });      // passes of each season, whatever the sensor (May is in neither)
    out.monthly = F.baseline === 'month'; out.base = GR.map(function (gr, i) { return cnt[i] ? Sy[i] / cnt[i] : null; });      // until a turn is found the dry value of a group is its mean
    out.lo = n ? Math.min.apply(null, xs) : null; out.hi = n ? Math.max.apply(null, xs) : null;
    if (F.min_per_season && (nd < F.min_per_season || ng < F.min_per_season)) { out.why = 'fewer than ' + F.min_per_season + ' usable passes of the ' + (nd < F.min_per_season ? 'dormant' : 'growing') + ' season'; return out; }
    var H = n ? planetHinge(xs, ys, ss, NG, F) : null; if (!H) { out.why = 'no break with a rise above it and ' + F.min_above + ' passes on each side'; return out; }
    // The map layer was worked out in single precision, where two candidate levels that fit equally well can change places: on about 1 pixel in 1,200 that has
    // a level, nearly always neighbors 2 cm apart (measured 2026-12-15 on every pixel: their sums of squares differ by under 2e-6). With the settings of the
    // map (map.level is then the level of the map, or null where the map has none; map is undefined with other settings) a tie to within 1e-5 goes the way of the map,
    // so that plot and map say the same: the candidate of the map is taken; and where the map has no level, a tie with the first or last candidate that counts
    // is a turn at the end of the range, as it was for the map (11 pixels of 6.5 million).
    var best = H.best, tieEnd = false, mapLevel = map ? (map.level !== null ? map.level : map.kind === KIND.HIGHEST ? map.upto : null) : undefined;
    if (mapLevel !== undefined && mapLevel !== null) {
      var km = Math.round((mapLevel - G[0]) / PLANET.step_m), cm = km >= 0 && km < G.length && km !== best.k ? H.cand(km) : null;
      if (cm && cm.sse - best.sse <= 1e-5) best = cm;
    } else if (mapLevel === null && best.k !== H.first.k && best.k !== H.last.k) tieEnd = H.first.sse - best.sse <= 1e-5 || H.last.sse - best.sse <= 1e-5;
    var L = G[best.k], top = planetTop(), lo = out.lo, hi = out.hi, pct = function (v) { return Math.round(100 * Math.max(0, v)); };
    out.level = L; out.rise1 = best.sl; out.dry = GR.map(function (gr, i) { return cnt[i] ? (Sy[i] - best.sl * best.Sr[i]) / cnt[i] : null; });
    out.r2 = 1 - best.sse / Math.max(H.sse0, 1e-9); out.rise = best.sl * Math.max(0, top - L); out.nab = best.nab; out.top = top; out.base = out.dry.slice();
    // how many times its uncertainty the rise is: root of (scatter explained / scatter left x degrees of freedom); a dry value per group that has passes, the rise and the level are fitted
    out.t = Math.sqrt(Math.max(0, (H.sse0 - best.sse) / Math.max(best.sse, 1e-12) * Math.max(n - H.used - 2, 1)));
    var W = F.weak || null, scat = out.monthly ? 'the scatter the dry values leave' : 'the scatter within the seasons', turned = best.k !== H.first.k && best.k !== H.last.k && !tieEnd, sure = out.r2 >= F.r2_min, clear = !!W && out.t >= W.t_min && out.rise >= W.rise_min;
    out.detail = best.nab + ' passes above it, fit explains ' + pct(out.r2) + ' % of ' + scat + ', rise of ' + out.rise.toFixed(2) + ' at the highest water';
    if (F.gauge) { out.half = [planetHalf(pts, 0, NG, F), planetHalf(pts, 1, NG, F)]; out.repeats = out.half[0] !== null && out.half[1] !== null && Math.abs(out.half[0] - out.half[1]) <= F.halves_m; }
    if (!turned) out.why = !F.gauge || !clear ? 'no turn inside the water levels sampled' : L >= 0 ? 'only ' + best.nab + ' passes above its best level of ' + L.toFixed(2) + ' m, ' + F.above[0] + ' are needed: it floods only under the highest tides'
      : 'its best break is at the lowest water seen: it is under water at nearly every tide';
    else if (out.rise < F.rise_min) out.why = 'the rise at the highest water (' + out.rise.toFixed(2) + ') is too small to tell from scatter; ' + F.rise_min + ' is needed';
    else if (F.gauge) {                              // the classes of the marsh gauge's levels (logs_classes.py): does the fit explain half, do two halves of the passes agree, and is there water enough above the level
      out.cls = sure && out.repeats ? 3 : sure || (out.repeats && clear) ? 2 : clear ? 1 : 0;
      if (out.cls > 1 && best.nab < F.above[1]) { out.cls = 1; out.few = true; }
      if (out.cls && best.nab < F.above[0]) { out.cls = 0; out.why = 'only ' + best.nab + ' passes above its best level of ' + L.toFixed(2) + ' m, ' + F.above[0] + ' are needed: it floods only under the highest tides'; }
      else if (!out.cls) out.why = 'the scatter is too large for a clear turn: the fit explains ' + pct(out.r2) + ' % of ' + scat + ' and the rise is ' + out.t.toFixed(1) + ' times its uncertainty (' + W.t_min + ' is needed)';
      out.detail += ', ' + out.t.toFixed(0) + ' times its uncertainty; two halves of the passes: ' + out.half.map(function (h) { return h === null ? 'no level' : h.toFixed(2) + ' m'; }).join(' and ') + (out.few ? '; weak because fewer than ' + F.above[1] + ' passes are above it' : '');
      // a class at the very edge of a rule can fall to either side in single precision: with the settings of the map the word is the map's
      if (map && map.kind) { out.own = out.cls; if (CLASS_WORD[map.kind]) { if (out.cls || !F.steady || map.kind !== KIND.WEAK) { out.cls = map.kind; out.why = ''; } } else if (out.cls) { out.cls = 0; out.why = whyText(map.kind, map.upto === null ? 0 : map.upto); } }
    }
    else if (sure) out.cls = 3;
    else if (clear) { out.cls = 1; out.detail += '; the rise is ' + out.t.toFixed(0) + ' times its uncertainty (' + W.t_min + ' or more counts; ' + pct(F.r2_min) + ' % explained makes it strong)'; }      // the turn is clear though it explains less than the strong class asks
    else out.why = 'the scatter is too large for a clear turn: the fit explains ' + pct(out.r2) + ' % of ' + scat + ' (' + pct(F.r2_min) + ' % is needed)' + (W ? ' and the rise is ' + out.t.toFixed(1) + ' times its uncertainty (' + W.t_min + ' is needed for the weak class)' : '');
    // no level by that rule: the steady rise, as for the map (not for a pixel that reads wet at low water, nor where the map says that it found no level this way either)
    if (F.steady && !out.cls && !(S.info && S.info.kind === KIND.WET) && !(map && map.kind && map.kind !== KIND.WEAK && map.kind !== KIND.HIGHEST)) {
      var T = planetSteady(xs, ys, ss, NG, F, mapLevel);
      if (T) {
        L = out.level = T.level; out.rise1 = T.rise1; out.dry = T.dry; out.base = T.dry.slice(); out.nab = T.nab; out.rise = T.few ? null : T.rise1 * Math.max(0, top - L); out.steady = true; if (out.own !== undefined) out.own = T.few ? 0 : 1; out.cls = T.few || (map && map.kind === KIND.HIGHEST) ? 0 : 1;
        out.why = out.cls ? '' : T.few ? 'its ' + T.nab + ' highest passes read wetter than dry, but not steadily enough for a level: it floods only under the highest tides' : whyText(KIND.HIGHEST);
        if (!T.few) out.detail = 'a small but steady rise: ' + T.up + ' of the ' + T.nab + ' passes above it read wetter than its usual scatter, by ' + out.rise.toFixed(2) + ' at the highest water';
      } else if (map && map.kind === KIND.WEAK) { out.cls = KIND.WEAK; out.why = ''; }      // at the very edge of a rule: the word is the map's
    }
    out.ok = out.cls > 0; out.weak = out.cls === 1;
    GR.forEach(function (gr, w) { if (out.dry[w] !== null) out.curves.push({ label: gr.fit, color: gr.color, pts: [{ x: lo, y: out.dry[w] }, { x: L, y: out.dry[w] }, { x: hi, y: out.dry[w] + out.rise1 * (hi - L) }] }); });
    return out;
  }

  // A fit with a dry value per month is drawn with those values taken out: NDWI above the dry value of the pass's month and sensor kind, so that every pass
  // lies on one line (zero up to the flooding level, then the rise). A pass outside the fit takes the dry value of the group of its month and kind where the fit
  // has one, else the mean of the passes of its own month and kind at or below the level; a pass with neither is not drawn (view.dropped counts them).
  function planetAdjust(v) {
    var f = v.planet, GR = f.groups, byKey = {}, pool = {};
    GR.forEach(function (gr, i) { if (gr.month && f.base[i] !== null) byKey[(gr.month - 1) + '|' + gr.kind] = f.base[i]; });
    var keyOf = function (q) { return q.p.month + '|' + String(q.p.kind); };
    v.pts.concat(v.left).forEach(function (q) { var k = keyOf(q); if (byKey[k] !== undefined) return; if (f.level === null || q.x <= f.level) { var r = pool[k] = pool[k] || { s: 0, n: 0 }; r.s += q.y; r.n++; } });
    var take = function (q) {
      var g = planetGroupOf(q.p), k = keyOf(q), b = g >= 0 && f.base[g] !== null ? f.base[g] : byKey[k] !== undefined ? byKey[k] : pool[k] && pool[k].n >= 2 ? pool[k].s / pool[k].n : null;
      if (b === null) return false; q.raw = q.y; q.y = q.y - b; return true;
    };
    var n0 = v.pts.length + v.left.length; v.pts = v.pts.filter(take); v.left = v.left.filter(take); v.dropped = n0 - v.pts.length - v.left.length; v.adjusted = true;
    f.curves = f.ok && f.lo !== null ? [{ label: 'Fit' + (planetRule().gauge ? ' (' + CLASS_WORD[f.cls] + ')' : f.weak ? ' (weak class)' : ''), color: '#111', pts: [{ x: f.lo, y: 0 }, { x: f.level, y: 0 }, { x: f.hi, y: f.rise1 * (f.hi - f.level) }] }] : [];
  }

  // ---------- charts ----------
  if (window.Chart) {
    Chart.defaults.font.family = 'Roboto, Arial, sans-serif';
    if (window.ChartZoom) { try { Chart.register(window.ChartZoom); } catch (e) { /* already registered */ } }
  }
  // reference lines drawn under the points: mean sea level, mean high water, the ground, the flooding points, index = 0
  var refLines = { id: 'tpRef', beforeDatasetsDraw: function (chart, args, o) {
    if (!o || !o.lines) return;
    var ctx = chart.ctx, a = chart.chartArea, xs = chart.scales.x, ys = chart.scales.y, fs = o.fs || 1;
    ctx.save(); ctx.lineWidth = 1;
    (o.hlines || []).forEach(function (h) {
      var y = ys.getPixelForValue(h.value); if (!(y > a.top && y < a.bottom)) return;
      ctx.setLineDash(h.dash || []); ctx.strokeStyle = h.color || '#b5b5b5'; ctx.beginPath(); ctx.moveTo(a.left, y); ctx.lineTo(a.right, y); ctx.stroke();
      if (h.label) { ctx.setLineDash([]); ctx.fillStyle = '#555'; ctx.font = Math.round(9.5 * fs) + 'px Roboto, Arial, sans-serif'; ctx.textBaseline = 'bottom'; ctx.fillText(h.label, a.left + 3 * fs, y - 1); }
    });
    ctx.font = Math.round(10 * fs) + 'px Roboto, Arial, sans-serif'; ctx.textBaseline = 'top';
    var row = 0;
    o.lines.forEach(function (l) {
      var x = xs.getPixelForValue(l.value); if (x < a.left || x > a.right) return;
      ctx.setLineDash((l.dash || [5, 4]).map(function (d) { return d * fs; })); ctx.strokeStyle = l.color || '#777'; ctx.lineWidth = (l.width || 1) * fs;
      ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = l.ink || '#555';
      if (!l.label) return;
      var w = ctx.measureText(l.label).width, tx = x + 4 * fs; if (tx + w > a.right) tx = x - 4 * fs - w;
      ctx.fillText(l.label, tx, a.top + 2 * fs + row * 12 * fs); row++;
    });
    ctx.restore();
  } };
  function refOptions(fs) {
    var idx = INDEXES[S.index], lines = [], hl = [];
    if (cur && cur.msl !== null) lines.push({ value: cur.msl, label: 'Mean sea level' });
    if (cur && cur.mhw !== null) lines.push({ value: cur.mhw, label: 'Mean high water' });
    if (S.info && S.info.elev !== null) lines.push({ value: S.info.elev, label: fs > 1 ? 'Ground (2021 lidar)' : 'Ground', color: '#7a4a12', ink: '#7a4a12', dash: [], width: 1.5 });
    // flooding points: labeled in the expanded chart only; in the panel the table under the chart gives the numbers
    (view ? view.fits : []).forEach(function (f) { if (f.level !== null && f.ok) lines.push({ value: f.level, label: fs > 1 ? FITS[f.method].word + ' ' + f.level.toFixed(2) + ' m' : '', color: '#111', ink: '#111', dash: FITS[f.method].dash, width: 1.5 }); });
    if (view && view.planet && view.planet.ok) lines.push({ value: view.planet.level, label: fs > 1 ? 'floods from ' + view.planet.level.toFixed(2) + ' m' : '', color: '#111', ink: '#111', dash: [], width: 1.5 });
    if (idx.zero || (view && view.adjusted)) hl.push({ value: 0 });
    if (S.index === 'TMII') hl.push({ value: 0.2, dash: [4, 3], color: '#999', label: 'TMII 0.2' });
    return { lines: lines, hlines: hl, fs: fs };
  }
  function zoomOptions() {
    if (!window.ChartZoom) return undefined;
    return { pan: { enabled: true, mode: 'xy', modifierKey: 'shift' }, zoom: { wheel: { enabled: true, modifierKey: 'ctrl' }, pinch: { enabled: true },
      drag: { enabled: true, backgroundColor: 'rgba(26,115,232,0.15)', borderColor: '#1a73e8', borderWidth: 1 }, mode: 'xy' } };
  }
  function datasets(xOf, fs, radius, withFits) {
    var ds = groups().map(function (g) {
      var data = []; view.pts.forEach(function (q) { if (g.test(q.p)) data.push({ x: xOf(q), y: q.y, p: q.p, lvl: q.x }); });
      var strokes = g.shape === 'star' || g.shape === 'cross' || g.shape === 'crossRot';      // a marker made of strokes has no fill: it takes the color of its group, or it would be white on white
      return { label: g.label + ' (' + data.length + ')', data: data, backgroundColor: g.color, borderColor: strokes ? g.color : '#ffffff', pointStyle: g.shape,
        pointRadius: radius * fs, pointBorderWidth: strokes ? 1.2 : 1, pointHoverRadius: (radius + 2) * fs, pointHoverBorderColor: '#222', pointHoverBorderWidth: 1.5, pointHitRadius: 12 };
    }).filter(function (d) { return d.data.length; });
    if (S.bad && view.left.length) {
      var ld = view.left.map(function (q) { return { x: xOf(q), y: q.y, p: q.p, lvl: q.x }; });
      ds.push({ label: (isPlanet() ? 'Left out by the pass check (' : 'Left out: snow, ice or haze (') + ld.length + ')', data: ld, backgroundColor: '#777777', borderColor: '#777777', pointStyle: 'crossRot', pointRadius: (radius + 1) * fs,
        pointBorderWidth: 1.5, pointHoverRadius: (radius + 3) * fs, pointHoverBorderColor: '#222', pointHoverBorderWidth: 2, pointHitRadius: 12 });
    }
    if (withFits) view.periods.forEach(function (f) {      // one line per period, in the color of its points
      if ((!f.ok && !f.tentative) || !f.curve) return;
      var P = periods()[f.period], tent = !f.ok;
      ds.push({ type: 'line', label: P.label + (tent ? ': tentative, from ' : ': floods from ') + f.level.toFixed(2) + ' m', data: f.curve, borderColor: P.color, backgroundColor: P.color, borderWidth: (tent ? 2 : 3) * fs, borderDash: tent ? [7 * fs, 5 * fs] : [], pointRadius: 0, pointHitRadius: 0,
        pointStyle: 'line', fill: false, tension: 0, order: -2, isFit: true });
    });
    if (withFits && view.planet && view.planet.ok) view.planet.curves.forEach(function (c) {
      ds.push({ type: 'line', label: c.label, data: c.pts, borderColor: c.color, backgroundColor: c.color, borderWidth: 2.5 * fs, pointRadius: 0, pointHitRadius: 0, pointStyle: 'line', fill: false, tension: 0, order: -1, isFit: true });
    });
    if (withFits) view.fits.forEach(function (f) {
      if (!f.ok || !f.curve) return;
      ds.push({ type: 'line', label: f.label, data: f.curve, borderColor: '#111', backgroundColor: '#111', borderWidth: 2 * fs, borderDash: FITS[f.method].dash, pointRadius: 0, pointHitRadius: 0,
        pointStyle: 'line', fill: false, tension: 0, order: -1, isFit: true });
    });
    return ds;
  }
  function tooltipOptions(fs) {
    var idx = INDEXES[S.index];
    return { usePointStyle: true, titleFont: { size: 12 * fs }, bodyFont: { size: 12 * fs }, filter: function (item) { return !item.dataset.isFit; }, callbacks: {
      title: function (items) { if (!items.length) return ''; var p = items[0].raw.p, ms = p.ms + p.sod * 1000, loc = fmtLocal(ms); return fmtDateLong(p.ms) + (loc ? ', ' + loc + ' Eastern' : '') + ' (' + fmtUtc(p.sod) + ' UTC)'; },
      label: function (c) {
        var r = c.raw, out = [indexWord() + ' ' + (view.adjusted ? signed(r.y, idx.decimals) : r.y.toFixed(idx.decimals)) + (idx.unit || ''), 'Water level ' + r.lvl.toFixed(2) + ' m', platLabel(r.p)];
        if (r.p.ok && !counts(r.p) && r.p.wk >= 0) out.push('Left out here: this pass is no clear look at this spot');
        if (!r.p.ok) out.push(r.p.ref === null ? 'Left out: too little never-flooded ground was clear to check this pass' : 'Left out: never-flooded ground read ' + signed(r.p.ref / 1000, 2) + ' off its usual value');
        return out;
      }
    } };
  }
  function yTitle() {
    var idx = INDEXES[S.index];
    if (idx.radar) return view.adjusted ? '← darker   |   ' + S.index + ' minus dry value (dB)   |   brighter →' : '← ' + idx.ends[0] + '   |   ' + S.index + ' (dB)   |   ' + idx.ends[1] + ' →';
    if (isPlanet() && view.adjusted) return '← drier   |   ' + S.index + ' above its dry value   |   wetter →';
    return view.adjusted ? '← ' + (idx.up ? 'drier' : 'denser') + ' than usual   |   ' + S.index + ' minus usual   |   ' + (idx.up ? 'wetter' : 'sparser') + ' →'
      : '← ' + idx.ends[0] + '   |   ' + S.index + '   |   ' + idx.ends[1] + ' →';
  }
  function yRange() {
    var idx = INDEXES[S.index]; if (S.yMode === 'fixed' && !view.adjusted) return idx.fixed;
    var lo = Infinity, hi = -Infinity; (S.bad ? view.pts.concat(view.left) : view.pts).forEach(function (q) { if (q.y < lo) lo = q.y; if (q.y > hi) hi = q.y; });
    if (!isFinite(lo)) return null; var pad = ((hi - lo) || 0.1) * 0.06;       // the axis follows the points, not the fitted lines
    return [lo - pad, hi + pad];
  }
  function destroyChart(container) { if (container._chart) { container._chart.destroy(); container._chart = null; } }

  // index against water level
  function drawScatter(container, height, fs, isModal) {
    destroyChart(container); container.innerHTML = '';
    var wrap = el('div', 'tp-chart-wrap'); wrap.style.height = height + 'px'; var cv = el('canvas'); wrap.appendChild(cv); container.appendChild(wrap);
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', chartTitle() + '. The same points are listed in the table under the charts.');
    if (!isModal) { var ex = el('button', 'tp-chart-expand'); ex.type = 'button'; ex.title = 'Expand chart'; ex.innerHTML = ICON_EXPAND; ex.addEventListener('click', expandChart); wrap.appendChild(ex); }
    var fixed = yRange(), lag = lagMinutes();
    var xt = gaugeOn() ? 'Water level at the pixel when the satellite passed (marsh gauge, m above NAVD88)' : lag > 0 ? 'Water level ' + lag + ' min before the satellite passed (m above NAVD88)' : lag < 0 ? 'Water level ' + (-lag) + ' min after the satellite passed (m above NAVD88)' : 'Water level when the satellite passed (m above NAVD88)';
    var c = new Chart(cv, { type: 'scatter', data: { datasets: datasets(function (q) { return q.x; }, fs, 4, true) }, plugins: [refLines],
      options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: false, axis: 'xy' },
        plugins: { title: { display: true, text: wrapTitle(chartTitle(), isModal), font: { size: 12 * fs }, color: '#222' },
          legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 7 * fs, boxHeight: 7 * fs, padding: 8 * fs, font: { size: 10.5 * fs }, color: '#333' } },
          tooltip: tooltipOptions(fs), zoom: zoomOptions(), tpRef: refOptions(fs) },
        scales: { x: { type: 'linear', title: { display: true, text: xt, font: { size: 11.5 * fs }, color: '#333' }, grid: { color: '#eee' }, ticks: { font: { size: 10.5 * fs }, color: '#555' } },
          y: { min: fixed ? fixed[0] : undefined, max: fixed ? fixed[1] : undefined,
            title: { display: true, text: yTitle(), font: { size: 11.5 * fs }, color: '#333' }, grid: { color: '#eee' }, ticks: { includeBounds: !fixed, font: { size: 10.5 * fs }, color: '#555' } } } } });
    cv.addEventListener('dblclick', function () { if (c.resetZoom) c.resetZoom('none'); });
    container._chart = c; return c;
  }
  // the same points through time
  function drawTime(container, height) {
    destroyChart(container); container.innerHTML = '';
    var wrap = el('div', 'tp-chart-wrap'); wrap.style.height = height + 'px'; var cv = el('canvas'); wrap.appendChild(cv); container.appendChild(wrap);
    var fixed = yRange(), idx = INDEXES[S.index];
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', indexWord() + ' of this pixel through time');
    container._chart = new Chart(cv, { type: 'scatter', data: { datasets: datasets(function (q) { return q.p.ms; }, 1, 2.5, false) }, plugins: [refLines],
      options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: false, axis: 'xy' },
        plugins: { title: { display: true, text: 'The same passes by date', font: { size: 11 }, color: '#222' }, legend: { display: false }, tooltip: tooltipOptions(1),
          tpRef: { lines: [], hlines: idx.zero || view.adjusted ? [{ value: 0 }] : [], fs: 1 } },
        scales: { x: { type: 'time', time: { unit: 'year' }, grid: { color: '#eee' }, ticks: { font: { size: 10 }, color: '#555', maxRotation: 0, autoSkipPadding: 12 } },
          y: { min: fixed ? fixed[0] : undefined, max: fixed ? fixed[1] : undefined, title: { display: true, text: indexWord() + unitWord(), font: { size: 11 }, color: '#333' }, grid: { color: '#eee' }, ticks: { includeBounds: !fixed, font: { size: 10 }, color: '#555' } } } } });
  }

  // panel furniture around the main chart, built once: chart holder, axis control, download links
  var ui = {};
  function buildChartArea() {
    var box = $('chart'); ui.holder = el('div'); box.appendChild(ui.holder);
    var ctl = el('div', 'tp-chart-ctl'); ctl.appendChild(el('span', '', 'Y axis:'));
    ui.ySel = el('select'); [['fit', 'Fit to data'], ['fixed', 'Fixed (full index range)']].forEach(function (o) { var op = el('option', '', o[1]); op.value = o[0]; ui.ySel.appendChild(op); });
    ui.ySel.setAttribute('aria-label', 'Y axis range'); ui.ySel.addEventListener('change', function () { S.yMode = ui.ySel.value; renderCharts(); writeHash(); }); ctl.appendChild(ui.ySel);
    var reset = el('button', '', 'Reset zoom'); reset.type = 'button'; reset.title = 'Drag a box to zoom, ctrl + wheel to zoom, shift + drag to pan, double-click to reset';
    reset.addEventListener('click', function () { var c = ui.holder._chart; if (c && c.resetZoom) c.resetZoom('none'); }); ctl.appendChild(reset);
    box.appendChild(ctl);
    var links = el('div', 'tp-chart-links');
    var bCsv = el('button', '', 'Download CSV'); bCsv.type = 'button'; bCsv.addEventListener('click', downloadCSV); links.appendChild(bCsv);
    var bPng = el('button', '', 'Download PNG'); bPng.type = 'button'; bPng.addEventListener('click', function () { downloadPNG(ui.holder); }); links.appendChild(bPng);
    box.appendChild(links);
    ui.timeHolder = el('div'); $('chart-time').appendChild(ui.timeHolder);
    ui.yearsHolder = el('div'); $('years-chart').appendChild(ui.yearsHolder); ui.yearsCtl = el('div', 'tp-chart-links');
    [['Download CSV', yearsCSV], ['Download PNG', function () { yearsPNG(ui.yearsHolder); }]].forEach(function (r) { var b = el('button', '', r[0]); b.type = 'button'; b.addEventListener('click', r[1]); ui.yearsCtl.appendChild(b); }); $('years-chart').appendChild(ui.yearsCtl);
  }
  function renderCharts() {
    if (!S.series) return;
    if (!view) buildView();
    ui.ySel.value = S.yMode;
    drawScatter(ui.holder, 330, 1, false); drawTime(ui.timeHolder, 150); renderFitTable(); renderTable();
    if (modal && !modal.years) drawScatter(modal.holder, modal.height, 1.5, true);
  }
  function renderInfo() {
    var box = $('pixel-info'), pts = S.series.pts, sensor = SENSORS[S.sensor], info = S.info || {}; box.innerHTML = '';
    box.appendChild(el('div', 'tp-h', 'Pixel information'));
    box.appendChild(el('div', 'tp-small', sensor.pixel + ' ' + sensor.name + ' pixel centered at ' + S.point.lat.toFixed(5) + ', ' + S.point.lon.toFixed(5)));
    var facts = [];
    if (info.elev !== null && info.elev !== undefined) facts.push('Ground height ' + info.elev.toFixed(2) + ' m (2021 lidar)');
    if (info.feature !== null && info.feature !== undefined) facts.push(info.feature ? 'pools, creeks or ditches cover ' + info.feature + ' % of it' : 'no mapped pool, creek or ditch in it');
    if (facts.length) box.appendChild(el('div', 'tp-small', facts.join('; ')));
    if (info.dist !== null && info.dist !== undefined && info.lag !== null) box.appendChild(el('div', 'tp-small', sensor.radar
      ? 'About ' + info.dist.toFixed(1) + ' km of water from the tide station at the mouth. In the radar record the tide here runs ' + (info.lag < 0 ? 'about ' + (-info.lag) + ' min ahead of the station' : info.lag > 0 ? 'about ' + info.lag + ' min behind the station' : 'in step with the station')
      : 'The tide reaches it through about ' + info.dist.toFixed(1) + ' km of water from the station at the mouth: roughly ' + info.lag + ' min later'));
    // with the marsh gauge a pass whose level the long gauge has not measured yet has no water level here (the newest passes): it is neither good nor wrong
    var waits = gaugeOn() ? pts.filter(function (p) { return p.ok && !(p.wk >= 0); }).length : 0, good = pts.filter(counts), nLeft = pts.length - good.length - waits, nHere = pts.filter(function (p) { return p.ok && !counts(p); }).length - waits;
    var mhw = cur && cur.mhw !== null ? cur.mhw : null, st = S.marsh === GREAT ? null : stationOf(S.marsh);
    if (hasGauge() && info.lag !== null && info.lag !== undefined) box.appendChild(el('div', 'tp-small', 'Tide delay here: ' + (info.lag > 0 ? info.lag + ' min behind the tide station' : info.lag < 0 ? (-info.lag) + ' min ahead of the tide station' : 'none')));
    else if (st && info.lag !== null && info.lag !== undefined) box.appendChild(el('div', 'tp-small', 'The pixels around it that flood often follow the tide at ' + st.name + ' ' +
      (info.lag > 0 ? info.lag + ' min later' : info.lag < 0 ? (-info.lag) + ' min earlier' : 'with no delay')));
    if (hasGauge()) {                                // PlanetScope with the marsh gauge: the class of the map, or why the pixel has no level
      var lv = info.start !== null ? info.start : info.weak, el0 = info.elev !== null && info.elev !== undefined ? info.elev : null, fl = view.planet || {};
      box.appendChild(el('div', 'tp-small', lv !== null ? 'Floods from ' + lv.toFixed(2) + ' m' + (el0 !== null ? ' (' + signed(lv - el0, 2) + ' m against its ground height)' : '') + ': ' + CLASS_WORD[info.kind]
        : info.kind === KIND.HIGHEST ? 'Floods only under the highest tides' + (info.upto !== null ? ', from about ' + info.upto.toFixed(2) + ' m' + (fl.nab && gaugeOn() && S.months.indexOf(false) < 0 ? fl.steady ? ': its ' + fl.nab + ' highest passes read wetter than dry, but not steadily enough for a level' : ' (' + fl.nab + ' passes above it, ' + planetRule().above[0] + ' are needed for a level)' : '') : '')
          : info.kind === KIND.DRY ? 'No water seen up to ' + info.upto.toFixed(2) + ' m' + (el0 !== null ? ' (its ground is at ' + el0.toFixed(2) + ' m)' : '')
            : info.kind === KIND.HIDDEN ? 'Its reading does not change up to ' + info.upto.toFixed(2) + ' m' + (el0 !== null ? ', although that is ' + (info.upto - el0).toFixed(2) + ' m over its ground' : '') + (el0 !== null && info.upto - el0 >= 1 ? ': a creek or channel that reads the same at every tide, or low ground the tide is kept out of' : ': the tide is kept out, dense grass hides the water, or a creek is narrower than the sensor\'s blur (about 9 m)')
              : info.kind === KIND.WET ? 'Reads wet at most tides: pool, creek or flat' : 'Too few readings for a level'));
    } else if (sensor.radar !== true && cur && cur.cells && cur.cells.start) box.appendChild(el('div', 'tp-small', info.start !== null && info.start !== undefined
      ? 'Over all its passes it starts to flood at a water level of ' + info.start.toFixed(2) + ' m' + (info.elev !== null && info.elev !== undefined ? ' (' + signed(info.start - info.elev, 2) + ' m against its ground height)' : '') + ': the value of the map layer'
      : info.weak !== null && info.weak !== undefined ? 'Over all its passes it starts to flood at a water level of ' + info.weak.toFixed(2) + ' m' + (info.elev !== null && info.elev !== undefined ? ' (' + signed(info.weak - info.elev, 2) + ' m against its ground height)' : '') +
        (sensor.planet ? ': the weak class (a clear turn, its rise many times its uncertainty, that explains less than half of the scatter)'
          : info.upturn ? ': weak (a small rise that nearly every pass with higher water shows)' : ': a weak detection (it passes only the looser rule: a rise of 0.15 MNDWI and R\u00b2 of 0.15, where the others pass 0.25 and 0.25)')
        : 'No flooding level was found for it over all its passes (the map layer leaves it clear)'));
    var TIc = trendIdx(cur ? cur.key : null), yrs = TIc && TIc.years ? TIc.years : '';
    var alone = changeOf(S.marsh) ? ' from ' + sensor.name + ' alone, against the tide station' : '';
    if (info.trend && !yearsView()) box.appendChild(el('div', 'tp-small', info.trend.cls === 0 ? 'Change in flood level' + alone + ', ' + yrs + ': weak, no change shown (' + signed(info.trend.v, 1) + ' \u00b1 ' + sdWord(info.trend) + ' cm per decade)'
      : 'Change in flood level' + alone + ', ' + yrs + ': ' + info.trend.strength + ', it ' + (info.trend.cls > 0 ? 'floods higher' : 'floods lower') + ', by ' + Math.abs(info.trend.v).toFixed(1) + ' \u00b1 ' + sdWord(info.trend) + ' cm per decade'));
    if (view.periods.length) box.appendChild(el('div', 'tp-small', 'Start of flooding fitted on the passes of each period alone: ' + view.periods.map(function (f) {
      var lab = periods()[f.period].label + ' '; if (f.ok) return lab + f.level.toFixed(2) + ' m';
      var why = /^only \d+ pass(es)? above it$/.test(f.why) ? f.why + ', ' + f.need + ' needed' : f.why, has = f.level !== null && f.level !== undefined;
      return lab + (f.tentative ? 'tentative, ' + f.level.toFixed(2) + ' m (' + why + ')' : 'no line: ' + (has ? 'best break ' + f.level.toFixed(2) + ' m, ' : '') + why);
    }).join('; ') + '. The colored lines in the plot; a tentative one is dashed.'));
    var high = 0, noLevel = 0, top = -Infinity; good.forEach(function (p) { var x = levelOf(p); if (x === null || x === undefined) noLevel++; else { if (mhw !== null && x > mhw) high++; if (x > top) top = x; } });
    if (sensor.radar && isFinite(top)) box.appendChild(el('div', 'tp-small', 'The radar passes near 5:50 am and 5:40 pm Eastern Standard Time, when the big high tides do not occur: the highest water it has seen here is ' +
      top.toFixed(2) + ' m' + (info.elev !== null && info.elev !== undefined ? (top - info.elev > 0 ? ', ' + (top - info.elev).toFixed(2) + ' m above this square' : ', below this square') : '')));
    if (sensor.planet && isFinite(top)) box.appendChild(el('div', 'tp-small', 'Highest water in its scenes: ' + top.toFixed(2) + ' m' + (info.elev === null || info.elev === undefined ? ''
      : top > info.elev ? ', ' + (top - info.elev).toFixed(2) + ' m above its lidar ground height' : ', ' + (info.elev - top).toFixed(2) + ' m below its lidar ground height')));
    if (good.length) box.appendChild(el('div', 'tp-small', good.length + ' ' + passWord() + ' from ' + fmtDateLong(good[0].ms) + ' to ' + fmtDateLong(good[good.length - 1].ms) +
      (mhw !== null ? '; ' + high + ' with the water above mean high water' : '')));
    if (nLeft) box.appendChild(el('div', 'tp-small', nLeft + ' more ' + (nLeft === 1 ? 'pass is' : 'passes are') + ' left out: ground that never floods read wrong in ' + (nLeft === 1 ? 'it' : 'them') +
      (sensor.planet && !hasGauge() ? ' (snow, ice, haze, or a month that reads unlike the rest of its season, as October does)' : ' (snow, ice or haze)') + ', or too little of that ground was clear to check' + (nHere ? '; ' + nHere + ' of them read wrong around this spot only' : '') + (S.bad ? '. Shown as gray crosses.' : '.')));
    var notes = [];
    if (view.pts.length !== good.length) notes.push('showing ' + view.pts.length + ' of them');
    noLevel += waits;
    if (noLevel) notes.push(noLevel + (noLevel === 1 ? ' pass has' : ' passes have') + ' no measured level at the gauge (shown with "Tide tables only")');
    if (S.series.noLevel) notes.push(S.series.noLevel + (S.series.noLevel === 1 ? ' newer pass is' : ' newer passes are') + ' not in the water-level table yet and ' + (S.series.noLevel === 1 ? 'is' : 'are') + ' left out');
    if (notes.length) box.appendChild(el('div', 'tp-small', notes.join('; ').replace(/^./, function (ch) { return ch.toUpperCase(); })));
    if (view.note) box.appendChild(el('div', 'tp-small tp-warn', view.note));
    // the delay choice names this pixel's own estimate
    var sel = $('lag-sel'), cur0 = sel.value; sel.innerHTML = '';
    var own = el('option', '', info.lag !== null && info.lag !== undefined ? (sensor.radar ? 'This pixel\'s radar estimate (' + lagText(info.lag) + ')' : 'This pixel\'s estimate (' + info.lag + ' min)')
      : sensor.defaultLag === 0 || S.marsh !== GREAT ? 'None: level at the pass' : 'Marsh-wide estimate (' + DEFAULT_LAG + ' min)'); own.value = 'auto'; sel.appendChild(own);
    LAG_CHOICES.forEach(function (m) { var o = el('option', '', m === 0 ? 'None (level at the pass)' : m + ' min before the pass'); o.value = String(m); sel.appendChild(o); });
    sel.value = gaugeOn() ? 'auto' : String(S.lag); if (!gaugeOn() && sel.value !== String(S.lag)) sel.value = cur0 || 'auto';
    sel.disabled = gaugeOn();                        // the marsh gauge carries the delay it measured; the other two water levels can be tried with any
  }
  function planetFitTable(box) {                     // PlanetScope: one row, the fit of the map layer on the points shown
    var f = view.planet, ground = S.info && S.info.elev !== null && S.info.elev !== undefined ? S.info.elev : null, t = el('table'), head = el('tr'), tr = el('tr'), num = function (v) { return v === null ? '' : v.toFixed(2); };
    var shown = f.monthly ? [] : f.groups.map(function (gr, i) { return i; }).filter(function (i) { return f.cnt[i] > 0; });      // a column for each group that has passes here; a monthly fit lists its dry values under the table
    ['Level (m)', 'Above ground'].concat(shown.map(function (i) { return 'Dry NDWI, ' + f.groups[i].short; }), ['Rise per m', 'Check']).forEach(function (h) { head.appendChild(el('th', '', h)); });
    var th = el('thead'); th.appendChild(head); t.appendChild(th); var tb = el('tbody'); if (!f.ok) tr.className = 'weak';
    [num(f.level), f.level === null || ground === null ? '' : signed(f.level - ground, 2) + ' m'].concat(shown.map(function (i) { return num(f.dry[i]); }), [num(f.rise1), f.ok ? (planetRule().gauge ? CLASS_WORD[f.cls] : f.weak ? 'weak class' : 'ok') + ': ' + f.detail : 'no level: ' + f.why])
      .forEach(function (c) { tr.appendChild(el('td', '', c)); });
    tb.appendChild(tr); t.appendChild(tb); box.appendChild(t);
    box.appendChild(el('div', 'tp-small', 'The calculation of the map layer, on the points shown: one flooding level and one rise for every pass, a dry value for each group of passes. ' +
      (f.monthly ? 'A group is a month and a sensor kind; the plot shows NDWI above the dry value of the pass\'s group, so one line fits all. ' : 'The lines of the plot. ') + 'Above ground = that level minus the lidar ground height.'));
    if (f.monthly) {                                 // the dry values, month by month, for each sensor kind that has passes here
      var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], kinds = {};
      f.groups.forEach(function (gr, i) { if (f.cnt[i] > 0 && f.base[i] !== null && gr.month) (kinds[gr.kind] = kinds[gr.kind] || []).push({ m: gr.month, t: MN[gr.month - 1] + ' ' + f.base[i].toFixed(2) }); });
      Object.keys(kinds).sort().reverse().forEach(function (kd) {
        box.appendChild(el('div', 'tp-small', 'Dry NDWI by month, ' + kd + '-band passes: ' + kinds[kd].sort(function (a, b) { return a.m - b.m; }).map(function (o) { return o.t; }).join(', ') + '.'));
      });
      if (view.dropped) box.appendChild(el('div', 'tp-small', view.dropped + ' passes outside the fit are not drawn: their month and sensor kind has no dry value here.'));
    }
    // the passes shown that the fit leaves out, and why (gray stars in the plot)
    var F = planetRule(), kindOut = 0, restOut = 0, storm = [];
    view.pts.forEach(function (q) { if (planetGroupOf(q.p) >= 0) return; if (q.p.grp === -2) storm.push(q.p.ms); else if (F && F.kinds && q.p.kind !== undefined && F.kinds.indexOf(String(q.p.kind)) < 0) kindOut++; else restOut++; });
    var why = [];
    if (storm.length) why.push((storm.length > 1 ? 'the storm tides of ' : 'the storm tide of ') + storm.sort().map(fmtDateLong).join(', ') + ', far above all other passes (it would pull the line of every pixel down)');
    if (kindOut) why.push(kindOut + ' of the 4-band satellites (they scatter more: with them in the fit, fewer pixels show a clear turn, so the fit of this marsh uses the 8-band passes alone)');
    if (restOut) why.push(restOut + (f.monthly ? ' of a month and sensor kind with fewer than 3 passes' : ' of May, which is in neither season, or of a group of fewer than 3 passes'));
    if (why.length) box.appendChild(el('div', 'tp-small', 'Not in the fit (gray stars): ' + why.join('; and ') + '.'));
  }
  function renderFitTable() {
    var box = $('fit-table'); box.innerHTML = ''; if (view && view.planet) { planetFitTable(box); return; } if (!view || !view.fits.length) return;
    var t = el('table'), head = el('tr'), ground = S.info && S.info.elev !== null && S.info.elev !== undefined ? S.info.elev : null;
    ['Method', 'Level (m)', 'Above ground', S.index + ' there', 'Check'].forEach(function (h) { head.appendChild(el('th', '', h)); });
    var th = el('thead'); th.appendChild(head); t.appendChild(th); var tb = el('tbody');
    view.fits.forEach(function (f) {
      var tr = el('tr'); if (!f.ok) tr.className = 'weak';
      [f.label, f.level === null ? '' : f.level.toFixed(2), f.level === null || ground === null ? '' : signed(f.level - ground, 2) + ' m',
        f.value === null ? '' : f.value.toFixed(2), f.ok ? (f.weak ? 'weak: ' : 'ok: ') + (f.detail || '') : 'not reliable: ' + f.why].forEach(function (c) { tr.appendChild(el('td', '', c)); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); box.appendChild(t);
    box.appendChild(el('div', 'tp-small', isRadar()
      ? 'Level = water level at which the brightness turns for this pixel. Above ground = that level minus the lidar ground height. In the method comparison the start of the change sat about 0.16 m below the lidar ground height (the radar sees water under the grass before the other two satellites do, and lidar reads a little high in grass) and a 4 dB drop about 0.2 m above it; squares above about 1.3 m rarely see enough water at radar time.'
      : 'Level = water level at which the index turns for this pixel. Above ground = that level minus the lidar ground height. In the method comparison the start of the change sat about 0.08 m below the lidar ground height at every ground height (lidar reads a little high in grass) and the MNDWI = 0 crossing about 0.2 m above it.'));
  }
  function renderTable() {
    var box = $('table'); box.innerHTML = ''; if (!S.series || !view || !$('table-box').open) return;
    var t = el('table'), head = el('tr'), bands = SENSORS[S.sensor].indexes;
    ['Date', 'Time (UTC)', 'Satellite', 'Level (m)'].concat(bands.map(function (b) { return b + (INDEXES[b].unit ? ' (dB)' : ''); })).forEach(function (h) { head.appendChild(el('th', '', h)); });
    var th = el('thead'); th.appendChild(head); t.appendChild(th); var tb = el('tbody');
    view.pts.forEach(function (q) {
      var p = q.p, tr = el('tr'); [fmtDate(p.ms), fmtUtc(p.sod), platLabel(p), q.x.toFixed(2)].concat(bands.map(function (b) { var v = p.v[bandOf(INDEXES[b])]; return v === undefined ? '' : v.toFixed(INDEXES[b].decimals); }))
        .forEach(function (c) { tr.appendChild(el('td', '', c)); });
      tb.appendChild(tr);
    });
    t.appendChild(tb); box.appendChild(t);
  }
  function renderAll() { buildView(); renderInfo(); renderCharts(); }

  // expanded chart: the plot re-drawn near full-window size, with its own downloads. what: { draw(holder, height), caption, csv(), png(holder), again() }
  var modal = null;
  function openChart(what) {
    if (modal) modal.close();
    var ov = el('div', 'tp-chart-modal'), box = el('div', 'tp-chart-modal-box'); ov.appendChild(box);
    var x = el('button', 'tp-chart-modal-x'); x.type = 'button'; x.title = 'Close'; x.innerHTML = ICON_X; box.appendChild(x);
    var holder = el('div', 'tp-chart-modal-chart'); box.appendChild(holder);
    var cap = el('div', 'tp-caption', what.caption); cap.style.cssText = 'font-size:13px;text-align:center;margin-top:4px'; box.appendChild(cap);
    var foot = el('div', 'tp-chart-modal-foot');
    var b1 = el('button', '', 'Download PNG'); b1.type = 'button'; b1.addEventListener('click', function () { what.png(holder); }); foot.appendChild(b1);
    var b2 = el('button', '', 'Download CSV'); b2.type = 'button'; b2.addEventListener('click', what.csv); foot.appendChild(b2);
    box.appendChild(foot); document.body.appendChild(ov);
    var h = Math.max(200, box.clientHeight - foot.offsetHeight - cap.offsetHeight - 60);
    function onKey(e) { if (e.key === 'Escape') close(); }
    function close() { destroyChart(holder); if (ov.parentNode) ov.parentNode.removeChild(ov); document.removeEventListener('keydown', onKey); modal = null; }
    modal = { holder: holder, height: h, close: close, years: !!what.years };
    what.draw(holder, h);
    x.addEventListener('click', close); ov.addEventListener('click', function (e) { if (e.target === ov) close(); }); document.addEventListener('keydown', onKey);
  }
  function expandChart() {
    if (S.series) openChart({ draw: function (holder, h) { drawScatter(holder, h, 1.5, true); }, caption: captionText(), csv: downloadCSV, png: function (holder) { downloadPNG(holder); } });
  }

  // ---------- the change through the years: one 30 m place ----------
  // What every satellite read on its own keeps the color it has in the figures of the write-up; a shape of its own repeats it.
  var YEAR_SATS = { L5: { label: 'Landsat 5', color: '#8c8c8c', shape: 'circle' }, L7: { label: 'Landsat 7', color: OI.orange, shape: 'triangle' }, L89: { label: 'Landsat 8, 9', color: OI.green, shape: 'rect' },
    S2: { label: 'Sentinel-2', color: '#CC79A7', shape: 'rectRot' }, PS: { label: 'PlanetScope', color: OI.sky, shape: 'circle' } };
  var yearsPlace = null;     // the place on screen: { t: the change table, k: its number there, sq: its file, q: its number in that file, lat, lon }
  function hideYears() { yearsPlace = null; if (ui.yearsHolder) { destroyChart(ui.yearsHolder); ui.yearsHolder.innerHTML = ''; $('years-far').textContent = ''; } var b = $('years'); if (b) b.hidden = true; if (modal && modal.years) modal.close(); }
  function renderYears() {
    var box = $('years'); if (!box || !ui.yearsHolder) return;
    if (ownView() && S.cell && cur && cur.cells && cur.cells.kind) { renderOwn(); return; }
    if (!yearsView() || !(S.place || S.point)) { hideYears(); return; }
    var id = S.marsh, pt = S.place || S.point, run = session, M = changeOf(id), same = function () { return active && run === session && id === S.marsh && pt === (S.place || S.point) && yearsView(); };
    loadChange(id).then(function (t) {
      if (!same()) return null; var k = placeAt(t, pt.lon, pt.lat), G = t.grid;
      if (k < 0 || !t.has[k]) { hideYears(); box.hidden = false; ui.yearsCtl.hidden = true; yearsInfo(t, k); return null; }
      var r = Math.floor(t.cell[k] / G.ncol), c = t.cell[k] % G.ncol;
      return packedOf(M, M.change.folder + Math.floor(r / M.change.square) + '_' + Math.floor(c / M.change.square) + '.bin').then(function (sq) {
        if (!same()) return; var q = sq.cell.indexOf(t.cell[k]); if (q < 0) throw new Error('this place is not in its file');
        var mid = latticeLL(t.g, c + 0.5, r + 0.5); yearsPlace = { t: t, k: k, sq: sq, q: q, lat: mid[1], lon: mid[0] }; box.hidden = false; ui.yearsCtl.hidden = false; yearsInfo(t, k); drawYears(ui.yearsHolder, 250, 1, false);
        if (modal && modal.years) drawYears(modal.holder, modal.height, 1.5, true);
      });
    }).catch(function (e) {                          // said in the box itself: the status line belongs to the satellite's pixel
      if (!same()) return; hideYears(); var info = $('years-info'); info.innerHTML = ''; info.appendChild(el('div', 'tp-h', 'Through the years')); var say = el('div', 'tp-small', 'The yearly levels of this place could not be loaded (' + e.message + '). Click it again to retry.'); info.appendChild(say); ui.yearsCtl.hidden = true; box.hidden = false;
      gone(id, e).then(function (t) { if (t) say.textContent = t; });
    });
  }
  // PlanetScope alone: the bins of years of the 3 m pixel on screen and the line through them (own/<a>_<b>.bin; one file per square of 64 x 64 pixels)
  function renderOwn() {
    var box = $('years'), sd = cur, run = session, cell = S.cell, M = sd.meta.planet, o = M.own, same = function () { return active && run === session && cur === sd && S.cell === cell && ownView(); };
    function head(text) { var info = $('years-info'); info.innerHTML = ''; info.appendChild(el('div', 'tp-h', 'Through the years')); var say = el('div', 'tp-small', text); info.appendChild(say); return say; }
    loadOwn(sd).then(function () {
      if (!same()) return null; var k = cellRank(sd.grid, cell.i, cell.j), t = trendOf(sd, k), row = M.row0 + cell.j, col = M.col0 + cell.i, px = (row % o.square) * o.square + col % o.square, mid = cellCentre(sd.grid, cell.i, cell.j);
      var name = 'The 3 m pixel at ' + mid[1].toFixed(5) + ', ' + mid[0].toFixed(5) + ', PlanetScope alone: ';
      if (!t) { hideYears(); box.hidden = false; ui.yearsCtl.hidden = true; head(name + 'no rate, ' + OWN_WHY[sd.cells.trendWhy[k]] + '.'); return null; }
      return packedOf(M, o.folder + Math.floor(row / o.square) + '_' + Math.floor(col / o.square) + '.bin').then(function (sq) {
        if (!same()) return; var q = sq.px.indexOf(px), at = 0, i; if (q < 0) throw new Error('this pixel is not in its file'); for (i = 0; i < q; i++) at += sq.n[i];
        var P = { own: true, t: t, lat: mid[1], lon: mid[0], year0: sq.year0, last: o.last, bins: [] };
        for (i = at; i < at + sq.n[q]; i++) { var a = sq.year0 + (sq.years[i] & 15); P.bins.push({ x: sq.year0 + (sq.mid[i] & 32767) / 100, first: a, last: a + (sq.years[i] >> 4), kind: sq.mid[i] >> 15 ? '4-band' : '8-band', y: sq.shift[i] / 10, error: sq.error[i] / 10 }); }
        P.line = function (x) { return sq.base[q] / 10 + t.v * (x - sq.year0 - 5) / 10; };
        yearsPlace = P; box.hidden = false; ui.yearsCtl.hidden = false; head(name + trendText(t) + ', from ' + P.bins.length + ' bins of years.'); drawYears(ui.yearsHolder, 250, 1, false);
        if (modal && modal.years) drawYears(modal.holder, modal.height, 1.5, true);
      });
    }).catch(function (e) {
      if (!same()) return; hideYears(); var say = head('The years of this pixel could not be loaded (' + e.message + '). Click it again to retry.'); ui.yearsCtl.hidden = true; box.hidden = false;
      gone(S.marsh, e).then(function (w) { if (w) say.textContent = w; });
    });
  }
  function drawBins(container, height, fs, isModal) {
    var P = yearsPlace; destroyChart(container); container.innerHTML = '';
    var wrap = el('div', 'tp-chart-wrap'); wrap.style.height = height + 'px'; var cv = el('canvas'); wrap.appendChild(cv); container.appendChild(wrap);
    if (!isModal) { var ex = el('button', 'tp-chart-expand'); ex.type = 'button'; ex.title = 'Expand chart'; ex.innerHTML = ICON_EXPAND; ex.addEventListener('click', expandYears); wrap.appendChild(ex); $('years-far').textContent = ''; }
    var t = P.t, ink = t.cls ? (t.v > 0 ? OI.vermillion : OI.blue) : '#555', x0 = P.bins[0].x, x1 = P.bins[P.bins.length - 1].x, lo = -10, hi = 10, ds = []; P.bins.forEach(function (b) { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); lo = Math.min(lo, b.y - b.error); hi = Math.max(hi, b.y + b.error); });
    ds.push({ type: 'line', label: signed(t.v, 1) + ' \u00b1 ' + sdWord(t) + ' cm per decade' + (t.cls ? '' : ' (weak)'), data: [x0, x1].map(function (x) { return { x: x, y: P.line(x) }; }), borderColor: ink, backgroundColor: ink, borderWidth: 2.4 * fs, pointRadius: 0, pointHitRadius: 0, fill: false, pointStyle: 'line', order: 2, isLine: true });
    [['8-band', 'Bin of years, 8-band', '#111', 'circle'], ['4-band', 'Bin of years, 4-band', '#8c8c8c', 'triangle']].forEach(function (r) {
      var data = P.bins.filter(function (b) { return b.kind === r[0]; }); if (data.length) ds.push({ type: 'scatter', label: r[1], data: data, backgroundColor: r[2], borderColor: '#fff', pointBorderWidth: 0.8, pointStyle: r[3], pointRadius: 4 * fs, pointHoverRadius: 6 * fs, order: 1 });
    });
    var bars = { id: 'bars', beforeDatasetsDraw: function (ch) {      // the error of every bin, and the years it takes together
      var c = ch.ctx, X = ch.scales.x, Y = ch.scales.y, A = ch.chartArea; c.save(); c.beginPath(); c.rect(A.left, A.top, A.right - A.left, A.bottom - A.top); c.clip(); c.lineWidth = 1.2 * fs; c.strokeStyle = '#9a9a9a';
      P.bins.forEach(function (b) { var x = X.getPixelForValue(b.x), y = Y.getPixelForValue(b.y); c.beginPath(); c.moveTo(x, Y.getPixelForValue(b.y - b.error)); c.lineTo(x, Y.getPixelForValue(b.y + b.error)); c.moveTo(X.getPixelForValue(b.first), y); c.lineTo(X.getPixelForValue(b.last + 1), y); c.stroke(); }); c.restore();
    } };
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Flooding level of this pixel in every bin of years');
    container._chart = new Chart(cv, { type: 'scatter', data: { datasets: ds }, plugins: [bars], options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: false, axis: 'xy' },
      plugins: { title: { display: true, text: ['Flooding level of every bin of years (cm)', 'against ground of the same height', 'and the level of its whole record'], font: { size: 12 * fs }, color: '#222' },
        legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 7 * fs, boxHeight: 7 * fs, padding: 7 * fs, font: { size: 10.5 * fs }, color: '#333' } },
        tooltip: { usePointStyle: true, titleFont: { size: 12 * fs }, bodyFont: { size: 12 * fs }, filter: function (item) { return !item.dataset.isLine; },
          callbacks: { title: function (items) { var b = items.length ? items[0].raw : null; return b ? (b.first === b.last ? String(b.first) : b.first + ' to ' + b.last) + ', ' + b.kind : ''; }, label: function (c) { return signed(c.raw.y, 1) + ' \u00b1 ' + c.raw.error.toFixed(1) + ' cm'; } } }, zoom: zoomOptions() },
      scales: { x: { type: 'linear', min: P.year0, max: P.last + 1, grid: { color: '#eee' }, ticks: { font: { size: 10.5 * fs }, color: '#555', maxRotation: 0, includeBounds: false, callback: function (v) { return Math.round(v) === v ? String(v) : ''; } } },
        y: { suggestedMin: lo, suggestedMax: hi, title: { display: true, text: 'cm', font: { size: 11.5 * fs }, color: '#333' }, grid: { color: '#eee' }, ticks: { font: { size: 10.5 * fs }, color: '#555' } } } } });
    cv.addEventListener('dblclick', function () { var c = container._chart; if (c && c.resetZoom) c.resetZoom('none'); });
  }
  var LEVEL_FROM = { 1: 'Landsat with the marsh gauge', 2: 'PlanetScope', 3: 'Sentinel-2 with the marsh gauge' };      // ref_from of change.bin: the satellite the level of a place is from
  function yearsInfo(t, k) {
    var box = $('years-info'); box.innerHTML = ''; box.appendChild(el('div', 'tp-h', 'Through the years'));
    if (k < 0) { box.appendChild(el('div', 'tp-small', 'No 30 m place of the change map here.')); return; }
    var mid = latticeLL(t.g, t.cell[k] % t.g.ncol + 0.5, Math.floor(t.cell[k] / t.g.ncol) + 0.5);
    box.appendChild(el('div', 'tp-small', 'The 30 m place around ' + mid[1].toFixed(5) + ', ' + mid[0].toFixed(5) + (t.ref[k] === -32768 ? '' : ', flooding level ' + (t.ref[k] / 100).toFixed(2) + ' m (' + LEVEL_FROM[t.ref_from[k]] + ')')));
    ['ten', 'long'].forEach(function (sp) { var s = t.spans[sp]; box.appendChild(el('div', 'tp-small', yearsWord(s.early) + ' to ' + yearsWord(s.late) + ': ' + placeText(t, k, sp))); });
  }
  // the yearly series of the place as numbers: [year, level cm, error cm, one column for every satellite, lidar cm]
  function yearRows(P) {
    var t = P.sq, ny = t.last - t.first + 1, num = function (a, i) { var v = a[i]; return v === -32768 ? null : v / 10; }, rows = [];
    for (var y = 0; y < ny; y++) {
      var i = P.q * ny + y, row = { year: t.first + y, level: num(t.level, i), error: t.error[i] === 255 ? null : t.error[i] / 10 };
      t.sats.forEach(function (s) { var j = row.year - s.first; row[s.key] = j < 0 || j >= s.years ? null : num(t['dots_' + s.key], P.q * s.years + j); }); rows.push(row);
    }
    return rows;
  }
  function drawYears(container, height, fs, isModal) {
    var P = yearsPlace; if (!P) return; if (P.own) { drawBins(container, height, fs, isModal); return; } destroyChart(container); container.innerHTML = '';
    var wrap = el('div', 'tp-chart-wrap'); wrap.style.height = height + 'px'; var cv = el('canvas'); wrap.appendChild(cv); container.appendChild(wrap);
    if (!isModal) { var ex = el('button', 'tp-chart-expand'); ex.type = 'button'; ex.title = 'Expand chart'; ex.innerHTML = ICON_EXPAND; ex.addEventListener('click', expandYears); wrap.appendChild(ex); }
    if (!isModal) $('years-far').textContent = '';
    var rows = yearRows(P), on = rows.filter(function (r) { return r.level !== null; }), t = P.sq, sp = span(), S1 = P.t.spans[sp], cl = P.t[sp + '_class'][P.k], up = P.t[sp][P.k] > 0, ds = [];
    var ink = cl >= 2 ? (up ? OI.vermillion : OI.blue) : '#555', mean = function (ab) { var v = on.filter(function (r) { return r.year >= ab[0] && r.year <= ab[1]; }); return v.length ? v.reduce(function (a, r) { return a + r.level; }, 0) / v.length : null; };
    var flat = { type: 'line', pointRadius: 0, pointHitRadius: 0, tension: 0, spanGaps: true };
    ds.push(Object.assign({}, flat, { label: 'All satellites together', data: on.map(function (r) { return { x: r.year, y: r.level }; }), borderColor: '#111', backgroundColor: '#111', borderWidth: 2.2 * fs, fill: false, pointStyle: 'line', order: 2, isLine: true }));
    ds.push(Object.assign({}, flat, { label: '\u00b1 error', data: on.map(function (r) { return { x: r.year, y: r.level + r.error }; }), borderWidth: 0, backgroundColor: 'rgba(150,150,150,0.45)', fill: '+1', pointStyle: 'rect', order: 9, isBand: true }));
    ds.push(Object.assign({}, flat, { label: '', data: on.map(function (r) { return { x: r.year, y: r.level - r.error }; }), borderWidth: 0, fill: false, order: 9, isBand: true, hide: true }));
    [S1.early, S1.late].forEach(function (ab, i) {      // the two spans the map compares: their means
      var m = mean(ab); if (m === null || !cl) return; ds.push(Object.assign({}, flat, { label: i ? '' : 'Years compared by the map', hide: i > 0, data: [{ x: ab[0] - 0.4, y: m }, { x: ab[1] + 0.4, y: m }], borderColor: ink, backgroundColor: ink, borderWidth: 4 * fs, fill: false, pointStyle: 'line', order: 1, isSpan: true }));
    });
    t.sats.forEach(function (s) {
      var A = YEAR_SATS[s.key], data = rows.filter(function (r) { return r[s.key] !== null; }).map(function (r) { return { x: r.year, y: r[s.key] }; });
      if (data.length) ds.push({ type: 'scatter', label: A.label, data: data, backgroundColor: A.color, borderColor: '#fff', pointBorderWidth: 0.8, pointStyle: A.shape, pointRadius: 3.2 * fs, pointHoverRadius: 5 * fs, order: 4 });
    });
    if (t.lidar) {
      var nl = t.lidar_years.length, ld = t.lidar_years.map(function (y, i) { var v = t.lidar[P.q * nl + i]; return { x: y, y: v === -32768 ? null : v / 10 }; }).filter(function (d) { return d.y !== null; });
      // the axis follows the line, its error and the satellites; a survey far outside them (water, a building, a bank that fell) is named under the plot instead of flattening it
      var top = 15, low = -15; on.forEach(function (r) { top = Math.max(top, r.level + r.error); low = Math.min(low, r.level - r.error); t.sats.forEach(function (s) { if (r[s.key] !== null) { top = Math.max(top, r[s.key]); low = Math.min(low, r[s.key]); } }); });
      var far = ld.filter(function (d) { return d.y > top * 1.5 || d.y < low * 1.5; }); ld = ld.filter(function (d) { return far.indexOf(d) < 0; });
      P.far = far.length ? 'Lidar outside the plot: ' + far.map(function (d) { return Math.floor(d.x) + ' ' + signed(d.y, 0) + ' cm'; }).join(', ') + '.' : ''; if (!isModal) $('years-far').textContent = P.far;
      if (ld.length) ds.push({ type: 'scatter', label: 'Lidar height of the ground', data: ld, backgroundColor: '#7a4a12', borderColor: '#fff', pointBorderWidth: 0.8, pointStyle: 'rectRot', pointRadius: 5 * fs, pointHoverRadius: 7 * fs, order: 3, isLidar: true });
    }
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Flooding level of this place in every year');
    container._chart = new Chart(cv, { type: 'scatter', data: { datasets: ds }, options: { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'nearest', intersect: false, axis: 'xy' },
      plugins: { title: { display: true, text: ['Flooding level of every year (cm)', 'against the marsh around and its mean of ' + yearsWord(P.t.spans.long.late)], font: { size: 12 * fs }, color: '#222' },
        legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 7 * fs, boxHeight: 7 * fs, padding: 7 * fs, font: { size: 10.5 * fs }, color: '#333', filter: function (item, data) { return !data.datasets[item.datasetIndex].hide; } } },
        tooltip: { usePointStyle: true, titleFont: { size: 12 * fs }, bodyFont: { size: 12 * fs }, filter: function (item) { return !item.dataset.isBand && !item.dataset.isSpan; },
          callbacks: { title: function (items) { return items.length ? String(Math.floor(items[0].raw.x)) : ''; }, label: function (c) {
            var r = c.dataset.isLine ? rows[c.raw.x - t.first] : null; return c.dataset.label + ': ' + signed(c.raw.y, 1) + (r ? ' \u00b1 ' + r.error.toFixed(1) : '') + ' cm'; } } }, zoom: zoomOptions() },
      scales: { x: { type: 'linear', min: t.first - 1, max: t.last + 1, grid: { color: '#eee' }, ticks: { font: { size: 10.5 * fs }, color: '#555', maxRotation: 0, includeBounds: false, callback: function (v) { return Math.round(v) === v ? String(v) : ''; } } },
        y: { title: { display: true, text: 'cm', font: { size: 11.5 * fs }, color: '#333' }, grid: { color: '#eee' }, ticks: { font: { size: 10.5 * fs }, color: '#555' } } } } });
    cv.addEventListener('dblclick', function () { var c = container._chart; if (c && c.resetZoom) c.resetZoom('none'); });
  }
  function yearsCaption() { var P = yearsPlace; if (P.own) return '3 m pixel at ' + P.lat.toFixed(5) + ', ' + P.lon.toFixed(5) + ' (' + marshWord() + '), PlanetScope alone: ' + trendText(P.t) + (PLANET && PLANET.credit ? ' | ' + PLANET.credit : ''); return '30 m place at ' + P.lat.toFixed(5) + ', ' + P.lon.toFixed(5) + ' (' + marshWord() + ') | ' + ['ten', 'long'].map(function (sp) { return yearsWord(P.t.spans[sp].early) + ' to ' + yearsWord(P.t.spans[sp].late) + ': ' + placeText(P.t, P.k, sp); }).join(' | ') + (P.far ? ' | ' + P.far : ''); }
  function yearsStem() { return 'inundation_viewer_' + (yearsPlace.own ? 'planetscope_' : '') + 'years_' + yearsPlace.lat.toFixed(5) + '_' + yearsPlace.lon.toFixed(5); }
  function expandYears() { if (yearsPlace) openChart({ years: true, draw: function (holder, h) { drawYears(holder, h, 1.5, true); }, caption: yearsCaption(), csv: yearsCSV, png: yearsPNG }); }
  function yearsPNG(holder) { if (yearsPlace) downloadPNG(holder, yearsCaption(), yearsStem() + '.png'); }
  function yearsCSV() {
    if (yearsPlace && yearsPlace.own) {
      var W = yearsPlace, lines = [['first_year', 'last_year', 'middle_of_its_flooded_passes', 'sensors', 'level_cm_against_the_whole_record', 'error_cm', 'line_cm', 'pixel_lat', 'pixel_lon', 'rate_cm_per_decade', 'rate_error', 'class']];
      W.bins.forEach(function (b) { lines.push([b.first, b.last, b.x.toFixed(2), b.kind, b.y.toFixed(1), b.error.toFixed(1), W.line(b.x).toFixed(1), W.lat.toFixed(6), W.lon.toFixed(6), W.t.v.toFixed(1), (W.t.over ? '>=' : '') + W.t.sd.toFixed(1), W.t.strength]); });
      downloadBlob(yearsStem() + '.csv', new Blob([lines.map(function (r) { return r.join(','); }).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' })); return;
    }
    if (!yearsPlace) return; var P = yearsPlace, keys = P.sq.sats.map(function (s) { return s.key; }), f = function (v) { return v === null ? '' : v.toFixed(1); };
    var rows = [['year', 'level_cm_against_mean_of_' + P.t.spans.long.late.join('_'), 'error_cm'].concat(keys.map(function (k) { return YEAR_SATS[k].label.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_alone_cm'; }), ['place_lat', 'place_lon', 'flooding_level_m_navd88', 'flooding_level_from'])];
    yearRows(P).forEach(function (r) { rows.push([r.year, f(r.level), f(r.error)].concat(keys.map(function (k) { return f(r[k]); }), [P.lat.toFixed(6), P.lon.toFixed(6), P.t.ref[P.k] === -32768 ? '' : (P.t.ref[P.k] / 100).toFixed(2), P.t.ref[P.k] === -32768 ? '' : LEVEL_FROM[P.t.ref_from[P.k]]])); });
    downloadBlob(yearsStem() + '.csv', new Blob([rows.map(function (r) { return r.join(','); }).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' }));
  }

  // ---------- downloads ----------
  function fileStem() { return 'inundation_viewer_' + S.sensor + '_' + S.point.lat.toFixed(5) + '_' + S.point.lon.toFixed(5); }
  function downloadCSV() {
    if (!S.series || !view) return;
    var cols = SENSORS[S.sensor].csv || SENSORS[S.sensor].indexes.map(function (b) { return [INDEXES[b].band, b.toLowerCase()]; });       // [stored band, column name]
    var extra = SENSORS[S.sensor].csvExtra || (S.sensor === 'landsat' ? ['wrs_path', 'path'] : ['relative_orbit', 'orbit']), shown = {}, lag = lagMinutes(), info = S.info || {};
    view.pts.forEach(function (q) { shown[q.p.day + '|' + q.p.plat] = q; });
    var rows = [['date', 'time_utc', 'satellite', 'water_level_used_m_navd88', 'delay_min', 'level_at_pass_tide_tables_m', 'level_at_pass_with_weather_effect_m'].concat(cols.map(function (c) { return c[1]; }))
      .concat(gaugeOn() ? ['offset_of_the_pass_taken_out'] : []).concat(['value_plotted', 'month', 'season', extra[0], 'pixel_lat', 'pixel_lon', 'ground_2021_lidar_m', 'shown_in_plot', 'pass_usable'])];
    S.series.pts.forEach(function (p) {
      var q = shown[p.day + '|' + p.plat], x = levelOf(p);
      rows.push([fmtDate(p.ms), fmtUtc(p.sod) + ':' + pad2(p.sod % 60), platLabel(p), x === null || x === undefined ? '' : x.toFixed(3), lag, p.hPred === null ? '' : p.hPred, p.hObs === null ? '' : p.hObs]
        .concat(cols.map(function (c) { var v = p.v[c[0]]; return v === undefined ? '' : +v.toFixed(4); }))
        .concat(gaugeOn() ? [p.hg === null || p.hg === undefined ? '' : +p.off.toFixed(4)] : []).concat([q ? +q.y.toFixed(4) : '', p.month + 1, isPlanet() ? planetSeason(p.month) || 'neither' : SEASONS[seasonOf(p.month)].label.split(' ')[0], p[extra[1]], S.point.lat.toFixed(6), S.point.lon.toFixed(6),
          info.elev === null || info.elev === undefined ? '' : info.elev, q ? 1 : 0, counts(p) ? 1 : 0]));
    });
    var text = rows.map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\n') + '\n';
    downloadBlob(fileStem() + '.csv', new Blob([text], { type: 'text/csv;charset=utf-8' }));
  }
  function downloadPNG(holder, caption, name) {      // the chart on white with a caption line underneath, at three times the screen resolution
    var cv = holder.querySelector('canvas'), chart = holder._chart; if (!cv || !chart) return;
    var keep = chart.options.devicePixelRatio; chart.options.devicePixelRatio = Math.max(3, window.devicePixelRatio || 1); chart.resize();
    var k = cv.width / (cv.clientWidth || cv.width), padPx = Math.round(16 * k), capH = Math.round(24 * k);
    var out = document.createElement('canvas'); out.width = cv.width + 2 * padPx; out.height = cv.height + 2 * padPx + capH; var c = out.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height); c.drawImage(cv, padPx, padPx);
    c.fillStyle = '#555'; c.font = Math.round(11 * k) + 'px Roboto, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.fillText(caption || captionText(), out.width / 2, out.height - padPx / 2, out.width - 2 * padPx);
    chart.options.devicePixelRatio = keep; chart.resize();
    out.toBlob(function (blob) { if (blob) downloadBlob(name || fileStem() + '_' + S.index.toLowerCase() + '.png', blob); }, 'image/png');
  }

  // ---------- controls ----------
  function renderToggles() {
    var sat = $('sat-seg').querySelectorAll('button');
    for (var i = 0; i < sat.length; i++) sat[i].classList.toggle('on', sat[i].dataset.v === S.sensor);
    var seg = $('idx-seg'); seg.innerHTML = '';
    (noPlot() ? [] : SENSORS[S.sensor].indexes).forEach(function (name) {
      var b = el('button'); b.type = 'button'; b.dataset.v = name; b.appendChild(el('b', '', name)); b.appendChild(el('span', '', INDEXES[name].sub));
      if (name === S.index) b.classList.add('on');
      b.addEventListener('click', function () { if (S.index === name) return; S.index = name; S.cut = null; if (S.series) renderAll(); renderToggles(); writeHash(); });
      seg.appendChild(b);
    });
    var idx = INDEXES[S.index] || {};
    $('idx-note').textContent = noPlot() ? 'The passes of this marsh could not be loaded, so no plot can be drawn. A click reads the level of the pixel and, some seconds later, asks for them again.'
      : (idx.note || '') + (isPlanet() && PLANET && S.overlay !== 'level' ? ' ' + (PLANET.credit || PLANET.attribution) : '');      // with its map layer on, the note of the layer carries the line
    $('color-sel').value = S.colorBy;
    $('deseason').checked = S.deseason && !noSeason(idx); $('deseason').disabled = noSeason(idx);
    $('fit-row').hidden = isPlanet();                  // PlanetScope: the fit of its map layer is always drawn, the four general ways are not offered
    var radar = isRadar();                              // radar: "season" becomes the pixel's dry value per orbit, and the 3 x 3 mean is offered
    $('deseason-lab').textContent = radar ? 'Dry value:' : 'Season:';
    $('deseason-text').textContent = radar ? 'take the pixel\'s usual low-water brightness out' : 'take the pixel\'s usual seasonal value out';
    $('deseason-wrap').title = radar ? 'Shows the brightness as a difference from this pixel\'s usual value at low water, worked out for each orbit (the three orbits look down at different angles).'
      : 'Shows the index as a difference from this pixel\'s usual value for the time of year, worked out from its low-water passes.';
    $('avg-row').hidden = !radar; $('avg3').checked = S.avg3;
    $('bad-row').hidden = !(cur && cur.key === S.sensor && cur.meta.check); $('show-bad').checked = S.bad;       // only satellites whose passes are checked
    $('color-sel').options[1].textContent = SENSORS[S.sensor].groupWord || 'Satellite';
    var boxes = $('months').querySelectorAll('input'); for (var k = 0; k < boxes.length; k++) boxes[k].checked = S.months[k];
    var fb = document.querySelectorAll('#iv-fit-row input[type=checkbox]'); for (var f = 0; f < fb.length; f++) fb[f].checked = !!S.fits[fb[f].dataset.fit];
    var cut = $('cut'); cut.value = +cutOff().toFixed(3); $('cut-word').textContent = (idx.up ? 'above ' : 'below ');
    // map layer: a layer is offered when the tables of this marsh and satellite hold it
    var ovb = $('ov-seg').querySelectorAll('button'), hasCells = !!(cur && cur.cells), hasLevel = hasCells && !!cur.cells.start;
    for (var o = 0; o < ovb.length; o++) {
      var kind = ovb[o].dataset.v, hasTrend = hasCells && (!!cur.cells.trend || (cur.key === 'planetscope' && ownTrend())); ovb[o].classList.toggle('on', kind === S.overlay || (kind === 'trend' && isTrend(S.overlay)));
      ovb[o].disabled = !!cur && (kind === 'trend' ? !hasTrend && !changeOf(S.marsh) : (!hasLevel && (kind === 'level' || kind === 'delay')) || (kind === 'delay' && hasCells && !cur.cells.lag));      // the delay is drawn only on pixels with a flooding level; the change is Landsat's and Sentinel-2's
      if (kind === 'trend') ovb[o].title = ovb[o].disabled ? (!PERIODS_OF[cur.key] ? 'Worked out from Landsat and Sentinel-2: switch to one of them' : 'Not worked out for ' + SENSORS[cur.key].name + ' in this marsh') : '';
    }
    $('tr-row').hidden = !isTrend(S.overlay); $('tr-dir').classList.toggle('on', S.overlay === 'dir'); $('tr-cm').classList.toggle('on', S.overlay === 'trend'); $('tr-cm').textContent = yearsView() ? 'cm' : 'cm per decade';
    // which years the change layer compares: all satellites together (the marshes that have it), or the satellite in use alone
    var yrb = $('yr-row').querySelectorAll('button'), sp = span(); $('yr-row').hidden = !(isTrend(S.overlay) && changeOf(S.marsh));
    for (var y = 0; y < yrb.length; y++) { yrb[y].classList.toggle('on', yrb[y].dataset.v === sp); if (yrb[y].dataset.v === 'own') { yrb[y].textContent = SENSORS[S.sensor].name + ' alone'; yrb[y].hidden = !ownTrend(); } }
    $('fade-row').hidden = S.overlay === 'none'; $('fade').value = String(S.fade); $('fade-val').textContent = S.fade + ' %';
    $('su-row').hidden = !isTrend(S.overlay); var sub = $('su-row').querySelectorAll('button');
    for (var u = 0; u < sub.length; u++) {           // the years ask for more than their error: the titles say what
      if (!sub[u].dataset.title) sub[u].dataset.title = sub[u].title;
      sub[u].classList.toggle('on', sub[u].dataset.v === S.sure); sub[u].title = ownView() ? { all: 'Every pixel with a rate', '2': 'Strong and moderate', '3': 'Beyond three times its error, and at most one in ten of its like is chance', unsure: 'The rest: no change shown' }[sub[u].dataset.v] : !yearsView() ? sub[u].dataset.title : { all: 'Every place with a value', '2': 'Strong and moderate', '3': 'Beyond three times its error, and beyond twice whichever satellite is left out',
        unsure: 'Within twice its error, or a change that one satellite alone would make' }[sub[u].dataset.v];
    }
    var hasWeak = hasWeakClass(cur), wkb = $('wk-row').querySelectorAll('button'); $('wk-row').hidden = !(S.overlay === 'level' && hasWeak); for (var w = 0; w < wkb.length; w++) wkb[w].classList.toggle('on', wkb[w].dataset.v === weakNow(cur));      // "Strong" alone is offered where the classes are three
    // the classes mean something else for PlanetScope: strong = its fit explains half of the scatter or more, weak = a clear turn that explains less
    var gauged = hasGauge(), pw = hasWeak && isPlanet() && !gauged, PR = pw ? planetRule() : null, tm = PR && PR.weak ? PR.weak.t_min : 7;
    for (w = 0; w < wkb.length; w++) {
      if (!wkb[w].dataset.label) { wkb[w].dataset.label = wkb[w].textContent; wkb[w].dataset.title = wkb[w].title; }
      wkb[w].textContent = pw && wkb[w].dataset.v === 'no' ? 'Without weak' : wkb[w].dataset.label;
      wkb[w].title = !pw ? wkb[w].dataset.title : wkb[w].dataset.v === 'all' ? 'Every pixel with a flooding level, the weak class included'
        : wkb[w].dataset.v === 'no' ? 'Without the weak class: the pixels whose fit explains half or more of the scatter the dry values leave'
          : 'Only the weak class: a clear turn (its rise is at least ' + tm + ' times its uncertainty) that explains less than half of the scatter';
      if (wkb[w].dataset.v === 'strong') { wkb[w].hidden = !gauged; wkb[w].title = wkb[w].dataset.title; }
      if (gauged) wkb[w].title = { all: 'Every pixel with a flooding level, and why the others have none', no: 'Strong: the fit explains half or more of the scatter and two halves of the passes agree within 10 cm; moderate: one of the two; both with 11 passes or more above the level',
        strong: wkb[w].dataset.title, only: 'A clear turn (its rise is at least 7 times its uncertainty) that does neither, or a level with fewer than 11 passes above it' }[wkb[w].dataset.v];
    }
    // the water level of the plot: PlanetScope offers the marsh gauge as well, where the marsh has one
    var lvs = $('level-sel'), go = lvs.querySelector('option[value=gauge]');
    if (gauged && !go) { go = el('option', '', 'Marsh gauge (the level at the pixel)'); go.value = 'gauge'; lvs.insertBefore(go, lvs.firstChild); } else if (!gauged && go) lvs.removeChild(go);
    lvs.value = gaugeOn() ? 'gauge' : S.level;
    $('color-sel').disabled = changeView() || isPlanet(); $('color-sel').title = isPlanet() ? 'PlanetScope points are colored by the two seasons of its fit' : changeView() ? 'With the change layer on, the points are colored by period' : '';
    var TI = trendIdx(cur ? cur.key : null), lv = TI && TI.levels ? TI.levels : {}, real = function (k) { return lv[k] ? Math.max(0, Math.round((100 - lv[k].of_marked_by_chance_pct) / 10)) : (k === '2' ? 7 : 8); };
    var chance = TI ? Math.round(TI.by_chance_rising_pct + TI.by_chance_falling_pct) : 6, gt = TI ? TI.give_or_take_median_cm : 3.5, yrsT = TI && TI.years ? TI.years : '', sname = SENSORS[cur ? cur.key : S.sensor].name, nper = periods().length === 2 ? 'two' : 'three';
    var showNote = 'Show: "High confidence" keeps the strong and moderate pixels, those beyond twice their uncertainty (about ' + real('2') + ' in 10 of them are real); "Strong" those beyond three times (about ' + real('3') + ' in 10); "Weak" the rest. ' +
      (gt > 8 ? sname + ' has only 11 years: most of what this layer shows for a single pixel is noise. ' : '') + 'Click a pixel to see its passes split into ' + nper + ' periods, each with its own line.';
    $('ov-note').textContent = S.overlay === 'level' ? (cur && !hasLevel ? 'The flooding level is not mapped for this satellite here.'
      : 'Color: the water level at which the readings of a pixel start to change, from all its usable passes. A pixel stays clear when none was found: it does not flood as the satellite passes, floods on too few passes, or does not follow the tide.' +
        (hasWeak ? ' Pixels of the weak class are colored too: a small rise that nearly every pass with higher water shows' + (WEAK[cur.key] && WEAK[cur.key].rule ? ', or a level that passes only a looser rule' : '') + '. Their levels are less exact. "Show" leaves them out or shows them alone.' : ''))
      : S.overlay === 'delay' ? (cur && !hasLevel ? 'The tide delay is drawn only on pixels with a flooding level, and none is mapped for this satellite here.'
        : gauged ? 'Color: how long after the tide station the water gets to this stretch of marsh, from the marsh gauge (PlanetScope, Sentinel-2 and Landsat together, pooled over about 500 m). Only pixels that were seen to flood are colored: those with a flooding level, strong to weak, and those that flood only under the highest tides.'
        : 'Color: how long the tide takes to reach this stretch of marsh, worked out from the pixels within about 1 km that flood often. Only pixels with a flooding level, strong or weak, are colored: where none was found, no delay can be detected either. The plot of a pixel uses the delay of its stretch of marsh unless you pick another.')
        : yearsView() ? 'Color: how much the flooding level of a 30 m place moved against the rest of the marsh, from Landsat, Sentinel-2 and PlanetScope together. Strong: beyond three times its error, and beyond twice whichever satellite is left out; moderate: beyond twice, and beyond once whichever is left out; weak: the rest. Click a place for its level in every year.'
        : ownView() ? 'Color: how fast the flooding level of a 3 m pixel changes against ground of the same height, from PlanetScope alone: a straight line through its years (half of the pixels have ' + planetOwn().bins + ' bins of years or more and an error of ' + (100 * planetOwn().error_m).toFixed(1) + ' cm per decade or less). Strong and moderate pixels lie in patches of ten or more that change the same way. Strong: at most one in ten of its like is chance; moderate: at most one in three; weak: the rest. Click a pixel for its years. ' + PLANET.attribution
        : isTrend(S.overlay) ? (cur && !(cur.cells && cur.cells.trend) ? (!PERIODS_OF[cur.key] ? 'The change is worked out from Landsat (1984 to 2026) and Sentinel-2 (2015 to 2026). Switch to one of them to see it.' : 'The change is not worked out for ' + sname + ' in this marsh: too few of its pixels follow the tide.')
          : S.overlay === 'dir' ? 'Color: the change in flood level of a pixel, ' + sname + ', ' + yrsT + '. Orange-red: floods higher (it takes a higher tide to flood it: accretion does that, and so do plants growing taller or denser). Blue: floods lower. Gray: weak, no change shown. ' +
            'Higher or lower means beyond twice the pixel\'s own uncertainty; about ' + chance + ' in 100 pixels would be marked by chance alone. It is worked out inside each satellite on its own, so a difference between satellites cannot make it. ' + showNote
            : 'Color: the change in flood level of a pixel, ' + sname + ', ' + yrsT + ', in cm per decade (orange-red: floods higher; blue: floods lower). The median uncertainty of a pixel is \u00b1' + gt + ' cm per decade, so read patches, not single squares. ' + showNote)
          : 'Color the pixels by the water level at which they start to flood, by their tide delay, or by the change in that flooding level.';
    if (S.overlay !== 'none' && !yearsView() && cur && cur.grid.gaps) $('ov-note').textContent += ' Plain gray: the data set holds no ' + SENSORS[cur.key].name + ' readings for the pixel. That is a gap in the stored imagery, not a result.';
    if (cur && SENSORS[cur.key].planet && S.overlay === 'level' && cur.meta.planet) {      // PlanetScope: what the layer is made from
      var PM = cur.meta.planet;
      $('ov-note').textContent = 'Color: the water level at which the NDWI of a 3 m PlanetScope pixel starts to rise, from ' + PM.scenes + ' passes of ' + PM.first.slice(0, 4) + ' to ' + PM.last.slice(0, 4) +
        ' (a pass = one satellite on one day). The highest water in them is ' + PM.highest_water_m.toFixed(2) + ' m' + (PM.gauge ? '. Strong: the fit explains half or more of the scatter and two halves of the passes give the same level; moderate: one of the two; weak: a clear turn only, ' + (planetRule() && planetRule().steady ? 'or a small rise that nearly every high-water pass shows, ' : '') + 'or fewer than 11 passes above the level. '
          : '; a pixel that floods higher than that, or shows no clear turn, stays clear. ' + (PM.counts.weak ? 'Weak class: a clear turn (its rise many times its uncertainty) that explains less than half of the scatter; "Show" takes it out. ' : '')) + PLANET.attribution;
    }
    needChange();
    renderLegend();
  }
  function buildControls() {
    var sat = $('sat-seg').querySelectorAll('button');
    for (var i = 0; i < sat.length; i++) (function (b) { b.addEventListener('click', function () { if (b.disabled || (b.dataset.v === S.sensor && cur && cur.key === S.sensor)) return; wanted = false; setSensor(b.dataset.v, S.point || S.place); }); })(sat[i]);
    var mo = $('months');
    MONTHS.forEach(function (m, k) {
      var lab = el('label'), cb = el('input'); cb.type = 'checkbox'; cb.checked = true;
      cb.addEventListener('change', function () { S.months[k] = cb.checked; if (S.series) renderAll(); writeHash(); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(m)); mo.appendChild(lab);
    });
    var quick = document.querySelectorAll('.tp-panel .tp-quick button');
    for (var q = 0; q < quick.length; q++) (function (b) { b.addEventListener('click', function () {
      var kind = b.dataset.m; S.months = MONTHS.map(function (_, k) { return kind === 'all' ? true : kind === 'cold' ? (k >= 9 || k <= 2) : (k >= 3 && k <= 8); });
      if (S.series) renderAll(); renderToggles(); writeHash();
    }); })(quick[q]);
    function redo() { if (S.series) renderAll(); renderToggles(); writeHash(); }       // the plot first: the cut-off box shows what the plot used
    $('avg3').addEventListener('change', function () { S.avg3 = this.checked; redo(); });
    $('show-bad').addEventListener('change', function () { S.bad = this.checked; redo(); });
    $('level-sel').addEventListener('change', function () { S.gauge = this.value === 'gauge' || !hasGauge(); if (this.value !== 'gauge') S.level = this.value; redo(); });
    $('color-sel').addEventListener('change', function () { S.colorBy = this.value; redo(); });
    $('lag-sel').addEventListener('change', function () { S.lag = this.value === 'auto' ? 'auto' : parseInt(this.value, 10); redo(); });
    $('deseason').addEventListener('change', function () { S.deseason = this.checked; S.cut = null; redo(); });
    var fb = document.querySelectorAll('#iv-fit-row input[type=checkbox]');
    for (var f = 0; f < fb.length; f++) (function (cb) { cb.addEventListener('change', function () { S.fits[cb.dataset.fit] = cb.checked; redo(); }); })(fb[f]);
    $('cut').addEventListener('change', function () { var v = parseFloat(this.value); S.cut = isFinite(v) ? v : null; redo(); });
    var ovb = $('ov-seg').querySelectorAll('button');
    for (var o = 0; o < ovb.length; o++) (function (b) { b.addEventListener('click', function () {
      if (!b.disabled && b.dataset.v === 'trend' && ((yearsView() && !CHANGE[S.marsh]) || (ownView() && ownFailed[S.marsh]))) { changeFailed[S.marsh] = ''; ownFailed[S.marsh] = ''; renderLegend(); needChange(); renderYears(); return; }      // the change map did not load: another try
      if (b.disabled || S.overlay === b.dataset.v || (b.dataset.v === 'trend' && isTrend(S.overlay))) return;
      var was = changeView(); S.overlay = b.dataset.v; if (S.series && was !== changeView()) renderAll();      // the plot shows the change lines only while a change layer is on
      layerChanged();
    }); })(ovb[o]);
    function layerChanged() { renderToggles(); scheduleGrid(); drawSelection(); renderYears(); writeHash(); }      // the yearly plot and the outline of its place come and go with the layer
    var yrb = $('yr-row').querySelectorAll('button');
    for (var y = 0; y < yrb.length; y++) (function (b) { b.addEventListener('click', function () { if (span() === b.dataset.v) return; S.span = b.dataset.v; layerChanged(); }); })(yrb[y]);
    [['tr-dir', 'dir'], ['tr-cm', 'trend']].forEach(function (r) { $(r[0]).addEventListener('click', function () { if (S.overlay === r[1]) return; S.overlay = r[1]; renderToggles(); scheduleGrid(); writeHash(); }); });
    var sub = $('su-row').querySelectorAll('button');
    for (var u = 0; u < sub.length; u++) (function (b) { b.addEventListener('click', function () { if (S.sure === b.dataset.v) return; S.sure = b.dataset.v; renderToggles(); scheduleGrid(); writeHash(); }); })(sub[u]);
    var wkb = $('wk-row').querySelectorAll('button');
    for (var w = 0; w < wkb.length; w++) (function (b) { b.addEventListener('click', function () { if (S.weak === b.dataset.v) return; S.weak = b.dataset.v; renderToggles(); scheduleGrid(); writeHash(); }); })(wkb[w]);
    $('fade').addEventListener('input', function () {      // the layer is one image: it is drawn again at once, while the slider moves
      var v = parseInt(this.value, 10); S.fade = isFinite(v) ? Math.max(0, Math.min(100, v)) : LAYER_FADE; $('fade-val').textContent = S.fade + ' %'; drawOverlay(); writeHash();
    });
    $('table-box').addEventListener('toggle', renderTable);
    $('copy-link').addEventListener('click', function () {
      var b = this; writeHash(true);
      navigator.clipboard.writeText(location.href).then(function () { b.textContent = 'Link copied'; setTimeout(function () { b.textContent = 'Copy link to this view'; }, 1500); },
        function () { b.textContent = 'Copy failed'; });
    });
    buildChartArea();
  }
  var shownSensor = null, indexBefore = null;      // the satellite the controls were last set for; the index in use before PlanetScope (which plots NDWI alone) was picked
  function setSensor(key, point) {
    var was = shownSensor; shownSensor = key; S.sensor = key;
    if (!SENSORS[key].planet && was && SENSORS[was].planet && indexBefore && SENSORS[key].indexes.indexOf(indexBefore) >= 0 && S.index !== indexBefore) { S.index = indexBefore; S.cut = null; }      // back from PlanetScope: the index that was in use before
    if (!SENSORS[key].planet) indexBefore = null;
    if (SENSORS[key].indexes.indexOf(S.index) < 0) { if (SENSORS[key].planet) indexBefore = S.index; S.index = SENSORS[key].indexes[0]; S.cut = null; }      // a cut-off in index units means nothing in dB
    // PlanetScope has the flooding level, the tide delay and, in some marshes, the change through the years. A layer it does not have becomes the flooding level; so does no layer when the
    // satellite is picked from another one or has no plots, so that its pixels with a level can be found.
    if (SENSORS[key].planet && S.overlay !== 'level' && (S.overlay === 'none' ? noPlot() || (was && was !== key) : isTrend(S.overlay) && !changeOf(S.marsh))) S.overlay = 'level';
    S.series = null; view = null; S.req++;             // the plot on screen belongs to the other satellite: nothing re-draws it while the new one loads
    var id = S.marsh;
    renderToggles(); status('Loading the ' + SENSORS[key].name + ' grid...', 'busy');
    return loadSensor(key).then(function (sd) {
      if (!active || S.sensor !== key || S.marsh !== id) return;
      cur = sd; gridShown = !gridShown; status(wanted && !PLANET ? 'The data server of PlanetScope has not answered yet. The satellite opens when it does.' : ''); drawGrid(); drawOverlay();      // force the map notes to refresh for the new sensor
      renderToggles();                                                   // the "left out" switch and the map layer depend on the tables just loaded
      var late = waiting; waiting = null;
      if (late) { S.place = null; clearPixel(); pick(late, true); } else if (point) selectAt(point); else clearSelection();
      writeHash();
    }).catch(function (e) { if (active && S.sensor === key && S.marsh === id) {
        waiting = null; status('Could not load the ' + SENSORS[key].name + ' grid (' + e.message + '). Pick the satellite again to retry.', 'err');
        if (SENSORS[key].planet) gone(id, e).then(function (t) { if (t && active && S.sensor === key && S.marsh === id) status(t, 'err'); });
      }
    });
  }

  // ---------- marshes ----------
  function sensorOn(key, id) {                       // does this marsh have tables for this satellite?
    if (!SENSORS[key].indexes.length) return false;
    if (SENSORS[key].planet) return !!(PLANET && PLANET.marshes && PLANET.marshes[id]);
    return id === GREAT ? !!INDEX.sensors[key] : !!(marshOf[id] && marshOf[id].sensors[key]);
  }
  function km2Text(a) { return a >= 0.1 ? a.toFixed(1) : a >= 0.01 ? a.toFixed(2) : 'under 0.01'; }
  // which marsh is in use and where its water level comes from; a marsh is picked on the map (a click inside its outline)
  function renderMarshNote() {
    var M = marshOf[S.marsh], st = stationOf(S.marsh), box = $('marsh-note'); if (!box) return;
    var text = S.marsh === GREAT ? 'North Shore, 37.6 km2. Water level: the tide predicted for Plum Island Sound (NOAA 8441241), with the weather effect measured at Boston.'
      : !M || !st ? '' : M.region + ', ' + km2Text(M.km2) + ' km2. Water level: the tide predicted for ' + st.name + ' (NOAA ' + M.station + ', ' + Math.round(M.station_km) + ' km away), with the weather effect measured at ' +
        st.gauge.replace(/^NOAA \d+ /, '') + '.';
    box.innerHTML = ''; box.appendChild(el('b', '', marshName(S.marsh) + (text ? ': ' : '')));
    box.appendChild(document.createTextNode(text + (MARSH && MARSH.marshes.length ? ' To look at another marsh, click inside its outline on the map.' : '')));
  }
  // switch to a marsh: its outline, the satellites it has, its tables. fit: move the map to it.
  var wanted = false;                                // PlanetScope was asked for before the data server had answered: another satellite stands in, and it opens when the answer comes
  function setMarsh(id, point, fit) {
    if (id !== GREAT && !marshOf[id]) id = GREAT;
    S.marsh = id; var M = marshOf[id]; if (!point) S.place = null;
    if (layers.outline) layers.outline.setStyle(outlineStyle);
    renderSatellites(id);
    // the satellite in use has no tables for this marsh: the first one that has (one very small marsh has Sentinel-2 only)
    if (!sensorOn(S.sensor, id) && SENSORS[S.sensor].planet && !PLANET) wanted = true;
    if (!sensorOn(S.sensor, id)) S.sensor = ['landsat', 'sentinel2', 'sentinel1'].filter(function (k) { return sensorOn(k, id); })[0] || 'landsat';
    renderMarshNote();
    if (fit && M && M.bbox) map.fitBounds([[M.bbox[1], M.bbox[0]], [M.bbox[3], M.bbox[2]]], { maxZoom: 16, animate: false });
    return setSensor(S.sensor, point || null);
  }
  // the satellite buttons: which ones this marsh has, and why the others are off
  function renderSatellites(id) {
    var sat = $('sat-seg').querySelectorAll('button');
    for (var i = 0; i < sat.length; i++) {
      var key = sat[i].dataset.v, on = sensorOn(key, id); sat[i].disabled = !on;
      sat[i].title = on ? '' : key === 'planetscope' ? (PLANET ? 'No PlanetScope cube for this marsh' : 'The data server of PlanetScope did not answer: reload the page to try again') : key === 'sentinel1' ? 'The radar record covers the Great Marsh only' : key === 'sentinel2' ? 'This marsh is not in the 20 m Sentinel-2 record' : 'No record for this marsh';
      var span = sat[i].querySelector('span');           // the second line of the button says why a satellite is off
      if (!sat[i].dataset.label) sat[i].dataset.label = sat[i].dataset.on || span.textContent;
      span.textContent = on ? sat[i].dataset.label : key === 'sentinel1' ? (id === GREAT ? 'radar, in preparation' : 'Great Marsh only') : key === 'planetscope' && !PLANET ? 'server not answering' : 'not for this marsh';
    }
  }
  // the marsh whose outline holds a point, or null
  function inRing(x, y, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function marshHolding(x, y) {
    var found = null;
    (MARSH ? MARSH.marshes : []).some(function (m) {
      var b = m.bbox, g = outlineOf[m.id];
      if (!b || !g || x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
      var polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      var hit = polys.some(function (poly) {
        if (!inRing(x, y, poly[0])) return false;
        for (var k = 1; k < poly.length; k++) if (inRing(x, y, poly[k])) return false;      // in a hole
        return true;
      });
      if (hit) found = m.id;
      return hit;
    });
    return found;
  }
  // A square on the edge of a marsh reaches up to a pixel beyond the outline, so a click just outside every outline
  // is tried again 30 m to each side.
  function marshAt(ll) {
    var x = ll.lng, y = ll.lat, dy = 30 / 111320, dx = dy / Math.cos(y * Math.PI / 180), found = marshHolding(x, y);
    [[dx, 0], [-dx, 0], [0, dy], [0, -dy]].forEach(function (d) { if (found === null) found = marshHolding(x + d[0], y + d[1]); });
    return found;
  }

  // ---------- URL state ----------
  function readHash() {
    var p = new URLSearchParams(location.hash.replace(/^#/, '')), out = {}, c = (p.get('c') || '').split(','), px = (p.get('p') || '').split(',');
    if (c.length === 2 && isFinite(parseFloat(c[0])) && isFinite(parseFloat(c[1]))) { out.lat = parseFloat(c[0]); out.lon = parseFloat(c[1]); }
    if (isFinite(parseFloat(p.get('z')))) out.zoom = parseFloat(p.get('z'));
    if (px.length === 2 && isFinite(parseFloat(px[0])) && isFinite(parseFloat(px[1]))) out.point = { lat: parseFloat(px[0]), lon: parseFloat(px[1]) };
    if (SENSORS[p.get('s')]) out.sensor = p.get('s');
    if (INDEXES[p.get('i')]) out.index = p.get('i');
    if (/^(obs|pred)$/.test(p.get('lv') || '')) out.level = p.get('lv');
    if (/^(season|sat)$/.test(p.get('cb') || '')) out.colorBy = p.get('cb');
    if (/^[01]{12}$/.test(p.get('m') || '')) out.months = p.get('m').split('').map(function (ch) { return ch === '1'; });
    if (/^(fit|fixed)$/.test(p.get('y') || '')) out.yMode = p.get('y');
    if (/^\d{1,3}$/.test(p.get('lag') || '')) out.lag = Math.min(150, parseInt(p.get('lag'), 10));
    if (p.get('ds') === '1') out.deseason = true;
    if (p.get('a3') === '0') out.avg3 = false;
    if (p.get('bad') === '1') out.bad = true;
    if (p.get('f')) { out.fits = {}; Object.keys(FITS).forEach(function (m) { if (p.get('f').indexOf(FITS[m].letter) >= 0) out.fits[m] = true; }); }
    if (isFinite(parseFloat(p.get('cut')))) out.cut = parseFloat(p.get('cut'));
    if (/^\d{1,4}$/.test(p.get('mx') || '')) out.marsh = parseInt(p.get('mx'), 10);
    if (/^(level|delay|dir|trend)$/.test(p.get('ov') || '')) out.overlay = p.get('ov');
    if (/^(2|3|unsure)$/.test(p.get('su') || '')) out.sure = p.get('su');
    if (/^(no|strong|only)$/.test(p.get('wk') || '')) out.weak = p.get('wk');
    if (/^(ten|long)$/.test(p.get('yr') || '')) out.span = p.get('yr'); else if (isTrend(out.overlay)) out.span = 'own';      // a link to the change layer without the years was made before 2026-12-22: the satellite alone
    if (p.get('wg') === '0') out.gauge = false;
    if (/^\d{1,3}$/.test(p.get('tp') || '')) out.fade = Math.min(100, parseInt(p.get('tp'), 10));
    return out;
  }
  // the page address with this tool named in it, so a copied link opens the tool; and the address without it
  function toolUrl(hash) { var q = new URLSearchParams(location.search); q.set('tool', TOOL_ID); return location.pathname + '?' + q.toString() + (hash || ''); }
  function plainUrl() { var q = new URLSearchParams(location.search); q.delete('tool'); var s = q.toString(); return location.pathname + (s ? '?' + s : ''); }
  var hashTimer = null;
  function writeHash(now) {
    if (!active) return;
    function go() {
      if (!active) return;
      var c = map.getCenter(), p = new URLSearchParams();
      if (S.marsh !== GREAT) p.set('mx', String(S.marsh));
      p.set('s', wanted && !PLANET ? 'planetscope' : S.sensor); p.set('i', S.index);
      if (S.overlay !== 'none') p.set('ov', S.overlay);
      if (isTrend(S.overlay) && S.sure !== 'all') p.set('su', S.sure);
      if (yearsView()) p.set('yr', span()); else if (isTrend(S.overlay) && !PLANET && S.span !== 'own') p.set('yr', S.span);      // without the index of the data server the years a link asked for stay in the address
      if (S.overlay === 'level' && cur && weakNow(cur) !== 'all') p.set('wk', weakNow(cur));
      if (!S.gauge) p.set('wg', '0');
      if (S.overlay !== 'none' && S.fade !== LAYER_FADE) p.set('tp', String(S.fade));
      var at = linkPoint(); if (at) p.set('p', at.lat.toFixed(6) + ',' + at.lon.toFixed(6));
      if (S.level !== 'obs') p.set('lv', S.level);
      if (S.lag !== 'auto' && !gaugeOn()) p.set('lag', String(S.lag));
      if (S.deseason) p.set('ds', '1');
      if (!S.avg3 && isRadar()) p.set('a3', '0');
      if (S.bad) p.set('bad', '1');
      var f = Object.keys(FITS).filter(function (m) { return S.fits[m]; }).map(function (m) { return FITS[m].letter; }).join(''); if (f) p.set('f', f);
      if (S.cut !== null) p.set('cut', String(S.cut));
      if (S.colorBy !== 'season') p.set('cb', S.colorBy);
      if (S.months.indexOf(false) >= 0) p.set('m', S.months.map(function (v) { return v ? '1' : '0'; }).join(''));
      if (S.yMode !== 'fit') p.set('y', S.yMode);
      p.set('c', c.lat.toFixed(5) + ',' + c.lng.toFixed(5)); p.set('z', String(map.getZoom()));
      history.replaceState(null, '', toolUrl('#' + p.toString().replace(/%2C/g, ',')));
    }
    clearTimeout(hashTimer); if (now) go(); else hashTimer = setTimeout(go, 150);
  }

  // a handle for the browser console and for tests (the tool itself does not use it)
  window.InundationViewer = { map: map, state: S, active: function () { return active; }, sensor: function () { return cur; }, view: function () { return view; }, selectAt: function (lat, lon) { S.place = null; selectAt({ lat: lat, lon: lon }); },
    cellAt: function (lat, lon) { return cellAt(cur.grid, L.latLng(lat, lon)); }, levelAt: levelAt,
    setMarsh: function (id) { return setMarsh(id, null, true); }, marshAt: function (lat, lon) { return marshAt(L.latLng(lat, lon)); },
    overlay: function () { return cur && S.overlay !== 'none' ? overlayData(cur, S.overlay) : null; }, trendIndex: function (key) { return trendIdx(key); }, weakIndex: function (key) { return WEAK[key || 'landsat'] || null; }, cellInfo: function (lat, lon) { var c = cellAt(cur.grid, L.latLng(lat, lon)); return inMask(cur.grid, c.i, c.j) ? cellInfo(cur, c.i, c.j) : null; },
    change: function () { return CHANGE[S.marsh] || null; }, years: function () { return yearsPlace && !yearsPlace.own ? { place: yearsPlace, rows: yearRows(yearsPlace) } : null; }, own: function () { return yearsPlace && yearsPlace.own ? yearsPlace : null; },
    rateAt: function (lat, lon) { var c = cellAt(cur.grid, L.latLng(lat, lon)); if (!inMask(cur.grid, c.i, c.j)) return null; var k = cellRank(cur.grid, c.i, c.j); return trendOf(cur, k) || { why: cur.cells.trendWhy ? cur.cells.trendWhy[k] : 0 }; }, span: span, planetIndex: function () { return PLANET; },
    noData: function (lat, lon) { var c = cellAt(cur.grid, L.latLng(lat, lon)); return { gap: noData(cur.grid, c.i, c.j), square: inMask(cur.grid, c.i, c.j) }; } };

  // ---------- the tool in the portal ----------
  var listsP = null, outlinesP = null, lastView = null, furniture = [];
  var FRESH = JSON.stringify({ sensor: S.sensor, index: S.index, level: S.level, colorBy: S.colorBy, months: S.months, yMode: S.yMode, lag: S.lag,
    deseason: S.deseason, avg3: S.avg3, bad: S.bad, fits: S.fits, cut: S.cut, marsh: S.marsh, overlay: S.overlay, sure: S.sure, weak: S.weak, fade: S.fade, gauge: S.gauge, span: S.span });       // the settings a link starts from
  var PANEL = [
    '<p class="tp-p">Salt marshes of Massachusetts. Every square on the map is one satellite pixel. ',
    'Click a square to see how wet that pixel looked on each clear pass, plotted against the ',
    'water level at the marsh\'s tide station at that moment.</p> ',
    '<div class="tp-note tp-marsh-note" id="iv-marsh-note"></div> ',
    '<div class="tp-h">Satellite</div> ',
    '<div class="tp-seg" id="iv-sat-seg" role="group" aria-label="Satellite"> ',
    '<button type="button" data-v="landsat"><b>Landsat</b><span>30 m, since 1984</span></button> ',
    '<button type="button" data-v="sentinel2"><b>Sentinel-2</b><span>20 m, since 2015</span></button> ',
    '<button type="button" data-v="planetscope"><b>PlanetScope</b><span>3 m, since 2016</span></button> ',
    '<button type="button" data-v="sentinel1" data-on="10 m radar, since 2015" disabled title="Sentinel-1 radar is being prepared and will be switched on here"><b>Sentinel-1</b><span>radar, in preparation</span></button> ',
    '</div> ',
    '<div class="tp-h">What to plot</div> ',
    '<div class="tp-seg" id="iv-idx-seg" role="group" aria-label="What to plot"></div> ',
    '<div class="tp-note" id="iv-idx-note"></div> ',
    '<div class="tp-h">Map layer</div> ',
    '<div class="tp-seg" id="iv-ov-seg" role="group" aria-label="Map layer"> ',
    '<button type="button" data-v="none"><b>None</b><span>squares only</span></button> ',
    '<button type="button" data-v="level"><b>Flooding level</b><span>water level at which a pixel floods</span></button> ',
    '<button type="button" data-v="delay"><b>Tide delay</b><span>minutes behind the tide station</span></button> ',
    '<button type="button" data-v="trend"><b>Change</b><span>through the years</span></button> ',
    '</div> ',
    '<div class="tp-row" id="iv-yr-row" hidden> ',
    '<span class="tp-small">Years:</span> ',
    '<span class="tp-pick"> ',
    '<button type="button" class="small" data-v="ten" title="All satellites together, 30 m">Last ten years</button> ',
    '<button type="button" class="small" data-v="long" title="All satellites together, 30 m">Since 1984</button> ',
    '<button type="button" class="small" data-v="own">This satellite alone</button> ',
    '</span> ',
    '</div> ',
    '<div class="tp-row" id="iv-tr-row" hidden> ',
    '<span class="tp-small">Show as:</span> ',
    '<span class="tp-pick"> ',
    '<button type="button" class="small" id="iv-tr-cm">cm per decade</button> ',
    '<button type="button" class="small" id="iv-tr-dir">Floods higher / lower</button> ',
    '</span> ',
    '</div> ',
    '<div class="tp-row" id="iv-su-row" hidden> ',
    '<span class="tp-small">Show:</span> ',
    '<span class="tp-pick"> ',
    '<button type="button" class="small" data-v="all" title="Pixel rich: every pixel with a result">All</button> ',
    '<button type="button" class="small" data-v="2" title="Strong and moderate: pixels whose change is beyond twice their own uncertainty">High confidence</button> ',
    '<button type="button" class="small" data-v="3" title="Only pixels whose change is beyond three times their own uncertainty">Strong</button> ',
    '<button type="button" class="small" data-v="unsure" title="Only pixels whose change is within twice their own uncertainty">Weak</button> ',
    '</span> ',
    '</div> ',
    '<div class="tp-row" id="iv-wk-row" hidden> ',
    '<span class="tp-small">Show:</span> ',
    '<span class="tp-pick"> ',
    '<button type="button" class="small" data-v="all" title="Every pixel with a flooding level, the weak class included">All</button> ',
    '<button type="button" class="small" data-v="no" title="Without the weak class: the pixels that pass the rule of the state-wide run (a rise of 0.25 MNDWI and R\u00b2 of 0.25)">Strong and moderate</button> ',
    '<button type="button" class="small" data-v="strong" title="Only the strong pixels: the fit explains half or more of the scatter, two halves of the passes give the same level within 10 cm, and 11 passes or more are above it">Strong</button> ',
    '<button type="button" class="small" data-v="only" title="Only the weak class: a small rise that nearly every pass with higher water shows, or a level that passes only the looser rule">Weak</button> ',
    '</span> ',
    '</div> ',
    '<div class="tp-row tp-fade-row" id="iv-fade-row" hidden> ',
    '<label class="tp-lab" for="iv-fade">Transparency:</label> ',
    '<input type="range" id="iv-fade" min="0" max="100" step="5" value="15" title="How see-through the map layer is: 0 % hides the picture under it, 100 % hides the layer"> ',
    '<span class="tp-small" id="iv-fade-val">15 %</span> ',
    '</div> ',
    '<div class="tp-note" id="iv-ov-note"></div> ',
    '<div class="tp-thin navy"></div> ',
    '<div class="tp-prompt" id="iv-prompt">Click a square inside a marsh outline</div> ',
    '<div class="tp-status" id="iv-status"></div> ',
    '<div id="iv-years" hidden><div id="iv-years-info"></div><div id="iv-years-chart"></div><div id="iv-years-far" class="tp-small"></div></div> ',
    '<div id="iv-result" hidden> ',
    '<div id="iv-pixel-info"></div> ',
    '<div class="tp-filters"> ',
    '<div class="tp-row"> ',
    '<label class="tp-lab" for="iv-level-sel">Water level:</label> ',
    '<select id="iv-level-sel"> ',
    '<option value="obs">Tide tables + measured weather effect</option> ',
    '<option value="pred">Tide tables only</option> ',
    '</select> ',
    '</div> ',
    '<div class="tp-row"> ',
    '<label class="tp-lab" for="iv-lag-sel">Tide delay:</label> ',
    '<select id="iv-lag-sel" title="The marsh does not feel the tide at the same moment as the station at the mouth of the Sound. The plot uses the water level this long before the satellite passed; the radar\'s own estimate can also be a few minutes after."></select> ',
    '</div> ',
    '<div class="tp-row"> ',
    '<label class="tp-lab" for="iv-color-sel">Color by:</label> ',
    '<select id="iv-color-sel"> ',
    '<option value="season">Season</option> ',
    '<option value="sat">Satellite</option> ',
    '</select> ',
    '</div> ',
    '<div class="tp-row"> ',
    '<span class="tp-lab">Months:</span> ',
    '<span class="tp-quick"> ',
    '<button type="button" class="x" data-m="all">All</button> ',
    '<button type="button" class="x" data-m="cold" title="October to March: the months when the marsh surface can be under water as the satellite passes">Oct-Mar</button> ',
    '<button type="button" class="x" data-m="warm" title="April to September">Apr-Sep</button> ',
    '</span> ',
    '</div> ',
    '<div class="tp-months" id="iv-months"></div> ',
    '<div class="tp-row" id="iv-bad-row" hidden> ',
    '<span class="tp-lab">Left out:</span> ',
    '<label class="tp-check" title="Passes in which ground that never floods read wrong (snow, ice, haze, or cloud the screening missed) are left out of the plot and the fits. Ticked, they are drawn as gray crosses; the fits still leave them out."><input type="checkbox" id="iv-show-bad"> show the passes with snow, ice or haze</label> ',
    '</div> ',
    '<div class="tp-row"> ',
    '<span class="tp-lab" id="iv-deseason-lab">Season:</span> ',
    '<label class="tp-check" id="iv-deseason-wrap" title="Shows the index as a difference from this pixel\'s usual value for the time of year, worked out from its low-water passes."><input type="checkbox" id="iv-deseason"> <span id="iv-deseason-text">take the pixel\'s usual seasonal value out</span></label> ',
    '</div> ',
    '<div class="tp-row" id="iv-avg-row" hidden> ',
    '<span class="tp-lab">Graininess:</span> ',
    '<label class="tp-check" title="A single radar pixel is grainy (speckle). Ticked, the value is the average of the square you clicked and the eight around it."><input type="checkbox" id="iv-avg3" checked> average the 3 x 3 squares around it</label> ',
    '</div> ',
    '<div class="tp-row tp-fit-row" id="iv-fit-row"> ',
    '<span class="tp-lab">Flooding point:</span> ',
    '<span class="tp-fit-opts"> ',
    '<label class="tp-check" title="A flat line, then a sloping one: the break is the water level at which the square starts to respond."><input type="checkbox" data-fit="hinge"> start of the change</label> ',
    '<label class="tp-check" title="An S-shaped curve: the level at the middle of the change."><input type="checkbox" data-fit="sigmoid"> S-curve</label> ',
    '<label class="tp-check" title="One jump in the average: the level that best splits low from high values."><input type="checkbox" data-fit="step"> single step</label> ',
    '<label class="tp-check" title="Each pass counts as flooded or dry by the cut-off; the level at which a pass is as likely flooded as dry."><input type="checkbox" data-fit="logit"> crossing a cut-off: flooded <span id="iv-cut-word">above </span><input type="number" id="iv-cut" step="0.05" aria-label="Index cut-off for flooded"></label> ',
    '</span> ',
    '</div> ',
    '</div> ',
    '<div id="iv-chart"></div> ',
    '<div id="iv-fit-table" class="tp-fit-table"></div> ',
    '<div id="iv-chart-time"></div> ',
    '<details class="tp-details" id="iv-table-box"> ',
    '<summary>Table of the plotted points</summary> ',
    '<div id="iv-table"></div> ',
    '</details> ',
    '</div> ',
    '<div class="tp-thin light"></div> ',
    '<details class="tp-details" id="iv-about"> ',
    '<summary>About these data</summary> ',
    '<p><b>The plot.</b> Each point is one clear satellite pass over the square you clicked. Left to right is the ',
    'water level at the marsh\'s tide station when the satellite passed; up and down is the index of that square on ',
    'that pass. A square that floods should climb toward the right.</p> ',
    '<p><b>Marshes.</b> The tool started on the Great Marsh and now holds every salt marsh complex of Massachusetts ',
    '(outlines of the MassMarsh project). Click inside the outline of a marsh to switch to it. Landsat and ',
    'Sentinel-2 cover all of them (one very small marsh has no Landsat record); the radar covers the Great Marsh ',
    'only. Marshes other than the ',
    'Great Marsh are numbered, not named. Small tides (south and east of the Cape) flood few pixels as a ',
    'satellite passes, so fewer pixels there show a flooding level.</p> ',
    '<p><b>Water level.</b> The tide predicted by NOAA for the nearest station on the marsh\'s own stretch of coast, ',
    'as height above the NAVD88 survey datum (the station is named at the top of this panel; for the Great Marsh it ',
    'is Plum Island Sound, station 8441241). By default the plot also adds how far the measured level at the ',
    'Boston gauge (Woods Hole for Nantucket Sound, Buzzards Bay and the islands) was from its own prediction at ',
    'that moment, which brings in storm surge and wind. It is the level at the station, not the depth of water ',
    'standing on that square. The dashed lines mark mean sea level and mean high water at the station. Most ',
    'stations are not tied to the survey datum themselves and take the mean sea level of a tied station on the ',
    'same water, and the tide inside a marsh can be larger or smaller than at its station: compared with lidar, ',
    'the levels of a whole marsh can sit up to a few decimeters high or low. Differences over time within one ',
    'marsh are not affected.</p> ',
    '<p><b>Map layers.</b> "Flooding level" colors every pixel by the water level at which its readings start ',
    'to change, worked out from all its usable passes (the same calculation as "start of the change" in the ',
    'plot, run for every pixel of the state). "Tide delay" colors the pixels that have a flooding level by their ',
    'delay. Pixels without a flooding level stay clear in both layers: where no flooding level was found, no ',
    'delay can be detected either. The level colors span the top 0.6 m of the marsh (flats and creek edges, which flood far lower, all ',
    'take the lightest color); the delay colors span the delays found in the marsh. Checked against lidar on pixels ',
    'without a mapped pool, creek or ditch, the flooding level follows the ground height one to one, with a ',
    'scatter of about 8 cm inside a marsh.</p> ',
    '<p><b>Weak flooding levels (Landsat, Sentinel-2).</b> A pixel without a clear level can still show a small rise that nearly ',
    'every pass with higher water shares: six passes or more above the level, at least two in three of them wetter than the ',
    'usual dry reading of their month. For Landsat the class also holds levels that pass only a looser rule (a rise of 0.15 ',
    'MNDWI and R\u00b2 of 0.15, where the others pass 0.25 and 0.25).<span id="iv-weak-share"></span> "Show" leaves them ',
    'out or shows them alone.</p> ',
    '<p><b>Change through the years.</b> In the six larger marshes from Salisbury to Cape Ann the layer compares years, from ',
    'Landsat, Sentinel-2 and PlanetScope together, at 30 m: the flooding level of the last three years against that of ten years ',
    'ago, and of the last ten years against 1984-1995, in cm. It is the change against the marsh around the place (about 1 km) ',
    'and the marsh as a whole: what they do together, sea level included, is not in it. Strong: beyond three times its error, and beyond twice whichever satellite is left out. Moderate: beyond ',
    'twice, and beyond once whichever is left out. Weak: the rest. "By chance" is how many the same rule marks when every ',
    'satellite looks at a different place. A click plots the level of every year with its error, what each satellite read ',
    'on its own, and the height of the ground in the lidar surveys. The dots of each satellite and the lidar of 2021 are set on ',
    'the line: only their ups and downs count.</p> ',
    '<p><b>Change, PlanetScope alone.</b> In the same six marshes, for every 3 m pixel: a straight line through ',
    'the flooding levels of all years from 2016 to 2026 at once, in cm per decade against ground of the same height in the same marsh. The plot shows the years ',
    'behind it, a year on its own wherever it has enough high-water passes; the years since 2021 hold most of the images and ',
    'about three quarters of the weight. A mark is a patch: ten pixels or more that touch each other and change the same way. ',
    'Strong: at most one in ten of its like is chance; moderate: at most one in three. On the marsh platform no change stands out from chance: all marks are patches of lower ground. Every season has its own rise, because grass standing in the water hides it in summer. The images lie up to ',
    '2 m beside each other; each reading is moved to where the mean of all images lies, and on a creek bank the error includes ',
    'what a sideways move of 0.4 m in ten years would make. Where many pixels of a 30 m place are strong or moderate, Sentinel-2 ',
    'on its own finds the same direction at 2 of 3 places and about half the rate: trust the direction more than the number. ',
    'New images can move a pixel near a limit into another class: with the images of November 2026 added, about 90 % of the ',
    'strong or moderate pixels stayed so, practically all in the same direction. ',
    'It is mostly not ground building up or wearing away. Between the lidar surveys of 2014 and 2021 the ground moved by more ',
    'than 10 cm at 43 % of the strong pixels (the same way at 68 % of those), at 18 % of the moderate ones (61 %) and at 10 % of ',
    'the weak ones. Plants and drainage explain more of it: at 3 of 4 marked places Sentinel-2, looking at the marsh without ',
    'water on it, shows denser plants or drier ground than in 2021 where it floods higher, barer or wetter ground where it ',
    'floods lower. PlanetScope sees plants more than the other two satellites do, because it has no short-wave infrared band.</p> ',
    '<p><b>Change, one satellite alone.</b> The layer of every other marsh, and of these six under "Landsat alone" and ',
    '"Sentinel-2 alone". For every Landsat or Sentinel-2 pixel that follows the tide, the tool works out the change in the ',
    'water level at which it floods, in cm per decade: Landsat over 1984 to 2026, Sentinel-2 over 2015 to 2026 (October ',
    'to March passes). The change is fitted inside each satellite on its own (Landsat 5, 7, 8 and 9; Sentinel-2A and 2B) ',
    'and then combined, so that a difference between satellites cannot make it. "Floods higher" means it takes a higher ',
    'tide to flood the pixel than it used to: accretion does that, and so do plants that grew taller or denser; the two ',
    'cannot be told apart here. Each pixel has an uncertainty, measured by shuffling the years of the passes: typically ',
    '\u00b13.5 cm per decade for Landsat and \u00b115 for Sentinel-2. A pixel is strong when its change is beyond three times its own ',
    'uncertainty, moderate beyond twice, weak otherwise. The layer opens on the cm per decade themselves, to be read in ',
    'patches; the other view marks a pixel as flooding higher or lower only when it is strong or moderate. "Show" ',
    'picks the pixels: all of them, high confidence (strong and moderate), strong, or weak. For Landsat about 7 in 10 of ',
    'the high-confidence pixels are real and about 8 or 9 in 10 of the strong ones. For Sentinel-2, with only 11 years, it ',
    'is about 3 in 10: chance alone marks nearly as many, so its layer is mostly noise for now. With this layer on, the ',
    'plot of a clicked pixel splits its passes into periods (Landsat: 1984 to 1997, 1998 to 2011, 2012 to 2026; ',
    'Sentinel-2: 2015 to 2020, 2021 to 2026) and draws the start of flooding of each as a line of its own color (dashed and called tentative when ',
    'the break has only 3 to 5 passes above it or a little too much scatter; where a period has no line, the pixel information says why), so a ',
    'shift can be seen. From Landsat, all marshes together, the marsh surface floods higher by 2.7 \u00b1 0.6 cm per decade, ',
    'in 60 of 67 marshes, while the sea rose 4.7. Open water and ground the tide never reaches read ',
    'the same through the years, so it is not a change in the satellites. The size differs by satellite (Landsat 5 +3.8, ',
    'Landsat 7 +2.3, Landsat 8 and 9 +0.3), so treat it as a first result.</p> ',
    '<p><b>Plain gray pixels.</b> Marsh pixels for which the data set holds no readings of the chosen ',
    'satellite at all. Nothing can be said about them: it is a gap in the stored imagery, not a pixel that does ',
    'not flood. For both satellites that is under 1 % of the marsh pixels: squares on the rim of an outline, ',
    'nearly all single. A click on such a pixel says so. Until 8 December 2026 Sentinel-2 lacked nearly one ',
    'marsh pixel in five, because its imagery had been downloaded around clusters of pools only; the missing ',
    'ground was downloaded and added that day.</p> ',
    '<p><b>Levels before 7 December 2026.</b> Until then this tool showed the tide about 30 % too small: the ',
    'prediction had been converted with the datums of a station far up the Merrimack River, where the tide is ',
    'much smaller. Levels were pulled toward 1.36 m (a level shown as 1.0 m was really about 0.7 m; one shown as ',
    '1.9 m was really about 2.0 m). The time delays were not affected.</p> ',
    '<p><b>Tide delay.</b> A marsh fills later than the water at its tide station: the tide takes time to ',
    'travel up the creeks. The delay of a square is the time shift that fits the readings of the squares within ',
    'about 1 km of it best, worked out from the squares that flood often (wet on 15 passes or more), Landsat ',
    'and Sentinel-2 together. The plot uses the water level that long before the pass. In the Great Marsh it ',
    'runs from about 10 minutes near the mouth to 25 to 40 minutes far up the creeks; in most marshes it is ',
    'under 45 minutes, and it is long only where the tide station lies outside the marsh\'s own water (Pleasant ',
    'Bay behind Chatham, for one). Until 7 December 2026 the tool showed delays of 60 to 100 minutes on high ',
    'marsh far from the mouth. Those came from squares that are seldom flooded: a satellite mostly catches ',
    'them wet after a high water, when water is still standing on the marsh, and a long delay stood in for ',
    'that. Tested against lidar, the short delay places the flooding level as well or better. You can change ',
    'the delay or switch it off. The radar (Sentinel-1) has a delay of its own, worked out from its own ',
    'passes: near the mouth it follows the tide up to 15 minutes ahead of the station (the plot then uses the ',
    'level a few minutes after the pass), far up the creeks 15 minutes behind.</p> ',
    '<p><b>Ground height.</b> The brown line is the average height of the square in the 2021 lidar survey. Lidar ',
    'reads a little high in dense grass, and a square with a pool, creek or ditch is partly lower than its average.</p> ',
    '<p><b>Flooding point.</b> Four ways of marking the water level at which the square turns wet. In a comparison ',
    'over the whole marsh the start of the change sat about 0.08 m below the lidar ground height, the same at ',
    'every ground height (lidar reads a little high in grass), and the level at which MNDWI crosses zero about ',
    '0.2 m above it; the S-curve and the single step need the square to go fully under water, which high ',
    'squares rarely do. A method is marked "not reliable" when the square has too few flooded passes for it.</p> ',
    '<p><b>Passes left out.</b> Snow, ice and haze can look like water to these indexes, and the automatic cloud ',
    'and snow screening does not catch all of it. Ground between 1.9 and 3.0 m high, which the tide never reaches, ',
    'gives it away: for every Landsat and Sentinel-2 pass the tool compares what that ground reads with what it ',
    'usually reads in that month, and leaves the pass out when they differ by more than 0.10, or when too little ',
    'of that ground was clear to tell. That takes out about a quarter of the Landsat passes and a sixth of the ',
    'Sentinel-2 passes, most of them in winter, and with them most of what used to look like flooding on high ',
    'ground. "Show the passes with snow, ice or haze" draws them as gray crosses; the fits never use them. ',
    'Outside the Great Marsh a single marsh rarely has enough such ground, so the ground of all marshes on the ',
    'same stretch of coast is pooled (from 1.5 m up where the tide is small); the Sentinel-2 passes of the ',
    'island marshes could not be checked.</p> ',
    '<p><b>Index values outside -1 to 1.</b> An index of this kind cannot lie outside -1 to 1. The stored imagery ',
    'holds a few such values all the same (about 2 in 1,000 Landsat readings, most of them of a flooded pixel; none ',
    'for Sentinel-2): one of the two bands of the index reads below zero there. Since 10 December 2026 they are ',
    'read as -1 or +1, in the plots and in the flooding levels and their change.</p> ',
    '<p><b>Winter points.</b> Ice that a winter tide leaves on the marsh itself is not caught by that check. The ',
    'marsh surface is only under water as the satellites pass (mid-morning) between October and March, so most ',
    'high-water points are cold-season points. The season colors and the month boxes are there to check them.</p> ',
    '<p><b>Landsat squares.</b> They are drawn where the satellite\'s pixels really are. The stored series sit on a ',
    'grid half a pixel away from the real pixels; compared with the original scenes, a stored value belongs to ',
    'the pixel 15 m east and 15 m south of its grid position. Images of Landsat path 11 that reached the series ',
    'through its second or third image of an orbit (rows 31 and 32) are stored one pixel too far south: south of ',
    'about Boston that is every path 11 pass. In the Great Marsh the few such passes are left out; in the other ',
    'marshes the tool reads them from the neighboring stored pixel, so every point of a plot is the same piece ',
    'of ground. Squares on the southern edge of a marsh have no such neighbor and show fewer passes.</p> ',
    '<p><b>Sentinel-2 squares.</b> 20 m for now (the 10 m bands averaged to 20 m); a 10 m version is being ',
    'prepared. Passes with less than 90 % of the marsh pixels of a 30 km tile clear are left out (counted on the ',
    'ground the record held before 8 December 2026, when the rest of the marsh was added).</p> ',
    '<p><b>Season.</b> A square\'s dry value changes through the year as plants green up and die back. The season ',
    'switch shows the index as a difference from the square\'s usual value for the time of year (from its passes ',
    'below mean sea level). It helps MNDWI and low squares; it is not a general improvement.</p> ',
    '<p><b>TMII.</b> The Tidal Marsh Inundation Index was built for MODIS; Landsat and Sentinel-2 lack one of its ',
    'bands, so the nearest ones stand in and the published 0.2 line is a guide, not a calibrated limit here.</p> ',
    '<p><b>Sentinel-1 (radar).</b> Radar works day and night and through cloud, so it has passes in every season, on ',
    'rising and on falling tides. It has no water index: the plot shows how bright the square looks to the radar, in ',
    'decibels. VH is the useful channel. Standing plants keep it bright, and it drops by about 8 decibels once they ',
    'are under half a meter of water. VV barely responds. A single radar pixel is grainy, so by default the value ',
    'is the average of the 3 x 3 squares around the one you clicked. The three orbits look down at different angles ',
    'and read a little differently; the dry-value switch takes each orbit\'s usual low-water brightness out. The ',
    'radar passes near 5:50 am and 5:40 pm, when only small high tides occur on this coast, so squares above about ',
    '1.3 m rarely show flooding in the radar record.</p> ',
    '<p><b>PlanetScope.</b> 3 m pixels, for the marshes the project holds scenes of (elsewhere its button is off). A pass ',
    'is one satellite on one day. It has no shortwave infrared band, so its index is NDWI. The dry value of NDWI differs from ',
    'month to month and between the 8-band satellites (since 2020) and the older 4-band ones, so the fit gives each month and ',
    'kind a dry value of its own and all of them one flooding level and one rise: the line of the plot, which is also the ',
    'calculation of its map layer.</p> ',
    '<p><b>Strong, moderate, weak (PlanetScope).</b> In the six marshes with the marsh gauge (below). Strong: the fit explains half or ',
    'more of the scatter, and two halves of the passes give the level within 10 cm of each other. Moderate: one of the two. ',
    'Weak: a clear turn only, fewer than 11 passes with the water above the level, or a small rise that at least two in three of the ',
    'passes with higher water show. Where the water was above the level too seldom to place it, the pixel ',
    'floods only under the highest tides. A pixel without a level says why. The other marshes have one fit from fewer passes or on ',
    'less ground: a level where the fit explains half or more of the scatter, and a weak class where it explains less.</p> ',
    '<p><b>Marsh gauge.</b> In the larger marshes the water level of a PlanetScope pass is not the one of the tide station but the ',
    'one at the pixel. For every 250 m of marsh the tool finds how high the water must have stood on each pass for the pixels ',
    'around it to read as they did, from PlanetScope, Sentinel-2 and Landsat; that gives the tide delay of the place and what ',
    'the tide tables miss there. Three creek loggers agree with its delay to within 6 minutes. The other marshes keep the ',
    'level of the station and the delay of the Sentinel-2 pixel.</p> ',
    '<p><b>Sources.</b> Landsat Collection 2 and Sentinel-2 surface reflectance, from the MassMarsh pixel series ',
    '(UMass Amherst); Sentinel-1 radar (Copernicus, ground-range detected scenes); PlanetScope surface reflectance ',
    '(Planet Labs PBC, through its Education and Research Program and the NASA Commercial SmallSat Data Acquisition ',
    'Program; derived values only); NOAA CO-OPS tide predictions and water levels.</p> ',
    '</details> ',
    '<div class="tp-row tp-foot"> ',
    '<button type="button" class="small" id="iv-copy-link">Copy link to this view</button> ',
    '</div> '
  ].join('');
  // PlanetScope: its index comes from the data server and is never cached, so a new marsh or a new build of a marsh needs no new page. The index names for every
  // marsh the folder of its build in use; its level image, pass table and blocks lie in it. Without an answer within 8 s the satellite is not offered.
  function loadPlanetIndex() {
    var ask = getJSON(PLANET_HOST + PLANET_INDEX + '?t=' + Date.now(), { cache: 'no-store' }).then(function (idx) { return idx && idx.format >= 3 && idx.marshes ? idx : null; });
    ask.then(function (idx) { if (idx && MARSH && !PLANET) { PLANET = idx; if (active && cur) { renderSatellites(S.marsh); if (isTrend(S.overlay)) { drawSelection(); renderYears(); } renderToggles(); scheduleGrid(); if (wanted) { wanted = false; if (sensorOn('planetscope', S.marsh)) setSensor('planetscope', S.point || S.place); } } } }).catch(function () { /* said below */ });      // a late answer still counts
    return Promise.race([ask, new Promise(function (res) { setTimeout(function () { res(null); }, 8000); })]).catch(function () { return null; });
  }
  // index.json: the Great Marsh tables. m/marshes.json: the other marshes; without it the tool is the Great Marsh alone.
  // the help text: how many pixels the weak class adds and how exact it is, from the tables themselves
  function weakShare() {
    var at = $('weak-share'), out = []; if (!at) return;
    [['landsat', 'Landsat'], ['sentinel2', 'Sentinel-2']].forEach(function (q) {
      var W = WEAK[q[0]], w = W && W.within_15cm_of_lidar_pct; if (!w || !W.level_pixels) return;
      out.push(Math.round(100 * W.pixels / W.level_pixels) + ' % more pixels for ' + q[1] + ' (' + (w.weak || w.upturn) + ' % of them within 15 cm of the lidar ground, ' + w.run + ' % of the others)');
    });
    at.textContent = out.length ? ' They are less exact and add ' + out.join(' and ') + '.' : '';
  }
  function loadLists() {
    if (!listsP) listsP = Promise.all([getJSON(DATA + 'index.json', { cache: 'no-cache' }), getJSON(MDATA + 'marshes.json', { cache: 'no-cache' }).catch(function () { return null; }),
      getJSON(MDATA + 'trend_landsat_index.json', { cache: 'no-cache' }).catch(function () { return null; }), getJSON(MDATA + 'trend_sentinel2_index.json', { cache: 'no-cache' }).catch(function () { return null; }),
      getJSON(MDATA + 'weak_landsat_index.json', { cache: 'no-cache' }).catch(function () { return null; }), getJSON(MDATA + 'weak_sentinel2_index.json', { cache: 'no-cache' }).catch(function () { return null; }),
      loadPlanetIndex()]).then(function (r) {
      INDEX = r[0]; MARSH = r[1] || { generated: INDEX.generated, marshes: [], stations: {} }; TRENDS = { landsat: r[2], sentinel2: r[3] }; WEAK = { landsat: r[4], sentinel2: r[5] }; PLANET = r[6]; weakShare();
      MARSH.marshes.forEach(function (m) { marshOf[m.id] = m; });
    }).catch(function (e) { listsP = null; throw e; });
    return listsP;
  }
  function loadOutlines() {                          // the outlines are a guide only: null when they cannot be read
    if (!outlinesP) outlinesP = (MARSH.marshes.length ? getJSON(MDATA + 'outlines.geojson?v=' + encodeURIComponent(MARSH.generated)) : Promise.reject(new Error('no list')))
      .catch(function () { return getJSON(DATA + 'complex_' + INDEX.complex + '.geojson?v=' + encodeURIComponent(INDEX.generated)); })
      .then(function (fc) { fc.features.forEach(function (f) { if (f.properties && f.properties.id !== undefined) outlineOf[f.properties.id] = f.geometry; }); return fc; })
      .catch(function () { outlinesP = null; return null; });
    return outlinesP;
  }
  function mapNote(cls, id) { var d = el('div', cls); d.id = 'iv-' + id; d.hidden = true; map.getContainer().appendChild(d); furniture.push(d); return d; }
  // the marsh of an area picked in another tool of the portal (the tool switcher): its complex, or the marsh at its middle
  function marshOfSelection(sel) {
    var ids = (sel && sel.complexIds) || [];
    for (var i = 0; i < ids.length; i++) if (ids[i] === GREAT || marshOf[ids[i]]) return ids[i];
    if (sel && sel.bbox) { var m = marshAt(L.latLng((sel.bbox[1] + sel.bbox[3]) / 2, (sel.bbox[0] + sel.bbox[2]) / 2)); if (m !== null) return m; }
    return S.marsh;
  }
  // Put the tool on screen. sel: the area picked in another tool when the tool switcher brought the user here (the
  // portal then moves the map to that area itself); null from the landing page or a link.
  function start(sel) {
    if (active) clear();
    active = true; wanted = false; var run = ++session; MM.S.step = 2; MM.S.activeTool = TOOL_ID;
    MM.clearSide(); MM.titlePanel('Inundation Viewer', 'experimental');
    if (sel) MM.addSwitcher(TOOL_ID);
    MM.add(el('div', 'tp-panel')).innerHTML = PANEL;
    MM.backButton(function () { MM.showLanding(); });
    mapNote('tp-hint', 'map-hint'); mapNote('tp-cap', 'map-cap');
    var lg = mapNote('tp-legend', 'map-legend'); L.DomEvent.disableClickPropagation(lg); L.DomEvent.disableScrollPropagation(lg);
    gridPane.style.display = ''; ovPane.style.display = '';
    scaleCtl.addTo(map);
    var linked = !sel && location.hash.length > 1, h = linked ? readHash() : {};
    if (linked) {                                    // a link says everything: start from the plain settings, then what it names
      var fresh = JSON.parse(FRESH); Object.keys(fresh).forEach(function (k) { S[k] = fresh[k]; });
      S.cell = null; S.point = null; S.place = null; S.info = null;
      ['sensor', 'index', 'level', 'colorBy', 'months', 'yMode', 'lag', 'deseason', 'avg3', 'bad', 'fits', 'cut', 'overlay', 'sure', 'weak', 'fade', 'gauge', 'span'].forEach(function (k) { if (h[k] !== undefined) S[k] = h[k]; });
    }
    if (!sel) {
      var v = h.lat !== undefined ? { lat: h.lat, lon: h.lon, zoom: h.zoom || DEFAULT_VIEW.zoom } : !linked && lastView ? lastView : DEFAULT_VIEW;
      map.setView([v.lat, v.lon], v.zoom, { animate: false });
    }
    bindMap(true); buildControls(); status('Loading...', 'busy');
    loadLists().then(function () {
      if (!active || run !== session) return null;
      var op = loadOutlines().then(function (fc) {
        if (fc && active && run === session && !layers.outline) layers.outline = L.geoJSON(fc, { renderer: canvas, interactive: false, style: outlineStyle }).addTo(map);
      });
      if (sel) return op.then(function () {          // the outlines first: an area without a complex of its own is placed by its middle
        if (!active || run !== session) return null;
        var m = marshOfSelection(sel); return setMarsh(m, m === S.marsh ? S.point || S.place : null, false);
      });
      if (linked) { var id = h.marsh !== undefined && marshOf[h.marsh] ? h.marsh : GREAT; return setMarsh(id, h.point || null, id !== GREAT && h.lat === undefined); }   // a link that names a marsh but no map view opens on the marsh
      return setMarsh(S.marsh, S.point || S.place, false);       // back in the tool: the marsh and the pixel it was left on
    }).catch(function (e) { if (active && run === session) status('Could not load the tool\'s data files (' + e.message + ').', 'err'); });
  }
  // Take the tool off the screen: map events, layers, canvases, notes, charts and the address. Called by the portal when
  // another tool starts, on Back, and on a switch through the tool switcher.
  function clear() {
    if (!active) return;
    var c = map.getCenter(); lastView = { lat: c.lat, lon: c.lng, zoom: map.getZoom() };
    active = false; session++; S.req++;
    clearTimeout(hashTimer); if (gridRaf) { cancelAnimationFrame(gridRaf); gridRaf = null; }
    bindMap(false);
    Object.keys(layers).forEach(function (k) { if (layers[k]) { map.removeLayer(layers[k]); layers[k] = null; } });
    hoverKey = null; map.getContainer().classList.remove('tp-over-cell');
    [gridCanvas, ovCanvas].forEach(function (cv) { cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); });
    gridPane.style.display = 'none'; ovPane.style.display = 'none'; gridShown = false;
    map.removeControl(scaleCtl);
    furniture.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); furniture = [];
    if (modal) modal.close();
    yearsPlace = null; [ui.holder, ui.timeHolder, ui.yearsHolder].forEach(function (hd) { if (hd) destroyChart(hd); }); ui = {};
    cur = null; S.series = null; view = null;        // the marsh, the satellite and the pixel stay in S for the next start
    shownSensor = null;                              // the next start sets the controls afresh: a link then keeps the map layer it names
    history.replaceState(null, '', plainUrl());
  }

  MM.registerTool({ id: TOOL_ID, label: 'Inundation Viewer', title: 'Inundation Viewer', group: 'experimental', beta: true, noSelection: true,
    start: function () { start(null); }, switchIn: function () { start(MM.S.selection); }, clear: clear });
})(window.MM);
