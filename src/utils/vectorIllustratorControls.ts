import type { VectorNode } from './vectorForge';
import { vectorBoolean, type VectorPoint } from './vectorBoolean';

/**
 * Illustrator-grade control layer for Vector Forge (2026-12-22).
 *
 * Shape building is the foundation: paths are constructed from placed
 * anchor points with controlled bezier handles, combined with Pathfinder /
 * Shape Builder operations, aligned/distributed/snapped, transformed about
 * an anchor, stroked with width profiles, corner-rounded, and coloured
 * through swatch harmony + grading controls. Builders construct shapes
 * through these controls instead of joining random shapes.
 * Flat 2D only; deterministic; no external model.
 */

export type Pt = [number, number];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* ---------------- Anchor point model ---------------- */

export type AnchorKind = 'corner' | 'smooth' | 'symmetric';
export interface Handle { length: number; angleDeg: number }
export interface Anchor {
  x: number; y: number; kind: AnchorKind;
  inHandle?: Handle; outHandle?: Handle;
}
const handlePt = (a: Anchor, h?: Handle): Pt | undefined => h
  ? [a.x + h.length * Math.cos(h.angleDeg * Math.PI / 180),
     a.y + h.length * Math.sin(h.angleDeg * Math.PI / 180)]
  : undefined;
const toHandle = (a: { x: number; y: number }, p: Pt): Handle => ({
  length: dist([a.x, a.y], p),
  angleDeg: Math.atan2(p[1] - a.y, p[0] - a.x) * 180 / Math.PI,
});

export function makeAnchor(x: number, y: number, kind: AnchorKind = 'corner',
  inPt?: Pt, outPt?: Pt): Anchor {
  const a: Anchor = { x, y, kind };
  if (inPt) a.inHandle = toHandle(a, inPt);
  if (outPt) a.outHandle = toHandle(a, outPt);
  return enforceKind(a);
}
/** Smooth: handles collinear (angle mirrored, lengths free).
 *  Symmetric: collinear and equal length. Corner: independent. */
export function enforceKind(a: Anchor): Anchor {
  const out = { ...a };
  if (out.kind !== 'corner' && out.inHandle && out.outHandle) {
    out.inHandle = { ...out.inHandle, angleDeg: out.outHandle.angleDeg + 180 };
    if (out.kind === 'symmetric') {
      const len = (out.inHandle.length + out.outHandle.length) / 2;
      out.inHandle.length = len; out.outHandle = { ...out.outHandle, length: len };
    }
  }
  return out;
}
export function setHandle(a: Anchor, side: 'in' | 'out', handle: Handle): Anchor {
  const next: Anchor = { ...a, [side === 'in' ? 'inHandle' : 'outHandle']: handle };
  return enforceKind(next);
}
export function breakHandles(a: Anchor): Anchor { return { ...a, kind: 'corner' }; }
export function convertAnchor(a: Anchor, kind: AnchorKind): Anchor {
  return enforceKind({ ...a, kind });
}
export function anchorsToNodes(anchors: Anchor[]): VectorNode[] {
  return anchors.map(a => ({
    x: a.x, y: a.y,
    ...(a.inHandle ? { in: handlePt(a, a.inHandle) } : {}),
    ...(a.outHandle ? { out: handlePt(a, a.outHandle) } : {}),
  }));
}
export function nodesToAnchors(nodes: VectorNode[]): Anchor[] {
  return nodes.map(n => {
    const a: Anchor = { x: n.x, y: n.y, kind: 'corner' };
    if (n.in) a.inHandle = toHandle(a, n.in);
    if (n.out) a.outHandle = toHandle(a, n.out);
    if (a.inHandle && a.outHandle) {
      const diff = Math.abs(((a.inHandle.angleDeg - a.outHandle.angleDeg - 180) % 360 + 360) % 360);
      if (diff < 2 || diff > 358) {
        a.kind = Math.abs(a.inHandle.length - a.outHandle.length) < 1 ? 'symmetric' : 'smooth';
      }
    }
    return a;
  });
}

/* ---------------- Pen / curvature construction ---------------- */

