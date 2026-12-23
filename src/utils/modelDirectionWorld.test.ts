import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorld, worldComposition } from './sentenceWorld';
import { sentenceIllustrationElements } from './sentenceIllustration';
import { localProposition, mergeLocalWithRule, type LocalSceneDirection } from './localDirector';
import { mergeFragmentCues, cueSceneSpans } from './subtitles';
import { computeCaptionFrameAtTime, createDefaultCaptionStyle } from './captionEngine';

export const SEA23 = [
  'If you dropped Mount Everest into the deepest ocean trench,',
  'its peak would still be 2 km underwater.',
  'So how deep does it really go?', "Let's sink!",
  'At 30 meters, red light is already gone.',
  'If you cut your hand down here, you would bleed green.',
  'At 300 meters, you pass the deepest dive any human has made on',
  'their back.',
  'At 1000 meters, sunlight is gone forever.',
  'Everything down here has to make its own light.',
  'At 3,800 meters, the Titanic is still resting in the dark.',
  'Keep going.', '6,000 meters.', 'The abyss.',
  'The water is almost freezing, and the pressure could crush you like',
  'a soda can.',
  'At 8,300 meters, the deepest fish ever filmed drifts past, and it can survive pressure that would instantly kill',
  'you.',
  'And then, after almost four hours of sinking, you hit the floor.',
  'Almost 11,000 meters, the challenger deep.',
  'Down here, the water pushes on you with the weight of 50 jumbo jets.',
  "And here's the craziest part.",
  'We have better maps of Mars than of the bottom of our own ocean.',
];

test('her exact sea captions are one underwater world, darkening, no beige/worker/chart', () => {
  const a = analyzeWorld(SEA23);
  assert.equal(a.world, 'underwater');
  const bgs: string[] = [];
  SEA23.forEach((c, i) => {
    const r = sentenceIllustrationElements(c, i, `s${i}`, 0, '16:9', { captions: SEA23, index: i });
    assert.equal(r.world, 'underwater', `${i} ${r.family}`);
    assert.ok(!/worker|chart/.test(r.family), r.family);
    bgs.push(r.background);
    const names = r.elements.flatMap(e => e.vectorGraphic?.paths.map(p => p.name) ?? []).join(' ');
    // Rich layered scene (owner 2026-12-23): quiet place background +
    // midground depth + multiple logical objects, no scatter. Clean
    // never meant an empty single-colour field with one object.
    assert.match(names, /Place light field/, `place field scene ${i}`);
    assert.match(names, /Place (far|midground|distant|nebula)/, `depth plane scene ${i}`);
    assert.doesNotMatch(names, /Bubble|Marine snow|Caustic|Ambient/i, `no scatter scene ${i}`);
  });
  // Everest + Titanic focus present
  const all = SEA23.map((c, i) => worldComposition(c, i, true, SEA23).state?.focus);
  assert.equal(all[0], 'everest-underwater');
  assert.equal(all[10], 'titanic-wreck');
  assert.equal(all[22], 'mars-map');
});

test('fragment cues merge, complete short sentences stay', () => {
  const cues = SEA23.map((text, i) => ({ startSec: i * 3, endSec: i * 3 + 2.5, text }));
  const merged = mergeFragmentCues(cues);
  assert.equal(merged.length, 19);
  assert.ok(merged.some(c => /their back\./.test(c.text)));
  assert.ok(merged.some(c => c.text === 'Keep going.'));
  assert.equal(cueSceneSpans(cues, 69).length, 19);
});

test('model direction authoritative merged with world, named entity wins', () => {
  const local: LocalSceneDirection[] = SEA23.map((_, i) => ({
    index: i, meaning: 'm', emotion: 'wonder', intention: 'statement',
    subject: i === 10 ? 'construction worker' : 'diver sinking',
    action: 'sinks', secondary: 'the ocean floor', relation: 'toward',
    setting: 'field', style: 'flat vector', camera: 'locked',
  }));
  const rule = SEA23.map((_, i) => ({ ...local[i], subject: 'x', setting: 'underwater world, continuous journey' }));
  const merged = mergeLocalWithRule(local, rule, SEA23);
  assert.match(merged[10].subject, /Titanic/);
  // proposition survives merge and follows the named subject
  assert.match(localProposition(merged[10]), /Titanic.*sinks toward the ocean floor/);
  assert.match(merged[10].setting, /underwater/);
  assert.match(merged[10].style, /ocean/);
  // directed scene never worker
  const r = sentenceIllustrationElements(SEA23[10], 10, 'd', 0, '16:9',
    { captions: SEA23, index: 10, direction: merged[10], directions: merged });
  assert.equal(r.world, 'underwater');
});

test('other worlds instantly read: space + village not hijacked to sea', () => {
  const space = [
    'The rocket launches from Earth at dawn.', 'It enters orbit above the atmosphere.',
    'The astronaut floats weightless in the space station.', 'A satellite passes the moon.',
    'Deep space stretches beyond the planet.', 'The spacecraft travels to Mars.',
    'It lands on Mars under a pink sky.'];
  assert.equal(analyzeWorld(space).world, 'space');
  const r = sentenceIllustrationElements(space[2], 2, 'sp', 0, '16:9', { captions: space, index: 2 });
  assert.equal(r.world, 'space');
  const village = [
    'The farmer walks to the paddy field at sunrise.', 'His goat follows him along the village path.',
    'Mother cooks rice in the courtyard kitchen.', 'Children play beside the pond.',
    'Rain clouds gather over the bamboo hut.', 'The family eats together at home.'];
  const v = sentenceIllustrationElements(village[0], 0, 'v', 0, '16:9', { captions: village, index: 0 });
  assert.ok(!/underwater|ocean/.test(v.family), v.family);
});

test('caption-scene matching: sunlight gone has no sun, bleed green is green, abyss readable', () => {
  const a = analyzeWorld(SEA23);
  const focus = a.scenes.map(s => s.focus);
  assert.equal(focus[4], 'red-light-loss');
  assert.equal(focus[5], 'bleed-green');
  assert.equal(focus[8], 'sunlight-gone');
  const names = (i: number) => worldComposition(SEA23[i], i, true, SEA23)
    .composition.layers.flatMap(l => l.paths.map(p => p.name)).join(' ');
  assert.doesNotMatch(names(8), /sun disc|light shaft/i);
  assert.match(names(8), /sunlight gone darkness/);
  assert.match(names(5), /bleed green droplet/);
  assert.match(names(13), /crushed soda can/);
  assert.match(names(13), /pressure arrow/);
  assert.match(names(22), /Mars red planet/);
  assert.match(names(22), /ocean floor/);
});
