# PulseCut: OpenRouter Nemotron 3 Ultra

Copy `.env.example` to `.env` in the project root. Set `OPENROUTER_API_KEY` to a newly generated OpenRouter key. The default is `nvidia/nemotron-3-ultra-550b-a55b:free`, with `nvidia/nemotron-3-ultra-550b-a55b:free` as fallback. Only free Nemotron 3 Ultra model IDs are permitted. Restart the server after editing `.env`. No key is bundled in this archive.

Run `npm install` then `npm run dev`. In PulseCut, load the voiceover and import SRT or paste a transcript (or use existing local speech recognition). Click the Nemotron 3 Ultra / OpenRouter cloud direction button, then generate scenes. Cloud audio transcription was removed because the chosen models support text/image input. Script and any uploaded media thumbnails used for cloud direction are sent to OpenRouter. The offline director remains available.

This replaces the provider, not the existing scene schema or artwork engine. It does not add arbitrary SVG generation. Free availability and quotas may change. `npm run test:openrouter` runs four mocked provider tests; no live credential was used, and full application builds/browser integration are unverified.

## Private preconfigured edition
This ZIP contains a live credential in the server-side .env file. Do not share or publish it. Run npm run dev from this directory. Replace the key after revocation or expiration.
