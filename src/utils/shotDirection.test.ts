import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directShots } from './shotDirection';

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
const SHOTS = new Set([
  'wide-establishing', 'medium', 'close-up-emotion', 'detail-insert',
  'two-shot-contrast', 'over-shoulder', 'top-down-scale',
]);

test('shape, reasons and determinism on every script', () => {
  for (const [name, script] of Object.entries(SCRIPTS)) {
    const out = directShots(script);
    assert.equal(out.length, script.length, name);
    assert.deepEqual(out, directShots(script), `${name} deterministic`);
    out.forEach((d, i) => {
      assert.equal(d.index, i);
      assert.ok(SHOTS.has(d.shot), `${name}[${i}] ${d.shot}`);
      assert.ok(d.reason.length > 8, `${name}[${i}] reason`);
      assert.equal(typeof d.continuity.keepFromPrevious, 'boolean');
      if (i === 0) assert.equal(d.continuity.keepFromPrevious, false);
      if (d.motif) {
        assert.ok(d.motif.occurrence >= 2, 'motif only on recurrence');
        assert.ok(d.motif.variation.includes(d.motif.name));
      }
    });
  }
  assert.deepEqual(directShots([]), []);
  assert.equal(directShots([''])[0].shot, 'medium');
});

test('shot reasoning: wide, top-down, two-shot, detail, close-up', () => {
  const sea = directShots(SCRIPTS.sea);
  assert.equal(sea[0].shot, 'wide-establishing', 'opening place');
  assert.equal(sea[2].shot, 'close-up-emotion', 'hope+fear inside one person');
  assert.equal(sea[4].shot, 'top-down-scale', 'satellite pattern across coast');

  const money = directShots(SCRIPTS.money);
  assert.equal(money[0].shot, 'detail-insert', 'cracked pot carries the metaphor');
  assert.equal(money[1].shot, 'two-shot-contrast', 'Rina against her father');
  assert.equal(money[3].shot, 'detail-insert', '4,800 rupees must be legible');

  const history = directShots(SCRIPTS.history);
  assert.equal(history[0].shot, 'wide-establishing', 'history opens wide');
  assert.equal(history[1].shot, 'detail-insert', 'revealed lamps in insert');
  assert.equal(history[2].shot, 'two-shot-contrast', 'king against river');

  const emotional = directShots(SCRIPTS.emotional);
  assert.equal(emotional[1].shot, 'close-up-emotion', 'bittersweet face');
  assert.ok(['over-shoulder', 'close-up-emotion'].includes(emotional[0].shot),
    'letter line looks with her');

  const irony = directShots(SCRIPTS.irony);
  assert.equal(irony[1].shot, 'detail-insert', 'the 499-rupee fee, concrete');

  const clean = directShots(SCRIPTS.clean);
  assert.equal(clean[0].shot, 'wide-establishing');
  assert.equal(clean[2].shot, 'medium', 'hands-on cleaning watched, not closed on');
  assert.equal(clean[3].shot, 'close-up-emotion', 'children laughing');
});

test('hints steer the shot when PulseCut already knows', () => {
  const line = ['She stood at the door and said nothing.'];
  assert.equal(directShots(line)[0].shot, 'medium');
  assert.equal(
    directShots(line, [{ emotion: 'sorrow', intensity: 0.9 }])[0].shot,
    'close-up-emotion');
  assert.equal(
    directShots(['The two villages shared one river.'],
      [{ intention: 'contrast' }])[0].shot,
    'two-shot-contrast');
  // Out-of-range hint intensity is clamped, not trusted blindly.
  assert.ok(SHOTS.has(directShots(line, [{ intensity: 42 }])[0].shot));
});

