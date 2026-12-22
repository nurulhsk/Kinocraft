import type { VectorNode } from './vectorForge';
import type { AnchorKind, Pt } from './vectorIllustratorControls';

/**
 * Anchor / handle / pen / curvature studio (Vector Forge, module 1 of 6).
 *
 * Deepens vectorIllustratorControls (basic anchor model, PenBuilder,
 * audit/smooth/simplify) with Illustrator-grade direct-selection editing:
 * constrained anchor/handle dragging, numeric handle length/angle control,
 * convert-anchor-point drags, add/delete anchor with a measured
 * shape-preservation error, average + join endpoints with tolerance,
 * curvature tool with per-point tension, pen rubber-band preview and an
 * interactive pen session, smart snapping to anchors/paths/guides/grid,
 * handle reflection, and path-direction / anchor-ordering tools.
 *
 * Flat 2D only, deterministic, immutable: every operation returns new
 * nodes and never mutates its input. Screen coordinates (y down), so a
 * positive shoelace area reads clockwise on screen.
 */

export type HandleSide = 'in' | 'out';
export type MirrorMode = 'none' | 'angle' | 'length' | 'both';

const EPS = 1e-9;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const scale = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const lerpPt = (a: Pt, b: Pt, t: number): Pt =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const anchorPt = (n: VectorNode): Pt => [n.x, n.y];
const clone = (n: VectorNode): VectorNode => ({
  x: n.x, y: n.y,
  ...(n.in ? { in: [n.in[0], n.in[1]] as Pt } : {}),
  ...(n.out ? { out: [n.out[0], n.out[1]] as Pt } : {}),
});
const cloneAll = (nodes: VectorNode[]): VectorNode[] => nodes.map(clone);
const normAngle = (deg: number): number => {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return a;
};
const angleOf = (v: Pt): number => Math.atan2(v[1], v[0]) * 180 / Math.PI;
const polar = (length: number, angleDeg: number): Pt => [
  length * Math.cos(angleDeg * Math.PI / 180),
  length * Math.sin(angleDeg * Math.PI / 180),
];
function requireIndex(nodes: VectorNode[], index: number, what = 'anchor'): void {
  if (!Number.isInteger(index) || index < 0 || index >= nodes.length) {
    throw new RangeError(`${what} index ${index} out of range (0..${nodes.length - 1})`);
  }
}

/** Cubic control points of segment i (anchor i -> anchor i+1). */
function segmentCubic(nodes: VectorNode[], i: number, closed: boolean): [Pt, Pt, Pt, Pt] {
  const n = nodes.length;
  const a = nodes[((i % n) + n) % n];
  const b = nodes[closed ? (i + 1) % n : i + 1];
  const p0 = anchorPt(a), p3 = anchorPt(b);
  return [p0, a.out ?? p0, b.in ?? p3, p3];
}
const segmentCount = (nodes: VectorNode[], closed: boolean) =>
  Math.max(0, closed ? nodes.length : nodes.length - 1);

export function cubicPointAt(c: [Pt, Pt, Pt, Pt], t: number): Pt {
  const u = 1 - t;
  return [
    u ** 3 * c[0][0] + 3 * u * u * t * c[1][0] + 3 * u * t * t * c[2][0] + t ** 3 * c[3][0],
    u ** 3 * c[0][1] + 3 * u * u * t * c[1][1] + 3 * u * t * t * c[2][1] + t ** 3 * c[3][1],
  ];
}
function cubicDerivative(c: [Pt, Pt, Pt, Pt], t: number): Pt {
  const u = 1 - t;
  return [0, 1].map(axis =>
    3 * u * u * (c[1][axis] - c[0][axis]) +
    6 * u * t * (c[2][axis] - c[1][axis]) +
    3 * t * t * (c[3][axis] - c[2][axis])) as Pt;
}
function cubicSecondDerivative(c: [Pt, Pt, Pt, Pt], t: number): Pt {
  return [0, 1].map(axis =>
    6 * (1 - t) * (c[2][axis] - 2 * c[1][axis] + c[0][axis]) +
    6 * t * (c[3][axis] - 2 * c[2][axis] + c[1][axis])) as Pt;
}
/** Sampled polyline of a whole path (endpoints included once). */
export function samplePath(nodes: VectorNode[], closed = false, samplesPerSegment = 24): Pt[] {
  if (!nodes.length) return [];
  const pts: Pt[] = [];
  const segs = segmentCount(nodes, closed);
  for (let i = 0; i < segs; i++) {
    const c = segmentCubic(nodes, i, closed);
    for (let s = 0; s < samplesPerSegment; s++) pts.push(cubicPointAt(c, s / samplesPerSegment));
  }
  if (!closed) pts.push(anchorPt(nodes[nodes.length - 1]));
  else if (!pts.length) pts.push(anchorPt(nodes[0]));
  return pts;
}
function distanceToPolyline(p: Pt, line: Pt[], closed: boolean): number {
  let best = Infinity;
  const count = closed ? line.length : line.length - 1;
  for (let i = 0; i < count; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    const ab = sub(b, a);
    const len2 = ab[0] ** 2 + ab[1] ** 2;
    const t = len2 < EPS ? 0 : Math.max(0, Math.min(1,
      ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / len2));
    best = Math.min(best, dist(p, lerpPt(a, b, t)));
  }
  return best;
}

/* ---------------- Direct selection: hit test, marquee, move ---------------- */

export interface AnchorHit {
  index: number; part: 'anchor' | HandleSide; distance: number; point: Pt;
}
/** Nearest anchor/handle within radius (direct-selection click). Handles
 *  win ties over anchors only when strictly closer. */
export function hitTestAnchor(
  nodes: VectorNode[], point: Pt, radius = 8,
): AnchorHit | null {
  let best: AnchorHit | null = null;
  nodes.forEach((node, index) => {
    const candidates: [AnchorHit['part'], Pt][] = [['anchor', anchorPt(node)]];
    if (node.in) candidates.push(['in', node.in]);
    if (node.out) candidates.push(['out', node.out]);
    for (const [part, p] of candidates) {
      const d = dist(point, p);
      if (d <= radius && (!best || d < best.distance)) {
        best = { index, part, distance: d, point: [p[0], p[1]] };
      }
    }
  });
  return best;
}

export interface Rect { x: number; y: number; width: number; height: number }
/** Marquee direct selection: anchors inside the rect (optionally also
 *  anchors whose handle endpoint falls inside). */
export function selectAnchorsInRect(
  nodes: VectorNode[], rect: Rect, includeHandles = false,
): number[] {
  const x0 = Math.min(rect.x, rect.x + rect.width), x1 = Math.max(rect.x, rect.x + rect.width);
  const y0 = Math.min(rect.y, rect.y + rect.height), y1 = Math.max(rect.y, rect.y + rect.height);
  const inside = (p: Pt) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  const out: number[] = [];
  nodes.forEach((node, i) => {
    if (inside(anchorPt(node)) ||
      (includeHandles && ((node.in && inside(node.in)) || (node.out && inside(node.out))))) {
      out.push(i);
    }
  });
  return out;
}