/** Pen tool: place anchors, drag handles with length/angle control. */
export class PenBuilder {
  private anchors: Anchor[] = [];
  moveTo(x: number, y: number): this { this.anchors.push(makeAnchor(x, y)); return this; }
  lineTo(x: number, y: number): this { this.anchors.push(makeAnchor(x, y)); return this; }
  /** Curve to (x,y); handles given as absolute control points. The anchor
   *  kind decides mirroring, exactly like Illustrator's pen. */
  curveTo(x: number, y: number, inPt: Pt, kind: AnchorKind = 'smooth', outPt?: Pt): this {
    const prev = this.anchors[this.anchors.length - 1];
    if (prev && !prev.outHandle) {
      // Outgoing handle of previous anchor defaults to 1/3 of the segment
      // toward the incoming control point (curve-quality rule).
      const seg = dist([prev.x, prev.y], [x, y]);
      const dir = Math.atan2(inPt[1] - prev.y, inPt[0] - prev.x) * 180 / Math.PI;
      prev.outHandle = { length: seg / 3, angleDeg: dir };
      Object.assign(prev, enforceKind(prev));
    }
    this.anchors.push(makeAnchor(x, y, kind, inPt, outPt));
    return this;
  }
  close(): VectorNode[] { return anchorsToNodes(this.anchors); }
  get placed(): Anchor[] { return this.anchors; }
}

export interface PathQuality { score: number; issues: string[]; anchorCount: number }
/** Curve-quality rules: minimal anchors, handles near 1/3 of segment,
 *  no kinks at smooth anchors, no zero-length handles. */
export function auditPathQuality(nodes: VectorNode[], closed = true): PathQuality {
  const issues: string[] = [];
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[i], b = nodes[(i + 1) % n];
    if (!closed && i === n - 1) break;
    const seg = dist([a.x, a.y], [b.x, b.y]);
    if (seg < 4) issues.push(`anchor ${i}: segment too short (${seg.toFixed(1)}) — redundant anchor`);
    if (a.out) {
      const ratio = dist([a.x, a.y], a.out) / (seg || 1);
      if (ratio > 0.62) issues.push(`anchor ${i}: out handle ${(ratio * 100).toFixed(0)}% of segment (rule ~33%)`);
      if (ratio < 0.04) issues.push(`anchor ${i}: out handle near zero — kink risk`);
    }
    if (a.in && a.out) {
      const angIn = Math.atan2(a.in[1] - a.y, a.in[0] - a.x);
      const angOut = Math.atan2(a.out[1] - a.y, a.out[0] - a.x);
      let diff = Math.abs(angIn - angOut) * 180 / Math.PI;
      diff = Math.min(diff, 360 - diff);
      if (diff < 150) issues.push(`anchor ${i}: handle angle break ${(180 - diff).toFixed(0)}° — kink`);
    }
  }
  const score = Math.max(0, 1 - issues.length * 0.12);
  return { score: Number(score.toFixed(3)), issues, anchorCount: n };
}
/** Smooth operation: refit tangent-continuous handles (Illustrator Smooth). */
export function smoothPath(nodes: VectorNode[], closed = true, amount = 1): VectorNode[] {
  const n = nodes.length;
  const at = (i: number) => closed ? nodes[((i % n) + n) % n] : nodes[Math.max(0, Math.min(n - 1, i))];
  return nodes.map((node, i) => {
    const p = at(i - 1), q = at(i + 1);
    const k = amount / 6;
    return {
      x: node.x, y: node.y,
      in: [node.x - (q.x - p.x) * k, node.y - (q.y - p.y) * k] as Pt,
      out: [node.x + (q.x - p.x) * k, node.y + (q.y - p.y) * k] as Pt,
    };
  });
}
/** Simplify: drop anchors whose removal moves the outline < tolerance,
 *  then refit handles. Minimal-anchor construction. */
export function simplifyPath(nodes: VectorNode[], tolerance = 6, closed = true): VectorNode[] {
  let pts: Pt[] = nodes.map(n => [n.x, n.y]);
  let changed = true;
  while (changed && pts.length > 4) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const next = pts[(i + 1) % pts.length];
      if (!closed && (i === 0 || i === pts.length - 1)) continue;
      const mid: Pt = [(prev[0] + next[0]) / 2, (prev[1] + next[1]) / 2];
      if (dist(pts[i], mid) < tolerance) { pts.splice(i, 1); changed = true; break; }
    }
  }
  return smoothPath(pts.map(([x, y]) => ({ x, y })), closed, 0.9);
}

/* ---------------- Pathfinder / Shape Builder ---------------- */

/** Flatten bezier outline to polygon points (adaptive subdivision). */
export function flattenNodes(nodes: VectorNode[], closed = true, steps = 14): VectorPoint[] {
  const pts: VectorPoint[] = [];
  const n = nodes.length;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i], b = nodes[(i + 1) % n];
    const p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
    const p1: Pt = a.out ?? p0, p2: Pt = b.in ?? p3;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, u = 1 - t;
      pts.push({
        x: u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
        y: u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
      });
    }
  }
  // Decimate to the boolean engine's vertex budget, keeping shape.
  const max = 60;
  if (pts.length <= max) return pts;
  const out: VectorPoint[] = [];
  const stride = pts.length / max;
  for (let i = 0; i < max; i++) out.push(pts[Math.floor(i * stride)]);
  return out;
}
const polyToNodes = (poly: readonly VectorPoint[]): VectorNode[] =>
  simplifyPath(poly.map(p => ({ x: p.x, y: p.y })), 3.5, true);

