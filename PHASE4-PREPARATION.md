# Phase 4 preparation
The standalone graphics renderer now launches a worker with a dedicated per-run temporary directory. Existing PulseCut, AI Director, project schema and export paths are unchanged. Full verification now includes the graphics contract tests.
This is not full native Remotion integration: the current graphics contract cannot represent the editor's vectors, media, captions, camera, grading and audio. No automatic routing to the standalone renderer is enabled.
Run npm ci, npm run verify, and npm run render:graphics -- engines/composition/example.json graphics.mp4 in a fresh PowerShell window. Windows runtime validation is required.
