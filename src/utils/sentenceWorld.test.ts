import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorld, qcWorldJourney } from './sentenceWorld';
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