export interface MoveConstraints {
  /** Lock movement to one axis (Shift-drag horizontal/vertical). */
  axis?: 'x' | 'y' | 'free';
  /** Project movement onto this direction (degrees, screen coords). */
  angleDeg?: number;
  /** Round the applied delta to this increment (keyboard nudge grid). */
  snapIncrement?: number;
  /** Keep every moved anchor inside these bounds. */
  bounds?: Rect;
}
function constrainDelta(
  nodes: VectorNode[], indices: number[], delta: Pt, c: MoveConstraints,
): Pt {
  let [dx, dy] = delta;
  if (c.angleDeg !== undefined) {
    const u = polar(1, c.angleDeg);
    const proj = dx * u[0] + dy * u[1];
    dx = proj * u[0]; dy = proj * u[1];
  } else if (c.axis === 'x') dy = 0;
  else if (c.axis === 'y') dx = 0;
  if (c.snapIncrement && c.snapIncrement > 0) {
    dx = Math.round(dx / c.snapIncrement) * c.snapIncrement;
    dy = Math.round(dy / c.snapIncrement) * c.snapIncrement;
  }
  if (c.bounds) {
    const b = c.bounds;
    for (const i of indices) {
      dx = Math.max(b.x - nodes[i].x, Math.min(b.x + b.width - nodes[i].x, dx));
      dy = Math.max(b.y - nodes[i].y, Math.min(b.y + b.height - nodes[i].y, dy));
    }
  }
  return [dx, dy];
}
/** Move selected anchors (handles travel with them) under constraints. */
export function moveAnchors(
  nodes: VectorNode[], indices: number[], delta: Pt, constraints: MoveConstraints = {},
): VectorNode[] {
  const unique = [...new Set(indices)];
  unique.forEach(i => requireIndex(nodes, i));
  const [dx, dy] = constrainDelta(nodes, unique, delta, constraints);
  const selected = new Set(unique);
  return nodes.map((node, i) => {
    if (!selected.has(i)) return clone(node);
    const moved: VectorNode = { x: node.x + dx, y: node.y + dy };
    if (node.in) moved.in = [node.in[0] + dx, node.in[1] + dy];
    if (node.out) moved.out = [node.out[0] + dx, node.out[1] + dy];
    return moved;
  });
}
export const moveAnchor = (
  nodes: VectorNode[], index: number, delta: Pt, constraints: MoveConstraints = {},
): VectorNode[] => moveAnchors(nodes, [index], delta, constraints);

/** Keyboard nudge of a direct selection by a fixed step. */
export function nudgeAnchors(
  nodes: VectorNode[], indices: number[],
  direction: 'left' | 'right' | 'up' | 'down', step = 1,
  constraints: MoveConstraints = {},
): VectorNode[] {
  const delta: Pt = direction === 'left' ? [-step, 0] : direction === 'right' ? [step, 0]
    : direction === 'up' ? [0, -step] : [0, step];
  return moveAnchors(nodes, indices, delta, constraints);
}

/** Snap a dragged point's direction from an origin to angle steps
 *  (Shift while pen-dragging: 45 degrees by default), keeping distance. */
export function constrainPointToAngle(origin: Pt, point: Pt, stepDeg = 45): Pt {
  const v = sub(point, origin);
  const len = Math.hypot(v[0], v[1]);
  if (len < EPS) return [point[0], point[1]];
  const snapped = Math.round(angleOf(v) / stepDeg) * stepDeg;
  return add(origin, polar(len, snapped));
}

/* ---------------- Handle metrics and numeric control ---------------- */

export interface HandleMetrics {
  side: HandleSide; point: Pt; dx: number; dy: number;
  length: number; angleDeg: number;
}
export function handleMetrics(node: VectorNode, side: HandleSide): HandleMetrics | null {
  const p = node[side];
  if (!p) return null;
  const v = sub(p, anchorPt(node));
  return {
    side, point: [p[0], p[1]], dx: v[0], dy: v[1],
    length: Math.hypot(v[0], v[1]), angleDeg: normAngle(angleOf(v)),
  };
}

export interface HandleEditOptions {
  /** How the opposite handle reacts: Illustrator smooth anchors mirror
   *  angle; symmetric mirror both; Alt-drag breaks (none). */
  mirror?: MirrorMode;
  angleSnapDeg?: number;
  lengthSnap?: number;
  minLength?: number;
  maxLength?: number;
}
function applyHandleVector(
  node: VectorNode, side: HandleSide, vector: Pt, opts: HandleEditOptions,
): VectorNode {
  const out = clone(node);
  let length = Math.hypot(vector[0], vector[1]);
  let angle = angleOf(vector);
  if (opts.angleSnapDeg) angle = Math.round(angle / opts.angleSnapDeg) * opts.angleSnapDeg;
  if (opts.lengthSnap) length = Math.round(length / opts.lengthSnap) * opts.lengthSnap;
  length = Math.max(opts.minLength ?? 0, Math.min(opts.maxLength ?? Infinity, length));
  const v = polar(length, angle);
  if (length < EPS) delete out[side];
  else out[side] = add(anchorPt(out), v);

  const mirror = opts.mirror ?? 'none';
  const other: HandleSide = side === 'in' ? 'out' : 'in';
  if (mirror !== 'none' && length >= EPS) {
    const existing = handleMetrics(node, other);
    if (mirror === 'both') {
      out[other] = sub(anchorPt(out), v);
    } else if (mirror === 'angle') {
      const otherLen = existing?.length ?? length;
      out[other] = add(anchorPt(out), polar(otherLen, angle + 180));
    } else if (mirror === 'length' && existing) {
      out[other] = add(anchorPt(out), polar(length, existing.angleDeg));
    }
  }
  return out;
}
/** Drag one handle endpoint to a point (direct selection), with optional
 *  mirroring of the opposite handle and angle/length snapping. Dragging
 *  onto the anchor retracts the handle. */
