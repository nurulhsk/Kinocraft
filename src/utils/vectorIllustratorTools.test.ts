import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blendPaths, meshGradient, mixColor, offsetPath, warpPath } from './vectorIllustratorTools';
import type { VectorPath } from './vectorForge';

const square = (x: number, y: number, s: number, fill: string): VectorPath => ({
  name: 'sq', closed: true, stroke: 'none', width: 0, fill,
  nodes: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }],
});

test('blend interpolates shape and colour, editable paths', () => {
  const out = blendPaths(square(100, 100, 100, '#000000'), square(300, 300, 200, '#ffffff'), 3, 'B');
  assert.equal(out.length, 3);
  assert.equal(out[1]!.fill, mixColor('#000000', '#ffffff', 0.5));
  assert.ok(out[0]!.nodes[0]!.x > 100 && out[2]!.nodes[0]!.x < 300);
});

test('offset path grows and shrinks', () => {
  const grown = offsetPath(square(400, 400, 200, '#123456'), 20, 'G');
  const shrunk = offsetPath(square(400, 400, 200, '#123456'), -20, 'S');
  const span = (p: VectorPath) => Math.max(...p.nodes.map(n => n.x)) - Math.min(...p.nodes.map(n => n.x));
  assert.ok(span(grown) > 200 && span(shrunk) < 200);
});

test('warp bends centre more than edges; mesh grid patches', () => {
  const bar = square(200, 500, 600, '#123456');
  const warped = warpPath({ ...bar, nodes: [{ x: 200, y: 500 }, { x: 500, y: 500 }, { x: 800, y: 500 }, { x: 800, y: 560 }, { x: 200, y: 560 }] }, 0.4, 'W');
  assert.ok(warped.nodes[1]!.y > warped.nodes[0]!.y);
  const mesh = meshGradient('M', { left: 0, top: 0, right: 1000, bottom: 500 }, [['#111111', '#222222'], ['#333333', '#444444']]);
  assert.equal(mesh.length, 4);
});

test('align/distribute/swatch/history (DesignCraft-style geometry+colour+history)', async () => {
  const { alignPaths, distributePaths, applySwatch, VectorHistory } = await import('./vectorIllustratorTools');
  const aligned = alignPaths([square(100, 100, 50, '#111111'), square(300, 200, 50, '#111111')], 'left');
  assert.equal(Math.min(...aligned[1]!.nodes.map(n => n.x)), 100);
  const dist = distributePaths([square(0, 0, 10, '#111111'), square(90, 0, 10, '#111111'), square(200, 0, 10, '#111111')], 'x');
  const centres = dist.map(p => (Math.min(...p.nodes.map(n => n.x)) + Math.max(...p.nodes.map(n => n.x))) / 2);
  assert.deepEqual(centres, [5, 105, 205]);
  assert.equal(applySwatch([square(0, 0, 10, '#AABBCC')], '#aabbcc', '#112233')[0]!.fill, '#112233');
  const h = new VectorHistory<string>(3);
  h.push('a'); h.push('b'); h.push('c'); h.push('d');
  assert.equal(h.current, 'd'); assert.equal(h.undo(), 'c'); assert.equal(h.redo(), 'd');
});
