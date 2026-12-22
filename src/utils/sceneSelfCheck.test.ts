import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScenes, type SceneCheckInput } from './sceneSelfCheck';
import { understandScript } from './scriptUnderstanding';

const one = (scene: SceneCheckInput) => checkScenes([scene])[0];

test('good scene: subject, family, emotion and camera all match the sentence', () => {
  const check = one({
    index: 5,
    caption: 'At the bottom, in total darkness, the anglerfish waits with its light.',
    meaning: 'the anglerfish waits in darkness with its glowing light',
    subject: 'anglerfish with glowing light',
    emotion: 'wonder',
    intention: 'statement',
    family: 'landscape',
    setting: 'deep sea floor',
    camera: 'locked',
  });
  assert.equal(check.verdict, 'good');
  assert.ok(check.score >= 0.9, `score ${check.score}`);
  assert.deepEqual(check.problems, []);
  assert.equal(check.repairedSubject, null);
  assert.equal(check.repairedCamera, null);
});

test('negated hero is wrong: money line must not draw the big purchase', () => {
  const check = one({
    index: 2,
    caption: 'It is not one big purchase that empties the account.',
    meaning: 'small leaks drain the savings',
    subject: 'one big purchase, a shopping bag',
    emotion: 'sorrow',
    intention: 'negation',
    family: 'money-leaks',
    setting: 'bank-hall',
    camera: 'locked',
  });
  assert.equal(check.verdict, 'wrong');
  assert.ok(check.score <= 0.2, `score ${check.score}`);
  assert.ok(check.problems.some(p => p.includes('negated span')), check.problems.join(' | '));
  assert.match(check.repairedSubject ?? '', /leak/);

  // "not the king, but the farmers": repair is the affirmed clause.
  const farmers = one({
    index: 0,
    caption: 'It was not the king, but the farmers who fed the village.',
    subject: 'king on a throne',
    intention: 'negation',
    family: 'landscape',
    setting: 'village field',
    camera: 'locked',
  });
  assert.equal(farmers.verdict, 'wrong');
  assert.match(farmers.repairedSubject ?? '', /farmers/);
});

test('generic family for a concrete sentence is weak, with a family hint', () => {
  const check = one({
    index: 0,
    caption: 'Clean energy from solar panels powers the whole village.',
    subject: 'clean energy',
    emotion: 'hope',
    intention: 'statement',
    family: 'editorial',
    setting: 'village rooftops',
    camera: 'locked',
  });
  assert.equal(check.verdict, 'weak');
  assert.equal(check.repairedFamilyHint, 'clean-energy');
  assert.ok(check.problems.some(p => p.includes('generic family')), check.problems.join(' | '));

  // A specific family staging nothing the sentence names is a mismatch.
  const mismatch = one({
    index: 1,
    caption: 'Small leaks drain the salary: subscriptions, snacks, and delivery fees.',
    subject: 'small leaks draining the salary',
    intention: 'statement',
    family: 'mountains',
    setting: 'bank-hall',
    camera: 'locked',
  });
  assert.equal(mismatch.verdict, 'weak');
  assert.equal(mismatch.repairedFamilyHint, 'money-leaks');
});

test('emotion mismatch: happy visual for a sorrow sentence', () => {
  const check = one({
    index: 1,
    caption: 'When she died, the house felt empty and silent.',
    subject: 'empty house',
    emotion: 'joy',
    intention: 'statement',
    setting: 'sunny festival garden',
    camera: 'locked',
  });
  assert.equal(check.verdict, 'weak');
  assert.ok(check.problems.some(p => p.includes('happy visual')), check.problems.join(' | '));
  assert.ok(check.repairs.some(r => r.includes('muted palette')), check.repairs.join(' | '));
});

test('repeated family + setting + subject consecutively is weak', () => {
  const checks = checkScenes([
    {
      index: 0, caption: 'Tall pine trees cover the forest clearing.',
      subject: 'tall pine trees', intention: 'statement',
      family: 'landscape', setting: 'green forest clearing', camera: 'locked',
    },
    {
      index: 1, caption: 'Pine trees in the clearing sway in the wind.',
      subject: 'pine trees in the clearing', intention: 'statement',
      family: 'landscape', setting: 'green forest clearing', camera: 'locked',
    },
  ]);
  assert.equal(checks[0].verdict, 'good');
  assert.equal(checks[1].verdict, 'weak');
  assert.ok(checks[1].problems.some(p => p.includes('repeats')), checks[1].problems.join(' | '));
  assert.ok(checks[1].repairs.some(r => r.includes('vary')), checks[1].repairs.join(' | '));
});

