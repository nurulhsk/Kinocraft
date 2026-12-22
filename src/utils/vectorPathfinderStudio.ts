import type { VectorNode } from './vectorForge';
import { vectorBoolean, type VectorPoint } from './vectorBoolean';
import { flattenNodes, widthProfileOutline, type Bounds, type Pt } from './vectorIllustratorControls';

/**
 * Vector Forge — Shape Builder / Pathfinder studio (module 2 of 6).
 *
 * Illustrator-level shape construction, flat 2D only, deterministic, no
 * external model, nothing inbuilt removed: this layer sits ON TOP of the
 * existing controls. `flattenNodes` (vectorIllustratorControls) turns bezier
 * anchors into polygons and `vectorBoolean` (vectorBoolean) is the polygon
 * engine; everything here deepens the basic union/subtract/intersect/divide/
 * merge + shapeBuilderMerge in the controls into the full Pathfinder panel,
 * Shape Builder region extraction, live-shape per-corner radii, compound
 * paths with even-odd holes, and Expand Appearance (stroke -> fill).
 *
 * Why a polygon-region model instead of returning smoothed nodes like the
 * basic `pathfinder()`? Smoothing distorts area and loses holes. Here a
 * shape is a set of exact contours (outer rings CCW, holes CW) stitched from
 * the boolean engine's disjoint cells by cancelling shared edges, so areas,
 * bounds and hole tests are exact for straight-edge artwork and a stated
 * flattening approximation for curves. `shapeNodes()` converts back to
 * editable anchors when a builder needs nodes.
 *
 * Stacking convention (everywhere): shape arrays are BACK to FRONT —
 * index 0 is the backmost/bottom object, the last index is frontmost/top,
 * matching Illustrator's stacking order read bottom-up.
 */

export type { Bounds, Pt };
export type Ring = VectorPoint[];

/* ------------------------------------------------------------------ */
/* Shape model                                                         */
/* ------------------------------------------------------------------ */

/** Anything a builder can hand in: anchors, a polygon, or contours. */
export interface PathfinderInput {
  id?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** Closed bezier anchors (flattened via flattenNodes). */
  nodes?: VectorNode[];
  /** One straight-edge ring. */
  polygon?: readonly VectorPoint[];
  /** Several rings; holes are detected by nesting, orientation fixed. */
  contours?: readonly (readonly VectorPoint[])[];
}

/** A resolved shape: exact contours, outer CCW / holes CW, even-odd fill. */
export interface PathfinderShape {
  id: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  contours: Ring[];
  fillRule: 'evenodd';
}

const EPS = 1e-9;
const key = (p: VectorPoint) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;

/** Signed area: positive = CCW (in y-down artwork coords, still algebraic). */
export function polygonArea(ring: readonly VectorPoint[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    twice += p.x * q.y - q.x * p.y;
  }
  return twice / 2;
}

/** Net filled area of contours (holes subtract via their CW sign). */
export const contoursArea = (contours: readonly (readonly VectorPoint[])[]): number =>
  contours.reduce((sum, ring) => sum + polygonArea(ring), 0);

export const shapeArea = (shape: PathfinderShape): number => contoursArea(shape.contours);

export function ringBounds(ring: readonly VectorPoint[]): Bounds {
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function shapeBounds(shape: PathfinderShape): Bounds {
  const all = shape.contours.flat();
  if (!all.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return ringBounds(all);
}

export const boundsArea = (b: Bounds): number =>
  Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxY - b.minY);

/** Ray-cast point-in-ring (boundary counts as inside). */
export function pointInRing(ring: readonly VectorPoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    // On-segment check so shared edges hit-test deterministically.
    const cross = (x - b.x) * (a.y - b.y) - (y - b.y) * (a.x - b.x);
    if (Math.abs(cross) <= 1e-7 &&
        x >= Math.min(a.x, b.x) - EPS && x <= Math.max(a.x, b.x) + EPS &&
        y >= Math.min(a.y, b.y) - EPS && y <= Math.max(a.y, b.y) + EPS) return true;
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Even-odd containment across all contours (holes excluded, islands in). */
export function shapeContainsPoint(shape: PathfinderShape, x: number, y: number): boolean {
  let crossings = 0;
  for (const ring of shape.contours) if (pointInRing(ring, x, y)) crossings++;
  return crossings % 2 === 1;
}

/**
 * Clean a ring for the boolean engine: drop the repeated closing point,
 * consecutive duplicates and collinear vertices. This matters because
 * flattenNodes subdivides straight edges into collinear points, which the
 * engine rightly rejects as touching sides.
 */
export function cleanPolygon(ring: readonly VectorPoint[]): Ring {
  let pts: Ring = [];
  for (const p of ring) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Polygon points must be finite.');
    if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 1e-7) {
      pts.push({ x: p.x, y: p.y });
    }
  }
  if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 1e-7) pts.pop();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) || 1;
      if (Math.abs(cross) / scale <= 1e-9) { pts.splice(i, 1); changed = true; break; }
    }
  }
  if (pts.length < 3 || Math.abs(polygonArea(pts)) <= EPS) {
    throw new Error('A closed shape needs at least 3 non-collinear points enclosing an area.');
  }
  return pts;
}

/** Ramer–Douglas–Peucker for a closed ring (keeps boolean inputs ≤64 pts). */
export function simplifyPolygon(ring: readonly VectorPoint[], tolerance: number): Ring {
  const pts = cleanPolygon(ring);
  if (pts.length <= 4 || tolerance <= 0) return pts;
  const distToLine = (p: VectorPoint, a: VectorPoint, b: VectorPoint) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return len === 0 ? Math.hypot(p.x - a.x, p.y - a.y)
      : Math.abs((b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x) / len;
  };
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let farthest = -1, farthestDist = tolerance;
    for (let i = start + 1; i < end; i++) {
      const d = distToLine(pts[i], pts[start], pts[end]);
      if (d > farthestDist) { farthestDist = d; farthest = i; }
    }
    if (farthest > 0) { keep[farthest] = true; stack.push([start, farthest], [farthest, end]); }
  }
  const out = pts.filter((_, i) => keep[i]);
  return out.length >= 3 ? cleanPolygon(out) : pts;
}

/** Fit a ring into the boolean engine's 64-vertex budget by simplifying. */
function booleanReady(ring: readonly VectorPoint[]): Ring {
  let pts = cleanPolygon(ring);
  let tolerance = 0.5;
  while (pts.length > 60 && tolerance < 256) {
    pts = simplifyPolygon(pts, tolerance);
    tolerance *= 2;
  }
  if (pts.length > 64) throw new Error('This shape is too detailed to combine; simplify it first.');
  return pts;
}

/** Anchors -> exact polygon (flattenNodes + collinear cleanup). */
export const nodesToPolygon = (nodes: VectorNode[]): Ring =>
  cleanPolygon(flattenNodes(nodes, true));

/** Ring -> editable corner anchors (no smoothing: geometry is preserved). */
export const polygonToNodes = (ring: readonly VectorPoint[]): VectorNode[] =>
  ring.map(p => ({ x: p.x, y: p.y }));

export const shapeNodes = (shape: PathfinderShape): VectorNode[][] =>
  shape.contours.map(polygonToNodes);

