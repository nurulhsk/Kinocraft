import type { VectorNode } from './vectorForge';
import type { AlignMode, Bounds, Pt } from './vectorIllustratorControls';
import { translateNodes } from './vectorIllustratorControls';

/**
 * Transform Studio for Vector Forge — Illustrator-level SMOOTH / SIMPLIFY /
 * ALIGN / TRANSFORM (module 3 of 6).
 *
 * Deepens vectorIllustratorControls (basic centre-based align/distribute,
 * one-shot transform, midpoint simplify) with the tools a designer actually
 * reaches for:
 *   - Free Transform: drag a bounding-box handle, scale about the opposite
 *     handle / centre / any of the 9 reference points, proportions locked
 *     on request, applied to one shape or a whole selection as one box.
 *   - Rotate / Scale / Reflect / Shear dialogs, each with Copy — copies
 *     accumulate the transform (30° × 3 copies = 30/60/90°), like
 *     Illustrator's Transform Again stepping.
 *   - Transform Each: every shape transforms about its OWN reference
 *     point, with an optional deterministic seeded random (same seed,
 *     same artwork — reproducible, never Math.random).
 *   - Align to Artboard and Align to Key Object (key object untouched),
 *     not just align-to-selection.
 *   - Distribute Spacing: equal edge-to-edge GAPS between shapes of
 *     different sizes (not merely equal centres), with an optional exact
 *     spacing value anchored on a key object.
 *   - Smart Guides: snap a moving shape's edges/centres to the edges/
 *     centres of other shapes (and the artboard), reporting the guide
 *     lines to draw.
 *   - Simplify with curve-fit tolerance (Douglas–Peucker on the flattened
 *     curve, deviation measured and reported) + angle threshold (anchors
 *     turning at least that many degrees stay corners, gentler anchors
 *     are refit smooth).
 *   - Smooth tool, stroke-based: drag a brush stroke over part of a path;
 *     only anchors under the brush move, weighted by distance falloff.
 *   - Reshape tool: drag a segment's midpoint; the midpoint lands exactly
 *     on the drag point while endpoints and neighbours follow with decay.
 *
 * Flat 2D only. Pure and deterministic: inputs are never mutated, every
 * operation returns fresh nodes. Bounds are EXACT cubic-Bézier bounds
 * (derivative extrema), not sampled approximations.
 */

export type { AlignMode, Bounds, Pt };

/* ---------------- validation helpers ---------------- */

const finite = (v: number, name: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new RangeError(`${name} must be a finite number, got ${v}.`);
  }
  return v;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/* ---------------- affine matrix core ---------------- */

/** Affine matrix [a,b,c,d,e,f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type AffineMatrix = [number, number, number, number, number, number];
export const identityMatrix = (): AffineMatrix => [1, 0, 0, 1, 0, 0];
export const translationMatrix = (dx: number, dy: number): AffineMatrix =>
  [1, 0, 0, 1, finite(dx, 'dx'), finite(dy, 'dy')];

/** Compose: result applies `inner` first, then `outer`. */
export function multiplyMatrix(outer: AffineMatrix, inner: AffineMatrix): AffineMatrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [
    a * g + c * h, b * g + d * h,
    a * i + c * j, b * i + d * j,
    a * k + c * l + e, b * k + d * l + f,
  ];
}
export const matrixDeterminant = (m: AffineMatrix): number => m[0] * m[3] - m[1] * m[2];
/** True when the matrix mirrors artwork (negative determinant). */
export const isReflection = (m: AffineMatrix): boolean => matrixDeterminant(m) < 0;
export function invertMatrix(m: AffineMatrix): AffineMatrix {
  const det = matrixDeterminant(m);
  if (Math.abs(det) < 1e-12) throw new RangeError('Matrix is singular and cannot be inverted.');
  const [a, b, c, d, e, f] = m;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export const applyMatrixToPoint = (m: AffineMatrix, p: Pt): Pt =>
  [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];

export function applyMatrixToNodes(nodes: VectorNode[], m: AffineMatrix): VectorNode[] {
  return nodes.map(n => {
    const [x, y] = applyMatrixToPoint(m, [n.x, n.y]);
    return {
      x, y,
      ...(n.in ? { in: applyMatrixToPoint(m, n.in) } : {}),
      ...(n.out ? { out: applyMatrixToPoint(m, n.out) } : {}),
    };
  });
}

/** Wrap a linear map so it acts about `anchor` instead of the origin. */
const about = (anchor: Pt, linear: AffineMatrix): AffineMatrix =>
  multiplyMatrix(
    translationMatrix(anchor[0], anchor[1]),
    multiplyMatrix(linear, translationMatrix(-anchor[0], -anchor[1])),
  );

export const rotationMatrix = (angleDeg: number, anchor: Pt = [0, 0]): AffineMatrix => {
  const r = finite(angleDeg, 'angleDeg') * Math.PI / 180;
  const cos = Math.cos(r), sin = Math.sin(r);
  return about(anchor, [cos, sin, -sin, cos, 0, 0]);
};
export const scaleMatrix = (scaleX: number, scaleY: number, anchor: Pt = [0, 0]): AffineMatrix =>
  about(anchor, [finite(scaleX, 'scaleX'), 0, 0, finite(scaleY, 'scaleY'), 0, 0]);
/**
 * Reflect across a line through `anchor`: 'vertical' flips x (mirror image
 * left↔right), 'horizontal' flips y, or an arbitrary axis angle in degrees
 * measured from the +x axis.
 */
export function reflectMatrix(
  axis: 'vertical' | 'horizontal' | { angleDeg: number }, anchor: Pt = [0, 0],
): AffineMatrix {
  const angleDeg = axis === 'vertical' ? 90 : axis === 'horizontal' ? 0 : finite(axis.angleDeg, 'axis angleDeg');
  const t = 2 * angleDeg * Math.PI / 180;
  return about(anchor, [Math.cos(t), Math.sin(t), Math.sin(t), -Math.cos(t), 0, 0]);
}
/**
 * Shear (Illustrator Shear tool): 'horizontal' shifts x in proportion to
 * vertical distance from the anchor (x' = x + tan(θ)·(y − ay));
 * 'vertical' shifts y in proportion to horizontal distance.
 */
export function shearMatrix(
  angleDeg: number, axis: 'horizontal' | 'vertical' = 'horizontal', anchor: Pt = [0, 0],
): AffineMatrix {
  finite(angleDeg, 'shear angleDeg');
  if (Math.abs(angleDeg) >= 90) throw new RangeError(`Shear angle must be between -90 and 90 degrees, got ${angleDeg}.`);
  const k = Math.tan(angleDeg * Math.PI / 180);
  return about(anchor, axis === 'horizontal' ? [1, 0, k, 1, 0, 0] : [1, k, 0, 1, 0, 0]);
}

/* ---------------- exact bounds & reference points ---------------- */

const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
  const u = 1 - t;
  return u ** 3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t ** 3 * p3;
};
/** t values in (0,1) where one axis of a cubic segment reaches an extremum. */
function cubicExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  // derivative/3: A t² + B t + C
  const A = -p0 + 3 * p1 - 3 * p2 + p3;
  const B = 2 * (p0 - 2 * p1 + p2);
  const C = -p0 + p1;
  const ts: number[] = [];
  if (Math.abs(A) < 1e-12) {
    if (Math.abs(B) > 1e-12) ts.push(-C / B);
  } else {
    const disc = B * B - 4 * A * C;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      ts.push((-B + s) / (2 * A), (-B - s) / (2 * A));
    }
  }
  return ts.filter(t => t > 0 && t < 1);
}
export interface CubicSegment { p0: Pt; p1: Pt; p2: Pt; p3: Pt; index: number }
/** Control points of segment i (anchor i → anchor i+1); missing handles
 *  fall back to the anchor itself, matching the renderer's straight line. */
