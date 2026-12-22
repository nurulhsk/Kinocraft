import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENE_DEPTH_LAYER_NAMES, distantRidgePath, foregroundGroundPath, midHillPath,
  mixSceneColour, nearGroundPath, sceneColourLuminance, sceneDepthFocalPoint,
  sceneDepthPaths, skyDepthPaths, skyValueSteps,
} from './vectorSceneDepth';
import { scenePalettes } from './vectorShapeLanguage';
import { flattenNodes } from './vectorIllustratorControls';
import { validateVectorGraphic, type VectorPath } from './vectorForge';

const day = scenePalettes.day;
const byName = (paths: VectorPath[], name: string) => {
  const p = paths.find(p => p.name === name);
  assert.ok(p, `missing layer ${name}`);
  return p;
};
/** Top-contour anchors only (drops the two bottom frame corners). */
const contour = (p: VectorPath) => p.nodes.filter(n => n.y < 1000);
const anchorAt = (p: VectorPath, x: number) =>
  contour(p).reduce((best, n) => Math.abs(n.x - x) < Math.abs(best.x - x) ? n : best);

describe('scene depth layers', () => {
  it('returns seven designed layers back to front', () => {
    const paths = sceneDepthPaths(day);
    assert.deepEqual(paths.map(p => p.name), [...SCENE_DEPTH_LAYER_NAMES]);
    assert.equal(paths.length, 7);
    assert.ok(paths.every(p => p.closed && p.stroke === 'none' && p.width === 0));
    assert.ok(paths.every(p => /^#[\da-f]{6}$/.test(p.fill)));
  });

  it('individual builders compose the same background', () => {
    const composed = [
      ...skyDepthPaths(day), distantRidgePath(day), midHillPath(day),
      nearGroundPath(day), foregroundGroundPath(day),
    ];
    assert.deepEqual(composed, sceneDepthPaths(day));
    assert.equal(sceneDepthPaths(day, { includeForeground: false }).length, 6);
  });

  it('is a valid Vector Forge graphic inside the node budget', () => {
    for (const variant of [0, 1, 2]) {
      const paths = sceneDepthPaths(day, { variant });
      assert.ok(paths.every(p => p.nodes.length >= 3 && p.nodes.length <= 48),
        `variant ${variant} node budget`);
      assert.ok(paths.reduce((n, p) => n + p.nodes.length, 0) <= 140);
      assert.doesNotThrow(() => validateVectorGraphic({ title: 'depth', paths }));
    }
  });

  it('keeps every anchor, handle and flattened point in frame', () => {
    for (const options of [{}, { variant: 1, flip: true }, { variant: 2, focalX: 300, horizonY: 520 },
      { focalX: 740, horizonY: 660 }, { seed: 7 }]) {
      for (const p of sceneDepthPaths(scenePalettes.sunset, options)) {
        for (const n of p.nodes) {
          assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000, `${p.name} anchor`);
          for (const h of [n.in, n.out]) {
            if (h) assert.ok(h[0] >= 0 && h[0] <= 1000 && h[1] >= 0 && h[1] <= 1000,
              `${p.name} handle ${h}`);
          }
        }
        for (const q of flattenNodes(p.nodes, true, 10)) {
          assert.ok(q.x >= -0.5 && q.x <= 1000.5 && q.y >= -0.5 && q.y <= 1000.5,
            `${p.name} flattened ${q.x},${q.y}`);
        }
      }
    }
  });
});

describe('scene depth value structure', () => {
  it('sky steps rise in value toward the horizon in every palette', () => {
    for (const [name, pal] of Object.entries(scenePalettes)) {
      const steps = skyValueSteps(pal).map(sceneColourLuminance);
      assert.ok(steps[0] < steps[1] && steps[1] < steps[2], `${name} sky steps ${steps}`);
      const sky = skyDepthPaths(pal);
      assert.deepEqual(sky.map(p => p.fill), skyValueSteps(pal));
    }
  });

  it('land values darken toward the viewer (aerial perspective)', () => {
    for (const [name, pal] of Object.entries(scenePalettes)) {
      const paths = sceneDepthPaths(pal);
      const land = ['distant-ridge', 'mid-hill-treeline', 'near-ground', 'foreground-ground']
        .map(n => sceneColourLuminance(byName(paths, n).fill));
      for (let i = 1; i < land.length; i++) {
        assert.ok(land[i] <= land[i - 1] + 0.005, `${name} land values ${land}`);
      }
      assert.ok(land[0] > land[3] + 0.015, `${name} ridge paler than foreground`);
    }
  });

  it('uses the given palette colours, ridge paled toward the glow', () => {
    const paths = sceneDepthPaths(day);
    assert.equal(byName(paths, 'mid-hill-treeline').fill, day.hillNear);
    assert.equal(byName(paths, 'near-ground').fill, day.ground);
    assert.equal(byName(paths, 'foreground-ground').fill, day.groundDeep);
    assert.equal(byName(paths, 'distant-ridge').fill,
      mixSceneColour(day.hillFar, day.skyGlow, 0.26));
    assert.throws(() => sceneDepthPaths({ ...day, ground: 'green' }), /#rrggbb/);
  });
});

describe('scene depth is designed, not banded', () => {
  it('has no hard horizontal stripe edges in the interior', () => {
    for (const variant of [0, 1, 2]) {
      for (const p of sceneDepthPaths(day, { variant })) {
        // No long near-horizontal anchor chord away from the frame edges.
        for (let i = 0; i < p.nodes.length; i++) {
          const a = p.nodes[i], b = p.nodes[(i + 1) % p.nodes.length];
          const interior = a.y > 3 && a.y < 997 && b.y > 3 && b.y < 997;
          assert.ok(!(interior && Math.abs(b.y - a.y) < 3 && Math.abs(b.x - a.x) > 180),
            `${p.name} stripe chord ${a.x},${a.y} -> ${b.x},${b.y}`);
        }
        // No long flat run in the rendered curve either.
        const pts = flattenNodes(p.nodes, true, 12);
        let runStart = 0;
        for (let i = 1; i <= pts.length; i++) {
          const flat = i < pts.length && Math.abs(pts[i].y - pts[i - 1].y) < 0.6
            && pts[i].y > 3 && pts[i].y < 997;
          if (!flat) {
            const span = Math.abs(pts[i - 1].x - pts[runStart].x);
            assert.ok(span <= 180, `${p.name} flat run of ${span.toFixed(0)}px`);
            runStart = i;
          }
        }
      }
    }
  });

  it('sky steps are large asymmetric shapes, not full-width bands', () => {
    const paths = sceneDepthPaths(day);
    const sweep = contour(byName(paths, 'sky-mid-air'));
    // The sweep climbs overall toward the light and varies on the way.
    assert.ok(sweep[0].y - sweep[sweep.length - 1].y > 120, 'sweep diagonal gesture');
    const ys = sweep.map(n => n.y);
    assert.ok(Math.max(...ys) - Math.min(...ys) > 100, 'sweep varied rhythm');
    // The glow is an arch: crest well above its flanks, narrower than frame.
    const glow = contour(byName(paths, 'sky-horizon-glow'));
    const crest = glow.reduce((a, n) => n.y < a.y ? n : a);
    assert.ok(crest.y < 430, 'glow crest high');
    assert.ok(glow[0].x > 40 && glow[glow.length - 1].x < 1000, 'glow tapers inside frame');
    assert.ok(Math.abs(crest.x - 560) < 130, 'glow crest near the subject');
  });

  it('ridge and ground are asymmetric with an intentional focal dip', () => {
    const paths = sceneDepthPaths(day);
    const focal = sceneDepthFocalPoint();
    assert.equal(focal.x, 560);
    for (const name of ['distant-ridge', 'near-ground']) {
      const p = byName(paths, name);
      const dipAnchor = anchorAt(p, focal.x);
      assert.equal(dipAnchor.x, focal.x, `${name} has a placed focal anchor`);
      assert.ok(dipAnchor.y > anchorAt(p, focal.x - 230).y + 18, `${name} dips left`);
      assert.ok(dipAnchor.y > anchorAt(p, focal.x + 230).y + 18, `${name} dips right`);
      assert.ok(Math.abs(anchorAt(p, 60).y - anchorAt(p, 940).y) > 18,
        `${name} edges asymmetric`);
    }
    // The subject's feet sit in the ground bowl, above the foreground.
    const ground = byName(paths, 'near-ground');
    assert.ok(Math.abs(anchorAt(ground, focal.x).y - focal.y) < 0.01);
    const fore = contour(byName(paths, 'foreground-ground'));
    assert.ok(anchorAt(byName(paths, 'foreground-ground'), focal.x).y > focal.y + 30,
      'foreground stays well below the feet at the focal point');
    assert.ok(Math.min(...fore.map(n => n.y)) > focal.y,
      'even the raised foreground corners stay below the feet line');
    assert.ok(fore[0].y < fore[3].y - 40 && fore[fore.length - 1].y < fore[3].y - 40,
      'foreground frames the corners, dips at centre');
  });

  it('mid hill is a scalloped tree-line that quiets at the clearing', () => {
    const hill = byName(sceneDepthPaths(day), 'mid-hill-treeline');
    const nodes = contour(hill);
    // Crown peaks: horizontal handles at the anchor's own height.
    const peaks = nodes.filter(n => n.in && n.out
      && Math.abs(n.in[1] - n.y) < 0.01 && Math.abs(n.out[1] - n.y) < 0.01);
    assert.equal(peaks.length, 12);
    const widths = peaks.map(n => {
      const i = nodes.indexOf(n);
      return nodes[i + 1].x - nodes[i - 1].x;
    });
    assert.ok(Math.max(...widths) - Math.min(...widths) > 30, 'crown widths vary');
    // Crown height above its neighbouring valleys.
    const height = (peak: typeof peaks[number]) => {
      const i = nodes.indexOf(peak);
      return (nodes[i - 1].y + nodes[i + 1].y) / 2 - peak.y;
    };
    const nearFocal = peaks.reduce((a, n) => Math.abs(n.x - 560) < Math.abs(a.x - 560) ? n : a);
    const edge = peaks[1];
    assert.ok(height(nearFocal) < height(edge) - 4,
      `clearing crowns ${height(nearFocal).toFixed(1)} vs edge ${height(edge).toFixed(1)}`);
    assert.ok(Math.max(...peaks.map(height)) - Math.min(...peaks.map(height)) > 8,
      'crown heights vary');
  });
});

describe('scene depth determinism', () => {
  it('same options give identical paths; seed/variant/flip redesign', () => {
    assert.deepEqual(sceneDepthPaths(day, { seed: 5 }), sceneDepthPaths(day, { seed: 5 }));
    assert.notDeepEqual(sceneDepthPaths(day, { variant: 0 }), sceneDepthPaths(day, { variant: 1 }));
    assert.notDeepEqual(sceneDepthPaths(day, { seed: 0 }), sceneDepthPaths(day, { seed: 4 }));
    const flipped = sceneDepthPaths(day, { flip: true });
    const plain = sceneDepthPaths(day);
    // Mirror changes the authored asymmetry but the focal dip stays put.
    assert.notDeepEqual(byName(flipped, 'distant-ridge').nodes,
      byName(plain, 'distant-ridge').nodes);
    assert.equal(anchorAt(byName(flipped, 'near-ground'), 560).x, 560);
  });

  it('focal point follows focalX and horizonY', () => {
    const a = sceneDepthFocalPoint({ focalX: 400 });
    const b = sceneDepthFocalPoint({ focalX: 400, horizonY: 660 });
    assert.equal(a.x, 400);
    assert.ok(b.y > a.y + 30);
    const paths = sceneDepthPaths(day, { focalX: 400 });
    assert.equal(anchorAt(byName(paths, 'near-ground'), 400).x, 400);
  });
});