/** Nesting depth of each ring: 0 = outer, 1 = hole, 2 = island, … */
export function contourDepths(contours: readonly (readonly VectorPoint[])[]): number[] {
  return contours.map((ring, i) => contours.reduce((depth, other, j) =>
    j !== i && pointInRing(other, ring[0].x, ring[0].y) ? depth + 1 : depth, 0));
}

/** Orient rings outer-CCW / hole-CW by nesting depth (even-odd safe). */
export function orientContours(contours: readonly (readonly VectorPoint[])[]): Ring[] {
  const cleaned = contours.map(cleanPolygon);
  const depths = contourDepths(cleaned);
  return cleaned.map((ring, i) => {
    const wantPositive = depths[i] % 2 === 0;
    return (polygonArea(ring) > 0) === wantPositive ? ring : [...ring].reverse();
  });
}

let autoId = 0;
/** Resolve any input form into a PathfinderShape with oriented contours. */
export function toPathfinderShape(input: PathfinderInput): PathfinderShape {
  const contours = input.contours?.length ? orientContours(input.contours)
    : input.polygon ? orientContours([input.polygon])
    : input.nodes ? orientContours([nodesToPolygon(input.nodes)])
    : (() => { throw new Error('A shape needs nodes, a polygon, or contours.'); })();
  return {
    id: input.id ?? `shape-${++autoId}`,
    fill: input.fill ?? '#000000',
    stroke: input.stroke ?? 'none',
    strokeWidth: input.strokeWidth ?? 0,
    contours,
    fillRule: 'evenodd',
  };
}

const makeShape = (id: string, paint: { fill: string; stroke: string; strokeWidth: number },
  contours: Ring[]): PathfinderShape =>
  ({ id, fill: paint.fill, stroke: paint.stroke, strokeWidth: paint.strokeWidth, contours, fillRule: 'evenodd' });

const paintOf = (s: PathfinderShape) => ({ fill: s.fill, stroke: s.stroke, strokeWidth: s.strokeWidth });
const noStroke = (s: PathfinderShape) => ({ fill: s.fill, stroke: 'none', strokeWidth: 0 });

/* ------------------------------------------------------------------ */
/* Region algebra on boolean cells                                     */
/* ------------------------------------------------------------------ */

/**
 * A region is a list of disjoint positive-area cells (the boolean engine's
 * native output). All panel operations are expressed in this algebra, then
 * stitched back into outline contours for the returned shapes.
 */
type Cells = Ring[];
const MAX_CELLS = 4096;

function guardCells(cells: Cells): Cells {
  if (cells.length > MAX_CELLS) throw new Error('This combination is too complex. Simplify the shapes and try again.');
  return cells.filter(c => c.length >= 3 && Math.abs(polygonArea(c)) > 1e-7);
}

/** Shape -> cells: outer rings minus hole rings, islands added back. */
export function shapeToCells(shape: PathfinderShape): Cells {
  const depths = contourDepths(shape.contours);
  let cells: Cells = [];
  shape.contours.forEach((ring, i) => {
    if (depths[i] % 2 === 1) return; // holes handled by subtraction below
    cells = unionCells(cells, [booleanReady(ring)]);
  });
  shape.contours.forEach((ring, i) => {
    if (depths[i] % 2 === 0) return;
    cells = subtractCells(cells, [booleanReady(ring)]);
  });
  return guardCells(cells);
}

export function unionCells(a: Cells, b: Cells): Cells {
  let out = [...a];
  for (const cell of b) {
    // Add only the part of `cell` not already covered.
    let rest: Cells = [cell];
    for (const existing of out) {
      rest = rest.flatMap(r => vectorBoolean('subtract', booleanReady(r), booleanReady(existing)));
      if (!rest.length) break;
    }
    out = guardCells([...out, ...rest]);
  }
  return out;
}

export function subtractCells(a: Cells, b: Cells): Cells {
  let out = [...a];
  for (const cutter of b) {
    out = guardCells(out.flatMap(cell =>
      vectorBoolean('subtract', booleanReady(cell), booleanReady(cutter))));
    if (!out.length) break;
  }
  return out;
}

export function intersectCells(a: Cells, b: Cells): Cells {
  const out: Cells = [];
  for (const x of a) for (const y of b) {
    out.push(...vectorBoolean('intersect', booleanReady(x), booleanReady(y)));
  }
  return guardCells(out);
}

export const xorCells = (a: Cells, b: Cells): Cells =>
  guardCells([...subtractCells(a, b), ...subtractCells(b, a)]);

export const cellsArea = (cells: Cells): number =>
  cells.reduce((sum, c) => sum + Math.abs(polygonArea(c)), 0);

/**
 * Stitch disjoint cells into true outline contours: split every edge at
 * T-junction vertices, cancel opposite edge pairs (shared internal edges),
 * then walk the remaining directed edges keeping the filled face on the
 * left. Holes come out CW, separate islands as separate rings, and shapes
 * touching at a point stay separate. Falls back to the raw cells if the
 * stitched area ever disagrees with the cell area.
 */
export function stitchCells(cells: Cells): Ring[] {
  const positive = guardCells(cells).map(c => polygonArea(c) > 0 ? c : [...c].reverse());
  if (!positive.length) return [];
  const vertices = positive.flat();
  type Edge = { a: VectorPoint; b: VectorPoint };
  const split: Edge[] = [];
  for (const ring of positive) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      if (len2 <= EPS) continue;
      const ts = [0, 1];
      for (const v of vertices) {
        const t = ((v.x - a.x) * dx + (v.y - a.y) * dy) / len2;
        if (t <= 1e-9 || t >= 1 - 1e-9) continue;
        const px = a.x + t * dx, py = a.y + t * dy;
        if (Math.hypot(v.x - px, v.y - py) <= 1e-7) ts.push(t);
      }
      ts.sort((x, y) => x - y);
      for (let s = 0; s + 1 < ts.length; s++) {
        if (ts[s + 1] - ts[s] <= 1e-9) continue;
        split.push({
          a: { x: a.x + ts[s] * dx, y: a.y + ts[s] * dy },
          b: { x: a.x + ts[s + 1] * dx, y: a.y + ts[s + 1] * dy },
        });
      }
    }
  }
  // Cancel reverse pairs (internal shared edges).
  const edgeMap = new Map<string, Edge>();
  for (const e of split) {
    const fwd = `${key(e.a)}>${key(e.b)}`, rev = `${key(e.b)}>${key(e.a)}`;
    if (edgeMap.has(rev)) edgeMap.delete(rev);
    else edgeMap.set(fwd, e);
  }
  const edges = [...edgeMap.values()];
  const outgoing = new Map<string, Edge[]>();
  for (const e of edges) {
    const k = key(e.a);
    outgoing.set(k, [...(outgoing.get(k) ?? []), e]);
  }
  const used = new Set<Edge>();
  const rings: Ring[] = [];
  for (const start of edges) {
    if (used.has(start)) continue;
    const ring: Ring = [{ ...start.a }];
    let edge: Edge | undefined = start;
    let guard = edges.length + 2;
    while (edge && !used.has(edge) && guard-- > 0) {
      used.add(edge);
      ring.push({ ...edge.b });
      if (key(edge.b) === key(start.a)) { edge = undefined; break; }
      const candidates: Edge[] = (outgoing.get(key(edge.b)) ?? []).filter(e => !used.has(e));
      if (!candidates.length) { edge = undefined; break; }
      if (candidates.length === 1) { edge = candidates[0]; continue; }
      // Pinch vertex: pick the outgoing edge next clockwise from the
      // reverse of the incoming direction — keeps faces separate.
      const reverse = Math.atan2(edge.a.y - edge.b.y, edge.a.x - edge.b.x);
      let best = candidates[0], bestDelta = Infinity;
      for (const c of candidates) {
        const angle = Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x);
        let delta = reverse - angle;
        while (delta <= 0) delta += Math.PI * 2;
        while (delta > Math.PI * 2) delta -= Math.PI * 2;
        if (delta < bestDelta) { bestDelta = delta; best = c; }
      }
      edge = best;
    }
    if (ring.length > 1 && key(ring[0]) === key(ring[ring.length - 1])) ring.pop();
    if (ring.length >= 3 && Math.abs(polygonArea(ring)) > 1e-7) {
      try { rings.push(cleanPolygon(ring)); } catch { rings.push(ring); }
    }
  }
  const stitchedArea = contoursArea(rings);
  const cellArea = cellsArea(positive);
  if (!rings.length || Math.abs(stitchedArea - cellArea) > Math.max(1e-4, cellArea * 1e-6)) {
    return positive;
  }
  return rings;
}

