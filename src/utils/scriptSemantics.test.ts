import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSemantics } from './scriptSemantics';

/* Sea / money / clean-guardian / emotional documentary script. */
const SEA = [
  'Deep in the ocean, the trawlers dragged their nets across the seabed.',
  'The nets were hauled up by the crew before dawn.',
  'In 1960, small boats caught more fish than the giant ships catch today.',
  'Today the fleet earns $2.5 billion a year, but 40% of the catch is thrown away.',
  'The nets reach 300 metres deep, deeper than the village well.',
  'The clean guardians of the sea dumped plastic into the harbour.',
  'Alisha wanted to save the harbour, but the company blocked every road.',
  'She still returns every morning, even after the boats stopped coming.',
  'Only three children remained in the village school.',
  'The mother held her baby and whispered that she would never leave.',
];

test('sea script: who does what to whom, active and passive', () => {
  const s = analyzeSemantics(SEA);
  assert.match(s[0].agent ?? '', /trawlers/);
  assert.equal(s[0].action, 'drag');
  assert.match(s[0].patient ?? '', /nets/);
  assert.match(s[0].place ?? '', /ocean/);
  assert.equal(s[0].temporal, 'past');

  // Passive: nets receive the action, crew is the doer.
  assert.match(s[1].patient ?? '', /nets/);
  assert.equal(s[1].action, 'haul');
  assert.match(s[1].agent ?? '', /crew/);
  assert.equal(s[1].temporal, 'sequence'); // "before dawn" orders events
  assert.match(s[1].timeGround ?? '', /before dawn/);

  assert.match(s[9].agent ?? '', /mother/);
  assert.equal(s[9].action, 'hold');
  assert.match(s[9].patient ?? '', /baby/);
  assert.match(s[9].implied ?? '', /never/);
});

test('sea script: numbers carry meaning (year, money, percent, depth, count)', () => {
  const s = analyzeSemantics(SEA);

  const year = s[2].numbers.find((n) => n.raw.includes('1960'));
  assert.ok(year);
  assert.equal(year.value, 1960);
  assert.equal(year.scale, 'time');
  assert.match(s[2].timeGround ?? '', /1960/);

  const money = s[3].numbers.find((n) => n.scale === 'money');
  assert.ok(money);
  assert.equal(money.value, 2.5e9);
  assert.match(money.meaning, /huge sum/);

  const pct = s[3].numbers.find((n) => n.scale === 'percent');
  assert.ok(pct);
  assert.equal(pct.value, 40);
  assert.match(pct.meaning, /nearly half/);
  assert.equal(s[3].temporal, 'present'); // "Today"
  assert.ok(s[3].conflict); // "but … thrown away"

  const depth = s[4].numbers[0];
  assert.equal(depth.value, 300);
  assert.equal(depth.scale, 'depth');
  assert.match(depth.meaning, /great depth/);

  const kids = s[8].numbers[0]; // number word, not digits
  assert.equal(kids.value, 3);
  assert.equal(kids.scale, 'small');
  assert.match(s[8].implied ?? '', /only/);
  assert.match(s[8].place ?? '', /school/);
});

test('sea script: comparison, irony, goal vs conflict, implied meaning', () => {
  const s = analyzeSemantics(SEA);

  assert.equal(s[2].comparison?.type, 'more');
  assert.match(s[2].comparison?.bigger ?? '', /small boats/);
  assert.match(s[2].comparison?.smaller ?? '', /giant ships/);

  assert.equal(s[4].comparison?.type, 'more'); // deeper than
  assert.match(s[4].comparison?.smaller ?? '', /well/);

  // "clean guardians" who dump plastic — praise meant as its opposite.
  assert.equal(s[5].irony?.isIrony, true);
  assert.match(s[5].irony?.cue ?? '', /clean guardians/);
  assert.match(s[5].irony?.intended ?? '', /opposite/);
  assert.equal(s[5].action, 'dump');
  assert.match(s[5].place ?? '', /harbour/);

  assert.match(s[6].goal ?? '', /save the harbour/);
  assert.match(s[6].conflict ?? '', /blocked/);
  assert.match(s[6].agent ?? '', /Alisha/);

  assert.match(s[7].implied ?? '', /still/);
  assert.match(s[7].implied ?? '', /even/);
});

