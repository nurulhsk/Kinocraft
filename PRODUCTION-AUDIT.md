# Kinocraft production audit — phase 8 initial pass
Base: Kinocraft-Engine-Coordination-1.zip. Existing editor, renderer and generation engines unchanged in this pass.

## Changes
- `npm run start:production` explicitly serves a built application on Windows/Linux without requiring shell-specific environment assignment. Existing `npm run dev` and `npm start` behavior remains unchanged. Production startup fails clearly when dist/index.html is missing.
- Server startup errors (including occupied port) receive a clear message and non-zero exit code. Unknown API paths receive JSON 404 rather than a successful SPA HTML response.
- `npm run test:export` runs pipeline, encoder and HTTP route tests together with the installed project dependencies. `npm run verify` runs type checking, editor tests, export tests and production build sequentially; it stops on the first failure. FFmpeg and FFprobe must be on PATH.

## Results in this environment (Linux, Node 22.16.0)
- 159 source TS/TSX modules and six root TS files transpiled with zero syntax diagnostics using globally installed TypeScript. This is NOT a project type check.
- Transpiled editor regression tests: 277 passed; two suites could not load because lucide-react was unavailable. Root localAiGuard was transpiled into the correct relative location for reliabilityFollowup tests. No mocks were substituted for missing dependencies.
- 11/11 real FFmpeg and export pipeline tests passed (Node experimental type stripping used for TS import). MP4/WebM, ordered PNG frames, synchronized audio, cancellation, errors and bounded preparation/upload pipeline tested.
- Python scripts compiled successfully; actual Whisper/Demucs models not exercised. npm run clean passed.
- npm install failed with EAI_AGAIN resolving registry.npmjs.org. Vite build and full type check could not complete; HTTP export route test, browser startup, UI integration, IndexedDB persistence, actual rendered-pixel comparison, complete editor-to-video export and Windows testing remain unverified. New server startup behavior was syntax-checked only. No speed or stability guarantee is claimed.

## Windows verification
Back up important projects first and keep the prior version. Extract to a separate folder; use the same browser profile and origin for local projects. Run `npm install`, `npm run verify` (requires FFmpeg and FFprobe), then `npm run dev` for normal use. For production, run `npm run build` then `npm run start:production`. Stop any other server on the same port before starting. If verify fails, collect the first error rather than treating the release as certified. No new dependencies.
