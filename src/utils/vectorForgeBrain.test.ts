import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VECTOR_FORGE_BRAIN_SUBJECTS, critiqueVectorForgeBrain, planVectorForgeBrain,
  planVectorForgeBrainPrompt, repairVectorForgeModelPlan, vectorForgeBrainKnows,
  vectorForgeBrainSubject,
} from './vectorForgeBrain';
import { compileVectorForgeDirection, vectorDirectionManifest } from './vectorDirectedDrawing';
import { generateOfflineVectorFromPrompt, planVectorPrompt } from './vectorPromptPlanner';
import { directPulseVectorGraphic } from './pulseVectorForgeProducer';
import { vectorSvg } from './vectorForge';

test('brain draws the dog that used to error: a dog is not among the 105', () => {
  const result = generateOfflineVectorFromPrompt('a dog');
  assert.ok(result.graphic.paths.length >= 15);
  assert.match(result.graphic.title, /Dog/);
  const names = result.graphic.paths.map(p => p.name).join(' ');
  for (const part of ['Body', 'Head', 'Tail', 'Near legs', 'Far legs'])
    assert.ok(names.includes(part), `dog drawing is missing ${part}`);
  assert.ok(vectorSvg(result.graphic).includes('<path'));
});

test('every brain subject decomposes, draws, compiles and passes self-critique', () => {
  assert.ok(VECTOR_FORGE_BRAIN_SUBJECTS.length >= 60);
  for (const subject of VECTOR_FORGE_BRAIN_SUBJECTS) {
    const direction = planVectorForgeBrainPrompt('a ' + subject);
    const critique = critiqueVectorForgeBrain(direction);
    assert.deepEqual(critique.issues, [], `${subject}: ${critique.issues.join('; ')}`);
    const compiled = compileVectorForgeDirection(direction);
    assert.ok(compiled.graphic.paths.length >= 10, subject);
    const manifest = vectorDirectionManifest(direction, compiled.graphic);
    assert.ok(manifest.length >= 4, subject);
    assert.ok(manifest.every(m => m.pathIds.length > 0), subject);
  }
});

test('pose, mood, colour and accessory are read from the prompt', () => {
  const plan = planVectorForgeBrain('a happy brown dog sitting with a red collar');
  assert.equal(plan.subject, 'dog');
  assert.equal(plan.pose, 'sitting');
  assert.equal(plan.mood, 'happy');
  assert.equal(plan.accessory, 'collar');
  assert.equal(plan.palette.body, '#9a6a42');
  assert.equal(plan.palette.accent, '#c84b54');
  const sitting = generateOfflineVectorFromPrompt('a dog sitting').graphic;
  const standing = generateOfflineVectorFromPrompt('a dog').graphic;
  assert.notEqual(vectorSvg(sitting), vectorSvg(standing));
  const sleeping = planVectorForgeBrain('a sleeping cat');
  assert.equal(sleeping.pose, 'sleeping');
  assert.equal(sleeping.mood, 'sleepy');
});

test('blind out-of-list subjects she never named still draw', () => {
  for (const prompt of ['a penguin', 'an octopus', 'a red umbrella', 'a bicycle', 'a mushroom', 'a flamingo', 'a seahorse', 'a cupcake']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.length >= 12, prompt);
  }
});

test('unknown subjects and mixed scenes are never substituted', () => {
  assert.equal(vectorForgeBrainKnows('a dragon'), false);
  assert.throws(() => generateOfflineVectorFromPrompt('a dragon'));
  // A 105-family subject beside a brain subject is a scene, not one drawing.
  assert.equal(vectorForgeBrainSubject('rocket with unicorn'), null);
  assert.throws(() => generateOfflineVectorFromPrompt('rocket with unicorn'));
  assert.equal(vectorForgeBrainSubject('a dog and a cat'), null);
});

test('brain subjects compose with 105-family subjects in one scene', () => {
  const g = generateOfflineVectorFromPrompt('a dog and a tree').graphic;
  assert.equal(g.groups?.length, 2);
  const names = g.paths.map(p => p.name).join(' ');
  assert.ok(names.includes('Object 1: Body'));
});

