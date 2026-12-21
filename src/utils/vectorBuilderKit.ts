import type { VectorNode, VectorPath } from './vectorForge';
import type { VectorGenerationContract } from './vectorGenerationContract';

/** Phase 5 construction kit: part-based primitives shared by the uncommon
 * subject builders. A builder receives a DrawingLike (the planner's Drawing)
 * and emits many named, addressable, deep-graded paths — illustrated scenes,
 * never basic icons. No AI, no network: deterministic procedural geometry. */
export type Paint = Omit<VectorPath, 'name' | 'nodes' | 'closed' | 'contours' | 'pathId' | 'hidden' | 'locked'>;
export interface Accent { base: string; light: string; dark: string }
export interface BriefLike { accent: Accent; modern: boolean; shadow: boolean; prompt: string }
export interface DrawingLike {
  brief: BriefLike;
  box(id: string, name: string, x: number, y: number, w: number, h: number, r: number, fill: string, style?: Partial<Paint>): void;
  oval(id: string, name: string, x: number, y: number, w: number, h: number, fill: string, style?: Partial<Paint>): void;
  path(id: string, name: string, nodes: VectorNode[], fill: string, style?: Partial<Paint>): void;
  poly(id: string, name: string, points: [number, number][], fill: string, style?: Partial<Paint>): void;
  stroke(id: string, name: string, nodes: VectorNode[], color: string, width: number): void;
  shadow(x: number, y: number, w: number, h: number): void;
}
export type Parts = VectorGenerationContract['parts'];
export type Builder = (d: DrawingLike) => Parts;

export const mix = (a: string, b: string, n: number) =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - n) + parseInt(b.slice(i, i + 2), 16) * n).toString(16).padStart(2, '0')).join('');
export const grad = (from: string, to: string, angle = 90) => ({ from, to, angle });

/** Soft blob (canopy, cloud, bush, smoke) from 8 curved points. */
export function blob(d: DrawingLike, id: string, name: string, cx: number, cy: number, r: number, fill: string, style: Partial<Paint> = {}) {
  const pts: VectorNode[] = [];
  for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, rr = r * (i % 2 ? 0.86 : 1); pts.push({ x: cx + rr * Math.cos(t), y: cy + rr * 0.88 * Math.sin(t) }); }
  d.path(id, name, pts.map((pt, i) => { const n = pts[(i + 1) % 8]; return { ...pt, out: [(pt.x + n.x) / 2 + (pt.x - cx) * .16, (pt.y + n.y) / 2 + (pt.y - cy) * .16] as [number, number] }; }), fill, style);
}
/** Tapered limb/leg/trunk segment between two points. */
export function limb(d: DrawingLike, id: string, name: string, x1: number, y1: number, x2: number, y2: number, w1: number, w2: number, fill: string, style: Partial<Paint> = {}) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, px = -dy / len, py = dx / len;
  d.poly(id, name, [[x1 + px * w1 / 2, y1 + py * w1 / 2], [x2 + px * w2 / 2, y2 + py * w2 / 2], [x2 - px * w2 / 2, y2 - py * w2 / 2], [x1 - px * w1 / 2, y1 - py * w1 / 2]], fill, style);
}
/** Curved tapered tube (trunk, tail, neck, hose) through points. */
export function tube(d: DrawingLike, id: string, name: string, pts: [number, number][], w: number, fill: string, style: Partial<Paint> = {}) {
  const left: [number, number][] = [], right: [number, number][] = [];
  pts.forEach(([x, y], i) => {
    const [nx, ny] = pts[Math.min(i + 1, pts.length - 1)], [qx, qy] = pts[Math.max(i - 1, 0)];
    const dx = nx - qx, dy = ny - qy, len = Math.hypot(dx, dy) || 1, taper = 1 - i / (pts.length) * .55;
    left.push([x - dy / len * w * taper / 2, y + dx / len * w * taper / 2]);
    right.unshift([x + dy / len * w * taper / 2, y - dx / len * w * taper / 2]);
  });
  d.poly(id, name, [...left, ...right], fill, style);
}
/** Eye with highlight. */
export function eye(d: DrawingLike, id: string, name: string, x: number, y: number, r: number, color = '#2c211b') {
  d.oval(id, name, x - r, y - r, r * 2, r * 2, color, { gradient: grad(mix(color, '#ffffff', .35), color, 120) });
  d.oval(id + '-glint', name + ' glint', x - r * .35, y - r * .55, r * .55, r * .55, '#ffffff', { appearance: { opacity: .9 } });
}
/** Sparkle/star accent. */
export function spark(d: DrawingLike, id: string, name: string, x: number, y: number, r: number, fill = '#e8bd62') {
  d.poly(id, name, [[x, y - r], [x + r * .24, y - r * .24], [x + r, y], [x + r * .24, y + r * .24], [x, y + r], [x - r * .24, y + r * .24], [x - r, y], [x - r * .24, y - r * .24]], fill, { gradient: grad(mix(fill, '#ffffff', .45), fill) });
}
/** Ground band with texture tufts, for scene-like staging inside a subject. */
export function ground(d: DrawingLike, name: string, color: string, y = 800) {
  d.path('ground', name, [{ x: 90, y: 880 }, { x: 90, y: y + 30, out: [320, y - 18] }, { x: 620, y: y + 18, in: [470, y + 44], out: [760, y - 8] }, { x: 910, y: y + 26, in: [850, y + 6] }, { x: 910, y: 880 }], color, { gradient: grad(mix(color, '#ffffff', .32), mix(color, '#102433', .3), 95) });
}