export function segmentControls(nodes: VectorNode[], index: number, closed = true): CubicSegment {
  const n = nodes.length;
  const a = nodes[closed ? ((index % n) + n) % n : index];
  const b = nodes[closed ? (index + 1) % n : index + 1];
  if (!a || !b) throw new RangeError(`Segment ${index} is out of range for ${n} anchors.`);
  const p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
  return { p0, p1: a.out ?? p0, p2: b.in ?? p3, p3, index };
}
export const cubicPoint = (seg: CubicSegment, t: number): Pt => [
  cubicAt(seg.p0[0], seg.p1[0], seg.p2[0], seg.p3[0], t),
  cubicAt(seg.p0[1], seg.p1[1], seg.p2[1], seg.p3[1], t),
];

/** Exact bounding box of a path: anchor points plus true Bézier extrema. */
export function preciseBounds(nodes: VectorNode[], closed = true): Bounds {
  if (!nodes.length) throw new RangeError('Cannot bound an empty path.');
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const eat = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  const segCount = closed ? nodes.length : nodes.length - 1;
  for (const n of nodes) eat(n.x, n.y);
  for (let i = 0; i < segCount; i++) {
    const s = segmentControls(nodes, i, closed);
    for (const t of cubicExtrema(s.p0[0], s.p1[0], s.p2[0], s.p3[0])) {
      const p = cubicPoint(s, t); eat(p[0], p[1]);
    }
    for (const t of cubicExtrema(s.p0[1], s.p1[1], s.p2[1], s.p3[1])) {
      const p = cubicPoint(s, t); eat(p[0], p[1]);
    }
  }
  return { minX, minY, maxX, maxY };
}
export function unionBounds(list: Bounds[]): Bounds {
  if (!list.length) throw new RangeError('Cannot union zero bounds.');
  return {
    minX: Math.min(...list.map(b => b.minX)), minY: Math.min(...list.map(b => b.minY)),
    maxX: Math.max(...list.map(b => b.maxX)), maxY: Math.max(...list.map(b => b.maxY)),
  };
}
export const selectionBounds = (shapes: VectorNode[][], closed = true): Bounds =>
  unionBounds(shapes.map(s => preciseBounds(s, closed)));
export const boundsWidth = (b: Bounds) => b.maxX - b.minX;
export const boundsHeight = (b: Bounds) => b.maxY - b.minY;
export const boundsCenter = (b: Bounds): Pt => [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];

/** The 9-point reference grid of Illustrator's Transform panel. */
export type ReferencePoint =
  | 'top-left' | 'top-center' | 'top-right'
  | 'middle-left' | 'center' | 'middle-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right';
export function referencePointOf(bounds: Bounds, ref: ReferencePoint): Pt {
  const cx = (bounds.minX + bounds.maxX) / 2, cy = (bounds.minY + bounds.maxY) / 2;
  const x = ref.endsWith('left') ? bounds.minX : ref.endsWith('right') ? bounds.maxX : cx;
  const y = ref.startsWith('top') ? bounds.minY : ref.startsWith('bottom') ? bounds.maxY : cy;
  return [x, y];
}

/* ---------------- Free Transform (bounding box) ---------------- */

export type BBoxHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const BBOX_HANDLES: BBoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HANDLE_REF: Record<BBoxHandle, ReferencePoint> = {
  nw: 'top-left', n: 'top-center', ne: 'top-right', e: 'middle-right',
  se: 'bottom-right', s: 'bottom-center', sw: 'bottom-left', w: 'middle-left',
};
const OPPOSITE: Record<BBoxHandle, BBoxHandle> = {
  nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e',
};
export const handlePoint = (bounds: Bounds, handle: BBoxHandle): Pt =>
  referencePointOf(bounds, HANDLE_REF[handle]);
/** All 8 handle positions plus centre — what a selection box draws. */
export function boundingBoxHandles(bounds: Bounds): { handle: BBoxHandle; point: Pt }[] {
  return BBOX_HANDLES.map(handle => ({ handle, point: handlePoint(bounds, handle) }));
}

export interface FreeTransformOptions {
  /** Handle being dragged. Required when dragTo is given. */
  handle?: BBoxHandle;
  /** Where the handle was dragged to. Dragging past the reference flips. */
  dragTo?: Pt;
  /** Explicit scale factors (override dragTo per axis). */
  scaleX?: number;
  scaleY?: number;
  /** Fixed point: a 9-point reference, 'opposite' handle (default when
   *  dragging), or 'center' (Illustrator's Alt/Option drag). */
  reference?: ReferencePoint | 'opposite';
  /** Shift-drag: lock proportions (uniform scale, signs preserved). */
  constrainProportions?: boolean;
  /** Alt-drag shorthand for reference: 'center'. */
  fromCenter?: boolean;
}
export interface FreeTransformResult {
  matrix: AffineMatrix;
  scaleX: number;
  scaleY: number;
  referencePoint: Pt;
  boundsBefore: Bounds;
  boundsAfter: Bounds;
}
const MIN_SCALE = 0.001; // Illustrator refuses a fully collapsed box
const guardScale = (s: number) => Math.abs(s) < MIN_SCALE ? (s < 0 ? -MIN_SCALE : MIN_SCALE) : s;

/** Resolve a free-transform drag / scale entry against a bounding box. */
export function computeFreeTransform(bounds: Bounds, opts: FreeTransformOptions): FreeTransformResult {
  let ref: Pt;
  if (opts.fromCenter || opts.reference === 'center') ref = boundsCenter(bounds);
  else if (opts.reference && opts.reference !== 'opposite') ref = referencePointOf(bounds, opts.reference);
  else if (opts.handle) ref = handlePoint(bounds, OPPOSITE[opts.handle]);
  else ref = boundsCenter(bounds);

  let scaleX = opts.scaleX, scaleY = opts.scaleY;
  if (opts.dragTo) {
    if (!opts.handle) throw new RangeError('Free transform drag needs the handle being dragged.');
    const hp = handlePoint(bounds, opts.handle);
    const denomX = hp[0] - ref[0], denomY = hp[1] - ref[1];
    // Edge handles (n/s/e/w) only drive their own axis: the other axis has
    // a zero denominator against the opposite reference and stays 1.
    if (scaleX === undefined) scaleX = Math.abs(denomX) < 1e-9 ? 1 : (opts.dragTo[0] - ref[0]) / denomX;
    if (scaleY === undefined) scaleY = Math.abs(denomY) < 1e-9 ? 1 : (opts.dragTo[1] - ref[1]) / denomY;
  }
  scaleX = guardScale(finite(scaleX ?? 1, 'scaleX'));
  scaleY = guardScale(finite(scaleY ?? 1, 'scaleY'));
  if (opts.constrainProportions) {
    const uniform = Math.max(Math.abs(scaleX), Math.abs(scaleY));
    scaleX = Math.sign(scaleX) * uniform;
    scaleY = Math.sign(scaleY) * uniform;
  }
  const matrix = scaleMatrix(scaleX, scaleY, ref);
  const cornerPts: Pt[] = [
    [bounds.minX, bounds.minY], [bounds.maxX, bounds.minY],
    [bounds.maxX, bounds.maxY], [bounds.minX, bounds.maxY],
  ];
  const corners = cornerPts.map(p => applyMatrixToPoint(matrix, p));
  const boundsAfter: Bounds = {
    minX: Math.min(...corners.map(p => p[0])), maxX: Math.max(...corners.map(p => p[0])),
    minY: Math.min(...corners.map(p => p[1])), maxY: Math.max(...corners.map(p => p[1])),
  };
  return { matrix, scaleX, scaleY, referencePoint: ref, boundsBefore: bounds, boundsAfter };
}

