# DataMotion 1.0

Based on SceneBuilder 1.0. Search Graphics for `datamotion`, add a chart and select it to edit its dataset in Inspector. Five distinct Canvas renderers share the existing preview/export path. No added dependencies. Existing asset identifiers are unchanged.

## CSV formats
- Bar race, line and area: `time,A,B` followed by rows in playback order. Each row has equal duration; time labels are categorical, not parsed dates. Values interpolate linearly. Bar ranks change immediately on crossing. Line and area support negative values; race requires nonnegative values. Race supports six series, line/area twelve.
- Treemap: `label,value`, up to 30 positive values. Areas proportional to values, sequential reveal.
- Sankey: `source,target,value`, up to 40 links, eight sources and eight targets; two-column weighted links, not a general multi-stage network. Zero flows/rectangles omitted.
- All: up to 200 data rows, 200 KB, UTF-8 CSV, quoted fields and CRLF supported. Sample values are illustrative. Invalid input does not overwrite the applied dataset.

Controls: title, units, text color, show labels, duration, existing graphic colors and speed. CSV import/export and text editing. The animation stops on its final frame. Set duration to fit your scene. Values displayed are rounded to four significant digits; stored values remain unchanged. No spreadsheet-grid UI or smooth rank reordering yet.

## Verification
54 selected tests passed (DATAMOTION-TESTS.txt), 70 source modules transpiled without syntax errors, core graphics TypeScript checked, five chart raster renders changed with time and reproduced at equal times. Full React build, live Inspector interaction, project reload and encoded export not verified because dependencies are not installed in the testing environment. Preserve a backup of the working installation.
