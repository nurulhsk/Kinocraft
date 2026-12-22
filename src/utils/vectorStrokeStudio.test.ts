import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VectorNode } from './vectorForge';
import {
  VariableWidthTool, addWidthPoint, alignOffsets, applyCornerWidget,
  arrowheadAt, cornerMaxRadius, cornerWidgetHandles, cycleCornerStyle,
  dashIntervals, dashPreset, dashSegments, defaultArrowhead,
  deleteWidthPoint, makeCornerSpec, makeStrokePanel, makeWidthProfile,
  moveWidthPoint, normalizeDash, outlineCentreline, outlineStroke,
  outlineVariableWidthStroke, placeArrowheads, pointAtLength,
  polylineLength, rectWithCorners, sampleCentreline, setCornerSpec,
  setStrokePanel, signedArea, strokeBounds, strokePanelToVectorStyle,
  trimPolyline, widthAt, widthPointHandles, widthPreset,
  type Pt, type StrokePanel,
} from './vectorStrokeStudio';

/* Geometry helpers: flatten bezier nodes, shoelace area, bounds. */
function flatten(nodes: VectorNode[], steps = 24): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    const p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
    const p1: Pt = a.out ?? p0, p2: Pt = b.in ?? p3;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, u = 1 - t;
      pts.push([
        u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
        u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
      ]);
    }
  }
  return pts;
}
const areaOf = (nodes: VectorNode[]) => Math.abs(signedArea(flatten(nodes)));
const boundsOf = (nodes: VectorNode[]) => {
  const pts = flatten(nodes);
  return {
    minX: Math.min(...pts.map(p => p[0])), maxX: Math.max(...pts.map(p => p[0])),
    minY: Math.min(...pts.map(p => p[1])), maxY: Math.max(...pts.map(p => p[1])),
  };
};
const near = (a: number, b: number, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);

const line: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
const square: VectorNode[] = [
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
];
const panel = (p: Partial<StrokePanel> = {}) => makeStrokePanel({ weight: 10, ...p });

describe('stroke panel model', () => {
  it('defaults are Illustrator-like and edits are immutable + validated', () => {
    const p = makeStrokePanel();
    assert.equal(p.cap, 'butt');
    assert.equal(p.join, 'miter');
    assert.equal(p.miterLimit, 10);
    assert.equal(p.align, 'centre');
    assert.deepEqual(p.dash, []);
    const q = setStrokePanel(p, { weight: 6, cap: 'round' });
    assert.equal(q.weight, 6);
    assert.equal(p.weight, 4); // original untouched
    assert.throws(() => makeStrokePanel({ weight: -1 }), RangeError);
    assert.throws(() => makeStrokePanel({ miterLimit: 0.5 }), RangeError);
    assert.throws(() => makeStrokePanel({ dash: [0, 0] }), RangeError);
    assert.throws(() => makeStrokePanel({ dash: [4, -2] }), RangeError);
  });

  it('maps to the native renderer stroke style', () => {
    const style = strokePanelToVectorStyle(panel({ cap: 'square', join: 'bevel', dash: [8, 4], dashOffset: 3 }));
    assert.deepEqual(style, { cap: 'square', join: 'bevel', miterLimit: 10, dash: [8, 4], dashOffset: 3 });
    assert.equal(strokePanelToVectorStyle(panel()).dash, undefined);
  });

  it('align stroke resolves to inside/centre/outside outline offsets', () => {
    assert.deepEqual(alignOffsets(panel({ align: 'centre' })), { inner: 5, outer: 5 });
    assert.deepEqual(alignOffsets(panel({ align: 'inside' })), { inner: 10, outer: 0 });
    assert.deepEqual(alignOffsets(panel({ align: 'outside' })), { inner: 0, outer: 10 });
  });
});