export interface FreeTransformedShape extends FreeTransformResult { nodes: VectorNode[] }
/** Free-transform one shape by its own bounding box. */
export function freeTransform(nodes: VectorNode[], opts: FreeTransformOptions, closed = true): FreeTransformedShape {
  const result = computeFreeTransform(preciseBounds(nodes, closed), opts);
  return { ...result, nodes: applyMatrixToNodes(nodes, result.matrix) };
}
export interface FreeTransformedSelection extends FreeTransformResult { shapes: VectorNode[][] }
/** Free-transform a selection as ONE bounding box (relative layout kept),
 *  as opposed to Transform Each, which scales shapes individually. */
export function freeTransformSelection(
  shapes: VectorNode[][], opts: FreeTransformOptions, closed = true,
): FreeTransformedSelection {
  const result = computeFreeTransform(selectionBounds(shapes, closed), opts);
  return { ...result, shapes: shapes.map(s => applyMatrixToNodes(s, result.matrix)) };
}

/* ---------------- Rotate / Scale / Reflect / Shear, with Copy ---------------- */

export interface TransformSpec {
  moveX?: number;
  moveY?: number;
  scaleX?: number;
  scaleY?: number;
  rotateDeg?: number;
  reflect?: 'vertical' | 'horizontal' | { angleDeg: number };
  shearXDeg?: number; // horizontal shear angle
  shearYDeg?: number; // vertical shear angle
  /** Fixed point; defaults to the shape's bounding-box centre. */
  anchor?: Pt;
}
/** Matrix for a dialog-style transform: reflect/scale/shear, then rotate,
 *  all about the anchor, then move. */
export function transformSpecMatrix(spec: TransformSpec, anchor: Pt): AffineMatrix {
  let m = identityMatrix();
  if (spec.reflect) m = multiplyMatrix(reflectMatrix(spec.reflect, anchor), m);
  if (spec.scaleX !== undefined || spec.scaleY !== undefined) {
    m = multiplyMatrix(scaleMatrix(spec.scaleX ?? 1, spec.scaleY ?? spec.scaleX ?? 1, anchor), m);
  }
  if (spec.shearXDeg) m = multiplyMatrix(shearMatrix(spec.shearXDeg, 'horizontal', anchor), m);
  if (spec.shearYDeg) m = multiplyMatrix(shearMatrix(spec.shearYDeg, 'vertical', anchor), m);
  if (spec.rotateDeg) m = multiplyMatrix(rotationMatrix(spec.rotateDeg, anchor), m);
  if (spec.moveX || spec.moveY) m = multiplyMatrix(translationMatrix(spec.moveX ?? 0, spec.moveY ?? 0), m);
  return m;
}
const anchorOf = (nodes: VectorNode[], anchor?: Pt, closed = true): Pt =>
  anchor ?? boundsCenter(preciseBounds(nodes, closed));

export const rotateNodes = (nodes: VectorNode[], angleDeg: number, anchor?: Pt): VectorNode[] =>
  applyMatrixToNodes(nodes, rotationMatrix(angleDeg, anchorOf(nodes, anchor)));
export const scaleNodes = (nodes: VectorNode[], scaleX: number, scaleY = scaleX, anchor?: Pt): VectorNode[] =>
  applyMatrixToNodes(nodes, scaleMatrix(scaleX, scaleY, anchorOf(nodes, anchor)));
export const reflectNodes = (
  nodes: VectorNode[], axis: 'vertical' | 'horizontal' | { angleDeg: number }, anchor?: Pt,
): VectorNode[] => applyMatrixToNodes(nodes, reflectMatrix(axis, anchorOf(nodes, anchor)));
export const shearNodes = (
  nodes: VectorNode[], angleDeg: number, axis: 'horizontal' | 'vertical' = 'horizontal', anchor?: Pt,
): VectorNode[] => applyMatrixToNodes(nodes, shearMatrix(angleDeg, axis, anchorOf(nodes, anchor)));

/**
 * Transform with Copy. `copies` = number of transformed copies appended
 * after the untouched original; copy i has the transform applied i times
 * (cumulative stepping — rotate 30° with 3 copies yields the original
 * plus 30°/60°/90° versions, Illustrator's step-and-repeat). With
 * copies = 0 (or copy: false) returns just the transformed shape.
 */
export function transformWithCopy(
  nodes: VectorNode[], spec: TransformSpec, opts: { copies?: number; copy?: boolean } = {},
): VectorNode[][] {
  const copies = opts.copies ?? (opts.copy ? 1 : 0);
  if (!Number.isInteger(copies) || copies < 0) {
    throw new RangeError(`copies must be a non-negative integer, got ${copies}.`);
  }
  const m = transformSpecMatrix(spec, anchorOf(nodes, spec.anchor));
  if (copies === 0) return [applyMatrixToNodes(nodes, m)];
  const out: VectorNode[][] = [nodes.map(n => ({ ...n }))];
  let acc = identityMatrix();
  for (let i = 0; i < copies; i++) {
    acc = multiplyMatrix(m, acc);
    out.push(applyMatrixToNodes(nodes, acc));
  }
  return out;
}
export const rotateWithCopy = (nodes: VectorNode[], angleDeg: number, anchor?: Pt, copies = 1) =>
  transformWithCopy(nodes, { rotateDeg: angleDeg, anchor }, { copies });
export const scaleWithCopy = (nodes: VectorNode[], scaleX: number, scaleY = scaleX, anchor?: Pt, copies = 1) =>
  transformWithCopy(nodes, { scaleX, scaleY, anchor }, { copies });
export const reflectWithCopy = (
  nodes: VectorNode[], axis: 'vertical' | 'horizontal' | { angleDeg: number }, anchor?: Pt, copies = 1,
) => transformWithCopy(nodes, { reflect: axis, anchor }, { copies });
export const shearWithCopy = (
  nodes: VectorNode[], angleDeg: number, axis: 'horizontal' | 'vertical' = 'horizontal', anchor?: Pt, copies = 1,
) => transformWithCopy(nodes, axis === 'horizontal'
  ? { shearXDeg: angleDeg, anchor } : { shearYDeg: angleDeg, anchor }, { copies });

