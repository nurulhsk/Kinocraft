import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PenBuilder, alignShapes, anchorsToNodes, auditPathQuality, boundsOf,
  breakHandles, convertAnchor, distributeShapes, ellipseNodes, flattenNodes,
  gradePalette, gradientMidColor, makeAnchor, makeGradient, nodesToAnchors,
  pathfinder, roundCorners, roundedRectNodes, setHandle, shapeBuilderMerge,
  simplifyPath, smoothPath, snapPoint, swatchHarmony, transformNodes,
  widthProfileOutline,
} from './vectorIllustratorControls';

const area = (nodes: ReturnType<typeof ellipseNodes>) => {
  const pts = flattenNodes(nodes);
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a / 2);
};

describe('anchor point model', () => {
  it('smooth anchors mirror handle angle, symmetric also length', () => {
    const a = makeAnchor(100, 100, 'smooth', [60, 80], [150, 130]);
    assert.ok(Math.abs(((a.inHandle!.angleDeg - a.outHandle!.angleDeg - 180) % 360 + 360) % 360) < 0.001);
    const s = convertAnchor(a, 'symmetric');
    assert.equal(s.inHandle!.length, s.outHandle!.length);
    const c = breakHandles(s);
    assert.equal(c.kind, 'corner');
    const moved = setHandle(c, 'out', { length: 40, angleDeg: 0 });
    assert.equal(moved.outHandle!.length, 40);
    assert.equal(moved.inHandle!.length, s.inHandle!.length); // corner: independent
  });
  it('anchors round-trip through nodes with kind classification', () => {
    const nodes = ellipseNodes(500, 500, 200, 120);
    const anchors = nodesToAnchors(nodes);
    assert.ok(anchors.every(a => a.kind === 'symmetric' || a.kind === 'smooth'));
    assert.deepEqual(anchorsToNodes(anchors).map(n => [n.x, n.y]), nodes.map(n => [n.x, n.y]));
  });
});

describe('pen construction and curve quality', () => {
  it('pen builds a closed curve with controlled handles', () => {
    const nodes = new PenBuilder()
      .moveTo(200, 700)
      .curveTo(500, 300, [320, 420])
      .curveTo(800, 700, [680, 420])
      .close();
    assert.equal(nodes.length, 3);
    assert.ok(nodes[0].out && nodes[1].in);
  });
  it('audit flags kinks and over-long handles, passes clean curves', () => {
    const clean = smoothPath(ellipseNodes(500, 500, 200, 140));
    assert.ok(auditPathQuality(clean).score > 0.7);
    const kinked = [
      { x: 100, y: 500, out: [480, 500] as [number, number] },
      { x: 500, y: 500, in: [520, 200] as [number, number], out: [520, 800] as [number, number] },
      { x: 900, y: 500, in: [700, 500] as [number, number] },
    ];
    const audit = auditPathQuality(kinked);
    assert.ok(audit.issues.length >= 2, audit.issues.join('; '));
  });
  it('simplify removes redundant anchors', () => {
    const many = Array.from({ length: 24 }, (_, i) => {
      const t = i / 24 * Math.PI * 2;
      return { x: 500 + 200 * Math.cos(t), y: 500 + 200 * Math.sin(t) };
    });
    assert.ok(simplifyPath(many, 10).length < many.length);
  });
});

describe('pathfinder / shape builder', () => {
  const a = ellipseNodes(420, 500, 180, 140);
  const b = ellipseNodes(580, 500, 180, 140);
  it('union of overlapping lobes is one silhouette smaller than the sum', () => {
    const merged = pathfinder('union', a, b);
    assert.equal(merged.length, 1);
    assert.ok(area(merged[0]) < area(a) + area(b));
    assert.ok(area(merged[0]) > area(a));
  });
  it('subtract and intersect carve designed shapes', () => {
    const cut = pathfinder('subtract', a, b);
    assert.ok(cut.length >= 1 && area(cut[0]) < area(a));
    const inter = pathfinder('intersect', a, b);
    assert.ok(inter.length >= 1 && area(inter[0]) > 0 && area(inter[0]) < area(a));
  });
  it('divide returns the pieces, merge simplifies', () => {
    assert.ok(pathfinder('divide', a, b).length >= 3);
    assert.equal(pathfinder('merge', a, b).length, 1);
  });
  it('shape builder merges a cloud from lobe ellipses + base', () => {
    const cloud = shapeBuilderMerge([
      ellipseNodes(300, 420, 150, 95), ellipseNodes(500, 360, 190, 125),
      ellipseNodes(690, 430, 130, 85), roundedRectNodes(220, 420, 560, 110, 55),
    ]);
    assert.equal(cloud.length, 1);
    const bb = boundsOf(cloud[0]);
    assert.ok(bb.maxX - bb.minX > 600 && bb.maxY - bb.minY > 220);
  });
});

