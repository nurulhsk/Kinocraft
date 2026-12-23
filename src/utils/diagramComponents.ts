/**
 * Reusable explainer-diagram components (YouTube vector study
 * 2026-12-23: Kurzgesagt / MinuteEarth / CGP Grey / TED-Ed /
 * Domain of Science). One sentence = one visual state change, shown
 * with the diagram the sentence actually needs — never a fixed
 * template, never an icon in a circle with tiny text:
 *
 *  - scale-ladder  magnitudes / tiers / growth as ascending steps
 *                  with label pills (40% -> 85%, Basic -> Pro)
 *  - node-link     a system / timeline / workflow as connected
 *                  nodes, camera pans along the links
 *  - zoom-map      rotate / depth / inside / map subjects as nested
 *                  frames the camera pushes through (zoom, not cut)
 *  - label-pill    the naming component every diagram uses: a pill
 *                  sized from its measured text, never clipped
 *
 * Pure geometry + selection; renderers (typographicStyle,
 * dataMotion, rendererSelection) own their own drawing.
 */

export type DiagramKind = 'scale-ladder' | 'trend-line' | 'comparison-pair'
  | 'node-link' | 'timeline-track' | 'zoom-map' | 'orbit-ring';

export interface DiagramChoice {
  kind: DiagramKind;
  reason: string;
  /** Camera move that carries the state change (pan/zoom, not a cut). */
  camera: 'push-in' | 'pan-right' | 'rise' | 'locked';
  /** Short pill label naming the diagram treatment. */
  pill: string;
}

const SCALE = /\b(grew|grows?|growing|growth|rose|rises?|rising|fell|falls?|falling|increases?|increased|decreases?|decreased|balances?|balanced|equals?|savings? (?:grow|rise)|from\s+[\d.]+\s*(?:%|percent|dollars?|rupees?)?\s+to\s+[\d.]+|bigger|smaller|larger|scale|size|taller|higher|lower|tiers?|plans?|pricing|price|basic|pro|premium|upgrade|levels?|steps?|ladder|efficiency|percent|benchmark|score)\b/i;
const NODE = /\b(timeline|workflow|network|connect\w*|system|pipeline|process|frames? per second|fps|smooth|editor|editing|render\w*|nodes?|links?|chain|sequence|steps? (?:to|in)|how .* works)\b/i;
const ZOOM = /\b(rotate|rotates|rotating|rotation|orbit\w*|every side|depth|inside|zoom|map|globe|planet|product model|3d|three-dimensional|fly ?through|deeper|beneath the surface|cross[- ]section|layers?)\b/i;

/** Diagram this sentence needs, or null when no diagram carries it
 * (a concrete story subject belongs to illustration, not a diagram). */
export function selectDiagram(caption: string): DiagramChoice | null {
  const text = caption.trim();
  if (!text) return null;
  // Rotation/depth/inside is a zoom through nested frames — unless
  // it is a timeline/workflow sentence, which is a node system.
  if (ZOOM.test(text) && !/\b(timeline|workflow|pipeline)\b/i.test(text)) {
    return { kind: 'zoom-map', camera: 'push-in', pill: 'ZOOM MAP',
      reason: 'rotation/depth meaning — nested frames, camera pushes in' };
  }
  if (NODE.test(text) && !/\b(pricing|price|dollars?|percent)\b/i.test(text)) {
    return { kind: 'node-link', camera: 'pan-right', pill: 'NODE LINK',
      reason: 'system/timeline meaning — connected nodes, camera pans the links' };
  }
  if (SCALE.test(text)) {
    return { kind: 'scale-ladder', camera: 'rise', pill: 'SCALE LADDER',
      reason: 'magnitude/tier meaning — ascending steps with label pills' };
  }
  return null;
}

/** Rotation families: same meaning, different diagram STRUCTURE.
 * Owner verdict 2026-12-23: same type again and again is not good —
 * three growth sentences must not stamp the same rising bars three
 * times. Each family rotates through representations that still
 * carry that sentence's meaning (magnitude: steps -> trend line ->
 * before/after pair; system: node graph -> timeline track;
 * depth/rotation: nested zoom frames -> orbit ring). */
const ROTATION: Record<string, DiagramKind[]> = {
  'scale-ladder': ['scale-ladder', 'trend-line', 'comparison-pair'],
  'node-link': ['node-link', 'timeline-track'],
  'zoom-map': ['zoom-map', 'orbit-ring'],
};
const ROTATED_META: Record<string, { camera: DiagramChoice['camera']; pill: string; reason: string }> = {
  'trend-line': { camera: 'pan-right', pill: 'TREND', reason: 'magnitude meaning rotated — trend line over time, not the same bars again' },
  'comparison-pair': { camera: 'locked', pill: 'BEFORE / AFTER', reason: 'magnitude meaning rotated — two-state comparison pair' },
  'timeline-track': { camera: 'pan-right', pill: 'TIMELINE', reason: 'system meaning rotated — ordered track with stems' },
  'orbit-ring': { camera: 'push-in', pill: 'ORBIT', reason: 'rotation meaning rotated — orbit ring around the subject' },
};