/* Irony / sarcasm + question types + implied meaning. */
const IRONY = [
  'Great, another oil spill has ruined the beach.',
  'What a perfect morning — the nets came up empty again.',
  'The village truly praised its brave, generous fishermen.',
  'How many more summers can the sea survive?',
  'Where did the boats go last winter?',
  'Should she sell the boat or keep it for her son?',
  'Why should we believe the company, and who will prove it?',
  'She had already packed, yet she still waited at the gate.',
  'Even the oldest fisherman had never seen such a storm.',
];

test('irony script: sarcasm flagged, sincere praise not flagged', () => {
  const s = analyzeSemantics(IRONY);
  assert.equal(s[0].irony?.isIrony, true);
  assert.equal(s[0].action, 'ruin');
  assert.match(s[0].patient ?? '', /beach/);

  assert.equal(s[1].irony?.isIrony, true);
  assert.match(s[1].implied ?? '', /again/);

  // Generous praise with no damaging context in its own sentence: sincere.
  assert.equal(s[2].irony, null);
  assert.equal(s[2].action, 'praise');
});

test('irony script: question types and implied meaning', () => {
  const s = analyzeSemantics(IRONY);
  assert.equal(s[3].questionType, 'rhetorical');
  assert.equal(s[4].questionType, 'genuine');
  assert.match(s[4].timeGround ?? '', /last winter/);
  assert.equal(s[5].questionType, 'choice');
  assert.equal(s[6].questionType, 'challenge');
  assert.equal(s[0].questionType, null);

  assert.match(s[7].implied ?? '', /already/);
  assert.match(s[7].implied ?? '', /still/);
  assert.equal(s[7].temporal, 'past');

  assert.match(s[8].implied ?? '', /even/);
  assert.match(s[8].implied ?? '', /never/);
  assert.equal(s[8].comparison?.type, 'superlative'); // the oldest
  assert.equal(s[8].action, 'see');
  assert.match(s[8].patient ?? '', /storm/);
});

/* History script: grounding, duration, sequence, foreshadow -> payoff. */
const HISTORY = [
  'In 1857, a young queen promised to protect her city.',
  'She hid a brass key beneath the palace steps, a secret no one knew.',
  'For thirty years, the city waited under foreign rule.',
  'First the rains failed, then the river changed its course.',
  'Centuries ago, this was the largest port on the coast.',
  'The new harbour was as wide as the old one.',
  'At last, her granddaughter found the brass key and opened the hidden gate.',
  'That is why the city still celebrates her promise every year.',
  'Tomorrow the children will hear the whole story again.',
  'The empire took more grain than the farmers could spare.',
];

test('history script: time grounding, duration, sequence, future', () => {
  const s = analyzeSemantics(HISTORY);
  assert.match(s[0].timeGround ?? '', /1857/);
  assert.equal(s[0].numbers[0].scale, 'time');
  assert.match(s[0].goal ?? '', /protect her city/);
  assert.match(s[0].agent ?? '', /queen/);

  assert.equal(s[2].temporal, 'duration');
  assert.equal(s[2].numbers[0].value, 30); // "thirty years"
  assert.equal(s[2].numbers[0].scale, 'time');
  assert.match(s[2].numbers[0].meaning, /generation/);

  assert.equal(s[3].temporal, 'sequence');
  assert.match(s[3].agent ?? '', /rains/);
  assert.equal(s[3].action, 'fail');

  assert.equal(s[4].temporal, 'past');
  assert.match(s[4].timeGround ?? '', /centuries ago/i);
  assert.equal(s[4].comparison?.type, 'superlative'); // the largest port
  assert.match(s[4].place ?? '', /coast/);

  assert.equal(s[5].comparison?.type, 'equal'); // as wide as
  assert.equal(s[8].temporal, 'future');
  assert.equal(s[8].action, 'hear');
  assert.match(s[8].implied ?? '', /again/);

  assert.equal(s[9].comparison?.type, 'more');
  assert.match(s[9].comparison?.bigger ?? '', /empire/);
  assert.match(s[9].comparison?.smaller ?? '', /farmers/);
});

