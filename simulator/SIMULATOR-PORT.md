# Simulator renderer migration

This source snapshot is the existing simulator's WebGPU fork. The original WebGL simulator remains untouched. The road solver, refined roadbed, terrain mesh, OSM parsing, physics and riding modules checked against the local WebGL source are retained. The renderer adapter and material ports come from the earlier fork and still require performance and visual verification.

## Renderer policy

WebGPU is the simulator's default renderer. Use `?renderer=webgl` for the WebGL comparison path. Experimental GPU terrain, grass and tree generation are disabled by default because the existing pipeline already computes the geometry for simulation and collision. Enable them explicitly with `?gpuCompute=on`, or use the existing staged benchmark profiles. The native renderer still uses the original road grading and terrain results.

## Run locally

Install Node.js 22 or newer and run `npm ci` in this directory. The repository excludes local databases, credentials, generated world data and third-party binary assets. Supply appropriately licensed assets from the existing simulator installation with `node scripts/copy-local-assets.mjs <existing-simulator-directory>`. This copies missing asset directories and optional vendor binaries. It does not copy saved rides or settings. Some preparation tools also require the original local ProcTree development kit.

Run `npm start` and open the URL printed by the server. Use the same route, graphics settings, resolution and browser for both backends. Record frame-time percentiles and stalls as well as FPS. GPU validation and full visual parity remain open. The standalone laboratory at the repository root is retained for isolated experiments.

## Verification

Run the road and terrain regression tests with `node --test tests/live-roads.test.mjs tests/roadbeds.test.mjs tests/bridge-continuity.test.mjs tests/tunnel-continuity.test.mjs` after copying the relevant world data. The renderer's experimental compute policy is covered by the GPU stage configuration tests.

