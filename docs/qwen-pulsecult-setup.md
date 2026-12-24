# Qwen3 4B in PulseCut — one-time setup (Windows)

One shared model copy helps PulseCut now, and the same copy will help
VectorForge and the motion engines later. It runs on your own computer
through Ollama; nothing is sent to a cloud API, and after the one-time
download it works offline. If it is not running, PulseCut simply uses
its existing brain — no switch to flip.

## Steps (once)
1. Install Ollama from https://ollama.com (Windows installer).
2. Open PowerShell and run:
   ```
   ollama pull qwen3:4b
   ```
   (about 2.5 GB download, once)
3. Allow Kinocraft to talk to it: set the environment variable
   `OLLAMA_ORIGINS` to `https://kinocraft.vercel.app`
   (Windows Settings → search "environment variables" → New, under your user),
   then quit and restart Ollama from the system tray.
4. Open Kinocraft and generate with PulseCut as usual. When the model is
   running you will see "Qwen3 4B directing … scenes" and the plan is
   cached, so regenerating the same audio is instant.

## Honest expectations
- First plan on a Ryzen 5 CPU takes a while (roughly 1–3 minutes for a
  short script, chunked with progress); the cache makes repeats instant.
- The model directs meaning/emotion/hero/subject/palette/transition/
  camera, BGM bed/sections from its emotion arc, and named-event SFX
  (no SFX when it says none). Subjects the built-in library cannot
  draw are illustrated fresh by the same model through VectorForge
  (up to 6 per video, cached). Script-built scenes get the same
  direction as PulseCut audio scenes, and a cached plan re-applies
  instantly on reload.
- Fine-tuning it for Kinocraft's exact plan formats comes after the
  usable add is proven in your preview (owner sequence).
