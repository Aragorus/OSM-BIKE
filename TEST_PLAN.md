# Milestone 0 acceptance plan

The first target is reliable frame delivery during terrain streaming, not visual fidelity.

## CPU-side regression tests

From the repository root:

```sh
node --test tests/*.test.mjs
```

## Target browser validation

1. Serve localhost using README instructions. Open the console (DevTools) and load the page.
2. Verify status reads "WebGPU active", terrain appears, and diagnostics increase. No shader compile, device validation or uncaptured GPU errors may be present.
3. Pause. Wait until coverage reaches 81/81. Resident slots should never exceed 128.
4. Travel for five minutes at 12 m/s; verify no near-camera tile gaps or seams while crossing tile boundaries.
5. Turn on stress mode and run for one minute. Check the coverage, resident and queue metrics. The renderer must continue submitting frames; a missing distant tile is possible at extreme speed.
6. Enable simulated slow preparation. Verify the previous resident tiles continue rendering and the frame loop is independent of workers. Do not claim that streaming never causes stutter without recording the measurements.
7. Resize the window and switch between supported adapters/browsers. Check for device validation errors.
8. Test unsupported WebGPU. Verify a useful error instead of silently falling back to WebGL.
9. On hardware supporting timestamp queries, compare the HUD's sampled GPU duration with a browser performance trace.

## Benchmark proposal (not measured)

Use fixed resolution, device, browser, and driver. Record both normal and 240 m/s stress traversal with and without the artificial delay. Compare median, p95 and p99 frame intervals; CPU submission, upload bytes, GPU timing; and coverage. Record a trace on the real simulator baseline using the same machine and equivalent scene as soon as possible. Flag frame gaps > 33 ms and > 50 ms.

The initial goal on selected target hardware is 60 FPS with frame times consistently near 16.67 ms. It is an engineering target; no performance results are asserted. Heavy frame-time spikes during streaming should be investigated even if average FPS remains high.

## Known scope

- Not yet actual geographical tile loading.
- Fixed grid resolution and coverage radius; no hierarchical LOD or distant fallback.
- No occlusion culling, terrain collision or road snapping.
- CPU uses the same procedural height function for the preview camera.
- Shader pipeline has not yet been validated in a functioning WebGPU browser.
- No integration with the existing WOW Bike OSM source yet.