/** Stitch boolean cell decomposition into true silhouette loops: directed
 *  internal edges cancel in opposite pairs; boundary edges are traced with
 *  angle choice at junctions, as in Illustrator Pathfinder outline. */
export function stitchCells(cells: readonly (readonly VectorPoint[])[]): VectorPoint[][] {
  const key = (p: VectorPoint) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;
  const directed = new Map<string, [VectorPoint, VectorPoint]>();
  for (const cell of cells) {
    for (let i = 0; i < cell.length; i++) {
      const a = cell[i], b = cell[(i + 1) % cell.length];
      const fwd = `${key(a)}>${key(b)}`, rev = `${key(b)}>${key(a)}`;
      if (directed.has(rev)) directed.delete(rev);
      else directed.set(fwd, [a, b]);
    }
  }
  const outgoing = new Map<string, [VectorPoint, VectorPoint][]>();
  for (const [a, b] of directed.values()) {
    if (!outgoing.has(key(a))) outgoing.set(key(a), []);
    outgoing.get(key(a))!.push([a, b]);
  }
  const used = new Set<string>();
  const loops: VectorPoint[][] = [];
  for (const [startA, startB] of directed.values()) {
    const startKey = `${key(startA)}>${key(startB)}`;
    if (used.has(startKey)) continue;
    const loop: VectorPoint[] = [startA];
    let prev = startA, cur = startB;
    used.add(startKey);
    let guard = 0;
    while (key(cur) !== key(startA) && guard++ < 4000) {
      loop.push(cur);
      const candidates = (outgoing.get(key(cur)) ?? [])
        .filter(([a, b]) => !used.has(`${key(a)}>${key(b)}`));
      if (!candidates.length) break;
      // Choose the edge that turns most sharply clockwise from the reverse
      // of the incoming direction — keeps the boundary on one side.
      const inAng = Math.atan2(cur.y - prev.y, cur.x - prev.x);
      let best = candidates[0], bestScore = Infinity;
      for (const [, b] of candidates) {
        const outAng = Math.atan2(b.y - cur.y, b.x - cur.x);
        let turn = (inAng + Math.PI - outAng) % (Math.PI * 2);
        if (turn < 0) turn += Math.PI * 2;
        if (turn < bestScore) { bestScore = turn; best = [cur, b]; }
      }
      used.add(`${key(best[0])}>${key(best[1])}`);
      prev = cur; cur = best[1];
    }
    if (loop.length >= 3 && key(cur) === key(startA)) loops.push(loop);
  }
  const loopArea = (loop: VectorPoint[]) => {
    let a = 0;
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i], q = loop[(i + 1) % loop.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a / 2);
  };
  const largest = Math.max(0, ...loops.map(loopArea));
  return loops.filter(loop => loopArea(loop) >= largest * 0.01);
}


/* Greiner–Hormann polygon clipping: true silhouette outlines for
 * union / intersect / subtract of simple polygons. */
interface GHVertex { x: number; y: number; next: GHVertex; prev: GHVertex;
  intersect: boolean; entry: boolean; neighbor?: GHVertex; visited: boolean; alpha: number }
