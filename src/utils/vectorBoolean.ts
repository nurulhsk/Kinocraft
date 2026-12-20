export type VectorPoint = Readonly<{ x: number; y: number }>;
export type VectorPolygon = readonly VectorPoint[];
export type VectorBooleanOperation = 'union' | 'subtract' | 'intersect';

const EPS = 1e-8;
const MAX_VERTICES = 64;
const MAX_CELLS = 2048;
const MAX_PAIR_CHECKS = 150_000;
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
  if (points.some((point, i) => points.some((other, j) => i > j && near(point, other)))) {
    throw new Error('Polygon must not repeat or touch a vertex.');
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (segmentsTouch(a, b, points[j], points[(j + 1) % points.length])) {
        throw new Error('Polygon sides must not cross or touch each other.');
      }
    }
  }
  const area = signedArea(points);
  if (Math.abs(area) <= EPS) throw new Error('Polygon must enclose an area.');
  if (area < 0) points.reverse();
  for (let i = points.length - 1; i >= 0 && points.length > 3; i--) {
    const a = points[(i + points.length - 1) % points.length], b = points[i];
    const c = points[(i + 1) % points.length];
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (turn(a, b, c) === 0) {
      if (dot <= 0) throw new Error('Polygon sides must not double back.');
      points.splice(i, 1);
    }
  }
  if (points.length < 3) throw new Error('Polygon must enclose an area.');
  return points;
}
function turn(a: VectorPoint, b: VectorPoint, c: VectorPoint): -1 | 0 | 1 {
  const d = cross(a, b, c) / Math.hypot(b.x - a.x, b.y - a.y);
  return d > EPS ? 1 : d < -EPS ? -1 : 0;
}
function segmentsTouch(a: VectorPoint, b: VectorPoint, c: VectorPoint, d: VectorPoint): boolean {
  if (Math.max(a.x,b.x) + EPS < Math.min(c.x,d.x) || Math.max(c.x,d.x) + EPS < Math.min(a.x,b.x) ||
      Math.max(a.y,b.y) + EPS < Math.min(c.y,d.y) || Math.max(c.y,d.y) + EPS < Math.min(a.y,b.y)) return false;
  return turn(a,b,c) * turn(a,b,d) <= 0 && turn(c,d,a) * turn(c,d,b) <= 0;
}
function toConvexCells(points: VectorPoint[]): VectorPoint[][] {
  if (points.every((p,i) => turn(p, points[(i+1)%points.length],points[(i+2)%points.length]) > 0)) return [points];
  const remaining = [...points], cells: VectorPoint[][] = [];
  while (remaining.length > 3) {
    const i = remaining.findIndex((b, index) => {
      const a = remaining[(index+remaining.length-1)%remaining.length], c = remaining[(index+1)%remaining.length];
      return turn(a,b,c) > 0 && !remaining.some(p => p !== a && p !== b && p !== c &&
        turn(a,b,p) >= 0 && turn(b,c,p) >= 0 && turn(c,a,p) >= 0);
    });
    if (i < 0) throw new Error('Could not safely triangulate this polygon. Simplify nearly touching corners.');
    cells.push([remaining[(i+remaining.length-1)%remaining.length],remaining[i],remaining[(i+1)%remaining.length]]);
    remaining.splice(i,1);
  }
  if (signedArea(remaining) <= EPS) throw new Error('Could not safely triangulate this polygon.');
  cells.push(remaining);
  const partitionArea = cells.reduce((sum, cell) => sum + signedArea(cell), 0);
  const inputArea = signedArea(points);
  if (Math.abs(inputArea - partitionArea) > Math.max(EPS, inputArea * 1e-10)) {
    throw new Error('Could not preserve the polygon area during triangulation.');
  }
  return cells;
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

type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
function bounds(p: VectorPolygon): Bounds {
  const result = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const v of p) {
    result.minX = Math.min(result.minX,v.x); result.maxX = Math.max(result.maxX,v.x);
    result.minY = Math.min(result.minY,v.y); result.maxY = Math.max(result.maxY,v.y);
  }
  return result;
}
function mayOverlap(a: Bounds, b: Bounds): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/**
 * Compute a filled region for two simple closed straight-edge polygons.
 * Ring closure is implicit (a repeated closing point is accepted). Each returned ring
 * is counterclockwise with no repeated end point; rings have disjoint interiors.
 * Use the rings together as one fill; separate strokes expose internal partition edges.
 * An input ring cannot itself contain holes, curves, or self-intersections.
 */
export function vectorBoolean(
  operation: VectorBooleanOperation,
  left: VectorPolygon,
  right: VectorPolygon,
): VectorPoint[][] {
  if (operation !== 'union' && operation !== 'subtract' && operation !== 'intersect') throw new Error('Unsupported vector boolean operation.');
  const a = normalize(left), b = normalize(right);
  if (!mayOverlap(bounds(a),bounds(b))) return operation === 'union' ? [a,b] : operation === 'subtract' ? [a] : [];
  const source = (operation === 'union' ? toConvexCells(b) : toConvexCells(a)).map(poly=>({poly,box:bounds(poly)}));
  const cutters = (operation === 'union' ? toConvexCells(a) : toConvexCells(b)).map(poly=>({poly,box:bounds(poly)}));
  const complexityError = () => new Error('This combination is too complex. Simplify the shapes and try again.');
  let comparisons = 0;
  let touched = false;
  let cells: VectorPoint[][] = [];
  if (operation === 'intersect') {
    for (const subject of source) for (const cutter of cutters) {
      if (++comparisons > MAX_PAIR_CHECKS) throw complexityError();
      if (!mayOverlap(subject.box,cutter.box)) continue;
      const {inside} = partition(subject.poly,cutter.poly);
      if (inside.length) cells.push(inside);
      if (cells.length > MAX_CELLS) throw complexityError();
    }
    return cells;
  }
  let surviving = source;
  for (const cutter of cutters) {
    const next: typeof source = [];
    for (const subject of surviving) {
      if (++comparisons > MAX_PAIR_CHECKS) throw complexityError();
      if (!mayOverlap(subject.box,cutter.box)) {
        next.push(subject);
      } else {
        const {inside,outside} = partition(subject.poly,cutter.poly);
        if (!inside.length) next.push(subject);
        else {
          touched = true;
          for (const poly of outside) next.push({poly,box:bounds(poly)});
        }
      }
      if (next.length + Number(operation === 'union') > MAX_CELLS) throw complexityError();
    }
    surviving = next;
  }
  if (!touched) return operation === 'union' ? [a,b] : [a];
  cells = surviving.map(({poly})=>poly);
  return operation === 'union' ? [a,...cells] : cells;
}

/** Converts the decomposition into one compound SVG fill path; render without stroke. */
export function vectorBooleanFillPath(polygons: readonly VectorPolygon[]): string {
  return polygons.map(p => p.length < 3 ? '' : `M ${p.map(v => `${v.x} ${v.y}`).join(' L ')} Z`).filter(Boolean).join(' ');
}
