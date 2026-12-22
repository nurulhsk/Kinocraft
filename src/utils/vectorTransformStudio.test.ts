import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VectorNode } from './vectorForge';
import { ellipseNodes } from './vectorIllustratorControls';
import {
  alignShapesTo, alignToArtboard, alignToKeyObject, applyMatrixToPoint,
  boundingBoxHandles, computeFreeTransform, distributeSpacing,
  distributeSpacingDetailed, freeTransform, freeTransformSelection,
  invertMatrix, isReflection, multiplyMatrix, preciseBounds, referencePointOf,
  reflectNodes, reflectWithCopy, reshapeSegment, reshapeSegmentBy,
  reshapeSegmentDetailed, rotateNodes, rotateWithCopy, scaleNodes,
  scaleWithCopy, seededRandom, segmentMidpoint, shearNodes, shearWithCopy,
  simplifyCurve, simplifyCurveDetailed, smartGuideLines, snapPointToSmartGuides,
  snapShapeToSmartGuides, smoothStroke, smoothStrokeDetailed, transformEach,
  transformEachDetailed, transformWithCopy, turningAngleDeg,
} from './vectorTransformStudio';

const rect = (x: number, y: number, w: number, h: number): VectorNode[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
];
const near = (a: number, b: number, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);
const ptNear = (p: readonly number[], q: readonly number[], eps = 1e-6) => {
  near(p[0], q[0], eps); near(p[1], q[1], eps);
};

describe('exact bounds & reference points', () => {
  it('ellipse bounds are exact, not sampled', () => {
    const b = preciseBounds(ellipseNodes(500, 400, 200, 120));
    near(b.minX, 300); near(b.maxX, 700); near(b.minY, 280); near(b.maxY, 520);
  });
  it('bounds include Bézier extrema beyond the anchors', () => {
    // Arch peaking at y=75 midway, anchors all at y=100.
    const arch: VectorNode[] = [
      { x: 0, y: 100, out: [0, 0] }, { x: 100, y: 100, in: [100, 0] },
    ];
    near(preciseBounds(arch, false).minY, 25);
  });
  it('9-point reference grid resolves', () => {
    const b = preciseBounds(rect(100, 200, 80, 40));
    ptNear(referencePointOf(b, 'top-left'), [100, 200]);
    ptNear(referencePointOf(b, 'center'), [140, 220]);
    ptNear(referencePointOf(b, 'bottom-right'), [180, 240]);
    ptNear(referencePointOf(b, 'middle-left'), [100, 220]);
  });
  it('matrix compose/invert round-trips and detects reflection', () => {
    const m = multiplyMatrix([2, 0, 0, 3, 10, 20], [0, 1, -1, 0, 0, 0]);
    const p = applyMatrixToPoint(m, [5, 7]);
    ptNear(applyMatrixToPoint(invertMatrix(m), p), [5, 7]);
    assert.equal(isReflection([-1, 0, 0, 1, 0, 0]), true);
    assert.equal(isReflection(m), false);
    assert.throws(() => invertMatrix([0, 0, 0, 0, 0, 0]), RangeError);
  });
});