/** Cells -> one shape with stitched contours (empty cells -> no shape). */
function cellsToShape(id: string, paint: { fill: string; stroke: string; strokeWidth: number },
  cells: Cells): PathfinderShape[] {
  const clean = guardCells(cells);
  return clean.length ? [makeShape(id, paint, stitchCells(clean))] : [];
}

/* ------------------------------------------------------------------ */
/* Pathfinder panel                                                    */
/* ------------------------------------------------------------------ */

export type PathfinderPanelOp =
  | 'unite' | 'minus-front' | 'intersect' | 'exclude'           // Shape Modes
  | 'divide' | 'trim' | 'merge' | 'crop' | 'outline' | 'minus-back'; // Pathfinders

/** Panel metadata in Illustrator's layout order, for UI integration. */
export const PATHFINDER_PANEL: readonly { op: PathfinderPanelOp; label: string; group: 'shape-modes' | 'pathfinders' }[] = [
  { op: 'unite', label: 'Unite', group: 'shape-modes' },
  { op: 'minus-front', label: 'Minus Front', group: 'shape-modes' },
  { op: 'intersect', label: 'Intersect', group: 'shape-modes' },
  { op: 'exclude', label: 'Exclude', group: 'shape-modes' },
  { op: 'divide', label: 'Divide', group: 'pathfinders' },
  { op: 'trim', label: 'Trim', group: 'pathfinders' },
  { op: 'merge', label: 'Merge', group: 'pathfinders' },
  { op: 'crop', label: 'Crop', group: 'pathfinders' },
  { op: 'outline', label: 'Outline', group: 'pathfinders' },
  { op: 'minus-back', label: 'Minus Back', group: 'pathfinders' },
];

const resolveAll = (inputs: PathfinderInput[], op: string): PathfinderShape[] => {
  if (inputs.length < 2) throw new Error(`Pathfinder ${op} needs at least two shapes.`);
  return inputs.map(toPathfinderShape);
};

/** Unite: one silhouette of all shapes; paint from the frontmost object. */
export function pathfinderUnite(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Unite');
  let cells: Cells = [];
  for (const s of shapes) cells = unionCells(cells, shapeToCells(s));
  return cellsToShape('unite', paintOf(shapes[shapes.length - 1]), cells);
}

/**
 * Minus Front: every front object cuts the backmost object; the cutters
 * disappear and the result keeps the backmost object's paint.
 */
export function pathfinderMinusFront(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Minus Front');
  let cells = shapeToCells(shapes[0]);
  for (const cutter of shapes.slice(1)) cells = subtractCells(cells, shapeToCells(cutter));
  return cellsToShape('minus-front', paintOf(shapes[0]), cells);
}

/**
 * Minus Back: the back objects are subtracted from the frontmost object;
 * the result keeps the frontmost object's paint.
 */
export function pathfinderMinusBack(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Minus Back');
  const front = shapes[shapes.length - 1];
  let cells = shapeToCells(front);
  for (const cutter of shapes.slice(0, -1)) cells = subtractCells(cells, shapeToCells(cutter));
  return cellsToShape('minus-back', paintOf(front), cells);
}

/** Intersect: only the area common to every shape; frontmost paint. */
export function pathfinderIntersect(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Intersect');
  let cells = shapeToCells(shapes[0]);
  for (const s of shapes.slice(1)) {
    cells = intersectCells(cells, shapeToCells(s));
    if (!cells.length) break;
  }
  return cellsToShape('intersect', paintOf(shapes[shapes.length - 1]), cells);
}

/**
 * Exclude: area covered by an ODD number of shapes (symmetric difference;
 * for two shapes, everything except the overlap). Frontmost paint.
 */
export function pathfinderExclude(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Exclude');
  let cells: Cells = [];
  for (const s of shapes) cells = xorCells(cells, shapeToCells(s));
  return cellsToShape('exclude', paintOf(shapes[shapes.length - 1]), cells);
}

/* ---------------- Shape Builder regions (also powers Divide) ------- */

export interface ShapeBuilderRegion {
  /** Stable index within the extraction. */
  index: number;
  /** Indices (back-to-front input order) of shapes covering this region. */
  members: number[];
  memberIds: string[];
  /** Assigned fill: frontmost covering shape by default. */
  fill: string;
  contours: Ring[];
  area: number;
  bounds: Bounds;
  /** Area-weighted centroid — label / hit-test anchor. */
  centroid: Pt;
}

export interface RegionOptions { fillFrom?: 'frontmost' | 'backmost' }

function regionFromCells(index: number, members: number[], shapes: PathfinderShape[],
  cells: Cells, options: RegionOptions): ShapeBuilderRegion {
  const contours = stitchCells(cells);
  let cx = 0, cy = 0, total = 0;
  for (const cell of cells) {
    const a = Math.abs(polygonArea(cell));
    // Polygon centroid (signed-area formula), area-weighted across cells.
    let crossSum = 0, xSum = 0, ySum = 0;
    for (let i = 0; i < cell.length; i++) {
      const p = cell[i], q = cell[(i + 1) % cell.length];
      const cross = p.x * q.y - q.x * p.y;
      crossSum += cross; xSum += (p.x + q.x) * cross; ySum += (p.y + q.y) * cross;
    }
    const signed = crossSum / 2;
    if (Math.abs(signed) > EPS) {
      cx += (xSum / (6 * signed)) * a;
      cy += (ySum / (6 * signed)) * a;
      total += a;
    }
  }
  const paintShape = options.fillFrom === 'backmost'
    ? shapes[members[0]] : shapes[members[members.length - 1]];
  return {
    index,
    members: [...members],
    memberIds: members.map(m => shapes[m].id),
    fill: paintShape.fill,
    contours,
    area: contoursArea(contours),
    bounds: ringBounds(contours.flat()),
    centroid: total > 0 ? [cx / total, cy / total] : [0, 0],
  };
}

