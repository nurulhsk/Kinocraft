# Documentary Studio 1.0

Based on PhysicsMotion 1.0. Search Graphics for `documentary`, insert a graphic and select it in the Inspector to edit editorial controls. Six new original rendering mechanisms: newspaper headline, quotation, evidence board, document excerpt highlight, source citation and historical timeline. All use the existing shared Canvas renderer; no new runtime dependencies. Sample content is explicitly placeholder text. Sources are user-entered, not retrieved or verified. Evidence and timeline accept up to four lines formatted `label | detail`; timeline order is user-provided and spacing is categorical, not proportional to dates. Document highlight accepts up to eight pasted lines; no PDF/image import or OCR. Text may be abbreviated visually; check preview before export. The paper and ink controls apply to paper-based designs; primary and secondary graphic colors control accent colors. Animation is timestamp-based and uses the existing clip timing and speed settings.

## Verification
- 96 selected unit tests passed (see DOCUMENTARY-TESTS.txt). Tests executed from transpiled CommonJS modules with Node's built-in test runner. Custom asset storage and the two catalog test files were excluded.
- 89 TypeScript/TSX source modules transpiled with no syntax diagnostics; strict type checking of documentaryStudio and animatedGraphics plus their dependencies passed.
- All six new graphics produced differing raster frames at 0.2s and 3s and identical PNG bytes for repeated rendering at 3s, using skia-canvas in the verification environment only.
- Full React build, browser editing, persistent project reload and encoded video export not verified.
- Existing dependency manifests retained. Install with `npm install`, then `npm run dev`.
