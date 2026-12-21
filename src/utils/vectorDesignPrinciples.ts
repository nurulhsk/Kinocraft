import type { CanvasElement } from '../types/studio';
import { compileVectorForgeDirection, type VectorDrawingDirection, type VectorDrawingInstruction } from './vectorDirectedDrawing';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';

/**
 * Phase 8 — design PRINCIPLES learned from the owner's example videos,
 * applied in KinoCraft's own identity (original bright Phase 2/3 look).
 * Not a copy of their design: no outline style, palette, character design
 * or branding is replicated. What transfers is how graphics work:
 * foreground/background saturation contrast, scale contrast with a cropped
 * foreground, reserved text space, one focal accent, speech-bubble
 * captions, bold title moments, screen-in-screen data, diagram layers
 * building over a static background, pop-in / hard-cut rhythm.
 * Card/floating presentation stays forgotten (owner, Phase 7).
 */
export type VectorStagingVariant = 'balanced' | 'scale-contrast' | 'text-space' | 'thirds';
export type VectorPresentation = 'scene' | 'speech-bubble' | 'title' | 'diagram' | 'screen';

export const EXPLAINER_FONT_STACK = 'Arial, "Noto Sans Bengali", "Noto Sans Devanagari", sans-serif';
export const EXPLAINER_INK = '#1d3557';

const hex = /^#[\da-f]{6}$/i;
const rgb = (c: string): [number, number, number] => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (v: number[]) => '#' + v.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
export function saturationOf(color: string): number {
  if (!hex.test(color)) return 0;
  const [r, g, b] = rgb(color).map(n => n / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}
const desaturate = (color: string, amount: number) => {
  if (!hex.test(color)) return color;
  const v = rgb(color), grey = (v[0] + v[1] + v[2]) / 3;
  return toHex(v.map(n => grey + (n - grey) * (1 - amount)));
};
const saturate = (color: string, amount: number) => {
  if (!hex.test(color)) return color;
  const v = rgb(color), grey = (v[0] + v[1] + v[2]) / 3;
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
/** Principle: quiet background planes so the hero carries the colour.
 * Gentle (22%) so the approved bright original look survives. */
export const mutedBackgroundGraphic = (g: VectorGraphic) => recolor(g, c => desaturate(c, 0.22));
/** Principle: the focal subject is the most saturated thing in frame. */
export const saturatedHeroGraphic = (g: VectorGraphic) => recolor(g, c => saturate(c, 0.18));

type Style = Omit<VectorPath, 'name' | 'nodes' | 'closed' | 'contours' | 'pathId' | 'hidden' | 'locked'>;
const style = (fill: string, extra: Partial<Style> = {}): Style =>
  ({ fill, stroke: 'none', width: 0, ...extra } as Style);
const box = (id: string, name: string, x: number, y: number, width: number, height: number, radius: number, fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'primitive', id, name, shape: { kind: 'rectangle', x, y, width, height, radius }, style: style(fill, extra) });
const oval = (id: string, name: string, x: number, y: number, width: number, height: number, fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'primitive', id, name, shape: { kind: 'ellipse', x, y, width, height }, style: style(fill, extra) });
const poly = (id: string, name: string, points: [number, number][], fill: string, extra: Partial<Style> = {}): VectorDrawingInstruction =>
  ({ kind: 'path', path: { pathId: id, name, nodes: points.map(([x, y]) => ({ x, y })), closed: true, ...style(fill, extra) } });
const ring = (id: string, name: string, cx: number, cy: number, r: number, color: string, width: number, opacity = 0.85): VectorDrawingInstruction =>
  oval(id, name, cx - r, cy - r, r * 2, r * 2, 'none', { stroke: color, width, appearance: { opacity } });
const compile = (title: string, commands: VectorDrawingInstruction[]): VectorGraphic =>
  compileVectorForgeDirection({ version: 1, title, commands } satisfies VectorDrawingDirection).graphic;

/** Wrap caption text for a bubble/title. Script-aware width estimate:
 * Bengali/Devanagari glyphs run wider than Latin at the same size. */
export function wrapExplainerText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (candidate.length > maxChars && line) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}
export interface SpeechBubble { graphic: VectorGraphic; lines: string[]; fontSize: number }
/** White bubble with a tail toward the speaker; sized by caption length.
 * Text itself rides as a CanvasElement (vector paths carry no text);
 * the bubble graphic + text element pop in together. */
