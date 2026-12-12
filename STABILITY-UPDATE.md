# Stability update — Contextual Inspector base

No Inspector files, timeline component, export modal, dependency manifests, or classic workspace layouts changed.

1. Layer lock: central checks protect content/transform/timing, removal, duplication, ordering and scene-level Foley edits. Explicit lock and visibility controls remain usable. Undo/redo and scene-wide operations retain existing behavior.
2. Layer timeline: seeking/committing clip timing evaluates the selected element at the real timestamp; exact scene-end seek no longer jumps to the next scene. Existing render preview / edit layout toggle restores untimed layout editing. Timeline stays optional.
3. Storage cleanup: after a complete successful save, project-media store is pruned inside the same transaction; current projects, undo/redo and previous snapshot keys are protected. Custom asset and voiceover vaults are not pruned. Incomplete media saves do not prune. Existing blob URLs can be rehydrated if a stored record was collected. Use one editor tab at a time (existing last-writer-wins snapshot design).
4. Voiceover: main preview waits for audio startup, follows audio time while playing, and returns to the monotonic transport after audio ends. Startup failure is reported; timeout stops playback. This is not a sample-accurate multitrack audio mixer.
5. Export: original WebM workflow retained. Audio-context clock drives frame scheduling when audio exists, with quantized frame timestamps, cancellation and tab-visibility handling, unexpected-stop rejection and severe stall/drift detection. Real-time capture can still drop frames; offline FFmpeg/MP4 is NOT implemented here.
6. Storage load failure: retry and explicit previous-snapshot recovery controls. Previous usable snapshot retained during saves; no automatic reset/overwrite on failed load. Backup is available only after successful saves; it is not an independent portable backup.
7. Caption Studio: global editor shortcuts suppressed while modal is open.
8. Live playback: reads current scenes and envelope through a ref, avoiding stale Foley scheduling and unnecessary clock restarts on edits.

Validation: 95 selected engine tests passed, including two added stability tests; 92 source modules transpiled without syntax diagnostics; targeted core TypeScript check passed. Full dependency-dependent build and real-browser IndexedDB/playback/export testing not performed. Custom asset storage, smart director and catalog tests excluded. The test for audio clock uses a fake HTMLAudioElement, not real audio. Keep existing installation and project backups until browser verification.
