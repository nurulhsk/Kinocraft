import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VectorNode } from './vectorForge';
import {
  AnchorPenSession, addAnchorAt, addAnchorNearest, adjustHandleNumeric,
  alignHandlesCollinear, anchorDisplayModel, anchorInteriorAngle,
  anchorTangentAngle, averageAnchorsInPath, classifyAnchor, closePathEndpoints,
  closestPointOnPath, constrainPointToAngle, convertAnchorToCorner,
  convertAnchorToSmooth, convertAnchorWithDrag, cubicPointAt,
  curvaturePathWithTension, deleteAnchorPreserving, equalizeHandles,
  handleMetrics, hitTestAnchor, joinEndpoints, moveAnchor, moveAnchorInOrder,
  moveAnchors, moveHandle, nudgeAnchors, pathDirection, pathLength,
  penPreviewSegment, reflectHandles, reorderAnchors, retractHandle,
  reverseAnchorOrder, rotateAnchorOrder, rotateHandle, samplePath,
  scaleHandle, segmentCurvatureAt, segmentMetrics, selectAnchorsInRect,
  setFirstAnchorNearest, setHandleNumeric, setPathDirection, shapeDeviation,
  snapAnchor, sortAnchorsAroundCentroid, swapHandles,
} from './vectorAnchorStudio';