describe('free transform (bounding box)', () => {
  it('dragging SE scales about the opposite NW corner', () => {
    const r = freeTransform(rect(100, 100, 100, 50), { handle: 'se', dragTo: [300, 250] });
    ptNear(r.referencePoint, [100, 100]);
    near(r.scaleX, 2); near(r.scaleY, 3);
    near(r.boundsAfter.minX, 100); near(r.boundsAfter.maxX, 300);
    near(r.boundsAfter.minY, 100); near(r.boundsAfter.maxY, 250);
  });
  it('edge handle scales one axis only', () => {
    const r = freeTransform(rect(0, 0, 100, 100), { handle: 'e', dragTo: [150, 999] });
    near(r.scaleX, 1.5); near(r.scaleY, 1);
    near(r.boundsAfter.maxY, 100);
  });
  it('fromCenter (Alt-drag) scales about the centre', () => {
    const r = freeTransform(rect(0, 0, 100, 100), { handle: 'se', dragTo: [150, 150], fromCenter: true });
    ptNear(r.referencePoint, [50, 50]);
    near(r.scaleX, 2); near(r.boundsAfter.minX, -50); near(r.boundsAfter.maxX, 150);
  });
  it('named reference point pins that corner', () => {
    const r = freeTransform(rect(0, 0, 100, 100),
      { scaleX: 0.5, scaleY: 0.5, reference: 'bottom-right' });
    near(r.boundsAfter.maxX, 100); near(r.boundsAfter.maxY, 100);
    near(r.boundsAfter.minX, 50); near(r.boundsAfter.minY, 50);
  });
  it('constrainProportions locks the aspect ratio', () => {
    const r = freeTransform(rect(0, 0, 100, 100),
      { handle: 'se', dragTo: [260, 180], constrainProportions: true });
    near(r.scaleX, r.scaleY);
    near(r.boundsAfter.maxX, r.boundsAfter.maxY);
  });
  it('dragging past the reference flips the shape', () => {
    const r = freeTransform(rect(0, 0, 100, 100), { handle: 'se', dragTo: [-50, 200] });
    near(r.scaleX, -0.5);
    near(r.boundsAfter.minX, -50); near(r.boundsAfter.maxX, 0);
  });
  it('selection transforms as one box, keeping relative layout', () => {
    const shapes = [rect(0, 0, 50, 50), rect(150, 0, 50, 50)];
    const r = freeTransformSelection(shapes, { scaleX: 2, scaleY: 1, reference: 'top-left' });
    // Gap doubles too: second shape starts at 300, not 200.
    near(preciseBounds(r.shapes[1]).minX, 300);
    near(r.boundsAfter.maxX, 400);
  });
  it('boundingBoxHandles gives 8 handles; drag without handle throws', () => {
    const handles = boundingBoxHandles(preciseBounds(rect(0, 0, 10, 20)));
    assert.equal(handles.length, 8);
    ptNear(handles.find(h => h.handle === 'se')!.point, [10, 20]);
    assert.throws(() => computeFreeTransform(preciseBounds(rect(0, 0, 1, 1)), { dragTo: [5, 5] }), RangeError);
  });
});

describe('rotate / scale / reflect / shear with copy', () => {
  it('rotate about centre and about an explicit anchor', () => {
    const b = preciseBounds(rotateNodes(rect(0, 0, 100, 50), 90));
    near(b.maxX - b.minX, 50, 1e-9); near(b.maxY - b.minY, 100, 1e-9);
    const swung = rotateNodes(rect(100, 0, 10, 10), 90, [0, 0]);
    near(preciseBounds(swung).maxX, 0, 1e-9); // swung to negative-x side
  });
  it('rotateWithCopy steps cumulatively: original + 30/60/90', () => {
    const copies = rotateWithCopy(rect(100, -5, 40, 10), 30, [0, 0], 3);
    assert.equal(copies.length, 4);
    ptNear([copies[0][0].x, copies[0][0].y], [100, -5]); // original untouched
    // 90° copy: (100,-5) → (5,100)
    ptNear([copies[3][0].x, copies[3][0].y], [5, 100], 1e-9);
  });
  it('scaleWithCopy grows each copy; copies=0 returns just transformed', () => {
    const copies = scaleWithCopy(rect(0, 0, 10, 10), 2, 2, [0, 0], 2);
    assert.equal(copies.length, 3);
    near(preciseBounds(copies[2]).maxX, 40); // 10 → 20 → 40
    const single = transformWithCopy(rect(0, 0, 10, 10), { scaleX: 3, anchor: [0, 0] }, { copies: 0 });
    assert.equal(single.length, 1);
    near(preciseBounds(single[0]).maxX, 30);
  });
  it('reflect vertical/horizontal/arbitrary axis', () => {
    const shape = rect(10, 0, 30, 10);
    near(preciseBounds(reflectNodes(shape, 'vertical', [0, 0])).maxX, -10);
    near(preciseBounds(reflectNodes(shape, 'horizontal', [0, 0])).maxY, 0);
    // Reflect across 45° line swaps x and y.
    const diag = reflectNodes([{ x: 10, y: 0 }], { angleDeg: 45 }, [0, 0]);
    ptNear([diag[0].x, diag[0].y], [0, 10], 1e-9);
    const withCopy = reflectWithCopy(shape, 'vertical', [50, 0], 1);
    assert.equal(withCopy.length, 2);
    near(preciseBounds(withCopy[1]).minX, 60); // mirrored about x=50
  });
  it('shear leans the shape; shearWithCopy accumulates; 90° throws', () => {
    const sheared = shearNodes(rect(0, 0, 100, 100), 45, 'horizontal', [0, 0]);
    // Top edge (y=0) fixed, bottom edge shifted +100 in x.
    near(sheared[0].x, 0); near(sheared[2].x, 200);
    const copies = shearWithCopy(rect(0, 0, 100, 100), 45, 'horizontal', [0, 0], 2);
    near(copies[2][2].x, 300); // double shear
    const vertical = shearNodes(rect(0, 0, 100, 100), 45, 'vertical', [0, 0]);
    near(vertical[1].y, 100); // right edge pushed down
    assert.throws(() => shearNodes(rect(0, 0, 1, 1), 90), RangeError);
  });
  it('combined spec moves after rotating about the anchor', () => {
    const [moved] = transformWithCopy(rect(100, 0, 10, 10),
      { rotateDeg: 90, moveX: 10, anchor: [0, 0] });
    near(preciseBounds(moved).minX, 0, 1e-9);
    near(preciseBounds(moved).minY, 100, 1e-9);
  });
});

