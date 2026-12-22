# KinetiFoley Pro — 112 sound designs

Built on `Kinocraft-Custom-Caption-Fonts.zip`. The 12 legacy presets and synthesis branches remain available. This release adds 100 new procedural sound recipes with layered oscillator, resonant material, noise, transient and multi-event synthesis. All presets are generated locally: no samples, licenses, API keys or dependencies to download. These are stylized synthesized sound effects, not professionally field-recorded Foley samples.

## Using the library
1. Open the existing Inspector **SFX** tab and select a layer.
2. If no SFX is attached, use the existing Add SFX button. Then search/filter the **Foley Sound Engine** library, click a sound to select and audition it, or use the existing Audition button.
3. Existing volume, pitch, brightness, trigger, spatial pan, delay and physics controls still work. Selecting a different sound or trigger returns a smart first-impact cue to normal entrance-based timing.
4. Deselect the layer and use **Auto-Foley Scene** to score suitable unassigned layers without changing any existing assignments. **Classic auto-score** retains the earlier scoring behavior. **Re-score existing SFX** prompts before replacing enabled effects on unlocked, visible layers; locked and muted assignments are preserved by smart scoring.

## Smart scoring
Rules evaluate the layer type, explicit graphic kind, visible and moving SceneBuilder parts, animation, physics mode, simple keywords and chart values. The engine prioritizes informative graphics and headings, leaves decorative layers silent where possible, avoids overlapping estimated cue intervals, and reduces automatic sound volume during visible caption intervals. This is not real-time speech detection or true semantic AI; it does not infer audio from image pixels. Gravity/bounce uses the first physics impact anchor if it lies inside the layer's clip; the manual offset remains adjustable. Additional collisions or every individual object action are not detected. Existing PulseCut automatic Foley scoring calls the smart scorer; the cloud director replaces only template-provided SFX, not any scene-generation logic. Existing projects are not automatically rescored. No changes to VoxScore, Caption Studio, LyricMotion, classic workspace, graphic rendering, or offline export implementation.

## Verification
- 142 selected unit tests passed, including old classic scoring, new contextual scoring, first-impact timing, existing assignments, and all 100 unique deterministic PCM samples.
- 100/100 new sound designs rendered using the actual KinetiFoley Web Audio graph in Chromium OfflineAudioContext, producing finite, non-silent stereo output with the scheduled onset.
- 111 TS/TSX source modules syntax-checked; focused strict TypeScript validation passed for the Foley engine and its dependencies.
- Asset catalog and custom asset storage tests excluded because lucide-react is unavailable in the test environment. Full React/Vite build, actual GUI interaction, Windows runtime and complete encoded video export have not been independently verified.
- Sound quality is subjective; listen to the provided audio preview or audition individual sounds in the SFX panel. All presets use the same audio graph for preview and offline export.

## Optional demonstration file
`Kinocraft-Foley-Preview.mp3` contains ten representative new sounds, in this order, at 1.5-second intervals: deep trailer impact, fast air pass, steel plate strike, data growth arpeggio, robot servo sweep, rain patter, truck passing, paper page turn, heartbeat, coin stack. Rendered from the new PCM synthesis function; not a recording of a live UI session.
