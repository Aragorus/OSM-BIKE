# Context-aware building reconstruction

December 27, 2026: the live Earth/OSM renderer now uses a deterministic
building generator in addition to the compact regional architecture atlases.

* Data priority: mapped building type/use, height, levels, parts, roof shape,
  pitch, roof height, colour/material and surveyed entrances/storefronts win.
  Local height inference and the small utility-building exception are retained.
* The worker identifies the land-use parcel (including polygon holes) and
  surrounding building density, and attempts to identify the road-facing edge.
  Residential blocks, houses, farmhouses, agricultural structures, industry,
  commercial and office buildings, civic/religious buildings and utility
  structures have different window spacing, proportions and details.
* Region is inferred using addr:country when supplied or coarse geographic
  style zones otherwise. The original, ungraded DEM provides elevation and
  local relief, while a coarse climate heuristic distinguishes temperate,
  boreal, Mediterranean, arid and tropical climates. These are architectural
  priors, not a country-boundary, weather or surveyed architecture database.
* Basic footprints render immediately; full OSM detail recomputes context and
  roof plans in the worker and replaces the old batch atomically. Courtyard
  and complex inferred pitched roofs require a valid straight skeleton;
  otherwise the renderer uses a safe flat roof. Inferred parapets, chimneys,
  eaves, masonry trim, shutters, upper wood cladding, balconies and awnings
  have bounded geometry and respect the existing roof envelope and openings.
* Surface road polygons use the same tagged/default widths as the road
  generator, plus a 16 cm clearance. Before storefront assignment, subtract
  these from interfering building footprints; retain remaining usable
  fragments, their original IDs, holes and heights. Mapped grade separations,
  covered/building-passage roads, garage approaches and upper parts above
  3.2 m are exempt. Ordinary narrow footpaths are not treated as roads.
  Geometry is a visual reconstruction only; OSM data is never rewritten.
* All details are batched into the regular tile building material. No new
  texture pages, individual facade draw calls, or streaming asset providers
  were added. Decorative geometry budgets are 0–100 triangles per footprint
  (structural roof/parapet faces and ordinary windows are separate).
* The local architecture lab now compares the old and new reconstruction
  with the same atlas library, including Denmark, Mallorca, Alps/foothills,
  British, arid, tropical, East Asian, North American, industrial and
  commercial synthetic fixtures. For Mallorca and Dolomites urban/rural
  views, the lab can use existing prepared footprints.

The code is intended for live Earth streaming; legacy prepared scenery and
hand-authored landmarks retain their original fallback. The generated styles
and unmapped entrance positions are approximations, not representations of
the actual surveyed building. Inferred architectural rules cannot resolve
every poorly mapped overlapping road or building passage.

---

# Regional architecture integration — local development

## Run the preview

From the project directory (Outlands Dolomites):

    npm start

Then visit http://127.0.0.1:4173/architecture-preview.html. The regular simulator
continues to use the same OSM footprint reconstruction. Select Denmark,
Mallorca, Dolomites, industrial or commercial examples; choose urban/rural
samples, original/textured/side-by-side, distance, and orbit. Expand the
catalog to inspect every material ID, source alias, category, aspect ratio,
and estimated period. The preview is excluded from the PHP export.

The prepared Mallorca and Dolomites examples use actual locally stored OSM
footprints with a flat test surface, not a full ride. Denmark has synthetic
representative test footprints and tags because no prepared Danish tile was
available in this project. The benchmark renders 100 frames in each mode,
ignores the warm-up interval and reports the scene draw calls, triangle
count, generation time, measured frame interval, and GPU timer-query
result if the browser exposes EXT_disjoint_timer_query_webgl2. Results can
vary with GPU load, camera, fullscreen resolution, and display refresh.

## Runtime

- Install / revalidate only the user-supplied compact regional pack with
  `python scripts/install-regional-architecture.py`. The expanded and original
  resolution packs are not loaded. Installed assets are about 2.95 MB including
  the unmodified manifest and supplied documentation, without contact sheets.