test('PulseCut can call the brain for scene subjects, English and Bengali', () => {
  const en = directPulseVectorGraphic({ caption: 'The dog waited by the gate all morning.', durationSec: 4 });
  assert.ok(en);
  assert.equal(en.subject, 'dog');
  assert.ok(en.graphic.paths.length >= 15);
  assert.ok(en.manifest.length >= 4);
  const bn = directPulseVectorGraphic({ caption: 'কুকুরটা দরজার পাশে বসে ছিল।', durationSec: 4 });
  assert.ok(bn);
  assert.equal(bn.subject, 'dog');
  const umb = directPulseVectorGraphic({ caption: 'She opened her umbrella against the rain.', durationSec: 3 });
  assert.ok(umb);
  assert.equal(umb.subject, 'umbrella');
});

test('shared-model plan is repaired, never trusted blindly', () => {
  const good = repairVectorForgeModelPlan(
    { subject: 'dog', pose: 'running', mood: 'happy', accessory: 'scarf', palette: { body: '#4379c8', accent: '#e8a83c' }, parts: ['body', 'head', 'tail'] },
    'a dog');
  assert.equal(good.pose, 'running');
  assert.equal(good.accessory, 'scarf');
  assert.equal(good.palette.body, '#4379c8');
  // Model tries to change the subject / invent colours: rule brain wins.
  const bad = repairVectorForgeModelPlan(
    { subject: 'dragon', pose: 'flying', mood: 'happy', palette: { body: 'red', accent: '#fff' }, parts: [] },
    'a dog');
  assert.equal(bad.subject, 'dog');
  assert.equal(bad.pose, 'standing');
  assert.match(bad.palette.body, /^#[\da-f]{6}$/);
  assert.equal(repairVectorForgeModelPlan(null, 'a cat').subject, 'cat');
  assert.equal(repairVectorForgeModelPlan('nonsense', 'a cat').subject, 'cat');
});

test('existing 105-family prompts are untouched by the brain', () => {
  const direction = planVectorPrompt('A red rocket with flame and porthole');
  assert.match(direction.title, /Rocket/);
  assert.equal(vectorForgeBrainKnows('A red rocket with flame and porthole'), false);
  assert.equal(vectorForgeBrainKnows('an elephant'), false);
});

test('round 2: insect and vehicle families draw blind subjects', () => {
  for (const prompt of ['a crocodile', 'a spider', 'an ant', 'a ladybug', 'a dragonfly', 'a bus', 'a helicopter', 'a truck']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.length >= 14, prompt);
    assert.deepEqual(critiqueVectorForgeBrain(planVectorForgeBrainPrompt(prompt)).issues, [], prompt);
  }
  assert.ok(VECTOR_FORGE_BRAIN_SUBJECTS.length >= 78);
  // 105-family subjects stay with the 105 planner, never duplicated.
  for (const prompt of ['an elephant', 'a giraffe', 'a monkey', 'a butterfly', 'a bee', 'a train'])
    assert.equal(vectorForgeBrainKnows(prompt), false, prompt);
});

test('round 2: accessory colour does not recolour the body', () => {
  const plan = planVectorForgeBrain('a happy dog sitting with a red collar');
  assert.notEqual(plan.palette.body, '#c84b54');
  assert.equal(plan.palette.accent, '#c84b54');
  const mug = generateOfflineVectorFromPrompt('a mug with a bow').graphic;
  assert.ok(mug.paths.some(p => p.name.startsWith('Accessory')));
});