test('camera move without earning intention repairs to locked; reveal earns zoom-in', () => {
  const unearned = one({
    index: 0,
    caption: 'The village school stands beside the river.',
    subject: 'village school beside the river',
    intention: 'statement',
    family: 'landscape',
    setting: 'river bank',
    camera: 'zoom-in',
  });
  assert.equal(unearned.verdict, 'weak');
  assert.equal(unearned.repairedCamera, 'locked');
  assert.ok(unearned.problems.some(p => p.includes('not earned')), unearned.problems.join(' | '));

  const earned = one({
    index: 1,
    caption: 'Suddenly the hidden door was revealed behind the waterfall.',
    subject: 'hidden door behind the waterfall',
    intention: 'reveal',
    setting: 'waterfall cliff',
    camera: 'zoom-in',
  });
  assert.equal(earned.verdict, 'good');
  assert.equal(earned.repairedCamera, null);
});

test('subject absent from the sentence is wrong; vague subject is weak', () => {
  const absent = one({
    index: 0,
    caption: 'Your salary arrives, and for one day you feel rich.',
    subject: 'purple elephant',
    intention: 'statement',
    family: 'money-leaks',
    setting: 'office',
    camera: 'locked',
  });
  assert.equal(absent.verdict, 'wrong');
  assert.match(absent.repairedSubject ?? '', /salary/);

  const vague = one({
    index: 2,
    caption: 'It is not one big purchase that empties the account.',
    subject: 'salary — It',
    intention: 'negation',
    setting: 'market',
    camera: 'locked',
  });
  assert.equal(vague.verdict, 'weak');
  assert.ok(vague.problems.some(p => p.includes('vague')), vague.problems.join(' | '));
  assert.ok(vague.repairedSubject);
});

/* Sea / money / clean examples: the rule director's own directions,
 * judged by the self-check (family not yet chosen -> undefined). */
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

function checkScript(captions: readonly string[]) {
  const { directions } = understandScript(captions);
  return checkScenes(directions.map((d, i) => ({
    index: d.index,
    caption: captions[i],
    meaning: d.meaning,
    subject: d.subject,
    emotion: d.emotion,
    intention: d.intention,
    setting: d.setting,
    camera: d.camera,
  })));
}

test('sea example: rule directions pass, journey slides are earned', () => {
  const checks = checkScript(SEA);
  assert.equal(checks.length, SEA.length);
  for (const check of checks) {
    assert.equal(check.verdict, 'good', `scene ${check.index}: ${check.problems.join(' | ')}`);
    assert.equal(check.repairedCamera, null, `scene ${check.index} camera`);
  }
  // Verbatim-sentence subjects still get a drawable-hero polish repair.
  assert.match(checks[0].repairedSubject ?? '', /sunlight|waves/);
});

test('money example: only the negated line is weak, repaired from context', () => {
  const checks = checkScript(MONEY);
  for (const check of checks) {
    if (check.index === 2) continue;
    assert.equal(check.verdict, 'good', `scene ${check.index}: ${check.problems.join(' | ')}`);
  }
  const negated = checks[2];
  // Integration: understandScript already applied the self-check
  // repair, so the negated hero is gone and leaks carry the scene.
  assert.match(understandScript(MONEY).directions[2].subject, /leak/);
  assert.doesNotMatch(understandScript(MONEY).directions[2].subject, /big purchase/);
  assert.ok(negated.verdict === 'weak' || negated.verdict === 'good');
  // Conclusion zoom-out is earned, contrast slide-side is earned.
  assert.equal(checks[4].repairedCamera, null);
  assert.equal(checks[1].repairedCamera, null);
});

test('clean example: rule directions pass; generic family would not', () => {
  const checks = checkScript(CLEAN);
  for (const check of checks) {
    assert.equal(check.verdict, 'good', `scene ${check.index}: ${check.problems.join(' | ')}`);
  }

  // The same clean scenes staged as generic editorial illustrations:
  const generic = checkScenes([
    {
      index: 1, caption: CLEAN[1], subject: 'clean energy, technology and transportation',
      intention: 'statement', family: 'editorial', setting: 'bank-hall', camera: 'locked',
    },
    {
      index: 2, caption: CLEAN[2], subject: 'green advertisement billboard with mountains',
      intention: 'statement', family: 'advertisement-green', setting: 'market', camera: 'locked',
    },
    {
      index: 4, caption: CLEAN[4], subject: 'question: clean where',
      intention: 'question', family: 'question', setting: 'home-interior', camera: 'locked',
    },
  ]);
  assert.equal(generic[0].verdict, 'weak');
  assert.equal(generic[0].repairedFamilyHint, 'clean-transportation');
  assert.equal(generic[1].verdict, 'good');
  assert.equal(generic[2].verdict, 'good');
});

test('deterministic: same input, same verdicts', () => {
  const scenes: SceneCheckInput[] = [
    { index: 0, caption: MONEY[1], subject: 'small leaks', family: 'editorial', camera: 'zoom-in', intention: 'statement' },
    { index: 1, caption: MONEY[2], subject: 'one big purchase', family: null, camera: 'slide-side', intention: 'negation' },
  ];
  assert.deepEqual(checkScenes(scenes), checkScenes(scenes));
});