function ghPolygon(pts: VectorPoint[]): GHVertex[] {
  const vs = pts.map(p => ({ x: p.x, y: p.y, intersect: false, entry: false, visited: false, alpha: 0 } as GHVertex));
  vs.forEach((v, i) => { v.next = vs[(i + 1) % vs.length]; v.prev = vs[(i - 1 + vs.length) % vs.length]; });
  return vs;
}
function pointInPolygon(p: VectorPoint, poly: VectorPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) &&
      p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function clipPolygons(
  op: 'union' | 'intersect' | 'subtract', subject: VectorPoint[], clip: VectorPoint[],
): VectorPoint[][] {
  const ensureCCW = (pts: VectorPoint[]) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    return a < 0 ? [...pts].reverse() : pts;
  };
  const S = ensureCCW(subject), C = ensureCCW(clip);
  const sVerts = ghPolygon(S), cVerts = ghPolygon(C);
  const insertAfter = (v: GHVertex, nv: GHVertex) => {
    let cur = v;
    while (cur.next.intersect && cur.next.alpha < nv.alpha) cur = cur.next;
    nv.next = cur.next; nv.prev = cur;
    cur.next.prev = nv; cur.next = nv;
  };
  let intersections = 0;
  for (const sv of [...sVerts]) {
    const b = sv.next;
    for (const cv of [...cVerts]) {
      const d = cv.next;
      const r = { x: b.x - sv.x, y: b.y - sv.y }, s = { x: d.x - cv.x, y: d.y - cv.y };
      const denom = r.x * s.y - r.y * s.x;
      if (Math.abs(denom) < 1e-12) continue;
      const t = ((cv.x - sv.x) * s.y - (cv.y - sv.y) * s.x) / denom;
      const u = ((cv.x - sv.x) * r.y - (cv.y - sv.y) * r.x) / denom;
      if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) continue;
      const p = { x: sv.x + t * r.x, y: sv.y + t * r.y };
      const nvS = { ...p, intersect: true, entry: false, visited: false, alpha: t } as GHVertex;
      const nvC = { ...p, intersect: true, entry: false, visited: false, alpha: u } as GHVertex;
      nvS.neighbor = nvC; nvC.neighbor = nvS;
      insertAfter(sv, nvS); insertAfter(cv, nvC);
      intersections++;
    }
  }
  if (!intersections) {
    const sIn = pointInPolygon(S[0], C), cIn = pointInPolygon(C[0], S);
    if (op === 'union') return sIn ? [C] : cIn ? [S] : [S, C];
    if (op === 'intersect') return sIn ? [S] : cIn ? [C] : [];
    return sIn ? [] : [S];
  }
  const collect = (start: GHVertex) => {
    const out: GHVertex[] = []; let v = start;
    do { out.push(v); v = v.next; } while (v !== start);
    return out;
  };
  const allS = collect(sVerts[0]), allC = collect(cVerts[0]);
  let inside = pointInPolygon(S[0], C);
  for (const v of allS) if (v.intersect) { v.entry = !inside; inside = !inside; }
  inside = pointInPolygon(C[0], S);
  for (const v of allC) if (v.intersect) { v.entry = !inside; inside = !inside; }
  const wantEntry = op === 'intersect';
  const results: VectorPoint[][] = [];
  for (const start of allS.filter(v => v.intersect && v.entry === wantEntry)) {
    if (start.visited) continue;
    const loop: VectorPoint[] = [];
    let v: GHVertex = start;
    let onSubject = true;
    let guard = 0;
    do {
      v.visited = true;
      if (v.neighbor) v.neighbor.visited = true;
      loop.push({ x: v.x, y: v.y });
      const forward = onSubject || op !== 'subtract';
      let cur = forward ? v.next : v.prev;
      while (!cur.intersect && guard++ < 4000) {
        loop.push({ x: cur.x, y: cur.y });
        cur = forward ? cur.next : cur.prev;
      }
      v = cur.neighbor ?? cur;
      onSubject = !onSubject;
    } while (v !== start && guard++ < 4000);
    if (loop.length >= 3) results.push(loop);
  }
  return results;
}

export type PathfinderOp = 'union' | 'subtract' | 'intersect' | 'divide' | 'merge';
/** Pathfinder: combine designed shapes. Returns resulting contours as
 *  smooth anchor paths. Divide returns [a-b, b-a, intersect] pieces. */
export function pathfinder(op: PathfinderOp, a: VectorNode[], b: VectorNode[]): VectorNode[][] {
  const pa = flattenNodes(a, true, 9), pb = flattenNodes(b, true, 9);
  if (op === 'divide') {
    return [
      ...clipPolygons('subtract', pa, pb),
      ...clipPolygons('subtract', pb, pa),
      ...clipPolygons('intersect', pa, pb),
    ].map(polyToNodes);
  }
  const result = clipPolygons(op === 'merge' ? 'union' : op, pa, pb);
  return result.map(poly => op === 'merge'
    ? simplifyPath(poly.map(p => ({ x: p.x, y: p.y })), 7, true)
    : polyToNodes(poly));
}
/** Shape Builder: merge many designed shapes into one silhouette. */
export function shapeBuilderMerge(shapes: VectorNode[][]): VectorNode[][] {
  if (!shapes.length) return [];
  let acc: VectorNode[][] = [shapes[0]];
  for (const shape of shapes.slice(1)) {
    const next: VectorNode[][] = [];
    let remaining = shape;
    for (const contour of acc) {
      const merged = pathfinder('union', contour, remaining);
      if (merged.length === 1) { next.push(merged[0]); remaining = []; }
      else next.push(contour);
    }
    if (remaining.length) next.push(remaining);
    acc = next;
  }
  return acc;
}
/** Ellipse as 4 symmetric anchors with kappa handles (Illustrator ellipse). */
export function ellipseNodes(cx: number, cy: number, rx: number, ry: number): VectorNode[] {
  const k = 0.5522847498;
  return [
    { x: cx + rx, y: cy, in: [cx + rx, cy - k * ry], out: [cx + rx, cy + k * ry] },
    { x: cx, y: cy + ry, in: [cx + k * rx, cy + ry], out: [cx - k * rx, cy + ry] },
    { x: cx - rx, y: cy, in: [cx - rx, cy + k * ry], out: [cx - rx, cy - k * ry] },
    { x: cx, y: cy - ry, in: [cx - k * rx, cy - ry], out: [cx + k * rx, cy - ry] },
  ];
}
export function roundedRectNodes(x: number, y: number, w: number, h: number, r: number): VectorNode[] {
  const k = 0.5522847498 * r;
  return [
    { x: x + r, y, in: [x + r - k, y], out: [x + w - r, y] },
    { x: x + w, y: y + r, in: [x + w, y + r - k], out: [x + w, y + h - r] },
    { x: x + w - r, y: y + h, in: [x + w - r + k, y + h], out: [x + r, y + h] },
    { x, y: y + h - r, in: [x, y + h - r + k], out: [x, y + r] },
  ];
}

