import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeIntention } from './sentenceIntention';
import { planGeneral } from './sentenceGeneral';
import { sentenceIllustrationElements } from './sentenceIllustration';

const SCRIPTS: Record<string, string[]> = {
  money: [
    'A salary is like water poured into a cracked clay pot: it looks full for a moment, then quietly disappears.',
    'Rina earns more than her father ever did, but by the twenty-fifth of every month she is borrowing for groceries.',
    'So where does it all go — into one big luxury, or into a hundred small leaks nobody notices?',
    'The problem is not that she buys expensive things; she almost never does.',
    'Because rent, phone recharges, delivery fees and subscriptions leave automatically, her account empties before she feels she has spent anything.',
    'When she finally listed one month, the surprise was not the rent — it was dozens of small orders adding up to more than her grocery bill.',
    'If those invisible charges keep growing, a single medical bill can push a stable family into debt.',
    'Saving, then, does not begin with earning a fortune; it begins with plugging the leaks you can already see.',
  ],
  climate: [
    'What protects a coastal village when the sea rises in a storm — a concrete wall, or a forest standing in the water?',
    'Mangroves are not empty wasteland waiting to be cleared for ponds or plots.',
    'Because their tangled roots slow the waves, the water that reaches the homes behind them carries far less force.',
    'Each mangrove belt is a sponge and a shield at once, soaking up floodwater while breaking the storm\u2019s first punch.',
    'A concrete embankment looks stronger on the day it is built, but once it cracks, the sea finds the gap in a single night.',
    'Cut the mangroves for short-term profit, and the next cyclone will not stop at the shore — it will enter bedrooms and grain stores.',
    'Satellite images after recent cyclones revealed the pattern clearly: villages behind thick mangroves flooded less than richer villages behind bare embankments.',
    'Protecting mangroves is therefore not charity for nature; it is the cheapest insurance a coastal family can own.',
  ],
  technology: [
    'Your phone does not show you the world as it is; it shows you the slice most likely to keep you watching.',
    'The recommendation feed is a shopkeeper who never sleeps, quietly rearranging the shelves around your weakest moments.',
    'Stay up late angry or lonely, and by morning the feed will have learned exactly which outrage or promise holds you longest.',
    'If every video feels made just for you, who is really choosing — you, or the system predicting you?',
    'The hidden twist is that the system does not need to understand you; it only needs to predict your next tap better than you can.',
    'The same tool can teach a farmer crop prices in minutes, but it can also trap a student in three hours of clips she never meant to watch.',
    'Because watch time is rewarded, creators learn to make beginnings louder, angrier and harder to leave, even when the facts are thin.',
    'Using technology well therefore means choosing deliberately before the feed chooses for you.',
  ],
  village: [
    'Today the old village pond looks like a quiet patch of green water, but a hundred years ago it was the busiest place in the village.',
    'Beneath its mud, workers recently found broken clay lamps, coins and the steps of a bathing ghat nobody alive remembered.',
    'In a dry land, that pond was the village\u2019s bank, storing the monsoon the way a granary stores grain.',
    'Because every family helped dig and clean it before the rains, no single landlord could claim the water as his own.',
    'It was never just a place to fetch water; marriages were discussed, disputes settled and news exchanged on its steps.',
    'So when the tubewells arrived and the pond was left to silt up, did the village gain convenience — or lose its meeting place?',
    'If the last old ponds are filled for plots, a village may keep its houses and still lose the memory of how it survived together.',
    'Restoring a pond, then, is not nostalgia; it is rebuilding the water, trust and shared work a village once organised around it.',
  ],
};
const EXPECTED: Record<string, string[]> = {
  money: ['metaphor','contrast','question','negation','cause','reveal','warning','conclusion'],
  climate: ['question','negation','cause','metaphor','contrast','warning','reveal','conclusion'],
  technology: ['negation','metaphor','warning','question','reveal','contrast','cause','conclusion'],
  village: ['contrast','reveal','metaphor','cause','negation','question','warning','conclusion'],
};

for (const [name, script] of Object.entries(SCRIPTS)) {
  test(`intention matches script: ${name}`, () => {
    script.forEach((s, i) => {
      const a = analyzeIntention(s, { captions: script, index: i });
      assert.equal(a.intention, EXPECTED[name][i], `${name} #${i + 1}: ${s}`);
      const plan = planGeneral(s, i, { captions: script, index: i });
      assert.ok(plan.hero, `${name} #${i + 1} hero should not be abstract, got ${plan.family}`);
    });
  });
}

test('negated and discarded sides never become hero', () => {
  assert.notEqual(planGeneral('Not the king, but the farmers saved the land.', 0).hero, 'crown');
  assert.notEqual(planGeneral('No money left in the house.', 0).intention.intention, 'statement');
  assert.equal(analyzeIntention('That is why they left the village.').intention, 'cause');
});

test('clean-where regression scenes preserved', () => {
  const clean = ['Clean energy.', 'Clean technology.', 'But I have a question.', 'Clean where?'];
  const fams = clean.map((s, i) =>
    sentenceIllustrationElements(s, i, 't', 0, '16:9', { captions: clean, index: i }).family);
  assert.deepEqual(fams, ['clean-energy', 'clean-technology', 'question', 'clean-where']);
});

test('intention overlay layers present', () => {
  const s = 'The city grew richer, but the village grew poorer.';
  const { elements, intention } = sentenceIllustrationElements(s, 0, 't', 0, '16:9');
  assert.equal(intention, 'contrast');
  // Contrast is staged by the two sides themselves; no divider/arrow
  // diagram mark is drawn between them (owner 2026-12-23).
  const names = elements.flatMap(e => e.vectorGraphic?.paths.map(p => p.name) ?? []).join(' ');
  assert.doesNotMatch(names, /divider|arrow|scale bar/i);
  assert.ok(elements.length >= 3, 'layered contrast scene');
});
