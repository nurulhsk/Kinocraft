# Repo integration audit — Alisha's 16 repos (2026-12-23, round 2)

Honest answer: NOT complete copies of any repo. Every useful capability
that fits Kinocraft's existing engines is integrated as original code;
the rest is listed below with the reason it cannot/should not go in.

| Repo | Integrated into existing engines | Not integrated | Reason |
|---|---|---|---|
| ai-video-generator-claude (MIT) | transition timing, camera presets, format templates, audio-onset sync | Seedance/Higgsfield prompt skills | external paid model, not an editor |
| agent-video-toolkit (MIT) | frame cues, progress transitions, stagger/settle, layer tree | Remotion render stack, publishing/analytics | duplicate renderer; Kinocraft renders itself |
| paperclip (MIT) | roles, approval gate, pipeline stages | multi-agent company server, budgets DB | separate product, not video engine |
| archify (Apache) | story route, diagram-kind rotation, explainer clarity | PPTX export, architecture diagnosis, brand icons | out of scope; icon licences mixed |
| oh-my-openagent (Sustainable Use) | parallel checks, verify-retry idea | code/harness | licence forbids competing embed |
| hyperframes (Apache) | deterministic frame idea, transition catalogue shape | HTML renderer, hosted Studio, 450-block catalogue | duplicate renderer; catalogue licences mixed |
| OpenMontage (AGPL) | pipeline, quality gates, storyboard approval idea | code, provider registry | AGPL embed would force source offer |
| hypit (custom) | word-anchored chip, variant re-flow idea | SVML compiler, clone workflow, providers | licence forbids competing product |
| Pixelle-Video (Apache) | topic template, provider slot, format beats | ComfyUI/cloud generation, Streamlit UI | heavy/external cost; UI duplicate |
| Toonflow (MIT post-1.1.8) | storyboard shots, consistency bible, cards | infinite canvas, multi-tenancy, plugins | alpha, duplicate editor surface |
| openmotion (Apache) | Motion spec, reference-remake shape, variants | full studio, cloud, model gateway | duplicate product; external keys |
| Duix-Avatar (custom) | optional OFF adapter slot | avatar/voice clone models | licence + RTX/100GB, Vega 8 impossible |
| OpenCreator (Apache) | translation memory, dubbing template | downloader, Codex desktop, hosted credits | duplicate app; platform/ToS risk |
| ViMax (MIT) | storyboard shot list, shot scale, keyframe plan | Python agent service, external image/video models | external cost; duplicate runtime |
| CogVideo (Apache 2B) | optional OFF adapter slot | weights/inference | heavy GPU, minutes per clip |
| openshorts (MIT core) | hook scoring, shorts/reframe/caption plan | cloud/ (commercial licence), Gemini/ElevenLabs calls | cloud excluded by licence; external cost |

2026-12-23 late: re-added only these 16 after earlier PulseCut restore;
no Qwen anywhere; scene building untouched, cue motion after build;
no route/chip overlays. Duix/CogVideo slots default OFF.