/* ---------------- Transform Each (seeded random) ---------------- */

/** Deterministic PRNG (mulberry32): same seed, same sequence, forever. */
export function seededRandom(seed: number): () => number {
  let state = (finite(seed, 'seed') >>> 0) || 1;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TransformEachRandom {
  seed: number;
  /** ± jitter ranges ADDED to the base values (scale = additive deviation). */
  moveX?: number; moveY?: number; rotateDeg?: number; scaleX?: number; scaleY?: number;
}
export interface TransformEachSpec {
  moveX?: number;
  moveY?: number;
  scaleX?: number; // factor, 1 = unchanged
  scaleY?: number;
  rotateDeg?: number;
  reflectX?: boolean; // mirror left↔right about own reference
  reflectY?: boolean;
  /** Per-shape reference point (default 'center', as Illustrator). */
  reference?: ReferencePoint;
  /**
   * Randomisation. `true` = Illustrator's Random checkbox: the entered
   * move/rotate/scale values become ± ranges around neutral. An object
   * gives explicit ± jitter ranges added to the base values. Either way
   * the seed makes the result exactly reproducible.
   */
  random?: boolean | TransformEachRandom;
  seed?: number; // seed for random: true (default 1)
}
export interface TransformEachApplied {
  index: number;
  moveX: number; moveY: number;
  scaleX: number; scaleY: number;
  rotateDeg: number;
  reflectX: boolean; reflectY: boolean;
  anchor: Pt;
}
export interface TransformEachResult { shapes: VectorNode[][]; applied: TransformEachApplied[] }

export function transformEachDetailed(
  shapes: VectorNode[][], spec: TransformEachSpec, closed = true,
): TransformEachResult {
  const base = {
    moveX: spec.moveX ?? 0, moveY: spec.moveY ?? 0,
    scaleX: spec.scaleX ?? 1, scaleY: spec.scaleY ?? spec.scaleX ?? 1,
    rotateDeg: spec.rotateDeg ?? 0,
  };
  let ranges: Required<Omit<TransformEachRandom, 'seed'>> | undefined;
  let seed = spec.seed ?? 1;
  if (spec.random === true) {
    ranges = {
      moveX: Math.abs(base.moveX), moveY: Math.abs(base.moveY),
      rotateDeg: Math.abs(base.rotateDeg),
      scaleX: Math.abs(base.scaleX - 1), scaleY: Math.abs(base.scaleY - 1),
    };
    // Entered values become ranges around neutral, not base + range.
    base.moveX = 0; base.moveY = 0; base.rotateDeg = 0; base.scaleX = 1; base.scaleY = 1;
  } else if (spec.random) {
    seed = spec.random.seed;
    ranges = {
      moveX: spec.random.moveX ?? 0, moveY: spec.random.moveY ?? 0,
      rotateDeg: spec.random.rotateDeg ?? 0,
      scaleX: spec.random.scaleX ?? 0, scaleY: spec.random.scaleY ?? 0,
    };
  }
  const rand = ranges ? seededRandom(seed) : undefined;
  const jitter = (range: number) => rand && range ? (rand() * 2 - 1) * range : 0;

  const applied: TransformEachApplied[] = [];
  const out = shapes.map((shape, index) => {
    // Fixed draw order per shape keeps a seed stable across spec tweaks
    // that only change ranges.
    const moveX = base.moveX + jitter(ranges?.moveX ?? 0);
    const moveY = base.moveY + jitter(ranges?.moveY ?? 0);
    const scaleX = Math.max(0.01, base.scaleX + jitter(ranges?.scaleX ?? 0));
    const scaleY = Math.max(0.01, base.scaleY + jitter(ranges?.scaleY ?? 0));
    const rotateDeg = base.rotateDeg + jitter(ranges?.rotateDeg ?? 0);
    const anchor = referencePointOf(preciseBounds(shape, closed), spec.reference ?? 'center');
    applied.push({
      index, moveX, moveY, scaleX, scaleY, rotateDeg,
      reflectX: !!spec.reflectX, reflectY: !!spec.reflectY, anchor,
    });
    const m = transformSpecMatrix({
      moveX, moveY, rotateDeg, anchor,
      scaleX: scaleX * (spec.reflectX ? -1 : 1),
      scaleY: scaleY * (spec.reflectY ? -1 : 1),
    }, anchor);
    return applyMatrixToNodes(shape, m);
  });
  return { shapes: out, applied };
}
export const transformEach = (shapes: VectorNode[][], spec: TransformEachSpec, closed = true): VectorNode[][] =>
  transformEachDetailed(shapes, spec, closed).shapes;

/* ---------------- Align: selection / artboard / key object ---------------- */

export interface Artboard { x: number; y: number; width: number; height: number }
export const artboardBounds = (a: Artboard): Bounds => {
  finite(a.x, 'artboard x'); finite(a.y, 'artboard y');
  if (!(a.width > 0) || !(a.height > 0)) throw new RangeError('Artboard width/height must be positive.');
  return { minX: a.x, minY: a.y, maxX: a.x + a.width, maxY: a.y + a.height };
};

const alignDelta = (b: Bounds, target: Bounds, mode: AlignMode): Pt => {
  switch (mode) {
    case 'left': return [target.minX - b.minX, 0];
    case 'right': return [target.maxX - b.maxX, 0];
    case 'center': return [(target.minX + target.maxX - b.minX - b.maxX) / 2, 0];
    case 'top': return [0, target.minY - b.minY];
    case 'bottom': return [0, target.maxY - b.maxY];
    case 'middle': return [0, (target.minY + target.maxY - b.minY - b.maxY) / 2];
  }
};
export interface AlignResult {
  shapes: VectorNode[][];
  targetBounds: Bounds;
  deltas: Pt[];
}
/**
 * Unified align. Target is the selection box, the artboard, or a key
 * object. The key object itself is returned untouched (same reference) —
 * everything else aligns to IT, exactly as Illustrator's key-object align.
 */
export function alignShapesTo(
  shapes: VectorNode[][], mode: AlignMode,
  target: { kind: 'selection' } | { kind: 'artboard'; artboard: Artboard } | { kind: 'key'; keyIndex: number },
  closed = true,
): AlignResult {
  if (!shapes.length) return { shapes: [], targetBounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 }, deltas: [] };
  const bs = shapes.map(s => preciseBounds(s, closed));
  let targetBounds: Bounds;
  let keyIndex = -1;
  if (target.kind === 'artboard') targetBounds = artboardBounds(target.artboard);
  else if (target.kind === 'key') {
    keyIndex = target.keyIndex;
    if (!Number.isInteger(keyIndex) || keyIndex < 0 || keyIndex >= shapes.length) {
      throw new RangeError(`Key object index ${keyIndex} is out of range for ${shapes.length} shapes.`);
    }
    targetBounds = bs[keyIndex];
  } else targetBounds = unionBounds(bs);

  const deltas = bs.map((b, i) => i === keyIndex ? [0, 0] as Pt : alignDelta(b, targetBounds, mode));
  return {
    targetBounds, deltas,
    shapes: shapes.map((s, i) => i === keyIndex ? s : translateNodes(s, deltas[i][0], deltas[i][1])),
  };
}
export const alignToArtboard = (shapes: VectorNode[][], mode: AlignMode, artboard: Artboard): VectorNode[][] =>
  alignShapesTo(shapes, mode, { kind: 'artboard', artboard }).shapes;
