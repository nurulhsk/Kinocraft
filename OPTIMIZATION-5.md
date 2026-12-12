# Optimization 5 — Stage layer reuse

StageCanvas now memoizes layer ordering for current and outgoing scenes and uses React.memo for static layer interiors. Cache invalidation checks immutable element identity, displayed text, text scale and edit state. Animated graphics and unknown types retain time-sensitive rendering; TypeMotion, outer layer transforms, camera, transitions, clipping, captions and export paths are unchanged. Editing always refreshes callbacks. No bitmap cache, frame quantization or resolution reduction is introduced. Cache lifetime follows mounted React components. This relies on the existing immutable layer update convention.

Verification: five standalone cache policy tests and five encoder tests passed; changed source transpiled with global TypeScript. Full application build, live browser profiling and visual parity regression are not verified (dependencies not installed). No measured performance claims.
