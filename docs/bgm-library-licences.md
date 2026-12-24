# BGM library — licences

Royalty-free beds live in `src/data/bgmLibrary.ts`. Rules (2026-12-24):

- Only **CC0 / public-domain** beds may be bundled or linked in the
  catalog: commercial use and redistribution allowed, no credit owed.
  Credit and licence are still recorded per bed and exported with the
  video (`bgmCreditsText`).
- **Pixabay-licence tracks are never bundled**: that licence forbids
  standalone redistribution. A Pixabay track may only enter a project
  as the user's own download (custom audio). Content ID claims can
  still occur on Pixabay music; the licence certificate disputes them.
- Before adding a bed: open its source page, confirm the licence
  there (catalogues copy uploader labels), record creator, source
  page, licence URL and verification date. No NC/ND licences.
- Procedural beds (`AUDIO_TRACKS` note recipes) remain the fallback
  when no royalty-free bed matches the section emotion. The
  own-creation path is kept for later improvement, never deleted.
- Every emotion (neutral, calm, sadness, curiosity, tension,
  urgency, hope) has a first-choice CC0 bed. When a story's emotion
  sections change, each section gets its own royalty bed,
  crossfaded in preview and both export paths; credits for every
  bed used travel with the project (`bgmCredits`).
