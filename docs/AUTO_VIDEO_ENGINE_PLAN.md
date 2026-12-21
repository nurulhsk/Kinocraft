# KinoCraft — Most Advanced Auto Video Engine: Plan

Owner directive (2026-12-21): make KinoCraft the world's most advanced
auto video generator WITHOUT external AI — no external AI model or API.
Complete documentary/explainer videos, automatically. Transitions,
animation, motion and editing all most-advanced/high-end, never ordinary.

## Architecture
- PulseCut (main engine): audio in, in-browser Whisper timed captions,
  decides scenes, layers per scene and backgrounds from audio + captions,
  then instructs the other 19 engines.
- Vector Forge: graphics/illustrated SVG, layer by layer, every layer
  properly animatable; Illustrator-level, prompt-based, high-end art —
  exactly what PulseCut asks, never ordinary lines/art.
- Style follows each video's requirement; documentary + explainer first.

## Audit findings (2026-12-21)
- Repo split: main (advanced manual Vector Forge, Gemini PulseCut, Ollama
  Vector Forge prompts) vs this branch (Whisper, engine registry, pipeline)
  vs feature/vector-forge-offline-prompt-planner (deterministic offline
  generation, 6 families, VectorDrawingDirection contract, no producer).
- PulseCut cannot generally instruct Vector Forge yet.
- Vector Forge gaps vs Illustrator: no text tool, no curved Boolean,
  no PDF export.

## Order of work
1. Unify the three lines into one base on this branch.
2. Remove Gemini/Ollama dependence; deterministic PulseCut planner.
3. PulseCut -> Vector Forge producer: structured drawing directions with
   per-part identity, placement, palette, animation/timing; layers stay
   addressable in the scene graph.
4. Broaden procedural illustration library far beyond 6 families, with
   validation and honest rejection.
5. Word-level timing; bundle/pin Whisper model + library with checksums.
6. Proof: unattended first cut from held-out narration + decoded QC.
7. Merge to main only when verified.