describe('transform each', () => {
  const shapes = () => [rect(0, 0, 40, 40), rect(200, 0, 40, 40), rect(400, 0, 40, 40)];
  it('each shape scales/rotates about its OWN centre', () => {
    const out = transformEach(shapes(), { scaleX: 2, scaleY: 2 });
    // Centres stay at 20 / 220 / 420 — selection-scale would move them.
    out.forEach((s, i) => {
      const b = preciseBounds(s);
      near((b.minX + b.maxX) / 2, 20 + i * 200);
      near(b.maxX - b.minX, 80);
    });
  });
  it('move + reflect each, reference point honoured', () => {
    const r = transformEachDetailed(shapes(), { moveX: 15, reflectX: true, reference: 'top-left' });
    near(r.applied[0].moveX, 15);
    ptNear(r.applied[1].anchor, [200, 0]);
    // Reflected about own left edge then moved: spans 15-40 .. 15
    near(preciseBounds(r.shapes[0]).minX, -25);
    near(preciseBounds(r.shapes[0]).maxX, 15);
  });
  it('seeded random is deterministic: same seed identical, other seed differs', () => {
    const spec = { random: { seed: 42, moveX: 30, rotateDeg: 45, scaleX: 0.4 } };
    const a = transformEach(shapes(), spec);
    const b = transformEach(shapes(), spec);
    assert.deepEqual(a, b);
    const c = transformEach(shapes(), { random: { seed: 7, moveX: 30, rotateDeg: 45, scaleX: 0.4 } });
    assert.notDeepEqual(a, c);
  });
  it('random values stay inside their ± ranges', () => {
    const r = transformEachDetailed(
      Array.from({ length: 25 }, (_, i) => rect(i * 100, 0, 10, 10)),
      { moveX: 5, rotateDeg: 10, random: { seed: 3, moveX: 20, rotateDeg: 30, scaleX: 0.3 } },
    );
    for (const a of r.applied) {
      assert.ok(a.moveX >= -15 && a.moveX <= 25, `moveX ${a.moveX}`);
      assert.ok(a.rotateDeg >= -20 && a.rotateDeg <= 40, `rotate ${a.rotateDeg}`);
      assert.ok(a.scaleX >= 0.7 && a.scaleX <= 1.3, `scale ${a.scaleX}`);
    }
    // And they actually vary per shape.
    assert.ok(new Set(r.applied.map(a => a.rotateDeg.toFixed(3))).size > 20);
  });
  it('random:true treats entered values as ± ranges around neutral', () => {
    const r = transformEachDetailed(shapes(), { rotateDeg: 30, moveX: 10, random: true, seed: 9 });
    for (const a of r.applied) {
      assert.ok(Math.abs(a.rotateDeg) <= 30);
      assert.ok(Math.abs(a.moveX) <= 10);
    }
    assert.deepEqual(
      transformEach(shapes(), { rotateDeg: 30, random: true, seed: 9 }),
      transformEach(shapes(), { rotateDeg: 30, random: true, seed: 9 }),
    );
  });
  it('seededRandom sequence is reproducible and in [0,1)', () => {
    const a = seededRandom(123), b = seededRandom(123);
    for (let i = 0; i < 50; i++) {
      const v = a();
      assert.equal(v, b());
      assert.ok(v >= 0 && v < 1);
    }
  });
});

