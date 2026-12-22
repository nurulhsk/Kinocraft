# Curated graphics library

Based on Kinocraft Phase 1 Offline Director. No new runtime dependencies. Existing projects, imported assets, local transcription pins and original asset IDs are retained.

## Browsing
The Graphics category opens by default in both the asset dock and library. The curated catalog shows one representative for each category/element mechanism, shape kind, pattern engine, or motion entrance; repeated sample copy and palette variants are hidden. Lucide component aliases are deduplicated by component identity. Existing starred assets can still be found via Favorites, which searches the original catalog and opens All Categories. This is a browsing curation change, not a deletion of the legacy catalog. Example topics from hidden variants are not independently searchable in the curated view. Ordinary color and existing content controls remain available where supported.

## Original animated illustrations
20 hand-authored procedural Canvas graphics: wind turbine, solar energy, water cycle, forest loss, factory conveyor, planetary orbit, atomic model, DNA, heartbeat monitor, data network, microprocessor, battery charging, balance scale, money transfer, pipeline, traffic, gears, radar, wave propagation and rocket launch. All are schematic illustrations, not scientific simulations or measured data. Their internal moving parts are evaluated from scene-local time, not a free-running CSS animation. Preview thumbnails animate on hover. Add or drag an asset into a scene, then use the Inspector for primary/secondary color, speed (0 freezes animation), size, position, opacity and existing layer effects. The preview and export call the same drawAnimatedGraphic function for new graphics. The older asset families retain their existing rendering behavior, including known limitations of legacy pattern and shape export. No changes to video encoder or PulseCut generation logic in this release.

## Verification
- Core animated graphics and studio types: tsc --noEmit passed.
- New dependency-free command-level test: 1 test passed, checks all 20 mechanisms for distinct drawing commands, time-dependent motion, deterministic evaluation, zero speed.
- Independent real Skia Canvas render test: 20/20 unique output hashes, different frames at two timestamps, repeatable frame at same timestamp. Contact sheet visually inspected.
- 63 TS/TSX modules syntax checked, 0 diagnostics.
- Full npm install blocked by missing offline cache entry for @google/genai; full application build, catalog regression suite and browser/export integration not run. Standalone test compilation lacked Node type declarations in the environment; emitted JavaScript ran successfully. Project declares Node types as a dev dependency.

## Run
Extract to a new folder, npm install, npm run dev. Existing Python setup should remain unchanged. Back up important projects first. Test one graphic at different playhead positions and export a short clip before relying on it for production.
