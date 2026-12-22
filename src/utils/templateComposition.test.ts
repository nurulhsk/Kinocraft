import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RELAXATION_ITERATIONS,
  TEMPLATE_PERFORMANCE_CAPS,
  applyDensityBudget,
  assignPaletteHarmony,
  composeTemplateScene,
  densityBudgetForSegment,
  hslToHex,
  layerTemplateParts,
  parallaxFactorForDepth,
  placeTemplateParts,
  planSettingContinuity,
  ruleOfThirdsPoints,
  totalOverlapArea,
  type TemplatePartInput,
} from './templateComposition';

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

test('relaxation reduces overlap of coincident parts to (near) zero, inside the frame', () => {
  const parts: TemplatePartInput[] = ['a', 'b', 'c', 'd'].map(id => ({
    id, role: 'support', width: 0.2, height: 0.2, anchor: { x: 0.5, y: 0.5 },
  }));
  const result = placeTemplateParts(parts);
  assert.ok(result.overlapAreaBefore > 0.1, `before=${result.overlapAreaBefore}`);
  assert.ok(result.overlapAreaAfter < result.overlapAreaBefore / 20,
    `after=${result.overlapAreaAfter}`);
  assert.equal(result.overlapAreaAfter, totalOverlapArea(result.parts));
  assert.ok(result.iterationsUsed > 0 && result.iterationsUsed <= MAX_RELAXATION_ITERATIONS);
  for (const p of result.parts) {
    assert.ok(p.left >= 0 && p.top >= 0 && p.left + p.width <= 1 && p.top + p.height <= 1, p.id);
  }
  // Deterministic: identical input, identical placement.
  assert.deepEqual(placeTemplateParts(parts), result);
});

test('pinned and important parts move least; depth-separated layers may overlap', () => {
  const result = placeTemplateParts([
    { id: 'pinned', role: 'prop', width: 0.25, height: 0.25, anchor: { x: 0.5, y: 0.5 }, pinned: true },
    { id: 'loose', role: 'prop', width: 0.25, height: 0.25, anchor: { x: 0.55, y: 0.5 }, importance: 0 },
    { id: 'ground', role: 'setting', width: 0.9, height: 0.4 },
    { id: 'hero', role: 'hero', width: 0.2, height: 0.45 },
  ]);
  const byId = new Map(result.parts.map(p => [p.id, p]));
  assert.equal(byId.get('pinned')!.x, 0.5);
  assert.equal(byId.get('pinned')!.y, 0.5);
  assert.ok(byId.get('loose')!.x > 0.7, 'loose part pushed clear of the pinned one');
  // Hero standing on the setting is layering, not a collision.
  assert.equal(result.overlapAreaAfter, 0);
  assert.ok(byId.get('hero')!.layer > byId.get('ground')!.layer);
});

test('hero claims a rule-of-thirds crossing; grid cells are valid', () => {
  const result = placeTemplateParts([
    { id: 'hero', role: 'hero', width: 0.18, height: 0.4 },
    { id: 'tree', role: 'setting', width: 0.3, height: 0.5, depth: 0.2 },
    { id: 'stone', role: 'prop', width: 0.12, height: 0.1 },
  ], { gridColumns: 4, gridRows: 3 });
  const hero = result.parts.find(p => p.id === 'hero')!;
  assert.ok(hero.thirdsDistance < 0.02, `hero thirdsDistance=${hero.thirdsDistance}`);
  assert.ok(ruleOfThirdsPoints().some(t => Math.abs(t.x - hero.x) < 0.02));
  for (const p of result.parts) {
    assert.ok(p.gridCell.col >= 0 && p.gridCell.col < 4);
    assert.ok(p.gridCell.row >= 0 && p.gridCell.row < 3);
  }
});

test('layer ordering is back-to-front with monotonic parallax', () => {
  const shuffled: TemplatePartInput[] = [
    { id: 'fg', role: 'foreground', width: 0.9, height: 0.2 },
    { id: 'hero', role: 'hero', width: 0.2, height: 0.4 },
    { id: 'sky', role: 'background', width: 1, height: 1 },
    { id: 'village', role: 'setting', width: 0.9, height: 0.4 },
    { id: 'friend', role: 'support', width: 0.18, height: 0.38 },
  ];
  const layered = layerTemplateParts(shuffled);
  assert.deepEqual(layered.map(p => p.id), ['sky', 'village', 'friend', 'hero', 'fg']);
  assert.deepEqual(layered.map(p => p.layer), [0, 1, 2, 3, 4]);
  for (let i = 1; i < layered.length; i++)
    assert.ok(layered[i].parallaxFactor > layered[i - 1].parallaxFactor);
  assert.ok(parallaxFactorForDepth(0) < 0.2);
  assert.equal(parallaxFactorForDepth(1), 1);
  // Layout output follows the same back-to-front order.
  assert.deepEqual(
    placeTemplateParts(shuffled).parts.map(p => p.id),
    ['sky', 'village', 'friend', 'hero', 'fg']);
});

