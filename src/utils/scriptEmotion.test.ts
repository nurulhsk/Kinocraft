import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeEmotionArc,
  analyzeSentenceEmotion,
  SCRIPT_EMOTION_LEXICON_SIZE,
} from './scriptEmotion';

test('lexicon is substantial and outputs stay in bounds', () => {
  assert.ok(SCRIPT_EMOTION_LEXICON_SIZE > 300);
  for (const text of [
    'She was happy.', 'The report lists three items.', '', '?!',
    'Terrified, they screamed in the darkness!',
  ]) {
    const s = analyzeSentenceEmotion(text);
    assert.ok(s.valence >= -1 && s.valence <= 1, text);
    assert.ok(s.arousal >= 0 && s.arousal <= 1, text);
    assert.ok(s.intensity >= 0 && s.intensity <= 1, text);
    const total = Object.values(s.scores).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 0.02, `${text}: scores sum ${total}`);
  }
  assert.equal(analyzeSentenceEmotion('The report lists three items.').emotion, 'neutral');
  assert.equal(analyzeSentenceEmotion('She was happy.').emotion, 'joy');
  assert.ok(analyzeSentenceEmotion('She was happy.').valence > 0.3);
});

test('negation flips and dampens: not happy, no longer afraid, no hope', () => {
  const happy = analyzeSentenceEmotion('I am happy.');
  const notHappy = analyzeSentenceEmotion('I am not happy anymore.');
  assert.ok(notHappy.valence < 0, `not happy valence ${notHappy.valence}`);
  assert.equal(notHappy.emotion, 'sorrow');
  assert.ok(Math.abs(notHappy.valence) < Math.abs(happy.valence), 'flip is dampened');
  assert.ok(notHappy.hits.some((h) => h.word === 'happy' && h.negated));

  const afraid = analyzeSentenceEmotion('She is afraid of the dark.');
  const noLonger = analyzeSentenceEmotion('She is no longer afraid of the dark.');
  assert.ok(afraid.valence < 0 && afraid.emotion === 'fear');
  assert.ok(noLonger.valence > 0, `no longer afraid valence ${noLonger.valence}`);
  assert.equal(noLonger.emotion, 'calm');

  const noHope = analyzeSentenceEmotion('No hope remained in the village.');
  assert.ok(noHope.valence < 0);
  assert.equal(noHope.emotion, 'sorrow');

  // Negation scope stops at a contrast: hopeful is not negated.
  const contrast = analyzeSentenceEmotion('She was not happy, but she was hopeful.');
  assert.ok(contrast.hits.some((h) => h.word === 'hopeful' && !h.negated));
  assert.ok(contrast.hits.some((h) => h.word === 'happy' && h.negated));

  // "without fear" reads as calm, contractions negate too.
  assert.equal(analyzeSentenceEmotion('He walked without fear.').emotion, 'calm');
  assert.ok(analyzeSentenceEmotion("She isn't happy.").valence < 0);
});

test('intensifiers raise and diminishers lower valence and intensity', () => {
  const plain = analyzeSentenceEmotion('She was happy.');
  const very = analyzeSentenceEmotion('She was very happy.');
  const slightly = analyzeSentenceEmotion('She was slightly happy.');
  assert.ok(very.valence > plain.valence, `${very.valence} > ${plain.valence}`);
  assert.ok(slightly.valence < plain.valence && slightly.valence > 0);
  assert.ok(very.intensity > plain.intensity);
  assert.ok(slightly.intensity < plain.intensity);

  const afraid = analyzeSentenceEmotion('He was afraid.');
  const deeply = analyzeSentenceEmotion('He was deeply afraid.');
  assert.ok(deeply.valence < afraid.valence);
  assert.ok(deeply.intensity > afraid.intensity);
  assert.ok(deeply.arousal >= afraid.arousal);
});

test('rhetorical questions and warnings boost arousal', () => {
  const statement = analyzeSentenceEmotion('The ocean hides its secrets.');
  const question = analyzeSentenceEmotion('Why does the ocean hide its secrets?');
  assert.equal(question.rhetoricalQuestion, true);
  assert.ok(question.arousal > statement.arousal);
  assert.equal(question.emotion, 'wonder');

  const warning = analyzeSentenceEmotion('Beware: the ice is cracking, run!');
  assert.equal(warning.warning, true);
  assert.ok(warning.arousal > 0.7, `warning arousal ${warning.arousal}`);
  assert.ok(['tension', 'fear'].includes(warning.emotion));
});

