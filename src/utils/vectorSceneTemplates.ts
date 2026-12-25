import type { CanvasElement } from '../types/studio';
import { compileVectorForgeDirection, type VectorDrawingDirection, type VectorDrawingInstruction } from './vectorDirectedDrawing';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import {
  EXPLAINER_INK, mutedBackgroundGraphic, saturatedHeroGraphic, saturationOf, wrapExplainerText,
} from './vectorDesignPrinciples';

/**
 * Phase 9 — scene templates, text tiers, contrast direction, semantic
 * colour tokens and motion metadata, in KinoCraft's own identity (original
 * bright Phase 2/3 look, flattened per owner correction: solid flat fills,
 * one flat shade tone per shape, depth by layering/scale/contrast only).
 * Principles learned from the owner's example videos; no design, palette,
 * character style or branding copied. Card/floating stays forgotten.
 * Owner correction: no speech bubbles and no burned-in caption text in
 * illustrations; text tiers below are typography-function outputs only,
 * produced when explicitly requested, never scene defaults.
 * Deterministic and offline: PulseCut chooses from caption cues alone.
 */

// ---------- colour helpers ----------
const hex = /^#[\da-f]{6}$/i;
const rgb = (c: string): [number, number, number] =>
  [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (v: number[]) =>
  '#' + v.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
const mixTo = (c: string, target: string, n: number) => {
  if (!hex.test(c)) return c;
  const a = rgb(c), b = rgb(target);
  return toHex(a.map((v, i) => v + (b[i] - v) * n));
};
const shiftSaturation = (c: string, amount: number) => {
  if (!hex.test(c)) return c;
  const v = rgb(c), grey = (v[0] + v[1] + v[2]) / 3;
  return toHex(v.map(n => grey + (n - grey) * (1 + amount)));
};
function recolor(graphic: VectorGraphic, fn: (c: string) => string): VectorGraphic {
  const paths = graphic.paths.map(path => {
    const p = structuredClone(path);
    if (p.fill && p.fill !== 'none') p.fill = fn(p.fill);
    if (p.stroke && p.stroke !== 'none') p.stroke = fn(p.stroke);
    if (p.gradient && 'stops' in p.gradient) p.gradient.stops = p.gradient.stops.map(s => ({ ...s, color: fn(s.color) }));
    else if (p.gradient) { p.gradient.from = fn(p.gradient.from); p.gradient.to = fn(p.gradient.to); }
    for (const layer of p.paintStack ?? []) {
      if (layer.kind === 'fill') layer.color = fn(layer.color);
      else if (layer.kind === 'stroke') layer.stroke = fn(layer.stroke);
      else if (layer.kind === 'gradient' && 'stops' in layer.gradient)
        layer.gradient.stops = layer.gradient.stops.map(s => ({ ...s, color: fn(s.color) }));
    }
    return p;
  });
  return { ...graphic, paths };
}
const graphicColors = (g: VectorGraphic): string[] => g.paths.flatMap(p => [
  ...(p.fill && hex.test(p.fill) ? [p.fill] : []),
  ...(p.paintStack ?? []).flatMap(l => l.kind === 'fill' && hex.test(l.color) ? [l.color] : []),
]);
export const valueOf = (c: string): number => hex.test(c) ? Math.max(...rgb(c)) / 255 : 0;
const avg = (xs: number[]) => xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : 0;
export const avgSaturation = (g: VectorGraphic) => avg(graphicColors(g).map(saturationOf));
export const avgValue = (g: VectorGraphic) => avg(graphicColors(g).map(valueOf));

// ---------- 1. contrast direction ----------
export type ContrastDirection = 'balanced' | 'muted-bg' | 'saturated-bg';
export interface ContrastMeta {
  direction: ContrastDirection;
  reason: string;
  bgSaturationBefore: number; bgSaturationAfter: number;
  bgValueBefore: number; bgValueAfter: number;
  fgSaturationBefore: number; fgSaturationAfter: number;
  fgValueBefore: number; fgValueAfter: number;
}
const hashOf = (s: string) => [...s].reduce((n, ch) => (n * 31 + ch.codePointAt(0)!) >>> 0, 7);

/** Engine chooses per scene, deterministically, by template/presentation:
 * kinetic statements, dark maps and title moments sit pale/dark foreground
 * on a saturated background; dialogue, data and cream maps keep a muted
 * background with a saturated foreground; metaphor/split alternate by scene
 * index (or caption hash for a single prompt) so a script breathes both
 * ways; plain scenes keep the approved balanced original look untouched. */
export function chooseContrastDirection(input: {
  template: SceneTemplate; mapStyle?: MapStyle; sceneIndex?: number; caption?: string;
  staging?: string;
}): { direction: ContrastDirection; reason: string } {
  const { template, mapStyle } = input;
  if (template === 'kinetic-statement') return { direction: 'saturated-bg', reason: 'kinetic statement: pale type over saturated darkened scene' };
  if (template === 'map' && mapStyle === 'dark-highlight') return { direction: 'saturated-bg', reason: 'dark map: saturated ground, pale labels, one highlighted region' };
  if (template === 'map') return { direction: 'muted-bg', reason: 'cream map: muted ground, saturated highlighted region' };
  if (template === 'dialogue') return { direction: 'muted-bg', reason: 'dialogue: quiet background, saturated speaker, white bubble reads first' };
  if (template === 'data-diagram') return { direction: 'muted-bg', reason: 'data: muted background so saturated diagram + pill carry the colour' };
  if (template === 'metaphor-prop' || template === 'split-screen') {
    const parity = input.sceneIndex !== undefined ? input.sceneIndex % 2 : hashOf(input.caption ?? '') % 2;
    return parity === 0
      ? { direction: 'saturated-bg', reason: template + ' (alternating): saturated background, pale/dark foreground' }
      : { direction: 'muted-bg', reason: template + ' (alternating): muted background, saturated foreground' };
  }
  if (input.staging && input.staging !== 'balanced') {
    return { direction: 'muted-bg', reason: input.staging + ' staging: quiet background, saturated hero (Phase 8 principle)' };
  }
  return { direction: 'balanced', reason: 'plain scene: approved original balanced look untouched' };
}

/** Apply a contrast direction by value + saturation, clarity preserved:
 * saturated-bg deepens/saturates the ground and pales the hero (value gap
 * widens); muted-bg quiets the ground and saturates the hero. Balanced is
 * identity. Returns before/after measures for direction metadata. */
export function applyContrastDirection(
  background: VectorGraphic, hero: VectorGraphic | null,
  direction: ContrastDirection, reason: string,
): { background: VectorGraphic; hero: VectorGraphic | null; meta: ContrastMeta } {
  const meta: ContrastMeta = {
    direction, reason,
    bgSaturationBefore: avgSaturation(background), bgSaturationAfter: 0,
    bgValueBefore: avgValue(background), bgValueAfter: 0,
    fgSaturationBefore: hero ? avgSaturation(hero) : 0, fgSaturationAfter: 0,
    fgValueBefore: hero ? avgValue(hero) : 0, fgValueAfter: 0,
  };
  let bg = background, fg = hero;
  if (direction === 'muted-bg') {
    bg = mutedBackgroundGraphic(background);
    if (hero) fg = saturatedHeroGraphic(hero);
  } else if (direction === 'saturated-bg') {
    bg = recolor(background, c => mixTo(shiftSaturation(c, 0.42), '#102433', 0.2));
    if (hero) fg = recolor(hero, c => mixTo(shiftSaturation(c, -0.45), '#ffffff', 0.16));
  }
  meta.bgSaturationAfter = avgSaturation(bg);
  meta.bgValueAfter = avgValue(bg);
  meta.fgSaturationAfter = fg ? avgSaturation(fg) : 0;
  meta.fgValueAfter = fg ? avgValue(fg) : 0;
  return { background: bg, hero: fg, meta };
}

// ---------- 4. semantic colour tokens ----------
/** One colour identity per actor/topic, consistent across a whole script:
 * assigned in first-appearance order from a flat palette; a lone prompt
 * falls back to a stable hash so the same subject keeps its colour. */
export const SEMANTIC_PALETTE = [
  '#e2703a', '#2e8f86', '#4379c8', '#c84b54', '#d3a83c', '#8c61b7', '#4d9161', '#cf7299',
] as const;
export function assignSemanticTokens(
  subjectsInOrder: readonly string[],
  existing: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const tokens: Record<string, string> = { ...existing };
  let next = Object.keys(tokens).length;
  for (const subject of subjectsInOrder) {
    if (!tokens[subject]) tokens[subject] = SEMANTIC_PALETTE[next++ % SEMANTIC_PALETTE.length];
  }
  return tokens;
}
export const semanticTokenFor = (subject: string, tokens: Readonly<Record<string, string>> = {}): string =>
  tokens[subject] ?? SEMANTIC_PALETTE[hashOf(subject) % SEMANTIC_PALETTE.length];

// ---------- 2. text tiers ----------
/** Four text tiers as presets, never mixed in one scene. Date banner and
 * source pill are components, not tiers, and may accompany a tier. */
export type TextTier = 'none' | 'bubble' | 'data-pill' | 'kinetic' | 'in-world';
export const TEXT_TIER_PRESETS: Record<Exclude<TextTier, 'none'>, {
  weight: number; casing: 'sentence' | 'caps'; description: string;
}> = {
  bubble: { weight: 700, casing: 'sentence', description: 'speech bubble, medium sentence-case' },
  'data-pill': { weight: 800, casing: 'caps', description: 'data label pill, bold caps amounts/stats' },
  kinetic: { weight: 900, casing: 'caps', description: 'kinetic statement, extra-bold caps staggered letters over darkened scene' },
  'in-world': { weight: 700, casing: 'sentence', description: 'in-world text on plaque/placard/stamp/map labels' },
};

// ---------- flat graphic builders ----------
type Style = Omit<VectorPath, 'name' | 'nodes' | 'closed' | 'contours' | 'pathId' | 'hidden' | 'locked'>;
const style = (fill: string, extra: Partial<Style> = {}): Style =>
  ({ fill, stroke: 'none', width: 0, ...extra } as Style);
const rect = (id: string, name: string, x: number, y: number, width: number, height: number, radius: number, fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'primitive', id, name, shape: { kind: 'rectangle', x, y, width, height, radius }, style: style(fill, extra) });
const oval = (id: string, name: string, x: number, y: number, width: number, height: number, fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'primitive', id, name, shape: { kind: 'ellipse', x, y, width, height }, style: style(fill, extra) });
const poly = (id: string, name: string, points: [number, number][], fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'path', path: { pathId: id, name, nodes: points.map(([x, y]) => ({ x, y })), closed: true, ...style(fill, extra) } });
const line = (id: string, name: string, points: [number, number][], color: string, width: number): VectorDrawingInstruction =>
  ({ kind: 'path', path: { pathId: id, name, nodes: points.map(([x, y]) => ({ x, y })), closed: false, ...style('none', { stroke: color, width }) } });