export const alignToKeyObject = (shapes: VectorNode[][], mode: AlignMode, keyIndex: number): VectorNode[][] =>
  alignShapesTo(shapes, mode, { kind: 'key', keyIndex }).shapes;
export const alignToSelection = (shapes: VectorNode[][], mode: AlignMode): VectorNode[][] =>
  alignShapesTo(shapes, mode, { kind: 'selection' }).shapes;

/* ---------------- Distribute spacing (equal gaps) ---------------- */

export interface DistributeSpacingOptions {
  /** Exact edge-to-edge gap. Omit to equalise gaps inside the current
   *  outer extent (first and last shapes stay put). */
  spacing?: number;
  /** With an exact spacing, anchor the layout on this shape (it stays
   *  put, neighbours step out from it). Without one, first shape anchors. */
  keyIndex?: number;
}
export interface DistributeSpacingResult {
  shapes: VectorNode[][];
  /** The equal edge-to-edge gap that was applied. */
  gap: number;
  /** Shape indices in layout order along the axis. */
  order: number[];
}
/**
 * Distribute Spacing: equal GAPS between neighbouring edges, so shapes of
 * different widths get even white space between them — unlike distribute
 * centres, which leaves uneven gaps. Cross-axis positions are untouched.
 */
export function distributeSpacingDetailed(
  shapes: VectorNode[][], axis: 'horizontal' | 'vertical',
  opts: DistributeSpacingOptions = {}, closed = true,
): DistributeSpacingResult {
  const n = shapes.length;
  if (n < 2) return { shapes: shapes.map(s => [...s]), gap: opts.spacing ?? 0, order: shapes.map((_, i) => i) };
  const bs = shapes.map(s => preciseBounds(s, closed));
  const start = (b: Bounds) => axis === 'horizontal' ? b.minX : b.minY;
  const end = (b: Bounds) => axis === 'horizontal' ? b.maxX : b.maxY;
  const size = (b: Bounds) => end(b) - start(b);
  const order = shapes.map((_, i) => i).sort((a, b) => start(bs[a]) - start(bs[b]) || a - b);

  let gap: number;
  if (opts.spacing !== undefined) gap = finite(opts.spacing, 'spacing');
  else {
    const span = end(bs[order[n - 1]]) - start(bs[order[0]]);
    gap = (span - order.reduce((s, i) => s + size(bs[i]), 0)) / (n - 1);
  }

  // Desired start coordinate per rank. Anchor: key object if given (with
  // exact spacing), else the first shape — which, for equalised gaps,
  // also leaves the last shape exactly where it was.
  const anchorRank = opts.spacing !== undefined && opts.keyIndex !== undefined
    ? order.indexOf(opts.keyIndex) : 0;
  if (anchorRank < 0) throw new RangeError(`Key object index ${opts.keyIndex} is out of range.`);
  const starts = new Array<number>(n);
  starts[anchorRank] = start(bs[order[anchorRank]]);
  for (let r = anchorRank + 1; r < n; r++) {
    starts[r] = starts[r - 1] + size(bs[order[r - 1]]) + gap;
  }
  for (let r = anchorRank - 1; r >= 0; r--) {
    starts[r] = starts[r + 1] - gap - size(bs[order[r]]);
  }
  const out = [...shapes];
  order.forEach((idx, rank) => {
    const delta = starts[rank] - start(bs[idx]);
    out[idx] = axis === 'horizontal'
      ? translateNodes(shapes[idx], delta, 0)
      : translateNodes(shapes[idx], 0, delta);
  });
  return { shapes: out, gap, order };
}
export const distributeSpacing = (
  shapes: VectorNode[][], axis: 'horizontal' | 'vertical', opts: DistributeSpacingOptions = {},
): VectorNode[][] => distributeSpacingDetailed(shapes, axis, opts).shapes;

/* ---------------- Smart Guides ---------------- */

export type GuideFeature = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export interface SmartGuide {
  orientation: 'vertical' | 'horizontal'; // line direction
  position: number;                        // x for vertical, y for horizontal
  movingFeature: GuideFeature;
  targetFeature: GuideFeature;
  /** Index into the other-shapes array, or -1 for the artboard. */
  sourceIndex: number;
  /** Translation that was (or would be) applied on this axis. */
  delta: number;
  /** Line extent [from, to] along the line, spanning both shapes. */
  extent: [number, number];
}
export interface SmartGuideOptions {
  threshold?: number;      // snap distance, default 6
  snapEdges?: boolean;     // default true
  snapCenters?: boolean;   // default true
  artboard?: Artboard;     // also snap to artboard edges/centre
}
export interface SmartSnapResult {
  dx: number;
  dy: number;
  snappedX: boolean;
  snappedY: boolean;
  /** Active guides to draw (at most one per axis). */
  guides: SmartGuide[];
  /** Every candidate within threshold, nearest first. */
  candidates: SmartGuide[];
}
const xFeatures = (b: Bounds, edges: boolean, centers: boolean): [GuideFeature, number][] => [
  ...(edges ? [['left', b.minX], ['right', b.maxX]] as [GuideFeature, number][] : []),
  ...(centers ? [['center', (b.minX + b.maxX) / 2]] as [GuideFeature, number][] : []),
];
const yFeatures = (b: Bounds, edges: boolean, centers: boolean): [GuideFeature, number][] => [
  ...(edges ? [['top', b.minY], ['bottom', b.maxY]] as [GuideFeature, number][] : []),
  ...(centers ? [['middle', (b.minY + b.maxY) / 2]] as [GuideFeature, number][] : []),
];

/** Core smart-guide snap: moving bounds against other shapes' bounds. */
export function snapBoundsToGuides(
  moving: Bounds, others: Bounds[], opts: SmartGuideOptions = {},
): SmartSnapResult {
  const threshold = opts.threshold ?? 6;
  finite(threshold, 'threshold');
  const edges = opts.snapEdges !== false, centers = opts.snapCenters !== false;
  const sources: { bounds: Bounds; index: number }[] = others.map((bounds, index) => ({ bounds, index }));
  if (opts.artboard) sources.push({ bounds: artboardBounds(opts.artboard), index: -1 });

  const candidates: SmartGuide[] = [];
  for (const { bounds: src, index } of sources) {
    for (const [mf, mv] of xFeatures(moving, edges, centers)) {
      for (const [tf, tv] of xFeatures(src, edges, centers)) {
        const delta = tv - mv;
        if (Math.abs(delta) <= threshold) {
          candidates.push({
            orientation: 'vertical', position: tv, movingFeature: mf, targetFeature: tf,
            sourceIndex: index, delta,
            extent: [Math.min(moving.minY, src.minY), Math.max(moving.maxY, src.maxY)],
          });
        }
      }
    }
    for (const [mf, mv] of yFeatures(moving, edges, centers)) {
      for (const [tf, tv] of yFeatures(src, edges, centers)) {
        const delta = tv - mv;
        if (Math.abs(delta) <= threshold) {
          candidates.push({
            orientation: 'horizontal', position: tv, movingFeature: mf, targetFeature: tf,
            sourceIndex: index, delta,
            extent: [Math.min(moving.minX, src.minX), Math.max(moving.maxX, src.maxX)],
          });
        }
      }
    }
  }
  // Nearest wins per axis; ties prefer centre alignment, then lower source.
  const rank = (g: SmartGuide) => [
    Math.abs(g.delta),
    (g.movingFeature === 'center' || g.movingFeature === 'middle'
      || g.targetFeature === 'center' || g.targetFeature === 'middle') ? 0 : 1,
    g.sourceIndex,
  ] as const;
  const better = (a: SmartGuide, b: SmartGuide) => {
    const ra = rank(a), rb = rank(b);
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
  };
  candidates.sort(better);
  const bestX = candidates.find(g => g.orientation === 'vertical');
  const bestY = candidates.find(g => g.orientation === 'horizontal');
  return {
    dx: bestX?.delta ?? 0, dy: bestY?.delta ?? 0,
    snappedX: !!bestX, snappedY: !!bestY,
    guides: [bestX, bestY].filter((g): g is SmartGuide => !!g),
    candidates,
  };
}

