import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { VectorNode, VectorPath } from './vectorForge';
import { validateVectorGraphic } from './vectorForge';
import { scenePalettes } from './vectorShapeLanguage';
import {
  BUSH_SCALLOP_RHYTHM,
  FLOWER_PETALS,
  GRASS_BLADE_RHYTHMS,
  STONE_PEAKS,
  bushNodes,
  bushes,
  clusteredPlacements,
  flowerClusters,
  flowerHeadNodes,
  foregroundFramingLeaves,
  framingLeafNodes,
  grassTuftNodes,
  grassTufts,
  groundDetail,
  groundDetailPalette,
  groundStonePaths,
  groundStones,
  windingGroundPath,
  type GroundRegion,
} from './vectorGroundDetail';

const region: GroundRegion = { x: 0, y: 620, width: 1000, height: 380 };
const palette = groundDetailPalette(scenePalettes.day);
const opts = { seed: 7, subjectX: 500, baselineY: 880, wind: 0.4 };

const contoursOf = (p: VectorPath): VectorNode[][] => [p.nodes, ...(p.contours ?? [])];
const allNodes = (paths: VectorPath[]) => paths.flatMap(p => contoursOf(p).flat());
const bounds = (nodes: VectorNode[]) => ({
  minX: Math.min(...nodes.map(n => n.x)), maxX: Math.max(...nodes.map(n => n.x)),
  minY: Math.min(...nodes.map(n => n.y)), maxY: Math.max(...nodes.map(n => n.y)),
});