test('round 2: PulseCut scenes stage brain subjects beside 105 subjects', async () => {
  const { directPulseVectorScene, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  const caption = 'কুকুরটা গাছের নিচে বসে ছিল, পাশে একটা ছাতা। The dog sat under the tree beside an umbrella.';
  assert.deepEqual(detectSceneSubjectsForDirector(caption), ['dog', 'tree', 'umbrella']);
  const scene = directPulseVectorScene({ caption, durationSec: 4 });
  assert.ok(scene);
  assert.deepEqual(scene.subjects.map(s => s.subject), ['dog', 'tree', 'umbrella']);
  assert.equal(scene.quality.ok, true);
  const bus = directPulseVectorScene({ caption: 'The bus stopped beside the tree and the crocodile watched from the river.', durationSec: 4 });
  assert.ok(bus);
  assert.ok(bus.subjects.some(s => s.subject === 'bus'));
  assert.ok(bus.subjects.some(s => s.subject === 'crocodile'));
  // Still honest about the one subject nobody can draw yet.
  assert.equal(directPulseVectorScene({ caption: 'astronaut and telescope under the stars', durationSec: 6 }), null);
});

test('round 3: new blind subjects draw; 105 neighbours are not duplicated', () => {
  for (const prompt of ['a koala', 'a hedgehog', 'an otter', 'a raccoon', 'a scooter', 'an ambulance']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.length >= 14, prompt);
    assert.deepEqual(critiqueVectorForgeBrain(planVectorForgeBrainPrompt(prompt)).issues, [], prompt);
  }
  assert.ok(VECTOR_FORGE_BRAIN_SUBJECTS.length >= 84);
  // Camel/deer/goat already live in the 105 families.
  for (const prompt of ['a camel', 'a deer', 'a goat'])
    assert.equal(vectorForgeBrainKnows(prompt), false, prompt);
  // Signature parts exist, not just generic bodies.
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a raccoon').includes('Head / mask'));
  assert.ok(names('a raccoon').includes('Tail / ring'));
  assert.ok(names('a hedgehog').includes('Markings / spines'));
  assert.ok(names('an ambulance').includes('Accent / cross'));
  assert.ok(names('a scooter').includes('Body / leg shield'));
  assert.ok(names('a sheep').includes('Markings / wool'));
  assert.ok(names('a buffalo').includes('Head / horn'));
  assert.ok(names('a ladybug').includes('Head / antenna'));
});

test('round 3: accessory on new families, Bengali producer aliases', async () => {
  for (const prompt of ['a koala with a red scarf', 'a raccoon with sunglasses', 'an otter with a bow',
    'a scooter with a bow', 'an ambulance with a bow', 'a hedgehog with glasses']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.some(p => p.name.startsWith('Accessory')), prompt);
  }
  const { detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  assert.deepEqual(detectSceneSubjectsForDirector('কোয়ালা আর শজারু গাছের নিচে।'), ['koala', 'hedgehog', 'tree']);
  assert.ok(detectSceneSubjectsForDirector('ভোঁদড়টা নদীতে সাঁতার কাটছে।').includes('otter'));
  assert.ok(detectSceneSubjectsForDirector('স্কুটারটা রাস্তায় চলছে।').includes('scooter'));
  assert.ok(detectSceneSubjectsForDirector('অ্যাম্বুলেন্স হাসপাতালে পৌঁছল।').includes('ambulance'));
});

