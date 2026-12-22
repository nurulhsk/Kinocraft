# PulseCut Subtitle Studio upgrade

Based on Kinocraft-Core-Upgrade. Existing editing systems retained. `esbuild` in package.json is now `^0.28.2`, addressing the specific Vite 8 peer conflict reported by the user. The original archive is untouched. Use npm, not the original Bun lock (removed because it no longer matches the manifest).

## Launch on Windows

Extract into a new folder; do not overwrite an in-use installation. Use the same browser and localhost origin/port to retain existing IndexedDB projects. Back up projects first. In PowerShell in Kinocraft-main:

```powershell
node -v
npm install
npm run dev
```

Use a Node version supported by Vite 8 (20.19+ or 22.12+ in their supported lines). Open the localhost address printed by the server. If updating an existing directory, remove the old node_modules and package-lock.json before installing.

## No-AI captions (no Python required)

1. Open PulseCut Smart Auto-Director and upload a voiceover.
2. In Subtitle Studio, paste the exact narration, set words per cue, and click Generate SRT · No AI. Audio RMS analysis identifies active speech regions, and script-length weights distribute cues over those regions. This is an estimate, not phoneme recognition or true forced alignment. Review the text and timestamps.
3. Click the waveform or a caption to audition its location. Start/end fields are seconds, with 0.001-second precision. Edit the text, add, split, merge or delete cues. Timing validation prevents invalid, overlapping or out-of-audio cues from being exported/built. SRT import supports UTF-8 text and comma/dot millisecond timestamps; simultaneous overlapping cues are not supported.
4. Export SRT downloads captions without applying scenes. Build Synced Scenes generates one visual scene per cue with no cloud AI. Alternatively, Smart Auto-Director uses the existing Gemini-based visual direction; it still needs a configured Gemini key. In that mode the supplied caption per scene is sent to the existing cloud director, and the final captions/timestamps are overwritten with the local authoritative cue data, not redistributed.
5. Subtitle-locked builds replace existing timeline scenes (voiceover starts at zero), override acoustic/manual cuts, and initially use hard cuts to avoid caption blending. Leading silence is part of the first visual scene; silent intervals hold the preceding visual, with subtitle overlay hidden outside the cue window. Tail silence is preserved. Project-level SRT/VTT export respects the scene-relative windows. Cue data is persisted in the project when Build is applied; export drafts before closing/reloading. Independent edits to scene duration/text in the main editor are not automatically reverse-synchronized into PulseCut's saved source cue list; project subtitle export follows current scene data.

## Optional local audio-to-SRT (AI, no paid API)

Python 3.11 or 3.12 is recommended for package compatibility. Install once from the project directory:

```powershell
python -m pip install -r scripts/requirements-local-transcription.txt
python scripts/local_transcribe.py --prepare --model base
```

The second command downloads the multilingual Whisper base model into the local cache. Initial installation and model download need internet. After preparation transcription runs offline using CPU INT8. No GPU or Gemini API required. For a slower PC use `tiny` instead of `base`; accuracy may be lower. For better accuracy consider `small` if your hardware can handle it. If choosing a non-default model, prepare it and set PULSECUT_MODEL before starting the server:

```powershell
python scripts/local_transcribe.py --prepare --model tiny
$env:PULSECUT_MODEL = 'tiny'
npm run dev
```

Optional `PULSECUT_PYTHON` points to your Python executable (e.g. a virtual environment's python.exe). Open the editor at localhost or 127.0.0.1, not a LAN address. Upload audio, select Auto/English/Hindi/Bengali etc., and click Transcribe locally · Whisper. The local server uses a temporary audio file, runs the Python subprocess without shell interpolation, deletes temporary files after use, and requires an offline cached model. One job at a time, 200 MB per file, one-hour subprocess limit. Cancel closes the request and signals the subprocess. Local endpoint checks the loopback peer, host, origin and custom header; it is not intended for remote hosting. Existing unrelated AI endpoints retain their previous security limitations.

## Verification

- 47 selected Node unit tests passed, including 5 new subtitle tests. Pure engine modules and these tests were compiled using the available TypeScript compiler; Python script syntax checked. See PULSECUT-TEST-RESULTS.txt.
- Full npm install/build and browser verification blocked: npm offline cache lacks @google/genai. Actual local speech recognition was not run: model and Python dependencies unavailable here. No claim of tested Windows playback, model accuracy or full application integration. The installed package's versions and additional dependency conflicts must be verified on your machine.
- This is an incremental feature, not a fully independent track-based subtitle editor. Caption timeline provides waveform, clickable cue blocks and numeric/text editing, not drag-resize handles. Word highlighting remains heuristic; cue boundaries are preserved at millisecond precision in SRT (video display is frame-limited).
