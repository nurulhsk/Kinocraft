export type VectorPoint = Readonly<{ x: number; y: number }>;
export type VectorPolygon = readonly VectorPoint[];
export type VectorBooleanOperation = 'union' | 'subtract' | 'intersect';

const EPS = 1e-8;
const MAX_VERTICES = 64;
const MAX_COORDINATE = 100_000;
const cross = (a: VectorPoint, b: VectorPoint, p: VectorPoint) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const near = (a: VectorPoint, b: VectorPoint) => Math.hypot(a.x - b.x, a.y - b.y) <= EPS;
function signedArea(polygon: VectorPolygon): number {
  let twice = 0;
  for (let i = 1; i + 1 < polygon.length; i++) twice += cross(polygon[0], polygon[i], polygon[i + 1]);
  return twice / 2;
}
function normalize(polygon: VectorPolygon): VectorPoint[] {
  if (polygon.length < 3 || polygon.length > MAX_VERTICES + 1 ||
      polygon.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        Math.abs(p.x) > MAX_COORDINATE || Math.abs(p.y) > MAX_COORDINATE)) {
    throw new RangeError('Expected 3–64 polygon vertices within the supported coordinate range.');
  }
  const points = polygon.map(p => ({x:p.x, y:p.y}));
  if (near(points[0], points[points.length - 1])) points.pop();
  if (points.length < 3 || points.length > MAX_VERTICES) throw new RangeError('Expected 3–64 distinct polygon vertices.');
  const area = signedArea(points);
  if (Math.abs(area) <= EPS) throw new Error('Polygon must enclose an area.');
  if (area < 0) points.reverse();
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const a = points[i], b = points[j], length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length <= EPS || points.some((point, k) => k !== i && k !== j && cross(a, b, point) / length <= EPS)) {
      throw new Error('Vector boolean requires a simple, strictly convex polygon (no repeated or collinear vertices).');
    }
  }
  return points;
}
function clip(polygon: VectorPolygon, a: VectorPoint, b: VectorPoint, side: 1 | -1): VectorPoint[] {
  if (polygon.length === 0) return [];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const distance = (p: VectorPoint) => {
    const d = side * cross(a, b, p) / length;
    return Math.abs(d) <= EPS ? 0 : d;
  };
  const output: VectorPoint[] = [];
  const add = (p: VectorPoint) => {
    if (!output.length || !near(output[output.length - 1], p)) output.push(p);
  };
  let prev = polygon[polygon.length - 1], dPrev = distance(prev);
  for (const curr of polygon) {
    const dCurr = distance(curr);
    if ((dPrev < 0 && dCurr > 0) || (dPrev > 0 && dCurr < 0)) {
      const t = dPrev / (dPrev - dCurr);
      add({x: prev.x + t * (curr.x - prev.x), y: prev.y + t * (curr.y - prev.y)});
    }
    if (dCurr >= 0) add(curr);
    prev = curr;
    dPrev = dCurr;
  }
  if (output.length > 1 && near(output[0], output[output.length - 1])) output.pop();
  if (output.length < 3 || signedArea(output) <= EPS) return [];
  // Strip straight-through vertices so output is reusable as convex input.
  for (let i = output.length - 1; i >= 0; i--) {
    if (output.length <= 3) break;
    const prev = output[(i + output.length - 1) % output.length];
    const current = output[i], next = output[(i + 1) % output.length];
    const length = Math.hypot(next.x - prev.x, next.y - prev.y);
    if (length > EPS && Math.abs(cross(prev, next, current)) / length <= EPS) output.splice(i, 1);
  }
  return signedArea(output) > EPS ? output : [];
}
function partition(subject: VectorPoint[], cutter: VectorPoint[]) {
  let inside = subject;
  const outside: VectorPoint[][] = [];
  for (let i = 0; inside.length && i < cutter.length; i++) {
    const a = cutter[i], b = cutter[(i + 1) % cutter.length];
    const piece = clip(inside, a, b, -1);
    if (piece.length) outside.push(piece);
    inside = clip(inside, a, b, 1);
  }
  return { inside, outside };
}

/**
 * Compute a filled region for two strictly convex closed straight-edge polygons.
 * Ring closure is implicit (a repeated closing point is accepted). Each returned ring
 * is counterclockwise with no repeated end point; rings have disjoint interiors.
 * Use the rings together as one fill; separate strokes expose internal partition edges.
 * Does not accept curves, concave inputs, holes, or self-intersections.
 */
export function vectorBoolean(
  operation: VectorBooleanOperation,
  left: VectorPolygon,
  right: VectorPolygon,
): VectorPoint[][] {
  const a = normalize(left), b = normalize(right);
  switch (operation) {
    case 'union': {
      const pieces = partition(b, a);
      return pieces.inside.length ? [a, ...pieces.outside] : [a, b];
    }
    case 'subtract': {
      const pieces = partition(a, b);
      return pieces.inside.length ? pieces.outside : [a];
    }
    case 'intersect': {
      const { inside } = partition(a, b);
      return inside.length ? [inside] : [];
    }
    default: throw new Error('Unsupported vector boolean operation.');
  }
}

/** Converts the decomposition into one compound SVG fill path; render without stroke. */
export function vectorBooleanFillPath(polygons: readonly VectorPolygon[]): string {
  return polygons.map(p => p.length < 3 ? '' : `M ${p.map(v => `${v.x} ${v.y}`).join(' L ')} Z`).filter(Boolean).join(' ');
}
