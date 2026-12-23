import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorld, qcWorldJourney, worldComposition } from './sentenceWorld';
import { sentenceIllustrationElements } from './sentenceIllustration';

const SEA = [
  'At the sunlit surface of the open ocean, drifting plankton turn daylight into food for almost everything below.',
  'Fifty metres down, a sea turtle glides over a coral reef while schools of small fish flicker between the branches.',
  'At two hundred metres the blue light fades, and the warm world of the reef gives way to the cold twilight zone.',
  'Five hundred metres down, lanternfish flash rows of tiny lights along their bellies to hide their shadows from hunters underneath.',
  'A thousand metres down there is no sunlight at all, so an anglerfish dangles its own glowing lure in the permanent darkness.',
  'Two thousand metres down, a sperm whale dives through black water hunting giant squid far below the reach of any net.',
  'Near three thousand metres, black smokers pour superheated water from cracks in the seabed, and white crabs crowd around the vents.',
  'Four thousand metres down, the abyssal plain is a silent desert of mud where sea cucumbers crawl slowly through fallen snow of dead plankton.',
  'Almost eleven thousand metres down in the Mariana Trench, pressure that would crush a submarine still cannot stop pale amphipods from scavenging in the deepest dark on Earth.',
];
const CLEAN = [
  "There's a beautiful word that corporations have become particularly fond of.", 'Clean.', 'Clean energy',
  'clean technology', 'clean transportation', 'a clean future.', 'Put that word beside a product',
  'paint the advertisement green', 'show a few mountains in the background',
  'and suddenly an industrial corporation', 'a guardian of nature.', 'But I have a question.', 'Clean where?',
];

test('sea-depth script is one underwater world journey, not word-by-word', () => {
  const a = analyzeWorld(SEA);
  assert.equal(a.world, 'underwater');
  assert.deepEqual(qcWorldJourney(SEA), []);
  const ts = a.scenes.map(s => s.t);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] >= ts[i - 1], `t monotonic ${ts}`);
  const lights = a.scenes.map(s => s.modifiers.light);
  for (let i = 1; i < lights.length; i++) assert.ok(lights[i] < lights[i - 1], `light fades ${lights}`);
  SEA.forEach((s, i) => {
    const r = sentenceIllustrationElements(s, i, `sea${i}`, 0, '16:9', { captions: SEA, index: i });
    assert.equal(r.world, 'underwater');
    assert.ok(r.elements.length >= 2); // clean composition
    assert.ok(!r.elements.some(e => e.loopAnimation === 'pulse'), 'no generic pulse');
  });
});

test('clean script is not hijacked by world model', () => {
  assert.equal(analyzeWorld(CLEAN).world, null);
  const fams = CLEAN.map((s, i) =>
    sentenceIllustrationElements(s, i, 'c', 0, '16:9', { captions: CLEAN, index: i }).family);
  assert.equal(fams[12], 'clean-where');
});

const SEA_HEROES = [
  'If you dropped Mount Everest into the deepest ocean trench, its peak would still be underwater.',
  'At 30 meters, red light is already gone and you would bleed green.',
  'At 300 meters, you pass the deepest dive any human has made with a tank on their back.',
  'At 1000 meters, glowing creatures make their own light in the dark ocean.',
  'At 3,800 meters, the Titanic is still resting in the dark on the seabed.',
  'At 6,000 meters, the abyss pressure could crush you like a soda can.',
  'Almost 11,000 meters, the challenger deep, you hit the floor of the trench.',
  'Down here, the water pushes on you with the weight of 50 jumbo jets.',
  'We have better maps of Mars than of the bottom of our own ocean.',
];

test('sea heroes instantly read: identifying parts present, glowing creatures not diver', () => {
  const a = analyzeWorld(SEA_HEROES);
  assert.equal(a.world, 'underwater');
  assert.deepEqual(a.scenes.map(s => s.focus), [
    'everest-underwater', 'red-light-loss', 'diver-depth', 'glowing-creatures',
    'titanic-wreck', 'abyss-pressure', 'challenger-deep', 'jumbo-weight', 'mars-map',
  ]);
  const names = SEA_HEROES.map((c, i) => {
    const comp = worldComposition(c, i, true, SEA_HEROES).composition;
    // Abyss background is lifted blue, never near-black.
    const lum = parseInt(comp.background.slice(1, 3), 16)
      + parseInt(comp.background.slice(3, 5), 16) + parseInt(comp.background.slice(5, 7), 16);
    assert.ok(lum > 90, `bg not near-black scene ${i}: ${comp.background}`);
    return comp.layers.flatMap(l => l.paths.map(p => p.name)).join(' | ');
  });
  assert.match(names[0], /Everest snow cap/); assert.match(names[0], /Everest rock strata/);
  assert.match(names[1], /red light shaft/); assert.match(names[1], /green light shaft/); assert.match(names[1], /blue light shaft/); assert.match(names[1], /red fish in sunlight/); assert.match(names[1], /same fish colour lost/);
  assert.match(names[2], /diver leg near/); assert.match(names[2], /diver arm near/);
  assert.match(names[2], /diver fin near/); assert.match(names[2], /diver fin far/);
  assert.match(names[2], /diver mask/); assert.match(names[2], /diver tank/); assert.match(names[2], /diver head/);
  assert.match(names[3], /glowing jellyfish bell/); assert.match(names[3], /glow fish body/);
  assert.doesNotMatch(names[3].split('Subject')[0], /diver torso/);
  for (let f = 0; f < 4; f++) assert.match(names[4], new RegExp(`Titanic funnel ${f}(?! cap)`));
  assert.match(names[4], /Titanic hull/); assert.match(names[4], /Titanic porthole row 6/); assert.match(names[4], /Titanic debris boiler/);
  assert.match(names[6], /trench wall left/); assert.match(names[6], /trench wall right/);
  assert.match(names[6], /submersible hull/); assert.match(names[6], /submersible light beam/);
  assert.match(names[7], /jumbo jet fuselage/); assert.match(names[7], /jumbo jet wing/);
  assert.match(names[7], /jumbo jet tail fin/); assert.match(names[7], /jumbo jet cabin porthole 5/);
  assert.match(names[7], /jumbo weight streak 2/);
  assert.match(names[8], /Mars red planet/); assert.match(names[8], /Mars crater floor 2/);
  assert.doesNotMatch(names[8], /map grid|dashed|question/); assert.match(names[8], /ocean floor dark sediment/);
});

test('space scene subject follows the caption, not only the journey', () => {
  const caps = ['The rocket launches from Earth before dawn.',
    'The astronaut floats weightless inside the station.',
    'A satellite passes the moon in silence.',
    'Solar panels turn slowly toward the sun.',
    'The spacecraft travels onward toward Mars.',
    'Earth becomes a small blue light behind them.'];
  const a = analyzeWorld(caps);
  assert.equal(a.world, 'space');
  assert.deepEqual(a.scenes.map(s => s.subject.kind),
    ['rocket', 'astronaut', 'satellite', 'satellite', 'rocket', 'rocket']);
});
