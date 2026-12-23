import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VECTOR_COMMANDS, VectorCommandSession, smartGuides, penAddAnchor } from './vectorCommandArchitecture';
import type { VectorPath } from './vectorForge';

const square = (x: number, y: number, s: number, fill: string): VectorPath => ({
  name: 'sq', closed: true, stroke: 'none', width: 0, fill,
  nodes: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }],
});

test('command registry covers pen/pathfinder/shape-builder/guides/appearance/brush', () => {
  const groups = new Set(VECTOR_COMMANDS.map(c => c.group));
  for (const g of ['pen', 'pathfinder', 'shape-builder', 'guides', 'appearance', 'brush'])
    assert.ok(groups.has(g as never), g);
});

test('session runs commands with undo/redo, paths stay editable', () => {
  const s = new VectorCommandSession([square(100, 100, 200, '#336699'), square(200, 200, 200, '#993366')]);
  const united = s.run('pathfinder-unite');
  assert.ok(united.length >= 1 && united[0]!.nodes.length >= 3);
  assert.equal(s.undo().length, 2);
  assert.equal(s.redo().length, united.length);
  const withAnchor = penAddAnchor(square(0, 0, 100, '#111111'));
  assert.equal(withAnchor.nodes.length, 5);
});

test('smart guides snap to edges and centres', () => {
  const g = smartGuides([square(100, 100, 200, '#111111')]);
  assert.deepEqual(g.snapPoint(103, 197), { x: 100, y: 200 });
  assert.ok(g.vertical.includes(200));
});