/* ---------------- Align / distribute / snap / transform ---------------- */

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export function boundsOf(nodes: VectorNode[]): Bounds {
  const pts = flattenNodes(nodes, true, 8);
  return {
    minX: Math.min(...pts.map(p => p.x)), maxX: Math.max(...pts.map(p => p.x)),
    minY: Math.min(...pts.map(p => p.y)), maxY: Math.max(...pts.map(p => p.y)),
  };
}
export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export function translateNodes(nodes: VectorNode[], dx: number, dy: number): VectorNode[] {
  const mv = (p?: Pt): Pt | undefined => p ? [p[0] + dx, p[1] + dy] : undefined;
  return nodes.map(n => ({ x: n.x + dx, y: n.y + dy, ...(n.in ? { in: mv(n.in) } : {}), ...(n.out ? { out: mv(n.out) } : {}) }));
}
export function alignShapes(shapes: VectorNode[][], mode: AlignMode): VectorNode[][] {
  const bs = shapes.map(boundsOf);
  const target = {
    left: Math.min(...bs.map(b => b.minX)), right: Math.max(...bs.map(b => b.maxX)),
    center: (Math.min(...bs.map(b => b.minX)) + Math.max(...bs.map(b => b.maxX))) / 2,
    top: Math.min(...bs.map(b => b.minY)), bottom: Math.max(...bs.map(b => b.maxY)),
    middle: (Math.min(...bs.map(b => b.minY)) + Math.max(...bs.map(b => b.maxY))) / 2,
  }[mode];
  return shapes.map((shape, i) => {
    const b = bs[i];
    const dx = mode === 'left' ? target - b.minX : mode === 'right' ? target - b.maxX
      : mode === 'center' ? target - (b.minX + b.maxX) / 2 : 0;
    const dy = mode === 'top' ? target - b.minY : mode === 'bottom' ? target - b.maxY
      : mode === 'middle' ? target - (b.minY + b.maxY) / 2 : 0;
    return translateNodes(shape, dx, dy);
  });
}
export function distributeShapes(shapes: VectorNode[][], axis: 'horizontal' | 'vertical'): VectorNode[][] {
  if (shapes.length < 3) return shapes;
  const bs = shapes.map(boundsOf);
  const centre = (b: Bounds) => axis === 'horizontal' ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2;
  const order = shapes.map((_, i) => i).sort((a, b) => centre(bs[a]) - centre(bs[b]));
  const first = centre(bs[order[0]]), last = centre(bs[order[order.length - 1]]);
  const step = (last - first) / (order.length - 1);
  const out = [...shapes];
  order.forEach((idx, rank) => {
    const delta = first + step * rank - centre(bs[idx]);
    out[idx] = translateNodes(shapes[idx], axis === 'horizontal' ? delta : 0, axis === 'vertical' ? delta : 0);
  });
  return out;
}
export function snapPoint(p: Pt, guides: { x?: number[]; y?: number[]; grid?: number }, threshold = 8): Pt {
  const snapAxis = (v: number, lines?: number[]) => {
    let best = v, bestD = threshold;
    for (const line of lines ?? []) if (Math.abs(line - v) < bestD) { best = line; bestD = Math.abs(line - v); }
    if (guides.grid) {
      const g = Math.round(v / guides.grid) * guides.grid;
      if (Math.abs(g - v) < bestD) best = g;
    }
    return best;
  };
  return [snapAxis(p[0], guides.x), snapAxis(p[1], guides.y)];
}
export interface TransformSpec { scaleX?: number; scaleY?: number; rotateDeg?: number; reflect?: 'x' | 'y'; anchor: Pt }
export function transformNodes(nodes: VectorNode[], spec: TransformSpec): VectorNode[] {
  const [ax, ay] = spec.anchor;
  const sx = (spec.scaleX ?? 1) * (spec.reflect === 'x' ? -1 : 1);
  const sy = (spec.scaleY ?? 1) * (spec.reflect === 'y' ? -1 : 1);
  const rad = (spec.rotateDeg ?? 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const map = (p: Pt): Pt => {
    const dx = (p[0] - ax) * sx, dy = (p[1] - ay) * sy;
    return [ax + dx * cos - dy * sin, ay + dx * sin + dy * cos];
  };
  return nodes.map(n => {
    const [x, y] = map([n.x, n.y]);
    return { x, y, ...(n.in ? { in: map(n.in) } : {}), ...(n.out ? { out: map(n.out) } : {}) };
  });
}

/* ---------------- Stroke width profile / corner rounding ---------------- */

/** Width-profile stroke: outline of a centreline with per-station widths
 *  (Illustrator variable-width stroke), smooth caps. */
export function widthProfileOutline(centreline: Pt[], widths: number[]): VectorNode[] {
  const n = centreline.length;
  const left: Pt[] = [], right: Pt[] = [];
  centreline.forEach(([x, y], i) => {
    const [nx, ny] = centreline[Math.min(i + 1, n - 1)];
    const [qx, qy] = centreline[Math.max(i - 1, 0)];
    const dx = nx - qx, dy = ny - qy, len = Math.hypot(dx, dy) || 1;
    const hw = (widths[Math.min(i, widths.length - 1)] ?? widths[widths.length - 1]) / 2;
    left.push([x - dy / len * hw, y + dx / len * hw]);
    right.unshift([x + dy / len * hw, y - dx / len * hw]);
  });
  const cap = (from: Pt, to: Pt, hw: number): Pt => {
    const dx = from[0] - to[0], dy = from[1] - to[1], len = Math.hypot(dx, dy) || 1;
    return [from[0] + dx / len * hw * 0.72, from[1] + dy / len * hw * 0.72];
  };
  const pts = [cap(centreline[0], centreline[1], widths[0] / 2), ...left,
    cap(centreline[n - 1], centreline[n - 2], widths[widths.length - 1] / 2), ...right];
  return smoothPath(pts.map(([x, y]) => ({ x, y })), true, 0.85);
}
/** Corner rounding control: round every corner anchor by radius. */
export function roundCorners(nodes: VectorNode[], radius: number): VectorNode[] {
  const n = nodes.length;
  const out: VectorNode[] = [];
  for (let i = 0; i < n; i++) {
    const prev = nodes[(i - 1 + n) % n], cur = nodes[i], next = nodes[(i + 1) % n];
    const toPrev = dist([cur.x, cur.y], [prev.x, prev.y]) || 1;
    const toNext = dist([cur.x, cur.y], [next.x, next.y]) || 1;
    const r = Math.min(radius, toPrev / 2, toNext / 2);
    const p1: Pt = [cur.x + (prev.x - cur.x) / toPrev * r, cur.y + (prev.y - cur.y) / toPrev * r];
    const p2: Pt = [cur.x + (next.x - cur.x) / toNext * r, cur.y + (next.y - cur.y) / toNext * r];
    const k = 0.5522847498;
    out.push({ x: p1[0], y: p1[1], out: [p1[0] + (cur.x - p1[0]) * k, p1[1] + (cur.y - p1[1]) * k] });
    out.push({ x: p2[0], y: p2[1], in: [p2[0] + (cur.x - p2[0]) * k, p2[1] + (cur.y - p2[1]) * k] });
  }
  return out;
}

/* ---------------- Colour controls ---------------- */

const hexToHsl = (hex: string): [number, number, number] => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
const hslToHex = (h: number, s: number, l: number): string => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
};
export type HarmonyRule = 'analogous' | 'complementary' | 'triadic' | 'split-complementary' | 'monochromatic';
/** Swatch harmony from one base colour (Illustrator colour guide). */
export function swatchHarmony(base: string, rule: HarmonyRule): string[] {
  const [h, s, l] = hexToHsl(base);
  const at = (dh: number, ds = 0, dl = 0) =>
    hslToHex(((h + dh) % 360 + 360) % 360, Math.max(0, Math.min(1, s + ds)), Math.max(0.06, Math.min(0.94, l + dl)));
  switch (rule) {
    case 'analogous': return [at(-40), at(-20), base, at(20), at(40)];
    case 'complementary': return [at(0, 0, -0.18), base, at(0, -0.15, 0.2), at(180), at(180, -0.1, -0.15)];
    case 'triadic': return [base, at(120), at(240), at(120, -0.15, 0.18), at(240, -0.15, -0.12)];
    case 'split-complementary': return [base, at(150), at(210), at(150, -0.12, 0.16), at(210, -0.12, -0.1)];
    case 'monochromatic': return [at(0, 0.05, -0.28), at(0, 0, -0.14), base, at(0, -0.12, 0.16), at(0, -0.25, 0.32)];
  }
}
export interface GradientStop { offset: number; color: string }
export interface GradientSpec { angleDeg: number; stops: GradientStop[] }
/** Gradient control with flat-safe stops: sorted, clamped, >=2 stops.
 *  Flat rendering uses the mid stop; the spec stays editable. */
