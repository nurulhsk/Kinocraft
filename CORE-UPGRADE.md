# Kinocraft — Core engine upgrade

This is an incremental revision of the supplied Kinocraft source archive. Existing scenes, templates, tools, and interactive layout editing are retained. No new runtime dependencies have been added.

## Transport
- `src/utils/transportClock.ts`: monotonic elapsed-time clock, rebased at playback start/seek.
- `src/App.tsx`: removed capped delta accumulation; target UI updates up to 60 FPS; stop at project end; seeking pauses playback to avoid competing audio and pointer updates. Press Play to resume from the selected position.
- `src/components/TimelineBar.tsx`: scrubber step is 1/30 second; this is a 30 fps-oriented UI choice, not a project-wide frame rate or frame-accurate encoder.
- Library music restarts closer to the selected musical position; exact continuous musical phase and sample-accurate audio sync are not guaranteed.

## Rendering
- `drawProjectFrame` in `src/utils/videoExporter.ts` evaluates project scenes at a specified timestamp, composites the previous and incoming scenes during transitions, and reuses a transition buffer.
- Built-in two-stop hex CSS gradients are mapped to canvas gradients; other CSS gradients retain the fallback.
- Stage Canvas has a **Render preview** toggle using the same renderer as export, at 1080p for the project aspect ratio. Switch it off for interactive layout editing. The DOM editor evaluates animation during playback and after scrubbing; selecting a scene returns to layout view. The selected layer may remain static for editing.
- Missing export image assets now produce an explicit error rather than a silently incomplete render.
- Full visual parity between the interactive DOM editor and canvas is not guaranteed; procedural graphics and icons may still differ. The render preview is a way to inspect what the canvas exporter actually draws.

## Audio/video export
- Removed 1.8–3.2 second accelerated recording. MediaRecorder now advances at real elapsed time, so export takes approximately the project's duration.
- `src/utils/exportAudio.ts` prepares voiceover and custom music using decoded audio buffers, routes library music through the existing VoxScore engine, and triggers existing KinetiFoley cues into a shared Web Audio mixing bus. The recorder receives both video and audio tracks; muted projects receive video only.
- Explicit WebM support detection, cancellation, resource cleanup, progress, and an error if the tab becomes hidden during the recording. No silent PNG fallback for a requested video.
- Browser encoding is still real time; actual fps, audio/video sync, output duration metadata, memory usage, and codec behavior vary by browser and hardware. This is not a deterministic offline WebCodecs/FFmpeg encoder, nor MP4 export. Keep the tab visible. Prefer desktop Chromium-based browsers for first testing. Large audio files are decoded in memory.

## Storage
- `src/utils/projectStore.ts` uses IndexedDB, with schema versioning, transactional project metadata plus media storage, stable media keys, and object URL reconstruction when reopening projects.
- Existing LocalStorage projects are migrated when no IndexedDB snapshot exists. The original LocalStorage key is left untouched as a fallback copy; new edits save to IndexedDB.
- Legacy voiceovers are recovered only if exactly one stored vault entry matches the name and duration. Previously expired or removed imported media cannot always be recovered; the app saves project metadata and reports missing media instead of silently claiming success. Reattach such files.
- Autosave is debounced 250 ms, serialized, and displays its current status. Failed saves can be retried. The browser receives an unload warning for pending/failed saves (browser behavior varies).
- Removed the old automatic eight-voiceover eviction limit from the persistent voiceover vault. The separate session list still limits visible recent entries. IndexedDB data is local to the browser profile and origin; it is not cloud backup or a portable project format. Clearing site data can delete projects. Unreferenced media is retained rather than automatically deleted; storage cleanup and portable backups remain future work. Do not edit the same project collection concurrently in multiple tabs.

## Verification performed
- Core TypeScript type check passed for transportClock, projectStore, exportAudio, videoExporter and their imported dependency graph using installed TypeScript.
- TypeScript transpilation/syntax check passed for App.tsx, StageCanvas.tsx, ExportModal.tsx, TimelineBar.tsx.
- 30 Node unit tests passed: transport clock, timeline, transitions, KinetiFoley, VoxScore, caption engine. See `CORE-TEST-RESULTS.txt`.
- Full `npm` dependency installation / React build unavailable in this offline environment (missing `node` and `vite/client` type dependencies). A headless Chromium smoke test was attempted but did not return results; media recording, IndexedDB behavior across browser restarts, and full UI interactions are NOT verified end-to-end.

## Run locally
1. Extract the archive into a separate folder. Keep your original copy.
2. Open a terminal in the folder containing `package.json`.
3. Install dependencies with `npm install` (or use Bun with the original lockfile).
4. Configure `.env` based on `.env.example` if using Gemini-powered features.
5. Run `npm run dev`. Use the URL printed by the server.
6. Run `npm run lint`, `npm run build`, and `npm test` once dependencies are installed.

Use the same browser origin (host and port) and profile as the existing installation for automatic legacy migration. Test with a backed-up or disposable project first.

## Manual acceptance checklist
- Open the editor; confirm storage status becomes Saved locally. Open an existing project and verify scenes, imported files and settings.
- Start playback, drag the slider backward/forward, release, verify playback stays paused at the requested time, then press Play. Check voiceover and background music resume near the new position.
- Enable Render preview. Scrub through a scene transition and verify incoming/outgoing layers; inspect captions and images. Disable the toggle and confirm layer editing remains available.
- Create a 10-second project with an imported voiceover, custom music, library music in a separate run, and layer sound effects. Export WebM at 720p/30fps. Verify duration and all audio components in a media player. Repeat with project muted. Test Cancel export. Repeat 1080p/60fps and a longer project on the target PC.
- Upload voiceover and custom music, wait for Saved locally, reload, and confirm audio plays. Rename the project, reload again, and confirm media is still present. Check missing-media and storage-error messages with a disposable project.
- Compare render preview with exported frames. Record any differences in the interactive editing view separately.

## Next engineering priorities
- Deterministic offline encoding and proper container timestamps, a unified editable compositor, audio scheduling/mixing with a shared master clock, portable project archive, and end-to-end browser tests.