export interface SmartSnappedShape extends SmartSnapResult { nodes: VectorNode[] }
/** Snap a dragged shape to the edges/centres of the other shapes. */
export function snapShapeToSmartGuides(
  nodes: VectorNode[], others: VectorNode[][], opts: SmartGuideOptions = {}, closed = true,
): SmartSnappedShape {
  const result = snapBoundsToGuides(
    preciseBounds(nodes, closed), others.map(o => preciseBounds(o, closed)), opts,
  );
  return { ...result, nodes: translateNodes(nodes, result.dx, result.dy) };
}
/** All guide lines a set of shapes (plus optional artboard) offers. */
export function smartGuideLines(
  shapes: VectorNode[][], opts: SmartGuideOptions = {}, closed = true,
): { vertical: number[]; horizontal: number[] } {
  const edges = opts.snapEdges !== false, centers = opts.snapCenters !== false;
  const bs = shapes.map(s => preciseBounds(s, closed));
  if (opts.artboard) bs.push(artboardBounds(opts.artboard));
  const uniq = (vals: number[]) => [...new Set(vals.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
  return {
    vertical: uniq(bs.flatMap(b => xFeatures(b, edges, centers).map(([, v]) => v))),
    horizontal: uniq(bs.flatMap(b => yFeatures(b, edges, centers).map(([, v]) => v))),
  };
}
/** Snap a single point (e.g. a pen click) to smart-guide lines. */
export function snapPointToSmartGuides(
  point: Pt, others: VectorNode[][], opts: SmartGuideOptions = {}, closed = true,
): { point: Pt; guides: SmartGuide[] } {
  const asBounds: Bounds = { minX: point[0], maxX: point[0], minY: point[1], maxY: point[1] };
  const r = snapBoundsToGuides(asBounds, others.map(o => preciseBounds(o, closed)),
    { ...opts, snapEdges: true, snapCenters: true });
  return { point: [point[0] + r.dx, point[1] + r.dy], guides: r.guides };
}

/* ---------------- Simplify (curve-fit + angle threshold) ---------------- */

interface Sample { p: Pt; anchorIndex?: number }
function samplePath(nodes: VectorNode[], closed: boolean, perSegment = 24): Sample[] {
  const segCount = closed ? nodes.length : nodes.length - 1;
  const out: Sample[] = [];
  for (let i = 0; i < segCount; i++) {
    const seg = segmentControls(nodes, i, closed);
    for (let s = 0; s < perSegment; s++) {
      out.push({ p: cubicPoint(seg, s / perSegment), ...(s === 0 ? { anchorIndex: i } : {}) });
    }
  }
  if (!closed && nodes.length) {
    const last = nodes[nodes.length - 1];
    out.push({ p: [last.x, last.y], anchorIndex: nodes.length - 1 });
  }
  return out;
}
const pointSegmentDistance = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1) : 0;
  return dist(p, [a[0] + dx * t, a[1] + dy * t]);
};
/** Douglas–Peucker over sample indices [from..to], marking kept samples. */
function douglasPeucker(samples: Sample[], from: number, to: number, tol: number, keep: Set<number>): void {
  keep.add(from); keep.add(to);
  const stack: [number, number][] = [[from, to]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b <= a + 1) continue;
    let worst = -1, worstD = tol;
    for (let i = a + 1; i < b; i++) {
      const d = pointSegmentDistance(samples[i].p, samples[a].p, samples[b].p);
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst >= 0) {
      keep.add(worst);
      stack.push([a, worst], [worst, b]);
    }
  }
}
/** Turning deviation at b on path a→b→c, degrees: 0 = straight, 180 = hairpin. */
export function turningAngleDeg(a: Pt, b: Pt, c: Pt): number {
  const v1: Pt = [a[0] - b[0], a[1] - b[1]], v2: Pt = [c[0] - b[0], c[1] - b[1]];
  const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2);
  if (!l1 || !l2) return 0;
  const cos = clamp((v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2), -1, 1);
  return 180 - Math.acos(cos) * 180 / Math.PI;
}

export interface SimplifyOptions {
  /** Curve-fit tolerance: simplified curve stays within ~this distance
   *  of the original (measured and reported). Default 4. */
  tolerance?: number;
  /** Anchors turning at least this many degrees stay CORNERS; gentler
   *  anchors are refit as smooth points. 0 = all corners, 180 = all
   *  smooth. Default 30. */
  angleThresholdDeg?: number;
  closed?: boolean;
}
export interface SimplifyResult {
  nodes: VectorNode[];
  keptAnchors: number;
  removedAnchors: number;
  cornerAnchors: number;
  /** Measured worst distance from original curve to simplified curve. */
  maxDeviation: number;
  tolerance: number;
}

/**
 * Illustrator Simplify, done properly: flatten the curve, Douglas–Peucker
 * with the curve-fit tolerance, force-keep original anchors that turn
 * sharply, then refit handles — smooth (Catmull-Rom tangent) where the
 * turn is gentler than the angle threshold, corner where it is sharper.
 */