- Material IDs, original atlas images, 1024-pixel pages, rectangles, and
  manifest schema are unchanged. A reviewed runtime brick period table adjusts
  masonry scale without modifying source IDs or artwork.
- Selection is stable by OSM ID (linked parent ID for building parts when
  identifiable). Existing OSM wall/roof colors and the existing satellite
  roof-color inference are retained. The architecture atlas is only an
  appearance layer; roads, terrain, OSM footprint, roof faces, foundations and
  previous building tile ownership are unaffected.
- When possible, selected walls and roof surfaces use metre-based UVs. Opening
  textures fit their physical window envelope. Reviewed complete facade
  panels t1882, t2242, t1568 can replace procedural windows on eligible walls
  only: matching floor count, near-matching bay aspect, level eave, no mapped
  entrances, and no explicitly mapped wall colour/material. Other panel
  textures remain visible in the catalog but are not randomly stretched.
- One Lambert building mesh per tile, no per-wall/window draw calls.
  Atlas metadata is packed into integer buffer attributes (24 extra bytes per
  textured vertex); UVs stay floating-point. Pages are fetched asynchronously
  and shared across tiles, fade from the original base colours over one
  second, and are released 15 seconds after the last referencing building
  batch departs. A page is ~5.33 MiB RGBA8 including full mip chain; max
  ~26.67 MiB. No texture array, PBR, or ray tracing required.
- The shader samples a material's own rect, not the complete atlas. The
  unwrapped UV derivative determines mip level. A maximum sampled mip level
  of 3 preserves the supplied 16-pixel gutters; smaller projected features
  transition to the representative building colour instead of sampling
  neighboring entries. Nearest magnification and trilinear minification.
  Existing building fade, scene chunk fade and lighting shader hooks chain.

## Verification

Automated tests: 253 passed, 2 previously skipped, 0 failures.
Chrome visual verification and isolated benchmark, December 22, 2026:
- Mallorca urban, 617 prepared footprints: 50,832 original vs 43,656 textured
  triangles; one building draw each (two total including ground). Latest run
  GPU timer ~1.35 vs ~1.82 ms; 16.64 ms frame interval in both modes.
- Dolomites urban, 439 prepared footprints: 34,634 vs 28,860 triangles, same
  one-building-draw arrangement. Latest observed GPU timer ~2.00 vs ~1.37 ms;
  frame interval varied ~33 ms in that run. Timing is not a guaranteed speedup.
- Mallorca rural (12 footprints) and Dolomites rural (23 footprints) rendered
  successfully, as did Danish-tagged synthetic examples. The earlier Chrome
  benchmark used six synthetic buildings. No full simulator ride FPS claim.
- The source pack is described as private/local use. Confirm distribution
  rights before uploading or publicly distributing these supplied textures.

Limitations: Other world regions without a matching architectural palette
retain the original colours unless the building has an industrial/commercial
type. Texture overlays are not a survey of actual facade materials. Roof
and wall material tags lacking a compatible texture use the original
fallback. A compatible baked facade will not have additional window geometry
when its atlas has not arrived; its base colour is shown until loaded. More
detailed trim, shopfront composition, and additional vetted full facade
recipes can be added later without changing the existing geometry pipeline.
## Context-aware generator verification

Final isolated comparison, same prepared OSM footprints, flat test terrain
and identical atlas library:
- Mallorca urban: 617 footprints, 37,991 original vs 37,032 new triangles.
- Dolomites urban: 439 footprints, 24,876 original vs 22,832 new triangles.
- One ordinary building batch in both modes.
- Generation is more expensive (roughly 99 to 167 ms and 38 to 78 ms in
  the local Node fixture); live Earth roof planning runs in the worker.
- Actual Chrome WebGL smoke test renders the old/new geometry in Denmark,
  Alpine, arid and tropical fixtures, checks shader success and verifies
  one draw call for each building batch. No ride FPS measurement yet.
