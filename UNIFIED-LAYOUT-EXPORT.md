# KinoCraft — Unified Edit Layout Export

Baseline: `Kinocraft-Edit-Layout-Preview.zip`. The original Edit Layout visual components remain the design authority. Default offline MP4 and WebM now capture StageCanvas itself inside a dedicated local headless Chromium page. The old independent Canvas graphic reconstruction is not used by those two export options. Existing FFmpeg audio, cancellation, encoding and download facilities remain.

## Windows / local installation

1. Back up your existing projects in the editor. Extract this ZIP to a new folder, or back up the old source folder before replacing its files. Keep using the same localhost port and browser profile for IndexedDB projects.
2. In the extracted project folder, run `npm install` (use the Node version appropriate for the existing KinoCraft dependencies).
3. Run `npm run install:renderer` to install Playwright's Chromium browser once. Alternatively set `KINOCRAFT_CHROMIUM_PATH` to the full path of a compatible installed Chromium or Chrome executable.
4. FFmpeg and FFprobe must be available on PATH as before.
5. Run `npm run dev` (or your normal build/production command).
6. Use `Edit Layout MP4 (Chromium + FFmpeg)` or `Edit Layout WebM (Chromium + FFmpeg)` in Export. The separately labelled legacy real-time WebM and Save Cover PNG remain compatibility paths and do not guarantee parity.

## Rendering design

- Uses original StageCanvas, StageElementRenderer, ProceduralVisuals, CaptionRenderer, TypeMotionCanvas and AnimatedGraphicCanvas with exact frame time from frame index/FPS.
- Retains layout calculations based on the currently displayed stage width for the selected aspect ratio. Logical dimensions are snapped to the nearest exact aspect-ratio multiple, then captured at export device scale; this avoids changing typography merely because output is 720p versus 1080p. Editor borders, rounded clipping and selection guides are omitted. A different output aspect ratio intentionally reflows the scene.
- Transfers locally imported visual blobs once and transfers required custom fonts into the isolated browser. Audio continues through the existing offline audio mixer, not through the render page. Project data and media stay on localhost. Existing remote assets and web fonts can still require internet access, and a different installed font/browser can affect metrics.
- One Chromium page and one PNG frame in flight. PNG capture goes straight to FFmpeg on the backend. No full video frame collection or browser-to-server PNG transfer. Audio keeps its existing chunked transfer.
- CSS transitions are disabled in the offline page so results do not depend on wall-clock frame preparation; CSS animation time is sampled at the requested timestamp. Edit Layout's static editing state is not a freeze-frame of all animated playback; compare the same timestamp with Render Preview/playback. Video compression can change pixel values.
- Initialization is bounded; cancellation, failed requests, heartbeat expiration and finish release the browser. No silent fallback to the old renderer. Visual blob transfer is limited to 80 MB and the complete init request to 128 MB; exceptionally large projects need smaller images. Headless Chromium is an extra process and may be slower/more memory-intensive during export than the old canvas path.

## Verification in this delivery

- Modified TS/TSX transpilation syntax: pass (global TypeScript; not a full typecheck).
- Existing FFmpeg tests: 5/5 pass, including both formats, audio, and cancellation/validation.
- Separate installed Chromium/Playwright test: correct screenshot dimensions for all four aspect ratios at both 720p and 1080p (8/8). This tests viewport/device-scale geometry, not the complete app.
- Full app build, end-to-end visual parity and feature-by-feature render regressions: **not verified** here. The original project dependencies are not installed; npm registry DNS access failed. Run `npm run verify` after installing. Manually compare Edit Layout/Render Preview and the exported frame at the same timestamp; specifically test custom fonts, charts, icons, patterns, image imports, captions, transitions, linked layers, physics, camera and color grading. Do not regard this as certified pixel-perfect until tested with the actual project.
