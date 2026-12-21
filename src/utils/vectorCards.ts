import {compileVectorForgeDirection, type VectorDrawingDirection, type VectorDrawingInstruction} from './vectorDirectedDrawing';
import type {VectorNode, VectorPath} from './vectorForge';
import {generatedArtworkFootprint} from './vectorComposition';
import {planVectorPrompt, planVectorBackground} from './vectorPromptPlanner';

/**
 * Presentation modes (Phase 5): not always a full scene. One graphic can
 * float over the main screen as a card, arrive as a news cutout, sit as an
 * overlay badge, or stand as a bare sticker cutout. Every mode is layered
 * (shadow, base, border, content, accent) and carries animation intent
 * metadata so motion engines can float/slide/pop/flip/wipe it in.
 */
export type VectorPresentationMode = 'scene' | 'floating-card' | 'cutout' | 'overlay-badge' | 'polaroid' | 'news-clipping';
export type VectorCardStyle = 'paper' | 'glass' | 'news' | 'dark' | 'accent';
export type VectorCardAnimation = 'float-in' | 'slide-in' | 'pop' | 'flip' | 'wipe-in';

export interface VectorCardElement {
  role: 'frame' | 'mini-background' | 'subject' | 'outline';
  direction: VectorDrawingDirection;
  slot: {x: number; y: number; w: number; h: number};
  zIndex: number;
}
export interface VectorCardPlan {
  mode: VectorPresentationMode;
  style: VectorCardStyle;
  animation: VectorCardAnimation;
  /** Layered elements in paint order; each within the 80-path budget. */
  elements: VectorCardElement[];
  layers: {name: string; role: string; animation: VectorCardAnimation}[];
}

const MODE_CUES: {mode: VectorPresentationMode; rx: RegExp}[] = [
  {mode: 'news-clipping', rx: /\b(news|headline|newspaper|clipping|breaking)\b|খবর|সংবাদ|শিরোনাম|खबर|समाचार|अख़बार|khabar/iu},
  {mode: 'overlay-badge', rx: /\b(badge|overlay|lower third)\b|ব্যাজ|শতাংশ|बैज|प्रतिशत|pratishat/iu},
  {mode: 'cutout', rx: /\b(cutout|sticker|cut-out)\b|কাটআউট|स्टिकर/iu},
  {mode: 'polaroid', rx: /\b(polaroid|photo card|snapshot)\b|ছবির কার্ড|फोटो कार्ड/iu},
  {mode: 'floating-card', rx: /\b(card|floating|floats|panel)\b|কার্ড|ভাসমান|कार्ड/iu},
];
export function detectPresentationMode(caption: string): VectorPresentationMode {
  for (const cue of MODE_CUES) if (cue.rx.test(caption)) return cue.mode;
  return 'scene';
}
export function detectCardStyle(caption: string, mode: VectorPresentationMode): VectorCardStyle {
  if (/\b(glass|glassy|transparent)\b|কাচ|काँच/iu.test(caption)) return 'glass';
  if (/\b(dark card)\b|কালো কার্ড|काला कार्ड/iu.test(caption)) return 'dark';
  return mode === 'news-clipping' ? 'news' : 'paper';
}
const ANIMATION_FOR: Record<VectorPresentationMode, VectorCardAnimation> = {
  scene: 'wipe-in', 'floating-card': 'float-in', cutout: 'pop',
  'overlay-badge': 'slide-in', polaroid: 'flip', 'news-clipping': 'wipe-in',
};

function roundedRect(x: number, y: number, w: number, h: number, r: number): VectorNode[] {
  return [
    {x: x + r, y}, {x: x + w - r, y, out: [x + w, y]},
    {x: x + w, y: y + r, in: [x + w, y]},
    {x: x + w, y: y + h - r, out: [x + w, y + h]},
    {x: x + w - r, y: y + h, in: [x + w, y + h]},
    {x: x + r, y: y + h, out: [x, y + h]},
    {x, y: y + h - r, in: [x, y + h]},
    {x, y: y + r, out: [x, y]},
    {x: x + r, y, in: [x, y]},
  ];
}
const grad = (from: string, to: string, angle = 100) => ({gradient: {kind: 'linear' as const, angle, stops: [
  {offset: 0, color: from}, {offset: 0.55, color: from}, {offset: 1, color: to}]}});
const frame = (id: string, name: string, nodes: VectorNode[], style: Partial<VectorPath>): VectorDrawingInstruction =>
  ({kind: 'path', path: {pathId: id, name, nodes, closed: true, fill: '#ffffff', stroke: 'none', width: 1, ...style} as VectorPath});