export function moveHandle(
  nodes: VectorNode[], index: number, side: HandleSide, toPoint: Pt,
  opts: HandleEditOptions = {},
): VectorNode[] {
  requireIndex(nodes, index);
  const out = cloneAll(nodes);
  out[index] = applyHandleVector(nodes[index], side, sub(toPoint, anchorPt(nodes[index])), opts);
  return out;
}
/** Numeric handle control (transform panel): set length and/or angle. */
export function setHandleNumeric(
  nodes: VectorNode[], index: number, side: HandleSide,
  spec: { length?: number; angleDeg?: number }, opts: HandleEditOptions = {},
): VectorNode[] {
  requireIndex(nodes, index);
  const current = handleMetrics(nodes[index], side);
  const length = spec.length ?? current?.length ?? 0;
  const angle = spec.angleDeg ?? current?.angleDeg ?? (side === 'out' ? 0 : 180);
  const out = cloneAll(nodes);
  out[index] = applyHandleVector(nodes[index], side, polar(length, angle), opts);
  return out;
}
/** Relative numeric edit: length += dLength, angle += dAngleDeg. */
export function adjustHandleNumeric(
  nodes: VectorNode[], index: number, side: HandleSide,
  delta: { dLength?: number; dAngleDeg?: number }, opts: HandleEditOptions = {},
): VectorNode[] {
  requireIndex(nodes, index);
  const current = handleMetrics(nodes[index], side);
  return setHandleNumeric(nodes, index, side, {
    length: Math.max(0, (current?.length ?? 0) + (delta.dLength ?? 0)),
    angleDeg: (current?.angleDeg ?? 0) + (delta.dAngleDeg ?? 0),
  }, opts);
}
export const scaleHandle = (
  nodes: VectorNode[], index: number, side: HandleSide, factor: number,
  opts: HandleEditOptions = {},
): VectorNode[] => {
  requireIndex(nodes, index);
  const current = handleMetrics(nodes[index], side);
  return setHandleNumeric(nodes, index, side,
    { length: (current?.length ?? 0) * factor }, opts);
};
export const rotateHandle = (
  nodes: VectorNode[], index: number, side: HandleSide, deltaDeg: number,
  opts: HandleEditOptions = {},
): VectorNode[] => adjustHandleNumeric(nodes, index, side, { dAngleDeg: deltaDeg }, opts);

/** Retract a handle into the anchor (segment becomes straight there). */
export function retractHandle(
  nodes: VectorNode[], index: number, side: HandleSide | 'both',
): VectorNode[] {
  requireIndex(nodes, index);
  const out = cloneAll(nodes);
  if (side === 'both' || side === 'in') delete out[index].in;
  if (side === 'both' || side === 'out') delete out[index].out;
  return out;
}
/** Make both handles collinear, preserving lengths; the reference side
 *  keeps its direction (smooth-point alignment). */
export function alignHandlesCollinear(
  nodes: VectorNode[], index: number, reference: HandleSide = 'out',
): VectorNode[] {
  requireIndex(nodes, index);
  const ref = handleMetrics(nodes[index], reference);
  const otherSide: HandleSide = reference === 'out' ? 'in' : 'out';
  const other = handleMetrics(nodes[index], otherSide);
  if (!ref || !other) return cloneAll(nodes);
  return setHandleNumeric(nodes, index, otherSide,
    { length: other.length, angleDeg: ref.angleDeg + 180 });
}
/** Symmetric point: collinear handles of equal (averaged) length. */
export function equalizeHandles(nodes: VectorNode[], index: number): VectorNode[] {
  requireIndex(nodes, index);
  const inM = handleMetrics(nodes[index], 'in');
  const outM = handleMetrics(nodes[index], 'out');
  if (!inM && !outM) return cloneAll(nodes);
  const length = ((inM?.length ?? outM!.length) + (outM?.length ?? inM!.length)) / 2;
  const angle = outM?.angleDeg ?? inM!.angleDeg + 180;
  let result = setHandleNumeric(nodes, index, 'out', { length, angleDeg: angle });
  result = setHandleNumeric(result, index, 'in', { length, angleDeg: angle + 180 });
  return result;
}
/** Classify an anchor from its handles (corner / smooth / symmetric). */
export function classifyAnchor(
  node: VectorNode, angleToleranceDeg = 2, lengthTolerance = 1,
): AnchorKind {
  const inM = handleMetrics(node, 'in');
  const outM = handleMetrics(node, 'out');
  if (!inM || !outM || inM.length < EPS || outM.length < EPS) return 'corner';
  const breakDeg = Math.abs(normAngle(inM.angleDeg - outM.angleDeg - 180));
  if (breakDeg > angleToleranceDeg) return 'corner';
  return Math.abs(inM.length - outM.length) <= lengthTolerance ? 'symmetric' : 'smooth';
}

/* ---------------- Convert anchor point tool ---------------- */

/** Convert-anchor drag: dragging out of a corner creates symmetric
 *  handles along the drag; dragging a smooth point re-aims both handles;
 *  a near-zero drag collapses to a corner (handles removed). */
export function convertAnchorWithDrag(
  nodes: VectorNode[], index: number, dragPoint: Pt,
  opts: { side?: HandleSide; minDrag?: number; angleSnapDeg?: number } = {},
): VectorNode[] {
  requireIndex(nodes, index);
  const side = opts.side ?? 'out';
  const vector = sub(dragPoint, anchorPt(nodes[index]));
  if (Math.hypot(vector[0], vector[1]) < (opts.minDrag ?? 2)) {
    return retractHandle(nodes, index, 'both');
  }
  return moveHandle(nodes, index, side, dragPoint,
    { mirror: 'both', angleSnapDeg: opts.angleSnapDeg });
}
/** Convert to corner: handles retracted, segments meet at a point. */
export const convertAnchorToCorner = (nodes: VectorNode[], index: number): VectorNode[] =>
  retractHandle(nodes, index, 'both');
/** Convert to smooth: handles fitted along the neighbour tangent,
 *  length = fraction of each neighbouring chord (Illustrator click on a
 *  corner with the convert tool). Symmetric averages the two lengths. */
export function convertAnchorToSmooth(
  nodes: VectorNode[], index: number,
  opts: { closed?: boolean; fraction?: number; symmetric?: boolean } = {},
): VectorNode[] {
  requireIndex(nodes, index);
  const n = nodes.length;
  const closed = opts.closed ?? false;
  const prev = closed ? nodes[(index - 1 + n) % n] : nodes[Math.max(0, index - 1)];
  const next = closed ? nodes[(index + 1) % n] : nodes[Math.min(n - 1, index + 1)];
  const tangent = sub(anchorPt(next), anchorPt(prev));
  const tLen = Math.hypot(tangent[0], tangent[1]);
  if (tLen < EPS) return cloneAll(nodes);
  const unit = scale(tangent, 1 / tLen);
  const fraction = opts.fraction ?? 1 / 3;
  let inLen = dist(anchorPt(nodes[index]), anchorPt(prev)) * fraction;
  let outLen = dist(anchorPt(nodes[index]), anchorPt(next)) * fraction;
  if (opts.symmetric) { const avg = (inLen + outLen) / 2; inLen = avg; outLen = avg; }
  const out = cloneAll(nodes);
  const at = anchorPt(nodes[index]);
  if (closed || index > 0) out[index].in = sub(at, scale(unit, inLen));
  if (closed || index < n - 1) out[index].out = add(at, scale(unit, outLen));
  return out;
}

/* ---------------- Add / delete anchor with error measure ---------------- */

/** Insert an anchor on a segment at t via de Casteljau subdivision:
 *  the curve is mathematically unchanged. */