export function simplifyCurveDetailed(nodes: VectorNode[], opts: SimplifyOptions = {}): SimplifyResult {
  const tolerance = finite(opts.tolerance ?? 4, 'tolerance');
  if (tolerance < 0) throw new RangeError('Simplify tolerance cannot be negative.');
  const angleThreshold = clamp(finite(opts.angleThresholdDeg ?? 30, 'angleThresholdDeg'), 0, 180);
  const closed = opts.closed !== false;
  if (nodes.length < 3) {
    return { nodes: nodes.map(n => ({ ...n })), keptAnchors: nodes.length, removedAnchors: 0, cornerAnchors: 0, maxDeviation: 0, tolerance };
  }
  const samples = samplePath(nodes, closed);
  const keep = new Set<number>();

  if (closed) {
    // Split the ring at sample 0 and the sample farthest from it, then
    // simplify both chains (a ring has no natural endpoints).
    let far = 0, farD = -1;
    samples.forEach((s, i) => {
      const d = dist(s.p, samples[0].p);
      if (d > farD) { farD = d; far = i; }
    });
    douglasPeucker(samples, 0, far, tolerance, keep);
    // Second chain wraps: run DP on a rotated view via index mapping.
    const wrap: Sample[] = [...samples.slice(far), ...samples.slice(0, far + 1)];
    const wrapKeep = new Set<number>();
    douglasPeucker(wrap, 0, wrap.length - 1, tolerance, wrapKeep);
    for (const i of wrapKeep) keep.add((far + i) % samples.length);
  } else {
    douglasPeucker(samples, 0, samples.length - 1, tolerance, keep);
  }

  // Force-keep original anchors that turn sharply AND stand proud of
  // their neighbours' chord by more than the tolerance: the angle
  // threshold protects real corners from being fitted away, without
  // protecting dense hand-drawn noise (sharp little turns that sit
  // within tolerance of the chord are exactly what simplify removes).
  const anchorSample = new Map<number, number>();
  samples.forEach((s, i) => { if (s.anchorIndex !== undefined) anchorSample.set(s.anchorIndex, i); });
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    const prev = nodes[(i - 1 + n) % n], cur = nodes[i], next = nodes[(i + 1) % n];
    if (angleThreshold > 0
      && turningAngleDeg([prev.x, prev.y], [cur.x, cur.y], [next.x, next.y]) >= angleThreshold
      && pointSegmentDistance([cur.x, cur.y], [prev.x, prev.y], [next.x, next.y]) > tolerance) {
      const si = anchorSample.get(i);
      if (si !== undefined) keep.add(si);
    }
  }

  let keptIdx = [...keep].sort((a, b) => a - b);
  if (closed && keptIdx.length < 3) {
    // Degenerate tolerance swallowed the shape: keep an even triangle.
    keptIdx = [0, Math.floor(samples.length / 3), Math.floor(2 * samples.length / 3)];
  }
  const pts = keptIdx.map(i => samples[i].p);
  const m = pts.length;
  let cornerAnchors = 0;
  const out: VectorNode[] = pts.map((p, i) => {
    const prev = closed ? pts[(i - 1 + m) % m] : pts[Math.max(0, i - 1)];
    const next = closed ? pts[(i + 1) % m] : pts[Math.min(m - 1, i + 1)];
    const isEndpoint = !closed && (i === 0 || i === m - 1);
    const turn = isEndpoint ? 0 : turningAngleDeg(prev, p, next);
    if (!isEndpoint && turn >= angleThreshold) {
      cornerAnchors++;
      return { x: p[0], y: p[1] }; // corner: no handles
    }
    // Smooth refit: Catmull-Rom tangent handles.
    const tx = (next[0] - prev[0]) / 6, ty = (next[1] - prev[1]) / 6;
    return {
      x: p[0], y: p[1],
      ...(isEndpoint && i === 0 ? {} : { in: [p[0] - tx, p[1] - ty] as Pt }),
      ...(isEndpoint && i === m - 1 ? {} : { out: [p[0] + tx, p[1] + ty] as Pt }),
    };
  });

  // Measure true deviation: original samples vs simplified curve.
  const simplifiedSamples = samplePath(out, closed, 16).map(s => s.p);
  const segCount = closed ? simplifiedSamples.length : simplifiedSamples.length - 1;
  let maxDeviation = 0;
  for (const s of samples) {
    let best = Infinity;
    for (let i = 0; i < segCount; i++) {
      best = Math.min(best, pointSegmentDistance(
        s.p, simplifiedSamples[i], simplifiedSamples[(i + 1) % simplifiedSamples.length]));
    }
    maxDeviation = Math.max(maxDeviation, best);
  }
  return {
    nodes: out,
    keptAnchors: m,
    removedAnchors: Math.max(0, nodes.length - m),
    cornerAnchors,
    maxDeviation,
    tolerance,
  };
}
export const simplifyCurve = (nodes: VectorNode[], opts: SimplifyOptions = {}): VectorNode[] =>
  simplifyCurveDetailed(nodes, opts).nodes;

/* ---------------- Smooth tool (stroke-based) ---------------- */

export interface SmoothStrokeOptions {
  /** Brush radius around the stroke. Default 60. */
  radius?: number;
  /** 0..1 pull toward the neighbour average per pass. Default 0.5. */
  strength?: number;
  /** Smoothing passes. Default 1. */
  iterations?: number;
  closed?: boolean;
}
export interface SmoothStrokeResult {
  nodes: VectorNode[];
  affectedIndices: number[];
  /** Per-anchor brush weight 0..1 (cosine falloff from the stroke). */
  weights: { index: number; weight: number; distance: number }[];
  maxMovement: number;
}
const distanceToStroke = (p: Pt, stroke: Pt[]): number => {
  if (stroke.length === 1) return dist(p, stroke[0]);
  let best = Infinity;
  for (let i = 0; i < stroke.length - 1; i++) {
    best = Math.min(best, pointSegmentDistance(p, stroke[i], stroke[i + 1]));
  }
  return best;
};

/**
 * Illustrator Smooth tool: drag `stroke` over the part of the path to
 * smooth. Anchors under the brush relax toward their neighbours'
 * midpoint, weighted by cosine falloff from the stroke; anchors outside
 * the brush are returned byte-identical. Open-path endpoints stay fixed.
 * Affected anchors get refit smooth handles; the facing handle of an
 * unaffected neighbour is refit so the join stays tangent.
 */