describe('align to artboard / key object / selection', () => {
  const artboard = { x: 0, y: 0, width: 1000, height: 800 };
  it('align to artboard edges and centre', () => {
    const shapes = [rect(100, 100, 50, 50), rect(300, 200, 20, 20)];
    const left = alignToArtboard(shapes, 'left', artboard);
    left.forEach(s => near(preciseBounds(s).minX, 0));
    const centre = alignToArtboard(shapes, 'center', artboard);
    centre.forEach(s => { const b = preciseBounds(s); near((b.minX + b.maxX) / 2, 500); });
    const bottom = alignToArtboard(shapes, 'bottom', artboard);
    bottom.forEach(s => near(preciseBounds(s).maxY, 800));
  });
  it('key object is untouched (same reference), others align to it', () => {
    const shapes = [rect(0, 0, 50, 50), rect(200, 300, 80, 40), rect(500, 10, 10, 10)];
    const r = alignShapesTo(shapes, 'left', { kind: 'key', keyIndex: 1 });
    assert.equal(r.shapes[1], shapes[1]);
    ptNear(r.deltas[1], [0, 0]);
    near(preciseBounds(r.shapes[0]).minX, 200);
    near(preciseBounds(r.shapes[2]).minX, 200);
    const mid = alignToKeyObject(shapes, 'middle', 1);
    const b = preciseBounds(mid[0]);
    near((b.minY + b.maxY) / 2, 320); // key middle y
    assert.throws(() => alignToKeyObject(shapes, 'left', 9), RangeError);
  });
  it('align to selection uses the union box', () => {
    const shapes = [rect(0, 0, 50, 50), rect(200, 0, 50, 50)];
    const r = alignShapesTo(shapes, 'center', { kind: 'selection' });
    r.shapes.forEach(s => { const b = preciseBounds(s); near((b.minX + b.maxX) / 2, 125); });
  });
});

describe('distribute spacing (equal gaps)', () => {
  it('equal edge-to-edge gaps for different widths, ends fixed', () => {
    // widths 100, 20, 60 inside span 0..400 → gap = (400-180)/2 = 110
    const shapes = [rect(0, 0, 100, 10), rect(150, 0, 20, 10), rect(340, 0, 60, 10)];
    const r = distributeSpacingDetailed(shapes, 'horizontal');
    near(r.gap, 110);
    const bs = r.shapes.map(s => preciseBounds(s));
    near(bs[0].minX, 0); near(bs[2].maxX, 400); // outer extent preserved
    near(bs[1].minX - bs[0].maxX, 110);
    near(bs[2].minX - bs[1].maxX, 110);
    near(bs[1].minX, 210);
  });
  it('vertical distribution, original order restored, cross-axis untouched', () => {
    const shapes = [rect(5, 300, 10, 50), rect(7, 0, 10, 50), rect(9, 120, 10, 50)];
    const out = distributeSpacing(shapes, 'vertical');
    // Sorted y: 0,120,300 span 0..350, sizes 150 → gap 100 → starts 0,150,300
    near(preciseBounds(out[1]).minY, 0);
    near(preciseBounds(out[2]).minY, 150);
    near(preciseBounds(out[0]).minY, 300);
    near(preciseBounds(out[0]).minX, 5);
  });
  it('exact spacing steps out from the first shape', () => {
    const shapes = [rect(0, 0, 50, 10), rect(200, 0, 50, 10), rect(500, 0, 50, 10)];
    const out = distributeSpacing(shapes, 'horizontal', { spacing: 20 });
    near(preciseBounds(out[1]).minX, 70);
    near(preciseBounds(out[2]).minX, 140);
  });
  it('exact spacing anchored on a key object, both directions', () => {
    const shapes = [rect(0, 0, 50, 10), rect(200, 0, 50, 10), rect(500, 0, 50, 10)];
    const out = distributeSpacing(shapes, 'horizontal', { spacing: 20, keyIndex: 1 });
    near(preciseBounds(out[1]).minX, 200); // key stays
    near(preciseBounds(out[0]).minX, 130); // 200 - 20 - 50
    near(preciseBounds(out[2]).minX, 270);
  });
  it('fewer than two shapes is a no-op copy', () => {
    const one = [rect(0, 0, 10, 10)];
    const out = distributeSpacing(one, 'horizontal');
    assert.deepEqual(out, one);
    assert.notEqual(out[0], one[0]);
  });
});

