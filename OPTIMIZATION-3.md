# Optimization 3 — memory management
- Project media reference scans no longer construct temporary JSON strings; shared immutable history branches are traversed once per scan.
- Existing saved-snapshot gates, draft protections, undo/redo limits, backup retention and IndexedDB transactions remain in place.
- Voiceover decode consumes its freshly allocated ArrayBuffer without making a second full copy.
- Legacy voiceover availability checks cancel unused response bodies.
- Replacing/resetting an export result releases its previous local blob URL immediately.
- No renderer changes or dependencies. No project data format changes.
- New reference traversal tests: 3 passed; existing encoder tests: 5 passed; modified files transpile successfully. Browser profiling, full build, and live project/export regressions not performed.