export function speechBubble(text: string, speaker: 'left' | 'right' = 'left'): SpeechBubble {
  const clean = text.trim().slice(0, 140);
  const lines = wrapExplainerText(clean, clean.length > 70 ? 26 : 20);
  const fontSize = clean.length > 70 ? 44 : clean.length > 34 ? 52 : 62;
  const w = Math.min(880, Math.max(420, Math.max(...lines.map(l => l.length)) * fontSize * 0.62 + 90));
  const h = lines.length * fontSize * 1.32 + 70;
  const x = speaker === 'left' ? 60 : 940 - w, y = 56;
  const tailX = speaker === 'left' ? x + w * 0.22 : x + w * 0.78;
  const graphic = compile('Speech bubble', [
    oval('bubble-shadow', 'Speech bubble / shadow', x + 14, y + h - 26, w - 28, 52, '#0c1e2a', { appearance: { opacity: 0.16 } }),
    poly('bubble-tail', 'Speech bubble / tail',
      [[tailX - 42, y + h - 34], [tailX + 46, y + h - 34], [tailX + (speaker === 'left' ? -66 : 66), y + h + 92]], '#ffffff'),
    box('bubble-body', 'Speech bubble / body', x, y, w, h, 64, '#ffffff',
      { gradient: { kind: 'linear', angle: 95, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#eef4fa' }] } }),
    box('bubble-accent', 'Speech bubble / accent', x + 36, y + 22, 46, 10, 5, '#e2703a'),
  ]);
  return { graphic, lines, fontSize };
}

export interface TitleMoment { graphic: VectorGraphic; lines: string[]; fontSize: number; dark: boolean }
/** Bold capitals title moment in KinoCraft's own palette: deep teal-navy
 * or saturated sky, soft shapes, hard offset shadow text (two text layers). */
export function titleMoment(text: string, dark = true): TitleMoment {
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, 90);
  const lines = wrapExplainerText(clean.toUpperCase(), 18);
  const fontSize = lines.some(l => l.length > 14) ? 92 : 112;
  const bg = dark ? '#14304d' : '#2e7fb8';
  const graphic = compile('Title moment', [
    box('title-bg', 'Title / background', 0, 0, 1000, 1000, 0, bg,
      { gradient: { kind: 'linear', angle: 115, stops: [{ offset: 0, color: dark ? '#1d4a6e' : '#57a8d8' }, { offset: 1, color: dark ? '#0e2238' : '#1f6f9e' }] } }),
    oval('title-blob-1', 'Title / shape 1', 0, 560, 420, 420, dark ? '#1f6f66' : '#f0bd45', { appearance: { opacity: 0.5 } }),
    oval('title-blob-2', 'Title / shape 2', 640, 0, 360, 360, '#e2703a', { appearance: { opacity: 0.45 } }),
    oval('title-blob-3', 'Title / shape 3', 720, 700, 260, 260, '#ffffff', { appearance: { opacity: 0.14 } }),
    box('title-rule', 'Title / rule', 350, 806, 300, 16, 8, '#f0bd45'),
  ]);
  return { graphic, lines, fontSize, dark };
}

export interface ScreenProp { graphic: VectorGraphic; lines: string[]; fontSize: number }
/** Screen-in-screen: a phone/monitor carrying the data or punchline,
 * glowing text on a dark screen, composable over any scene. */
export function screenProp(text: string, kind: 'phone' | 'monitor' = 'phone'): ScreenProp {
  const clean = text.trim().slice(0, 80);
  const lines = wrapExplainerText(clean, kind === 'phone' ? 10 : 20);
  const fontSize = kind === 'phone' ? 64 : 56;
  const w = kind === 'phone' ? 400 : 620, h = kind === 'phone' ? 780 : 460;
  const x = (1000 - w) / 2, y = (1000 - h) / 2 - (kind === 'monitor' ? 40 : 0);
  const commands: VectorDrawingInstruction[] = [
    oval('screen-shadow', 'Screen / shadow', x + 20, y + h - 30, w - 40, 56, '#0c1e2a', { appearance: { opacity: 0.2 } }),
    box('screen-body', 'Screen / body', x, y, w, h, kind === 'phone' ? 56 : 28, '#1c2733',
      { gradient: { kind: 'linear', angle: 115, stops: [{ offset: 0, color: '#33465e' }, { offset: 1, color: '#141f2c' }] } }),
    box('screen-display', 'Screen / display', x + 26, y + 26, w - 52, h - 52, kind === 'phone' ? 40 : 18, '#0e2a44',
      { gradient: { kind: 'linear', angle: 95, stops: [{ offset: 0, color: '#17507e' }, { offset: 1, color: '#0a2038' }] } }),
    box('screen-glint', 'Screen / glint', x + 44, y + 44, w * 0.34, h * 0.5, 30, '#ffffff', { appearance: { opacity: 0.1 } }),
    oval('screen-dot', 'Screen / indicator', x + w / 2 - 13, y + h - 44, 26, 26, '#7fe0c3'),
  ];
  if (kind === 'monitor') {
    commands.push(poly('screen-stand', 'Screen / stand',
      [[x + w / 2 - 34, y + h], [x + w / 2 + 34, y + h], [x + w / 2 + 90, y + h + 110], [x + w / 2 - 90, y + h + 110]], '#33465e'));
  }
  return { graphic: compile('Screen prop', commands), lines, fontSize };
}

export interface DiagramLayers { layers: { name: string; graphic: VectorGraphic; delaySec: number }[] }
/** Diagram build: rings / cone / frame / icon nodes layered over the
 * static scene background, each its own element with stagger timing so
 * motion engines build the diagram step by step. */
export function diagramLayers(accent = '#2e8f86'): DiagramLayers {
  const layer = (name: string, commands: VectorDrawingInstruction[], delaySec: number) =>
    ({ name, graphic: compile('Diagram ' + name, commands), delaySec });
  return {
    layers: [
      layer('rings', [
        ring('diagram-ring-1', 'Diagram / ring 1', 500, 430, 300, accent, 10, 0.5),
        ring('diagram-ring-2', 'Diagram / ring 2', 500, 430, 215, '#4379c8', 9, 0.65),
        ring('diagram-ring-3', 'Diagram / ring 3', 500, 430, 132, '#e2703a', 9, 0.8),
      ], 0.15),
      layer('cone', [
        poly('diagram-cone', 'Diagram / cone', [[500, 150], [800, 760], [200, 760]], accent, { appearance: { opacity: 0.16 } }),
        oval('diagram-cone-base', 'Diagram / cone base', 200, 706, 600, 108, accent, { appearance: { opacity: 0.22 } }),
      ], 0.45),
      layer('frame', [
        box('diagram-frame', 'Diagram / frame', 120, 110, 760, 640, 26, 'none', { stroke: '#ffffff', width: 8, appearance: { opacity: 0.75 } }),
        box('diagram-frame-tab', 'Diagram / frame tab', 120, 110, 210, 44, 18, accent),
      ], 0.75),
      layer('nodes', [
        oval('diagram-node-1', 'Diagram / node 1', 476, 286, 48, 48, '#f0bd45'),
        oval('diagram-node-2', 'Diagram / node 2', 168, 396, 52, 52, '#e2703a'),
        oval('diagram-node-3', 'Diagram / node 3', 780, 396, 52, 52, '#4379c8'),
        oval('diagram-node-4', 'Diagram / node 4', 474, 104, 52, 52, '#2e8f86'),
      ], 1.05),
    ],
  };
}

/** One focal accent: a soft halo behind the hero subject (single-accent
 * staging) — everything else stays quiet. */
export function focalAccent(accent = '#f0bd45'): VectorGraphic {
  return compile('Focal accent', [
    oval('focal-halo', 'Focal accent / halo', 90, 90, 820, 820, accent, { appearance: { opacity: 0.28 } }),
    ring('focal-ring', 'Focal accent / ring', 500, 500, 392, accent, 12, 0.75),
  ]);
}

/** Graphic wipe transition intent as layered shards (motion metadata:
 * shards sweep across; here the end-state geometry for the wipe layer). */
export function wipeShards(): VectorGraphic {
  return compile('Graphic wipe', [
    poly('wipe-1', 'Wipe / shard 1', [[0, 0], [420, 0], [180, 1000], [0, 1000]], '#ffffff', { appearance: { opacity: 0.92 } }),
    poly('wipe-2', 'Wipe / shard 2', [[460, 0], [700, 0], [460, 1000], [220, 1000]], '#dfeef8', { appearance: { opacity: 0.85 } }),
    poly('wipe-3', 'Wipe / shard 3', [[740, 0], [1000, 0], [1000, 1000], [500, 1000]], '#bcd9ee', { appearance: { opacity: 0.8 } }),
  ]);
}

const element = (partial: Partial<CanvasElement> & Pick<CanvasElement, 'id' | 'type' | 'label' | 'x' | 'y' | 'width' | 'height' | 'zIndex'>): CanvasElement => ({
  color: EXPLAINER_INK, fontSize: 48, opacity: 1, animation: 'pop', easing: 'spring',
  animDuration: 0.45, delay: 0, ...partial,
} as CanvasElement);

/** Speech-bubble elements: bubble graphic + bold text, pop-in together. */
export function speechBubbleElements(text: string, box: { x: number; y: number; width: number; height: number },
  idPrefix: string, baseZIndex: number, speaker: 'left' | 'right' = 'left', delaySec = 0.35): CanvasElement[] {
  const bubble = speechBubble(text, speaker);
  const scale = box.width / 100;
  return [
    element({
      id: `${idPrefix}-bubble`, type: 'image', label: 'Explainer / speech bubble',
      x: box.x, y: box.y, width: box.width, height: box.height, zIndex: baseZIndex,
      delay: delaySec, vectorGraphic: bubble.graphic, imageUrl: vectorDataUrl(bubble.graphic), diagram: true,
    }),
    element({
      id: `${idPrefix}-bubble-text`, type: 'body', label: 'Explainer / speech text',
      text: bubble.lines.join('\n'),
      x: box.x + (speaker === 'left' ? 9 : 16) * scale, y: box.y + 7 * scale,
      width: box.width * 0.72, height: box.height * 0.34, zIndex: baseZIndex + 1,
      color: EXPLAINER_INK, fontSize: Math.round(bubble.fontSize * scale * 1.9),
      delay: delaySec + 0.08, animation: 'fade',
    }),
  ];
}
/** Title-moment elements: background graphic + hard-offset shadow text + main text. */
export function titleMomentElements(text: string, box: { x: number; y: number; width: number; height: number },
  idPrefix: string, baseZIndex: number, dark = true): CanvasElement[] {
  const title = titleMoment(text, dark);
  const textBox = { x: box.x + box.width * 0.08, y: box.y + box.height * 0.3, width: box.width * 0.84, height: box.height * 0.42 };
  return [
    element({
      id: `${idPrefix}-title-bg`, type: 'image', label: 'Explainer / title background',
      x: box.x, y: box.y, width: box.width, height: box.height, zIndex: baseZIndex,
      animation: 'fade', vectorGraphic: title.graphic, imageUrl: vectorDataUrl(title.graphic), diagram: true,
    }),
    element({
      id: `${idPrefix}-title-shadow`, type: 'heading', label: 'Explainer / title shadow',
      text: title.lines.join('\n'), x: textBox.x + 0.7, y: textBox.y + 0.9,
      width: textBox.width, height: textBox.height, zIndex: baseZIndex + 1,
      color: dark ? '#0a1a2c' : '#17507e', fontSize: Math.round(title.fontSize * 1.9), delay: 0.1,
    }),
    element({
      id: `${idPrefix}-title-text`, type: 'heading', label: 'Explainer / title text',
      text: title.lines.join('\n'), ...textBox, zIndex: baseZIndex + 2,
      color: '#ffffff', fontSize: Math.round(title.fontSize * 1.9), delay: 0.1,
    }),
  ];
}
/** Screen-in-screen elements: device graphic + glowing screen text. */
export function screenPropElements(text: string, box: { x: number; y: number; width: number; height: number },
  idPrefix: string, baseZIndex: number, kind: 'phone' | 'monitor' = 'phone', delaySec = 0.4): CanvasElement[] {
  const screen = screenProp(text, kind);
  return [
    element({
      id: `${idPrefix}-screen`, type: 'image', label: 'Explainer / screen prop',
      x: box.x, y: box.y, width: box.width, height: box.height, zIndex: baseZIndex,
      delay: delaySec, animation: 'slide-up', vectorGraphic: screen.graphic,
      imageUrl: vectorDataUrl(screen.graphic), diagram: true,
    }),
    element({
      id: `${idPrefix}-screen-text`, type: 'body', label: 'Explainer / screen text',
      text: screen.lines.join('\n'),
      x: box.x + box.width * 0.36, y: box.y + box.height * 0.36,
      width: box.width * 0.28, height: box.height * 0.3, zIndex: baseZIndex + 1,
      color: '#aef2dc', fontSize: Math.round(screen.fontSize * 1.6),
      delay: delaySec + 0.15, animation: 'fade',
    }),
  ];
}
/** Diagram-build elements: one element per layer, staggered pop-in. */
export function diagramElements(box: { x: number; y: number; width: number; height: number },
  idPrefix: string, baseZIndex: number, accent = '#2e8f86'): CanvasElement[] {
  return diagramLayers(accent).layers.map((layer, index) => element({
    id: `${idPrefix}-diagram-${layer.name}`, type: 'image', label: `Explainer / diagram ${layer.name}`,
    x: box.x, y: box.y, width: box.width, height: box.height, zIndex: baseZIndex + index,
    delay: layer.delaySec, vectorGraphic: layer.graphic, imageUrl: vectorDataUrl(layer.graphic), diagram: true,
  }));
}
