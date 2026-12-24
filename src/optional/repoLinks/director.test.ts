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

// Owner verdict live 9638a16: "background super bad, random,
// faded whiteish full white". The corporations/money cue chose
// swiss-grid (near-white) and the no-cue pool was four pale
// worlds, so a plain script landed on faded white. No design
// world ground may be near-white/faded, and its ink must read
// on every variant.
test('owner verdict: no design world background is faded white', async () => {
  const { DESIGN_WORLDS } = await import('./director');
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = (hex: string) => { const [r, g, b] = rgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const sat = (hex: string) => { const c = rgb(hex); return (Math.max(...c) - Math.min(...c)) / Math.max(0.001, Math.max(...c)); };
  for (const w of DESIGN_WORLDS) {
    for (const [a, b] of w.bgVariants) {
      for (const bg of [a, b]) {
        assert.ok(!(lum(bg) > 0.72 && sat(bg) < 0.3),
          `${w.id} ground ${bg} is faded white (lum ${lum(bg).toFixed(2)}, sat ${sat(bg).toFixed(2)})`);
      }
      // Large headline ink must separate from the ground.
      assert.ok(Math.abs(lum(w.ink) - lum(a)) > 0.28,
        `${w.id} ink ${w.ink} too close to ground ${a}`);
    }
  }
  // The corporations script that produced the verdict no longer
  // builds on a white ground through the Director path either.
  const r = directAutoVideo('Corporations',
    "There's a beautiful word that corporations have. They call it clean energy and a green future. Solar panels turn sunlight into power.",
    '16:9', 1);
  for (const s of r.scenes) {
    assert.ok(lum(s.backgroundColor ?? '#FFFFFF') < 0.72,
      `scene ground ${s.backgroundColor} faded white`);
  }
});
