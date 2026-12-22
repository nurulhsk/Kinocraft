import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ELEPHANT_EAR_RATIO_DEFAULT, ELEPHANT_EAR_RATIO_MAX, ELEPHANT_EAR_RATIO_MIN,
  elephantBlanketPaths, elephantBlanketRowY, elephantBodyWrinklePaths,
  elephantDetailLayout, elephantDetailPaths, elephantEarBox, elephantEarPaths,
  elephantEyePaths, elephantLegWrinklePaths, elephantTailTuftPaths,
  elephantToenailPaths, elephantTrunkRingPaths, trunkRingStations,
} from './vectorElephantDetail';
import { validateVectorGraphic, type VectorPath } from './vectorForge';
import { boundsOf } from './vectorIllustratorControls';

// Silhouette box of the existing elephant builder (rump→forehead, back→sole).
const BODY = { x: 232, y: 292, width: 654, height: 586 };
const byName = (paths: VectorPath[], frag: string) =>
  paths.filter(p => p.name.includes(frag));
const nodeBounds = (p: VectorPath) => {
  const all = [p.nodes, ...(p.contours ?? [])].flat();
  return {
    minX: Math.min(...all.map(n => n.x)), maxX: Math.max(...all.map(n => n.x)),
    minY: Math.min(...all.map(n => n.y)), maxY: Math.max(...all.map(n => n.y)),
  };
};

describe('elephant ear proportion', () => {
  it('ear height is locked to 0.42–0.50 of body height', () => {
    const box = elephantEarBox(BODY);
    assert.equal(box.height / BODY.height, ELEPHANT_EAR_RATIO_DEFAULT);
    assert.ok(box.height / BODY.height >= ELEPHANT_EAR_RATIO_MIN);
    assert.ok(box.height / BODY.height <= ELEPHANT_EAR_RATIO_MAX);
    assert.ok(Math.abs(box.width / box.height - 0.78) < 1e-9);
    // Out-of-range requests clamp instead of ballooning like the old ear.
    assert.equal(elephantEarBox(BODY, { earRatio: 0.9 }).height / BODY.height,
      ELEPHANT_EAR_RATIO_MAX);
    assert.equal(elephantEarBox(BODY, { earRatio: 0.1 }).height / BODY.height,
      ELEPHANT_EAR_RATIO_MIN);
    // Front edge stays behind the eye line; top stays under the back line.
    assert.ok(box.x + box.width <= BODY.x + BODY.width * 0.79);
    assert.ok(box.y >= BODY.y);
    assert.ok(box.y + box.height < BODY.y + BODY.height * 0.55);
  });

  it('drawn ear matches the box; inner ear is a matched inset transform', () => {
    const paths = elephantEarPaths(BODY);
    const outer = boundsOf(byName(paths, '/ ear')[0].nodes);
    const inner = boundsOf(byName(paths, 'inner ear')[0].nodes);
    const ratio = (outer.maxY - outer.minY) / BODY.height;
    assert.ok(ratio >= 0.40 && ratio <= 0.52, `ear ratio ${ratio}`);
    // Inner ear strictly inside, with a thicker rear/bottom rim.
    assert.ok(inner.minX > outer.minX + 4 && inner.maxX < outer.maxX - 2);
    assert.ok(inner.minY > outer.minY + 4 && inner.maxY < outer.maxY - 4);
    assert.ok(inner.minX - outer.minX > outer.maxX - inner.maxX);
    const wRatio = (inner.maxX - inner.minX) / (outer.maxX - outer.minX);
    assert.ok(wRatio > 0.58 && wRatio < 0.76, `inner width ratio ${wRatio}`);
    assert.equal(byName(paths, 'ear fold').length, 3);
  });

  it('facing left mirrors the ear about the body centre', () => {
    const right = boundsOf(elephantEarPaths(BODY)[0].nodes);
    const left = boundsOf(elephantEarPaths(BODY, undefined, { facing: 'left' })[0].nodes);
    const cx = BODY.x + BODY.width / 2;
    assert.ok(Math.abs((left.minX + left.maxX) / 2 - (2 * cx - (right.minX + right.maxX) / 2)) < 1);
    assert.ok(Math.abs((left.maxY - left.minY) - (right.maxY - right.minY)) < 1);
  });
});