test('round 3: road words do not pull a car beside a concrete vehicle', async () => {
  const { detectSceneSubjectsForDirector, directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  // "রাস্তায়" names the setting; the bus is the vehicle. No car, and
  // "stopped" must not pull a tree through the roman alias "ped".
  assert.deepEqual(
    detectSceneSubjectsForDirector('বাসটা রাস্তায় থামল, পাশে একটা কুকুর। The bus stopped and the dog waited.'),
    ['bus', 'dog']);
  assert.deepEqual(
    detectSceneSubjectsForDirector('The truck drove down the road beside the tree.'),
    ['truck', 'tree']);
  // Road alone still implies the car subject (previous behaviour).
  assert.ok(detectSceneSubjectsForDirector('The road was empty at dawn.').includes('car'));
  assert.ok(detectSceneSubjectsForDirector('রাস্তাটা ফাঁকা ছিল।').includes('car'));
  const scene = directPulseVectorScene({ caption: 'বাসটা রাস্তায় থামল, পাশে একটা কুকুর। The bus stopped and the dog waited.', durationSec: 4 });
  assert.ok(scene);
  assert.deepEqual(scene.subjects.map(s => s.subject), ['bus', 'dog']);
});

test('round 3: two brain subjects and night/rain/sunset scene variants', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const pair = directPulseVectorScene({ caption: 'The fox and the rabbit met beside the tree.', durationSec: 4 });
  assert.ok(pair);
  assert.deepEqual(pair.subjects.map(s => s.subject), ['fox', 'rabbit', 'tree']);
  assert.equal(pair.quality.ok, true, pair.quality.issues.join('; '));
  const night = directPulseVectorScene({ caption: 'রাতে পেঁচাটা গাছে বসে ছিল, পাশে কুকুর। The owl and the dog at night by the tree.', durationSec: 4 });
  assert.ok(night);
  assert.equal(night.variant, 'night');
  assert.ok(night.subjects.some(s => s.subject === 'owl'));
  const rain = directPulseVectorScene({ caption: 'বৃষ্টিতে ছাতা হাতে কুকুরটা দাঁড়িয়ে। The dog stood in the rain beside an umbrella.', durationSec: 4 });
  assert.ok(rain);
  assert.equal(rain.variant, 'monsoon');
  assert.ok(rain.subjects.some(s => s.subject === 'dog'));
  const sunset = directPulseVectorScene({ caption: 'সন্ধ্যায় শিয়াল আর খরগোশ মাঠে। The fox and the rabbit at sunset in the field.', durationSec: 4 });
  assert.ok(sunset);
  assert.equal(sunset.variant, 'sunset');
  assert.ok(sunset.subjects.some(s => s.subject === 'fox'));
  assert.ok(sunset.subjects.some(s => s.subject === 'rabbit'));
});

test('round 4: new blind subjects draw; hot air balloon stays 105', () => {
  for (const prompt of ['a beaver', 'a skunk', 'a sloth', 'an armadillo', 'a tractor', 'a fire truck']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.length >= 14, prompt);
    assert.deepEqual(critiqueVectorForgeBrain(planVectorForgeBrainPrompt(prompt)).issues, [], prompt);
  }
  assert.ok(VECTOR_FORGE_BRAIN_SUBJECTS.length >= 90);
  // Hot air balloon already lives in the 105 families: not duplicated.
  assert.equal(vectorForgeBrainKnows('a hot air balloon'), false);
  assert.equal(vectorForgeBrainKnows('a balloon'), false);
  // "fire truck" is its own subject, never plain truck; the contained
  // alias must not read as a second subject (same for koala bear).
  assert.equal(planVectorForgeBrain('a fire truck').subject, 'fire truck');
  assert.equal(planVectorForgeBrain('a koala bear').subject, 'koala');
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a beaver').includes('Head / teeth'));
  assert.ok(names('a skunk').includes('Markings / back stripe'));
  assert.ok(names('a sloth').includes('Head / eye mask'));
  assert.ok(names('an armadillo').includes('Markings / shell band'));
  assert.ok(names('a tractor').includes('Wheels / tread'));
  assert.ok(names('a fire truck').includes('Detail / ladder rung'));
  assert.ok(names('a koala').includes('Markings / eucalyptus leaf'));
});

test('round 4: pose and colour depth', async () => {
  assert.equal(planVectorForgeBrain('a koala sitting').pose, 'sitting');
  assert.equal(planVectorForgeBrain('an otter swimming').pose, 'swimming');
  assert.ok(generateOfflineVectorFromPrompt('an otter swimming').graphic.paths
    .some(p => p.name === 'Markings / water'));
  assert.equal(planVectorForgeBrain('a raccoon sitting').pose, 'sitting');
  // Colour words recolour vehicles, body first.
  assert.equal(planVectorForgeBrain('a red scooter').palette.body, '#c84b54');
  assert.equal(planVectorForgeBrain('a blue tractor').palette.body, '#4379c8');
  // Caption colour reaches the single graphic too, English + Bengali.
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const caption of ['A red scooter sped down the road.', 'লাল স্কুটারটা রাস্তায় চলছে।']) {
    const g = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(g, caption);
    assert.equal(g.subject, 'scooter');
    assert.ok(g.graphic.paths.some(p => p.name.startsWith('Body') && p.fill === '#c84b54'), caption);
  }
});