/**
 * Shape Builder region extraction: every atomic region of the overlapping
 * shapes — each maximal area covered by one exact set of shapes — with its
 * fill assigned from the frontmost (or backmost) covering shape. Regions
 * are disjoint and their areas sum to the union area. This is the face set
 * Illustrator's Shape Builder tool highlights as you hover/drag.
 */
export function shapeBuilderRegions(inputs: PathfinderInput[],
  options: RegionOptions = {}): ShapeBuilderRegion[] {
  if (!inputs.length) throw new Error('Shape Builder needs at least one shape.');
  const shapes = inputs.map(toPathfinderShape);
  let regions: { members: number[]; cells: Cells }[] =
    [{ members: [0], cells: shapeToCells(shapes[0]) }];
  for (let i = 1; i < shapes.length; i++) {
    const shapeCells = shapeToCells(shapes[i]);
    const next: typeof regions = [];
    let uncovered = shapeCells;
    for (const region of regions) {
      const inside = intersectCells(region.cells, shapeCells);
      const outside = subtractCells(region.cells, shapeCells);
      if (outside.length) next.push({ members: region.members, cells: outside });
      if (inside.length) next.push({ members: [...region.members, i], cells: inside });
      uncovered = subtractCells(uncovered, region.cells);
    }
    if (uncovered.length) next.push({ members: [i], cells: uncovered });
    regions = next.filter(r => cellsArea(r.cells) > 1e-7);
    if (regions.length > 512) throw new Error('Too many overlapping regions. Simplify the shapes and try again.');
  }
  return regions
    .sort((a, b) => a.members.join(',').localeCompare(b.members.join(',')))
    .map((r, index) => regionFromCells(index, r.members, shapes, r.cells, options));
}

/** The region under a point (Shape Builder hover), or undefined. */
export function shapeBuilderRegionAt(regions: ShapeBuilderRegion[], x: number, y: number):
  ShapeBuilderRegion | undefined {
  return regions.find(r => {
    let crossings = 0;
    for (const ring of r.contours) if (pointInRing(ring, x, y)) crossings++;
    return crossings % 2 === 1;
  });
}

export type ShapeBuilderAction =
  | { type: 'merge'; fill?: string }   // drag across regions -> one shape
  | { type: 'delete' }                 // Alt-click regions -> remove them
  | { type: 'recolor'; fill: string }; // click with a fill -> reassign

/**
 * Apply a Shape Builder gesture to selected regions. Unselected regions
 * survive as individual shapes; merge unites the selected into one shape
 * (fill: explicit, else frontmost selected region's), delete drops them,
 * recolor reassigns their fill (merged if they touch, via union contours).
 */
export function shapeBuilderApply(regions: ShapeBuilderRegion[], selected: number[],
  action: ShapeBuilderAction): PathfinderShape[] {
  const chosen = new Set(selected);
  for (const i of chosen) {
    if (!regions[i]) throw new Error(`No Shape Builder region at index ${i}.`);
  }
  const out: PathfinderShape[] = [];
  regions.forEach((region, i) => {
    if (chosen.has(i)) return;
    out.push(makeShape(`region-${i}`, { fill: region.fill, stroke: 'none', strokeWidth: 0 }, region.contours));
  });
  if (action.type === 'delete' || !chosen.size) return out;
  let cells: Cells = [];
  for (const i of [...chosen].sort((a, b) => a - b)) {
    const regionShape = makeShape(`region-${i}`,
      { fill: regions[i].fill, stroke: 'none', strokeWidth: 0 }, regions[i].contours);
    cells = unionCells(cells, shapeToCells(regionShape));
  }
  const fill = action.type === 'recolor' ? action.fill
    : action.fill ?? regions[Math.max(...chosen)].fill;
  return [...out, ...cellsToShape(
    action.type === 'merge' ? 'shape-builder-merge' : 'shape-builder-recolor',
    { fill, stroke: 'none', strokeWidth: 0 }, cells)];
}

/**
 * Divide: cut every shape at every intersection into atomic pieces, each
 * keeping the fill of the frontmost shape covering it; strokes removed.
 */
export function pathfinderDivide(inputs: PathfinderInput[],
  options: RegionOptions = {}): PathfinderShape[] {
  resolveAll(inputs, 'Divide');
  return shapeBuilderRegions(inputs, options).map(region =>
    makeShape(`divide-${region.index}`,
      { fill: region.fill, stroke: 'none', strokeWidth: 0 }, region.contours));
}

/**
 * Trim: each shape keeps only the part not hidden by shapes in front of
 * it, keeping its own fill (same fills are NOT merged); strokes removed.
 * Output stays back-to-front; fully hidden shapes disappear.
 */
export function pathfinderTrim(inputs: PathfinderInput[]): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Trim');
  const out: PathfinderShape[] = [];
  shapes.forEach((shape, i) => {
    let cells = shapeToCells(shape);
    for (const front of shapes.slice(i + 1)) cells = subtractCells(cells, shapeToCells(front));
    out.push(...cellsToShape(`trim-${shape.id}`, noStroke(shape), cells));
  });
  return out;
}

/**
 * Merge: like Trim, then pieces of the same fill that touch are united
 * into one shape (disjoint same-fill pieces stay separate shapes);
 * strokes removed.
 */
export function pathfinderMerge(inputs: PathfinderInput[]): PathfinderShape[] {
  const trimmed = pathfinderTrim(inputs);
  const byFill = new Map<string, PathfinderShape[]>();
  for (const shape of trimmed) byFill.set(shape.fill, [...(byFill.get(shape.fill) ?? []), shape]);
  const out: PathfinderShape[] = [];
  for (const [fill, group] of byFill) {
    let cells: Cells = [];
    for (const shape of group) cells = unionCells(cells, shapeToCells(shape));
    // One shape per stitched outline ring group: outer ring + its holes.
    const contours = stitchCells(cells);
    const depths = contourDepths(contours);
    const used = new Set<number>();
    contours.forEach((ring, i) => {
      if (depths[i] % 2 === 1 || used.has(i)) return;
      const mine: Ring[] = [ring];
      used.add(i);
      contours.forEach((hole, j) => {
        if (depths[j] % 2 === 1 && !used.has(j) && pointInRing(ring, hole[0].x, hole[0].y)) {
          mine.push(hole); used.add(j);
        }
      });
      out.push(makeShape(`merge-${fill}-${out.length}`,
        { fill, stroke: 'none', strokeWidth: 0 }, mine));
    });
    // Any hole whose outer was not found (shouldn't happen) still ships.
    contours.forEach((ring, i) => {
      if (!used.has(i)) out.push(makeShape(`merge-${fill}-${out.length}`,
        { fill, stroke: 'none', strokeWidth: 0 }, [ring]));
    });
  }
  return out;
}

/**
 * Crop: the frontmost shape is the cropping boundary; every shape behind
 * it is clipped to that boundary keeping its own fill, strokes removed,
 * and the boundary shape itself disappears. `maskIndex` crops with a
 * different shape instead (all others are clipped, back-to-front kept).
 */
export function pathfinderCrop(inputs: PathfinderInput[],
  options: { maskIndex?: number } = {}): PathfinderShape[] {
  const shapes = resolveAll(inputs, 'Crop');
  const maskIndex = options.maskIndex ?? shapes.length - 1;
  if (!shapes[maskIndex]) throw new Error(`No crop shape at index ${maskIndex}.`);
  const mask = shapeToCells(shapes[maskIndex]);
  const out: PathfinderShape[] = [];
  shapes.forEach((shape, i) => {
    if (i === maskIndex) return;
    const cells = intersectCells(shapeToCells(shape), mask);
    out.push(...cellsToShape(`crop-${shape.id}`, noStroke(shape), cells));
  });
  return out;
}