function scaleDirection(dir: VectorDrawingDirection, prefix: string, namePrefix: string,
  box: {x: number; y: number; w: number; h: number}): VectorDrawingInstruction[] {
  const original = compileVectorForgeDirection(dir).graphic;
  const extent = generatedArtworkFootprint(original);
  if (!extent) throw Error('Empty card content.');
  const s = Math.min(box.w / (extent.maxX - extent.minX), box.h / (extent.maxY - extent.minY));
  const tx = box.x + box.w / 2 - s * (extent.maxX + extent.minX) / 2;
  const ty = box.y + box.h / 2 - s * (extent.maxY + extent.minY) / 2;
  const pt = (p: [number, number]): [number, number] => [p[0] * s + tx, p[1] * s + ty];
  const node = (n: VectorNode): VectorNode => ({x: n.x * s + tx, y: n.y * s + ty,
    ...(n.in ? {in: pt(n.in)} : {}), ...(n.out ? {out: pt(n.out)} : {})});
  return original.paths.map((p, i) => ({kind: 'path' as const, path: {
    ...p, pathId: `${prefix}-${i}`, name: `${namePrefix} / ${p.name}`, nodes: p.nodes.map(node),
    width: p.width * s,
    ...(p.contours ? {contours: p.contours.map(r => r.map(node))} : {}),
    ...(p.paintStack ? {paintStack: p.paintStack.map(v => v.kind === 'stroke' ? {...v, width: v.width * s} : v)} : {}),
  }}));
}