describe('smart guides', () => {
  const others = () => [rect(200, 100, 100, 80), rect(500, 400, 60, 60)];
  it('snaps moving left edge to another shape right edge', () => {
    // Moving left at 304, other right edge at 300 → dx -4 within threshold.
    const r = snapShapeToSmartGuides(rect(304, 500, 50, 50), others(), { threshold: 6 });
    assert.equal(r.snappedX, true);
    near(r.dx, -4);
    near(preciseBounds(r.nodes).minX, 300);
    const guide = r.guides.find(g => g.orientation === 'vertical')!;
    assert.equal(guide.movingFeature, 'left');
    assert.equal(guide.targetFeature, 'right');
    assert.equal(guide.sourceIndex, 0);
    near(guide.position, 300);
  });
  it('snaps centres to centres on both axes', () => {
    // Other centre (250,140); moving centre (253,137) → dx -3, dy +3.
    const r = snapShapeToSmartGuides(rect(228, 112, 50, 50), others(), { threshold: 6 });
    near(r.dx, -3); near(r.dy, 3);
    assert.equal(r.guides.length, 2);
    assert.ok(r.guides.every(g => g.targetFeature === 'center' || g.targetFeature === 'middle'));
  });
  it('no snap beyond threshold; candidates report near misses only', () => {
    const r = snapShapeToSmartGuides(rect(320, 500, 50, 50), others(), { threshold: 6 });
    assert.equal(r.snappedX, false);
    near(r.dx, 0);
    assert.equal(r.guides.length, 0);
  });
  it('snaps to artboard edge/centre and can disable centres', () => {
    const artboard = { x: 0, y: 0, width: 1000, height: 800 };
    const r = snapShapeToSmartGuides(rect(4, 376, 50, 50), [], { threshold: 6, artboard });
    near(r.dx, -4); // to artboard left
    near(r.dy, -1); // centre 401 → artboard middle 400
    assert.ok(r.guides.every(g => g.sourceIndex === -1));
    const noCenters = snapShapeToSmartGuides(rect(228, 112, 50, 50), others(),
      { threshold: 6, snapCenters: false });
    assert.ok(noCenters.candidates.every(g =>
      g.targetFeature !== 'center' && g.targetFeature !== 'middle'));
  });
  it('guide lines list and point snap', () => {
    const lines = smartGuideLines(others());
    assert.deepEqual(lines.vertical, [200, 250, 300, 500, 530, 560]);
    const snapped = snapPointToSmartGuides([302, 138], others(), { threshold: 6 });
    ptNear(snapped.point, [300, 140]);
  });
});

