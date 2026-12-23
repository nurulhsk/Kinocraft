import type { CanvasElement } from '../types/studio';
import { createVectorSvgFile } from './vectorForgeSvgExport';
import { vectorSvg as vectorDocumentSvg } from './vectorDocument';

/**
 * Transparent-object export for ONE illustration layer (owner
 * 2026-12-23: illustration parts must be individually editable /
 * selectable objects, not one flat card). PulseCut part layers and
 * VectorForge layers each carry their own editable vector model on
 * the element (`vectorGraphic` / `vectorForge`), so the selected
 * layer can leave the editor as a standalone transparent SVG — and,
 * rasterized by the caller, a transparent PNG — without opening
 * VectorForge or exporting the whole scene.
 *
 * Honest scope: only layers that actually carry a vector model are
 * exportable this way. Raster/chart/text layers return null instead
 * of a fake "transparent" copy of flattened pixels.
 */
export interface TransparentObjectFile {
  svg: string;
  filename: string;
  width: number;
  height: number;
  source: 'vectorGraphic' | 'vectorForge';
}

type ExportableLayer = Pick<CanvasElement, 'label' | 'vectorGraphic' | 'vectorForge'>;

export function isTransparentObjectExportable(layer: ExportableLayer): boolean {
  return Boolean(layer.vectorGraphic || layer.vectorForge);
}

function safeFilename(label: string): string {
  const base = label.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 55);
  return `${base || 'transparent-object'}.svg`;
}

export function transparentObjectSvg(
  layer: ExportableLayer,
  longEdge = 1024,
): TransparentObjectFile | null {
  if (!Number.isInteger(longEdge) || longEdge < 64 || longEdge > 8192) {
    throw Error('Transparent object long edge must be 64–8192 px.');
  }
  if (layer.vectorGraphic) {
    // Tight crop to the object's own ink; no background rect is ever
    // written (background:'transparent'), so the SVG stays editable
    // paths on transparency. Point-text layers cannot tight-crop
    // without font metrics — fall back to the full drawing frame,
    // still transparent, rather than failing the export.
    try {
      const file = createVectorSvgFile(layer.vectorGraphic, {
        mode: 'tight', longEdge, padding: 8, background: 'transparent',
      });
      return { ...file, filename: safeFilename(layer.label), source: 'vectorGraphic' };
    } catch (error) {
      if (!(error instanceof Error) || !/font metrics|visible filled or stroked/.test(error.message)) throw error;
      const file = createVectorSvgFile(layer.vectorGraphic, {
        mode: 'drawing', longEdge, background: 'transparent',
      });
      return { ...file, filename: safeFilename(layer.label), source: 'vectorGraphic' };
    }
  }
  if (layer.vectorForge) {
    const svg = vectorDocumentSvg(layer.vectorForge); // validates; no backdrop painted
    const [, , viewWidth, viewHeight] = layer.vectorForge.viewBox;
    const scale = longEdge / Math.max(viewWidth, viewHeight);
    return {
      svg,
      filename: safeFilename(layer.label),
      width: Math.max(1, Math.round(viewWidth * scale)),
      height: Math.max(1, Math.round(viewHeight * scale)),
      source: 'vectorForge',
    };
  }
  return null;
}