export function planVectorCard(subjectPrompt: string, mode: Exclude<VectorPresentationMode, 'scene'>,
  style: VectorCardStyle = 'paper', accentColor = '#4379c8'): VectorCardPlan {
  const subject = planVectorPrompt(subjectPrompt);
  const animation = ANIMATION_FOR[mode];
  const commands: VectorDrawingInstruction[] = [];
  const layers: VectorCardPlan['layers'] = [];
  const palettes: Record<VectorCardStyle, {base: [string, string]; border: string; accent: string}> = {
    paper: {base: ['#fffdf6', '#f1ead9'], border: '#d8cdb2', accent: accentColor},
    glass: {base: ['#eaf4fb', '#c9dfef'], border: '#ffffff', accent: accentColor},
    news: {base: ['#f7f3e8', '#e9e2cf'], border: '#8a7f63', accent: '#b03a2e'},
    dark: {base: ['#2c3644', '#161e28'], border: '#46566b', accent: accentColor},
    accent: {base: ['#ffffff', '#eef3f9'], border: accentColor, accent: accentColor},
  };
  const pal = palettes[style];
  if (mode === 'cutout') {
    const outline = scaleDirection(subject, 'cutol', 'Cutout outline', {x: 118, y: 118, w: 764, h: 764})
      .map(c => c.kind === 'path' ? {kind: 'path' as const, path: {...c.path, fill: 'none', stroke: 'none', width: 0, gradient: undefined, strokeStyle: undefined, appearance: undefined, shadow: undefined, glow: undefined,
        paintStack: [{kind: 'fill' as const, color: '#ffffff'},
          {kind: 'stroke' as const, stroke: '#ffffff', width: 30, strokeStyle: {join: 'round' as const}}]}} : c);
    layers.push({name: 'Cutout outline', role: 'sticker-outline', animation},
      {name: 'Cutout subject', role: 'subject', animation});
    return {mode, style, animation, layers, elements: [
      {role: 'outline', zIndex: 0, slot: {x: 118, y: 118, w: 764, h: 764}, direction: {
        version: 1, title: 'Cutout outline', description: 'sticker outline', commands: outline,
        requirements: {parts: [{name: 'Cutout outline', minPaths: 1}]}}},
      {role: 'subject', zIndex: 1, slot: {x: 130, y: 130, w: 740, h: 740}, direction: subject},
    ]};
  } else {
    const geo = mode === 'overlay-badge' ? {x: 90, y: 620, w: 820, h: 270, r: 44}
      : mode === 'polaroid' ? {x: 170, y: 90, w: 660, h: 820, r: 18}
      : mode === 'news-clipping' ? {x: 110, y: 130, w: 780, h: 740, r: 10}
      : {x: 120, y: 150, w: 760, h: 700, r: 56};
    const inner = mode === 'polaroid' ? {x: geo.x + 44, y: geo.y + 44, w: geo.w - 88, h: geo.h - 220}
      : mode === 'news-clipping' ? {x: geo.x + 40, y: geo.y + 150, w: geo.w - 80, h: geo.h - 210}
      : mode === 'overlay-badge' ? {x: geo.x + 36, y: geo.y + 28, w: geo.w - 72, h: geo.h - 56}
      : {x: geo.x + 44, y: geo.y + 44, w: geo.w - 88, h: geo.h - 88};
    commands.push(frame('card-shadow', 'Card shadow / soft drop',
      roundedRect(geo.x + 14, geo.y + 26, geo.w, geo.h, geo.r),
      {fill: '#101c28', appearance: {opacity: 0.28}}));
    commands.push(frame('card-base', 'Card base / ' + style,
      roundedRect(geo.x, geo.y, geo.w, geo.h, geo.r), {fill: pal.base[0], ...grad(pal.base[0], pal.base[1])}));
    commands.push(frame('card-border', 'Card border / edge',
      roundedRect(geo.x + 7, geo.y + 7, geo.w - 14, geo.h - 14, Math.max(6, geo.r - 7)),
      {fill: 'none', stroke: pal.border, width: 5}));
    if (mode === 'news-clipping') {
      commands.push(frame('card-headline-bar', 'Card headline / red bar',
        roundedRect(geo.x + 40, geo.y + 42, 300, 34, 8), {fill: pal.accent, ...grad('#c84b54', '#8e2f36', 0)}));
      for (let i = 0; i < 3; i++) commands.push(frame('card-headline-line-' + i,
        'Card headline / column line ' + (i + 1),
        roundedRect(geo.x + 40, geo.y + 92 + i * 20, geo.w - 80 - i * 130, 10, 5),
        {fill: '#4a4232', appearance: {opacity: 0.55}}));
    }
    if (mode === 'floating-card' || mode === 'overlay-badge')
      commands.push(frame('card-accent', 'Card accent / side bar',
        roundedRect(geo.x + 26, geo.y + 40, 16, geo.h - 80, 8),
        {fill: pal.accent, ...grad(pal.accent, pal.accent, 90)}));
    void inner;
    if (style === 'glass') commands.push(frame('card-gloss', 'Card gloss / glass sheen',
      [{x: geo.x + 30, y: geo.y + geo.h - 30}, {x: geo.x + geo.w * 0.52, y: geo.y + 30},
       {x: geo.x + geo.w * 0.74, y: geo.y + 30}, {x: geo.x + geo.w * 0.4, y: geo.y + geo.h - 30}],
      {fill: '#ffffff', appearance: {opacity: 0.22}}));
    layers.push({name: 'Card shadow', role: 'shadow', animation}, {name: 'Card base', role: 'base', animation},
      {name: 'Card border', role: 'border', animation},
      ...(mode === 'news-clipping' ? [{name: 'Card headline', role: 'headline', animation}] : []),
      ...((mode === 'floating-card' || mode === 'overlay-badge') ? [{name: 'Card accent', role: 'accent', animation}] : []),
      ...(style === 'glass' ? [{name: 'Card gloss', role: 'gloss', animation}] : []),
      {name: 'Card mini background', role: 'mini-background', animation},
      {name: 'Card subject', role: 'subject', animation});
    const frameParts = layers.filter(l => !['mini-background', 'subject'].includes(l.role))
      .map(l => ({name: l.name, minPaths: 1}));
    return {mode, style, animation, layers, elements: [
      {role: 'frame', zIndex: 0, slot: {x: 0, y: 0, w: 1000, h: 1000}, direction: {
        version: 1, title: `${mode} frame (${style})`, description: `${mode} card frame, ${animation}`,
        commands, requirements: {parts: frameParts},
        parts: frameParts.map((part, i) => ({id: 'card-layer-' + i, name: part.name,
          role: part.name.includes('shadow') ? 'shadow' as const : 'accent' as const, zIndex: i,
          animation: {kind: animation === 'float-in' ? 'float' as const
            : animation === 'slide-in' ? 'slide-right' as const
            : animation === 'pop' ? 'pop' as const : animation === 'flip' ? 'rotate-in' as const : 'fade' as const,
            delaySec: i * 0.08, durationSec: 0.6, easing: 'ease-out' as const,
            ...(animation === 'float-in' ? {loop: 'float' as const} : {})}}))}},
      {role: 'mini-background', zIndex: 1, slot: inner,
        direction: planVectorBackground('sky', 'day', {celestial: false})},
      {role: 'subject', zIndex: 2, slot: inner, direction: subject},
    ]};
  }
}