export function makeGradient(stops: GradientStop[], angleDeg = 90): GradientSpec {
  const clean = stops
    .filter(s => /^#[\da-f]{6}$/i.test(s.color))
    .map(s => ({ offset: Math.max(0, Math.min(1, s.offset)), color: s.color.toLowerCase() }))
    .sort((a, b) => a.offset - b.offset);
  if (clean.length < 2) throw new Error('Gradient needs at least two colour stops.');
  return { angleDeg, stops: clean };
}
export const gradientMidColor = (g: GradientSpec): string =>
  g.stops[Math.floor(g.stops.length / 2)].color;
export interface GradeControls { temperature: number; saturation: number; value: number }
/** Colour grading controls applied coherently to a whole palette:
 *  temperature -1..1 (cool..warm), saturation/value multipliers. */
export function gradePalette(colors: string[], grade: GradeControls): string[] {
  return colors.map(hex => {
    const [h, s, l] = hexToHsl(hex);
    const warmShift = grade.temperature * 14 * (s > 0.08 ? 1 : 0.3);
    return hslToHex(((h + warmShift) % 360 + 360) % 360,
      Math.max(0, Math.min(1, s * grade.saturation)),
      Math.max(0.04, Math.min(0.96, l * grade.value)));
  });
}
export const tintShadeScale = (base: string, steps = 5): string[] =>
  swatchHarmony(base, 'monochromatic').slice(0, steps);

/* ---------------- Curvature tool / anchor editing ---------------- */

/** Curvature tool: click points, handles fitted automatically. */
export const curvaturePath = (points: Pt[], closed = true): VectorNode[] =>
  smoothPath(points.map(([x, y]) => ({ x, y })), closed, 1);
/** Add anchor point: split a segment at t (de Casteljau), shape unchanged. */
export function addAnchorPoint(nodes: VectorNode[], segment: number, t = 0.5): VectorNode[] {
  const n = nodes.length;
  const a = nodes[segment % n], b = nodes[(segment + 1) % n];
  const p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
  const p1: Pt = a.out ?? p0, p2: Pt = b.in ?? p3;
  const lerp = (p: Pt, q: Pt): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const q0 = lerp(p0, p1), q1 = lerp(p1, p2), q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1), r1 = lerp(q1, q2), mid = lerp(r0, r1);
  const out = nodes.map(node => ({ ...node }));
  out[segment % n] = { ...a, out: q0 };
  out.splice(segment % n + 1, 0, { x: mid[0], y: mid[1], in: r0, out: r1 });
  out[(segment + 2) % (n + 1)] = { ...b, in: q2 };
  return out;
}
export function deleteAnchorPoint(nodes: VectorNode[], index: number): VectorNode[] {
  if (nodes.length <= 3) return nodes;
  return smoothPath(nodes.filter((_, i) => i !== index), true, 0.9);
}
/** Average + join: move two anchors to their midpoint and merge. */
export function averageAnchors(a: Pt, b: Pt): Pt { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
/** Cut path at an anchor (scissors): closed outline becomes open chain. */
export function cutPathAt(nodes: VectorNode[], index: number): VectorNode[] {
  return [...nodes.slice(index), ...nodes.slice(0, index)];
}
export function reversePath(nodes: VectorNode[]): VectorNode[] {
  return [...nodes].reverse().map(n => ({
    x: n.x, y: n.y, ...(n.out ? { in: n.out } : {}), ...(n.in ? { out: n.in } : {}),
  }));
}
/** Offset path: expand/contract outline by distance (normal offset of
 *  flattened outline, then simplified smooth). */
export function offsetPath(nodes: VectorNode[], distance: number): VectorNode[] {
  const pts = flattenNodes(nodes, true, 10);
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  // Signed area decides outward normal direction.
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    area2 += p.x * q.y - q.x * p.y;
  }
  const sign = area2 >= 0 ? 1 : -1;
  const moved = pts.map((p, i) => {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const next = pts[(i + 1) % pts.length];
    const dx = next.x - prev.x, dy = next.y - prev.y, len = Math.hypot(dx, dy) || 1;
    let nx = sign * dy / len, ny = -sign * dx / len;
    if ((p.x - cx) * nx + (p.y - cy) * ny < 0) { nx = -nx; ny = -ny; }
    return { x: p.x + nx * distance, y: p.y + ny * distance };
  });
  return simplifyPath(moved, 4, true);
}