describe('simplify (curve-fit tolerance + angle threshold)', () => {
  it('dense noisy circle simplifies to fewer anchors within tolerance', () => {
    const dense: VectorNode[] = Array.from({ length: 72 }, (_, i) => {
      const a = i / 72 * Math.PI * 2;
      const r = 200 + Math.sin(i * 2.7) * 3; // hand-drawn wobble
      return { x: 500 + Math.cos(a) * r, y: 500 + Math.sin(a) * r };
    });
    const r = simplifyCurveDetailed(dense, { tolerance: 6, angleThresholdDeg: 30 });
    assert.ok(r.keptAnchors < 30, `kept ${r.keptAnchors}`);
    assert.ok(r.removedAnchors > 40);
    assert.ok(r.maxDeviation <= 9, `deviation ${r.maxDeviation}`);
    assert.equal(r.cornerAnchors, 0); // a circle has no corners
    assert.ok(r.nodes.every(n => n.in && n.out)); // all smooth
  });
  it('larger tolerance keeps fewer anchors', () => {
    const wavy: VectorNode[] = Array.from({ length: 40 }, (_, i) => ({
      x: i * 25, y: 500 + Math.sin(i * 0.9) * 40,
    }));
    const fine = simplifyCurve(wavy, { tolerance: 2, closed: false });
    const coarse = simplifyCurve(wavy, { tolerance: 25, closed: false });
    assert.ok(coarse.length < fine.length);
    // Open-path endpoints survive exactly.
    ptNear([coarse[0].x, coarse[0].y], [0, 500]);
    ptNear([coarse[coarse.length - 1].x, coarse[coarse.length - 1].y],
      [wavy[39].x, wavy[39].y]);
  });
  it('sharp corners are protected and stay corners', () => {
    // Square with redundant anchors along each edge.
    const square: VectorNode[] = [
      { x: 0, y: 0 }, { x: 50, y: 1 }, { x: 100, y: 0 }, { x: 99, y: 50 },
      { x: 100, y: 100 }, { x: 50, y: 99 }, { x: 0, y: 100 }, { x: 1, y: 50 },
    ];
    const r = simplifyCurveDetailed(square, { tolerance: 4, angleThresholdDeg: 30 });
    assert.equal(r.keptAnchors, 4);
    assert.equal(r.cornerAnchors, 4);
    assert.ok(r.nodes.every(n => !n.in && !n.out));
    const b = preciseBounds(r.nodes);
    near(b.minX, 0); near(b.maxX, 100); near(b.minY, 0); near(b.maxY, 100);
  });
  it('angle threshold decides corner vs smooth for the same turn', () => {
    // Shallow zigzag: each peak turns ~37°.
    const zig: VectorNode[] = [
      { x: 0, y: 100 }, { x: 100, y: 60 }, { x: 200, y: 100 },
      { x: 300, y: 60 }, { x: 400, y: 100 },
    ];
    near(turningAngleDeg([0, 100], [100, 60], [200, 100]), 43.6, 0.5);
    const corners = simplifyCurveDetailed(zig,
      { tolerance: 2, angleThresholdDeg: 20, closed: false });
    assert.ok(corners.cornerAnchors >= 3);
    const smooth = simplifyCurveDetailed(zig,
      { tolerance: 2, angleThresholdDeg: 60, closed: false });
    assert.equal(smooth.cornerAnchors, 0);
    assert.ok(smooth.nodes.slice(1, -1).every(n => n.in && n.out));
  });
  it('nearly straight run collapses to its endpoints', () => {
    const line: VectorNode[] = Array.from({ length: 11 }, (_, i) => ({
      x: i * 50, y: 200 + (i % 2 ? 1.5 : -1.5),
    }));
    const out = simplifyCurve(line, { tolerance: 4, closed: false });
    assert.equal(out.length, 2);
  });
});

describe('smooth tool (stroke-based)', () => {
  // Closed blob with one spiky anchor at index 2.
  const spiky = (): VectorNode[] => [
    { x: 100, y: 300 }, { x: 200, y: 220 }, { x: 300, y: 120 },
    { x: 400, y: 220 }, { x: 500, y: 300 }, { x: 400, y: 420 },
    { x: 300, y: 460 }, { x: 200, y: 420 },
  ];
  it('only anchors under the brush move; far anchors byte-identical', () => {
    const input = spiky();
    const r = smoothStrokeDetailed(input, [[300, 120]], { radius: 90, strength: 0.8 });
    assert.ok(r.affectedIndices.includes(2));
    assert.ok(!r.affectedIndices.includes(6));
    assert.deepEqual(
      { x: r.nodes[6].x, y: r.nodes[6].y }, { x: 300, y: 460 });
    // Spike pulled toward neighbour midpoint (300,220).
    assert.ok(r.nodes[2].y > 120 && r.nodes[2].y < 220);
    assert.ok(r.maxMovement > 0);
    // Input not mutated.
    assert.equal(input[2].y, 120);
  });
  it('falloff: anchor on the stroke moves more than one at brush edge', () => {
    const r = smoothStrokeDetailed(spiky(), [[300, 120], [320, 130]],
      { radius: 160, strength: 1 });
    const w = (i: number) => r.weights.find(x => x.index === i)!.weight;
    assert.ok(w(2) > w(1) && w(1) > w(0));
    assert.ok(r.nodes[2].in && r.nodes[2].out); // refit smooth handles
  });
  it('more iterations / strength smooths further; stroke misses = no-op', () => {
    const once = smoothStroke(spiky(), [[300, 120]], { radius: 90, strength: 0.5 });
    const thrice = smoothStroke(spiky(), [[300, 120]],
      { radius: 90, strength: 0.5, iterations: 3 });
    assert.ok(thrice[2].y > once[2].y);
    const missed = smoothStrokeDetailed(spiky(), [[900, 900]], { radius: 50 });
    assert.equal(missed.affectedIndices.length, 0);
    assert.equal(missed.maxMovement, 0);
    assert.throws(() => smoothStroke(spiky(), [], {}), RangeError);
  });
  it('open-path endpoints stay fixed even under the brush', () => {
    const open: VectorNode[] = [
      { x: 0, y: 0 }, { x: 100, y: 80 }, { x: 200, y: 0 }, { x: 300, y: 80 },
    ];
    const r = smoothStrokeDetailed(open, [[0, 0], [100, 80]],
      { radius: 120, strength: 1, closed: false });
    ptNear([r.nodes[0].x, r.nodes[0].y], [0, 0]);
    assert.ok(r.affectedIndices.includes(1));
  });
});

