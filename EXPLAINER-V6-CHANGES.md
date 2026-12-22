# V6 — PulseCut explainer storyboard (experimental)

- New offline `pulseExplainerDirector.ts` maps English/Hindi/Bengali narration beats to categorized visual concepts.
- Script-to-Scene storyboard defaults to a new **Auto-build layered animated explainer** toggle.
- Builds layered, editable scenes: character shapes, subject icon, caption and background, with staggered entrance and loop motion using existing editor animation types.
- Preserves existing legacy script storyboard when the toggle is disabled.
- Does not touch Whisper, the main editor layout, asset databases, export pipeline or online APIs.
- **Limitations:** Characters are abstract geometric figures, not rigged expressive actors. Animations are the existing editor's entrance/loop effects, not genuine walk cycles or interactions. Scene durations are estimated from script, not automatically aligned to narration audio. No new D3 or Three rendering path is introduced. No full build or runtime validation was possible in this environment without dependencies.