/* ---------------- Layers / groups / masks ---------------- */

export interface LayerShape { id: string; name: string; nodes: VectorNode[]; fill: string; opacity?: number; hidden?: boolean; locked?: boolean }
export interface LayerGroup { id: string; name: string; shapes: LayerShape[]; hidden?: boolean; locked?: boolean }
export const groupShapes = (id: string, name: string, shapes: LayerShape[]): LayerGroup =>
  ({ id, name, shapes });
export function ungroup(group: LayerGroup): LayerShape[] { return group.shapes; }
export function reorderLayers<T extends { id: string }>(layers: T[], id: string, toIndex: number): T[] {
  const from = layers.findIndex(l => l.id === id);
  if (from < 0) return layers;
  const out = [...layers];
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, toIndex)), 0, item);
  return out;
}
export const visibleShapes = (groups: LayerGroup[]): LayerShape[] =>
  groups.filter(g => !g.hidden).flatMap(g => g.shapes.filter(s => !s.hidden));
/** Clipping mask: artwork visible only inside the mask shape. */
export function clippingMask(artwork: VectorNode[], mask: VectorNode[]): VectorNode[][] {
  return pathfinder('intersect', artwork, mask);
}
/** Opacity mask: clip + per-shape opacity from mask luminance value. */
export function opacityMask(shape: LayerShape, mask: VectorNode[], maskLuminance: number): LayerShape[] {
  return clippingMask(shape.nodes, mask).map((nodes, i) => ({
    ...shape, id: `${shape.id}-masked-${i}`, nodes,
    opacity: Math.max(0, Math.min(1, maskLuminance)),
  }));
}

