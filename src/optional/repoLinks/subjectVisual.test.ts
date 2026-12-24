import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectArtSvg } from './subjectVisual';

const cornerDisc = (svg: string) =>
  [...svg.matchAll(/<circle cx="(\d+(?:\.\d+)?)" cy="(\d+(?:\.\d+)?)" r="(\d+(?:\.\d+)?)"/g)]
    .some(([, cx, cy, r]) => +cy <= 82 && +r >= 20 && (+cx <= 115 || +cx >= 365));

test('staged scenes: no baked corner sun on indoor/city subjects, sun kept in sun worlds', () => {
  for (const kind of ['pottery', 'city', 'spinningwheel'] as const) {
    const svg = subjectArtSvg(kind, '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
    assert.equal(cornerDisc(svg), false, `${kind} must not carry a random corner sun`);
  }
  const farm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
  assert.equal(cornerDisc(farm), true, 'farm keeps its sun');
  const darkFarm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9', light: 'dark' });
  assert.equal(cornerDisc(darkFarm), false, 'no sun at dark light even outdoors');
});
