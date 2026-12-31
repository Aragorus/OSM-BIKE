# WOW Bike OSM — Native WebGPU terrain laboratory

**Milestone 0 / standalone engineering prototype**

This is a new, dependency-free WebGPU/WGSL terrain streaming harness, not a port of the existing WOW Bike OSM renderer. It was created before the current simulator source was available. Its purpose is to validate the engine architecture in isolation before integrating real OpenStreetMap and elevation data. The existing WebGL version has not been modified.

## Run locally

Requires a WebGPU-capable browser (recent Chrome/Edge, or another browser with WebGPU enabled) and a secure context: localhost works for local development.

From the extracted `wow-bike-webgpu` directory:

```sh
python3 -m http.server 8080
```

On Windows, if Python is installed via the Python launcher:

```powershell
py -m http.server 8080
```

Open **http://localhost:8080**. Do not double-click index.html; the module workers require a local HTTP server.

### Controls

- Default travel speed: 12 m/s (43 km/h).
- A/D or left/right arrow: steer.
- Up/down arrow or drag: change view direction.
- Pause or Space: stop moving; rendering and tile preparation continue.
- Stress test: 240 m/s, deliberately much faster than a cyclist.
- Simulate slow tile preparation: add a 120 ms delay to each worker tile job.

Height data defaults to procedural terrain. A local projected ASCII DEM can also be imported. There are no roads, buildings, vegetation, cycling physics, network requests, or finished visuals.

## Architecture

```
main / animation loop         two module Web Workers
  tile-window priorities  --->    sample heightfields + bounds
  residency scheduler     <---    transferable ArrayBuffers
  upload budget
          |
          v
  persistent GPU buffers
    height samples + tile metadata
          |
          v
  WGSL compute pass: frustum tests
    compact visible slots and atomic instance count
          |
          v
  indirect indexed instanced draw
    shared grid, vertex shader displaces terrain
```

- **CPU responsibilities:** camera, tile priorities and scheduling, fixed-capacity residency, bounded uploads, frame submission.
- **Worker responsibilities:** produce heightfields asynchronously. A real elevation provider can implement the same tile contract, replacing the procedural function.
- **GPU responsibilities:** frustum culling, compacting visible slots, producing indexed-indirect draw arguments, vertex displacement, normals, lighting and fog.
- **Persistent allocations:** a single shared index buffer, a fixed heightfield pool, metadata, compacted visibility IDs and an indirect argument buffer. Depth attachment is allocated on canvas resize only. No tile-specific render pipeline, bind group or mesh buffer.
- **Precision:** global CPU camera values are doubles; GPU geometry uses signed tile coordinates minus the camera tile origin before float conversion. This is a local flat-world prototype, not yet a geodetically accurate worldwide representation.
- **Seams:** fixed resolution heightfields include a one-sample apron. Adjacent edges and normal samples are consistent.

## Milestone settings

| Setting | Value |
|---|---:|
| Tile size | 192 m |
| Render grid | 32 × 32 cells |
| Height samples (including apron) | 35 × 35 |
| Height payload | 4,900 bytes per tile |
| Target tile window | 9 × 9 (81 tiles) |
| Resident capacity | 128 |
| Parallel jobs | 2 |
| Height upload cap | 16 KiB/frame (metadata extra) |
| Terrain render submissions | 1 indirect indexed draw per frame |
| Culling | Conservative GPU bounding sphere / frustum |
| Backend | Native WebGPU only |

These are initial test parameters, not hardware performance claims.

## Diagnostics

HUD reports rolling frame-time median and p95, CPU frame submission time, optional sampled GPU compute-and-draw timestamp duration, residency/coverage, worker queues, last worker generation time, height upload throughput and static GPU buffer allocation. GPU timing uses an asynchronously mapped buffer when the adapter supports timestamp queries; the frame loop never awaits a readback. The static buffer number excludes swapchain, depth textures, browser overhead, and driver allocations.

The terrain draw count is the number of submitted commands, not measured visible tiles. No GPU timestamp claim is made when the adapter does not support the feature.

## Validation

Run automated CPU-side tests with Node.js:

```sh
node --test tests/*.test.mjs
```

Six tests cover seam/apron equality, grid indices, scheduling and concurrency, budget, stale results and repeated residency reuse.

**Current validation status:** CPU-side tests passed. The execution environment had no functional Chromium binary, so the WebGPU code and shaders have not yet been validated by an actual GPU/browser. Runtime correctness and frame-time performance must be confirmed before treating this as a completed renderer.

See [TEST_PLAN.md](TEST_PLAN.md) for acceptance checks.

## Project integration and next steps

Do not replace the current engine with this experiment. Once the source ZIP or repository is available:

1. Create a baseline tag or archival branch of the stable WebGL release.
2. Audit the existing renderer, providers, worker model, scheduler, coordinates, assets, physics and UI; identify retained vs adapted vs replaced modules.
3. Run this laboratory on the target machine and fix any GPU validation problems.
4. Implement a real DEM source using the terrain contract, then add hierarchical LOD and missing-parent coverage.
5. Establish a benchmark route shared between the old and new engines.
6. Move to OSM roads, buildings, compute-driven vegetation, and the shared WGSL material system only after terrain streaming is stable.

The laboratory is deliberately isolated. No live OSM or DEM credentials, API tokens, existing project assets or network dependencies are included.

## Local elevation grids

Use **Import projected ASCII DEM** to load an ESRI ASCII raster with square cells in a projected coordinate system measured in metres. The file stays in the browser. The grid centre becomes local (0, 0), east is +x and north is +z. The HUD shows the projected centre coordinates. ASCII grids do not identify their CRS, so verify the projection and vertical units before importing. Geographic degrees are unsupported.

The parser accepts corner or centre origins and an optional NODATA_value. It supports up to 4 million cells and files up to 64 MiB. Bilinear interpolation uses available samples. Missing areas fall back to procedural terrain, and the outer sample boundary blends to procedural terrain over 192 m. This is a local preview with synthetic fallback, not a worldwide DEM service. Use **Use procedural terrain** to reset.

For a quick import check, select `examples/demo-projected.asc`. This example contains synthetic elevations. Real DEM validation and GPU rendering still require a target browser and adapter.
