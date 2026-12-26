import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentenceIllustrationElements } from './sentenceIllustration';
import { planPulseEngineInstructions, validatePulseEnginePlan } from './pulseEngineContract';

/**
 * Style follows the script (owner 2026-12-22): tech/news/product/
 * launch/comparison/pricing/benchmark scripts route to vertical
 * typographic motion graphics; illustration/world scripts must be
 * completely untouched by that routing.
 */

// Original wording, modelled on an AI model launch announcement:
// launch + features + benchmark numbers + comparison + pricing tiers.
const LAUNCH = [
  'Today we are launching Nova 2, our fastest AI model ever, and it changes what a small team can ship.',
  'Nova 2 reads a 200K token context window, writes production code, and reasons through multi-step problems.',
  'On the headline benchmark it scores 87 percent, up from 71 percent for the previous model.',
  'That is 2.4 times faster than Nova 1, at half the latency, with 40 percent fewer errors.',
  'Compared with the leading rival model, Nova 2 wins on speed, accuracy, and price per million tokens.',
  'Pricing is simple: the Starter plan is $9 per month, Pro is $29 per month, and Team is $79 per month.',
  'Every plan includes the API, unlimited projects, priority support, and usage analytics.',
  'Nova 2 is available now on web, iOS, and Android — upgrade today and feel the difference.',
];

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

const VILLAGE = [
  'In our village the mornings begin before the sun, with smoke rising from the clay stoves.',
  'My grandmother carried water from the pond every day and still found time to laugh with the neighbours.',
  'When the rains failed that year, the fields cracked and everyone worried quietly at night.',
  'But the old mango tree by the path gave shade to children, goats, and tired farmers alike.',
  'She said a home is not made of walls, it is made of the people who wait for you at dusk.',
  'Even now, far from that village, I hear the evening bells and my heart feels heavy and warm.',
];

const CLEAN = [
  "There's a beautiful word that corporations have become particularly fond of.", 'Clean.', 'Clean energy',
  'clean technology', 'clean transportation', 'a clean future.', 'Put that word beside a product',
  'paint the advertisement green', 'show a few mountains in the background',
  'and suddenly an industrial corporation', 'a guardian of nature.', 'But I have a question.', 'Clean where?',
];

const build = (script: string[], aspect: '9:16' | '16:9' = '9:16') =>
  script.map((s, i) =>
    sentenceIllustrationElements(s, i, `t${i}`, 0, aspect, { captions: script, index: i }));

test('launch/pricing/benchmark script routes every scene to typographic motion graphics', () => {
  const scenes = build(LAUNCH);
  scenes.forEach((r, i) => {
    assert.ok(r.family.startsWith('typographic-'),
      `scene ${i} family "${r.family}" should be typographic for a launch script`);
    assert.ok(r.elements.length > 0, `scene ${i} should have typographic elements`);
    assert.equal(r.world, undefined, `scene ${i} should not claim a world`);
  });
});

test('typographic scenes surface the all-engines plan; other styles do not', () => {
  for (const r of build(LAUNCH)) {
    assert.ok(r.enginePlan, 'typographic scene should carry an enginePlan');
    const engines:string[]=r.enginePlan.operations.map(e=>e.operation);
    assert.deepEqual(r.enginePlan.engines.map(e=>e.engine),['PulseCut','VectorForge','VoxScore','KinetiFoley']);
    for (const expected of ['kinetic-type','scene-composition','captions','layer-motion','camera-framing','color-grade','audio-mix','vector-illustration','music-source','foley-source']) {
      assert.ok(engines.includes(expected), `enginePlan should include ${expected} (got ${engines})`);
    }
    assert.ok(r.enginePlan.engines.every(e => e.role.length > 0), 'every engine states its role');
  }
  for (const r of [...build(SEA, '16:9'), ...build(VILLAGE), ...build(CLEAN, '16:9')]) {
    assert.equal(r.enginePlan, undefined, 'non-typographic scenes carry no enginePlan');
  }
});

test('typographic scenes keep the camera locked — motion comes from the elements', () => {
  for (const r of build(LAUNCH)) {
    assert.equal(r.cameraMotion, undefined);
  }
});

test('sea-depth script keeps its underwater world families, unchanged', () => {
  const scenes = build(SEA, '16:9');
  scenes.forEach((r, i) => {
    assert.ok(!r.family.startsWith('typographic-'),
      `sea scene ${i} must not be typographic (got "${r.family}")`);
    assert.equal(r.world, 'underwater', `sea scene ${i} world`);
    assert.ok(r.family.startsWith('world-underwater-'),
      `sea scene ${i} family "${r.family}" should stay a world family`);
  });
});

test('village/emotional script is not typographic', () => {
  for (const [i, r] of build(VILLAGE).entries()) {
    assert.ok(!r.family.startsWith('typographic-'),
      `village scene ${i} must not be typographic (got "${r.family}")`);
  }
});

test('clean-word script is not typographic (regression)', () => {
  const scenes = build(CLEAN, '16:9');
  scenes.forEach((r, i) => {
    assert.ok(!r.family.startsWith('typographic-'),
      `clean scene ${i} must not be typographic (got "${r.family}")`);
  });
  assert.equal(scenes[12].family, 'clean-where');
});

test('contract: typographic script tags every engine instruction, still 11 engines / one primary', () => {
  const plan = planPulseEngineInstructions(LAUNCH);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  assert.ok(plan.instructions.length > 0);
  for (const ins of plan.instructions) {
    assert.equal(ins.payload.style, 'typographic', `${ins.id} should carry the typographic style`);
    const typo = ins.payload.typographic as {
      template: string; camera: string; captionTemplate: string;
      engines: { engine: string; role: string }[];operations:{operation:string;engine:string;role:string}[];
    };
    assert.ok(typo.template.length > 0, `${ins.id} template`);
    assert.equal(typo.camera, 'locked');
    assert.equal(typo.captionTemplate, 'karaoke-pill');
    assert.equal(typo.engines.length,4);assert.ok(typo.operations.length>=10,`${ins.id} should list selected operations`);
  }
  // Selection by script need, not a fixed subset: evidence joins only
  // where figures carry the scene, documentary only on news/launch.
  const engineSets = LAUNCH.map((_, i) => {
    const ins = plan.instructions.find(x => x.segmentIndex === i)!;
    return (ins.payload.typographic as {operations:{operation:string}[]}).operations.map(e=>e.operation);
  });
  assert.ok(engineSets.some(s => s.includes('evidence')));
  assert.ok(engineSets.some(s => !s.includes('evidence')));
  assert.ok(engineSets.some(s => s.includes('documentary')));
  // No 12th engine: typographic-director is a sub-module direction.
  assert.ok(plan.instructions.every(i => i.engine !== ('typographic-director' as never)));
});

test('contract: non-typographic scripts carry no typographic tag', () => {
  for (const script of [SEA, VILLAGE, CLEAN]) {
    const plan = planPulseEngineInstructions(script);
    assert.deepEqual(validatePulseEnginePlan(plan), []);
    assert.ok(plan.instructions.every(i => i.payload.style !== 'typographic'));
    assert.ok(plan.instructions.every(i => !('typographic' in i.payload)));
  }
});

test('a short script never routes typographic (whole-script detection needs 3+ captions)', () => {
  const short = LAUNCH.slice(0, 2);
  for (const r of build(short)) {
    assert.ok(!r.family.startsWith('typographic-'));
  }
});
