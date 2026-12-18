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