/* ---------------- Blend / repeat / pattern ---------------- */

const resample = (nodes: VectorNode[], count: number): Pt[] => {
  const pts = flattenNodes(nodes, true, 24);
  const out: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const p = pts[Math.floor(i / count * pts.length)];
    out.push([p.x, p.y]);
  }
  return out;
};
const mixHex = (a: string, b: string, t: number) =>
  '#' + [1, 3, 5].map(i => Math.round(
    parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t,
  ).toString(16).padStart(2, '0')).join('');
/** Blend tool: specified steps morphing shape + colour between two shapes. */
export function blendShapes(
  a: { nodes: VectorNode[]; fill: string }, b: { nodes: VectorNode[]; fill: string }, steps: number,
): { nodes: VectorNode[]; fill: string }[] {
  const count = 28;
  const pa = resample(a.nodes, count), pb = resample(b.nodes, count);
  return Array.from({ length: steps }, (_, s) => {
    const t = (s + 1) / (steps + 1);
    const pts = pa.map(([x, y], i) => [x + (pb[i][0] - x) * t, y + (pb[i][1] - y) * t] as Pt);
    return { nodes: smoothPath(pts.map(([x, y]) => ({ x, y })), true, 0.9), fill: mixHex(a.fill, b.fill, t) };
  });
}
/** Repeat: grid, radial and mirror repeats of a shape. */
export function repeatGrid(nodes: VectorNode[], cols: number, rows: number, dx: number, dy: number): VectorNode[][] {
  const out: VectorNode[][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (c || r) out.push(translateNodes(nodes, c * dx, r * dy));
  }
  return out;
}
export function repeatRadial(nodes: VectorNode[], count: number, centre: Pt): VectorNode[][] {
  return Array.from({ length: count - 1 }, (_, i) =>
    transformNodes(nodes, { rotateDeg: 360 / count * (i + 1), anchor: centre }));
}
export function repeatMirror(nodes: VectorNode[], axisX: number): VectorNode[] {
  return transformNodes(nodes, { reflect: 'x', anchor: [axisX, 0] });
}
/** Pattern tile: positions + transformed copies filling a tile area. */
export function patternTile(
  motif: VectorNode[], tile: { x: number; y: number; width: number; height: number },
  cols: number, rows: number, alternateFlip = true,
): VectorNode[][] {
  const out: VectorNode[][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const dx = tile.x + c * tile.width, dy = tile.y + r * tile.height;
    let copy = translateNodes(motif, dx, dy);
    if (alternateFlip && (r + c) % 2) {
      const b = boundsOf(copy);
      copy = transformNodes(copy, { reflect: 'x', anchor: [(b.minX + b.maxX) / 2, 0] });
    }
    out.push(copy);
  }
  return out;
}