export function smoothStrokeDetailed(
  nodes: VectorNode[], stroke: Pt[], opts: SmoothStrokeOptions = {},
): SmoothStrokeResult {
  if (!stroke.length) throw new RangeError('Smooth stroke needs at least one point.');
  const radius = finite(opts.radius ?? 60, 'radius');
  if (radius <= 0) throw new RangeError('Smooth brush radius must be positive.');
  const strength = clamp(finite(opts.strength ?? 0.5, 'strength'), 0, 1);
  const iterations = opts.iterations ?? 1;
  if (!Number.isInteger(iterations) || iterations < 1) {
    throw new RangeError(`iterations must be a positive integer, got ${iterations}.`);
  }
  const closed = opts.closed !== false;
  const n = nodes.length;
  const weights = nodes.map((node, index) => {
    const distance = distanceToStroke([node.x, node.y], stroke);
    const weight = distance >= radius ? 0 : (1 + Math.cos(Math.PI * distance / radius)) / 2;
    return { index, weight, distance };
  });
  const affected = weights.filter(w => w.weight > 0
    && (closed || (w.index > 0 && w.index < n - 1))).map(w => w.index);
  const affectedSet = new Set(affected);

  let positions: Pt[] = nodes.map(node => [node.x, node.y]);
  const original = positions.map(p => [...p] as Pt);
  for (let pass = 0; pass < iterations; pass++) {
    const prevPositions = positions;
    positions = positions.map((p, i) => {
      if (!affectedSet.has(i)) return p;
      const prev = closed ? prevPositions[(i - 1 + n) % n] : prevPositions[i - 1];
      const next = closed ? prevPositions[(i + 1) % n] : prevPositions[i + 1];
      const target: Pt = [(prev[0] + next[0]) / 2, (prev[1] + next[1]) / 2];
      const k = strength * weights[i].weight;
      return [p[0] + (target[0] - p[0]) * k, p[1] + (target[1] - p[1]) * k];
    });
  }

  const tangentHandles = (i: number): { in: Pt; out: Pt } => {
    const prev = closed ? positions[(i - 1 + n) % n] : positions[Math.max(0, i - 1)];
    const next = closed ? positions[(i + 1) % n] : positions[Math.min(n - 1, i + 1)];
    const tx = (next[0] - prev[0]) / 6, ty = (next[1] - prev[1]) / 6;
    const p = positions[i];
    return { in: [p[0] - tx, p[1] - ty], out: [p[0] + tx, p[1] + ty] };
  };
  const out: VectorNode[] = nodes.map((node, i) => {
    if (affectedSet.has(i)) {
      const h = tangentHandles(i);
      return { x: positions[i][0], y: positions[i][1], in: h.in, out: h.out };
    }
    // Unaffected neighbour of a smoothed anchor: refit only the handle
    // facing the smoothed region; position and other handle untouched.
    const nextIdx = closed ? (i + 1) % n : i + 1;
    const prevIdx = closed ? (i - 1 + n) % n : i - 1;
    const copy: VectorNode = { ...node };
    if (affectedSet.has(nextIdx)) copy.out = tangentHandles(i).out;
    if (affectedSet.has(prevIdx)) copy.in = tangentHandles(i).in;
    return copy;
  });
  return {
    nodes: out,
    affectedIndices: affected,
    weights,
    maxMovement: Math.max(0, ...positions.map((p, i) => dist(p, original[i]))),
  };
}
export const smoothStroke = (nodes: VectorNode[], stroke: Pt[], opts: SmoothStrokeOptions = {}): VectorNode[] =>
  smoothStrokeDetailed(nodes, stroke, opts).nodes;

/* ---------------- Reshape tool (drag segment midpoint) ---------------- */

export const segmentMidpoint = (nodes: VectorNode[], segment: number, closed = true): Pt =>
  cubicPoint(segmentControls(nodes, segment, closed), 0.5);

export interface ReshapeOptions {
  closed?: boolean;
  /** How much the segment's endpoint anchors follow the drag (0..1).
   *  Handles follow by (4 − endpointWeight)/3 so the midpoint lands
   *  exactly on the drag point. Default 0.25 (bend, don't translate). */
  endpointWeight?: number;
  /** Neighbouring anchors follow with endpointWeight·decay^distance. */
  decay?: number;
  /** How many anchors beyond each endpoint are pulled along. Default 2. */
  influence?: number;
}
export interface ReshapeResult {
  nodes: VectorNode[];
  midpointBefore: Pt;
  midpointAfter: Pt;
  delta: Pt;
  /** Anchor index → fraction of delta it moved. */
  movedWeights: { index: number; weight: number }[];
}

/**
 * Illustrator Reshape tool: grab a segment and drag. The segment midpoint
 * follows the cursor exactly; endpoint anchors move a fraction, handles
 * move more (that is what bends the curve), and neighbouring anchors are
 * pulled along with decaying weight. Anchors beyond the influence range
 * are untouched.
 */
export function reshapeSegmentDetailed(
  nodes: VectorNode[], segment: number, dragTo: Pt, opts: ReshapeOptions = {},
): ReshapeResult {
  const closed = opts.closed !== false;
  const n = nodes.length;
  const maxSegment = closed ? n - 1 : n - 2;
  if (!Number.isInteger(segment) || segment < 0 || segment > maxSegment) {
    throw new RangeError(`Segment ${segment} is out of range (0..${maxSegment}).`);
  }
  finite(dragTo[0], 'dragTo x'); finite(dragTo[1], 'dragTo y');
  const endpointWeight = clamp(finite(opts.endpointWeight ?? 0.25, 'endpointWeight'), 0, 1);
  const decay = clamp(finite(opts.decay ?? 0.5, 'decay'), 0, 1);
  const influence = opts.influence ?? 2;
  if (!Number.isInteger(influence) || influence < 0) {
    throw new RangeError(`influence must be a non-negative integer, got ${influence}.`);
  }
  const seg = segmentControls(nodes, segment, closed);
  const midpointBefore = cubicPoint(seg, 0.5);
  const delta: Pt = [dragTo[0] - midpointBefore[0], dragTo[1] - midpointBefore[1]];
  const handleWeight = (4 - endpointWeight) / 3; // (2·wEnd + 6·wHandle)/8 = 1

  const startIdx = segment;
  const endIdx = closed ? (segment + 1) % n : segment + 1;
  const weightOf = new Map<number, number>();
  const setWeight = (idx: number, w: number) => {
    if (idx < 0 || idx >= n) return;
    weightOf.set(idx, Math.max(weightOf.get(idx) ?? 0, w));
  };
  setWeight(startIdx, endpointWeight);
  setWeight(endIdx, endpointWeight);
  for (let d = 1; d <= influence; d++) {
    const w = endpointWeight * decay ** d;
    setWeight(closed ? ((startIdx - d) % n + n) % n : startIdx - d, w);
    setWeight(closed ? (endIdx + d) % n : endIdx + d, w);
  }

  const shift = (p: Pt, w: number): Pt => [p[0] + delta[0] * w, p[1] + delta[1] * w];
  const out: VectorNode[] = nodes.map((node, i) => {
    const w = weightOf.get(i);
    if (w === undefined) return { ...node };
    return {
      x: node.x + delta[0] * w,
      y: node.y + delta[1] * w,
      // Non-segment handles translate with their anchor (vector preserved).
      ...(node.in ? { in: shift(node.in, w) } : {}),
      ...(node.out ? { out: shift(node.out, w) } : {}),
    };
  });
  // Segment handles move by handleWeight — synthesised from the straight
  // line when the segment had none, so a straight edge can be bent.
  const p1 = nodes[startIdx].out ?? lerpPt(seg.p0, seg.p3, 1 / 3);
  const p2 = nodes[endIdx].in ?? lerpPt(seg.p0, seg.p3, 2 / 3);
  out[startIdx] = { ...out[startIdx], out: shift(p1, handleWeight) };
  out[endIdx] = { ...out[endIdx], in: shift(p2, handleWeight) };

  return {
    nodes: out,
    midpointBefore,
    midpointAfter: segmentMidpoint(out, segment, closed),
    delta,
    movedWeights: [...weightOf.entries()]
      .map(([index, weight]) => ({ index, weight }))
      .sort((a, b) => a.index - b.index),
  };
}
export const reshapeSegment = (
  nodes: VectorNode[], segment: number, dragTo: Pt, opts: ReshapeOptions = {},
): VectorNode[] => reshapeSegmentDetailed(nodes, segment, dragTo, opts).nodes;
/** Reshape by a relative drag delta instead of an absolute point. */
export const reshapeSegmentBy = (
  nodes: VectorNode[], segment: number, delta: Pt, opts: ReshapeOptions = {},
): VectorNode[] => {
  const mid = segmentMidpoint(nodes, segment, opts.closed !== false);
  return reshapeSegment(nodes, segment, [mid[0] + delta[0], mid[1] + delta[1]], opts);
};