/**
 * Outline: divide at every intersection, then each piece becomes an
 * unfilled stroked outline whose stroke colour is the piece's fill
 * (Illustrator's wireframe-style Pathfinder Outline).
 */
export function pathfinderOutline(inputs: PathfinderInput[],
  options: { strokeWidth?: number } = {}): PathfinderShape[] {
  resolveAll(inputs, 'Outline');
  return shapeBuilderRegions(inputs).map(region =>
    makeShape(`outline-${region.index}`,
      { fill: 'none', stroke: region.fill, strokeWidth: options.strokeWidth ?? 1 },
      region.contours));
}

/** Dispatch any panel operation by name (UI / PulseCut integration point). */
export function pathfinderPanelOperation(op: PathfinderPanelOp,
  inputs: PathfinderInput[]): PathfinderShape[] {
  switch (op) {
    case 'unite': return pathfinderUnite(inputs);
    case 'minus-front': return pathfinderMinusFront(inputs);
    case 'minus-back': return pathfinderMinusBack(inputs);
    case 'intersect': return pathfinderIntersect(inputs);
    case 'exclude': return pathfinderExclude(inputs);
    case 'divide': return pathfinderDivide(inputs);
    case 'trim': return pathfinderTrim(inputs);
    case 'merge': return pathfinderMerge(inputs);
    case 'crop': return pathfinderCrop(inputs);
    case 'outline': return pathfinderOutline(inputs);
  }
}

/* ------------------------------------------------------------------ */
/* Live shapes: per-corner radius                                      */
/* ------------------------------------------------------------------ */

export type CornerName = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left';
export type CornerStyle = 'round' | 'inverted' | 'chamfer';
export interface CornerSpec { radius: number; style: CornerStyle }

/**
 * A live rectangle: width/height and each corner's radius+style stay
 * editable (Illustrator live corners) instead of being baked into anchors.
 * Radii are clamped so adjacent corners never overlap along a side.
 */
export interface LiveRectangle {
  x: number; y: number; width: number; height: number;
  corners: Record<CornerName, CornerSpec>;
}

const CORNER_ORDER: CornerName[] = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

function clampCorners(width: number, height: number,
  corners: Record<CornerName, CornerSpec>): Record<CornerName, CornerSpec> {
  const out = { ...corners };
  for (const name of CORNER_ORDER) {
    const radius = out[name].radius;
    if (!Number.isFinite(radius) || radius < 0) {
      throw new Error(`Corner radius must be a non-negative number, got ${radius}.`);
    }
    out[name] = { ...out[name], radius: Math.min(radius, width, height) };
  }
  // Adjacent radii sharing a side scale down proportionally if they overlap.
  const sides: [CornerName, CornerName, number][] = [
    ['top-left', 'top-right', width], ['top-right', 'bottom-right', height],
    ['bottom-right', 'bottom-left', width], ['bottom-left', 'top-left', height],
  ];
  for (const [a, b, side] of sides) {
    const sum = out[a].radius + out[b].radius;
    if (sum > side && sum > 0) {
      out[a] = { ...out[a], radius: out[a].radius * side / sum };
      out[b] = { ...out[b], radius: out[b].radius * side / sum };
    }
  }
  return out;
}

export function makeLiveRectangle(x: number, y: number, width: number, height: number,
  radius: number | Partial<Record<CornerName, number | CornerSpec>> = 0): LiveRectangle {
  if (!(width > 0) || !(height > 0)) throw new Error('A live rectangle needs positive width and height.');
  const corners = {} as Record<CornerName, CornerSpec>;
  for (const name of CORNER_ORDER) {
    const spec = typeof radius === 'number' ? radius : radius[name] ?? 0;
    corners[name] = typeof spec === 'number' ? { radius: spec, style: 'round' } : { ...spec };
  }
  return { x, y, width, height, corners: clampCorners(width, height, corners) };
}

/** Drag one corner widget (or 'all' with Alt) — returns a new live shape. */
export function setCornerRadius(live: LiveRectangle, corner: CornerName | 'all',
  radius: number, style?: CornerStyle): LiveRectangle {
  const corners = { ...live.corners };
  for (const name of corner === 'all' ? CORNER_ORDER : [corner]) {
    corners[name] = { radius, style: style ?? corners[name].style };
  }
  return { ...live, corners: clampCorners(live.width, live.height, corners) };
}

/** Resize keeps corner radii live (re-clamped), like Illustrator. */
export function resizeLiveRectangle(live: LiveRectangle, width: number, height: number): LiveRectangle {
  if (!(width > 0) || !(height > 0)) throw new Error('A live rectangle needs positive width and height.');
  return { ...live, width, height, corners: clampCorners(width, height, live.corners) };
}

const KAPPA = 0.5522847498307936;

/**
 * Bake a live rectangle to anchors. Round corners use kappa bezier arcs,
 * chamfer is a straight cut, inverted is a concave arc centred on the
 * corner point. Corner order starts at top-left, clockwise in y-down.
 */
export function liveRectangleNodes(live: LiveRectangle): VectorNode[] {
  const { x, y, width: w, height: h, corners } = live;
  // Per corner: corner point, unit vectors toward the two adjacent corners.
  const defs: { name: CornerName; c: Pt; u: Pt; v: Pt }[] = [
    { name: 'top-left', c: [x, y], u: [0, 1], v: [1, 0] },
    { name: 'top-right', c: [x + w, y], u: [-1, 0], v: [0, 1] },
    { name: 'bottom-right', c: [x + w, y + h], u: [0, -1], v: [-1, 0] },
    { name: 'bottom-left', c: [x, y + h], u: [1, 0], v: [0, -1] },
  ];
  const nodes: VectorNode[] = [];
  for (const { name, c, u, v } of defs) {
    const { radius: r, style } = corners[name];
    if (r <= EPS) { nodes.push({ x: c[0], y: c[1] }); continue; }
    const p1: Pt = [c[0] + u[0] * r, c[1] + u[1] * r]; // entry tangent point
    const p2: Pt = [c[0] + v[0] * r, c[1] + v[1] * r]; // exit tangent point
    if (style === 'chamfer') {
      nodes.push({ x: p1[0], y: p1[1] }, { x: p2[0], y: p2[1] });
    } else if (style === 'round') {
      // Arc centre inset by r from both sides; handles along the sides.
      nodes.push(
        { x: p1[0], y: p1[1], out: [p1[0] - u[0] * KAPPA * r, p1[1] - u[1] * KAPPA * r] },
        { x: p2[0], y: p2[1], in: [p2[0] - v[0] * KAPPA * r, p2[1] - v[1] * KAPPA * r] },
      );
    } else {
      // Inverted: concave quarter arc centred ON the corner point, so
      // handles point away from the corner along each side direction.
      nodes.push(
        { x: p1[0], y: p1[1], out: [p1[0] + v[0] * KAPPA * r, p1[1] + v[1] * KAPPA * r] },
        { x: p2[0], y: p2[1], in: [p2[0] + u[0] * KAPPA * r, p2[1] + u[1] * KAPPA * r] },
      );
    }
  }
  return nodes;
}

