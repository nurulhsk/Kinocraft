import {vectorSvg,type VectorGraphic} from './vectorForge';

/** PulseCut-generated tight layers use a square, normalized 0..1000
 * coordinate domain, then an explicitly non-square scene layer.
 * The x/y scales are already baked into the layer rectangle: SVG must
 * fill that viewport exactly, just as the CPU renderer stretches its
 * decoded square image. Default SVG 'meet' would shrink thin subjects to
 * a tiny square inside the rectangular layer in browser preview.
 *
 * Use only for generated normalized layers with diagramFit:'fill'.
 * Ordinary VectorForge SVG, imported assets, authored geometry and its
 * aspect ratio remain untouched. No nodes, paths or groups are mutated. */
export function pulseNormalizedVectorDataUrl(graphic:VectorGraphic):string{
 const svg=vectorSvg(graphic).replace(/^<svg(?=\s)/u,'<svg preserveAspectRatio="none"');
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