describe('caps and joins in outline stroke', () => {
  it('butt cap: exact rectangle area; square extends half weight; round adds semicircles', () => {
    const butt = outlineStroke(line, panel({ cap: 'butt' }))[0];
    near(areaOf(butt), 1000, 1e-6);
    const bb = boundsOf(butt);
    near(bb.minX, 0, 1e-9); near(bb.maxX, 100, 1e-9);
    near(bb.minY, -5, 1e-9); near(bb.maxY, 5, 1e-9);

    const squareCap = outlineStroke(line, panel({ cap: 'square' }))[0];
    near(areaOf(squareCap), 110 * 10, 1e-6);
    near(boundsOf(squareCap).minX, -5);
    near(boundsOf(squareCap).maxX, 105);

    const round = outlineStroke(line, panel({ cap: 'round' }))[0];
    near(areaOf(round), 1000 + Math.PI * 25, 2); // two semicircles = one disc r=5
    near(boundsOf(round).minX, -5, 0.01);
  });

  it('miter join spikes to the exact corner, bevel cuts it, round arcs it', () => {
    const elbow: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    const miter = outlineStroke(elbow, panel({ join: 'miter' }))[0];
    const mb = boundsOf(miter);
    near(mb.maxX, 105); near(mb.minY, -5);
    // Outer corner point (105,-5) is a vertex of the miter outline.
    assert.ok(miter.some(n => Math.abs(n.x - 105) < 1e-9 && Math.abs(n.y + 5) < 1e-9));

    const bevel = outlineStroke(elbow, panel({ join: 'bevel' }))[0];
    assert.ok(!bevel.some(n => Math.abs(n.x - 105) < 1e-9 && Math.abs(n.y + 5) < 1e-9));
    near(areaOf(miter) - areaOf(bevel), 12.5, 1e-6); // cut-off right triangle 5×5/2

    const round = outlineStroke(elbow, panel({ join: 'round' }))[0];
    const roundArea = areaOf(round);
    assert.ok(roundArea > areaOf(bevel) && roundArea < areaOf(miter),
      `round ${roundArea} between bevel and miter`);
    // Every round-join vertex on the outer arc is 5 from the corner (100,0).
    const arcPts = round.filter(n => n.x > 100 && n.y < 0);
    assert.ok(arcPts.length >= 3);
    for (const n of arcPts) near(Math.hypot(n.x - 100, n.y), 5, 1e-6);
  });

  it('miter limit falls back to bevel on acute joins', () => {
    // Very acute spike: direction reverses almost fully.
    const spike: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 10, y: 12 }];
    const limited = outlineStroke(spike, panel({ join: 'miter', miterLimit: 2 }))[0];
    const unlimited = outlineStroke(spike, panel({ join: 'miter', miterLimit: 100 }))[0];
    assert.ok(boundsOf(unlimited).maxX > boundsOf(limited).maxX + 20,
      'unlimited miter spikes far past the limited (bevelled) join');
    assert.ok(boundsOf(limited).maxX <= 106);
  });

  it('weight scales the outline; zero weight expands to nothing', () => {
    near(areaOf(outlineStroke(line, panel({ weight: 20 }))[0]), 2000, 1e-6);
    assert.deepEqual(outlineStroke(line, panel({ weight: 0 })), []);
  });

  it('curved centreline outlines to roughly length × weight', () => {
    const curve: VectorNode[] = [
      { x: 0, y: 0, out: [40, -60] }, { x: 120, y: 0, in: [80, 60] },
    ];
    const centre = sampleCentreline(curve);
    const length = polylineLength(centre);
    const [outline] = outlineStroke(curve, panel({ cap: 'butt', join: 'round' }));
    near(areaOf(outline), length * 10, length * 10 * 0.06);
  });
});

describe('align stroke on closed paths (outline offsets)', () => {
  it('centre align: ring straddles the path (outer 110², inner 90²)', () => {
    const [outer, inner] = outlineStroke(square, panel({ align: 'centre' }), { closed: true });
    near(areaOf(outer), 110 * 110, 1e-6);
    near(areaOf(inner), 90 * 90, 1e-6);
  });

  it('inside align keeps the outer edge on the path; outside keeps the inner edge', () => {
    const [oIn, iIn] = outlineStroke(square, panel({ align: 'inside' }), { closed: true });
    near(areaOf(oIn), 100 * 100, 1e-6);
    near(areaOf(iIn), 80 * 80, 1e-6);
    const [oOut, iOut] = outlineStroke(square, panel({ align: 'outside' }), { closed: true });
    near(areaOf(oOut), 120 * 120, 1e-6);
    near(areaOf(iOut), 100 * 100, 1e-6);
  });

  it('inside/outside are correct for either winding', () => {
    const reversed = [...square].reverse();
    const [outer, inner] = outlineStroke(reversed, panel({ align: 'inside' }), { closed: true });
    near(areaOf(outer), 100 * 100, 1e-6);
    near(areaOf(inner), 80 * 80, 1e-6);
  });

  it('stroke bounds include align and caps', () => {
    const b = strokeBounds(square, panel({ align: 'outside' }), { closed: true });
    assert.deepEqual(b, { minX: -10, minY: -10, maxX: 110, maxY: 110 });
    const open = strokeBounds(line, panel({ cap: 'square' }));
    assert.deepEqual(open, { minX: -5, minY: -5, maxX: 105, maxY: 5 });
  });
});

