import { vectorBoolean, type VectorBooleanOperation, type VectorPoint } from './vectorBoolean';
import type { VectorNode, VectorPath } from './vectorForge';

/**
 * Phase 9 Illustrator-class pathfinder for curved paths. The existing
 * boolean engine works on straight-edge polygons; here each cubic contour
 * is adaptively flattened to a stated tolerance, combined, and the result
 * rings simplified back to editable node counts. Honest limit: the result
 * is a polygonal approximation of the curved boolean (tolerance reported),
 * not exact bezier boolean geometry — Illustrator's Pathfinder is exact.
 */
export interface CurvedBooleanResult {
  polygons: VectorPoint[][];
  /** Flattening tolerance in artwork units (1000x1000 canvas). */
  tolerance: number;
  flattenedVertices: [number, number];
}

type Pt = { x: number; y: number };
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distToLine = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  return len === 0 ? Math.hypot(p.x - a.x, p.y - a.y)
    : Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
};

function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, tolerance: number, out: Pt[], depth = 0): void {
  if (depth > 12 || (distToLine(p1, p0, p3) <= tolerance && distToLine(p2, p0, p3) <= tolerance)) {
    out.push(p3);
    return;
  }
  const a = mid(p0, p1), b = mid(p1, p2), c = mid(p2, p3);
  const d = mid(a, b), e = mid(b, c), f = mid(d, e);
  flattenCubic(p0, a, d, f, tolerance, out, depth + 1);
  flattenCubic(f, e, c, p3, tolerance, out, depth + 1);
}

/** Flatten one closed contour (anchors + in/out handles) to a polygon. */
export function flattenVectorContour(nodes: readonly VectorNode[], tolerance = 2): Pt[] {
  if (nodes.length < 3) throw new Error('A closed contour needs at least 3 anchors.');
  const out: Pt[] = [{ x: nodes[0].x, y: nodes[0].y }];
  for (let i = 0; i < nodes.length; i++) {
    const from = nodes[i], to = nodes[(i + 1) % nodes.length];
    const p0 = { x: from.x, y: from.y }, p3 = { x: to.x, y: to.y };
    if (!from.out && !to.in) { out.push(p3); continue; }
    const p1 = from.out ? { x: from.out[0], y: from.out[1] } : p0;
    const p2 = to.in ? { x: to.in[0], y: to.in[1] } : p3;
    flattenCubic(p0, p1, p2, p3, tolerance, out);
  }
  if (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-9) out.pop();
  return out;
}

/** Ramer–Douglas–Peucker simplification for a closed ring. */
export function simplifyRing(points: readonly Pt[], tolerance: number): Pt[] {
  if (points.length <= 4) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let farthest = -1, farthestDist = tolerance;
    for (let i = start + 1; i < end; i++) {
      const d = distToLine(points[i], points[start], points[end]);
      if (d > farthestDist) { farthestDist = d; farthest = i; }
    }
    if (farthest > 0) {
      keep[farthest] = true;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  const simplified = points.filter((_, i) => keep[i]);
  return simplified.length >= 3 ? simplified : [...points];
}

const MAX_BOOLEAN_VERTICES = 64;
const MAX_PATH_NODES = 48;

/** Pathfinder (unite / cut out / keep overlap) for two closed paths,
 * curved anchors included. Compound paths (holes) are declined honestly. */
export function curvedVectorBoolean(
  operation: VectorBooleanOperation,
  left: Pick<VectorPath, 'closed' | 'nodes' | 'contours'>,
  right: Pick<VectorPath, 'closed' | 'nodes' | 'contours'>,
): CurvedBooleanResult {
  for (const path of [left, right]) {
    if (!path.closed) throw new Error('Pathfinder needs two closed paths.');
    if (path.contours?.length) throw new Error('Pathfinder does not support compound paths with holes yet; release the compound first.');
  }
  let tolerance = 2;
  let a = flattenVectorContour(left.nodes, tolerance);
  let b = flattenVectorContour(right.nodes, tolerance);
  while ((a.length > MAX_BOOLEAN_VERTICES || b.length > MAX_BOOLEAN_VERTICES) && tolerance < 64) {
    tolerance *= 2;
    a = flattenVectorContour(left.nodes, tolerance);
    b = flattenVectorContour(right.nodes, tolerance);
  }
  if (a.length > MAX_BOOLEAN_VERTICES || b.length > MAX_BOOLEAN_VERTICES) {
    throw new Error('These curves are too detailed to combine; simplify the paths first.');
  }
  const cells = vectorBoolean(operation, a, b);
  const polygons = cells
    .map(cell => {
      let ring = simplifyRing(cell, Math.max(1, tolerance / 2));
      let simplifyTolerance = Math.max(1, tolerance / 2);
      while (ring.length > MAX_PATH_NODES && simplifyTolerance < 128) {
        simplifyTolerance *= 2;
        ring = simplifyRing(cell, simplifyTolerance);
      }
      return ring;
    })
    .filter(ring => ring.length >= 3 && ring.length <= MAX_PATH_NODES);
  if (!polygons.length) throw new Error('This operation would leave no visible shape. The drawing was not changed.');
  return { polygons, tolerance, flattenedVertices: [a.length, b.length] };
}