test('context carryover: neutral lines inherit and decay the running mood', () => {
  const grief = analyzeSentenceEmotion('Grief filled the empty house after she died.');
  const neutral = analyzeSentenceEmotion('The room was the same as before.', grief);
  assert.equal(neutral.carriedOver, true);
  assert.equal(neutral.emotion, 'sorrow');
  assert.ok(neutral.valence < 0 && neutral.valence > grief.valence, 'decayed toward zero');

  const { sentences } = analyzeEmotionArc([
    'Grief filled the empty house after she died.',
    'The room was the same as before.',
    'A cup sat on the wooden table.',
  ]);
  assert.ok(Math.abs(sentences[2].valence) < Math.abs(sentences[1].valence),
    'carryover keeps decaying across neutral lines');
});

test('emotional script: mother, letter, loss, then hope is a U-shaped arc', () => {
  const { sentences, arc } = analyzeEmotionArc([
    'My mother kept every letter I ever sent her, tied with a ribbon of love.',
    'When she died, the house felt empty, and grief filled every quiet room.',
    'For months I cried alone, missing her voice in the morning silence.',
    'But in her last letter she wrote: hope, my child, and rise again with the dawn.',
  ]);
  assert.equal(sentences[0].emotion, 'love');
  assert.ok(sentences[0].valence > 0.3);
  assert.equal(sentences[1].emotion, 'sorrow');
  assert.ok(sentences[1].valence < 0);
  assert.equal(sentences[2].emotion, 'sorrow');
  assert.equal(sentences[3].emotion, 'hope');
  assert.ok(sentences[3].valence > 0.2);
  assert.equal(arc.shape, 'U-shaped');
  assert.equal(arc.valleyIndex, 2);
  assert.ok(arc.turningPoints.some((t) => t.kind === 'valley'),
    `turning points ${JSON.stringify(arc.turningPoints)}`);
  assert.equal(arc.startEmotion, 'love');
  assert.equal(arc.endEmotion, 'hope');
});

test('sea depth script moves wonder -> fear -> awe with a valley turning point', () => {
  const { sentences, arc } = analyzeEmotionArc([
    'Far below the surface, a strange and hidden world glows in the deep.',
    'We descend into darkness, where crushing pressure and silent predators wait.',
    'Then, in the abyss, a magnificent light appears, vast, sacred and breathtaking.',
  ]);
  assert.deepEqual(sentences.map((s) => s.emotion), ['wonder', 'fear', 'awe']);
  assert.ok(sentences[0].valence > 0);
  assert.ok(sentences[1].valence < 0);
  assert.ok(sentences[2].valence > 0.3);
  assert.ok(sentences[1].arousal > sentences[0].arousal, 'fear is more aroused than wonder');
  assert.equal(arc.shape, 'U-shaped');
  assert.ok(arc.turningPoints.some((t) => t.index === 1 && t.kind === 'valley'),
    `turning points ${JSON.stringify(arc.turningPoints)}`);
});

test('arc shapes: rising, falling, climax-at-end, flat', () => {
  const rising = analyzeEmotionArc([
    'Grief filled the empty house.',
    'A small seed of hope remained.',
    'She smiled again in the warm morning light.',
    'Joy and laughter returned to their home.',
  ]);
  assert.equal(rising.arc.shape, 'rising');
  assert.ok(rising.arc.trend > 0);

  const falling = analyzeEmotionArc([
    'Joy and laughter filled their warm home.',
    'She smiled in the morning light.',
    'A small seed of hope remained.',
    'Grief filled the empty house, and she cried alone.',
  ]);
  assert.equal(falling.arc.shape, 'falling');
  assert.ok(falling.arc.trend < 0);

  const climax = analyzeEmotionArc([
    'The village was calm and quiet.',
    'A strange wind rose over the fields.',
    'Suddenly the river began to flood, and fear spread through the streets.',
    'Terrified, they screamed as the darkness swallowed everything!',
  ]);
  assert.equal(climax.arc.shape, 'climax-at-end');
  assert.equal(climax.arc.climaxIndex, 3);

  const flat = analyzeEmotionArc([
    'The report lists three items.',
    'The meeting starts at nine.',
    'The document has twelve pages.',
  ]);
  assert.equal(flat.arc.shape, 'flat');
  assert.equal(flat.arc.dominantEmotion, 'neutral');
});

test('arc summary is coherent and empty input is safe', () => {
  const { sentences, arc } = analyzeEmotionArc([
    'She laughed with joy in the bright garden.',
    'Then the storm came and fear spread.',
    'At last, calm returned and hope rose with the dawn.',
  ]);
  assert.equal(sentences.length, 3);
  assert.deepEqual(sentences.map((s) => s.index), [0, 1, 2]);
  assert.ok(arc.valenceRange > 0.5);
  assert.ok(arc.peakIndex !== arc.valleyIndex);
  assert.ok(['joy', 'hope', 'calm', 'fear'].includes(arc.dominantEmotion));

  const empty = analyzeEmotionArc([]);
  assert.equal(empty.sentences.length, 0);
  assert.equal(empty.arc.shape, 'flat');
  assert.equal(empty.arc.climaxIndex, -1);
});