describe('dash pattern with offset', () => {
  it('intervals follow dash/gap runs and clip at the path end', () => {
    assert.deepEqual(dashIntervals(100, [20, 10]), [[0, 20], [30, 50], [60, 80], [90, 100]]);
    assert.deepEqual(dashIntervals(100, []), [[0, 100]]);
  });

  it('dash offset shifts the phase (including negative and over-period)', () => {
    assert.deepEqual(dashIntervals(100, [20, 10], 10), [[0, 10], [20, 40], [50, 70], [80, 100]]);
    assert.deepEqual(dashIntervals(100, [20, 10], 40), dashIntervals(100, [20, 10], 10));
    assert.deepEqual(dashIntervals(60, [20, 10], -10), [[10, 30], [40, 60]]);
  });

  it('odd-length patterns repeat to even, per SVG/Illustrator', () => {
    assert.deepEqual(normalizeDash([10, 5, 2]), [10, 5, 2, 10, 5, 2]);
    assert.deepEqual(normalizeDash([10, 5]), [10, 5]);
  });

  it('dash segments carry real geometry around corners', () => {
    const elbow: Pt[] = [[0, 0], [60, 0], [60, 60]];
    const segs = dashSegments(elbow, panel({ dash: [80, 20] }));
    assert.equal(segs.length, 2);
    near(polylineLength(segs[0]), 80, 1e-9);
    // First dash bends around the corner vertex.
    assert.ok(segs[0].some(([x, y]) => x === 60 && y === 0));
    near(polylineLength(segs[1]), 20, 1e-9);
  });

  it('dashed outline expands each dash with its own caps', () => {
    const dashes = outlineStroke(line, panel({ dash: [20, 10], cap: 'butt' }));
    assert.equal(dashes.length, 4);
    near(areaOf(dashes[0]), 20 * 10, 1e-6);
    near(areaOf(dashes[3]), 10 * 10, 1e-6); // clipped final dash
    const roundDashes = outlineStroke(line, panel({ dash: [20, 10], cap: 'round' }));
    near(areaOf(roundDashes[0]), 200 + Math.PI * 25, 2);
  });

  it('zero-length dashes become cap-shaped dots; butt dots vanish', () => {
    const dots = outlineStroke(line, panel({ dash: [0, 25], cap: 'round' }));
    assert.equal(dots.length, 4);
    near(areaOf(dots[0]), Math.PI * 25, 2);
    const squares = outlineStroke(line, panel({ dash: [0, 25], cap: 'square' }));
    near(areaOf(squares[0]), 100, 1e-6);
    assert.equal(outlineStroke(line, panel({ dash: [0, 25], cap: 'butt' })).length, 0);
  });

  it('dash presets scale with weight', () => {
    assert.deepEqual(dashPreset('solid', 10), []);
    assert.deepEqual(dashPreset('dashed', 10), [30, 20]);
    assert.deepEqual(dashPreset('dashed', 5), [15, 10]);
    assert.equal(dashPreset('dash-dot', 10).length, 4);
  });
});

