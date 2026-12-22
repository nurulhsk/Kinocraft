# Advanced engine integration — increment 1

Based on Phase 5. No dependency versions or project schema changed. Native preview/export remains the default. This is a source release, not a bundled installation.

## UI
Editor workspace → Production tools. Use Check engines to probe executables, then choose Auto-Editor (audio-based cuts with threshold and margin), Piper (local WAV narration), or Remotion graphics (validated standalone composition JSON to MP4). Download outputs; use WAV in PulseCut's voiceover upload. Video files are not automatically imported into the native image asset library, which does not accept video. Outputs are separate from native timeline editing. All requests are local-only; temporary directories are cleaned, tool arguments are not passed through a shell, and concurrent processing is limited. Cancel requests abort the direct subprocess; descendant process termination is not guaranteed. Video upload limit 100 MB; narration 12,000 characters; graphics JSON 1 MB. Remotion composition limits remain 120 seconds, rectangle/circle/text layers only.

## Setup (Windows)
Run `npm ci`, `npm run verify`, `npm run dev` in the extracted directory. Install Auto-Editor from https://github.com/wyattblue/auto-editor/releases and Piper from a compatible distribution; configure the executable paths and model in `.env` using `.env.example`. Piper requires the matching ONNX model/config; verify its voice license. Original Piper repository was archived; choose a maintained compatible distribution where appropriate. Use real executable paths, not shell command strings. Check installed CLI options if using a different version.

## Graphics workflows
```
npm run generate:chart -- engines/composition/chart-example-data.json chart.json
npm run generate:3d -- perspective.json
npm run render:graphics -- chart.json chart.mp4
npm run export:hyperframes -- chart.json hf-chart
cd hf-chart
npx hyperframes preview
npx hyperframes render
```
The D3 generator creates animated horizontal comparisons from supplied nonnegative data. The Three.js generator projects box edge geometry through a perspective camera into editable 2D lines represented as rectangles. It is not a full WebGL 3D scene editor. The HyperFrames exporter generates timed HTML/SVG plus a local copy of GSAP, with a deterministic frame sampler and no user-supplied scripts. It requires a compatible HyperFrames CLI; upstream currently specifies Node 22.19+ and FFmpeg. Check lint/preview before rendering. Generated directory must not already exist. No arbitrary HTML execution endpoint was added. HyperFrames export only supports the standalone graphics contract, not full native project conversion. GSAP runtime is already an existing dependency. No automatic renderer switching was added.

## Official agent skills (optional for external coding agents)
```
npx skills add remotion-dev/skills
npx skills add greensock/gsap-skills
npx skills add heygen-com/hyperframes
```
These are coding-agent instructions, not plug-and-play runtime engines. PulseCut receives expanded local guidance for deterministic motion and truthful chart design. Official skills are not bundled or automatically loaded by OpenRouter. Review upstream terms (including Remotion's license and GSAP's terms) before redistribution/commercial use. 

## Verification and gaps
See PRODUCTION-TOOLS-TESTS.txt. Existing source and dependency lock preserved. Syntax transpilation of changed TS/TSX succeeded. No node_modules, Auto-Editor, Piper, or HyperFrames CLI installed in the test environment. No actual external engine renders, browser integration, D3/Three generator execution or full production build verified. Native timeline integration, advanced GSAP plugins, full 3D, official skill ingestion, full Remotion/HyperFrames project parity and automated visual critic remain future work.
