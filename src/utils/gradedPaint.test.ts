import test from 'node:test';
import assert from 'node:assert/strict';
import { gradedPaint } from './gradedPaint';
import type { VectorPath } from './vectorForge';

const path = (name: string, fill: string, size = 300): VectorPath => ({
  name, closed: true, fill, stroke: 'none', width: 0,
  nodes: [{ x: 100, y: 100 }, { x: 100 + size, y: 100 }, { x: 100 + size, y: 100 + size }, { x: 100, y: 100 + size }],
});

test('graded paint: closed fills get directional gradient, glow parts glow', () => {
  const [hero, glow, speck] = gradedPaint([
    path('Focus jellyfish bell', '#96788f'),
    path('Focus glow fish light spot', '#ffe9a8', 60),
    path('Mote', '#ffffff', 8),
  ]);
  assert.equal(hero.gradient?.kind, 'linear');
  assert.ok(hero.shadow);
  assert.ok(glow.glow);
  assert.equal(speck.gradient, undefined);
});
