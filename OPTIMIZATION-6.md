# Optimization 6 — Timeline responsiveness

- Memoized cumulative scene timeline index: O(n) construction on immutable scene-list changes, O(log n) timestamp lookup, O(1) scene start lookup. Uses the existing sceneDurationSec rules and preserves boundary behavior for valid timestamps. Original timeline utilities and export paths are retained.
- Scene filmstrip JSX is reused between playback updates when scene data, active selection, drag state and action callbacks are unchanged. Scene action callbacks have explicit dependencies.
- Layer timeline memoizes layer ordering and clip snap edges; the time ruler supports pointer-captured drag scrubbing with final seek on pointer release. Existing seek behavior pauses transport. Pointer cancellation clears the scrub gesture.
- No changes to animation evaluation, resolution, audio transport clock, project schema or export renderer. No extra dependencies.

Verification: all 11 timeline tests passed (9 existing, 2 new, including 1,000-scene equivalence at boundaries and interior samples); all 5 FFmpeg encoder tests passed. Modified TS/TSX files transpiled successfully with global TypeScript. Full application build, browser interaction tests, CPU/FPS measurements and visual export parity remain unverified because dependencies are not installed. Filmstrip reuse is not virtualization; Foley processing and other per-frame work are unchanged.
