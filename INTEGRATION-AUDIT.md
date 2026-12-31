# Integration audit

## Baseline status
The native-webgpu branch contains the supplied terrain laboratory v0.1. The main branch currently contains the repository README. The full WebGL simulator release has not been frozen in this repository. Identify the exact release and its redistributable source and assets before creating that baseline.

## Local reference
The local Outlands Dolomites simulator has a browser entry point in public/app.js. Its terrain and imagery are handled by modules including terrain-mesh.js, ground-material.js and regional-imagery.js. Physics, riding, routes and UI are separated into modules such as physics.js, riding.js and routes.js. The Node scripts and server directories provide local serving and persistence. The local WOW Bike OSM GPU copy contains an earlier Three.js WebGPU migration and is useful for comparison, not as the new renderer architecture.

## Integration boundaries
- Retain the simulator's domain logic, route and OSM/DEM parsing where independent of rendering. Audit dependencies before reuse.
- Adapt coordinate conversion and elevation ingestion to the laboratory's tile contract. Add missing tile coverage and LOD before worldwide streaming.
- Replace scene traversal and per-object rendering with explicit GPU resources, batched draws and bounded uploads. Measure the cost of each pipeline.
- Keep asset licensing, credentials, local databases and generated caches out of public commits until reviewed.
- Validate WGSL and device error handling on target hardware. CPU tests do not establish GPU correctness.

## Acceptance
Record the same route, camera, resolution and graphics settings on the frozen WebGL release and native WebGPU implementation. Report frame-time percentiles, stalls, CPU submission time, GPU time when available, memory and coverage. Keep the existing renderer available until the native path meets agreed targets.