const compile = (title: string, commands: VectorDrawingInstruction[]): VectorGraphic =>
  compileVectorForgeDirection({ version: 1, title, commands } satisfies VectorDrawingDirection).graphic;

const element = (partial: Partial<CanvasElement> & Pick<CanvasElement, 'id' | 'type' | 'label' | 'x' | 'y' | 'width' | 'height' | 'zIndex'>): CanvasElement => ({
  color: EXPLAINER_INK, fontSize: 48, opacity: 1, animation: 'pop', easing: 'spring',
  animDuration: 0.45, delay: 0, ...partial,
} as CanvasElement);
type ElBox = { x: number; y: number; width: number; height: number };
const graphicElement = (graphic: VectorGraphic, box: ElBox, id: string, label: string, zIndex: number,
  extra: Partial<CanvasElement> = {}): CanvasElement => element({
  id, type: 'image', label, ...box, zIndex, vectorGraphic: graphic,
  imageUrl: vectorDataUrl(graphic), diagram: true, ...extra,
});

// ---------- extraction (stat / date / source) ----------
const STAT_RX = /(?:₹|\$|Rs\.?|টাকা|रुपये?)\s?[\d,]+(?:\.\d+)?\s*(?:crore|lakh|million|billion|करोड़|लाख|কোটি|লাখ)?|\d+(?:\.\d+)?\s*(?:%|percent|प्रतिशत|শতাংশ)|[\d,]+\s*(?:crore|lakh|million|billion|करोड़|लाख|কোটি|লাখ)/iu;
export const extractStat = (caption: string): string | null =>
  caption.match(STAT_RX)?.[0].replace(/\s+/g, ' ').trim() ?? null;

