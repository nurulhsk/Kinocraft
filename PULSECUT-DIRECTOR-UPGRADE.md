# PulseCut Director Upgrade

## Setup (Windows PowerShell)
Extract this archive into a new directory. Keep your original project and saved projects backed up. Use a Node version compatible with the existing Vite dependencies.

```powershell
npm install
Copy-Item .env.example .env
notepad .env
npm run dev
```

Enter a new OpenRouter key in `.env`, or connect through the existing PulseCut UI. Nemotron remains the default. Optionally set `OPENROUTER_FALLBACK_MODELS` to comma-separated model IDs and `OPENROUTER_VISION_MODEL` to an image-capable model you have confirmed is available to your account. Those models can incur charges. With vision enabled, uploaded thumbnails are sent to that provider; otherwise matching uses metadata. The original private credential was deliberately excluded; rotate it if it was exposed elsewhere.

## Workflow
Open PulseCut, provide narration and transcript/SRT, select cloud auto-direct, and generate scenes. The cloud path first groups acoustic windows into narrative shots, then requests data-only scene compositions in batches. Original vector shapes, text, media, per-object motion, optional camera and grade are compiled into editable native layers. Manual cuts and subtitle timing remain locked. Offline direction is retained as a separate workflow. Cloud compositions are no longer replaced by keyword-driven illustrations. Invalid responses are rejected; a configured fallback may be attempted on supported errors.

## Verification
Run `npm run test:pulsecut-director` (10 provider/contract tests passed during packaging). Changed TypeScript files passed transpilation syntax checks. Dependency installation was blocked by missing cached packages, so full TypeScript checking, production build, live cloud generation, browser playback and export were not verified here. No live provider request was made. Structural checks do not establish factual accuracy or visual quality; rendered-frame AI inspection, automatic visual revision, complete cloud access to every specialized engine, footage analysis and fully AI-authored sound design remain future work. Script-only mode retains its existing separate workflow. Historical test reports included in the original project are not new verification results.
