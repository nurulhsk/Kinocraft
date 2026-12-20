# Vector Forge: editable vector workspace

Open **Editor → Vector Forge**. You can draw an original path directly: choose **Draw new path**, place points in the preview, then **Finish path**. Select a path and drag its anchors or handles. Closed shapes support a solid fill or an editable two-color gradient. Use **Add vector to scene**. With that vector layer selected, reopen Vector Forge to update the same layer. **Download SVG** saves the vector artwork, without a background or external assets.

## Local prompt generation (preview)

Start Ollama on the same computer as the browser, with a compatible model installed locally, and allow your exact KinoCraft origin in `OLLAMA_ORIGINS` when cross-origin access is blocked. Enter the installed model name and describe the graphic. KinoCraft looks for installed weights and rejects cloud model names; it sends the text only to localhost. It accepts bounded coordinates, paints, and cubic control points rather than model-generated SVG markup. The browser itself builds the SVG.

A model responding successfully does not imply the graphic is good. Review the preview before adding it. Model choice and quality across subjects and languages have not yet been validated. The editor does not yet offer Illustrator-equivalent controls or automatic narrated use by PulseCut. Existing PulseCut graphics are unchanged.

Use **Insert anchor** to split the next segment without changing its shape, or **Delete anchor** to simplify it. **Bring forward** and **Send backward** change internal part stacking, without changing the scene's other layers. Prompt generation sends a constrained drawing schema and retries once if the response cannot produce a visible drawing.