const DATE_RX = /\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b|\d{1,2}\s+(?:जनवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)\s+\d{4}|\d{1,2}\s+(?:জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর)\s+\d{4}|\b(?:in|since|from)\s+(?:1[5-9]|20)\d{2}\b|(?:1[5-9]|20)\d{2}\s*(?:में|साल|সালে|সাল)/iu;
export const extractDate = (caption: string): string | null =>
  caption.match(DATE_RX)?.[0].replace(/^(?:in|since|from)\s+/i, '').trim() ?? null;

export const extractSource = (caption: string): string | null => {
  const match = caption.match(/(?:source|स्रोत|সূত্র)\s*[:：-]?\s*([^।.!?\n]{2,60})/iu);
  return match ? match[1].trim().replace(/[।.]$/, '') : null;
};
const sourceLabel = (source: string): string =>
  /[\u0900-\u097f]/.test(source) ? 'स्रोत: ' + source
    : /[\u0980-\u09ff]/.test(source) ? 'সূত্র: ' + source
      : 'Source: ' + source;

// ---------- tier components ----------
/** (b) Data label pill: bold caps amount/stat on a flat accent pill. */
export function dataPillElements(stat: string, box: ElBox, idPrefix: string, baseZIndex: number,
  accent = '#e2703a', delaySec = 0.5): CanvasElement[] {
  const text = stat.toUpperCase();
  const w = Math.min(760, Math.max(300, text.length * 44 + 110));
  const x = (1000 - w) / 2, y = 120;
  const graphic = compile('Data pill', [
    rect('pill-shadow', 'Data pill / flat shadow', x + 10, y + 14, w, 118, 59, '#0c1e2a', { appearance: { opacity: 0.18 } }),
    rect('pill-body', 'Data pill / body', x, y, w, 118, 59, accent),
    rect('pill-edge', 'Data pill / edge', x, y, w, 118, 59, 'none', { stroke: '#ffffff', width: 6 }),
  ]);
  const scale = box.width / 100;
  return [
    graphicElement(graphic, box, `${idPrefix}-data-pill`, 'Explainer / data pill', baseZIndex, { delay: delaySec }),
    element({
      id: `${idPrefix}-data-pill-text`, type: 'heading', label: 'Explainer / data pill text',
      text, x: box.x + (x / 1000) * box.width, y: box.y + ((y + 22) / 1000) * box.height,
      width: (w / 1000) * box.width, height: 9 * scale, zIndex: baseZIndex + 1,
      color: '#ffffff', fontSize: Math.round(74 * scale * 1.9), delay: delaySec + 0.08, animation: 'fade',
    }),
  ];
}

/** Grapheme clusters so Devanagari/Bengali conjuncts stagger intact. */
export function graphemes(text: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return [...segmenter.segment(text)].map(s => s.segment);
}

/** (c) Kinetic statement: extra-bold caps, letters staggered in over a
 * darkened flat scene. One text element per grapheme, own delay each. */
export function kineticStatementElements(text: string, box: ElBox, idPrefix: string, baseZIndex: number,
  delaySec = 0.25): CanvasElement[] {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, 64).toUpperCase();
  const lines = wrapExplainerText(clean, 14).slice(0, 3);
  const fontSize = lines.some(l => [...l].length > 11) ? 96 : 118;
  const dark = compile('Kinetic darkened scene', [
    rect('kinetic-dark', 'Kinetic / darkened scene', 0, 0, 1000, 1000, 0, '#12283f', { appearance: { opacity: 0.78 } }),
    rect('kinetic-rule', 'Kinetic / rule', 380, 800, 240, 14, 7, '#f0bd45'),
  ]);
  const elements: CanvasElement[] = [
    graphicElement(dark, box, `${idPrefix}-kinetic-dark`, 'Explainer / kinetic darkened scene',
      baseZIndex, { animation: 'fade', delay: 0 }),
  ];
  const scale = box.width / 100;
  const charW = fontSize * 0.66;
  let order = 0;
  // Distinct layer identity (owner architecture verdict: every
  // layer separately selectable/editable): every grapheme arrived
  // labelled 'Explainer / kinetic letter', so the Layers panel
  // showed a stack of identical rows and an edit/delete/agent
  // command could not say which letter it meant. The first letter
  // keeps its exact label (manual-edit matching is exact-label
  // first); later letters are named by their own grapheme, with
  // an ordinal when the same grapheme repeats.
  const seenLetterLabels = new Set<string>();
  lines.forEach((lineText, lineIndex) => {
    const clusters = graphemes(lineText);
    const lineWidth = clusters.reduce((n, c) => n + (c === ' ' ? charW * 0.55 : charW), 0);
    let cursor = (1000 - lineWidth) / 2;
    const y = 500 - (lines.length * fontSize * 1.25) / 2 + lineIndex * fontSize * 1.25;
    for (const cluster of clusters) {
      const w = cluster === ' ' ? charW * 0.55 : charW;
      if (cluster !== ' ') {
        let letterLabel = seenLetterLabels.size === 0
          ? 'Explainer / kinetic letter'
          : `Explainer / kinetic letter "${cluster}"`;
        if (seenLetterLabels.has(letterLabel)) letterLabel = `${letterLabel} (${order + 1})`;
        seenLetterLabels.add(letterLabel);
        elements.push(element({
          id: `${idPrefix}-kinetic-${order}`, type: 'heading', label: letterLabel,
          text: cluster,
          x: box.x + (cursor / 1000) * box.width, y: box.y + (y / 1000) * box.height,
          width: (w / 1000) * box.width + 2, height: (fontSize * 1.3 / 1000) * box.height,
          zIndex: baseZIndex + 1 + order, color: '#ffffff',
          fontSize: Math.round(fontSize * scale * 1.9),
          delay: Number((delaySec + order * 0.045).toFixed(3)), animDuration: 0.3,
        }));
        order++;
      }
      cursor += w;
    }
  });
  return elements;
}