export function addAnchorAt(
  nodes: VectorNode[], segment: number, t = 0.5, closed = false,
): VectorNode[] {
  const segs = segmentCount(nodes, closed);
  if (!Number.isInteger(segment) || segment < 0 || segment >= segs) {
    throw new RangeError(`segment ${segment} out of range (0..${segs - 1})`);
  }
  const tt = Math.max(0.001, Math.min(0.999, t));
  const [p0, p1, p2, p3] = segmentCubic(nodes, segment, closed);
  const q0 = lerpPt(p0, p1, tt), q1 = lerpPt(p1, p2, tt), q2 = lerpPt(p2, p3, tt);
  const r0 = lerpPt(q0, q1, tt), r1 = lerpPt(q1, q2, tt), mid = lerpPt(r0, r1, tt);
  const out = cloneAll(nodes);
  const aIdx = segment % nodes.length;
  const bIdx = closed ? (segment + 1) % nodes.length : segment + 1;
  out[aIdx] = { ...out[aIdx], out: q0 };
  out[bIdx] = { ...out[bIdx], in: q2 };
  out.splice(aIdx + 1, 0, { x: mid[0], y: mid[1], in: r0, out: r1 });
  return out;
}

export interface ClosestPoint {
  point: Pt; segment: number; t: number; distance: number;
}
/** Closest point on the actual curve (sampled, then locally refined). */
export function closestPointOnPath(
  nodes: VectorNode[], point: Pt, closed = false,
): ClosestPoint | null {
  const segs = segmentCount(nodes, closed);
  if (!segs) return null;
  let best: ClosestPoint | null = null;
  const samples = 32;
  for (let i = 0; i < segs; i++) {
    const c = segmentCubic(nodes, i, closed);
    let segBestT = 0, segBestD = Infinity;
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      const d = dist(point, cubicPointAt(c, t));
      if (d < segBestD) { segBestD = d; segBestT = t; }
    }
    // Golden-section refinement on the bracket around the best sample.
    let lo = Math.max(0, segBestT - 1 / samples);
    let hi = Math.min(1, segBestT + 1 / samples);
    const f = (t: number) => dist(point, cubicPointAt(c, t)) ** 2;
    const gr = (Math.sqrt(5) - 1) / 2;
    let x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo);
    for (let iter = 0; iter < 40; iter++) {
      if (f(x1) < f(x2)) { hi = x2; x2 = x1; x1 = hi - gr * (hi - lo); }
      else { lo = x1; x1 = x2; x2 = lo + gr * (hi - lo); }
    }
    const t = (lo + hi) / 2;
    const p = cubicPointAt(c, t);
    const d = dist(point, p);
    if (!best || d < best.distance) best = { point: p, segment: i, t, distance: d };
  }
  return best;
}
/** Add-anchor tool click: insert at the curve point nearest the click. */
export function addAnchorNearest(
  nodes: VectorNode[], click: Pt, closed = false,
): { nodes: VectorNode[]; insertedIndex: number; closest: ClosestPoint } {
  const closest = closestPointOnPath(nodes, click, closed);
  if (!closest) throw new RangeError('cannot add an anchor to a path with no segments');
  return {
    nodes: addAnchorAt(nodes, closest.segment, closest.t, closed),
    insertedIndex: closest.segment + 1,
    closest,
  };
}

export interface ShapeDeviation { max: number; mean: number; rms: number }
/** Symmetric deviation between two outlines: every sampled point of each
 *  measured against the other polyline (Hausdorff-style max + mean/rms). */
export function shapeDeviation(
  before: VectorNode[], after: VectorNode[],
  opts: { closed?: boolean; samplesPerSegment?: number } = {},
): ShapeDeviation {
  const closed = opts.closed ?? false;
  const samples = opts.samplesPerSegment ?? 24;
  const a = samplePath(before, closed, samples);
  const b = samplePath(after, closed, samples);
  if (a.length < 2 || b.length < 2) throw new RangeError('deviation needs two real paths');
  const distances = [
    ...a.map(p => distanceToPolyline(p, b, closed)),
    ...b.map(p => distanceToPolyline(p, a, closed)),
  ];
  const mean = distances.reduce((s, d) => s + d, 0) / distances.length;
  const rms = Math.sqrt(distances.reduce((s, d) => s + d * d, 0) / distances.length);
  return { max: Math.max(...distances), mean, rms };
}

/** Delete-anchor tool: removes the anchor and refits the merged segment
 *  (outer handle directions kept, lengths searched to minimise deviation),
 *  reporting the measured shape-preservation error. Unlike a plain
 *  delete, the outline stays as close to the original as one cubic can. */
export function deleteAnchorPreserving(
  nodes: VectorNode[], index: number, closed = false,
): { nodes: VectorNode[]; error: ShapeDeviation; removedIndex: number } {
  requireIndex(nodes, index);
  const n = nodes.length;
  if (closed && n <= 3) throw new RangeError('a closed path needs at least 3 anchors');
  if (!closed && n <= 2) throw new RangeError('an open path needs at least 2 anchors');
  const isEndpoint = !closed && (index === 0 || index === n - 1);
  if (isEndpoint) {
    const result = cloneAll(nodes).filter((_, i) => i !== index);
    return { nodes: result, error: shapeDeviation(nodes, result, { closed }), removedIndex: index };
  }
  const prevIdx = closed ? (index - 1 + n) % n : index - 1;
  const nextIdx = closed ? (index + 1) % n : index + 1;
  const prev = nodes[prevIdx], next = nodes[nextIdx], gone = nodes[index];
  const outBase = prev.out
    ? sub(prev.out, anchorPt(prev))
    : scale(sub(anchorPt(gone), anchorPt(prev)), 1 / 3);
  const inBase = next.in
    ? sub(next.in, anchorPt(next))
    : scale(sub(anchorPt(gone), anchorPt(next)), 1 / 3);

  const build = (kOut: number, kIn: number): VectorNode[] => {
    const result: VectorNode[] = [];
    nodes.forEach((node, i) => {
      if (i === index) return;
      const copy = clone(node);
      if (i === prevIdx) copy.out = add(anchorPt(prev), scale(outBase, kOut));
      if (i === nextIdx) copy.in = add(anchorPt(next), scale(inBase, kIn));
      result.push(copy);
    });
    return result;
  };
  let bestK: [number, number] = [1, 1];
  let bestError = Infinity;
  const evaluate = (kOut: number, kIn: number) => {
    const err = shapeDeviation(nodes, build(kOut, kIn), { closed, samplesPerSegment: 16 });
    return err.max + err.mean;
  };
  for (let kOut = 0.4; kOut <= 2.81; kOut += 0.2) {
    for (let kIn = 0.4; kIn <= 2.81; kIn += 0.2) {
      const score = evaluate(kOut, kIn);
      if (score < bestError) { bestError = score; bestK = [kOut, kIn]; }
    }
  }
  for (const step of [0.05, 0.01]) {
    for (const dOut of [-step, 0, step]) {
      for (const dIn of [-step, 0, step]) {
        const kOut = Math.max(0.05, bestK[0] + dOut);
        const kIn = Math.max(0.05, bestK[1] + dIn);
        const score = evaluate(kOut, kIn);
        if (score < bestError) { bestError = score; bestK = [kOut, kIn]; }
      }
    }
  }
  const result = build(bestK[0], bestK[1]);
  return { nodes: result, error: shapeDeviation(nodes, result, { closed }), removedIndex: index };
}

