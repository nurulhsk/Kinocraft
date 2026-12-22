# Professional export optimization — Phase 3

Based on Kinocraft Preview Performance 1.0. Offline MP4/WebM export now overlaps preparation of the next lossless PNG frame with upload of the previous one. There is at most one upload and one preparation in flight; the server still receives sequential frame indices. Both operations settle before cleanup. The active scene and its predecessor supply the image cache, including scene bridge images. Unneeded entries are dropped at scene boundaries. Canvas dimensions and image references are released at completion or failure. Original PNG transport, FFmpeg codec/preset/CRF settings, frame timestamps, audio mixing and server validation are unchanged. Legacy real-time WebM export is unchanged.

Tests: `node --experimental-strip-types --test exportFramePipeline.test.mjs` (Node 22), `npm run test:encoder`. See EXPORT-PIPELINE-TESTS.txt and EXPORT-ENCODER-TESTS.txt. The pipeline tests include real MP4 encode/decode and color ordering, not browser canvas integration. Full browser tests, TypeScript project build, actual editor-to-export consistency, RAM and speed benchmarks remain unverified. Image references are bounded by scene scope, not a fixed number of bytes; browser caching may retain decoded images. Missing images in later scenes can now fail export at that scene rather than startup. A failed render may wait for the in-flight upload to settle (existing request timeout applies). No new dependencies or UI changes.

## Rendering speed fix (2026-12-22)

Root cause of slow Edit Layout MP4/WebM export: frame capture ran on a single
Chromium page (parallel rendering existed but was opt-in via
KINOCRAFT_PARALLEL_RENDER=1 and never enabled), each frame waited through four
requestAnimationFrame ticks (~66ms at 60Hz) before its screenshot, and each
lossless PNG frame blocked capture until FFmpeg had consumed it from the pipe.
The PNG screenshot itself (stage raster + lossless encode at output size) is
the dominant per-frame cost and is single-threaded per page.

Fix, with no visible quality change (same x264 veryfast CRF 18 / VP9
settings and timestamps; intermediate frames are JPEG quality 98, measured
PSNR ~52dB / SSIM ~0.998 against the lossless PNG frame, far above the
final encode loss):
- Parallel frame workers are now on by default: 1-4 isolated Chromium pages
  chosen by a core/free-memory budget recalibrated from measured page RSS
  (~175-350MB at 1080p; 512MB budgeted per worker, 768MB kept free).
  KINOCRAFT_PARALLEL_RENDER=0 forces serial, =1/unset is automatic, 2-4 caps
  workers. Worker pages open concurrently; extra-page failure only reduces
  parallelism. Serial vs 4-worker captures of the same timestamps were
  verified byte-identical in real headless Chromium, as were frames before
  and after the animation-frame wait removal below.
- OfflineStage.frame() replaces the four rAF waits with one macrotask yield
  (lets React passive-effect canvas paints flush; the screenshot forces
  layout/paint and CSS animations are sampled at the exact timestamp).
- OfflineEncoder queues frames (bounded: 8 frames / 64MiB backpressure) and
  writes them to FFmpeg from a background pump, so capture overlaps encoding.
  finish() drains the queue before closing FFmpeg stdin; dispose interrupts it.
- Removed the no-op lanczos scale filter (frames are validated at exactly the
  output dimensions before queueing).
- Screenshot capture switched from lossless PNG to JPEG quality 98: PNG
  screenshot encoding was the single largest per-frame cost (~630ms of a
  ~712ms frame in the throttled test VM; JPEG capture ~195ms). The encoder
  detects and locks the frame format from the first frame, so external PNG
  frames and resuming older PNG checkpoints still work (the renderer then
  captures PNG to match); mixed formats in one session are rejected.

Measured on a 60-frame 1920x1080@30 fixture (12 layers/scene, captions,
canvas graphic) in a CPU-throttled (1.5 CPU) VM shared with another export:
baseline serial PNG 712ms/frame; after the fix serial 272ms/frame and
3 workers 175ms/frame under competing load (~4x). Per-frame profile before
the fix: stage evaluate 67ms (66ms of it rAF waits), PNG screenshot ~630ms.
JPEG frames were also verified byte-identical across 4 workers. On an
unloaded multi-core machine the worker parallelism adds further headroom.