test('continuity: character, place and prop tracked across scenes', () => {
  const money = directShots(SCRIPTS.money);
  assert.equal(money[1].continuity.character, 'Rina');
  assert.equal(money[2].continuity.character, 'Rina', 'pronoun resolves to Rina');
  assert.equal(money[2].continuity.keepFromPrevious, true);
  assert.equal(money[3].continuity.character, 'Rina');

  const clean = directShots(SCRIPTS.clean);
  assert.equal(clean[1].continuity.place, 'pond');
  assert.equal(clean[1].continuity.keepFromPrevious, true,
    'village narrowing to its pond is the same world');
  assert.equal(clean[2].continuity.keepFromPrevious, true);
  assert.equal(clean[3].continuity.place, 'pond');

  const emotional = directShots(SCRIPTS.emotional);
  assert.equal(emotional[0].continuity.prop, 'letter');
  assert.equal(emotional[1].continuity.prop, 'letter', 'prop carried through "it"');
  assert.equal(emotional[1].continuity.keepFromPrevious, true);
  assert.notEqual(emotional[2].continuity.character, 'Never',
    'a shouted adverb is not a person');

  const history = directShots(SCRIPTS.history);
  assert.equal(history[0].continuity.place, 'harbour');
  assert.equal(history[1].continuity.place, 'harbour');
  assert.equal(history[1].continuity.keepFromPrevious, true);
  assert.equal(history[2].continuity.character, 'king');
});

test('motif recurrence returns with variation', () => {
  const clean = directShots(SCRIPTS.clean);
  const water = clean.filter((d) => d.motif?.name === 'water');
  assert.ok(water.length >= 1, 'water motif recurs');
  assert.ok(water.some((d) => d.motif!.variation.includes('clean')),
    water.map((d) => d.motif!.variation).join(' | '));

  const sea = directShots(SCRIPTS.sea);
  assert.ok(sea.some((d) => d.motif?.name === 'mangrove' && d.motif.occurrence >= 2));
  assert.ok(sea.some((d) => d.motif?.name === 'sea' &&
    d.motif.variation.includes('quiet')));

  const history = directShots(SCRIPTS.history);
  const lamp = history.find((d) => d.motif?.name === 'lamp');
  assert.ok(lamp, 'lamp motif');
  assert.ok(lamp!.motif!.variation.includes('dark'), lamp!.motif!.variation);
  assert.ok(lamp!.motif!.variation.includes('broken'), 'changed from first state');

  // A noun that appears once is not a motif.
  const single = directShots(['A candle burned in the window.', 'Rain fell all night.']);
  assert.ok(single.every((d) => d.motif === null));
});

test('never the same shot three times running, unless travelling a world', () => {
  for (const [name, script] of Object.entries(SCRIPTS)) {
    const shots = directShots(script).map((d) => d.shot);
    for (let i = 2; i < shots.length; i++) {
      assert.ok(!(shots[i] === shots[i - 1] && shots[i] === shots[i - 2]),
        `${name}: ${shots.join(',')}`);
    }
  }
  // A script that begs for the same insert repeatedly gets varied.
  const fees = directShots([
    'The first fee was 100 rupees on the bill.',
    'The second fee was 200 rupees on the bill.',
    'The third fee was 300 rupees on the bill.',
    'The fourth fee was 400 rupees on the bill.',
  ]);
  const feeShots = fees.map((d) => d.shot);
  for (let i = 2; i < feeShots.length; i++) {
    assert.ok(!(feeShots[i] === feeShots[i - 1] && feeShots[i] === feeShots[i - 2]),
      feeShots.join(','));
  }
  assert.ok(fees.some((d) => d.reason.includes('three times running')),
    'variation explains itself');

  // World journey: wide after wide is the travelling itself.
  const journey = directShots([
    'They sailed from the harbour across the wide sea.',
    'They crossed the river delta and reached the forest coast.',
    'They travelled through the valley to the mountain village.',
    'At last they arrived at the island town across the bay.',
  ]);
  const journeyShots = journey.map((d) => d.shot);
  assert.ok(journeyShots.filter((s) => s === 'wide-establishing').length >= 3,
    journeyShots.join(','));
});