describe('ground detail palette', () => {
  it('derives a complete flat palette inside every scene grade', () => {
    for (const scene of Object.values(scenePalettes)) {
      const derived = groundDetailPalette(scene);
      assert.ok(Object.values(derived).every(c => /^#[\da-f]{6}$/.test(c)));
      assert.equal(derived.grass, scene.ground);
      assert.equal(derived.farTint, scene.skyGlow);
    }
  });
  it('honours valid overrides and ignores invalid ones', () => {
    const custom = groundDetailPalette(scenePalettes.day, { petal: '#E88AA8', stone: 'red' });
    assert.equal(custom.petal, '#e88aa8');
    assert.match(custom.stone, /^#[\da-f]{6}$/);
  });
});

describe('clustered placement', () => {
  it('is deterministic per seed and changes with the seed', () => {
    const a = clusteredPlacements(region, 18, opts);
    assert.deepEqual(a, clusteredPlacements(region, 18, opts));
    assert.notDeepEqual(a, clusteredPlacements(region, 18, { ...opts, seed: 42 }));
    assert.equal(a.length, 18);
    assert.deepEqual(clusteredPlacements(region, 0, opts), []);
  });

  it('clusters with deliberate gaps — never a uniform grid or even scatter', () => {
    for (const seed of [7, 1, 42, 123]) {
      const placed = clusteredPlacements(region, 18, { ...opts, seed });
      const xs = placed.map(p => p.x).sort((a, b) => a - b);
      const gaps = xs.slice(1).map((x, i) => x - xs[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
      // Grouped plants: tiny intra-cluster gaps beside wide breathing gaps.
      assert.ok(sd / mean > 0.7, `seed ${seed} gap CV ${sd / mean}`);
      assert.ok(Math.min(...gaps) < mean * 0.35);
      assert.ok(Math.max(...gaps) > mean * 2.5);
      assert.ok(new Set(placed.map(p => p.cluster)).size >= 4);
    }
  });

  it('is denser near the subject baseline and sparser far away', () => {
    const placed = clusteredPlacements(region, 18, opts);
    const nearSubject = placed.filter(p => Math.abs(p.x - 500) < 180).length;
    const farEdge = placed.filter(p => Math.abs(p.x - 500) > 380).length;
    assert.ok(nearSubject >= 9, `near subject ${nearSubject}`);
    assert.ok(nearSubject > farEdge * 3, `near ${nearSubject} far ${farEdge}`);
    const nearBaseline = placed.filter(p => Math.abs(p.y - 880) < 95).length;
    assert.ok(nearBaseline >= 9, `near baseline ${nearBaseline}`);
  });

  it('stays in region, sorts far-to-near, and scales with depth', () => {
    const placed = clusteredPlacements(region, 24, opts);
    for (const p of placed) {
      assert.ok(p.x >= region.x && p.x <= region.x + region.width);
      assert.ok(p.y >= region.y && p.y <= region.y + region.height);
      assert.ok(p.depth >= 0 && p.depth <= 1);
    }
    assert.ok(placed.every((p, i) => i === 0 || placed[i - 1].y <= p.y));
    const far = placed.filter(p => p.depth < 0.35);
    const near = placed.filter(p => p.depth > 0.75);
    assert.ok(far.length && near.length);
    assert.ok(Math.max(...far.map(p => p.scale)) < Math.min(...near.map(p => p.scale)));
  });
});

describe('grass tuft family', () => {
  it('has three blade rhythms repeated identically at any scale', () => {
    assert.equal(GRASS_BLADE_RHYTHMS.length, 3);
    assert.deepEqual(GRASS_BLADE_RHYTHMS.map(r => r.length), [5, 7, 9]);
    for (let rhythm = 0; rhythm < 3; rhythm++) {
      const small = grassTuftNodes(300, 900, 60, rhythm, 0);
      const large = grassTuftNodes(300, 900, 140, rhythm, 0);
      const tipHeights = (nodes: VectorNode[], h: number) =>
        GRASS_BLADE_RHYTHMS[rhythm].map((_, i) => (900 - nodes[1 + i * 2].y) / h);
      // Same family member, only scaled: normalised tip heights match the rhythm.
      tipHeights(small, 60).forEach((v, i) =>
        assert.ok(Math.abs(v - GRASS_BLADE_RHYTHMS[rhythm][i]) < 0.01));
      assert.deepEqual(
        tipHeights(small, 60).map(v => v.toFixed(3)),
        tipHeights(large, 140).map(v => v.toFixed(3)),
      );
    }
  });

  it('leans every blade with the one wind direction', () => {
    for (const wind of [0.6, -0.6, 0.3]) {
      for (let rhythm = 0; rhythm < 3; rhythm++) {
        const height = 100, w = height * 0.66, n = GRASS_BLADE_RHYTHMS[rhythm].length;
        const nodes = grassTuftNodes(500, 900, height, rhythm, wind);
        GRASS_BLADE_RHYTHMS[rhythm].forEach((_, i) => {
          const bladeBaseX = 500 + (i / (n - 1) - 0.5) * w * 0.86;
          const tipOffset = nodes[1 + i * 2].x - bladeBaseX;
          assert.equal(Math.sign(tipOffset), Math.sign(wind),
            `wind ${wind} rhythm ${rhythm} blade ${i} offset ${tipOffset}`);
        });
      }
    }
  });

  it('places tufts as one family across the region', () => {
    const tufts = grassTufts(palette, region, { ...opts, count: 12 });
    assert.equal(tufts.length, 12);
    assert.ok(tufts.every(p => p.name.includes('grass tuft')));
    assert.ok(tufts.every(p => [12, 16, 20].includes(p.nodes.length)));
  });
});

describe('flower clusters', () => {
  it('draws one five-petal family head', () => {
    const head = flowerHeadNodes(500, 800, 30);
    const radii = head.map(n => Math.hypot(n.x - 500, n.y - 800));
    assert.equal(radii.filter(r => r > 28.5).length, FLOWER_PETALS);
    assert.ok(Math.min(...radii) < 30 * 0.65); // pinched valleys between petals
  });

  it('groups heads into clusters instead of scattering them evenly', () => {
    const paths = flowerClusters(palette, region, { ...opts, count: 3, headsPerCluster: 4 });
    // Per cluster: foliage + compound stems + compound petals (x2 tones) + compound centres.
    assert.equal(paths.length, 15);
    const centres = paths.filter(p => p.name.includes('centres'));
    assert.equal(centres.length, 3);
    for (const cluster of centres) {
      assert.equal(contoursOf(cluster).length, 4); // four heads, grouped
      const b = bounds(allNodes([cluster]));
      assert.ok(b.maxX - b.minX < region.width * 0.22, 'heads stay grouped');
    }
    const clusterXs = centres.map(c => bounds(allNodes([c])).minX).sort((a, b) => a - b);
    const gaps = [clusterXs[1] - clusterXs[0], clusterXs[2] - clusterXs[1]];
    assert.ok(Math.abs(gaps[0] - gaps[1]) > 30, 'cluster spacing is deliberate, not even');
  });
});

describe('stones', () => {
  it('are flat-faceted groups with a golden-offset companion', () => {
    assert.equal(STONE_PEAKS.length, 3);
    const group = groundStonePaths(500, 900, 120, palette, 0, -0.6);
    assert.equal(group.length, 4); // shadow, body, facet, pebble
    const [, body, facet, pebble] = group;
    // Facets are straight pen segments: no curve handles anywhere.
    for (const part of [body, facet, pebble]) {
      assert.ok(part.nodes.every(n => !n.in && !n.out));
    }
    const bb = bounds(body.nodes), fb = bounds(facet.nodes);
    assert.ok(fb.minX >= bb.minX && fb.maxX <= bb.maxX && fb.minY >= bb.minY && fb.maxY <= bb.maxY);
    const pebbleCentreX = (bounds(pebble.nodes).minX + bounds(pebble.nodes).maxX) / 2;
    assert.ok(Math.abs(Math.abs(pebbleCentreX - 500) / 120 - 0.62) < 0.02);
  });

  it('turns the lit facet toward the light side', () => {
    const centroidX = (paths: VectorPath[]) => {
      const facet = paths[2];
      return facet.nodes.reduce((a, n) => a + n.x, 0) / facet.nodes.length;
    };
    const fromLeft = centroidX(groundStonePaths(500, 900, 120, palette, 0, -0.8));
    const fromRight = centroidX(groundStonePaths(500, 900, 120, palette, 0, 0.8));
    assert.ok(fromLeft < fromRight);
    assert.equal(groundStones(palette, region, { ...opts, count: 3 }).length, 12);
  });
});

describe('bushes', () => {
  it('use the cloud scallop rhythm on a calm base', () => {
    assert.equal(BUSH_SCALLOP_RHYTHM.length, 5);
    assert.equal(Math.max(...BUSH_SCALLOP_RHYTHM), 1);
    assert.equal(BUSH_SCALLOP_RHYTHM.indexOf(1), 2); // tallest lobe centred, as in clouds
    const bush = bushNodes(200, 700, 300, 126);
    const profile = bush.slice(1, 22).map(n => n.y);
    let peaks = 0;
    for (let i = 1; i < profile.length - 1; i++) {
      if (profile[i] < profile[i - 1] && profile[i] <= profile[i + 1]) peaks++;
    }
    assert.ok(peaks >= 4, `scallop peaks ${peaks}`);
    const b = bounds(bush);
    assert.ok(b.maxY - 826 < 10 && b.minY > 700); // grounded base, inside its box
    // Flip mirrors the family instead of inventing a new shape.
    const flipped = bushNodes(200, 700, 300, 126, true);
    assert.ok(Math.abs(bounds(flipped).minY - b.minY) < 6);
    assert.notDeepEqual(flipped.map(n => n.y), bush.map(n => n.y));
  });

  it('anchors bushes with shadow, light crescent and berries', () => {
    const paths = bushes(palette, region, { ...opts, count: 3 });
    assert.equal(paths.length, 12);
    assert.ok(paths.some(p => p.name.includes('shadow')));
    assert.ok(paths.some(p => p.name.includes('light')));
    assert.ok(paths.filter(p => p.name.includes('berries'))
      .every(p => contoursOf(p).length === 3));
  });
});

describe('winding path', () => {
  it('winds in an S, narrows with depth, and arrives at the subject', () => {
    const paths = windingGroundPath(palette, region, opts);
    assert.equal(paths.length, 3); // edge, surface, stepping stones
    const surface = paths[1];
    const spanAt = (lo: number, hi: number) => {
      const band = surface.nodes.filter(n => n.y >= lo && n.y <= hi);
      return { span: Math.max(...band.map(n => n.x)) - Math.min(...band.map(n => n.x)), band };
    };
    const foreground = spanAt(930, 1000);
    const horizon = spanAt(620, 700);
    assert.ok(foreground.span > horizon.span * 2.5,
      `foreground ${foreground.span} horizon ${horizon.span}`);
    // The S-curve crosses to both sides of the subject line.
    const xs = surface.nodes.map(n => n.x);
    assert.ok(Math.min(...xs) < 500 - 40 && Math.max(...xs) > 500 + 40);
    // Far end settles near the subject, on the ground.
    const topCentre = horizon.band.reduce((a, n) => a + n.x, 0) / horizon.band.length;
    assert.ok(Math.abs(topCentre - 500) < 90);
    assert.ok(Math.min(...surface.nodes.map(n => n.y)) > region.y);
  });
});

describe('foreground framing leaves', () => {
  it('fans three descending leaves from each bottom corner', () => {
    const paths = foregroundFramingLeaves(palette, region, opts);
    assert.equal(paths.length, 8); // (3 leaves + compound veins) x 2 corners
    const leaves = paths.filter(p => p.name.includes('framing leaf ') && !p.name.includes('veins'));
    assert.equal(leaves.length, 6);
    const left = leaves.filter(p => p.name.includes('bottom-left'));
    const right = leaves.filter(p => p.name.includes('bottom-right'));
    // Bases grow from the corner edges; tips reach inward and up.
    assert.ok(Math.min(...allNodes(left).map(n => n.x)) <= 2);
    assert.ok(Math.max(...allNodes(right).map(n => n.x)) >= 998);
    assert.ok(Math.min(...allNodes(leaves).map(n => n.y)) < 880);
    assert.ok(Math.max(...allNodes(leaves).map(n => n.y)) >= 998);
  });

  it('steps leaf lengths down by the golden-ish ratio and supports top corners', () => {
    const leaf = framingLeafNodes([0, 1000], [180, 860], 70, 8);
    assert.deepEqual([leaf[0].x, leaf[0].y], [0, 1000]);
    const tip = leaf[4];
    assert.ok(Math.abs(tip.x - 180) < 0.01 && Math.abs(tip.y - 860) < 0.01);
    const top = foregroundFramingLeaves(palette, region,
      { ...opts, corners: ['top-left', 'top-right'] });
    assert.equal(top.length, 8);
    assert.ok(Math.min(...allNodes(top).map(n => n.y)) <= 2);
    assert.ok(Math.max(...allNodes(top).map(n => n.y)) > 120);
  });
});

describe('ground detail composition', () => {
  it('validates as flat artwork inside every budget, for every scene grade', () => {
    for (const scene of Object.values(scenePalettes)) {
      const paths = groundDetail(groundDetailPalette(scene), region, opts);
      const doc = validateVectorGraphic({ title: 'ground detail', paths });
      assert.equal(doc.paths.length, paths.length);
      assert.ok(paths.length <= 72, `path count ${paths.length}`);
      for (const path of paths) {
        assert.equal(path.gradient, undefined); // flat fills only
        assert.match(path.fill, /^#[\da-f]{6}$/);
        assert.ok(contoursOf(path).length <= 8);
        assert.ok(contoursOf(path).reduce((a, c) => a + c.length, 0) <= 240);
        for (const contour of contoursOf(path)) {
          assert.ok(contour.length >= 3 && contour.length <= 48,
            `${path.name} has ${contour.length} nodes`);
        }
      }
      for (const node of allNodes(paths)) {
        assert.ok(node.x >= 0 && node.x <= 1000 && node.y >= 0 && node.y <= 1000);
      }
    }
  });

  it('is deterministic, seed-sensitive, and parts can be turned off', () => {
    const a = groundDetail(palette, region, opts);
    assert.deepEqual(a, groundDetail(palette, region, opts));
    assert.notDeepEqual(a, groundDetail(palette, region, { ...opts, seed: 99 }));
    const bare = groundDetail(palette, region,
      { ...opts, path: false, bushes: false, stones: false, flowers: false, grass: false, framingLeaves: false });
    assert.deepEqual(bare, []);
    const noPath = groundDetail(palette, region, { ...opts, path: false });
    assert.ok(!noPath.some(p => p.name.includes('winding path')));
    assert.ok(noPath.length < a.length);
    // Painter's order: path behind, framing leaves in front.
    assert.ok(a[0].name.includes('path'));
    assert.ok(a[a.length - 1].name.includes('framing'));
  });

  it('density scales the placed detail, not the designed path/frame', () => {
    const sparse = groundDetail(palette, region, { ...opts, density: 0 });
    assert.ok(sparse.every(p => p.name.includes('path') || p.name.includes('stepping')
      || p.name.includes('framing')));
    const dense = groundDetail(palette, region, { ...opts, density: 1.6 });
    assert.ok(dense.length > groundDetail(palette, region, opts).length);
    validateVectorGraphic({ title: 'dense', paths: dense });
  });
});
