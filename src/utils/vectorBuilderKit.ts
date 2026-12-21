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
  for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, rr = r * (i % 2 ? 0.93 : 1); pts.push({ x: cx + rr * 1.18 * Math.cos(t), y: cy + rr * 0.66 * Math.sin(t) }); }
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
  // Editorial eye: small, dark, no cartoon glint. The glint layer is kept
  // (invisible) so part/layer contracts built on it still hold.
  const rr = r * .72;
  d.oval(id, name, x - rr, y - rr * .82, rr * 2, rr * 1.64, color, { gradient: grad(mix(color, '#e8dcc8', .12), color, 120) });
  d.oval(id + '-glint', name + ' glint', x - rr * .3, y - rr * .45, rr * .4, rr * .4, '#ffffff', { appearance: { opacity: .04 } });
}
/** Sparkle/star accent. */
export function spark(d: DrawingLike, id: string, name: string, x: number, y: number, r: number, fill = '#e8bd62') {
  // Phase 6: no sparkle decals in editorial illustration. Kept as a faint
  // tonal fleck so layer contracts hold without reading as a sticker star.
  const rr = r * .4;
  d.poly(id, name, [[x, y - rr], [x + rr * .24, y - rr * .24], [x + rr, y], [x + rr * .24, y + rr * .24], [x, y + rr], [x - rr * .24, y + rr * .24], [x - rr, y], [x - rr * .24, y - rr * .24]], fill, { gradient: grad(mix(fill, '#f2ead8', .2), fill), appearance: { opacity: .35 } });
}
/** Ground band with texture tufts, for scene-like staging inside a subject. */
export function ground(d: DrawingLike, name: string, color: string, y = 800) {
  // Full-bleed ground strata, not a floating habitat strip: the subject
  // stands in a landscape that continues past the frame edges.
  d.path('ground', name, [{ x: 0, y: 1000 }, { x: 0, y: y + 34, out: [300, y - 6] }, { x: 640, y: y + 26, in: [470, y + 48], out: [830, y + 2] }, { x: 1000, y: y + 34, in: [930, y + 10] }, { x: 1000, y: 1000 }], color, { gradient: grad(mix(color, '#f2ead8', .16), mix(color, '#16242c', .26), 95) });
  d.path('ground-strata', name + ' strata', [{ x: 0, y: 1000 }, { x: 0, y: y + 118, out: [340, y + 96] }, { x: 700, y: y + 112, in: [520, y + 132], out: [870, y + 96] }, { x: 1000, y: y + 120, in: [940, y + 104] }, { x: 1000, y: 1000 }], mix(color, '#16242c', .34), { appearance: { opacity: .55 } });
}