test('round 4: scenes brain + 105, count, Bengali aliases, black tires', async () => {
  const { directPulseVectorScene, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  const amb = directPulseVectorScene({ caption: 'The ambulance arrived at the hospital.', durationSec: 4 });
  assert.ok(amb);
  assert.deepEqual(amb.subjects.map(s => s.subject), ['ambulance', 'hospital']);
  const sco = directPulseVectorScene({ caption: 'The scooter passed the rickshaw on the road.', durationSec: 4 });
  assert.ok(sco);
  assert.deepEqual(sco.subjects.map(s => s.subject), ['scooter', 'rickshaw']);
  // Count: two koalas, and the count must not bleed onto the tree.
  const pair = directPulseVectorScene({ caption: 'Two koalas sat under the tree.', durationSec: 4 });
  assert.ok(pair);
  assert.deepEqual(pair.subjects.map(s => s.subject), ['koala', 'koala', 'tree']);
  const pairBn = directPulseVectorScene({ caption: 'দুটি কোয়ালা গাছের নিচে বসে ছিল।', durationSec: 4 });
  assert.ok(pairBn);
  assert.deepEqual(pairBn.subjects.map(s => s.subject), ['koala', 'koala', 'tree']);
  // Bengali/Hindi aliases for the round-4 subjects.
  assert.ok(detectSceneSubjectsForDirector('ট্রাক্টরটা মাঠে চলছে।').includes('tractor'));
  assert.ok(detectSceneSubjectsForDirector('দমকল গাড়ি এলো।').includes('fire truck'));
  assert.ok(detectSceneSubjectsForDirector('বিভারটা নদীর পাশে।').includes('beaver'));
  assert.ok(detectSceneSubjectsForDirector('श्लॉथ पेड़ पर लटका था।').includes('sloth') ||
    detectSceneSubjectsForDirector('स्लॉथ पेड़ पर लटका था।').includes('sloth'));
  // Scene recolour never turns black tires into brown discs.
  const sunset = directPulseVectorScene({ caption: 'The bus stopped beside the tree at sunset.', durationSec: 4 });
  assert.ok(sunset);
  const bus = sunset.subjects.find(s => s.subject === 'bus');
  assert.ok(bus);
  const tires = bus.production.graphic.paths.filter(p => /\btire\b/i.test(p.name));
  assert.ok(tires.length >= 2);
  assert.ok(tires.every(p => p.fill === '#26303f'), tires.map(p => p.fill).join(','));
});

test('round 5: flaw repairs are real geometry, not renames', () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name);
  const svg = (prompt: string) => vectorSvg(generateOfflineVectorFromPrompt(prompt).graphic);
  // Sheep curls: many layered C-spirals, no stamped arc rows.
  assert.ok(names('a sheep').filter(n => n === 'Markings / wool curl').length >= 14);
  // Scooter vent is slats on a panel; the pale moon oval is gone.
  assert.ok(names('a scooter').includes('Detail / vent slat'));
  assert.ok(!names('a scooter').includes('Detail / side vent'));
  // Raccoon sitting holds an acorn, paws together, front-on.
  assert.ok(names('a raccoon sitting').includes('Markings / acorn'));
  assert.notEqual(svg('a raccoon sitting'), svg('a raccoon'));
  // Koala sleeping is curled on the branch, not the awake pose.
  assert.ok(names('a sleeping koala').includes('Markings / breath'));
  assert.notEqual(svg('a sleeping koala'), svg('a koala'));
  // Hedgehog: dark spine strokes dominate, pale tips are the minority.
  const hedge = generateOfflineVectorFromPrompt('a hedgehog').graphic.paths;
  const dark = hedge.filter(p => p.name === 'Markings / spine stroke').length;
  const tips = hedge.filter(p => p.name === 'Markings / spine tip').length;
  assert.ok(dark >= 24 && tips > 0 && tips < dark * 0.6, `dark ${dark} tips ${tips}`);
});

