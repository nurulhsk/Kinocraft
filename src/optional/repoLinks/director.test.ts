import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directAutoVideo } from './director';

// Owner architecture verdict 2026-12-24: background and object were
// one baked layer, so the object had no motion and animating it
// moved the whole frame. Director scenes must compose separate
// layers: still backdrop + transparent object(s), each object
// entering on its spoken word.
test('owner verdict: director object is a separate transparent layer, word-timed', () => {
  const r = directAutoVideo('Sea',
    'The boat crossed the river toward the lighthouse at dawn. The ferry carried people across the water.',
    '16:9', 1);
  const scene = r.scenes[0];
  const backdrop = scene.elements.find(e => e.label.startsWith('Director backdrop'));
  const objects = scene.elements.filter(e => e.label.startsWith('Director subject visual'));
  assert.ok(backdrop, 'backdrop is its own background layer');
  assert.equal(backdrop!.width, 100);
  assert.equal(backdrop!.exitAnimation, 'none', 'background never moves out');
  assert.ok(objects.length >= 2, `many objects as the caption needs, got ${objects.length}`);
  for (const o of objects) {
    assert.ok(o.width < 100 && o.height < 100, `${o.label} has its own box, not the whole frame`);
    const svg = decodeURIComponent(o.imageUrl ?? '');
    assert.ok(!/<rect width="480" height="300"/.test(svg),
      `${o.label} carries no baked full-canvas background rect`);
  }
  // Word-level relation: the boat is named first, the lighthouse
  // later — their layers must not share one fixed arrival time.
  const delays = objects.map(o => o.delay ?? 0);
  assert.ok(new Set(delays).size > 1, `objects land on their words, delays ${delays}`);
  // Background effect may drift; the backdrop itself does not loop.
  assert.ok(!backdrop!.loopAnimation || backdrop!.loopAnimation === 'none');
  const effect = scene.elements.find(e => e.label.startsWith('Director background effect'));
  assert.ok(effect && effect.width > 100, 'effect layer oversized so drift exposes no edge');
});