describe('variable width tool', () => {
  it('add / move / delete width points, sorted by t', () => {
    let profile = makeWidthProfile([{ t: 0, width: 10 }, { t: 1, width: 10 }]);
    profile = addWidthPoint(profile, { t: 0.5, width: 30 });
    assert.deepEqual(profile.points.map(p => p.t), [0, 0.5, 1]);
    profile = moveWidthPoint(profile, 1, { t: 0.25, width: 20 });
    assert.equal(profile.points[1].t, 0.25);
    near(widthAt(profile, 0.25).width, 20, 1e-9);
    profile = deleteWidthPoint(profile, 1);
    assert.equal(profile.points.length, 2);
    assert.throws(() => deleteWidthPoint(makeWidthProfile([{ t: 0, width: 4 }]), 0), RangeError);
    assert.throws(() => moveWidthPoint(profile, 9, { width: 2 }), RangeError);
  });

  it('width eases between points and holds outside the end points', () => {
    const profile = makeWidthProfile([{ t: 0.2, width: 0 }, { t: 0.8, width: 20 }]);
    near(widthAt(profile, 0).width, 0, 1e-9);
    near(widthAt(profile, 1).width, 20, 1e-9);
    near(widthAt(profile, 0.5).width, 10, 1e-9); // smoothstep midpoint
    assert.ok(widthAt(profile, 0.35).width < 5, 'eased start is slower than linear');
  });

  it('asymmetric side widths from a one-sided drag', () => {
    const profile = makeWidthProfile([
      { t: 0, width: 10, leftWidth: 14, rightWidth: 2 },
      { t: 1, width: 10, leftWidth: 14, rightWidth: 2 },
    ]);
    const w = widthAt(profile, 0.5);
    near(w.left, 14, 1e-9); near(w.right, 2, 1e-9); near(w.width, 16, 1e-9);
    const [outline] = outlineVariableWidthStroke(line, profile, panel());
    const b = boundsOf(outline);
    near(b.maxY, 14, 0.01);  // left of travel (east) is +y here
    near(b.minY, -2, 0.01);
  });

  it('width point handles sit on the path at the right offsets', () => {
    const profile = widthPreset('bulge', 10);
    const h = widthPointHandles([[0, 0], [100, 0]], profile, 1);
    assert.deepEqual(h.centre, [50, 0]);
    near(Math.hypot(h.left[0] - 50, h.left[1]), 8.5, 1e-9); // 1.7*10/2
    near(h.left[1], 8.5, 1e-9);
    near(h.right[1], -8.5, 1e-9);
  });

  it('presets: uniform, taper both/start/end, bulge', () => {
    const uniform = widthPreset('uniform', 12);
    near(widthAt(uniform, 0.3).width, 12, 1e-9);
    const both = widthPreset('taper-both', 12);
    near(widthAt(both, 0).width, 0, 1e-9);
    near(widthAt(both, 0.5).width, 12, 1e-9);
    near(widthAt(both, 1).width, 0, 1e-9);
    const start = widthPreset('taper-start', 12);
    near(widthAt(start, 0).width, 0, 1e-9);
    near(widthAt(start, 1).width, 12, 1e-9);
    const end = widthPreset('taper-end', 12);
    near(widthAt(end, 0).width, 12, 1e-9);
    near(widthAt(end, 1).width, 0, 1e-9);
    const bulge = widthPreset('bulge', 12);
    assert.ok(widthAt(bulge, 0.5).width > widthAt(bulge, 0).width * 4);
  });

  it('tapered outline area is well under uniform and comes to points', () => {
    const [uniform] = outlineVariableWidthStroke(line, widthPreset('uniform', 10), panel());
    near(areaOf(uniform), 1000, 15);
    const [tapered] = outlineVariableWidthStroke(line, widthPreset('taper-both', 10), panel());
    const a = areaOf(tapered);
    assert.ok(a > 500 && a < 850, `taper area ${a}`);
    const b = boundsOf(tapered);
    near(b.minX, 0, 0.5); near(b.maxX, 100, 0.5); // pointed ends, no cap bulge
    near(b.maxY, 5, 0.2);
    const [bulged] = outlineVariableWidthStroke(line, widthPreset('bulge', 10), panel());
    near(boundsOf(bulged).maxY, 8.5, 0.2);
  });

  it('VariableWidthTool class edits and outlines', () => {
    const tool = VariableWidthTool.fromPreset('uniform', 10);
    tool.addPoint(0.5, 26).movePoint(1, { t: 0.6 });
    near(tool.widthAt(0.6).width, 26, 1e-9);
    const [outline] = tool.outline(line, panel());
    assert.ok(boundsOf(outline).maxY > 12);
    tool.deletePoint(1);
    near(tool.widthAt(0.6).width, 10, 1e-9);
  });
});

