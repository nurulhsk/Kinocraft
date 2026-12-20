# Vector Forge: editable vector workspace

Open **Editor → Vector Forge**. You can draw an original path directly: choose **Draw new path**, place points in the preview, then **Finish path**. Select a path and drag its anchors or handles. Closed shapes support a solid fill or an editable two-color gradient. Use **Add vector to scene**. With that vector layer selected, reopen Vector Forge to update the same layer. **Download SVG** saves the vector artwork, without a background or external assets.

## Local prompt generation (preview)

Start Ollama on the same computer as the browser, with a compatible model installed locally, and allow your exact KinoCraft origin in `OLLAMA_ORIGINS` when cross-origin access is blocked. Enter the installed model name and describe the graphic. KinoCraft looks for installed weights and rejects cloud model names; it sends the text only to localhost. It accepts bounded coordinates, paints, and cubic control points rather than model-generated SVG markup. The browser itself builds the SVG.

A model responding successfully does not imply the graphic is good. Review the preview before adding it. Model choice and quality across subjects and languages have not yet been validated. The editor does not yet offer Illustrator-equivalent controls or automatic narrated use by PulseCut. Existing PulseCut graphics are unchanged.

Use **Insert anchor** to split the next segment without changing its shape, or **Delete anchor** to simplify it. **Bring forward** and **Send backward** change internal part stacking, without changing the scene's other layers. Prompt generation sends a constrained drawing schema and retries once if the response cannot produce a visible drawing.

- **Revise selected path** uses the same installed local model to change that single part. It keeps the other paths and their stacking order intact. Use **Undo prompt revision** before applying if the suggestion is not useful.
- **Open editable SVG** imports supported solid paths and basic shapes from a local file. Unsupported effects, unrepresentable transforms or gradients, filled compound holes, and active or remote SVG content are rejected rather than flattened or silently discarded.
- **Transform path** moves, rotates, scales, or flips the selected path. **Path joins and handles** opens closed paths at an anchor, joins open endpoints, and offers independent, smooth, and symmetric curve handles.
- **Combine flat shapes** supports simple straight-edged polygons. It replaces two selected paths with editable fill pieces; it does not yet perform curved/concave Boolean operations or preserve mixed strokes and paint.
- **Saved drawings** stores reusable copies in this browser. Open a saved copy as a new graphic; it does not overwrite the original project layer.
- The gradient inspector supports 2–12 color stops, their opacity and position, and linear and radial styles.

**Compare two styles** generates two distinct editable treatments and leaves the current drawing untouched until you select one. If the local model produces only one distinct result, that result remains selectable. Pen drawing supports click for a corner, drag for a curve, undo a point, and cancel the new path. Shape construction makes editable ellipses, rounded rectangles, polygons, and stars. Alignment and distribution use curve bounds. Straight-edge shape operations handle simple concave outlines, and outline offsets preserve the original path as a separate copy. Advanced strokes support cap, join, dash and opacity. Palettes are reusable; artboards are visual framing guides only.

SVG can also import representable gradients and supported transforms. It still rejects external or active data and any SVG styling that cannot be preserved. Do not infer arbitrary SVG parity.

**Editable drawing file** downloads a versioned `.kinovector.json` for sharing or editing later. Reopening uses an explicit editable copy and does not replace a project layer. It is self-contained and local. The SVG export panel also produces **PNG** with the same framing, size, padding, and transparent or solid background. PNG is a raster snapshot, not the editable file, and is limited to 16,777,216 pixels.

Compound SVG paths with closed outer and inner contours import as a single editable artwork layer. Use **Vector contour** to edit the outer boundary or an inner contour independently, and **Vector fill rule** to choose even–odd or nonzero winding. Names and editable contours survive the native drawing format; SVG export and tight crop retain the complete path. Compound paths are not eligible for the flat-only shape-combination and offset tools. SVG import accepts a constrained set of inline paint styles and representable root viewport mappings; unsupported clipping, executable data and external dependencies still fail closed.

**Trace local PNG** converts a simple logo, ink silhouette, or flat-color illustration into editable polygon paths or compound color contours. You can compare the image and traced artwork before opening an editable copy. This runs locally and does not recreate photographic textures. **Precise anchor coordinates** edits a selected point (including a compound’s inner contour) and its relative handle offsets. **Trim or divide by length** creates editable cubic geometry from a distance-based preview on supported paths without redrawing it; compound or dashed inputs are not eligible.
