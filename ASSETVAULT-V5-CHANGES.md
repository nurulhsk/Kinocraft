# AssetVault V5 — Explainer Studio

Adds on-demand deterministic SVG illustrations to AssetVault without remote AI or a bundled stock library.

## New
- `src/utils/vaultExplainerBuilder.ts`: six illustration templates: character, room, city, savings, inflation, science; customizable palette, caption, character expression, clothing color; XML escaping.
- `src/components/AssetVaultModal.tsx`: Explainer Studio tab with live preview and save to existing AssetVault, preserving existing modal structure and visual styles.
- Saved SVG illustrations can be inserted into scenes and animated with existing editor motion controls.

## Scope and limitations
- Illustrations are static SVG templates, not generative AI or rigged/animated characters.
- No automatic narration-to-scene planning, character identity consistency, or auto-synchronization to subtitles in this release.
- Existing Whisper code untouched.
- Full npm verification not run because project dependencies are not installed in this environment. This release is a development preview.