/** (d) In-world text: plaque / placard / stamp carrying the words as part
 * of the scene world, flat wood/paper fills. */
export type InWorldKind = 'plaque' | 'placard' | 'stamp';
export function inWorldTextElements(text: string, kind: InWorldKind, box: ElBox, idPrefix: string,
  baseZIndex: number, delaySec = 0.5): CanvasElement[] {
  const clean = text.trim().slice(0, 48);
  const lines = wrapExplainerText(clean, 16).slice(0, 2);
  const fontSize = lines.some(l => l.length > 12) ? 54 : 66;
  let graphic: VectorGraphic; let textAt = { x: 250, y: 640, w: 500 };
  if (kind === 'stamp') {
    graphic = compile('In-world stamp', [
      oval('stamp-ring', 'Stamp / ring', 300, 560, 400, 400, 'none', { stroke: '#c84b54', width: 16, appearance: { opacity: 0.9 } }),
      oval('stamp-ring-inner', 'Stamp / inner ring', 340, 600, 320, 320, 'none', { stroke: '#c84b54', width: 6, appearance: { opacity: 0.9 } }),
    ]);
    textAt = { x: 330, y: 720, w: 340 };
  } else if (kind === 'placard') {
    graphic = compile('In-world placard', [
      rect('placard-stick', 'Placard / stick', 486, 760, 28, 220, 10, '#8a6a48'),
      rect('placard-board', 'Placard / board', 220, 540, 560, 240, 18, '#fdf6e3', { stroke: '#8a6a48', width: 8 }),
      rect('placard-band', 'Placard / band', 220, 540, 560, 34, 16, '#e2703a'),
    ]);
    textAt = { x: 250, y: 612, w: 500 };
  } else {
    graphic = compile('In-world plaque', [
      rect('plaque-post-left', 'Plaque / post left', 300, 780, 30, 200, 8, '#6e5236'),
      rect('plaque-post-right', 'Plaque / post right', 670, 780, 30, 200, 8, '#6e5236'),
      rect('plaque-board', 'Plaque / board', 200, 560, 600, 240, 22, '#a97c50', { stroke: '#6e5236', width: 8 }),
      rect('plaque-inner', 'Plaque / inner', 232, 592, 536, 176, 16, '#c49a68'),
    ]);
    textAt = { x: 250, y: 632, w: 500 };
  }
  const scale = box.width / 100;
  return [
    graphicElement(graphic, box, `${idPrefix}-inworld`, 'Explainer / in-world ' + kind, baseZIndex,
      { delay: delaySec, animation: 'slide-up' }),
    element({
      id: `${idPrefix}-inworld-text`, type: 'heading', label: 'Explainer / in-world text',
      text: lines.join('\n'),
      x: box.x + (textAt.x / 1000) * box.width, y: box.y + (textAt.y / 1000) * box.height,
      width: (textAt.w / 1000) * box.width, height: 16 * scale, zIndex: baseZIndex + 1,
      color: kind === 'stamp' ? '#c84b54' : '#3d2c1c',
      fontSize: Math.round(fontSize * scale * 1.9), delay: delaySec + 0.1, animation: 'fade',
      ...(kind === 'stamp' ? { rotation: -8 } : {}),
    }),
  ];
}

/** Date banner component: slides in from the left edge with a calendar icon. */
export function dateBannerElements(date: string, box: ElBox, idPrefix: string, baseZIndex: number,
  accent = '#2e8f86', delaySec = 0.4): CanvasElement[] {
  const w = Math.min(720, Math.max(380, date.length * 40 + 190));
  const graphic = compile('Date banner', [
    rect('date-banner', 'Date banner / body', 0, 96, w, 124, 0, accent),
    rect('date-banner-tip', 'Date banner / tip', w - 6, 96, 26, 124, 0, '#f0bd45'),
    rect('date-icon', 'Date banner / calendar', 34, 116, 84, 84, 12, '#ffffff'),
    rect('date-icon-top', 'Date banner / calendar top', 34, 116, 84, 26, 12, '#c84b54'),
    oval('date-dot-1', 'Date banner / dot 1', 52, 158, 14, 14, accent),
    oval('date-dot-2', 'Date banner / dot 2', 76, 158, 14, 14, accent),
    oval('date-dot-3', 'Date banner / dot 3', 52, 180, 14, 14, accent),
    oval('date-dot-4', 'Date banner / dot 4', 76, 180, 14, 14, accent),
  ]);
  const scale = box.width / 100;
  return [
    graphicElement(graphic, box, `${idPrefix}-date-banner`, 'Explainer / date banner', baseZIndex,
      { delay: delaySec, animation: 'slide-left' }),
    element({
      id: `${idPrefix}-date-text`, type: 'heading', label: 'Explainer / date text',
      text: date, x: box.x + 14 * scale, y: box.y + 12.6 * scale,
      width: ((w - 170) / 1000) * box.width, height: 8 * scale, zIndex: baseZIndex + 1,
      color: '#ffffff', fontSize: Math.round(64 * scale * 1.9), delay: delaySec + 0.12, animation: 'fade',
    }),
  ];
}