/* ---------------- Average / join endpoints ---------------- */

/** Object > Path > Average: move selected anchors to their shared
 *  average position (both axes, or one axis only). Handles travel. */
export function averageAnchorsInPath(
  nodes: VectorNode[], indices: number[], axis: 'both' | 'x' | 'y' = 'both',
): VectorNode[] {
  const unique = [...new Set(indices)];
  if (unique.length < 2) return cloneAll(nodes);
  unique.forEach(i => requireIndex(nodes, i));
  const avgX = unique.reduce((s, i) => s + nodes[i].x, 0) / unique.length;
  const avgY = unique.reduce((s, i) => s + nodes[i].y, 0) / unique.length;
  let result = cloneAll(nodes);
  for (const i of unique) {
    result = moveAnchor(result, i, [
      axis === 'y' ? 0 : avgX - nodes[i].x,
      axis === 'x' ? 0 : avgY - nodes[i].y,
    ]);
  }
  return result;
}

function reversed(nodes: VectorNode[]): VectorNode[] {
  return [...nodes].reverse().map(node => ({
    x: node.x, y: node.y,
    ...(node.out ? { in: [node.out[0], node.out[1]] as Pt } : {}),
    ...(node.in ? { out: [node.in[0], node.in[1]] as Pt } : {}),
  }));
}
export type JoinMode = 'average' | 'first' | 'second' | 'smooth';
export interface JoinResult {
  nodes: VectorNode[] | null;
  joined: boolean;
  /** True when the two endpoints merged into one anchor. */
  merged: boolean;
  distance: number;
  /** Which endpoints met, e.g. "a-end" + "b-start". */
  meeting: [string, string];
}
/** Object > Path > Join: connect the closest endpoints of two open paths.
 *  Within tolerance they merge into one anchor (averaged / first / second
 *  position, or smoothed handles); beyond tolerance the join is refused
 *  unless connectWithSegment draws a straight segment across the gap. */
export function joinEndpoints(
  a: VectorNode[], b: VectorNode[],
  opts: { tolerance?: number; mode?: JoinMode; connectWithSegment?: boolean } = {},
): JoinResult {
  if (a.length < 2 || b.length < 2) throw new RangeError('join needs two paths of 2+ anchors');
  const tolerance = opts.tolerance ?? 8;
  const ends: { path: 'a' | 'b'; end: 'start' | 'end'; point: Pt }[] = [
    { path: 'a', end: 'start', point: anchorPt(a[0]) },
    { path: 'a', end: 'end', point: anchorPt(a[a.length - 1]) },
    { path: 'b', end: 'start', point: anchorPt(b[0]) },
    { path: 'b', end: 'end', point: anchorPt(b[b.length - 1]) },
  ];
  let bestPair: [typeof ends[0], typeof ends[0]] | null = null;
  let bestDist = Infinity;
  for (const ea of ends.filter(e => e.path === 'a')) {
    for (const eb of ends.filter(e => e.path === 'b')) {
      const d = dist(ea.point, eb.point);
      if (d < bestDist) { bestDist = d; bestPair = [ea, eb]; }
    }
  }
  const [ea, eb] = bestPair!;
  const meeting: [string, string] = [`a-${ea.end}`, `b-${eb.end}`];
  // Orient: first path ends at the join, second path starts at the join.
  const first = ea.end === 'end' ? cloneAll(a) : reversed(a);
  const second = eb.end === 'start' ? cloneAll(b) : reversed(b);
  if (bestDist > tolerance) {
    if (!opts.connectWithSegment) {
      return { nodes: null, joined: false, merged: false, distance: bestDist, meeting };
    }
    return {
      nodes: [...first, ...second], joined: true, merged: false,
      distance: bestDist, meeting,
    };
  }
  const endNode = first[first.length - 1];
  const startNode = second[0];
  const mode = opts.mode ?? 'average';
  const pos: Pt = mode === 'first' ? anchorPt(endNode)
    : mode === 'second' ? anchorPt(startNode)
    : lerpPt(anchorPt(endNode), anchorPt(startNode), 0.5);
  const shift = (p: Pt | undefined, from: Pt): Pt | undefined =>
    p ? add(p, sub(pos, from)) : undefined;
  const mergedNode: VectorNode = { x: pos[0], y: pos[1] };
  const inH = shift(endNode.in, anchorPt(endNode));
  const outH = shift(startNode.out, anchorPt(startNode));
  if (inH) mergedNode.in = inH;
  if (outH) mergedNode.out = outH;
  let nodes = [...first.slice(0, -1), mergedNode, ...second.slice(1)];
  if (mode === 'smooth' && inH && outH) {
    nodes = alignHandlesCollinear(nodes, first.length - 1, 'out');
  }
  return { nodes, joined: true, merged: true, distance: bestDist, meeting };
}
/** Join a path's own endpoints: merge within tolerance into a closed
 *  outline, or close across the gap with a segment when asked. */
export function closePathEndpoints(
  nodes: VectorNode[],
  opts: { tolerance?: number; mode?: JoinMode; connectWithSegment?: boolean } = {},
): { nodes: VectorNode[]; closed: boolean; distance: number } {
  if (nodes.length < 3) throw new RangeError('closing needs at least 3 anchors');
  const first = nodes[0], last = nodes[nodes.length - 1];
  const distance = dist(anchorPt(first), anchorPt(last));
  const tolerance = opts.tolerance ?? 8;
  if (distance > tolerance) {
    return {
      nodes: cloneAll(nodes), closed: !!opts.connectWithSegment, distance,
    };
  }
  const mode = opts.mode ?? 'average';
  const pos: Pt = mode === 'first' ? anchorPt(last)
    : mode === 'second' ? anchorPt(first)
    : lerpPt(anchorPt(last), anchorPt(first), 0.5);
  const merged: VectorNode = { x: pos[0], y: pos[1] };
  if (last.in) merged.in = add(last.in, sub(pos, anchorPt(last)));
  if (first.out) merged.out = add(first.out, sub(pos, anchorPt(first)));
  let result = [merged, ...cloneAll(nodes.slice(1, -1))];
  if (mode === 'smooth' && merged.in && merged.out) {
    result = alignHandlesCollinear(result, 0, 'out');
  }
  return { nodes: result, closed: true, distance };
}

/* ---------------- Curvature tool with tension ---------------- */

