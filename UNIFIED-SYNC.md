# Unified Sync upgrade
Base: Kinocraft-Offline-Export-Upgrade.zip. Only editor playback plumbing and shared audio playback helpers changed. Inspector, tool modals, generation algorithms, project format, and FFmpeg exporter files are unchanged.

- Editor has isolated voiceover, VoxScore and Foley playback instances; tool auditions retain original singleton paths.
- Narration is the authoritative clock while it is required. Playback waits during loading/buffering, times out after 15 seconds, and continues from a monotonic clock after narration ends.
- Custom soundtrack uses loop-aware drift correction; generated library notes follow project time rather than a free-running interval. Foley playback is stopped on pause, seek, buffering and end.
- Existing pause-on-scrub behavior is retained. No new UI controls or dependencies.

Validation: 102 selected utility tests passed (excluded customAssetStore and smartDirectorEngine, plus data catalog suites); 96 TS/TSX modules transpiled without syntax diagnostics; strict type checking passed for four modified utility modules. Real Chromium HTMLAudioElement test performed five seek/play/pause cycles and an end-of-media check. The 30-minute and 100-seek unit tests use simulated timestamps, not actual 30-minute playback or 100 live UI interactions. Full React build, actual mixed soundtrack/Foley synchronization and Windows browser integration remain unverified. Audio timing is sampled by the browser; a frame-level guarantee under arbitrary CPU load is not established.