test('round 5: blind subjects gorilla, rhinoceros, toucan, bat, police car, ice cream van', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a gorilla').includes('Near legs / knuckle'));
  assert.ok(names('a gorilla').includes('Markings / silver saddle'));
  assert.ok(names('a rhinoceros').includes('Head / horn'));
  assert.ok(names('a toucan').includes('Head / beak tip'));
  assert.ok(names('a toucan').includes('Body / throat bib'));
  assert.ok(names('a bat').includes('Wing / fold'));
  assert.ok(names('a bat flying').includes('Wing / finger'));
  assert.ok(names('a police car').includes('Accent / badge'));
  assert.ok(names('a police car').includes('Accent / siren red'));
  // The van is a vehicle with a hatch — never an ice cream cone.
  assert.ok(names('an ice cream van').includes('Detail / hatch'));
  assert.equal(planVectorForgeBrain('an ice cream van').subject, 'ice cream van');
  assert.equal(planVectorForgeBrain('an ice cream').subject, 'icecream');
  // Bengali/Hindi captions reach them through the producer.
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['গরিলাটা জঙ্গলে হাঁটছে।', 'gorilla'], ['গণ্ডারটা মাঠে দাঁড়িয়ে।', 'rhinoceros'],
    ['টুকানটা ডালে বসে।', 'toucan'], ['বাদুড়টা গাছে ঝুলছে।', 'bat'],
    ['পুলিশের গাড়ি এলো।', 'police car'], ['আইসক্রিম ভ্যানটা মোড়ে দাঁড়িয়ে।', 'ice cream van'],
    ['चमगादड़ पेड़ पर लटका था।', 'bat'], ['पुलिस गाड़ी आई।', 'police car'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    const g = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(g, caption);
    assert.equal(g.subject, subject, caption);
  }
});

test('round 5: pose depth — beaver swimming, skunk alert, count+colour, three-subject scene', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a beaver swimming').pose, 'swimming');
  assert.ok(names('a beaver swimming').includes('Markings / water'));
  assert.ok(names('a beaver swimming').includes('Detail / stick'));
  assert.equal(planVectorForgeBrain('an alert skunk').pose, 'alert');
  assert.ok(names('an alert skunk').includes('Near legs / raised front'));
  assert.ok(names('a skunk with tail raised').includes('Tail / alert arc'));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  // Count + colour together, Bengali: two red scooters.
  const pair = directPulseVectorScene({ caption: 'দুটি লাল স্কুটার রাস্তায় চলছে।', durationSec: 4 });
  assert.ok(pair);
  assert.deepEqual(pair.subjects.map(s => s.subject), ['scooter', 'scooter']);
  for (const s of pair.subjects)
    assert.ok(s.production.graphic.paths.some(p => p.name.startsWith('Body') && p.fill === '#c84b54'));
  // Three subjects: brain vehicle + brain animal + 105 place,
  // through the producer scene and the planner prompt alike.
  const three = directPulseVectorScene({ caption: 'A red scooter and a koala near the lighthouse.', durationSec: 4 });
  assert.ok(three);
  assert.deepEqual(three.subjects.map(s => s.subject), ['scooter', 'koala', 'lighthouse']);
  const planned = generateOfflineVectorFromPrompt('a red scooter and a koala and a lighthouse').graphic;
  assert.equal(planned.groups?.length, 3);
});

test('round 5: accessories on the new families sit on the subject', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['a sloth with a bow', 'a sloth with a scarf', 'a sloth with glasses',
    'a beaver with a bow', 'a beaver with a scarf', 'a beaver with glasses',
    'a tractor with a bow', 'a tractor with a scarf', 'a tractor with glasses'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  // Tractor glasses centre on the cab glass (left half), not the wheel.
  const lenses = paths('a tractor with glasses').filter(p => p.name === 'Accessory / lens');
  assert.equal(lenses.length, 2);
  for (const lens of lenses) {
    const cx = lens.nodes.reduce((a, n) => a + n.x, 0) / lens.nodes.length;
    assert.ok(cx < 500, `lens centre ${cx}`);
  }
  // Sloth bow is visible red, not cream-on-cream.
  assert.ok(paths('a sloth with a bow').some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
});