describe('elephant wrinkles where anatomy folds', () => {
  it('flank wrinkles nest at shoulder and hip, inside the body box', () => {
    const paths = elephantBodyWrinklePaths(BODY);
    assert.equal(byName(paths, 'shoulder fold').length, 3);
    assert.equal(byName(paths, 'hip fold').length, 2);
    assert.equal(byName(paths, 'neck fold').length, 1);
    assert.ok(paths.every(p => !p.closed && p.fill === 'none'));
    for (const p of paths) {
      const b = nodeBounds(p);
      assert.ok(b.minX >= BODY.x && b.maxX <= BODY.x + BODY.width);
      assert.ok(b.minY >= BODY.y && b.maxY <= BODY.y + BODY.height);
    }
    // Nested shoulder arcs shorten inward.
    const heights = byName(paths, 'shoulder fold').map(p => {
      const b = nodeBounds(p); return b.maxY - b.minY;
    });
    assert.ok(heights[0] > heights[1] && heights[1] > heights[2]);
  });

  it('leg wrinkles narrow toward the ankle and descend in order', () => {
    const leg = { x: 600, y: 580, width: 110, height: 260 };
    const paths = elephantLegWrinklePaths(leg);
    assert.equal(paths.length, 4);
    const widths = paths.map(p => { const b = nodeBounds(p); return b.maxX - b.minX; });
    const centres = paths.map(p => { const b = nodeBounds(p); return (b.minY + b.maxY) / 2; });
    for (let i = 1; i < paths.length; i++) {
      assert.ok(widths[i] < widths[i - 1], 'rings narrow with leg taper');
      assert.ok(centres[i] > centres[i - 1], 'rings descend toward sole');
      assert.ok(paths[i].width < paths[i - 1].width, 'stroke thins downward');
    }
    assert.ok(widths.every(wd => wd < leg.width), 'rings inset from leg edges');
  });

  it('trunk ring spacing decreases monotonically toward the tip', () => {
    const stations = trunkRingStations(7);
    assert.equal(stations.length, 7);
    const gaps = stations.slice(1).map((s, i) => s - stations[i]);
    for (let i = 1; i < gaps.length; i++) {
      assert.ok(gaps[i] < gaps[i - 1], `gap ${i} ${gaps[i]} !< ${gaps[i - 1]}`);
    }
    assert.ok(stations[0] > 0 && stations[stations.length - 1] < 1);
  });

  it('trunk rings sit across the trunk, thinning with its taper', () => {
    const centreline: Array<[number, number]> =
      [[852, 452], [884, 556], [886, 662], [846, 748], [778, 788], [742, 776]];
    const widths = [94, 86, 70, 56, 44, 38];
    const rings = elephantTrunkRingPaths(centreline, widths);
    assert.equal(rings.length, 7);
    for (let i = 1; i < rings.length; i++) {
      assert.ok(rings[i].width <= rings[i - 1].width, 'ring stroke thins to tip');
    }
    // Ring spans shrink as the trunk tapers.
    const spans = rings.map(p => {
      const [a, , b] = p.nodes;
      return Math.hypot(b.x - a.x, b.y - a.y);
    });
    assert.ok(spans[spans.length - 1] < spans[0] * 0.7);
    assert.deepEqual(elephantTrunkRingPaths([[0, 0]], [10]), []);
  });
});

describe('elephant eye, toenails, tail tuft', () => {
  it('eye is a pointed almond with lid, crease, brow and front lashes', () => {
    const paths = elephantEyePaths([782, 442], 36);
    const almond = boundsOf(paths.find(p => p.name === 'Elephant detail / eye')!.nodes);
    assert.ok(Math.abs((almond.maxX - almond.minX) - 36) < 3);
    assert.ok(almond.maxY - almond.minY < 36 * 0.75, 'almond, not a circle');
    const brow = nodeBounds(byName(paths, 'brow')[0]);
    assert.ok(brow.maxY < almond.minY, 'brow ridge above the eye');
    const light = nodeBounds(byName(paths, 'eye light')[0]);
    assert.ok(light.minX > almond.minX && light.maxX < almond.maxX);
    const lashes = byName(paths, 'eyelash');
    assert.equal(lashes.length, 3);
    assert.ok(lashes.every(p => nodeBounds(p).maxX > 782), 'lashes fan forward');
    const left = elephantEyePaths([782, 442], 36, undefined, { facing: 'left' });
    assert.ok(byName(left, 'eyelash').every(p => nodeBounds(p).minX < 782));
  });

  it('toenails match foot width, share the baseline, shrink rearward', () => {
    const foot = { x: 554, y: 834, width: 124, height: 44 };
    const nails = elephantToenailPaths(foot);
    assert.equal(nails.length, 3);
    const boxes = nails.map(nodeBounds);
    const span = boxes[2].maxX - boxes[0].minX;
    assert.ok(span / foot.width > 0.68 && span / foot.width < 0.86);
    for (const b of boxes) {
      assert.ok(Math.abs(b.maxY - (foot.y + foot.height)) < 1.5, 'on the baseline');
      assert.ok(b.minX >= foot.x && b.maxX <= foot.x + foot.width);
      assert.ok(b.minY > foot.y, 'nail shorter than foot height');
    }
    const widths = boxes.map(b => b.maxX - b.minX);
    assert.ok(widths[2] > widths[1] && widths[1] > widths[0],
      'front nail largest, shrinking rearward');
    assert.ok(boxes[1].minX > boxes[0].maxX && boxes[2].minX > boxes[1].maxX,
      'even gaps, no overlap');
  });

  it('tail tuft fans five strands, centre longest, below the tip', () => {
    const paths = elephantTailTuftPaths([192, 688], 110);
    const strands = byName(paths, 'strand');
    assert.equal(strands.length, 5);
    assert.equal(byName(paths, 'root').length, 1);
    const heights = strands.map(p => { const b = nodeBounds(p); return b.maxY - b.minY; });
    // Draw order is sides-first; the centre strand is drawn last.
    assert.ok(heights[4] >= Math.max(...heights) - 1, 'centre strand longest');
    const all = paths.map(nodeBounds);
    assert.ok(Math.min(...all.map(b => b.minY)) > 688 - 20, 'tuft hangs from tip');
    assert.ok(Math.max(...all.map(b => b.maxY)) > 688 + 90);
    assert.ok(Math.max(...all.map(b => b.maxX)) - Math.min(...all.map(b => b.minX)) > 80,
      'strands fan wide');
  });
});