export const liveRectanglePolygon = (live: LiveRectangle): Ring =>
  nodesToPolygon(liveRectangleNodes(live));

export const liveRectangleShape = (live: LiveRectangle, paint: Partial<PathfinderInput> = {}): PathfinderShape =>
  toPathfinderShape({ ...paint, polygon: liveRectanglePolygon(live) });

/**
 * Per-vertex corner radii for any polygon (live corners on a drawn path):
 * each vertex is cut back along its edges by r / tan(θ/2), clamped to half
 * of each adjacent edge, and joined with a round / chamfer / inverted arc.
 * `radii` is one number, or one entry per vertex.
 */
export function roundPolygonCorners(polygon: readonly VectorPoint[],
  radii: number | (number | CornerSpec)[]): VectorNode[] {
  const pts = cleanPolygon(polygon);
  const n = pts.length;
  const specAt = (i: number): CornerSpec => {
    const raw = typeof radii === 'number' ? radii : radii[i] ?? 0;
    const spec = typeof raw === 'number' ? { radius: raw, style: 'round' as CornerStyle } : raw;
    if (!Number.isFinite(spec.radius) || spec.radius < 0) {
      throw new Error(`Corner radius must be a non-negative number, got ${spec.radius}.`);
    }
    return spec;
  };
  const nodes: VectorNode[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const { radius, style } = specAt(i);
    const toPrev: Pt = [prev.x - cur.x, prev.y - cur.y];
    const toNext: Pt = [next.x - cur.x, next.y - cur.y];
    const lenPrev = Math.hypot(...toPrev) || 1, lenNext = Math.hypot(...toNext) || 1;
    const u: Pt = [toPrev[0] / lenPrev, toPrev[1] / lenPrev];
    const v: Pt = [toNext[0] / lenNext, toNext[1] / lenNext];
    const cosTheta = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]));
    const theta = Math.acos(cosTheta);
    if (radius <= EPS || theta <= EPS || Math.PI - theta <= EPS) {
      nodes.push({ x: cur.x, y: cur.y });
      continue;
    }
    const cut = Math.min(radius / Math.tan(theta / 2), lenPrev / 2, lenNext / 2);
    const effectiveR = cut * Math.tan(theta / 2);
    const p1: Pt = [cur.x + u[0] * cut, cur.y + u[1] * cut];
    const p2: Pt = [cur.x + v[0] * cut, cur.y + v[1] * cut];
    if (style === 'chamfer') {
      nodes.push({ x: p1[0], y: p1[1] }, { x: p2[0], y: p2[1] });
      continue;
    }
    // Bezier handle length for an arc sweeping (π − θ): (4/3)·tan(sweep/4)·r.
    const handle = (4 / 3) * Math.tan((Math.PI - theta) / 4) * effectiveR;
    if (style === 'round') {
      nodes.push(
        { x: p1[0], y: p1[1], out: [p1[0] - u[0] * handle, p1[1] - u[1] * handle] },
        { x: p2[0], y: p2[1], in: [p2[0] - v[0] * handle, p2[1] - v[1] * handle] },
      );
    } else {
      nodes.push(
        { x: p1[0], y: p1[1], out: [p1[0] + v[0] * handle, p1[1] + v[1] * handle] },
        { x: p2[0], y: p2[1], in: [p2[0] + u[0] * handle, p2[1] + u[1] * handle] },
      );
    }
  }
  return nodes;
}

/* ------------------------------------------------------------------ */
/* Compound paths (even-odd holes)                                     */
/* ------------------------------------------------------------------ */

export interface CompoundContour {
  ring: Ring;
  /** Nesting depth: even = filled (outer/island), odd = hole. */
  depth: number;
  role: 'outer' | 'hole' | 'island';
  /** Absolute area of this ring alone. */
  area: number;
}

export interface CompoundPath {
  id: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillRule: 'evenodd';
  contours: CompoundContour[];
  /** Net filled area under even-odd (holes subtracted, islands added). */
  area: number;
  bounds: Bounds;
}

/**
 * Make Compound Path (Ctrl+8): combine shapes/rings into one path whose
 * overlaps become holes under the even-odd rule. Rings are oriented
 * outer-CCW / hole-CW so even-odd and nonzero rendering agree.
 */
export function makeCompoundPath(inputs: PathfinderInput[],
  options: { id?: string; fill?: string } = {}): CompoundPath {
  if (!inputs.length) throw new Error('Make Compound Path needs at least one shape.');
  const shapes = inputs.map(toPathfinderShape);
  const rings = orientContours(shapes.flatMap(s => s.contours));
  const depths = contourDepths(rings);
  const contours: CompoundContour[] = rings.map((ring, i) => ({
    ring,
    depth: depths[i],
    role: depths[i] % 2 === 1 ? 'hole' : depths[i] === 0 ? 'outer' : 'island',
    area: Math.abs(polygonArea(ring)),
  }));
  const front = shapes[shapes.length - 1];
  return {
    id: options.id ?? 'compound-path',
    fill: options.fill ?? front.fill,
    stroke: front.stroke,
    strokeWidth: front.strokeWidth,
    fillRule: 'evenodd',
    contours,
    area: contoursArea(rings),
    bounds: ringBounds(rings.flat()),
  };
}

/** Even-odd containment: inside an odd number of rings = filled. */
export function compoundContainsPoint(compound: CompoundPath, x: number, y: number): boolean {
  let crossings = 0;
  for (const { ring } of compound.contours) if (pointInRing(ring, x, y)) crossings++;
  return crossings % 2 === 1;
}

/**
 * Release Compound Path: every ring becomes its own filled shape again
 * (holes become solid shapes, exactly as Illustrator release behaves).
 */
export function releaseCompoundPath(compound: CompoundPath): PathfinderShape[] {
  return compound.contours.map((contour, i) => makeShape(
    `${compound.id}-released-${i}`,
    { fill: compound.fill, stroke: compound.stroke, strokeWidth: compound.strokeWidth },
    [polygonArea(contour.ring) > 0 ? contour.ring : [...contour.ring].reverse()],
  ));
}

/** Compound path as a regular shape (for feeding back into Pathfinder). */
export const compoundToShape = (compound: CompoundPath): PathfinderShape =>
  makeShape(compound.id,
    { fill: compound.fill, stroke: compound.stroke, strokeWidth: compound.strokeWidth },
    compound.contours.map(c => c.ring));

/** Editable anchors per contour of a compound path. */
export const compoundNodes = (compound: CompoundPath): VectorNode[][] =>
  compound.contours.map(c => polygonToNodes(c.ring));

/* ------------------------------------------------------------------ */
/* Expand appearance: stroke -> fill via width profile                 */
/* ------------------------------------------------------------------ */

export type StrokeCap = 'butt' | 'round' | 'square';
export type StrokeJoin = 'miter' | 'round' | 'bevel';

/** One width-tool station: offset 0..1 along the path, full width there. */
export interface WidthStation { offset: number; width: number }

export type WidthProfilePreset =
  'uniform' | 'taper-start' | 'taper-end' | 'taper-both' | 'bulge' | 'pinch';