const near = (a: number, b: number, eps = 0.01) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} !~= ${b}`);
const ptNear = (p: readonly number[], q: readonly number[], eps = 0.01) => {
  near(p[0], q[0], eps); near(p[1], q[1], eps);
};
// Open curve: corner - smooth - corner.
const curve = (): VectorNode[] => [
  { x: 0, y: 100, out: [80, 0] },
  { x: 200, y: 0, in: [140, 0], out: [260, 0] },
  { x: 400, y: 100, in: [320, 0] },
];
const square = (): VectorNode[] => [
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
];

describe('cubic sampling primitives', () => {
  it('cubicPointAt hits endpoints and midpoint of a symmetric arch', () => {
    const c: [number, number][] = [[0, 0], [0, 100], [100, 100], [100, 0]];
    ptNear(cubicPointAt(c as never, 0), [0, 0]);
    ptNear(cubicPointAt(c as never, 1), [100, 0]);
    ptNear(cubicPointAt(c as never, 0.5), [50, 75]);
  });
  it('samplePath includes open endpoint, wraps when closed', () => {
    const open = samplePath(curve(), false, 10);
    assert.equal(open.length, 21);
    ptNear(open[open.length - 1], [400, 100]);
    assert.equal(samplePath(square(), true, 4).length, 16);
    assert.deepEqual(samplePath([], false), []);
  });
});

describe('direct selection', () => {
  it('hitTestAnchor finds nearest anchor or handle within radius', () => {
    const hit = hitTestAnchor(curve(), [262, 3], 8);
    assert.equal(hit?.index, 1);
    assert.equal(hit?.part, 'out');
    assert.equal(hitTestAnchor(curve(), [200, 40], 8), null);
    assert.equal(hitTestAnchor(curve(), [201, 1], 8)?.part, 'anchor');
  });
  it('selectAnchorsInRect marquees anchors, optionally via handles', () => {
    assert.deepEqual(selectAnchorsInRect(curve(), { x: 150, y: -10, width: 100, height: 20 }), [1]);
    assert.deepEqual(
      selectAnchorsInRect(curve(), { x: 250, y: -10, width: 20, height: 20 }, true), [1]);
    assert.deepEqual(selectAnchorsInRect(curve(), { x: 250, y: -10, width: 20, height: 20 }), []);
  });
  it('moveAnchor carries handles and honours axis / angle / snap / bounds', () => {
    const moved = moveAnchor(curve(), 1, [10, 30], { axis: 'x' });
    ptNear([moved[1].x, moved[1].y], [210, 0]);
    ptNear(moved[1].out!, [270, 0]);
    const angled = moveAnchor(curve(), 1, [100, 100], { angleDeg: 0 });
    ptNear([angled[1].x, angled[1].y], [300, 0]);
    const snapped = moveAnchor(curve(), 1, [13, 7], { snapIncrement: 10 });
    ptNear([snapped[1].x, snapped[1].y], [210, 10]);
    const bounded = moveAnchor(curve(), 1, [500, 0],
      { bounds: { x: 0, y: -50, width: 300, height: 100 } });
    near(bounded[1].x, 300);
  });
  it('moveAnchors moves a multi-selection once, input untouched', () => {
    const input = curve();
    const moved = moveAnchors(input, [0, 2, 2], [0, 50]);
    near(moved[0].y, 150); near(moved[2].y, 150); near(moved[1].y, 0);
    near(input[0].y, 100);
    assert.throws(() => moveAnchors(input, [9], [0, 0]), RangeError);
  });
  it('nudgeAnchors steps in four directions', () => {
    near(nudgeAnchors(curve(), [1], 'left', 5)[1].x, 195);
    near(nudgeAnchors(curve(), [1], 'down', 5)[1].y, 5);
    near(nudgeAnchors(curve(), [1], 'up')[1].y, -1);
    near(nudgeAnchors(curve(), [1], 'right', 2)[1].x, 202);
  });
  it('constrainPointToAngle snaps direction, keeps distance', () => {
    const p = constrainPointToAngle([0, 0], [100, 10], 45);
    ptNear(p, [Math.hypot(100, 10), 0], 0.001);
    ptNear(constrainPointToAngle([5, 5], [5, 5]), [5, 5]);
  });
});

describe('handle numeric control', () => {
  it('handleMetrics reports length/angle, null when absent', () => {
    const m = handleMetrics(curve()[1], 'out')!;
    near(m.length, 60); near(m.angleDeg, 0); near(m.dx, 60);
    assert.equal(handleMetrics(curve()[0], 'in'), null);
  });
  it('moveHandle drags with mirroring modes and snapping', () => {
    const both = moveHandle(curve(), 1, 'out', [200, 80], { mirror: 'both' });
    ptNear(both[1].out!, [200, 80]);
    ptNear(both[1].in!, [200, -80]);
    const angleOnly = moveHandle(curve(), 1, 'out', [200, 80], { mirror: 'angle' });
    near(handleMetrics(angleOnly[1], 'in')!.length, 60); // length preserved
    near(handleMetrics(angleOnly[1], 'in')!.angleDeg, -90);
    const lengthOnly = moveHandle(curve(), 1, 'out', [290, 0], { mirror: 'length' });
    near(handleMetrics(lengthOnly[1], 'in')!.length, 90);
    near(handleMetrics(lengthOnly[1], 'in')!.angleDeg, 180);
    const snapped = moveHandle(curve(), 1, 'out', [263, 9],
      { angleSnapDeg: 45, lengthSnap: 10 });
    near(handleMetrics(snapped[1], 'out')!.angleDeg, 0);
    near(handleMetrics(snapped[1], 'out')!.length, 60);
    const retracted = moveHandle(curve(), 1, 'out', [200, 0]);
    assert.equal(retracted[1].out, undefined);
    const clamped = moveHandle(curve(), 1, 'out', [400, 0], { maxLength: 50 });
    near(handleMetrics(clamped[1], 'out')!.length, 50);
  });
  it('setHandleNumeric / adjust / scale / rotate', () => {
    const set = setHandleNumeric(curve(), 1, 'out', { length: 100, angleDeg: 90 });
    ptNear(set[1].out!, [200, 100]);
    const adj = adjustHandleNumeric(curve(), 1, 'out', { dLength: 40, dAngleDeg: -90 });
    near(handleMetrics(adj[1], 'out')!.length, 100);
    near(handleMetrics(adj[1], 'out')!.angleDeg, -90);
    near(handleMetrics(scaleHandle(curve(), 1, 'out', 0.5)[1], 'out')!.length, 30);
    near(handleMetrics(rotateHandle(curve(), 1, 'out', 45)[1], 'out')!.angleDeg, 45);
    // Creating a handle where none existed uses the side default angle.
    const created = setHandleNumeric(curve(), 0, 'in', { length: 30 });
    near(handleMetrics(created[0], 'in')!.angleDeg, 180);
  });
  it('retractHandle, alignHandlesCollinear, equalizeHandles, classifyAnchor', () => {
    assert.equal(retractHandle(curve(), 1, 'in')[1].in, undefined);
    const bare = retractHandle(curve(), 1, 'both')[1];
    assert.equal(bare.in, undefined); assert.equal(bare.out, undefined);
    const kinked: VectorNode[] = [{ x: 0, y: 0, in: [-50, 30], out: [60, 0] }];
    assert.equal(classifyAnchor(kinked[0]), 'corner');
    const aligned = alignHandlesCollinear(kinked, 0, 'out');
    near(handleMetrics(aligned[0], 'in')!.angleDeg, 180);
    near(handleMetrics(aligned[0], 'in')!.length, Math.hypot(50, 30));
    assert.equal(classifyAnchor(aligned[0]), 'smooth');
    const equal = equalizeHandles(aligned, 0);
    near(handleMetrics(equal[0], 'in')!.length, handleMetrics(equal[0], 'out')!.length);
    assert.equal(classifyAnchor(equal[0]), 'symmetric');
    assert.equal(classifyAnchor(curve()[1]), 'symmetric');
    assert.equal(classifyAnchor(curve()[0]), 'corner');
    assert.deepEqual(equalizeHandles(square(), 0), square());
  });
});

describe('convert anchor point tool', () => {
  it('dragging out of a corner creates symmetric handles; tiny drag corners it', () => {
    const converted = convertAnchorWithDrag(square(), 0, [40, -30]);
    ptNear(converted[0].out!, [40, -30]);
    ptNear(converted[0].in!, [-40, 30]);
    assert.equal(classifyAnchor(converted[0]), 'symmetric');
    const collapsed = convertAnchorWithDrag(curve(), 1, [201, 0]);
    assert.equal(collapsed[1].in, undefined);
    assert.equal(collapsed[1].out, undefined);
  });
  it('convertAnchorToCorner retracts, convertAnchorToSmooth fits tangent', () => {
    assert.equal(classifyAnchor(convertAnchorToCorner(curve(), 1)[1]), 'corner');
    const smoothed = convertAnchorToSmooth(square(), 1, { closed: true });
    // Neighbours (0,0) and (100,100): tangent runs down-right at 45deg.
    near(handleMetrics(smoothed[1], 'out')!.angleDeg, 45, 0.001);
    near(handleMetrics(smoothed[1], 'in')!.angleDeg, -135, 0.001);
    const sym = convertAnchorToSmooth(curve(), 1, { symmetric: true });
    near(handleMetrics(sym[1], 'in')!.length, handleMetrics(sym[1], 'out')!.length);
    const endpoint = convertAnchorToSmooth(curve(), 0);
    assert.equal(endpoint[0].in, undefined);
    assert.ok(endpoint[0].out);
  });
});

describe('add / delete anchor with shape preservation', () => {
  it('addAnchorAt subdivides without changing the curve', () => {
    const before = curve();
    const after = addAnchorAt(before, 0, 0.5);
    assert.equal(after.length, 4);
    const dev = shapeDeviation(before, after);
    assert.ok(dev.max < 0.5, `deviation ${dev.max}`);
    assert.throws(() => addAnchorAt(before, 2), RangeError);
    assert.equal(addAnchorAt(square(), 3, 0.5, true).length, 5);
  });
  it('closestPointOnPath and addAnchorNearest land on the curve', () => {
    const closest = closestPointOnPath(curve(), [200, -60])!;
    assert.ok(closest.distance > 40 && closest.distance < 70);
    near(closest.point[0], 200, 15);
    const { nodes, insertedIndex } = addAnchorNearest(curve(), [100, -40]);
    assert.equal(nodes.length, 4);
    assert.ok(insertedIndex === 1 || insertedIndex === 2);
    assert.ok(shapeDeviation(curve(), nodes).max < 0.5);
    assert.equal(closestPointOnPath([{ x: 0, y: 0 }], [0, 0]), null);
  });
  it('shapeDeviation is zero for identical paths, grows with a move', () => {
    near(shapeDeviation(curve(), curve()).max, 0, 0.001);
    const moved = moveAnchor(curve(), 1, [0, 40]);
    const dev = shapeDeviation(curve(), moved);
    assert.ok(dev.max > 20 && dev.mean > 0 && dev.rms >= dev.mean);
  });
  it('deleteAnchorPreserving refits and reports a small error', () => {
    const dense = addAnchorAt(addAnchorAt(curve(), 0, 0.5), 2, 0.5);
    const { nodes, error, removedIndex } = deleteAnchorPreserving(dense, 1);
    assert.equal(nodes.length, dense.length - 1);
    assert.equal(removedIndex, 1);
    assert.ok(error.max < 6, `error ${error.max}`);
    // Endpoint deletion and guards.
    const trimmed = deleteAnchorPreserving(curve(), 0);
    assert.equal(trimmed.nodes.length, 2);
    assert.throws(() => deleteAnchorPreserving(square().slice(0, 3), 0, true), RangeError);
    const closedDel = deleteAnchorPreserving(
      curvaturePathWithTension([[0, 0], [100, -40], [200, 0], [100, 80]], { closed: true }),
      1, true);
    assert.equal(closedDel.nodes.length, 3);
    assert.ok(Number.isFinite(closedDel.error.max));
  });
});

describe('average and join', () => {
  it('averageAnchorsInPath moves selected anchors to their average', () => {
    const averaged = averageAnchorsInPath(curve(), [0, 2]);
    ptNear([averaged[0].x, averaged[0].y], [200, 100]);
    ptNear([averaged[2].x, averaged[2].y], [200, 100]);
    const xOnly = averageAnchorsInPath(curve(), [0, 1], 'x');
    near(xOnly[0].x, 100); near(xOnly[0].y, 100);
    assert.deepEqual(averageAnchorsInPath(curve(), [1]), curve());
  });
  it('joinEndpoints merges closest endpoints within tolerance', () => {
    const a: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0, in: [60, 0] }];
    const b: VectorNode[] = [{ x: 106, y: 2, out: [150, 0] }, { x: 200, y: 0 }];
    const joined = joinEndpoints(a, b, { tolerance: 10 });
    assert.ok(joined.joined && joined.merged);
    assert.deepEqual(joined.meeting, ['a-end', 'b-start']);
    assert.equal(joined.nodes!.length, 3);
    ptNear([joined.nodes![1].x, joined.nodes![1].y], [103, 1]);
    assert.ok(joined.nodes![1].in && joined.nodes![1].out);
    // Reversed orientation: b given backwards still joins end-to-end.
    const flipped = joinEndpoints(a, [...b].reverse(), { tolerance: 10 });
    assert.deepEqual(flipped.meeting, ['a-end', 'b-end']);
    assert.equal(flipped.nodes!.length, 3);
    const smooth = joinEndpoints(a, b, { tolerance: 10, mode: 'smooth' });
    assert.notEqual(classifyAnchor(smooth.nodes![1]), 'corner');
    const first = joinEndpoints(a, b, { tolerance: 10, mode: 'first' });
    ptNear([first.nodes![1].x, first.nodes![1].y], [100, 0]);
  });
  it('joinEndpoints refuses beyond tolerance unless connecting a segment', () => {
    const a: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const b: VectorNode[] = [{ x: 300, y: 0 }, { x: 400, y: 0 }];
    const refused = joinEndpoints(a, b, { tolerance: 8 });
    assert.equal(refused.joined, false);
    assert.equal(refused.nodes, null);
    near(refused.distance, 200);
    const connected = joinEndpoints(a, b, { tolerance: 8, connectWithSegment: true });
    assert.ok(connected.joined && !connected.merged);
    assert.equal(connected.nodes!.length, 4);
  });
  it('closePathEndpoints merges near endpoints or reports the gap', () => {
    const almost: VectorNode[] = [
      { x: 0, y: 0, out: [30, 0] }, { x: 100, y: 0 }, { x: 100, y: 100 },
      { x: 4, y: 3, in: [0, 60] },
    ];
    const closed = closePathEndpoints(almost, { tolerance: 8 });
    assert.ok(closed.closed);
    assert.equal(closed.nodes.length, 3);
    assert.ok(closed.nodes[0].in && closed.nodes[0].out);
    const gap = closePathEndpoints(square(), { tolerance: 8 });
    assert.equal(gap.closed, false);
    near(gap.distance, 100);
    assert.ok(closePathEndpoints(square(), { connectWithSegment: true }).closed);
  });
});

describe('curvature tool with tension', () => {
  const pts: [number, number][] = [[0, 100], [100, 0], [200, 100], [300, 0]];
  it('tension 0 flows, tension 1 straightens, negative overshoots', () => {
    const flowing = curvaturePathWithTension(pts, { tension: 0 });
    assert.ok(flowing[1].in && flowing[1].out);
    const straight = curvaturePathWithTension(pts, { tension: 1 });
    assert.ok(straight.every(n => !n.in && !n.out));
    const loose = curvaturePathWithTension(pts, { tension: -1 });
    assert.ok(handleMetrics(loose[1], 'out')!.length >
      handleMetrics(flowing[1], 'out')!.length * 1.9);
    // Handles stay collinear through each point (curvature smoothness).
    assert.equal(classifyAnchor(flowing[1]), 'symmetric');
  });
  it('per-point tensions and corner indices', () => {
    const mixed = curvaturePathWithTension(pts, { tensions: [0, 1, 0, 0] });
    assert.equal(mixed[1].in, undefined);
    assert.ok(mixed[2].in);
    const cornered = curvaturePathWithTension(pts, { cornerIndices: [2] });
    assert.equal(cornered[2].in, undefined);
    assert.equal(cornered[1].out, undefined); // segment into corner straightens
    assert.ok(cornered[1].in);
    const closed = curvaturePathWithTension(pts, { closed: true });
    assert.ok(closed[0].in && closed[3].out);
    assert.deepEqual(curvaturePathWithTension([[1, 2]]), [{ x: 1, y: 2 }]);
  });
});

describe('pen preview and session', () => {
  it('penPreviewSegment rubber-bands with drag mirror and close detection', () => {
    const last: VectorNode = { x: 0, y: 0, out: [50, -40] };
    const preview = penPreviewSegment(last, [200, 0], { dragPoint: [240, 30] });
    ptNear(preview.cubic[1], [50, -40]);
    ptNear(preview.cubic[2], [160, -30]); // mirrored drag
    assert.ok(preview.length > 200);
    near(preview.angleDeg, 0);
    assert.equal(preview.sampled.length, 17);
    const closing = penPreviewSegment(last, [6, 4],
      { startPoint: [0, 0], closeTolerance: 8 });
    assert.ok(closing.willClose);
    ptNear(closing.cursor, [0, 0]);
    const constrained = penPreviewSegment(last, [200, 30], { constrainAngleDeg: 45 });
    near(constrained.angleDeg, 0);
  });
  it('AnchorPenSession: click, drag, break, preview, undo, close', () => {
    const pen = new AnchorPenSession();
    assert.equal(pen.preview([10, 10]), null);
    pen.click([0, 100], { dragTo: [60, 40] });
    assert.equal(pen.nodes[0].in, undefined); // first point: out only
    pen.click([200, 0], { dragTo: [260, 0] });
    ptNear(pen.nodes[1].in!, [140, 0]); // mirrored incoming handle
    pen.click([400, 100], { breakOutTo: [430, 160] });
    assert.equal(pen.nodes[2].in, undefined);
    ptNear(pen.nodes[2].out!, [430, 160]);
    const preview = pen.preview([5, 95], { closeTolerance: 10 });
    assert.ok(preview?.willClose);
    assert.equal(pen.count, 3);
    assert.ok(pen.undoLast());
    assert.equal(pen.count, 2);
    const nodes = pen.close();
    assert.ok(pen.closed);
    assert.equal(nodes.length, 2);
    assert.throws(() => pen.click([0, 0]), /closed/);
    const open = new AnchorPenSession().click([0, 0]).click([100, 0],
      { constrainAngleDeg: 45 });
    assert.equal(open.finish().length, 2);
    ptNear(open.startPoint!, [0, 0]);
  });
});

describe('smart snapping', () => {
  const target = { nodes: curve(), closed: false };
  it('snaps to anchors before curve, guides, and grid', () => {
    const toAnchor = snapAnchor([203, 4], { paths: [target], guidesX: [205] }, 10);
    assert.equal(toAnchor.kind, 'anchor');
    ptNear(toAnchor.point, [200, 0]);
    assert.equal(toAnchor.anchorIndex, 1);
    const toCurve = snapAnchor([100, -20], { paths: [target] }, 40);
    assert.equal(toCurve.kind, 'path');
    assert.ok(toCurve.distance <= 40);
    const toGuide = snapAnchor([103, 207], { guidesX: [100], guidesY: [210] }, 8);
    assert.equal(toGuide.kind, 'guide');
    ptNear(toGuide.point, [100, 210]);
    const toGrid = snapAnchor([103, 97], { grid: 50 }, 8);
    assert.equal(toGrid.kind, 'grid');
    ptNear(toGrid.point, [100, 100]);
    const none = snapAnchor([33, 33], { grid: 50 }, 5);
    assert.equal(none.kind, null);
    ptNear(none.point, [33, 33]);
    const loose = snapAnchor([1, 1], { points: [[0, 0]] }, 5);
    assert.equal(loose.kind, 'anchor');
  });
});

describe('reflect and swap handles', () => {
  it('reflectHandles flips across horizontal / vertical / angled axes', () => {
    const node: VectorNode[] = [{ x: 100, y: 100, in: [60, 70], out: [150, 130] }];
    const horiz = reflectHandles(node, 0, 'horizontal');
    ptNear(horiz[0].out!, [150, 70]);
    ptNear(horiz[0].in!, [60, 130]);
    const vert = reflectHandles(node, 0, 'vertical', 'out');
    ptNear(vert[0].out!, [50, 130]);
    ptNear(vert[0].in!, [60, 70]); // untouched side
    const diag = reflectHandles(node, 0, 45, 'out');
    // (50,30) reflected across y=x line becomes (30,50).
    ptNear(diag[0].out!, [130, 150]);
    // Double reflection restores.
    ptNear(reflectHandles(horiz, 0, 'horizontal')[0].out!, [150, 130]);
  });
  it('swapHandles exchanges in and out', () => {
    const swapped = swapHandles(curve(), 1);
    ptNear(swapped[1].in!, [260, 0]);
    ptNear(swapped[1].out!, [140, 0]);
    const oneSided = swapHandles(curve(), 0);
    ptNear(oneSided[0].in!, [80, 0]);
    assert.equal(oneSided[0].out, undefined);
  });
});

describe('path direction and anchor ordering', () => {
  it('pathDirection reads screen-clockwise, setPathDirection flips', () => {
    const dir = pathDirection(square());
    assert.equal(dir.orientation, 'clockwise');
    near(dir.signedArea, 10000, 1);
    const flipped = setPathDirection(square(), 'counterclockwise');
    assert.equal(pathDirection(flipped).orientation, 'counterclockwise');
    assert.deepEqual(setPathDirection(square(), 'clockwise'), square());
    const reversed = reverseAnchorOrder(curve());
    ptNear([reversed[0].x, reversed[0].y], [400, 100]);
    ptNear(reversed[0].out!, [320, 0]); // in became out
  });
  it('rotateAnchorOrder / setFirstAnchorNearest keep the shape', () => {
    const rotated = rotateAnchorOrder(square(), 2);
    ptNear([rotated[0].x, rotated[0].y], [100, 100]);
    near(pathDirection(rotated).signedArea, 10000, 1);
    const first = setFirstAnchorNearest(square(), [95, 8]);
    ptNear([first[0].x, first[0].y], [100, 0]);
    assert.deepEqual(setFirstAnchorNearest([], [0, 0]), []);
  });
  it('moveAnchorInOrder and reorderAnchors with permutation guard', () => {
    const moved = moveAnchorInOrder(square(), 0, 2);
    ptNear([moved[2].x, moved[2].y], [0, 0]);
    const reordered = reorderAnchors(square(), [3, 2, 1, 0]);
    ptNear([reordered[0].x, reordered[0].y], [0, 100]);
    assert.throws(() => reorderAnchors(square(), [0, 0, 1, 2]), RangeError);
  });
  it('sortAnchorsAroundCentroid untangles a bow-tie ordering', () => {
    const bowTie: VectorNode[] = [
      { x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 },
    ];
    const sorted = sortAnchorsAroundCentroid(bowTie, 'clockwise');
    near(Math.abs(pathDirection(sorted).signedArea), 10000, 1);
    const ccw = sortAnchorsAroundCentroid(bowTie, 'counterclockwise');
    assert.equal(pathDirection(ccw).orientation, 'counterclockwise');
  });
});

describe('measurement and display model', () => {
  it('segmentMetrics: length, chord, handle ratios, exact bounds', () => {
    const straight = segmentMetrics([{ x: 0, y: 0 }, { x: 300, y: 400 }], 0);
    near(straight.length, 500, 0.001);
    near(straight.chordLength, 500);
    near(straight.outHandleRatio, 0);
    const arch = segmentMetrics(curve(), 0);
    assert.ok(arch.length > arch.chordLength);
    near(arch.outHandleRatio, Math.hypot(80, 100) / Math.hypot(200, 100), 0.001);
    assert.ok(arch.bounds.y < 100 && arch.bounds.height > 0);
    assert.throws(() => segmentMetrics(curve(), 5), RangeError);
  });
  it('pathLength sums segments, closed adds the closing segment', () => {
    near(pathLength(square(), true), 400, 0.001);
    near(pathLength(square(), false), 300, 0.001);
    assert.ok(pathLength(curve()) > 400);
  });
  it('segmentCurvatureAt is zero straight, positive on a bend', () => {
    near(segmentCurvatureAt([{ x: 0, y: 0 }, { x: 100, y: 0 }], 0, 0.5), 0, 1e-9);
    assert.ok(segmentCurvatureAt(curve(), 0, 0.5) > 0);
  });
  it('anchorTangentAngle and anchorInteriorAngle', () => {
    near(anchorTangentAngle(curve(), 1), 0);
    near(anchorTangentAngle(square(), 1, true), 45);
    near(anchorInteriorAngle(square(), 1, true), 90);
    near(anchorInteriorAngle(
      [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 1), 180);
  });
  it('anchorDisplayModel classifies glyphs and selection fill', () => {
    const model = anchorDisplayModel(curve(), [1]);
    assert.equal(model.length, 3);
    assert.equal(model[1].kind, 'symmetric');
    assert.ok(model[1].selected && model[1].filled);
    assert.ok(!model[0].filled);
    assert.equal(model[1].handles.length, 2);
    near(model[1].handles[1].length, 60);
  });
});
