import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveLayerOrder, paintOrder, panelOrder } from './layerOrder';
import type { CanvasElement } from '../types/studio';

const el = (id: string, zIndex: number, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id, type: 'image', label: id, x: 0, y: 0, width: 50, height: 50,
  color: '#fff', fontSize: 16, opacity: 1, animation: 'fade', delay: 0, zIndex, ...extra,
});
const ids = (els: readonly CanvasElement[]) => els.map(e => e.id);

test('owner verdict: layer order steps once in paint order, never jumps or sticks', () => {
  // Compiled/bridge scene shape: backdrop at negative z, setting
  // planes, hero, and the bridge type trio sharing z=20.
  const scene = [
    el('backdrop', -12), el('river', 15), el('hero', 18),
    el('eyebrow', 20), el('headline', 20), el('body', 20),
  ];
  // Panel reads exactly as the stage paints, equal-z trio included
  // (body last in the array paints on top of headline/eyebrow).
  assert.deepEqual(ids(panelOrder(scene)),
    ['body', 'headline', 'eyebrow', 'hero', 'river', 'backdrop']);
  assert.deepEqual(ids(paintOrder(scene)),
    ['backdrop', 'river', 'hero', 'eyebrow', 'headline', 'body']);

  // Send-back on the negative-z backdrop: already at the bottom,
  // no change — the old z±1 floored at 1 RAISED it to z=1.
  assert.equal(moveLayerOrder(scene, 'backdrop', 'down'), scene);
  // Bring-forward on the backdrop steps past the river only,
  // not thirteen steps to z=1.
  const raised = moveLayerOrder(scene, 'backdrop', 'up');
  assert.deepEqual(ids(paintOrder(raised)),
    ['river', 'backdrop', 'hero', 'eyebrow', 'headline', 'body']);
  // And back down returns it to the bottom.
  assert.deepEqual(ids(paintOrder(moveLayerOrder(raised, 'backdrop', 'down'))),
    ids(paintOrder(scene)));

  // Equal-z trio: one press, one step. Headline down passes the
  // eyebrow only (body stays on top); eyebrow up passes headline
  // only. The old ±1 jumped both neighbours at once.
  assert.deepEqual(ids(paintOrder(moveLayerOrder(scene, 'headline', 'down'))),
    ['backdrop', 'river', 'hero', 'headline', 'eyebrow', 'body']);
  assert.deepEqual(ids(paintOrder(moveLayerOrder(scene, 'eyebrow', 'up'))),
    ['backdrop', 'river', 'hero', 'headline', 'eyebrow', 'body']);
  // Top layer up / locked layer / unknown id: no change.
  assert.equal(moveLayerOrder(scene, 'body', 'up'), scene);
  const locked = [el('a', 1), el('b', 2, { locked: true })];
  assert.equal(moveLayerOrder(locked, 'b', 'down'), locked);
  assert.equal(moveLayerOrder(scene, 'nope', 'up'), scene);

  // Her order choice is field-level manual on both swapped
  // layers, so regeneration keeps it; other layers untouched.
  const moved = moveLayerOrder(scene, 'hero', 'up');
  const hero = moved.find(e => e.id === 'hero')!;
  const eyebrow = moved.find(e => e.id === 'eyebrow')!;
  assert.equal(hero.zIndex, 20);
  assert.equal(eyebrow.zIndex, 18);
  assert.ok(hero.manualFields?.includes('zIndex'));
  assert.ok(eyebrow.manualFields?.includes('zIndex'));
  assert.equal(moved.find(e => e.id === 'river'), scene[1]);
  // Wide z gap still steps once: z=2 past z=40, not to z=3.
  const gap = [el('low', 2), el('high', 40), el('top', 41)];
  assert.deepEqual(ids(paintOrder(moveLayerOrder(gap, 'low', 'up'))),
    ['high', 'low', 'top']);
});

