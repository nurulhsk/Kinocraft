import test from 'node:test';
import assert from 'node:assert/strict';
import { planPulseObjectMotion } from './pulseCinematic';
import type { CanvasElement } from '../types/studio';
const image = { type: 'image', x: 12, y: 12, width: 76, height: 68, clipWindow: { start: 0, end: 5 } } as CanvasElement;
const opening = { role: 'opening', relation: 'statement' } as const;
const scaleOf = (els: CanvasElement[] | undefined) => els?.[0].motionTracks?.scale;
test('owner verdict: object layer leans in/out, no whole-frame camera', () => {
  const a = scaleOf(planPulseObjectMotion([image], 5, opening, 'forest'))!;
  assert.ok(a[1].value > a[0].value, 'opening object pushes in');
  const b = scaleOf(planPulseObjectMotion([image], 5, { role: 'closing', relation: 'statement' }, 'forest'))!;
  assert.ok(b[1].value < b[0].value, 'closing object pulls out');
  const [moved] = planPulseObjectMotion([image], 5, opening, 'forest')!;
  assert.equal(moved.x, image.x); assert.equal(moved.y, image.y);
  assert.equal(moved.width, image.width); assert.equal(moved.height, image.height);
  assert.equal(image.motionTracks, undefined, 'input not mutated');
});
test('reflective language pulls out and urgency pushes in more', () => {
  assert.equal(scaleOf(planPulseObjectMotion([image], 5, opening, 'quiet memory'))?.[1].value, 1);
  assert.equal(scaleOf(planPulseObjectMotion([image], 5, opening, 'urgent warning'))?.[1].value, 1.055);
});
test('protects comparisons, continuations, short scenes and multiple layers', () => {
  assert.equal(planPulseObjectMotion([image, image], 5, opening, ''), undefined);
  assert.equal(planPulseObjectMotion([image], 2, opening, ''), undefined);
  for (const relation of ['contrast', 'continuation'] as const) {
    assert.equal(planPulseObjectMotion([image], 5, { ...opening, relation }, ''), undefined);
  }
});
test('avoids repeated moves, frame overflow and late entrances', () => {
  const a = planPulseObjectMotion([image], 5, opening, '')!;
  assert.equal(planPulseObjectMotion([image], 5, opening, '', a), undefined);
  assert.equal(planPulseObjectMotion([{ ...image, x: 0 }], 5, opening, ''), undefined);
  assert.equal(planPulseObjectMotion([{ ...image, clipWindow: { start: 1, end: 5 } }], 5, opening, ''), undefined);
});
test('object move avoids competing authored tracks', () => {
  for (const property of ['x', 'rotation', 'opacity'] as const) {
    assert.equal(planPulseObjectMotion(
      [{ ...image, motionTracks: { [property]: [{ at: 0, value: 0, easing: 'linear' }] } }],
      5, opening, ''), undefined);
  }
});
test('object move rejects invalid geometry, rotation and competing loop', () => {
  assert.equal(planPulseObjectMotion([image], NaN, opening, ''), undefined);
  assert.equal(planPulseObjectMotion([{ ...image, rotation: 10 }], 5, opening, ''), undefined);
  assert.equal(planPulseObjectMotion([{ ...image, width: NaN }], 5, opening, ''), undefined);
});