describe('align, distribute, snap, transform', () => {
  it('align bottom puts feet on one baseline', () => {
    const shapes = [ellipseNodes(300, 400, 80, 60), ellipseNodes(600, 470, 80, 90)];
    const aligned = alignShapes(shapes, 'bottom');
    const bottoms = aligned.map(s => boundsOf(s).maxY);
    assert.ok(Math.abs(bottoms[0] - bottoms[1]) < 2);
  });
  it('distribute spaces centres evenly', () => {
    const shapes = [200, 430, 800].map(x => ellipseNodes(x, 500, 50, 50));
    const out = distributeShapes(shapes, 'horizontal').map(s => {
      const b = boundsOf(s); return (b.minX + b.maxX) / 2;
    }).sort((p, q) => p - q);
    assert.ok(Math.abs((out[1] - out[0]) - (out[2] - out[1])) < 3);
  });
  it('snap pulls to guides and grid within threshold only', () => {
    assert.deepEqual(snapPoint([103, 497], { x: [100], y: [500] }), [100, 500]);
    assert.deepEqual(snapPoint([130, 456], { x: [100], grid: 50 }), [130, 450]);
    assert.deepEqual(snapPoint([130, 470], { x: [100], grid: 50 }), [130, 470]);
  });
  it('transform scales/rotates/reflects about the anchor', () => {
    const shape = ellipseNodes(600, 500, 100, 60);
    const scaled = transformNodes(shape, { scaleX: 2, scaleY: 1, anchor: [500, 500] });
    assert.ok(Math.abs(boundsOf(scaled).maxX - 900) < 3);
    const flipped = transformNodes(shape, { reflect: 'x', anchor: [500, 500] });
    assert.ok(Math.abs(boundsOf(flipped).minX - 300) < 3);
    const rotated = transformNodes(shape, { rotateDeg: 90, anchor: [600, 500] });
    const rb = boundsOf(rotated);
    assert.ok(rb.maxY - rb.minY > rb.maxX - rb.minX);
  });
});

describe('stroke profile and corner rounding', () => {
  it('width profile tapers a trunk outline', () => {
    const outline = widthProfileOutline(
      [[800, 400], [860, 560], [850, 700], [770, 780]], [96, 84, 62, 40]);
    const bb = boundsOf(outline);
    assert.ok(bb.maxX - bb.minX > 90 && bb.maxY - bb.minY > 360);
    assert.ok(auditPathQuality(outline).anchorCount >= 8);
  });
  it('roundCorners replaces corners with arcs', () => {
    const rect = [{ x: 200, y: 200 }, { x: 800, y: 200 }, { x: 800, y: 800 }, { x: 200, y: 800 }];
    const rounded = roundCorners(rect, 90);
    assert.equal(rounded.length, 8);
    assert.ok(rounded.every(n => n.x >= 200 && n.x <= 800));
  });
});

