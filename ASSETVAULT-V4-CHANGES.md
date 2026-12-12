# AssetVault V4 — PulseCut discovery handoff

- Added an optional checkbox inside PulseCut to search Wikimedia Commons on demand while generating scenes.
- Bounded to three distinct narration phrases and at most one result per phrase; no bundled media and no external AI service.
- Imports only supported images up to 12 MB, persists through the existing AssetVault store, and supplies imported assets to the existing PulseCut selection pipeline.
- Keeps offline fallback and existing editor layout; does not change Whisper.
- Commons metadata is not a legal guarantee. Users must verify each source before publishing.
- This is an initial bridge, not full semantic visual recognition or a comprehensive video/SFX asset service.
- Build/runtime tests are not completed in this environment.
