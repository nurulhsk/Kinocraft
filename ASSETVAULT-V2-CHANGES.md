# AssetVault V2 — online-first lightweight rebuild (initial implementation)

- Keeps existing AssetVault window, styling and scene callbacks.
- On first startup of this V2 copy, clears the legacy user-imported visual and audio libraries once. Saved projects and scene copies are not erased. Back up the original app/browser profile first. This reset is irreversible for the old library.
- Defaults to on-demand Wikimedia Commons discovery; only results labelled CC0 or public-domain by Commons metadata and with sufficient image dimensions appear. Metadata is NOT a legal guarantee. Inspect source pages before publication; third-party rights may apply.
- Download selected JPEG/PNG/WebP files into the existing local asset importer. Remote download may fail due to CORS, permissions, size or MIME restrictions. No bundled stock photos or video files added.
- Keeps local imports, editable layer saves, favorites, audio, and add-to-scene controls.
- Whisper, PulseCut logic, original editor layout, Remotion and rendering code unchanged.

## Known limitations
- Not yet a complete automatic PulseCut-to-online-AssetVault pipeline; PulseCut is unchanged.
- No video stock search, no automated source-level rights audit, no global catalog federation, no persistent online cache or API-key service.
- The separate built-in icon/graphics catalog used elsewhere in the editor is preserved to avoid breaking other workflows; this reset targets the AssetVault personal library.
- This environment could not install npm dependencies offline; lint/build/runtime integration were not verified. Run `npm ci`, `npm run verify` on Windows before replacing your existing installation.
