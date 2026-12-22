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
