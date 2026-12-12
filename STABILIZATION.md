# Kinocraft stabilization — incremental release

## Changes
- PulseCut retains the whole-story plan and each validated completed batch. Clicking Generate AI video again with identical inputs reuses the contiguous saved prefix; changed inputs do not reuse unrelated results. Continuity context is rebuilt in order. Start fresh bypasses the saved job.
- Stop generation aborts the browser request and prevents further scene processing or timeline application. The upstream server/provider may continue an already submitted request; cancellation is not guaranteed at the provider.
- The checkpoint is cleared after successful timeline application. One job per browser origin is retained in localStorage; on quota/blocked storage, recovery is session-only. The checkpoint contains generated narrative/scene data, not credentials or original media. Restore the same narration and media inputs to resume; uploaded media IDs may change after reload, preventing reuse. Start fresh also clears the matching job.
- Batch validation rejects missing, duplicate, and composition-less scenes before checkpointing. Cached compositions are checked again against current media IDs. An invalid prefix invalidates downstream reuse.
- npm run verify now includes recovery and engine registry tests.

## Deliberately unchanged
The native StageCanvas exporter remains primary. No automatic routing to the limited standalone Remotion renderer, project schema migration, timeline redesign, AI visual critic, or App.tsx-wide refactor has been attempted. These require separate compatibility and runtime testing. No new dependencies were added.

## Validation
See STABILIZATION-TESTS.txt for the actual standalone test run. TSX syntax transpilation passed; this is not a full type check. npm ci --offline --ignore-scripts failed because a dependency was absent from the local npm cache. Complete npm ci, npm run verify, and Windows browser/export and live OpenRouter tests before production use. Test stop/resume with a multi-scene job, start fresh, and a changed transcript. No live API credentials were used.
