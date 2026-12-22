import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ellipseNodes } from './vectorIllustratorControls';
import {
  PATHFINDER_PANEL, cleanPolygon, compoundContainsPoint, compoundToShape,
  expandAppearance, expandStroke, expandStrokeSmooth, liveRectangleNodes,
  liveRectanglePolygon, makeCompoundPath, makeLiveRectangle, nodesToPolygon,
  pathfinderCrop, pathfinderDivide, pathfinderExclude, pathfinderIntersect,
  pathfinderMerge, pathfinderMinusBack, pathfinderMinusFront, pathfinderOutline,
  pathfinderPanelOperation, pathfinderTrim, pathfinderUnite, polygonArea,
  releaseCompoundPath, resizeLiveRectangle, roundPolygonCorners, setCornerRadius,
  shapeArea, shapeBounds, shapeBuilderApply, shapeBuilderRegionAt,
  shapeBuilderRegions, shapeContainsPoint, shapeNodes, stitchCells,
  toPathfinderShape, widthProfilePreset, type PathfinderInput,
} from './vectorPathfinderStudio';

const rect = (id: string, x: number, y: number, w: number, h: number, fill: string,
  extra: Partial<PathfinderInput> = {}): PathfinderInput => ({
  id, fill, polygon: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], ...extra,
});
// Back red 100x100 at origin, front blue 100x100 offset by (50,50): overlap 2500.
const A = rect('a', 0, 0, 100, 100, '#ff0000', { stroke: '#111111', strokeWidth: 2 });
const B = rect('b', 50, 50, 100, 100, '#0000ff', { stroke: '#222222', strokeWidth: 3 });
const totalArea = (shapes: { contours: { x: number; y: number }[][] }[]) =>
  shapes.reduce((sum, s) => sum + s.contours.reduce((a, r) => a + polygonArea(r), 0), 0);