/** Curvature tool: clicked points become anchors, handles auto-fitted
 *  (Cardinal spline). tension 0 = flowing Catmull-Rom curve, 1 = straight
 *  segments, negative = overshooting, loopier curve. Corner indices get
 *  no handles and straighten their neighbouring segments (double-click). */
export function curvaturePathWithTension(
  points: Pt[],
  opts: {
    closed?: boolean;
    tension?: number;
    tensions?: number[];
    cornerIndices?: number[];
  } = {},
): VectorNode[] {
  const n = points.length;
  if (n < 2) return points.map(([x, y]) => ({ x, y }));
  const closed = opts.closed ?? false;
  const corners = new Set(opts.cornerIndices ?? []);
  const at = (i: number): Pt => closed
    ? points[((i % n) + n) % n]
    : points[Math.max(0, Math.min(n - 1, i))];
  return points.map((point, i) => {
    const node: VectorNode = { x: point[0], y: point[1] };
    if (corners.has(i)) return node;
    const tension = Math.max(-1, Math.min(1, opts.tensions?.[i] ?? opts.tension ?? 0));
    const k = (1 - tension) / 6;
    if (k < EPS) return node;
    const tangent = scale(sub(at(i + 1), at(i - 1)), k);
    const prevIsCorner = corners.has(closed ? (i - 1 + n) % n : i - 1);
    const nextIsCorner = corners.has(closed ? (i + 1) % n : i + 1);
    if ((closed || i > 0) && !prevIsCorner) node.in = sub(point, tangent);
    if ((closed || i < n - 1) && !nextIsCorner) node.out = add(point, tangent);
    return node;
  });
}

/* ---------------- Pen preview + interactive pen session ---------------- */

export interface PenPreview {
  /** Cubic control points of the rubber-band segment. */
  cubic: [Pt, Pt, Pt, Pt];
  sampled: Pt[];
  length: number;
  angleDeg: number;
  willClose: boolean;
  cursor: Pt;
}
/** Rubber-band preview of the next pen segment: from the last anchor
 *  (with its out handle) to the cursor. dragPoint is where the user is
 *  dragging the new anchor's handles, so the incoming handle mirrors it.
 *  constrainAngleDeg snaps the segment direction (Shift). */
export function penPreviewSegment(
  last: VectorNode, cursor: Pt,
  opts: {
    dragPoint?: Pt;
    constrainAngleDeg?: number;
    startPoint?: Pt;
    closeTolerance?: number;
    samples?: number;
  } = {},
): PenPreview {
  const p0 = anchorPt(last);
  const snapped = opts.constrainAngleDeg
    ? constrainPointToAngle(p0, cursor, opts.constrainAngleDeg)
    : cursor;
  const willClose = !!opts.startPoint &&
    dist(snapped, opts.startPoint) <= (opts.closeTolerance ?? 8);
  const p3 = willClose && opts.startPoint ? opts.startPoint : snapped;
  const p1 = last.out ?? p0;
  const p2 = opts.dragPoint ? sub(scale(p3, 2), opts.dragPoint) : p3;
  const cubic: [Pt, Pt, Pt, Pt] = [p0, [p1[0], p1[1]], p2, [p3[0], p3[1]]];
  const samples = opts.samples ?? 16;
  const sampled = Array.from({ length: samples + 1 },
    (_, s) => cubicPointAt(cubic, s / samples));
  let length = 0;
  for (let i = 1; i < sampled.length; i++) length += dist(sampled[i - 1], sampled[i]);
  return {
    cubic, sampled, length,
    angleDeg: normAngle(angleOf(sub(p3, p0))),
    willClose, cursor: [p3[0], p3[1]],
  };
}

/** Interactive pen: click places a corner, click-drag places a smooth
 *  point with symmetric handles, Alt-drag breaks the outgoing handle.
 *  preview() is the rubber band; close() finishes on the first anchor. */
export class AnchorPenSession {
  private anchors: VectorNode[] = [];
  private isClosed = false;

  get count(): number { return this.anchors.length; }
  get closed(): boolean { return this.isClosed; }
  get nodes(): VectorNode[] { return cloneAll(this.anchors); }
  get startPoint(): Pt | null {
    return this.anchors.length ? anchorPt(this.anchors[0]) : null;
  }

  click(
    point: Pt,
    opts: { dragTo?: Pt; breakOutTo?: Pt; constrainAngleDeg?: number } = {},
  ): this {
    if (this.isClosed) throw new Error('pen path already closed');
    let at = point;
    const prev = this.anchors[this.anchors.length - 1];
    if (prev && opts.constrainAngleDeg) {
      at = constrainPointToAngle(anchorPt(prev), point, opts.constrainAngleDeg);
    }
    const node: VectorNode = { x: at[0], y: at[1] };
    if (opts.dragTo) {
      const drag = sub(opts.dragTo, sub(point, at)); // keep drag offset if snapped
      node.out = drag;
      if (this.anchors.length) node.in = sub(scale(at, 2), drag);
    }
    if (opts.breakOutTo) node.out = opts.breakOutTo;
    this.anchors.push(node);
    return this;
  }
  preview(cursor: Pt, opts: { dragPoint?: Pt; constrainAngleDeg?: number; closeTolerance?: number } = {}): PenPreview | null {
    const last = this.anchors[this.anchors.length - 1];
    if (!last) return null;
    return penPreviewSegment(last, cursor, {
      ...opts,
      startPoint: this.anchors.length >= 2 ? this.startPoint! : undefined,
    });
  }
  undoLast(): VectorNode | null {
    return this.anchors.pop() ?? null;
  }
  /** Finish open (Enter / double-click away from start). */
  finish(): VectorNode[] {
    return cloneAll(this.anchors);
  }
  /** Close on the first anchor; the closing segment uses the last
   *  anchor's out handle and the first anchor's in handle if dragged. */
  close(opts: { dragTo?: Pt } = {}): VectorNode[] {
    if (this.anchors.length < 2) throw new Error('need at least 2 anchors to close');
    if (opts.dragTo && !this.anchors[0].in) {
      const first = this.anchors[0];
      first.in = sub(scale(anchorPt(first), 2), opts.dragTo);
    }
    this.isClosed = true;
    return cloneAll(this.anchors);
  }
}

/* ---------------- Smart snapping ---------------- */

export interface SnapTargets {
  guidesX?: number[];
  guidesY?: number[];
  grid?: number;
  /** Other paths whose anchors and curve the point can snap to. */
  paths?: { nodes: VectorNode[]; closed?: boolean }[];
  /** Extra loose anchor points. */
  points?: Pt[];
}
export interface SnapResult {
  point: Pt;
  kind: 'anchor' | 'path' | 'guide' | 'grid' | null;
  distance: number;
  /** Index into targets.paths / targets.points when relevant. */
  sourceIndex?: number;
  anchorIndex?: number;
}
/** Smart-guide snapping with Illustrator priority: anchors first, then
 *  the curve itself, then guides (both axes), then grid. */
