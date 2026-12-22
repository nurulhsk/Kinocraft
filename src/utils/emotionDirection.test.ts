import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFineEmotion, emotionCause } from './emotionDirection';

const SCRIPTS: Record<string, string[]> = {
  sea: [
    'What protects a coastal village when the sea rises in a storm — a concrete wall, or a forest standing in the water?',
    'Because their tangled roots slow the waves, the homes behind the mangroves stay safe.',
    'She was hopeful, but deeply afraid when the dark water reached her door.',
    'Cut the mangroves for profit, and the next cyclone will enter bedrooms and grain stores.',
    'Satellite images revealed the pattern across the whole coast: villages behind mangroves flooded less.',
    'At last the quiet sea returned the light, and she laughed with relief.',
  ],
  money: [
    'A salary is like water poured into a cracked clay pot: it looks full, then quietly disappears.',
    'Rina earns more than her father ever did, but by the twenty-fifth she is borrowing for groceries.',
    'Because rent, fees and subscriptions leave automatically, her account empties before she feels it.',
    'When she listed one month, she found dozens of small orders adding up to 4,800 rupees.',
    'Oh wonderful, another bill, another fee, another charge!',
    'Saving does not begin with a fortune; it begins with plugging the leaks she can see.',
  ],
  clean: [
    'The old village pond was green and still, but its water was no longer clean.',
    'Because every family helped clean the pond before the rains, no one family owned the water.',
    'They lifted out broken pots, plastic and dark mud, bucket after bucket.',
    'When the clean water returned, children laughed at the steps again.',
  ],
  emotional: [
    'She kept his letter because his voice still lived in every line.',
    'She was happy and heartbroken at once, smiling through tears when she read it.',
    'Never, never again would she hear him laugh in that kitchen!',
    'After the grief softened, a quiet hope grew, like a seed in clean earth.',
  ],
  irony: [
    'Oh great, another leak in the roof, just perfect.',
    'The bank called it a small fee, only 499 rupees, again and again.',
    'Wonderful — the empty pot, the empty account, and the rent still due.',
  ],
  history: [
    'A hundred years ago this harbour was the richest port in the kingdom.',
    'Beneath the mud, workers found broken clay lamps and coins nobody alive remembered.',
    'The king built a vast wall, but the river quietly changed its course.',
    'After the empire fell, the harbour emptied and the lamps went dark.',
    'Today the ruins hold both pride and sorrow: a great city, and a lost one.',
  ],
};

test('bounds, shape and determinism on every script', () => {
  for (const [name, script] of Object.entries(SCRIPTS)) {
    const out = analyzeFineEmotion(script);
    assert.equal(out.length, script.length, name);
    assert.deepEqual(out, analyzeFineEmotion(script), `${name} deterministic`);
    out.forEach((e, i) => {
      assert.equal(e.index, i);
      assert.ok(e.intensity >= 0 && e.intensity <= 1, `${name}[${i}] intensity`);
      assert.ok(e.valence >= -1 && e.valence <= 1, `${name}[${i}] valence`);
      assert.ok(e.arousal >= 0 && e.arousal <= 1, `${name}[${i}] arousal`);
      assert.ok(e.colourHint.length > 3 && e.motionHint.length > 3);
      assert.ok(e.reasons.length > 0, `${name}[${i}] explains itself`);
      if (!e.mixed) assert.ok(e.secondary === null ||
        !e.reasons.some((r) => r.startsWith('mixed emotion')));
    });
  }
  assert.deepEqual(analyzeFineEmotion([]), []);
  assert.equal(analyzeFineEmotion([''])[0].primary, 'neutral');
  assert.equal(analyzeFineEmotion(['The report lists three items.'])[0].primary, 'neutral');
});

test('mixed emotions: anxious hope, bittersweet, pride with sorrow', () => {
  const sea = analyzeFineEmotion(SCRIPTS.sea);
  assert.equal(sea[2].primary, 'fear');
  assert.equal(sea[2].secondary, 'hope');
  assert.equal(sea[2].mixed, true);
  assert.ok(sea[2].reasons.some((r) => r.includes('anxious hope')), sea[2].reasons.join());
  assert.ok(sea[2].colourHint.includes('split palette'));

  const emotional = analyzeFineEmotion(SCRIPTS.emotional);
  assert.equal(emotional[1].mixed, true);
  assert.deepEqual([emotional[1].primary, emotional[1].secondary].sort(), ['joy', 'sorrow']);
  assert.ok(emotional[1].reasons.some((r) => r.includes('bittersweet')));
  // Bittersweet averages near zero in valence but is not mild.
  assert.ok(emotional[1].intensity >= 0.48, `intensity ${emotional[1].intensity}`);

  const history = analyzeFineEmotion(SCRIPTS.history);
  assert.equal(history[4].mixed, true);
  assert.ok([history[4].primary, history[4].secondary].includes('sorrow'));

  // Two pleasant feelings are a secondary, not a conflict.
  const calmLove = analyzeFineEmotion(['She felt calm and loved, safe at home.'])[0];
  assert.equal(calmLove.mixed, false);
});

