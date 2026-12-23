import type { LocalSceneDirection } from './localDirector';

/**
 * Renderer selection (owner 2026-12-23): not everything needs
 * VectorForge vector graphics. PulseCut, helped by the fine-tuned
 * per-engine Qwen decision, selects the renderer this scene needs:
 *   - vector      flat illustration (VectorForge, clean composition)
 *   - three3d     Three.js perspective/depth scene (MIT)
 *   - d3-data     D3 data visualisation (ISC-style licence)
 *   - typographic Type Motion / Scene Template layout
 * GSAP easing (motionComposer) and Remotion-style programmatic
 * interpolation already drive motion; HyperFrames export exists in
 * engines/hyperframesExport.mjs. Remotion itself is NOT free for
 * larger for-profit orgs (free for individuals / <=3 employees), so
 * the programmatic-video core stays in-house; see THIRD-PARTY-NOTICES.
 * Model choice wins when valid; rule fallback is strict so ordinary
 * illustration scripts are never hijacked into 3D/data.
 */
export type RendererKind = 'vector' | 'three3d' | 'd3-data' | 'typographic';

export interface RendererChoice { kind: RendererKind; reason: string; source: 'qwen' | 'rules' }

const DATA_STRONG = /\b(chart|graph|benchmark|percent|percentage|statistics|data|growth rate|compared|comparison|versus|vs\.?|revenue|sales figures)\b/i;
const THREE_STRONG = /\b(3d|three-dimensional|rotate|rotating|orbit|perspective|depth of|inside the|fly through|flythrough|product model|globe|planet earth from space)\b/i;

export function chooseRenderer(
  caption: string,
  direction?: LocalSceneDirection,
): RendererChoice {
  const model = direction?.engines?.renderer;
  if (model) return { kind: model.kind, reason: model.reason || 'Qwen renderer decision', source: 'qwen' };
  if (direction?.engines?.template?.layout === 'typographic') {
    return { kind: 'typographic', reason: 'typographic layout selected', source: 'rules' };
  }
  const figures = caption.match(/\d[\d,.]*\s*(?:%|percent|billion|million)?/gi) ?? [];
  if (DATA_STRONG.test(caption) && figures.length >= 2) {
    return { kind: 'd3-data', reason: 'literal figures compared — D3 data viz', source: 'rules' };
  }
  if (THREE_STRONG.test(caption)) {
    return { kind: 'three3d', reason: 'depth/rotation meaning — Three.js 3D', source: 'rules' };
  }
  return { kind: 'vector', reason: 'flat illustration carries the meaning', source: 'rules' };
}

/** Literal figures only — D3 rows are copied from the caption, never invented. */
export function literalDataRows(caption: string): { label: string; value: number }[] {
  const rows: { label: string; value: number }[] = [];
  const re = /([A-Za-z][A-Za-z ]{0,18}?)\s+(\d[\d,.]*)\s*(%|percent|billion|million)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(caption)) && rows.length < 6) {
    const value = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    const label = m[1].trim().split(/\s+/).slice(-2).join(' ');
    if (label) rows.push({ label, value });
  }
  return rows;
}
