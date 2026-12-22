import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeDiscourse, analyzeNegation, detectMetaphors, extractThesis,
} from './scriptDiscourse';

test('pronoun resolution: it -> last subject entity, not the object', () => {
  const a = analyzeDiscourse([
    'The river flooded the village.',
    'It destroyed the bridge.',
  ]);
  const res = a.sentences[1].pronounResolutions.find(p => p.pronoun === 'it');
  assert.equal(res?.entityId, 'river');
  assert.equal(a.sentences[1].subjectEntityId, 'river');
  assert.ok(a.sentences[1].entityContinuity >= 0.7);
  const river = a.entities.find(e => e.id === 'river');
  assert.equal(river?.isRecurring, true);
  assert.equal(river?.subjectCount, 2);
});

test('pronoun resolution: she -> name, they -> plural, this -> topic', () => {
  const a = analyzeDiscourse([
    'Maria opened the shop.',
    'She smiled at the farmers.',
    'The farmers planted rice.',
    'They waited for rain.',
    'The dam held back the water.',
    'This saved the village.',
  ]);
  const by = (i: number, pron: string) =>
    a.sentences[i].pronounResolutions.find(p => p.pronoun === pron)?.entityId;
  assert.equal(by(1, 'she'), 'maria');
  assert.equal(by(3, 'they'), 'farmer');
  assert.equal(by(5, 'this'), 'dam');
  assert.ok(a.recurringEntities.some(e => e.id === 'farmer'));
});

test('pronoun resolution: he/she respect gendered antecedents', () => {
  const a = analyzeDiscourse([
    'The mother spoke to the father.',
    'She thanked him warmly.',
  ]);
  const res = a.sentences[1].pronounResolutions;
  assert.equal(res.find(p => p.pronoun === 'she')?.entityId, 'mother');
  assert.equal(res.find(p => p.pronoun === 'him')?.entityId, 'father');
});

test('expletive it resolves to nothing', () => {
  const a = analyzeDiscourse([
    'The exam was hard.',
    'It was raining cats and dogs.',
  ]);
  const res = a.sentences[1].pronounResolutions.find(p => p.pronoun === 'it');
  assert.equal(res?.entityId, null);
  assert.match(res?.reason ?? '', /expletive/);
});

test('relations: cause, contrast, example, conclusion markers', () => {
  const a = analyzeDiscourse([
    'The rains failed that year.',
    'Because the river dried up, the crops died.',
    'However, the village did not surrender.',
    'For example, families shared their stored rice.',
    'Therefore, courage and clean water saved the village.',
  ]);
  assert.equal(a.sentences[0].relation, 'opening');
  assert.equal(a.sentences[1].relation, 'cause');
  assert.ok(a.sentences[1].markers.some(m => m.marker === 'because' && m.relation === 'cause'));
  assert.equal(a.sentences[2].relation, 'contrast');
  assert.ok(a.sentences[2].markers.some(m => m.marker === 'however'));
  assert.equal(a.sentences[3].relation, 'example');
  assert.ok(a.sentences[3].markers.some(m => m.marker === 'for example'));
  assert.equal(a.sentences[4].relation, 'conclusion');
  assert.ok(a.sentences[4].markers.some(m => m.marker === 'therefore'));
  for (const s of a.sentences.slice(1)) {
    assert.ok(s.relationConfidence > 0.5, `${s.relation} confidence`);
    assert.ok(s.relationReasons.length >= 1);
  }
});

test('relations: sequence, elaboration, turning point, question-answer', () => {
  const seq = analyzeDiscourse([
    'The village dug a well.',
    'Then they planted rice again.',
    'In other words, life returned to the fields.',
  ]);
  assert.equal(seq.sentences[1].relation, 'sequence');
  assert.equal(seq.sentences[2].relation, 'elaboration');

  const turn = analyzeDiscourse([
    'Life in the village was quiet.',
    'But then everything changed.',
    'Suddenly the river rose over its banks.',
  ]);
  assert.equal(turn.sentences[1].relation, 'turning-point');
  assert.equal(turn.sentences[2].relation, 'turning-point');

  const qa = analyzeDiscourse([
    'Why did the village survive?',
    'Because the families shared water.',
  ]);
  assert.equal(qa.sentences[0].isQuestion, true);
  assert.equal(qa.sentences[1].relation, 'question-answer');
});

test('idiom detection: subject vs vehicle and plain meaning', () => {
  const cases: Array<[string, string, RegExp, RegExp]> = [
    ['Her heart sank when she heard the news.', 'heart sank', /heart/, /sinking/],
    ['The family was drowned in debt.', 'drowned in debt', /family/, /drowning/],
    ['A wave of anger swept the crowd.', 'wave of emotion', /anger/, /wave/],
    ['Prices went through the roof.', 'through the roof', /price/i, /roof/],
    ['He broke the ice with a joke.', 'break the ice', /awkwardness/, /ice/],
    ['The exam was a piece of cake.', 'piece of cake', /exam/, /cake/],
    ['It was raining cats and dogs.', 'raining cats and dogs', /rain/, /cats and dogs/],
    ['Time is money.', 'time is money', /time/, /money/],
  ];
  for (const [text, canonical, subject, vehicle] of cases) {
    const hits = detectMetaphors(text);
    const hit = hits.find(h => h.canonical === canonical);
    assert.ok(hit, `${canonical} in "${text}" (got ${hits.map(h => h.canonical)})`);
    assert.match(hit.subject, subject, `${canonical} subject`);
    assert.match(hit.vehicle, vehicle, `${canonical} vehicle`);
    assert.ok(hit.plainMeaning.length > 8);
    assert.ok(hit.intendedVisual.length > 8);
    assert.ok(hit.confidence >= 0.7);
  }
});