describe('elephant blanket follows the back curve', () => {
  const blanket = { x: 372, y: 352, width: 216, height: 188 };

  it('motif rows ride the sag and stay inside the border', () => {
    const paths = elephantBlanketPaths(blanket);
    const motifs = byName(paths, 'diamond motifs');
    const shapes = motifs.flatMap(p => [p.nodes, ...(p.contours ?? [])]);
    // cols = round(216 / (188*0.62)) = 2 → clamped to 3; rows are 3 + 2.
    assert.equal(shapes.length, 5);
    const centres = shapes.map(nodes => ({
      x: nodes.reduce((s, n) => s + n.x, 0) / nodes.length,
      y: nodes.reduce((s, n) => s + n.y, 0) / nodes.length,
    }));
    for (const c of centres) {
      const fx = (c.x - blanket.x) / blanket.width;
      assert.ok(c.y > elephantBlanketRowY(blanket, fx, 0.14));
      assert.ok(c.y < elephantBlanketRowY(blanket, fx, 0.86));
      assert.ok(fx > 0.07 && fx < 0.93);
    }
    // First row: the middle motif sits LOWER than the edge motifs,
    // following the dip of the back — not a straight stamped grid.
    const row1 = centres.slice(0, 3);
    assert.ok(row1[1].y > row1[0].y + 2 && row1[1].y > row1[2].y + 2);
    assert.equal(byName(paths, 'motif centres')
      .flatMap(p => [p.nodes, ...(p.contours ?? [])]).length, 5);
  });

  it('border insets inside the base; fringe hangs below the hem', () => {
    const paths = elephantBlanketPaths(blanket);
    const base = boundsOf(byName(paths, '/ blanket')[0].nodes);
    const border = nodeBounds(byName(paths, 'border')[0]);
    assert.ok(border.minX > base.minX && border.maxX < base.maxX);
    assert.ok(border.minY > base.minY && border.maxY < base.maxY);
    assert.equal(byName(paths, 'woven stripe').length, 2);
    const fringe = nodeBounds(byName(paths, 'fringe')[0]);
    assert.ok(fringe.maxY > blanket.y + blanket.height + 8, 'fringe below hem');
    assert.ok(fringe.minY >= blanket.y + blanket.height - 2, 'fringe rooted at hem');
    assert.ok(paths.every(p => p.nodes.length <= 48));
  });
});

describe('assembled elephant detail set', () => {
  it('layout anchors land on the existing elephant geometry', () => {
    const layout = elephantDetailLayout(BODY);
    assert.ok(Math.abs(layout.eyeCenter[0] - 782) < 12);
    assert.ok(Math.abs(layout.eyeCenter[1] - 442) < 12);
    assert.ok(Math.abs(layout.blanketBox.x - 372) < 16);
    assert.ok(layout.frontFootBox.y + layout.frontFootBox.height
      <= BODY.y + BODY.height + 1);
  });

  it('full set is dense, valid, deterministic and palette-aware', () => {
    const trunk = {
      centreline: [[852, 452], [884, 556], [886, 662], [846, 748], [778, 788]] as Array<[number, number]>,
      widths: [94, 86, 70, 56, 44],
    };
    const paths = elephantDetailPaths(BODY, undefined, { trunk });
    assert.ok(paths.length >= 40, `detail density: ${paths.length} paths`);
    assert.equal(byName(paths, 'trunk ring').length, 7);
    assert.deepEqual(elephantDetailPaths(BODY, undefined, { trunk }), paths);
    // Passes the real Vector Forge validator: ≤48 nodes, in-frame, paints.
    const doc = validateVectorGraphic({ title: 'Elephant detail', paths });
    assert.equal(doc.paths.length, paths.length);
    const custom = elephantEarPaths(BODY, { innerEar: '#112233' });
    assert.equal(byName(custom, 'inner ear')[0].fill, '#112233');
    assert.deepEqual(elephantDetailPaths({ x: 0, y: 0, width: 0, height: 10 }), []);
  });
});
