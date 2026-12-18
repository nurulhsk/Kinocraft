# KCF-000 cloud verification: partial baseline

**Status: KCF-000 not signed off.** No application code was changed during verification; no deployment or Actions run was started. KCF-001 not started.

- Candidate: `98ec7c3c289af3727f65bfd984ccd7c57d05d5c0`; tree `352f5b97a01d9910237060a770170f4aa6f403a9`.
- Scope: Linux cloud, Node 24.24.0, npm 11.21.3, system FFmpeg/ffprobe 7.1.6. Only synthetic fixtures. No paid services, model calls or user media.
- Source provenance: authorized GitHub connector read the candidate tree and exact selected blob contents; each selected blob was Git SHA-1 checked before staging. Candidate lock blob: `ed404796881e1f2b38e4529c0ce5d4304e48d636`. This is a focused source subset, not a full checkout. Direct Git requests from the execution environment lacked private-repo authentication.

## Actual commands and results

| Command | Result |
|---|---|
| `npm ci --no-audit --no-fund --cache "$PWD/.npm"` | Exit 0, 434 packages installed using candidate manifest and lock. npm warned that esbuild 0.28.1 and 0.28.2 postinstall scripts were not covered by allowScripts; no approval or lock change was made. |
| `node --test pulseDirectorContract.test.mjs localRequestPolicy.test.mjs engines/composition/contract.test.mjs` | 32 passed, 0 failed, 0 skipped; exact validators and regressions, not real AI inference. |
| `npm run test:encoder` | 9 passed, 0 failed, 0 skipped. Real FFmpeg MP4/AAC and WebM/Opus synthetic encodes and ffprobe readback. MP4: 24 frames at 24 fps, 1.000 s; WebM: 24 frames at 24 fps, 1.008 s. Also tested exact PCM sample sequence/count, incomplete export, cancellation/temp cleanup and fallback selection. Actual hardware encoding was not exercised. |
| `npm run render:graphics -- engines/composition/example.json kcf000-gfx.mp4` | Reached Remotion bundle and selection stage. Exit 1 before frame rendering; Remotion's local server calls Node `os.networkInterfaces()`, denied by the cloud execution environment (`uv_interface_addresses`, EPERM). No graphics MP4 was created; no graphics ffprobe/frame-digest claim. |

For the last row, Remotion's built-in Chromium download timed out on the proxy. The exact official Remotion-patched Chromium archive was fetched with curl, seeded in the locked renderer's local dependency cache, and reported `Chromium 158.0.8127.2`. No tracked files or dependencies were patched to bypass the network error.

## What must still be proven

1. Run full lint, test and release build against the entire authenticated candidate checkout. The standalone bundle is not the app build.
2. Run the exact graphics CLI on a cloud test machine permitting the renderer's localhost listener, then independently decode and probe the output (expected 1280×720, 30 fps, 90 frames, 3 seconds; changing decoded frames).
3. Run actual offline script or narration through the application, inspect original editable layers and one isolated edit/save/reopen, then export and independently verify the finished audiovisual video. The standalone composition fixture is preauthored JSON, not a narration-to-editable-graphics demonstration. The separately verified encoder does not bridge this gap.

## Alternate component render: passed

A separate, local-only harness proved the exact candidate graphics component can produce a real animated MP4. This does not replace the blocked repository CLI check.

