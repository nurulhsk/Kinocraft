# AssetVault V3 — On-demand Graphics Integration

- Retains the original AssetVault modal layout, style, existing scene add and background controls.
- Adds **Create graphic** tab with locally generated bar, line, donut and Three.js wireframe SVG assets.
- D3.js powers chart geometry, Three.js powers perspective geometry. Both are existing project dependencies, not new engine installs.
- Generated SVG files use the existing import and save pipeline; then users can add them to scenes and apply the editor's existing motion controls.
- No prebundled graphics collection added. Graphics are created only on demand.
- Existing online CC0/public-domain search and user imports remain available.
- Existing GSAP, Remotion, FFmpeg, Lottie, Whisper and PulseCut code are not modified.

## Boundaries and validation
- These generated assets are **static SVGs**, not native fully editable chart layers or animated 3D objects. They can be animated as scene assets through existing controls.
- No automatic PulseCut-to-AssetVault selection or 3D scene renderer integration is claimed.
- Existing separate built-in asset catalog is retained for compatibility with other editor components.
- Build and full runtime tests are **not verified**: npm dependencies are not installed in this execution environment. Run `npm ci` and `npm run verify` in the extracted project before replacing an existing install.
- Online source licenses require manual verification; metadata is not a rights guarantee.
