# Kinocraft: incremental offline director + caption trimming

Base: Kinocraft-PulseCut-Subtitle-Upgrade.zip. Earlier archive unchanged.

## Use
1. Extract into a separate directory, run `npm install`, then `npm run dev`. Open PulseCut.
2. Upload voiceover and import or generate SRT (local Whisper or script + audio). Check cue text/timing.
3. Select a caption; drag its orange left/right edges or edit numeric fields. Dragging respects adjacent cues and audio duration. Invalid cues cannot be trimmed.
4. Choose one of the four existing visual styles and click **Direct offline (no API)**. Review storyboard, then Build Smart Directed Scenes. If captions change, re-run offline direction. Caption-locked scene creation replaces existing scenes (as in the previous version).
5. Cloud direction remains available with its existing API setup. Offline mode intentionally uses built-in elements and does not automatically match uploaded photos.

Offline visuals: literal numeric/dated highlights, explicit comparisons, topic-based illustrative icons and editorial text. Four cohesive palettes. These rules are not full semantic understanding; captions can contain inaccurate claims and should be reviewed. No data series is fabricated. A literal figure is shown with its narration context, not extrapolated into a chart. Existing render/export engine now draws eight supported topic icons instead of the generic circle; other existing export icon/pattern limitations remain. The editor uses Lucide for interactive icons, so pixel-identical rendering is not claimed.

## Local transcription
Python requirements now pin `faster-whisper==1.2.1` and `av==18.0.0` based on the compatibility workaround used in the previous conversation. Keep the existing working Python installation and downloaded model. If installing on a new machine, use `python -m pip install -r scripts/requirements-local-transcription.txt` and the existing model preparation instructions. Actual model execution was not tested here.

## Verification
Core TypeScript check for offlineDirector, topicIcon and subtitles passed using globally installed TypeScript 5.8.3. Source TS/TSX transpilation reported zero syntax errors. Selected engine tests ran using transpiled JS under Node 22.16.0, see accompanying results. Asset catalog and custom asset store tests cannot run without lucide-react; attempted before final selected run and failed at module loading. Full npm installation, React type checking, browser interaction, transcription and export remain unverified in this environment. Test on a copy of a project before replacing a working install. Browser project storage is origin-specific; use the same origin to retain local data and keep backups.

## Scope
This is the first implementation phase, not the entire roadmap. Full multitrack clips, arbitrary keyframe curves, true map/data/science engines, global style switching for all existing projects, deterministic offline encoding, VoxScore/KinetiFoley overhaul, exact recognized word timing, and production integration/performance tests remain outstanding. No new npm dependencies. Existing cloud and local transcription workflows preserved; previous project schema unchanged.