describe('corner widget', () => {
  it('round corner cuts the fillet area; radius clamps to half the edge', () => {
    const [rounded] = [applyCornerWidget(square, makeCornerSpec(20, 'round'))];
    // Each corner removes 20² − π·20²/4.
    near(areaOf(rounded), 10000 - 4 * (400 - Math.PI * 100), 6);
    near(cornerMaxRadius(square, 0, 'round'), 50, 1e-9);
    const clamped = applyCornerWidget(square, makeCornerSpec(500, 'round'));
    near(areaOf(clamped), Math.PI * 50 * 50, 40); // a full circle r=50
  });

  it('per-corner radius: only the specified corner changes', () => {
    const specs = [makeCornerSpec(30, 'round'), makeCornerSpec(0), makeCornerSpec(0), makeCornerSpec(0)];
    const out = applyCornerWidget(square, specs);
    near(areaOf(out), 10000 - (900 - Math.PI * 225), 4);
    // The other three sharp vertices survive untouched.
    for (const [x, y] of [[100, 0], [100, 100], [0, 100]])
      assert.ok(out.some(n => n.x === x && n.y === y));
    assert.ok(!out.some(n => n.x === 0 && n.y === 0));
  });

  it('chamfer cuts a straight triangle; inverted scoops deeper than round', () => {
    const chamfer = applyCornerWidget(square, { 0: makeCornerSpec(30, 'chamfer') });
    near(areaOf(chamfer), 10000 - 450, 1e-6); // triangle 30×30/2
    const round = applyCornerWidget(square, { 0: makeCornerSpec(30, 'round') });
    const inverted = applyCornerWidget(square, { 0: makeCornerSpec(30, 'inverted') });
    // Inverted keeps only 30² − quarter-disc(30) of the corner square,
    // so it removes the quarter-disc area itself.
    near(areaOf(inverted), 10000 - Math.PI * 225, 4);
    assert.ok(areaOf(inverted) < areaOf(chamfer) && areaOf(chamfer) < areaOf(round));
  });

  it('widget handles report radius, max and a bisector position; style cycles', () => {
    const specs = [makeCornerSpec(20, 'round'), makeCornerSpec(10, 'chamfer'),
      makeCornerSpec(0), makeCornerSpec(0)];
    const handles = cornerWidgetHandles(square, specs);
    assert.equal(handles.length, 4);
    assert.equal(handles[0].radius, 20);
    near(handles[0].maxRadius, 50, 1e-9);
    // Handle sits inside the square along the corner bisector.
    assert.ok(handles[0].point[0] > 0 && handles[0].point[1] > 0);
    near(handles[0].point[0], handles[0].point[1], 1e-9);
    assert.equal(cycleCornerStyle(makeCornerSpec(5, 'round')).style, 'inverted');
    assert.equal(cycleCornerStyle(makeCornerSpec(5, 'inverted')).style, 'chamfer');
    assert.equal(cycleCornerStyle(makeCornerSpec(5, 'chamfer')).style, 'round');
    const edited = setCornerSpec(specs, 2, makeCornerSpec(15, 'inverted'));
    assert.equal(edited[2].radius, 15);
    assert.equal(specs[2].radius, 0); // immutable
  });

  it('rectWithCorners mixes styles per corner', () => {
    const rect = rectWithCorners(0, 0, 200, 100, [
      makeCornerSpec(25, 'round'), makeCornerSpec(25, 'chamfer'),
      makeCornerSpec(25, 'inverted'), makeCornerSpec(0),
    ]);
    const expected = 20000
      - (625 - Math.PI * 156.25)   // round
      - 312.5                      // chamfer
      - Math.PI * 156.25;          // inverted removes the quarter-disc
    near(areaOf(rect), expected, 8);
  });

  it('open path endpoints are not cornered', () => {
    const open: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    const out = applyCornerWidget(open, makeCornerSpec(20, 'round'), false);
    assert.deepEqual([out[0].x, out[0].y], [0, 0]);
    const last = out[out.length - 1];
    assert.deepEqual([last.x, last.y], [100, 100]);
    assert.ok(out.length > 3); // middle corner rounded into two anchors
  });
});

