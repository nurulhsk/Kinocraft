# KinoCraft

Android-first explainer video creator with a built-in media library, VectorForge graphics editor, PulseCut voiceover/SRT studio, and offline/cloud export pipeline.

## Tech Stack
- **Frontend**: React 19, TypeScript 7, Vite 8, Tailwind CSS 4, Three.js / React Three Fiber, Pixi.js 8, GSAP 3, Lottie, D3 7, Remotion 4
- **Backend & Export**: Express 4 (`server.ts`), Playwright, Sharp, Mediabunny, Zod 4
- **Motion & Transcription**: Python 3 (`api/pulse-motion.py`, `api/pulse_catalog.py`, `scripts/*transcribe.py`)

## Project Layout
- `src/components/` — Studio UI, timelines, inspectors, modals (PulseCut, VectorForge, AudioMaster, CaptionStudio, Editorial, Documentary)
- `src/utils/` — Core engines, state, media, subtitle parsing, safety validation, and unit tests
- `api/` — Python motion composer, semantic IR, documentary director, and bundled vector catalog
- `engines/` — Remotion composition worker, GSAP adapter, Hyperframes exporter, and engine registry
- `cloud/` — Private gateway runner
- `scripts/` — Release verification, benchmarking, E2E/recovery tests, and transcription helpers

## Getting Started
```bash
npm install
npm run dev
```

For local server export and Python motion composition, ensure Python 3 and FFmpeg are installed (override the interpreter with `PULSECUT_PYTHON` if needed). The Vercel frontend uses browser-based rendering rather than the local Express server renderer. Its `/motion-compose` endpoint runs the deployed Python composer through the Vercel Python function.

## Common Scripts
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm test` — Unit tests (`src/utils/*.test.ts`, `src/data/*.test.ts`)
- `npm run test:export` — Export pipeline & encoder tests
- `npm run test:recovery` — Recovery & engine registry tests
- `npm run test:graphics` — Remotion composition contract tests
- `npm run test:security` — Local request policy & private gateway tests
- `npm run build` — Production Vite build
- `npm run verify` — Full lint, test, and build suite

## Status
Beta candidate — see `P17.1-RELEASE-AUDIT.md` for current release verification status and open gates.