/** Source-attribution pill component for factual claims / user media. */
export function sourcePillElements(source: string, box: ElBox, idPrefix: string, baseZIndex: number,
  delaySec = 0.7): CanvasElement[] {
  const text = sourceLabel(source);
  const w = Math.min(680, Math.max(280, text.length * 27 + 90));
  const x = 1000 - w - 36, y = 892;
  const graphic = compile('Source pill', [
    rect('source-pill', 'Source pill / body', x, y, w, 72, 36, '#1d3557', { appearance: { opacity: 0.92 } }),
    oval('source-dot', 'Source pill / dot', x + 24, y + 26, 20, 20, '#f0bd45'),
  ]);
  const scale = box.width / 100;
  return [
    graphicElement(graphic, box, `${idPrefix}-source-pill`, 'Explainer / source pill', baseZIndex,
      { delay: delaySec, animation: 'slide-right' }),
    element({
      id: `${idPrefix}-source-text`, type: 'body', label: 'Explainer / source text',
      text, x: box.x + ((x + 58) / 1000) * box.width, y: box.y + ((y + 14) / 1000) * box.height,
      width: ((w - 76) / 1000) * box.width, height: 5.4 * scale, zIndex: baseZIndex + 1,
      color: '#ffffff', fontSize: Math.round(40 * scale * 1.9), delay: delaySec + 0.08, animation: 'fade',
    }),
  ];
}

// ---------- 3. scene templates ----------
export type SceneTemplate =
  | 'scene' | 'metaphor-prop' | 'map' | 'split-screen'
  | 'data-diagram' | 'kinetic-statement' | 'dialogue';
export type MapStyle = 'dark-highlight' | 'cream';

export interface TemplateChoice {
  template: SceneTemplate;
  reason: string;
  /** Oversized physical prop subject for metaphor-prop. */
  propSubject?: string;
  mapStyle?: MapStyle;
  /** Split-screen left side is a map (vs a character). */
  splitMapSide?: boolean;
  /** Split-screen right side is a user-media photo frame. */
  splitPhotoFrame?: boolean;
  inWorldKind?: InWorldKind;
}