test('history script: foreshadowing links setup to payoff', () => {
  const s = analyzeSemantics(HISTORY);
  // Hidden brass key (1) is found and used at last (6).
  assert.equal(s[1].foreshadowOf, 6);
  assert.equal(s[6].payoffOf, 1);
  assert.equal(s[6].temporal, 'sequence'); // "At last"
  assert.match(s[1].place ?? '', /palace/);
  assert.equal(s[1].action, 'hide');
  assert.match(s[1].patient ?? '', /brass key/);

  // The queen's promise (0) is why the city celebrates (7).
  assert.equal(s[7].payoffOf, 0);
  assert.equal(s[0].foreshadowOf, 7);
  assert.match(s[7].implied ?? '', /still/);

  // No fabricated links where there is no setup/payoff evidence.
  assert.equal(s[3].foreshadowOf, null);
  assert.equal(s[3].payoffOf, null);
});

test('bengali and hindi digits, units and SOV clauses', () => {
  const s = analyzeSemantics([
    'গ্রামে ৪০ শতাংশ মানুষ এখনো অপেক্ষা করে।',
    'माँ ने बच्चे को बचाया।',
    'মা শিশুটিকে বাঁচাল।',
    'नदी ३०० मीटर गहरी है।',
  ]);
  assert.equal(s[0].numbers[0].value, 40);
  assert.equal(s[0].numbers[0].scale, 'percent');
  assert.match(s[0].numbers[0].raw, /৪০/); // raw keeps the original digits

  assert.match(s[1].agent ?? '', /माँ/);
  assert.equal(s[1].action, 'save');
  assert.match(s[1].patient ?? '', /बच्चे/);

  assert.match(s[2].agent ?? '', /মা/);
  assert.equal(s[2].action, 'save');
  assert.match(s[2].patient ?? '', /শিশুটিকে/);

  assert.equal(s[3].numbers[0].value, 300);
  assert.equal(s[3].numbers[0].scale, 'distance');
});

test('shares, fractions and lakh/crore scale words', () => {
  const s = analyzeSemantics([
    'One in five children leaves school early.',
    'Half the village had already gone.',
    'The scheme cost 5 crore rupees.',
  ]);
  assert.equal(s[0].numbers[0].value, 20);
  assert.equal(s[0].numbers[0].scale, 'percent');
  assert.equal(s[1].numbers[0].value, 50);
  assert.equal(s[1].numbers[0].scale, 'percent');
  assert.equal(s[2].numbers[0].value, 5e7);
  assert.equal(s[2].numbers[0].scale, 'money');
});

test('empty captions, determinism, reasons always present', () => {
  assert.deepEqual(analyzeSemantics([]), []);
  const s = analyzeSemantics(['', '   ', 'The sea was calm.']);
  assert.equal(s[0].agent, null);
  assert.deepEqual(s[0].numbers, []);
  assert.equal(s[2].action, 'be'); // state sentence, no patient
  assert.equal(s[2].patient, null);
  for (const row of s) assert.ok(row.reasons.length >= 1);

  const a = analyzeSemantics(SEA);
  const b = analyzeSemantics(SEA);
  assert.deepEqual(a, b); // deterministic, no model, no randomness
  assert.deepEqual(a.map((r) => r.index), SEA.map((_, i) => i));
});
