import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planVideo, qcVideoStructure, generalComposition } from './sentenceGeneral';
import { styleForScript } from './sentenceStyle';

const MONEY = [
  'A salary is like water poured into a cracked clay pot: it looks full for a moment, then quietly disappears.',
  'Rina earns more than her father ever did, but by the twenty-fifth of every month she is borrowing for groceries.',
  'So where does it all go — into one big luxury, or into a hundred small leaks nobody notices?',
  'The problem is not that she buys expensive things; she almost never does.',
  'Because rent, phone recharges, delivery fees and subscriptions leave automatically, her account empties before she feels she has spent anything.',
  'When she finally listed one month, the surprise was not the rent — it was dozens of small orders adding up to more than her grocery bill.',
  'If those invisible charges keep growing, a single medical bill can push a stable family into debt.',
  'Saving, then, does not begin with earning a fortune; it begins with plugging the leaks you can already see.',
];

test('money script: no repeated composition anywhere in the video', () => {
  assert.deepEqual(qcVideoStructure(MONEY), []);
  const plans = planVideo(MONEY);
  const keys = plans.map((p) => `${p.setting}|${p.layout}|${p.camera}|${p.family}`);
  assert.equal(new Set(keys).size, keys.length, keys.join(' '));
  assert.ok(new Set(plans.map((p) => p.setting)).size >= 6, plans.map((p) => p.setting).join(','));
  assert.ok(new Set(plans.map((p) => p.camera)).size >= 4);
  // Sentence-specific objects lead, not generic coin every time.
  const leads = plans.map((p) => p.details[0]);
  assert.ok(new Set(leads).size >= 6, leads.join(','));
  for (const p of plans) assert.notEqual(p.setting as string, 'stage');
});

test('no arch backdrop in general compositions', () => {
  MONEY.forEach((line, i) => {
    const { composition } = generalComposition(line, i, true, { captions: MONEY, index: i });
    const names = composition.layers.flatMap((l) => l.paths.map((p) => p.name));
    assert.ok(!names.some((n) => /arch backdrop|arch inner/i.test(n)), names.join(','));
  });
});

test('style depends on the script, not a house template', () => {
  const money = styleForScript(MONEY).id;
  const village = styleForScript(['The farmer planted rice in the wet field.', 'Goats grazed beside the hut near the pond.', 'Mother cooked in the courtyard.']).id;
  const history = styleForScript(['Centuries ago a king ruled an empire.', 'Old monuments tell the history of that past.']).id;
  const science = styleForScript(['A satellite watches the planet from orbit.', 'Scientists launched a rocket to the moon.']).id;
  const climate = styleForScript(['The mangrove forest protects the coast from the sea.', 'Monsoon rain floods the river fields.']).id;
  assert.equal(money, 'editorial-modern');
  assert.equal(village, 'folk-earthy');
  assert.equal(history, 'archival-sepia');
  assert.equal(science, 'cosmic-dark');
  assert.equal(climate, 'natural-green');
  assert.equal(new Set([money, village, history, science, climate]).size, 5);
});

test('village subjects map to their own heroes, not lookalikes', () => {
  const village = [
    'The farmer walks to the paddy field at sunrise.',
    'Her goats follow her through the dry field.',
    'She carries water from the river to her home.',
    'In the evening she sells vegetables at the market.',
  ];
  const plans = planVideo(village);
  assert.equal(plans[1].hero, 'goat');
  assert.equal(plans[2].hero, 'water-carrier');
  assert.equal(plans[3].hero, 'market-stall');
  assert.equal(plans[3].variant, 0, 'vegetables named -> vegetable crates');
  const names = village.map((line, i) =>
    generalComposition(line, i, true, { captions: village, index: i })
      .composition.layers.flatMap((l) => l.paths.map((p) => p.name)));
  // Goat: horns, beard, slim body — and no cow udder/bell.
  assert.ok(names[1].some((n) => /Goat curved horn/.test(n)), names[1].join(','));
  assert.ok(names[1].some((n) => /Goat beard/.test(n)));
  assert.ok(names[1].some((n) => /Goat slim body/.test(n)));
  assert.ok(!names[1].some((n) => /Udder|Neck bell/.test(n)));
  // Carrying water: person with a pot by the river — no boat/sail.
  assert.ok(names[2].some((n) => /clay water pot|Water bucket/.test(n)), names[2].join(','));
  assert.ok(names[2].some((n) => /Carrier head/.test(n)));
  assert.ok(!names[2].some((n) => /sail|Boat hull|river-boat/i.test(n)), names[2].join(','));
  // Selling vegetables: stall, awning, vegetable crates — no chart/bag.
  assert.ok(names[3].some((n) => /Market stall awning/.test(n)), names[3].join(','));
  assert.ok(names[3].some((n) => /vegetable crate/.test(n)));
  assert.ok(!names[3].some((n) => /Chart|grocery-bag/i.test(n)), names[3].join(','));
  // The farmer is correctly sized against the paddy field (owner
  // 2026-12-23: not huge over the field) — readable, feet on the bund.
  const farmer = generalComposition(village[0], 0, true, { captions: village, index: 0 })
    .composition.layers.flatMap((l) => l.paths).filter((p) => /^Farmer/.test(p.name));
  assert.ok(farmer.length > 10, 'farmer drawn inside the paddy scene');
  const ys = farmer.flatMap((p) => p.nodes.map((n) => n.y));
  const frac = (Math.max(...ys) - Math.min(...ys)) / 562;
  assert.ok(frac > 0.22 && frac < 0.52, `farmer height fraction ${frac}`);
});

test('chart and boat need numbers/growth or a vessel named', () => {
  assert.equal(planVideo(['Sales rose twenty percent in the market this year.'])[0].hero, 'chart-growth');
  assert.equal(planVideo(['The stock market grew this year.'])[0].hero, 'chart-growth');
  assert.equal(planVideo(['A small boat sails across the river.'])[0].hero, 'ship-boat');
  assert.equal(planVideo(['He fetches a bucket of water from the well.'])[0].hero, 'water-carrier');
  assert.equal(planVideo(['The cow gives milk in the morning.'])[0].hero, 'cow-goat');
  assert.equal(planVideo(['The cow gives milk in the morning.'])[0].variant, 0);
});

test('named subject beats time/emotion modifiers (muted test)', () => {
  assert.equal(planVideo(['The farmer walks to the green paddy field at sunrise.'])[0].hero, 'paddy-field');
  assert.equal(planVideo(['Children sail paper boats beside the bamboo hut.'])[0].hero, 'paper-boats');
  assert.equal(planVideo(['The well is dry and everyone worries about water.'])[0].hero, 'village-well');
  assert.equal(planVideo(['Together they dig a canal and hope returns.'])[0].hero, 'canal-field');
});
