# P14 release candidate — certification withheld

P13 runtime unchanged. Added a release verification runner: `npm run verify:release` after `npm ci` and `npm run install:renderer`. It records each gate independently and exits nonzero on failure; automated success is not production certification.

Host results: 85 Node regression tests and 16 selected PulseCut tests passed using a TypeScript transpilation loader (not type checking). Real FFmpeg synthetic two-second MP4 and WebM encoder benchmark passed. Offline dependency installation failed due to uncached zustand; online attempt timed out. Full lint and build blocked by unavailable dependencies. No browser or Windows end-to-end test, long-form export, live security audit or licensing certification. See raw logs.

On Windows run the release runner, then complete manual gates in P8.8-RELEASE-CANDIDATE.md. Keep software encoding default. Do not treat this package as certified.