/** Illustrator width-profile presets as editable stations. */
export function widthProfilePreset(preset: WidthProfilePreset, width: number): WidthStation[] {
  if (!(width >= 0)) throw new Error('Stroke width must be a non-negative number.');
  switch (preset) {
    case 'uniform': return [{ offset: 0, width }, { offset: 1, width }];
    case 'taper-start': return [{ offset: 0, width: 0 }, { offset: 1, width }];
    case 'taper-end': return [{ offset: 0, width }, { offset: 1, width: 0 }];
    case 'taper-both': return [{ offset: 0, width: 0 }, { offset: 0.5, width }, { offset: 1, width: 0 }];
    case 'bulge': return [{ offset: 0, width: width * 0.35 }, { offset: 0.5, width }, { offset: 1, width: width * 0.35 }];
    case 'pinch': return [{ offset: 0, width }, { offset: 0.5, width: width * 0.3 }, { offset: 1, width }];
  }
}

function widthAt(stations: WidthStation[], t: number): number {
  if (t <= stations[0].offset) return stations[0].width;
  for (let i = 1; i < stations.length; i++) {
    if (t <= stations[i].offset) {
      const a = stations[i - 1], b = stations[i];
      const span = b.offset - a.offset || 1;
      return a.width + (b.width - a.width) * ((t - a.offset) / span);
    }
  }
  return stations[stations.length - 1].width;
}

export interface ExpandStrokeOptions {
  /** Uniform width, or use widthProfile stations instead. */
  width?: number;
  widthProfile?: WidthStation[];
  cap?: StrokeCap;
  join?: StrokeJoin;
  /** Miter limit (ratio of miter length to width); beyond it, bevel. */
  miterLimit?: number;
  closed?: boolean;
  fill?: string;
  id?: string;
}

/** Offset one side of a polyline; joins inserted at vertices. */
function offsetSide(pts: Pt[], halfWidths: number[], side: 1 | -1,
  join: StrokeJoin, miterLimit: number, closed: boolean): Pt[] {
  const n = pts.length;
  const normal = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    return [side * -dy / len, side * dx / len];
  };
  const out: Pt[] = [];
  const push = (p: Pt) => {
    if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 1e-7) out.push(p);
  };
  const indices = closed ? pts.map((_, i) => i) : pts.map((_, i) => i);
  for (const i of indices) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const hw = halfWidths[i];
    if (!closed && i === 0) {
      const nrm = normal(cur, next);
      push([cur[0] + nrm[0] * hw, cur[1] + nrm[1] * hw]);
      continue;
    }
    if (!closed && i === n - 1) {
      const nrm = normal(prev, cur);
      push([cur[0] + nrm[0] * hw, cur[1] + nrm[1] * hw]);
      continue;
    }
    const n1 = normal(prev, cur), n2 = normal(cur, next);
    const p1: Pt = [cur[0] + n1[0] * hw, cur[1] + n1[1] * hw];
    const p2: Pt = [cur[0] + n2[0] * hw, cur[1] + n2[1] * hw];
    // Turn direction decides whether this side is the outside of the bend.
    const d1: Pt = [cur[0] - prev[0], cur[1] - prev[1]];
    const d2: Pt = [next[0] - cur[0], next[1] - cur[1]];
    const turn = d1[0] * d2[1] - d1[1] * d2[0];
    const outside = side * turn < 0;
    if (!outside || hw <= EPS) {
      // Inside of the bend: intersect the two offset lines exactly.
      const l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1;
      const u1: Pt = [d1[0] / l1, d1[1] / l1], u2: Pt = [d2[0] / l2, d2[1] / l2];
      const denom = u1[0] * u2[1] - u1[1] * u2[0];
      if (Math.abs(denom) <= EPS) { push([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]); continue; }
      const t = ((p2[0] - p1[0]) * u2[1] - (p2[1] - p1[1]) * u2[0]) / denom;
      push([p1[0] + u1[0] * t, p1[1] + u1[1] * t]);
      continue;
    }
    if (join === 'bevel') { push(p1); push(p2); continue; }
    if (join === 'round') {
      const a1 = Math.atan2(p1[1] - cur[1], p1[0] - cur[0]);
      let sweep = Math.atan2(p2[1] - cur[1], p2[0] - cur[0]) - a1;
      while (sweep > Math.PI) sweep -= Math.PI * 2;
      while (sweep < -Math.PI) sweep += Math.PI * 2;
      const steps = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 8)));
      for (let s = 0; s <= steps; s++) {
        const a = a1 + sweep * (s / steps);
        push([cur[0] + Math.cos(a) * hw, cur[1] + Math.sin(a) * hw]);
      }
      continue;
    }
    // Miter: intersect the two offset lines, bevel past the miter limit.
    const mx = n1[0] + n2[0], my = n1[1] + n2[1];
    const mLen = Math.hypot(mx, my);
    const cosHalf = mLen > EPS ? (n1[0] * mx + n1[1] * my) / mLen : 0;
    if (mLen <= EPS || cosHalf <= EPS || 1 / cosHalf > miterLimit) {
      push(p1); push(p2);
    } else {
      push([cur[0] + mx / mLen * hw / cosHalf, cur[1] + my / mLen * hw / cosHalf]);
    }
  }
  return out;
}