describe('reshape tool (drag segment midpoint)', () => {
  it('midpoint lands exactly on the drag point, endpoints follow partly', () => {
    const shape = rect(0, 0, 200, 100);
    const r = reshapeSegmentDetailed(shape, 0, [100, -60]);
    ptNear(r.midpointBefore, [100, 0]);
    ptNear(r.midpointAfter, [100, -60], 1e-9);
    // Endpoints moved 25% of the -60 drag.
    near(r.nodes[0].y, -15); near(r.nodes[1].y, -15);
    // Handles created to bend the formerly straight edge.
    assert.ok(r.nodes[0].out && r.nodes[1].in);
    assert.ok(r.nodes[0].out![1] < -60); // handles overshoot: curve peaks at drag
  });
  it('neighbours decay, far anchors untouched', () => {
    const blob: VectorNode[] = Array.from({ length: 10 }, (_, i) => {
      const a = i / 10 * Math.PI * 2;
      return { x: 500 + Math.cos(a) * 200, y: 500 + Math.sin(a) * 200 };
    });
    const r = reshapeSegmentDetailed(blob, 0, [760, 430], { influence: 2, decay: 0.5 });
    const w = new Map(r.movedWeights.map(m => [m.index, m.weight]));
    near(w.get(0)!, 0.25); near(w.get(1)!, 0.25);
    near(w.get(2)!, 0.125); near(w.get(9)!, 0.125);
    near(w.get(3)!, 0.0625);
    assert.equal(w.has(5), false);
    ptNear([r.nodes[5].x, r.nodes[5].y], [blob[5].x, blob[5].y]);
    ptNear(r.midpointAfter, [760, 430], 1e-9);
  });
  it('endpointWeight 1 translates the segment rigidly', () => {
    const r = reshapeSegmentDetailed(rect(0, 0, 200, 100), 0, [100, -50],
      { endpointWeight: 1, influence: 0 });
    near(r.nodes[0].y, -50); near(r.nodes[1].y, -50);
    ptNear(r.midpointAfter, [100, -50], 1e-9);
  });
  it('curved segment reshapes and by-delta variant agrees', () => {
    const ellipse = ellipseNodes(500, 500, 200, 120);
    const mid = segmentMidpoint(ellipse, 0);
    const byPoint = reshapeSegment(ellipse, 0, [mid[0] + 40, mid[1]]);
    const byDelta = reshapeSegmentBy(ellipse, 0, [40, 0]);
    assert.deepEqual(byPoint, byDelta);
    ptNear(segmentMidpoint(byPoint, 0), [mid[0] + 40, mid[1]], 1e-9);
    assert.throws(() => reshapeSegment(ellipse, 9, [0, 0]), RangeError);
    assert.throws(() => reshapeSegment(ellipse, 3, [0, 0], { closed: false }), RangeError);
  });
});

describe('immutability', () => {
  it('operations never mutate their input nodes', () => {
    const input = rect(0, 0, 100, 100);
    const snapshot = JSON.parse(JSON.stringify(input));
    freeTransform(input, { handle: 'se', dragTo: [200, 200] });
    rotateWithCopy(input, 45, undefined, 2);
    transformEach([input], { rotateDeg: 30, random: { seed: 1, moveX: 10 } });
    alignToArtboard([input], 'center', { x: 0, y: 0, width: 500, height: 500 });
    distributeSpacing([input, rect(300, 0, 50, 50)], 'horizontal');
    simplifyCurve(input, { tolerance: 2 });
    smoothStroke(input, [[0, 0]], { radius: 80 });
    reshapeSegment(input, 0, [50, -40]);
    assert.deepEqual(input, snapshot);
  });
});
