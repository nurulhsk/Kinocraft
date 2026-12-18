# Offline editorial beat checkpoint

Base candidate: `98ec7c3c289af3727f65bfd984ccd7c57d05d5c0`. A subtitle cue is no longer automatically a visual cut. Original authored/recognized caption timing remains independent from visual scenes, including scene-local preview, export and caption-only revisions. Explicit cause, contrast or sequence narration can create independently editable clause panels and a timed directional connector. Unmatched passages are marked for review rather than presented as successful decorative filler.

## Evidence

- Strict TypeScript lint, 8 focused regression tests, and production build passed. Source patch apply-check passed on the exact base. The private and public speech runs on the immediately prior revision kept all raw cue timings, produced fewer visual scenes, and retained full narration coverage. Tests checked clipping, scene crossing, pause timing, and absolute caption anchoring. The private run is not a full re-export at this revision.
- The final exact production revision used the real app and local ASR on a short synthetic relation fixture: 2 visual beats, including a five-object animated diagram. Save/reopen, layer visibility edit and restore passed. GUI Download produced H.264/AAC at native 1920×1080, 60 fps, 4.850 seconds. Independent decode read 291 frames, 269 unique digests.
- 60 fps is the minimum for the requested project, and 1080p is acceptable; UHD is optional. This smoke does not prove studio-quality output for all narration, original artwork generation, visual suitability of every scene, or broad production readiness. User source media, transcripts, project data and outputs are intentionally absent. No live deployment.