export function snapAnchor(point: Pt, targets: SnapTargets, threshold = 8): SnapResult {
  // 1. Anchors / loose points.
  let bestAnchor: SnapResult | null = null;
  (targets.paths ?? []).forEach((path, sourceIndex) => {
    path.nodes.forEach((node, anchorIndex) => {
      const d = dist(point, anchorPt(node));
      if (d <= threshold && (!bestAnchor || d < bestAnchor.distance)) {
        bestAnchor = {
          point: anchorPt(node), kind: 'anchor', distance: d, sourceIndex, anchorIndex,
        };
      }
    });
  });
  (targets.points ?? []).forEach((p, sourceIndex) => {
    const d = dist(point, p);
    if (d <= threshold && (!bestAnchor || d < bestAnchor.distance)) {
      bestAnchor = { point: [p[0], p[1]], kind: 'anchor', distance: d, sourceIndex };
    }
  });
  if (bestAnchor) return bestAnchor;
  // 2. Curve.
  let bestPath: SnapResult | null = null;
  (targets.paths ?? []).forEach((path, sourceIndex) => {
    const closest = closestPointOnPath(path.nodes, point, path.closed ?? false);
    if (closest && closest.distance <= threshold &&
      (!bestPath || closest.distance < bestPath.distance)) {
      bestPath = {
        point: closest.point, kind: 'path', distance: closest.distance, sourceIndex,
      };
    }
  });
  if (bestPath) return bestPath;
  // 3. Guides, independently per axis.
  let [x, y] = point;
  let guideDist = Infinity;
  for (const gx of targets.guidesX ?? []) {
    if (Math.abs(gx - x) <= threshold && Math.abs(gx - x) < guideDist) {
      guideDist = Math.abs(gx - x); x = gx;
    }
  }
  for (const gy of targets.guidesY ?? []) {
    if (Math.abs(gy - y) <= threshold) { guideDist = Math.min(guideDist, Math.abs(gy - y)); y = gy; }
  }
  if (guideDist < Infinity) {
    return { point: [x, y], kind: 'guide', distance: dist(point, [x, y]) };
  }
  // 4. Grid.
  if (targets.grid && targets.grid > 0) {
    const gx = Math.round(point[0] / targets.grid) * targets.grid;
    const gy = Math.round(point[1] / targets.grid) * targets.grid;
    const d = dist(point, [gx, gy]);
    if (d <= threshold) return { point: [gx, gy], kind: 'grid', distance: d };
  }
  return { point: [point[0], point[1]], kind: null, distance: 0 };
}

/* ---------------- Reflect handles ---------------- */

/** Reflect handle endpoints across an axis through the anchor
 *  ('horizontal' flips vertically across the x-axis line, 'vertical'
 *  across the y-axis line, or any angle in degrees). Sides stay put. */
export function reflectHandles(
  nodes: VectorNode[], index: number,
  axis: 'horizontal' | 'vertical' | number,
  side: HandleSide | 'both' = 'both',
): VectorNode[] {
  requireIndex(nodes, index);
  const axisDeg = axis === 'horizontal' ? 0 : axis === 'vertical' ? 90 : axis;
  const u = polar(1, axisDeg);
  const reflect = (p: Pt): Pt => {
    const v = sub(p, anchorPt(nodes[index]));
    const proj = v[0] * u[0] + v[1] * u[1];
    return add(anchorPt(nodes[index]), sub(scale(u, 2 * proj), v));
  };
  const out = cloneAll(nodes);
  if ((side === 'both' || side === 'in') && out[index].in) out[index].in = reflect(out[index].in!);
  if ((side === 'both' || side === 'out') && out[index].out) out[index].out = reflect(out[index].out!);
  return out;
}
/** Swap in/out handle endpoints (reverse the tangent through the point). */
export function swapHandles(nodes: VectorNode[], index: number): VectorNode[] {
  requireIndex(nodes, index);
  const out = cloneAll(nodes);
  const { in: inH, out: outH } = out[index];
  if (outH) out[index].in = outH; else delete out[index].in;
  if (inH) out[index].out = inH; else delete out[index].out;
  return out;
}

/* ---------------- Path direction / anchor ordering ---------------- */

export interface PathDirection {
  signedArea: number;
  orientation: 'clockwise' | 'counterclockwise' | 'degenerate';
  anchorCount: number;
}
/** Direction of a closed outline (screen coords: positive area = the
 *  anchors run clockwise on screen). Compound-path holes need the
 *  opposite direction to their outer contour. */
export function pathDirection(nodes: VectorNode[]): PathDirection {
  const pts = samplePath(nodes, true, 16);
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    area2 += p[0] * q[1] - q[0] * p[1];
  }
  const signedArea = area2 / 2;
  return {
    signedArea,
    orientation: Math.abs(signedArea) < EPS ? 'degenerate'
      : signedArea > 0 ? 'clockwise' : 'counterclockwise',
    anchorCount: nodes.length,
  };
}
/** Force an outline direction, reversing anchor order (and swapping
 *  handles) only when it does not already run that way. */
export function setPathDirection(
  nodes: VectorNode[], desired: 'clockwise' | 'counterclockwise',
): VectorNode[] {
  const current = pathDirection(nodes).orientation;
  if (current === desired || current === 'degenerate') return cloneAll(nodes);
  return reversed(nodes);
}
/** Reverse anchor order, swapping in/out handles (path direction flip). */
export const reverseAnchorOrder = (nodes: VectorNode[]): VectorNode[] => reversed(nodes);

/** Make the anchor at startIndex the first anchor of a closed path
 *  (rotation of the anchor list; shape and direction unchanged). */
export function rotateAnchorOrder(nodes: VectorNode[], startIndex: number): VectorNode[] {
  requireIndex(nodes, startIndex);
  return cloneAll([...nodes.slice(startIndex), ...nodes.slice(0, startIndex)]);
}
/** Set as first anchor whichever anchor is nearest a point. */
export function setFirstAnchorNearest(nodes: VectorNode[], point: Pt): VectorNode[] {
  if (!nodes.length) return [];
  let best = 0, bestD = Infinity;
  nodes.forEach((node, i) => {
    const d = dist(point, anchorPt(node));
    if (d < bestD) { bestD = d; best = i; }
  });
  return rotateAnchorOrder(nodes, best);
}
/** Move one anchor to a new position in the ordering (layers-panel style
 *  reorder of the anchor list; geometry follows the anchors). */
export function moveAnchorInOrder(
  nodes: VectorNode[], fromIndex: number, toIndex: number,
): VectorNode[] {
  requireIndex(nodes, fromIndex);
  const out = cloneAll(nodes);
  const [item] = out.splice(fromIndex, 1);
  out.splice(Math.max(0, Math.min(out.length, toIndex)), 0, item);
  return out;
}
/** Apply an explicit anchor permutation; must list every index once. */
export function reorderAnchors(nodes: VectorNode[], order: number[]): VectorNode[] {
  const sorted = [...order].sort((x, y) => x - y);
  if (order.length !== nodes.length || sorted.some((v, i) => v !== i)) {
    throw new RangeError('order must be a permutation of all anchor indices');
  }
  return order.map(i => clone(nodes[i]));
}
/** Order anchors by angle around their centroid (star/polygon repair:
 *  turns a self-crossing anchor sequence into a simple outline). */
