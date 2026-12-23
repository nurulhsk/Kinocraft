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

const DATA_STRONG = /\b(chart|graph|benchmark|percent|percentage|statistics|data|growth|grew|rose|fell|increased|decreased|compared|comparison|versus|vs\.?|revenue|sales|profit|market share|price|prices|costs?|taka|dollars?|rupees?)\b/i;
// Geometric/planetary subjects a real 3D object states better than a
// flat drawing (owner 2026-12-23: Three.js/D3 assets must actually
// be used visibly, not only exist in code). Ordinary story subjects
// (rocket launch, village, fish) stay illustration.
const THREE_STRONG = /\b(3d|three-dimensional|rotate|rotates|rotating|rotation|spins|spinning|orbit\w*|satellite|globe|planet|mars|moon|earth from space|asteroid|comet|crystal|gem|diamond|atom|molecule|volcano|pyramid|tunnel|fly ?through|inside the (cave|tunnel|machine|engine))\b/i;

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
  const rows = literalDataRows(caption);
  if (DATA_STRONG.test(caption) && rows.length >= 2) {
    return { kind: 'd3-data', reason: 'literal figures compared — D3 data viz', source: 'rules' };
  }
  if (/\b(chart|graph|benchmark|statistics)\b/i.test(caption) && rows.length >= 1) {
    return { kind: 'd3-data', reason: 'narrated chart/statistics — D3 data viz', source: 'rules' };
  }
  void figures;
  if (THREE_STRONG.test(caption)) {
    return { kind: 'three3d', reason: 'depth/rotation meaning — Three.js 3D', source: 'rules' };
  }
  return { kind: 'vector', reason: 'flat illustration carries the meaning', source: 'rules' };
}

/** Literal figures only — D3 rows are copied from the caption, never invented.
 *  Labels are the noun the figure belongs to: "sales reached 40",
 *  "40 percent growth", "rice 60 taka, oil 180 taka" — never a verb
 *  ("grew") and never a depth/time figure dressed as data. */
export function literalDataRows(caption: string): { label: string; value: number }[] {
  if (/\b(metres?|meters?|km|feet|seconds?|minutes?|hours?|years? old)\b/i.test(caption)
    && !/%|percent|billion|million|sales|revenue|price|cost/i.test(caption)) return [];
  const fromTo = caption.match(/\bfrom\s+(\d[\d,.]*)\s*(?:%|percent|billion|million)?\s+to\s+(\d[\d,.]*)/i);
  if (fromTo) {
    return [
      { label: 'before', value: Number(fromTo[1].replace(/,/g, '')) },
      { label: 'after', value: Number(fromTo[2].replace(/,/g, '')) },
    ];
  }
  const rows: { label: string; value: number }[] = [];
  const seen = new Set<string>();
  const push = (label: string, value: number) => {
    const clean = label.trim().replace(/\s+/g, ' ');
    if (!clean || !Number.isFinite(value) || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    rows.push({ label: clean, value });
  };
  // "label 123" / "label: 123" with a real noun label.
  const re = /([A-Za-z][A-Za-z ]{1,24}?)\s*[:=]?\s+(\d[\d,.]*)\s*(%|percent|billion|million|taka|dollars?|rupees?)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(caption)) && rows.length < 6) {
    const words = m[1].trim().split(/\s+/)
      .filter(w => !/^(the|a|an|and|or|to|of|in|on|by|with|from|grew|rose|fell|increased|decreased|reached|costs|cost|price|was|were|is|are|than|then|now|over|under)$/i.test(w));
    const label = words.slice(-2).join(' ');
    if (label.length >= 3) push(label, Number(m[2].replace(/,/g, '')));
  }
  return rows;
}