- Exact sources: `Root.tsx` Git blob `8765a8634fc7dfd315a099207ed3b8bf623f55d9`, `example.json` Git blob `7921fadc82f3d1274bfb3d6b66e330e444b825c4`. A byte-for-byte temporary copy of the component source only appended an export for its existing Graphics symbol. No code inside Graphics was changed.
- A temporary loopback Vite harness mounted Graphics in the locked Remotion Player; Playwright ran Chromium 158.0.8127.2. The harness allowed only requests to 127.0.0.1. It used `PlayerRef.seekTo` and `getCurrentFrame` to verify each of frame indices 0–89 before capturing a 1280×720 PNG. SVG state sampled at frames 0, 44 and 89 showed bar scale 0.1 → 0.5350 → 1, and title opacity 0 → 0.4833 → 1.
- `ffmpeg -v error -framerate 30 -start_number 0 -i kcf-player-proof/frames/%03d.png -c:v libx264 -pix_fmt yuv420p -movflags +faststart kcf-player-proof/graphics-player-proof.mp4`
- FFprobe readback: H.264, 1280×720, 30 fps, 90 frames, 3.000 s, 26,199 bytes; no audio by design. Independent FFmpeg decoded 90 frames and generated 88 distinct frame digests.
- Output: `graphics-player-proof.mp4`; SHA-256 `e9edb732c928a6473d0a8413da56eaba5b1d0826d7c5247a02e866f91389d7a9`. No distribution is implied by use of the cloud system FFmpeg in this proof.

The alternative uses the pre-authored graphics fixture and an external test harness; it does not certify the repository's render CLI or verify PulseCut, script/narration automation, editable project persistence, or native export integration.

## Real narration, editor and native export checkpoint

- Exact candidate `98ec7c3c289af3727f65bfd984ccd7c57d05d5c0`; 228 SHA-verified runtime files, native loopback development app, and successful Vite production build. External browser requests were blocked. No source changes or deployment.
- Real local Whisper upload/build/reopen produced 12 timed scenes and 15 editable animated model layers on the supplied short narration. The editor read the same metrics from IndexedDB after reload. Ten scenes used just one layer; six were decorative patterns alone, and none used original VectorForge layers. The same native UI flow succeeded on a distinct public 11-second English fixture; it also produced only single-layer scenes. A post-reopen layer edit was not verified.
- The first default export attempt lost the Chromium target. The actual native encoder completed a separate full-duration 1280×720, 24 fps H.264/AAC render. Independent decoding recovered all 566 frames (514 distinct frame digests); audio and video lengths were 23.583 and 23.583333 seconds. Interior narration correlation was 0.973 with estimated +6 ms offset. Bytes were recovered from the actual local renderer, not from a verified onscreen Download click.
- The result is a persisted and decodable draft, not a studio-grade film. The subtitle-driven route generates one cut scene per cue, not story-driven semantic grouping. Motion remains preset-based. No narration, transcript, images, project snapshots or video are included here.

**Owner delivery target:** the selected project accepts native 1920×1080; 60 fps is the minimum. UHD is optional. The current editor offers 1080p and 60 fps; the completed combined test is below. The backend independently refuses UHD. 720p is a baseline test only. No upscale or duplicated-frame workaround counts as acceptance.

### Native 1080p/60 fps and GUI download: passed

The unchanged production build ran the actual app's offline narration workflow, persisted/reopened the project, selected 1080p and 60 fps, rendered from original timeline timestamps, and used its visible Download .mp4 link. No upscaling or replay of the prior 24 fps output.

- Independently probed H.264 1920×1080, exactly 60 fps, 1,414 frames and 23.566667 s; AAC 23.566000 s. Full decode recovered 1,414 frames, 1,023 distinct frame digests.
- Interior source/export audio correlation 0.973 with estimated offset +6.0 ms. This is a fixture check, not a general audiovisual-accuracy certification.
- All personal narration, transcript, project data and rendered media remained private. No deployment. The draft still falls below the studio-grade graphics target: single-layer and decorative-only scenes remain, and post-reopen individual layer editing was not verified.

### Private re-render on the editorial branch: incomplete

The exact current editorial build (`e2667ca4f51fbc235db1596d732e6226b565775e`, 239 matching source/support blobs) transcribed the same test narration locally and built six scenes. One scene was explicitly marked for illustration review; no original VectorForge artwork was generated. The run stopped at the offline network assurance check. No updated complete MP4 was found. Save/reopen and native 1080p60 are not claimed for this exact private run. The previous private 1080p60 export and the updated branch's distinct synthetic 1080p60 test remain independently verified. No source media, transcript, frames or output are attached here.
