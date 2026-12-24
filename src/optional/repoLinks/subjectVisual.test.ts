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

test('staged backdrop fades to the ground, no hard bottom edge, shadow stays under subject', () => {
  for (const stage of ['poster', 'hero-right', 'close'] as const) {
    const svg = subjectArtSvg('pottery', '#B56545', '#A79CA3', { fullFrame: true, stage, aspect: '16:9' });
    // backdrop is a gradient fading to transparent at its base
    assert.match(svg, /linearGradient id="bd-pottery-/, `${stage} backdrop gradient`);
    assert.match(svg, /offset="1"[^>]*stop-opacity="0"/, `${stage} backdrop fades out`);
    // backdrop opacity capped so the disc/arch never dominates
    const op = Number(svg.match(/offset="0"[^>]*stop-opacity="([\d.]+)"/)?.[1] ?? 1);
    assert.ok(op <= 0.44, `${stage} backdrop opacity ${op} too strong`);
    // ground shadow narrower than the subject art (~58% frame):
    // rx in canvas units must stay under 70 of 480 wide
    const shadow = svg.match(/<ellipse cx="[\d.]+" cy="[\d.]+" rx="([\d.]+)" ry="[\d.]+" fill="#000" opacity="\.13"\/>/);
    assert.ok(shadow, `${stage} shadow present`);
    assert.ok(Number(shadow![1]) <= 70, `${stage} shadow rx ${shadow![1]} too wide`);
  }
});