test('owner verdict: equal-z order survives regeneration, locked neighbour never crossed', () => {
  // Bridge type trio sharing z=20. Moving headline below eyebrow
  // used to live only in array position (both layers kept z=20),
  // so Build Scenes regeneration — which rebuilds the array in
  // generated order and carries only her manual zIndex fields —
  // silently reverted her move.
  const scene = [
    el('backdrop', -12), el('hero', 18),
    el('eyebrow', 20), el('headline', 20), el('body', 20),
    el('caption', 30),
  ];
  const regenerate = (moved: CanvasElement[]) => scene.map(orig => {
    const m = moved.find(e => e.id === orig.id)!;
    return m.manualFields?.includes('zIndex')
      ? { ...orig, zIndex: m.zIndex, manualFields: m.manualFields }
      : orig;
  });
  for (const [id, direction, expected] of [
    ['headline', 'down', ['backdrop', 'hero', 'headline', 'eyebrow', 'body', 'caption']],
    ['eyebrow', 'up', ['backdrop', 'hero', 'headline', 'eyebrow', 'body', 'caption']],
    ['body', 'down', ['backdrop', 'hero', 'eyebrow', 'body', 'headline', 'caption']],
  ] as const) {
    const moved = moveLayerOrder(scene, id, direction);
    assert.deepEqual(ids(paintOrder(moved)), [...expected], `${id} ${direction}`);
    assert.deepEqual(ids(paintOrder(regenerate(moved))), [...expected],
      `${id} ${direction} survives regeneration`);
    // Rank z values stay a hair around the shared z, inside the
    // gap to hero/caption, and every trio member carries the
    // manual mark that makes regeneration keep them.
    for (const member of moved.filter(e => ['eyebrow', 'headline', 'body'].includes(e.id))) {
      assert.ok(Math.abs(member.zIndex - 20) < 0.001, member.id);
      assert.ok(member.manualFields?.includes('zIndex'), member.id);
    }
    assert.equal(moved.find(e => e.id === 'hero'), scene[1], 'other layers untouched');
  }
  // Four equal layers, middle pair swapped: same rule.
  const four = [el('a', 20), el('b', 20), el('c', 20), el('d', 20)];
  const movedFour = moveLayerOrder(four, 'c', 'down');
  assert.deepEqual(ids(paintOrder(movedFour)), ['a', 'c', 'b', 'd']);
  const regenFour = four.map(orig => {
    const m = movedFour.find(e => e.id === orig.id)!;
    return m.manualFields?.includes('zIndex') ? { ...orig, zIndex: m.zIndex } : orig;
  });
  assert.deepEqual(ids(paintOrder(regenFour)), ['a', 'c', 'b', 'd']);
  // Moving back up after the rank encoding returns the old order.
  assert.deepEqual(
    ids(paintOrder(moveLayerOrder(movedFour, 'c', 'up'))),
    ['a', 'b', 'c', 'd'],
  );
  // Distinct neighbours a hair away: ranks stay inside the gap.
  const tight = [
    el('below', 19.999), el('eyebrow', 20), el('headline', 20), el('above', 20.001),
  ];
  const movedTight = moveLayerOrder(tight, 'headline', 'down');
  assert.deepEqual(ids(paintOrder(movedTight)),
    ['below', 'headline', 'eyebrow', 'above']);
  // A locked neighbour is never crossed or marked: no change.
  const lockedNeighbour = [el('a', 1), el('locked', 2, { locked: true }), el('c', 3)];
  assert.equal(moveLayerOrder(lockedNeighbour, 'a', 'up'), lockedNeighbour);
  assert.equal(moveLayerOrder(lockedNeighbour, 'c', 'down'), lockedNeighbour);
  // Equal-z rank encoding rewrites the whole group, so a locked
  // group member blocks the move instead of being rewritten.
  const lockedGroup = [
    el('eyebrow', 20), el('headline', 20), el('body', 20, { locked: true }),
  ];
  assert.equal(moveLayerOrder(lockedGroup, 'headline', 'down'), lockedGroup);
});