export function sortAnchorsAroundCentroid(
  nodes: VectorNode[], direction: 'clockwise' | 'counterclockwise' = 'clockwise',
): VectorNode[] {
  if (nodes.length < 3) return cloneAll(nodes);
  const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length;
  const cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
  const sign = direction === 'clockwise' ? 1 : -1;
  return cloneAll([...nodes].sort((a, b) =>
    sign * (Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))));
}

/* ---------------- Measurement: segments, angles, display model ---------------- */

export interface SegmentMetrics {
  length: number; chordLength: number;
  inHandleRatio: number; outHandleRatio: number;
  bounds: Rect;
}
/** True curve length (Simpson integration), chord, handle-to-chord
 *  ratios (the ~1/3 rule), and exact segment bounds from derivative roots. */
export function segmentMetrics(
  nodes: VectorNode[], segment: number, closed = false,
): SegmentMetrics {
  const segs = segmentCount(nodes, closed);
  if (!Number.isInteger(segment) || segment < 0 || segment >= segs) {
    throw new RangeError(`segment ${segment} out of range (0..${segs - 1})`);
  }
  const c = segmentCubic(nodes, segment, closed);
  const intervals = 64;
  let length = 0;
  for (let i = 0; i <= intervals; i++) {
    const d = cubicDerivative(c, i / intervals);
    const speed = Math.hypot(d[0], d[1]);
    const weight = i === 0 || i === intervals ? 1 : i % 2 ? 4 : 2;
    length += weight * speed;
  }
  length /= 3 * intervals;
  const chordLength = dist(c[0], c[3]);
  // Bounds: endpoints plus derivative roots per axis.
  const ts = [0, 1];
  for (const axis of [0, 1]) {
    const a = -c[0][axis] + 3 * c[1][axis] - 3 * c[2][axis] + c[3][axis];
    const b = 2 * (c[0][axis] - 2 * c[1][axis] + c[2][axis]);
    const cc = -c[0][axis] + c[1][axis];
    if (Math.abs(a) < EPS) {
      if (Math.abs(b) > EPS) ts.push(-cc / b);
    } else {
      const disc = b * b - 4 * a * cc;
      if (disc >= 0) {
        ts.push((-b + Math.sqrt(disc)) / (2 * a), (-b - Math.sqrt(disc)) / (2 * a));
      }
    }
  }
  const pts = ts.filter(t => t >= 0 && t <= 1).map(t => cubicPointAt(c, t));
  const minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
  const minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
  return {
    length, chordLength,
    outHandleRatio: chordLength < EPS ? 0 : dist(c[0], c[1]) / chordLength,
    inHandleRatio: chordLength < EPS ? 0 : dist(c[3], c[2]) / chordLength,
    bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
  };
}
export function pathLength(nodes: VectorNode[], closed = false): number {
  let total = 0;
  for (let i = 0; i < segmentCount(nodes, closed); i++) {
    total += segmentMetrics(nodes, i, closed).length;
  }
  return total;
}
/** Curvature kappa at parameter t of a segment (1/radius of the
 *  osculating circle; 0 on a straight run). */
export function segmentCurvatureAt(
  nodes: VectorNode[], segment: number, t: number, closed = false,
): number {
  const segs = segmentCount(nodes, closed);
  if (!Number.isInteger(segment) || segment < 0 || segment >= segs) {
    throw new RangeError(`segment ${segment} out of range (0..${segs - 1})`);
  }
  const c = segmentCubic(nodes, segment, closed);
  const d1 = cubicDerivative(c, t);
  const d2 = cubicSecondDerivative(c, t);
  const speed2 = d1[0] ** 2 + d1[1] ** 2;
  if (speed2 < EPS) return 0;
  return Math.abs(d1[0] * d2[1] - d1[1] * d2[0]) / speed2 ** 1.5;
}
/** Tangent direction at an anchor (degrees), from its handles when
 *  present, else from the neighbour chord. */
export function anchorTangentAngle(
  nodes: VectorNode[], index: number, closed = false,
): number {
  requireIndex(nodes, index);
  const node = nodes[index];
  if (node.out && dist(node.out, anchorPt(node)) > EPS) {
    return normAngle(angleOf(sub(node.out, anchorPt(node))));
  }
  if (node.in && dist(node.in, anchorPt(node)) > EPS) {
    return normAngle(angleOf(sub(anchorPt(node), node.in)));
  }
  const n = nodes.length;
  const prev = closed ? nodes[(index - 1 + n) % n] : nodes[Math.max(0, index - 1)];
  const next = closed ? nodes[(index + 1) % n] : nodes[Math.min(n - 1, index + 1)];
  return normAngle(angleOf(sub(anchorPt(next), anchorPt(prev))));
}
/** Interior angle at an anchor between its neighbour chords (0..180;
 *  180 = straight through, small = sharp spike). */
export function anchorInteriorAngle(
  nodes: VectorNode[], index: number, closed = false,
): number {
  requireIndex(nodes, index);
  const n = nodes.length;
  const prev = closed ? nodes[(index - 1 + n) % n] : nodes[Math.max(0, index - 1)];
  const next = closed ? nodes[(index + 1) % n] : nodes[Math.min(n - 1, index + 1)];
  const v1 = sub(anchorPt(prev), anchorPt(nodes[index]));
  const v2 = sub(anchorPt(next), anchorPt(nodes[index]));
  const denom = Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]);
  if (denom < EPS) return 180;
  const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / denom));
  return Math.acos(cos) * 180 / Math.PI;
}

export interface AnchorGlyph {
  index: number; x: number; y: number; kind: AnchorKind;
  selected: boolean;
  /** Illustrator: selected anchors render filled, unselected hollow. */
  filled: boolean;
  handles: { side: HandleSide; x: number; y: number; length: number; angleDeg: number }[];
}
/** Display model for the direct-selection overlay: anchor glyphs with
 *  kind classification and handle lines, ready for any renderer. */
export function anchorDisplayModel(
  nodes: VectorNode[], selected: number[] = [],
): AnchorGlyph[] {
  const selectedSet = new Set(selected);
  return nodes.map((node, index) => ({
    index, x: node.x, y: node.y,
    kind: classifyAnchor(node),
    selected: selectedSet.has(index),
    filled: selectedSet.has(index),
    handles: (['in', 'out'] as HandleSide[])
      .map(side => handleMetrics(node, side))
      .filter((m): m is HandleMetrics => !!m)
      .map(m => ({
        side: m.side, x: m.point[0], y: m.point[1],
        length: m.length, angleDeg: m.angleDeg,
      })),
  }));
}