test('cause is lifted from because/when/after clauses, lists intact', () => {
  assert.equal(
    emotionCause('Because rent, fees and subscriptions leave automatically, her account empties.'),
    'rent, fees and subscriptions leave automatically');
  assert.equal(
    emotionCause('She was afraid because the sea rose in the night.'),
    'the sea rose in the night');
  assert.equal(
    emotionCause('After the empire fell, the harbour emptied.'),
    'the empire fell');
  assert.equal(emotionCause('She was happy.'), null);
  // A timetable is not an emotional cause.
  assert.equal(analyzeFineEmotion(['After lunch, they walked to the market.'])[0].cause, null);

  const sea = analyzeFineEmotion(SCRIPTS.sea);
  assert.equal(sea[1].cause, 'their tangled roots slow the waves');
  assert.equal(sea[2].cause, 'the dark water reached her door');
  const clean = analyzeFineEmotion(SCRIPTS.clean);
  assert.equal(clean[3].cause, 'the clean water returned');
  const emotional = analyzeFineEmotion(SCRIPTS.emotional);
  assert.ok(emotional[0].cause?.includes('his voice'));
});

test('intensity curve: intensifiers, diminishers, punctuation, caps, repetition', () => {
  const one = (t: string) => analyzeFineEmotion([t])[0];
  assert.ok(one('She was very happy.').intensity > one('She was happy.').intensity);
  assert.ok(one('She was slightly happy.').intensity < one('She was happy.').intensity);
  assert.ok(one('She was happy!').intensity > one('She was happy.').intensity);
  assert.ok(one('SHE WAS HAPPY!!').intensity > one('She was happy!').intensity);
  assert.ok(one('Happy, happy, happy — she laughed and laughed!')
    .intensity > one('She was happy.').intensity);
  assert.ok(one('She was deeply afraid.').intensity > one('She was afraid.').intensity);
  assert.ok(one('She was happy.').reasons.length > 0);
  assert.ok(one('SHE WAS HAPPY!!').reasons.some((r) => r.includes('caps')));
});

test('irony: bright surface over a hard feeling, plain joy untouched', () => {
  const irony = analyzeFineEmotion(SCRIPTS.irony);
  assert.equal(irony[0].mixed, true);
  assert.equal(irony[0].secondary, 'joy');
  assert.ok(irony[0].valence < 0, `valence ${irony[0].valence}`);
  assert.ok(irony[0].reasons.some((r) => r.includes('irony')));
  assert.equal(irony[2].mixed, true);
  assert.ok(irony[2].valence < 0);

  const money = analyzeFineEmotion(SCRIPTS.money);
  assert.equal(money[4].primary, 'tension');
  assert.equal(money[4].secondary, 'joy');

  const plain = analyzeFineEmotion(['Oh, what a wonderful morning, she laughed.'])[0];
  assert.ok(plain.valence > 0 && plain.primary !== 'tension');
});

test('plain states the lexicon misses: dirty water, warning, superlative', () => {
  const clean = analyzeFineEmotion(SCRIPTS.clean);
  assert.equal(clean[0].primary, 'disgust');
  assert.ok(clean[0].valence < 0);
  assert.equal(clean[3].primary, 'joy');
  assert.ok(clean[3].valence > clean[0].valence, 'clean arc rises');

  const sea = analyzeFineEmotion(SCRIPTS.sea);
  assert.equal(sea[3].primary, 'tension', 'cyclone warning is tension');
  assert.ok(sea[3].intensity >= 0.5);

  const history = analyzeFineEmotion(SCRIPTS.history);
  assert.equal(history[0].primary, 'awe');
  assert.ok(history[0].valence > 0);
});

test('colour and motion follow intensity and valence', () => {
  const one = (t: string) => analyzeFineEmotion([t])[0];
  assert.ok(one('She was ecstatic, laughing in golden light!')
    .colourHint.includes('saturated'));
  assert.ok(one('The report lists three items.').colourHint.includes('pale'));
  assert.ok(one('She grieved alone in the empty house.')
    .colourHint.includes('blue-grey'));
  assert.ok(one('The report lists three items.').motionHint.includes('near-still'));
  assert.ok(one('Hope rose in her heart like the dawn.').motionHint.includes('rising'));
});

test('camera restraint: locked by default, moves are earned', () => {
  for (const [name, script] of Object.entries(SCRIPTS)) {
    const out = analyzeFineEmotion(script);
    const locked = out.filter((e) => e.cameraHint === 'locked').length;
    assert.ok(locked >= Math.ceil(out.length / 2),
      `${name}: ${locked}/${out.length} locked — restraint`);
    for (const e of out) {
      if (e.cameraHint === 'zoom-in') {
        assert.ok(e.intensity >= 0.62, `${name}[${e.index}] zoom-in intensity ${e.intensity}`);
      }
    }
  }
  const one = (t: string) => analyzeFineEmotion([t])[0];
  assert.equal(one('She was happy.').cameraHint, 'locked');
  assert.equal(one('The village had a pond and a market.').cameraHint, 'locked');
  assert.equal(one('SHE WAS TERRIFIED, SCREAMING IN THE DARKNESS!!').cameraHint, 'zoom-in');
  // Warm closing lines widen instead of pushing in.
  const sea = analyzeFineEmotion(SCRIPTS.sea);
  assert.equal(sea[sea.length - 1].cameraHint, 'zoom-out');
  const money = analyzeFineEmotion(SCRIPTS.money);
  assert.equal(money[money.length - 1].cameraHint, 'zoom-out');
});