describe('colour controls', () => {
  it('harmony rules produce five graded swatches', () => {
    for (const rule of ['analogous', 'complementary', 'triadic', 'split-complementary', 'monochromatic'] as const) {
      const swatches = swatchHarmony('#46538c', rule);
      assert.equal(swatches.length, 5);
      assert.ok(swatches.every(c => /^#[\da-f]{6}$/.test(c)));
    }
  });
  it('gradient stops sort/clamp and flat mid colour resolves', () => {
    const g = makeGradient([
      { offset: 1.4, color: '#E8905A' }, { offset: 0, color: '#46538c' }, { offset: 0.55, color: '#a96f7d' },
    ], 95);
    assert.deepEqual(g.stops.map(s => s.offset), [0, 0.55, 1]);
    assert.equal(gradientMidColor(g), '#a96f7d');
    assert.throws(() => makeGradient([{ offset: 0, color: '#fff' }]));
  });
  it('grading shifts a palette coherently', () => {
    const palette = ['#46538c', '#e8905a', '#5f7a4a'];
    const graded = gradePalette(palette, { temperature: 0.6, saturation: 1.1, value: 1.02 });
    assert.equal(graded.length, 3);
    assert.notDeepEqual(graded, palette);
    assert.ok(graded.every(c => /^#[\da-f]{6}$/.test(c)));
  });
});

import {
  addAnchorPoint, averageAnchors, blendShapes, clippingMask, curvaturePath,
  cutPathAt, deleteAnchorPoint, groupShapes, offsetPath, opacityMask,
  patternTile, repeatGrid, repeatMirror, repeatRadial, reorderLayers,
  reversePath, ungroup, visibleShapes,
} from './vectorIllustratorControls';

describe('curvature and anchor editing', () => {
  it('curvature tool fits handles through clicked points', () => {
    const nodes = curvaturePath([[200, 700], [500, 300], [800, 700]], false);
    assert.ok(nodes[1].in && nodes[1].out);
  });
  it('add anchor preserves shape, delete removes, cut/reverse work', () => {
    const shape = ellipseNodes(500, 500, 200, 140);
    const added = addAnchorPoint(shape, 0, 0.5);
    assert.equal(added.length, 5);
    assert.ok(Math.abs(area(added) - area(shape)) / area(shape) < 0.02);
    assert.equal(deleteAnchorPoint(added, 1).length, 4);
    assert.equal(cutPathAt(shape, 2)[0].x, shape[2].x);
    assert.equal(reversePath(shape)[0].x, shape[3].x);
    assert.deepEqual(averageAnchors([0, 0], [100, 50]), [50, 25]);
  });
  it('offset path expands and contracts', () => {
    const shape = ellipseNodes(500, 500, 200, 140);
    assert.ok(area(offsetPath(shape, 30)) > area(shape));
    assert.ok(area(offsetPath(shape, -30)) < area(shape));
  });
});

describe('layers, groups, masks', () => {
  const shape = (id: string, x: number) => ({ id, name: id, nodes: ellipseNodes(x, 500, 90, 70), fill: '#7d86a8' });
  it('group/ungroup/reorder/visibility', () => {
    const g = groupShapes('g1', 'Elephant', [shape('body', 400), shape('head', 620)]);
    assert.equal(ungroup(g).length, 2);
    assert.equal(visibleShapes([g, { ...g, id: 'g2', hidden: true }]).length, 2);
    assert.equal(reorderLayers([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'a', 2)[2].id, 'a');
  });
  it('clipping and opacity masks clip artwork to mask shape', () => {
    const art = ellipseNodes(500, 500, 260, 180);
    const mask = ellipseNodes(500, 500, 150, 150);
    const clipped = clippingMask(art, mask);
    assert.ok(clipped.length >= 1 && area(clipped[0]) < area(art));
    const masked = opacityMask(shape('body', 500), mask, 0.6);
    assert.ok(masked.length >= 1 && masked[0].opacity === 0.6);
  });
});

describe('blend, repeat, pattern', () => {
  it('blend morphs shape and colour in steps', () => {
    const steps = blendShapes(
      { nodes: ellipseNodes(300, 500, 90, 90), fill: '#46538c' },
      { nodes: ellipseNodes(700, 500, 140, 70), fill: '#e8905a' }, 4);
    assert.equal(steps.length, 4);
    assert.notEqual(steps[0].fill, steps[3].fill);
  });
  it('grid/radial/mirror repeats and pattern tiles', () => {
    const motif = ellipseNodes(200, 200, 40, 30);
    assert.equal(repeatGrid(motif, 3, 2, 120, 120).length, 5);
    assert.equal(repeatRadial(motif, 6, [500, 500]).length, 5);
    assert.ok(boundsOf(repeatMirror(motif, 500)).minX > 700);
    assert.equal(patternTile(motif, { x: 0, y: 0, width: 160, height: 160 }, 3, 3).length, 9);
  });
});
