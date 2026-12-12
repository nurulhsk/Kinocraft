# Professional stability pass 1
Base: ChromaCraft 1.0. No new dependencies, no engine algorithms changed.

- Batch existing media key checks into one read-only IndexedDB transaction; avoid materializing large existing media blobs in this preliminary check. The existing write-transaction checks and backup validation remain in place.
- Skip garbage collection on unchanged snapshots. Changed complete snapshots still collect unused project media while preserving history and backup references.
- Suppress managed URL cleanup while any of the newer studio panels is open.
- Use tsx for the start script and a cross-platform Node cleanup command. `npm run test:encoder` runs the existing FFmpeg integration tests.

Verification in Linux with Node 22.16 and TypeScript 5.8.3: 152 src TS/TSX files transpiled without syntax diagnostics. Transpiled regression run: 259 passes, two suites blocked by missing lucide-react. FFmpeg encoder: five passes (MP4, WebM, frame order, cancellation, invalid settings and PCM chunking). npm run clean passed. Full dependency installation did not complete in this environment; full type check, Vite build, browser interactions, actual IndexedDB performance and end-to-end editor rendering remain unverified. No measured speedup claimed. On Windows, preserve the old installation and browser origin; export/backup your important projects before changing versions. Use npm install and npm run dev as before. If you have FFmpeg and FFprobe on PATH, run npm run test:encoder separately.