/** Diagram for this sentence given the kinds already drawn earlier
 * in the video: never the same structure twice in a row, and a
 * family cycles instead of stamping one motif. */
export function selectDiagramRotated(
  caption: string,
  priorKinds: readonly (DiagramKind | null | undefined)[],
): DiagramChoice | null {
  const base = selectDiagram(caption);
  if (!base) return null;
  const family = ROTATION[base.kind] ?? [base.kind];
  const usedInFamily = priorKinds.filter(k => k && family.includes(k)).length;
  const kind = family[usedInFamily % family.length];
  if (kind === base.kind) return base;
  const meta = ROTATED_META[kind];
  return { kind, camera: meta.camera, pill: meta.pill, reason: meta.reason };
}

/** Kinds the earlier captions of a script would draw, in order —
 * the drawn-diagram history rotation counts from. */
export function priorDiagramKinds(
  captions: readonly string[],
  index: number,
): (DiagramKind | null)[] {
  const kinds: (DiagramKind | null)[] = [];
  for (let i = 0; i < Math.min(index, captions.length); i++) {
    kinds.push(selectDiagramRotated(captions[i], kinds)?.kind ?? null);
  }
  return kinds;
}

/** Ascending step geometry for a scale ladder: each value gets a
 * platform whose height is proportional to the value on a shared
 * zero baseline, so both values stay readable and comparable. */
export interface LadderStep { x: number; y: number; w: number; h: number; cx: number }
export function scaleLadderSteps(
  values: readonly number[],
  box: { x: number; y: number; w: number; h: number },
): LadderStep[] {
  const max = Math.max(...values, 0) || 1;
  const slot = box.w / Math.max(1, values.length);
  const barW = Math.min(15, slot * 0.38);
  return values.map((value, i) => {
    const h = Math.max(3.5, (value / max) * box.h);
    const x = box.x + slot * i + (slot - barW) / 2;
    return { x, y: box.y + box.h - h, w: barW, h, cx: x + barW / 2 };
  });
}

/** Node positions along a gently rising link path (node-link). */
export function nodeLinkPoints(
  count: number,
  box: { x: number; y: number; w: number; h: number },
): { x: number; y: number }[] {
  const n = Math.max(2, count);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return {
      x: box.x + t * box.w,
      // Alternate around a rising spine so links read as a system,
      // not a ruler; deterministic, no randomness.
      y: box.y + box.h * (0.72 - 0.44 * t) + (i % 2 ? -box.h * 0.1 : box.h * 0.06),
    };
  });
}

/** Nested frame rectangles for a zoom-map (outer -> inner). */
export function zoomMapFrames(
  box: { x: number; y: number; w: number; h: number },
  rings = 3,
): { x: number; y: number; w: number; h: number }[] {
  return Array.from({ length: rings }, (_, i) => {
    const inset = i / (rings + 0.6);
    return {
      x: box.x + box.w * inset * 0.5,
      y: box.y + box.h * inset * 0.5,
      w: box.w * (1 - inset),
      h: box.h * (1 - inset),
    };
  });
}

/** Label-pill width from measured text: pill always fits its label
 * with real padding, shrinking the font instead of clipping. */
export function labelPillFit(
  label: string,
  measure: (text: string, fontSize: number) => number,
  maxWidth: number,
  startFont = 34,
  minFont = 24,
): { fontSize: number; textWidth: number; pillWidth: number } {
  let fontSize = startFont;
  while (fontSize > minFont && measure(label, fontSize) + 9 > maxWidth) fontSize -= 2;
  const textWidth = measure(label, fontSize);
  return { fontSize, textWidth, pillWidth: Math.min(maxWidth, textWidth + 9) };
}

/** Balanced word wrap: lines whose measured width fits maxWidth,
 * preferring even line lengths over one long + one orphan line. */
export function wrapBalanced(
  value: string,
  measure: (text: string) => number,
  maxWidth: number,
): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const greedy: string[] = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (line && measure(trial) > maxWidth) { greedy.push(line); line = word; }
    else line = trial;
  }
  if (line) greedy.push(line);
  if (greedy.length < 2) return greedy;
  // Rebalance to the same line count with the narrowest widest line.
  const target = greedy.length;
  let best = greedy;
  let bestWidest = Math.max(...greedy.map(measure));
  const total = measure(words.join(' '));
  for (let shrink = 0.92; shrink >= 0.55; shrink -= 0.06) {
    const cap = Math.max(maxWidth * shrink, total / target * 1.02);
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      const trial = cur ? `${cur} ${word}` : word;
      if (cur && measure(trial) > cap) { lines.push(cur); cur = word; }
      else cur = trial;
    }
    if (cur) lines.push(cur);
    if (lines.length === target) {
      const widest = Math.max(...lines.map(measure));
      if (widest < bestWidest) { best = lines; bestWidest = widest; }
    }
  }
  return best;
}