describe('arrowheads', () => {
  it('triangle head: tip at the point, base behind, exact area', () => {
    const head = arrowheadAt([100, 50], 0, { style: 'triangle', length: 30, width: 20 });
    assert.deepEqual([head[0].x, head[0].y], [100, 50]);
    near(areaOf(head), 300, 1e-6);
    const b = boundsOf(head);
    near(b.minX, 70); near(b.maxX, 100); near(b.minY, 40); near(b.maxY, 60);
  });

  it('orientation rotates the head (pointing north / west)', () => {
    const north = arrowheadAt([0, 0], -90, { style: 'triangle', length: 30, width: 20 });
    const b = boundsOf(north);
    near(b.minY, 0, 1e-9); near(b.maxY, 30, 1e-9); // tip northmost, body behind
    near(b.minX, -10, 1e-9); near(b.maxX, 10, 1e-9);
  });

  it('stealth is concave (less area), diamond and chevron are designed shapes', () => {
    const tri = areaOf(arrowheadAt([0, 0], 0, { style: 'triangle', length: 40, width: 24 }));
    const stealth = areaOf(arrowheadAt([0, 0], 0,
      { style: 'stealth', length: 40, width: 24, concavity: 0.4 }));
    assert.ok(stealth < tri);
    near(stealth, tri - 0.5 * 24 * 16, 1e-6); // notch triangle removed
    const diamond = arrowheadAt([0, 0], 0, { style: 'diamond', length: 40, width: 24 });
    near(areaOf(diamond), 40 * 24 / 2, 1e-6);
    const chevron = arrowheadAt([0, 0], 0, { style: 'chevron', length: 40, width: 24 });
    assert.ok(areaOf(chevron) < tri && areaOf(chevron) > 0);
    const bar = arrowheadAt([0, 0], 0, { style: 'bar', length: 40, width: 24 });
    near(boundsOf(bar).maxY - boundsOf(bar).minY, 24, 1e-9);
  });

  it('circle and teardrop heads are curved flat shapes with sane area', () => {
    const circle = arrowheadAt([0, 0], 0, { style: 'circle', length: 30, width: 30 });
    near(areaOf(circle), Math.PI * 225, 8);
    near(boundsOf(circle).minX, -30, 0.5);
    const drop = arrowheadAt([0, 0], 0, { style: 'teardrop', length: 40, width: 24 });
    const a = areaOf(drop);
    assert.ok(a > 200 && a < 40 * 24, `teardrop area ${a}`);
    assert.deepEqual([drop[0].x, drop[0].y], [0, 0]); // tip preserved
  });

  it('heads scale with stroke weight by default', () => {
    const small = defaultArrowhead('triangle', 4);
    const big = defaultArrowhead('triangle', 12);
    assert.ok(big.length > small.length && big.width > small.width);
    near(big.length, 42, 1e-9);
  });

  it('placeArrowheads orients start/end heads and trims the shaft', () => {
    const path: VectorNode[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }];
    const placed = placeArrowheads(path, {
      start: { style: 'triangle', length: 20, width: 14 },
      end: { style: 'stealth', length: 24, width: 16 },
    });
    // Start tip on the first point pointing west; end tip pointing south.
    assert.deepEqual([placed.start![0].x, placed.start![0].y], [0, 0]);
    near(boundsOf(placed.start!).minX, 0, 1e-9); // tip westmost
    assert.ok(boundsOf(placed.start!).maxX > 0);
    assert.deepEqual([placed.end![0].x, placed.end![0].y], [100, 80]);
    assert.ok(boundsOf(placed.end!).maxY <= 80 + 1e-9);
    // Shaft trimmed at both ends so it meets the heads.
    near(polylineLength(placed.trimmedCentreline), 180 - 17 - 20.4, 1e-6);
    const onlyEnd = placeArrowheads(path, { end: defaultArrowhead('triangle', 6) });
    assert.equal(onlyEnd.start, undefined);
    assert.ok(onlyEnd.end);
  });

  it('trimPolyline and pointAtLength agree on arc length', () => {
    const pts: Pt[] = [[0, 0], [30, 40], [90, 40]]; // 50 + 60
    near(polylineLength(pts), 110, 1e-9);
    const pose = pointAtLength(pts, 80);
    assert.deepEqual(pose.point, [60, 40]);
    assert.deepEqual(pose.tangent, [1, 0]);
    near(polylineLength(trimPolyline(pts, 10, 20)), 80, 1e-9);
  });
});

describe('outline centreline direct', () => {
  it('open polyline with a bend outlines as one filled contour', () => {
    const contours = outlineCentreline([[0, 0], [80, 0], [80, 60]],
      panel({ join: 'round', cap: 'round' }));
    assert.equal(contours.length, 1);
    assert.ok(areaOf(contours[0]) > 140 * 10);
  });
});