test('complementary harmony puts the hero opposite the base hue; analogous stays near it', () => {
  const cast: TemplatePartInput[] = [
    { id: 'sky', role: 'background', width: 1, height: 1 },
    { id: 'field', role: 'setting', width: 0.9, height: 0.4 },
    { id: 'hero', role: 'hero', width: 0.2, height: 0.4 },
    { id: 'bird', role: 'accent', width: 0.08, height: 0.08 },
  ];
  const complementary = assignPaletteHarmony(cast, { baseHue: 210, scheme: 'complementary' });
  const hero = complementary.find(c => c.id === 'hero')!;
  assert.equal(hero.paletteRole, 'focal');
  assert.equal(hueDistance(hero.hue, 210), 180);
  for (const c of complementary.filter(c => c.paletteRole === 'ground'))
    assert.ok(hueDistance(c.hue, 210) <= 15, `${c.id} hue ${c.hue}`);

  const analogous = assignPaletteHarmony(cast, { baseHue: 350, scheme: 'analogous' });
  for (const c of analogous) {
    assert.ok(hueDistance(c.hue, 350) <= 45, `${c.id} hue ${c.hue} (wrap-safe)`);
    assert.match(c.hex, /^#[0-9a-f]{6}$/);
  }
  assert.deepEqual(assignPaletteHarmony(cast, { baseHue: 350, scheme: 'analogous' }), analogous);
  assert.equal(hslToHex(0, 1, 0.5), '#ff0000');
  assert.equal(hslToHex(360, 1, 0.5), '#ff0000');
});

test('palette value steps: far parts paler and quieter than near parts', () => {
  const [far, mid, near] = assignPaletteHarmony([
    { id: 'far', role: 'setting', depth: 0.1 },
    { id: 'mid', role: 'support', depth: 0.5 },
    { id: 'near', role: 'foreground', depth: 0.95 },
  ], { baseHue: 120, scheme: 'analogous' });
  assert.ok(far.lightness > mid.lightness && mid.lightness > near.lightness);
  assert.ok(far.saturation < mid.saturation && mid.saturation < near.saturation);
  assert.ok(far.valueStep > mid.valueStep && mid.valueStep > near.valueStep);
});

test('density budget grows with duration and energy but never past the tier cap', () => {
  const short = densityBudgetForSegment({ durationSec: 2, energy: 0.1, performanceTier: 'low' });
  const long = densityBudgetForSegment({ durationSec: 10, energy: 0.9, performanceTier: 'low' });
  assert.ok(long.maxParts > short.maxParts);
  assert.ok(long.maxAnimatedParts >= short.maxAnimatedParts);

  // Even an extreme segment cannot break the low-end ceiling.
  const extreme = densityBudgetForSegment({ durationSec: 120, energy: 1, performanceTier: 'low', requestedParts: 60 });
  assert.equal(extreme.maxParts, TEMPLATE_PERFORMANCE_CAPS.low.maxParts);
  assert.ok(extreme.maxComplexity <= TEMPLATE_PERFORMANCE_CAPS.low.maxComplexity);
  assert.ok(extreme.maxAnimatedParts <= TEMPLATE_PERFORMANCE_CAPS.low.maxAnimatedParts);
  assert.equal(extreme.overRequested, true);
  assert.equal(extreme.recommendedParts, extreme.maxParts);

  // Monotonic in each input on its own.
  let prev = 0;
  for (const durationSec of [1, 3, 5, 8, 12, 30]) {
    const b = densityBudgetForSegment({ durationSec, energy: 0.5 });
    assert.ok(b.maxParts >= prev);
    prev = b.maxParts;
  }
  assert.throws(() => densityBudgetForSegment({ durationSec: 0, energy: 0.5 }), /duration/);
});

test('applying a density budget keeps the hero, drops low value, respects both caps', () => {
  const budget = densityBudgetForSegment({ durationSec: 3, energy: 0.2, performanceTier: 'low' });
  const cast: TemplatePartInput[] = [
    { id: 'sky', role: 'background', width: 1, height: 1 },
    { id: 'hero', role: 'hero', width: 0.2, height: 0.4 },
    ...Array.from({ length: 12 }, (_, i): TemplatePartInput => ({
      id: `prop-${i}`, role: 'accent', width: 0.08, height: 0.08, importance: i / 20,
    })),
  ];
  const { kept, droppedIds, totalComplexity, withinBudget } = applyDensityBudget(cast, budget);
  assert.ok(kept.some(p => p.id === 'hero') && kept.some(p => p.id === 'sky'));
  assert.ok(kept.length <= budget.maxParts);
  assert.ok(totalComplexity <= budget.maxComplexity);
  assert.equal(withinBudget, true);
  assert.equal(kept.length + droppedIds.length, cast.length);
  // The least important accents are the ones dropped.
  assert.ok(droppedIds.includes('prop-0'));
});

test('continuity: same setting persists, new setting crossfades, hard cut cuts', () => {
  const transitions = planSettingContinuity([
    {
      id: 's1', settingKey: 'village',
      parts: [
        { id: 'sky', role: 'background' }, { id: 'houses', role: 'setting' },
        { id: 'hero', role: 'hero' }, { id: 'goat', role: 'support' },
      ],
    },
    {
      id: 's2', settingKey: 'village',
      parts: [
        { id: 'sky', role: 'background' }, { id: 'houses', role: 'setting' },
        { id: 'hero', role: 'hero' }, { id: 'well', role: 'setting' },
      ],
    },
    {
      id: 's3', settingKey: 'river',
      parts: [
        { id: 'riverbank', role: 'setting' }, { id: 'hero', role: 'hero' },
        { id: 'boat', role: 'prop' },
      ],
    },
    {
      id: 's4', settingKey: 'market', hardCutBefore: true,
      parts: [{ id: 'stalls', role: 'setting' }, { id: 'hero', role: 'hero' }],
    },
  ]);
  assert.equal(transitions.length, 3);

  const [same, changed, cut] = transitions;
  assert.equal(same.kind, 'persist');
  assert.deepEqual(same.persistPartIds, ['sky', 'houses', 'hero']);
  assert.deepEqual(same.crossfadeInPartIds, ['well']);
  assert.deepEqual(same.exitPartIds, ['goat']);
  assert.ok(same.crossfadeDurationSec > 0 && same.crossfadeDurationSec < changed.crossfadeDurationSec);
  assert.ok(same.continuityScore > changed.continuityScore);

  assert.equal(changed.kind, 'crossfade');
  assert.deepEqual(changed.persistPartIds, ['hero']);
  assert.ok(changed.crossfadeOutPartIds.includes('houses'));
  assert.ok(changed.crossfadeInPartIds.includes('riverbank'));
  assert.deepEqual(changed.enterPartIds, ['boat']);

  assert.equal(cut.kind, 'cut');
  assert.equal(cut.crossfadeDurationSec, 0);
  assert.deepEqual(cut.persistPartIds, ['hero']);

  // Identical staging: full continuity, no fade needed.
  const [identical] = planSettingContinuity([
    { id: 'a', settingKey: 'village', parts: [{ id: 'hero', role: 'hero' }] },
    { id: 'b', settingKey: 'village', parts: [{ id: 'hero', role: 'hero' }] },
  ]);
  assert.equal(identical.continuityScore, 1);
  assert.equal(identical.crossfadeDurationSec, 0);
});

test('composeTemplateScene integrates budget, layout, layers and palette within caps', () => {
  const cast: TemplatePartInput[] = [
    { id: 'sky', role: 'background', width: 1, height: 1, settingKey: 'village' },
    { id: 'houses', role: 'setting', width: 0.85, height: 0.35, settingKey: 'village' },
    { id: 'hero', role: 'hero', width: 0.18, height: 0.42 },
    { id: 'friend', role: 'support', width: 0.16, height: 0.38 },
    ...Array.from({ length: 10 }, (_, i): TemplatePartInput => ({
      id: `detail-${i}`, role: 'accent', width: 0.07, height: 0.07, importance: 0.1,
    })),
  ];
  const scene = composeTemplateScene({
    parts: cast, durationSec: 4, energy: 0.4,
    performanceTier: 'low', baseHue: 200, scheme: 'complementary',
  });
  assert.ok(scene.parts.length <= TEMPLATE_PERFORMANCE_CAPS.low.maxParts);
  assert.equal(scene.parts.length + scene.droppedIds.length, cast.length);
  assert.ok(scene.parts.some(p => p.id === 'hero'));
  assert.ok(scene.overlapAreaAfter <= scene.overlapAreaBefore);
  for (let i = 1; i < scene.parts.length; i++) {
    assert.ok(scene.parts[i].layer > scene.parts[i - 1].layer);
    assert.ok(scene.parts[i].depth >= scene.parts[i - 1].depth);
  }
  const hero = scene.parts.find(p => p.id === 'hero')!;
  assert.equal(hueDistance(hero.colour.hue, 200), 180);
  assert.match(hero.colour.hex, /^#[0-9a-f]{6}$/);
  assert.deepEqual(composeTemplateScene({
    parts: cast, durationSec: 4, energy: 0.4,
    performanceTier: 'low', baseHue: 200, scheme: 'complementary',
  }), scene);
});

test('invalid input fails loudly instead of composing nonsense', () => {
  assert.throws(() => placeTemplateParts([
    { id: 'x', width: 0.2, height: 0.2 },
    { id: 'x', width: 0.2, height: 0.2 },
  ]), /Duplicate/);
  assert.throws(() => placeTemplateParts([{ id: 'x', width: 0, height: 0.2 }]), /positive/);
  assert.throws(() => assignPaletteHarmony([], { baseHue: Number.NaN }), /base hue/);
});
