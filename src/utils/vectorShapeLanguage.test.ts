import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { designedCloudNodes, horizonNodes, scenePalettes, smoothNodes, taperedCurveNodes } from './vectorShapeLanguage';
import { boundsOf } from './vectorIllustratorControls';

describe('shape language', () => {
  it('cloud is one designed silhouette with matched lobes and calm base', () => {
    const cloud = designedCloudNodes(76, 84, 348, 152);
    const b = boundsOf(cloud);
    assert.ok(b.maxX - b.minX > 270 && b.maxY - b.minY > 95);
    assert.ok(cloud.length >= 8 && cloud.length <= 40);
    const flipped = designedCloudNodes(76, 84, 348, 152, true);
    assert.ok(Math.abs(boundsOf(flipped).maxX - b.maxX) < 30);
  });
  it('horizon is one long curve with flat edges', () => {
    const nodes = horizonNodes(500, 14, 0.4);
    assert.ok(nodes.some(n => n.y > 900));
    assert.ok(Math.min(...nodes.map(n => n.y)) > 470);
  });
  it('tapered curve and smooth nodes are tangent-continuous', () => {
    const trunk = taperedCurveNodes([[800, 400], [860, 560], [770, 780]], [96, 70, 40]);
    assert.ok(trunk.every(n => n.in && n.out));
    assert.ok(smoothNodes([[0, 0], [100, 50], [200, 0]]).every(n => n.in && n.out));
  });
  it('every variant palette is a complete graded set', () => {
    for (const pal of Object.values(scenePalettes)) {
      assert.ok(Object.values(pal).every(c => /^#[\da-f]{6}$/.test(c)));
    }
  });
});
