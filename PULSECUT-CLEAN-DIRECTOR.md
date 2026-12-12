# PulseCut — clean director rebuild

## How to run
Extract into a new directory, install project dependencies (`npm install`), and start `npm run dev`. Open PulseCut, add a voiceover and transcript/SRT, connect OpenRouter via API settings, choose a visual style, and press **Generate AI video**. It directs and builds in one operation. The action replaces the timeline to keep voiceover synchronization; the existing project undo mechanism remains available. **Build locally (limited)** is an explicit separate alternative. Script-only storyboard generation remains local and is labeled accordingly.

## Changes
- Main action no longer silently invokes the offline template path. Cloud failure stops generation without applying the timeline. No second Build action is necessary.
- Original compositions bypass legacy scene template construction. The provider response schema no longer requires a layout ID, icon, pattern, chart placeholder or other legacy properties. Vector layers support optional non-square viewBoxes and independent keyframes. The shot prompt includes the stage aspect ratio. Two-shot requests reduce output size at the cost of more API calls.
- Removed manual acoustic tuning, layout remix, competing local director toggles, redundant timeline append, and fake layout previews from the primary workflow. Retained source/media, subtitles, timing edits, visual style, sound toggle, and connection settings. The local script-only workflow retains its timing and layout controls but no longer exposes competing director toggles.
- The provider must return a valid original composition for every AI scene. Existing story grouping and SRT boundary protection retained. Audio stays at time zero. Uploaded asset pixel analysis still requires a separately configured vision-capable model (`OPENROUTER_VISION_MODEL`).

## Verification and limits
- 10 mocked provider and contract tests passed; 16 TypeScript targeted compiler, batch and offline regression tests passed, including new tests for direct vector compilation and two-shot batch size. The six modified TS/TSX files passed syntax transpilation.
- The included deterministic compiler fixture uses real composition/vector and keyframe code, not a live model. The PNG is a standalone rasterization of the fixture's start/end poses, not a screenshot of the application. Headless Chromium did not complete in this environment.
- npm registry DNS lookup failed (EAI_AGAIN). No full app build, live model request, UI integration or export test was possible. Live visual quality, provider availability and free model quotas remain unverified. No guarantee of error-free behavior. No AI visual critic/automatic rendered-frame revision has been implemented. Local script generation remains a limited separate path; automatic sound scoring remains rule-based.
- No private .env or API key is included. Configure your own server-side key. Prior historical test reports bundled by the original project are not evidence of tests performed for this release.
