import test from 'node:test';
import assert from 'node:assert/strict';
import {
  understandWholeAudio, brainEyebrow, brainHero, emotionGrade,
  needsScrim, namedThingIn, conceptIn,
} from './pulseBrain';

// Blind holdout topics: never used in development tuning.
const FEAR_STORY = [
  'The old lighthouse keeper heard a sound below the stairs.',
  'Something was moving in the darkness closing in around him.',
  'He was afraid, truly terrified of what waited there.',
  'Then the lamp went out and silence filled the tower.',
  'At dawn the sea was calm again, and he laughed with relief.',
];
const MOON_STORY = [
  'Why does the Moon follow your car at night?',
  'It is not moving with you at all.',
  'The Moon is 384,400 kilometers away, so its angle barely changes.',
  'Your brain reads that stillness as following.',
  'Next time, watch it over the rooftops and smile.',
];

test('whole audio: arc roles hook first, close last, turn found', () => {
  const brain = understandWholeAudio(FEAR_STORY);
  assert.equal(brain.lines[0].role, 'hook');
  assert.equal(brain.lines.at(-1)!.role, 'close');
  assert.ok(brain.arcSummary.includes('hook'));
  assert.ok(brain.sections.length >= 1);
  for (const s of brain.sections) assert.ok(s.bgm.mood.length > 0 && s.bgm.duckDb < 0);
});

test('felt emotion: a calm line inside fear still feels tense', () => {
  const brain = understandWholeAudio(FEAR_STORY);
  assert.equal(brain.lines[2].feltEmotion, 'fear');
});

test('hero is the named thing, never a generic label', () => {
  const brain = understandWholeAudio(MOON_STORY);
  assert.equal(brainHero(brain.lines[0], 'Space'), 'Moon');
  assert.equal(namedThingIn('Better maps of Mars than the ocean floor'), 'Mars');
  // Number hero stays the number.
  assert.equal(brainHero(brain.lines[2], '384,400 kilometers'), '384,400 kilometers');
});

test('eyebrow from story position, never HOME OBJECT / Depth alone', () => {
  const brain = understandWholeAudio(MOON_STORY);
  assert.notEqual(brainEyebrow(brain.lines[0], 'HOME OBJECT'), 'HOME OBJECT');
  assert.equal(brainEyebrow(brain.lines[2], 'Depth'), 'THE MEASURE');
  assert.equal(brainEyebrow(brain.lines[0], 'THE NIGHT SKY'), 'THE NIGHT SKY');
});

test('abstract lines get an honest concept grammar, not an object', () => {
  assert.equal(conceptIn('Grief is an empty chair at the table')?.name, 'Grief');
  assert.equal(conceptIn('Time flies when you are happy')?.name, 'Time');
  assert.equal(conceptIn('The cat sat on the mat'), null);
});

test('emotion grades the art; calm leaves it alone', () => {
  assert.ok((emotionGrade('fear')?.opacity ?? 0) > 0.3);
  assert.ok((emotionGrade('sad')?.opacity ?? 0) > 0.25);
  assert.equal(emotionGrade('calm'), null);
});

test('scrim only for type over bright busy art', () => {
  assert.equal(needsScrim('surface', true), true);
  assert.equal(needsScrim('dark', true), false);
  assert.equal(needsScrim('surface', false), false);
});

test('long audio: 240 lines keep arc + sections, no crash', () => {
  const lines = Array.from({ length: 240 }, (_, i) =>
    i % 40 < 20 ? `The river grows wider at bend ${i}.` : `Danger waits in the dark water ${i}.`);
  const brain = understandWholeAudio(lines);
  assert.equal(brain.lines.length, 240);
  assert.equal(brain.lines[0].role, 'hook');
  assert.equal(brain.lines[239].role, 'close');
  assert.ok(brain.sections.length > 1);
});

import { subjectForCaption } from './subjectVisual';
test('transport art matches the vehicle named, not one car for all', () => {
  assert.equal(subjectForCaption('The old train crossed the river bridge')?.kind, 'train');
  assert.equal(subjectForCaption('A bus waited at the crowded stop')?.kind, 'bus');
  assert.equal(subjectForCaption('The small boat crossed the quiet lake')?.kind, 'boat');
  assert.equal(subjectForCaption('She rode her bicycle to the market')?.kind, 'bicycle');
});

import { relationToPrevious, affirmedPart, isNegated } from './pulseBrain';
test('script reading: line relations', () => {
  assert.equal(relationToPrevious('Why does the Moon follow you?', null), 'opens');
  assert.equal(relationToPrevious('It is not moving with you.', 'Why does the Moon follow you?'), 'answers');
  assert.equal(relationToPrevious('But the angle barely changes.', 'It looks close.'), 'contrasts');
  assert.equal(relationToPrevious('So your brain reads it as following.', 'The angle barely changes.'), 'causes');
  assert.equal(relationToPrevious('Imagine standing on the shore.', 'The sea is deep.'), 'example');
  assert.equal(relationToPrevious('And that is why maps of Mars are better.', 'The floor is unmapped.'), 'concludes');
  assert.equal(relationToPrevious('It keeps sinking for hours.', 'The stone fell.'), 'continues');
});
test('negation: picture the affirmed part', () => {
  assert.match(affirmedPart('It is not a boat but a submarine'), /submarine/);
  assert.equal(isNegated('The sunlight is gone and cannot reach here'), true);
  assert.equal(isNegated('The sun rises over the village'), false);
});
test('brain cache: same audio reuses, different audio recomputes', () => {
  const a = understandWholeAudio(MOON_STORY);
  assert.equal(understandWholeAudio(MOON_STORY), a);
  assert.notEqual(understandWholeAudio(FEAR_STORY), a);
});
test('brain speed: 240 lines understood fast on low-end budget', () => {
  const lines = Array.from({ length: 240 }, (_, i) => `Scene ${i} the river grows wider and danger waits`);
  const t0 = performance.now();
  understandWholeAudio(lines);
  assert.ok(performance.now() - t0 < 500, 'well under half a second');
});
import { engineCallsFor } from './pulseBrain';
test('engine casting: each engine only when meaning needs it', () => {
  const brain = understandWholeAudio([
    'Rain hammered the village roofs all night',
    'The stone fell 300 meters into the deep water',
    'She read the letter quietly at home',
  ]);
  const rain = engineCallsFor(brain.lines[0]).map(c => c.engine);
  assert.ok(rain.includes('particle'));
  const fall = engineCallsFor(brain.lines[1]).map(c => c.engine);
  assert.ok(fall.includes('physics') && fall.includes('depth') && fall.includes('data-motion'));
  const quiet = engineCallsFor(brain.lines[2]).map(c => c.engine);
  assert.ok(!quiet.includes('particle') && !quiet.includes('physics') && !quiet.includes('data-motion'));
});

import { bgmPlanFor, bgmGainAt, readableEyebrow, contrastRatio, scrimSvg, metaphorIn, stanceOf } from './pulseBrain';
test('BGM section plan: dominant section bed, timed sections, smooth gain', () => {
  const plan = bgmPlanFor(
    ['Danger waits in the dark forest', 'He was terrified and afraid', 'Then dawn came and she laughed with joy', 'The village celebrated in bright sunlight'],
    [4, 4, 4, 4])!;
  assert.ok(plan.trackId.startsWith('track-'));
  assert.ok(plan.sections.length >= 1);
  assert.equal(plan.sections[0].fromSec, 0);
  assert.ok(plan.duckDepth >= 0.45 && plan.duckDepth <= 0.85);
  const g = bgmGainAt(plan, 2);
  assert.ok(g >= 0.8 && g <= 1);
  assert.match(plan.reason, /section/);
});
test('eyebrow contrast clears 4.5:1 on bright and dark worlds', () => {
  for (const bg of ['#FFF3D6', '#F5F0E6', '#0A1622', '#3D1678']) {
    const c = readableEyebrow('#FFD35C', [bg]);
    assert.ok(contrastRatio(c, bg) >= 4.5, `${c} on ${bg}`);
  }
});
test('scrim feathered radial, no hard rectangle edge', () => {
  const svg = decodeURIComponent(scrimSvg());
  assert.match(svg, /radialGradient/);
  assert.match(svg, /stop-opacity="0"/);
});
test('metaphor pictured as idea, not literal thing', () => {
  assert.equal(metaphorIn('He was drowning in debt')?.name, 'Debt');
  assert.equal(metaphorIn('She hit a glass ceiling at work')?.name, 'Barrier');
  assert.equal(metaphorIn('The cat sat on the mat'), null);
  const brain = understandWholeAudio(['He was drowning in debt and could not breathe']);
  assert.equal(brain.lines[0].concept?.name, 'Debt');
});
test('stance reading', () => {
  assert.equal(stanceOf('Why does the Moon follow you?'), 'question');
  assert.equal(stanceOf('Never touch the live wire'), 'warning');
  assert.equal(stanceOf('Imagine standing on the shore'), 'invitation');
});

import { comparisonIn, isRhetorical, auditVisualHonesty, conceptArtSvg } from './pulseBrain';
test('blind: comparison, pronoun topic, rhetorical', () => {
  const whale = comparisonIn('The blue whale is bigger than a bus')!;
  assert.equal(whale.left, 'The blue whale'); assert.equal(whale.right, 'a bus');
  assert.equal(whale.direction, 'left-bigger'); assert.ok(whale.ratio > 1);
  assert.equal(comparisonIn('A mouse is much smaller than an elephant')!.direction, 'left-smaller');
  assert.equal(comparisonIn('It is twice as big as a bus'), null); // no named left side, honest null
  assert.ok(comparisonIn('The whale is twice bigger than a bus')!.ratio >= 2);
  assert.equal(comparisonIn('The whale swam away'), null);
  const brain = understandWholeAudio(['Mount Everest would sink into the trench.', 'It would keep sinking for hours.', 'Have you ever imagined that?']);
  assert.equal(brain.lines[1].resolvedTopic, 'Mount Everest');
  assert.equal(brain.lines[2].rhetorical, true);
  assert.equal(isRhetorical('What time is it?'), false);
});
test('blind: concept art distinct per idea, debt is not generic', () => {
  const arts = ['Debt','Barrier','Coldness','Overwhelm','Freedom','Love','Fear','Change'].map(n => conceptArtSvg(n, '#FFD35C', '#FFFFFF'));
  assert.equal(new Set(arts).size, arts.length);
  assert.match(decodeURIComponent(arts[0]), /£/);
});
test('blind: honesty audit catches generic + future element', () => {
  const faults = auditVisualHonesty(
    ['We dropped a mountain into the sea.', 'Its peak stayed below the waves.', 'Only then did Everest disappear.'],
    ['Object', 'Everest', 'Everest']);
  assert.ok(faults.some(f => /generic/.test(f)));
  assert.ok(faults.some(f => /future/.test(f)));
  assert.deepEqual(auditVisualHonesty(['The Moon rises.'], ['Moon']), []);
});

import { comparisonArtSvg, emotionIntensityOf, quantitiesIn, timeShiftOf, keyVerbOf } from './pulseBrain';
import { enhanceGeneratedScenes } from './pulseBridge';
test('comparison art: both sides labelled, sized by claim', () => {
  const svg = decodeURIComponent(comparisonArtSvg(
    { left: 'The blue whale', right: 'a bus', direction: 'left-bigger', ratio: 1.9 }, '#FFD35C', '#FFFFFF'));
  assert.match(svg, /blue whale/); assert.match(svg, /bus/); assert.match(svg, /VS/);
});
test('comparison scene: both sides visible as elements', () => {
  const scene = { id: 's1', caption: 'The blue whale is bigger than a bus.', duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' } as never;
  const out = enhanceGeneratedScenes([scene], '16:9').scenes[0];
  const labels = out.elements.map(e => e.label).join(' | ');
  assert.match(labels, /comparison left/); assert.match(labels, /comparison right/);
  const left = out.elements.find(e => e.id.endsWith('cmp-left'))!;
  const right = out.elements.find(e => e.id.endsWith('cmp-right'))!;
  assert.ok(left.width > right.width, 'bigger side drawn bigger');
  assert.equal(out.caption, 'The blue whale is bigger than a bus.');
  assert.equal(out.duration, 4);
});
test('concept art grounded + scaled, not thin full-frame', () => {
  const svg = decodeURIComponent(conceptArtSvg('Patience', '#FFD35C', '#1E2A38'));
  assert.match(svg, /scale\(1\.15\)/); assert.match(svg, /ellipse/); // 1.26 clipped wide art at frame edge
  const scene = { id: 's2', caption: 'Patience is a seed waiting underground.', duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' } as never;
  const out = enhanceGeneratedScenes([scene], '16:9').scenes[0];
  const concept = out.elements.find(e => e.label.includes('concept'))!;
  // Separate-layer architecture (owner verdict): the concept
  // object owns its box with margin, never the whole frame.
  assert.ok(concept.width < 100 && concept.width >= 20, `concept own box ${concept.width}`);
});
test('finer emotion: intensity, sections split on surge', () => {
  assert.ok(emotionIntensityOf('He was truly terrified!', 'fear') > emotionIntensityOf('The sea was calm', 'calm'));
  const brain = understandWholeAudio([
    'The village slept in calm quiet.', 'Nothing moved in the still night.',
    'Then the dam burst and terror exploded everywhere!', 'Everyone ran screaming from the flood!']);
  assert.ok(brain.sections.length >= 2);
  assert.ok(brain.lines[3].emotionIntensity > brain.lines[0].emotionIntensity);
  assert.ok(brain.sections.every(s => s.peakIntensity > 0 && s.bgm.tempo > 0));
});
test('deeper reading: time, quantities, verb', () => {
  assert.equal(timeShiftOf('Long ago the river was wide'), 'before');
  assert.equal(timeShiftOf('Then it will sink below'), 'after');
  assert.deepEqual(quantitiesIn('It sank 300 meters, twice as deep')[0], { value: 300, unit: 'meters', scale: 2 });
  assert.equal(keyVerbOf('It would keep sinking for hours'), 'sink');
});

import { brainEmotionOf, honestConcept, eyebrowIsDesigned, mainNounOf, bgmPlanFor as bgmPlan2 } from './pulseBrain';
test('blind round: emotion honest, negated concept, designed eyebrow/hero', () => {
  assert.equal(brainEmotionOf('Then the whole colony can starve.', 'joy'), 'sad');
  assert.equal(brainEmotionOf('The bridge twisted itself apart.', 'calm'), 'fear');
  assert.equal(brainEmotionOf('How does a bee find its way home?', 'joy'), 'calm');
  assert.equal(honestConcept('Without sleep, fear grows and patience disappears.')?.name, 'Fear');
  assert.equal(eyebrowIsDesigned('BEE FIND'), false);
  assert.equal(eyebrowIsDesigned('RAIN &'), false);
  assert.equal(eyebrowIsDesigned('THE NIGHT SKY'), true);
  assert.equal(mainNounOf('What happens to your brain while you sleep?'), 'Brain');
  const brain = understandWholeAudio([
    'Every bridge has a natural rhythm, like a guitar string.',
    'A bridge must bend, or it will break.',
  ]);
  assert.equal(brainHero(brain.lines[0], 'Music'), 'Bridge');
  assert.equal(brainHero(brain.lines[1], 'Journey'), 'Bridge');
  assert.ok(['THE OPENING', 'WHERE IT STARTS', 'FIRST, THIS', 'THE FIRST SCENE'].includes(brainEyebrow(brain.lines[0], 'PUSHES SAME'))); // statement hook, not a question; label varies by story
});
test('blind round: comparative verb + merged BGM sections', () => {
  const cmp = comparisonIn('If your savings grow slower than prices, you lose.')!;
  assert.equal(cmp.direction, 'left-smaller');
  assert.match(cmp.right, /prices/);
  const plan = bgmPlan2([
    'Why does your money buy less every year?',
    'Prices rise a little, almost too slowly to notice.',
    'A loaf that cost ten rupees now costs forty.',
    'If your savings grow slower than prices, you are drowning in debt.',
  ], [4, 4, 4, 4])!;
  for (let i = 1; i < plan.sections.length; i++)
    assert.notEqual(plan.sections[i].emotion, plan.sections[i - 1].emotion, 'no duplicate adjacent sections');
  assert.ok(plan.sections.some(s => s.emotion === 'fear'), 'debt section feels fear, BGM follows');
});

import { rotateHue, colorDistance } from './pulseBrain';
import { relationIsReal, relationZone } from './pulseBridge';
import { subjectsForCaption } from './subjectVisual';
test('blind round 2: hero honesty, eyebrow contrast, relation gating, colour variety', () => {
  const brain = understandWholeAudio([
    'Gravity pulls the moon, yet the moon never falls.',
    'She carried the song in her heart like a lamp.',
    'A single candle can push back the darkness.',
    'Her savings melted like ice in the summer heat.',
  ]);
  assert.equal(brainHero(brain.lines[1], 'Music'), 'Song', 'no Moon leak into a song line');
  assert.equal(mainNounOf('A single candle can push back the darkness.'), 'Candle');
  assert.equal(brain.lines[2].concept?.name, 'Hope');
  assert.equal(brain.lines[3].concept?.name, 'Loss');
  assert.equal(brain.lines[3].feltEmotion, 'sad');
  assert.equal(eyebrowIsDesigned('MELTED LIKE'), false);
  assert.equal(eyebrowIsDesigned('CITY NEVER'), false);
  assert.equal(eyebrowIsDesigned('GRAVITY PULLS'), false);
  assert.equal(eyebrowIsDesigned('SINGLE CANDLE'), true);
  // Eyebrow ink clears AA 4.5:1 on its backdrop AND keeps its
  // emotion hue (7:1 walked every accent to pure white).
  const onScrim = readableEyebrow('#5CFFE0', ['#2A3A34', '#22302A']);
  assert.ok(contrastRatio(onScrim, '#2A3A34') >= 4.5 && contrastRatio(onScrim, '#22302A') >= 4.5);
  assert.notEqual(onScrim.toLowerCase(), '#ffffff');
  const onPale = readableEyebrow('#9FB6C9', ['#EAF0E2', '#DCE8CC']);
  assert.ok(contrastRatio(onPale, '#EAF0E2') >= 4.5);
  // Relation: simile and bee-home are not co-presence; music across a bridge is.
  const song = subjectsForCaption('She carried the song in her heart like a lamp.');
  assert.equal(song.some(x => x.kind === 'home'), false); // simile lamp never becomes a subject
  const bee = subjectsForCaption('The bee always finds its way home before dark.');
  assert.equal(relationIsReal('The bee always finds its way home before dark.', bee[0], bee[1]), false);
  const bridge = subjectsForCaption('Music drifted from a guitar across the old bridge.');
  assert.equal(relationIsReal('Music drifted from a guitar across the old bridge.', bridge[0], bridge[1]), true);
  // One word, one subject: library does not also draw school.
  assert.equal(subjectsForCaption('The library stayed silent after the last reader left.').length, 1);
  assert.equal(subjectsForCaption('Prices rose while wages stood still for years.')[0].kind, 'money');
  // Relation zone never enters the caption reserve or text column.
  const zone = relationZone('16:9', { x: 9, y: 9, width: 42, height: 34 });
  assert.ok(zone.y + zone.height <= 84 && zone.y >= 43);
  // Hue rotation really moves colour; consecutive scenes differ.
  assert.ok(colorDistance(rotateHue('#EAF0E2', 40, 1.7), '#EAF0E2') > 10);
  const lines = ['The city never sleeps, but its people are exhausted.',
    'The vaccine trained the body to fight the virus.',
    'Noise from the traffic steals our sleep every night.',
    'Prices rose while wages stood still for years.'];
  const out = enhanceGeneratedScenes(lines.map((caption, i) => ({
    id: `s${i}`, caption, duration: 4, elements: [], backgroundType: 'solid',
    backgroundColor: '#000', transition: 'dissolve', transitionDuration: 0.7,
  } as never)), '16:9');
  const bgs = out.scenes.map(sc => sc.backgroundColor!);
  for (let i = 1; i < bgs.length; i++)
    assert.ok(colorDistance(bgs[i], bgs[i - 1]) >= 12, `scene ${i} colour differs from previous`);
  for (const sc of out.scenes) {
    const eye = sc.elements.find(e => e.label === 'Director eyebrow')!;
    assert.ok(!/^(MELTED|CITY NEVER|VACCINE TRAINED)/.test(eye.text ?? ''), 'no verb-fragment eyebrow');
  }
});

// Blind round 2026-12-24 (glacier/antibiotics/traffic/grandmother/
// coral/chess/drought — never used in tuning): substring traps and
// clause comparisons made heroes/concepts lie.
test('blind: substring traps do not invent concepts (warm, families, glove, hopeless)', () => {
  const brain = understandWholeAudio([
    'When the water grows too warm, the coral turns white with stress.',
    'Every dry year, families dug a little deeper into the earth.',
    'She wore a glove against the cold morning.',
    'It felt hopeless, but the village kept digging.',
    'Beginners forget the quiet squares of the board.',
    'The reef does not need saving, it needs to be left alone.',
  ]);
  assert.notEqual(brain.lines[0].concept?.name, 'Conflict'); // warm is not war
  assert.notEqual(brain.lines[1].concept?.name, 'Truth'); // families is not lie
  assert.notEqual(brain.lines[2].concept?.name, 'Love'); // glove is not love
  assert.notEqual(brain.lines[3].concept?.name, 'Hope'); // hopeless is not hope
  assert.notEqual(brain.lines[4].concept?.name, 'Silence'); // quiet adjective
  assert.notEqual(brain.lines[5].concept?.name, 'Grief'); // left alone is not grief
});

test('blind: clause comparisons are rates, not two-object heroes', async () => {
  const { comparisonIn: cmp } = await import('./pulseBrain');
  assert.equal(cmp('A glacier can move slower than your fingernails grow.'), null);
  assert.equal(cmp('Now the ice is melting faster than snow can replace it.'), null);
  assert.equal(cmp('The board punishes greed faster than any teacher.'), null);
  assert.ok(cmp('If your savings grow slower than prices, you lose.')); // noun sides stay
  const reef = cmp('A coral reef is a city built by animals smaller than rice.')!;
  assert.equal(reef.right, 'rice');
  assert.ok(/reef/i.test(reef.left));
});

test('blind: feeling in what happens; hook/close keep their own emotion', () => {
  const brain = understandWholeAudio([
    'My grandmother measured spices with her palm, never a spoon.',
    'She said a recipe is a memory your hands must learn.',
    'When she died, the kitchen kept her smell for a month.',
    'Now my daughter stands on a stool and tastes the same curry.',
    'Some inheritances are not money, they are flavour.',
  ]);
  assert.equal(brain.lines[2].feltEmotion, 'sad');
  assert.equal(brainHero(brain.lines[0], 'Object'), 'Grandmother');
  assert.equal(brainHero(brain.lines[3], 'Object'), 'Daughter');
  const drought = understandWholeAudio([
    'The wells did not fail in one day, they failed in one decade.',
    'Cracked fields waited under a sky that promised nothing.',
    'Then one monsoon returned, and the village danced in the mud.',
    'Water remembered the way back.',
  ]);
  assert.equal(drought.lines[2].feltEmotion, 'joy');
  assert.ok(drought.sections.length >= 2); // BGM follows the turn
});

test('blind: superlative and number-word heroes yield the noun', () => {
  const brain = understandWholeAudio([
    'The weakest germs die first, and the strongest remain.',
    'For a hundred years it carved the valley like a slow knife.',
    'The fastest street is the one with fewer cars on it.',
  ]);
  assert.equal(brainHero(brain.lines[0], 'Weakest'), 'Germs');
  assert.equal(brainHero(brain.lines[1], 'Hundred'), 'Years');
  assert.equal(brainHero(brain.lines[2], 'Fastest'), 'Street');
});

test('blind round: exam/monsoon/robot/wedding/island event emotion + honest hero', () => {
  const exam = understandWholeAudio([
    'The night before the exam, her hands would not stop shaking.',
    'Then she remembered her teacher\'s voice: breathe first, answer second.',
    'She did not top the class, but she walked out taller than she walked in.',
  ]);
  assert.equal(exam.lines[0].feltEmotion, 'fear');
  assert.equal(brainHero(exam.lines[1], ''), 'Teacher');
  assert.equal(exam.lines[2].concept?.name, 'Pride');
  const monsoon = understandWholeAudio([
    'When the monsoon arrives, the whole village smells of wet earth.',
    'The river rises overnight and swallows the low road.',
    'By harvest, the same water that frightened them fills their bowls.',
  ]);
  assert.equal(brainHero(monsoon.lines[0], ''), 'Monsoon'); // wet earth is soil, not the planet
  assert.equal(monsoon.lines[1].feltEmotion, 'fear');
  assert.equal(monsoon.lines[2].feltEmotion, 'joy');
  const robot = understandWholeAudio(['This robot has never seen a face, yet it can paint one.']);
  assert.equal(brainHero(robot.lines[0], ''), 'Robot');
  const wedding = understandWholeAudio(['She had never worn red before the morning of her wedding.']);
  assert.equal(brainHero(wedding.lines[0], ''), 'Wedding');
  assert.equal(wedding.lines[0].feltEmotion, 'joy');
  const island = understandWholeAudio([
    'Under the quiet island, a mountain of fire is holding its breath.',
    'For two hundred years, nothing but smoke and rumours.',
    'Ash fell like grey snow on roofs, boats and sleeping dogs.',
  ]);
  assert.equal(island.lines[0].concept, null); // literal mountain of fire, not Overwhelm
  assert.equal(island.lines[0].feltEmotion, 'fear');
  assert.equal(brainHero(island.lines[1], ''), 'Rumours');
  assert.equal(brainHero(island.lines[2], ''), 'Ash');
  assert.equal(subjectsForCaption(island.lines[2].caption)[0].kind, 'volcano'); // simile snow is not winter
  assert.equal(subjectsForCaption('Then she remembered her teacher\'s voice.').some(s => s.kind === 'music'), false);
  // Mixed story BGM bed follows where it lands, not calm plurality.
  const plan = bgmPlan2([
    'When the monsoon arrives, the whole village smells of wet earth.',
    'The river rises overnight and swallows the low road.',
    'Children sail paper boats where buses used to run.',
    'But for the farmers, every drop is a promise the sky keeps.',
    'By harvest, the same water that frightened them fills their bowls.',
  ], [4, 4, 4, 4, 4])!;
  assert.equal(plan.trackId, 'track-warm-studio');
});

test('blind round: telescope/marathon/sourdough/seed-vault understanding, world, BGM', async () => {
  const { chooseDesignWorld } = await import('./director');
  const { subjectsForCaption } = await import('./subjectVisual');
  const tele = [
    'Through a small telescope, Saturn looks like a tiny lantern.',
    'Its rings are wider than Earth itself.',
    'The wind races faster than any storm on Earth.',
    'Yet the planet would float in a giant ocean.',
  ];
  const tb = understandWholeAudio(tele);
  assert.equal(chooseDesignWorld('', tele.join(' '), 7).world.id, 'dark-cinematic');
  assert.equal(tb.lines[0].feltEmotion, 'wonder');
  assert.equal(subjectForCaption(tele[0])?.kind, 'space');
  assert.deepEqual([tb.lines[1].comparison?.left, tb.lines[1].comparison?.right], ['Its rings', 'Earth']);
  assert.equal(brainHero(tb.lines[1], ''), 'Rings vs Earth');
  assert.equal(brainHero(tb.lines[2], ''), 'Wind vs Storm'); // storm, not Earth
  assert.equal(brainHero(tb.lines[3], 'Yet'), 'Planet'); // conjunction is not a hero
  assert.equal(bgmPlanFor(tele, [4, 4, 4, 4])!.trackId, 'track-ambient-glass');

  const mara = [
    'She trained before sunrise for two hundred days.',
    'At kilometre thirty, her legs begged her to stop.',
    'The crowd shouted her name from the bridge.',
    'She crossed the finish line crying with joy.',
  ];
  const mb = understandWholeAudio(mara);
  assert.equal(chooseDesignWorld('', mara.join(' '), 7).world.id, 'bold-explainer');
  assert.equal(brainHero(mb.lines[0], 'Trained'), 'Sunrise'); // verb is not a hero
  assert.equal(mb.lines[1].feltEmotion, 'fear');
  assert.equal(mb.lines[3].feltEmotion, 'joy');
  assert.equal(subjectForCaption(mara[3])?.kind, 'runner');
  assert.equal(bgmPlanFor(mara, [4, 4, 4, 4])!.trackId, 'track-warm-studio'); // lands joy

  const dough = [
    'The starter bubbles quietly in its jar.',
    'Warm water wakes the sleeping yeast.',
    'By noon the dough has doubled in size.',
    'The crust sings as it cools on the rack.',
  ];
  const db = understandWholeAudio(dough);
  assert.equal(chooseDesignWorld('', dough.join(' '), 7).world.id, 'warm-storybook');
  assert.equal(brainHero(db.lines[1], 'Warm'), 'Yeast');
  assert.equal(subjectsForCaption(dough[1])[0].kind, 'food'); // warm water is not rain
  assert.equal(subjectsForCaption(dough[3])[0].kind, 'food'); // crust sings is not music
  assert.ok(!/quietly/i.test(brainEyebrow(db.lines[0], 'BUBBLES QUIETLY')));

  const vault = [
    'Deep inside the mountain, a million seeds sleep in the cold.',
    'If war or flood destroys the harvest, these seeds can restart farming.',
    'The vault was built to outlast us all.',
  ];
  const vb = understandWholeAudio(vault);
  assert.equal(vb.lines[1].feltEmotion, 'fear'); // war/flood is not joy because harvest
  assert.notEqual(bgmPlanFor(vault, [4, 4, 4])!.trackId, 'track-warm-studio');
  assert.equal(brainHero(vb.lines[2], 'Built'), 'Vault');
});

test('blind event emotion: disaster/exam/island stories are not calm end to end', () => {
  const volcano = understandWholeAudio([
    'The town slept under a mountain that breathed smoke.',
    'One night the ground shook and windows rattled.',
    'People ran to the river with nothing but their children.',
    'By morning ash covered every roof like grey snow.',
    'They rebuilt slowly, one brick at a time.',
  ]);
  assert.ok(volcano.sections.some(s => s.emotion === 'fear'));
  assert.ok(volcano.sections.some(s => s.emotion === 'sad'));
  const exam = understandWholeAudio([
    'His hands shook before the exam.',
    'He had studied every night for a year.',
    'The first question was easy, and he smiled.',
    'By the end he knew he had passed.',
  ]);
  assert.equal(exam.lines[0].feltEmotion, 'fear');
  assert.equal(exam.lines.at(-1)!.feltEmotion, 'joy');
  const island = understandWholeAudio([
    'The island had no road to the mainland.',
    'Boats came only when the sea was kind.',
    'A storm cut them off for nine days.',
    'When help arrived, the whole village wept.',
  ]);
  assert.ok(island.sections.some(s => s.emotion === 'fear'));
});

test('blind round: street is not tree, incidental children is not the audience, event emotion lands', async () => {
  const { chooseDesignWorld } = await import('./director');
  const bakery = [
    'Before sunrise, the baker kneads dough in a warm, flour-dusted room.',
    'The first loaves rise while the street outside is still asleep.',
    'When flour prices doubled, she refused to shrink the loaf.',
    'Neighbours began leaving coins in a jar for anyone hungry.',
    'Now the little bakery feeds the whole lane every morning.',
  ];
  const bb = understandWholeAudio(bakery);
  // 'street' contains 'tree': English substring traps are the
  // same class as the Bengali ones — bakery is warm, not nature.
  assert.equal(chooseDesignWorld('', bakery.join(' '), 7).world.id, 'warm-storybook');
  assert.equal(subjectsForCaption(bakery[1])[0].kind, 'food'); // loaves, not street/city
  assert.equal(bb.lines[2].feltEmotion, 'sad');
  assert.equal(bb.lines.at(-1)!.feltEmotion, 'joy');
  assert.ok(bb.sections.length > 1);

  const bridge = [
    'The river cut the town in two for a hundred years.',
    'Children crossed to school on a rope ferry, holding their books high.',
    'Then engineers raised a steel bridge over the monsoon current.',
    'The first bus crossed to cheers from both banks.',
    'Today the bridge carries weddings, markets, and monsoon floods below.',
  ];
  const br = understandWholeAudio(bridge);
  assert.equal(chooseDesignWorld('', bridge.join(' '), 7).world.id, 'blueprint'); // not playful-sticker
  assert.equal(brainHero(br.lines[0], 'Object'), 'River'); // 'in two for' is not a hero
  assert.equal(brainHero(br.lines[2], 'Steel'), 'Bridge'); // modifier is not the thing
  assert.equal(br.lines[1].feltEmotion, 'fear');
  assert.equal(br.lines.at(-1)!.feltEmotion, 'joy'); // weddings, not the incidental floods

  const violin = [
    'A street violinist played the same song outside the station for years.',
    'Commuters hurried past, coins ringing in his open case.',
    'One evening, a small girl stopped and listened to the end.',
    'Now two violins answer each other across the platform.',
  ];
  const vb2 = understandWholeAudio(violin);
  assert.equal(chooseDesignWorld('', violin.join(' '), 7).world.id, 'warm-storybook');
  assert.equal(brainHero(vb2.lines[0], 'Street'), 'Violinist');
  assert.equal(brainHero(vb2.lines[3], 'Across'), 'Violins');
  assert.equal(subjectsForCaption(violin[3])[0].kind, 'music');
  assert.equal(vb2.lines[1].feltEmotion, 'sad'); // ignored
  assert.equal(vb2.lines.at(-1)!.feltEmotion, 'joy');

  const keeper = [
    'Every night, the old keeper climbed the lighthouse stairs alone.',
    'One winter storm, the light died for nine minutes.',
    'He lit the spare lamp with shaking hands and prayed.',
    'At dawn, every ship had passed the rocks safely.',
  ];
  const kb = understandWholeAudio(keeper);
  assert.equal(chooseDesignWorld('', keeper.join(' '), 7).world.id, 'dark-cinematic');
  assert.equal(kb.lines[1].concept, null); // a light dying is not Death the idea
  assert.equal(brainHero(kb.lines[1], 'Object'), 'Light');
  assert.equal(brainHero(kb.lines[2], 'Spare'), 'Lamp');
});

test('blind round: pottery/mangrove/singer/clockmaker/ice-road — negated feeling, modifier traps, honest heroes, own art', () => {
  const pottery = understandWholeAudio([
    'The potter centred the wet clay before sunrise.',
    'Her thumbs opened a hollow that would hold winter soup.',
    'Inside the kiln, the glaze turned the colour of river stones.',
    'One bowl cracked as it cooled, and she set it aside without anger.',
    'By evening, twelve bowls carried the warmth of her hands to strangers.',
  ]);
  assert.equal(subjectsForCaption(pottery.lines[0].caption)[0].kind, 'pottery');
  assert.equal(subjectsForCaption(pottery.lines[1].caption)[0].kind, 'pottery'); // shaping the bowl
  assert.ok(!subjectsForCaption(pottery.lines[1].caption).some(s => s.kind === 'winter')); // winter soup is not glacier
  assert.equal(subjectsForCaption(pottery.lines[2].caption)[0].kind, 'pottery'); // river stones colour, not rain
  assert.equal(pottery.lines[3].feltEmotion, 'sad'); // cracked bowl; 'without anger' is not urgent
  assert.equal(brainHero(pottery.lines[3], 'Object'), 'Bowl'); // not Aside
  assert.equal(brainHero(pottery.lines[4], 'Object'), 'Bowls'); // twelve bowls, not Warmth
  assert.equal(pottery.lines[4].feltEmotion, 'joy');
  assert.ok(pottery.sections.length > 1);

  const mangrove = understandWholeAudio([
    'At low tide, the mangrove roots stood like a forest on stilts.',
    'Young fish hid between the roots where bigger hunters could not follow.',
    'When the cyclone pushed the sea inland, the roots slowed the water.',
    'The village behind them stayed dry while the fields beyond flooded.',
    'Planting one seedling today can guard a coastline for fifty years.',
  ]);
  assert.equal(subjectsForCaption(mangrove.lines[0].caption)[0].kind, 'mangrove');
  assert.equal(subjectsForCaption(mangrove.lines[2].caption)[0].kind, 'cyclone');
  assert.equal(mangrove.lines[2].feltEmotion, 'fear');
  assert.equal(mangrove.lines[3].feltEmotion, 'joy'); // stayed dry = relief
  assert.equal(subjectsForCaption(mangrove.lines[4].caption)[0].kind, 'mangrove'); // not farm
  assert.equal(brainHero(mangrove.lines[4], 'Object'), 'Seedling');

  const singer = understandWholeAudio([
    'The opera singer woke with a voice thinner than thread.',
    'Doctors told her the stage would have to wait for a season.',
    'She practised breathing in silence while the orchestra played without her.',
    'When she finally sang again, the first note trembled, then held.',
    'The hall rose before the last echo had faded.',
  ]);
  assert.equal(comparisonIn(singer.lines[0].caption), null); // not 'A vs Thread'
  assert.equal(brainHero(singer.lines[0], 'Object'), 'Singer');
  assert.equal(subjectsForCaption(singer.lines[0].caption)[0].kind, 'singer');
  assert.equal(singer.lines[0].feltEmotion, 'sad');
  assert.equal(singer.lines[3].feltEmotion, 'joy');
  assert.equal(singer.lines[4].feltEmotion, 'joy');
  assert.ok(singer.sections.length > 1);

  const clock = understandWholeAudio([
    'Every clock in the shop disagreed about the hour.',
    'The clockmaker listened to each tick the way doctors listen to hearts.',
    'A grain of dust had stopped the oldest pendulum in the room.',
    'He cleaned it, oiled it, and the shop found one rhythm again.',
  ]);
  assert.equal(subjectsForCaption(clock.lines[2].caption)[0].kind, 'clockwork'); // room is not home art
  assert.equal(brainHero(clock.lines[2], 'Object'), 'Pendulum'); // not Grain

  const ice = understandWholeAudio([
    'The ice road opened only when the lake froze a metre thick.',
    'Drivers crossed at night, listening for cracks under their wheels.',
    'A warm wind in March made every crossing a gamble.',
    'The last truck reached shore as meltwater pooled on the surface.',
    'By April, the road was a lake again, and no one could prove it existed.',
  ]);
  assert.equal(subjectsForCaption(ice.lines[0].caption)[0].kind, 'truck');
  assert.equal(brainHero(ice.lines[0], 'Object'), 'Ice'); // not Metre
  assert.equal(ice.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(ice.lines[2], 'Object'), 'Wind'); // March is not a named thing
  assert.equal(brainHero(ice.lines[4], 'Object'), 'Road'); // April neither
  assert.ok(ice.sections.length > 1);
});

test('blind salt-pan/watchman/orchard/vault: event emotion, honest hero, own subject art', () => {
  const salt = understandWholeAudio([
    'Before dawn, the salt workers walked barefoot across the white pans.',
    'The sun climbed, and the shallow water turned to glass.',
    'A sudden rain could dissolve a whole week of their labour.',
    'So they watched the clouds the way sailors watch the sea.',
    'When the harvest finally came, the trucks carried mountains of white.',
  ]);
  assert.equal(subjectsForCaption(salt.lines[0].caption)[0].kind, 'saltpan'); // not food bowl
  assert.equal(subjectsForCaption(salt.lines[1].caption)[0].kind, 'saltpan');
  assert.equal(salt.lines[2].feltEmotion, 'fear'); // threatened livelihood
  assert.equal(brainHero(salt.lines[2], 'Object'), 'Rain'); // not Sudden
  assert.ok(!subjectsForCaption(salt.lines[3].caption).some(s => s.kind === 'sea')); // simile world not drawn
  assert.ok(salt.sections.length > 1); // fear section splits BGM

  const watchman = understandWholeAudio([
    'For thirty years, the night watchman guarded the sleeping railway yard.',
    'One winter night, a child was found shivering beside the tracks.',
    'He wrapped her in his own blanket and shared his tea.',
    'She came back years later, now a driver on the same line.',
    'Some guards protect cargo. He had protected a future.',
  ]);
  assert.equal(watchman.lines[1].feltEmotion, 'sad');
  assert.equal(subjectsForCaption(watchman.lines[1].caption)[0].kind, 'train'); // tracks, not glacier
  assert.equal(watchman.lines[2].feltEmotion, 'joy'); // shared warmth
  assert.equal(brainHero(watchman.lines[4], 'Object'), 'Future'); // not Some

  const orchard = understandWholeAudio([
    'The old orchard had stopped bearing fruit.',
    'Then the keeper brought forty hives between the trees.',
    'Within one spring, the branches were heavy again.',
    'But the spray that killed the pests also silenced the bees.',
    'The farmers argued through the whole summer.',
    'The orchard bloomed, and so did the truce.',
  ]);
  assert.equal(orchard.lines[0].feltEmotion, 'sad');
  assert.equal(subjectsForCaption(orchard.lines[0].caption)[0].kind, 'orchard');
  assert.equal(subjectsForCaption(orchard.lines[1].caption)[0].kind, 'bee'); // hives plural
  assert.equal(orchard.lines[2].feltEmotion, 'joy');
  assert.equal(orchard.lines[3].feltEmotion, 'sad'); // silenced bees
  assert.equal(orchard.lines[4].feltEmotion, 'urgent'); // argued all summer
  assert.equal(orchard.lines[5].feltEmotion, 'joy');

  const vault = understandWholeAudio([
    'Deep inside a mountain, a vault holds a million seeds.',
    'A seed is small, but it remembers the whole harvest.',
  ]);
  assert.equal(subjectsForCaption(vault.lines[0].caption)[0].kind, 'vault');
  assert.equal(brainHero(vault.lines[1], 'Object'), 'Seed'); // -ed noun, not verb; not Remembers/Object
});

test('blind cartographer/eclipse/mushroom/kite/ferry: event emotion, honest hero, own subject, BGM follows', () => {
  const carto = understandWholeAudio([
    'The cartographer drew the coastline from memory, one bay at a time.',
    'Then the river changed its course and swallowed the old road.',
    'Every map in the drawer was suddenly wrong.',
    'She walked the new banks for a winter, measuring each bend.',
    'By spring the town trusted her lines again, and children traced them with their fingers.',
  ]);
  assert.equal(carto.lines[0].concept, null); // from memory = skill, not Memory theme
  assert.equal(brainHero(carto.lines[0], 'Object'), 'Cartographer'); // not Bay
  assert.equal(subjectsForCaption(carto.lines[0].caption)[0].kind, 'map'); // not mangrove
  assert.equal(carto.lines[1].feltEmotion, 'fear');
  assert.equal(carto.lines[2].feltEmotion, 'sad');
  assert.ok(!subjectsForCaption(carto.lines[3].caption).some(s => s.kind === 'winter')); // duration winter, not glacier
  assert.equal(carto.lines[4].feltEmotion, 'joy');
  assert.ok(carto.sections.length > 2);

  const eclipse = understandWholeAudio([
    'At noon the sky went dark over the harbour.',
    'Birds fell silent and the temperature dropped like evening.',
    'For two minutes the corona burned around a black coin.',
    'People who had never spoken held each other and cheered.',
    'Then the light returned, ordinary and astonishing at once.',
  ]);
  assert.equal(eclipse.lines[0].feltEmotion, 'wonder');
  assert.equal(subjectsForCaption(eclipse.lines[0].caption)[0].kind, 'eclipse');
  assert.equal(eclipse.lines[1].concept, null); // fell silent is an event
  assert.equal(brainHero(eclipse.lines[1], 'Object'), 'Birds');
  assert.equal(subjectsForCaption(eclipse.lines[2].caption)[0].kind, 'eclipse'); // not clock
  assert.equal(eclipse.lines[3].feltEmotion, 'joy');
  assert.equal(bgmPlanFor(eclipse.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-ambient-glass');

  const mushroom = understandWholeAudio([
    'In the cellar, the mushroom farmer kept the air damp and still.',
    'One contaminated shelf could ruin the whole harvest.',
    'She burned the bad trays before the spores could spread.',
    'Weeks later, white caps pushed through the straw in rows.',
    'The market paid double, and she hired her brother back.',
  ]);
  assert.equal(brainHero(mushroom.lines[0], 'Object'), 'Mushroom'); // not Cellar
  assert.equal(subjectsForCaption(mushroom.lines[0].caption)[0].kind, 'mushroom');
  assert.equal(mushroom.lines[1].feltEmotion, 'fear'); // bare harvest is not joy
  assert.equal(brainHero(mushroom.lines[1], 'Contaminated'), 'Shelf');
  assert.equal(mushroom.lines[2].feltEmotion, 'urgent');
  assert.equal(brainHero(mushroom.lines[2], 'Bad'), 'Trays');
  assert.equal(brainHero(mushroom.lines[3], 'Weeks'), 'Caps');
  assert.equal(mushroom.lines[4].feltEmotion, 'joy');
  assert.ok(mushroom.sections.length > 2);

  const kite = understandWholeAudio([
    'The kite festival filled the sky with paper dragons.',
    'A gust snapped the string of the biggest kite.',
    'It drifted over the rooftops while the crowd gasped.',
    'A boy on a bicycle chased its shadow through the lanes.',
    'He caught it in the temple yard, and everyone applauded.',
  ]);
  assert.equal(subjectsForCaption(kite.lines[0].caption)[0].kind, 'kite'); // festival is not market
  assert.equal(kite.lines[1].feltEmotion, 'fear');
  assert.equal(kite.lines[2].feltEmotion, 'fear');
  assert.equal(kite.lines[4].feltEmotion, 'joy');
  assert.notEqual(bgmPlanFor(kite.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-cinematic-rise');

  const ferry = understandWholeAudio([
    'The ferry captain crossed the strait in fog so thick the bow vanished.',
    'He listened for the bell buoy instead of trusting his eyes.',
    'Passengers held their breath as a cargo ship sounded its horn.',
    'The harbour lights appeared one by one through the grey.',
    'Nobody cheered, but every face on deck was smiling.',
  ]);
  assert.equal(ferry.lines[0].feltEmotion, 'fear');
  assert.equal(ferry.lines[2].feltEmotion, 'fear');
  assert.equal(brainHero(ferry.lines[3], 'By'), 'Harbour'); // preposition is not a hero
  assert.equal(ferry.lines[4].feltEmotion, 'joy'); // smiling, despite nobody cheered
  assert.ok(ferry.sections.length > 1);
});

test('blind glassblower/tide-mill/radio/fire-lookout/conservator: eyebrow variety, BGM follows arc, honest hero', () => {
  const glass = understandWholeAudio([
    'In the furnace room, the glassblower gathered a blob of molten glass.',
    'One breath too hard and the thin bubble would burst.',
    'She turned the pipe slowly, shaping a vase no wider than a fist.',
    'When it cooled, the blue glass caught the morning light.',
    'The shopkeeper placed it in the window, and strangers stopped to look.',
  ]);
  assert.equal(brainEyebrow(glass.lines[0], 'ROOM GLASSBLOWER'), 'THE FURNACE ROOM'); // place frame, not noun pile
  assert.equal(glass.lines[2].comparison, null); // no wider than a fist = measure, not versus
  assert.equal(brainHero(glass.lines[3], 'Blue'), 'Light'); // colour is not the hero
  assert.equal(glass.lines[4].feltEmotion, 'wonder'); // strangers stopped to look, not urgent
  assert.notEqual(bgmPlanFor(glass.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-lofi-focus');

  const tide = understandWholeAudio([
    'The tide mill only worked when the sea was leaving.',
    'Twice a day, the trapped water rushed through the wheel.',
    'If the gate jammed, the whole village waited for flour.',
    'One spring tide tore the gate from its hinges.',
    'They rebuilt it stronger, and the wheel turned for another century.',
  ]);
  assert.equal(brainHero(tide.lines[0], 'Sea'), 'Tide'); // main noun before place label
  assert.equal(brainEyebrow(tide.lines[1], 'Twice'), 'TWICE A DAY');
  assert.equal(brainHero(tide.lines[2], 'Village'), 'Gate');
  assert.equal(tide.lines[3].feltEmotion, 'fear'); // gate torn away
  assert.equal(tide.lines[4].feltEmotion, 'joy'); // rebuilt, lasted a century
  assert.ok(tide.sections.length > 2);

  const radio = understandWholeAudio([
    'The radio astronomer listened to a sky no eye could see.',
    'For years the dish heard nothing but noise.',
    'Then a pulse arrived, regular as a heartbeat.',
    'Was something out there trying to speak?',
    'It was a spinning star, and the discovery changed astronomy.',
  ]);
  assert.equal(radio.lines[0].feltEmotion, 'wonder');
  assert.equal(brainEyebrow(radio.lines[1], 'DISH HEARD'), 'FOR YEARS'); // fragment rejected
  assert.equal(brainHero(radio.lines[1], 'Years'), 'Dish'); // duration is not a hero
  assert.equal(radio.lines[2].feltEmotion, 'wonder'); // pulse like a heartbeat
  assert.equal(bgmPlanFor(radio.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-ambient-glass');

  const fire = understandWholeAudio([
    'From the fire tower, the lookout scanned the dry hills.',
    'A thread of smoke rose where no chimney stood.',
    'She radioed the crew before the wind could feed it.',
    'By nightfall the fire had eaten a whole slope.',
    'Rain came at dawn, and the blackened pines steamed in silence.',
  ]);
  assert.equal(brainEyebrow(fire.lines[0], 'TOWER LOOKOUT'), 'THE FIRE TOWER');
  assert.equal(brainHero(fire.lines[1], 'Thread'), 'Smoke'); // measure of a thing
  assert.equal(fire.lines[1].feltEmotion, 'fear');
  assert.equal(brainEyebrow(fire.lines[3], 'FIRE EATEN'), 'BY NIGHTFALL');
  assert.equal(fire.lines[4].feltEmotion, 'joy'); // rain after fire
  assert.ok(fire.sections.length > 2);

  const paper = understandWholeAudio([
    'The conservator lifted the torn letter with tweezers.',
    'Every fold threatened to crumble into dust.',
    'Under her brush, a name appeared that history had forgotten.',
    "The family wept when they read their grandfather's last words.",
    'Now the letter rests in glass, safe for another hundred years.',
  ]);
  assert.equal(paper.lines[2].feltEmotion, 'wonder'); // forgotten name surfaces
  assert.notEqual(brainHero(paper.lines[3], 'Wept'), 'Wept'); // verb is not a hero
  assert.equal(brainHero(paper.lines[4], 'Now'), 'Letter');
  // Eyebrows vary by story: five stories, no single template set.
  const eyebrows = [glass, tide, radio, fire, paper]
    .map(b => b.lines.map(l => brainEyebrow(l, 'Object')).join('|'));
  assert.equal(new Set(eyebrows).size, 5);
  // BGM gain breathes with section intensity, not one flat gain.
  const plan = bgmPlanFor(fire.lines.map(l => l.caption), [4, 4, 4, 4, 4])!;
  assert.ok(new Set(plan.sections.map(s => s.gain)).size > 1);
});

test('blind beekeeper/blacksmith/glacier/puppeteer/seed-librarian: event emotion, honest hero, own art, BGM follows arc', () => {
  const bee = understandWholeAudio([
    'The beekeeper opened the hive before the sun touched the orchard.',
    'Inside, the frames were heavy with honey, but the queen was missing.',
    'Without a queen, the colony would dwindle within weeks.',
    'She searched every frame twice, her gloves sticky and her heart sinking.',
    'On the last frame, the queen walked calmly across the comb.',
    'The bees settled, and the whole orchard seemed to breathe again.',
  ]);
  assert.equal(brainHero(bee.lines[0], 'Sun'), 'Beekeeper'); // time-marker sun is not the subject
  assert.equal(bee.lines[1].feltEmotion, 'sad');
  assert.equal(brainHero(bee.lines[1], 'Frames'), 'Queen'); // contrast clause carries the news
  assert.equal(bee.lines[2].feltEmotion, 'fear');
  assert.equal(bee.lines[4].feltEmotion, 'joy');
  assert.equal(brainHero(bee.lines[4], 'Frame'), 'Queen'); // opener is where, not what
  assert.notEqual(subjectsForCaption(bee.lines[3].caption)[0].kind, 'depth'); // heart sinking is not depth

  const smith = understandWholeAudio([
    'The blacksmith heated the iron until it glowed like a small sun.',
    'One wrong strike could crack the blade she had shaped all morning.',
    'Sparks jumped across the dark forge with every hammer blow.',
    'She quenched the steel, and steam swallowed her hands.',
    'When the steam cleared, the edge rang clear and true.',
    'The farmer who ordered it smiled and paid her twice the price.',
  ]);
  assert.equal(smith.lines[0].feltEmotion, 'wonder');
  assert.equal(brainHero(smith.lines[0], 'Sun'), 'Blacksmith'); // simile sun is not the subject
  assert.equal(smith.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(smith.lines[1], 'Wrong'), 'Blade');
  assert.equal(subjectsForCaption(smith.lines[0].caption)[0].kind, 'forge');
  assert.equal(smith.lines[4].feltEmotion, 'joy');
  assert.equal(bgmPlanFor(smith.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-ambient-glass');

  const glacier = understandWholeAudio([
    'The guide roped the climbers together before they stepped onto the glacier.',
    'Beneath the snow, hidden crevasses waited like open mouths.',
    'A crack split the silence, and the rope snapped tight.',
    'Nobody moved while the ice groaned under their boots.',
    'Step by step, they crossed to solid rock as the light failed.',
    'That night, safe in the hut, they laughed until the tea went cold.',
  ]);
  assert.equal(glacier.lines[1].feltEmotion, 'fear');
  assert.notEqual(brainHero(glacier.lines[1], 'Beneath'), 'Beneath');
  assert.equal(brainHero(glacier.lines[2], 'Silence'), 'Crack'); // literal silence is not the concept
  assert.equal(glacier.lines[2].concept, null);
  assert.equal(subjectsForCaption(glacier.lines[2].caption)[0].kind, 'crevasse');
  assert.equal(glacier.lines[5].feltEmotion, 'joy');
  assert.equal(bgmPlanFor(glacier.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-cinematic-rise');

  const puppet = understandWholeAudio([
    'The puppeteer carved the little wooden fox from a single block of pine.',
    'Its painted eyes made children in the front row hold their breath.',
    'Halfway through the show, one string tangled and the fox froze mid-leap.',
    'The audience went quiet, and her hands trembled behind the curtain.',
    'She improvised a dance, and the fox bowed instead of jumping.',
    'The children cheered louder than they had all evening.',
  ]);
  assert.equal(puppet.lines[1].feltEmotion, 'wonder'); // breath held at a show, not danger
  assert.equal(puppet.lines[2].feltEmotion, 'fear');
  assert.equal(puppet.lines[3].feltEmotion, 'fear');
  assert.equal(puppet.lines[4].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(puppet.lines[0].caption)[0].kind, 'puppet');
  assert.equal(bgmPlanFor(puppet.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-warm-studio');

  const seeds = understandWholeAudio([
    'The seed librarian lent packets of tomato seeds to anyone who asked.',
    'Borrowers promised to return seeds from their strongest plants.',
    'One dry summer, almost nobody brought anything back.',
    'The drawers stood nearly empty, and she feared the collection was ending.',
    'Then a school class arrived with jars of seeds they had saved together.',
    'By spring, the library was fuller than it had ever been.',
  ]);
  assert.equal(subjectsForCaption(seeds.lines[0].caption)[0].kind, 'seedlibrary');
  assert.equal(seeds.lines[2].feltEmotion, 'sad');
  assert.equal(brainHero(seeds.lines[2], 'Back'), 'Summer');
  assert.equal(seeds.lines[3].feltEmotion, 'sad'); // feared ending is sad, not Fear concept
  assert.equal(brainHero(seeds.lines[3], 'Fear'), 'Drawers');
  assert.equal(seeds.lines[5].feltEmotion, 'joy');
  assert.equal(bgmPlanFor(seeds.lines.map(l => l.caption), [4, 4, 4, 4, 4])!.trackId, 'track-warm-studio');
  // Five stories, BGM beds not one flat lofi for all.
  const beds = [bee, smith, glacier, puppet, seeds]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 3, beds.join(','));
});

test('blind round: midwife/subway/glacier/chess/debt event emotion and honest heroes', () => {
  const debt = understandWholeAudio([
    'He borrowed a little each month, and the interest quietly ate his wages.',
    'Soon the debt was heavier than the house it was meant to save.',
    'He sold his motorbike and paid one coin at a time for six years.',
    'The day the last coin fell, he slept without fear for the first time.',
  ]);
  assert.equal(debt.lines[0].concept?.name, 'Debt'); // interest eating wages is not Growth
  assert.equal(debt.lines[0].feltEmotion, 'sad');
  assert.equal(debt.lines[3].feltEmotion, 'joy'); // relief, negated fear not pictured
  assert.notEqual(debt.lines[3].concept?.name, 'Fear');
  const chess = understandWholeAudio([
    'She was only nine when she beat the champion in eleven moves.',
    'The hall went silent, then exploded in applause.',
    'Her father had taught her on a board made of cardboard and bottle caps.',
  ]);
  assert.equal(chess.lines[0].feltEmotion, 'wonder');
  assert.equal(chess.lines[1].feltEmotion, 'joy'); // exploded in applause, not fear
  assert.equal(brainHero(chess.lines[2], '?'), 'Father'); // made of cardboard -> not Of
  const glacier = understandWholeAudio([
    'The ice that fed this valley for ten thousand years is vanishing.',
    'Yet they plant trees along the banks, hoping the water remembers.',
  ]);
  assert.equal(glacier.lines[0].feltEmotion, 'sad'); // vanishing sustenance is loss
  assert.equal(brainHero(glacier.lines[1], '?'), 'Trees'); // planted thing, not Banks
  const midwife = understandWholeAudio([
    'Then a thin cry filled the small room, and everyone laughed through tears.',
  ]);
  assert.equal(brainHero(midwife.lines[0], '?'), 'Cry'); // thin is an adjective
});

test('blind round: ice/perfume/station/luthier/cable event emotion, honest heroes, own art', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const ice = understandWholeAudio([
    'In the freezing hall, the sculptor carved a swan from a single block of ice.',
    'One warm afternoon could melt a week of her work.',
    'The swan\u2019s neck was thinner than her wrist, and the crowd held its breath.',
    'A crack ran through the wing before the judges arrived.',
    'She repaired it with snow and water, and the swan glittered under the lights.',
  ]);
  assert.equal(brainHero(ice.lines[0], 'Hall'), 'Swan'); // carved thing, not the room
  assert.equal(ice.lines[1].feltEmotion, 'fear'); // fragile work one afternoon from ruin
  assert.equal(brainHero(ice.lines[1], 'Afternoon'), 'Work');
  assert.equal(ice.lines[2].feltEmotion, 'wonder'); // crowd held breath survives smoothing
  assert.equal(brainHero(ice.lines[2], 'Neck'), 'Swan');
  assert.equal(ice.lines[4].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(ice.lines[0].caption)[0].kind, 'icesculpture');

  const perfume = understandWholeAudio([
    'The perfumer kept three hundred tiny bottles in a dark wooden cabinet.',
    'One drop too much of jasmine could drown every other scent.',
    'For years she chased the smell of rain on hot earth.',
    'The formula failed again, and the whole batch turned bitter.',
    'Then a stranger stopped her in the street and asked what she was wearing.',
  ]);
  assert.equal(brainHero(perfume.lines[1], 'Drop'), 'Scent');
  assert.equal(perfume.lines[2].feltEmotion, 'wonder'); // longing chased, not pursuit urgency
  assert.equal(perfume.lines[3].feltEmotion, 'sad');
  assert.equal(perfume.lines[4].feltEmotion, 'wonder'); // recognised by a stranger
  assert.equal(subjectsForCaption(perfume.lines[0].caption)[0].kind, 'perfume');
  assert.equal(subjectsForCaption(perfume.lines[2].caption)[0].kind, 'perfume'); // not rain

  const station = understandWholeAudio([
    'Every night the stationmaster announced the last train to the empty platform.',
    'The timetable had not changed in forty years.',
    'One foggy evening, no train came, and the passengers began to shout.',
    'He walked the tracks with a lantern, listening for the rails to sing.',
    'At midnight the train rolled in slowly, and the platform cheered.',
  ]);
  assert.equal(station.lines[2].feltEmotion, 'urgent');
  assert.equal(station.lines[3].feltEmotion, 'wonder');
  assert.equal(subjectsForCaption(station.lines[1].caption)[0].kind, 'station');

  const luthier = understandWholeAudio([
    'The violin maker tapped the spruce and listened for a hidden flaw.',
    'Good wood must dry for ten years before it can sing.',
    'A single careless cut could silence the instrument forever.',
    'His hands shook as he carved the scroll, the hardest curve of all.',
    'When the bow first touched the strings, the room seemed to breathe.',
  ]);
  assert.equal(brainHero(luthier.lines[1], 'Before'), 'Wood');
  assert.equal(brainHero(luthier.lines[2], 'Careless'), 'Instrument');
  assert.equal(luthier.lines[2].feltEmotion, 'fear');
  assert.equal(luthier.lines[4].feltEmotion, 'wonder');
  assert.equal(subjectsForCaption(luthier.lines[0].caption)[0].kind, 'violin');

  const cable = understandWholeAudio([
    'Deep under the ocean, a cable no thicker than a garden hose carries the internet.',
    'A ship\u2019s anchor can snap it and silence a whole country.',
    'Engineers haul the broken cable up from four kilometers down.',
    'In the storm, the deck pitched and the repair nearly failed.',
    'By dawn the signal returned, and millions of messages flowed again.',
  ]);
  assert.equal(brainHero(cable.lines[0], 'Internet'), 'Cable'); // carrier, not cargo
  assert.equal(brainHero(cable.lines[1], 'Ship'), 'Anchor');
  assert.equal(brainHero(cable.lines[2], 'Kilometers'), 'Cable');
  assert.equal(cable.lines[1].feltEmotion, 'urgent');
  assert.equal(cable.lines[3].feltEmotion, 'fear');
  assert.equal(cable.lines[4].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(cable.lines[0].caption)[0].kind, 'cable');
  const beds = [ice, perfume, station, luthier, cable]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(',')); // all five land joy/wonder; section gains differ
});

test('blind round: falconer/waller/noodle/avalanche/typewriter — event emotion, honest heroes, own art', () => {
  const falcon = understandWholeAudio([
    'The falconer raised the young hawk on a leather glove in the cold dawn.',
    'One loose knot could send the bird into the winter wind forever.',
    'For weeks the hawk refused the glove and stared at the open sky.',
    'Then one morning it folded its wings and dropped like a stone to her fist.',
    'The whole field gasped, and the falconer laughed with relief.',
  ]);
  assert.equal(falcon.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(falcon.lines[1], 'Object'), 'Knot'); // loose is adjective
  assert.equal(falcon.lines[2].feltEmotion, 'sad');
  assert.equal(falcon.lines[3].feltEmotion, 'wonder');
  assert.equal(brainHero(falcon.lines[3], 'Stone'), 'Wings'); // simile is not hero
  assert.equal(brainHero(falcon.lines[4], 'Object'), 'Falconer'); // field is collective
  assert.equal(subjectsForCaption(falcon.lines[0].caption)[0].kind, 'falcon');

  const wall = understandWholeAudio([
    'The dry-stone waller rebuilt the collapsed wall without a drop of mortar.',
    'Every stone had to lock against its neighbours or the rain would push it out.',
    'His grandfather had laid the same wall when the road was still dirt.',
    'One wrong stone could bring the whole winter of work down in a night.',
    'By spring the wall stood straight, and lambs sheltered in its shadow.',
  ]);
  assert.equal(wall.lines[0].feltEmotion, 'calm'); // repair, not disaster
  assert.equal(brainHero(wall.lines[0], 'Object'), 'Waller'); // not Mortar/Stone
  assert.equal(wall.lines[4].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(wall.lines[0].caption)[0].kind, 'stonewall');

  const noodle = understandWholeAudio([
    'At the night market, the noodle seller stretched dough into a hundred strands.',
    'Steam rose around her hands while the queue grew longer than the alley.',
    'A single snapped strand could ruin the rhythm of the whole stall.',
    'Her daughter counted coins and slipped extra greens into every bowl.',
    'When the rain came, strangers crowded under her awning and shared the bench.',
  ]);
  assert.equal(brainHero(noodle.lines[1], 'Object'), 'Steam'); // not Longer
  assert.equal(noodle.lines[4].feltEmotion, 'joy'); // shared shelter, not rain urgency
  assert.equal(subjectsForCaption(noodle.lines[1].caption)[0].kind, 'noodlestall');

  const avalanche = understandWholeAudio([
    'The avalanche forecaster dug into the snowpack before the lifts opened.',
    'A weak layer hidden under fresh snow could slide without any warning.',
    'She closed the slope while skiers shouted at the rope in anger.',
    'That afternoon the mountain released the slope exactly where she had marked.',
    'Nobody was buried, and the town slept without fear that night.',
  ]);
  assert.equal(avalanche.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(avalanche.lines[1], 'Object'), 'Layer'); // weak is adjective
  assert.equal(avalanche.lines[2].concept, null); // others' anger is not the theme
  assert.equal(brainHero(avalanche.lines[3], 'Object'), 'Slope'); // not Afternoon
  assert.equal(subjectsForCaption(avalanche.lines[1].caption)[0].kind, 'avalanche');

  const typewriter = understandWholeAudio([
    'The typewriter repairer kept ribbons for machines older than the town hall.',
    'One bent key could silence a letter in every word a poet wrote.',
    'He listened to each carriage return like a doctor listening to a chest.',
    'The last factory had closed, and parts arrived only from attics and auctions.',
    'When the old machine typed its first clean page, the owner wept with joy.',
  ]);
  assert.equal(typewriter.lines[3].feltEmotion, 'sad');
  assert.equal(typewriter.lines[4].feltEmotion, 'joy'); // wept with joy is joy
  assert.equal(subjectsForCaption(typewriter.lines[0].caption)[0].kind, 'typewriter');
  const beds = [falcon, wall, noodle, avalanche, typewriter]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: neon/bell/thatcher/shipwreck/lift — event emotion, honest heroes, own art', () => {
  const neon = understandWholeAudio([
    'The neon sign bender heated the glass tube until it glowed soft orange.',
    'One breath too strong could burst the thin glass across her bench.',
    'She bent the letter R three times before the curve finally matched.',
    'When the sign flickered on, the whole street turned pink and gold.',
    'The cafe owner laughed and said the corner felt alive again.',
  ]);
  assert.equal(brainHero(neon.lines[1], 'Object'), 'Glass'); // thing at risk, not Breath
  assert.equal(brainHero(neon.lines[2], 'Object'), 'Letter'); // not Times
  assert.equal(neon.lines[3].feltEmotion, 'wonder');
  assert.equal(subjectsForCaption(neon.lines[0].caption)[0].kind, 'neon');

  const bell = understandWholeAudio([
    'The bell founder poured molten bronze into the clay mould at dawn.',
    'If the metal cooled too fast, a hidden crack could ruin the bell.',
    'For a week the mould sat silent while the village waited below.',
    'When they struck the bell, its first note rolled over the rooftops.',
    'Old women wept, because the tower had been voiceless for fifty years.',
  ]);
  assert.equal(brainHero(bell.lines[2], 'Object'), 'Mould'); // not Week
  assert.equal(bell.lines[3].feltEmotion, 'wonder');
  assert.equal(bell.lines[4].feltEmotion, 'joy'); // tears at a voice returning
  assert.equal(subjectsForCaption(bell.lines[0].caption)[0].kind, 'bellfoundry'); // not pottery

  const thatch = understandWholeAudio([
    'The thatcher combed bundles of reed on the cottage roof each spring.',
    'A single loose bundle could let the winter rain into the bedroom.',
    'His ladder creaked above the garden where hens scratched below.',
    'By evening the new roof glowed gold and the cottage looked young again.',
    'The family lit the stove and listened to rain patter harmlessly above.',
  ]);
  assert.equal(thatch.lines[1].feltEmotion, 'fear');
  assert.equal(thatch.lines[3].feltEmotion, 'joy');
  assert.equal(thatch.lines[4].feltEmotion, 'joy'); // rain kept out is relief
  assert.equal(subjectsForCaption(thatch.lines[0].caption)[0].kind, 'thatch');

  const wreck = understandWholeAudio([
    'The shipwreck diver followed the anchor chain down into green darkness.',
    'Her torch found a teacup still sitting upright on the silt.',
    'One wrong kick could cloud the water and hide the way back.',
    'Inside the cabin, a piano waited with its lid open like a mouth.',
    'She surfaced slowly, carrying only photographs and a strange quiet.',
  ]);
  assert.equal(wreck.lines[1].feltEmotion, 'wonder');
  assert.equal(brainHero(wreck.lines[2], 'Object'), 'Water'); // not Kick
  assert.equal(brainHero(wreck.lines[3], 'Object'), 'Piano'); // not Cabin
  assert.equal(brainHero(wreck.lines[4], 'Object'), 'Photographs'); // not Strange
  assert.equal(subjectsForCaption(wreck.lines[3].caption)[0].kind, 'shipwreck');

  const lift = understandWholeAudio([
    'The lift engineer climbed the old tower shaft with a bag of brass keys.',
    'The cage had stopped between floors with an old man humming inside.',
    'One frayed cable could drop the cage before the brakes caught it.',
    'She eased the wheel by hand until the cage sighed level with the door.',
    'The old man stepped out, bowed, and offered her a peppermint.',
  ]);
  assert.equal(lift.lines[1].feltEmotion, 'urgent'); // someone stopped between floors
  assert.equal(lift.lines[2].feltEmotion, 'fear');
  assert.equal(lift.lines[3].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(lift.lines[0].caption)[0].kind, 'liftcage'); // not home
  const beds = [neon, bell, thatch, wreck, lift]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: balloon/cobbler/calligrapher/window/piano — event emotion, honest heroes, own art', () => {
  const balloon = understandWholeAudio([
    'Before sunrise she fired the burner and the great balloon rose over the fields.',
    'A sudden gust dragged the basket toward the power lines.',
    'She vented hot air and dropped fast, heart hammering.',
    'Then the wind gentled and villages drifted below like a map.',
    'She landed in a meadow to cheers from children running alongside.',
  ]);
  assert.equal(brainHero(balloon.lines[0], 'Object'), 'Balloon'); // not Burner/Farm
  assert.equal(balloon.lines[1].feltEmotion, 'fear'); // dragged toward power lines
  assert.equal(balloon.lines[1].concept, null); // power lines are literal, not Power
  assert.equal(balloon.lines[3].feltEmotion, 'wonder'); // relief turn not smoothed into fear
  assert.equal(subjectsForCaption(balloon.lines[0].caption)[0].kind, 'balloon');

  const cobbler = understandWholeAudio([
    'The old cobbler could tell a life story from a worn heel.',
    "A widow brought her husband's boots, unable to throw them away.",
    'He stitched the leather slowly, as if mending more than shoes.',
    'When she tried them on her son, she wept and smiled at once.',
    'Some repairs, he said, are really about letting go.',
  ]);
  assert.equal(cobbler.lines[0].feltEmotion, 'wonder');
  assert.equal(cobbler.lines[1].feltEmotion, 'sad');
  assert.equal(cobbler.lines[2].comparison, null); // not Slowly vs Shoes
  assert.equal(cobbler.lines[4].concept?.name, 'Letting Go');
  assert.equal(subjectsForCaption(cobbler.lines[0].caption)[0].kind, 'cobbler');

  const calli = understandWholeAudio([
    'One breath, one stroke — the calligrapher never lifts the brush mid-line.',
    'A single tremble can ruin a character she practised for years.',
    'Ink pooled where her hand had hesitated, and the scroll was spoiled.',
    'She began again on fresh paper, slower than before.',
    'This time the final stroke landed like a bird coming home.',
  ]);
  assert.equal(calli.lines[1].feltEmotion, 'fear');
  assert.equal(calli.lines[2].feltEmotion, 'sad');
  assert.equal(brainHero(calli.lines[3], 'Object'), 'Paper'); // not Fresh
  assert.equal(brainHero(calli.lines[4], 'Object'), 'Stroke'); // not Final
  assert.equal(subjectsForCaption(calli.lines[1].caption)[0].kind, 'calligraphy');

  const win = understandWholeAudio([
    'Forty floors up, the window cleaner trusts one rope and one knot.',
    'The platform swayed and his bucket swung over the street below.',
    'A gust slammed him against the glass and the rope sang tight.',
    'Inside, a child pressed her palm to his through the pane.',
    'By evening the whole tower glittered clean in the sunset.',
  ]);
  assert.equal(win.lines[0].feltEmotion, 'fear');
  assert.equal(brainHero(win.lines[0], 'Object'), 'Window'); // not Forty
  assert.equal(win.lines[3].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(win.lines[0].caption)[0].kind, 'windowcleaner');

  const piano = understandWholeAudio([
    'The piano tuner hears a single string the way you hear a name called.',
    'One note in the old hall piano had gone sour with the damp winter.',
    'He turned the pin a breath at a time until the beating stopped.',
    'Then the pianist played one chord and the room seemed to exhale.',
    'In tune at last, the piano sounded younger than its years.',
  ]);
  assert.equal(piano.lines[0].feltEmotion, 'wonder');
  assert.equal(piano.lines[1].feltEmotion, 'sad');
  assert.equal(piano.lines[4].comparison, null); // not At vs Years
  assert.equal(subjectsForCaption(piano.lines[2].caption)[0].kind, 'piano'); // pin is not a clock
  const beds = [balloon, cobbler, calli, win, piano]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: stained-glass/organ/pearl/truffle/fireworks — cause emotion, honest heroes, own art', () => {
  const glass = understandWholeAudio([
    'In the cold workshop, the stained-glass restorer lifted the cracked rose window panel onto her bench.',
    'One wrong cut could shatter the ruby glass she had waited months to match.',
    "She painted the saint's face with a brush no thicker than an eyelash.",
    'When the kiln fired, the colours deepened like embers waking.',
    'At dawn the restored window threw red and gold across the empty chapel floor.',
    'The congregation gasped as the light fell on their upturned faces.',
  ]);
  assert.equal(brainHero(glass.lines[0], 'Object'), 'Restorer'); // craftsperson, not Cracked
  assert.equal(brainHero(glass.lines[1], 'Object'), 'Glass'); // thing at risk
  assert.equal(glass.lines[2].comparison, null); // brush no thicker than eyelash is measure
  assert.equal(glass.lines[3].feltEmotion, 'wonder');
  assert.equal(glass.lines[4].feltEmotion, 'joy');
  assert.equal(glass.lines[5].feltEmotion, 'wonder'); // gasp at light, not fear
  assert.equal(subjectsForCaption(glass.lines[0].caption)[0].kind, 'stainedglass');
  assert.equal(subjectsForCaption(glass.lines[3].caption)[0].kind, 'stainedglass'); // kiln here is glass, not pottery

  const organ = understandWholeAudio([
    'High in the loft, the organ tuner crawled between pipes taller than houses.',
    'One pipe had fallen silent, and the whole chord limped without it.',
    "Dust and a dead pigeon's nest choked its wooden throat.",
    'He cleared the nest gently and eased the tuning slide by a hair.',
    'Then the great chord rolled down the nave and shook the dust from the rafters.',
    'Below, the old organist wept, hearing her instrument whole again.',
  ]);
  assert.equal(brainHero(organ.lines[0], 'Object'), 'Organ'); // not Loft
  assert.equal(organ.lines[0].comparison, null); // pipes taller than houses sizes the pipes
  assert.equal(organ.lines[1].feltEmotion, 'sad');
  assert.equal(brainHero(organ.lines[2], 'Object'), 'Nest'); // not Dust
  assert.equal(organ.lines[4].feltEmotion, 'wonder');
  assert.equal(organ.lines[5].feltEmotion, 'joy'); // wept at whole again
  assert.equal(subjectsForCaption(organ.lines[2].caption)[0].kind, 'organ'); // nest here is not warning

  const pearl = understandWholeAudio([
    'Before sunrise, the pearl diver slipped over the side of the dhow.',
    'No tank, no line, only a stone to drag her down to the oyster beds.',
    'Her ears screamed as the green water darkened around her.',
    'She prised one shell open and found a pearl like a drop of moonlight.',
    'She rose gasping, clutching the shell to her chest.',
    'That single pearl would feed her children for a year.',
  ]);
  assert.equal(brainHero(pearl.lines[0], 'Object'), 'Pearl');
  assert.equal(pearl.lines[2].feltEmotion, 'fear');
  assert.equal(brainHero(pearl.lines[3], 'Object'), 'Pearl'); // found thing, not Shell
  assert.equal(pearl.lines[3].feltEmotion, 'wonder');
  assert.equal(pearl.lines[4].feltEmotion, 'joy'); // rose gasping is relief
  assert.equal(brainHero(pearl.lines[5], 'Object'), 'Pearl'); // not Single
  assert.equal(pearl.lines[5].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(pearl.lines[3].caption)[0].kind, 'pearldiver'); // moonlight is a simile

  const truffle = understandWholeAudio([
    'In the oak woods, the truffle hunter followed his dog through the mist.',
    'The dog froze, paw raised, nose trembling over the leaf litter.',
    'One careless dig could slice the truffle and halve its worth.',
    'He knelt and brushed the soil away with his fingertips.',
    'The black truffle came up heavy and fragrant as earth after rain.',
    'By noon, chefs were bidding against each other for his basket.',
  ]);
  assert.equal(brainHero(truffle.lines[0], 'Object'), 'Truffle'); // not Oak
  assert.equal(truffle.lines[1].feltEmotion, 'wonder'); // scent found, not fear
  assert.equal(brainHero(truffle.lines[2], 'Object'), 'Truffle');
  assert.equal(truffle.lines[2].feltEmotion, 'fear');
  assert.equal(truffle.lines[4].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(truffle.lines[4].caption)[0].kind, 'truffle'); // after rain is a simile
  assert.equal(subjectsForCaption(truffle.lines[3].caption)[0].kind, 'truffle');

  const fire = understandWholeAudio([
    'In the dry shed, the fireworks maker weighed black powder by lamplight.',
    'One spark could take the roof and everyone under it.',
    'She rolled each star by hand, green, gold, and crimson.',
    'On festival night the first shell climbed, silent, into the black.',
    'It burst into a willow of gold that hung and wept light.',
    'The crowd roared as the sky bloomed again and again.',
  ]);
  assert.equal(fire.lines[1].feltEmotion, 'fear');
  assert.equal(fire.lines[2].feltEmotion, 'calm'); // rolling stars is craft
  assert.equal(fire.lines[3].feltEmotion, 'wonder'); // silent climb, not smoothed to fear
  assert.equal(brainHero(fire.lines[4], 'Object'), 'Gold'); // not Willow
  assert.equal(fire.lines[4].feltEmotion, 'wonder'); // burst of light, not explosion fear
  assert.equal(fire.lines[5].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(fire.lines[2].caption)[0].kind, 'fireworks'); // star here is not space
  const beds = [glass, organ, pearl, truffle, fire]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: origami/cheese/umbrella/archaeology/tea — cause emotion, honest heroes, own art', () => {
  const origami = understandWholeAudio([
    'In the quiet studio, the origami artist folded a single sheet into a crane.',
    'One wrong crease could tear the wing she had shaped all morning.',
    'Her fingers trembled as the paper resisted the final fold.',
    'Then the crane stood on its own, wings raised as if to fly.',
    'A child in the doorway gasped and reached out with both hands.',
    'She gave him the crane and watched his face light up.',
  ]);
  assert.equal(brainHero(origami.lines[0], 'Object'), 'Origami'); // craft, not Studio
  assert.equal(brainHero(origami.lines[1], 'Object'), 'Wing'); // thing at risk, not Crease
  assert.equal(origami.lines[2].feltEmotion, 'fear'); // trembling fingers, delicate work
  assert.equal(brainHero(origami.lines[3], 'Object'), 'Crane'); // not As
  assert.equal(origami.lines[3].feltEmotion, 'wonder'); // stood as if alive
  assert.equal(origami.lines[4].feltEmotion, 'wonder'); // gasp + reaching, not fear
  assert.equal(origami.lines[5].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(origami.lines[0].caption)[0].kind, 'origami');

  const cheese = understandWholeAudio([
    'Deep in the limestone cave, the cheese keeper turned each wheel by hand.',
    'One warm week could spoil a whole season of ageing.',
    'She brushed the rinds and listened for a hollow sound inside.',
    'The oldest wheel cracked open, rich and sharp as winter air.',
    'Farmers who had waited a year tasted it and cheered together.',
    'That single wheel would feed the village feast for a week.',
  ]);
  assert.equal(brainEyebrow(cheese.lines[0], 'Object'), 'THE LIMESTONE CAVE');
  assert.equal(cheese.lines[1].feltEmotion, 'fear'); // could spoil the season
  assert.equal(cheese.lines[3].feltEmotion, 'joy');
  assert.equal(subjectsForCaption(cheese.lines[3].caption)[0].kind, 'cheesecave'); // sharp as winter is a simile
  assert.equal(cheese.lines[5].feltEmotion, 'joy'); // would feed the feast
  assert.notEqual(brainEyebrow(cheese.lines[5], 'Object'), 'FOR A WEEK'); // duration, not a frame

  const umbrella = understandWholeAudio([
    'At the corner stall, the umbrella repairer bent the broken ribs straight.',
    'One snapped rib could leave a schoolgirl soaked by noon.',
    'He stitched the torn canopy with thread finer than hair.',
    'Rain hammered the awning while a queue of strangers shared his shelter.',
    'He opened the mended umbrella and it bloomed over them all.',
    'The girl walked home dry, twirling it like a small red sun.',
  ]);
  assert.equal(umbrella.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(umbrella.lines[2], 'Object'), 'Canopy'); // not Torn
  assert.equal(umbrella.lines[2].comparison, null); // finer than hair is measure
  assert.equal(umbrella.lines[4].feltEmotion, 'joy'); // bloomed over them
  assert.equal(brainHero(umbrella.lines[5], 'Object'), 'Girl'); // like a small red sun is a simile
  assert.equal(subjectsForCaption(umbrella.lines[5].caption)[0].kind, 'umbrella');

  const dig = understandWholeAudio([
    'In the dry trench, the archaeologist brushed dust from a buried wall.',
    'One careless trowel stroke could erase a thousand years of writing.',
    'Her heart hammered as painted letters emerged from the soil.',
    'The inscription named a queen nobody had remembered for centuries.',
    'The whole team fell silent, then erupted in cheers.',
    'That night the lost queen had her name spoken again.',
  ]);
  assert.equal(brainHero(dig.lines[0], 'Object'), 'Archaeologist'); // not Trench
  assert.equal(subjectsForCaption(dig.lines[0].caption)[0].kind, 'excavation'); // dry trench is not ocean trench
  assert.equal(brainHero(dig.lines[1], 'Object'), 'Writing');
  assert.equal(dig.lines[1].feltEmotion, 'fear'); // could erase
  assert.equal(brainHero(dig.lines[2], 'Object'), 'Letters'); // not Heart
  assert.equal(dig.lines[2].feltEmotion, 'wonder');
  assert.equal(subjectsForCaption(dig.lines[2].caption)[0].kind, 'excavation'); // heart hammered is idiom
  assert.equal(dig.lines[4].feltEmotion, 'joy'); // erupted in cheers after silence
  assert.equal(brainHero(dig.lines[5], 'Object'), 'Queen'); // not Lost
  assert.equal(dig.lines[5].feltEmotion, 'joy');

  const tea = understandWholeAudio([
    'In the tasting room, the tea blender lifted a cup to the light.',
    'One bitter leaf could ruin the blend she had balanced for months.',
    'She closed her eyes and chased a scent of apricot and smoke.',
    'The final cup sang clear, bright as morning on the hills.',
    'Buyers who had doubted her bid against each other for the lot.',
    'She poured one last cup for the old picker who taught her.',
  ]);
  assert.equal(brainHero(tea.lines[0], 'Object'), 'Tea'); // craft, not Cup
  assert.equal(subjectsForCaption(tea.lines[1].caption)[0].kind, 'teablend'); // leaf here is not forest
  assert.equal(brainHero(tea.lines[2], 'Object'), 'Scent'); // not Eyes/Apricot
  assert.equal(tea.lines[2].feltEmotion, 'wonder'); // chased a scent is longing
  assert.equal(tea.lines[3].feltEmotion, 'joy'); // cup sang clear
  assert.equal(tea.lines[4].feltEmotion, 'joy'); // bid against each other
  const beds = [origami, cheese, umbrella, dig, tea]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: cooper/bookbinder/dyer/farrier/weaver — cause emotion, honest heroes, own art, reaction inheritance', () => {
  const cooper = understandWholeAudio([
    'In the barrel yard, the cooper bent oak staves around an iron hoop.',
    'One split stave could leak a winter of cider onto the floor.',
    'He drove the hoop down with a hammer, listening for the note to change.',
    'Steam curled from the wood as the barrel closed tight as a drum.',
    'The farmer filled it and not a drop escaped the seams.',
    'By harvest, every barrel in the yard stood full and silent.',
  ]);
  assert.equal(brainHero(cooper.lines[0], 'Object'), 'Cooper'); // craft, not Yard
  assert.equal(brainHero(cooper.lines[1], 'Object'), 'Cider'); // winter of cider, not Split/Of
  assert.equal(cooper.lines[1].feltEmotion, 'fear'); // could leak
  assert.equal(cooper.lines[3].feltEmotion, 'wonder'); // steam curled, craft spectacle
  assert.equal(cooper.lines[4].feltEmotion, 'joy'); // not a drop escaped
  assert.equal(subjectsForCaption(cooper.lines[1].caption)[0].kind, 'cooper'); // a winter of cider is not a glacier
  assert.equal(subjectsForCaption(cooper.lines[3].caption)[0].kind, 'cooper'); // tight as a drum is a simile, not music
  assert.equal(subjectsForCaption(cooper.lines[5].caption)[0].kind, 'cooper'); // barrel, not harvest farm

  const binder = understandWholeAudio([
    'At the binding bench, the bookbinder sewed loose pages into signatures.',
    'One torn thread could scatter a hundred years of letters.',
    'She pressed the spine under a weight heavier than a small child.',
    'Gold leaf caught the lamp as she tooled the title by hand.',
    'The old librarian opened it and gasped at his own name inside.',
    'The book closed with a soft sigh, whole again at last.',
  ]);
  assert.equal(brainHero(binder.lines[0], 'Object'), 'Bookbinder'); // craft, not Bench
  assert.equal(brainHero(binder.lines[1], 'Object'), 'Letters'); // not Hundred
  assert.equal(binder.lines[1].feltEmotion, 'fear'); // could scatter
  assert.equal(binder.lines[2].comparison, null); // heavier than a child sizes the weight, no versus
  assert.equal(binder.lines[4].feltEmotion, 'wonder'); // gasp at his own name, not fear
  assert.equal(binder.lines[5].feltEmotion, 'joy'); // whole again
  assert.equal(subjectsForCaption(binder.lines[3].caption)[0].kind, 'bookbinder'); // gold leaf is metal, not forest

  const dyer = understandWholeAudio([
    'Beside the indigo vat, the dyer lifted the cloth into green foam.',
    'One careless splash could stain the wedding sari beyond saving.',
    'The cloth came up green, then turned blue as the air touched it.',
    'Her hands were darker than the evening sky after a week of dipping.',
    'The bride held the sari to the light and the whole room gasped.',
    'That blue would outlast the wedding, the house, and the dyer herself.',
  ]);
  assert.equal(brainEyebrow(dyer.lines[0], 'Object'), 'THE INDIGO VAT');
  assert.equal(brainHero(dyer.lines[1], 'Object'), 'Sari');
  assert.equal(dyer.lines[1].feltEmotion, 'fear'); // could stain, wedding joy must not win
  assert.equal(dyer.lines[2].feltEmotion, 'wonder'); // colour turning in air
  assert.equal(dyer.lines[3].comparison, null); // darker than sky is quality, not Hands vs Week
  assert.equal(brainHero(dyer.lines[3], 'Object'), 'Hands');
  assert.equal(dyer.lines[4].feltEmotion, 'wonder'); // room gasped at cloth in light
  assert.equal(brainHero(dyer.lines[5], 'Object'), 'Blue'); // demonstrative subject, not Dyer
  assert.equal(dyer.lines[5].feltEmotion, 'sad'); // outlast its maker
  assert.equal(subjectsForCaption(dyer.lines[1].caption)[0].kind, 'indigodyer'); // sari, not wedding

  const farrier = understandWholeAudio([
    'In the stable yard, the farrier lifted the mare’s hoof onto his knee.',
    'One nail driven wrong could lame the horse for a season.',
    'The hot shoe hissed against the hoof and sweet smoke rose.',
    'He rasped the edge smooth while the mare stood patient as stone.',
    'She trotted across the yard and the children cheered from the fence.',
    'Every step rang clean on the cobbles, sure and even.',
  ]);
  assert.equal(brainHero(farrier.lines[0], 'Object'), 'Farrier'); // craft, not Hoof/Yard
  assert.equal(brainHero(farrier.lines[1], 'Object'), 'Horse'); // could lame the horse
  assert.equal(farrier.lines[1].feltEmotion, 'fear');
  assert.equal(brainHero(farrier.lines[2], 'Object'), 'Shoe'); // not Hot
  assert.equal(farrier.lines[2].feltEmotion, 'wonder'); // hot shoe hissing is craft, not fire alarm
  assert.equal(subjectsForCaption(farrier.lines[3].caption)[0].kind, 'farrier'); // patient as stone: no health/mountain
  assert.equal(brainHero(farrier.lines[4], 'Object'), 'Children'); // reaction actor, not Yard

  const weaver = understandWholeAudio([
    'By the river bank, the basket weaver soaked willow rods until they bent.',
    'One brittle rod could snap and unravel a day of weaving.',
    'Her thumbs pressed each weft tighter than the last.',
    'The basket rose in her lap, round as a moon and light as breath.',
    'A market woman filled it with mangoes and it held without a creak.',
    'She carried it home on her head, proud as a queen with a crown.',
  ]);
  assert.equal(brainEyebrow(weaver.lines[0], 'Object'), 'THE RIVER BANK');
  assert.equal(brainHero(weaver.lines[0], 'Object'), 'Basket'); // place opener is where, not what
  assert.equal(subjectsForCaption(weaver.lines[0].caption)[0].kind, 'basketweaver'); // river bank holds no money
  assert.equal(weaver.lines[1].feltEmotion, 'fear'); // could snap/unravel
  assert.equal(brainHero(weaver.lines[3], 'Object'), 'Basket'); // round as a moon is a simile
  assert.equal(weaver.lines[3].feltEmotion, 'wonder');
  assert.equal(brainHero(weaver.lines[4], 'Object'), 'Woman'); // market woman, not Market
  assert.ok(!subjectsForCaption(weaver.lines[4].caption).some(s => s.kind === 'market'));
  assert.equal(weaver.lines[5].feltEmotion, 'joy');

  // Reaction/continuation lines inherit the established craft
  // subject in the bridge instead of drawing generic people.
  const mkScene = (caption: string, i: number) => ({ id: `r${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const subjectOf = (caps: string[], at: number) =>
    enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes[at].elements
      .filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | ');
  assert.match(subjectOf(farrier.lines.map(l => l.caption), 4), /Farrier/); // children cheered -> horseshoe, not people
  assert.match(subjectOf(binder.lines.map(l => l.caption), 4), /Bookbinder/); // librarian gasped -> book
  assert.match(subjectOf(weaver.lines.map(l => l.caption), 4), /Basket weaver/); // filled it with mangoes -> basket
  assert.match(subjectOf(weaver.lines.map(l => l.caption), 5), /Basket weaver/); // carried it home -> basket, not home object
  assert.match(subjectOf([
    'In the quiet studio, the origami artist folded a single sheet into a crane.',
    'A child in the doorway gasped and reached out with both hands.',
  ], 1), /Origami/); // child gasped -> crane, not people

  const beds = [cooper, binder, dyer, farrier, weaver]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: saddler/milliner/locksmith/ropemaker/sweep — cause emotion, honest heroes, own art, meaning eyebrows', () => {
  const saddler = understandWholeAudio([
    "In the saddler's workshop, the smell of leather and beeswax hung in the warm air.",
    'She cut the hide in one slow curve, following the chalk line she had drawn at dawn.',
    'One careless stitch could split the girth strap and throw a rider at a gallop.',
    'She held the finished saddle up to the window and the tooling caught the light like water.',
    'The old horseman settled into it, grinned, and said it felt made for his bones alone.',
    'A good saddle, she said, should outlast the horse, the rider, and the hands that made it.',
  ]);
  assert.equal(saddler.lines[0].feltEmotion, 'calm'); // work opener, not sad on 'hung'
  assert.equal(brainEyebrow(saddler.lines[0], 'Object'), 'THE WORKSHOP');
  assert.equal(brainHero(saddler.lines[1], 'Object'), 'Hide'); // cut the hide, not Chalk
  assert.equal(saddler.lines[2].feltEmotion, 'fear'); // could split/throw
  assert.equal(brainEyebrow(saddler.lines[2], 'Object'), 'ONE WRONG MOVE'); // meaning, not rotated template
  assert.equal(saddler.lines[3].feltEmotion, 'wonder'); // tooling caught the light
  assert.equal(saddler.lines[4].feltEmotion, 'joy'); // grin payoff not smoothed into sad neighbours
  assert.equal(subjectsForCaption(saddler.lines[3].caption)[0].kind, 'saddler'); // saddle, not window home object

  const milliner = understandWholeAudio([
    'Every spring the milliner steamed felt over a kettle until it softened like cloth.',
    'She blocked the crown on a wooden form older than the shop itself.',
    'One second too long in the steam could shrink the felt and ruin the whole shape.',
    'When she pinned the feather, the plain hat suddenly stood tall and proud.',
    'The bride tried it on, turned to the mirror, and laughed out loud with delight.',
    'Fashions change every year, but a hat made by hand remembers the head it was made for.',
  ]);
  assert.equal(brainHero(milliner.lines[2], 'Object'), 'Felt'); // could shrink the felt, not Steam
  assert.equal(milliner.lines[3].feltEmotion, 'wonder');
  assert.equal(milliner.lines[3].concept, null); // a hat standing proud is not the theme of Pride
  assert.equal(subjectsForCaption(milliner.lines[1].caption)[0].kind, 'milliner');

  const locksmith = understandWholeAudio([
    'At midnight the locksmith knelt before a door that had not opened in forty years.',
    'He listened to the tumblers the way a doctor listens to a chest.',
    'One wrong turn of the pick could snap inside the lock and seal the room forever.',
    'Then came a small clean click, and the whole corridor seemed to breathe again.',
    'Inside, the family found the letters they thought the fire had taken.',
    'Every lock, he said, is only a question waiting for a patient answer.',
  ]);
  assert.equal(brainHero(locksmith.lines[2], 'Object'), 'Lock'); // could snap inside the lock, not Turn
  assert.equal(brainHero(locksmith.lines[3], 'Object'), 'Click'); // not Clean
  assert.equal(locksmith.lines[4].feltEmotion, 'joy'); // letters thought burnt, found
  assert.equal(locksmith.lines[5].concept, null); // waiting/patient descriptor is not Patience theme
  assert.equal(brainHero(locksmith.lines[5], 'Object'), 'Lock');
  assert.ok(!subjectsForCaption(locksmith.lines[5].caption).some(s => s.kind === 'health')); // patient answer, no hospital

  const ropemaker = understandWholeAudio([
    'In the long ropewalk, the ropemaker walked backwards, feeding hemp into the spinning wheel.',
    'Three strands twisted together held more than any single strand ever could.',
    'One frayed fibre could unravel the whole length under a ship\'s full strain.',
    'He tested the finished coil and it sang under his hands, tight and even.',
    'The harbour crew hauled on it together and the great ship eased away from the quay.',
    'A rope is trust you can hold, strand by strand.',
  ]);
  assert.equal(ropemaker.lines[1].feltEmotion, 'calm'); // process line not lifted by bright neighbours
  assert.equal(ropemaker.lines[3].feltEmotion, 'wonder'); // coil sang under his hands
  assert.equal(brainHero(ropemaker.lines[4], 'Object'), 'Ship'); // not Harbour
  assert.equal(subjectsForCaption(ropemaker.lines[4].caption)[0].kind, 'ropemaker'); // hauled on it, not open sea

  const sweep = understandWholeAudio([
    'Before sunrise the chimney sweep climbed onto the cold roof with his brush and rods.',
    'He worked the brush down the flue, listening for the scrape of soot and brick.',
    'One cracked flue could let the winter fire creep into the roof timbers unseen.',
    'When the soot fell at last, daylight poured down the chimney in a grey waterfall.',
    'That evening the family lit the hearth and the whole cottage glowed warm and safe.',
    'Nobody sees the sweep\'s work, he said, until the fire draws clean and true.',
  ]);
  assert.equal(sweep.lines[0].feltEmotion, 'calm'); // cold roof work opener, not sad
  assert.equal(brainHero(sweep.lines[0], 'Object'), 'Sweep');
  assert.equal(sweep.lines[2].feltEmotion, 'fear'); // could creep into timbers
  assert.equal(subjectsForCaption(sweep.lines[2].caption)[0].kind, 'sweep'); // winter fire is not a glacier
  assert.equal(sweep.lines[3].feltEmotion, 'wonder'); // daylight poured down
  assert.equal(sweep.lines[4].feltEmotion, 'joy'); // hearth glowed warm and safe
  assert.equal(brainHero(sweep.lines[5], 'Object'), 'Fire'); // not Work

  // Reaction lines inherit the established craft in the bridge.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const subjectOf = (caps: string[], at: number) =>
    enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes[at].elements
      .filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | ');
  assert.match(subjectOf(milliner.lines.map(l => l.caption), 4), /Milliner/); // bride tried it on -> hat, not wedding
  assert.match(subjectOf(locksmith.lines.map(l => l.caption), 4), /Locksmith/); // family found letters -> lock, not people
  assert.match(subjectOf(saddler.lines.map(l => l.caption), 4), /Saddler/); // horseman grinned -> saddle

  const beds = [saddler, milliner, locksmith, ropemaker, sweep]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.trackId);
  assert.ok(new Set(beds).size >= 2, beds.join(','));
});

test('blind round: coppersmith/wheelwright/sailmaker/broom/tinsmith — incidental quality words, own art, payoff BGM lift', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const copper = understandWholeAudio([
    "In the coppersmith's yard, she hammered a flat copper disc over a wooden stake.",
    'One strike too hard could thin the copper until it split at the rim.',
    'She raised the bowl a little at a time, turning it brave and bright in the firelight.',
    'By the window, the finished jug caught the morning and threw it back in gold.',
    'The cook filled it with water, lifted it, and laughed because it poured without a drip.',
    'Good copper, she said, remembers every hammer blow and still holds its shape.',
  ]);
  assert.equal(brainHero(copper.lines[0], 'Object'), 'Coppersmith'); // craft, not Yard
  assert.equal(brainHero(copper.lines[1], 'Object'), 'Copper'); // could thin the copper
  assert.equal(copper.lines[1].feltEmotion, 'fear');
  assert.equal(copper.lines[2].concept, null); // brave bowl is not Courage the theme
  assert.equal(copper.lines[3].feltEmotion, 'wonder'); // jug threw morning back
  assert.notEqual(brainEyebrow(copper.lines[3], 'Object'), 'THE WINDOW');
  assert.equal(copper.lines[4].feltEmotion, 'joy'); // poured without a drip
  assert.equal(brainHero(copper.lines[5], 'Object'), 'Copper'); // not Hammer
  assert.ok(copper.sections.some(s => ['joy','wonder'].includes(s.emotion) && s.from <= 4 && s.to >= 4)); // single payoff lifts BGM, not merged into calm
  assert.equal(subjectsForCaption(copper.lines[3].caption).length, 1); // window context not drawn behind craft

  const wheel = understandWholeAudio([
    "At the wheelwright's bench, he fitted oak spokes into the hub of a cart wheel.",
    'One loose spoke could let the whole wheel wobble and throw the cart on the hill.',
    'He shrank the iron tyre in water, and steam burst up around his patient hands.',
    'The horse stamped beside the cart while he tapped the last spoke home.',
    'When the wheel rolled true down the lane, the children ran cheering beside it.',
    'A wheel, he said, is only strong when every spoke shares the load.',
  ]);
  assert.equal(brainHero(wheel.lines[0], 'Object'), 'Wheelwright'); // not Bench
  assert.equal(wheel.lines[2].feltEmotion, 'wonder'); // steam burst is craft, not fear
  assert.equal(brainHero(wheel.lines[3], 'Object'), 'Spoke'); // not Horse
  assert.ok(!subjectsForCaption(wheel.lines[3].caption).some(s => s.kind === 'animal')); // horse is context
  assert.equal(wheel.lines[4].feltEmotion, 'joy'); // rolled true
  assert.ok(wheel.sections.some(s => s.emotion === 'joy' && s.from <= 4 && s.to >= 4));

  const sail = understandWholeAudio([
    'In the sail loft, the sailmaker sewed broad canvas panels with waxed twine.',
    'One weak seam could tear open when the winter gale hit the harbour.',
    'She worked a brave curve into the sail so the wind would fill it cleanly.',
    'The captain hoisted it at dawn and the canvas bellied, white against the sky.',
    'The boat leaned, gathered speed, and the crew shouted as spray flew over the bow.',
    'A good sail, she said, does not fight the wind, it asks the wind for help.',
  ]);
  assert.equal(subjectsForCaption(sail.lines[1].caption)[0].kind, 'sailmaker'); // winter gale is not a glacier
  assert.equal(sail.lines[2].concept, null); // brave curve is not Courage
  assert.equal(brainHero(sail.lines[2], 'Object'), 'Sail'); // not Curve
  assert.equal(brainHero(sail.lines[3], 'Object'), 'Canvas'); // not Captain
  assert.equal(sail.lines[3].feltEmotion, 'wonder');
  assert.equal(sail.lines[4].feltEmotion, 'joy'); // gathered speed, crew shouted

  const broom = understandWholeAudio([
    'By the cottage door, the broom maker bound birch twigs around a hazel handle.',
    'One loose binding could scatter the twigs across the yard at the first sweep.',
    'She trimmed the broom flat, curious fingers testing every springy tip.',
    'The widow swept her step clean and found the lost key shining in the dust.',
    'She held the key up, wept with relief, and hugged the broom like a friend.',
    'Even a broom, the maker said, can bring back what a house has lost.',
  ]);
  assert.equal(brainHero(broom.lines[3], 'Object'), 'Key'); // found the lost key, not Widow
  assert.equal(broom.lines[3].feltEmotion, 'joy');
  assert.equal(broom.lines[4].feltEmotion, 'joy'); // wept with relief

  const tin = understandWholeAudio([
    "In the tinsmith's shop, he folded a sheet of tin into a lantern with a glass door.",
    'One sharp edge could slice a thumb and ruin the careful fold.',
    'He soldered the seams, wise hands moving slower than the melting wire.',
    'That night the lantern glowed in the stable window while snow pressed against the glass.',
    'The farmer found the lost lamb by its light and carried it home through the snow.',
    'Tin is cheap, he said, but a steady light is not.',
  ]);
  assert.equal(brainHero(tin.lines[0], 'Object'), 'Tinsmith'); // not Shop
  assert.equal(tin.lines[2].concept, null); // wise hands are not Wisdom the theme
  assert.equal(tin.lines[2].comparison, null); // slower than wire is measure
  assert.equal(tin.lines[3].feltEmotion, 'wonder'); // lantern glowed against snow
  assert.equal(brainHero(tin.lines[4], 'Object'), 'Lamb'); // found the lost lamb, not Farmer
  assert.equal(tin.lines[4].feltEmotion, 'joy');
  assert.ok(tin.sections.some(s => ['joy','wonder'].includes(s.emotion) && s.from <= 4 && s.to >= 4));

  // Every line keeps its own craft art in the bridge: product,
  // risk and reaction lines inherit, context never rides behind.
  const mkScene = (caption: string, i: number) => ({ id: `c${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [brain, label] of [[copper, /Coppersmith/], [wheel, /Wheelwright/], [broom, /Broom maker/], [tin, /Tinsmith/]] as const)
    for (const labels of labelsOf(brain.lines.map(l => l.caption)))
      assert.match(labels, label);
  assert.match(labelsOf(sail.lines.map(l => l.caption))[1], /Sailmaker/);
  const beds = [copper, wheel, sail, broom, tin]
    .map(b => bgmPlanFor(b.lines.map(l => l.caption), b.lines.map(() => 4))!.sections.map(s => s.emotion).join(','));
  for (const bed of beds) assert.ok(/joy|wonder/.test(bed), bed); // bright payoff lift in every BGM plan
});

test('blind round: mosaicist/hedge-layer/gilder/quarry/olive press — cause emotion, honest heroes, own art, bright landing bed', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    mosaic: [
      'In the old bathhouse, the mosaicist pressed tiny glass cubes into wet lime.',
      'She sorted the blue tesserae by shade, from deep sea to pale morning.',
      "One careless thumb could shift a whole row and spoil the saint's face.",
      'For weeks the dove on the wall had no eye, and visitors whispered.',
      'Then she set one black cube in place and the dove seemed to look back.',
      'The children gasped and reached toward the wall as if it might fly.',
      'By winter the bathhouse glowed, and strangers came just to stand beneath it.',
    ],
    hedge: [
      'Along the lane, the hedge-layer cut each hazel stem almost through.',
      'He bent the living rods over and wove them between the stakes.',
      'One cut too deep could kill the stem and leave a gap for the sheep.',
      'His grandfather had laid this same hedge when the lane was mud.',
      'In spring, green shoots rose along the bent rods like a second hedge.',
      'Lambs sheltered in its lee while the wind combed the field beyond.',
      'A hedge laid well, he said, outlives the hands that laid it.',
    ],
    gilder: [
      'In the quiet workshop, the gilder breathed on the size to wake its tack.',
      "He lifted gold leaf thinner than a moth's wing on a squirrel brush.",
      "One draught from the door could fold the leaf and waste a day's gold.",
      'The picture frame waited dull beside the window, smelling of rabbit glue.',
      'Leaf by leaf, the carved roses caught the light and began to burn.',
      "The widow who brought it wept to see her husband's frame shining again.",
      'It looked, she said, the way it had on their wedding morning.',
    ],
    quarry: [
      'High in the marble quarry, the cutter listened to the stone before he drilled.',
      'He marked a line of holes and drove the wedges in, one tap each.',
      'One hidden vein could split the block wrong and waste a month of work.',
      'The mountain groaned softly as the crack travelled through the white stone.',
      'Then the great slab sighed and settled apart, clean as a page turning.',
      'It would become a cathedral step, worn smooth by feet not yet born.',
      'He chalked his mark on it, small, where no one would ever see.',
    ],
    olive: [
      'At the olive press, the miller crushed the harvest under the great stone wheel.',
      'Green paste spread on fibre mats, and the press began its slow squeeze.',
      "One rancid batch could turn the whole village's oil bitter.",
      'She tasted from the first thin stream and held her breath.',
      'Then the oil ran gold and peppery, and she laughed with relief.',
      'Neighbours arrived with jars and bread to taste the new season.',
      'On warm bread, that first oil tasted like the whole year turning kind.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not sea/stained-glass/stone-wall/bookbinder/mountain/pressure.
  assert.equal(subjectsForCaption(stories.mosaic[1])[0].kind, 'mosaic'); // deep sea is a shade
  assert.equal(subjectsForCaption(stories.mosaic[2]).length, 1); // saint's face is not stained glass beside mosaic
  assert.equal(subjectsForCaption(stories.hedge[5])[0].kind, 'hedgelayer'); // lambs are not a stone wall/farm
  assert.equal(subjectsForCaption(stories.gilder[1])[0].kind, 'gilder'); // gold leaf here is not bookbinding
  assert.equal(subjectsForCaption(stories.quarry[3])[0].kind, 'quarry'); // crack in white stone, not mountain/transport
  assert.equal(subjectsForCaption(stories.olive[0])[0].kind, 'olivepress'); // press is not pressure/mountain
  // Event emotion by cause, not flat calm / urgent / sad.
  assert.equal(brains.hedge.lines[2].feltEmotion, 'fear'); // could kill the stem
  assert.equal(brains.hedge.lines[4].feltEmotion, 'wonder'); // shoots rose
  assert.equal(brains.hedge.lines[5].feltEmotion, 'joy'); // sheltered in its lee
  assert.equal(brains.hedge.lines[6].feltEmotion, 'sad'); // outlives the hands
  assert.equal(brains.gilder.lines[2].feltEmotion, 'fear'); // could fold/waste
  assert.equal(brains.gilder.lines[4].feltEmotion, 'wonder'); // began to burn with light
  assert.equal(brains.gilder.lines[5].feltEmotion, 'joy'); // wept at shining again
  assert.equal(brains.mosaic.lines[4].feltEmotion, 'wonder'); // seemed to look back
  assert.equal(brains.mosaic.lines[6].feltEmotion, 'wonder'); // glowed, strangers came — not urgent, not winter
  assert.equal(brains.quarry.lines[3].feltEmotion, 'fear'); // crack travelled
  assert.equal(brains.quarry.lines[4].feltEmotion, 'wonder'); // settled apart clean
  assert.equal(brains.olive.lines[2].feltEmotion, 'fear'); // could turn bitter
  assert.equal(brains.olive.lines[6].feltEmotion, 'joy'); // tasted kind
  // Honest heroes: not Along/High/Said/Wing/Picture/Tap/Bread.
  assert.equal(brainHero(brains.hedge.lines[0], 'Object'), 'Hedge');
  assert.equal(brainHero(brains.gilder.lines[1], 'Object'), 'Leaf');
  assert.equal(brainHero(brains.gilder.lines[3], 'Object'), 'Frame');
  assert.equal(brainHero(brains.gilder.lines[6], 'Object'), 'Wedding');
  assert.equal(brainHero(brains.quarry.lines[1], 'Object'), 'Wedges');
  assert.equal(brainHero(brains.olive.lines[6], 'Object'), 'Oil');
  assert.notEqual(brainHero(brains.quarry.lines[0], 'Object'), 'High');
  // Risk eyebrows name the risk for the new risk verbs too.
  for (const [k, i] of [['hedge', 2], ['gilder', 2], ['olive', 2]] as const)
    assert.equal(brainEyebrow(brains[k].lines[i], 'Object'), 'ONE WRONG MOVE');
  // Bright wonder+joy section is labelled by its majority (joy
  // plucks, not wonder pads), and a calm plurality no longer
  // keeps the lofi bed when the story lands bright.
  assert.ok(brains.gilder.sections.some(s => s.emotion === 'joy' && s.from <= 5 && s.to >= 6));
  assert.equal(bgmPlanFor(stories.gilder, stories.gilder.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.olive, stories.olive.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.mosaic, stories.mosaic.map(() => 4))!.trackId, 'track-ambient-glass');
  // Every line keeps its own craft art in the bridge.
  const mkScene = (caption: string, i: number) => ({ id: `m${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.mosaic, /Mosaic/], [stories.hedge, /Laid hedge/],
    [stories.gilder, /Gilder/], [stories.quarry, /Marble quarry/], [stories.olive, /Olive press/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind round: clogmaker/net mender/printmaker/hurdle/sign painter — cause emotion, honest heroes, own art, bright bed over sad legacy', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    clog: [
      'In the alder grove, the clogmaker split a green log along its grain.',
      'He hollowed each sole with a spoon knife, shaving curls thinner than paper.',
      'One hidden knot could split the sole and waste a week of seasoning.',
      'His father had worn clogs on these same wet fields, and nobody wears them now.',
      'Then the leather upper settled over the wood and the pair stood ready, patient as horses.',
      'The miller tried them on the cobbles and laughed at the clean wooden clatter.',
      'A good pair, he said, will outlast the feet that first dance in them.',
    ],
    net: [
      'On the harbour wall, the net mender spread the torn mesh across her knees.',
      'She knotted twine diamond by diamond, following the pattern her thumbs knew.',
      'One missed mesh could unravel under a full catch and lose the whole night.',
      'The boat that tore it had belonged to her brother, lost three winters ago.',
      'At dawn she held the net to the light and every diamond shone even.',
      'The crew hauled it aboard cheering, and the first cast came up silver with fish.',
      'A mended net, she said, remembers every hand that kept it whole.',
    ],
    print: [
      'In the north-light studio, the printmaker carved her linoleum block backwards.',
      'She rolled black ink thin across the raised lines, listening for the tacky hiss.',
      'One slip of the gouge could gouge the white of the moon and ruin the edition.',
      "The press had been her teacher's, and his chair still stood empty beside it.",
      'She peeled the paper back slowly and the harbour appeared, white gulls over black water.',
      'The gallery owner gasped and bought the first print before it had dried.',
      'Every copy after that carried the same held breath of the peeling.',
    ],
    hurdle: [
      'Along the coppice edge, the hurdle maker drove ash stakes into the soft ground.',
      'He wove hazel withies in and out, twisting each rod to lock the weave.',
      'One brittle withy could snap and spring the whole panel loose.',
      'Farmers once ordered a hundred a year; now the phone rarely rings for hurdles.',
      'When the last rod twisted home, the panel stood springy and strong as a gate.',
      'Lambs pushed against it all spring and it never gave an inch.',
      'It will rot back into the field it guarded, and that, he said, is honest work.',
    ],
    sign: [
      'Above the bakery door, the sign painter chalked her letters on the bare board.',
      'She loaded the brush and pulled each stroke in one breath, gold over deep green.',
      'One trembling edge could wobble the whole name and spoil a week of gilding.',
      'The old sign had faded until regulars found the shop by smell alone.',
      'At noon the gold caught the sun and the street seemed to read itself aloud.',
      'Children pointed up and spelled the name out, letter by letter, shouting.',
      'A painted name, she said, keeps a shop alive long after its painters rest.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not farm/lighthouse/boat/moon/chair/phone/lock/café/gilder.
  assert.equal(subjectsForCaption(stories.clog[3])[0].kind, 'clogmaker');
  assert.equal(subjectsForCaption(stories.net[0])[0].kind, 'netmender');
  assert.equal(subjectsForCaption(stories.print[2])[0].kind, 'printmaker');
  assert.equal(subjectsForCaption(stories.hurdle[3])[0].kind, 'hurdlemaker');
  assert.equal(subjectsForCaption(stories.sign[0])[0].kind, 'signpainter');
  assert.equal(subjectsForCaption(stories.sign[2])[0].kind, 'gilder'); // gilding alone is context; bridge inheritance below keeps the sign
  // Event emotion by cause: sad decline after fear is sad (own
  // section, not fear music), wonder reveal, joy payoff, risk fear.
  for (const k of Object.keys(stories)) {
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.ok(['wonder', 'joy'].includes(brains[k].lines[4].feltEmotion), k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    // Sad-legacy / calm close must not flatten the bed to lofi
    // when the middle lifted bright.
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
  }
  assert.equal(brains.print.lines[5].feltEmotion, 'joy'); // gasped and bought, not fear
  // Honest heroes: not North/Winters/Gallery/Farmers/Rod/Leather/
  // Crew/Miller/Pattern/Lines/Edge/Shop/Father/Children/Sun/Moon.
  assert.equal(brainHero(brains.print.lines[0], 'Object'), 'Printmaker');
  assert.equal(brainHero(brains.net.lines[3], 'Object'), 'Brother');
  assert.equal(brainHero(brains.print.lines[5], 'Object'), 'Print');
  assert.equal(brainHero(brains.hurdle.lines[3], 'Object'), 'Hurdles');
  assert.equal(brainHero(brains.hurdle.lines[4], 'Object'), 'Panel');
  assert.equal(brainHero(brains.clog.lines[4], 'Object'), 'Pair');
  assert.equal(brainHero(brains.net.lines[5], 'Object'), 'Cast');
  assert.equal(brainHero(brains.clog.lines[5], 'Object'), 'Clatter');
  assert.equal(brainHero(brains.net.lines[1], 'Object'), 'Twine');
  assert.equal(brainHero(brains.print.lines[1], 'Object'), 'Ink');
  assert.equal(brainHero(brains.sign.lines[2], 'Object'), 'Name');
  assert.equal(brainHero(brains.print.lines[2], 'Object'), 'Edition');
  assert.equal(brainHero(brains.sign.lines[3], 'Object'), 'Sign');
  assert.equal(brainHero(brains.clog.lines[3], 'Object'), 'Clogs');
  assert.equal(brainHero(brains.sign.lines[5], 'Object'), 'Name');
  assert.equal(brainHero(brains.sign.lines[4], 'Object'), 'Gold'); // caught sun is light, not Sun
  // Scene-frame eyebrows from the line itself.
  assert.equal(brainEyebrow(brains.net.lines[0], 'Object'), 'THE HARBOUR WALL');
  assert.equal(brainEyebrow(brains.hurdle.lines[0], 'Object'), 'THE COPPICE EDGE');
  assert.equal(brainEyebrow(brains.print.lines[0], 'Object'), 'THE STUDIO');
  // Every line keeps its own craft art in the bridge: legacy,
  // product, risk and reaction lines inherit the established craft.
  const mkScene = (caption: string, i: number) => ({ id: `n${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.clog, /Clogmaker/], [stories.net, /Net mender/],
    [stories.print, /Printmaker/], [stories.hurdle, /Hurdle maker/], [stories.sign, /Sign painter/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind round: paper marbler/canal lock/flint knapper/soap/glove — would-risk, gone-quiet legacy, reveal, well received, own art, bright bed', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    marbler: [
      'In the shallow tray, the paper marbler floated colours on thickened water.',
      'She drew a comb through blue and ochre until feathers opened across the surface.',
      'One greasy fingerprint would push the pattern apart and leave a bare scar.',
      'Her mother had marbled endpapers for a bindery that closed twenty years ago.',
      'When she lifted the sheet, a whole peacock garden seemed to bloom on it.',
      'The stationer held it to the window and ordered fifty sheets on the spot.',
      'No two sheets ever match, and that is why people keep them.',
    ],
    lock: [
      'At the top lock, the keeper wound the paddle gear before the first boat arrived.',
      'Water boiled up through the culvert and lifted the narrowboat inch by inch.',
      'One gate left unsealed would drain the pound and strand every boat below.',
      'His cottage had stood empty since the canal company stopped paying a keeper.',
      'By noon the boat rose level with the towpath, ducks paddling beside its hull.',
      'Children on the bridge waved as the gates swung wide and the boat glided through.',
      'He still walks the towpath each evening, listening for leaks in the dark.',
    ],
    flint: [
      'Under the hawthorn, the flint knapper turned a grey nodule in his palm.',
      'He struck with an antler billet and a long flake peeled away like a leaf.',
      'One blow landing too steep would shatter the core he had shaped all morning.',
      'Nobody in the village hunts with stone now, though his grandfather did.',
      'At last the edge caught the light, sharper than the knife in his pocket.',
      'A museum curator paid him for the blade and asked him to teach her students.',
      'The waste flakes at his feet tell the same story as cliffs a thousand years old.',
    ],
    soap: [
      'In the back kitchen, the soap maker stirred lye into warm olive oil.',
      'She watched for the trace, when the spoon left ribbons on the surface.',
      'One splash of raw lye would burn her wrist and spoil the whole batch.',
      "Her grandmother's recipe book had swollen pages and a smell of lavender.",
      'Six weeks later she cut the loaf and found a swirl of gold through every bar.',
      'Neighbours queued at the gate, sniffing the bars and filling their baskets.',
      'A bar that cures slowly, she said, lasts longest by the sink.',
    ],
    glove: [
      'At the long bench, the glove maker stretched kid leather over a wooden hand.',
      'She stitched each finger seam with stitches smaller than grains of rice.',
      'One seam pulled too tight would split when the wearer made a fist.',
      'The last glove shop in the town had closed before she was born.',
      'When the singer pulled the gloves on, they fitted like a second skin.',
      'She flexed her fingers on stage and the audience burst into applause.',
      'Good gloves, the maker said, should be forgotten while they are worn.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not farm/home/sport/boat/key/village/school/olive/food/singer.
  assert.equal(subjectsForCaption(stories.marbler[0])[0].kind, 'papermarbler');
  assert.equal(subjectsForCaption(stories.lock[1])[0].kind, 'canallock');
  assert.equal(subjectsForCaption(stories.flint[0])[0].kind, 'flintknapper');
  assert.equal(subjectsForCaption(stories.soap[0])[0].kind, 'soapmaker');
  assert.equal(subjectsForCaption(stories.glove[4])[0].kind, 'glovemaker');
  assert.ok(!subjectsForCaption(stories.marbler[6]).some(s => s.kind === 'sport')); // ever match is agreement
  assert.ok(!subjectsForCaption(stories.glove[1]).some(s => s.kind === 'food')); // rice is a measure
  for (const k of Object.keys(stories)) {
    // 'Would' risk is fear; decline/memory after fear is its own
    // quiet/sad section, not fear music; reveal wonder, payoff joy.
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.ok(['sad', 'calm'].includes(brains[k].lines[3].feltEmotion), k);
    assert.ok(!brains[k].sections.some(s => s.emotion === 'fear' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    // Wonder+joy lift: joy payoff gets bright plucks, not wonder pads.
    assert.ok(brains[k].sections.some(s => s.from <= 4 && s.to >= 5 && /bright/.test(s.bgm.mood)), k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
  }
  assert.equal(brainEyebrow(brains.flint.lines[3], 'Object'), 'GONE QUIET');
  assert.equal(brainEyebrow(brains.soap.lines[3], 'Object'), 'KEPT FROM BEFORE');
  assert.equal(brainEyebrow(brains.soap.lines[6], 'Object'), 'IN HER WORDS');
  assert.equal(brainEyebrow(brains.marbler.lines[6], 'Object'), 'NEVER THE SAME');
  // A trailing place noun after a modifier is part of the frame.
  const bakery = understandWholeAudio(['Above the bakery door, the sign painter chalked her letters on the bare board.']);
  assert.equal(brainEyebrow(bakery.lines[0], 'Object'), 'THE BAKERY DOOR');
  // Honest heroes: not Greasy/Blow/Splash/Village/Museum/Waste/
  // Antler/Finger/Fingers/Memory. Meant-to-be-forgotten is no concept.
  assert.equal(brainHero(brains.marbler.lines[2], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.lock.lines[2], 'Object'), 'Pound');
  assert.equal(brainHero(brains.flint.lines[2], 'Object'), 'Core');
  assert.equal(brainHero(brains.soap.lines[2], 'Object'), 'Batch');
  assert.equal(brainHero(brains.flint.lines[3], 'Object'), 'Stone');
  assert.equal(brainHero(brains.flint.lines[5], 'Object'), 'Blade');
  assert.equal(brainHero(brains.flint.lines[6], 'Object'), 'Flakes');
  assert.equal(brainHero(brains.flint.lines[1], 'Object'), 'Flake');
  assert.equal(brainHero(brains.glove.lines[1], 'Object'), 'Seam');
  assert.equal(brainHero(brains.glove.lines[5], 'Object'), 'Applause');
  assert.equal(brainHero(brains.glove.lines[6], 'Object'), 'Gloves');
  assert.equal(brains.glove.lines[6].concept, null);
  // Every line keeps its own craft art in the bridge.
  const mkScene = (caption: string, i: number) => ({ id: `q${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.marbler, /Paper marbler/], [stories.lock, /Canal lock/],
    [stories.flint, /Flint knapper/], [stories.soap, /Soap maker/], [stories.glove, /Glove maker/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind round: maple/saffron/charcoal/ice fisher/silk — conditional risk, decline places, transformation reveal, product heroes, own art, bright bed', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    maple: [
      'In the frozen sugar bush, Mara drilled a small hole and set a spile in the maple trunk.',
      'Clear sap ticked into the bucket, drop by drop, slower than a clock.',
      'If the nights stopped freezing, the sap would stop rising and the whole season would end early.',
      'Her grandfather had boiled syrup over a wood fire in a shed that now stood roofless.',
      'In the pan the thin sap turned amber and the whole sugarhouse smelled of caramel and smoke.',
      'Neighbours came with cups, tasted the first syrup, and laughed at how sweet the winter had become.',
      'Forty buckets of sap, she said, hide inside one bottle of syrup.',
    ],
    saffron: [
      'Before dawn in the purple crocus field, Leila picked each flower while it was still closed.',
      'From every bloom she pulled three red threads and laid them on a cloth to dry.',
      'If the sun opened the flowers first, the threads would fade and lose their worth.',
      'Her mother had picked beside her; now the rows beyond the wall lay untended.',
      'A pinch turned the rice gold and filled the kitchen with a smell like honey and hay.',
      'The cook tasted one grain, closed her eyes, and ordered the whole harvest.',
      'A field of flowers, she said, weighs almost nothing in the hand.',
    ],
    charcoal: [
      'On the wooded hillside, Tomas stacked split logs into a round mound and covered them with turf.',
      'He lit the centre and watched the smoke, reading the fire he could not see.',
      'If air slipped in too fast, the mound would flare and burn his charcoal to ash.',
      'His father had sold charcoal to every smith in the valley; now only one forge still ordered it.',
      'After three days he opened the mound and the black lumps rang like glass when he tapped them.',
      'The smith lit his forge with the first sack and nodded as the heat climbed white.',
      'Wood becomes light, he said, by first learning to burn slowly.',
    ],
    icefisher: [
      'On the frozen lake at first light, Anja cut a round hole and lowered her line into black water.',
      'She sat on an upturned bucket, listening to the ice tick and groan beneath her.',
      'If the ice thinned under the snow, one step could drop her into water too cold to swim.',
      'Her brother had fished this lake every winter; his hut stood empty on the far shore.',
      'Then the line tightened, and a silver fish rose flashing through the hole.',
      'She carried it home through the snow, and the whole family ate by lamplight that night.',
      'Patience, she said, is just hunger that has learned to sit still.',
    ],
    silk: [
      'In the mulberry grove, Priya gathered armfuls of leaves for the silkworms in her trays.',
      'The worms ate day and night, growing pale and fat, until they spun themselves into cocoons.',
      'If the leaves carried spray from the road, one feeding could sicken the whole tray.',
      'Her grandmother had reeled silk by hand; the old loom in the corner gathered dust.',
      'She drew one thread from a cocoon, finer than hair, and it shone as it wound onto the reel.',
      'When the cloth came off the loom, her daughter wrapped it round her shoulders and spun laughing.',
      'A moth that never flies, she said, can still dress a bride.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not glacier/clock/people/farm/food/forge/sea/village/forest/road/wedding.
  assert.equal(subjectsForCaption(stories.maple[0])[0].kind, 'maplesyrup');
  assert.equal(subjectsForCaption(stories.saffron[0])[0].kind, 'saffron');
  assert.equal(subjectsForCaption(stories.charcoal[0])[0].kind, 'charcoalburner');
  assert.equal(subjectsForCaption(stories.icefisher[0])[0].kind, 'icefisher');
  assert.equal(subjectsForCaption(stories.silk[0])[0].kind, 'silkweaver');
  assert.ok(!subjectsForCaption(stories.silk[6]).some(s => s.kind === 'wedding')); // bride is the saying's picture, not a wedding
  for (const k of Object.keys(stories)) {
    // Conditional risk is fear; a decline place after it is its
    // own sad section, not fear music; transformation reveal is
    // wonder, reaction payoff joy, bright bed not lofi.
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.ok(brains[k].sections.some(s => s.from <= 4 && s.to >= 5 && /bright/.test(s.bgm.mood)), k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
    // No bogus comparisons from slower-than/finer-than measures.
    assert.equal(brains[k].lines[1].comparison, null, k);
  }
  // Place frames: adjective places kept whole, time opener does
  // not swallow the place, dangling 'at' trimmed, pan not a place.
  assert.equal(brainEyebrow(brains.maple.lines[0], 'Object'), 'THE FROZEN SUGAR BUSH');
  assert.equal(brainEyebrow(brains.saffron.lines[0], 'Object'), 'THE PURPLE CROCUS FIELD');
  assert.equal(brainEyebrow(brains.icefisher.lines[0], 'Object'), 'THE FROZEN LAKE');
  assert.equal(brainEyebrow(brains.maple.lines[1], 'Object'), 'DROP BY DROP');
  assert.equal(brainEyebrow(brains.silk.lines[1], 'Object'), 'DAY AND NIGHT');
  // Honest heroes: product/place-left-behind over legacy and
  // reaction persons; thing at risk over the conditional agent.
  assert.equal(brainHero(brains.maple.lines[3], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.saffron.lines[3], 'Object'), 'Rows');
  assert.equal(brainHero(brains.charcoal.lines[3], 'Object'), 'Charcoal');
  assert.equal(brainHero(brains.icefisher.lines[3], 'Object'), 'Hut');
  assert.equal(brainHero(brains.silk.lines[3], 'Object'), 'Silk');
  assert.equal(brainHero(brains.maple.lines[5], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.saffron.lines[5], 'Object'), 'Harvest');
  assert.equal(brainHero(brains.charcoal.lines[5], 'Object'), 'Forge');
  assert.equal(brainHero(brains.icefisher.lines[5], 'Object'), 'Family');
  assert.equal(brainHero(brains.saffron.lines[2], 'Object'), 'Threads'); // not Sun, the threat
  assert.equal(brainHero(brains.maple.lines[2], 'Object'), 'Sap');
  assert.equal(brainHero(brains.silk.lines[2], 'Object'), 'Tray');
  assert.equal(brainHero(brains.maple.lines[4], 'Object'), 'Sap'); // not Pan
  assert.equal(brainHero(brains.saffron.lines[4], 'Object'), 'Rice'); // not Pinch
  assert.equal(brainHero(brains.charcoal.lines[4], 'Object'), 'Lumps');
  assert.equal(brainHero(brains.icefisher.lines[4], 'Object'), 'Fish'); // not Line
  assert.equal(brainHero(brains.icefisher.lines[6], 'Object'), 'Patience');
  // Every line keeps its own craft art in the bridge; the concept
  // close keeps honest concept art instead of an inherited object.
  const mkScene = (caption: string, i: number) => ({ id: `r${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.maple, /Maple syrup/], [stories.saffron, /Saffron picker/],
    [stories.charcoal, /Charcoal burner/], [stories.silk, /Silk weaver/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
  const iceLabels = labelsOf(stories.icefisher);
  for (const labels of iceLabels.slice(0, 6)) assert.match(labels, /Ice fisher/);
  assert.match(iceLabels[6], /Patience concept/);
});

test('blind round: bat maker/peat cutter/lavender still/caulker/diviner — name heroes, conditional loss, decline, reveal turn, close meaning, bed by payoff', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    bat: [
      'In the willow grove by the river, Dev split a pale cleft and counted its straight grains.',
      'He pressed the blade blank in a heavy roller until the fibres closed tight.',
      'One hidden knot could split the bat the first time a fast ball struck it.',
      'His father had shaped bats for the county side; now the old press stood rusting in the corner.',
      'When he tapped the finished bat, it rang with a clean, hollow note that filled the shed.',
      'The young opener took it to the nets, middled three balls in a row, and grinned at the sound.',
      'A tree, Dev said, remembers every summer in the grain.',
    ],
    peat: [
      'On the open moor, Siobhan cut dark peat turves with a long, narrow spade.',
      'She stacked the turves in loose pyramids so the wind could dry them through.',
      'If rain settled in for a week, the whole bank would slump and the turves would never dry.',
      'Her grandmother had heated the cottage with peat; now the hearth mostly burned bought coal.',
      'By August the turves had shrunk, light as cork, and smelled faintly of honey and smoke.',
      'That winter the cottage fire burned slow and sweet, and neighbours came in just to sit by it.',
      'The bog gives its warmth twice, she said, once to the hands and once to the house.',
    ],
    lavender: [
      'In the stone stillroom above the fields, Rosa packed dried lavender heads into the copper still.',
      'Steam rose through the flowers and carried their scent down the coiled pipe, drop by drop.',
      'If the fire ran too hot, the oil would scorch and a whole summer of picking would turn bitter.',
      'Her mother had distilled for the village chemist; the chemist shop had been shut for years.',
      'The first clear drops beaded on the glass, and the whole room suddenly smelled of the hillside in July.',
      'A perfumer from the city sniffed the bottle, closed her eyes, and bought every drop Rosa had made.',
      'You cannot hurry a flower into perfume, Rosa said.',
    ],
    caulker: [
      'In the dry dock, Yusuf drove oakum into the seams of the wooden hull with a caulking iron.',
      'He sealed each seam with hot pitch, working his way along the keel plank by plank.',
      'One missed seam could let the sea pour in when the dock gates opened.',
      'His uncle had caulked fishing boats here; now most hulls that came in were steel.',
      'When the water rushed back into the dock, the old boat lifted, level and dry inside.',
      'The crew cheered from the quay as she floated free for the first time in a year.',
      'A boat is only a promise, he said, until the water believes it.',
    ],
    diviner: [
      'Across the dry farm, Elif walked slowly with a forked hazel twig held out before her.',
      'She crossed the cracked field twice, watching the twig tip for the smallest dip.',
      'If she marked the wrong spot, the family would spend its last savings drilling dry rock.',
      'Her grandfather had found three wells this way; nobody in the village trusted the twig now.',
      'Near the old fig tree the twig pulled down hard, as if something under the earth had taken hold of it.',
      'The drillers struck water at dawn, and children splashed in the first cold bucketful.',
      'The land keeps its rivers hidden, she said, but it does not keep them secret.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not rain/money/bee/mountain/farm/savings/sport/perfume.
  assert.equal(subjectsForCaption(stories.bat[0])[0].kind, 'batmaker');
  assert.equal(subjectsForCaption(stories.bat[2])[0].kind, 'batmaker');
  assert.equal(subjectsForCaption(stories.peat[0])[0].kind, 'peatcutter');
  assert.ok(!subjectsForCaption(stories.peat[2]).some(s => s.kind === 'money')); // peat bank is not a bank
  assert.ok(!subjectsForCaption(stories.peat[4]).some(s => s.kind === 'bee')); // scent of honey is not a bee
  assert.equal(subjectsForCaption(stories.lavender[0])[0].kind, 'lavenderstill');
  assert.equal(subjectsForCaption(stories.caulker[0])[0].kind, 'caulker');
  assert.equal(subjectsForCaption(stories.diviner[0])[0].kind, 'diviner');
  for (const k of Object.keys(stories)) {
    // Conditional loss is fear; decline is its own sad section,
    // not fear music; reveal is the turn (wonder), reaction the
    // payoff (joy) — not turn on legacy, payoff on reveal.
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.ok(brains[k].sections.some(s => s.from <= 4 && s.to >= 5 && /bright/.test(s.bgm.mood)), k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    // Hook heroes the craft/product, never the maker's name.
    assert.ok(!/^(Dev|Siobhan|Rosa|Yusuf|Elif)$/.test(brainHero(brains[k].lines[0], 'Object')), k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-kinetic-spark', k);
  }
  // Bed follows the payoff: joy-landing stories get the warm bed;
  // the wonder-heavy lavender story keeps the glass bed.
  assert.equal(bgmPlanFor(stories.peat, stories.peat.map(() => 4))!.trackId, 'track-warm-studio'); // neighbours gather: social joy, warm bed
  assert.equal(bgmPlanFor(stories.bat, stories.bat.map(() => 4))!.trackId, 'track-ambient-glass'); // lone grin at a sound: quiet recognition, glass bed
  assert.equal(bgmPlanFor(stories.lavender, stories.lavender.map(() => 4))!.trackId, 'track-ambient-glass');
  // Close eyebrows say what the saying means, not IN HER/HIS WORDS.
  assert.equal(brainEyebrow(brains.bat.lines[6], 'Object'), 'WHAT IT KEEPS');
  assert.equal(brainEyebrow(brains.peat.lines[6], 'Object'), 'TWICE GIVEN');
  assert.equal(brainEyebrow(brains.lavender.lines[6], 'Object'), 'IN ITS OWN TIME');
  assert.equal(brainEyebrow(brains.caulker.lines[6], 'Object'), 'THE PROMISE');
  assert.equal(brainEyebrow(brains.diviner.lines[6], 'Object'), 'WHAT IT KEEPS');
  assert.equal(brains.lavender.lines[6].feltEmotion, 'calm'); // cannot hurry is wisdom, not urgency
  // Honest heroes: not Cut/Stone/Sea/Family/Field/Room/Winter/name.
  assert.equal(brainHero(brains.bat.lines[0], 'Object'), 'Cleft');
  assert.equal(brainHero(brains.peat.lines[0], 'Object'), 'Peat');
  assert.equal(brainHero(brains.lavender.lines[0], 'Object'), 'Lavender');
  assert.equal(brainHero(brains.lavender.lines[1], 'Object'), 'Steam');
  assert.equal(brainHero(brains.caulker.lines[0], 'Object'), 'Hull');
  assert.equal(brainHero(brains.caulker.lines[2], 'Object'), 'Seam');
  assert.equal(brainHero(brains.diviner.lines[2], 'Object'), 'Savings');
  assert.equal(brainHero(brains.diviner.lines[5], 'Object'), 'Water');
  assert.equal(brainHero(brains.peat.lines[5], 'Object'), 'Fire');
  assert.equal(brainHero(brains.lavender.lines[4], 'Object'), 'Drops');
  // Place frame cuts the dangling preposition.
  assert.equal(brainEyebrow(brains.lavender.lines[0], 'Object'), 'THE STONE STILLROOM');
  // Every line keeps its own craft art in the bridge, including
  // the perfumer reaction and the named maker's closing words.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.bat, /Cricket bat maker/], [stories.peat, /Peat cutter/],
    [stories.lavender, /Lavender still/], [stories.caulker, /Dry-dock caulker/],
    [stories.diviner, /Water diviner/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind round: coracle/aurora/crane/millstone/last speaker — conditional loss, decline, reveal, payoff, third beds', async () => {
  const { subjectsForCaption } = await import('./subjectVisual');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const { bgmPlanFor } = await import('./pulseBrain');
  const stories: Record<string, string[]> = {
    coracle: [
      'On the slow river below the alder trees, Ifor bent hazel rods into the round frame of a coracle.',
      'He stretched tarred canvas over the ribs and stitched every seam with waxed thread.',
      'If a seam split on the water, the little boat would fill faster than he could paddle for the bank.',
      'His grandfather had fished from a coracle every spring; now the boathouse stood empty beside the weir.',
      'At dusk he launched it, and the coracle turned once, light as a leaf, then held steady on the current.',
      'His granddaughter climbed in laughing, and they drifted under the bridge together.',
      'A boat, he said, does not need to be big to carry a family.',
    ],
    aurora: [
      'At the Arctic research station, Mara switched off the yard lights and waited for the sky to darken.',
      'Her instruments recorded the solar wind while frost crept across the inside of the window.',
      'If cloud covered the valley that night, a whole season of readings would leave a gap no one could fill.',
      'The old station chief had watched these skies for thirty winters; his logbook lay closed on the shelf.',
      'Then green curtains rippled over the ridge, folding and unfolding faster than she could sketch them.',
      'The whole crew came out cheering into the snow, faces turned up to the light.',
      'The sky, she said, keeps its best colours for those who wait in the cold.',
    ],
    crane: [
      'Over the flooded marsh at dawn, the first cranes called from beyond the reeds.',
      'They circled twice to gain height, long necks stretched toward the southern wetlands.',
      'If the marsh dried before the young birds could fly, the flock would leave them behind.',
      'Old farmers remembered skies black with cranes; now only a thin line crossed the valley each year.',
      'Then the whole flock rose at once, wings beating in a slow wave that rolled across the water.',
      'Children on the embankment waved and shouted as the cranes passed overhead.',
      'A journey, the warden said, begins long before the first wing lifts.',
    ],
    millstone: [
      'In the flour mill above the stream, Anton lifted the runner stone and chalked its worn grooves.',
      'With a mill bill he picked each furrow deeper, tap by tap, until the pattern caught the light.',
      'If he cut too deep in one place, the stone could crack and ruin a harvest of grain.',
      'His father had dressed these stones for forty years; the spare pair leaned forgotten against the wall.',
      'When the wheel turned again, flour poured out fine as dust and warm from the grinding.',
      'The baker rubbed it between her fingers, smiled, and ordered flour for the whole winter.',
      'Bread, he said, begins with a stone that remembers how to bite.',
    ],
    language: [
      'In a hill village above the terraces, old Sita told stories in a language only she still spoke.',
      'A young linguist recorded every word, writing each sound in a notebook by lamplight.',
      'If a word was missed that winter, no book anywhere could bring its meaning back.',
      'Her sisters had answered her in that tongue; now the house stayed quiet after supper.',
      'Then her great-granddaughter repeated a whole greeting, clear and laughing, from the doorway.',
      'Neighbours gathered to hear the child, and Sita taught them the names of every star.',
      'A language, she said, lives wherever one voice answers another.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not forest/rain/train/farm/sea-wave/runner/glacier/school.
  assert.equal(subjectsForCaption(stories.coracle[0])[0].kind, 'coracle');
  assert.equal(subjectsForCaption(stories.aurora[0])[0].kind, 'aurora');
  assert.equal(subjectsForCaption(stories.crane[0])[0].kind, 'cranes');
  assert.equal(subjectsForCaption(stories.millstone[0])[0].kind, 'millstone');
  assert.equal(subjectsForCaption(stories.language[0])[0].kind, 'languagekeeper');
  assert.ok(!subjectsForCaption(stories.coracle[2]).some(s => s.kind === 'money')); // river bank holds no money
  assert.ok(!subjectsForCaption(stories.aurora[0]).some(s => s.kind === 'train')); // research station has no platform
  assert.ok(!subjectsForCaption(stories.millstone[0]).some(s => s.kind === 'runner')); // runner stone does not race
  assert.ok(!subjectsForCaption(stories.language[2]).some(s => s.kind === 'winter')); // that winter is when
  for (const k of Object.keys(stories)) {
    // Conditional flooding/left-behind/unfillable-gap/irreversible
    // loss is fear; decline is its own sad section; reveal is the
    // turn, reaction the payoff — in varied phrasing, not template.
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k); // faster-than measures are not versus heroes
  }
  assert.equal(brains.coracle.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.aurora.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.crane.lines[0].feltEmotion, 'wonder'); // first cranes calling is not fear
  assert.equal(brains.crane.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.millstone.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.millstone.lines[3].concept, null); // leaned forgotten is decline, not Memory
  // Third beds by meaning: living-sky wonder takes wonder-air,
  // a language answered by a child takes hope-rise, family and
  // livelihood payoffs keep warm marimba. Three beds, not two.
  assert.equal(bgmPlanFor(stories.aurora, stories.aurora.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.crane, stories.crane.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.language, stories.language.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.coracle, stories.coracle.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.millstone, stories.millstone.map(() => 4))!.trackId, 'track-warm-studio');
  // Honest heroes/eyebrows: not Ifor/Arctic/Southern/Runner/Hill,
  // not Valley/Line/Harvest/Father/Sisters, process is not a reveal.
  assert.equal(brainHero(brains.coracle.lines[0], 'Object'), 'Coracle');
  assert.equal(brainHero(brains.coracle.lines[1], 'Object'), 'Canvas');
  assert.equal(brainHero(brains.aurora.lines[0], 'Object'), 'Sky');
  assert.equal(brainHero(brains.aurora.lines[2], 'Object'), 'Gap');
  assert.equal(brainHero(brains.aurora.lines[3], 'Object'), 'Logbook');
  assert.equal(brainHero(brains.crane.lines[1], 'Object'), 'Wetlands');
  assert.equal(brainHero(brains.crane.lines[3], 'Object'), 'Cranes');
  assert.equal(brainHero(brains.millstone.lines[0], 'Object'), 'Stone');
  assert.equal(brainHero(brains.millstone.lines[3], 'Object'), 'Pair');
  assert.equal(brainHero(brains.millstone.lines[5], 'Object'), 'Flour');
  assert.equal(brainHero(brains.language.lines[0], 'Object'), 'Language');
  assert.equal(brainHero(brains.language.lines[4], 'Object'), 'Greeting');
  assert.equal(brainEyebrow(brains.crane.lines[0], 'Object'), 'THE FLOODED MARSH');
  assert.equal(brainEyebrow(brains.language.lines[0], 'Object'), 'THE HILL VILLAGE');
  assert.equal(brainEyebrow(brains.millstone.lines[1], 'Object'), 'BY HAND');
  assert.equal(brainEyebrow(brains.aurora.lines[1], 'Object'), 'TAKING MEASURE');
  assert.equal(brainEyebrow(brains.crane.lines[1], 'Object'), 'GAINING HEIGHT');
  assert.equal(brainEyebrow(brains.coracle.lines[6], 'Object'), 'SMALL ENOUGH');
  assert.equal(brainEyebrow(brains.aurora.lines[6], 'Object'), 'WORTH THE WAIT');
  assert.equal(brainEyebrow(brains.crane.lines[6], 'Object'), 'LONG BEFORE');
  assert.equal(brainEyebrow(brains.language.lines[6], 'Object'), 'ANSWERED BACK');
  // Every line keeps its own subject art in the bridge.
  const mkScene = (caption: string, i: number) => ({ id: `c${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.coracle, /Coracle maker/], [stories.aurora, /Aurora station/],
    [stories.crane, /Crane migration/], [stories.millstone, /Millstone dresser/],
    [stories.language, /Last speaker/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind concertina/pigeon/firefly/cave/rescue: event emotion, honest heroes, own art, beds by meaning', () => {
  const stories: Record<string, string[]> = {
    concertina: [
      'In a back room above the dance hall, Elsie opened a concertina and listened to each reed in turn.',
      'She filed the brass tongue a hair thinner, squeezed the bellows, and waited for the note to settle.',
      'If she filed too far, the reed would sing sharp for the rest of its life and no tuning could call it back.',
      'Her father had tuned for every ceilidh in the valley; now the dance hall stood empty most weekends.',
      'Then the repaired chord came up warm and even, and the whole room seemed to breathe with it.',
      'The young dancers crowded round the door, grinning, and asked her to play the first tune herself.',
      'A tune, she said, is only air that has learned where to go.',
    ],
    pigeon: [
      'Before dawn at the allotment loft, Tomas counted his racing pigeons home from the practice flight.',
      'He chalked each ring number in a notebook and checked wings for bent feathers.',
      'If a hawk took the lead bird on the long course, the rest might scatter and never find the loft.',
      'The old club had fifty lofts along the lane; now only three roofs still opened at sunrise.',
      'At noon the missing hen dropped out of a white sky, circled once, and landed square on the board.',
      'Neighbours leaned over the fence cheering while Tomas held her gently and read the ring aloud.',
      'Home, he said, is a direction a bird carries in its chest.',
    ],
    firefly: [
      'On the last warm night of June, Priya walked the meadow transect counting firefly flashes.',
      'She marked each signal on a clipboard, timing the pause between one blink and the next.',
      'If the new streetlights stayed on all summer, the males would flash in vain and no mates would answer.',
      'Her grandmother remembered meadows thick with lights; now the far field stayed dark after rain.',
      'Then, beyond the hedge, a whole drift of green sparks rose and answered each other in waves.',
      'Children from the village came running with jam jars, laughing, then let every light go again.',
      'Darkness, she said, is not empty; it is where small signals travel.',
    ],
    cave: [
      'Deep under the limestone hill, June lowered herself on a rope into a chamber no map had named.',
      'She surveyed each passage with a compass, sketching the underground river where it vanished under rock.',
      'If floodwater rose while the team was beyond the sump, the way out could close for days.',
      'Old miners had left their ladders in the shaft; now rust ate the rungs nobody climbed.',
      'Beyond a squeeze of wet stone, her lamp found a hall of white curtains dripping into a still pool.',
      'The team cheered down the rope as she called up the measurements, voice echoing off the walls.',
      'A cave, she said, keeps its rooms until someone earns the dark.',
    ],
    rescuedog: [
      'At first light on the frozen ridge, Marta clipped a bell to her search dog and sent him quartering the slope.',
      'She read the wind, marked the grid on her map, and listened for the bell to stop.',
      'If the buried walker was not found before the next snowfall, the scent would fade under fresh snow.',
      'The refuge hut had once slept twenty rescuers; now its shutters hung loose and the stove stood cold.',
      'Then the dog froze, dug frantically, and a gloved hand pushed up through the snow waving.',
      'The helicopter crew cheered as the walker was lifted, wrapped in blankets, still clutching his map.',
      'Rescue, she said, begins with a nose that refuses to give up.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  assert.equal(subjectsForCaption(stories.concertina[0])[0].kind, 'concertina');
  assert.equal(subjectsForCaption(stories.pigeon[0])[0].kind, 'pigeonloft');
  assert.equal(subjectsForCaption(stories.firefly[0])[0].kind, 'firefly');
  assert.equal(subjectsForCaption(stories.cave[0])[0].kind, 'cavesurvey');
  assert.equal(subjectsForCaption(stories.rescuedog[0])[0].kind, 'rescuedog');
  assert.ok(!subjectsForCaption(stories.pigeon[2]).some(s => s.kind === 'falcon'));
  for (const k of Object.keys(stories)) {
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k);
  }
  assert.equal(bgmPlanFor(stories.concertina, stories.concertina.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.pigeon, stories.pigeon.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.firefly, stories.firefly.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.cave, stories.cave.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.rescuedog, stories.rescuedog.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(brainHero(brains.concertina.lines[0], 'Object'), 'Concertina');
  assert.equal(brainHero(brains.concertina.lines[3], 'Object'), 'Hall');
  assert.equal(brainHero(brains.concertina.lines[5], 'Object'), 'Tune');
  assert.equal(brainHero(brains.pigeon.lines[0], 'Object'), 'Pigeons');
  assert.equal(brainHero(brains.pigeon.lines[1], 'Object'), 'Ring');
  assert.equal(brainHero(brains.pigeon.lines[2], 'Object'), 'Loft');
  assert.equal(brainHero(brains.pigeon.lines[3], 'Object'), 'Roofs');
  assert.equal(brainHero(brains.pigeon.lines[5], 'Object'), 'Ring');
  assert.equal(brainHero(brains.firefly.lines[0], 'Object'), 'Firefly');
  assert.equal(brainHero(brains.firefly.lines[1], 'Object'), 'Signal');
  assert.equal(brainHero(brains.firefly.lines[3], 'Object'), 'Field');
  assert.equal(brainHero(brains.firefly.lines[4], 'Object'), 'Sparks');
  assert.equal(brainHero(brains.firefly.lines[5], 'Object'), 'Light');
  assert.equal(brainHero(brains.cave.lines[0], 'Object'), 'Chamber');
  assert.equal(brainHero(brains.cave.lines[2], 'Object'), 'Floodwater');
  assert.equal(brainHero(brains.cave.lines[4], 'Object'), 'Curtains');
  assert.equal(brainHero(brains.cave.lines[5], 'Object'), 'Measurements');
  assert.equal(brainHero(brains.rescuedog.lines[0], 'Object'), 'Dog');
  assert.equal(brainHero(brains.rescuedog.lines[1], 'Object'), 'Grid');
  assert.equal(brainHero(brains.rescuedog.lines[3], 'Object'), 'Hut');
  assert.equal(brainHero(brains.rescuedog.lines[5], 'Object'), 'Walker');
  assert.equal(brainEyebrow(brains.concertina.lines[0], 'Object'), 'THE DANCE HALL');
  assert.equal(brainEyebrow(brains.pigeon.lines[0], 'Object'), 'THE ALLOTMENT LOFT');
  assert.equal(brainEyebrow(brains.cave.lines[0], 'Object'), 'UNDER THE LIMESTONE HILL');
  assert.equal(brainEyebrow(brains.rescuedog.lines[0], 'Object'), 'THE FROZEN RIDGE');
  assert.equal(brainEyebrow(brains.firefly.lines[1], 'Object'), 'TAKING MEASURE');
  assert.equal(brainEyebrow(brains.cave.lines[1], 'Object'), 'TAKING MEASURE');
  assert.equal(brainEyebrow(brains.concertina.lines[6], 'Object'), 'AIR THAT LEARNED');
  assert.equal(brainEyebrow(brains.pigeon.lines[6], 'Object'), 'CARRIED HOME');
  assert.equal(brainEyebrow(brains.firefly.lines[6], 'Object'), 'SMALL SIGNALS');
  assert.equal(brainEyebrow(brains.cave.lines[6], 'Object'), 'EARN THE DARK');
  assert.equal(brainEyebrow(brains.rescuedog.lines[6], 'Object'), 'REFUSES TO GIVE UP');
  const mkScene = (caption: string, i: number) => ({ id: `d${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.concertina, /Concertina tuner/], [stories.pigeon, /Racing pigeons/],
    [stories.firefly, /Firefly survey/], [stories.cave, /Cave survey/],
    [stories.rescuedog, /Rescue dog/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind telegraph/doll/leopard/lunch/foghorn: might-risk, now-decline, honest heroes, own art, beds by meaning', () => {
  const stories: Record<string, string[]> = {
    telegraph: [
      'In the signal box above the junction, Edith rested her fingers on the telegraph key and listened to the wire.',
      'She tapped out the wagon numbers slowly, spacing each group so the next station could copy it clean.',
      'If she hurried a single letter, a goods train might be sent down the wrong line in the fog.',
      'Her father had worked the same key through the war; now the wire room sat silent most nights.',
      'Then, after midnight, an answer clicked back letter by letter, and the whole board seemed to wake.',
      'The station staff crowded into the doorway applauding while Edith read the message aloud twice.',
      'A wire, she said, is only copper until somebody answers at the other end.',
    ],
    doll: [
      'Above the toy shop, Marta opened a cracked porcelain doll and laid its painted eyes on a cloth.',
      'She mixed glue with powdered china, pressed the cheek together, and held it until the seam vanished.',
      'If the repair showed, the owner might never trust the face she had loved since childhood.',
      'Her mother had mended dolls for three streets; now the little workshop took in barely one a month.',
      'When the new wig settled, the doll seemed to look up again, blue eyes bright under the lamp.',
      'The old woman who owned it laughed through tears and hugged the doll to her coat.',
      'Repair, Marta said, is giving a memory back its face.',
    ],
    leopard: [
      'On the high pasture above the village, Tenzin followed snow leopard tracks across fresh powder.',
      'He measured each print, photographed the scrape marks, and noted where the trail crossed the stream.',
      'If herders lost another goat that winter, they might set poison where the cat hunted.',
      'His grandfather had seen leopards every spring; now a whole season could pass without a sighting.',
      'At dusk the camera trap flashed, and there she stood in the frame, tail curled, staring straight out.',
      'The herders gathered round the picture grinning, and agreed to build a stronger night pen together.',
      'A wild cat, he said, survives where people leave it room to pass.',
    ],
    lunch: [
      'Before the school bell, Rosa lifted the lid on a pot of lentil soup big enough for two hundred children.',
      'She tasted for salt, stirred in greens from the garden, and counted the loaves on the rack.',
      'If the delivery van failed again, half the class might sit through lessons with empty stomachs.',
      'Her aunt had cooked for this school for thirty years; now the kitchen budget shrank every term.',
      'Then the farmers arrived unasked with crates of vegetables, and the steam rose rich and golden.',
      'Children queued with bowls held high, laughing, and came back asking for seconds.',
      'A full bowl, Rosa said, is the first lesson of the day.',
    ],
    foghorn: [
      'On the point below the cliffs, Hamish wound the foghorn mechanism and checked the air reservoir.',
      'He oiled the valve, timed the blast against his watch, and logged the pressure in a damp notebook.',
      'If the horn faltered in thick weather, a fishing boat might feel for the harbour and miss.',
      'His uncle had kept the horn sounding for forty years; now an automatic beacon did most of the work.',
      'When fog rolled in that evening, the first deep note rolled over the water and the boats answered with their bells.',
      'Crews waved from the quay next morning and left a crate of fish by his door in thanks.',
      'A warning, he said, only works if somebody keeps it ready.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not home key/train/lamp/winter/food bowls/boats/fish.
  assert.equal(subjectsForCaption(stories.telegraph[0])[0].kind, 'telegraph');
  assert.equal(subjectsForCaption(stories.doll[0])[0].kind, 'dollrepair');
  assert.equal(subjectsForCaption(stories.leopard[0])[0].kind, 'snowleopard');
  assert.equal(subjectsForCaption(stories.lunch[0])[0].kind, 'schoollunch');
  assert.equal(subjectsForCaption(stories.foghorn[0])[0].kind, 'foghorn');
  assert.ok(!subjectsForCaption(stories.leopard[0]).some(s => s.kind === 'train')); // leopard tracks are not rails
  assert.ok(!subjectsForCaption(stories.telegraph[0]).some(s => s.kind === 'home')); // a telegraph key opens no door
  for (const k of Object.keys(stories)) {
    // Might-risk is fear, now-decline its own sad section, the
    // reveal the turn, the reaction the payoff — structural, in
    // varied phrasing, not template wording.
    assert.equal(brains[k].lines[0].feltEmotion, 'calm', k); // painted eyes alone are not setup-wonder
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brains[k].lines[6].feltEmotion, 'calm', k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k); // war-as-period / since-childhood / lessons are not concepts
  }
  // Beds by meaning: signal answered glass, repair revival hope,
  // wild/coastal air wonder, social feeding warm. Four beds.
  assert.equal(bgmPlanFor(stories.telegraph, stories.telegraph.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.doll, stories.doll.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.leopard, stories.leopard.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.lunch, stories.lunch.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.foghorn, stories.foghorn.map(() => 4))!.trackId, 'track-wonder-air');
  // Honest heroes: not Signal/Porcelain/Village/Lid/Hamish, not
  // the relative, not Stronger/Wild, not Conflict/Childhood/
  // Knowledge/Love concept hijacks.
  assert.equal(brainHero(brains.telegraph.lines[0], 'Object'), 'Telegraph');
  assert.equal(brainHero(brains.telegraph.lines[3], 'Object'), 'Room');
  assert.equal(brainHero(brains.doll.lines[0], 'Object'), 'Doll');
  assert.equal(brainHero(brains.doll.lines[2], 'Object'), 'Repair');
  assert.equal(brainHero(brains.doll.lines[3], 'Object'), 'Workshop');
  assert.equal(brainHero(brains.leopard.lines[0], 'Object'), 'Leopard');
  assert.equal(brainHero(brains.leopard.lines[3], 'Object'), 'Sighting');
  assert.equal(brainHero(brains.leopard.lines[5], 'Object'), 'Pen');
  assert.equal(brainHero(brains.leopard.lines[6], 'Object'), 'Cat');
  assert.equal(brainHero(brains.lunch.lines[0], 'Object'), 'Soup');
  assert.equal(brainHero(brains.lunch.lines[2], 'Object'), 'Stomachs');
  assert.equal(brainHero(brains.lunch.lines[3], 'Object'), 'Budget');
  assert.equal(brainHero(brains.foghorn.lines[0], 'Object'), 'Foghorn');
  assert.equal(brainHero(brains.foghorn.lines[3], 'Object'), 'Beacon');
  assert.equal(brainHero(brains.foghorn.lines[6], 'Object'), 'Warning');
  assert.equal(brainEyebrow(brains.telegraph.lines[0], 'Object'), 'THE SIGNAL BOX');
  assert.equal(brainEyebrow(brains.doll.lines[0], 'Object'), 'THE TOY SHOP');
  assert.equal(brainEyebrow(brains.leopard.lines[0], 'Object'), 'THE HIGH PASTURE');
  assert.equal(brainEyebrow(brains.lunch.lines[0], 'Object'), 'BEFORE THE BELL');
  assert.equal(brainEyebrow(brains.foghorn.lines[0], 'Object'), 'THE POINT');
  assert.equal(brainEyebrow(brains.telegraph.lines[6], 'Object'), 'UNTIL ANSWERED');
  assert.equal(brainEyebrow(brains.doll.lines[6], 'Object'), 'ITS FACE BACK');
  assert.equal(brainEyebrow(brains.leopard.lines[6], 'Object'), 'ROOM TO PASS');
  assert.equal(brainEyebrow(brains.lunch.lines[6], 'Object'), 'FIRST LESSON');
  assert.equal(brainEyebrow(brains.foghorn.lines[6], 'Object'), 'KEPT READY');
  const mkScene = (caption: string, i: number) => ({ id: `e${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.telegraph, /Telegraph key/], [stories.doll, /Doll repair/],
    [stories.leopard, /Snow leopard/], [stories.lunch, /School lunch/],
    [stories.foghorn, /Foghorn keeper/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind steelpan/chair caner/sake/decoy/kaleidoscope: cause emotion, product heroes, own art, noun eyebrows', () => {
  const stories = {
    steelpan: [
      'Marlon sank the oil drum with a hammer until its face held a shallow bowl.',
      'Each dent he hammered became a note, and one wrong blow could silence it.',
      'He tapped the rim and listened, patient as a man tuning rain.',
      'When the first scale rang true, the whole yard stopped to hear it.',
      'That night the band played, and the drum that once carried oil carried the dancing crowd.',
      'Nobody dances to an oil drum, his father said, laughing, until somebody teaches it to sing.',
    ],
    chaircaner: [
      "Elena cut the broken cane from her grandmother's chair and soaked fresh strands in the sink.",
      'She wove the seat hole by hole, over and under, until her fingers ached.',
      'One snapped strand could unravel a whole afternoon of work.',
      'By evening the new seat held tight and springy as a drum skin.',
      'Her daughter sat down slowly, then bounced, grinning, and the chair held.',
      'A chair remembers every body it has carried, Elena said, and now it could carry one more.',
    ],
    sake: [
      'In the coldest month, Kenji steamed polished rice until the brewery windows fogged.',
      'He scattered koji mould over the warm grains and waited two sleepless nights.',
      'If the mash grew too warm, the whole batch would turn sour and be lost.',
      'He stirred the tank each dawn, listening to it bubble like a slow heartbeat.',
      'When he drew the first cup, it tasted of melon and snowmelt, and the brewers cheered.',
      "Rice, water, patience: that winter the brewery kept its name on the town's lips.",
    ],
    decoy: [
      'Walter carved a duck from a block of cedar, shaving the breast round as a loaf.',
      'He painted each feather by hand so the marsh light would believe it.',
      'One glossy eye set wrong, and real ducks would circle and never land.',
      'At dawn he set the decoys on black water and hid among the reeds, breath held.',
      'A mallard folded its wings and dropped beside the wooden flock, fooled completely.',
      'He never fired that morning; watching the trick work was joy enough.',
    ],
    kaleidoscope: [
      'Priya set three mirrors inside a brass tube and sealed coloured glass at one end.',
      'She turned the tube slowly and a hundred gardens bloomed and vanished.',
      'If a mirror sat a hair out of true, every pattern broke into crooked halves.',
      'Her son pressed his eye to the glass and gasped at the turning stars.',
      'Again, he begged, laughing, and she spun it once more for him.',
      'No two turns ever made the same garden, and that was the whole magic of it.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not pottery bowl/rain/noodle stall/drum/food/falcon/stars/farm.
  assert.equal(subjectsForCaption(stories.steelpan[0])[0].kind, 'steelpan');
  assert.equal(subjectsForCaption(stories.chaircaner[0])[0].kind, 'chaircaner');
  assert.equal(subjectsForCaption(stories.sake[0])[0].kind, 'sakebrewery');
  assert.equal(subjectsForCaption(stories.decoy[0])[0].kind, 'decoyduck');
  assert.equal(subjectsForCaption(stories.kaleidoscope[0])[0].kind, 'kaleidoscope');
  assert.ok(!subjectsForCaption(stories.chaircaner[3]).some(s => s.kind === 'music')); // springy as a drum skin is a simile
  assert.ok(!subjectsForCaption(stories.decoy[4]).some(s => s.kind === 'falcon')); // a mallard is not a hawk
  // Event emotion by cause: risk fear in every phrasing (could
  // silence, could unravel, would turn sour, set wrong/never
  // land, pattern broke), reveal wonder (rang true, gardens
  // bloomed, gasp at stars), payoff joy, hiding breath-held fear.
  assert.equal(brains.steelpan.lines[1].feltEmotion, 'fear');
  for (const k of ['chaircaner', 'sake', 'decoy', 'kaleidoscope'])
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
  assert.equal(brains.steelpan.lines[3].feltEmotion, 'wonder');
  assert.equal(brains.kaleidoscope.lines[1].feltEmotion, 'wonder');
  assert.equal(brains.kaleidoscope.lines[3].feltEmotion, 'wonder'); // gasp at beauty, not danger
  assert.equal(brains.decoy.lines[3].feltEmotion, 'fear'); // hid, breath held
  assert.equal(brains.decoy.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.chaircaner.lines[3].feltEmotion, 'joy'); // seat held springy under its test
  assert.equal(brains.sake.lines[5].concept, null); // patience in an ingredient list is not the theme
  assert.equal(brainEyebrow(brains.steelpan.lines[1], 'Object'), 'ONE WRONG MOVE');
  for (const k of Object.keys(stories)) {
    if (k !== 'steelpan') assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brains[k].lines[2].comparison, null, k); // similes are not comparisons
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-kinetic-spark', k);
  }
  // Beds by landing: dancing/grinning social joy warm, a mostly
  // calm brewery keeps its calm bed, wonder landings glass.
  assert.equal(bgmPlanFor(stories.steelpan, stories.steelpan.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.chaircaner, stories.chaircaner.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.sake, stories.sake.map(() => 4))!.trackId, 'track-lofi-focus');
  assert.equal(bgmPlanFor(stories.kaleidoscope, stories.kaleidoscope.map(() => 4))!.trackId, 'track-ambient-glass');
  // Honest heroes: not Marlon/Cut/It/Sleepless/Glossy/Spun/Oil/
  // Band/Daughter/Brewers/Son/Lips — the worked/product/reaction
  // object is the picture.
  assert.equal(brainHero(brains.steelpan.lines[0], 'Object'), 'Drum');
  assert.equal(brainHero(brains.steelpan.lines[1], 'Object'), 'Note');
  assert.equal(brainHero(brains.steelpan.lines[4], 'Object'), 'Drum');
  assert.equal(brainHero(brains.chaircaner.lines[0], 'Object'), 'Cane');
  assert.equal(brainHero(brains.chaircaner.lines[4], 'Object'), 'Chair');
  assert.equal(brainHero(brains.sake.lines[0], 'Object'), 'Rice');
  assert.equal(brainHero(brains.sake.lines[1], 'Object'), 'Koji');
  assert.equal(brainHero(brains.sake.lines[4], 'Object'), 'Cup');
  assert.equal(brainHero(brains.sake.lines[5], 'Object'), 'Rice');
  assert.equal(brainHero(brains.decoy.lines[2], 'Object'), 'Eye');
  assert.equal(brainHero(brains.kaleidoscope.lines[3], 'Object'), 'Stars');
  assert.equal(brainHero(brains.kaleidoscope.lines[5], 'Object'), 'Garden');
  // Noun eyebrows, not rotated BEFORE THE TURN / CLOSER / AND THEN.
  assert.equal(brainEyebrow(brains.decoy.lines[1], 'Object'), 'THE FEATHER');
  assert.equal(brainEyebrow(brains.kaleidoscope.lines[1], 'Object'), 'THE GARDENS');
  assert.equal(brainEyebrow(brains.sake.lines[1], 'Object'), 'THE KOJI');
  assert.equal(brainEyebrow(brains.kaleidoscope.lines[4], 'Object'), 'ONCE MORE');
  const mkScene = (caption: string, i: number) => ({ id: `k${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.steelpan, /Steelpan tuner/], [stories.chaircaner, /Chair caner/],
    [stories.sake, /Sake brewery/], [stories.decoy, /Decoy duck/],
    [stories.kaleidoscope, /Kaleidoscope maker/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind harp/weather vane/sundial/sailplane/eel trap: cause emotion, product heroes, own art, noun eyebrows', () => {
  const stories = {
    harp: [
      'In a room smelling of cedar, Sian bent the maple neck of a harp over a steam box.',
      'She drilled the soundboard and threaded thirty-four strings through brass eyelets, one by one.',
      'If the pillar shifted under tension, the whole frame could twist and split along the grain.',
      'Her grandfather had strung harps for the valley chapels; now most halls hired a keyboard instead.',
      'When she drew her fingers across the strings, a waterfall of notes spilled down the stairwell.',
      'The chapel choir fell silent, then asked her to play the hymn again, slower.',
      'A harp, she said, is a doorway you pluck your way through.',
    ],
    vane: [
      'Above the forge roof, Tomas cut a copper rooster for the church weather vane.',
      'He hammered the tail feathers thin and balanced the bird on a needle point.',
      'If the vane stuck facing one wind, farmers might sow before a storm they never saw coming.',
      'His father had made vanes for every barn in the parish; now satellite forecasts did the watching.',
      'At dusk the rooster swung round, creaking, and pointed straight at the rain walking over the hill.',
      'By morning the farmers had moved the hay under cover and left a jug of cider at his door.',
      'A vane, Tomas said, does not stop the weather; it teaches you to look up.',
    ],
    sundial: [
      'In a stone yard behind the abbey, Ruth carved a sundial from a slab of slate.',
      'She angled the brass gnomon to the latitude and cut the hour lines with a diamond point.',
      'If the gnomon sat a degree off, the shadow would lie about noon all summer.',
      'Her mother had set dials on garden walls across the county; now phones told the hour in every pocket.',
      'At midday the shadow crept across the stone and touched the noon line exactly as the bell rang.',
      'Visitors gathered round the slate, laughing, and set their watches by a shadow.',
      'A sundial, Ruth said, only counts the hours that shine.',
    ],
    glider: [
      'At dawn on the ridge, Jonas wheeled the sailplane out and checked each wing bolt twice.',
      'A tow rope pulled him skyward, then released, and the engine noise vanished behind him.',
      'If the thermal died over the quarry, he might sink too low to reach the home field.',
      'His instructor had flown this ridge for forty summers; now the clubhouse stood empty most weekdays.',
      'Then the variometer sang, the wing lifted, and the whole valley turned slowly beneath him like a map.',
      'He landed after three hours to cheers from the few who had waited, grinning into the wind.',
      'A glider, Jonas said, borrows its height from the sun-warmed earth.',
    ],
    eeltrap: [
      'Beside the slow river, Agatha wove a willow eel trap with a funnel mouth no wider than her fist.',
      'She baited it with crushed snails and sank it among the reeds at dusk.',
      'If the funnel gaped too wide, every eel would slip back out before morning.',
      'Her brothers had set traps along this bank as boys; now the river ran emptier each year.',
      'At first light the trap thrashed in the shallows, silver bodies coiling through the willow ribs.',
      'She kept two for the pot, freed the rest, and the neighbours came down to share the catch.',
      'A trap, Agatha said, should take only what the river can spare.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not maple syrup/rain/forge/mountain/open sea/pressure.
  assert.equal(subjectsForCaption(stories.harp[0])[0].kind, 'harp');
  assert.ok(!subjectsForCaption(stories.harp[0]).some(s => s.kind === 'maplesyrup')); // a maple neck is material
  assert.equal(subjectsForCaption(stories.vane[0])[0].kind, 'weathervane');
  assert.equal(subjectsForCaption(stories.sundial[0])[0].kind, 'sundial');
  assert.equal(subjectsForCaption(stories.glider[0])[0].kind, 'glider');
  assert.ok(!subjectsForCaption(stories.glider[0]).some(s => s.kind === 'sea')); // a sailplane is not a sail
  assert.equal(subjectsForCaption(stories.eeltrap[0])[0].kind, 'eeltrap');
  for (const k of Object.keys(stories)) {
    // Conditional risk fear, replacement decline its own sad
    // section, the answering reveal the turn, the reaction the
    // payoff — structural, in varied phrasing.
    assert.equal(brains[k].lines[0].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brains[k].lines[6].feltEmotion, 'calm', k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k);
    // Topic words are the subject, never the maker's name.
    for (const name of ['sian', 'tomas', 'ruth', 'jonas', 'agatha'])
      assert.ok(!brains[k].topicWords.includes(name), `${k} topic ${name}`);
  }
  assert.equal(brains.sundial.lines[2].concept, null); // a shadow that would lie is not Truth
  // Beds by meaning: harp resonance glass, social gift/share/
  // watches warm, a sailplane on a thermal living-sky air.
  assert.equal(bgmPlanFor(stories.harp, stories.harp.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.vane, stories.vane.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.sundial, stories.sundial.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.glider, stories.glider.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.eeltrap, stories.eeltrap.map(() => 4))!.trackId, 'track-warm-studio');
  // Honest heroes: not Room/Copper/Tail/Grandfather/Mother/
  // Brothers/Fingers/Visitors/Who/Pot/Sun — the made thing, the
  // replacement and the reaction object are the picture.
  assert.equal(brainHero(brains.harp.lines[0], 'Object'), 'Harp');
  assert.equal(brainHero(brains.harp.lines[3], 'Object'), 'Keyboard');
  assert.equal(brainHero(brains.harp.lines[4], 'Object'), 'Notes');
  assert.equal(brainHero(brains.vane.lines[0], 'Object'), 'Rooster');
  assert.equal(brainHero(brains.vane.lines[1], 'Object'), 'Bird');
  assert.equal(brainHero(brains.vane.lines[3], 'Object'), 'Forecasts');
  assert.equal(brainHero(brains.vane.lines[5], 'Object'), 'Jug');
  assert.equal(brainHero(brains.sundial.lines[2], 'Object'), 'Shadow');
  assert.equal(brainHero(brains.sundial.lines[3], 'Object'), 'Phones');
  assert.equal(brainHero(brains.sundial.lines[5], 'Object'), 'Slate');
  assert.equal(brainHero(brains.glider.lines[1], 'Object'), 'Rope');
  assert.equal(brainHero(brains.glider.lines[3], 'Object'), 'Clubhouse');
  assert.equal(brainHero(brains.glider.lines[5], 'Object'), 'Cheers');
  assert.equal(brainHero(brains.glider.lines[6], 'Object'), 'Glider'); // sun-warmed is not the Sun
  assert.equal(brainHero(brains.eeltrap.lines[0], 'Object'), 'Trap');
  assert.equal(brainHero(brains.eeltrap.lines[3], 'Object'), 'River');
  assert.equal(brainHero(brains.eeltrap.lines[5], 'Object'), 'Catch');
  // Noun/meaning eyebrows, not THE OPENING/THE FIRST SCENE/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.harp.lines[0], 'Object'), 'THE CEDAR ROOM');
  assert.equal(brainEyebrow(brains.vane.lines[0], 'Object'), 'THE FORGE ROOF');
  assert.equal(brainEyebrow(brains.sundial.lines[0], 'Object'), 'THE STONE YARD');
  assert.equal(brainEyebrow(brains.glider.lines[0], 'Object'), 'THE RIDGE');
  assert.equal(brainEyebrow(brains.eeltrap.lines[0], 'Object'), 'THE SLOW RIVER');
  assert.equal(brainEyebrow(brains.harp.lines[6], 'Object'), 'THE DOORWAY');
  assert.equal(brainEyebrow(brains.vane.lines[6], 'Object'), 'LOOK UP');
  assert.equal(brainEyebrow(brains.sundial.lines[6], 'Object'), 'THE SHINING HOURS');
  assert.equal(brainEyebrow(brains.glider.lines[6], 'Object'), 'BORROWED HEIGHT');
  assert.equal(brainEyebrow(brains.eeltrap.lines[6], 'Object'), 'WHAT IT CAN SPARE');
  const mkScene = (caption: string, i: number) => ({ id: `h${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.harp, /Harp maker/], [stories.vane, /Weather vane/],
    [stories.sundial, /Sundial maker/], [stories.glider, /Sailplane glider/],
    [stories.eeltrap, /Eel trap/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind spinning wheel/glass eye/bagpipes/fly tier/letter cutter: then-vs-now decline, aphorism close, own art, honest heroes', () => {
  const stories = {
    wheel: [
      'In a lean-to behind the mill, Marta turned a spinning wheel from a single ash plank.',
      'She trued the great drive wheel until it spun without a wobble and threaded the drive band.',
      'If the spindle sat crooked, the yarn would snatch and snap every few yards.',
      'Her grandmother had spun flax for the whole lane; now factory thread arrived by the lorry load.',
      'Then the treadle settled into rhythm and a fine, even thread drew out between her fingers, shining.',
      'The weaving circle crowded in, laughing, each begging a turn at the treadle.',
      'A wheel, Marta said, only asks your foot to keep time.',
    ],
    eye: [
      'In a quiet studio above the optician, Felix blew a glass eye no bigger than a hazelnut.',
      'He painted the iris strand by strand, matching the brown flecks of the living eye opposite.',
      'If the curve sat a fraction proud, the lid would rub raw within a week.',
      'His uncle had fitted eyes for soldiers home from the war; now moulded plastic arrived in trays.',
      'When the young singer tried it, she blinked twice and the two eyes suddenly agreed.',
      'She laughed through tears and asked for a mirror, then another, then a photograph.',
      'An eye, Felix said, is mostly the courage to meet a gaze.',
    ],
    pipes: [
      'Under the eaves of the bothy, Callum bored the chanters for a set of bagpipes from African blackwood.',
      'He reamed each bore smooth and cut the reed seats with a knife he kept razor sharp.',
      'If a bore ran rough, the note would choke and die in front of the whole glen.',
      'His father had piped every wedding in the valley; now recorded music filled the hall instead.',
      'Then Callum squeezed the bag, the drones woke together, and the tune rolled out over the wet grass.',
      'Neighbours spilled from their doors cheering, and someone started dancing in wellingtons.',
      'Pipes, Callum said, are just breath that learned to march.',
    ],
    flies: [
      'At a bench by the cottage window, Wren tied a fishing fly with silk thread and a single hackle feather.',
      'She wound the body tight, ribbed it with fine wire, and set the wings upright as sails.',
      'If the hackle lay flat, the fly would sink instead of riding the surface film.',
      'Her grandfather had tied flies for every angler on the beat; now shops sold them by the blister pack.',
      'At dusk on the pool the fly landed soft as thistledown and a trout rose and took it clean.',
      'She whooped, netted the fish, and held it up grinning for the ghillie on the bank.',
      'A fly, Wren said, is a lie the river agrees to believe.',
    ],
    letters: [
      "In the mason's yard among the headstones, Amos cut letters into Welsh slate with a mallet and chisel.",
      'He drew each serif in chalk first, spacing the names so the stone could breathe.',
      'If a stroke ran too deep, the slate would split along the grain and ruin a week of work.',
      'His mother had lettered memorials for three parishes; now machines sandblasted names in an afternoon.',
      'When he brushed the dust away, the name stood crisp and deep, catching the low sun.',
      'The family came at noon, touched the letters, and thanked him with quiet, wet-eyed smiles.',
      'A letter, Amos said, should outlast everyone who reads it.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not truck/ropemaker/school/wedding/silk weaver/sea/mountain.
  assert.equal(subjectsForCaption(stories.wheel[0])[0].kind, 'spinningwheel');
  assert.equal(subjectsForCaption(stories.eye[0])[0].kind, 'glasseye');
  assert.ok(!subjectsForCaption(stories.eye[1]).some(s => s.kind === 'ropemaker')); // strand by strand is painting, not rope
  assert.equal(subjectsForCaption(stories.pipes[0])[0].kind, 'bagpipes');
  assert.equal(subjectsForCaption(stories.flies[0])[0].kind, 'flytying');
  assert.ok(!subjectsForCaption(stories.flies[0]).some(s => s.kind === 'silkweaver')); // silk thread is material
  assert.equal(subjectsForCaption(stories.letters[0])[0].kind, 'lettercutter');
  for (const k of Object.keys(stories)) {
    // Conditional snap/rub/choke/sink/split is fear; then-vs-now
    // replacement its own sad section; the thing answering the
    // turn; the reaction the payoff; the aphorism calm wisdom.
    assert.equal(brains[k].lines[0].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brains[k].lines[6].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[6].concept, null, k); // saying about the thing, not Courage/Truth
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k); // home from the war is a generation, not Conflict
    for (const name of ['marta', 'felix', 'callum', 'wren', 'amos'])
      assert.ok(!brains[k].topicWords.includes(name), `${k} topic ${name}`);
  }
  // Honest heroes: not Lean/Felix/African/Wren/Welsh, not the
  // relative, not the crowd — made thing, replacement, reveal
  // subject and reaction object are the picture.
  assert.equal(brainHero(brains.wheel.lines[0], 'Object'), 'Wheel');
  assert.equal(brainHero(brains.wheel.lines[3], 'Object'), 'Factory');
  assert.equal(brainHero(brains.wheel.lines[5], 'Object'), 'Treadle');
  assert.equal(brainHero(brains.eye.lines[0], 'Object'), 'Eye');
  assert.equal(brainHero(brains.eye.lines[3], 'Object'), 'Plastic');
  assert.equal(brainHero(brains.eye.lines[6], 'Object'), 'Eye');
  assert.equal(brainHero(brains.pipes.lines[0], 'Object'), 'Bagpipes');
  assert.equal(brainHero(brains.pipes.lines[3], 'Object'), 'Music');
  assert.equal(brainHero(brains.pipes.lines[4], 'Object'), 'Drones');
  assert.equal(brainHero(brains.pipes.lines[5], 'Object'), 'Wellingtons');
  assert.equal(brainHero(brains.flies.lines[0], 'Object'), 'Fly');
  assert.equal(brainHero(brains.flies.lines[3], 'Object'), 'Shops');
  assert.equal(brainHero(brains.flies.lines[4], 'Object'), 'Trout');
  assert.equal(brainHero(brains.flies.lines[6], 'Object'), 'Fly'); // a lie the river believes heroes Fly, not Lie
  assert.equal(brainHero(brains.letters.lines[0], 'Object'), 'Letters');
  assert.equal(brainHero(brains.letters.lines[3], 'Object'), 'Machines');
  assert.equal(brainHero(brains.letters.lines[4], 'Object'), 'Name'); // catching the low sun is light, not the Sun
  // Frame/meaning eyebrows, not THE FIRST SCENE/THE EAVES OF/THE YARD AMONG/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.wheel.lines[0], 'Object'), 'THE MILL');
  assert.equal(brainEyebrow(brains.eye.lines[0], 'Object'), 'THE OPTICIAN');
  assert.equal(brainEyebrow(brains.pipes.lines[0], 'Object'), 'THE EAVES');
  assert.equal(brainEyebrow(brains.flies.lines[0], 'Object'), 'THE COTTAGE WINDOW');
  assert.equal(brainEyebrow(brains.letters.lines[0], 'Object'), "THE MASON'S YARD");
  assert.equal(brainEyebrow(brains.wheel.lines[6], 'Object'), 'KEEP TIME');
  assert.equal(brainEyebrow(brains.eye.lines[6], 'Object'), 'MEET A GAZE');
  assert.equal(brainEyebrow(brains.pipes.lines[6], 'Object'), 'BREATH THAT MARCHES');
  assert.equal(brainEyebrow(brains.flies.lines[6], 'Object'), 'THE RIVER BELIEVES');
  assert.equal(brainEyebrow(brains.letters.lines[6], 'Object'), 'OUTLASTS THE READER');
  const mkScene = (caption: string, i: number) => ({ id: `h${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.wheel, /Spinning wheel/], [stories.eye, /Glass eye/],
    [stories.pipes, /Bagpipe/], [stories.flies, /Fly tier/],
    [stories.letters, /Letter cutter/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind tapestry/rocking horse/pen nib/corn dolly/hop kiln: reveal wonder, reaction joy, own art, honest heroes', () => {
  const stories = {
    tapestry: [
      'In a north-lit studio above the dye works, Elin wove a tapestry of a winter orchard on a high warp loom.',
      'She passed each weft bobbin by hand, building the branches colour by colour over the taut warp threads.',
      'If one warp thread snapped under tension, a whole branch would sag and distort.',
      'Her aunt had woven hangings for great houses; now printed cloth hung in every hallway instead.',
      'Then she cut the tapestry from the loom and the orchard opened whole, blossom glowing against the dark boughs.',
      'The hall keeper gasped, then laughed, and hung it where the morning light would find it.',
      'A tapestry, Elin said, is patience you can hang on a wall.',
    ],
    rockinghorse: [
      'In a sawdust workshop behind the toy shop, Bram carved a rocking horse from laminated pine.',
      'He set glass eyes into the dappled head and stitched a real mane along the arched neck.',
      'If a rocker curved unevenly, the horse would lurch and throw its small rider.',
      'His father had made rocking horses for half the county; now plastic ride-ons arrived in flat boxes.',
      'When the saddle went on, the horse seemed to gather itself, ready to gallop across the nursery.',
      'A little girl climbed up shrieking with delight and rode it until the shop bell rang for closing.',
      'A rocking horse, Bram said, goes nowhere and takes you everywhere.',
    ],
    nib: [
      'At a bench under a green-shaded lamp, Priya ground a gold fountain pen nib to a fine italic point.',
      'She polished the tipping material smooth and opened the slit so ink would flow without flooding.',
      'If the slit sat a hair too wide, every letter would blot and feather on the page.',
      'Her grandfather had repaired pens for the whole bazaar; now disposable pens came by the gross.',
      'Then she dipped the nib and a clean, dark line ran out, swelling and thinning with her hand.',
      'The poet who owned it wrote a full page without stopping, then beamed and signed his name large.',
      'A nib, Priya said, should disappear and leave only the thought.',
    ],
    corndolly: [
      'In a farmhouse kitchen smelling of straw, Maud plaited a corn dolly from the last sheaf of wheat.',
      'She dampened each stem and wove a spiral cage around a hollow heart of grain ears.',
      'If a stem dried too far, it would crack instead of bending and spoil the spiral.',
      'Her mother had made a dolly every harvest for the church; now plastic wreaths hung on the harvest table.',
      'When she tied the final knot, the dolly stood golden and complete, holding the summer in its cage.',
      'Neighbours crowded the doorway admiring it, and the vicar asked to carry it in the procession.',
      'A corn dolly, Maud said, keeps the field alive through the dark months.',
    ],
    hops: [
      'In a tall oast house above the hop garden, Silas spread green hop cones over the drying floor.',
      'He stoked the kiln below and turned the cones so the warm air rose evenly through them.',
      'If the kiln ran too hot, the lupulin would scorch and the whole picking lose its bitterness.',
      'His uncles had picked hops by hand in gangs; now machines stripped the bines in an afternoon.',
      'By dawn the cones rustled papery and fragrant, and the cowl turned slow against the pale sky.',
      'The brewer rubbed a cone between his palms, sniffed, and grinned and ordered the whole crop.',
      'Hops, Silas said, are just sunshine that learned to keep.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not orchard/winter/basket weaver/doll repair/animal/
  // saddle/candle/bazaar/kitchen/heart/pottery kiln/farm garden.
  assert.equal(subjectsForCaption(stories.tapestry[0])[0].kind, 'tapestry');
  assert.ok(!subjectsForCaption(stories.tapestry[0]).some(s => s.kind === 'orchard'));
  assert.equal(subjectsForCaption(stories.tapestry[1])[0].kind, 'tapestry');
  assert.equal(subjectsForCaption(stories.rockinghorse[0])[0].kind, 'rockinghorse');
  assert.equal(subjectsForCaption(stories.rockinghorse[1])[0].kind, 'rockinghorse');
  assert.ok(!subjectsForCaption(stories.rockinghorse[1]).some(s => s.kind === 'glasseye')); // glass eyes in a carved head are not an ocularist
  assert.equal(subjectsForCaption(stories.rockinghorse[4])[0].kind, 'rockinghorse');
  assert.ok(!subjectsForCaption(stories.rockinghorse[4]).some(s => s.kind === 'saddler')); // a saddle on a rocking horse is not a saddler
  assert.equal(subjectsForCaption(stories.nib[0])[0].kind, 'pennib');
  assert.equal(subjectsForCaption(stories.corndolly[0])[0].kind, 'corndolly');
  assert.equal(subjectsForCaption(stories.hops[0])[0].kind, 'hopkiln');
  assert.equal(subjectsForCaption(stories.hops[1])[0].kind, 'hopkiln');
  assert.ok(!subjectsForCaption(stories.hops[1]).some(s => s.kind === 'pottery')); // a hop kiln is not a pottery kiln
  for (const k of Object.keys(stories)) {
    // Conditional sag/lurch/blot/crack/scorch is fear; then-vs-now
    // replacement its own sad section; the finished thing revealed
    // whole the wonder turn; the reaction the joy payoff; the
    // aphorism calm wisdom. Controlled ink flow is not fear.
    assert.equal(brains[k].lines[0].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[1].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brains[k].lines[6].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[6].concept, null, k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-lofi-focus', k);
    assert.notEqual(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-kinetic-spark', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k);
    for (const name of ['elin', 'bram', 'priya', 'maud', 'silas', 'tall', 'green', 'plastic'])
      assert.ok(!brains[k].topicWords.includes(name), `${k} topic ${name}`);
  }
  // Beds by meaning: a quiet ink-line recognition keeps the glass
  // bed; a child riding, neighbours crowding, a buyer ordering
  // the whole crop and a keeper laughing as he hangs the work are
  // social-livelihood joy on the warm bed.
  assert.equal(bgmPlanFor(stories.nib, stories.nib.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.rockinghorse, stories.rockinghorse.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.corndolly, stories.corndolly.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.hops, stories.hops.map(() => 4))!.trackId, 'track-warm-studio');
  // Honest heroes: not Aunt/Father/Grandfather/Mother/Uncles, not
  // Bench/Farmhouse/Silas/Corn — made thing, replacement, reveal
  // subject and reaction object are the picture.
  assert.equal(brainHero(brains.tapestry.lines[0], 'Object'), 'Tapestry');
  assert.equal(brainHero(brains.tapestry.lines[3], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.tapestry.lines[5], 'Object'), 'Light');
  assert.equal(brainHero(brains.rockinghorse.lines[0], 'Object'), 'Horse');
  assert.equal(brainHero(brains.rockinghorse.lines[3], 'Object'), 'Plastic');
  assert.equal(brainHero(brains.rockinghorse.lines[6], 'Object'), 'Horse');
  assert.equal(brainHero(brains.nib.lines[0], 'Object'), 'Nib');
  assert.equal(brainHero(brains.nib.lines[1], 'Object'), 'Slit');
  assert.equal(brainHero(brains.nib.lines[3], 'Object'), 'Pens');
  assert.equal(brainHero(brains.nib.lines[5], 'Object'), 'Page');
  assert.equal(brainHero(brains.corndolly.lines[0], 'Object'), 'Dolly');
  assert.equal(brainHero(brains.corndolly.lines[3], 'Object'), 'Wreaths');
  assert.equal(brainHero(brains.corndolly.lines[4], 'Object'), 'Dolly');
  assert.equal(brainHero(brains.corndolly.lines[6], 'Object'), 'Dolly');
  assert.equal(brainHero(brains.hops.lines[0], 'Object'), 'Cones');
  assert.equal(brainHero(brains.hops.lines[3], 'Object'), 'Machines');
  assert.equal(brainHero(brains.hops.lines[5], 'Object'), 'Crop');
  // Frame/meaning eyebrows, not THE OPENING/WHERE IT STARTS/
  // FIRST, THIS/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.tapestry.lines[0], 'Object'), 'THE DYE WORKS');
  assert.equal(brainEyebrow(brains.rockinghorse.lines[0], 'Object'), 'THE SAWDUST WORKSHOP');
  assert.equal(brainEyebrow(brains.nib.lines[0], 'Object'), 'THE GREEN-SHADED LAMP');
  assert.equal(brainEyebrow(brains.corndolly.lines[0], 'Object'), 'THE FARMHOUSE KITCHEN');
  assert.equal(brainEyebrow(brains.hops.lines[0], 'Object'), 'THE OAST HOUSE');
  assert.equal(brainEyebrow(brains.tapestry.lines[6], 'Object'), 'PATIENCE ON THE WALL');
  assert.equal(brainEyebrow(brains.rockinghorse.lines[6], 'Object'), 'NOWHERE AND EVERYWHERE');
  assert.equal(brainEyebrow(brains.nib.lines[6], 'Object'), 'ONLY THE THOUGHT');
  assert.equal(brainEyebrow(brains.corndolly.lines[6], 'Object'), 'THROUGH THE DARK MONTHS');
  assert.equal(brainEyebrow(brains.hops.lines[6], 'Object'), 'SUNSHINE THAT KEEPS');
  const mkScene = (caption: string, i: number) => ({ id: `h${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.tapestry, /Tapestry loom/], [stories.rockinghorse, /Rocking horse/],
    [stories.nib, /Fountain pen nib/], [stories.corndolly, /Corn dolly/],
    [stories.hops, /Hop oast kiln/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind parchment/bobbin lace/horn button/file cutter/quill: performing reveal, approval payoff, own art, honest heroes', () => {
  const stories = {
    parchment: [
      'In a lime-washed shed behind the tannery, Ruth stretched a soaked calf skin over a wooden frame.',
      'She scraped the skin with a crescent knife until it thinned to a pale, even sheet.',
      'If she pressed too hard, the blade would slice a hole and ruin a month of waiting.',
      'Her father had supplied parchment to every law office in the county; now printed forms came in shrink-wrapped packs.',
      'When she held the finished sheet to the light, it glowed like warm ivory, smooth as still water.',
      'The archivist ran a palm over it, smiled, and ordered twenty sheets for the charter chest.',
      'Parchment, Ruth said, remembers every hand that ever wrote on it.',
    ],
    lace: [
      'In a cottage window facing the green, Agnes pinned a pricked pattern to her lace pillow.',
      'She crossed and twisted forty bobbins, each pair dancing over the pins in a set order.',
      'If one pair crossed out of turn, the whole motif would knot and the edging lose its pattern.',
      'Her grandmother had sold lace to brides across three parishes; now machine net came by the roll from the factory.',
      'Then she lifted the pins and the lace came away in one breath of flowers and open spaces.',
      'The bride held the veil to the light, laughed, and pressed it to her cheek.',
      'Lace, Agnes said, is mostly air, held together by patience.',
    ],
    button: [
      'At a press in a stone workshop, Walter softened slices of ox horn over a charcoal brazier.',
      'He punched each blank round, drilled four holes, and polished the rim on a cloth wheel.',
      'If the horn cooled too fast, it would crack along the grain and split in the press.',
      'His uncle had made buttons for every tailor on the high street; now plastic buttons arrived by the sack from overseas.',
      'When the batch cooled, each button shone amber and brown, no two alike, like polished tortoiseshell.',
      'The tailor sewed one onto a waistcoat, grinned, and ordered a gross for the winter coats.',
      'A horn button, Walter said, outlives the coat it fastens.',
    ],
    file: [
      'In a cellar workshop lit by a single bulb, Edith laid a soft steel blank on a lead block.',
      'She struck her chisel row by row, raising hundreds of tiny teeth across the face.',
      'If her hammer wandered, one deep cut would scar the file and tear every surface it touched.',
      'Her mother had cut files for the cutlers of the whole valley; now machine-cut files came boxed from abroad.',
      'After hardening in the forge, the file bit into brass and sang a fine, even note.',
      'The gunsmith drew it once across a lock plate, nodded, and bought the whole dozen.',
      'A file, Edith said, is a hundred small knives agreeing to work as one.',
    ],
    quill: [
      'At a desk by the north window, Thomas chose a goose feather and stripped its barbs clean.',
      'He heated the shaft in hot sand, then cut the nib with two strokes of a sharp penknife.',
      'If the cut ran too deep, the quill would split and spill ink in a blot.',
      'His grandfather had cut quills for the parish school; now ballpoint pens came free with every notebook.',
      'Then he dipped the quill and a fine, flexible line flowed out, swelling under his hand.',
      'The registrar entered the birth in the great ledger, smiled, and asked for a dozen more.',
      'A quill, Thomas said, writes only as fast as you can think.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, caps]) => [k, understandWholeAudio(caps)]));
  // Own art, not people/home/factory/charcoal burner/winter/
  // forge/mountain/school: the craft's own vocabulary is the cue.
  assert.equal(subjectsForCaption(stories.parchment[0])[0].kind, 'parchment');
  assert.equal(subjectsForCaption(stories.lace[0])[0].kind, 'bobbinlace');
  assert.equal(subjectsForCaption(stories.lace[1])[0].kind, 'bobbinlace');
  assert.equal(subjectsForCaption(stories.button[0])[0].kind, 'hornbutton');
  assert.ok(!subjectsForCaption(stories.button[0]).some(s => s.kind === 'charcoalburner'));
  assert.equal(subjectsForCaption(stories.file[1])[0].kind, 'filecutter');
  assert.equal(subjectsForCaption(stories.file[4])[0].kind, 'filecutter');
  assert.ok(!subjectsForCaption(stories.file[4]).some(s => s.kind === 'forge'));
  assert.equal(subjectsForCaption(stories.quill[1])[0].kind, 'quill');
  assert.ok(!subjectsForCaption(stories.quill[3]).some(s => s.kind === 'school'));
  for (const k of Object.keys(stories)) {
    // Tools dancing is process calm; conditional slice/knot/
    // crack/scar/split is fear; then-vs-now replacement its own
    // sad section; the finished thing performing (glowing to
    // the light, coming away in one piece, each piece shining,
    // biting and singing, a line flowing out) the wonder turn;
    // approval then ordering/buying/asking the joy payoff; the
    // bare-subject saying calm wisdom, no concept hijack.
    assert.equal(brains[k].lines[0].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[1].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[2].feltEmotion, 'fear', k);
    assert.equal(brains[k].lines[3].feltEmotion, 'sad', k);
    assert.ok(brains[k].sections.some(s => s.emotion === 'sad' && s.from <= 3 && s.to >= 3), k);
    assert.equal(brains[k].lines[4].feltEmotion, 'wonder', k);
    assert.equal(brains[k].lines[4].role, 'turn', k);
    assert.equal(brains[k].lines[5].feltEmotion, 'joy', k);
    assert.equal(brains[k].lines[5].role, 'payoff', k);
    assert.equal(brains[k].lines[6].feltEmotion, 'calm', k);
    assert.equal(brains[k].lines[6].concept, null, k);
    assert.equal(brainEyebrow(brains[k].lines[2], 'Object'), 'ONE WRONG MOVE', k);
    assert.equal(brainEyebrow(brains[k].lines[3], 'Object'), 'GONE QUIET', k);
    assert.equal(brainEyebrow(brains[k].lines[4], 'Object'), 'THE REVEAL', k);
    assert.equal(brainEyebrow(brains[k].lines[5], 'Object'), 'WELL RECEIVED', k);
    // Approval-then-acquisition is livelihood joy: warm bed,
    // never the lofi focus bed a flat reading chose.
    assert.equal(bgmPlanFor(stories[k as keyof typeof stories], stories[k as keyof typeof stories].map(() => 4))!.trackId, 'track-warm-studio', k);
    assert.equal(brains[k].lines[2].comparison, null, k);
    assert.equal(brains[k].lines[3].concept, null, k);
    for (const name of ['ruth', 'agnes', 'walter', 'edith', 'thomas', 'lime', 'came', 'single', 'north', 'chose'])
      assert.ok(!brains[k].topicWords.includes(name), `${k} topic ${name}`);
  }
  // Honest heroes: not Lime/Pricked/Pair/Press/Edith/By/Desk or
  // the reacting person — worked thing, replacement, reveal
  // subject and reaction object are the picture.
  assert.equal(brainHero(brains.parchment.lines[0], 'Object'), 'Skin');
  assert.equal(brainHero(brains.parchment.lines[3], 'Object'), 'Forms');
  assert.equal(brainHero(brains.lace.lines[0], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.lace.lines[1], 'Object'), 'Bobbins');
  assert.equal(brainHero(brains.lace.lines[3], 'Object'), 'Net');
  assert.equal(brainHero(brains.lace.lines[5], 'Object'), 'Veil');
  assert.equal(brainHero(brains.lace.lines[6], 'Object'), 'Lace');
  assert.equal(brainHero(brains.button.lines[0], 'Object'), 'Horn');
  assert.equal(brainHero(brains.button.lines[4], 'Object'), 'Button');
  assert.equal(brainHero(brains.button.lines[5], 'Object'), 'Waistcoat');
  assert.equal(brainHero(brains.button.lines[6], 'Object'), 'Button');
  assert.equal(brainHero(brains.file.lines[0], 'Object'), 'Blank');
  assert.equal(brainHero(brains.file.lines[1], 'Object'), 'Chisel');
  assert.equal(brainHero(brains.file.lines[2], 'Object'), 'File');
  assert.equal(brainHero(brains.file.lines[3], 'Object'), 'Files');
  assert.equal(brainHero(brains.file.lines[5], 'Object'), 'Plate');
  assert.equal(brainHero(brains.quill.lines[0], 'Object'), 'Feather');
  assert.equal(brainHero(brains.quill.lines[1], 'Object'), 'Nib');
  assert.equal(brainHero(brains.quill.lines[3], 'Object'), 'Pens');
  assert.equal(brainHero(brains.quill.lines[5], 'Object'), 'Ledger');
  // Frame/meaning eyebrows, not FIRST, THIS/WHERE IT STARTS/
  // THE IDEA/WHAT REMAINS/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.parchment.lines[0], 'Object'), 'THE TANNERY');
  assert.equal(brainEyebrow(brains.lace.lines[0], 'Object'), 'THE COTTAGE WINDOW');
  assert.equal(brainEyebrow(brains.button.lines[0], 'Object'), 'THE STONE WORKSHOP');
  assert.equal(brainEyebrow(brains.file.lines[0], 'Object'), 'THE CELLAR WORKSHOP');
  assert.equal(brainEyebrow(brains.quill.lines[0], 'Object'), 'THE NORTH WINDOW');
  assert.equal(brainEyebrow(brains.parchment.lines[6], 'Object'), 'WHAT IT KEEPS');
  assert.equal(brainEyebrow(brains.lace.lines[6], 'Object'), 'MOSTLY AIR');
  assert.equal(brainEyebrow(brains.button.lines[6], 'Object'), 'OUTLIVES THE COAT');
  assert.equal(brainEyebrow(brains.file.lines[6], 'Object'), 'WORKING AS ONE');
  assert.equal(brainEyebrow(brains.quill.lines[6], 'Object'), 'AT THINKING SPEED');
  const mkScene = (caption: string, i: number) => ({ id: `p${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.parchment, /Parchment maker/], [stories.lace, /Bobbin lace/],
    [stories.button, /Horn button/], [stories.file, /File cutter/],
    [stories.quill, /Quill cutter/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

// Blind probe (gong founder/encaustic tile/hurdy-gurdy/oyster
// farmer/vinegar keeper/abacus maker — fresh topics, never used
// in tuning): harm without a leading if/modal read calm, makers'
// names and place frames heroed, shared founder material drew a
// church bell, growing oysters a growth chart, a manner rate a
// bogus VS, and decline merged into the reveal's music section.
test('blind gong/tile/hurdy/oyster/vinegar/abacus: emotion by cause, honest hero/subject', () => {
  const stories = {
    gong: [
      'In a soot-dark workshop in Java, Bram poured bronze hotter than lava into a clay mould.',
      'One splash of molten metal could blind him for life.',
      'He hammered the cooled disc for three days, listening after every strike.',
      'The boss in the centre must sing lower than a church bell, he said.',
      'When the great gong finally bloomed with sound, the whole village stopped to listen.',
      'Now factory gongs arrive by truck, and his forge stands cold most weeks.',
      'But when a temple orders a true one, they still come to Bram.',
    ],
    tile: [
      'Priya presses coloured clay into a carved mould, one tile at a time.',
      'Each pattern is older than the palace floor it will repair.',
      'If the kiln runs too hot, the blues turn grey and the work is lost.',
      'She checks every tile against the light, tapping for a hollow ring.',
      'A thousand tiles later, the floor blooms again under bare feet.',
      'Her daughter prefers a phone to clay, and the moulds gather dust.',
    ],
    hurdy: [
      'Turn the crank and a wheel bows every string at once.',
      'Tomas carves the wheel from pearwood, truer than a coin.',
      'The keys press little tangents against the strings like tiny fingers.',
      'A cracked soundboard once silenced his best instrument for a winter.',
      'At the summer fair, dancers spun faster than the tune could go.',
      'He says the drone should feel like a heart that never hurries.',
    ],
    oyster: [
      'At low tide, Mara walks the mudflats where her oysters grow in wire baskets.',
      'A storm surge can scatter a whole season in one night.',
      'She turns each basket by hand so the shells grow deep and cupped.',
      'The first oyster of autumn tastes of cold sea and cucumber.',
      'Warm water brought a sickness that emptied half the beds.',
      'Still she seeds new spat each spring, betting on the tide.',
    ],
    vinegar: [
      'In a cool cellar in Orleans, barrels breathe through cloth-covered holes.',
      'A living mother of vinegar floats on the wine, turning it sour.',
      'If the cellar warms too fast, the mother sinks and dies.',
      'Henri draws a litre a week and tops the barrel with new wine.',
      'His vinegar is sharper than lemon but rounder than any factory bottle.',
      'Chefs travel across France for a cask with his chalk mark.',
    ],
    abacus: [
      'Kenji splits bamboo and polishes each bead until it clicks cleanly.',
      'A good soroban answers faster than fingers on a phone.',
      'One warped rod and every calculation stumbles.',
      'Schoolchildren race the beads, chanting numbers like a song.',
      'His workshop once supplied every school in the prefecture; now orders come rarely.',
      'He still counts his own change on the frame he made at twelve.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: modal harm and modal-free if-loss are
  // fear; happened loss and dust/cold decline are sad; blooming
  // reveal and first taste wonder; dancers/chanting/travelling
  // buyers joy.
  assert.equal(brains.gong.lines[1].feltEmotion, 'fear');
  assert.equal(brains.oyster.lines[1].feltEmotion, 'fear');
  assert.equal(brains.tile.lines[2].feltEmotion, 'fear');
  assert.equal(brains.vinegar.lines[2].feltEmotion, 'fear');
  assert.equal(brains.oyster.lines[4].feltEmotion, 'sad');
  assert.equal(brains.tile.lines[5].feltEmotion, 'sad');
  assert.equal(brains.gong.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.tile.lines[4].feltEmotion, 'wonder');
  assert.equal(brains.oyster.lines[3].feltEmotion, 'wonder');
  assert.equal(brains.hurdy.lines[4].feltEmotion, 'joy');
  assert.equal(brains.abacus.lines[3].feltEmotion, 'joy');
  assert.equal(brains.vinegar.lines[5].feltEmotion, 'joy');
  // Decline after the reveal is its own section, not the reveal's
  // label; calm hand-work after risk is not tension music.
  assert.ok(brains.gong.sections.some(s => s.from === 4 && s.to === 4 && s.emotion === 'wonder'));
  assert.ok(brains.gong.sections.some(s => s.from === 5 && s.emotion === 'sad'));
  assert.ok(brains.tile.sections.some(s => s.from === 3 && s.emotion === 'calm'));
  assert.ok(brains.oyster.sections.some(s => s.from === 2 && s.emotion === 'calm'));
  // Honest heroes: not Java/Orleans/France, not the makers' names,
  // not the relative or the measure; worked thing/left-behind wins.
  assert.equal(brainHero(brains.gong.lines[0], 'Object'), 'Bronze');
  assert.equal(brainHero(brains.gong.lines[5], 'Object'), 'Forge');
  assert.equal(brainHero(brains.tile.lines[0], 'Object'), 'Mould');
  assert.equal(brainHero(brains.tile.lines[5], 'Object'), 'Moulds');
  assert.equal(brainHero(brains.hurdy.lines[0], 'Object'), 'Crank');
  assert.equal(brainHero(brains.hurdy.lines[1], 'Object'), 'Wheel');
  assert.equal(brainHero(brains.oyster.lines[0], 'Object'), 'Mudflats');
  assert.equal(brainHero(brains.vinegar.lines[0], 'Object'), 'Barrels');
  assert.equal(brainHero(brains.vinegar.lines[3], 'Object'), 'Barrel');
  assert.equal(brainHero(brains.abacus.lines[0], 'Object'), 'Bamboo');
  assert.notEqual(brainHero(brains.vinegar.lines[5], 'Object'), 'France');
  // No bogus comparisons from manner rates or measure comparatives.
  for (const b of Object.values(brains)) for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
  // Eyebrows say the beat.
  assert.equal(brainEyebrow(brains.gong.lines[1], 'Object'), 'ONE WRONG MOVE');
  assert.equal(brainEyebrow(brains.tile.lines[2], 'Object'), 'ONE WRONG MOVE');
  assert.equal(brainEyebrow(brains.gong.lines[4], 'Object'), 'THE REVEAL');
  assert.equal(brainEyebrow(brains.tile.lines[5], 'Object'), 'GONE QUIET');
  assert.equal(brainEyebrow(brains.oyster.lines[4], 'Object'), 'THE LOSS');
  assert.equal(brainEyebrow(brains.hurdy.lines[4], 'Object'), 'WELL RECEIVED');
  // Topics are the craft, not the maker.
  for (const name of ['priya', 'kenji', 'mara', 'tomas', 'henri', 'bram'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  // Subject art is the craft itself on every scene (inheritance
  // carries lines naming no subject; comparative objects and
  // shared material never draw bell/volcano/chart/heart/cooper).
  const mkScene = (caption: string, i: number) => ({ id: `g${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.gong, /Gong founder/], [stories.tile, /Encaustic tile/],
    [stories.hurdy, /Hurdy-gurdy/], [stories.oyster, /Oyster farmer/],
    [stories.vinegar, /Vinegar keeper/], [stories.abacus, /Abacus maker/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

// Blind probe (fletcher/split-cane rod maker/lamplighter/wig
// maker/globe maker/jet carver — fresh topics, never used in
// tuning): one-flaw risk, modal-free if-snaps and a leaking gas
// main read calm; a glue line starving heroed Hunger and a
// mourning brooch Grief; makers and a material modifier heroed;
// a reflexive measure became Dusk vs Himself; decline staying
// shut/empty/shrinking merged into bright sections; reveals in
// new verbs read calm; five stories took the lofi bed; concrete
// crafts drew silk weaver/sea/candle/mountain/ropemaker.
test('blind fletcher/rod/lamp/wig/globe/jet: emotion by cause, honest hero/subject', () => {
  const stories = {
    fletcher: [
      'In a low workshop above the archery field, Hugh binds goose feathers to a cedar shaft with silk thread.',
      'One crooked feather and the arrow veers into the crowd.',
      'He rolls each shaft across glass, listening for the faintest wobble.',
      "When the first arrow split the target's painted ring, the whole field held its breath.",
      'Archers from three counties now order his arrows by the dozen.',
      'Carbon shafts arrive in boxes, and his feather drawer stays shut most months.',
      'But a boy who found one in the grass still asks how feathers learn to fly.',
    ],
    rodmaker: [
      'Marta splits Tonkin cane into six strips no wider than a pencil.',
      'If the glue line starves, the rod snaps on its first fish.',
      'She planes each strip down a hair at a time, checking against the light.',
      'Bound and varnished, the finished rod bends like a drawn bow and springs straight again.',
      'The old angler cast once, grinned, and ordered a second for his son.',
      'Her cane bundle is the last from a grove now under a reservoir.',
      'It will outlive them both, fishing rivers neither will see.',
    ],
    lamplighter: [
      'At dusk, Elias walks his round with a ladder and a pole taller than himself.',
      'A leaking gas main could fill a cellar and lift the street.',
      'He trims each mantle and notes the lamps that burn yellow.',
      'One by one the lamps bloom down the hill until the town wears a necklace of light.',
      'Children chase his shadow from lamp to lamp, laughing all the way home.',
      'The council fitted electric lights, and his round shrank to a single street.',
      'On the last night, every doorstep left him a candle in thanks.',
    ],
    wigmaker: [
      'In a bright room over the theatre, Rosa knots hair into lace, strand by strand.',
      'One loose knot and the hairline lifts under the stage lights.',
      'She steams the finished wig over a wooden block shaped like a head.',
      'When the actress turned, the grey wig made her twenty years older in a breath.',
      'The cast crowded the doorway, gasping, then applauding the old woman who was not old.',
      'Synthetic wigs now arrive by post, and her knotting hooks gather dust.',
      'Yet every season, one director still asks for hair that moves like real hair.',
    ],
    globemaker: [
      'Tomas pastes printed paper gores onto a plaster sphere, seam by seam.',
      'A bubble under a continent wrinkles the whole ocean.',
      'He paints the meridian ring by hand and balances the sphere on its axis.',
      'Spun gently, the little earth carries every country past your thumb.',
      'A schoolgirl found her village, laughed, and spun it again for her friends.',
      'His last globe went to a museum; nobody orders painted worlds now.',
      'It still turns in the hall, teaching hands the shape of home.',
    ],
    jetcarver: [
      'In a cliff workshop in Whitby, Agnes carves black jet into a mourning brooch.',
      'One hidden crack and a month of polishing splits in her hands.',
      'She rubs the stone with rottenstone until it holds a mirror shine.',
      'Held to the light, the black brooch glows deep brown at its edges.',
      'The widow pinned it on, wept once, then smiled and ordered a matching pair.',
      'Jet seams in the cliff are nearly worked out, and her bench stands empty most days.',
      'What she carved will be worn long after the cliff forgets her name.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw risk, if-snaps, leaking gas
  // and a defect wrinkling the whole work are fear; staying
  // shut/empty, shrinking, worked out and last-of-source are sad
  // decline; blooming lamps, ageing in a breath, glowing held to
  // the light, springing straight and a little earth carrying
  // every country are wonder; ordering now / still asked for joy.
  for (const b of Object.values(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'fear');
    assert.equal(b.lines[2].feltEmotion, 'calm');
    assert.equal(b.lines[3].feltEmotion, 'wonder');
    assert.equal(b.lines[3].role, 'turn');
    assert.equal(b.lines[4].feltEmotion, 'joy');
    assert.equal(b.lines[4].role, 'payoff');
    assert.equal(b.lines[5].feltEmotion, 'sad');
    assert.equal(b.lines[1].concept, null);
    assert.equal(b.lines[0].concept, null);
    assert.equal(brainEyebrow(b.lines[1], 'Object'), 'ONE WRONG MOVE');
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'THE REVEAL');
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'WELL RECEIVED');
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'GONE QUIET');
    // Decline is its own section, not the bright lift's label;
    // calm hand-work after risk is not tension music.
    assert.ok(b.sections.some(s => s.from === 5 && s.emotion === 'sad'));
    assert.ok(b.sections.some(s => s.from === 2 && s.emotion === 'calm'));
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
  }
  // Honest heroes: not the makers, not Tonkin/Plaster/Painted/
  // Counties/Arrive/Bound/Council/Older/Cast/Director/Cliff.
  assert.equal(brainHero(brains.fletcher.lines[0], 'Object'), 'Feathers');
  assert.equal(brainHero(brains.fletcher.lines[3], 'Object'), 'Ring');
  assert.equal(brainHero(brains.fletcher.lines[4], 'Object'), 'Arrows');
  assert.equal(brainHero(brains.fletcher.lines[5], 'Object'), 'Drawer');
  assert.equal(brainHero(brains.rodmaker.lines[0], 'Object'), 'Cane');
  assert.equal(brainHero(brains.rodmaker.lines[1], 'Object'), 'Rod');
  assert.equal(brainHero(brains.rodmaker.lines[3], 'Object'), 'Rod');
  assert.equal(brainHero(brains.rodmaker.lines[6], 'Object'), 'Cane');
  assert.equal(brainHero(brains.lamplighter.lines[1], 'Object'), 'Gas');
  assert.equal(brainHero(brains.lamplighter.lines[4], 'Object'), 'Lamp');
  assert.equal(brainHero(brains.lamplighter.lines[5], 'Object'), 'Round');
  assert.equal(brainHero(brains.wigmaker.lines[0], 'Object'), 'Hair');
  assert.equal(brainHero(brains.wigmaker.lines[3], 'Object'), 'Wig');
  assert.equal(brainHero(brains.wigmaker.lines[4], 'Object'), 'Woman');
  assert.equal(brainHero(brains.wigmaker.lines[5], 'Object'), 'Hooks');
  assert.equal(brainHero(brains.globemaker.lines[0], 'Object'), 'Sphere');
  assert.equal(brainHero(brains.globemaker.lines[4], 'Object'), 'Sphere');
  assert.equal(brainHero(brains.globemaker.lines[6], 'Object'), 'Sphere');
  assert.equal(brainHero(brains.jetcarver.lines[0], 'Object'), 'Brooch');
  assert.equal(brainHero(brains.jetcarver.lines[3], 'Object'), 'Brooch');
  assert.equal(brainHero(brains.jetcarver.lines[4], 'Object'), 'Brooch');
  assert.equal(brainHero(brains.jetcarver.lines[6], 'Object'), 'Brooch');
  // Frame/meaning eyebrows, not FIRST, THIS/THE FIRST SCENE/BUT WAIT.
  assert.equal(brainEyebrow(brains.rodmaker.lines[0], 'Object'), 'THE CANE');
  assert.equal(brainEyebrow(brains.globemaker.lines[0], 'Object'), 'THE SPHERE');
  assert.equal(brainEyebrow(brains.lamplighter.lines[0], 'Object'), 'AT DUSK');
  assert.equal(brainEyebrow(brains.wigmaker.lines[0], 'Object'), 'THE THEATRE');
  assert.equal(brainEyebrow(brains.fletcher.lines[6], 'Object'), 'LEARN TO FLY');
  assert.equal(brainEyebrow(brains.rodmaker.lines[6], 'Object'), 'OUTLIVES THEM BOTH');
  assert.equal(brainEyebrow(brains.wigmaker.lines[6], 'Object'), 'STILL ASKED FOR');
  assert.equal(brainEyebrow(brains.globemaker.lines[6], 'Object'), 'SHAPE OF HOME');
  assert.equal(brainEyebrow(brains.jetcarver.lines[6], 'Object'), 'LONG AFTER');
  // Topics are the craft, not the maker or a measure.
  for (const name of ['hugh', 'marta', 'elias', 'rosa', 'tomas', 'agnes', 'tonkin', 'pencil', 'like'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  // Beds by meaning, none lofi: livelihood ordering warm, lamps
  // blooming over a town airy, a little earth glass, grief
  // turning to a smile hope-rising.
  assert.equal(bgmPlanFor(stories.fletcher, stories.fletcher.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.rodmaker, stories.rodmaker.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.lamplighter, stories.lamplighter.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.globemaker, stories.globemaker.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.jetcarver, stories.jetcarver.map(() => 4))!.trackId, 'track-hope-rise');
  assert.notEqual(bgmPlanFor(stories.wigmaker, stories.wigmaker.map(() => 4))!.trackId, 'track-lofi-focus');
  // Subject art is the craft itself on every scene.
  const mkScene = (caption: string, i: number) => ({ id: `f${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.fletcher, /Fletcher/], [stories.rodmaker, /Split-cane rod maker/],
    [stories.lamplighter, /Lamplighter/], [stories.wigmaker, /Wig maker/],
    [stories.globemaker, /Globe maker/], [stories.jetcarver, /Jet carver/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind spoon carver/bodger/cork cutter/rush weaver/scythe maker: emotion by cause, honest hero/subject', async () => {
  const { bgmPlanFor } = await import('./pulseBrain');
  const { enhanceGeneratedScenes } = await import('./pulseBridge');
  const stories: Record<string, string[]> = {
    spooncarver: [
      'In a lane above the harbour, Tomas carves a love spoon from a single billet of sycamore.',
      'He hollows the bowl with a crook knife, then pierces a heart and a cage of loose balls above it.',
      'One slip of the gouge and the cage bars snap, and a month of evenings is firewood.',
      'Factory souvenirs now crowd the gift shops, and his bench by the window stands empty most weeks.',
      'Then he lifts it to the window and the pierced heart throws a small bright shadow on the wall.',
      'The couple laughed, held it between them, and asked him to carve their initials under the bowl.',
      'A spoon, he says, is only wood until somebody is still asked for it at the table.',
    ],
    bodger: [
      'Under a tarpaulin in the beechwood, Elin turns chair legs on a pole lathe her grandfather built.',
      'The treadle pumps, the cord spins the green wood back and forth, and her chisel shaves a bead and a cove.',
      'If the cord frays through mid-cut, the leg kicks free and the half-turned rung is ruined.',
      'The furniture sheds buy turned legs by the thousand, and the woodland workshop sits idle through winter.',
      'She frees the finished leg and it rolls true across the bench, every bead catching the light.',
      "The chairmaker grinned, ran his thumb along it, and ordered a winter's worth on the spot.",
      'Green wood, she says, remembers the tree, and a chair is just a forest that learned to sit still.',
    ],
    corkcutter: [
      'In an oak grove outside the village, Mateu strips bark in great curved sheets with a short axe.',
      'He stacks the planks to season, then punches wine corks one by one and sorts them by grain.',
      'Cut too deep and the tree is wounded for a decade, and the next harvest comes thin and scarred.',
      'Screw caps and plastic stoppers took the bottlers, and half the grove goes unstripped each year.',
      'He pops a finished cork from a bottle and it sighs out whole, springing back in his palm.',
      'The vintner laughed, poured for the whole table, and asked for a thousand more by harvest.',
      'Bark, he says, is a coat the tree lends you, and it only asks you to wait nine years.',
    ],
    rushweaver: [
      'By the slow river at dawn, Priya cuts tall rushes and bundles them to dry under the eaves.',
      'She twists each stem into cord, then plaits the cords over a frame into a floor mat.',
      "One damp bundle left in the pile and mould creeps through the whole winter's weaving.",
      'Printed plastic mats fill the market stalls, and her loom corner gathers dust between fairs.',
      'She unrolls the finished mat and the river pattern runs unbroken from edge to edge.',
      'Neighbours came in barefoot, laughing, and stood on it just to feel the cool weave.',
      'A mat, she says, is a river you can keep, if your hands are patient enough to plait it.',
    ],
    scythemaker: [
      'In a forge by the mill stream, Bram forges scythe blades from a ribbon of layered steel.',
      'He peens the edge with a hammer on a small anvil, drawing it thin enough to shave grass.',
      'One hidden fold in the steel and the blade cracks along the edge at the first heavy swathe.',
      'Tractor mowers took the meadows, and his order book thins to a page a year.',
      'He swings it through the long grass and the whole swathe falls in one silent green wave.',
      'The farmers whooped, took turns with the snath, and bought every blade he had finished.',
      'A scythe, he says, sings only for the arms that keep time with it.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw risk behind a phrase, an
  // if that frays/ruins, a cut too deep and mould creeping are
  // fear; substitution decline (factory/plastic/printed/tractor
  // taking the trade, idle workshop, thinning order book) is
  // sad; the finished thing performing is wonder; laughing/
  // grinning/whooping reaction is joy; a saying close is calm.
  for (const b of Object.values(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm');
    assert.equal(b.lines[1].feltEmotion, 'calm');
    assert.equal(b.lines[2].feltEmotion, 'fear');
    assert.equal(b.lines[3].feltEmotion, 'sad');
    assert.equal(b.lines[4].feltEmotion, 'wonder');
    assert.equal(b.lines[4].role, 'turn');
    assert.equal(b.lines[5].feltEmotion, 'joy');
    assert.equal(b.lines[5].role, 'payoff');
    assert.equal(b.lines[6].feltEmotion, 'calm');
    assert.equal(b.lines[0].concept, null); // a love spoon is not Love the theme
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE');
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET');
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL');
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED');
    // Decline is its own grief section after fear, not fear music.
    assert.ok(b.sections.some(s => s.from === 3 && s.emotion === 'sad'));
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
  }
  // Honest heroes: worked thing/product, not setting, material
  // modifier, reacting person or measure.
  assert.equal(brainHero(brains.spooncarver.lines[0], 'Object'), 'Spoon');
  assert.equal(brainHero(brains.spooncarver.lines[2], 'Object'), 'Bars');
  assert.equal(brainHero(brains.spooncarver.lines[3], 'Object'), 'Bench');
  assert.equal(brainHero(brains.spooncarver.lines[6], 'Object'), 'Spoon');
  assert.equal(brainHero(brains.bodger.lines[0], 'Object'), 'Chair');
  assert.equal(brainHero(brains.bodger.lines[4], 'Object'), 'Leg');
  assert.equal(brainHero(brains.bodger.lines[5], 'Object'), 'Leg'); // pronoun/measure carries product
  assert.equal(brainHero(brains.bodger.lines[6], 'Object'), 'Wood');
  assert.equal(brainHero(brains.corkcutter.lines[1], 'Object'), 'Corks');
  assert.equal(brainHero(brains.corkcutter.lines[3], 'Object'), 'Grove');
  assert.equal(brainHero(brains.corkcutter.lines[5], 'Object'), 'Cork'); // not Vintner, not Bark
  assert.equal(brainHero(brains.rushweaver.lines[0], 'Object'), 'Rushes');
  assert.equal(brainHero(brains.rushweaver.lines[1], 'Object'), 'Mat');
  assert.equal(brainHero(brains.rushweaver.lines[3], 'Object'), 'Loom');
  assert.equal(brainHero(brains.scythemaker.lines[0], 'Object'), 'Scythe');
  assert.equal(brainHero(brains.scythemaker.lines[2], 'Object'), 'Blade');
  assert.equal(brainHero(brains.scythemaker.lines[3], 'Object'), 'Book');
  // Frame/close eyebrows say the story, not a rotated template.
  assert.equal(brainEyebrow(brains.bodger.lines[0], 'Object'), 'THE BEECHWOOD');
  assert.equal(brainEyebrow(brains.corkcutter.lines[0], 'Object'), 'THE OAK GROVE');
  assert.equal(brainEyebrow(brains.scythemaker.lines[0], 'Object'), 'THE FORGE');
  assert.equal(brainEyebrow(brains.spooncarver.lines[6], 'Object'), 'STILL ASKED FOR');
  assert.equal(brainEyebrow(brains.bodger.lines[6], 'Object'), 'SIT STILL');
  assert.equal(brainEyebrow(brains.corkcutter.lines[6], 'Object'), 'WORTH THE WAIT');
  assert.equal(brainEyebrow(brains.rushweaver.lines[6], 'Object'), 'A RIVER TO KEEP');
  assert.equal(brainEyebrow(brains.scythemaker.lines[6], 'Object'), 'KEEP TIME');
  // Topics are the craft (stemmed, hook-boosted), not maker/time.
  for (const name of ['tomas', 'elin', 'mateu', 'priya', 'bram', 'dawn', 'outside', 'tall'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.spooncarver.topicWords.includes('spoon'));
  assert.ok(brains.rushweaver.topicWords.includes('rush'));
  assert.ok(brains.scythemaker.topicWords.includes('scythe'));
  // Beds by meaning, none lofi: quiet still-asked recognition
  // glass; livelihood/social payoff warm.
  assert.equal(bgmPlanFor(stories.spooncarver, stories.spooncarver.map(() => 4))!.trackId, 'track-ambient-glass');
  for (const k of ['bodger', 'corkcutter', 'rushweaver', 'scythemaker'])
    assert.equal(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-warm-studio', k);
  // Subject art is the craft itself on every scene (inheritance
  // carries pronoun/reaction/close lines naming no subject).
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.spooncarver, /Spoon carver/], [stories.bodger, /Bodger pole lathe/],
    [stories.corkcutter, /Cork cutter/], [stories.rushweaver, /Rush weaver/],
    [stories.scythemaker, /Scythe maker/]] as const)
    for (const labels of labelsOf(caps)) assert.match(labels, label);
});

test('blind holdout: orrery / wooden ski / lobster pot / iron-gall ink / shadow puppet', () => {
  const stories: Record<string, string[]> = {
    orrery: [
      'In a brass workshop above the harbour, Nadia builds orreries that carry six planets on turning arms.',
      'She files each gear tooth by hand, then sets the planets circling a gilded sun.',
      'One tooth cut a hair too deep and the whole mechanism judders to a halt.',
      'Phone apps now show the planets for free, and her order book stays shut most months.',
      'She winds the crank and Saturn swings past Jupiter, every arm keeping its own slow year.',
      'The schoolchildren gasped, crowded round the table, and begged to turn the crank themselves.',
      'An orrery, she says, is the sky made small enough to hold in both hands.',
    ],
    skimaker: [
      'In a pine shed below the pass, Jonah shapes wooden skis from ash planks steamed over a kettle.',
      'He bends each tip upward in a wooden form and planes the base until it shines.',
      'If the grain runs out at the bend, the tip snaps on the first hard landing.',
      'Factory skis fill the rental racks now, and his steam box stands cold most winters.',
      'He steps in, pushes off, and the pair carves a clean white arc down the meadow.',
      'His neighbours whooped from the fence and queued to try them before the light went.',
      'A ski, he says, is a plank that learned to trust the snow.',
    ],
    lobsterpot: [
      'On the quay before the boats go out, Miriam weaves lobster pots from willow withies.',
      'She bends each withy round a hoop, then laces the funnel throat that lets the catch in.',
      "One weak withy and the pot bursts open on the rocks, and a week's catch walks free.",
      'Wire traps stack the harbour wall now, and her withy pile shrinks every season.',
      'She hauls the pot over the side and three lobsters wave their claws in the morning light.',
      'The crew laughed, held up the biggest, and asked her to weave six more before spring.',
      'A pot, she says, is a door that only opens one way.',
    ],
    inkmaker: [
      'In a cellar under the bookshop, Tomas brews iron-gall ink from oak galls and rusted nails.',
      'He steeps the crushed galls, stirs in iron water, and watches the brew turn black as it meets the air.',
      'Too much iron and the ink eats through the page, leaving lace where the words were.',
      'Bottled ink fills the shop shelves, and his demijohns gather dust in the dark.',
      'He dips a quill and writes his name, and the line darkens from grey to black as it dries.',
      'The calligrapher smiled, filled a page in one sitting, and ordered a jar for every student.',
      'Ink, he says, is a shadow you can keep in a bottle.',
    ],
    shadowpuppet: [
      'Behind a cotton screen in the night market, Sari cuts shadow puppets from buffalo hide.',
      'She punches each joint with a chisel and links the limbs with knotted thread.',
      "One tear at a shoulder joint and the hero's arm hangs useless for the whole show.",
      'Phone videos hold the crowds now, and her screen stays folded most festival nights.',
      'She lifts the lamp and the prince rides across the screen, his horse galloping over a paper sea.',
      'The children shrieked with delight, clapped in rhythm, and called for the battle scene again.',
      'A shadow, she says, is a story the light tells when something stands in its way.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw disabling the work
  // (juddering halt, snapping tip, bursting pot, ink eating the
  // page, hanging arm) is fear; a substitute medium/material
  // (phone apps/videos, factory skis, wire traps, bottled ink)
  // while the book stays shut / screen stays folded / pile
  // shrinks is sad; the finished thing demonstrating itself
  // (cosmos turning, arc carved, catch alive, line darkening,
  // silhouette performing) is wonder; gasp/shriek with crowd or
  // encore behaviour is joy, not fear; a saying close is calm.
  for (const b of Object.values(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm');
    assert.equal(b.lines[1].feltEmotion, 'calm');
    assert.equal(b.lines[2].feltEmotion, 'fear');
    assert.equal(b.lines[3].feltEmotion, 'sad');
    assert.equal(b.lines[4].feltEmotion, 'wonder');
    assert.equal(b.lines[4].role, 'turn');
    assert.equal(b.lines[5].feltEmotion, 'joy');
    assert.equal(b.lines[5].role, 'payoff');
    assert.equal(b.lines[6].feltEmotion, 'calm');
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE');
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET');
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL');
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED');
    // Decline is its own grief section after fear; the wonder+
    // joy lift is one bright section labelled by its landing.
    assert.ok(b.sections.some(s => s.from === 3 && s.emotion === 'sad'));
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && s.emotion === 'joy'));
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
  }
  // No concept hijack: a depicted cosmos is not the sky, a
  // performed battle scene is not Conflict, lace left by eaten
  // paper is not a theme.
  for (const b of Object.values(brains))
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
  // Honest heroes: worked product head, thing at risk, decline
  // thing left, demonstrated thing, reaction object — not
  // Planets/Over/Lobster/Galls/Shadow, Sun/Jupiter, Catch/
  // Stack/Crowds, Pair/Fence/Quill/Calligrapher/Lamp/Conflict.
  assert.equal(brainHero(brains.orrery.lines[0], 'Object'), 'Orrery');
  assert.equal(brainHero(brains.orrery.lines[2], 'Object'), 'Mechanism');
  assert.equal(brainHero(brains.orrery.lines[4], 'Object'), 'Crank');
  assert.equal(brainHero(brains.orrery.lines[5], 'Object'), 'Crank');
  assert.equal(brainHero(brains.skimaker.lines[0], 'Object'), 'Ski');
  assert.equal(brainHero(brains.skimaker.lines[4], 'Object'), 'Arc');
  assert.equal(brainHero(brains.skimaker.lines[5], 'Object'), 'Ski'); // try-them carries product
  assert.equal(brainHero(brains.lobsterpot.lines[0], 'Object'), 'Pot');
  assert.equal(brainHero(brains.lobsterpot.lines[3], 'Object'), 'Pile');
  assert.equal(brainHero(brains.lobsterpot.lines[5], 'Object'), 'Pot'); // weave-more carries product
  assert.equal(brainHero(brains.inkmaker.lines[0], 'Object'), 'Ink');
  assert.equal(brainHero(brains.inkmaker.lines[4], 'Object'), 'Line');
  assert.equal(brainHero(brains.inkmaker.lines[5], 'Object'), 'Jar');
  assert.equal(brainHero(brains.shadowpuppet.lines[0], 'Object'), 'Puppet');
  assert.equal(brainHero(brains.shadowpuppet.lines[3], 'Object'), 'Screen');
  assert.equal(brainHero(brains.shadowpuppet.lines[5], 'Object'), 'Scene');
  // Frame/close eyebrows say the story, not a rotated template.
  assert.equal(brainEyebrow(brains.skimaker.lines[0], 'Object'), 'THE PINE SHED');
  assert.equal(brainEyebrow(brains.inkmaker.lines[0], 'Object'), 'THE CELLAR');
  assert.equal(brainEyebrow(brains.shadowpuppet.lines[0], 'Object'), 'THE COTTON SCREEN');
  assert.equal(brainEyebrow(brains.orrery.lines[6], 'Object'), 'SMALL ENOUGH TO HOLD');
  assert.equal(brainEyebrow(brains.skimaker.lines[6], 'Object'), 'TRUST IT');
  assert.equal(brainEyebrow(brains.lobsterpot.lines[6], 'Object'), 'ONE WAY ONLY');
  assert.equal(brainEyebrow(brains.inkmaker.lines[6], 'Object'), 'A SHADOW KEPT');
  assert.equal(brainEyebrow(brains.shadowpuppet.lines[6], 'Object'), 'THE LIGHT TELLS IT');
  // Topics are the craft (3-letter ink/ski/pot included), not
  // maker, material, place or a preposition.
  for (const name of ['nadia', 'jonah', 'miriam', 'tomas', 'sari', 'over', 'wooden', 'cotton', 'cellar', 'market'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.orrery.topicWords.includes('orrery'));
  assert.ok(brains.skimaker.topicWords.includes('ski'));
  assert.ok(brains.lobsterpot.topicWords.includes('pot'));
  assert.ok(brains.inkmaker.topicWords.includes('ink'));
  assert.ok(brains.shadowpuppet.topicWords.includes('puppet'));
  // Social/livelihood payoff bed, none lofi.
  for (const k of Object.keys(stories))
    assert.equal(bgmPlanFor(stories[k], stories[k].map(() => 4))!.trackId, 'track-warm-studio', k);
  // Subject art is the craft itself on every scene, single
  // panel: order book / harbour wall / depicted horse context
  // is not drawn beside it.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.orrery, /Orrery maker/], [stories.skimaker, /Wooden ski maker/],
    [stories.lobsterpot, /Lobster pot weaver/], [stories.inkmaker, /Iron-gall ink maker/],
    [stories.shadowpuppet, /Shadow puppet cutter/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind holdout: bonsai / kintsugi / vine pruner / glass harmonica / quilt restorer', () => {
  const stories: Record<string, string[]> = {
    bonsai: [
      'On a shaded bench behind the nursery, Kenji tends bonsai pines older than his grandfather.',
      'He wires each branch with copper, then prunes the needles bud by bud through spring.',
      'One week without water and the oldest pine browns from the tips inward.',
      'Plastic trees fill the gift-shop shelves now, and his watering bench stands empty most days.',
      'He lifts the pot into morning light and the whole miniature forest holds its breath in green.',
      'The schoolchildren crowded round, counted the tiny cones, and begged to water the smallest pine.',
      'A bonsai, he says, is a mountain that agreed to live in a bowl.',
    ],
    kintsugi: [
      'In a quiet studio above the tea house, Aiko mends broken bowls with gold-dusted lacquer.',
      'She fits each shard along the crack, then brushes gold into the seam until it glows.',
      'One shard set a breath too high and the bowl rocks instead of resting flat.',
      'Factory bowls stack the supermarket shelves now, and her lacquer pots gather dust.',
      'She pours tea and the golden cracks hold the light like rivers on a map.',
      'The widow who brought it wept, then smiled and asked her to mend her wedding cup too.',
      'A crack, she says, is where the bowl tells the truth about its life.',
    ],
    vinepruner: [
      'On a stony hillside above the river, Marta prunes old vines her family planted a century ago.',
      'She cuts each cane back to two buds, then ties the cordon flat against the wire.',
      'One cut too close to the bud and the whole spur dies before spring.',
      'Machine-pruned rows march across the valley now, and her hillside goes untended most winters.',
      'She snaps a ripe bunch free and the grapes glow amber against the low sun.',
      'The vintners laughed, tasted the must, and ordered every crate the hillside could give.',
      'An old vine, she says, remembers every summer it survived.',
    ],
    harmonica: [
      'In a glass workshop by the canal, Felix tunes a glass harmonica of nested spinning bowls.',
      'He wets his fingertips and touches each rim, listening for the note that wavers.',
      'One bowl chipped at the edge and the whole scale shrieks instead of singing.',
      'Synthetic tones fill the concert halls now, and his bowls sit silent under cloth.',
      'He sets the spindle turning and a chord rises like breath over still water.',
      'The audience gasped, then applauded and called for the lullaby again.',
      'Glass, he says, only sings when a wet hand asks it gently.',
    ],
    quilt: [
      'At a long table in the village hall, Ruth restores heirloom quilts stitched by grandmothers.',
      'She unpicks each faded patch, then sews in cloth matched thread by thread to the old.',
      'One patch pulled too tight and the whole quilt puckers around the repair.',
      'Printed blankets pile the market stalls now, and her quilting frame stands folded most months.',
      'She shakes the quilt open and a hundred summers of colour bloom across the table.',
      'The family gathered round, found their names in the corner, and laughed through tears.',
      'A quilt, she says, is a family that learned to keep each other warm.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw browning/rocking/shrieking/
  // puckering/killing is fear; a substitute filling shelves/
  // stalls/halls while the bench stands empty, pots gather dust,
  // hillside goes untended, bowls sit silent, frame stands
  // folded is sad; the thing holding breath/light, glowing
  // against the sun, sounding a chord, blooming colour is
  // wonder; crowd begging, grief smiling, buyers ordering,
  // encore applause, family laughing is joy; saying close calm.
  for (const b of Object.values(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm');
    assert.equal(b.lines[1].feltEmotion, 'calm');
    assert.equal(b.lines[2].feltEmotion, 'fear');
    assert.equal(b.lines[3].feltEmotion, 'sad');
    assert.equal(b.lines[4].feltEmotion, 'wonder');
    assert.equal(b.lines[4].role, 'turn');
    assert.equal(b.lines[5].feltEmotion, 'joy');
    assert.equal(b.lines[5].role, 'payoff');
    assert.equal(b.lines[6].feltEmotion, 'calm');
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE');
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET');
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL');
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED');
    assert.ok(b.sections.some(s => s.from === 3 && s.emotion === 'sad'));
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && s.emotion === 'joy'));
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
  }
  // Honest heroes: worked head, honest process part, thing at
  // risk, thing left, demonstrated thing/part, reaction object
  // or carried product — not Century/Heirloom/Of, Sun, Fill,
  // Machine, Pot, Spindle, Vintners, Schoolchildren, Hand.
  assert.equal(brainHero(brains.bonsai.lines[0], 'Object'), 'Bonsai');
  assert.equal(brainHero(brains.bonsai.lines[4], 'Object'), 'Forest');
  assert.equal(brainHero(brains.bonsai.lines[5], 'Object'), 'Pine');
  assert.equal(brainHero(brains.kintsugi.lines[0], 'Object'), 'Bowl');
  assert.equal(brainHero(brains.kintsugi.lines[2], 'Object'), 'Bowl');
  assert.equal(brainHero(brains.kintsugi.lines[4], 'Object'), 'Cracks');
  assert.equal(brainHero(brains.kintsugi.lines[5], 'Object'), 'Cup');
  assert.equal(brainHero(brains.vinepruner.lines[0], 'Object'), 'Vine');
  assert.equal(brainHero(brains.vinepruner.lines[2], 'Object'), 'Spur');
  assert.equal(brainHero(brains.vinepruner.lines[3], 'Object'), 'Hillside');
  assert.equal(brainHero(brains.vinepruner.lines[4], 'Object'), 'Grapes');
  assert.equal(brainHero(brains.vinepruner.lines[5], 'Object'), 'Vine');
  assert.equal(brainHero(brains.harmonica.lines[0], 'Object'), 'Harmonica');
  assert.equal(brainHero(brains.harmonica.lines[1], 'Object'), 'Note');
  assert.equal(brainHero(brains.harmonica.lines[2], 'Object'), 'Scale');
  assert.equal(brainHero(brains.harmonica.lines[3], 'Object'), 'Bowls');
  assert.equal(brainHero(brains.harmonica.lines[4], 'Object'), 'Chord');
  assert.equal(brainHero(brains.harmonica.lines[6], 'Object'), 'Glass');
  assert.equal(brainHero(brains.quilt.lines[0], 'Object'), 'Quilt');
  assert.equal(brainHero(brains.quilt.lines[5], 'Object'), 'Names');
  // Indefinite-article frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.bonsai.lines[0], 'Object'), 'THE SHADED BENCH');
  assert.equal(brainEyebrow(brains.kintsugi.lines[0], 'Object'), 'THE TEA HOUSE');
  assert.equal(brainEyebrow(brains.vinepruner.lines[0], 'Object'), 'THE STONY HILLSIDE');
  assert.equal(brainEyebrow(brains.quilt.lines[0], 'Object'), 'THE LONG TABLE');
  assert.equal(brainEyebrow(brains.bonsai.lines[6], 'Object'), 'A MOUNTAIN IN A BOWL');
  assert.equal(brainEyebrow(brains.kintsugi.lines[6], 'Object'), 'TELLS THE TRUTH');
  assert.equal(brainEyebrow(brains.harmonica.lines[6], 'Object'), 'ONLY WHEN ASKED GENTLY');
  assert.equal(brainEyebrow(brains.quilt.lines[6], 'Object'), 'KEEP EACH OTHER WARM');
  for (const name of ['kenji', 'aiko', 'marta', 'felix', 'ruth', 'century', 'stony', 'heirloom', 'nursery'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.bonsai.topicWords.includes('bonsai'));
  assert.ok(brains.kintsugi.topicWords.includes('bowl'));
  assert.ok(brains.vinepruner.topicWords.includes('vine'));
  assert.ok(brains.harmonica.topicWords.includes('harmonica'));
  assert.ok(brains.quilt.topicWords.includes('quilt'));
  // Beds by meaning, not one warm/lofi bed for five social
  // payoffs: living miniature airy, repair grief-to-smile hope,
  // harvest livelihood warm, glass instrument glass, family
  // heritage warm.
  assert.equal(bgmPlanFor(stories.bonsai, stories.bonsai.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.kintsugi, stories.kintsugi.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.vinepruner, stories.vinepruner.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.harmonica, stories.harmonica.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.quilt, stories.quilt.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single panel.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.bonsai, /Bonsai keeper/], [stories.kintsugi, /Kintsugi repairer/],
    [stories.vinepruner, /Old-vine pruner/], [stories.harmonica, /Glass harmonica tuner/],
    [stories.quilt, /Quilt restorer/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind holdout: kelp farmer / cinnamon peeler / felt maker / lithographer / bowyer', () => {
  const stories: Record<string, string[]> = {
    kelp: [
      'In a cold bay beyond the harbour, Sanna farms kelp on long ropes anchored below the tide.',
      'She seeds twine with spores in spring, then lowers each line into green water.',
      'One rope chafed through in a storm and the whole harvest drifts away before dawn.',
      'Plastic nets and imported seaweed fill the market now, and her ropes hang empty most seasons.',
      'She hauls a line up hand over hand and emerald fronds stream shining in the morning light.',
      'The chefs tasted a strip, laughed, and ordered every bundle she could dry.',
      'Kelp, she says, is a forest that learned to breathe underwater.',
    ],
    cinnamon: [
      'In a spice garden above the coast, Ravi peels cinnamon bark from slender coppiced stems.',
      'He scrapes the outer bark away, then rolls the inner skin into tight golden quills.',
      'One cut too deep into the stem and the whole shoot withers before it can regrow.',
      'Powdered cassia fills the supermarket shelves now, and his peeling bench stands empty most weeks.',
      'He unrolls a fresh quill and its warm perfume rises like sunlight through leaves.',
      'The bakers sniffed the bundle, grinned, and bought every quill he had dried.',
      'Cinnamon, he says, is bark that remembers the sun.',
    ],
    felt: [
      'In a draughty barn at the edge of the moor, Elin makes felt from raw sheep wool.',
      'She lays dyed fibres in thin layers, then rolls them in hot soapy water until they lock.',
      'One layer laid too thin and the whole sheet tears apart when she lifts it.',
      'Synthetic fleece piles the clothing racks now, and her rolling table stands bare most months.',
      'She shakes the finished felt open and a sunset of reds and golds blooms across the barn.',
      'The dancers tried the shawls on, spun laughing, and ordered one in every colour.',
      'Felt, she says, is wool that learned to hold hands.',
    ],
    litho: [
      'In a print room smelling of ink and stone dust, Tomas draws on limestone with a greasy crayon.',
      'He etches the stone with gum and acid, then rolls ink across its damp surface.',
      'One fingerprint on the polished stone and the whole image prints as a ghostly smudge.',
      'Digital posters cover the city walls now, and his great press stands silent most days.',
      'He peels the paper back and a harbour at dawn rises in ink from the stone.',
      'The gallery visitors gasped, then applauded and bought every print in the edition.',
      'A stone, he says, remembers every hand that drew on it.',
    ],
    bowyer: [
      'In a workshop under the yew trees, Harun shapes longbows from seasoned staves.',
      'He shaves the belly flat with a drawknife, then bends each limb a little further on the tiller.',
      'One grain lifted along the back and the whole bow could snap at full draw.',
      'Fibreglass bows line the sports shops now, and his tiller stands empty most winters.',
      'He strings the finished bow and its limbs curve like a crescent moon come to earth.',
      'The archers drew it, grinned at the cast, and ordered bows for the whole club.',
      'A bow, he says, is a tree that learned to bend without breaking.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw and the whole work harmed
  // is fear; ropes hanging empty / bench, table, press, tiller
  // standing empty, bare or silent is sad; a demonstration with
  // a sensory result (fronds streaming shining, perfume rising,
  // colour blooming across, an image rising as paper peels
  // back, limbs curving like a moon) is wonder; tasting,
  // grinning, spinning, applauding and ordering reactions are
  // joy; saying closes calm.
  for (const b of Object.values(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm');
    assert.equal(b.lines[1].feltEmotion, 'calm');
    assert.equal(b.lines[2].feltEmotion, 'fear');
    assert.equal(b.lines[3].feltEmotion, 'sad');
    assert.equal(b.lines[4].feltEmotion, 'wonder');
    assert.equal(b.lines[4].role, 'turn');
    assert.equal(b.lines[5].feltEmotion, 'joy');
    assert.equal(b.lines[5].role, 'payoff');
    assert.equal(b.lines[6].feltEmotion, 'calm');
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE');
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET');
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL');
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED');
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'));
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && s.emotion === 'joy'));
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
  }
  // Honest heroes: worked thing, honest process part, thing at
  // risk, thing left, demonstrated thing/part, reaction object
  // — not Storm, Market, Outer, Sun, Synthetic, Dancers, Print,
  // Fingerprint, Cover, Harbour, Flat or Grain.
  assert.equal(brainHero(brains.kelp.lines[0], 'Object'), 'Kelp');
  assert.equal(brainHero(brains.kelp.lines[2], 'Object'), 'Harvest');
  assert.equal(brainHero(brains.kelp.lines[3], 'Object'), 'Ropes');
  assert.equal(brainHero(brains.kelp.lines[4], 'Object'), 'Fronds');
  assert.equal(brainHero(brains.cinnamon.lines[1], 'Object'), 'Bark');
  assert.equal(brainHero(brains.cinnamon.lines[2], 'Object'), 'Shoot');
  assert.equal(brainHero(brains.cinnamon.lines[6], 'Object'), 'Cinnamon');
  assert.equal(brainHero(brains.felt.lines[2], 'Object'), 'Sheet');
  assert.equal(brainHero(brains.felt.lines[3], 'Object'), 'Table');
  assert.equal(brainHero(brains.felt.lines[5], 'Object'), 'Shawls');
  assert.equal(brainHero(brains.litho.lines[0], 'Object'), 'Limestone');
  assert.equal(brainHero(brains.litho.lines[2], 'Object'), 'Image');
  assert.equal(brainHero(brains.litho.lines[3], 'Object'), 'Press');
  assert.equal(brainHero(brains.litho.lines[4], 'Object'), 'Paper');
  assert.equal(brainHero(brains.bowyer.lines[0], 'Object'), 'Longbow');
  assert.equal(brainHero(brains.bowyer.lines[1], 'Object'), 'Belly');
  assert.equal(brainHero(brains.bowyer.lines[2], 'Object'), 'Bow');
  // Hook place frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.kelp.lines[0], 'Object'), 'THE COLD BAY');
  assert.equal(brainEyebrow(brains.cinnamon.lines[0], 'Object'), 'THE SPICE GARDEN');
  assert.equal(brainEyebrow(brains.felt.lines[0], 'Object'), 'THE DRAUGHTY BARN');
  assert.equal(brainEyebrow(brains.kelp.lines[6], 'Object'), 'BREATHE UNDERWATER');
  assert.equal(brainEyebrow(brains.cinnamon.lines[6], 'Object'), 'REMEMBERS THE SUN');
  assert.equal(brainEyebrow(brains.felt.lines[6], 'Object'), 'HOLD HANDS');
  assert.equal(brainEyebrow(brains.litho.lines[6], 'Object'), 'WHAT IT KEEPS');
  assert.equal(brainEyebrow(brains.bowyer.lines[6], 'Object'), 'BEND WITHOUT BREAKING');
  for (const name of ['sanna', 'ravi', 'elin', 'tomas', 'harun', 'beyond', 'draughty', 'greasy'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.kelp.topicWords.includes('kelp'));
  assert.ok(brains.cinnamon.topicWords.includes('cinnamon'));
  assert.ok(brains.felt.topicWords.includes('felt'));
  assert.ok(brains.litho.topicWords.includes('stone'));
  assert.ok(brains.bowyer.topicWords.includes('longbow'));
  // Beds by story world, not one lofi bed for five payoffs:
  // living-water harvest airy, spice and fibre livelihood
  // warm, image-from-stone discovery glass, bend-without-
  // breaking resilience hope.
  assert.equal(bgmPlanFor(stories.kelp, stories.kelp.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.cinnamon, stories.cinnamon.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.felt, stories.felt.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.litho, stories.litho.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.bowyer, stories.bowyer.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the craft itself on every scene, single
  // panel — no mushrooms for kelp spores, no quill cutter or
  // perfume bottles for cinnamon, no home object for felt
  // fibres locking, no mountain for a litho stone, no
  // fletcher for a bowyer's archers.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.kelp, /Kelp farmer/], [stories.cinnamon, /Cinnamon peeler/],
    [stories.felt, /Felt maker/], [stories.litho, /Lithographer/],
    [stories.bowyer, /Bowyer/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind holdout: bow maker / snowshoe maker / canoe builder / chocolate maker / chain maker', () => {
  const stories: Record<string, string[]> = {
    bowmaker: [
      'In a narrow Paris workshop, Claire planes a pernambuco stick until it balances on one fingertip.',
      'She combs white horsehair into a ribbon and knots it into the frog with silk thread.',
      'Heat the stick a breath too long over the flame and the camber sags beyond rescue.',
      'Carbon bows arrive by the crate now, and young players rarely ask who made theirs.',
      'When the cellist draws the finished bow, the low string speaks before her hand seems to move.',
      'The hall went quiet, then applause rolled down from the balcony.',
      '"A bow, she says, is only a stick that learned to listen."',
    ],
    snowshoe: [
      'Above the frozen lake, Tomas steams white ash until it bends around the snowshoe frame.',
      'He laces rawhide across the frame in a tight diamond web, toe cord first.',
      'Leave the rawhide damp overnight and by morning the whole web slackens and sags.',
      'Plastic snowshoes hang in every rental shop, and his ash frames wait unsold through another winter.',
      'At dawn he steps onto fresh powder and floats where his boots would have sunk to the knee.',
      'His granddaughter laughed and raced him to the pine trees.',
      '"A snowshoe, he says, is a promise the snow keeps."',
    ],
    canoe: [
      'On the riverbank, Wren peels birch bark in one wide sheet for a canoe hull.',
      'She stitches the bark panels with spruce root and seals each seam with warm pitch.',
      'Drive a stitch too hard and the bark splits from seam to gunwale.',
      "Aluminium canoes line the outfitter's dock, and nobody orders bark boats for the season.",
      'Launched at first light, the canoe slides over black water without a ripple behind it.',
      'A heron lifted from the reeds as they passed.',
      '"A canoe, she says, should borrow the river, not fight it."',
    ],
    chocolate: [
      'In a stone courtyard, Lucia roasts cacao beans until their shells crackle like dry leaves.',
      'She grinds the nibs on a heated metate, rolling the stone until the paste turns glossy.',
      'Let the grinding stone cool and the cacao seizes into a gritty, stubborn mass.',
      'Factory bars fill the market stalls, and her stone-ground discs sell to fewer neighbours each year.',
      'She whisks a disc into hot water and cinnamon steam rises over the cup.',
      'The children crowded close, asking for the first sip.',
      '"Chocolate, she says, remembers every hand that ground it."',
    ],
    chainmaker: [
      'In a soot-black forge, Abel hammers iron rod into oval links for anchor chain.',
      'He welds each link shut at white heat and tests it with a hammer blow.',
      'Miss the weld by a heartbeat and the link opens under the first heavy strain.',
      'Imported chain comes off the ships by the tonne, and his forge fires fewer days each month.',
      'When the anchor chain runs out through the hawse, every link holds as the ship swings.',
      'The harbour master nodded and ordered another length.',
      '"A chain, he says, is only as honest as its weakest weld."',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: imperative excess/neglect + harm
  // consequence is fear; displacement (rarely asked, unsold,
  // nobody ordering, fewer neighbours/days) is sad; effortless
  // demonstration (string speaking, floating, ripple-free
  // sliding, steam rising, every link holding) is wonder;
  // applause, laughing, eager children and ordering reactions
  // are joy (a heron answering is quiet wonder); closes calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm', name);
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, name === 'canoe' ? 'wonder' : 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), name === 'canoe' ? 'THE HERON' : 'WELL RECEIVED', name);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && (s.emotion === 'joy' || s.emotion === 'wonder')), name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
  }
  // Honest heroes: worked thing/part, thing at risk, thing
  // left, demonstrated thing, reaction object — not Paris, It,
  // Theirs, Leave, Let, Miss, Plastic, Fill, Ships, Anchor,
  // Harbour or Fingertip.
  assert.equal(brainHero(brains.bowmaker.lines[0], 'Object'), 'Stick');
  assert.equal(brainHero(brains.bowmaker.lines[1], 'Object'), 'Horsehair');
  assert.equal(brainHero(brains.bowmaker.lines[2], 'Object'), 'Camber');
  assert.equal(brainHero(brains.bowmaker.lines[3], 'Object'), 'Bow');
  assert.equal(brainHero(brains.snowshoe.lines[0], 'Object'), 'Snowshoe');
  assert.equal(brainHero(brains.snowshoe.lines[2], 'Object'), 'Web');
  assert.equal(brainHero(brains.snowshoe.lines[3], 'Object'), 'Frame');
  assert.equal(brainHero(brains.snowshoe.lines[4], 'Object'), 'Powder');
  assert.equal(brainHero(brains.canoe.lines[0], 'Object'), 'Canoe');
  assert.equal(brainHero(brains.canoe.lines[2], 'Object'), 'Bark');
  assert.equal(brainHero(brains.canoe.lines[3], 'Object'), 'Boat');
  assert.equal(brainHero(brains.chocolate.lines[0], 'Object'), 'Cacao');
  assert.equal(brainHero(brains.chocolate.lines[2], 'Object'), 'Cacao');
  assert.equal(brainHero(brains.chocolate.lines[3], 'Object'), 'Disc');
  assert.equal(brainHero(brains.chocolate.lines[4], 'Object'), 'Steam');
  assert.equal(brainHero(brains.chainmaker.lines[2], 'Object'), 'Link');
  assert.equal(brainHero(brains.chainmaker.lines[3], 'Object'), 'Forge');
  assert.equal(brainHero(brains.chainmaker.lines[4], 'Object'), 'Link');
  assert.equal(brainHero(brains.chainmaker.lines[5], 'Object'), 'Length');
  // Hook frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.snowshoe.lines[0], 'Object'), 'THE FROZEN LAKE');
  assert.equal(brainEyebrow(brains.canoe.lines[0], 'Object'), 'THE RIVERBANK');
  assert.equal(brainEyebrow(brains.chocolate.lines[0], 'Object'), 'THE STONE COURTYARD');
  assert.equal(brainEyebrow(brains.bowmaker.lines[6], 'Object'), 'LEARNED TO LISTEN');
  assert.equal(brainEyebrow(brains.snowshoe.lines[6], 'Object'), 'THE PROMISE');
  assert.equal(brainEyebrow(brains.canoe.lines[6], 'Object'), 'BORROW THE RIVER');
  assert.equal(brainEyebrow(brains.chocolate.lines[6], 'Object'), 'WHAT IT KEEPS');
  assert.equal(brainEyebrow(brains.chainmaker.lines[6], 'Object'), 'THE WEAKEST WELD');
  for (const name of ['claire', 'tomas', 'wren', 'lucia', 'abel', 'paris'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.bowmaker.topicWords.includes('stick'));
  assert.ok(brains.snowshoe.topicWords.includes('snowshoe'));
  assert.ok(brains.canoe.topicWords.includes('canoe'));
  assert.ok(brains.chocolate.topicWords.includes('cacao'));
  assert.ok(brains.chainmaker.topicWords.includes('link'));
  // Beds by story world, not one lofi bed: instrument voice
  // glass, open-landscape floating/sliding airy, social food
  // warm, every-link-holds resilience hope.
  assert.equal(bgmPlanFor(stories.bowmaker, stories.bowmaker.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.snowshoe, stories.snowshoe.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.canoe, stories.canoe.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.chocolate, stories.chocolate.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.chainmaker, stories.chainmaker.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the craft itself on every scene, single
  // panel — no silk weaver for horsehair, no ice fisher for a
  // frozen lake, no violin for bark panels, no cinnamon
  // peeler for cinnamon steam, no shipwreck for anchor chain.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.bowmaker, /Bow maker/], [stories.snowshoe, /Snowshoe maker/],
    [stories.canoe, /Canoe builder/], [stories.chocolate, /Chocolate maker/],
    [stories.chainmaker, /Chain maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind holdout: marquetry / pewterer / sponge diver / harpsichord / vanilla curer', () => {
  const stories: Record<string, string[]> = {
    marquetry: [
      'In a quiet cabinet shop, Ines cuts walnut veneer into feathers for a marquetry panel.',
      'She shades each veneer leaf in hot sand, then glues the pieces into a heron taking flight.',
      'Press the iron a moment too long and the thin veneer scorches and curls beyond repair.',
      'Printed foil panels fill the furniture showrooms now, and her inlaid tables wait unsold through another season.',
      'When the finish clears, the heron rises out of the grain as if the wood remembered the river.',
      'The buyer gasped, then laughed and ordered a second panel for her sister.',
      '"Marquetry, she says, is a picture the tree was already carrying."',
    ],
    pewterer: [
      'In a low stone workshop, Bram ladles molten pewter into a soot-black tankard mould.',
      'He turns the cast tankard on a lathe and burnishes the soft metal until it holds a dull shine.',
      'Pour the pewter a breath too hot and the thin wall blisters and collapses in the mould.',
      'Steel flasks line every market stall now, and his tankards gather dust on the high shelf.',
      'Filled to the brim, the tankard rings softly when he sets it down, bright as a small bell.',
      'The innkeeper grinned and ordered a dozen for the long table.',
      '"Pewter, he says, should remember the hand that lifted it."',
    ],
    sponge: [
      'Off a limestone island, Nikos free-dives to the sponge beds with a net bag at his waist.',
      'He cuts each sponge clean from the rock and leaves the root so the bed can grow back.',
      'Stay down a breath too long chasing one large sponge and the blackout takes you without warning.',
      'Synthetic sponges fill the harbour shops now, and fewer boats work the beds each year.',
      'At the surface he shakes the net and the sponges breathe out a cloud of silver bubbles.',
      'His children cheered from the quay as he hauled the net aboard.',
      '"A sponge, he says, is the sea remembering how to hold water."',
    ],
    harpsichord: [
      'In a tall-windowed room, Marta strings a harpsichord with brass wire, one note at a time.',
      'She voices each quill plectrum with a knife, trimming it until the pluck speaks evenly.',
      'Cut a plectrum a hair too short and that note falls silent in the middle of the scale.',
      'Electronic keyboards crowd the music shops now, and her waiting list grows shorter every year.',
      'When she plays the first chord, the whole case answers like a second, hidden instrument.',
      'The students crowded round, laughing, and asked her to play it again.',
      '"A harpsichord, she says, sings because a feather learned to pluck."',
    ],
    vanilla: [
      'In a shaded curing shed, Rosa sweats green vanilla pods in woollen blankets under the sun.',
      'She massages each pod between her fingers daily until it turns supple, dark and fragrant.',
      'Leave the pods damp one night too long and mould blooms through the whole bundle.',
      'Synthetic vanillin fills the bakery shelves now, and her cured pods sell to fewer buyers each harvest.',
      'Split open at last, one pod perfumes the whole shed before she even lifts it.',
      'The pastry chefs smiled and ordered her whole crate for the winter menu.',
      '"Vanilla, she says, is patience you can smell."',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: imperative excess/neglect whose harm
  // is scorching, blistering, a blackout, a note falling silent
  // or mould blooming is fear; displacement (unsold tables,
  // dust-gathering tankards, fewer boats, a waiting list growing
  // shorter, fewer buyers) is sad; sense-demonstration reveals
  // (heron out of the grain, tankard ringing, sponges breathing
  // bubbles, case answering, pod perfuming the shed) are wonder;
  // reactions joy; quoted saying closes calm, concept-free.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm', name);
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && (s.emotion === 'joy' || s.emotion === 'wonder')), name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
  }
  // Honest heroes: worked thing, thing at risk, thing left,
  // demonstrated thing, reacting people — not Walnut, Soot,
  // Cast, Brim, Off, Fill, Silver, Crowd, Pastry, Net, Press,
  // Cut, Leave, Finish or Sun.
  assert.equal(brainHero(brains.marquetry.lines[0], 'Object'), 'Veneer');
  assert.equal(brainHero(brains.marquetry.lines[2], 'Object'), 'Veneer');
  assert.equal(brainHero(brains.marquetry.lines[4], 'Object'), 'Heron');
  assert.equal(brainHero(brains.pewterer.lines[0], 'Object'), 'Tankard');
  assert.equal(brainHero(brains.pewterer.lines[1], 'Object'), 'Tankard');
  assert.equal(brainHero(brains.pewterer.lines[2], 'Object'), 'Wall');
  assert.equal(brainHero(brains.pewterer.lines[4], 'Object'), 'Tankard');
  assert.equal(brainHero(brains.sponge.lines[0], 'Object'), 'Sponge');
  assert.equal(brainHero(brains.sponge.lines[3], 'Object'), 'Boat');
  assert.equal(brainHero(brains.sponge.lines[4], 'Object'), 'Sponge');
  assert.equal(brainHero(brains.sponge.lines[5], 'Object'), 'Children');
  assert.equal(brainHero(brains.harpsichord.lines[1], 'Object'), 'Plectrum');
  assert.equal(brainHero(brains.harpsichord.lines[2], 'Object'), 'Note');
  assert.equal(brainHero(brains.harpsichord.lines[3], 'Object'), 'List');
  assert.equal(brainHero(brains.harpsichord.lines[4], 'Object'), 'Case');
  assert.equal(brainHero(brains.vanilla.lines[0], 'Object'), 'Pod');
  assert.equal(brainHero(brains.vanilla.lines[2], 'Object'), 'Bundle');
  assert.equal(brainHero(brains.vanilla.lines[5], 'Object'), 'Chefs');
  assert.equal(brainHero(brains.vanilla.lines[6], 'Object'), 'Vanilla');
  // Hook frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.marquetry.lines[0], 'Object'), 'THE CABINET SHOP');
  assert.equal(brainEyebrow(brains.sponge.lines[0], 'Object'), 'THE LIMESTONE ISLAND');
  assert.equal(brainEyebrow(brains.harpsichord.lines[0], 'Object'), 'THE TALL-WINDOWED ROOM');
  assert.equal(brainEyebrow(brains.marquetry.lines[6], 'Object'), 'ALREADY CARRYING');
  assert.equal(brainEyebrow(brains.pewterer.lines[6], 'Object'), 'REMEMBERS THE HAND');
  assert.equal(brainEyebrow(brains.sponge.lines[6], 'Object'), 'HOLD WATER');
  assert.equal(brainEyebrow(brains.harpsichord.lines[6], 'Object'), 'LEARNED TO PLUCK');
  assert.equal(brainEyebrow(brains.vanilla.lines[6], 'Object'), 'PATIENCE YOU CAN SMELL');
  for (const name of ['ines', 'bram', 'nikos', 'marta', 'rosa', 'off', 'soot', 'sweat', 'play', 'sun'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.marquetry.topicWords.includes('veneer'));
  assert.ok(brains.pewterer.topicWords.includes('tankard'));
  assert.ok(brains.sponge.topicWords.includes('sponge'));
  assert.ok(brains.harpsichord.topicWords.includes('harpsichord'));
  assert.ok(brains.vanilla.topicWords.includes('pod'));
  // Beds by story world, not one lofi/warm bed: image-from-grain
  // and instrument-answering discovery glass, living-water
  // sponge beds airy, dozen/whole-crate livelihood warm.
  assert.equal(bgmPlanFor(stories.marquetry, stories.marquetry.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.pewterer, stories.pewterer.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.sponge, stories.sponge.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.harpsichord, stories.harpsichord.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.vanilla, stories.vanilla.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no forest for veneer, no mountain for a tankard
  // mould, no rain for sponge bubbles, no quill cutter for a
  // plectrum, no cafe or glacier for vanilla.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.marquetry, /Marquetry inlayer/], [stories.pewterer, /Pewterer/],
    [stories.sponge, /Sponge diver/], [stories.harpsichord, /Harpsichord maker/],
    [stories.vanilla, /Vanilla curer/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind urushi/wasabi/wax/cormorant/koji: warning harm, fewer buyers, sense reveal, reacting people', () => {
  const stories: Record<string, string[]> = {
    urushi: [
      'In a cedar grove above the village, Kenji taps urushi trees and collects the sap in a wooden bucket.',
      'He brushes thin coats of lacquer onto each bowl and cures them in a damp cedar cabinet.',
      'Rush one coat before the last has hardened and the surface wrinkles and traps bubbles under the shine.',
      'Plastic bowls fill the department stores now, and fewer families order his lacquered sets each year.',
      'Held to the light, the finished bowl glows from within, the grain shining up through twenty coats.',
      'The brides smiled and chose his bowls for their wedding tables.',
      '"Urushi, he says, is a tree lending its skin to your hands."',
    ],
    wasabi: [
      'In a shaded spring bed below the mountain, Yuki tends wasabi rhizomes in cold running water.',
      'She clears each gravel channel by hand so the spring flows evenly over every root.',
      'Let the water warm one summer afternoon and the whole bed rots before the week is out.',
      'Tube paste fills the supermarket shelves now, and fewer restaurants buy her fresh rhizomes each season.',
      'Grated fresh on sharkskin, one rhizome releases a green fire that clears the head in a breath.',
      'The sushi chefs laughed, eyes watering, and ordered her whole harvest.',
      '"Wasabi, she says, is cold water you can taste."',
    ],
    wax: [
      'In a quiet museum workshop, Elena models anatomical wax figures of the human heart.',
      'She warms each sheet of coloured wax and builds the valves layer by layer over a plaster core.',
      'Warm the wax a degree too far and the fine vessels slump and lose their shape.',
      'Printed plastic models fill the anatomy classrooms now, and her commission list grows shorter every year.',
      'Under the lamp the finished heart glows translucent, every vessel visible through the wax.',
      'The medical students crowded round, amazed, and asked how she made it beat with light.',
      '"Wax, she says, remembers the warmth of the hand that shaped it."',
    ],
    cormorant: [
      'On a dark river at dusk, Hiro fishes with cormorants from a narrow wooden boat.',
      "He ties a loose ring at each bird's throat and guides them on cords beside the lantern.",
      'Miss the moment a bird surfaces heavy and the fish slips down past the ring and is lost.',
      'Tourist boats crowd the river now, and fewer villages keep fishing birds each year.',
      'When the lantern flares, the birds dive together and the river flashes silver with ayu.',
      'The children on the bank cheered each time a bird came up with a fish.',
      '"A cormorant, he says, is a partner who never signs the catch."',
    ],
    koji: [
      'In a cedar muro room, Aiko spreads steamed rice on trays to grow koji mould.',
      'She turns the warm rice by hand through the night so the mould coats every grain evenly.',
      'Let the trays overheat one night and the mould dies, and the whole batch sours.',
      'Factory enzymes fill the brewery catalogues now, and fewer sake houses buy her koji each winter.',
      'By morning the rice blooms white and sweet, smelling of chestnuts and warm milk.',
      'The brewers smiled and carried her trays away for the winter brewing.',
      '"Koji, she says, is a garden you grow inside rice."',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: bare-verb warning whose harm is
  // wrinkling, rotting, slumping, a catch lost or a batch
  // souring is fear; fewer buyers/keepers each period is sad;
  // sense-demonstration reveals (glowing from within, releasing
  // fire, translucent glow, flashing silver, blooming sweet)
  // are wonder; reactions joy; quoted saying closes calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm', name);
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && (s.emotion === 'joy' || s.emotion === 'wonder')), name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
  }
  // Honest heroes: worked thing, thing at risk, thing fewer
  // people buy, demonstrated thing, reacting people (any
  // plural, not a listed set) — not Lacquered, Tube, Crowd,
  // Fill, Anatomical, Coloured, Gravel, Miss, Inside, Lantern.
  assert.equal(brainHero(brains.urushi.lines[0], 'Object'), 'Urushi');
  assert.equal(brainHero(brains.urushi.lines[2], 'Object'), 'Surface');
  assert.equal(brainHero(brains.urushi.lines[3], 'Object'), 'Set');
  assert.equal(brainHero(brains.urushi.lines[5], 'Object'), 'Brides');
  assert.equal(brainHero(brains.wasabi.lines[0], 'Object'), 'Wasabi');
  assert.equal(brainHero(brains.wasabi.lines[1], 'Object'), 'Channel');
  assert.equal(brainHero(brains.wasabi.lines[2], 'Object'), 'Bed');
  assert.equal(brainHero(brains.wasabi.lines[3], 'Object'), 'Rhizome');
  assert.equal(brainHero(brains.wax.lines[0], 'Object'), 'Figure');
  assert.equal(brainHero(brains.wax.lines[1], 'Object'), 'Valve');
  assert.equal(brainHero(brains.wax.lines[3], 'Object'), 'List');
  assert.equal(brainHero(brains.wax.lines[4], 'Object'), 'Heart');
  assert.equal(brainHero(brains.cormorant.lines[0], 'Object'), 'Cormorant');
  assert.equal(brainHero(brains.cormorant.lines[2], 'Object'), 'Fish');
  assert.equal(brainHero(brains.cormorant.lines[3], 'Object'), 'Bird');
  assert.equal(brainHero(brains.cormorant.lines[4], 'Object'), 'River');
  assert.equal(brainHero(brains.cormorant.lines[5], 'Object'), 'Children');
  assert.equal(brainHero(brains.koji.lines[2], 'Object'), 'Mould');
  assert.equal(brainHero(brains.koji.lines[3], 'Object'), 'Koji');
  assert.equal(brainHero(brains.koji.lines[5], 'Object'), 'Brewers');
  assert.equal(brainHero(brains.koji.lines[6], 'Object'), 'Koji');
  // Hook frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.wasabi.lines[0], 'Object'), 'THE SHADED SPRING BED');
  assert.equal(brainEyebrow(brains.cormorant.lines[0], 'Object'), 'THE DARK RIVER');
  assert.equal(brainEyebrow(brains.urushi.lines[6], 'Object'), 'LENDING ITS SKIN');
  assert.equal(brainEyebrow(brains.wasabi.lines[6], 'Object'), 'COLD WATER YOU CAN TASTE');
  assert.equal(brainEyebrow(brains.wax.lines[6], 'Object'), 'REMEMBERS THE WARMTH');
  assert.equal(brainEyebrow(brains.cormorant.lines[6], 'Object'), 'NEVER SIGNS THE CATCH');
  assert.equal(brainEyebrow(brains.koji.lines[6], 'Object'), 'GARDEN INSIDE RICE');
  for (const name of ['kenji', 'yuki', 'elena', 'hiro', 'aiko', 'inside', 'clear'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.urushi.topicWords.includes('urushi'));
  assert.ok(brains.wasabi.topicWords.includes('wasabi'));
  assert.ok(brains.wax.topicWords.includes('wax'));
  assert.ok(brains.cormorant.topicWords.includes('cormorant'));
  assert.ok(brains.koji.topicWords.includes('koji'));
  // Beds by story world: light through the finished thing is
  // discovery glass, cold-spring and night-river living water
  // airy, fermentation livelihood warm.
  assert.equal(bgmPlanFor(stories.urushi, stories.urushi.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.wasabi, stories.wasabi.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.wax, stories.wax.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.cormorant, stories.cormorant.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.koji, stories.koji.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no forest/pottery for urushi, no home/farm for
  // wasabi, no candle/school for wax, no boat/candle for
  // cormorants, no sake brewery/food/glacier for koji.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.urushi, /Urushi lacquer tapper/], [stories.wasabi, /Wasabi grower/],
    [stories.wax, /Anatomical wax modeler/], [stories.cormorant, /Cormorant fisher/],
    [stories.koji, /Koji maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind shakuhachi/fish-skin/tapa/resin/mbira: disabling warning, fewer-people decline, sense reveal, reacting people', () => {
  const stories: Record<string, string[]> = {
    shakuhachi: [
      'In a bamboo grove above the valley, Takeshi cuts madake culms for shakuhachi flutes.',
      'He dries each culm for three winters, then bores the finger holes and shapes the blowing edge by hand.',
      'Cut the edge a hair too shallow and the lowest note chokes and will not speak.',
      'Plastic flutes fill the music-shop shelves now, and fewer students order a bamboo flute each year.',
      'When he lifts the finished flute, one breath blooms into a note like wind through pine branches.',
      'The listeners in the hall smiled and leaned closer as the last tone faded.',
      '"A shakuhachi, he says, is bamboo that learned to breathe."',
    ],
    fishskin: [
      'On a cold northern shore, Aila tans salmon skins into leather for shoes and bags.',
      'She scrapes each skin clean, soaks it in willow-bark tea, and softens it over a rounded post.',
      'Leave a skin soaking a day too long and the scales lift and the leather tears like wet paper.',
      'Factory leather fills the market stalls now, and fewer fishers save their skins for her each season.',
      'Held to the light, the finished skin glows silver-green, every scale pocket shining through.',
      'The market women laughed and turned the little shoes over, amazed at how light they felt.',
      '"Fish skin, she says, remembers the river it swam in."',
    ],
    tapa: [
      'Under the breadfruit trees, Litia beats paper-mulberry bark into tapa cloth for ceremonies.',
      'She strips the inner bark, soaks it overnight, and beats it thin on a wooden anvil with a grooved mallet.',
      'Beat one patch too thin and the whole sheet splits and the pattern will not hold.',
      'Printed cotton fills the village shops now, and fewer families beat bark cloth each year.',
      'Spread in the sun, the finished cloth ripples white and gold, wider than the mat it covers.',
      'The dancers cheered as the cloth was lifted and carried in above their heads.',
      '"Tapa, she says, is a tree that learned to be carried."',
    ],
    resin: [
      'In the pine forest above the village, Mateusz taps resin from the trunks into clay cups.',
      'He shaves a shallow face on each pine and guides the resin down a tin spout into the cup.',
      'Cut the face too deep and the resin floods with bark and the whole cup spoils.',
      'Petroleum solvents fill the paint shops now, and fewer painters buy pine resin each year.',
      'Warmed in the sun, a lump of resin glows amber and releases the smell of the whole forest.',
      'The painters smiled and held the jar up, breathing in the pine scent together.',
      '"Resin, he says, is the tree sealing its own wound with light."',
    ],
    mbira: [
      'In a courtyard workshop, Tendai forges steel keys for mbira instruments over a charcoal fire.',
      'He hammers each key flat, files its tongue smooth, and mounts it on a hardwood soundboard.',
      'File a key a breath too thin and its note buzzes dead against the board.',
      'Recorded music fills the buses and phones now, and fewer players order a new mbira each year.',
      'When his thumbs flick the keys, the notes interlock and ring like rain on a tin roof.',
      'The neighbours gathered smiling, clapping the rhythm as the song gathered speed.',
      '"An mbira, he says, is iron that learned to sing in circles."',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: imperative excess whose harm is a
  // note choking/buzzing dead, leather tearing, a sheet
  // splitting or resin flooding is fear; fewer people ordering/
  // saving/beating/buying period by period is sad; a sense
  // demonstration (breath blooming, skin glowing, cloth
  // rippling in colour, resin releasing its smell, notes
  // interlocking and ringing) is wonder; reacting people joy;
  // quoted saying closes calm. 'In the sun' is exposure, never
  // the Sun as subject; 'wider than the mat' inside the event
  // is descriptive measure, not a comparison.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[0].feltEmotion, 'calm', name);
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5 && (s.emotion === 'joy' || s.emotion === 'wonder')), name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
  }
  // Honest heroes: worked/transformed thing, thing at risk,
  // thing fewer people order/save/beat/buy, demonstrated thing,
  // reacting people — not Cut, File, Leave, Fill, Factory,
  // Village, Buses, Ceremonies, Face, Sun, Thumbs or Shoes.
  assert.equal(brainHero(brains.shakuhachi.lines[0], 'Object'), 'Culm');
  assert.equal(brainHero(brains.shakuhachi.lines[2], 'Object'), 'Note');
  assert.equal(brainHero(brains.shakuhachi.lines[3], 'Object'), 'Flute');
  assert.equal(brainHero(brains.shakuhachi.lines[5], 'Object'), 'Listeners');
  assert.equal(brainHero(brains.fishskin.lines[0], 'Object'), 'Leather');
  assert.equal(brainHero(brains.fishskin.lines[2], 'Object'), 'Leather');
  assert.equal(brainHero(brains.fishskin.lines[3], 'Object'), 'Skin');
  assert.equal(brainHero(brains.fishskin.lines[5], 'Object'), 'Women');
  assert.equal(brainHero(brains.tapa.lines[0], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.tapa.lines[3], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.tapa.lines[4], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.resin.lines[1], 'Object'), 'Resin');
  assert.equal(brainHero(brains.resin.lines[3], 'Object'), 'Resin');
  assert.equal(brainHero(brains.resin.lines[4], 'Object'), 'Resin');
  assert.equal(brainHero(brains.mbira.lines[2], 'Object'), 'Note');
  assert.equal(brainHero(brains.mbira.lines[3], 'Object'), 'Mbira');
  assert.equal(brainHero(brains.mbira.lines[4], 'Object'), 'Note');
  assert.equal(brainHero(brains.mbira.lines[5], 'Object'), 'Neighbours');
  // Hook frames and saying closes say the story.
  assert.equal(brainEyebrow(brains.shakuhachi.lines[0], 'Object'), 'THE BAMBOO GROVE');
  assert.equal(brainEyebrow(brains.fishskin.lines[0], 'Object'), 'THE COLD NORTHERN SHORE');
  assert.equal(brainEyebrow(brains.resin.lines[0], 'Object'), 'THE PINE FOREST');
  assert.equal(brainEyebrow(brains.shakuhachi.lines[6], 'Object'), 'BREATHE');
  assert.equal(brainEyebrow(brains.fishskin.lines[6], 'Object'), 'REMEMBERS THE RIVER');
  assert.equal(brainEyebrow(brains.tapa.lines[6], 'Object'), 'BE CARRIED');
  assert.equal(brainEyebrow(brains.resin.lines[6], 'Object'), 'SEALING ITS WOUND');
  assert.equal(brainEyebrow(brains.mbira.lines[6], 'Object'), 'SING IN CIRCLES');
  for (const name of ['takeshi', 'aila', 'litia', 'mateusz', 'tendai', 'beat', 'ceremony', 'face', 'village', 'courtyard', 'steel', 'for'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.shakuhachi.topicWords.includes('shakuhachi'));
  assert.ok(brains.fishskin.topicWords.includes('skin'));
  assert.ok(brains.tapa.topicWords.includes('tapa'));
  assert.ok(brains.resin.topicWords.includes('resin'));
  assert.ok(brains.mbira.topicWords.includes('mbira'));
  // Beds by story world: breath/notes finding a voice is
  // instrument-discovery glass, a river skin glowing is
  // living-water airy, ceremony cloth carried in and a scent
  // breathed in by buyers are warm livelihood.
  assert.equal(bgmPlanFor(stories.shakuhachi, stories.shakuhachi.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.fishskin, stories.fishskin.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.tapa, stories.tapa.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.resin, stories.resin.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.mbira, stories.mbira.map(() => 4))!.trackId, 'track-ambient-glass');
  // Subject art is the craft itself on every scene, single
  // panel — no mountain/music for a flute, no sea/factory/
  // market for skins, no silk weaver/forge for bark cloth, no
  // pottery/forest for resin, no charcoal burner/hurdy-gurdy/
  // bus/home for mbira keys.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.shakuhachi, /Shakuhachi maker/], [stories.fishskin, /Fish-skin tanner/],
    [stories.tapa, /Tapa cloth beater/], [stories.resin, /Pine resin tapper/],
    [stories.mbira, /Mbira maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind taxidermist/beaver/groomer/amber/hedgehog: modal risk, removal conflict, thinning decline, recovery reveal', () => {
  const stories: Record<string, string[]> = {
    taxidermist: [
      'In a quiet museum workshop above the town, Marta mounts a fox that will never run again.',
      'She stretches the cured skin over a foam form and pins each ear into place.',
      'One wrong stitch can pull the muzzle crooked, and the whole face is lost.',
      'Now most museums buy plastic models, and her order book thins every year.',
      'Then she lifts the finished fox into the light, and its glass eyes catch the window.',
      'Schoolchildren pressed to the glass gasped, then laughed at its raised paw.',
      'A still animal, she says, can still teach the living to look.',
    ],
    beaver: [
      'Along a slow river below the alder woods, beavers returned after two hundred years.',
      'They drag branches into the current and pack the dam with mud and stone.',
      'One night of heavy rain can tear the dam open and flood the lower fields.',
      'Farmers cursed the flooded pasture, and some demanded the beavers be trapped and taken away.',
      'Then the marsh behind the dam held the spring flood, and the village wells stayed full.',
      'By summer, herons nested in the reeds and children counted fish from the bridge.',
      'The river, given back its engineers, learned to hold its water again.',
    ],
    groomer: [
      'High above the sleeping resort, a snow groomer crawls the dark piste at midnight.',
      'Its tiller combs the torn snow into corduroy while the blade pushes drifts aside.',
      'One hidden rock can shred the tiller teeth and leave the run unskiable by dawn.',
      'Now warmer winters thin the snowpack, and the resort buys more machine-made snow every year.',
      'Then the driver turns for home as first light gilds the fresh corduroy.',
      'Skiers whooped down the empty run, carving clean arcs in the morning snow.',
      'All night, she says, we iron the mountain so strangers can fly.',
    ],
    amber: [
      'After a Baltic storm, Jonas walks the cold shore hunting amber among the weed.',
      'He rakes the black wrack and lifts each honey-coloured lump to the light.',
      'One lump of plastic can fool a tired eye, and a morning of searching comes to nothing.',
      'Now dredgers tear the seabed, and fewer pieces wash ashore each year.',
      'Then a piece no bigger than a thumb glows with a trapped insect inside.',
      'Collectors at the market held it up, smiling at the forty-million-year-old fly.',
      'The sea, he says, keeps its oldest sunlight in stone.',
    ],
    hedgehog: [
      'In a garden shed behind the allotments, Priya runs a hospital for injured hedgehogs.',
      'She weighs each patient, cleans the wounds, and tucks it into a warm nest of hay.',
      'One hedgehog too light for winter can sleep and never wake in the cold.',
      'Now tidy gardens and busy roads leave fewer hedgehogs snuffling through the hedges each year.',
      'Then the smallest patient, fat at last, uncurls and crunches her first beetle.',
      'Volunteers cheered as she opened the gate and it trotted into the dusk.',
      'A wild heart, she says, only borrows our hands until it can leave.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw + can + shred/fool/never
  // wake is fear; demanding creatures be trapped is fear
  // tension; a snowpack thinning while substitute snow is
  // bought more each year is sad; a specimen lifted into
  // light, a marsh holding the flood, first light gilding
  // corduroy, a lump glowing with an insect inside and a
  // patient fat at last crunching its first beetle are wonder;
  // herons nesting while children count fish is wonder payoff.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption); // 'no bigger than a thumb' is measure, not a versus
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption); // a Baltic storm is weather, not the Baltic
  }
  for (const name of ['taxidermist', 'groomer', 'amber', 'hedgehog'])
    assert.equal(brains[name].lines[3].feltEmotion, 'sad', name);
  assert.equal(brains.beaver.lines[3].feltEmotion, 'fear');
  assert.equal(brains.beaver.lines[5].feltEmotion, 'wonder');
  for (const name of ['taxidermist', 'groomer', 'amber', 'hedgehog'])
    assert.equal(brains[name].lines[5].feltEmotion, 'joy', name);
  // Decline owns its grief section even inside calm; the
  // wonder+joy/wonder lift is one bright section.
  for (const [name, b] of Object.entries(brains)) {
    assert.ok(b.sections.some(s => s.from === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  for (const name of ['taxidermist', 'groomer', 'amber', 'hedgehog'])
    assert.ok(brains[name].sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
  // Honest heroes: creature returned/demanded/nesting, structure
  // packed, substitute bought, machine and its product, thing
  // hunted, patient cared for and recovering, reacting people —
  // not Book, River, Current, Pasture, Reeds, Resort, Rock,
  // Driver, All, Baltic, Wrack, Piece, Garden, Cleans, Tidy,
  // Fat or Gate.
  assert.equal(brainHero(brains.taxidermist.lines[3], 'Object'), 'Models');
  assert.equal(brainHero(brains.taxidermist.lines[5], 'Object'), 'Schoolchildren');
  assert.equal(brainHero(brains.beaver.lines[0], 'Object'), 'Beavers');
  assert.equal(brainHero(brains.beaver.lines[1], 'Object'), 'Dam');
  assert.equal(brainHero(brains.beaver.lines[3], 'Object'), 'Beavers');
  assert.equal(brainHero(brains.beaver.lines[5], 'Object'), 'Herons');
  assert.equal(brainHero(brains.groomer.lines[0], 'Object'), 'Groomer');
  assert.equal(brainHero(brains.groomer.lines[1], 'Object'), 'Corduroy');
  assert.equal(brainHero(brains.groomer.lines[2], 'Object'), 'Tiller');
  assert.equal(brainHero(brains.groomer.lines[4], 'Object'), 'Corduroy');
  assert.equal(brainHero(brains.groomer.lines[6], 'Object'), 'Mountain');
  assert.equal(brainHero(brains.amber.lines[0], 'Object'), 'Amber');
  assert.equal(brainHero(brains.amber.lines[2], 'Object'), 'Plastic');
  assert.equal(brainHero(brains.amber.lines[4], 'Object'), 'Insect');
  assert.equal(brainHero(brains.amber.lines[5], 'Object'), 'Collectors');
  assert.equal(brainHero(brains.hedgehog.lines[0], 'Object'), 'Hedgehogs');
  assert.equal(brainHero(brains.hedgehog.lines[1], 'Object'), 'Patient');
  assert.equal(brainHero(brains.hedgehog.lines[3], 'Object'), 'Hedgehogs');
  assert.equal(brainHero(brains.hedgehog.lines[4], 'Object'), 'Patient');
  assert.equal(brainHero(brains.hedgehog.lines[5], 'Object'), 'Volunteers');
  // Hook frames, process work and saying closes say the story.
  assert.equal(brainEyebrow(brains.taxidermist.lines[0], 'Object'), 'THE MUSEUM WORKSHOP');
  assert.equal(brainEyebrow(brains.beaver.lines[0], 'Object'), 'THE RIVER');
  assert.equal(brainEyebrow(brains.amber.lines[0], 'Object'), 'AFTER THE STORM');
  assert.equal(brainEyebrow(brains.hedgehog.lines[0], 'Object'), 'THE GARDEN SHED');
  assert.equal(brainEyebrow(brains.taxidermist.lines[1], 'Object'), 'PINNING THE EAR'); // setup says its own work, not BY HAND repeating (known gap)
  assert.equal(brainEyebrow(brains.beaver.lines[1], 'Object'), 'THE BUILDERS');
  assert.equal(brainEyebrow(brains.groomer.lines[1], 'Object'), 'THE CORDUROY');
  assert.equal(brainEyebrow(brains.amber.lines[1], 'Object'), 'THE SEARCH');
  assert.equal(brainEyebrow(brains.hedgehog.lines[1], 'Object'), 'GENTLE HANDS');
  assert.equal(brainEyebrow(brains.beaver.lines[3], 'Object'), 'THE PUSHBACK');
  assert.equal(brainEyebrow(brains.groomer.lines[3], 'Object'), 'GONE QUIET');
  assert.equal(brainEyebrow(brains.beaver.lines[5], 'Object'), 'LIFE RETURNS');
  assert.equal(brainEyebrow(brains.hedgehog.lines[5], 'Object'), 'WELL RECEIVED');
  assert.equal(brainEyebrow(brains.taxidermist.lines[6], 'Object'), 'TEACH THEM TO LOOK');
  assert.equal(brainEyebrow(brains.groomer.lines[6], 'Object'), 'SO THEY CAN FLY');
  assert.equal(brainEyebrow(brains.amber.lines[6], 'Object'), 'SUNLIGHT IN STONE');
  assert.equal(brainEyebrow(brains.hedgehog.lines[6], 'Object'), 'BORROWS OUR HANDS');
  for (const name of ['marta', 'jonas', 'priya', 'all', 'animal', 'town', 'glass', 'piece', 'lump', 'year', 'resort', 'storm'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.taxidermist.topicWords.includes('fox'));
  assert.ok(brains.beaver.topicWords.includes('beaver'));
  assert.ok(brains.groomer.topicWords.includes('groomer'));
  assert.ok(brains.amber.topicWords.includes('amber'));
  assert.ok(brains.hedgehog.topicWords.includes('hedgehog'));
  // Beds by story world: specimen/trapped-life discovery is
  // glass, a wild river returning is airy, whooping skiers land
  // warm, a nursed creature released is hope rising.
  assert.equal(bgmPlanFor(stories.taxidermist, stories.taxidermist.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.beaver, stories.beaver.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.groomer, stories.groomer.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.amber, stories.amber.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.hedgehog, stories.hedgehog.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the subject itself on every scene, single
  // panel — no wax model/home for a fox, no rain/mountain/farm/
  // bridge for beavers, no glacier/bowyer/avalanche for a
  // groomer, no bee/market for amber, no health/journey/heart
  // for a hedgehog.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.taxidermist, /Taxidermist/], [stories.beaver, /Beaver dam/],
    [stories.groomer, /Snow groomer/], [stories.amber, /Amber hunter/],
    [stories.hedgehog, /Hedgehog hospital/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind mirror/tofu/fan/curling/type: coating process, substitute decline, finished-thing reveal', () => {
  const stories: Record<string, string[]> = {
    mirror: [
      'In a dim back room behind the frame shop, Elena silvers mirrors by hand.',
      'She pours silver solution over clean glass and watches the metal bloom across the surface.',
      'One speck of dust can seed a black spot, and the whole mirror is ruined.',
      'Now factories spray cheap coatings, and fewer customers climb the stairs each year.',
      'Then she lifts the finished mirror to the window, and the room doubles in its depths.',
      'A bride held it up and laughed, seeing her grandmother\u2019s face beside her own.',
      'A mirror, she says, is only glass that learned to remember.',
    ],
    tofu: [
      'In a steamy workshop before dawn, Kenji makes tofu the slow way.',
      'He grinds soaked soybeans, boils the milk, and stirs in nigari until soft curds form.',
      'One rushed boil can scorch the milk, and the whole batch turns bitter.',
      'Now supermarkets sell plastic tubs of tofu, and fewer neighbours queue at his door each year.',
      'Then he lifts the cloth and the fresh block trembles, white as new snow.',
      'Chefs at the market tasted it warm and smiled, ordering a crate for the weekend.',
      'Tofu, he says, is patience you can hold in both hands.',
    ],
    fan: [
      'In a quiet studio above the market, Mei makes folding fans by hand.',
      'She pastes painted paper over bamboo ribs and pins them at a brass rivet.',
      'One rib glued crooked can tear the leaf, and the fan will never open flat.',
      'Now plastic fans fill the souvenir stalls, and her painted leaves gather dust each year.',
      'Then she flicks the finished fan open, and a river of cranes spreads across the paper.',
      'Dancers in the square cheered as the cranes rippled with every turn.',
      'A fan, she says, is a breeze you can carry in your sleeve.',
    ],
    curling: [
      'On a granite island off the cold coast, Hamish shapes curling stones by hand.',
      'He cuts the blue granite, polishes the running band, and bolts the handle through the centre.',
      'One hidden flaw can split the stone on the ice, and a season\u2019s work is lost.',
      'Now rinks buy stones made overseas, and his quarry sheds stand empty most of the year.',
      'Then the finished stone glides down the sheet and curls to rest against the button.',
      'Players whooped as it kissed the other stone aside and settled on the house.',
      'A curling stone, he says, is a mountain that learned to dance.',
    ],
    type: [
      'In a smoky foundry behind the print shop, Otto casts metal type by hand.',
      'He pours molten alloy into a steel mould and shakes each letter free as it cools.',
      'One bubble in the metal can blunt a letter, and the whole page prints grey.',
      'Now digital fonts fill every screen, and his cases of type gather dust each year.',
      'Then he holds the first proof to the light, and every letter stands sharp and black.',
      'Printers at the fair cheered, running their thumbs over the crisp new page.',
      'Type, he says, is a voice you can set in rows.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: a coating blooming across glass
  // while making is calm process, not wonder; one flaw that can
  // seed/scorch/tear/split/blunt is fear; substitute decline is
  // sad; the finished/first/fresh thing demonstrating itself
  // (room doubling, block trembling, cranes spreading, stone
  // gliding to rest, letters standing sharp) is the wonder
  // turn; reacting people are the joy payoff; sayings land calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked thing by hand, surface/part worked,
  // thing at risk, substitute product (never Spray/Sell/
  // Overseas/Digital), demonstrated thing, reacting people —
  // not Hand, Metal, Dust, Boil, Rivet, Cloth, Flaw, Mould.
  assert.equal(brainHero(brains.mirror.lines[0], 'Object'), 'Mirror');
  assert.equal(brainHero(brains.mirror.lines[1], 'Object'), 'Glass');
  assert.equal(brainHero(brains.mirror.lines[2], 'Object'), 'Mirror');
  assert.equal(brainHero(brains.mirror.lines[3], 'Object'), 'Coating');
  assert.equal(brainHero(brains.mirror.lines[5], 'Object'), 'Bride');
  assert.equal(brainHero(brains.tofu.lines[2], 'Object'), 'Batch');
  assert.equal(brainHero(brains.tofu.lines[3], 'Object'), 'Tofu');
  assert.equal(brainHero(brains.tofu.lines[4], 'Object'), 'Block');
  assert.equal(brainHero(brains.tofu.lines[5], 'Object'), 'Chefs');
  assert.equal(brainHero(brains.fan.lines[0], 'Object'), 'Fan');
  assert.equal(brainHero(brains.fan.lines[1], 'Object'), 'Paper');
  assert.equal(brainHero(brains.fan.lines[3], 'Object'), 'Fan');
  assert.equal(brainHero(brains.fan.lines[5], 'Object'), 'Dancers');
  assert.equal(brainHero(brains.curling.lines[0], 'Object'), 'Stone');
  assert.equal(brainHero(brains.curling.lines[2], 'Object'), 'Stone');
  assert.equal(brainHero(brains.curling.lines[3], 'Object'), 'Stone');
  assert.equal(brainHero(brains.curling.lines[5], 'Object'), 'Players');
  assert.equal(brainHero(brains.type.lines[0], 'Object'), 'Type');
  assert.equal(brainHero(brains.type.lines[1], 'Object'), 'Letter');
  assert.equal(brainHero(brains.type.lines[3], 'Object'), 'Font');
  assert.equal(brainHero(brains.type.lines[4], 'Object'), 'Letter');
  assert.equal(brainHero(brains.type.lines[5], 'Object'), 'Printers');
  // Hook frames, setup process over material/tool, saying
  // closes say the story — not THE METAL/THE GRANITE/THE MOULD,
  // not REMEMBER THIS/WHAT REMAINS.
  assert.equal(brainEyebrow(brains.mirror.lines[0], 'Object'), 'THE DIM BACK ROOM');
  assert.equal(brainEyebrow(brains.tofu.lines[0], 'Object'), 'THE STEAMY WORKSHOP');
  assert.equal(brainEyebrow(brains.fan.lines[0], 'Object'), 'THE MARKET');
  assert.equal(brainEyebrow(brains.curling.lines[0], 'Object'), 'THE GRANITE ISLAND');
  assert.equal(brainEyebrow(brains.type.lines[0], 'Object'), 'THE FOUNDRY');
  // Setup process says its own work, not BY HAND repeating
  // across unlike stories (known gap, blind accordion/mead).
  assert.equal(brainEyebrow(brains.mirror.lines[1], 'Object'), 'POURING THE SOLUTION');
  assert.equal(brainEyebrow(brains.tofu.lines[1], 'Object'), 'BOILING THE MILK');
  assert.equal(brainEyebrow(brains.fan.lines[1], 'Object'), 'PASTING THE PAPER');
  assert.equal(brainEyebrow(brains.curling.lines[1], 'Object'), 'BOLTING THE HANDLE');
  assert.equal(brainEyebrow(brains.type.lines[1], 'Object'), 'POURING THE ALLOY'); // setup process, not THE+part
  assert.equal(brainEyebrow(brains.mirror.lines[6], 'Object'), 'LEARNED TO REMEMBER');
  assert.equal(brainEyebrow(brains.tofu.lines[6], 'Object'), 'PATIENCE YOU CAN HOLD');
  assert.equal(brainEyebrow(brains.fan.lines[6], 'Object'), 'A BREEZE TO CARRY');
  assert.equal(brainEyebrow(brains.curling.lines[6], 'Object'), 'LEARNED TO DANCE');
  assert.equal(brainEyebrow(brains.type.lines[6], 'Object'), 'A VOICE IN ROWS');
  for (const name of ['elena', 'kenji', 'mei', 'hamish', 'otto', 'back', 'frame', 'shop', 'steamy', 'grind', 'boil', 'open', 'island', 'coast', 'blue', 'bamboo', 'pour', 'stir', 'pin', 'polish', 'bolt', 'watch', 'centre'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.mirror.topicWords.includes('mirror'));
  assert.ok(brains.tofu.topicWords.includes('tofu'));
  assert.ok(brains.fan.topicWords.includes('fan'));
  assert.ok(brains.curling.topicWords.includes('stone'));
  assert.ok(brains.type.topicWords.includes('type'));
  // Beds by story world: reflection/proof image-from-surface is
  // discovery glass, food tasted warm and ordered is livelihood
  // warm, a carried breeze over dancers is airy, a heavy stone
  // gliding gracefully is hope rising.
  assert.equal(bgmPlanFor(stories.mirror, stories.mirror.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.tofu, stories.tofu.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.fan, stories.fan.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.curling, stories.curling.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.type, stories.type.map(() => 4))!.trackId, 'track-ambient-glass');
  // Subject art is the craft itself on every scene, single
  // panel — no farm/factory/home/wedding for a mirror, no
  // village/home/glacier/market for tofu, no market/forest/
  // crane migration for a fan, no sea/winter/mountain/home for
  // a curling stone, no technology for metal type.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.mirror, /Mirror silverer/], [stories.tofu, /Tofu maker/],
    [stories.fan, /Folding-fan maker/], [stories.curling, /Curling-stone maker/],
    [stories.type, /Type founder/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind compass/hourglass/kimchi/meteorite/pipe: drag-jam-rust risk, settling reveal, gasp reaction', () => {
  const stories: Record<string, string[]> = {
    compass: [
      'In a salt-stained workshop above the harbour, Ingrid repairs marine compasses by hand.',
      'She balances the compass card on its pivot, fills the brass bowl with oil, and seals the glass.',
      'One bubble in the oil can drag the card off north, and a ship steers by a lie.',
      'Now satellite screens guide most ships, and fewer captains bring her a compass each year.',
      'Then she spins the finished compass on the bench, and the needle settles true north.',
      'Sailors at the quay cheered as it swung back, steady as a heartbeat.',
      'A compass, she says, is a promise that north will wait for you.',
    ],
    hourglass: [
      'In a dusty attic workshop above the old town, Tomas blows hourglasses by hand.',
      'He joins two glass bulbs at a narrow throat and sifts marble dust through a paper funnel.',
      'One grain too coarse can jam the throat, and the hour stops without a sound.',
      'Now phone timers time every kitchen, and fewer teachers order an hourglass each year.',
      'Then he turns the finished hourglass over, and a thin white thread of sand begins to fall.',
      'Children in the classroom gasped, then counted aloud until the last grain dropped.',
      'An hourglass, he says, is time you can watch leaving.',
    ],
    kimchi: [
      'In a tiled courtyard kitchen before winter, Sun-hee makes kimchi for the whole street.',
      'She salts the cabbages overnight, rinses them at dawn, and folds chilli paste between every leaf.',
      'One warm week can sour the jars too fast, and the whole winter store turns sharp.',
      'Now supermarket tubs line every shelf, and fewer families bury their onggi jars each year.',
      'Then she lifts the first jar lid, and the red leaves glisten, sour and alive.',
      'Neighbours at the gate tasted it and smiled, asking for a second bowl of rice.',
      'Kimchi, she says, is summer kept safe for the cold.',
    ],
    meteorite: [
      'Across a dry lake bed under a huge sky, Yusuf hunts meteorites with a magnet on a stick.',
      'He walks slow grids at dawn, testing each dark stone for the pull of iron.',
      'One rainstorm can rust a fresh fall in a season, and its black crust flakes away.',
      'Now collectors buy polished slices online, and fewer museums fund his desert searches each year.',
      'Then his magnet leaps to a black stone, and the cut face blooms with silver crystals.',
      'Students at the museum gasped as he set the stone beside a map of its fall.',
      'A meteorite, he says, is a letter the sky forgot to burn.',
    ],
    pipe: [
      'In a cedar-smelling workshop behind the tobacconist, Aldo carves briar pipes by hand.',
      'He saws the briar block, drills the bowl, and files the stem until it sits easy between the teeth.',
      'One hidden crack can split the bowl in the first smoke, and weeks of work burn away.',
      'Now disposable vapes fill the shop window, and fewer smokers order a carved pipe each year.',
      'Then he lights the finished pipe, and a slow blue ribbon of smoke curls to the ceiling.',
      'Old friends at the cafe laughed, passing the pipe hand to hand to admire the grain.',
      'A pipe, he says, is a small fire you can hold and think beside.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw that can drag/jam/rust/
  // sour/split is fear; substitute decline is sad; the finished/
  // first thing settling, beginning to fall, glistening, blooming
  // or curling is the wonder turn; reacting people (a gasp that
  // turns to counting included) are the joy payoff; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption); // 'steady as a heartbeat' is a simile, not a versus
    for (const l of b.lines) assert.equal(l.concept, null, l.caption); // steering by a lie is a false reading, not Truth
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked thing with honest singular (never
  // Compasse/Hourglasses/Meteorites), part at risk, substitute
  // product (never Satellite/Supermarket/Polished), demonstrated
  // part, reacting people — not Truth, Sound, Rainstorm, Magnet.
  assert.equal(brainHero(brains.compass.lines[0], 'Object'), 'Compass');
  assert.equal(brainHero(brains.compass.lines[2], 'Object'), 'Card');
  assert.equal(brainHero(brains.compass.lines[3], 'Object'), 'Screen');
  assert.equal(brainHero(brains.compass.lines[4], 'Object'), 'Needle');
  assert.equal(brainHero(brains.compass.lines[5], 'Object'), 'Sailors');
  assert.equal(brainHero(brains.hourglass.lines[0], 'Object'), 'Hourglass');
  assert.equal(brainHero(brains.hourglass.lines[2], 'Object'), 'Throat');
  assert.equal(brainHero(brains.hourglass.lines[4], 'Object'), 'Sand');
  assert.equal(brainHero(brains.hourglass.lines[5], 'Object'), 'Children');
  assert.equal(brainHero(brains.kimchi.lines[3], 'Object'), 'Tub');
  assert.equal(brainHero(brains.kimchi.lines[4], 'Object'), 'Jar');
  assert.equal(brainHero(brains.kimchi.lines[5], 'Object'), 'Neighbours');
  assert.equal(brainHero(brains.meteorite.lines[0], 'Object'), 'Meteorite');
  assert.equal(brainHero(brains.meteorite.lines[2], 'Object'), 'Crust');
  assert.equal(brainHero(brains.meteorite.lines[3], 'Object'), 'Slice');
  assert.equal(brainHero(brains.meteorite.lines[4], 'Object'), 'Stone');
  assert.equal(brainHero(brains.meteorite.lines[5], 'Object'), 'Students');
  assert.equal(brainHero(brains.pipe.lines[1], 'Object'), 'Bowl');
  assert.equal(brainHero(brains.pipe.lines[2], 'Object'), 'Bowl');
  assert.equal(brainHero(brains.pipe.lines[3], 'Object'), 'Vape');
  assert.equal(brainHero(brains.pipe.lines[5], 'Object'), 'Friends');
  // Hook frames, setup process over part/material, saying closes
  // say the story — not THE COMPASS/THE BULBS/THE BRIAR, not
  // WHAT REMAINS.
  assert.equal(brainEyebrow(brains.compass.lines[0], 'Object'), 'THE SALT-STAINED WORKSHOP');
  assert.equal(brainEyebrow(brains.hourglass.lines[0], 'Object'), 'THE DUSTY ATTIC WORKSHOP');
  assert.equal(brainEyebrow(brains.kimchi.lines[0], 'Object'), 'THE TILED COURTYARD KITCHEN');
  assert.equal(brainEyebrow(brains.meteorite.lines[0], 'Object'), 'THE DRY LAKE BED');
  assert.equal(brainEyebrow(brains.compass.lines[1], 'Object'), 'SEALING THE GLASS');
  assert.equal(brainEyebrow(brains.hourglass.lines[1], 'Object'), 'SIFTING THE DUST');
  assert.equal(brainEyebrow(brains.pipe.lines[1], 'Object'), 'FILING THE STEM');
  assert.equal(brainEyebrow(brains.meteorite.lines[1], 'Object'), 'THE SEARCH');
  assert.equal(brainEyebrow(brains.compass.lines[6], 'Object'), 'NORTH WILL WAIT');
  assert.equal(brainEyebrow(brains.hourglass.lines[6], 'Object'), 'TIME YOU CAN WATCH');
  assert.equal(brainEyebrow(brains.kimchi.lines[6], 'Object'), 'SUMMER KEPT SAFE');
  assert.equal(brainEyebrow(brains.meteorite.lines[6], 'Object'), 'FORGOT TO BURN');
  assert.equal(brainEyebrow(brains.pipe.lines[6], 'Object'), 'A SMALL FIRE YOU CAN HOLD');
  for (const name of ['ingrid', 'tomas', 'yusuf', 'aldo', 'compasse', 'dusty', 'attic', 'sour', 'kitchen', 'museum', 'cedar', 'fall', 'salt'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.compass.topicWords.includes('compass'));
  assert.ok(brains.hourglass.topicWords.includes('hourglass'));
  assert.ok(brains.kimchi.topicWords.includes('kimchi'));
  assert.ok(brains.meteorite.topicWords.includes('meteorite'));
  assert.ok(brains.pipe.topicWords.includes('pipe'));
  // Beds by story world: a navigation instrument settling true
  // is discovery glass, time counted to its last grain is hope
  // rising, a fallen sky-stone blooming crystals is airy wonder,
  // food tasted and asked for again and friends passing the made
  // thing hand to hand land warm.
  assert.equal(bgmPlanFor(stories.compass, stories.compass.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.hourglass, stories.hourglass.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.kimchi, stories.kimchi.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.meteorite, stories.meteorite.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.pipe, stories.pipe.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no sea/food/pottery for a compass, no food/tech/
  // school for an hourglass, no glacier/forest/pottery for
  // kimchi, no sea/mountain/map for a meteorite, no pottery/
  // cafe for a briar pipe.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.compass, /Compass maker/], [stories.hourglass, /Hourglass maker/],
    [stories.kimchi, /Kimchi maker/], [stories.meteorite, /Meteorite hunter/],
    [stories.pipe, /Pipe maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind accordion/mead/lampwork bead/jaggery/rickshaw painter: damage risk, sense reveal, own art, process eyebrows', () => {
  const stories: Record<string, string[]> = {
    accordion: [
      'In a narrow workshop above the dance hall, Marta repairs accordions by hand.',
      'She glues new leather valves, tunes each steel reed, and folds the bellows until they breathe evenly.',
      'One warped reed plate can choke a note, and the whole chord wheezes and dies.',
      'Now cheap keyboards fill the music shops, and fewer dancers ask for a repaired accordion each year.',
      'Then she pulls the bellows wide, and the first chord blooms warm and full across the room.',
      'Dancers at the hall laughed and clapped, spinning faster as the tune lifted them.',
      'An accordion, she says, is a lung that learned to sing.',
    ],
    mead: [
      'Behind the orchard wall in a stone cellar, Tomas brews mead from wildflower honey.',
      'He warms the honey, stirs in spring water, and seals each barrel to ferment through winter.',
      'One stray vinegar fly can sour a whole barrel, and months of sweetness turn sharp.',
      'Now sweet cider cans crowd the market stalls, and fewer taverns order his mead each year.',
      'Then he draws the first glass, and it glows amber and smells of clover and rain.',
      'Neighbours at the harvest table smiled, raising their glasses and asking for another pour.',
      'Mead, he says, is sunlight the bees saved for winter.',
    ],
    bead: [
      'At a torch-lit bench by the harbour, Ines makes lampwork glass beads one by one.',
      'She melts coloured glass rods in the flame, winds the soft glass round a steel mandrel, and dots each bead while it glows.',
      'One cold draught can crack a bead as it cools, and its bright pattern shatters in her palm.',
      'Now plastic beads spill from factory packets, and fewer jewellers order her glass beads each year.',
      'Then she lifts a finished bead to the light, and a tiny galaxy swirls inside the glass.',
      'Visitors at the market gasped, turning the bead over and over to catch the light.',
      'A bead, she says, is fire taught to sit still.',
    ],
    jaggery: [
      'Under the date palms at the village edge, Rahim makes jaggery from winter sap.',
      'He climbs before dawn, shaves the cut, and boils the sap in a wide iron pan until it thickens and darkens.',
      'One rainy night can dilute the sap, and the whole pan refuses to set.',
      'Now white sugar fills the tea stalls, and fewer families buy his jaggery each winter.',
      'Then the first lump sets firm and gold, and its smell of smoke and caramel fills the yard.',
      'Children by the pan laughed, breaking off warm pieces and licking their fingers.',
      'Jaggery, he says, is winter stored sweet.',
    ],
    rickshaw: [
      'In a tin-roofed shed by the bus stand, Salim paints rickshaws in bright enamel.',
      'He sands the old panels, mixes peacock blue and marigold yellow, and brushes lotus flowers round the hood.',
      'One dusty gust can speckle wet paint, and a whole peacock blurs before it dries.',
      'Now printed vinyl wraps cover new rickshaws, and fewer drivers ask for hand painting each year.',
      'Then he wheels the finished rickshaw into sunlight, and its peacocks flare blue and gold.',
      'Drivers at the stand grinned, ringing their bells and calling friends to look.',
      'A rickshaw, he says, is a garden that carries people.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one flaw that can choke/sour/crack/
  // dilute/speckle with the damage in the consequence clause is
  // fear; substitute decline is sad; the first/finished thing
  // demonstrating itself to a sense (chord blooming, glass
  // glowing and smelling, galaxy swirling, lump setting while
  // scent fills, peacocks flaring) is the wonder turn; reacting
  // people (a gasp turning into handling included) are the joy
  // payoff; multi-step making in bright colours is calm process;
  // sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: product with honest singular (never
  // Lampwork/Rickshaws), setup detail, thing at risk (never the
  // vinegar fly/draught/gust cause), substitute product (never
  // the craft itself on decline), presented first/finished
  // thing (never Smells), reacting people.
  assert.equal(brainHero(brains.accordion.lines[0], 'Object'), 'Accordion');
  assert.equal(brainHero(brains.accordion.lines[2], 'Object'), 'Note');
  assert.equal(brainHero(brains.accordion.lines[3], 'Object'), 'Keyboard');
  assert.equal(brainHero(brains.accordion.lines[5], 'Object'), 'Dancers');
  assert.equal(brainHero(brains.mead.lines[0], 'Object'), 'Mead');
  assert.equal(brainHero(brains.mead.lines[2], 'Object'), 'Barrel');
  assert.equal(brainHero(brains.mead.lines[3], 'Object'), 'Can');
  assert.equal(brainHero(brains.mead.lines[4], 'Object'), 'Glass');
  assert.equal(brainHero(brains.mead.lines[5], 'Object'), 'Neighbours');
  assert.equal(brainHero(brains.bead.lines[0], 'Object'), 'Bead');
  assert.equal(brainHero(brains.bead.lines[1], 'Object'), 'Bead');
  assert.equal(brainHero(brains.bead.lines[2], 'Object'), 'Bead');
  assert.equal(brainHero(brains.bead.lines[5], 'Object'), 'Visitors');
  assert.equal(brainHero(brains.jaggery.lines[1], 'Object'), 'Sap');
  assert.equal(brainHero(brains.jaggery.lines[3], 'Object'), 'Sugar');
  assert.equal(brainHero(brains.jaggery.lines[4], 'Object'), 'Lump');
  assert.equal(brainHero(brains.jaggery.lines[5], 'Object'), 'Children');
  assert.equal(brainHero(brains.rickshaw.lines[0], 'Object'), 'Rickshaw');
  assert.equal(brainHero(brains.rickshaw.lines[1], 'Object'), 'Panel');
  assert.equal(brainHero(brains.rickshaw.lines[2], 'Object'), 'Paint');
  assert.equal(brainHero(brains.rickshaw.lines[3], 'Object'), 'Wrap');
  assert.equal(brainHero(brains.rickshaw.lines[5], 'Object'), 'Drivers');
  // Hook frames (behind the orchard wall included), setup
  // process saying its own work instead of BY HAND repeating or
  // THE FLAME/THE PANELS, saying closes saying their predicate
  // image instead of SING/THE LAST WORD/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.accordion.lines[0], 'Object'), 'THE NARROW WORKSHOP');
  assert.equal(brainEyebrow(brains.mead.lines[0], 'Object'), 'THE ORCHARD WALL');
  assert.equal(brainEyebrow(brains.bead.lines[0], 'Object'), 'THE TORCH-LIT BENCH');
  assert.equal(brainEyebrow(brains.jaggery.lines[0], 'Object'), 'THE DATE PALMS');
  assert.equal(brainEyebrow(brains.rickshaw.lines[0], 'Object'), 'THE TIN-ROOFED SHED');
  assert.equal(brainEyebrow(brains.accordion.lines[1], 'Object'), 'FOLDING THE BELLOWS');
  assert.equal(brainEyebrow(brains.mead.lines[1], 'Object'), 'SEALING THE BARREL');
  assert.equal(brainEyebrow(brains.bead.lines[1], 'Object'), 'DOTTING THE BEAD');
  assert.equal(brainEyebrow(brains.jaggery.lines[1], 'Object'), 'BOILING THE SAP');
  assert.equal(brainEyebrow(brains.rickshaw.lines[1], 'Object'), 'BRUSHING THE FLOWERS');
  assert.equal(brainEyebrow(brains.accordion.lines[6], 'Object'), 'A LUNG THAT SINGS');
  assert.equal(brainEyebrow(brains.mead.lines[6], 'Object'), 'SUNLIGHT SAVED FOR WINTER');
  assert.equal(brainEyebrow(brains.bead.lines[6], 'Object'), 'SIT STILL');
  assert.equal(brainEyebrow(brains.jaggery.lines[6], 'Object'), 'WINTER STORED SWEET');
  assert.equal(brainEyebrow(brains.rickshaw.lines[6], 'Object'), 'A GARDEN THAT CARRIES PEOPLE');
  for (const name of ['marta', 'tomas', 'ines', 'rahim', 'salim', 'wall', 'fill', 'fills', 'edge', 'stand', 'climb', 'climbs'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.accordion.topicWords.includes('accordion'));
  assert.ok(brains.mead.topicWords.includes('mead'));
  assert.ok(brains.bead.topicWords.includes('bead'));
  assert.ok(brains.jaggery.topicWords.includes('jaggery'));
  assert.ok(brains.jaggery.topicWords.includes('palm'));
  assert.ok(brains.rickshaw.topicWords.includes('rickshaw'));
  // Beds by story world: dance music for spinning dancers,
  // drink and sweet shared at a table/pan land warm; a galaxy
  // inside glass is airy wonder; a painted image flaring in
  // sunlight is discovery glass.
  assert.equal(bgmPlanFor(stories.accordion, stories.accordion.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.mead, stories.mead.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.bead, stories.bead.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.jaggery, stories.jaggery.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.rickshaw, stories.rickshaw.map(() => 4))!.trackId, 'track-ambient-glass');
  // Subject art is the craft itself on every scene, single
  // panel — no concertina/harpsichord for an accordion, no
  // orchard/cooper/vinegar for mead, no sea/factory/space for
  // glass beads, no glacier/urushi for jaggery, no bus/wedding
  // for a painted rickshaw.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.accordion, /Accordion maker/], [stories.mead, /Mead maker/],
    [stories.bead, /Lampwork bead maker/], [stories.jaggery, /Jaggery maker/],
    [stories.rickshaw, /Rickshaw painter/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind pysanky/scaffold/lotus silk/mudbrick/mandala: consequence risk, sensory reveal, own art, process eyebrows', () => {
  const stories: Record<string, string[]> = {
    pysanky: [
      'In a kitchen above the snowfields, Olena draws pysanky eggs with hot beeswax.',
      'She empties the shell, sketches wheat ears in wax, and dips the egg through yellow, red, and black dyes.',
      'One hairline crack can let dye seep under the wax, and the white lines stain grey.',
      'Now printed plastic eggs fill the market stalls, and fewer children learn the wax pen each spring.',
      'Then she melts the wax from the finished egg, and a red sun blooms over white wheat.',
      'Grandchildren gasped, turning the egg in their palms and counting every star.',
      'An egg, she says, is spring held in one hand.',
    ],
    scaffold: [
      'Above the harbour streets, Ken lashes bamboo scaffolding around a tower.',
      'He selects straight poles, trims the nodes, and ties each joint with nylon strips.',
      'One loose lashing can let a pole slip sideways, and the whole platform shudders underfoot.',
      'Now steel tube frames cover most new towers, and fewer apprentices learn the bamboo knots each year.',
      'Then he steps onto the finished platform at dawn, and the harbour glitters far below his boots.',
      'Passers-by stopped, craning their necks and photographing the green lattice against the sky.',
      'Bamboo, he says, bends so the building does not have to.',
    ],
    lotus: [
      'Beside a still lake in the hills, Thiri pulls lotus silk from broken stems.',
      'She snaps each stem, draws out the fine threads, and rolls them into a single shining strand.',
      'One dry afternoon can snap the threads before they join, and a whole morning strand breaks into fluff.',
      'Now synthetic scarves crowd the gift shops, and fewer weavers gather lotus stems each season.',
      'Then she lifts the finished scarf to the light, and it glows like mist over water.',
      'Visitors smiled, stroking the cloth and asking how a stem becomes silk.',
      'A scarf, she says, is a lake you can wear.',
    ],
    mudbrick: [
      'On a dry plain beyond the river, Yusuf moulds mudbricks from clay and straw.',
      'He kneads the mud, presses it into wooden frames, and turns each brick to dry in rows.',
      'One sudden rain can soften a fresh brick, and its sharp corners slump back into mud.',
      'Now concrete blocks line the village road, and fewer families build with mud each year.',
      'Then he opens the door of the finished house at noon, and cool air breathes out into the heat.',
      'Neighbours laughed, pressing their palms to the cool walls and calling their children inside.',
      'Mud, he says, remembers the river and shelters the family.',
    ],
    mandala: [
      'In a quiet hall above the valley, Tenzin pours a sand mandala grain by grain.',
      'He chalks the circles, grinds coloured stone to powder, and taps the funnel to lay each line.',
      'One careless breath can scatter the blue border, and a day of lines blurs into dust.',
      'Now printed posters hang in the gift shop, and fewer novices learn the funnel each winter.',
      'Then the finished mandala opens under lamplight, and a whole palace blooms in coloured sand.',
      'Monks and visitors bowed, smiling and whispering as they circled the table.',
      'A mandala, he says, is a palace built to be given back to the river.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: 'One <flaw> can ..., and
  // <consequence>' is fear whatever verb carries the damage
  // (seep/stain, slip/shudder, soften/slump, scatter/blur);
  // substitute decline is sad; a Then-clause presenting the
  // finished thing demonstrating itself to a sense (a motif
  // blooming, a harbour glittering, silk glowing like mist,
  // cool air breathing out, a palace blooming) is the wonder
  // turn; a crowd stopping/bowing/gasping round the work is
  // the joy payoff; multi-step making is calm process; sayings
  // calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption); // a red sun motif is not the Sun
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: product head noun with honest singular
  // (never Bamboo/Sand/Mudbricks), last worked setup detail,
  // thing at risk in the consequence clause (never the
  // hairline/rain/breath cause), substitute product, presented
  // finished thing, reacting people whole (Passers-by).
  assert.equal(brainHero(brains.pysanky.lines[0], 'Object'), 'Egg');
  assert.equal(brainHero(brains.pysanky.lines[1], 'Object'), 'Egg');
  assert.equal(brainHero(brains.pysanky.lines[2], 'Object'), 'Line');
  assert.equal(brainHero(brains.pysanky.lines[5], 'Object'), 'Grandchildren');
  assert.equal(brainHero(brains.scaffold.lines[0], 'Object'), 'Scaffolding');
  assert.equal(brainHero(brains.scaffold.lines[2], 'Object'), 'Platform');
  assert.equal(brainHero(brains.scaffold.lines[3], 'Object'), 'Frame');
  assert.equal(brainHero(brains.scaffold.lines[5], 'Object'), 'Passers-by');
  assert.equal(brainHero(brains.lotus.lines[0], 'Object'), 'Silk');
  assert.equal(brainHero(brains.lotus.lines[2], 'Object'), 'Thread');
  assert.equal(brainHero(brains.lotus.lines[3], 'Object'), 'Scarf');
  assert.equal(brainHero(brains.mudbrick.lines[0], 'Object'), 'Mudbrick');
  assert.equal(brainHero(brains.mudbrick.lines[2], 'Object'), 'Brick');
  assert.equal(brainHero(brains.mudbrick.lines[3], 'Object'), 'Block');
  assert.equal(brainHero(brains.mudbrick.lines[4], 'Object'), 'House');
  assert.equal(brainHero(brains.mandala.lines[0], 'Object'), 'Mandala');
  assert.equal(brainHero(brains.mandala.lines[1], 'Object'), 'Funnel');
  assert.equal(brainHero(brains.mandala.lines[2], 'Object'), 'Border');
  assert.equal(brainHero(brains.mandala.lines[3], 'Object'), 'Posters');
  assert.equal(brainHero(brains.mandala.lines[5], 'Object'), 'Monks');
  // Hook frames (workplace over backdrop, lake/plain/hall
  // places), setup process saying its own last iconic step
  // instead of THE SHELL/THE JOINT/THE STEM/DRAWING THE OUT,
  // saying closes saying their predicate image instead of
  // REMEMBER THIS/THE LAST WORD/WHAT REMAINS.
  assert.equal(brainEyebrow(brains.pysanky.lines[0], 'Object'), 'THE KITCHEN');
  assert.equal(brainEyebrow(brains.scaffold.lines[0], 'Object'), 'THE HARBOUR STREETS');
  assert.equal(brainEyebrow(brains.lotus.lines[0], 'Object'), 'THE LAKE');
  assert.equal(brainEyebrow(brains.mudbrick.lines[0], 'Object'), 'THE PLAIN');
  assert.equal(brainEyebrow(brains.mandala.lines[0], 'Object'), 'THE HALL');
  assert.equal(brainEyebrow(brains.pysanky.lines[1], 'Object'), 'DIPPING THE EGG');
  assert.equal(brainEyebrow(brains.scaffold.lines[1], 'Object'), 'TYING THE JOINT');
  assert.equal(brainEyebrow(brains.lotus.lines[1], 'Object'), 'SNAPPING THE STEM');
  assert.equal(brainEyebrow(brains.mudbrick.lines[1], 'Object'), 'TURNING THE BRICK');
  assert.equal(brainEyebrow(brains.mandala.lines[1], 'Object'), 'TAPPING THE FUNNEL');
  assert.equal(brainEyebrow(brains.pysanky.lines[6], 'Object'), 'SPRING HELD IN ONE HAND');
  assert.equal(brainEyebrow(brains.scaffold.lines[6], 'Object'), 'BENDS FOR THE BUILDING');
  assert.equal(brainEyebrow(brains.lotus.lines[6], 'Object'), 'A LAKE TO WEAR');
  assert.equal(brainEyebrow(brains.mudbrick.lines[6], 'Object'), 'REMEMBERS THE RIVER');
  assert.equal(brainEyebrow(brains.mandala.lines[6], 'Object'), 'GIVEN BACK TO THE RIVER');
  for (const name of ['olena', 'ken', 'thiri', 'yusuf', 'tenzin', 'white', 'snap', 'line', 'family', 'cool', 'snowfield'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.pysanky.topicWords.includes('egg'));
  assert.ok(brains.scaffold.topicWords.includes('scaffolding'));
  assert.ok(brains.lotus.topicWords.includes('lotus'));
  assert.ok(brains.mudbrick.topicWords.includes('mudbrick'));
  assert.ok(brains.mandala.topicWords.includes('mandala'));
  // Beds by story world: a spring motif shared with
  // grandchildren and an earthen house neighbours enter land
  // warm; a lattice bending so the building need not is
  // resilience hope; silk glowing like mist and a sand palace
  // given back to the river are airy wonder — no bed repeats
  // across all five unlike worlds.
  assert.equal(bgmPlanFor(stories.pysanky, stories.pysanky.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.scaffold, stories.scaffold.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.lotus, stories.lotus.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.mudbrick, stories.mudbrick.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.mandala, stories.mandala.map(() => 4))!.trackId, 'track-wonder-air');
  // Subject art is the craft itself on every scene, single
  // panel — no food/farm/wig for a pysanky egg, no sea for
  // bamboo scaffolding, no silk weaver for lotus silk, no
  // pottery/rain/fish-skin for mudbrick, no mountain/home for
  // a sand mandala.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.pysanky, /Pysanky maker/], [stories.scaffold, /Bamboo scaffolder/],
    [stories.lotus, /Lotus silk weaver/], [stories.mudbrick, /Mudbrick maker/],
    [stories.mandala, /Sand mandala maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind tadelakt/kipper/flax/mussel/wild rice: motion reveal, people-pair payoff, own art, predicate sayings', () => {
  const stories: Record<string, string[]> = {
    tadelakt: [
      'In a cool courtyard behind the medina, Salma burnishes a tadelakt wall until it holds light.',
      'She slakes the lime, spreads the plaster thin, and rubs olive soap into the surface with a river stone.',
      'One gritty patch can tear the skin, and the polished sheen dulls into grey scars.',
      'Now factory tiles line the new bathhouses, and fewer apprentices learn the stone each year.',
      'Then water beads on the finished wall, and the whole room glows like wet marble.',
      'Guests and neighbours gasped, smiling and touching the cool plaster as they entered.',
      'Tadelakt, she says, is a wall taught to remember the river.',
    ],
    kipper: [
      'In a smokehouse above the harbour, Ewan splits herring for the kipper racks.',
      'He guts each fish, salts the flesh, and hangs the pairs over smouldering oak shavings.',
      'One damp morning can sour the smoke, and the golden skins blacken into bitter soot.',
      'Now frozen fillets fill the supermarket freezers, and fewer young smokers tend the fires each winter.',
      'Then the finished kippers gleam under the rafters, and sweet smoke curls through the whole shed.',
      'Fishermen and children crowded in, laughing and tasting warm flakes from the rack.',
      'A kipper, he says, is the sea kept safe by smoke.',
    ],
    flax: [
      'Beside a retting pond at the field edge, Marta pulls flax for linen thread.',
      'She soaks the stems, breaks the stalks, and draws the fibres through an iron hackle.',
      'One dry week can rot the stems unevenly, and the long fibres snap into tow.',
      'Now synthetic cloth fills the market stalls, and fewer spinners dress the flax each autumn.',
      'Then the finished linen lifts in the breeze, and sunlight runs along the pale cloth.',
      'Weavers and grandmothers nodded, smiling and stroking the smooth weave between their fingers.',
      'Linen, she says, is a field you can wear against your skin.',
    ],
    mussel: [
      'On a raft in the cold inlet, Jonas lowers mussel ropes into green water.',
      'He seeds the ropes, weights the lines, and thins the clusters as the shells grow.',
      'One storm tide can strip a rope bare, and a season of shells sinks into the mud.',
      'Now imported mussels fill the restaurant menus, and fewer families work the inlet each spring.',
      'Then the harvested ropes rise dripping, and blue-black shells glitter in the morning light.',
      'Cooks and harbour children cheered, laughing and prising open the first steamed shells.',
      'A mussel rope, he says, is a garden hung in the tide.',
    ],
    wildrice: [
      'In a canoe among the reed beds, Aiyana knocks wild rice into the hull.',
      'She bends each stalk, taps the ripe heads, and shakes the grains loose with cedar sticks.',
      'One early frost can shatter the heads, and the dark grains scatter into the marsh.',
      'Now bagged rice lines the grocery shelves, and fewer families paddle the beds each autumn.',
      'Then the finished grain pours from the winnowing basket, and black kernels shine like polished beads.',
      'Elders and children gathered, smiling and tasting the nutty rice beside the fire.',
      'Wild rice, she says, is the marsh feeding its people.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear whatever
  // verb carries the damage; substitute decline is sad; a
  // Then-clause presenting the finished/harvested thing lifting,
  // rising, pouring or gleaming while light/smoke/shells
  // demonstrate it is the wonder turn (verb forms lift/rise/
  // pour/shine/glitter, not only glitters/shines); a people-pair
  // nodding/gathering/cheering while smiling and handling or
  // tasting the work is the joy payoff; multi-step making is
  // calm process; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: product head noun with honest singular
  // (never Kippers/Fibres/Lifts/Ripe), last worked setup detail,
  // thing at risk in the consequence clause (never the smoke
  // medium), substitute product, presented finished thing,
  // reacting people-pair whole (Cooks, not Shells).
  assert.equal(brainHero(brains.tadelakt.lines[0], 'Object'), 'Tadelakt');
  assert.equal(brainHero(brains.tadelakt.lines[1], 'Object'), 'Soap');
  assert.equal(brainHero(brains.tadelakt.lines[2], 'Object'), 'Skin');
  assert.equal(brainHero(brains.tadelakt.lines[4], 'Object'), 'Wall');
  assert.equal(brainHero(brains.kipper.lines[1], 'Object'), 'Fish');
  assert.equal(brainHero(brains.kipper.lines[2], 'Object'), 'Skin');
  assert.equal(brainHero(brains.kipper.lines[4], 'Object'), 'Kipper');
  assert.equal(brainHero(brains.flax.lines[1], 'Object'), 'Fibre');
  assert.equal(brainHero(brains.flax.lines[2], 'Object'), 'Fibre');
  assert.equal(brainHero(brains.flax.lines[4], 'Object'), 'Linen');
  assert.equal(brainHero(brains.flax.lines[6], 'Object'), 'Linen');
  assert.equal(brainHero(brains.mussel.lines[1], 'Object'), 'Cluster');
  assert.equal(brainHero(brains.mussel.lines[4], 'Object'), 'Rope');
  assert.equal(brainHero(brains.mussel.lines[5], 'Object'), 'Cooks');
  assert.equal(brainHero(brains.wildrice.lines[0], 'Object'), 'Rice');
  assert.equal(brainHero(brains.wildrice.lines[1], 'Object'), 'Grain');
  assert.equal(brainHero(brains.wildrice.lines[5], 'Object'), 'Elders');
  // Hook frames (workplace over backdrop, pond/inlet/reed-bed
  // places), setup process saying its own last iconic step
  // instead of THE LIME/THE ROPES, saying closes saying their
  // predicate image instead of REMEMBER THIS/THE LAST WORD.
  assert.equal(brainEyebrow(brains.tadelakt.lines[0], 'Object'), 'THE COOL COURTYARD');
  assert.equal(brainEyebrow(brains.kipper.lines[0], 'Object'), 'THE SMOKEHOUSE');
  assert.equal(brainEyebrow(brains.flax.lines[0], 'Object'), 'THE RETTING POND');
  assert.equal(brainEyebrow(brains.mussel.lines[0], 'Object'), 'THE COLD INLET');
  assert.equal(brainEyebrow(brains.wildrice.lines[0], 'Object'), 'THE REED BEDS');
  assert.equal(brainEyebrow(brains.tadelakt.lines[1], 'Object'), 'RUBBING THE SOAP');
  assert.equal(brainEyebrow(brains.kipper.lines[1], 'Object'), 'HANGING THE PAIRS');
  assert.equal(brainEyebrow(brains.flax.lines[1], 'Object'), 'DRAWING THE FIBRES');
  assert.equal(brainEyebrow(brains.mussel.lines[1], 'Object'), 'THINNING THE CLUSTERS');
  assert.equal(brainEyebrow(brains.wildrice.lines[1], 'Object'), 'SHAKING THE GRAINS');
  assert.equal(brainEyebrow(brains.tadelakt.lines[6], 'Object'), 'REMEMBERS THE RIVER');
  assert.equal(brainEyebrow(brains.kipper.lines[6], 'Object'), 'KEPT SAFE BY SMOKE');
  assert.equal(brainEyebrow(brains.flax.lines[6], 'Object'), 'A FIELD TO WEAR');
  assert.equal(brainEyebrow(brains.mussel.lines[6], 'Object'), 'HUNG IN THE TIDE');
  assert.equal(brainEyebrow(brains.wildrice.lines[6], 'Object'), 'FEEDING ITS PEOPLE');
  for (const name of ['salma', 'ewan', 'marta', 'jonas', 'aiyana'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.tadelakt.topicWords.includes('tadelakt'));
  assert.ok(brains.kipper.topicWords.includes('kipper'));
  assert.ok(brains.flax.topicWords.includes('flax'));
  assert.ok(brains.mussel.topicWords.includes('mussel'));
  assert.ok(brains.wildrice.topicWords.includes('rice'));
  // Beds by story world: a polished wall beading water is
  // surface discovery (glass), field cloth lifting in sunlight
  // is hope, a garden hung in the tide is airy wonder, food
  // shared warm at the harbour/fire is warm — no bed repeats
  // beyond the warm pair across five unlike worlds.
  assert.equal(bgmPlanFor(stories.tadelakt, stories.tadelakt.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.kipper, stories.kipper.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.flax, stories.flax.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.mussel, stories.mussel.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.wildrice, stories.wildrice.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no village/rain/tilemaker for tadelakt, no sea/
  // glacier for kippers, no farm/fly-tier for flax, no oyster/
  // chart for mussel ropes, no canoe-builder/food for wild rice.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.tadelakt, /Tadelakt plasterer/], [stories.kipper, /Kipper smoker/],
    [stories.flax, /Flax linen maker/], [stories.mussel, /Mussel-rope farmer/],
    [stories.wildrice, /Wild-rice knocker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind byssus/tatami/fish sauce/argan/block print: place heroes, participle sayings, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    byssus: [
      'In a whitewashed workshop above the Sardinian harbour, Chiara combs golden byssus threads for sea silk.',
      'She rinses the pinna beard, cards the fine fibres, and spins the filaments on a wooden spindle.',
      'One careless pull can snap the threads, and months of gathering unravel into dust.',
      'Now synthetic gold thread fills the souvenir shops, and fewer hands learn the combing each summer.',
      'Then the finished sea silk lifts to the window, and the cloth glows amber in the sunlight.',
      'Divers and grandmothers gathered, smiling and holding the shining cloth between their fingers.',
      'Sea silk, she says, is the ocean spun into thread.',
    ],
    tatami: [
      'In a cedar workshop behind the Kyoto lane, Kenji weaves igusa rush for a tatami mat.',
      'He sorts the green rushes, stitches the woven facing, and binds the straw core with dark cloth edging.',
      'One damp bundle can stain the facing, and the fresh green surface fades into blotches.',
      'Now foam flooring covers the new apartments, and fewer apprentices learn the stitching each spring.',
      'Then the finished tatami settles into the room, and the whole floor breathes with a grassy scent.',
      'Guests and children knelt, smiling and pressing their palms into the springy mat.',
      'Tatami, he says, is a meadow folded into a room.',
    ],
    fishsauce: [
      'In a sunny yard behind the Phu Quoc harbour, Linh packs anchovies into tall wooden vats for fish sauce.',
      'She layers the fish with coarse salt, weights the mash, and draws the amber liquid through a bamboo spigot.',
      'One leaking vat can spoil the ferment, and a year of patience drains into the earth.',
      'Now factory sauce fills the supermarket shelves, and fewer families tend the vats each season.',
      'Then the first pressing pours clear and dark, and sunlight turns the stream to copper.',
      'Cooks and neighbours gathered, smiling and tasting the sauce on warm rice.',
      'Fish sauce, she says, is the sea remembered by salt.',
    ],
    argan: [
      'Beneath gnarled argan trees outside the village, Fatima cracks argan nuts between two stones.',
      'She roasts the kernels, grinds them to a paste, and kneads the mash until oil pools in the bowl.',
      'One bitter kernel can taint the paste, and the golden oil turns harsh on the tongue.',
      'Now bottled imports line the city shelves, and fewer daughters learn the stone work each harvest.',
      'Then the finished oil streams into the clay jar, and the surface gleams like liquid sunlight.',
      'Mothers and daughters laughed, smiling and dipping warm bread into the fresh oil.',
      'Argan oil, she says, is the desert tree giving back its rain.',
    ],
    blockprint: [
      'In a dye-stained courtyard in Jaipur, Arjun carves a teak block for printing cotton cloth.',
      'He dips the block in indigo paste, stamps the pattern row by row, and pegs the printed cloth to dry.',
      'One slipped stamp can blur the motif, and the repeating pattern breaks into smudges.',
      'Now machine prints flood the cloth markets, and fewer carvers cut the blocks each year.',
      'Then the finished cloth lifts from the line, and blue flowers bloom across the white cotton.',
      'Tailors and children crowded in, smiling and tracing the printed flowers with their fingers.',
      'Block printing, he says, is a garden pressed into cloth.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad (each harvest counts as a season), a Then-clause
  // presenting the finished/first thing lifting, settling,
  // pouring or streaming is the wonder turn, a people-pair
  // gathering/knelling/laughing while smiling and handling or
  // tasting the work is the joy payoff; multi-step making is calm
  // process; sayings calm. A year of patience is measured waiting
  // lost, not Patience the concept.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked thing with honest singular (never
  // Threads/Stones), last worked setup detail (never the pinna
  // modifier, the amber adjective or the straw), thing at risk,
  // substitute product (machine prints flood heroes Print, never
  // The), presented finished thing (sea silk heroes Silk, oil
  // streams heroes Oil not Surface, first pressing pours heroes
  // Stream not the gerund/verb), reacting people-pair whole, and
  // a gerund saying subject heroes its modifier (Block).
  assert.equal(brainHero(brains.byssus.lines[0], 'Object'), 'Thread');
  assert.equal(brainHero(brains.byssus.lines[1], 'Object'), 'Filament');
  assert.equal(brainHero(brains.byssus.lines[4], 'Object'), 'Silk');
  assert.equal(brainHero(brains.tatami.lines[0], 'Object'), 'Rush');
  assert.equal(brainHero(brains.tatami.lines[1], 'Object'), 'Core');
  assert.equal(brainHero(brains.tatami.lines[2], 'Object'), 'Facing');
  assert.equal(brainHero(brains.tatami.lines[4], 'Object'), 'Tatami');
  assert.equal(brainHero(brains.fishsauce.lines[0], 'Object'), 'Anchovy');
  assert.equal(brainHero(brains.fishsauce.lines[1], 'Object'), 'Liquid');
  assert.equal(brainHero(brains.fishsauce.lines[2], 'Object'), 'Ferment');
  assert.equal(brainHero(brains.fishsauce.lines[4], 'Object'), 'Stream');
  assert.equal(brainHero(brains.argan.lines[0], 'Object'), 'Nut');
  assert.equal(brainHero(brains.argan.lines[1], 'Object'), 'Mash');
  assert.equal(brainHero(brains.argan.lines[4], 'Object'), 'Oil');
  assert.equal(brainHero(brains.argan.lines[5], 'Object'), 'Mothers');
  assert.equal(brainHero(brains.blockprint.lines[1], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.blockprint.lines[3], 'Object'), 'Print');
  assert.equal(brainHero(brains.blockprint.lines[6], 'Object'), 'Block');
  // Hook frames (workplace/yard/trees worked under, never THE
  // OPENING), setup process saying its own last iconic step
  // (sorts/stitches/binds, layers/weights/draws, pegs/stamps,
  // cards/spins are setup verbs), saying closes saying their
  // participle/gerund predicate image instead of WHAT REMAINS/
  // THE LAST WORD/REMEMBER THIS.
  assert.equal(brainEyebrow(brains.byssus.lines[0], 'Object'), 'THE WHITEWASHED WORKSHOP');
  assert.equal(brainEyebrow(brains.tatami.lines[0], 'Object'), 'THE CEDAR WORKSHOP');
  assert.equal(brainEyebrow(brains.fishsauce.lines[0], 'Object'), 'THE SUNNY YARD');
  assert.equal(brainEyebrow(brains.argan.lines[0], 'Object'), 'THE ARGAN TREES');
  assert.equal(brainEyebrow(brains.blockprint.lines[0], 'Object'), 'THE DYE-STAINED COURTYARD');
  assert.equal(brainEyebrow(brains.byssus.lines[1], 'Object'), 'SPINNING THE FILAMENTS');
  assert.equal(brainEyebrow(brains.tatami.lines[1], 'Object'), 'BINDING THE CORE');
  assert.equal(brainEyebrow(brains.fishsauce.lines[1], 'Object'), 'DRAWING THE LIQUID');
  assert.equal(brainEyebrow(brains.argan.lines[1], 'Object'), 'KNEADING THE MASH');
  assert.equal(brainEyebrow(brains.blockprint.lines[1], 'Object'), 'PEGGING THE CLOTH');
  assert.equal(brainEyebrow(brains.byssus.lines[6], 'Object'), 'SPUN INTO THREAD');
  assert.equal(brainEyebrow(brains.tatami.lines[6], 'Object'), 'FOLDED INTO A ROOM');
  assert.equal(brainEyebrow(brains.fishsauce.lines[6], 'Object'), 'REMEMBERED BY SALT');
  assert.equal(brainEyebrow(brains.argan.lines[6], 'Object'), 'GIVING BACK ITS RAIN');
  assert.equal(brainEyebrow(brains.blockprint.lines[6], 'Object'), 'PRESSED INTO CLOTH');
  for (const name of ['chiara', 'kenji', 'linh', 'fatima', 'arjun', 'kyoto', 'phu'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.byssus.topicWords.includes('byssus'));
  assert.ok(brains.tatami.topicWords.includes('tatami'));
  assert.ok(brains.fishsauce.topicWords.includes('sauce'));
  assert.ok(brains.argan.topicWords.includes('argan'));
  assert.ok(brains.blockprint.topicWords.includes('block'));
  // Beds by story world: sea fibre glowing amber is living-water
  // airy wonder, a desert tree giving back its rain is resilience
  // hope, blue flowers blooming across printed cotton is
  // image-from-surface discovery glass; a grassy mat and sauce
  // tasted warm land warm — no bed repeats beyond the warm pair.
  assert.equal(bgmPlanFor(stories.byssus, stories.byssus.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.tatami, stories.tatami.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.fishsauce, stories.fishsauce.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.argan, stories.argan.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.blockprint, stories.blockprint.map(() => 4))!.trackId, 'track-ambient-glass');
  // Subject art is the craft itself on every scene, single panel
  // — no silk weaver/spinning wheel for byssus, no rush weaver/
  // people for tatami, no sea/food/factory for fish sauce, no
  // forest/pottery/city/indigo for argan, no village/indigo/rain/
  // tapa/farm for block print.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.byssus, /Byssus sea-silk weaver/], [stories.tatami, /Tatami maker/],
    [stories.fishsauce, /Fish-sauce fermenter/], [stories.argan, /Argan oil maker/],
    [stories.blockprint, /Block printer/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
});

test('blind shea/hanji/kilim/nori/currach: setting-lifting-drying-sliding reveal, modifier heroes, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    shea: [
      'Under the shea trees outside Tamale, Efua gathers fallen nuts for butter.',
      'She roasts the nuts, grinds them to a dark paste, and kneads the paste until the fat rises.',
      'One scorched batch can turn the whole butter bitter, and the white cream splits into grainy lumps.',
      'Now factory lotions fill the market stalls, and fewer daughters learn the kneading each year.',
      'Then the finished butter sets in the calabash, smooth and ivory under the morning light.',
      'Mothers and daughters crowded in, smiling and rubbing the soft butter into their hands.',
      'Shea butter, she says, is sunlight stored inside a nut.',
    ],
    hanji: [
      'In a quiet workshop in Jeonju, Minjun strips mulberry bark for hanji paper.',
      'He boils the bark in ash lye, beats the fibres soft, and dips a bamboo screen through the cloudy vat.',
      'One torn sheet can cloud the whole vat, and the wet paper wrinkles into useless folds.',
      'Now factory paper floods the stationery shops, and fewer apprentices learn the dipping each year.',
      'Then the dried sheet lifts from the board, thin and translucent against the window light.',
      'Calligraphers and children crowded in, smiling and brushing ink across the finished sheets.',
      'Hanji, he says, is a tree taught to breathe again.',
    ],
    kilim: [
      'At a wooden loom in Anatolia, Zeynep warps wool threads for a kilim rug.',
      'She passes the coloured weft through the warp, beats each row tight, and leaves small slits where the colours meet.',
      'One loose weft can open a gaping slit, and the diamond pattern sags out of shape.',
      'Now machine rugs fill the bazaar stalls, and fewer weavers keep the old motifs each year.',
      'Then the finished kilim unrolls across the floor, and red diamonds flare against the dark wool.',
      'Grandmothers and neighbours crowded in, smiling and tracing the woven diamonds with their fingers.',
      'A kilim, she says, is a story you can walk on.',
    ],
    nori: [
      'On a grey bay in Ariake, Haru stretches seeded nets between poles for nori seaweed.',
      'He lifts the nets to dry in the sun, lowers them into the tide, and harvests the dark fronds by hand.',
      'One warm week can bleach the whole net pale, and the tender fronds tear away in the current.',
      'Now imported sheets undercut the harbour prices, and fewer families tend the nets each year.',
      'Then the first nori sheet dries on its frame, dark green and glossy as polished stone.',
      'Chefs and children crowded in, smiling and wrapping warm rice inside the crisp sheets.',
      'Nori, he says, is the tide folded into a sheet.',
    ],
    currach: [
      'In a tar-smelling boathouse in Galway, Seamus bends hazel laths for a currach boat.',
      'He lashes the ribs to the gunwale, stretches tarred canvas over the frame, and seals every seam with pitch.',
      'One cracked lath can spring the whole frame crooked, and the canvas sags into leaking wrinkles.',
      'Now fibreglass boats crowd the harbour, and fewer builders bend the hazel each year.',
      'Then the finished currach slides into the water, light and black against the morning swell.',
      'Fishermen and children crowded in, smiling and rocking the little boat beside the pier.',
      'A currach, he says, is a basket that learned to swim.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the finished/first/
  // dried thing setting, lifting, unrolling, drying or sliding
  // is the wonder turn (one consolidated reveal class), a
  // people-pair crowding in smiling and handling the work is
  // the joy payoff; multi-step making is calm process; sayings
  // calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked head, never its modifier (fallen nuts
  // Nut, mulberry bark Bark, wool threads Thread, seeded nets
  // Net, hazel laths Lath), last worked setup detail (dips a
  // bamboo screen Screen, passes the coloured weft Weft not
  // Row, harvests the dark fronds Frond, seals every seam
  // Seam), thing at risk (diamond pattern Pattern, tender
  // fronds Frond, canvas Canvas not Canva), substitute product
  // (factory paper floods Paper not Factory, imported sheets
  // undercut Sheet), presented finished thing, reacting
  // people-pair whole.
  assert.equal(brainHero(brains.shea.lines[0], 'Object'), 'Nut');
  assert.equal(brainHero(brains.hanji.lines[0], 'Object'), 'Bark');
  assert.equal(brainHero(brains.kilim.lines[0], 'Object'), 'Thread');
  assert.equal(brainHero(brains.nori.lines[0], 'Object'), 'Net');
  assert.equal(brainHero(brains.currach.lines[0], 'Object'), 'Lath');
  assert.equal(brainHero(brains.shea.lines[1], 'Object'), 'Paste');
  assert.equal(brainHero(brains.hanji.lines[1], 'Object'), 'Screen');
  assert.equal(brainHero(brains.kilim.lines[1], 'Object'), 'Weft');
  assert.equal(brainHero(brains.nori.lines[1], 'Object'), 'Frond');
  assert.equal(brainHero(brains.currach.lines[1], 'Object'), 'Seam');
  assert.equal(brainHero(brains.kilim.lines[2], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.nori.lines[2], 'Object'), 'Frond');
  assert.equal(brainHero(brains.currach.lines[2], 'Object'), 'Canvas');
  assert.equal(brainHero(brains.hanji.lines[3], 'Object'), 'Paper');
  assert.equal(brainHero(brains.nori.lines[3], 'Object'), 'Sheet');
  assert.equal(brainHero(brains.shea.lines[4], 'Object'), 'Butter');
  assert.equal(brainHero(brains.kilim.lines[4], 'Object'), 'Kilim');
  assert.equal(brainHero(brains.currach.lines[4], 'Object'), 'Currach');
  assert.equal(brainHero(brains.shea.lines[5], 'Object'), 'Mothers');
  assert.equal(brainHero(brains.nori.lines[5], 'Object'), 'Chefs');
  // Hook frames (trees worked under with no dangling OUTSIDE,
  // the wooden loom, the grey bay, the tar-smelling boathouse),
  // setup process saying its own last iconic step (kneading/
  // dipping/beating/harvesting/sealing), saying closes saying
  // their stored-inside/taught-to/walk-on/folded/learned image
  // instead of THE LAST WORD/REMEMBER THIS/WHAT REMAINS.
  assert.equal(brainEyebrow(brains.shea.lines[0], 'Object'), 'THE SHEA TREES');
  assert.equal(brainEyebrow(brains.kilim.lines[0], 'Object'), 'THE WOODEN LOOM');
  assert.equal(brainEyebrow(brains.nori.lines[0], 'Object'), 'THE GREY BAY');
  assert.equal(brainEyebrow(brains.currach.lines[0], 'Object'), 'THE TAR-SMELLING BOATHOUSE');
  assert.equal(brainEyebrow(brains.shea.lines[1], 'Object'), 'KNEADING THE PASTE');
  assert.equal(brainEyebrow(brains.hanji.lines[1], 'Object'), 'DIPPING THE SCREEN');
  assert.equal(brainEyebrow(brains.kilim.lines[1], 'Object'), 'BEATING THE ROW');
  assert.equal(brainEyebrow(brains.nori.lines[1], 'Object'), 'HARVESTING THE FRONDS');
  assert.equal(brainEyebrow(brains.currach.lines[1], 'Object'), 'SEALING THE SEAM');
  assert.equal(brainEyebrow(brains.shea.lines[6], 'Object'), 'STORED INSIDE A NUT');
  assert.equal(brainEyebrow(brains.hanji.lines[6], 'Object'), 'TAUGHT TO BREATHE');
  assert.equal(brainEyebrow(brains.kilim.lines[6], 'Object'), 'A STORY TO WALK ON');
  assert.equal(brainEyebrow(brains.nori.lines[6], 'Object'), 'FOLDED INTO A SHEET');
  assert.equal(brainEyebrow(brains.currach.lines[6], 'Object'), 'LEARNED TO SWIM');
  for (const name of ['efua', 'minjun', 'zeynep', 'haru', 'seamus', 'tamale', 'jeonju', 'anatolia', 'ariake', 'galway'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.shea.topicWords.includes('shea'));
  assert.ok(brains.hanji.topicWords.includes('hanji'));
  assert.ok(brains.kilim.topicWords.includes('kilim'));
  assert.ok(brains.nori.topicWords.includes('nori'));
  assert.ok(brains.currach.topicWords.includes('currach'));
  assert.ok(!brains.currach.topicWords.includes('canva'));
  // Beds by story world: butter rubbed in by mothers and a
  // kilim traced by grandmothers land warm (the warm pair), a
  // translucent sheet is discovery glass, seaweed nets in the
  // tide living-water airy, a boat sliding into the swell
  // resilience hope — no lofi repeat.
  assert.equal(bgmPlanFor(stories.shea, stories.shea.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.hanji, stories.hanji.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.kilim, stories.kilim.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.nori, stories.nori.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.currach, stories.currach.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the craft itself on every scene, single
  // panel — no forest/factory for shea, no silk weaver/soap
  // maker/rain/indigo for hanji, no forest/village for kilim,
  // no farm/sea/food for nori, no coracle/canoe/boat for
  // currach.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.shea, /Shea butter maker/], [stories.hanji, /Hanji paper maker/],
    [stories.kilim, /Kilim weaver/], [stories.nori, /Nori seaweed farmer/],
    [stories.currach, /Currach builder/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked thing, never the maker
  // name acting in the hook or the fewer-people noun of the
  // decline (Efua/Minjun/Zeynep/Haru/Seamus, Weaver/Builder).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.shea)[0], 'Nut');
  assert.equal(headlinesOf(stories.hanji)[0], 'Bark');
  assert.equal(headlinesOf(stories.kilim)[0], 'Thread');
  assert.equal(headlinesOf(stories.kilim)[3], 'Rug');
  assert.equal(headlinesOf(stories.nori)[0], 'Net');
  assert.equal(headlinesOf(stories.currach)[0], 'Lath');
  assert.equal(headlinesOf(stories.currach)[3], 'Boat');
});

test('blind miso/batik/dhow/pandan/palm wine: full-vessel reveal, modifier heroes, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    miso: [
      'In a cedar storehouse in Nagano, Yuki mashes steamed soybeans for miso.',
      'She folds koji rice through the mash, packs it under a heavy stone, and seals the cedar tub with salt.',
      'One pocket of air can sour the whole tub, and the sweet paste turns sharp and grey.',
      'Now factory tubs line the supermarket shelves, and fewer families keep a storehouse each winter.',
      'Then the first scoop lifts from the tub, dark amber and fragrant as roasted nuts.',
      'Cooks and grandmothers crowded in, smiling and stirring the miso into steaming soup.',
      'Miso, she says, is patience you can taste.',
    ],
    batik: [
      'In a shaded courtyard in Solo, Dewi draws hot wax across cotton for batik cloth.',
      'She traces the pattern with a copper canting, dips the cloth in indigo dye, and boils away the wax.',
      'One cracked wax line can let the dye bleed, and the white flowers cloud into blue smudges.',
      'Now printed imitations flood the cloth stalls, and fewer daughters learn the canting each year.',
      'Then the finished batik hangs in the doorway, and white blossoms open across deep blue cotton.',
      'Tailors and neighbours crowded in, smiling and holding the cloth up to the light.',
      'Batik, she says, is a drawing the dye cannot touch.',
    ],
    dhow: [
      'On a sandy shore in Lamu, Omar shapes teak planks for a dhow.',
      'He bends each plank over a fire, stitches the hull with coir rope, and raises the lateen yard.',
      'One split plank can open the hull along the seam, and the boat drinks water at its mooring.',
      'Now fibreglass fishing boats fill the harbour, and fewer builders stitch with coir each year.',
      'Then the finished dhow glides from the shallows, its white sail swelling over the morning tide.',
      'Sailors and children crowded in, smiling and hauling the rope beside the pier.',
      'A dhow, he says, is the wind given a wooden ribcage.',
    ],
    pandan: [
      'Under a mango tree in Palawan, Rosa splits pandan leaves for a woven mat.',
      'She strips the thorns from each leaf, softens the ribbons over a fire, and plaits the strips corner to corner.',
      'One brittle strip can snap mid-row, and the chequered pattern puckers out of square.',
      'Now plastic mats fill the market stalls, and fewer weavers plait pandan each year.',
      'Then the finished mat spreads across the floor, green and gold in the afternoon light.',
      'Grandmothers and children crowded in, smiling and smoothing the mat flat with their palms.',
      'A pandan mat, she says, is a field you can sleep on.',
    ],
    palmwine: [
      'High in a raffia palm above the village path, Tunde taps the crown for palm wine.',
      'He cuts a shallow notch in the flower stalk, hangs a clay gourd beneath it, and empties the gourd at dawn.',
      'One careless cut can bleed the palm dry, and the sweet sap turns thin and sour.',
      'Now bottled beer fills the roadside kiosks, and fewer tappers climb the palms each year.',
      'Then the morning gourd comes down full, white and foaming in the early light.',
      'Elders and neighbours crowded in, smiling and passing the gourd from hand to hand.',
      'Palm wine, he says, is the tree sharing its morning drink.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing lifting, hanging, gliding or spreading — or the
  // harvested gourd coming down full and foaming, fullness as
  // the demonstration — is the wonder turn, a people-pair
  // crowding in smiling and handling the work is the joy payoff;
  // multi-step making is calm process; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked head with honest singular, never its
  // modifier (steamed soybeans Soybean, pandan leaves Leaf),
  // last worked setup detail (plaits the strips Strip, empties
  // the gourd Gourd, not Thorn/Notch), thing at risk (chequered
  // pattern Pattern, not Mid from mid-row; sweet sap Sap, not
  // Sweet), substitute product, presented finished/full thing,
  // reacting people-pair whole, taps-for purpose product (Wine,
  // not Crown).
  assert.equal(brainHero(brains.miso.lines[0], 'Object'), 'Soybean');
  assert.equal(brainHero(brains.miso.lines[2], 'Object'), 'Tub');
  assert.equal(brainHero(brains.miso.lines[3], 'Object'), 'Tub');
  assert.equal(brainHero(brains.batik.lines[0], 'Object'), 'Cotton');
  assert.equal(brainHero(brains.batik.lines[4], 'Object'), 'Batik');
  assert.equal(brainHero(brains.dhow.lines[0], 'Object'), 'Plank');
  assert.equal(brainHero(brains.dhow.lines[1], 'Object'), 'Hull');
  assert.equal(brainHero(brains.dhow.lines[4], 'Object'), 'Dhow');
  assert.equal(brainHero(brains.pandan.lines[0], 'Object'), 'Leaf');
  assert.equal(brainHero(brains.pandan.lines[1], 'Object'), 'Strip');
  assert.equal(brainHero(brains.pandan.lines[2], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.pandan.lines[4], 'Object'), 'Mat');
  assert.equal(brainHero(brains.palmwine.lines[0], 'Object'), 'Wine');
  assert.equal(brainHero(brains.palmwine.lines[1], 'Object'), 'Gourd');
  assert.equal(brainHero(brains.palmwine.lines[2], 'Object'), 'Sap');
  assert.equal(brainHero(brains.palmwine.lines[4], 'Object'), 'Gourd');
  assert.equal(brainHero(brains.palmwine.lines[5], 'Object'), 'Elders');
  // Hook frames (cedar storehouse, mango tree, raffia palm
  // worked in, never FIRST, THIS/WHERE IT STARTS/THE VILLAGE
  // PATH), setup process saying its own last iconic step
  // (plaiting corner to corner, emptying at dawn — the hour
  // does not block the work), saying closes saying their
  // cannot-touch/given-a-body/sharing image instead of THE
  // LAST WORD/REMEMBER THIS or a truncated SHARING ITS MORNING.
  assert.equal(brainEyebrow(brains.miso.lines[0], 'Object'), 'THE CEDAR STOREHOUSE');
  assert.equal(brainEyebrow(brains.batik.lines[0], 'Object'), 'THE SHADED COURTYARD');
  assert.equal(brainEyebrow(brains.dhow.lines[0], 'Object'), 'THE SANDY SHORE');
  assert.equal(brainEyebrow(brains.pandan.lines[0], 'Object'), 'THE MANGO TREE');
  assert.equal(brainEyebrow(brains.palmwine.lines[0], 'Object'), 'THE RAFFIA PALM');
  assert.equal(brainEyebrow(brains.miso.lines[1], 'Object'), 'SEALING THE TUB');
  assert.equal(brainEyebrow(brains.batik.lines[1], 'Object'), 'DIPPING THE CLOTH');
  assert.equal(brainEyebrow(brains.dhow.lines[1], 'Object'), 'STITCHING THE HULL');
  assert.equal(brainEyebrow(brains.pandan.lines[1], 'Object'), 'PLAITING THE STRIPS');
  assert.equal(brainEyebrow(brains.palmwine.lines[1], 'Object'), 'EMPTYING THE GOURD');
  assert.equal(brainEyebrow(brains.miso.lines[6], 'Object'), 'PATIENCE YOU CAN TASTE');
  assert.equal(brainEyebrow(brains.batik.lines[6], 'Object'), 'THE DYE CANNOT TOUCH');
  assert.equal(brainEyebrow(brains.dhow.lines[6], 'Object'), 'WIND GIVEN A RIBCAGE');
  assert.equal(brainEyebrow(brains.pandan.lines[6], 'Object'), 'A FIELD TO SLEEP ON');
  assert.equal(brainEyebrow(brains.palmwine.lines[6], 'Object'), 'SHARING ITS MORNING DRINK');
  for (const name of ['yuki', 'dewi', 'omar', 'rosa', 'tunde', 'nagano', 'solo', 'lamu', 'palawan'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.miso.topicWords.includes('miso'));
  assert.ok(brains.batik.topicWords.includes('batik'));
  assert.ok(brains.dhow.topicWords.includes('dhow'));
  assert.ok(brains.pandan.topicWords.includes('pandan'));
  assert.ok(brains.pandan.topicWords.includes('leaf'));
  assert.ok(!brains.pandan.topicWords.includes('leave'));
  assert.ok(!brains.pandan.topicWords.includes('corner'));
  assert.ok(brains.palmwine.topicWords.includes('palm'));
  // Beds by story world: miso stirred into soup by cooks and a
  // pandan mat smoothed by grandmothers land warm (the warm
  // pair), blossoms opening across dyed cotton is image-from-
  // surface discovery glass, a sail swelling over the tide is
  // wind wonder-air, a palm sharing its morning drink is
  // tree-giving resilience hope — no lofi, no warm triple.
  assert.equal(bgmPlanFor(stories.miso, stories.miso.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.batik, stories.batik.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.dhow, stories.dhow.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.pandan, stories.pandan.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.palmwine, stories.palmwine.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the craft itself on every scene, single
  // panel — no tofu/sake/factory/food for miso, no village/
  // indigo/rain for batik, no boat/sea/people for dhow, no
  // forest/rush-weaver/people/farm for pandan, no village/
  // pottery/forest for palm wine; a people-pair crowding in
  // smiling inherits the established craft.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.miso, /Miso maker/], [stories.batik, /Batik maker/],
    [stories.dhow, /Dhow builder/], [stories.pandan, /Pandan mat weaver/],
    [stories.palmwine, /Palm-wine tapper/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked thing, never a measure-of
  // container, a substitute modifier or a place adjective
  // (Pocket/Factory/Sandy), nor the maker name acting.
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.miso)[0], 'Soybean');
  assert.equal(headlinesOf(stories.miso)[2], 'Tub');
  assert.equal(headlinesOf(stories.miso)[3], 'Tub');
  assert.equal(headlinesOf(stories.dhow)[0], 'Plank');
  assert.equal(headlinesOf(stories.pandan)[0], 'Leaf');
  assert.equal(headlinesOf(stories.pandan)[2], 'Pattern');
  assert.equal(headlinesOf(stories.palmwine)[0], 'Wine');
  assert.equal(headlinesOf(stories.palmwine)[2], 'Sap');
});

test('blind tempeh/shibori/reed boat/kente/birch syrup: filling reveal, modifier heroes, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    tempeh: [
      'In a bamboo kitchen in Yogyakarta, Sari spreads boiled soybeans across a woven tray for tempeh.',
      'She sprinkles starter spores over the beans, wraps them in banana leaves, and rests the parcels on a warm shelf.',
      'One cold night can stall the white mould, and the cake crumbles sour instead of knitting firm.',
      'Now factory tempeh fills the supermarket freezers, and fewer grandmothers wrap parcels each week.',
      'Then the first parcel opens on the tray, and white threads bind the beans into a firm cake.',
      'Cooks and neighbours crowded in, smiling and slicing the tempeh into golden strips.',
      'Tempeh, she says, is beans taught to hold hands.',
    ],
    shibori: [
      'In a quiet dye house in Arimatsu, Keiko stitches white cotton into tight folds for shibori.',
      'She pulls each thread taut, binds the cloth around a wooden core, and lowers it into the indigo vat.',
      'One loose stitch can let the dye flood the pattern, and the white diamonds blur into grey clouds.',
      'Now printed scarves fill the souvenir stalls, and fewer apprentices stitch the folds each year.',
      'Then the finished cloth shakes open in the doorway, and white diamonds bloom across deep indigo.',
      'Dyers and neighbours crowded in, smiling and holding the cloth up to the window.',
      'Shibori, she says, is a pattern hidden until the untying.',
    ],
    reedboat: [
      'On the reed beds of Lake Titicaca, Miguel cuts armfuls of totora for a reed boat.',
      'He dries the stems in the sun, binds them into long bundles, and lashes the bundles into a crescent hull.',
      'One rotten bundle can soften the hull, and the boat sags low and drinks lake water.',
      'Now fibreglass motorboats crowd the harbour, and fewer builders lash totora each season.',
      'Then the finished boat floats from the shallows, its crescent prow curling over the morning lake.',
      'Fishermen and children crowded in, smiling and pushing the boat out from the reeds.',
      'A reed boat, he says, is a harvest that learned to float.',
    ],
    kente: [
      'At a narrow loom in Bonwire, Kwame throws the shuttle through bright threads for kente cloth.',
      'He weaves narrow strips of gold and green, joins the strips edge to edge, and checks each motif against the pattern.',
      'One slipped thread can break the zigzag motif, and the whole strip puckers along the seam.',
      'Now printed imitations fill the cloth market, and fewer apprentices sit at the looms each year.',
      'Then the finished kente unrolls across the bench, gold zigzags flashing over deep green.',
      'Elders and tailors crowded in, smiling and draping the cloth over their shoulders.',
      'Kente, he says, is a proverb you can wear.',
    ],
    birch: [
      'In a birch grove outside Fairbanks, Anna drills a shallow tap into a white trunk for birch syrup.',
      'She hangs a bucket under the spile, gathers the clear sap each morning, and boils it down in a wide pan.',
      'One warm spell can end the sap run early, and the syrup turns bitter and dark.',
      'Now imported maple syrup lines the grocery shelves, and fewer families tap birch each spring.',
      'Then the first bottle fills from the pan, amber and smoky as a wood fire.',
      'Neighbours and children crowded in, smiling and drizzling the syrup over warm pancakes.',
      'Birch syrup, she says, is spring drawn slowly from the tree.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing opening, shaking open, floating, unrolling — or the
  // first bottle filling, fullness as the demonstration — is
  // the wonder turn, a people-pair crowding in smiling and
  // handling the work is the joy payoff; multi-step making is
  // calm process; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked head with honest singular, never its
  // modifier or measure or tool (boiled soybeans Soybean not
  // Woven, armfuls of totora Totora not Armful/Lake, shuttle
  // through threads Thread, drilled tap for syrup Syrup),
  // last worked setup detail (rests the parcels Parcel,
  // gathers the clear sap Sap), thing at risk (dye floods the
  // pattern Pattern, zigzag motif Motif), substitute product,
  // presented finished/first thing, reacting people-pair whole.
  assert.equal(brainHero(brains.tempeh.lines[0], 'Object'), 'Soybean');
  assert.equal(brainHero(brains.tempeh.lines[1], 'Object'), 'Parcel');
  assert.equal(brainHero(brains.shibori.lines[0], 'Object'), 'Cotton');
  assert.equal(brainHero(brains.shibori.lines[2], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.reedboat.lines[0], 'Object'), 'Totora');
  assert.equal(brainHero(brains.reedboat.lines[2], 'Object'), 'Hull');
  assert.equal(brainHero(brains.kente.lines[0], 'Object'), 'Thread');
  assert.equal(brainHero(brains.kente.lines[2], 'Object'), 'Motif');
  assert.equal(brainHero(brains.birch.lines[0], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.birch.lines[1], 'Object'), 'Sap');
  assert.equal(brainHero(brains.birch.lines[4], 'Object'), 'Bottle');
  assert.equal(brainHero(brains.tempeh.lines[5], 'Object'), 'Cooks');
  // Hook frames (bamboo kitchen, dye house, reed beds, narrow
  // loom, birch grove worked in), setup process saying its own
  // last iconic step (resting parcels, binding cloth — around
  // does not head it — lashing bundles, joining strips,
  // gathering sap — each morning does not head it), saying
  // closes saying their taught/hidden/drawn image instead of
  // THE LAST WORD/WHAT REMAINS.
  assert.equal(brainEyebrow(brains.tempeh.lines[0], 'Object'), 'THE BAMBOO KITCHEN');
  assert.equal(brainEyebrow(brains.shibori.lines[0], 'Object'), 'THE DYE HOUSE');
  assert.equal(brainEyebrow(brains.reedboat.lines[0], 'Object'), 'THE REED BEDS');
  assert.equal(brainEyebrow(brains.kente.lines[0], 'Object'), 'THE NARROW LOOM');
  assert.equal(brainEyebrow(brains.birch.lines[0], 'Object'), 'THE BIRCH GROVE');
  assert.equal(brainEyebrow(brains.tempeh.lines[1], 'Object'), 'RESTING THE PARCELS');
  assert.equal(brainEyebrow(brains.shibori.lines[1], 'Object'), 'BINDING THE CLOTH');
  assert.equal(brainEyebrow(brains.reedboat.lines[1], 'Object'), 'LASHING THE BUNDLES');
  assert.equal(brainEyebrow(brains.kente.lines[1], 'Object'), 'JOINING THE STRIPS');
  assert.equal(brainEyebrow(brains.birch.lines[1], 'Object'), 'GATHERING THE SAP');
  assert.equal(brainEyebrow(brains.tempeh.lines[6], 'Object'), 'TAUGHT TO HOLD HANDS');
  assert.equal(brainEyebrow(brains.shibori.lines[6], 'Object'), 'HIDDEN UNTIL THE UNTYING');
  assert.equal(brainEyebrow(brains.reedboat.lines[6], 'Object'), 'LEARNED TO FLOAT');
  assert.equal(brainEyebrow(brains.kente.lines[6], 'Object'), 'A PROVERB TO WEAR');
  assert.equal(brainEyebrow(brains.birch.lines[6], 'Object'), 'DRAWN FROM THE TREE');
  for (const name of ['sari', 'keiko', 'miguel', 'kwame', 'anna', 'yogyakarta', 'arimatsu', 'titicaca', 'bonwire', 'fairbanks', 'lake'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.tempeh.topicWords.includes('tempeh'));
  assert.ok(brains.shibori.topicWords.includes('shibori'));
  assert.ok(brains.reedboat.topicWords.includes('totora'));
  assert.ok(!brains.reedboat.topicWords.includes('armful'));
  assert.ok(brains.kente.topicWords.includes('kente'));
  assert.ok(brains.birch.topicWords.includes('birch'));
  // Beds by story world: tempeh sliced by cooks and a woven
  // proverb draped over elders' shoulders land warm (the warm
  // pair), diamonds blooming across dyed cotton is image-from-
  // surface discovery glass, a reed boat floating from the
  // shallows is open-water wonder-air, spring drawn slowly
  // from the birch is tree-giving resilience hope — no lofi,
  // no warm triple.
  assert.equal(bgmPlanFor(stories.tempeh, stories.tempeh.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.shibori, stories.shibori.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.reedboat, stories.reedboat.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.kente, stories.kente.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.birch, stories.birch.map(() => 4))!.trackId, 'track-hope-rise');
  // Subject art is the craft itself on every scene, single
  // panel — no tofu/mushrooms/factory for tempeh, no home/
  // indigo/rain/tapa for shibori, no boat/sea/farm for the
  // reed boat, no batik for kente, no maple/forest for birch
  // syrup; a people-pair crowding in smiling inherits the
  // established craft.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.tempeh, /Tempeh maker/], [stories.shibori, /Shibori dyer/],
    [stories.reedboat, /Reed boat builder/], [stories.kente, /Kente weaver/],
    [stories.birch, /Birch syrup tapper/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked thing, never a participle
  // modifier, a purpose product, a place name or a present-
  // tense verb (Woven/Shibori/Lake/Weaves), nor the maker
  // name acting.
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.tempeh)[0], 'Soybean');
  assert.equal(headlinesOf(stories.shibori)[0], 'Cotton');
  assert.equal(headlinesOf(stories.shibori)[2], 'Pattern');
  assert.equal(headlinesOf(stories.reedboat)[0], 'Totora');
  assert.equal(headlinesOf(stories.reedboat)[2], 'Hull');
  assert.equal(headlinesOf(stories.kente)[0], 'Thread');
  assert.equal(headlinesOf(stories.kente)[1], 'Strip');
  assert.equal(headlinesOf(stories.kente)[2], 'Motif');
  assert.equal(headlinesOf(stories.birch)[0], 'Syrup');
  assert.equal(headlinesOf(stories.birch)[1], 'Sap');
});

test('blind natto/ikat/mudcloth/acorn/agave: stretching reveal, modifier heroes, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    natto: [
      'In a steamy workshop in Mito, Yuki spoons steamed soybeans into rice-straw bundles for natto.',
      'She stirs in a little starter culture, folds the straw around the beans, and keeps the bundles warm through the night.',
      'One chilled shelf can stall the ferment, and the beans stay hard and pale instead of turning glossy.',
      'Now plastic packs of factory natto fill the convenience-store shelves, and fewer families ferment their own each winter.',
      'Then the first bundle opens in her hands, and silky threads stretch between the glossy beans.',
      'Grandparents and children crowded in, smiling and lifting the threads over bowls of hot rice.',
      'Natto, she says, is patience pulled into threads.',
    ],
    ikat: [
      'In a shaded courtyard in Flores, Dewi ties the warp threads section by section for ikat.',
      'She counts each bundle, binds the parts that must stay pale, and dips the threads into the dye pots.',
      'One loose binding can let the colour bleed, and the chevrons blur before the cloth is even woven.',
      'Now printed ikat-pattern fabric fills the market stalls, and fewer weavers tie their own warp each year.',
      'Then the finished cloth lifts from the loom, and rust-red chevrons shimmer across the indigo ground.',
      'Weavers and traders crowded in, smiling and running their hands over the patterned cloth.',
      'Ikat, she says, is a picture tied before it is woven.',
    ],
    mudcloth: [
      'In a sunlit courtyard in Bamako, Awa paints cotton cloth with fermented river mud for mudcloth.',
      'She soaks the cloth in leaf dye, paints the old symbols with iron-rich mud, and rinses it in clear water.',
      'One thin layer of mud can wash away pale, and the symbols fade before the cloth ever dries.',
      'Now printed mudcloth patterns fill the tourist shops, and fewer painters ferment river mud each season.',
      'Then the finished cloth dries on the line, black symbols standing sharp on the rust-brown ground.',
      'Elders and dancers crowded in, smiling and holding the cloth up against the light.',
      'Mudcloth, she says, is the river writing on cotton.',
    ],
    acorn: [
      'Under the valley oaks outside Ukiah, Elena shells a basket of acorns for acorn meal.',
      'She pounds the kernels into flour, packs the flour into a sand basin, and pours water through it again and again.',
      'One rushed rinsing can leave the tannins behind, and the meal bites the tongue with bitterness.',
      'Now bagged wheat flour fills the pantry shelves, and fewer families gather acorns each autumn.',
      'Then the first acorn cakes come off the hot stone, golden and nutty at the edges.',
      'Neighbours and children crowded in, smiling and breaking the warm cakes between them.',
      'Acorn meal, she says, is bitterness washed into bread.',
    ],
    agave: [
      'In a dry agave field outside Oaxaca, Mateo cuts the spiked leaves for agave fibre.',
      'He scrapes the pulp from each leaf, washes the pale fibres in a trough, and hangs the hanks to dry in the sun.',
      'One damp hank can mildew in the shade, and the fibres snap short instead of running long and strong.',
      'Now nylon rope fills the hardware stalls, and fewer cutters scrape agave leaves each year.',
      'Then the finished hammock stretches between two posts, its pale cords holding a whole afternoon of rest.',
      'Fishermen and weavers crowded in, smiling and testing the hammock with their own weight.',
      'Agave fibre, he says, is a desert leaf taught to carry weight.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing opening, lifting, drying — or cakes coming off the
  // stone and a hammock stretching, demonstration verbs the
  // consolidated reveal class lacked — is the wonder turn, a
  // people-pair crowding in smiling and handling the work is
  // the joy payoff; multi-step making is calm; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: worked head with honest singular, never its
  // modifier, container or measure (spoons steamed soybeans
  // Soybean, ties warp threads Thread, paints cotton cloth
  // Cloth, shells a basket of acorns Acorn, cuts leaves for
  // fibre Fibre), last worked setup detail (keeps bundles
  // Bundle, paints symbols Symbol, hangs hanks Hank),
  // substitute head however many modifiers precede it (packs
  // of factory natto Natto, printed ikat-pattern fabric
  // Fabric, nylon rope Rope), presented first/finished thing
  // (acorn cakes Cake), reacting people-pair whole.
  assert.equal(brainHero(brains.natto.lines[0], 'Object'), 'Soybean');
  assert.equal(brainHero(brains.natto.lines[1], 'Object'), 'Bundle');
  assert.equal(brainHero(brains.natto.lines[3], 'Object'), 'Natto');
  assert.equal(brainHero(brains.ikat.lines[0], 'Object'), 'Thread');
  assert.equal(brainHero(brains.ikat.lines[3], 'Object'), 'Fabric');
  assert.equal(brainHero(brains.mudcloth.lines[0], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.mudcloth.lines[1], 'Object'), 'Symbol');
  assert.equal(brainHero(brains.acorn.lines[0], 'Object'), 'Acorn');
  assert.equal(brainHero(brains.acorn.lines[4], 'Object'), 'Cake');
  assert.equal(brainHero(brains.agave.lines[0], 'Object'), 'Fibre');
  assert.equal(brainHero(brains.agave.lines[1], 'Object'), 'Hank');
  assert.equal(brainHero(brains.agave.lines[3], 'Object'), 'Rope');
  assert.equal(brainHero(brains.ikat.lines[5], 'Object'), 'Weavers');
  // Hook frames (steamy workshop, shaded/sunlit courtyards,
  // valley oaks, dry agave field), setup process saying its
  // last step (keeping bundles warm — warm is the result, not
  // the head — painting symbols, hanging hanks), saying closes
  // saying their pulled/tied/writing/washed/taught image
  // instead of THE LAST WORD/WHAT REMAINS.
  assert.equal(brainEyebrow(brains.natto.lines[0], 'Object'), 'THE STEAMY WORKSHOP');
  assert.equal(brainEyebrow(brains.ikat.lines[0], 'Object'), 'THE SHADED COURTYARD');
  assert.equal(brainEyebrow(brains.mudcloth.lines[0], 'Object'), 'THE SUNLIT COURTYARD');
  assert.equal(brainEyebrow(brains.acorn.lines[0], 'Object'), 'THE VALLEY OAKS');
  assert.equal(brainEyebrow(brains.agave.lines[0], 'Object'), 'THE DRY AGAVE FIELD');
  assert.equal(brainEyebrow(brains.natto.lines[1], 'Object'), 'KEEPING THE BUNDLES');
  assert.equal(brainEyebrow(brains.ikat.lines[1], 'Object'), 'DIPPING THE THREADS');
  assert.equal(brainEyebrow(brains.mudcloth.lines[1], 'Object'), 'PAINTING THE SYMBOLS');
  assert.equal(brainEyebrow(brains.acorn.lines[1], 'Object'), 'POURING THE WATER');
  assert.equal(brainEyebrow(brains.agave.lines[1], 'Object'), 'HANGING THE HANKS');
  assert.equal(brainEyebrow(brains.natto.lines[6], 'Object'), 'PULLED INTO THREADS');
  assert.equal(brainEyebrow(brains.ikat.lines[6], 'Object'), 'A PICTURE TIED');
  assert.equal(brainEyebrow(brains.mudcloth.lines[6], 'Object'), 'RIVER WRITING ON COTTON');
  assert.equal(brainEyebrow(brains.acorn.lines[6], 'Object'), 'WASHED INTO BREAD');
  assert.equal(brainEyebrow(brains.agave.lines[6], 'Object'), 'TAUGHT TO CARRY WEIGHT');
  for (const name of ['yuki', 'dewi', 'awa', 'elena', 'mateo', 'mito', 'flores', 'bamako', 'ukiah', 'oaxaca', 'section', 'basket', 'bitterness'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.natto.topicWords.includes('natto'));
  assert.ok(brains.ikat.topicWords.includes('ikat'));
  assert.ok(brains.mudcloth.topicWords.includes('mudcloth'));
  assert.ok(brains.acorn.topicWords.includes('acorn'));
  assert.ok(brains.agave.topicWords.includes('agave'));
  // Beds by story world: natto threads lifted over rice by
  // grandparents and mudcloth held to the light by elders land
  // warm (the warm pair), chevrons shimmering across dyed
  // ground is image-from-surface discovery glass, a bitter
  // wild tree food washed into bread is resilience hope, a
  // desert-leaf hammock holding an afternoon of rest is
  // open-air wonder — no lofi, no warm triple.
  assert.equal(bgmPlanFor(stories.natto, stories.natto.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.ikat, stories.ikat.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.mudcloth, stories.mudcloth.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.acorn, stories.acorn.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.agave, stories.agave.map(() => 4))!.trackId, 'track-wonder-air');
  // Subject art is the craft itself on every scene, single
  // panel — no tofu/factory/pottery for natto, no tapestry/
  // market/tapa for ikat, no village/rain/forest for
  // mudcloth, no food/mountain/farm for acorn, no forest/
  // flax/sea for agave; a people-pair crowding in smiling
  // inherits the established craft.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.natto, /Natto maker/], [stories.ikat, /Ikat weaver/],
    [stories.mudcloth, /Mudcloth maker/], [stories.acorn, /Acorn leacher/],
    [stories.agave, /Agave fibre maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked thing, never a modifier,
  // container, measure or singularised reacting pair
  // (Soybeans/Warp/Cotton/Basket/Leaf/Factory/Weaver).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.natto)[0], 'Soybean');
  assert.equal(headlinesOf(stories.natto)[3], 'Natto');
  assert.equal(headlinesOf(stories.ikat)[0], 'Thread');
  assert.equal(headlinesOf(stories.ikat)[3], 'Fabric');
  assert.equal(headlinesOf(stories.ikat)[5], 'Weavers');
  assert.equal(headlinesOf(stories.mudcloth)[0], 'Cloth');
  assert.equal(headlinesOf(stories.acorn)[0], 'Acorn');
  assert.equal(headlinesOf(stories.acorn)[4], 'Cake');
  assert.equal(headlinesOf(stories.agave)[0], 'Fibre');
  assert.equal(headlinesOf(stories.agave)[3], 'Rope');
});

test('blind gochujang/songket/raffia/mesquite/yucca: container heroes, woven/persuaded sayings, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    gochujang: [
      'On a sunlit terrace in Sunchang, Minji stirs a crock of scarlet chili paste for gochujang.',
      'She pounds glutinous rice into porridge, folds in chili powder and fermented soybean, and seals the crock under a cloth lid.',
      'One rainy week can sour the ferment, and mould blooms grey across the surface instead of a deep red shine.',
      'Now squeeze bottles of factory gochujang fill the supermarket shelves, and fewer grandmothers tend their own crocks each spring.',
      'Then the first spoonful lifts from the crock, glossy and dark red, clinging slow to the wood.',
      'Grandmothers and grandchildren crowded in, smiling and tasting the paste on warm rice cakes.',
      'Gochujang, she says, is summer heat taught to wait.',
    ],
    songket: [
      'In a shaded weaving house in Terengganu, Aina threads gold yarn through the warp for songket.',
      'She counts the pattern threads, lifts each row with a bamboo lidi, and beats the weft home with the reed.',
      'One snapped gold thread can leave a gap in the motif, and the flowers break apart mid-row.',
      'Now machine-woven songket fills the wedding shops, and fewer weavers thread gold by hand each year.',
      'Then the finished cloth slides from the loom, and gold flowers catch the light across the silk.',
      'Brides and aunties crowded in, smiling and draping the cloth over their shoulders.',
      'Songket, she says, is sunlight woven into silk.',
    ],
    raffia: [
      'In a palm-shaded yard outside Toamasina, Voary splits the dried raffia leaflets for weaving.',
      'She soaks the strips until they soften, dyes a bundle with bark, and plaits the pale strands over and under.',
      'One brittle strip can snap mid-row, and the pattern puckers where the weave pulls tight.',
      'Now plastic mats fill the market stalls, and fewer weavers plait raffia each season.',
      'Then the finished mat unrolls across the floor, its red diamonds marching edge to edge.',
      'Neighbours and traders crowded in, smiling and running their palms over the smooth weave.',
      'Raffia, she says, is a palm leaf persuaded to lie flat.',
    ],
    mesquite: [
      'Under the mesquite trees outside Tucson, Rosa gathers the ripe pods for mesquite flour.',
      'She dries the pods in the sun, pounds them in a stone mortar, and sifts the sweet flour through a cloth.',
      'One damp sack can mould the stored pods, and the flour turns sour instead of sweet.',
      'Now bagged wheat flour fills the grocery shelves, and fewer families gather mesquite pods each summer.',
      'Then the first mesquite pancakes rise on the griddle, brown and sweet as caramel.',
      'Grandparents and neighbours crowded in, smiling and breaking the warm pancakes between them.',
      'Mesquite flour, she says, is desert shade you can taste.',
    ],
    yucca: [
      'On a dry hillside outside Taos, Joseph cuts the stiff yucca leaves for cordage.',
      'He scrapes the green skin from each leaf, combs the pale fibres straight, and twists two strands against his thigh.',
      'One over-scraped strand can fray thin, and the cord parts under the first heavy load.',
      'Now nylon cord fills the hardware shelves, and fewer makers twist yucca by hand each year.',
      'Then the finished cord stretches between his hands, pale and tight as a bowstring.',
      'Hunters and basketmakers crowded in, smiling and hauling on the cord with their full weight.',
      'Yucca cordage, he says, is a desert plant taught to hold.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing lifting, sliding, unrolling, rising or stretching is
  // the wonder turn, a people-pair crowding in smiling and
  // handling the work is the joy payoff; multi-step making is
  // calm; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: contents over container (stirs a crock of
  // paste Paste), head over material modifier (threads gold
  // yarn Yarn), last worked setup detail however it is counted
  // or directed (beats the weft home Weft, plaits pale strands
  // Strand, sifts sweet flour Flour, twists two strands
  // Strand), substitute head (factory gochujang Gochujang,
  // plastic mats Mat, nylon cord Cord), presented first/
  // finished thing (spoonful, cloth, mat, pancakes, cord),
  // reacting people-pair whole.
  assert.equal(brainHero(brains.gochujang.lines[0], 'Object'), 'Paste');
  assert.equal(brainHero(brains.gochujang.lines[1], 'Object'), 'Crock');
  assert.equal(brainHero(brains.gochujang.lines[3], 'Object'), 'Gochujang');
  assert.equal(brainHero(brains.songket.lines[0], 'Object'), 'Yarn');
  assert.equal(brainHero(brains.songket.lines[1], 'Object'), 'Weft');
  assert.equal(brainHero(brains.songket.lines[3], 'Object'), 'Songket');
  assert.equal(brainHero(brains.raffia.lines[0], 'Object'), 'Leaflet');
  assert.equal(brainHero(brains.raffia.lines[1], 'Object'), 'Strand');
  assert.equal(brainHero(brains.raffia.lines[3], 'Object'), 'Mat');
  assert.equal(brainHero(brains.mesquite.lines[0], 'Object'), 'Pod');
  assert.equal(brainHero(brains.mesquite.lines[1], 'Object'), 'Flour');
  assert.equal(brainHero(brains.mesquite.lines[4], 'Object'), 'Pancake');
  assert.equal(brainHero(brains.yucca.lines[0], 'Object'), 'Leaf');
  assert.equal(brainHero(brains.yucca.lines[1], 'Object'), 'Strand');
  assert.equal(brainHero(brains.yucca.lines[3], 'Object'), 'Cord');
  assert.equal(brainHero(brains.songket.lines[5], 'Object'), 'Brides');
  // Hook frames (sunlit terrace, shaded weaving house,
  // palm-shaded yard, mesquite trees, hillside), setup process
  // saying its last step (sealing the crock, beating the weft
  // — home is direction, not the object — plaiting strands,
  // sifting flour, twisting strands), saying closes saying
  // their taught/woven/persuaded/taste image instead of THE
  // OPENING/WHAT REMAINS/THE LAST WORD.
  assert.equal(brainEyebrow(brains.gochujang.lines[0], 'Object'), 'THE SUNLIT TERRACE');
  assert.equal(brainEyebrow(brains.songket.lines[0], 'Object'), 'THE SHADED WEAVING HOUSE');
  assert.equal(brainEyebrow(brains.raffia.lines[0], 'Object'), 'THE PALM-SHADED YARD');
  assert.equal(brainEyebrow(brains.mesquite.lines[0], 'Object'), 'THE MESQUITE TREES');
  assert.equal(brainEyebrow(brains.yucca.lines[0], 'Object'), 'THE HILLSIDE');
  assert.equal(brainEyebrow(brains.gochujang.lines[1], 'Object'), 'SEALING THE CROCK');
  assert.equal(brainEyebrow(brains.songket.lines[1], 'Object'), 'BEATING THE WEFT');
  assert.equal(brainEyebrow(brains.raffia.lines[1], 'Object'), 'PLAITING THE STRANDS');
  assert.equal(brainEyebrow(brains.mesquite.lines[1], 'Object'), 'SIFTING THE FLOUR');
  assert.equal(brainEyebrow(brains.yucca.lines[1], 'Object'), 'TWISTING THE STRANDS');
  assert.equal(brainEyebrow(brains.gochujang.lines[6], 'Object'), 'TAUGHT TO WAIT');
  assert.equal(brainEyebrow(brains.songket.lines[6], 'Object'), 'WOVEN INTO SILK');
  assert.equal(brainEyebrow(brains.raffia.lines[6], 'Object'), 'PERSUADED TO LIE FLAT');
  assert.equal(brainEyebrow(brains.mesquite.lines[6], 'Object'), 'DESERT SHADE YOU CAN TASTE');
  assert.equal(brainEyebrow(brains.yucca.lines[6], 'Object'), 'TAUGHT TO HOLD');
  for (const name of ['minji', 'aina', 'voary', 'rosa', 'joseph', 'sunchang', 'terengganu', 'toamasina', 'tucson', 'taos'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.gochujang.topicWords.includes('gochujang'));
  assert.ok(brains.songket.topicWords.includes('songket'));
  assert.ok(brains.raffia.topicWords.includes('raffia'));
  assert.ok(brains.mesquite.topicWords.includes('mesquite'));
  assert.ok(brains.yucca.topicWords.includes('yucca'));
  // Beds by story world: fermented paste tasted by grandmothers
  // and a palm mat handled by neighbours land warm (the warm
  // pair), gold flowers catching light on silk is image-from-
  // surface discovery glass, wild desert pods milled sweet is
  // resilience hope like acorn, a desert-plant cord taught to
  // hold is open-air wonder like the agave hammock — no lofi,
  // no glass triple.
  assert.equal(bgmPlanFor(stories.gochujang, stories.gochujang.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.songket, stories.songket.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.raffia, stories.raffia.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.mesquite, stories.mesquite.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.yucca, stories.yucca.map(() => 4))!.trackId, 'track-wonder-air');
  // Subject art is the craft itself on every scene, single
  // panel — no kimchi/tofu for gochujang, no home/wedding/
  // tapa/kente/silk-weaver for songket, no pandan/rush/flax/
  // forest for raffia, no forest/vanilla/farm/chart for
  // mesquite, no forest for yucca; a people-pair crowding in
  // smiling inherits the established craft even when shared
  // draping/weave vocabulary names a neighbouring weaver.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.gochujang, /Gochujang maker/], [stories.songket, /Songket weaver/],
    [stories.raffia, /Raffia weaver/], [stories.mesquite, /Mesquite flour maker/],
    [stories.yucca, /Yucca cordage maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked thing, never a container,
  // material modifier, weather modifier, process verb or first
  // step's plural material (Crock/Gold/Rainy/Damp/Counts/
  // Soaks/Pods/Home).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.gochujang)[0], 'Paste');
  assert.equal(headlinesOf(stories.gochujang)[2], 'Ferment');
  assert.equal(headlinesOf(stories.gochujang)[3], 'Gochujang');
  assert.equal(headlinesOf(stories.songket)[0], 'Yarn');
  assert.equal(headlinesOf(stories.songket)[1], 'Weft');
  assert.equal(headlinesOf(stories.songket)[5], 'Brides');
  assert.equal(headlinesOf(stories.raffia)[1], 'Strand');
  assert.equal(headlinesOf(stories.mesquite)[1], 'Flour');
  assert.equal(headlinesOf(stories.mesquite)[2], 'Flour');
  assert.equal(headlinesOf(stories.mesquite)[4], 'Pancake');
  assert.equal(headlinesOf(stories.yucca)[1], 'Strand');
  assert.equal(headlinesOf(stories.yucca)[3], 'Cord');
});

test('blind doenjang/kuba/hickory/dogbane/kombucha: container contents, modifier heroes, own art, world beds', () => {
  const stories: Record<string, string[]> = {
    doenjang: [
      'On a tiled terrace outside Jeonju, Sunhee turns the straw-bound meju blocks for doenjang.',
      'She soaks the blocks in salt brine, skims the foam each morning, and weights the jars with smooth river stones.',
      'One cracked jar can turn the brine cloudy, and the paste sours instead of deepening to a dark savour.',
      'Now plastic tubs of factory doenjang fill the supermarket shelves, and fewer grandmothers hang meju from their eaves each winter.',
      'Then the first ladle of paste lifts from the jar, mahogany-brown and glossy, smelling of roasted beans and earth.',
      'Cooks and grandchildren crowded in, smiling and stirring the paste into bubbling stews.',
      'Doenjang, she says, is a winter of beans taught to deepen.',
    ],
    kuba: [
      'In a shaded courtyard outside Mweka, Mbuyi beats the raffia palm fibres flat for kuba cloth.',
      'She weaves the plain ground cloth, cuts the dark pile into triangles, and stitches the raised pattern along chalked lines.',
      'One loose stitch can unravel the border, and the diamonds drift crooked across the cloth.',
      'Now printed cotton imitations fill the market stalls, and fewer weavers stitch kuba cloth by hand each year.',
      'Then the finished cloth opens across her knees, its black diamonds stepping boldly over the tan ground.',
      'Dancers and elders crowded in, smiling and shaking the cloth so the pile catches the light.',
      'Kuba cloth, she says, is geometry you can wear.',
    ],
    hickory: [
      'Under the shagbark hickories outside Asheville, June gathers the fallen nuts for hickory nut oil.',
      'She cracks the shells on a flat stone, boils the crushed kernels in a kettle, and skims the golden oil from the surface.',
      'One rancid batch can spoil the kettle, and the oil turns bitter instead of sweet and nutty.',
      'Now bottled vegetable oil fills the grocery shelves, and fewer families crack hickory nuts each autumn.',
      'Then the first spoonful of oil shines in the ladle, clear and gold as late sunlight.',
      'Bakers and neighbours crowded in, smiling and drizzling the oil over warm corn cakes.',
      'Hickory nut oil, she says, is autumn stored in a bottle.',
    ],
    dogbane: [
      'Beside a slow creek outside Tulsa, Eli strips the dried dogbane stalks for cordage.',
      'He splits each stalk, peels the silky fibres free, and reverse-wraps two strands into a tight cord.',
      'One short fibre can slip from the twist, and the cord loosens where the knot pulls tight.',
      'Now braided nylon line fills the hardware shelves, and fewer makers strip dogbane each winter.',
      'Then the finished cord uncoils across the stones, smooth and pale as braided hair.',
      'Fishers and basketmakers crowded in, smiling and knotting the cord around their bundles.',
      'Dogbane cordage, he says, is a creek bank taught to hold fast.',
    ],
    kombucha: [
      'In a sunlit kitchen in Portland, Maya lifts the pale SCOBY from a jar of kombucha.',
      'She brews sweet black tea, cools it in a wide crock, and slides the mother culture across the surface.',
      'One fruit fly can spoil the whole brew, and the tea turns to sharp vinegar instead of gentle fizz.',
      'Now canned kombucha fills the café fridges, and fewer home brewers keep a mother culture each month.',
      'Then the first glass pours from the tap, amber and sparkling, with fine bubbles racing upward.',
      'Friends and neighbours crowded in, smiling and raising their glasses to the light.',
      'Kombucha, she says, is tea that learned to sparkle.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad (canned/bottled filling shelves, fewer makers
  // each month), a Then-clause presenting the first/finished
  // thing lifting, opening, shining, uncoiling or pouring is the
  // wonder turn, a people-pair crowding in smiling and handling
  // the work is the joy payoff; multi-step making is calm;
  // sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: head over stacked/participle/material
  // modifiers (straw-bound meju blocks Block, raffia palm
  // fibres Fibre, raised pattern Pattern, crushed kernels then
  // golden oil Oil, vegetable oil Oil, nylon line Line, mother
  // culture Culture), contents over container/measure (ladle of
  // paste Paste, spoonful of oil Oil, spoil the kettle but the
  // oil turns Oil), last worked setup detail (weights jars Jar,
  // reverse-wraps strands Strand), substitute head, presented
  // first/finished thing, reacting people-pair whole, three-word
  // saying subject head (hickory nut oil Oil).
  assert.equal(brainHero(brains.doenjang.lines[0], 'Object'), 'Block');
  assert.equal(brainHero(brains.doenjang.lines[1], 'Object'), 'Jar');
  assert.equal(brainHero(brains.doenjang.lines[4], 'Object'), 'Paste');
  assert.equal(brainHero(brains.kuba.lines[0], 'Object'), 'Fibre');
  assert.equal(brainHero(brains.kuba.lines[1], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.kuba.lines[3], 'Object'), 'Imitation');
  assert.equal(brainHero(brains.hickory.lines[0], 'Object'), 'Nut');
  assert.equal(brainHero(brains.hickory.lines[1], 'Object'), 'Oil');
  assert.equal(brainHero(brains.hickory.lines[2], 'Object'), 'Oil');
  assert.equal(brainHero(brains.hickory.lines[3], 'Object'), 'Oil');
  assert.equal(brainHero(brains.hickory.lines[6], 'Object'), 'Oil');
  assert.equal(brainHero(brains.dogbane.lines[1], 'Object'), 'Strand');
  assert.equal(brainHero(brains.dogbane.lines[3], 'Object'), 'Line');
  assert.equal(brainHero(brains.kombucha.lines[1], 'Object'), 'Culture');
  assert.equal(brainHero(brains.kombucha.lines[3], 'Object'), 'Kombucha');
  assert.equal(brainHero(brains.kuba.lines[5], 'Object'), 'Dancers');
  // Hook frames (tiled terrace, shaded courtyard, shagbark
  // hickories, creek, sunlit kitchen), setup process saying its
  // last step with honest gerunds (weighting jars, stitching
  // pattern, skimming oil, wrapping strands not WRAPING, sliding
  // culture), saying closes saying their taught/geometry/stored/
  // sparkle image instead of WHAT REMAINS.
  assert.equal(brainEyebrow(brains.doenjang.lines[0], 'Object'), 'THE TILED TERRACE');
  assert.equal(brainEyebrow(brains.kuba.lines[0], 'Object'), 'THE SHADED COURTYARD');
  assert.equal(brainEyebrow(brains.hickory.lines[0], 'Object'), 'THE SHAGBARK HICKORIES');
  assert.equal(brainEyebrow(brains.dogbane.lines[0], 'Object'), 'THE CREEK');
  assert.equal(brainEyebrow(brains.kombucha.lines[0], 'Object'), 'THE SUNLIT KITCHEN');
  assert.equal(brainEyebrow(brains.doenjang.lines[1], 'Object'), 'WEIGHTING THE JARS');
  assert.equal(brainEyebrow(brains.kuba.lines[1], 'Object'), 'STITCHING THE PATTERN');
  assert.equal(brainEyebrow(brains.hickory.lines[1], 'Object'), 'SKIMMING THE OIL');
  assert.equal(brainEyebrow(brains.dogbane.lines[1], 'Object'), 'WRAPPING THE STRANDS');
  assert.equal(brainEyebrow(brains.kombucha.lines[1], 'Object'), 'SLIDING THE CULTURE');
  assert.equal(brainEyebrow(brains.doenjang.lines[6], 'Object'), 'TAUGHT TO DEEPEN');
  assert.equal(brainEyebrow(brains.kuba.lines[6], 'Object'), 'GEOMETRY TO WEAR');
  assert.equal(brainEyebrow(brains.hickory.lines[6], 'Object'), 'STORED IN A BOTTLE');
  assert.equal(brainEyebrow(brains.dogbane.lines[6], 'Object'), 'TAUGHT TO HOLD FAST');
  assert.equal(brainEyebrow(brains.kombucha.lines[6], 'Object'), 'LEARNED TO SPARKLE');
  for (const name of ['sunhee', 'mbuyi', 'june', 'eli', 'maya', 'jeonju', 'mweka', 'asheville', 'tulsa', 'portland', 'sunlit', 'crack'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.doenjang.topicWords.includes('doenjang'));
  assert.ok(brains.kuba.topicWords.includes('kuba'));
  assert.ok(brains.hickory.topicWords.includes('hickory'));
  assert.ok(brains.dogbane.topicWords.includes('dogbane'));
  assert.ok(brains.kombucha.topicWords.includes('kombucha'));
  // Beds by story world: fermented paste stirred into stews by
  // cooks lands warm; black diamonds stepping over tan ground
  // and a living brew sparkling in the glass are discovery
  // glass (the glass pair); wild hickory nuts skimmed to golden
  // oil is resilience hope like acorn/mesquite; a creek-bank
  // cord uncoiling, taught to hold fast, is open-air wonder
  // like the desert cord — no lofi, no warm quadruple.
  assert.equal(bgmPlanFor(stories.doenjang, stories.doenjang.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.kuba, stories.kuba.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.hickory, stories.hickory.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.dogbane, stories.dogbane.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.kombucha, stories.kombucha.map(() => 4))!.trackId, 'track-ambient-glass');
  // Subject art is the craft itself on every scene, single
  // panel — no tofu/food for doenjang, no palm-wine/shibori/
  // tapa for kuba, no pressure/olive/village for hickory, no
  // sea/money for dogbane (fishers, creek bank), no food/
  // vinegar/home/mead for kombucha.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.doenjang, /Doenjang maker/], [stories.kuba, /Kuba cloth weaver/],
    [stories.hickory, /Hickory nut oil maker/], [stories.dogbane, /Dogbane cordage maker/],
    [stories.kombucha, /Kombucha brewer/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked head, never a modifier,
  // container, measure or fewer-people noun (Straw/Raffia/
  // Shagbark/Shell/Kettle/Vegetable/Nylon/Brewer).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.doenjang)[0], 'Block');
  assert.equal(headlinesOf(stories.doenjang)[4], 'Paste');
  assert.equal(headlinesOf(stories.kuba)[0], 'Fibre');
  assert.equal(headlinesOf(stories.kuba)[1], 'Pattern');
  assert.equal(headlinesOf(stories.hickory)[0], 'Nut');
  assert.equal(headlinesOf(stories.hickory)[1], 'Oil');
  assert.equal(headlinesOf(stories.hickory)[2], 'Oil');
  assert.equal(headlinesOf(stories.dogbane)[1], 'Strand');
  assert.equal(headlinesOf(stories.dogbane)[3], 'Line');
  assert.equal(headlinesOf(stories.kombucha)[1], 'Culture');
  assert.equal(headlinesOf(stories.kombucha)[3], 'Kombucha');
});

test('blind amazake/applique/pinon/milkweed/sorghum: lying-flat concept, measure contents, onto setup, world beds', () => {
  const stories: Record<string, string[]> = {
    amazake: [
      'In a steam-warm kitchen outside Kanazawa, Yuki stirs the warm rice porridge for amazake.',
      'She folds crumbled koji into the porridge, holds the pot at a gentle warmth overnight, and strains the milky drink through muslin at dawn.',
      'One overheated pot can kill the koji, and the drink turns sour instead of sweet as chestnuts.',
      'Now bottled amazake fills the convenience shelves, and fewer grandmothers tend a pot of koji each winter.',
      'Then the first cup steams in her hands, pearl-white and thick, smelling of warm rice and honey.',
      'Children and neighbours crowded in, smiling and sipping the amazake under the plum blossom.',
      'Amazake, she says, is rice that learned to be sweet.',
    ],
    applique: [
      'In a bright sewing room outside Jaipur, Meera pins the scarlet cotton shapes for applique.',
      'She cuts the petals from dyed cloth, turns each raw edge under with her thumbnail, and stitches the shapes onto the pale ground.',
      'One frayed edge can lift from the ground, and the pattern puckers instead of lying flat.',
      'Now printed bedspreads fill the bazaar stalls, and fewer stitchers cut applique by hand each year.',
      'Then the finished hanging opens across the wall, its red flowers blooming over the white ground.',
      'Daughters and neighbours crowded in, smiling and tracing the stitched petals with their fingertips.',
      'Applique, she says, is a garden sewn one petal at a time.',
    ],
    pinon: [
      'Under the pinyon pines outside Taos, Rosa spreads the canvas sheet for the pinon harvest.',
      'She knocks the ripe cones from the branches, shakes the loose nuts onto the sheet, and winnows the shells in the desert breeze.',
      'One late frost can empty the cones, and the harvest thins instead of filling her sacks.',
      'Now bagged pine nuts fill the grocery shelves, and fewer families gather pinon each autumn.',
      'Then the first handful of nuts gleams in her palm, brown and plump as polished beads.',
      'Cousins and neighbours crowded in, smiling and roasting the pinon over the juniper fire.',
      'Pinon, she says, is the desert saving sweetness for winter.',
    ],
    milkweed: [
      'Along a ditch bank outside Des Moines, Clara gathers the split milkweed pods for floss.',
      'She pulls the silky floss from each pod, teases the brown seeds free, and packs the down into cotton sacks.',
      'One damp morning can mat the floss, and the down clumps instead of floating light.',
      'Now synthetic filling fills the jacket racks, and fewer gatherers pick milkweed each autumn.',
      'Then the first sack of floss lifts in her arms, cloud-soft and shining in the low sun.',
      'Quilters and grandchildren crowded in, smiling and stuffing the floss into winter pillows.',
      'Milkweed floss, she says, is summer down taught to keep you warm.',
    ],
    sorghum: [
      'Beside the cane press outside Baton Rouge, Walter feeds the sorghum stalks into the rollers.',
      'He crushes the stalks for green juice, skims the foam from the boiling pan, and stirs the syrup as it thickens to amber.',
      'One scorched pan can darken the syrup, and the sweetness turns bitter instead of mellow.',
      'Now bottled corn syrup fills the grocery shelves, and fewer farmers press sorghum each autumn.',
      'Then the first ribbon of syrup pours from the ladle, dark gold and slow as honey.',
      'Bakers and neighbours crowded in, smiling and drizzling the syrup over hot biscuits.',
      'Sorghum syrup, he says, is summer cane taught to pour slow.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing steaming, opening, gleaming, lifting or pouring is the
  // wonder turn, a people-pair crowding in smiling and handling
  // the work is the joy payoff; multi-step making is calm;
  // sayings calm. A pattern puckering instead of lying flat is
  // cloth at risk, not Truth the theme.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: head over material/colour/craft modifiers
  // (rice porridge Porridge, scarlet cotton shapes Shape,
  // sorghum stalks Stalk), last worked setup detail (strains
  // drink Drink, stitches shapes Shape, winnows shells Shell,
  // stirs syrup Syrup), contents over measure (handful of nuts
  // Nut, sack of floss Floss, ribbon of syrup Syrup), worked
  // thing over its turning quality (darken the syrup, sweetness
  // turns Syrup), substitute head, presented first/finished
  // thing, reacting people-pair whole.
  assert.equal(brainHero(brains.amazake.lines[0], 'Object'), 'Porridge');
  assert.equal(brainHero(brains.amazake.lines[1], 'Object'), 'Drink');
  assert.equal(brainHero(brains.applique.lines[0], 'Object'), 'Shape');
  assert.equal(brainHero(brains.applique.lines[1], 'Object'), 'Shape');
  assert.equal(brainHero(brains.applique.lines[2], 'Object'), 'Pattern');
  assert.equal(brainHero(brains.applique.lines[3], 'Object'), 'Bedspread');
  assert.equal(brainHero(brains.pinon.lines[1], 'Object'), 'Shell');
  assert.equal(brainHero(brains.pinon.lines[3], 'Object'), 'Nut');
  assert.equal(brainHero(brains.pinon.lines[4], 'Object'), 'Nut');
  assert.equal(brainHero(brains.milkweed.lines[0], 'Object'), 'Pod');
  assert.equal(brainHero(brains.milkweed.lines[3], 'Object'), 'Filling');
  assert.equal(brainHero(brains.milkweed.lines[4], 'Object'), 'Floss');
  assert.equal(brainHero(brains.sorghum.lines[0], 'Object'), 'Stalk');
  assert.equal(brainHero(brains.sorghum.lines[1], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.sorghum.lines[2], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.sorghum.lines[4], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.amazake.lines[5], 'Object'), 'Children');
  // Hook frames (steam-warm kitchen, bright sewing room, pinyon
  // pines, ditch bank, cane press), setup process saying its
  // last step (straining drink, stitching shapes not STITCHING
  // THE ONTO, winnowing shells, packing down, stirring syrup),
  // saying closes saying their learned/sewn/saving/taught image
  // instead of THE LAST WORD or a bare BE SWEET.
  assert.equal(brainEyebrow(brains.amazake.lines[0], 'Object'), 'THE STEAM-WARM KITCHEN');
  assert.equal(brainEyebrow(brains.applique.lines[0], 'Object'), 'THE BRIGHT SEWING ROOM');
  assert.equal(brainEyebrow(brains.pinon.lines[0], 'Object'), 'THE PINYON PINES');
  assert.equal(brainEyebrow(brains.milkweed.lines[0], 'Object'), 'THE DITCH BANK');
  assert.equal(brainEyebrow(brains.sorghum.lines[0], 'Object'), 'THE CANE PRESS');
  assert.equal(brainEyebrow(brains.amazake.lines[1], 'Object'), 'STRAINING THE DRINK');
  assert.equal(brainEyebrow(brains.applique.lines[1], 'Object'), 'STITCHING THE SHAPES');
  assert.equal(brainEyebrow(brains.pinon.lines[1], 'Object'), 'WINNOWING THE SHELLS');
  assert.equal(brainEyebrow(brains.milkweed.lines[1], 'Object'), 'PACKING THE DOWN');
  assert.equal(brainEyebrow(brains.sorghum.lines[1], 'Object'), 'STIRRING THE SYRUP');
  assert.equal(brainEyebrow(brains.amazake.lines[6], 'Object'), 'LEARNED TO BE SWEET');
  assert.equal(brainEyebrow(brains.applique.lines[6], 'Object'), 'ONE PETAL AT A TIME');
  assert.equal(brainEyebrow(brains.pinon.lines[6], 'Object'), 'SAVING SWEETNESS FOR WINTER');
  assert.equal(brainEyebrow(brains.milkweed.lines[6], 'Object'), 'TAUGHT TO KEEP YOU');
  assert.equal(brainEyebrow(brains.sorghum.lines[6], 'Object'), 'TAUGHT TO POUR SLOW');
  for (const name of ['yuki', 'meera', 'rosa', 'clara', 'walter', 'kanazawa', 'jaipur', 'taos', 'moines', 'rouge', 'scarlet', 'ditch', 'bank', 'steam'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.amazake.topicWords.includes('amazake'));
  assert.ok(brains.applique.topicWords.includes('applique'));
  assert.ok(brains.pinon.topicWords.includes('pinon'));
  assert.ok(brains.milkweed.topicWords.includes('milkweed'));
  assert.ok(brains.sorghum.topicWords.includes('sorghum'));
  // Beds by story world: a steaming cup sipped by children and
  // syrup drizzled over biscuits by bakers land warm; red
  // flowers blooming over white ground, a garden sewn petal by
  // petal, is image-from-surface discovery glass like kuba;
  // pinon gathered cone by cone, the desert saving sweetness
  // for winter, is wild-tree-food resilience hope like hickory;
  // cloud-soft floss shining in low sun is discovery glass —
  // no warm quadruple.
  assert.equal(bgmPlanFor(stories.amazake, stories.amazake.map(() => 4))!.trackId, 'track-warm-studio');
  assert.equal(bgmPlanFor(stories.applique, stories.applique.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.pinon, stories.pinon.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.milkweed, stories.milkweed.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.sorghum, stories.sorghum.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no food/sake/bee/village for amazake, no pressure/
  // market/farm/time for applique, no farm/glacier/money for
  // pinon, no money/vanilla/rain/winter for milkweed, no
  // pressure/bee/birch syrup for sorghum.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.amazake, /Amazake maker/], [stories.applique, /Applique maker/],
    [stories.pinon, /Pinon pine nut harvester/], [stories.milkweed, /Milkweed floss harvester/],
    [stories.sorghum, /Sorghum syrup maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked head, never a modifier,
  // measure, quality or fewer-people noun (Rice/Scarlet/Ripe/
  // Palm/Sack/Ribbon/Sweetness/Gatherer).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.amazake)[0], 'Porridge');
  assert.equal(headlinesOf(stories.amazake)[1], 'Drink');
  assert.equal(headlinesOf(stories.applique)[0], 'Shape');
  assert.equal(headlinesOf(stories.applique)[2], 'Pattern');
  assert.equal(headlinesOf(stories.pinon)[1], 'Shell');
  assert.equal(headlinesOf(stories.pinon)[4], 'Nut');
  assert.equal(headlinesOf(stories.milkweed)[0], 'Pod');
  assert.equal(headlinesOf(stories.milkweed)[4], 'Floss');
  assert.equal(headlinesOf(stories.sorghum)[0], 'Stalk');
  assert.equal(headlinesOf(stories.sorghum)[1], 'Syrup');
  assert.equal(headlinesOf(stories.sorghum)[2], 'Syrup');
  assert.equal(headlinesOf(stories.sorghum)[4], 'Syrup');
});

test('blind kvass/kantha/cattail/banana/panela: foaming reveal, bare-plural heads, saying images, world beds', () => {
  const stories: Record<string, string[]> = {
    kvass: [
      'In a cool cellar outside Vilnius, Tomas crumbles dark rye crusts for kvass.',
      'He soaks the toasted crusts in warm water, stirs in a spoon of honey, and bottles the fizzing brew at dusk.',
      'One warm shelf can sour the brew, and the drink turns sharp instead of mellow.',
      'Now canned soda fills the kiosk shelves, and fewer brewers ferment kvass each summer.',
      'Then the first glass foams in his hand, amber and alive, smelling of rye fields after rain.',
      'Cousins and neighbours crowded in, smiling and raising glasses of kvass under the apple trees.',
      "Kvass, he says, is yesterday's bread taught to sparkle.",
    ],
    kantha: [
      'In a sunlit courtyard outside Shantiniketan, Rina layers worn cotton saris for kantha.',
      'She bastes the faded layers together, ripples running stitches across the cloth, and knots the final thread at the border.',
      'One tight row can pucker the layers, and the quilt stiffens instead of draping soft.',
      'Now printed blankets fill the market stalls, and fewer stitchers sew kantha by hand each year.',
      'Then the finished quilt opens across her knees, its white stitches rippling like pond water.',
      'Daughters and neighbours crowded in, smiling and smoothing the kantha over the sleeping baby.',
      'Kantha, she says, is old cloth remembering every hand.',
    ],
    cattail: [
      'Along a marshy shore outside Duluth, June shakes the golden cattail heads for pollen.',
      'She bends each ripe head over her bucket, taps the yellow dust free, and sifts the pollen through fine cloth at noon.',
      'One rainy week can wash the heads clean, and the harvest fails instead of filling her jars.',
      'Now bagged wheat flour fills the grocery shelves, and fewer gatherers collect cattail pollen each summer.',
      'Then the first jar of pollen glows in her palm, soft gold and fine as ground sunshine.',
      'Bakers and grandchildren crowded in, smiling and dusting pollen over warm pancakes.',
      'Cattail pollen, she says, is summer light you can bake.',
    ],
    banana: [
      'In a green grove outside Davao, Lito strips the pale banana stems for fibre.',
      'He scrapes each stem with a blunt knife, combs the wet strands straight, and dries the shining fibre on bamboo poles.',
      'One torn strand can weaken the thread, and the woven cloth splits instead of holding firm.',
      'Now nylon cord fills the hardware shelves, and fewer weavers strip banana fibre each season.',
      'Then the first length of cloth gleams in his hands, ivory and smooth as river silk.',
      'Weavers and neighbours crowded in, smiling and draping the banana cloth over their shoulders.',
      'Banana fibre, he says, is a fruit tree taught to dress us.',
    ],
    panela: [
      'In a smoky shed outside Popayan, Diego stokes the copper pan for panela.',
      'He boils the cane juice down, skims the dark foam from the surface, and pours the thick syrup into wooden moulds.',
      'One wet mould can crack the blocks, and the panela crumbles instead of setting hard.',
      'Now white sugar fills the supermarket shelves, and fewer farmers boil panela each harvest.',
      'Then the first block of panela gleams on the board, deep amber and hard as polished stone.',
      'Farmers and neighbours crowded in, smiling and grating panela into hot coffee.',
      'Panela, he says, is cane sunshine you can hold.',
    ],
  };
  const brains = Object.fromEntries(Object.entries(stories).map(([k, v]) => [k, understandWholeAudio(v)]));
  // Event emotion by cause: one-flaw-can risk is fear, substitute
  // decline is sad, a Then-clause presenting the first/finished
  // thing foaming, opening, glowing, gleaming is the wonder turn
  // (a foaming glass is a fermented reveal, like a steaming cup),
  // a people-pair crowding in smiling and handling the work is
  // the joy payoff; multi-step making is calm; sayings calm.
  for (const [name, b] of Object.entries(brains)) {
    assert.equal(b.lines[1].feltEmotion, 'calm', name);
    assert.equal(b.lines[2].feltEmotion, 'fear', name);
    assert.equal(b.lines[3].feltEmotion, 'sad', name);
    assert.equal(b.lines[4].feltEmotion, 'wonder', name);
    assert.equal(b.lines[4].role, 'turn', name);
    assert.equal(b.lines[5].feltEmotion, 'joy', name);
    assert.equal(b.lines[5].role, 'payoff', name);
    assert.equal(b.lines[6].feltEmotion, 'calm', name);
    assert.equal(brainEyebrow(b.lines[2], 'Object'), 'ONE WRONG MOVE', name);
    assert.equal(brainEyebrow(b.lines[3], 'Object'), 'GONE QUIET', name);
    assert.equal(brainEyebrow(b.lines[4], 'Object'), 'THE REVEAL', name);
    assert.equal(brainEyebrow(b.lines[5], 'Object'), 'WELL RECEIVED', name);
    for (const l of b.lines) assert.equal(l.comparison, null, l.caption);
    for (const l of b.lines) assert.equal(l.concept, null, l.caption);
    for (const l of b.lines) assert.equal(l.namedThing, null, l.caption);
    assert.ok(b.sections.some(s => s.from === 2 && s.to === 2 && s.emotion === 'fear'), name);
    assert.ok(b.sections.some(s => s.from === 3 && s.to === 3 && s.emotion === 'sad'), name);
    assert.ok(b.sections.some(s => s.from === 4 && s.to === 5), name);
  }
  // Honest heroes: head over material/quality modifiers and bare
  // plurals (dark rye crusts Crust, worn cotton saris Sari,
  // golden cattail heads Head, shining fibre Fibre, copper pan
  // Pan), last worked setup detail (bottles brew Brew, knots
  // thread Thread, sifts pollen Pollen, dries fibre Fibre, pours
  // syrup Syrup), thing the flaw can wash/weaken, contents over
  // measure (jar of pollen Pollen, length of cloth Cloth, block
  // of panela Panela), presented first thing, substitute head,
  // reacting people-pair whole.
  assert.equal(brainHero(brains.kvass.lines[0], 'Object'), 'Crust');
  assert.equal(brainHero(brains.kvass.lines[1], 'Object'), 'Brew');
  assert.equal(brainHero(brains.kvass.lines[4], 'Object'), 'Glass');
  assert.equal(brainHero(brains.kantha.lines[0], 'Object'), 'Sari');
  assert.equal(brainHero(brains.kantha.lines[1], 'Object'), 'Thread');
  assert.equal(brainHero(brains.kantha.lines[3], 'Object'), 'Blanket');
  assert.equal(brainHero(brains.cattail.lines[0], 'Object'), 'Head');
  assert.equal(brainHero(brains.cattail.lines[2], 'Object'), 'Head');
  assert.equal(brainHero(brains.cattail.lines[4], 'Object'), 'Pollen');
  assert.equal(brainHero(brains.banana.lines[1], 'Object'), 'Fibre');
  assert.equal(brainHero(brains.banana.lines[2], 'Object'), 'Thread');
  assert.equal(brainHero(brains.banana.lines[4], 'Object'), 'Cloth');
  assert.equal(brainHero(brains.panela.lines[0], 'Object'), 'Pan');
  assert.equal(brainHero(brains.panela.lines[1], 'Object'), 'Syrup');
  assert.equal(brainHero(brains.panela.lines[4], 'Object'), 'Panela');
  assert.equal(brainHero(brains.kvass.lines[5], 'Object'), 'Cousins');
  // Hook frames, setup process saying its last step (bottling
  // brew, knotting thread not LAYERING THE TOGETHER, sifting
  // pollen, drying fibre, pouring syrup), saying closes saying
  // their taught/remembering/you-can image instead of REMEMBER
  // THIS (possessive bread taught to sparkle, cloth remembering
  // every hand, summer light you can bake).
  assert.equal(brainEyebrow(brains.kvass.lines[0], 'Object'), 'THE COOL CELLAR');
  assert.equal(brainEyebrow(brains.kantha.lines[0], 'Object'), 'THE SUNLIT COURTYARD');
  assert.equal(brainEyebrow(brains.cattail.lines[0], 'Object'), 'THE MARSHY SHORE');
  assert.equal(brainEyebrow(brains.banana.lines[0], 'Object'), 'THE GREEN GROVE');
  assert.equal(brainEyebrow(brains.panela.lines[0], 'Object'), 'THE SHED');
  assert.equal(brainEyebrow(brains.kvass.lines[1], 'Object'), 'BOTTLING THE BREW');
  assert.equal(brainEyebrow(brains.kantha.lines[1], 'Object'), 'KNOTTING THE THREAD');
  assert.equal(brainEyebrow(brains.cattail.lines[1], 'Object'), 'SIFTING THE POLLEN');
  assert.equal(brainEyebrow(brains.banana.lines[1], 'Object'), 'DRYING THE FIBRE');
  assert.equal(brainEyebrow(brains.panela.lines[1], 'Object'), 'POURING THE SYRUP');
  assert.equal(brainEyebrow(brains.kvass.lines[6], 'Object'), 'TAUGHT TO SPARKLE');
  assert.equal(brainEyebrow(brains.kantha.lines[6], 'Object'), 'REMEMBERING EVERY HAND');
  assert.equal(brainEyebrow(brains.cattail.lines[6], 'Object'), 'SUMMER LIGHT YOU CAN BAKE');
  assert.equal(brainEyebrow(brains.banana.lines[6], 'Object'), 'TAUGHT TO DRESS US');
  assert.equal(brainEyebrow(brains.panela.lines[6], 'Object'), 'CANE SUNSHINE YOU CAN HOLD');
  for (const name of ['tomas', 'rina', 'june', 'lito', 'diego', 'vilnius', 'shantiniketan', 'duluth', 'davao', 'popayan', 'worn', 'marshy', 'copper', 'crumble'])
    for (const b of Object.values(brains)) assert.ok(!b.topicWords.includes(name), name);
  assert.ok(brains.kvass.topicWords.includes('kvass'));
  assert.ok(brains.kantha.topicWords.includes('kantha'));
  assert.ok(brains.cattail.topicWords.includes('cattail'));
  assert.ok(brains.banana.topicWords.includes('banana'));
  assert.ok(brains.panela.topicWords.includes('panela'));
  // Beds by story world: a fizzing brew foaming in the glass,
  // bread taught to sparkle, is effervescent discovery glass
  // like kombucha; kantha stitches rippling like pond water is
  // stitched-surface discovery glass like applique; cattail
  // pollen gathered on a marshy shore is living-water air;
  // banana-fibre cloth gleaming, a fruit tree taught to dress
  // us, is plant-fibre resilience hope like flax; panela grated
  // into hot coffee by farmers and neighbours lands warm.
  assert.equal(bgmPlanFor(stories.kvass, stories.kvass.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.kantha, stories.kantha.map(() => 4))!.trackId, 'track-ambient-glass');
  assert.equal(bgmPlanFor(stories.cattail, stories.cattail.map(() => 4))!.trackId, 'track-wonder-air');
  assert.equal(bgmPlanFor(stories.banana, stories.banana.map(() => 4))!.trackId, 'track-hope-rise');
  assert.equal(bgmPlanFor(stories.panela, stories.panela.map(() => 4))!.trackId, 'track-warm-studio');
  // Subject art is the craft itself on every scene, single
  // panel — no bee/rain/farm/forest/food for kvass, no village/
  // quilt restorer for kantha, no farm for cattail, no silk
  // weaver/orchard for banana, no jaggery/cafe/village for
  // panela. Decline lines naming only the substitute (canned
  // soda, printed blankets, nylon cord, white sugar) inherit
  // the established craft.
  const mkScene = (caption: string, i: number) => ({ id: `s${i}`, caption, duration: 4,
    elements: [], backgroundType: 'color', backgroundColor: '#000' }) as never;
  const labelsOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.filter(e => e.label.includes('subject visual')).map(e => e.label).join(' | '));
  for (const [caps, label] of [[stories.kvass, /Kvass brewer/], [stories.kantha, /Kantha stitcher/],
    [stories.cattail, /Cattail pollen harvester/], [stories.banana, /Banana fibre weaver/],
    [stories.panela, /Panela maker/]] as const)
    for (const labels of labelsOf(caps)) {
      assert.match(labels, label);
      // Composed scene (owner verdict 2026-12-24: many separate
      // objects, never one repeating illustration): the craft
      // panel may sit beside the reacting people the line names,
      // but no generic companion (Forest/Climate/Journey) may be
      // invented beside it.
      for (const part of labels.split(' | '))
        assert.ok(label.test(part) || /People reacting/.test(part), labels);
    }
  // Bridge headlines are the worked head, never a modifier,
  // measure, verb or fewer-people noun (Worn/Shining/Copper/
  // Woven/Foams/Length/Harvest).
  const headlinesOf = (caps: string[]) => enhanceGeneratedScenes(caps.map(mkScene), '16:9').scenes
    .map(s => s.elements.find(e => e.label === 'Director headline')?.text);
  assert.equal(headlinesOf(stories.kvass)[0], 'Crust');
  assert.equal(headlinesOf(stories.kvass)[1], 'Brew');
  assert.equal(headlinesOf(stories.kvass)[4], 'Glass');
  assert.equal(headlinesOf(stories.kantha)[0], 'Sari');
  assert.equal(headlinesOf(stories.kantha)[1], 'Thread');
  assert.equal(headlinesOf(stories.cattail)[0], 'Head');
  assert.equal(headlinesOf(stories.cattail)[2], 'Head');
  assert.equal(headlinesOf(stories.banana)[1], 'Fibre');
  assert.equal(headlinesOf(stories.banana)[4], 'Cloth');
  assert.equal(headlinesOf(stories.panela)[0], 'Pan');
  assert.equal(headlinesOf(stories.panela)[1], 'Syrup');
  assert.equal(headlinesOf(stories.panela)[4], 'Panela');
});

test('owner verdict: absent thing never heroes, bare number never heroes', () => {
  const lines = [
    'But her pots keep water cool without a single drop of electricity.',
    'No bridge crosses the river, so the ferry still carries everyone.',
    'The village has no road, only a narrow path through the fields.',
    'Without money, she traded pots for rice at the market.',
    'No rain fell on the fields all summer.',
    'One crack in the kiln can ruin forty pots in a single night.',
    'No doubt the train still stops at the small station.',
    'She no longer sells pots at the market.',
  ];
  const brain = understandWholeAudio(lines);
  const heroes = brain.lines.map((l, i) => brainHero(l, ['Electricity', 'Bridge', 'Road', 'Money', 'Rain', 'Forty', 'Train', 'Pot'][i]));
  assert.notEqual(heroes[0], 'Electricity'); // present thing headlines
  assert.ok(['Water', 'Pot', 'Pots'].includes(heroes[0]), heroes[0]);
  assert.notEqual(heroes[1], 'Bridge');
  assert.notEqual(heroes[2], 'Road');
  assert.notEqual(heroes[3], 'Money');
  assert.notEqual(heroes[4], 'Rain');
  assert.equal(heroes[5], 'Pot'); // forty pots, not Forty
  assert.equal(heroes[6], 'Train'); // no doubt negates nothing
  assert.notEqual(heroes[7], 'Longer');
});

test('owner verdict: modifier and adverb never hero, head noun does', () => {
  const lines = [
    'One burnt batch can empty the shop shelves for a whole morning.',
    'Meanwhile the children waited under the banyan tree.',
    'A local mechanic learned to repair the pump in a day.',
    'The modern factory now packs the rice in plastic sacks.',
    'However the ferry still crosses the river every morning.',
    'Slowly the mist lifted from the harbour water.',
  ];
  const brain = understandWholeAudio(lines);
  const heroes = brain.lines.map((l, i) => brainHero(l, ['Burnt', 'Meanwhile', 'Local', 'Modern', 'However', 'Slowly'][i]));
  assert.equal(heroes[0], 'Batch'); // burnt batch, not Burnt
  assert.equal(heroes[1], 'Children'); // meanwhile is when, not what
  assert.equal(heroes[2], 'Mechanic'); // local mechanic, not Local
  assert.notEqual(heroes[3], 'Modern');
  assert.ok(['Factory', 'Rice'].includes(heroes[3]), heroes[3]); // modern factory/rice, not Modern
  assert.notEqual(heroes[4], 'However');
  assert.ok(['Ferry', 'River'].includes(heroes[4]), heroes[4]);
  assert.notEqual(heroes[5], 'Slowly');
});

test('owner verdict: metaphor vehicle and transformation verb never hero, real thing does', () => {
  const lines = [
    'Time is a thief that steals our mornings.',
    'Her words were a knife in the quiet room.',
    'A river of money flowed through the city.',
    'That is how one seed becomes a forest.',
    'The caterpillar becomes a butterfly in spring.',
    'Grief is an empty chair at the table.',
    'She turned into the lane and walked home.', // direction, not transformation
    'Wood becomes light, he said, by first learning to burn slowly.', // aphorism, no article
    'Under the quiet island, a mountain of fire is holding its breath.', // literal contents
  ];
  const brain = understandWholeAudio(lines);
  const heroes = brain.lines.map((l, i) => brainHero(l,
    ['Thief', 'Knife', 'River', 'Becomes', 'Caterpillar', 'Chair', 'Lane', 'Light', 'Fire'][i]));
  assert.equal(heroes[0], 'Time'); // not Thief
  assert.equal(heroes[1], 'Words'); // not Knife
  assert.equal(heroes[2], 'Money'); // not River
  assert.equal(heroes[3], 'Forest'); // not Becomes
  assert.equal(heroes[4], 'Butterfly'); // transformation result
  assert.equal(heroes[5], 'Grief'); // not Chair
  assert.notEqual(heroes[6], 'Forest');
  assert.ok(!['Becomes', 'Became'].includes(heroes[7]), heroes[7]);
  assert.notEqual(heroes[8], 'Money');
});

test('owner verdict: subordinator opener and possessive owner never hero, head noun does', () => {
  const lines = [
    'Because the well ran dry, the village walked to the river.',
    'Although the rain had stopped, the road stayed under water.',
    "Her grandmother's recipe survived the flood.",
    "The mason's yard stood empty all winter.",
    'Unless the ferry returns, the island waits.',
  ];
  const brain = understandWholeAudio(lines);
  const heroes = brain.lines.map((l, i) => brainHero(l, ['Because', 'Although', 'Grandmother', 'Mason', 'Unless'][i]));
  assert.equal(heroes[0], 'Well');
  assert.notEqual(heroes[1], 'Although');
  assert.equal(heroes[2], 'Recipe');
  assert.notEqual(heroes[3], 'Mason');
  assert.notEqual(heroes[4], 'Unless');
});

test('owner verdict: naming and existential frames hero the term, not There or Call', () => {
  // Her corporations script: hero was There / Call — typography
  // naming the dummy subject and the verb, not the line's term.
  assert.equal(mainNounOf("There's a beautiful word that corporations have"), 'Word');
  assert.equal(mainNounOf('They call it greenwashing'), 'Greenwashing');
  assert.equal(mainNounOf('It is called a loom'), 'Loom');
  assert.equal(mainNounOf('The village is known as Charpara'), 'Charpara');
  assert.equal(mainNounOf('There is a river beside the village'), 'River');
  // Controls: absent presented thing stays absent, literal call
  // stays a noun, calling a person is not a naming frame.
  assert.equal(mainNounOf('There was no bridge over the water'), 'Water');
  assert.equal(mainNounOf('The call came at dawn'), 'Call');
  assert.equal(mainNounOf('She called the doctor at dawn'), 'Doctor');
});

test('owner verdict: adverb and manner concept never hero over the named thing', () => {
  // Visible probe 2026-12-24: 'savings grew slowly' heroed the
  // adverb Slowly; 'repaired the radio ... and patience' heroed
  // Patience concept art over the radio she named.
  assert.equal(mainNounOf('His savings grew slowly, coin by coin, in a clay pot.'), 'Savings');
  assert.notEqual(mainNounOf('The seedlings grew quickly after the rain.'), 'Quickly');
  const brain = understandWholeAudio([
    'She repaired the radio with a screwdriver and patience.',
    'Patience is what the waiting taught her.',
  ]);
  assert.equal(brainHero(brain.lines[0], 'Space'), 'Radio');
  assert.equal(brain.lines[0].concept, null);
  // Control: patience as the line's own subject still concepts.
  assert.equal(brain.lines[1].concept?.name, 'Patience');
  // Control: a real made/planted object still heroes.
  assert.equal(mainNounOf('The city planted trees along every road.'), 'Trees');
});

test('owner verdict: measure-of and compound subject hero the thing, not Price or Solar', () => {
  // Visible probe 2026-12-24: 'price of rice' heroed Price,
  // 'solar panel' heroed the adjective Solar, 'wind turbines'
  // heroed Hills, 'electric buses' heroed Diesel.
  assert.equal(mainNounOf('The price of rice doubled in one month.'), 'Rice');
  assert.equal(mainNounOf('The cost of medicine rose beyond her wages.'), 'Medicine');
  assert.equal(mainNounOf('The weight of the harvest decided the year.'), 'Harvest');
  assert.equal(mainNounOf('The solar panel on the roof powered the whole village.'), 'Solar Panel');
  assert.equal(mainNounOf('Wind turbines turned above the quiet hills.'), 'Wind Turbine');
  assert.equal(mainNounOf('Electric buses replaced the old diesel fleet.'), 'Electric Bus');
  assert.equal(mainNounOf('Rain water filled the village pond again.'), 'Rain Water');
  // Controls: plain subjects unchanged.
  assert.equal(mainNounOf('Rain fell on the tin roof all night.'), 'Rain');
  assert.equal(mainNounOf('The sound of the bell carried across the fields.'), 'Bell');
});

test('owner verdict: modifier/possessive frames never swallow the head noun', () => {
  // Suite diagnosis 2026-12-24: the new modifier/possessive
  // frames regressed four blind heroes — a material word is a
  // modifier only before a head noun, an attribute head
  // pictures its owner, and 'hide' after 'cut the' is a noun.
  assert.equal(mainNounOf('In a quiet dye house, Keiko stitches white cotton into tight folds for shibori.'), 'Cotton');
  assert.equal(mainNounOf("Elena cut the broken cane from her grandmother's chair and soaked fresh strands."), 'Cane');
  assert.equal(mainNounOf('She cut the hide in one slow curve, following the chalk line.'), 'Hide');
  assert.equal(mainNounOf("Then she remembered her teacher's voice: breathe first, answer second."), 'Teacher');
  // Controls: the frames they came from still work.
  assert.equal(mainNounOf('His savings grew slowly, coin by coin, in a clay pot.'), 'Savings');
  assert.equal(mainNounOf("Her grandmother's recipe survived every winter."), 'Recipe');
});

test('owner verdict: compound thing and vehicle hero whole, not Tube or Sunrise', () => {
  // Visible probe 2026-12-24: 'shared one tube well' heroed
  // Tube, 'harbour bell' heroed Harbour, 'opened the tea
  // stall' heroed Tea, a solar-panel instrument heroed
  // Village, and 'train crossed… before sunrise' heroed the
  // clock. The compound object / moving vehicle headlines.
  assert.equal(mainNounOf('Forty families shared one tube well.'), 'Tube Well');
  assert.equal(mainNounOf('Workers installed a tube well beside the school.'), 'Tube Well');
  assert.equal(mainNounOf('The harbour bell rang across the water.'), 'Harbour Bell');
  assert.equal(mainNounOf('She opened the tea stall before sunrise.'), 'Tea Stall');
  assert.equal(mainNounOf('Clean energy reached the village through a small solar panel.'), 'Solar Panel');
  assert.equal(mainNounOf('The village lit its lamps with a solar panel.'), 'Solar Panel');
  assert.equal(mainNounOf('The train crossed the river before sunrise.'), 'Train');
  // Controls: a compound merely walked past does not steal
  // the line, and a time word as subject is untouched.
  assert.equal(mainNounOf('Children walked past the tea stall to school.'), 'Children');
  assert.equal(mainNounOf('Sunrise coloured the river gold.'), 'River');
  assert.equal(mainNounOf('The ferry left the harbour before dawn.'), 'Ferry');
});

test('owner verdict: everyday compound subject heroes whole, not Post or Ceiling', () => {
  // Visible probe 2026-12-24: 'the post office opened' heroed
  // Post, 'the ceiling fan turned' Ceiling, 'a pressure cooker
  // whistled' Pressure, 'the mobile phone rang' Mobile, 'her
  // sewing machine hummed' Machine, 'the water tank stood'
  // Water, 'the train station was crowded' Train, 'the solar
  // lamp lit' Solar — half the object's name as headline.
  assert.equal(mainNounOf('The post office opened at nine in the village.'), 'Post Office');
  assert.equal(mainNounOf('The ceiling fan turned slowly above the beds.'), 'Ceiling Fan');
  assert.equal(mainNounOf('A pressure cooker whistled in the kitchen.'), 'Pressure Cooker');
  assert.equal(mainNounOf('The mobile phone rang during the lesson.'), 'Mobile Phone');
  assert.equal(mainNounOf('Her sewing machine hummed all afternoon.'), 'Sewing Machine');
  assert.equal(mainNounOf('His bicycle bell rang at the gate.'), 'Bicycle Bell');
  assert.equal(mainNounOf('The water tank stood behind the school.'), 'Water Tank');
  assert.equal(mainNounOf('The train station was crowded with travellers.'), 'Train Station');
  assert.equal(mainNounOf('The solar lamp lit the courtyard at night.'), 'Solar Lamp');
  assert.equal(mainNounOf('The bus stop shelter leaked in the rain.'), 'Bus Stop Shelter');
  assert.equal(mainNounOf('She planted mango trees behind the house.'), 'Mango Tree');
  // Controls: a compound merely waited at / walked past does
  // not steal the line from its subject.
  assert.equal(mainNounOf('Children waited at the bus stop every morning.'), 'Children');
  assert.equal(mainNounOf('Children walked past the tea stall to school.'), 'Children');
  // Caller fallback text is not a regex pattern: '?' must not
  // crash the hero read.
  const brain = understandWholeAudio(['The boat crossed the river at dawn.']);
  assert.ok(brainHero(brain.lines[0], '?').length > 0);
});

test('owner verdict: compound beyond the closed list heroes whole, not Bus or Rice', () => {
  // Visible probe 2026-12-24: 'the bus depot opened' heroed
  // Bus, 'the rice cooker clicked off' Rice, 'her washing
  // machine shook…' Machine, 'the school bus waited' School,
  // 'the coconut oil froze' Coconut, 'the village road turned
  // to mud' Village, 'her school bag tore' School, 'the paddy
  // field shone' Paddy, 'the ferry bell rang' Ferry — the
  // closed pair list missed every one. A material/domain
  // modifier plus an object head in subject position is one
  // thing on screen whatever the pairing.
  assert.equal(mainNounOf('The bus depot opened before dawn for the first route.'), 'Bus Depot');
  assert.equal(mainNounOf('A waterfall pool held the clearest water in the hills.'), 'Waterfall Pool');
  assert.equal(mainNounOf('The rice cooker clicked off when the rice was ready.'), 'Rice Cooker');
  assert.equal(mainNounOf('Her washing machine shook the whole small balcony.'), 'Washing Machine');
  assert.equal(mainNounOf('The school bus waited at the corner every morning.'), 'School Bus');
  assert.equal(mainNounOf('A bamboo bridge swayed over the narrow canal.'), 'Bamboo Bridge');
  assert.equal(mainNounOf('The coconut oil froze solid in the winter jar.'), 'Coconut Oil');
  assert.equal(mainNounOf('His fishing net dried on the fence all afternoon.'), 'Fishing Net');
  assert.equal(mainNounOf('The village road turned to mud after the rain.'), 'Village Road');
  assert.equal(mainNounOf('A clay pot kept the drinking water cool.'), 'Clay Pot');
  assert.equal(mainNounOf('The iron gate creaked whenever the wind rose.'), 'Iron Gate');
  assert.equal(mainNounOf('Her school bag tore at the strap on the way home.'), 'School Bag');
  assert.equal(mainNounOf('The paddy field shone green after the first rain.'), 'Paddy Field');
  assert.equal(mainNounOf('A tin roof drummed loudly through the night storm.'), 'Tin Roof');
  assert.equal(mainNounOf('The old banyan tree shaded the whole courtyard.'), 'Banyan Tree');
  assert.equal(mainNounOf('The ferry bell rang twice before the crossing.'), 'Ferry Bell');
  assert.equal(mainNounOf('The village ferry crossed before dawn.'), 'Village Ferry');
  // Controls: a compound merely waited at / walked past does
  // not steal the line from its subject.
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
  assert.equal(mainNounOf('Children walked past the tea stall to school.'), 'Children');
});

test('owner verdict: ordinal, infinitive and -est noun do not steal the hero', () => {
  // Visible probe 2026-12-24: 'the harvest failed for the
  // second year' heroed Second, 'the third boat' Third,
  // 'Trust took years to build' Build, and the superlative
  // -est guard ate real nouns whole — 'the forest burned',
  // 'the harvest failed', 'the nest fell' heroed nothing,
  // 'a poor harvest ruined them' heroed Them. Typography
  // naming the ordinal, the verb or the pronoun is her
  // 'randomly picked, scene-এর সঙ্গে মেলে না' complaint.
  assert.equal(mainNounOf('The harvest failed for the second year.'), 'Harvest');
  assert.equal(mainNounOf('The third boat never returned to the harbour.'), 'Boat');
  assert.equal(mainNounOf('She won the fourth prize at the village fair.'), 'Prize');
  assert.equal(mainNounOf('It was the second time the river rose.'), 'River');
  assert.equal(mainNounOf('Trust took years to build.'), 'Trust');
  assert.equal(mainNounOf('The bridge took three years to finish.'), 'Bridge');
  assert.equal(mainNounOf('The forest burned through the dry season.'), 'Forest');
  assert.equal(mainNounOf('The interest grew faster than the harvest.'), 'Interest');
  assert.equal(mainNounOf('Her request was refused at the office.'), 'Request');
  assert.equal(mainNounOf('The guest arrived before the evening meal.'), 'Guest');
  assert.equal(mainNounOf('The nest fell in the night storm.'), 'Nest');
  assert.equal(mainNounOf('The chest opened with a rusty key.'), 'Chest');
  assert.equal(mainNounOf('A poor harvest ruined them.'), 'Harvest');
  // Controls: a real superlative still yields to its head.
  assert.equal(mainNounOf('The biggest boat sank near the shore.'), 'Boat');
  assert.equal(mainNounOf('The strongest bridge held through the flood.'), 'Bridge');
});

test('owner verdict: worked object heroes over instrument and place', () => {
  // Visible probe 2026-12-24: pronoun subject + transitive
  // verb + object, then the prepositional phrase stole the
  // hero — Stone over turmeric, Rusty over rope, Net over
  // fish, Tube over clothes, Village over vegetables, Tree
  // over children, Oven over rice, Ground over rice. The
  // thing worked is the object on screen; instrument and
  // place are setting. Typography naming them is her
  // 'randomly picked, scene-এর সঙ্গে মেলে না' complaint.
  assert.equal(mainNounOf('She ground turmeric on the stone slab.'), 'Turmeric');
  assert.equal(mainNounOf('He cut the rope with a rusty knife.'), 'Rope');
  assert.equal(mainNounOf('He caught fish with a bamboo net.'), 'Fish');
  assert.equal(mainNounOf('She washed clothes at the tube well.'), 'Clothes');
  assert.equal(mainNounOf('She sold vegetables at the village market.'), 'Vegetables');
  assert.equal(mainNounOf('He taught children under the big tree.'), 'Children');
  assert.equal(mainNounOf('She cooked rice on a clay oven.'), 'Rice');
  assert.equal(mainNounOf('She ground rice into fine flour.'), 'Rice');
  assert.equal(mainNounOf('He loaded sacks onto the wooden cart.'), 'Sacks');
  assert.equal(mainNounOf('She poured tea into small cups.'), 'Tea');
  assert.equal(mainNounOf('They stored grain in a tin drum.'), 'Grain');
  assert.equal(mainNounOf('They harvested paddy in the flooded field.'), 'Paddy');
  // Controls: compound worked object keeps its whole name, a
  // named person subject keeps her line, walked-past compound
  // does not steal the subject.
  assert.equal(mainNounOf('She opened the tea stall before sunrise.'), 'Tea Stall');
  assert.equal(mainNounOf('He planted mango trees beside the pond.'), 'Mango Tree');
  assert.equal(mainNounOf('The women carried baskets to the market.'), 'Women');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
});

test('owner verdict: absent thing, figure amount and everyday compound hero honestly', () => {
  // Visible probe 2026-12-24: 'No boat came that day' heroed
  // Boat, 'No rain fell' Rain, 'there was no bridge across the
  // river' Across, 'No bell rang' Rang — typography naming what
  // the line says is NOT there. 'Forty taka bought…' heroed
  // Taka, dropping the amount. 'The clay oven smoked' heroed
  // Oven, 'the bamboo rack steamed' Over, 'the rice pot
  // bubbled' Rice, 'the tea kettle whistled' Tea, 'the oil
  // lamp flickered' Lamp — half the object's name.
  assert.equal(mainNounOf('No boat came that day.'), null);
  assert.equal(mainNounOf('No rain fell that winter.'), null);
  assert.equal(mainNounOf('No bell rang that night.'), null);
  assert.equal(mainNounOf('There was no bridge across the river.'), 'River');
  assert.equal(mainNounOf('Forty taka bought a basket of rice.'), 'Forty Taka');
  assert.equal(mainNounOf('Five hundred taka paid the rent.'), 'Five Hundred Taka');
  assert.equal(mainNounOf('40 taka bought the rice.'), '40 Taka');
  assert.equal(mainNounOf('The clay oven smoked all morning.'), 'Clay Oven');
  assert.equal(mainNounOf('The iron gate rusted in the rain.'), 'Iron Gate');
  assert.equal(mainNounOf('The bamboo rack steamed over the fire.'), 'Bamboo Rack');
  assert.equal(mainNounOf('The rice pot bubbled on the stove.'), 'Rice Pot');
  assert.equal(mainNounOf('The tea kettle whistled.'), 'Tea Kettle');
  assert.equal(mainNounOf('The oil lamp flickered.'), 'Oil Lamp');
  // Controls: present thing after an absence still heroes, idiom
  // negation asserts, walked-past compound does not steal.
  assert.equal(mainNounOf('Without electricity, the pots kept water cool.'), 'Pots');
  assert.equal(mainNounOf('No doubt the bell rang at dawn.'), 'Bell');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
});

test('owner verdict: opener frame and quantifier never hero, main clause does', () => {
  // Visible probe 2026-12-24: 'After the rain, the road turned
  // to mud' heroed Rain, 'During the monsoon, the village road
  // disappeared' Monsoon, 'In the morning, the ferry crossed
  // the river' River, 'Half the village left' Half, 'Most of
  // the rice was stored' Most, 'Rice costs more than lentils'
  // Lentils, 'she bought rice, lentils and oil at the market'
  // Market, 'how many families share one tube well' Tube,
  // 'saved money to buy a sewing machine' Machine. Typography
  // naming the frame, the quantifier or half the object is her
  // 'randomly picked, scene-এর সঙ্গে মেলে না' complaint.
  assert.equal(mainNounOf('After the rain, the road turned to mud.'), 'Road');
  assert.equal(mainNounOf('During the monsoon, the village road disappeared.'), 'Village Road');
  assert.equal(mainNounOf('In the morning, the ferry crossed the river.'), 'Ferry');
  assert.equal(mainNounOf('Before sunrise, the women filled their pots.'), 'Women');
  assert.equal(mainNounOf('In the village, a new school opened.'), 'School');
  assert.equal(mainNounOf('Half the village left for the city.'), 'Village');
  assert.equal(mainNounOf('Most of the rice was stored in sacks.'), 'Rice');
  assert.equal(mainNounOf('Rice costs more than lentils this year.'), 'Rice');
  assert.equal(mainNounOf('She bought rice, lentils and oil at the market.'), 'Rice');
  assert.equal(mainNounOf('How many families share one tube well?'), 'Tube Well');
  assert.equal(mainNounOf('She saved money to buy a sewing machine.'), 'Sewing Machine');
  // Controls: landscape-of opener keeps its frame, present
  // subject lines untouched, walked-past compound no steal.
  assert.equal(mainNounOf('The train crossed the river before sunrise.'), 'Train');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
  assert.equal(mainNounOf('No doubt the bell rang at dawn.'), 'Bell');
});

test('owner verdict: focus and contrast subject heroes, ditransitive thing over recipient', () => {
  // Visible probe 2026-12-24: 'Not the boat, but the bridge
  // carried them across' heroed Not, 'not the rain, but the
  // wind broke the old tree' Old, 'Only the children crossed
  // the river' and 'Even the old ferry crossed the flooded
  // river' River — the particle, the adjective or the place
  // crossed, never the subject the line itself focuses. And
  // 'she gave the children fresh mangoes' heroed Children,
  // 'he showed the visitors the old lighthouse' Visitors,
  // 'she sent her daughter a letter' Daughter — the person
  // receiving, not the thing given, which is the object on
  // screen. Typography naming them is her 'randomly picked,
  // scene-এর সঙ্গে মেলে না' complaint.
  assert.equal(mainNounOf('Not the boat, but the bridge carried them across.'), 'Bridge');
  assert.equal(mainNounOf('Not the rain, but the wind broke the old tree.'), 'Wind');
  assert.equal(mainNounOf('It was not the boat but the bridge that carried them.'), 'Bridge');
  assert.equal(mainNounOf('Only the children crossed the river that morning.'), 'Children');
  assert.equal(mainNounOf('Only the old ferry crossed the flooded river.'), 'Ferry');
  assert.equal(mainNounOf('Only rice remained in the tin drum.'), 'Rice');
  assert.equal(mainNounOf('Even the old ferry crossed the flooded river.'), 'Ferry');
  assert.equal(mainNounOf('Even the rain could not stop the harvest festival.'), 'Rain');
  assert.equal(mainNounOf('She gave the children fresh mangoes from the tree.'), 'Mangoes');
  assert.equal(mainNounOf('He showed the visitors the old lighthouse by the sea.'), 'Lighthouse');
  assert.equal(mainNounOf('She taught the children a song about the river.'), 'Song');
  assert.equal(mainNounOf('He handed the farmer a bag of seeds.'), 'Bag');
  assert.equal(mainNounOf('She sent her daughter a letter from the city.'), 'Letter');
  assert.equal(mainNounOf('They offered the travellers hot tea at the stall.'), 'Tea');
  // Controls: recipient with no thing after it keeps the
  // recipient, focus particle before a time frame is setting,
  // walked-past compound does not steal the subject.
  assert.equal(mainNounOf('He taught children under the big tree.'), 'Children');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
  assert.equal(mainNounOf('No doubt the bell rang at dawn.'), 'Bell');
});

test('owner verdict: spatial opener and container-of subject never hero place, price or preposition', () => {
  // Visible probe 2026-12-24: 'In the middle of the river, a
  // small boat waited' heroed Middle, 'At the edge of the
  // village, an old well stood' Edge, 'In the heart of the
  // forest, a clear spring bubbled' Heart, 'At the top of
  // the hill, a small temple stood' Top — the spatial-part
  // noun, not the main clause's subject. And 'a pot of tea
  // steamed on the stove' heroed On, a preposition; 'a basket
  // of mangoes sold for forty taka' Taka, the price; 'two
  // baskets of rice stood near the kitchen' Kitchen; 'three
  // bundles of jute lay by the river' River — never the thing
  // in the container, which is the object on screen.
  assert.equal(mainNounOf('In the middle of the river, a small boat waited.'), 'Boat');
  assert.equal(mainNounOf('At the edge of the village, an old well stood.'), 'Well');
  assert.equal(mainNounOf('In the heart of the forest, a clear spring bubbled.'), 'Spring');
  assert.equal(mainNounOf('At the top of the hill, a small temple stood.'), 'Temple');
  assert.equal(mainNounOf('Near the bend of the river, fishermen mended their nets.'), 'Fishermen');
  assert.equal(mainNounOf('A pot of tea steamed on the stove.'), 'Tea');
  assert.equal(mainNounOf('A basket of mangoes sold for forty taka.'), 'Mangoes');
  assert.equal(mainNounOf('Two baskets of rice stood near the kitchen.'), 'Rice');
  assert.equal(mainNounOf('Three bundles of jute lay by the river.'), 'Jute');
  assert.equal(mainNounOf('A jar of honey sat on the wooden shelf.'), 'Honey');
  assert.equal(mainNounOf('A box of letters rested under the bed.'), 'Letters');
  // Controls: landscape-of keeps its frame, figure subject
  // keeps the amount, walked-past compound does not steal,
  // short opener and no-doubt lines untouched.
  assert.equal(mainNounOf('A river of money flowed through the city.'), 'Money');
  assert.equal(mainNounOf('Forty taka bought a basket of rice.'), 'Forty Taka');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
  assert.equal(mainNounOf('In the village, a new school opened.'), 'School');
  assert.equal(mainNounOf('No doubt the bell rang at dawn.'), 'Bell');
});

test('owner verdict: people mover, named giver, compound verb and two-word contents hero the thing', () => {
  // Visible probe 2026-12-24: the vehicle frame heroed
  // Ferry/Boat/Train crossing, but 'the children crossed the
  // river' heroed River, 'the women crossed the flooded field'
  // Field, 'villagers crossed the bridge' Bridge — the place
  // crossed, not the people the scene follows. The ditransitive
  // frame only knew pronoun givers, so 'the teacher told the
  // students a story' heroed Teacher and 'an old woman handed
  // the boy a coin' Woman. The compound-thing verb list lacked
  // the verbs its sibling frames had, so 'the mango tree shaded
  // the path' heroed Mango and 'the tube well guarded the
  // courtyard' Tube. And container-of only allowed one contents
  // word, so 'a pot of lentil soup steamed' heroed On and 'a
  // jar of wild honey sat' Jar.
  assert.equal(mainNounOf('The children crossed the river.'), 'Children');
  assert.equal(mainNounOf('The farmers crossed the flooded field.'), 'Farmers');
  assert.equal(mainNounOf('Villagers crossed the bridge at dawn.'), 'Villagers');
  assert.equal(mainNounOf('The old farmers crossed the flooded field.'), 'Farmers');
  assert.equal(mainNounOf('The teacher told the students a story.'), 'Story');
  assert.equal(mainNounOf('The farmer gave the workers fresh rice.'), 'Rice');
  assert.equal(mainNounOf('An old woman handed the boy a coin.'), 'Coin');
  assert.equal(mainNounOf('A mother told her children a story.'), 'Story');
  assert.equal(mainNounOf('The mango tree shaded the path.'), 'Mango Tree');
  assert.equal(mainNounOf('The tube well guarded the courtyard.'), 'Tube Well');
  assert.equal(mainNounOf('The harbour bell guarded the entrance.'), 'Harbour Bell');
  assert.equal(mainNounOf('A pot of lentil soup steamed on the stove.'), 'Soup');
  assert.equal(mainNounOf('A jar of wild honey sat on the shelf.'), 'Honey');
  assert.equal(mainNounOf('A pot of rice pudding cooled on the table.'), 'Pudding');
  // Controls: non-person giver keeps its line, recipient with
  // no thing after it keeps the subject, one-word contents and
  // walked-past compound untouched, place as own subject stays.
  assert.equal(mainNounOf('The river gave the village water.'), 'River');
  assert.equal(mainNounOf('The sun gave the fields light.'), 'Sun');
  assert.equal(mainNounOf('The teacher taught children under the big tree.'), 'Teacher');
  assert.equal(mainNounOf('A basket of ripe mangoes sold for forty taka.'), 'Mangoes');
  assert.equal(mainNounOf('A basket of fish sold at dawn.'), 'Fish');
  assert.equal(mainNounOf('Children waited at the bus stop for the school bus.'), 'Children');
  assert.equal(mainNounOf('The river flooded the village.'), 'River');
  assert.equal(mainNounOf('No doubt the bell rang at dawn.'), 'Bell');
});