function capPoints(centre: Pt, toward: Pt, halfWidth: number, cap: StrokeCap,
  from: Pt, to: Pt): Pt[] {
  if (cap === 'butt' || halfWidth <= EPS) return [];
  const dx = centre[0] - toward[0], dy = centre[1] - toward[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  if (cap === 'square') {
    return [
      [from[0] + ux * halfWidth, from[1] + uy * halfWidth],
      [to[0] + ux * halfWidth, to[1] + uy * halfWidth],
    ];
  }
  // Round cap: semicircle from `from` to `to` around the endpoint.
  const a1 = Math.atan2(from[1] - centre[1], from[0] - centre[0]);
  const midAngle = Math.atan2(uy, ux);
  let sweep = Math.atan2(to[1] - centre[1], to[0] - centre[0]) - a1;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;
  // Choose the sweep passing through the outward direction.
  const midDelta = ((midAngle - a1) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  if ((sweep > 0) !== (midDelta < Math.PI)) sweep = sweep > 0 ? sweep - Math.PI * 2 : sweep + Math.PI * 2;
  const steps = 10;
  const pts: Pt[] = [];
  for (let s = 1; s < steps; s++) {
    const a = a1 + sweep * (s / steps);
    pts.push([centre[0] + Math.cos(a) * halfWidth, centre[1] + Math.sin(a) * halfWidth]);
  }
  return pts;
}

/**
 * Expand a stroked centreline into a filled outline shape — Illustrator's
 * Expand / Outline Stroke, with the Width Tool's variable profile, caps
 * and joins. Open path -> one contour; closed path -> outer contour plus
 * inner hole contour (even-odd), exactly the stroked ring as a fill.
 * Accepts anchor nodes (flattened) or raw centreline points.
 */
export function expandStroke(centreline: VectorNode[] | Pt[],
  options: ExpandStrokeOptions = {}): PathfinderShape {
  const closed = options.closed ?? false;
  const raw: Pt[] = centreline.length && Array.isArray(centreline[0])
    ? (centreline as Pt[]).map(p => [p[0], p[1]] as Pt)
    : flattenNodes(centreline as VectorNode[], closed, 16).map(p => [p.x, p.y] as Pt);
  if (!closed && centreline.length && !Array.isArray(centreline[0])) {
    // flattenNodes(open) samples t<1 per segment, missing the endpoint.
    const last = (centreline as VectorNode[])[centreline.length - 1];
    raw.push([last.x, last.y]);
  }
  // Dedupe consecutive points (flattening straight segments repeats ends).
  const pts: Pt[] = [];
  for (const p of raw) {
    if (!pts.length || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) > 1e-7) pts.push(p);
  }
  if (closed && pts.length > 1 &&
      Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-7) pts.pop();
  if (pts.length < (closed ? 3 : 2)) {
    throw new Error(closed ? 'A closed stroke needs at least 3 points.' : 'A stroke needs at least 2 points.');
  }
  const stations = [...(options.widthProfile ??
    widthProfilePreset('uniform', options.width ?? 1))]
    .sort((a, b) => a.offset - b.offset)
    .map(s => ({ offset: Math.max(0, Math.min(1, s.offset)), width: s.width }));
  if (!stations.length || stations.some(s => !(s.width >= 0))) {
    throw new Error('Width profile stations need non-negative widths.');
  }
  if (stations.every(s => s.width <= EPS)) throw new Error('Cannot expand a zero-width stroke.');
  // Insert centreline points at width-station offsets so a bulge/pinch
  // station between two anchors actually shapes the outline.
  {
    const segN = closed ? pts.length : pts.length - 1;
    const cum = [0];
    for (let i = 0; i < segN; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[segN];
    if (total > EPS) {
      const inserts: { at: number; point: Pt }[] = [];
      for (const station of stations) {
        const target = station.offset * total;
        if (target <= 1e-7 || target >= total - 1e-7) continue;
        if (cum.some(c => Math.abs(c - target) <= 1e-7)) continue;
        let seg = 0;
        while (seg < segN - 1 && cum[seg + 1] < target) seg++;
        const a = pts[seg], b = pts[(seg + 1) % pts.length];
        const t = (target - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1);
        inserts.push({ at: target, point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] });
      }
      // Merge originals (with their arc positions) and inserts in order.
      const merged: { at: number; point: Pt }[] = pts.map((point, i) => ({ at: cum[i], point }));
      merged.push(...inserts);
      merged.sort((a, b) => a.at - b.at);
      pts.length = 0;
      pts.push(...merged.map(m => m.point));
    }
  }
  // Arc-length parameterisation for the width profile.
  const segCount = closed ? pts.length : pts.length - 1;
  const lengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(len); totalLength += len;
  }
  if (totalLength <= EPS) throw new Error('Cannot expand a zero-length stroke.');
  const halfWidths: number[] = [];
  let travelled = 0;
  for (let i = 0; i < pts.length; i++) {
    halfWidths.push(widthAt(stations, travelled / totalLength) / 2);
    if (i < lengths.length) travelled += lengths[i];
  }
  const join = options.join ?? 'miter';
  const miterLimit = options.miterLimit ?? 4;
  const left = offsetSide(pts, halfWidths, 1, join, miterLimit, closed);
  const right = offsetSide(pts, halfWidths, -1, join, miterLimit, closed);
  const toRing = (points: Pt[]): Ring => points.map(([x, y]) => ({ x, y }));
  let contours: Ring[];
  if (closed) {
    // Outer/inner decided by area; a too-wide stroke can collapse the
    // inner ring — then the fill is just the outer silhouette.
    const rings = [toRing(left), toRing(right)]
      .filter(r => r.length >= 3 && Math.abs(polygonArea(r)) > 1e-7)
      .sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
    if (!rings.length) throw new Error('Expanding this stroke left no visible shape.');
    contours = rings.length === 2 && pointInRing(rings[0], rings[1][0].x, rings[1][0].y)
      ? orientContours(rings) : [orientContours([rings[0]])[0]];
  } else {
    const cap = options.cap ?? 'butt';
    const endCap = capPoints(pts[pts.length - 1], pts[pts.length - 2],
      halfWidths[halfWidths.length - 1], cap, left[left.length - 1], right[right.length - 1]);
    const startCap = capPoints(pts[0], pts[1], halfWidths[0], cap,
      right[0], left[0]);
    const outline: Pt[] = [...left, ...endCap, ...[...right].reverse(), ...startCap];
    contours = orientContours([toRing(outline)]);
  }
  return makeShape(options.id ?? 'expanded-stroke',
    { fill: options.fill ?? '#000000', stroke: 'none', strokeWidth: 0 }, contours);
}

/**
 * Smooth variable-width outline via the controls' widthProfileOutline,
 * for organic centrelines (tapered brush strokes) where exact caps/joins
 * matter less than a flowing silhouette. Widths are per centreline point.
 */
export function expandStrokeSmooth(centreline: Pt[], widths: number[],
  options: { fill?: string; id?: string } = {}): PathfinderShape {
  if (centreline.length < 2) throw new Error('A stroke needs at least 2 points.');
  const nodes = widthProfileOutline(centreline, widths);
  return toPathfinderShape({
    id: options.id ?? 'expanded-stroke-smooth',
    fill: options.fill ?? '#000000', stroke: 'none', strokeWidth: 0, nodes,
  });
}

export interface ExpandableAppearance extends PathfinderInput {
  closed?: boolean;
  widthProfile?: WidthStation[];
  cap?: StrokeCap;
  join?: StrokeJoin;
}

export interface ExpandedAppearance {
  /** The original fill as a plain filled shape (absent if fill is none). */
  fillShape?: PathfinderShape;
  /** The stroke converted to a filled outline (absent if no stroke). */
  strokeShape?: PathfinderShape;
}

/**
 * Expand Appearance (Object > Expand): fill stays a filled shape, the
 * stroke becomes a filled outline shape painted with the stroke colour.
 * Open paths have no fill shape; closed paths expand both.
 */
export function expandAppearance(input: ExpandableAppearance): ExpandedAppearance {
  const closed = input.closed ?? true;
  // Open paths have no enclosed fill to resolve — read paint directly.
  const base: PathfinderShape = closed ? toPathfinderShape(input) : {
    id: input.id ?? 'open-path', fill: input.fill ?? '#000000',
    stroke: input.stroke ?? 'none', strokeWidth: input.strokeWidth ?? 0,
    contours: [], fillRule: 'evenodd',
  };
  const out: ExpandedAppearance = {};
  if (closed && base.fill !== 'none') {
    out.fillShape = makeShape(`${base.id}-fill`,
      { fill: base.fill, stroke: 'none', strokeWidth: 0 }, base.contours);
  }
  if (base.stroke !== 'none' && (base.strokeWidth > 0 || input.widthProfile?.length)) {
    const centreline: VectorNode[] | Pt[] = input.nodes ??
      (input.polygon ?? base.contours[0]).map(p => [p.x, p.y] as Pt);
    out.strokeShape = expandStroke(centreline, {
      width: base.strokeWidth,
      widthProfile: input.widthProfile,
      cap: input.cap, join: input.join, closed,
      fill: base.stroke, id: `${base.id}-stroke-outline`,
    });
  }
  if (!out.fillShape && !out.strokeShape) {
    throw new Error('Nothing to expand: this shape has neither fill nor stroke.');
  }
  return out;
}
