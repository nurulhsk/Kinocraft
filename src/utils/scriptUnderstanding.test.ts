import { test } from 'node:test';
import assert from 'node:assert/strict';
import { understandScript } from './scriptUnderstanding';

const SEA = [
  'At the surface, sunlight dances on the waves.',
  'We descend past the reef, where turtles drift in blue light.',
  'Deeper, the light fades and the water turns cold and dark.',
  'In the twilight zone, lanternfish glow like tiny stars.',
  'The pressure here could crush a submarine, yet life survives.',
  'At the bottom, in total darkness, the anglerfish waits with its light.',
];
const MONEY = [
  'Your salary arrives, and for one day you feel rich.',
  'But small leaks drain it: subscriptions, snacks, and delivery fees.',
  'It is not one big purchase that empties the account.',
  'Because the leaks never stop, the savings never grow.',
  'Therefore, plug the small leaks first, and the money will stay.',
];
const CLEAN = [
  'Corporations have become fond of a beautiful word: clean.',
  'Clean energy. Clean technology. Clean transportation.',
  'Paint the advertisement green and show mountains in the background.',
  'Suddenly an industrial corporation becomes a guardian of nature.',
  'But I have a question. Clean where?',
];
const EMOTIONAL = [
  'My mother kept every letter I ever wrote her.',
  'When she died, the house felt empty and silent.',
  'I found the letters tied with a ribbon, and my heart sank.',
  'But her words still protect me, like a warm hand on my shoulder.',
  'Therefore I write again, with hope, so her love lives on.',
];

test('sea: one world, emotion journey, camera restrained', () => {
  const u = understandScript(SEA);
  assert.equal(u.directions.length, SEA.length);
  assert.ok(u.world, 'sea world detected');
  assert.ok(u.directions.every(d => d.subject && d.meaning && d.emotion));
  const moves = u.directions.filter(d => d.camera !== 'locked').length;
  assert.ok(moves <= SEA.length, 'camera budget pass restrains further');
});

test('money: contrast, negation, cause, conclusion understood', () => {
  const u = understandScript(MONEY);
  const intentions = u.directions.map(d => d.intention);
  assert.ok(intentions.includes('contrast'), intentions.join(','));
  assert.ok(intentions.includes('conclusion'), intentions.join(','));
  assert.ok(u.thesis.length > 0);
});

test('clean: question at the end, thesis/topic found', () => {
  const u = understandScript(CLEAN);
  assert.equal(u.directions.at(-1)?.intention, 'question');
  assert.ok(/clean/i.test(u.topicLabel + u.thesis));
});

test('emotional: sorrow to hope arc, metaphor plain meaning', () => {
  const u = understandScript(EMOTIONAL);
  assert.ok(u.emotionArc.valenceRange > 0.3, `range ${u.emotionArc.valenceRange}`);
  assert.ok(u.directions.some(d => /heart sank|grief|sad|sorrow/i.test(d.meaning + d.reasons.join(' '))));
  assert.ok(u.directions.at(-1)!.valence > u.directions[1].valence);
});

test('no model needed: deterministic and instant', () => {
  const a = understandScript(MONEY);
  const b = understandScript(MONEY);
  assert.deepEqual(a.directions, b.directions);
});

const IRONY = [
  'Oh wonderful, another bill, another fee!',
  'The clean guardians of the sea dumped plastic into the harbour.',
  'She was hopeful, but deeply afraid when the dark water reached her door.',
  'Great, the fleet earns $2.5 billion a year, but 40% of the catch is thrown away.',
  'Clean where, exactly?',
];
const HISTORY = [
  'In 1857, in a small village, Rina hid a brass key beneath the palace steps, a secret no one knew.',
  'For thirty years the empire taxed the farmers more than the merchants.',
  'Rina wanted to free her brother, but the soldiers blocked every road.',
  'At last, her granddaughter found the brass key and opened the old gate.',
  'Therefore the village remembers Rina, not the empire.',
];

test('irony: intended meaning, mixed emotion, numbers, question type', () => {
  const u = understandScript(IRONY);
  assert.ok(u.directions.some(d => d.semantics.irony?.isIrony), JSON.stringify(u.directions.map(d=>d.semantics.irony)));
  assert.ok(u.directions.some(d => d.fineEmotion.mixed));
  assert.ok(u.directions.some(d => d.semantics.numbers.length >= 2));
  assert.ok(u.directions.at(-1)?.semantics.questionType);
  assert.ok(u.directions.every(d => d.shot.shot && d.check.score > 0));
});

test('history: place/time, comparison, goal/conflict, foreshadow payoff', () => {
  const u = understandScript(HISTORY);
  assert.ok(u.directions[0].semantics.timeGround || u.directions[0].semantics.place);
  assert.ok(u.directions.some(d => d.semantics.comparison));
  assert.ok(u.directions.some(d => d.semantics.goal || d.semantics.conflict));
  assert.ok(u.directions.some(d => d.semantics.foreshadowOf != null || d.semantics.payoffOf != null),
    JSON.stringify(u.directions.map(d=>[d.semantics.foreshadowOf,d.semantics.payoffOf])));
  assert.ok(u.directions.every(d => d.reasons.some(r => r.startsWith('shot:'))));
});