const near = (actual: number, expected: number, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} !~= ${expected}`);

describe('shape model / stitching', () => {
  it('cleanPolygon strips collinear flattening points from straight anchors', () => {
    const nodes = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    assert.equal(nodesToPolygon(nodes).length, 4);
    near(Math.abs(polygonArea(nodesToPolygon(nodes))), 10000);
    assert.equal(cleanPolygon([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 },
      { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 0, y: 0 }]).length, 4);
  });
  it('stitchCells merges shared edges into one outline, holes stay CW', () => {
    const frame = stitchCells([
      [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }, { x: 0, y: 20 }],
      [{ x: 0, y: 80 }, { x: 100, y: 80 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
      [{ x: 0, y: 20 }, { x: 20, y: 20 }, { x: 20, y: 80 }, { x: 0, y: 80 }],
      [{ x: 80, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 80 }, { x: 80, y: 80 }],
    ]);
    assert.equal(frame.length, 2);
    near(frame.reduce((s, r) => s + polygonArea(r), 0), 10000 - 3600);
    assert.ok(frame.some(r => polygonArea(r) < 0), 'hole ring is CW');
  });
  it('point-touching squares stitch as separate rings', () => {
    const rings = stitchCells([
      [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
      [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }],
    ]);
    assert.equal(rings.length, 2);
    near(rings.reduce((s, r) => s + polygonArea(r), 0), 200);
  });
});

describe('pathfinder shape modes', () => {
  it('unite: exact area, bounds, one stitched contour, frontmost paint', () => {
    const [shape] = pathfinderUnite([A, B]);
    near(shapeArea(shape), 17500);
    assert.deepEqual(shapeBounds(shape), { minX: 0, minY: 0, maxX: 150, maxY: 150 });
    assert.equal(shape.contours.length, 1);
    assert.equal(shape.fill, '#0000ff');
    assert.equal(shape.stroke, '#222222');
    assert.ok(shapeContainsPoint(shape, 75, 75));
    assert.ok(!shapeContainsPoint(shape, 125, 25));
  });
  it('unite of disjoint shapes keeps both areas in one shape', () => {
    const [shape] = pathfinderUnite([A, rect('c', 300, 0, 50, 50, '#00ff00')]);
    near(shapeArea(shape), 12500);
    assert.equal(shape.contours.length, 2);
    assert.equal(shapeBounds(shape).maxX, 350);
  });
  it('minus-front: front cuts back, backmost paint survives', () => {
    const [shape] = pathfinderMinusFront([A, B]);
    near(shapeArea(shape), 7500);
    assert.equal(shape.fill, '#ff0000');
    assert.ok(!shapeContainsPoint(shape, 75, 75));
    assert.ok(shapeContainsPoint(shape, 25, 25));
  });
  it('minus-front with a contained cutter leaves a true hole', () => {
    const [shape] = pathfinderMinusFront([A, rect('hole', 25, 25, 50, 50, '#0000ff')]);
    near(shapeArea(shape), 7500);
    assert.equal(shape.contours.length, 2);
    assert.ok(!shapeContainsPoint(shape, 50, 50));
    assert.ok(shapeContainsPoint(shape, 10, 10));
  });
  it('minus-back: back cuts front, frontmost paint survives', () => {
    const [shape] = pathfinderMinusBack([A, B]);
    near(shapeArea(shape), 7500);
    assert.equal(shape.fill, '#0000ff');
    assert.deepEqual(shapeBounds(shape), { minX: 50, minY: 50, maxX: 150, maxY: 150 });
    assert.ok(shapeContainsPoint(shape, 125, 125));
    assert.ok(!shapeContainsPoint(shape, 75, 75));
  });
  it('intersect: only the overlap, frontmost paint', () => {
    const [shape] = pathfinderIntersect([A, B]);
    near(shapeArea(shape), 2500);
    assert.deepEqual(shapeBounds(shape), { minX: 50, minY: 50, maxX: 100, maxY: 100 });
    assert.equal(shape.fill, '#0000ff');
  });
  it('intersect of disjoint shapes is empty, three-way intersect narrows', () => {
    assert.equal(pathfinderIntersect([A, rect('c', 300, 300, 10, 10, '#00ff00')]).length, 0);
    const [shape] = pathfinderIntersect([A, B, rect('c', 75, 0, 100, 100, '#00ff00')]);
    near(shapeArea(shape), 25 * 50);
    assert.equal(shape.fill, '#00ff00');
  });
  it('exclude: everything except the overlap (odd coverage)', () => {
    const [shape] = pathfinderExclude([A, B]);
    near(shapeArea(shape), 15000);
    assert.deepEqual(shapeBounds(shape), { minX: 0, minY: 0, maxX: 150, maxY: 150 });
    assert.ok(!shapeContainsPoint(shape, 75, 75));
    assert.ok(shapeContainsPoint(shape, 25, 25) && shapeContainsPoint(shape, 125, 125));
    // Triple overlap is covered 3 times (odd) so it comes back.
    const [triple] = pathfinderExclude([A, B, rect('c', 50, 50, 50, 50, '#00ff00')]);
    assert.ok(shapeContainsPoint(triple, 75, 75));
  });
  it('curved anchors unite through flattenNodes with sane area', () => {
    const [shape] = pathfinderUnite([
      { id: 'l', fill: '#ff0000', nodes: ellipseNodes(200, 200, 100, 80) },
      { id: 'r', fill: '#0000ff', nodes: ellipseNodes(300, 200, 100, 80) },
    ]);
    const oneEllipse = Math.PI * 100 * 80;
    assert.ok(shapeArea(shape) > oneEllipse && shapeArea(shape) < 2 * oneEllipse);
    near(shapeBounds(shape).minX, 100, 2);
    near(shapeBounds(shape).maxX, 400, 2);
  });
  it('panel dispatcher + metadata cover all ten Illustrator operations', () => {
    assert.equal(PATHFINDER_PANEL.length, 10);
    assert.equal(PATHFINDER_PANEL.filter(p => p.group === 'shape-modes').length, 4);
    for (const { op } of PATHFINDER_PANEL) {
      const out = pathfinderPanelOperation(op, [A, B]);
      assert.ok(out.length >= 1, op);
      assert.ok(totalArea(out) > 0, op);
    }
    assert.throws(() => pathfinderUnite([A]), /at least two/);
  });
});

describe('pathfinder divide / trim / merge / crop / outline', () => {
  it('divide: atomic pieces, frontmost fill per piece, strokes removed', () => {
    const pieces = pathfinderDivide([A, B]);
    assert.equal(pieces.length, 3);
    near(totalArea(pieces), 17500);
    assert.deepEqual(pieces.map(p => Math.round(shapeArea(p))).sort((x, y) => x - y), [2500, 7500, 7500]);
    const overlap = pieces.find(p => Math.round(shapeArea(p)) === 2500)!;
    assert.equal(overlap.fill, '#0000ff');
    assert.ok(pieces.every(p => p.stroke === 'none' && p.strokeWidth === 0));
    const backFill = pathfinderDivide([A, B], { fillFrom: 'backmost' })
      .find(p => Math.round(shapeArea(p)) === 2500)!;
    assert.equal(backFill.fill, '#ff0000');
  });
  it('trim: hidden parts removed, own fills kept, same fills not merged', () => {
    const pieces = pathfinderTrim([A, B]);
    assert.equal(pieces.length, 2);
    near(shapeArea(pieces[0]), 7500); assert.equal(pieces[0].fill, '#ff0000');
    near(shapeArea(pieces[1]), 10000); assert.equal(pieces[1].fill, '#0000ff');
    assert.ok(pieces.every(p => p.stroke === 'none'));
    // Fully hidden back shape disappears.
    assert.equal(pathfinderTrim([rect('s', 60, 60, 10, 10, '#ff0000'), B]).length, 1);
  });
  it('merge: touching same-fill pieces unite, disjoint stay separate', () => {
    const pieces = pathfinderMerge([
      rect('a', 0, 0, 100, 100, '#ff0000'),
      rect('b', 50, 0, 100, 100, '#ff0000'),
      rect('c', 400, 0, 50, 50, '#ff0000'),
      rect('d', 75, 25, 50, 50, '#0000ff'),
    ]);
    const reds = pieces.filter(p => p.fill === '#ff0000');
    const blues = pieces.filter(p => p.fill === '#0000ff');
    assert.equal(reds.length, 2, 'merged pair + disjoint piece');
    assert.equal(blues.length, 1);
    // Red union 150x100=15000 minus blue overlap 50x50, plus disjoint 2500.
    near(reds.reduce((s, p) => s + shapeArea(p), 0), 15000 - 2500 + 2500);
    near(shapeArea(blues[0]), 2500);
    assert.ok(pieces.every(p => p.stroke === 'none'));
  });
  it('crop: frontmost shape is the boundary and disappears', () => {
    const pieces = pathfinderCrop([A, B, rect('mask', 25, 25, 100, 100, '#00ff00')]);
    assert.equal(pieces.length, 2);
    assert.ok(pieces.every(p => p.fill !== '#00ff00' && p.stroke === 'none'));
    // A∩mask = 75x75, B∩mask = 75x75.
    near(totalArea(pieces), 2 * 5625);
    for (const p of pieces) {
      const b = shapeBounds(p);
      assert.ok(b.minX >= 25 && b.minY >= 25 && b.maxX <= 125 && b.maxY <= 125);
    }
    const byIndex = pathfinderCrop([rect('mask', 0, 0, 60, 60, '#00ff00'), A], { maskIndex: 0 });
    near(totalArea(byIndex), 3600);
  });
  it('outline: divided pieces become unfilled stroked outlines', () => {
    const pieces = pathfinderOutline([A, B], { strokeWidth: 2 });
    assert.equal(pieces.length, 3);
    near(totalArea(pieces), 17500);
    assert.ok(pieces.every(p => p.fill === 'none' && p.strokeWidth === 2));
    assert.deepEqual(pieces.map(p => p.stroke).sort(), ['#0000ff', '#0000ff', '#ff0000']);
  });
});

describe('shape builder regions', () => {
  const C = rect('c', 25, 25, 100, 100, '#00ff00');
  it('extracts every atomic region with membership and frontmost fill', () => {
    const regions = shapeBuilderRegions([A, B, C]);
    // Membership sets for these offset squares (A∩B lies wholly inside C,
    // so there is no '0+1' face — the extractor must not invent one):
    const sets = regions.map(r => r.members.join('+')).sort();
    assert.deepEqual(sets, ['0', '0+1+2', '0+2', '1', '1+2', '2']);
    const union = pathfinderUnite([A, B, C])[0];
    near(regions.reduce((s, r) => s + r.area, 0), shapeArea(union), 1e-4);
    const triple = regions.find(r => r.members.length === 3)!;
    near(triple.area, 50 * 50);
    assert.equal(triple.fill, '#00ff00', 'frontmost covering shape');
    assert.deepEqual(triple.memberIds, ['a', 'b', 'c']);
    near(triple.centroid[0], 75, 1e-6); near(triple.centroid[1], 75, 1e-6);
    assert.deepEqual(triple.bounds, { minX: 50, minY: 50, maxX: 100, maxY: 100 });
    const backFill = shapeBuilderRegions([A, B, C], { fillFrom: 'backmost' })
      .find(r => r.members.length === 3)!;
    assert.equal(backFill.fill, '#ff0000');
  });
  it('regionAt finds the hovered face, undefined outside', () => {
    const regions = shapeBuilderRegions([A, B]);
    assert.deepEqual(shapeBuilderRegionAt(regions, 75, 75)?.members, [0, 1]);
    assert.deepEqual(shapeBuilderRegionAt(regions, 10, 10)?.members, [0]);
    assert.equal(shapeBuilderRegionAt(regions, 500, 500), undefined);
  });
  it('merge gesture unites selected regions, delete drops, recolor reassigns', () => {
    const regions = shapeBuilderRegions([A, B]);
    const overlap = regions.findIndex(r => r.members.length === 2);
    const onlyA = regions.findIndex(r => r.members.join() === '0');
    const merged = shapeBuilderApply(regions, [onlyA, overlap], { type: 'merge' });
    near(totalArea(merged), 17500);
    assert.ok(merged.some(p => Math.round(shapeArea(p)) === 10000 && p.fill === '#0000ff'));
    const deleted = shapeBuilderApply(regions, [overlap], { type: 'delete' });
    near(totalArea(deleted), 15000);
    const recolored = shapeBuilderApply(regions, [overlap], { type: 'recolor', fill: '#ffff00' });
    assert.ok(recolored.some(p => p.fill === '#ffff00' && Math.round(shapeArea(p)) === 2500));
    assert.throws(() => shapeBuilderApply(regions, [99], { type: 'delete' }), /No Shape Builder region/);
  });
});

describe('live-shape corner radius per corner', () => {
  it('per-corner radii bake to exact bounds and near-analytic area', () => {
    const live = makeLiveRectangle(0, 0, 200, 100, { 'top-right': 20 });
    const polygon = liveRectanglePolygon(live);
    const shape = toPathfinderShape({ polygon });
    assert.deepEqual(shapeBounds(shape), { minX: 0, minY: 0, maxX: 200, maxY: 100 });
    const expected = 20000 - (400 - Math.PI * 100);
    near(Math.abs(polygonArea(polygon)), expected, 2);
    assert.equal(live.corners['top-left'].radius, 0);
    assert.equal(live.corners['top-right'].radius, 20);
  });
  it('chamfer and inverted corners have their own exact areas', () => {
    const chamfer = liveRectanglePolygon(makeLiveRectangle(0, 0, 100, 100,
      { 'top-left': { radius: 20, style: 'chamfer' } }));
    near(Math.abs(polygonArea(chamfer)), 10000 - 200, 1e-6);
    const inverted = liveRectanglePolygon(makeLiveRectangle(0, 0, 100, 100,
      { 'top-left': { radius: 20, style: 'inverted' } }));
    near(Math.abs(polygonArea(inverted)), 10000 - Math.PI * 100, 2);
  });
  it('setCornerRadius is immutable, clamps overlap, resize re-clamps', () => {
    const live = makeLiveRectangle(0, 0, 100, 60, 10);
    const one = setCornerRadius(live, 'bottom-left', 30, 'chamfer');
    assert.equal(live.corners['bottom-left'].radius, 10, 'original untouched');
    assert.equal(one.corners['bottom-left'].style, 'chamfer');
    const all = setCornerRadius(live, 'all', 80);
    // Adjacent radii share 100-wide / 60-high sides: height side binds at 30+30.
    assert.ok(all.corners['top-left'].radius <= 30 + 1e-9);
    near(all.corners['top-left'].radius + all.corners['bottom-left'].radius, 60, 1e-6);
    const shrunk = resizeLiveRectangle(makeLiveRectangle(0, 0, 200, 200, 50), 60, 60);
    assert.ok(shrunk.corners['top-left'].radius <= 30 + 1e-9);
    assert.throws(() => setCornerRadius(live, 'all', -1), /non-negative/);
    assert.ok(liveRectangleNodes(live).length >= 8);
  });
  it('roundPolygonCorners rounds selected vertices of any polygon', () => {
    const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const nodes = roundPolygonCorners(square, [20, 0, 0, 0]);
    near(Math.abs(polygonArea(nodesToPolygon(nodes))), 10000 - (400 - Math.PI * 100), 2);
    const allChamfer = roundPolygonCorners(square,
      [10, 10, 10, 10].map(radius => ({ radius, style: 'chamfer' as const })));
    near(Math.abs(polygonArea(nodesToPolygon(allChamfer))), 10000 - 4 * 50, 1e-6);
    // Oversized radius clamps to half the adjacent edges, never inverts.
    const clamped = roundPolygonCorners(square, 500);
    assert.ok(Math.abs(polygonArea(nodesToPolygon(clamped))) > 0);
    assert.ok(Math.abs(polygonArea(nodesToPolygon(clamped))) < 10000);
  });
});

describe('compound paths with even-odd holes', () => {
  const outer = rect('outer', 0, 0, 200, 200, '#ff0000');
  const hole = rect('hole', 50, 50, 100, 100, '#ff0000');
  const island = rect('island', 75, 75, 50, 50, '#ff0000');
  it('make: nesting roles, orientation, net even-odd area and bounds', () => {
    const compound = makeCompoundPath([outer, hole, island]);
    assert.deepEqual(compound.contours.map(c => c.role), ['outer', 'hole', 'island']);
    assert.deepEqual(compound.contours.map(c => c.depth), [0, 1, 2]);
    near(compound.area, 40000 - 10000 + 2500);
    assert.deepEqual(compound.bounds, { minX: 0, minY: 0, maxX: 200, maxY: 200 });
    assert.ok(polygonArea(compound.contours[0].ring) > 0);
    assert.ok(polygonArea(compound.contours[1].ring) < 0, 'hole CW');
    assert.ok(polygonArea(compound.contours[2].ring) > 0, 'island CCW');
    assert.equal(compound.fillRule, 'evenodd');
  });
  it('contains: filled ring yes, hole no, island yes, outside no', () => {
    const compound = makeCompoundPath([outer, hole, island]);
    assert.ok(compoundContainsPoint(compound, 10, 10));
    assert.ok(!compoundContainsPoint(compound, 60, 60));
    assert.ok(compoundContainsPoint(compound, 100, 100));
    assert.ok(!compoundContainsPoint(compound, 300, 300));
    const shape = compoundToShape(compound);
    near(shapeArea(shape), compound.area);
    assert.ok(shapeContainsPoint(shape, 100, 100) && !shapeContainsPoint(shape, 60, 60));
    assert.equal(shapeNodes(shape).length, 3);
  });
  it('release: every ring becomes a solid shape again', () => {
    const released = releaseCompoundPath(makeCompoundPath([outer, hole, island]));
    assert.equal(released.length, 3);
    assert.deepEqual(released.map(p => Math.round(shapeArea(p))), [40000, 10000, 2500]);
    assert.ok(released.every(p => p.fill === '#ff0000' && p.contours.length === 1));
  });
  it('compound shapes feed back into pathfinder (donut unite)', () => {
    const donut = compoundToShape(makeCompoundPath([outer, hole]));
    const [shape] = pathfinderUnite([
      { id: donut.id, fill: donut.fill, contours: donut.contours },
      rect('plug', 75, 75, 50, 50, '#0000ff'),
    ]);
    near(shapeArea(shape), 40000 - 10000 + 2500);
    assert.ok(shapeContainsPoint(shape, 100, 100));
    assert.ok(!shapeContainsPoint(shape, 60, 60));
  });
});

describe('expand appearance: stroke -> fill', () => {
  it('open stroke with butt / square / round caps has exact areas', () => {
    const line: [number, number][] = [[0, 0], [100, 0]];
    const butt = expandStroke(line, { width: 10, cap: 'butt', fill: '#123456' });
    near(shapeArea(butt), 1000);
    assert.deepEqual(shapeBounds(butt), { minX: 0, minY: -5, maxX: 100, maxY: 5 });
    assert.equal(butt.fill, '#123456'); assert.equal(butt.stroke, 'none');
    near(shapeArea(expandStroke(line, { width: 10, cap: 'square' })), 1100);
    near(shapeArea(expandStroke(line, { width: 10, cap: 'round' })), 1000 + Math.PI * 25, 3);
  });
  it('width profile tapers the outline (width tool stations)', () => {
    const diamond = expandStroke([[0, 0], [50, 0], [100, 0]], {
      widthProfile: widthProfilePreset('taper-both', 20),
    });
    near(shapeArea(diamond), 1000, 1e-6);
    assert.deepEqual(shapeBounds(diamond), { minX: 0, minY: -10, maxX: 100, maxY: 10 });
    const bulge = expandStroke([[0, 0], [100, 0]], { widthProfile: widthProfilePreset('bulge', 20) });
    assert.ok(shapeArea(bulge) > 1000 && shapeArea(bulge) < 2000);
    assert.equal(widthProfilePreset('uniform', 8).every(s => s.width === 8), true);
  });
  it('joins: miter keeps the corner point, bevel cuts it, round arcs it', () => {
    const elbow: [number, number][] = [[0, 0], [100, 0], [100, 100]];
    const miter = expandStroke(elbow, { width: 10, join: 'miter' });
    assert.deepEqual(shapeBounds(miter), { minX: 0, minY: -5, maxX: 105, maxY: 100 });
    const bevel = expandStroke(elbow, { width: 10, join: 'bevel' });
    const round = expandStroke(elbow, { width: 10, join: 'round' });
    assert.ok(shapeArea(bevel) < shapeArea(round) && shapeArea(round) < shapeArea(miter));
    // Miter limit falls back to bevel on a sharp spike.
    const spike: [number, number][] = [[0, 0], [100, 0], [10, 8]];
    assert.ok(shapeArea(expandStroke(spike, { width: 10, join: 'miter', miterLimit: 1.5 })) <
      shapeArea(expandStroke(spike, { width: 10, join: 'miter', miterLimit: 100 })));
  });
  it('closed stroke expands to an outer ring with an even-odd hole', () => {
    const ring = expandStroke(
      [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][],
      { width: 10, closed: true, fill: '#0000ff' });
    assert.equal(ring.contours.length, 2);
    near(shapeArea(ring), 110 * 110 - 90 * 90);
    assert.deepEqual(shapeBounds(ring), { minX: -5, minY: -5, maxX: 105, maxY: 105 });
    assert.ok(!shapeContainsPoint(ring, 50, 50), 'hollow centre');
    assert.ok(shapeContainsPoint(ring, 0, 50), 'on the stroke band');
  });
  it('expandAppearance splits fill and stroke into filled shapes', () => {
    const expanded = expandAppearance({
      id: 'box', fill: '#ff0000', stroke: '#0000ff', strokeWidth: 10,
      polygon: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }],
    });
    near(shapeArea(expanded.fillShape!), 10000);
    assert.equal(expanded.fillShape!.fill, '#ff0000');
    near(shapeArea(expanded.strokeShape!), 4000);
    assert.equal(expanded.strokeShape!.fill, '#0000ff');
    assert.equal(expanded.strokeShape!.stroke, 'none');
    const open = expandAppearance({
      id: 'path', fill: 'none', stroke: '#00ff00', strokeWidth: 6, closed: false,
      nodes: [{ x: 0, y: 0 }, { x: 80, y: 0 }],
    });
    assert.equal(open.fillShape, undefined);
    near(shapeArea(open.strokeShape!), 480);
    assert.throws(() => expandAppearance({ fill: 'none', stroke: 'none', polygon: A.polygon }),
      /Nothing to expand/);
    assert.throws(() => expandStroke([[0, 0], [10, 0]], { width: 0 }), /zero-width/);
  });
  it('smooth width-profile expansion for organic centrelines', () => {
    const shape = expandStrokeSmooth([[0, 0], [50, 10], [100, 0]], [2, 24, 2],
      { fill: '#333333' });
    assert.ok(shapeArea(shape) > 500);
    assert.equal(shape.fill, '#333333');
    const b = shapeBounds(shape);
    assert.ok(b.maxX - b.minX > 90 && b.maxY - b.minY > 15);
  });
});