test('general figurative pattern: X is a Y, literal statements excluded', () => {
  const metaphor = detectMetaphors('Life is a journey through unknown country.');
  assert.equal(metaphor.length, 1);
  assert.equal(metaphor[0].subject, 'life');
  assert.match(metaphor[0].vehicle, /journey/);

  assert.equal(detectMetaphors('She is a teacher in the village school.').length, 0);
  assert.equal(detectMetaphors('This is a book about rivers.').length, 0);

  const simile = detectMetaphors('She was brave as a lion.');
  assert.ok(simile.some(h => h.kind === 'simile' && h.vehicle === 'lion'));
});

test('negation scope: contrast pair affirms the second span', () => {
  const [neg] = analyzeNegation('It was not fear but courage that saved them.');
  assert.equal(neg.cue, 'not');
  assert.equal(neg.negatedSpan, 'fear');
  assert.match(neg.affirmedSpan ?? '', /^courage/);
  assert.equal(neg.scope, 'contrast-pair');

  const [clause] = analyzeNegation('The village did not surrender, but rebuilt the bridge.');
  assert.equal(clause.negatedSpan, 'surrender');
  assert.match(clause.affirmedSpan ?? '', /rebuilt the bridge/);
});

test('negation scope: never / no / without, and not-only is not negation', () => {
  const [never] = analyzeNegation('She never gave up.');
  assert.equal(never.negatedSpan, 'gave up');
  assert.equal(never.affirmedSpan, null);

  const [no] = analyzeNegation('No rain fell that year.');
  assert.match(no.negatedSpan, /rain fell/);

  const [without] = analyzeNegation('Without water, the crops died.');
  assert.equal(without.negatedSpan, 'water');
  assert.match(without.affirmedSpan ?? '', /crops died/);
  assert.equal(without.scope, 'absence');

  assert.equal(analyzeNegation('It was not only hard but also dangerous.').length, 0);
  assert.equal(analyzeNegation('The village rebuilt the bridge.').length, 0);
});

test('rhetorical devices: question, anaphora, rule of three, direct address', () => {
  const a = analyzeDiscourse([
    'Who could ever forget that night?',
    'We will rebuild the bridge.',
    'We will rebuild the school.',
    'Imagine rice, fish and vegetables on every plate.',
    'You can see the change yourself.',
  ]);
  const types = (i: number) => a.sentences[i].devices.map(d => d.type);
  assert.ok(types(0).includes('rhetorical-question'));
  // A rhetorical question is developed, not answered.
  assert.notEqual(a.sentences[1].relation, 'question-answer');
  assert.ok(types(2).includes('anaphora'));
  assert.ok(types(3).includes('direct-address'));
  const three = a.sentences[3].devices.find(d => d.type === 'rule-of-three');
  assert.ok(three);
  assert.deepEqual(three.items, ['rice', 'fish', 'vegetables']);
  assert.ok(types(4).includes('direct-address'));
});

test('thesis on a clean-water script: topic terms, label, conclusion pick', () => {
  const script = [
    'Clean water keeps children healthy.',
    'Families collect clean water every morning.',
    'Dirty water spreads disease, but clean water prevents illness.',
    'Therefore, clean water protects every village family.',
  ];
  const a = analyzeDiscourse(script);
  const terms = a.topicTerms.map(t => t.term);
  assert.equal(terms[0], 'water');
  assert.ok(terms.includes('clean'));
  assert.equal(a.topicTerms.find(t => t.term === 'water')?.count, 5);
  assert.equal(a.topicTerms.find(t => t.term === 'clean')?.count, 4);
  assert.equal(a.topicLabel, 'Clean Water');
  assert.equal(a.thesis?.sentenceIndex, 3);
  assert.match(a.thesis?.text ?? '', /Therefore, clean water protects/);
  assert.ok(a.thesis?.reasons.some(r => /conclusion/.test(r)));

  const extracted = extractThesis(script);
  assert.equal(extracted.topicLabel, 'Clean Water');
  assert.equal(extracted.thesis?.sentenceIndex, 3);
});

test('thesis falls back to a strong opening statement without a conclusion', () => {
  const a = analyzeDiscourse([
    'Clean water is essential for every village family.',
    'Children walk to the well each morning.',
    'A new pump arrived last spring.',
  ]);
  assert.equal(a.thesis?.sentenceIndex, 0);
});

test('entity continuity drops on a topic break and rises on carry-over', () => {
  const a = analyzeDiscourse([
    'The river flooded the village.',
    'It destroyed the bridge.',
    'A merchant opened a shop in the distant city.',
  ]);
  assert.ok(a.sentences[1].entityContinuity > a.sentences[2].entityContinuity);
  assert.ok(a.sentences[2].entityContinuity <= 0.3);
  assert.ok(a.averageContinuity > 0 && a.averageContinuity <= 1);
  assert.ok(a.sentences[2].newEntityIds.includes('merchant'));
});

test('input shapes: caption objects, multi-sentence captions, empty script', () => {
  const a = analyzeDiscourse([
    { text: 'The river rose. It flooded the fields.' },
    { caption: 'However, the village survived.' },
  ]);
  assert.equal(a.sentences.length, 3);
  assert.equal(a.sentences[1].captionIndex, 0);
  assert.equal(a.sentences[2].captionIndex, 1);
  assert.equal(a.sentences[2].relation, 'contrast');

  const fromString = analyzeDiscourse('Water is life. Therefore we protect water.');
  assert.equal(fromString.sentences.length, 2);
  assert.equal(fromString.sentences[1].relation, 'conclusion');

  const empty = analyzeDiscourse([]);
  assert.equal(empty.sentences.length, 0);
  assert.equal(empty.thesis, null);
  assert.equal(empty.topicLabel, '');
  assert.deepEqual(empty.entities, []);
});
