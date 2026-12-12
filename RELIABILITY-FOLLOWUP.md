# Kinocraft — Reliability follow-up

Base: `Kinocraft-Reliability-Repairs.zip`. This is a targeted repair release for the six findings in the subsequent audit. No dependencies, assets, original Inspector controls, contextual Inspector sections, timeline components or generation/synthesis algorithms were removed or redesigned.

## Changes

1. **Multilingual local transcription:** stdout/stderr use Node streaming UTF-8 decoding, so split Bengali, Hindi and other multibyte characters remain intact. Existing Python model and dependency versions are unchanged.
2. **Snapshot integrity:** version-2 snapshots validate the existence of media blobs and all blob references, including references omitted from metadata. Missing media is now an explicit recovery error. The existing previous-snapshot restoration remains available. A recovery-only `Open incomplete projects` action allows reattaching media when a usable backup is unavailable. This action is explicit and retains the good backup; the normal editor is unchanged. Before a prior snapshot can replace the backup, its referenced media records are checked. Legacy migration remains supported.
3. **Offline video delivery:** finish returns a small JSON receipt with a server download URL; the existing Download button streams the completed file directly from the local server. Offline MP4/WebM no longer call `response.blob()` on the completed video. Legacy real-time WebM is unchanged. Completed files are kept for up to one hour (or until replaced/discarded), with active downloads protected against cleanup. Temporary PCM WAV files are removed after successful encoding. Download promptly; expired files require a new export.
4. **Object URL lifecycle:** PulseCut and VoxScore register imported temporary URLs with the existing project-media collector. Project, undo/redo, current PulseCut draft, in-flight image preparation, and session vault references are protected. Failed unpublished image uploads are released immediately. Replaced unused media is eligible for cleanup after a successful save and when tool windows/playback are inactive. The voiceover vault and custom asset database are not pruned by these changes.
5. **Export request timeout:** normal requests have a two-minute deadline; final encoding/validation has a separate one-hour deadline to accommodate slow systems. User cancellation remains available. Timed-out operations attempt remote session cleanup and return an error rather than waiting indefinitely. This is not a guarantee against all possible browser/OS stalls.
6. **Local AI security:** the server binds to 127.0.0.1 and the permissive Vite host setting is removed. AI endpoints verify local peer, host, same-origin requests and an explicit client header, and apply limits of two concurrent requests and 60 requests/minute. This preserves local PulseCut generation and is intended for single-computer use, not public deployment. LAN access is intentionally disabled. Continue using the same `http://localhost:3000` origin to preserve access to existing browser projects; using a different hostname or port changes IndexedDB origin. This is a local access guard, not a multiuser authentication system.

## Verification actually performed

- 114/114 selected TypeScript engine unit tests passed (including eight new follow-up tests; custom asset storage and catalog tests excluded).
- 5/5 existing actual FFmpeg encoder tests passed (MP4, WebM, audio, cancellation, and validation).
- 104 TypeScript/TSX modules transpiled with zero syntax diagnostics.
- Strict TypeScript checking of `projectStore.ts` and `exportRequest.ts` passed.
- Original archive file hashes compared: Inspector and all generation/synthesis modules unchanged. Only targeted source files changed.
- No npm dependencies added.

Limitations: complete npm installation, full React/Express build, native browser download integration, actual IndexedDB recovery across tabs, and Windows-specific behavior were not verified in this environment. Full local transcription with Whisper was not rerun. A new optional HTTP integration test (`offlineExportRoutes.test.ts`) is supplied for running on a system with dependencies and FFmpeg; it was not executed here because Express is unavailable. The unit tests for the AI guard use mock request/response objects. Streaming UTF-8 was tested with actual Node streams; media cleanup with Node Blob URLs. Legacy real-time WebM still uses browser Blob memory by design. Full security auditing and protection against untrusted local processes are outside the scope of this fix.

## Run on Windows

Extract separately, preserve the previous working folder, then:

```powershell
npm install
npm run dev
```

Continue using the original localhost address. The Python/Whisper and FFmpeg installations are unchanged.

Optional verification:

```powershell
npx tsx --test src/utils/reliabilityFollowup.test.ts
node --test offlineEncoder.test.mjs
npx tsx --test offlineExportRoutes.test.ts
```

Try a short offline MP4 export and the existing download button. Verify the video opens and includes audio. Then test importing/removing/reimporting images, replacing custom music, and generating Bengali/Hindi local captions. Do not delete the old project folder until the new version works on your computer.
