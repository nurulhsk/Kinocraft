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
4. Open Kinocraft and generate with PulseCut as usual. The first time,
   Chrome may ask whether the site may access your local network —
   choose **Allow** (that is Kinocraft reaching Ollama on your own
   computer; nothing leaves the machine). When the model is
   running you will see "Qwen3 4B directing … scenes" and the plan is
   cached, so regenerating the same audio is instant.

## If it still says "brain directing"
Kinocraft now names the exact missing step in its message:
- "Ollama is not running" → install/start Ollama (step 1).
- "cannot talk to it yet" → Chrome's local-network permission was not
  allowed (address-bar icon → Site settings → Local network access →
  Allow, then reload), or `OLLAMA_ORIGINS` is not set / Ollama was not
  restarted after setting it — steps 3–4.
- "Qwen3 4B is not downloaded yet" → the pull has not finished; wait
  for `ollama pull qwen3:4b` to complete — step 2.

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