const MAP_RX = /\b(map|region|border|territory|province|district map)\b|মানচিত্র|(?<![\u0980-\u09ff])অঞ্চল|সীমানা|मानचित्र|नक्शा|(?<![\u0900-\u097f])क्षेत्र|(?<![\u0900-\u097f])सीमा|naksha|kshetra/iu;
const SPLIT_RX = /\bon one side\b.*\bon the other\b|\bversus\b|\bvs\.?\b|একদিকে.*অন্যদিকে|एक तरफ़.*दूसरी तरफ़|एक तरफ.*दूसरी तरफ|दोनों तरफ़/iu;
const DIALOGUE_RX = /["“”]|\b(says|said|asks|asked|tells|shouts)\b|বললেন|বলেছেন|জিজ্ঞেস|कहा|पूछा|bola|kaha/iu;
const PHOTO_RX = /\b(photo|photograph|picture|image|footage)\b|ছবি|तस्वीर|tasveer/iu;
const IN_WORLD_RX: { kind: InWorldKind; rx: RegExp }[] = [
  { kind: 'stamp', rx: /\b(stamp|stamped|seal|approved)\b|স্ট্যাম্প|মোহর|मुहर|मोहर|mohar/iu },
  { kind: 'placard', rx: /\b(placard|banner|poster|slogan board)\b|প্ল্যাকার্ড|तख़्ती|takhti/iu },
  { kind: 'plaque', rx: /\b(plaque|signboard|sign board|nameplate|board says)\b|নামফলক|साइन बोर्ड|नाम पट्ट/iu },
];
/** Abstract idea -> oversized physical prop (own metaphor grammar). */
const METAPHOR_PROPS: { rx: RegExp; prop: string; idea: string }[] = [
  { rx: /\b(debt|burden|crushing|loan trap)\b|ঋণের বোঝা|কর্জ|कर्ज़|कर्ज|बोझ|karz|bojh/iu, prop: 'anchor', idea: 'debt/burden' },
  { rx: /\b(time is running|running out of time|deadline pressure)\b|সময় ফুরিয়ে|সময় শেষ|(?<![\u0900-\u097f])समय खत्म|वक़्त नहीं/iu, prop: 'hourglass', idea: 'time running out' },
  { rx: /\b(justice|fairness|equality)\b|(?<![\u0980-\u09ff])ন্যায়|(?<![\u0900-\u097f])न्याय|इंसाफ़|insaaf/iu, prop: 'scales', idea: 'justice' },
  { rx: /\b(power|authority|rule over|empire)\b|ক্ষমতা|सत्ता|ताकत|sattta/iu, prop: 'crown', idea: 'power' },
  { rx: /\b(freedom|liberation|unlock)\b|স্বাধীনতা|मुक्ति|आज़ादी|aazadi/iu, prop: 'key', idea: 'freedom' },
  { rx: /\b(idea|invention|discovery moment)\b|ধারণা|विचार|ख़याल/iu, prop: 'light bulb', idea: 'idea' },
  { rx: /\b(chain reaction|domino effect|one fall)\b|শৃঙ্খল|एक गिरा तो/iu, prop: 'domino', idea: 'chain reaction' },
  { rx: /\b(mystery|puzzle|unsolved)\b|রহস্য|रहस्य|पहेली|rahasya/iu, prop: 'puzzle', idea: 'mystery' },
  { rx: /\b(pressure|mountain of|huge challenge)\b|(?<![\u0980-\u09ff])চাপ|(?<![\u0900-\u097f])दबाव|पहाड़ जैसा|dabaav/iu, prop: 'mountain', idea: 'pressure/challenge' },
  { rx: /\b(success|victory|achievement)\b|সাফল্য|सफलता|जीत|safalta/iu, prop: 'trophy', idea: 'success' },
];
const KINETIC_RX = /!|^\s*(never|always|stop|remember)\b|कभी नहीं|हमेशा|रुको|কখনো না|সবসময়|থামো/iu;

export function chooseMapStyle(caption: string): MapStyle {
  if (extractDate(caption)) return 'cream'; // historical: cream borders/labels
  if (/\b(night|danger|war|conflict|threat)\b|রাত|বিপদ|যুদ্ধ|रात|खतरा|युद्ध/iu.test(caption)) return 'dark-highlight';
  return hashOf(caption) % 2 === 0 ? 'dark-highlight' : 'cream';
}

/** PulseCut template choice from caption/script cues, deterministic.
 * Priority: dialogue > split > map > data > metaphor > kinetic > scene. */
export function chooseSceneTemplate(caption: string): TemplateChoice {
  const inWorld = IN_WORLD_RX.find(entry => entry.rx.test(caption));
  if (DIALOGUE_RX.test(caption)) return { template: 'dialogue', reason: 'quote/speech cue: dialogue bubble scene' };
  if (SPLIT_RX.test(caption)) {
    return {
      template: 'split-screen', reason: 'two-sides/comparison cue: split-screen',
      splitMapSide: MAP_RX.test(caption), splitPhotoFrame: PHOTO_RX.test(caption) || MAP_RX.test(caption),
    };
  }
  if (MAP_RX.test(caption)) {
    const mapStyle = chooseMapStyle(caption);
    return { template: 'map', reason: 'map/region cue: ' + mapStyle + ' map scene', mapStyle };
  }
  if (extractStat(caption)) return { template: 'data-diagram', reason: 'statistic cue: data diagram + data pill' };
  const metaphor = METAPHOR_PROPS.find(entry => entry.rx.test(caption));
  if (metaphor) {
    return {
      template: 'metaphor-prop', propSubject: metaphor.prop,
      reason: 'abstract idea (' + metaphor.idea + ') as oversized physical prop: ' + metaphor.prop,
    };
  }
  const words = caption.trim().split(/\s+/).filter(Boolean).length;
  if (KINETIC_RX.test(caption) && words <= 9) {
    return { template: 'kinetic-statement', reason: 'short emphatic statement: kinetic type over darkened scene' };
  }
  if (inWorld) return { template: 'scene', reason: 'in-world ' + inWorld.kind + ' text in scene', inWorldKind: inWorld.kind };
  return { template: 'scene', reason: 'concrete narration: full staged scene' };
}

/** The single text tier for a template — tiers are never mixed. */
export function textTierFor(choice: TemplateChoice, caption: string): TextTier {
  switch (choice.template) {
    case 'dialogue': return 'bubble';
    case 'data-diagram': return 'data-pill';
    case 'kinetic-statement': return 'kinetic';
    case 'map': return 'in-world';
    case 'split-screen': return choice.splitMapSide ? 'in-world' : 'none';
    default: return choice.inWorldKind || IN_WORLD_RX.some(e => e.rx.test(caption)) ? 'in-world' : 'none';
  }
}

// ---------- map scene (own two styles, abstract regions) ----------
export interface MapScene { graphic: VectorGraphic; label: string; highlightBounds: { x: number; y: number; width: number; height: number } }
const REGION_LABEL_RX = /\b(?:region|province|district|territory) of ([A-Z][a-z]+)|\b([A-Z][a-z]+) (?:region|province|district)\b/;
export function mapLabel(caption: string): string {
  const named = caption.match(REGION_LABEL_RX);
  if (named) return (named[1] ?? named[2]).toUpperCase();
  if (/[\u0900-\u097f]/.test(caption)) return 'क्षेत्र';
  if (/[\u0980-\u09ff]/.test(caption)) return 'অঞ্চল';
  return 'REGION';
}
/** Abstract own-design map: neighbouring flat region shapes, one highlighted
 * region, a river and a dotted route. Not a copy of any real cartography. */
export function mapScene(styleKind: MapStyle, accent = '#e2703a'): MapScene {
  const dark = styleKind === 'dark-highlight';
  const bg = dark ? '#16324a' : '#f3ead8';
  const neighbours = dark ? ['#22465f', '#1d3f57', '#274e66', '#1a3850'] : ['#e8dcc0', '#dfd0ac', '#eee3c8', '#e2d4b4'];
  const border = dark ? '#3d6a8a' : '#b09a6a';
  const river = dark ? '#57a8d8' : '#7fb3c8';
  const highlight = dark ? accent : '#2e8f86';
  const commands: VectorDrawingInstruction[] = [
    rect('map-bg', 'Map / background', 0, 0, 1000, 1000, 0, bg),
    poly('map-region-nw', 'Map / neighbour north-west',
      [[0, 0], [430, 0], [400, 210], [300, 330], [120, 300], [0, 380]], neighbours[0], { stroke: border, width: 5 }),
    poly('map-region-ne', 'Map / neighbour north-east',
      [[430, 0], [1000, 0], [1000, 300], [760, 360], [620, 240], [400, 210]], neighbours[1], { stroke: border, width: 5 }),
    poly('map-region-sw', 'Map / neighbour south-west',
      [[0, 380], [120, 300], [300, 330], [340, 620], [220, 1000], [0, 1000]], neighbours[2], { stroke: border, width: 5 }),
    poly('map-region-se', 'Map / neighbour south-east',
      [[760, 360], [1000, 300], [1000, 1000], [640, 1000], [600, 640], [660, 470]], neighbours[3], { stroke: border, width: 5 }),
    poly('map-region-south', 'Map / neighbour south',
      [[220, 1000], [340, 620], [470, 700], [600, 640], [640, 1000]], neighbours[0], { stroke: border, width: 5 }),
    poly('map-highlight', 'Map / highlighted region',
      [[300, 330], [400, 210], [620, 240], [760, 360], [660, 470], [600, 640], [470, 700], [340, 620]],
      highlight, { stroke: dark ? '#ffffff' : '#1d5c55', width: 7 }),
    line('map-river', 'Map / river',
      [[430, 0], [470, 180], [430, 360], [500, 540], [470, 760], [520, 1000]], river, 16),
    ...[[250, 820], [360, 720], [470, 640], [560, 540], [620, 430]].map(([x, y], i) =>
      oval('map-route-' + i, 'Map / route dot ' + (i + 1), x - 11, y - 11, 22, 22, dark ? '#f0bd45' : '#c84b54')),
    poly('map-pin', 'Map / pin', [[540, 330], [586, 330], [563, 408]], dark ? '#ffffff' : '#c84b54'),
    oval('map-pin-head', 'Map / pin head', 528, 278, 70, 70, dark ? '#ffffff' : '#c84b54'),
    oval('map-pin-dot', 'Map / pin dot', 550, 300, 26, 26, highlight),
    oval('map-compass', 'Map / compass', 862, 64, 84, 84, 'none', { stroke: border, width: 5 }),
    poly('map-compass-needle', 'Map / compass needle', [[904, 78], [922, 122], [904, 108], [886, 122]], dark ? '#f0bd45' : '#c84b54'),
  ];
  return {
    graphic: compile('Map scene (' + styleKind + ')', commands),
    label: '', highlightBounds: { x: 300, y: 210, width: 460, height: 490 },
  };
}
/** Map elements: map graphic + in-world region label (tier: in-world). */
export function mapSceneElements(caption: string, styleKind: MapStyle, box: ElBox, idPrefix: string,
  baseZIndex: number, accent = '#e2703a'): CanvasElement[] {
  const map = mapScene(styleKind, accent);
  const label = mapLabel(caption);
  const dark = styleKind === 'dark-highlight';
  const scale = box.width / 100;
  return [
    graphicElement(map.graphic, box, `${idPrefix}-map`, 'Explainer / map ' + styleKind, baseZIndex,
      { animation: 'fade', delay: 0 }),
    element({
      id: `${idPrefix}-map-label`, type: 'heading', label: 'Explainer / map label',
      text: label, x: box.x + 36 * scale, y: box.y + 46 * scale,
      width: 40 * scale, height: 8 * scale, zIndex: baseZIndex + 1,
      color: '#ffffff', fontSize: Math.round(62 * scale * 1.9), delay: 0.45,
    }),
    element({
      id: `${idPrefix}-map-compass-label`, type: 'heading', label: 'Explainer / map compass label',
      text: 'N', x: box.x + 88.4 * scale, y: box.y + 13.2 * scale,
      width: 4 * scale, height: 5 * scale, zIndex: baseZIndex + 1,
      color: dark ? '#f0bd45' : '#8a6a48', fontSize: Math.round(44 * scale * 1.9), delay: 0.5, animation: 'fade',
    }),
  ];
}

// ---------- split-screen ----------
/** Photo-frame slot: user-media placeholder only, never an external fetch.
 * Flat frame + simple landscape glyph + source pill carries attribution. */
export function photoFrameGraphic(): VectorGraphic {
  return compile('Photo frame slot', [
    rect('frame-outer', 'Photo frame / outer', 540, 150, 420, 560, 18, '#ffffff', { stroke: '#1d3557', width: 8 }),
    rect('frame-sky', 'Photo frame / placeholder sky', 564, 174, 372, 400, 10, '#bcd9ee'),
    oval('frame-sun', 'Photo frame / placeholder sun', 830, 210, 64, 64, '#f0bd45'),
    poly('frame-hill-1', 'Photo frame / placeholder hill 1', [[564, 574], [720, 380], [850, 574]], '#7fb069'),
    poly('frame-hill-2', 'Photo frame / placeholder hill 2', [[700, 574], [840, 420], [936, 574]], '#4d9161'),
    rect('frame-caption-bar', 'Photo frame / caption bar', 564, 592, 372, 94, 10, '#eef4fa'),
    oval('frame-icon-dot', 'Photo frame / media icon dot', 726, 618, 44, 44, '#4379c8'),
    poly('frame-icon-play', 'Photo frame / media icon play', [[740, 630], [740, 650], [758, 640]], '#ffffff'),
  ]);
}
export function splitDividerGraphic(accent = '#f0bd45'): VectorGraphic {
  return compile('Split divider', [
    poly('split-divider', 'Split / divider', [[492, 0], [528, 0], [488, 1000], [452, 1000]], accent),
    oval('split-badge', 'Split / badge', 448, 448, 104, 104, '#1d3557', { stroke: '#ffffff', width: 7 }),
  ]);
}

// ---------- 5. motion metadata ----------
export type TransitionIn = 'hard-cut' | 'crossfade' | 'whip-pan' | 'split-wipe' | 'graphic-wipe' | 'match-cut';
export interface PuppetIntent {
  part: string;
  intent: 'arm-rotate' | 'head-tilt' | 'eye-swap' | 'mouth-swap';
  amountDeg?: number; atSec: number; durationSec: number;
}
export interface MotionDirection {
  camera: {
    type: 'slow-pan' | 'slow-zoom' | 'pan-zoom';
    from: { x: number; y: number; scale: number };
    to: { x: number; y: number; scale: number };
    durationSec: number;
  };
  entrance: 'edge-slide-left' | 'edge-slide-right' | 'pop-in' | 'fade';
  transitionIn: TransitionIn;
  letterStaggerSec?: number;
  puppetIntents: PuppetIntent[];
  callback?: { reuseSceneIndex: number; subjects: string[] };
}
/** Limited puppet intents only where rigged parts actually exist. */
export function puppetIntentsFor(partNames: readonly string[], durationSec: number): PuppetIntent[] {
  const intents: PuppetIntent[] = [];
  const find = (rx: RegExp) => partNames.find(name => rx.test(name));
  const arm = find(/arm/i), head = find(/head/i), eye = find(/eye/i), mouth = find(/mouth|smile/i);
  if (arm) intents.push({ part: arm, intent: 'arm-rotate', amountDeg: 14, atSec: 0.6, durationSec: 0.8 });
  if (head) intents.push({ part: head, intent: 'head-tilt', amountDeg: 6, atSec: Math.min(1.4, durationSec * 0.35), durationSec: 0.7 });
  if (eye) intents.push({ part: eye, intent: 'eye-swap', atSec: Math.min(2.2, durationSec * 0.55), durationSec: 0.18 });
  if (mouth) intents.push({ part: mouth, intent: 'mouth-swap', atSec: Math.min(2.8, durationSec * 0.7), durationSec: 0.25 });
  return intents;
}
export function motionDirection(input: {
  template: SceneTemplate; durationSec: number; sceneIndex?: number;
  partNames?: readonly string[]; topicShift?: boolean; callbackSceneIndex?: number;
  callbackSubjects?: string[]; mapHighlight?: { x: number; y: number; width: number; height: number };
}): MotionDirection {
  const { template, durationSec } = input;
  const parity = (input.sceneIndex ?? 0) % 2;
  const camera: MotionDirection['camera'] = template === 'map' && input.mapHighlight
    ? {
      type: 'pan-zoom',
      from: { x: 0, y: 0, scale: 1 },
      to: {
        x: Number(((500 - (input.mapHighlight.x + input.mapHighlight.width / 2)) / 10).toFixed(1)),
        y: Number(((500 - (input.mapHighlight.y + input.mapHighlight.height / 2)) / 10).toFixed(1)),
        scale: 1.35,
      },
      durationSec,
    }
    : parity === 0
      ? { type: 'slow-zoom', from: { x: 0, y: 0, scale: 1 }, to: { x: 0, y: 0, scale: 1.08 }, durationSec }
      : { type: 'slow-pan', from: { x: -1.5, y: 0, scale: 1.06 }, to: { x: 1.5, y: 0, scale: 1.06 }, durationSec };
  const transitionIn: TransitionIn = input.callbackSceneIndex !== undefined ? 'match-cut'
    : template === 'split-screen' ? 'split-wipe'
      : input.topicShift ? 'whip-pan'
        : template === 'kinetic-statement' ? 'hard-cut'
          : parity === 0 ? 'crossfade' : 'graphic-wipe';
  return {
    camera,
    entrance: template === 'split-screen' ? 'edge-slide-left'
      : template === 'kinetic-statement' ? 'pop-in' : parity === 0 ? 'edge-slide-right' : 'fade',
    transitionIn,
    ...(template === 'kinetic-statement' ? { letterStaggerSec: 0.045 } : {}),
    puppetIntents: puppetIntentsFor(input.partNames ?? [], durationSec),
    ...(input.callbackSceneIndex !== undefined
      ? { callback: { reuseSceneIndex: input.callbackSceneIndex, subjects: input.callbackSubjects ?? [] } }
      : {}),
  };
}

/** Typography function — EXPLICIT ONLY (owner correction): data pill, date
 * banner, source pill and kinetic statement are typography outputs, never
 * caption text burned into illustration scenes by default. Scene generation
 * (producer/director) does not call this; a caller must ask for typography.
 * Speech-bubble caption text is not offered at all. */
export function typographyElementsForCaption(
  caption: string, box: ElBox, idPrefix: string, baseZIndex: number,
  accent = '#e2703a',
): { tier: TextTier; elements: CanvasElement[] } {
  const choice = chooseSceneTemplate(caption);
  const tier = textTierFor(choice, caption);
  const elements: CanvasElement[] = [];
  if (tier === 'data-pill') {
    const stat = extractStat(caption);
    if (stat) elements.push(...dataPillElements(stat, box, idPrefix, baseZIndex, accent));
  } else if (tier === 'kinetic') {
    elements.push(...kineticStatementElements(caption, box, idPrefix, baseZIndex));
  } else if (tier === 'in-world' && choice.template === 'map') {
    elements.push(...mapSceneElements(caption, choice.mapStyle ?? 'dark-highlight',
      box, idPrefix, baseZIndex, accent).slice(1));
  } else if (tier === 'in-world') {
    elements.push(...inWorldTextElements(caption, choice.inWorldKind ?? 'plaque',
      box, idPrefix, baseZIndex));
  }
  const date = extractDate(caption);
  if (date) elements.push(...dateBannerElements(date, box, idPrefix, baseZIndex + 20, accent));
  const source = extractSource(caption);
  if (source) elements.push(...sourcePillElements(source, box, idPrefix, baseZIndex + 30));
  return { tier, elements };
}
