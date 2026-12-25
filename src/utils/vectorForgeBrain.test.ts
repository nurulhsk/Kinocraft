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
  // Sheep curls: layered C-spirals, no stamped arc rows. Round 6
  // thinned them (round 5 read as scribble): calm space between.
  const curls = names('a sheep').filter(n => n === 'Markings / wool curl').length;
  assert.ok(curls >= 8 && curls <= 12, `curls ${curls}`);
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

test('round 6: blind subjects cheetah, leopard, red panda, meerkat, cement mixer, excavator, hot dog cart', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a cheetah').includes('Head / tear line'));
  assert.ok(names('a leopard').includes('Markings / rosette'));
  assert.equal(planVectorForgeBrain('a red panda').subject, 'red panda');
  assert.ok(names('a red panda').includes('Head / face mask'));
  assert.ok(names('a meerkat').includes('Head / eye patch'));
  assert.ok(names('a cement mixer').includes('Body / drum'));
  assert.ok(names('an excavator').includes('Detail / bucket'));
  assert.ok(names('a hot dog cart').includes('Accent / umbrella'));
  // The cart is a cart — never a dog.
  assert.equal(planVectorForgeBrain('a hot dog cart').subject, 'hot dog cart');
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['চিতাটা দৌড়াচ্ছে।', 'cheetah'], ['চিতাবাঘটা গাছে বসে।', 'leopard'],
    ['লাল পান্ডাটা বাঁশ খাচ্ছে।', 'red panda'], ['মিরক্যাটটা পাহারা দিচ্ছে।', 'meerkat'],
    ['জলহস্তীটা সাঁতার কাটছে।', 'hippo'], ['সিমেন্ট মিক্সারটা রাস্তায়।', 'cement mixer'],
    ['এক্সকাভেটরটা মাটি খুঁড়ছে।', 'excavator'], ['হট ডগ কার্টটা মোড়ে।', 'hot dog cart'],
    ['लाल पांडा बैठा था।', 'red panda'], ['दरियाई घोड़ा तैरता था।', 'hippo'],
    ['चीता दौड़ता था।', 'cheetah'], ['तेंदुआ पेड़ पर बैठा था।', 'leopard'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    const g = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(g, caption);
    assert.equal(g.subject, subject, caption);
  }
});

test('round 6: pose depth — gorilla chest-beating, bat sleeping, toucan flying, hippo swimming', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a gorilla chest-beating').pose, 'chest-beating');
  assert.ok(names('a gorilla chest-beating').includes('Markings / drum arc'));
  assert.ok(names('a gorilla chest-beating').includes('Head / open mouth'));
  assert.equal(planVectorForgeBrain('a sleeping bat').pose, 'sleeping');
  assert.ok(names('a sleeping bat').includes('Markings / breath'));
  assert.ok(names('a sleeping bat').includes('Wing / wrap seam'));
  assert.notEqual(names('a sleeping bat'), names('a bat'));
  assert.ok(names('a toucan flying').includes('Wing / far'));
  assert.ok(names('a toucan').includes('Legs / perch'));
  assert.equal(planVectorForgeBrain('a hippo swimming').pose, 'swimming');
  assert.ok(names('a hippo swimming').includes('Markings / water'));
  // Bengali captions carry the pose into the drawing.
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  assert.ok(directPulseVectorGraphic({ caption: 'গরিলাটা বুক চাপড়াচ্ছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /drum arc/.test(p.name)));
  assert.ok(directPulseVectorGraphic({ caption: 'ঘুমন্ত বাদুড়টা ডালে ঝুলছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /breath/.test(p.name)));
  assert.ok(directPulseVectorGraphic({ caption: 'জলহস্তীটা নদীতে সাঁতার কাটছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /water/.test(p.name)));
});

test('round 6: planner count words place copies side by side, 105 intact', () => {
  const two = generateOfflineVectorFromPrompt('two elephants').graphic;
  assert.equal(two.groups?.length, 2);
  const three = generateOfflineVectorFromPrompt('three red scooters').graphic;
  assert.equal(three.groups?.length, 3);
  assert.ok(three.paths.some(p => p.fill === '#c84b54'));
  assert.equal(generateOfflineVectorFromPrompt('a pair of rabbits').graphic.groups?.length, 2);
  assert.equal(generateOfflineVectorFromPrompt('two trees').graphic.groups?.length, 2);
  assert.equal(generateOfflineVectorFromPrompt('two houses').graphic.groups?.length, 2);
  // Single subjects and scenes keep their exact behaviour.
  assert.match(generateOfflineVectorFromPrompt('an elephant').graphic.title, /Elephant/);
  assert.equal(generateOfflineVectorFromPrompt('a red scooter and a koala and a lighthouse').graphic.groups?.length, 3);
});

test('round 6: long detailed prompts recognise brain subjects in the staged path', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const long = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground a friendly gorilla stands beside a tall tree while a toucan sits on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  assert.ok(long.length > 200);
  const staged = extractStagedSubjects(long).map(s => s.subject);
  for (const subject of ['gorilla', 'toucan', 'scooter', 'tree', 'house'])
    assert.ok(staged.includes(subject), `staged missing ${subject}: ${staged.join(',')}`);
  const graphic = generateOfflineVectorFromPrompt(long).graphic;
  assert.ok(graphic.paths.some(p => /knuckle/i.test(p.name)), 'gorilla drawn');
  assert.ok(graphic.paths.some(p => /beak tip/i.test(p.name)), 'toucan drawn');
  assert.ok(graphic.paths.some(p => /leg shield/i.test(p.name)), 'scooter drawn');
  assert.ok(graphic.paths.some(p => /seat/i.test(p.name)), 'scooter detail kept in staged scene');
  // One brain subject inside long prose draws, accessory included.
  const single = 'Create a polished detailed vector illustration with clean flat shapes and a calm cream background showing one cheerful red panda wearing a small blue scarf sitting among soft green leaves and gentle morning light with plenty of empty space around the subject for a story cover.';
  const drawn = generateOfflineVectorFromPrompt(single).graphic;
  assert.match(drawn.title, /Red panda/);
  assert.ok(drawn.paths.some(p => p.name === 'Accessory / scarf' && p.fill === '#4379c8'));
});

test('round 6: accessories on gorilla/bat/toucan/police car/ice cream van, scarf colour from caption', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['a gorilla with a bow', 'a gorilla with a scarf', 'a gorilla with glasses',
    'a bat with a bow', 'a bat with a scarf', 'a bat with glasses',
    'a toucan with a bow', 'a toucan with a scarf', 'a toucan with glasses',
    'a police car with a bow', 'a police car with a scarf', 'a police car with glasses',
    'an ice cream van with a bow', 'an ice cream van with a scarf', 'an ice cream van with glasses'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  // "লাল স্কার্ফ পরা শ্লথ": red scarf, body keeps its own colour.
  const scene = directPulseVectorScene({ caption: 'লাল স্কার্ফ পরা শ্লথটা গাছে ঝুলছে।', durationSec: 4 });
  assert.ok(scene);
  const sloth = scene.subjects.find(s => s.subject === 'sloth');
  assert.ok(sloth);
  assert.equal(sloth.production.graphic.paths.find(p => p.name === 'Accessory / chest band')?.fill, '#c84b54'); // round 7: front scarf drawn once, as the chest band
  assert.equal(sloth.production.graphic.paths.find(p => p.name === 'Body')?.fill, '#9a8a72');
  // Police car at night: light-bar wash survives the flat flatten.
  const night = directPulseVectorScene({ caption: 'রাতে পুলিশের গাড়ি রাস্তায় চলছে।', durationSec: 4 });
  assert.ok(night);
  assert.equal(night.variant, 'night');
  const police = night.subjects.find(s => s.subject === 'police car');
  assert.ok(police);
  const wash = police.production.graphic.paths.filter(p => /siren wash/.test(p.name));
  assert.equal(wash.length, 2);
  assert.ok(wash.every(p => (p.appearance?.opacity ?? 0) >= 0.4));
});

test('round 7: flaw repairs — cheetah scatter, red panda rings, gorilla scarf, toucan lens', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  // Cheetah spots: many, scattered (no shared row lines).
  const spots = paths('a cheetah').filter(p => p.name === 'Markings / spot');
  assert.ok(spots.length >= 30);
  const spotYs = spots.map(p => Math.round(p.nodes.reduce((a, n) => a + n.y, 0) / p.nodes.length / 24));
  assert.ok(new Set(spotYs).size >= 8, 'spots still in rows');
  // Red panda tail rings are pale bands, not dark stripes.
  const rings = paths('a red panda').filter(p => p.name === 'Tail / ring');
  assert.equal(rings.length, 3);
  assert.ok(rings.every(p => p.stroke === '#f2e2c8'));
  // Gorilla scarf sits at the neck under the jaw, above the arm.
  const scarf = paths('a gorilla with a red scarf').find(p => p.name === 'Accessory / scarf');
  assert.ok(scarf);
  const scarfCy = scarf.nodes.reduce((a, n) => a + n.y, 0) / scarf.nodes.length;
  assert.ok(scarfCy < 560, `scarf centre ${scarfCy} hangs on the arm`);
  assert.equal(scarf.fill, '#c84b54');
  // Silver saddle stays silver when the scarf is red.
  assert.ok(paths('a gorilla with a red scarf').some(p => /silver saddle/.test(p.name) && p.fill === '#9aa5ad'));
  // Toucan glasses have an ink lens ring over the eye-ring.
  assert.ok(paths('a toucan with glasses').some(p => p.name === 'Accessory / lens ring' && p.stroke === '#26303f'));
  // Front-facing scarf is drawn once, not twice.
  assert.equal(paths('a sloth with a red scarf').filter(p => p.name === 'Accessory / scarf tail').length, 1);
});

test('round 7: count depth — mixed counts, Bengali count, count+pose', () => {
  const mixed = generateOfflineVectorFromPrompt('two red elephants and three scooters').graphic;
  assert.equal(mixed.groups?.length, 5);
  assert.equal(generateOfflineVectorFromPrompt('দুটি হাতি').graphic.groups?.length, 2);
  const bnScooters = generateOfflineVectorFromPrompt('তিনটি লাল স্কুটার').graphic;
  assert.equal(bnScooters.groups?.length, 3);
  assert.ok(bnScooters.paths.some(p => p.fill === '#c84b54'));
  assert.equal(generateOfflineVectorFromPrompt('दो गोरिल्ला').graphic.groups?.length, 2);
  const koalas = generateOfflineVectorFromPrompt('two sleeping koalas').graphic;
  assert.equal(koalas.groups?.length, 2);
  assert.ok(koalas.paths.some(p => /breath/.test(p.name)));
  // Single subjects keep exact behaviour.
  assert.match(generateOfflineVectorFromPrompt('an elephant').graphic.title, /Elephant/);
});

test('round 7: long prompt depth — clause accessory/pose ownership, count in prose', () => {
  const long = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground a gorilla with a red scarf stands beside a tall tree while a sleeping koala rests on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  const g = generateOfflineVectorFromPrompt(long).graphic;
  // Scarf only on the gorilla (foreground), red kept.
  const scarves = g.paths.filter(p => /Accessory \/ scarf$/.test(p.name));
  assert.equal(scarves.length, 1);
  assert.match(scarves[0].name, /foreground/);
  assert.equal(scarves[0].fill, '#c84b54');
  // Gorilla is standing, not put to sleep by the koala's pose word.
  assert.ok(g.paths.some(p => /knuckle/i.test(p.name)));
  assert.ok(g.paths.some(p => /breath/.test(p.name)), 'koala sleeping');
  // Count inside long prose draws two, in the subject's own colour.
  const two = generateOfflineVectorFromPrompt('Create a polished detailed vector illustration with clean flat shapes and a calm cream background showing two gorillas standing among soft green leaves and gentle morning light with plenty of empty space around them for a story cover illustration poster.').graphic;
  assert.equal(two.groups?.length, 2);
  assert.ok(two.paths.some(p => p.name.endsWith('Body') && p.fill === '#4a4a52'));
});

test('round 7: blind subjects warthog, porcupine, chameleon, garbage truck, sewing machine, typewriter, pumpkin, corn', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a warthog').includes('Head / tusk'));
  assert.ok(names('a porcupine').includes('Markings / spines'));
  assert.ok(names('a chameleon').includes('Head / turret eye'));
  assert.equal(planVectorForgeBrain('a garbage truck').subject, 'garbage truck');
  assert.ok(names('a garbage truck').includes('Body / compactor'));
  assert.ok(names('a sewing machine').includes('Detail / needle'));
  assert.ok(names('a typewriter').includes('Detail / key'));
  assert.ok(names('a pumpkin').includes('Accent / stem'));
  assert.ok(names('a corn').includes('Detail / kernel'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['বুনো শূকরটা মাঠে দৌড়াচ্ছে।', 'warthog'], ['পর্কুপাইনটা বনে হাঁটছে।', 'porcupine'],
    ['গিরগিটিটা ডালে বসে।', 'chameleon'], ['আবর্জনার ট্রাকটা রাস্তায় চলছে।', 'garbage truck'],
    ['সেলাই মেশিনটা টেবিলে আছে।', 'sewing machine'], ['টাইপরাইটারটা টেবিলে।', 'typewriter'],
    ['কুমড়োটা ক্ষেতে পেকেছে।', 'pumpkin'], ['ভুট্টা ক্ষেতে পেকেছে।', 'corn'],
    ['जंगली सूअर खेत में था।', 'warthog'], ['गिरगिट पेड़ पर था।', 'chameleon'],
    ['कचरा ट्रक सड़क पर था।', 'garbage truck'], ['सिलाई मशीन मेज़ पर थी।', 'sewing machine'],
    ['कद्दू खेत में था।', 'pumpkin'], ['मक्का खेत में थी।', 'corn'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.equal(drawn.subject, subject, caption);
  }
  // Hedgehog keeps its Bengali name; porcupine did not steal it.
  assert.equal(directPulseVectorGraphic({ caption: 'শজারুটা বাগানে হাঁটছে।', durationSec: 4 })?.subject, 'hedgehog');
});

test('round 7: pose depth — meerkat digging, red panda climbing, cheetah sitting, excavator raised, mixer rotating, hippo yawning', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a meerkat digging').pose, 'digging');
  assert.ok(names('a meerkat digging').includes('Markings / dirt mound'));
  assert.equal(planVectorForgeBrain('a red panda climbing a branch').pose, 'climbing');
  assert.ok(names('a red panda climbing a branch').includes('Body / branch'));
  assert.ok(names('a red panda climbing a branch').includes('Tail / ring'));
  assert.equal(planVectorForgeBrain('a cheetah sitting').pose, 'sitting');
  assert.ok(names('a cheetah sitting').includes('Tail / tip'));
  assert.equal(planVectorForgeBrain('an excavator with bucket raised').pose, 'raised');
  assert.ok(names('an excavator with bucket raised').includes('Detail / bucket raised'));
  assert.equal(planVectorForgeBrain('a cement mixer with rotating drum').pose, 'rotating');
  assert.ok(names('a cement mixer with rotating drum').includes('Detail / drum rotation arc'));
  assert.equal(planVectorForgeBrain('a hippo yawning').pose, 'yawning');
  assert.ok(names('a hippo yawning').includes('Head / open mouth'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  assert.ok(directPulseVectorGraphic({ caption: 'মিরক্যাটটা মাটি খুঁড়ছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /dirt mound/.test(p.name)));
  assert.ok(directPulseVectorGraphic({ caption: 'লাল পান্ডাটা ডালে উঠছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /branch/.test(p.name)));
  assert.ok(directPulseVectorGraphic({ caption: 'জলহস্তীটা হাই তুলছে।', durationSec: 4 })
    ?.graphic.paths.some(p => /open mouth/.test(p.name)));
});

test('round 7: accessories on new subjects, Hindi accessory colour, two-subject ownership', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['a warthog with a bow', 'a warthog with a scarf', 'a warthog with glasses',
    'a porcupine with a bow', 'a chameleon with glasses', 'a chameleon with a scarf',
    'a garbage truck with a bow', 'a garbage truck with a scarf', 'a garbage truck with glasses',
    'a sewing machine with a bow', 'a typewriter with a bow', 'a pumpkin with glasses',
    'a pumpkin with a bow', 'a corn with glasses', 'a corn with a bow'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  // Hindi: "लाल मफलर वाला स्लॉथ" — red scarf, body keeps its colour.
  const hi = directPulseVectorScene({ caption: 'लाल मफलर वाला स्लॉथ पेड़ पर लटका था।', durationSec: 4 });
  assert.ok(hi);
  const sloth = hi.subjects.find(s => s.subject === 'sloth');
  assert.ok(sloth);
  assert.equal(sloth.production.graphic.paths.find(p => p.name === 'Accessory / chest band')?.fill, '#c84b54');
  assert.equal(sloth.production.graphic.paths.filter(p => p.name === 'Accessory / scarf tail').length, 1);
  // Two-subject scene: accessory lands only on its owner.
  const two = directPulseVectorScene({ caption: 'The gorilla wore a red scarf and the toucan sat on the branch.', durationSec: 4 });
  assert.ok(two);
  assert.ok(two.subjects.find(s => s.subject === 'gorilla')?.production.graphic.paths.some(p => p.name.startsWith('Accessory')));
  assert.ok(!two.subjects.find(s => s.subject === 'toucan')?.production.graphic.paths.some(p => p.name.startsWith('Accessory')));
  const twoB = directPulseVectorScene({ caption: 'The toucan wore glasses and the gorilla sat quietly.', durationSec: 4 });
  assert.ok(twoB);
  assert.ok(twoB.subjects.find(s => s.subject === 'toucan')?.production.graphic.paths.some(p => p.name === 'Accessory / lens ring'));
  assert.ok(!twoB.subjects.find(s => s.subject === 'gorilla')?.production.graphic.paths.some(p => p.name.startsWith('Accessory')));
});

test('round 8: flaw fixes — cheetah spots, red panda socks, hippo jaw, warthog bristles, porcupine face', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  // Cheetah spots reach shoulder and hip, legs and face included.
  const spots = paths('a cheetah').filter(p => p.name === 'Markings / spot');
  const xs = spots.map(p => p.nodes[0].x);
  assert.ok(Math.min(...xs) < 300 && Math.max(...xs) > 560, 'spots spread rear to shoulder');
  assert.ok(paths('a cheetah').some(p => p.name === 'Markings / leg spot'));
  assert.ok(paths('a cheetah').some(p => p.name === 'Head / spot'));
  // Red panda: dark sock paws, not pink sticks.
  assert.ok(paths('a red panda').filter(p => /paw$/.test(p.name)).every(p => p.fill === '#4a3626'));
  // Hippo yawn: dropped lower jaw, no floating arc.
  const hippo = paths('a hippo yawning').map(p => p.name).join(' ');
  assert.ok(hippo.includes('Head / lower jaw'));
  assert.ok(!hippo.includes('yawn arc'));
  // Warthog mane is separate bristles, not one slab.
  const warthog = paths('a warthog');
  assert.ok(warthog.filter(p => p.name === 'Markings / mane bristle').length >= 12);
  assert.ok(!warthog.some(p => p.name === 'Markings / mane ridge'));
  // Porcupine face: crest quills + pointed muzzle, no bear ear.
  const porc = paths('a porcupine').map(p => p.name).join(' ');
  assert.ok(porc.includes('Head / crest quill'));
  assert.ok(!porc.includes('Head / ear'));
});

test('round 8: count depth — count+accessory, BN count+pose, plant-food count, count+colour+pose', async () => {
  const mixed = generateOfflineVectorFromPrompt('two gorillas and a toucan with glasses').graphic;
  assert.equal(mixed.groups?.length, 3);
  const lenses = mixed.paths.filter(p => /Accessory \/ lens$/.test(p.name));
  assert.equal(lenses.length, 1);
  assert.match(lenses[0].name, /Object 3/);
  const bn = generateOfflineVectorFromPrompt('তিনটি ঘুমন্ত কোয়ালা').graphic;
  assert.equal(bn.groups?.length, 3);
  assert.ok(bn.paths.some(p => /breath/.test(p.name)), 'BN count+pose sleeping');
  assert.equal(generateOfflineVectorFromPrompt('তিনটি লাল ঘুমন্ত কোয়ালা').graphic.groups?.length, 3);
  assert.equal(generateOfflineVectorFromPrompt('four pumpkins').graphic.groups?.length, 4);
  const red = generateOfflineVectorFromPrompt('two red sleeping koalas').graphic;
  assert.equal(red.groups?.length, 2);
  assert.ok(red.paths.some(p => p.fill === '#c84b54'));
  assert.ok(red.paths.some(p => /breath/.test(p.name)));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const scene = directPulseVectorScene({ caption: 'Two red sleeping koalas rested on the branch.', durationSec: 4 });
  assert.ok(scene);
  assert.deepEqual(scene.subjects.map(s => s.subject), ['koala', 'koala']);
  assert.ok(scene.subjects.every(s => s.production.graphic.paths.some(p => /breath/.test(p.name))));
  const bnScene = directPulseVectorScene({ caption: 'তিনটি ঘুমন্ত কোয়ালা ডালে ঘুমাচ্ছে।', durationSec: 4 });
  assert.ok(bnScene);
  assert.deepEqual(bnScene.subjects.map(s => s.subject), ['koala', 'koala', 'koala']);
});

test('round 8: long prompt depth — staged count+accessory, three brain subjects, BN long caption', async () => {
  const longTwo = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground two gorillas with red scarves stand beside a tall tree while a sleeping koala rests on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  const g = generateOfflineVectorFromPrompt(longTwo).graphic;
  const scarves = g.paths.filter(p => /Accessory \/ scarf$/.test(p.name));
  assert.equal(scarves.length, 2, 'both staged gorillas scarved');
  assert.ok(scarves.every(p => p.fill === '#c84b54'));
  const longThree = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla with a red scarf stands in the foreground, a toucan with glasses perches above, and a chameleon rests on a branch nearby while the evening light fades over the quiet valley.';
  const three = generateOfflineVectorFromPrompt(longThree).graphic;
  // Glasses stay on the toucan; the chameleon does not steal them,
  // and the three subjects stage in separate slots (no burial).
  assert.equal(three.paths.filter(p => /Accessory \/ lens$/.test(p.name)).length, 1);
  assert.equal(three.paths.filter(p => /Accessory \/ scarf$/.test(p.name)).length, 1);
  assert.ok(three.paths.some(p => /turret eye/.test(p.name)));
  assert.ok(three.paths.some(p => /knuckle/i.test(p.name)));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  // BN long caption: sleeping koala + red-scarf gorilla. ঘুমন্ত must
  // not spawn a spurious "brain" subject from its inner মন.
  const bn = directPulseVectorScene({ caption: 'ঘুমন্ত কোয়ালাটা ডালে ঝুলছে আর লাল স্কার্ফ পরা গরিলাটা নিচে দাঁড়িয়ে আছে, সন্ধ্যার আলো ধীরে ধীরে মিলিয়ে যাচ্ছে।', durationSec: 4 });
  assert.ok(bn);
  assert.deepEqual(bn.subjects.map(s => s.subject), ['koala', 'gorilla']);
  assert.ok(bn.subjects[0].production.graphic.paths.some(p => /breath/.test(p.name)));
  assert.ok(bn.subjects[1].production.graphic.paths.some(p => p.name === 'Accessory / scarf' && /#d54e50|#c84b54/.test(p.fill)));
});

test('round 8: blind subjects platypus, pelican, crane truck, gramophone, lantern, coconut, broccoli', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a platypus').includes('Head / bill'));
  assert.ok(names('a platypus').includes('paddle tail'));
  assert.ok(names('a pelican').includes('Head / pouch'));
  assert.equal(planVectorForgeBrain('a crane truck').subject, 'crane truck');
  assert.ok(names('a crane truck').includes('Detail / lifted crate'));
  assert.ok(names('a gramophone').includes('Accent / horn'));
  assert.ok(names('a lantern').includes('Accent / flame'));
  assert.ok(names('a coconut').includes('Detail / eye'));
  assert.ok(names('a broccoli').includes('Body / floret cluster'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['প্লাটিপাসটা নদীর ধারে ছিল।', 'platypus'], ['পেলিক্যানটা জলে ভাসছে।', 'pelican'],
    ['ক্রেন ট্রাকটা ভারী বাক্স তুলছে।', 'crane truck'], ['গ্রামোফোনটা বাজছে।', 'gramophone'],
    ['লণ্ঠনটা জ্বলছে।', 'lantern'], ['নারকেলটা গাছ থেকে পড়ল।', 'coconut'],
    ['ব্রকলিটা টেবিলে আছে।', 'broccoli'],
    ['प्लेटिपस नदी किनारे था।', 'platypus'], ['पेलेकन पानी में था।', 'pelican'],
    ['क्रेन ट्रक भारी बक्सा उठा रहा था।', 'crane truck'], ['ग्रामोफोन बज रहा था।', 'gramophone'],
    ['लालटेन जल रही थी।', 'lantern'], ['नारियल पेड़ से गिरा।', 'coconut'],
    ['ब्रोकली मेज़ पर थी।', 'broccoli'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Bare "crane" is the bird, never the truck; gramophone is not a phone.
  assert.ok(!detectSceneSubjectsForDirector('A crane flew over the marsh at dawn.').includes('crane truck'));
  assert.ok(!detectSceneSubjectsForDirector('The gramophone played an old song.').includes('smartphone'));
  // আমার must not spawn a mango.
  assert.ok(!detectSceneSubjectsForDirector('আমার বাড়ি নদীর ধারে।').includes('mango'));
});

test('round 8: pose depth — tongue, kneeling, quills, bin, stitching, ejecting', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a chameleon with its tongue out').pose, 'tongue-out');
  assert.ok(names('a chameleon with its tongue out').includes('Head / tongue'));
  assert.ok(names('a chameleon with its tongue out').includes('Head / fly'));
  assert.equal(planVectorForgeBrain('a warthog kneeling').pose, 'kneeling');
  assert.ok(names('a warthog kneeling').includes('kneeling hoof'));
  assert.equal(planVectorForgeBrain('a porcupine with quills raised').pose, 'alert');
  assert.ok(names('a porcupine with quills raised').includes('Head / crest quill'));
  assert.equal(planVectorForgeBrain('a garbage truck lifting a bin').pose, 'raised');
  assert.ok(names('a garbage truck lifting a bin').includes('Detail / lifted bin'));
  assert.ok(names('a garbage truck').includes('Detail / bin'));
  assert.equal(planVectorForgeBrain('a sewing machine stitching fabric').pose, 'stitching');
  assert.ok(names('a sewing machine stitching fabric').includes('Detail / stitch'));
  assert.ok(names('a sewing machine').includes('Detail / fabric'));
  assert.equal(planVectorForgeBrain('a typewriter ejecting paper').pose, 'ejecting');
  assert.ok(names('a typewriter ejecting paper').includes('Detail / paper curl'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['গিরগিটিটা জিভ বের করে আছে।', /Head \/ tongue/],
    ['বুনো শূকরটা হাঁটু গেড়ে ঘাস খাচ্ছে।', /kneeling hoof/],
    ['পর্কুপাইনটা কাঁটা খাড়া করে দাঁড়িয়ে আছে।', /crest quill/],
    ['আবর্জনার ট্রাকটা বিন তুলছে।', /lifted bin/],
    ['সেলাই মেশিনটা সেলাই করছে।', /Detail \/ stitch/],
    ['টাইপরাইটারটা কাগজ বের করছে।', /paper curl/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 8: accessories on new subjects, BN accessory colour two-subject, accessory+pose', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['a platypus with a bow', 'a platypus with a scarf', 'a platypus with glasses',
    'a pelican with a bow', 'a pelican with glasses', 'a crane truck with a bow',
    'a crane truck with glasses', 'a gramophone with a bow', 'a gramophone with glasses',
    'a lantern with a scarf', 'a lantern with glasses', 'a coconut with a bow',
    'a coconut with glasses', 'a broccoli with a bow', 'a broccoli with glasses',
    'a broccoli with a scarf'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  // Accessory + pose together: sleeping koala keeps her bow.
  const koala = paths('a sleeping koala with a bow');
  assert.ok(koala.some(p => p.name === 'Accessory / bow'));
  assert.ok(koala.some(p => /breath/.test(p.name)));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const two = directPulseVectorScene({ caption: 'লাল স্কার্ফ পরা গরিলা আর টুকানটা ডালে বসে আছে।', durationSec: 4 });
  assert.ok(two);
  const gorilla = two.subjects.find(s => s.subject === 'gorilla');
  const toucan = two.subjects.find(s => s.subject === 'toucan');
  assert.ok(gorilla && toucan);
  assert.equal(gorilla.production.graphic.paths.find(p => p.name === 'Accessory / scarf')?.fill, '#c84b54');
  assert.ok(!toucan.production.graphic.paths.some(p => p.name.startsWith('Accessory')));
});

test('round 9: flaw fixes — pelican beak/neck, crane cab, hippo tongue, garbage trash', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const pelican = paths('a pelican');
  assert.ok(pelican.some(p => p.name === 'Body / neck fold'), 'S-curve neck reads');
  const beak = pelican.find(p => p.name === 'Head / beak')!;
  const head = pelican.find(p => p.name === 'Head')!;
  const beakW = Math.max(...beak.nodes.map(n => n.x)) - Math.min(...beak.nodes.map(n => n.x));
  const headW = Math.max(...head.nodes.map(n => n.x)) - Math.min(...head.nodes.map(n => n.x));
  assert.ok(beakW > headW * 1.8, `beak ${Math.round(beakW)} vs head ${Math.round(headW)}`);
  assert.ok(Math.max(...pelican.flatMap(p => p.nodes.map(n => n.x))) <= 985, 'beak inside frame');
  const crane = paths('a crane truck');
  const cab = crane.find(p => p.name === 'Body / cab')!;
  const crate = crane.find(p => p.name === 'Detail / lifted crate')!;
  assert.ok(Math.min(...crate.nodes.map(n => n.x)) > Math.max(...cab.nodes.map(n => n.x)),
    'cab forward, crate clear of it');
  const hippo = paths('a hippo yawning');
  assert.ok(hippo.some(p => p.name === 'Head / tongue groove'));
  assert.ok(hippo.some(p => p.name === 'Head / tongue shine'));
  const garbage = paths('a garbage truck lifting a bin').map(p => p.name).join(' ');
  for (const part of ['falling can', 'falling bottle', 'falling paper', 'rubbish streak'])
    assert.ok(garbage.includes(part), part);
});

test('round 9: count depth — five, BN/HI count+accessory, producer BN count+pose', async () => {
  assert.equal(generateOfflineVectorFromPrompt('five pumpkins').graphic.groups?.length, 5);
  assert.equal(generateOfflineVectorFromPrompt('পাঁচটি কুমড়ো').graphic.groups?.length, 5);
  assert.equal(generateOfflineVectorFromPrompt('पाँच कद्दू').graphic.groups?.length, 5);
  for (const prompt of ['দুটি লাল স্কার্ফ পরা গরিলা', 'दो गोरिल्ला लाल मफलर पहने']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.equal(g.groups?.length, 2, prompt);
    const scarves = g.paths.filter(p => /Accessory \/ scarf$/.test(p.name));
    assert.equal(scarves.length, 2, prompt);
    assert.ok(scarves.every(p => p.fill === '#c84b54'), prompt);
    // The scarf is red, the gorillas are not.
    assert.ok(!g.paths.some(p => /Body$/.test(p.name) && p.fill === '#c84b54'), prompt);
  }
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const five = directPulseVectorScene({ caption: 'Five pumpkins sat in the field.', durationSec: 4 });
  assert.deepEqual(five?.subjects.map(s => s.subject),
    ['pumpkin', 'pumpkin', 'pumpkin', 'pumpkin', 'pumpkin']);
  // BN long caption: count + pose + accessory together, five staged.
  const bn = directPulseVectorScene({
    caption: 'সন্ধ্যায় বনের ধারে তিনটি ঘুমন্ত কোয়ালা ডালে বসে ছিল আর দুটি লাল স্কার্ফ পরা গরিলা পাশে দাঁড়িয়ে ছিল।',
    durationSec: 4,
  });
  assert.ok(bn);
  assert.deepEqual(bn.subjects.map(s => s.subject), ['koala', 'koala', 'koala', 'gorilla', 'gorilla']);
  assert.ok(bn.subjects.slice(0, 3).every(s =>
    s.production.graphic.paths.some(p => /breath/.test(p.name))));
  assert.ok(bn.subjects.slice(3).every(s =>
    s.production.graphic.paths.some(p => p.name === 'Accessory / scarf' && /#c84b54|#d54e50/.test(p.fill))));
});

test('round 9: long prompt — four brain subjects, BN long staged in planner', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const four = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla with a bow and glasses stands in the foreground, a pelican with a fish in its pouch waits beside a tall tree, a walrus rests near the path below, and a red scooter waits near a small house with glowing windows.';
  const staged = extractStagedSubjects(four).map(s => s.subject);
  for (const subject of ['gorilla', 'pelican', 'walrus', 'scooter'])
    assert.ok(staged.includes(subject), subject);
  assert.ok(!staged.includes('fish'), 'pouch fish is cargo, not a subject');
  const g = generateOfflineVectorFromPrompt(four).graphic;
  assert.ok(g.paths.some(p => /pouch fish/.test(p.name)));
  assert.ok(g.paths.some(p => /Accessory \/ bow$/.test(p.name)));
  assert.ok(g.paths.some(p => /Accessory \/ lens$/.test(p.name)));
  assert.ok(g.paths.some(p => /Head \/ tusk/.test(p.name)));
  // Scooter slot clears the foreground slot (round 8 it hid behind).
  const longTwo = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground two gorillas with red scarves stand beside a tall tree while a sleeping koala rests on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  const entries = extractStagedSubjects(longTwo);
  const scooter = entries.find(s => s.subject === 'scooter')!;
  const gorilla = entries.find(s => s.subject === 'gorilla')!;
  // Round 11 supersedes round 9: the scooter is ground-anchored
  // (it floated on the ridge in the BN/HI scene eye check).
  assert.ok(scooter.slot.bottom >= 742, 'scooter grounded');
  // BN long prompt stages in the planner itself (was producer-only).
  const bnLong = 'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে লাল স্কার্ফ পরা একটা গরিলা লম্বা গাছের পাশে দাঁড়িয়ে আছে, ওপরে ডালে একটা ঘুমন্ত কোয়ালা বিশ্রাম নিচ্ছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।';
  const bnStaged = extractStagedSubjects(bnLong).map(s => s.subject);
  for (const subject of ['gorilla', 'koala', 'scooter', 'tree', 'house'])
    assert.ok(bnStaged.includes(subject), subject);
  assert.ok(!bnStaged.includes('sun'), 'সূর্যাস্ত is light, not a sun subject');
  const bnGraphic = generateOfflineVectorFromPrompt(bnLong).graphic;
  assert.equal(bnGraphic.paths.filter(p => /Accessory \/ scarf$/.test(p.name)).length, 1,
    'only the gorilla wears the scarf');
  assert.ok(bnGraphic.paths.some(p => /breath/.test(p.name)), 'koala sleeping');
});

test('round 9: blind subjects walrus, puffin, forklift, watering can, cauliflower, traffic light, parachute', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a walrus').includes('Head / tusk'));
  assert.ok(names('a walrus').includes('Head / whisker'));
  assert.ok(names('a puffin').includes('Head / beak stripe'));
  assert.ok(names('a forklift').includes('Detail / mast rail'));
  assert.ok(names('a forklift').includes('Detail / fork'));
  assert.ok(names('a watering can').includes('Detail / rose head'));
  assert.ok(names('a cauliflower').includes('Body / curd lobe'));
  assert.ok(names('a cauliflower').includes('wrapper leaf'));
  assert.ok(names('a traffic light').includes('Accent / lamp'));
  assert.ok(names('a parachute').includes('Body / canopy'));
  assert.ok(names('a parachute').includes('suspension line'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['ওয়ালরাসটা বরফে শুয়ে ছিল।', 'walrus'], ['পাফিনটা পাথরে বসে ছিল।', 'puffin'],
    ['ফর্কলিফ্টটা বাক্স তুলছে।', 'forklift'], ['ঝারি দিয়ে গাছে পানি দিল।', 'watering can'],
    ['ফুলকপিটা টেবিলে আছে।', 'cauliflower'], ['ট্রাফিক লাইটে সবুজ জ্বলছে।', 'traffic light'],
    ['প্যারাশুটটা আকাশে ভাসছে।', 'parachute'],
    ['वालरस बर्फ़ पर लेटा था।', 'walrus'], ['पफिन चट्टान पर बैठा था।', 'puffin'],
    ['फोर्कलिफ्ट बक्सा उठा रहा था।', 'forklift'], ['हज़ारे से पौधों को पानी दिया।', 'watering can'],
    ['फूलगोभी मेज़ पर थी।', 'cauliflower'], ['ट्रैफिक लाइट पर हरी बत्ती जली।', 'traffic light'],
    ['पैराशूट आसमान में तैर रहा था।', 'parachute'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Substring traps: ফুলকপি is not a flower, traffic light is not a car.
  assert.ok(!detectSceneSubjectsForDirector('ফুলকপিটা টেবিলে আছে।').includes('flower'));
  assert.ok(!detectSceneSubjectsForDirector('The traffic light turned green.').includes('car'));
});

test('round 9: pose depth — pouch fish, platypus swim, crank, swinging, lowering', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a pelican with a fish in its pouch').pose, 'carrying');
  assert.ok(names('a pelican with a fish in its pouch').includes('pouch fish tail'));
  assert.equal(planVectorForgeBrain('a platypus swimming').pose, 'swimming');
  assert.ok(names('a platypus swimming').includes('Pattern / water'));
  assert.ok(names('a platypus swimming').includes('paddling leg'));
  assert.ok(!names('a platypus swimming').includes('reed'));
  assert.equal(planVectorForgeBrain('a gramophone with its crank turning').pose, 'rotating');
  assert.ok(names('a gramophone with its crank turning').includes('crank motion'));
  assert.equal(planVectorForgeBrain('a lantern swinging').pose, 'swinging');
  assert.ok(names('a lantern swinging').includes('swing arc'));
  assert.equal(planVectorForgeBrain('a crane truck lowering a crate').pose, 'lowering');
  assert.ok(names('a crane truck lowering a crate').includes('lowering arrow'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['পেলিক্যানটার থলিতে মাছ ছিল।', /pouch fish/],
    ['প্লাটিপাসটা নদীতে সাঁতার কাটছে।', /Pattern \/ water/],
    ['লণ্ঠনটা বাতাসে দুলছে।', /swing arc/],
    ['ক্রেন ট্রাকটা বাক্স নামাচ্ছে।', /lowering arrow/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 9: two accessories, new-subject BN/HI accessory colour', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const plan = planVectorForgeBrain('a gorilla with a bow and glasses');
  assert.deepEqual(plan.accessories, ['bow', 'glasses']);
  const gorilla = paths('a gorilla with a bow and glasses');
  assert.ok(gorilla.some(p => p.name === 'Accessory / bow'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / lens'));
  const thing = paths('a traffic light with a bow and glasses');
  assert.ok(thing.some(p => p.name === 'Accessory / bow'));
  assert.ok(thing.some(p => p.name === 'Accessory / lens'));
  for (const prompt of ['a walrus with a red scarf', 'a puffin with glasses',
    'a forklift with a bow', 'a watering can with a scarf', 'a cauliflower with a bow',
    'a parachute with glasses', 'a walrus with a bow and glasses'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  const { directPulseVectorGraphic, directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['লাল স্কার্ফ পরা ওয়ালরাসটা বরফে শুয়ে ছিল।', 'walrus'],
    ['चश्मा पहना पफिन चट्टान पर बैठा था।', 'puffin'],
    ['লাল স্কার্ফ আর চশমা পরা গরিলাটা দাঁড়িয়ে ছিল।', 'gorilla'],
  ] as [string, string][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.equal(drawn?.subject, subject, caption);
    assert.ok(drawn.graphic.paths.some(p => p.name.startsWith('Accessory')), caption);
  }
  const both = directPulseVectorScene({ caption: 'লাল স্কার্ফ আর চশমা পরা গরিলাটা বনে দাঁড়িয়ে ছিল।', durationSec: 4 });
  const g = both?.subjects.find(s => s.subject === 'gorilla');
  assert.ok(g?.production.graphic.paths.some(p => p.name === 'Accessory / scarf' && p.fill === '#c84b54'));
  assert.ok(g?.production.graphic.paths.some(p => p.name === 'Accessory / lens'));
});

test('round 10: flaw fixes — pelican S, garbage scatter, slot spread, BN ridges, gorilla tone', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const pelican = paths('a pelican');
  assert.ok(pelican.some(p => p.name === 'Body / neck crease'), 'deep S fold crease');
  const head = pelican.find(p => p.name === 'Head')!;
  const headCx = (Math.max(...head.nodes.map(n => n.x)) + Math.min(...head.nodes.map(n => n.x))) / 2;
  assert.ok(headCx < 520, `head carried back over shoulders (${Math.round(headCx)})`);
  const garbage = paths('a garbage truck lifting a bin');
  assert.ok(garbage.filter(p => p.name === 'Detail / spilled rubbish').length >= 3);
  assert.ok(garbage.some(p => p.name === 'Detail / falling box'));
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const four = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla with a bow and glasses stands in the foreground, a pelican with a fish in its pouch waits beside a tall tree, a walrus rests near the path below, and a red scooter waits near a small house with glowing windows.';
  const entries = extractStagedSubjects(four);
  const slotOf = (s: string) => entries.find(e => e.subject === s)!.slot;
  const overlap = (a: any, b: any) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  // No two mid subjects share a slot; pelican clears the house.
  assert.ok(overlap(slotOf('pelican'), slotOf('house')) < 20000, 'pelican clear of house');
  assert.ok(overlap(slotOf('pelican'), slotOf('scooter')) < 40000, 'pelican clear of scooter');
  assert.ok(overlap(slotOf('walrus'), slotOf('scooter')) < 40000, 'walrus clear of scooter');
  // Foreground gorilla keeps its own colour (no depth darkening).
  const g = generateOfflineVectorFromPrompt(four).graphic;
  const solo = paths('a gorilla').find(p => p.name === 'Body')!;
  assert.ok(g.paths.some(p => /Body$/.test(p.name) && p.fill === solo.fill),
    'gorilla body colour unchanged in foreground');
  // BN scene: soft layered ridges, not mountain triangles.
  const bnLong = 'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে লাল স্কার্ফ পরা একটা গরিলা লম্বা গাছের পাশে দাঁড়িয়ে আছে, ওপরে ডালে একটা ঘুমন্ত কোয়ালা বিশ্রাম নিচ্ছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।';
  const bn = paths(bnLong);
  assert.ok(bn.some(p => /Ridge back/.test(p.name)), 'layered ridges in BN scene');
  assert.ok(bn.some(p => /Ridge front/.test(p.name)));
});

test('round 10: count six, mixed BN/HI count, count + two accessories', async () => {
  assert.equal(generateOfflineVectorFromPrompt('six pumpkins').graphic.groups?.length, 6);
  assert.equal(generateOfflineVectorFromPrompt('ছয়টি কুমড়ো').graphic.groups?.length, 6);
  assert.equal(generateOfflineVectorFromPrompt('छह कद्दू').graphic.groups?.length, 6);
  for (const prompt of ['দুটি গরিলা আর তিনটি কোয়ালা', 'दो गोरिल्ला और तीन कोआला']) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.equal(g.groups?.length, 5, prompt);
    assert.equal(g.paths.filter(p => /Object \d+: Body$/.test(p.name)).length >= 5, true, prompt);
  }
  const three = generateOfflineVectorFromPrompt('three gorillas with a red bow and blue glasses').graphic;
  assert.equal(three.groups?.length, 3);
  assert.equal(three.paths.filter(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54').length, 6);
  assert.ok(three.paths.some(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8'));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const six = directPulseVectorScene({ caption: 'Six pumpkins sat in the field.', durationSec: 4 });
  assert.deepEqual(six?.subjects.map(s => s.subject), Array(6).fill('pumpkin'));
  const bnMixed = directPulseVectorScene({ caption: 'বনে দুটি গরিলা আর তিনটি কোয়ালা ছিল।', durationSec: 4 });
  assert.deepEqual(bnMixed?.subjects.map(s => s.subject),
    ['gorilla', 'gorilla', 'koala', 'koala', 'koala']);
});

test('round 10: HI long staged, five brain subjects, BN/HI pose ownership one sentence', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const hiLong = 'एक विस्तृत फ्लैट इलस्ट्रेशन दृश्य, कहानी के पोस्टर के लिए, गर्म सूर्यास्त की पृष्ठभूमि और दूर नरम परतदार पहाड़। सामने लाल मफलर पहना एक गोरिल्ला लंबे पेड़ के पास खड़ा है, ऊपर डाल पर एक सोता कोआला आराम कर रहा है, नीचे रास्ते पर एक लाल स्कूटर इंतज़ार कर रहा है और पास छोटे घर की खिड़कियों में रोशनी जल रही है।';
  const hiStaged = extractStagedSubjects(hiLong).map(s => s.subject);
  for (const subject of ['gorilla', 'koala', 'scooter', 'tree', 'house'])
    assert.ok(hiStaged.includes(subject), subject);
  const hiGraphic = generateOfflineVectorFromPrompt(hiLong).graphic;
  assert.equal(hiGraphic.paths.filter(p => /Accessory \/ scarf$/.test(p.name)).length, 1);
  assert.ok(hiGraphic.paths.some(p => /Ridge back/.test(p.name)), 'HI layered ridges');
  // Five brain subjects in one staged scene: none buried, no error.
  const five = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla stands in the foreground, a moose waits beside a tall tree, a kiwi bird rests near the path below, a bulldozer waits near a small house with glowing windows, and a ferris wheel rises behind the hills.';
  const fiveEntries = extractStagedSubjects(five);
  for (const subject of ['gorilla', 'moose', 'kiwi', 'bulldozer', 'ferris wheel'])
    assert.ok(fiveEntries.some(e => e.subject === subject), subject);
  const fiveSlots = fiveEntries.filter(e => ['moose', 'kiwi', 'bulldozer', 'ferris wheel'].includes(e.subject))
    .map(e => `${e.slot.left},${e.slot.top}`);
  assert.equal(new Set(fiveSlots).size, 4, 'no two subjects share a slot');
  assert.ok(generateOfflineVectorFromPrompt(five).graphic.paths.length > 150);
  // BN/HI pose ownership: one sentence, two subjects.
  const bnOwn = 'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে ঘুমন্ত কোয়ালা আর লাল স্কার্ফ পরা গরিলা গাছের পাশে দাঁড়িয়ে আছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।';
  const bnGraphic = generateOfflineVectorFromPrompt(bnOwn).graphic;
  assert.equal(bnGraphic.paths.filter(p => /Accessory \/ scarf$/.test(p.name)).length, 1,
    'only the gorilla wears the scarf');
  assert.ok(bnGraphic.paths.some(p => /breath/.test(p.name)), 'koala sleeping');
});

test('round 10: blind subjects moose, kiwi, bulldozer, wheelbarrow, grandfather clock, ferris wheel, eggplant', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a moose').includes('Head / palm antler'));
  assert.ok(names('a moose').includes('Head / throat bell'));
  assert.ok(names('a kiwi bird').includes('Head / bill'));
  assert.ok(names('a bulldozer').includes('Accent / blade'));
  assert.ok(names('a bulldozer').includes('Detail / track'));
  assert.ok(names('a wheelbarrow').includes('Body / tray'));
  assert.ok(names('a grandfather clock').includes('Accent / pendulum bob'));
  assert.ok(names('a grandfather clock').includes('Detail / dial'));
  assert.ok(names('a ferris wheel').includes('Accent / cabin'));
  assert.ok(names('an eggplant').includes('Accent / calyx cap'));
  assert.ok(names('an aubergine').includes('Accent / calyx cap'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['মুসটা বনে দাঁড়িয়ে ছিল।', 'moose'], ['কিউই পাখিটা মাটিতে খাবার খুঁজছিল।', 'kiwi'],
    ['বুলডোজারটা মাটি ঠেলছিল।', 'bulldozer'], ['ঠেলাগাড়িতে মাটি ছিল।', 'wheelbarrow'],
    ['দাদু ঘড়িটা টিকটিক করছিল।', 'grandfather clock'], ['নাগরদোলাটা ঘুরছিল।', 'ferris wheel'],
    ['বেগুনটা টেবিলে ছিল।', 'eggplant'],
    ['मूस जंगल में खड़ा था।', 'moose'], ['कीवी ज़मीन पर खाना खोज रही थी।', 'kiwi'],
    ['बुलडोज़र मिट्टी धकेल रहा था।', 'bulldozer'], ['ठेले में मिट्टी थी।', 'wheelbarrow'],
    ['दादा घड़ी टिकटिक कर रही थी।', 'grandfather clock'], ['झूला चक्र घूम रहा था।', 'ferris wheel'],
    ['बैंगन मेज़ पर था।', 'eggplant'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Substring traps: ঠেলাগাড়ি is not a car, দাদু ঘড়ি is not a wall clock.
  assert.ok(!detectSceneSubjectsForDirector('ঠেলাগাড়িতে মাটি ছিল।').includes('car'));
  assert.ok(!detectSceneSubjectsForDirector('দাদু ঘড়িটা টিকটিক করছিল।').includes('wall clock'));
});

test('round 10: pose depth — puffin flying, walrus swimming, forklift crate, parachute, red light', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const names = (prompt: string) => paths(prompt).map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a puffin flying').pose, 'flying');
  assert.ok(names('a puffin flying').includes('Legs / trailing'));
  assert.ok(names('a puffin flying').includes('wind streak'));
  assert.equal(planVectorForgeBrain('a walrus swimming').pose, 'swimming');
  assert.ok(names('a walrus swimming').includes('Pattern / water'));
  assert.ok(names('a walrus swimming').includes('splash drop'));
  assert.ok(!names('a walrus swimming').includes('ice floe'));
  assert.equal(planVectorForgeBrain('a forklift with crate raised').pose, 'raised');
  const crateY = (prompt: string) => Math.min(...paths(prompt)
    .find(p => p.name === 'Detail / lifted crate')!.nodes.map(n => n.y));
  assert.ok(crateY('a forklift with crate raised') < crateY('a forklift') - 80, 'crate lifted higher');
  assert.equal(planVectorForgeBrain('a parachute descending').pose, 'lowering');
  assert.ok(names('a parachute descending').includes('descent streak'));
  assert.equal(planVectorForgeBrain('a parachute swinging').pose, 'swinging');
  assert.ok(names('a parachute swinging').includes('swing arc'));
  const lamps = paths('a traffic light with red light').filter(p => p.name === 'Accent / lamp');
  assert.equal(lamps[0].appearance?.opacity ?? 1, 1, 'red lamp lit');
  assert.ok((lamps[2].appearance?.opacity ?? 1) < 1, 'green lamp dim');
  const box = paths('a traffic light with red light').find(p => p.name === 'Body / signal box')!;
  assert.notEqual(box.fill, '#c84b54', 'signal box is not painted red');
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['পাফিনটা আকাশে উড়ছে।', /wind streak/],
    ['ওয়ালরাসটা সমুদ্রে সাঁতার কাটছে।', /splash drop/],
    ['ফর্কলিফ্টটা বাক্স তুলছে।', /lifted crate/],
    ['প্যারাশুটটা আকাশ থেকে নামছে।', /descent streak/],
    ['ট্রাফিক লাইটে লাল আলো জ্বলছে।', /Accent \/ lamp/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 10: two accessories two colours, accessory+pose on new subjects', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const plan = planVectorForgeBrain('a gorilla with a red bow and blue glasses');
  assert.deepEqual(plan.accessories, ['bow', 'glasses']);
  assert.deepEqual(plan.accessoryColors, ['#c84b54', '#4379c8']);
  const gorilla = paths('a gorilla with a red bow and blue glasses');
  assert.ok(gorilla.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'));
  assert.ok(!gorilla.some(p => p.name === 'Body' && p.fill === '#c84b54'), 'gorilla is not red');
  const thing = paths('a grandfather clock with a red bow and blue glasses');
  assert.ok(thing.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(thing.some(p => p.name === 'Accessory / frame' && p.stroke === '#4379c8'));
  for (const prompt of ['a moose with a red scarf and glasses', 'a kiwi bird with a bow',
    'a bulldozer with glasses', 'a wheelbarrow with a scarf', 'a ferris wheel with a bow',
    'an eggplant with glasses', 'a moose running with a blue scarf'])
    assert.ok(paths(prompt).some(p => p.name.startsWith('Accessory')), prompt);
  // The moose antler stays bone under a red scarf.
  assert.ok(paths('a moose with a red scarf').some(p => p.name === 'Head / palm antler' && p.fill === '#d8c4a0'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['লাল স্কার্ফ পরা মুসটা বনে ছিল।', 'moose'],
    ['चश्मा पहना कीवी ज़मीन पर थी।', 'kiwi'],
  ] as [string, string][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.equal(drawn?.subject, subject, caption);
    assert.ok(drawn.graphic.paths.some(p => p.name.startsWith('Accessory')), caption);
  }
});

test('round 11: flaw fixes — flat wheelbarrow, pelican bulge, big slots, grounded scooter', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const tray = paths('a wheelbarrow').find(p => p.name === 'Body / tray')!;
  const trayW = Math.max(...tray.nodes.map(n => n.x)) - Math.min(...tray.nodes.map(n => n.x));
  const trayH = Math.max(...tray.nodes.map(n => n.y)) - Math.min(...tray.nodes.map(n => n.y));
  assert.ok(trayW > 680 && trayH < 170, `tray flatter/wider (${Math.round(trayW)}x${Math.round(trayH)})`);
  const pelican = paths('a pelican');
  assert.ok(pelican.some(p => p.name === 'Body / neck bulge'), 'front neck bulge');
  assert.ok(pelican.some(p => p.name === 'Body / neck bulge edge'), 'bulge edge line');
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const five = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla stands in the foreground, a moose waits beside a tall tree, a kiwi bird rests near the path below, a bulldozer waits near a small house with glowing windows, and a ferris wheel rises behind the hills.';
  const entries = extractStagedSubjects(five);
  const ferris = entries.find(e => e.subject === 'ferris wheel')!;
  const bulldozer = entries.find(e => e.subject === 'bulldozer')!;
  assert.ok(ferris.slot.right - ferris.slot.left >= 380, 'ferris wheel gets a bigger slot');
  assert.ok(bulldozer.slot.right - bulldozer.slot.left >= 320, 'bulldozer gets a bigger slot');
  assert.ok(ferris.slot.bottom >= 742, 'ferris wheel grounded');
  // BN/HI scene scooter sits on the ground line, not the ridge.
  for (const prompt of [
    'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে লাল স্কার্ফ পরা একটা গরিলা লম্বা গাছের পাশে দাঁড়িয়ে আছে, ওপরে ডালে একটা ঘুমন্ত কোয়ালা বিশ্রাম নিচ্ছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।',
    'एक विस्तृत फ्लैट इलस्ट्रेशन दृश्य, कहानी के पोस्टर के लिए, गर्म सूर्यास्त की पृष्ठभूमि और दूर नरम परतदार पहाड़। सामने लाल मफलर पहना एक गोरिल्ला लंबे पेड़ के पास खड़ा है, ऊपर डाल पर एक सोता कोआला आराम कर रहा है, नीचे रास्ते पर एक लाल स्कूटर इंतज़ार कर रहा है और पास छोटे घर की खिड़कियों में रोशनी जल रही है।',
  ]) {
    const scooter = extractStagedSubjects(prompt).find(e => e.subject === 'scooter')!;
    assert.ok(scooter.slot.bottom >= 742, `scooter grounded (${scooter.slot.bottom})`);
  }
});

test('round 11: count seven, mixed three groups, count+pose+two accessories', async () => {
  assert.equal(generateOfflineVectorFromPrompt('seven pumpkins').graphic.groups?.length, 7);
  assert.equal(generateOfflineVectorFromPrompt('সাতটি কুমড়ো').graphic.groups?.length, 7);
  assert.equal(generateOfflineVectorFromPrompt('सात कद्दू').graphic.groups?.length, 7);
  for (const prompt of [
    'two gorillas, three koalas and two scooters',
    'দুটি গরিলা, তিনটি কোয়ালা আর দুটি স্কুটার',
    'दो गोरिल्ला, तीन कोआला और दो स्कूटर',
  ]) assert.equal(generateOfflineVectorFromPrompt(prompt).graphic.groups?.length, 7, prompt);
  const three = generateOfflineVectorFromPrompt(
    'three running gorillas with a red bow and blue glasses').graphic;
  assert.equal(three.groups?.length, 3);
  assert.ok(three.paths.some(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54'));
  assert.ok(three.paths.some(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8'));
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  assert.equal(directPulseVectorScene({ caption: 'Seven pumpkins sat in the field.', durationSec: 4 })?.subjects.length, 7);
  assert.deepEqual(
    directPulseVectorScene({ caption: 'Two gorillas, three koalas and two scooters waited by the gate.', durationSec: 4 })?.subjects.map(s => s.subject),
    ['gorilla', 'gorilla', 'koala', 'koala', 'koala', 'scooter', 'scooter']);
  assert.deepEqual(
    directPulseVectorScene({ caption: 'বনে দুটি গরিলা, তিনটি কোয়ালা আর দুটি স্কুটার ছিল।', durationSec: 4 })?.subjects.map(s => s.subject),
    ['gorilla', 'gorilla', 'koala', 'koala', 'koala', 'scooter', 'scooter']);
});

test('round 11: long prompt — six brain subjects, count+accessory and BN/HI two-colour ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const six = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla stands in the foreground, a reindeer waits beside a tall tree, a pangolin rests near the path below, a road roller waits near a small house with glowing windows, a saxophone leans by the fence, and a ferris wheel rises behind the hills.';
  const staged = extractStagedSubjects(six).map(s => s.subject);
  for (const subject of ['gorilla', 'reindeer', 'pangolin', 'road roller', 'saxophone', 'ferris wheel'])
    assert.ok(staged.includes(subject), subject);
  assert.ok(generateOfflineVectorFromPrompt(six).graphic.paths.length > 180);
  // EN long: count + two accessories belong to the gorillas only.
  const en = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground two gorillas with red bows and blue glasses stand beside a tall tree while a sleeping koala rests on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  const enGraphic = generateOfflineVectorFromPrompt(en).graphic;
  assert.equal(enGraphic.paths.filter(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54').length, 4,
    'two gorillas, two red bows');
  assert.equal(enGraphic.paths.filter(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 2,
    'two gorillas, blue glasses each');
  // BN/HI long: two accessories, two colours, one owner.
  for (const prompt of [
    'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে লাল বো আর নীল চশমা পরা একটা গরিলা লম্বা গাছের পাশে দাঁড়িয়ে আছে, ওপরে ডালে একটা ঘুমন্ত কোয়ালা বিশ্রাম নিচ্ছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।',
    'एक विस्तृत फ्लैट इलस्ट्रेशन दृश्य, कहानी के पोस्टर के लिए, गर्म सूर्यास्त की पृष्ठभूमि और दूर नरम परतदार पहाड़। सामने लाल रिबन और नीला चश्मा पहना एक गोरिल्ला लंबे पेड़ के पास खड़ा है, ऊपर डाल पर एक सोता कोआला आराम कर रहा है, नीचे रास्ते पर एक लाल स्कूटर इंतज़ार कर रहा है और पास छोटे घर की खिड़कियों में रोशनी जल रही है।',
  ]) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.ok(g.paths.some(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54'), prompt.slice(0, 24));
    assert.ok(g.paths.some(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8'), prompt.slice(0, 24));
    assert.ok(g.paths.some(p => /breath/.test(p.name)), 'koala still sleeping');
  }
});

test('round 11: blind subjects reindeer, pangolin, road roller, airship, saxophone, watermill; windmill stays 105', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('a reindeer').includes('Head / branching antler'));
  assert.ok(names('a reindeer').includes('Head / red nose'));
  assert.ok(names('a pangolin').includes('Markings / scale'));
  assert.ok(names('a pangolin').includes('Head / tongue'));
  assert.ok(names('a road roller').includes('Accent / drum'));
  assert.ok(names('an airship').includes('Body / envelope'));
  assert.ok(names('an airship').includes('Body / gondola'));
  assert.ok(names('a saxophone').includes('Accent / bell'));
  assert.ok(names('a saxophone').includes('Accent / pearl key'));
  assert.ok(names('a watermill').includes('Accent / waterwheel rim'));
  assert.ok(names('a watermill').includes('Accent / paddle'));
  // Windmill is a 105 wind-turbine alias: never duplicated in the brain.
  assert.equal(vectorForgeBrainKnows('a windmill'), false);
  assert.ok(generateOfflineVectorFromPrompt('a windmill').graphic.paths.length >= 10);
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['বল্গাহরিণটা বরফে দাঁড়িয়ে ছিল।', 'reindeer'], ['প্যাঙ্গোলিনটা মাটি খুঁড়ছে।', 'pangolin'],
    ['রোড রোলারটা রাস্তা সমান করছিল।', 'road roller'], ['এয়ারশিপটা আকাশে ভাসছিল।', 'airship'],
    ['স্যাক্সোফোনটা বাজছিল।', 'saxophone'], ['জলকলটা ঘুরছে।', 'watermill'],
    ['बारहसिंगा बर्फ़ पर खड़ा था।', 'reindeer'], ['पैंगोलिन मिट्टी खोद रही थी।', 'pangolin'],
    ['रोड रोलर सड़क समतल कर रहा था।', 'road roller'], ['हवाई पोत आसमान में तैर रहा था।', 'airship'],
    ['सैक्सोफोन बज रहा था।', 'saxophone'], ['पनचक्की घूम रही थी।', 'watermill'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Substring trap: road roller is not a car.
  assert.ok(!detectSceneSubjectsForDirector('রোড রোলারটা রাস্তা সমান করছিল।').includes('car'));
});

test('round 11: pose depth — moose running, kiwi probing, blade raised, ferris rotating, pendulum swinging', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const names = (prompt: string) => paths(prompt).map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a moose running').pose, 'running');
  assert.notEqual(vectorSvg(generateOfflineVectorFromPrompt('a moose running').graphic),
    vectorSvg(generateOfflineVectorFromPrompt('a moose').graphic));
  assert.equal(planVectorForgeBrain('a kiwi bird probing').pose, 'probing');
  assert.ok(names('a kiwi bird probing').includes('probing arc'));
  const headY = (prompt: string) => {
    const head = paths(prompt).find(p => p.name === 'Head')!;
    return (Math.max(...head.nodes.map(n => n.y)) + Math.min(...head.nodes.map(n => n.y))) / 2;
  };
  assert.ok(headY('a kiwi bird probing') > headY('a kiwi bird') + 60, 'probing head dropped');
  assert.equal(planVectorForgeBrain('a bulldozer with blade raised').pose, 'raised');
  const bladeY = (prompt: string) => Math.max(...paths(prompt)
    .find(p => p.name === 'Accent / blade')!.nodes.map(n => n.y));
  assert.ok(bladeY('a bulldozer with blade raised') < bladeY('a bulldozer') - 100, 'blade lifted clear');
  assert.ok(names('a bulldozer with blade raised').includes('lift arrow'));
  assert.equal(planVectorForgeBrain('a ferris wheel rotating').pose, 'rotating');
  assert.ok(names('a ferris wheel rotating').includes('rotation arc'));
  const cabinXs = (prompt: string) => paths(prompt).filter(p => p.name === 'Accent / cabin')
    .map(p => Math.round(Math.min(...p.nodes.map(n => n.x)))).sort((a, b) => a - b).join(',');
  assert.notEqual(cabinXs('a ferris wheel rotating'), cabinXs('a ferris wheel'), 'cabin positions change');
  assert.equal(planVectorForgeBrain('a grandfather clock with pendulum swinging').pose, 'swinging');
  assert.ok(names('a grandfather clock with pendulum swinging').includes('pendulum ghost bob'));
  assert.ok(names('a grandfather clock with pendulum swinging').includes('pendulum swing arc'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['কিউই পাখিটা মাটি খুঁড়ছে।', /probing arc/],
    ['বুলডোজারটা ব্লেড তুলছে।', /lift arrow/],
    ['নাগরদোলাটা ঘুরছে।', /rotation arc/],
    ['पनचक्की घूम रही थी।', /waterwheel/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 11: three accessories, BN/HI two colours, new subjects two accessories two colours', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const plan = planVectorForgeBrain('a gorilla with a red bow, blue glasses and a green scarf');
  assert.deepEqual(plan.accessories, ['bow', 'glasses', 'scarf']);
  assert.deepEqual(plan.accessoryColors, ['#c84b54', '#4379c8', '#4d9161']);
  const gorilla = paths('a gorilla with a red bow, blue glasses and a green scarf');
  assert.ok(gorilla.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'));
  for (const prompt of ['a reindeer with a red bow and blue glasses',
    'a pangolin with a red scarf and glasses', 'a road roller with a bow and glasses',
    'an airship with a red bow and blue glasses', 'a saxophone with a scarf and glasses',
    'a watermill with a red bow and blue glasses']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name.startsWith('Accessory')), prompt);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 4, prompt);
  }
  // Reindeer ruff stays cream under a red bow.
  assert.ok(paths('a reindeer with a red bow').some(p => p.name === 'Head / neck ruff' && p.fill === '#f2e2c8'));
  const { directPulseVectorGraphic, directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const bn = directPulseVectorScene({ caption: 'লাল বো আর নীল চশমা পরা গরিলাটা বনে দাঁড়িয়ে ছিল।', durationSec: 4 });
  const g = bn?.subjects.find(s => s.subject === 'gorilla');
  assert.ok(g?.production.graphic.paths.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(g?.production.graphic.paths.some(p => /lens ring/.test(p.name) && p.stroke === '#4379c8'));
  const hi = directPulseVectorGraphic({ caption: 'लाल रिबन और नीला चश्मा पहना गोरिल्ला जंगल में खड़ा था।', durationSec: 4 });
  assert.equal(hi?.subject, 'gorilla');
  assert.ok(hi.graphic.paths.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(hi.graphic.paths.some(p => /lens ring/.test(p.name) && p.stroke === '#4379c8'));
});

test('round 12: flaw fixes — small subjects front, airship struts, pangolin claws, reindeer antlers', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const six = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla stands in the foreground, a reindeer waits beside a tall tree, a pangolin rests near the path below, a road roller waits near a small house with glowing windows, a saxophone leans by the fence, and a ferris wheel rises behind the hills.';
  const entries = extractStagedSubjects(six);
  const sax = entries.find(e => e.subject === 'saxophone')!;
  const pangolin = entries.find(e => e.subject === 'pangolin')!;
  const ferris = entries.find(e => e.subject === 'ferris wheel')!;
  const roller = entries.find(e => e.subject === 'road roller')!;
  // Small subjects stand in the front row and draw after the big
  // neighbours behind them — never partly covered.
  assert.ok(sax.slot.bottom >= 840 && pangolin.slot.bottom >= 840, 'small subjects in the front row');
  assert.ok(sax.z > ferris.z && pangolin.z > roller.z, 'small subjects draw last');
  assert.ok(sax.slot.right - sax.slot.left >= 300, 'saxophone slot grew');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const struts = paths('an airship').filter(p => p.name === 'Detail / gondola strut');
  assert.equal(struts.length, 4, 'four splayed gondola struts');
  assert.ok(paths('an airship').some(p => p.name === 'Detail / strut brace'), 'strut cross-bracing');
  assert.ok(paths('an airship').some(p => p.name === 'Detail / strut bolt'), 'strut bolts');
  const claw = paths('a pangolin').filter(p => p.name === 'Near legs / foreclaw');
  assert.equal(claw.length, 3);
  const clawW = Math.max(...claw.flatMap(p => p.nodes.map(n => n.x))) - Math.min(...claw.flatMap(p => p.nodes.map(n => n.x)));
  assert.ok(clawW > 110, `pangolin foreclaws big (${Math.round(clawW)})`);
  const antler = paths('a reindeer').find(p => p.name === 'Head / branching antler')!;
  const antlerH = Math.max(...antler.nodes.map(n => n.y)) - Math.min(...antler.nodes.map(n => n.y));
  assert.ok(antlerH > 200, `reindeer antlers a step bigger (${Math.round(antlerH)})`);
});

test('round 12: count eight, mixed four groups, count+three accessories, BN/HI count+pose+two accessories', async () => {
  assert.equal(generateOfflineVectorFromPrompt('eight pumpkins').graphic.groups?.length, 8);
  assert.equal(generateOfflineVectorFromPrompt('আটটি কুমড়ো').graphic.groups?.length, 8);
  assert.equal(generateOfflineVectorFromPrompt('आठ कद्दू').graphic.groups?.length, 8);
  for (const prompt of [
    'two gorillas, three koalas, two scooters and a pangolin',
    'দুটি গরিলা, তিনটি কোয়ালা, দুটি স্কুটার আর একটি প্যাঙ্গোলিন',
    'दो गोरिल्ला, तीन कोआला, दो स्कूटर और एक पैंगोलिन',
  ]) assert.equal(generateOfflineVectorFromPrompt(prompt).graphic.groups?.length, 8, prompt);
  const three = generateOfflineVectorFromPrompt(
    'three gorillas with a red bow, blue glasses and a green scarf').graphic;
  assert.equal(three.groups?.length, 3);
  assert.equal(three.paths.filter(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54').length, 6);
  assert.equal(three.paths.filter(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3);
  assert.equal(three.paths.filter(p => /Accessory \/ scarf$/.test(p.name) && p.fill === '#4d9161').length, 3);
  for (const prompt of [
    'তিনটি দৌড়ন্ত গরিলা লাল বো আর নীল চশমা পরা',
    'तीन दौड़ता गोरिल्ला लाल रिबन और नीला चश्मा पहना',
  ]) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    assert.equal(g.groups?.length, 3, prompt);
    assert.ok(g.paths.some(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54'), prompt);
    assert.ok(g.paths.some(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8'), prompt);
  }
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  assert.equal(directPulseVectorScene({ caption: 'Eight pumpkins sat in the field.', durationSec: 4 })?.subjects.length, 8);
  assert.deepEqual(
    directPulseVectorScene({ caption: 'Two gorillas, three koalas, two scooters and a pangolin waited by the gate.', durationSec: 4 })?.subjects.map(s => s.subject),
    ['gorilla', 'gorilla', 'koala', 'koala', 'koala', 'scooter', 'scooter', 'pangolin']);
});

test('round 12: long prompt — seven brain subjects, EN three-accessory and BN/HI count+two-accessory ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const seven = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. A gorilla stands in the foreground, a reindeer waits beside a tall tree, a pangolin rests near the path below, a road roller waits near a small house with glowing windows, a saxophone leans by the fence, a watermill turns by the fence, and a ferris wheel rises behind the hills.';
  const staged = extractStagedSubjects(seven);
  for (const subject of ['gorilla', 'reindeer', 'pangolin', 'road roller', 'saxophone', 'watermill', 'ferris wheel'])
    assert.ok(staged.some(s => s.subject === subject), subject);
  // Small subjects draw in front of the big ones they overlap.
  const sax = staged.find(s => s.subject === 'saxophone')!;
  assert.ok(sax.z > staged.find(s => s.subject === 'ferris wheel')!.z, 'saxophone in front of ferris wheel');
  assert.ok(generateOfflineVectorFromPrompt(seven).graphic.paths.length > 220);
  const en = 'A detailed flat illustration scene for a story poster with a warm sunset background and soft layered hills in the distance. In the foreground a gorilla with a red bow, blue glasses and a green scarf stands beside a tall tree while a sleeping koala rests on a branch above and a red scooter waits on the path below near a small house with glowing windows.';
  const enGraphic = generateOfflineVectorFromPrompt(en).graphic;
  assert.ok(enGraphic.paths.some(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54'));
  assert.ok(enGraphic.paths.some(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8'));
  assert.ok(enGraphic.paths.some(p => /Accessory \/ scarf$/.test(p.name) && p.fill === '#4d9161'));
  for (const prompt of [
    'একটা বিস্তারিত ফ্ল্যাট ইলাস্ট্রেশন দৃশ্য, গল্পের পোস্টারের জন্য, উষ্ণ সূর্যাস্তের পটভূমি আর দূরে নরম স্তরিত পাহাড়। সামনে লাল বো আর নীল চশমা পরা দুটি গরিলা লম্বা গাছের পাশে দাঁড়িয়ে আছে, ওপরে ডালে একটা ঘুমন্ত কোয়ালা বিশ্রাম নিচ্ছে, নিচে পথে একটা লাল স্কুটার অপেক্ষা করছে আর পাশে ছোট্ট বাড়ির জানালায় আলো জ্বলছে।',
    'एक विस्तृत फ्लैट इलस्ट्रेशन दृश्य, कहानी के पोस्टर के लिए, गर्म सूर्यास्त की पृष्ठभूमि और दूर नरम परतदार पहाड़। सामने लाल रिबन और नीला चश्मा पहना दो गोरिल्ला लंबे पेड़ के पास खड़े हैं, ऊपर डाल पर एक सोता कोआला आराम कर रहा है, नीचे रास्ते पर एक लाल स्कूटर इंतज़ार कर रहा है और पास छोटे घर की खिड़कियों में रोशनी जल रही है।',
  ]) {
    const g = generateOfflineVectorFromPrompt(prompt).graphic;
    // Two gorillas, each with its own red bow and blue glasses.
    assert.equal(g.paths.filter(p => /Accessory \/ bow$/.test(p.name) && p.fill === '#c84b54').length, 4, prompt.slice(0, 24));
    assert.equal(g.paths.filter(p => /Accessory \/ lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 2, prompt.slice(0, 24));
    assert.ok(g.paths.some(p => /breath/.test(p.name)), 'koala still sleeping');
  }
});

test('round 12: blind subjects anteater, narwhal, snowplow, cable car, violin, dutch windmill; windmill stays 105', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('an anteater').includes('Head / tube snout'));
  assert.ok(names('an anteater').includes('Markings / shoulder stripe'));
  assert.ok(names('a narwhal').includes('Head / spiral tusk'));
  assert.ok(names('a snowplow').includes('Accent / plow blade'));
  assert.ok(names('a snowplow').includes('Pattern / snow wave'));
  assert.ok(names('a cable car').includes('Body / cabin'));
  assert.ok(names('a cable car').includes('Detail / bogie wheel'));
  assert.ok(names('a violin').includes('Detail / f-hole'));
  assert.ok(names('a violin').includes('Detail / scroll'));
  assert.ok(names('a dutch windmill').includes('Accent / sail lattice'));
  assert.ok(names('a dutch windmill').includes('Body / tower'));
  // Bare windmill is still the 105 wind turbine, never the Dutch tower.
  assert.equal(vectorForgeBrainKnows('a windmill'), false);
  assert.equal(vectorForgeBrainKnows('a dutch windmill'), true);
  assert.ok(!names('a windmill').includes('sail lattice'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['পিঁপড়েখেকোটা হাঁটছিল।', 'anteater'], ['নারহোয়ালটা সাঁতার কাটছিল।', 'narwhal'],
    ['তুষার লাঙলটা বরফ সরাচ্ছিল।', 'snowplow'], ['কেবল কারটা পাহাড়ে উঠছিল।', 'cable car'],
    ['বেহালাটা বাজছে।', 'violin'], ['ডাচ বায়ুকলটা ঘুরছে।', 'dutch windmill'],
    ['चींटीखोर चल रहा था।', 'anteater'], ['नारव्हाल तैर रहा था।', 'narwhal'],
    ['बर्फ़ हल बर्फ़ हटा रहा था।', 'snowplow'], ['केबल कार पहाड़ पर चढ़ रही थी।', 'cable car'],
    ['वायलिन बज रहा था।', 'violin'], ['डच पवन चक्की घूम रही थी।', 'dutch windmill'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Substring traps: dutch windmill is not the turbine, cable car
  // is not a car, anteater is not an ant.
  assert.ok(!detectSceneSubjectsForDirector('ডাচ বায়ুকলটা ঘুরছে।').includes('wind turbine'));
  assert.ok(detectSceneSubjectsForDirector('বায়ুকলটা ঘুরছে।').includes('wind turbine'));
  assert.ok(!detectSceneSubjectsForDirector('কেবল কারটা পাহাড়ে উঠছিল।').includes('car'));
  assert.ok(!detectSceneSubjectsForDirector('পিঁপড়েখেকোটা হাঁটছিল।').includes('ant'));
});

test('round 12: pose depth — reindeer leaping, pangolin curled, roller flattening, airship drifting, saxophone playing, watermill splash', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const names = (prompt: string) => paths(prompt).map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('a reindeer leaping').pose, 'jumping');
  assert.notEqual(vectorSvg(generateOfflineVectorFromPrompt('a reindeer leaping').graphic),
    vectorSvg(generateOfflineVectorFromPrompt('a reindeer').graphic));
  assert.equal(planVectorForgeBrain('a pangolin curled into a ball').pose, 'curled');
  assert.ok(names('a pangolin curled into a ball').includes('Body / curled ball'));
  assert.ok(names('a pangolin curled into a ball').includes('Tail / wrap'));
  assert.equal(planVectorForgeBrain('a road roller flattening asphalt').pose, 'flattening');
  assert.ok(names('a road roller flattening asphalt').includes('Detail / asphalt streak'));
  assert.ok(names('a road roller flattening asphalt').includes('Detail / pressure arrow'));
  assert.equal(planVectorForgeBrain('an airship drifting').pose, 'drifting');
  assert.ok(names('an airship drifting').includes('Pattern / passing cloud front'));
  assert.ok(names('an airship drifting').includes('Pattern / wind streak'));
  assert.equal(planVectorForgeBrain('a saxophone playing').pose, 'playing');
  assert.ok(names('a saxophone playing').includes('Pattern / music note burst'));
  assert.ok(names('a saxophone playing').includes('Pattern / sound arc'));
  assert.ok(names('a watermill rotating').includes('Detail / splash spray'));
  assert.ok(names('a watermill rotating').includes('Detail / foam crown'));
  assert.ok(!names('a watermill').includes('splash spray'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['প্যাঙ্গোলিনটা গুটিয়ে বল হয়ে আছে।', /curled ball/],
    ['রোড রোলারটা রাস্তা সমান করছে।', /asphalt streak/],
    ['এয়ারশিপটা ভাসছে।', /passing cloud/],
    ['স্যাক্সোফোনটা বাজছে।', /music note burst/],
    ['पैंगोलिन गेंद बना हुआ था।', /curled ball/],
    ['रोड रोलर सड़क समतल कर रहा था।', /asphalt streak/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 12: four accessories, BN/HI three colours, new subjects three accessories', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const plan = planVectorForgeBrain('a gorilla with a red bow, blue glasses, a green scarf and a purple necklace');
  assert.deepEqual(plan.accessories, ['bow', 'glasses', 'scarf', 'necklace']);
  assert.deepEqual(plan.accessoryColors, ['#c84b54', '#4379c8', '#4d9161', '#8c61b7']);
  const gorilla = paths('a gorilla with a red bow, blue glasses, a green scarf and a purple necklace');
  assert.ok(gorilla.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'));
  assert.ok(gorilla.some(p => p.name === 'Accessory / collar' && p.fill === '#8c61b7'));
  for (const prompt of [
    'লাল বো, নীল চশমা আর সবুজ স্কার্ফ পরা গরিলা',
    'लाल रिबन, नीला चश्मा और हरा मफलर पहना गोरिल्ला',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  for (const prompt of ['an anteater with a red bow, blue glasses and a green scarf',
    'a narwhal with a red bow, blue glasses and a green scarf',
    'a snowplow with a red bow, blue glasses and a green scarf',
    'a cable car with a red bow, blue glasses and a green scarf',
    'a violin with a red bow, blue glasses and a green scarf',
    'a dutch windmill with a red bow, blue glasses and a green scarf']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 6, prompt);
  }
  // Anteater stripe stays dark under a red bow.
  assert.ok(paths('an anteater with a red bow').some(p => p.name === 'Markings / shoulder stripe' && p.fill !== '#c84b54'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  const hi = directPulseVectorGraphic({ caption: 'लाल रिबन, नीला चश्मा और हरा मफलर पहना गोरिल्ला जंगल में खड़ा था।', durationSec: 4 });
  assert.equal(hi?.subject, 'gorilla');
  assert.ok(hi.graphic.paths.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'));
  assert.ok(hi.graphic.paths.some(p => /lens ring/.test(p.name) && p.stroke === '#4379c8'));
  assert.ok(hi.graphic.paths.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'));
});

test('round 13: blind subjects alpaca, axolotl, dump truck, harp, accordion, greenhouse', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.ok(names('an alpaca').includes('Head / topknot'));
  assert.ok(names('an alpaca').includes('Markings / fleece lobe'));
  assert.ok(names('an axolotl').includes('Head / gill stalk'));
  assert.ok(names('an axolotl').includes('Head / gill feather'));
  assert.ok(names('a dump truck').includes('Body / dump bed'));
  assert.ok(names('a dump truck').includes('Detail / gravel load'));
  assert.ok(names('a harp').includes('Body / pillar'));
  assert.ok(names('a harp').includes('Detail / string'));
  assert.ok(names('an accordion').includes('Accent / bellows pleat'));
  assert.ok(names('an accordion').includes('Accent / white key'));
  assert.ok(names('a greenhouse').includes('Body / glass roof'));
  assert.ok(names('a greenhouse').includes('Accent / tree canopy'));
  const { directPulseVectorGraphic, detectSceneSubjectsForDirector } = await import('./pulseVectorForgeProducer');
  for (const [caption, subject] of [
    ['আলপাকাটা মাঠে দাঁড়িয়ে ছিল।', 'alpaca'], ['অ্যাক্সোলটলটা পানিতে ভাসছিল।', 'axolotl'],
    ['ডাম্প ট্রাকটা মাটি ফেলছে।', 'dump truck'], ['হার্পটা বাজছে।', 'harp'],
    ['অ্যাকর্ডিয়নটা বাজছে।', 'accordion'], ['গ্রিনহাউসে গাছ বড় হচ্ছে।', 'greenhouse'],
    ['अल्पाका खेत में खड़ा था।', 'alpaca'], ['एक्सोलोटल पानी में था।', 'axolotl'],
    ['डंप ट्रक मिट्टी गिरा रहा था।', 'dump truck'], ['हार्प बज रहा था।', 'harp'],
    ['अकॉर्डियन बज रहा था।', 'accordion'], ['ग्रीनहाउस में पौधे थे।', 'greenhouse'],
  ] as [string, string][]) {
    assert.ok(detectSceneSubjectsForDirector(caption).includes(subject), caption);
    assert.equal(directPulseVectorGraphic({ caption, durationSec: 4 })?.subject, subject, caption);
  }
  // Substring traps: dump truck is not a plain truck, greenhouse
  // is not a house, harp is not sharp.
  assert.ok(!detectSceneSubjectsForDirector('ডাম্প ট্রাকটা মাটি ফেলছে।').includes('truck'));
  assert.ok(!detectSceneSubjectsForDirector('গ্রিনহাউসে গাছ বড় হচ্ছে।').includes('house'));
});

test('round 13: pose depth — anteater tongue/digging, narwhal breaching, snowplow spraying, cable car swinging, violin bow, dutch rotating', async () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name).join(' ');
  assert.equal(planVectorForgeBrain('an anteater tongue out').pose, 'tongue-out');
  assert.notEqual(vectorSvg(generateOfflineVectorFromPrompt('an anteater tongue out').graphic),
    vectorSvg(generateOfflineVectorFromPrompt('an anteater').graphic));
  assert.equal(planVectorForgeBrain('an anteater digging').pose, 'digging');
  assert.ok(names('an anteater digging').includes('Markings / dirt mound'));
  assert.ok(names('an anteater digging').includes('Markings / flying dirt'));
  assert.ok(!names('an anteater').includes('dirt mound'));
  assert.equal(planVectorForgeBrain('a narwhal breaching').pose, 'breaching');
  assert.ok(names('a narwhal breaching').includes('Pattern / splash drop'));
  assert.ok(names('a narwhal breaching').includes('Pattern / foam crown'));
  assert.equal(planVectorForgeBrain('a snowplow spraying snow').pose, 'spraying');
  assert.ok(names('a snowplow spraying snow').includes('Pattern / spray fan'));
  assert.ok(!names('a snowplow').includes('spray fan'));
  assert.equal(planVectorForgeBrain('a cable car swinging').pose, 'swinging');
  assert.ok(names('a cable car swinging').includes('Pattern / swing arc'));
  assert.ok(!names('a cable car').includes('swing arc'));
  assert.equal(planVectorForgeBrain('a violin playing').pose, 'playing');
  assert.ok(names('a violin playing').includes('Detail / bow ghost'));
  assert.ok(names('a violin playing').includes('Pattern / bow motion arc'));
  assert.ok(!names('a violin').includes('bow ghost'));
  assert.equal(planVectorForgeBrain('a dutch windmill rotating').pose, 'rotating');
  assert.ok(names('a dutch windmill rotating').includes('Pattern / rotation arc'));
  assert.equal(planVectorForgeBrain('a dump truck dumping').pose, 'raised');
  assert.ok(names('a dump truck dumping').includes('Detail / pouring gravel'));
  assert.ok(names('a dump truck dumping').includes('Detail / hydraulic ram'));
  const { directPulseVectorGraphic } = await import('./pulseVectorForgeProducer');
  for (const [caption, part] of [
    ['নারহোয়ালটা পানি থেকে লাফ দিল।', /splash drop/],
    ['তুষার লাঙলটা বরফ ছিটাচ্ছে।', /spray fan/],
    ['डंप ट्रक मिट्टी गिरा रहा था।', /pouring gravel/],
    ['केबल कार झूल रही थी।', /swing arc/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 13: count nine, five mixed groups, count+four accessories, BN/HI count+pose+three accessories', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  // Nine copies: gorilla head count scales with the count word.
  const one = paths('a gorilla').filter(p => p.name === 'Head').length;
  for (const prompt of ['nine gorillas', 'নয়টি গরিলা', 'नौ गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 9 * Math.max(1, one), prompt);
  // Five mixed groups flatten into one scene.
  for (const prompt of [
    'two gorillas, three koalas, two scooters, two pangolins and two violins',
    'দুটি গরিলা আর তিনটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.length > 300, prompt);
    assert.ok(drawn.some(p => /sail lattice|f-hole/.test(p.name)) || drawn.some(p => /f-hole/.test(p.name)), prompt);
  }
  // Count + four accessories: every copy wears all four colours.
  const four = paths('three gorillas with a red bow, blue glasses, a green scarf and a purple necklace');
  assert.equal(four.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.equal(four.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3);
  assert.equal(four.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 3);
  assert.ok(four.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#8c61b7'));
  // BN/HI count + pose + three accessories.
  for (const prompt of [
    'তিনটি ঘুমন্ত গরিলা লাল বো, নীল চশমা আর সবুজ স্কার্ফ পরা',
    'तीन सोया गोरिल्ला लाल रिबन, नीला चश्मा और हरा मफलर पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.equal(drawn.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt);
    assert.ok(drawn.some(p => /arm pillow/.test(p.name)), prompt + ' sleeping pose');
  }
});

test('round 13: seven/eight-subject rows, long-prompt ownership EN/BN/HI', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const seven = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams and a kiwi probes the soil.';
  const staged7 = extractStagedSubjects(seven);
  const at = (list: typeof staged7, subject: string) => list.find(e => e.subject === subject)!;
  // Big watermill back row, small pangolin/violin/saxophone/kiwi front.
  assert.ok(at(staged7, 'watermill').slot.bottom <= 620, 'watermill back');
  for (const small of ['pangolin', 'violin', 'saxophone', 'kiwi'])
    assert.ok(at(staged7, small).slot.bottom >= 800, small + ' front');
  assert.ok(at(staged7, 'pangolin').z > at(staged7, 'watermill').z, 'small drawn last');
  const eight = seven.replace('and a kiwi probes the soil', 'a kiwi probes the soil and an alpaca grazes beside the fence');
  const staged8 = extractStagedSubjects(eight);
  assert.equal(staged8.length, 8);
  let maxOv = 0;
  for (let i = 0; i < staged8.length; i++) for (let j = i + 1; j < staged8.length; j++) {
    const a = staged8[i].slot, b = staged8[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.5, 'eight-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(generateOfflineVectorFromPrompt(eight).graphic.paths.length > 250);
  // Long EN: four accessories stay on the gorilla.
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. A gorilla with a red bow, blue glasses, a green scarf and a purple necklace stands near the fence, a sleeping koala rests on a branch, and a scooter waits beside the path while children play far away.';
  const en = generateOfflineVectorFromPrompt(longEn).graphic.paths;
  assert.ok(en.some(p => p.name.includes('Accessory / bow') && p.fill === '#c84b54'));
  assert.ok(en.some(p => /lens ring/.test(p.name) && p.stroke === '#4379c8'));
  assert.ok(en.some(p => p.name.includes('Accessory / scarf') && p.fill === '#4d9161'));
  assert.ok(en.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#8c61b7'));
  // Long BN/HI: count three + three accessories in three colours.
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। তিনটি লাল বো, নীল চশমা আর সবুজ স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, আর একটি স্কুটার পথের পাশে অপেক্ষা করছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। तीन लाल रिबन, नीला चश्मा और हरा मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, और एक स्कूटर रास्ते के पास खड़ा है।',
  ]) {
    assert.ok(prompt.length > 200, prompt.slice(0, 20));
    const staged = extractStagedSubjects(prompt);
    assert.equal(at(staged, 'gorilla').count, 3, prompt.slice(0, 20));
    const drawn = generateOfflineVectorFromPrompt(prompt).graphic.paths;
    assert.equal(drawn.filter(p => p.name.includes('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt.slice(0, 20));
    assert.equal(drawn.filter(p => /lens ring/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt.slice(0, 20));
    assert.ok(drawn.filter(p => p.name.includes('Accessory / scarf') && p.fill === '#4d9161').length >= 3, prompt.slice(0, 20));
  }
});

test('round 13: new subjects four accessories, BN/HI four colours, count-scene ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['alpaca', 'axolotl', 'dump truck', 'harp', 'accordion', 'greenhouse']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four colours (বেগুনি/बैंगनी purple must not stage eggplant).
  for (const prompt of [
    'লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা গরিলা',
    'लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना गोरिल्ला',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
    assert.ok(drawn.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#8c61b7'), prompt);
    assert.ok(!drawn.some(p => /calyx/.test(p.name)), prompt + ' no eggplant');
  }
  // Count-scene ownership: bows on gorillas, glasses on koalas.
  const mixed = paths('two gorillas with red bows and three koalas with blue glasses');
  assert.equal(mixed.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 4);
  assert.equal(mixed.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 6);
});

test('round 14: new blind subjects capybara/quokka/tow truck/banjo/carousel/igloo + BN/HI aliases', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const names = (prompt: string) => paths(prompt).map(p => p.name);
  assert.ok(names('a capybara').includes('Head / square muzzle'));
  assert.ok(names('a quokka').includes('Head / big smile'));
  assert.ok(names('a tow truck towing a car').includes('Detail / towed car'));
  assert.ok(names('a tow truck').includes('Body / tow boom'));
  assert.ok(names('a banjo').includes('Accent / membrane head'));
  assert.ok(names('a carousel').includes('Body / carousel horse'));
  assert.ok(names('an igloo').includes('Body / snow dome'));
  // Telescope/lighthouse are 105 families — never duplicated in the brain.
  assert.equal(vectorForgeBrainSubject('a telescope'), null);
  assert.equal(vectorForgeBrainSubject('a lighthouse'), null);
  assert.ok(paths('a telescope').length > 10);
  // BN/HI single-subject prompts draw.
  for (const [prompt, part] of [
    ['ক্যাপিবারা', /square muzzle/], ['कोयका'.replace('कोयका', 'क्वोका'), /big smile/],
    ['টো ট্রাক', /tow boom/], ['बैंजो', /membrane head/],
    ['ক্যারোসেল', /carousel horse/], ['इग्लू', /snow dome/],
  ] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  // Producer captions EN/BN/HI.
  for (const [caption, part] of [
    ['ক্যাপিবারাটা নদীর পাড়ে বসে ছিল।', /square muzzle/],
    ['टो ट्रक गाड़ी को टो कर रहा था।', /towed car/],
    ['The carousel was rotating at the fair.', /carousel horse/],
    ['ইগলুর ভেতরে আলো জ্বলছিল।', /snow dome/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 14: poses pronking/running/swimming/glissando/stretched/open/growing/empty bed', () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name);
  assert.equal(planVectorForgeBrain('an alpaca pronking').pose, 'pronking');
  assert.ok(names('an alpaca pronking').includes('Markings / pronk dust'));
  assert.equal(planVectorForgeBrain('an alpaca running').pose, 'running');
  assert.equal(planVectorForgeBrain('an axolotl swimming').pose, 'swimming');
  assert.ok(names('an axolotl swimming').includes('Pattern / swim ripple'));
  assert.ok(names('an axolotl').includes('Head / gill feather tip')); // softer gills
  assert.equal(planVectorForgeBrain('a harp glissando').pose, 'glissando');
  assert.ok(names('a harp glissando').includes('Pattern / glissando sweep'));
  assert.equal(planVectorForgeBrain('an accordion with bellows stretched').pose, 'stretched');
  assert.ok(names('an accordion with bellows stretched').includes('Pattern / stretch arrow'));
  assert.equal(planVectorForgeBrain('a greenhouse with door open').pose, 'open');
  assert.ok(names('a greenhouse with door open').includes('Detail / door open'));
  assert.equal(planVectorForgeBrain('a greenhouse with plants growing').pose, 'growing');
  assert.ok(names('a greenhouse with plants growing').includes('Pattern / growth arrow'));
  const empty = names('a dump truck with empty bed raised');
  assert.ok(empty.includes('Detail / empty bed floor'));
  assert.ok(!empty.includes('Detail / pouring gravel'));
  assert.ok(names('a violin').includes('Accent / lower bout edge'));
  assert.ok(names('a snowplow spraying snow').includes('Pattern / spray fan shade'));
  // Producer pose captions BN/HI.
  for (const [caption, part] of [
    ['আলপাকাটা লাফিয়ে লাফিয়ে যাচ্ছিল।', /pronk dust/],
    ['ग्रीनहाउस का दरवाज़ा खुला था।', /door open/],
    ['ডাম্প ট্রাকের খালি বেড তোলা ছিল।', /empty bed floor/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 14: count ten EN/BN/HI, six mixed groups, count+pose+four accessories', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const one = paths('a gorilla').filter(p => p.name === 'Head').length;
  for (const prompt of ['ten gorillas', 'দশটি গরিলা', 'दस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 10 * Math.max(1, one), prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins and two capybaras',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.length > 400, prompt);
    assert.ok(drawn.some(p => /square muzzle/.test(p.name)), prompt);
  }
  // Count + pose + four accessories.
  const four = paths('three sleeping gorillas with a red bow, blue glasses, a green scarf and a purple necklace');
  assert.equal(four.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.equal(four.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3);
  assert.ok(four.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  // BN/HI count + four accessories in four colours.
  for (const prompt of [
    'তিনটি গরিলা লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन गोरिल्ला लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.equal(drawn.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt);
    assert.ok(drawn.some(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161'), prompt);
    assert.ok(drawn.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#8c61b7'), prompt);
  }
});

test('round 14: long nine subjects, EN long count+four accessories, BN/HI long five + pose ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const nine = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes and a capybara rests by the pond.';
  const staged9 = extractStagedSubjects(nine);
  assert.equal(staged9.length, 9);
  let maxOv = 0;
  for (let i = 0; i < staged9.length; i++) for (let j = i + 1; j < staged9.length; j++) {
    const a = staged9[i].slot, b = staged9[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'nine-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(nine).length > 300);
  // EN long: count three + four accessories, copies bigger than a strip.
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three gorillas with a red bow, blue glasses, a green scarf and a purple necklace stand near the fence, a sleeping koala rests on a branch, and a scooter waits beside the path.';
  const en = paths(longEn);
  assert.equal(en.filter(p => p.name.includes('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.equal(en.filter(p => /lens ring/.test(p.name) && p.stroke === '#4379c8').length, 3);
  const headW = Math.max(...en.filter(p => /: Head$/.test(p.name)).map(p =>
    Math.max(...p.nodes.map(n => n.x)) - Math.min(...p.nodes.map(n => n.x))));
  assert.ok(headW > 70, 'count copy head width ' + Math.round(headW));
  // BN/HI long five subjects + pose ownership (sleeping koala only).
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, আর একটি বেহালা পাথরের ওপর রাখা আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, और एक वायलिन पत्थर पर रखा है।',
  ]) {
    assert.ok(prompt.length > 200, prompt.slice(0, 20));
    const staged = extractStagedSubjects(prompt);
    assert.ok(staged.length >= 5, prompt.slice(0, 20) + ' staged ' + staged.map(s => s.subject).join(','));
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => /Markings \/ breath/.test(p.name)), prompt.slice(0, 20) + ' sleeping koala');
    assert.ok(drawn.some(p => /square muzzle/.test(p.name)), prompt.slice(0, 20) + ' capybara');
    assert.ok(drawn.some(p => /f-hole/.test(p.name)), prompt.slice(0, 20) + ' violin');
  }
});

test('round 14: new subjects four accessories, BN/HI four of five colours, long count ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['capybara', 'quokka', 'tow truck', 'banjo', 'carousel', 'igloo']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four accessories choosing orange (the fifth colour) over purple.
  for (const prompt of [
    'লাল বো, নীল চশমা, সবুজ স্কার্ফ আর কমলা হার পরা ক্যাপিবারা',
    'लाल रिबन, नीला चश्मा, हरा मफलर और नारंगी हार पहना कैपीबारा',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
    assert.ok(drawn.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#da8946'), prompt);
  }
  // Long-scene count + accessory ownership: bows on the gorilla
  // copies, glasses on the koala, never swapped.
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three gorillas with red bows stand near the fence, a koala with blue glasses rests on a branch, and a scooter waits beside the path.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.includes('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.filter(p => /lens ring/.test(p.name) && p.stroke === '#4379c8').length <= 2, 'glasses only on the koala');
});

test('round 15: new blind subjects wombat/seadragon/concrete pump/mandolin/bumper car/teepee + BN/HI aliases', async () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const names = (prompt: string) => paths(prompt).map(p => p.name);
  assert.ok(names('a wombat').includes('Head / nose pad'));
  assert.ok(names('a leafy seadragon').includes('Pattern / leaf appendage'));
  assert.ok(names('a concrete pump').includes('Pattern / concrete stream'));
  assert.ok(names('a mandolin').includes('Detail / soundhole'));
  assert.ok(names('a bumper car').includes('Detail / bumper ring'));
  assert.ok(names('a teepee').includes('Detail / lodge pole'));
  // Telescope/lighthouse are 105 families — never duplicated in the brain.
  assert.equal(vectorForgeBrainSubject('a telescope'), null);
  assert.equal(vectorForgeBrainSubject('a lighthouse'), null);
  // BN/HI single-subject prompts draw.
  for (const [prompt, part] of [
    ['ওমব্যাট', /nose pad/], ['वॉम्बैट', /nose pad/],
    ['পাতা সিড্রাগন', /leaf appendage/], ['कंक्रीट पंप', /concrete stream/],
    ['ম্যান্ডোলিন', /soundhole/], ['बम्पर कार', /bumper ring/],
    ['টিপি', /lodge pole/], ['टीपी', /lodge pole/],
  ] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  // Producer captions EN/BN/HI.
  for (const [caption, part] of [
    ['ওমব্যাটটা মাটি খুঁড়ছিল।', /nose pad/],
    ['कंक्रीट पंप कंक्रीट डाल रहा था।', /concrete stream/],
    ['The bumper car was bumping at the fair.', /impact burst/],
    ['টিপির দরজায় আলো জ্বলছিল।', /flame/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 15: flaws axolotl plumes/quokka smile/harp sweep + poses soaking/hopping/lowering/strumming/galloping/glow', () => {
  const names = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths.map(p => p.name);
  // Layered plume shapes, not scratchy lines.
  assert.ok(names('an axolotl').includes('Head / gill plume'));
  assert.ok(names('an axolotl').includes('Head / gill plume inner'));
  assert.ok(names('a quokka').includes('Head / big smile'));
  assert.ok(names('a harp glissando').includes('Pattern / glissando sweep'));
  assert.equal(planVectorForgeBrain('a capybara soaking').pose, 'swimming');
  assert.ok(names('a capybara soaking').includes('Markings / steam curl'));
  assert.equal(planVectorForgeBrain('a capybara swimming').pose, 'swimming');
  assert.equal(planVectorForgeBrain('a quokka hopping').pose, 'jumping');
  assert.ok(names('a quokka hopping').includes('Markings / hop arc'));
  assert.equal(planVectorForgeBrain('a tow truck with hook lowering').pose, 'lowering');
  assert.ok(names('a tow truck with hook lowering').includes('Pattern / lowering arrow'));
  assert.equal(planVectorForgeBrain('a banjo strumming').pose, 'playing');
  assert.ok(names('a banjo strumming').includes('Pattern / strum arc'));
  assert.equal(planVectorForgeBrain('a carousel with horses galloping').pose, 'galloping');
  assert.ok(names('a carousel with horses galloping').includes('Pattern / gallop streak'));
  assert.equal(planVectorForgeBrain('an igloo at night with door glow').pose, 'glowing');
  assert.ok(names('an igloo at night').includes('Pattern / star'));
  assert.ok(names('an igloo at night').includes('Pattern / light spill'));
  // Producer pose captions BN/HI.
  for (const [caption, part] of [
    ['कैपीबारा पानी में भीग रहा था।', /steam curl/],
    ['টো ট্রাকের হুক নামাচ্ছে।', /lowering arrow/],
    ['ক্যারোসেলের ঘোড়া ছুটছে।', /gallop streak/],
  ] as [string, RegExp][]) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn, caption);
    assert.ok(drawn.graphic.paths.some(p => part.test(p.name)), caption);
  }
});

test('round 15: count eleven EN/BN/HI, seven mixed groups, count+pose+four accessories BN/HI five colours', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['eleven gorillas', 'এগারোটি গরিলা', 'ग्यारह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 11, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras and two wombats',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.length > 400, prompt);
    assert.ok(drawn.some(p => /nose pad/.test(p.name)), prompt);
  }
  // BN/HI count + pose + four accessories.
  for (const prompt of [
    'তিনটি ঘুমন্ত গরিলা লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया गोरिल्ला लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.equal(drawn.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt);
    assert.ok(drawn.some(p => /arm pillow/.test(p.name)), prompt + ' sleeping pose kept');
  }
  // BN/HI count + four accessories choosing orange (fifth colour).
  for (const prompt of [
    'তিনটি গরিলা লাল বো, নীল চশমা, সবুজ স্কার্ফ আর কমলা হার পরা',
    'तीन गोरिल्ला लाल रिबन, नीला चश्मा, हरा मफलर और नारंगी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#da8946'), prompt);
  }
});

test('round 15: long ten subjects overlap, EN long count+pose+four accessories, BN/HI long six + ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const ten = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond and a wombat digs near the fence.';
  const staged10 = extractStagedSubjects(ten);
  assert.equal(staged10.length, 10);
  let maxOv = 0;
  for (let i = 0; i < staged10.length; i++) for (let j = i + 1; j < staged10.length; j++) {
    const a = staged10[i].slot, b = staged10[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'ten-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(ten).length > 300);
  // Nine subjects: wide front row, mid row higher, overlap sane.
  const nine = ten.replace(' and a wombat digs near the fence', '');
  const staged9 = extractStagedSubjects(nine);
  assert.equal(staged9.length, 9);
  const front = staged9.filter(e => e.slot.bottom > 800);
  assert.ok(front.length <= 3, 'front row holds at most three wide slots');
  assert.ok(front.every(e => e.slot.right - e.slot.left >= 300), 'front slots are wide');
  // EN long: count three + pose + four accessories.
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with a red bow, blue glasses, a green scarf and a purple necklace rest near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  const en = paths(longEn);
  assert.equal(en.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.equal(en.filter(p => /lens ring/.test(p.name) && p.stroke === '#4379c8').length, 3);
  assert.ok(en.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept in long scene');
  // BN/HI long six subjects + accessory ownership (scarf on the
  // gorilla only, sleeping koala only).
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, আর একটি ওমব্যাট মাটি খুঁড়ছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, और एक वॉम्बैट मिट्टी खोद रहा है।',
  ]) {
    assert.ok(prompt.length > 200, prompt.slice(0, 20));
    const staged = extractStagedSubjects(prompt);
    assert.ok(staged.length >= 6, prompt.slice(0, 20) + ' staged ' + staged.map(s => s.subject).join(','));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1,
      prompt.slice(0, 20) + ' one red scarf, on the gorilla');
    assert.ok(drawn.some(p => /nose pad/.test(p.name)), prompt.slice(0, 20) + ' wombat');
    assert.ok(drawn.some(p => /Markings \/ breath/.test(p.name)), prompt.slice(0, 20) + ' sleeping koala');
  }
});

test('round 15: new subjects four accessories, BN/HI four of five colours, long count+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['wombat', 'leafy seadragon', 'concrete pump', 'mandolin', 'bumper car', 'teepee']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'লাল বো, নীল চশমা, সবুজ স্কার্ফ আর কমলা হার পরা ওমব্যাট',
    'लाल रिबन, नीला चश्मा, हरा मफलर और नारंगी हार पहना वॉम्बैट',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
    assert.ok(drawn.some(p => /Accessory \/ (collar|chest band)$/.test(p.name) && p.fill === '#da8946'), prompt);
  }
  // Long-scene count + accessory ownership: bows on the three
  // gorilla copies, glasses on the koala, scarf on the capybara.
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three gorillas with red bows stand near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a scooter waits beside the path.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.filter(p => /lens ring/.test(p.name) && p.stroke === '#4379c8').length <= 2, 'glasses only on the koala');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1,
    'one green scarf, on the capybara');
});

test('round 16: new blind subjects aardvark/cuttlefish/paver/ukulele/go-kart/yurt + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [prompt, part] of [
    ['an aardvark', /long ear/], ['a cuttlefish', /W pupil/],
    ['an asphalt paver', /screed/], ['a ukulele', /hibiscus/],
    ['a go-kart', /number plate/], ['a yurt', /crown ring/],
  ] as [string, RegExp][]) assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  for (const prompt of ['আর্ডভার্ক', 'कटलफिश', 'অ্যাসফল্ট পেভার', 'उकुलेले', 'গো-কার্ট', 'यर्ट'])
    assert.ok(paths(prompt).length >= 25, prompt);
  // Producer captions BN/HI reach the new subjects.
  for (const caption of ['আর্ডভার্কটা মাটি খুঁড়ছিল।', 'कटलफिश तैर रही थी।', 'অ্যাসফল্ট পেভার রাস্তা পাকা করছে।', 'उकुलेले ट्रेमोलो बज रहा था।', 'গো-কার্টটা দৌড়াচ্ছে।', 'यर्ट के दरवाज़े पर रोशनी थी।']) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn && drawn.graphic.paths.length >= 25, caption);
  }
});

test('round 16: flaws scooter mid-row, wombat blunt, quokka soft brows, producer budget', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const ten = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond and a wombat digs near the fence.';
  for (const prompt of [ten, ten.replace(' and a wombat digs near the fence', '')]) {
    const scooter = extractStagedSubjects(prompt).find(e => e.subject === 'scooter');
    assert.ok(scooter && scooter.slot.bottom <= 700, 'scooter claims the mid row, bottom ' + scooter?.slot.bottom);
  }
  assert.ok(paths('a wombat').some(p => /blunt muzzle/.test(p.name)));
  assert.ok(paths('a wombat').some(p => /broad cheek/.test(p.name)));
  const brows = paths('a quokka').filter(p => p.name === 'Head / brow');
  assert.equal(brows.length, 2);
  assert.ok(brows.every(p => p.width <= 5), 'quokka brows are soft/thin');
  // Lighter-detail copies: eleven/twelve producer copies fit budget.
  for (const caption of ['Eleven gorillas stand in a row in the field.', 'Twelve gorillas stand in a row in the field.']) {
    const scene = directPulseVectorScene({ caption, durationSec: 4 });
    assert.ok(scene, caption);
    assert.ok(scene.quality.totalPaths <= 300, caption + ' total ' + scene.quality.totalPaths);
    assert.ok(!scene.quality.issues.some(i => /budget/.test(i)), caption);
  }
});

test('round 16: poses digging deeper, leaf sway, boom rotating, tremolo, spinning, night stars', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a wombat digging').pose, 'digging');
  assert.ok(paths('a wombat digging').some(p => /burrow mouth/.test(p.name)));
  assert.ok(paths('a leafy seadragon drifting').some(p => /leaf sway/.test(p.name)));
  assert.equal(planVectorForgeBrain('a concrete pump rotating').pose, 'rotating');
  assert.ok(paths('a concrete pump rotating').some(p => /rotation arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a mandolin tremolo').pose, 'tremolo');
  assert.ok(paths('a mandolin tremolo').filter(p => /tremolo arc/.test(p.name)).length >= 6);
  assert.ok(paths('a mandolin tremolo').some(p => /pick blur/.test(p.name)));
  assert.equal(planVectorForgeBrain('a bumper car spinning').pose, 'rotating');
  assert.ok(paths('a bumper car spinning').some(p => /spin arc/.test(p.name)));
  assert.ok(paths('a teepee at night').some(p => /Pattern \/ star/.test(p.name)));
  assert.ok(paths('a teepee at night').some(p => /smoke curl/.test(p.name)));
  assert.ok(paths('a yurt at night').some(p => /Pattern \/ star/.test(p.name)));
  assert.equal(planVectorForgeBrain('an asphalt paver paving').pose, 'flattening');
  assert.equal(planVectorForgeBrain('a ukulele tremolo').pose, 'tremolo');
});

test('round 16: count twelve EN/BN/HI, eight mixed groups, BN/HI count+pose+four accessories', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twelve gorillas', 'বারোটি গরিলা', 'बारह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 12, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats and two ukuleles',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট আর দুটি উকুলেলে',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट और दो उकुलेले',
  ]) assert.ok(paths(prompt).length > 500, prompt);
  for (const prompt of [
    'তিনটি ঘুমন্ত আর্ডভার্ক লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया आर्डवार्क लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.equal(drawn.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt);
  }
  // Six accessory colours across BN/HI choices (pink is the sixth).
  for (const prompt of [
    'তিনটি গরিলা লাল বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা',
    'तीन गोरिल्ला लाल रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना',
    'তিনটি গরিলা কমলা বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
  ]) assert.ok(paths(prompt).some(p => p.name.endsWith('Accessory / bow')), prompt);
});

test('round 16: long eleven subjects overlap, EN long count eleven+accessory, BN/HI long seven ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const eleven = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence and a ukulele rests on a mat.';
  const staged = extractStagedSubjects(eleven);
  assert.equal(staged.length, 11);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'eleven-subject max overlap ' + maxOv.toFixed(3));
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Eleven gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 11);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 22);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, আর একটি উকুলেলে মাদুরের ওপর রাখা আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, और एक उकुलेले चटाई पर रखा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 7, prompt.slice(0, 20));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(drawn.some(p => /hibiscus/.test(p.name)), prompt.slice(0, 20) + ' ukulele');
  }
});

test('round 16: new subjects four accessories, BN/HI four of six colours, long count+pose+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['aardvark', 'cuttlefish', 'asphalt paver', 'ukulele', 'go-kart', 'yurt']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'লাল বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা আর্ডভার্ক',
    'लाल रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना आर्डवार्क',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with red bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a scooter waits beside the path.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
});

test('round 17: new blind subjects numbat/squid/grader/harmonica/snowmobile/roundhouse + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [prompt, part] of [
    ['a numbat', /rump band/], ['a squid', /tentacle club/],
    ['a motor grader', /moldboard/], ['a harmonica', /hole/],
    ['a snowmobile', /ski/], ['a roundhouse', /turntable/],
  ] as [string, RegExp][]) assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  for (const prompt of ['নামবাট', 'स्क्विड', 'মোটর গ্রেডার', 'हारमोनिका', 'স্নোমোবাইল', 'राउंडहाउस'])
    assert.ok(paths(prompt).length >= 25, prompt);
  for (const caption of ['নামবাটটা উইঢিবির পাশে ছিল।', 'स्क्विड जेट कर रही थी।', 'মোটর গ্রেডার রাস্তা সমান করছে।', 'हारमोनिका बज रहा था।', 'স্নোমোবাইলটা বরফে দৌড়াচ্ছে।', 'राउंडहाउस के सामने टर्नटेबल था।']) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn && drawn.graphic.paths.length >= 25, caption);
  }
  // 105 protected: bare windmill/telescope/lighthouse unchanged.
  assert.equal(vectorForgeBrainKnows('a telescope'), false);
  assert.equal(vectorForgeBrainKnows('a lighthouse'), false);
});

test('round 17: flaws wombat flat head, gorilla back row, paver screed, aardvark ears', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.ok(paths('a wombat').some(p => /flat forehead/.test(p.name)));
  const nine = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes and a capybara rests by the pond.';
  const staged = extractStagedSubjects(nine);
  const gorilla = staged.find(e => e.subject === 'gorilla');
  const scooter = staged.find(e => e.subject === 'scooter');
  assert.ok(gorilla && gorilla.slot.bottom <= 600, 'gorilla forced to back row, bottom ' + gorilla?.slot.bottom);
  assert.ok(scooter && scooter.slot.bottom >= 640 && scooter.slot.bottom <= 720, 'scooter mid row clear of gorilla');
  assert.ok(paths('an asphalt paver').some(p => /screed end gate/.test(p.name)));
  assert.ok(paths('an asphalt paver').filter(p => /fresh asphalt/.test(p.name)).length >= 1);
  assert.ok(paths('an aardvark').some(p => /long ear/.test(p.name)));
});

test('round 17: poses digging deeper, colour change, jet, screed lowered, strumming, drifting, night', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an aardvark digging').pose, 'digging');
  assert.ok(paths('an aardvark digging').some(p => /deep burrow shadow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a cuttlefish colour changing').pose, 'colour-change');
  assert.ok(paths('a cuttlefish colour changing').filter(p => /colour wave/.test(p.name)).length >= 4);
  assert.equal(planVectorForgeBrain('a cuttlefish jetting').pose, 'jetting');
  assert.ok(paths('a cuttlefish jetting').some(p => /ink cloud/.test(p.name)));
  assert.equal(planVectorForgeBrain('an asphalt paver screed lowered').pose, 'lowering');
  assert.ok(paths('a ukulele strumming').some(p => /Pattern \/ pick/.test(p.name)));
  assert.ok(paths('a ukulele strumming').some(p => /string vibration/.test(p.name)));
  assert.equal(planVectorForgeBrain('a go-kart drifting').pose, 'drifting');
  assert.ok(paths('a go-kart drifting').some(p => /tyre smoke/.test(p.name)));
  assert.ok(paths('a go-kart drifting').some(p => /skid mark/.test(p.name)));
  assert.ok(paths('a yurt at night').filter(p => /Pattern \/ star/.test(p.name)).length >= 10);
  assert.ok(paths('a yurt at night').some(p => /smoke trail/.test(p.name)));
  assert.equal(planVectorForgeBrain('a squid jetting').pose, 'jetting');
  assert.equal(planVectorForgeBrain('a motor grader grading').pose, 'flattening');
  assert.equal(planVectorForgeBrain('a harmonica playing').pose, 'playing');
});

test('round 17: count thirteen EN/BN/HI, nine mixed groups, BN/HI count+pose+four accessories, seven colours', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['thirteen gorillas', 'তেরোটি গরিলা', 'तेरह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 13, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats, two ukuleles and two numbats',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট আর দুটি উকুলেলে আর দুটি নামবাট',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट और दो उकुलेले और दो नंबैट',
  ]) assert.ok(paths(prompt).length > 600, prompt);
  for (const prompt of [
    'তিনটি ঘুমন্ত নামবাট লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया नंबैट लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
    'তিনটি ঘুমন্ত স্কুইড লাল বো, নীল চশমা, সবুজ স্কার্ফ আর ফিরোজা হার পরা',
    'तीन सोया स्क्विड लाल रिबन, नीला चश्मा, हरा मफलर और फ़िरोज़ी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.equal(drawn.filter(p => /lens ring$/.test(p.name) && p.stroke === '#4379c8').length, 3, prompt);
  }
  // Seven accessory colours across BN/HI choices (teal ফিরোজা/फ़िरोज़ी is the seventh).
  for (const prompt of [
    'তিনটি গরিলা ফিরোজা বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা',
    'तीन गोरिल्ला फ़िरोज़ी रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना',
  ]) assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#398f91').length, 6, prompt);
  const scene = directPulseVectorScene({ caption: 'Thirteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 13 && scene.quality.totalPaths <= 300, 'thirteen producer copies fit budget');
});

test('round 17: long twelve subjects overlap, EN long count twelve+accessory, BN/HI long eight ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twelve = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat and a harmonica gleams on a leaf.';
  const staged = extractStagedSubjects(twelve);
  assert.equal(staged.length, 12);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twelve-subject max overlap ' + maxOv.toFixed(3));
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twelve gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 12);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 24);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, আর একটি হারমোনিকা পাতার ওপর ঝলমল করছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, और एक हारमोनिका पत्ते पर चमक रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 8, prompt.slice(0, 20));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(drawn.some(p => /hole/.test(p.name)), prompt.slice(0, 20) + ' harmonica');
  }
});

test('round 17: new subjects four accessories, BN/HI four of seven colours, long count+pose+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['numbat', 'squid', 'motor grader', 'harmonica', 'snowmobile', 'roundhouse']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'ফিরোজা বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা নামবাট',
    'फ़िरोज़ी रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना नंबैट',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#398f91'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with red bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a harmonica gleams on a leaf.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
});

test('round 18: new blind subjects echidna/nautilus/combine/concertina/jet ski/water tower + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [prompt, part] of [
    ['an echidna', /tube snout/], ['a nautilus', /shell band/],
    ['a combine harvester', /reel/], ['a concertina', /hex end/],
    ['a jet ski', /hull/], ['a water tower', /tank/],
  ] as [string, RegExp][]) assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  for (const prompt of ['একিডনা', 'नॉटिलस', 'কম্বাইন হারভেস্টার', 'कॉन्सर्टिना', 'জেট স্কি', 'पानी की टंकी'])
    assert.ok(paths(prompt).length >= 20, prompt);
  for (const caption of ['একিডনাটা ঘাসে ছিল।', 'नॉटिलस तैर रहा था।', 'কম্বাইন হারভেস্টার ফসল কাটছে।', 'कॉन्सर्टिना बज रहा था।', 'জেট স্কি পানিতে দৌড়াচ্ছে।', 'पानी की टंकी गाँव में थी।']) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn && drawn.graphic.paths.length >= 20, caption);
  }
  // 105 protected: telescope/lighthouse/bare windmill unchanged.
  assert.equal(vectorForgeBrainKnows('a telescope'), false);
  assert.equal(vectorForgeBrainKnows('a lighthouse'), false);
  assert.equal(vectorForgeBrainKnows('a windmill'), false);
});

test('round 18: flaws numbat plume, squid diagonal, roundhouse sleepers, snowmobile seat, alpaca-scooter gap', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const numbat = paths('a numbat');
  assert.ok(numbat.some(p => /bushy plume/.test(p.name)));
  assert.equal(numbat.filter(p => p.name === 'Tail').length, 0, 'one tail only, never two');
  assert.ok(paths('a squid').filter(p => /tentacle club/.test(p.name)).length >= 2);
  assert.ok(paths('a roundhouse').filter(p => /track sleeper/.test(p.name)).length >= 12);
  assert.ok(paths('a roundhouse').some(p => /turntable pit/.test(p.name)));
  assert.ok(paths('a snowmobile').some(p => /seat stitch/.test(p.name)));
  assert.ok(paths('a snowmobile').some(p => /seat rear pad/.test(p.name)));
  const nine = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes and a capybara rests by the pond.';
  const staged = extractStagedSubjects(nine);
  const alpaca = staged.find(e => e.subject === 'alpaca');
  const scooter = staged.find(e => e.subject === 'scooter');
  assert.ok(alpaca && scooter);
  const ov = Math.max(0, Math.min(alpaca.slot.right, scooter.slot.right) - Math.max(alpaca.slot.left, scooter.slot.left))
    * Math.max(0, Math.min(alpaca.slot.bottom, scooter.slot.bottom) - Math.max(alpaca.slot.top, scooter.slot.top));
  const ratio = ov / Math.min((alpaca.slot.right - alpaca.slot.left) * (alpaca.slot.bottom - alpaca.slot.top),
    (scooter.slot.right - scooter.slot.left) * (scooter.slot.bottom - scooter.slot.top));
  assert.ok(ratio < 0.42, 'alpaca-scooter slot overlap ' + ratio.toFixed(3));
});

test('round 18: poses tongue-flick, colour change, blade angled, bend note, jumping, turntable rotating', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a numbat tongue flicking').pose, 'tongue-out');
  assert.ok(paths('a numbat tongue flicking').some(p => /tongue flick arc/.test(p.name)));
  assert.ok(paths('a numbat tongue flicking').some(p => /termite on tongue/.test(p.name)));
  assert.equal(planVectorForgeBrain('a squid colour changing').pose, 'colour-change');
  assert.ok(paths('a squid colour changing').filter(p => /colour wave/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a motor grader blade angled').pose, 'angled');
  assert.ok(paths('a motor grader blade angled').some(p => /gravel windrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a harmonica bend note').pose, 'bending');
  assert.ok(paths('a harmonica bend note').some(p => /bend curve/.test(p.name)));
  assert.equal(planVectorForgeBrain('a snowmobile jumping').pose, 'jumping');
  assert.ok(paths('a snowmobile jumping').some(p => /launch mound/.test(p.name)));
  assert.equal(planVectorForgeBrain('a roundhouse turntable rotating').pose, 'rotating');
  assert.ok(paths('a roundhouse turntable rotating').some(p => /turntable loco/.test(p.name)));
  assert.ok(paths('a roundhouse turntable rotating').some(p => /swing arc/.test(p.name)));
});

test('round 18: count fourteen EN/BN/HI, ten mixed groups, BN/HI count+pose+four accessories, eight colours', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['fourteen gorillas', 'চৌদ্দটি গরিলা', 'चौदह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 14, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats, two ukuleles, two numbats and two harmonicas',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট আর দুটি উকুলেলে আর দুটি নামবাট আর দুটি হারমোনিকা',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट और दो उकुलेले और दो नंबैट और दो हारमोनिका',
  ]) assert.ok(paths(prompt).length > 700, prompt);
  for (const prompt of [
    'তিনটি ঘুমন্ত মোটর গ্রেডার লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया मोटर ग्रेडर लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
    'তিনটি ঘুমন্ত হারমোনিকা লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया हारमोनिका लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
    'তিনটি ঘুমন্ত স্নোমোবাইল লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया स्नो मोबाइल लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
    'তিনটি ঘুমন্ত রাউন্ডহাউস লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা',
    'तीन सोया राउंडहाउस लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना',
  ]) {
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  // Eight accessory colours across BN/HI choices (gold সোনালি/सुनहरा is the eighth).
  for (const prompt of [
    'তিনটি গরিলা সোনালি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা',
    'तीन गोरिल्ला सुनहरा रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना',
  ]) assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c7a05b').length, 6, prompt);
  const scene = directPulseVectorScene({ caption: 'Fourteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 14 && scene.quality.totalPaths <= 300, 'fourteen producer copies fit budget');
});

test('round 18: long thirteen subjects overlap, EN long count thirteen+accessory, BN/HI long nine ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const thirteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf and an echidna sniffs the grass.';
  const staged = extractStagedSubjects(thirteen);
  assert.equal(staged.length, 13);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'thirteen-subject max overlap ' + maxOv.toFixed(3));
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Thirteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 13);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 26);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, আর একটি একিডনা ঘাসে শুঁকছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, और एक एकिडना घास सूंघ रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 9, prompt.slice(0, 20));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(drawn.some(p => /tube snout/.test(p.name)), prompt.slice(0, 20) + ' echidna');
  }
});

test('round 18: new subjects four accessories, BN/HI four of eight colours, long count+pose+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['echidna', 'nautilus', 'combine harvester', 'concertina', 'jet ski', 'water tower']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'সোনালি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা একিডনা',
    'सुनहरा रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना एकिडना',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c7a05b'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with red bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and an echidna sniffs the grass.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /tube snout/.test(p.name)), 'echidna staged');
});

test('round 19: new blind subjects okapi/mudskipper/snow groomer/hurdy-gurdy/hovercraft/grain silo + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [prompt, part] of [
    ['an okapi', /white stocking/], ['a mudskipper', /eye stalk/],
    ['a snow groomer', /corduroy groove/], ['a piste basher', /tiller/],
    ['a hurdy-gurdy', /keybox/], ['a hovercraft', /fan duct|skirt/],
    ['a grain silo', /corrugation band/],
  ] as [string, RegExp][]) assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  for (const prompt of ['ওকাপি', 'मडस्किपर', 'স্নো গ্রুমার', 'हर्डी-गर्डी', 'হোভারক্রাফট', 'अनाज साइलो', 'শস্য সাইলো', 'ओकापी', 'মাডস্কিপার', 'स्नो ग्रूमर', 'হার্ডি-গার্ডি', 'होवरक्राफ्ट'])
    assert.ok(paths(prompt).length >= 20, prompt);
  for (const caption of ['ওকাপিটা বনে ছিল।', 'मडस्किपर कीचड़ पर था।', 'স্নো গ্রুমার বরফে চলছিল।', 'हर्डी-गर्डी बज रहा था।', 'হোভারক্রাফট পানির ওপর ভাসছিল।', 'अनाज साइलो खेत में था।', 'The hurdy-gurdy player turned the crank.', 'A hovercraft crossed the river.', 'The grain silo stood by the field.']) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn && drawn.graphic.paths.length >= 20, caption);
    assert.equal(drawn.graphic.paths.filter(p => /Accessory/.test(p.name)).length, 0, caption + ' no stray accessory');
  }
  // 105 protected: telescope/lighthouse/bare windmill unchanged.
  assert.equal(vectorForgeBrainKnows('a telescope'), false);
  assert.equal(vectorForgeBrainKnows('a lighthouse'), false);
  assert.equal(vectorForgeBrainKnows('a windmill'), false);
  assert.equal(vectorForgeBrainKnows('a dragon'), false);
});

test('round 19: flaws numbat face, nautilus hood, combine reel, water tower tank, echidna weight, harmonica-echidna gap', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const ms = list.filter(p => re.test(p.name));
    const xs = ms.flatMap(p => p.nodes.map(n => n.x)), ys = ms.flatMap(p => p.nodes.map(n => n.y));
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const numbat = paths('a numbat');
  assert.ok(numbat.some(p => /narrow face/.test(p.name)), 'numbat narrow face');
  const stripe = numbat.find(p => /eye stripe/.test(p.name));
  assert.ok(stripe && stripe.width <= 7, 'numbat eye stripe softer/thinner');
  const hood = span(paths('a nautilus'), /Head \/ hood$/);
  assert.ok(hood.h >= 300, 'nautilus hood bigger, height ' + hood.h.toFixed(0));
  const reel = span(paths('a combine harvester'), /reel ring/);
  assert.ok(reel.w >= 240, 'combine reel bigger, width ' + reel.w.toFixed(0));
  const header = span(paths('a combine harvester'), /header beam/);
  assert.ok(header.w >= 280, 'combine header wider, width ' + header.w.toFixed(0));
  const tank = span(paths('a water tower'), /Body \/ tank$/);
  assert.ok(tank.h >= 280 && tank.w <= 490, `water tower tank taller cylinder ${tank.w.toFixed(0)}x${tank.h.toFixed(0)}`);
  assert.ok(paths('an echidna').length < 70, 'echidna lighter than round 18 (84)');
  const thirteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf and an echidna sniffs the grass.';
  const staged = extractStagedSubjects(thirteen);
  const harm = staged.find(e => e.subject === 'harmonica');
  const ech = staged.find(e => e.subject === 'echidna');
  assert.ok(harm && ech);
  const ov = Math.max(0, Math.min(harm.slot.right, ech.slot.right) - Math.max(harm.slot.left, ech.slot.left))
    * Math.max(0, Math.min(harm.slot.bottom, ech.slot.bottom) - Math.max(harm.slot.top, ech.slot.top));
  const ratio = ov / Math.min((harm.slot.right - harm.slot.left) * (harm.slot.bottom - harm.slot.top),
    (ech.slot.right - ech.slot.left) * (ech.slot.bottom - ech.slot.top));
  assert.ok(ratio < 0.1, 'harmonica-echidna slot overlap ' + ratio.toFixed(3));
});

test('round 19: poses digging deeper, jetting, auger raised, bellows pressed, spraying, glowing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an echidna digging deeper').pose, 'digging');
  assert.ok(paths('an echidna digging deeper').some(p => /deep burrow shadow/.test(p.name)));
  assert.ok(paths('an echidna digging deeper').some(p => /claw rake/.test(p.name)));
  assert.equal(planVectorForgeBrain('a nautilus jetting').pose, 'jetting');
  assert.ok(paths('a nautilus jetting').filter(p => /jet stream/.test(p.name)).length >= 3);
  assert.equal(planVectorForgeBrain('a combine harvester auger raised').pose, 'raised');
  assert.ok(paths('a combine harvester auger raised').some(p => /auger lift arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a concertina bellows pressed').pose, 'pressed');
  assert.ok(paths('a concertina bellows pressed').some(p => /press arrow/.test(p.name)));
  assert.ok(paths('a concertina bellows pressed').some(p => /air puff/.test(p.name)));
  assert.equal(planVectorForgeBrain('a jet ski spraying').pose, 'spraying');
  assert.ok(paths('a jet ski spraying').filter(p => /rooster tail/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a water tower glowing').pose, 'glowing');
  assert.equal(planVectorForgeBrain('a water tower at night').pose, 'glowing');
  assert.ok(paths('a water tower glowing').some(p => /hatch glow/.test(p.name)));
  assert.ok(paths('a water tower glowing').some(p => /beacon glow/.test(p.name)));
});

test('round 19: count fifteen EN/BN/HI, eleven mixed groups, BN/HI count+pose+four accessories, nine colours', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['fifteen gorillas', 'পনেরোটি গরিলা', 'पंद्रह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 15, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats, two ukuleles, two numbats, two harmonicas and two echidnas',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট আর দুটি উকুলেলে আর দুটি নামবাট আর দুটি হারমোনিকা আর দুটি একিডনা',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट और दो उकुलेले और दो नंबैट और दो हारमोनिका और दो एकिडना',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.length > 700 && drawn.length <= 960, prompt.slice(0, 20) + ' ' + drawn.length);
    assert.equal(drawn.filter(p => /tube snout/.test(p.name)).length, 2, 'echidna pair inside eleven groups');
  }
  for (const subject of ['একিডনা', 'নটিলাস', 'কম্বাইন হারভেস্টার', 'কনসার্টিনা', 'জেট স্কি', 'পানির টাওয়ার']) {
    const prompt = `তিনটি ঘুমন্ত ${subject} লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  for (const subject of ['एकिडना', 'नॉटिलस', 'कंबाइन हार्वेस्टर', 'कॉन्सर्टिना', 'जेट स्की', 'पानी की टंकी']) {
    const prompt = `तीन सोया ${subject} लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  // Nine accessory colours across BN/HI choices (silver রুপালি/रूपहला is the ninth).
  for (const prompt of [
    'তিনটি গরিলা রুপালি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা',
    'तीन गोरिल्ला रूपहला रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना',
  ]) assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#a4b5bd').length, 6, prompt);
  const scene = directPulseVectorScene({ caption: 'Fifteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 15 && scene.quality.totalPaths <= 300, 'fifteen producer copies fit budget');
});

test('round 19: long fourteen subjects overlap, EN long count fourteen+accessory, BN/HI long ten ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const fourteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass and a grain silo rises behind the fence.';
  const staged = extractStagedSubjects(fourteen);
  assert.equal(staged.length, 14);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'fourteen-subject max overlap ' + maxOv.toFixed(3));
  const drawn14 = paths(fourteen);
  assert.ok(drawn14.length <= 960, 'fourteen paths ' + drawn14.length);
  assert.ok(drawn14.some(p => /corrugation/.test(p.name)), 'grain silo staged');
  assert.ok(!drawn14.some(p => /Print grain/.test(p.name)), 'grain silo is not print grain');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Fourteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 14);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 28);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, আর একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, और एक ओकापी बाड़ के पास खड़ा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 10, prompt.slice(0, 20));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(drawn.some(p => /tube snout/.test(p.name)), prompt.slice(0, 20) + ' echidna');
    assert.ok(drawn.some(p => /white stocking/.test(p.name)), prompt.slice(0, 20) + ' okapi');
  }
});

test('round 19: new subjects four accessories, BN/HI four of nine colours, long count+pose+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['okapi', 'mudskipper', 'snow groomer', 'hurdy-gurdy', 'hovercraft', 'grain silo']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'রুপালি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা ওকাপি',
    'रूपहला रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना ओकापी',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#a4b5bd'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with red bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and an okapi stands by the trees.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /white stocking/.test(p.name)), 'okapi staged');
});

test('round 20: new blind subjects tapir/fennec fox/road sweeper/cherry picker/dulcimer/kalimba + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [prompt, part] of [
    ['a tapir', /saddle blanket|trunk snout/], ['a fennec fox', /huge ear/],
    ['a road sweeper', /gutter brush/], ['a street sweeper', /suction hose/],
    ['a cherry picker', /basket/], ['a boom lift', /boom/],
    ['a dulcimer', /zigzag bridge/], ['a hammered dulcimer', /hammer head/],
    ['a kalimba', /metal tine/], ['a thumb piano', /sound hole/],
  ] as [string, RegExp][]) assert.ok(paths(prompt).some(p => part.test(p.name)), prompt);
  for (const prompt of ['টাপির', 'टापिर', 'ফেনেক শিয়াল', 'फेनेक लोमड़ी', 'রোড সুইপার', 'रोड स्वीपर', 'চেরি পিকার', 'चेरी पिकर', 'ডালসিমার', 'डलसीमर', 'কালিম্বা', 'कलिंबा'])
    assert.ok(paths(prompt).length >= 20, prompt);
  for (const caption of ['টাপিরটা জঙ্গলে ছিল।', 'फेनेक लोमड़ी रेगिस्तान में थी।', 'রোড সুইপার রাস্তা পরিষ্কার করছিল।', 'चेरी पिकर ऊपर उठा था।', 'ডালসিমার বাজছিল।', 'कलिंबा बज रहा था।', 'The tapir walked through the jungle.', 'The road sweeper cleaned the street.', 'The cherry picker rose above the roof.']) {
    const drawn = directPulseVectorGraphic({ caption, durationSec: 4 });
    assert.ok(drawn && drawn.graphic.paths.length >= 20, caption);
    assert.equal(drawn.graphic.paths.filter(p => /Accessory/.test(p.name)).length, 0, caption + ' no stray accessory');
  }
  // 105 protected: telescope/lighthouse/bare windmill unchanged.
  assert.equal(vectorForgeBrainKnows('a telescope'), false);
  assert.equal(vectorForgeBrainKnows('a lighthouse'), false);
  assert.equal(vectorForgeBrainKnows('a windmill'), false);
  assert.equal(vectorForgeBrainKnows('a dragon'), false);
});

test('round 20: flaws okapi neck/face, hurdy-gurdy grain/sound hole, groomer cab, echidna mound, size variance', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const ms = list.filter(p => re.test(p.name));
    const xs = ms.flatMap(p => p.nodes.map(n => n.x)), ys = ms.flatMap(p => p.nodes.map(n => n.y));
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const okapi = paths('an okapi');
  const neck = span(okapi, /Body \/ neck$/);
  assert.ok(neck.h >= 170, 'okapi neck longer, height ' + neck.h.toFixed(0));
  const face = span(okapi, /Head \/ pale face$/);
  assert.ok(face.h > face.w * 1.4, `okapi face narrower than round: ${face.w.toFixed(0)}x${face.h.toFixed(0)}`);
  const hurdy = paths('a hurdy-gurdy');
  assert.ok(hurdy.filter(p => /wood grain/.test(p.name)).length >= 7, 'hurdy-gurdy wood grain');
  const hole = span(hurdy, /Detail \/ sound hole$/);
  assert.ok(hole.w >= 110 && hole.h >= 110, `hurdy-gurdy sound hole clearer ${hole.w.toFixed(0)}x${hole.h.toFixed(0)}`);
  const groomer = paths('a snow groomer');
  const cab = groomer.find(p => p.name.endsWith('Body / cab'));
  const body = groomer.find(p => p.name.endsWith(': Body') || p.name === 'Body');
  assert.ok(cab && body && cab.fill !== body.fill, 'groomer cab reads separate from body');
  assert.ok(groomer.some(p => /cab pillar/.test(p.name)), 'groomer cab pillar');
  const mound = span(paths('an echidna digging'), /soil mound$/);
  assert.ok(mound.w >= 400 && mound.h >= 150, `echidna soil mound bigger ${mound.w.toFixed(0)}x${mound.h.toFixed(0)}`);
  const fifteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence and a tapir walks by the trees.';
  const staged = extractStagedSubjects(fifteen);
  assert.equal(staged.length, 15);
  const areas = staged.map(e => (e.slot.right - e.slot.left) * (e.slot.bottom - e.slot.top));
  const ratio = Math.max(...areas) / Math.min(...areas);
  assert.ok(ratio <= 1.35, 'fifteen-subject slot size variance ratio ' + ratio.toFixed(3));
});

test('round 20: poses neck stretching, jumping, blade lowered, crank turning, skirt inflating, grain pouring', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an okapi neck stretching').pose, 'stretched');
  assert.ok(paths('an okapi neck stretching').some(p => /leaf branch/.test(p.name)));
  assert.equal(planVectorForgeBrain('a mudskipper jumping').pose, 'jumping');
  assert.ok(paths('a mudskipper jumping').filter(p => /mud splash/.test(p.name)).length >= 4);
  assert.equal(planVectorForgeBrain('a snow groomer blade lowered').pose, 'lowering');
  const bladeBottom = (list: ReturnType<typeof paths>) => Math.max(...list.filter(p => /front blade/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(bladeBottom(paths('a snow groomer blade lowered')) > bladeBottom(paths('a snow groomer')) + 30, 'blade lowered to the snow');
  assert.equal(planVectorForgeBrain('a hurdy-gurdy crank turning').pose, 'rotating');
  assert.ok(paths('a hurdy-gurdy crank turning').filter(p => /crank arc/.test(p.name)).length >= 3);
  assert.ok(paths('a hurdy-gurdy crank turning').some(p => /wheel spoke/.test(p.name)));
  assert.equal(planVectorForgeBrain('a hovercraft skirt inflating').pose, 'inflating');
  assert.ok(paths('a hovercraft skirt inflating').filter(p => /inflation arrow/.test(p.name)).length >= 3);
  assert.equal(planVectorForgeBrain('a grain silo grain pouring').pose, 'pouring');
  assert.ok(paths('a grain silo grain pouring').filter(p => /grain stream/.test(p.name)).length >= 12);
});

test('round 20: count sixteen EN/BN/HI, twelve mixed groups, BN/HI count+pose+four accessories, ten colours', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['sixteen gorillas', 'ষোলোটি গরিলা', 'सोलह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 16, prompt);
  for (const prompt of [
    'two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats, two ukuleles, two numbats, two harmonicas, two echidnas and two okapis',
    'দুটি গরিলা আর দুটি কোয়ালা আর দুটি স্কুটার আর দুটি প্যাঙ্গোলিন আর দুটি বেহালা আর দুটি ক্যাপিবারা আর দুটি ওমব্যাট আর দুটি উকুলেলে আর দুটি নামবাট আর দুটি হারমোনিকা আর দুটি একিডনা আর দুটি ওকাপি',
    'दो गोरिल्ला और दो कोआला और दो स्कूटर और दो पैंगोलिन और दो वायलिन और दो कैपीबारा और दो वॉम्बैट और दो उकुलेले और दो नंबैट और दो हारमोनिका और दो एकिडना और दो ओकापी',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.length > 700 && drawn.length <= 960, prompt.slice(0, 20) + ' ' + drawn.length);
    assert.equal(drawn.filter(p => /white stocking/.test(p.name)).length, 4, 'okapi pair inside twelve groups');
  }
  for (const subject of ['ওকাপি', 'মাডস্কিপার', 'স্নো গ্রুমার', 'হার্ডি-গার্ডি', 'হোভারক্রাফট', 'শস্য সাইলো']) {
    const prompt = `তিনটি ঘুমন্ত ${subject} লাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  for (const subject of ['ओकापी', 'मडस्किपर', 'स्नो ग्रूमर', 'हर्डी-गर्डी', 'होवरक्राफ्ट', 'अनाज साइलो']) {
    const prompt = `तीन सोया ${subject} लाल रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  // Tenth accessory colour across BN/HI choices (brown বাদামি/भूरा).
  for (const prompt of [
    'তিনটি গরিলা বাদামি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা',
    'तीन गोरिल्ला भूरा रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना',
  ]) assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#9a6a42').length, 6, prompt);
  const scene = directPulseVectorScene({ caption: 'Sixteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 16 && scene.quality.totalPaths <= 300, 'sixteen producer copies fit budget');
});

test('round 20: long fifteen subjects overlap, EN long count fifteen+accessory, BN/HI long eleven ownership', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const fifteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence and a tapir walks by the trees.';
  const staged = extractStagedSubjects(fifteen);
  assert.equal(staged.length, 15);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'fifteen-subject max overlap ' + maxOv.toFixed(3));
  const drawn15 = paths(fifteen);
  assert.ok(drawn15.length <= 960, 'fifteen paths ' + drawn15.length);
  assert.ok(drawn15.some(p => /saddle blanket/.test(p.name)), 'tapir staged');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Fifteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 15);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 30);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, আর একটি টাপির ঝোপের পাশে হাঁটছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, और एक टापिर झाड़ी के पास चल रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 11, prompt.slice(0, 20));
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(drawn.some(p => /tube snout/.test(p.name)), prompt.slice(0, 20) + ' echidna');
    assert.ok(drawn.some(p => /saddle blanket/.test(p.name)), prompt.slice(0, 20) + ' tapir');
  }
});

test('round 20: new subjects four accessories, BN/HI four of ten colours, long count+pose+accessory ownership', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const subject of ['tapir', 'fennec fox', 'road sweeper', 'cherry picker', 'dulcimer', 'kalimba']) {
    const drawn = paths(`a ${subject} with a red bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c84b54'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  for (const prompt of [
    'বাদামি বো, নীল চশমা, সবুজ স্কার্ফ আর গোলাপি হার পরা টাপির',
    'भूरा रिबन, नीला चश्मा, हरा मफलर और गुलाबी हार पहना टापिर',
  ]) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#9a6a42'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / lens ring' && p.stroke === '#4379c8'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#4d9161'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with red bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a tapir walks by the trees.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /saddle blanket/.test(p.name)), 'tapir staged');
});

test('round 21: flaw fixes okapi head, hurdy holes, fennec far ear, sweeper brushes, cherry basket, kalimba bands', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys) };
  };
  assert.ok(planVectorForgeBrain('an okapi').proportions.includes('head a step bigger'));
  const holes = span(paths('a hurdy-gurdy'), /sound hole/i), cover = span(paths('a hurdy-gurdy'), /wheel cover/i);
  assert.ok(holes.n >= 2 && holes.bot > cover.bot, 'sound holes clear below wheel cover');
  assert.ok(span(paths('a fennec fox'), /far ear/i).h >= 150, 'fennec far ear visible');
  assert.ok(span(paths('a road sweeper'), /brush/i).w >= 240, 'sweeper brushes bigger');
  assert.ok(span(paths('a cherry picker'), /basket/i).w >= 220, 'cherry basket bigger');
  assert.ok(span(paths('a cherry picker basket raised'), /basket/i).top < span(paths('a cherry picker'), /basket/i).top, 'basket raised higher');
  const kal = paths('a kalimba with a green scarf and a purple necklace');
  assert.ok(span(kal, /Accessory \/ scarf/).top > span(kal, /tine/i).bot, 'kalimba bands clear of tines');
});

test('round 21: blind subjects binturong, serval, water truck, scissor lift, erhu, steelpan + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['binturong', /white ear tuft|prehensile curl/], ['serval', /huge ear|ear white spot/],
    ['water truck', /tank|spray/i], ['scissor lift', /scissor|platform/i], ['erhu', /soundbox|bow stick/], ['steelpan', /note dent|mallet/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি বিণ্টুরং', /white ear tuft/], ['একটি সার্ভাল', /huge ear/], ['একটি পানির ট্রাক', /tank|spray/i],
    ['একটি সিজার লিফট', /scissor|platform/i], ['একটি এরহু', /soundbox/], ['একটি স্টিলপ্যান', /note dent/],
    ['एक बिंटुरोंग', /white ear tuft/], ['एक सर्वाल', /huge ear/], ['एक पानी का ट्रक', /tank|spray/i],
    ['एक सीज़र लिफ्ट', /scissor|platform/i], ['एक एरहू', /soundbox/], ['एक स्टीलपैन', /note dent/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 21: poses trunk sniffing, ear listening, brush spinning, basket raised, hammer striking, thumb plucking', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a tapir trunk sniffing').pose, 'probing');
  assert.equal(planVectorForgeBrain('a fennec fox ear listening').pose, 'alert');
  assert.ok(paths('a fennec fox ear listening').some(p => /listening arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a road sweeper brush spinning').pose, 'rotating');
  assert.equal(planVectorForgeBrain('a cherry picker basket raised').pose, 'raised');
  assert.equal(planVectorForgeBrain('a dulcimer hammer striking').pose, 'playing');
  assert.equal(planVectorForgeBrain('a kalimba thumb plucking').pose, 'playing');
  assert.ok(paths('a kalimba thumb plucking').some(p => /thumb/i.test(p.name)));
});

test('round 21: count seventeen EN/BN/HI, thirteen mixed groups, BN/HI count+pose+four accessories, eleventh colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['seventeen gorillas', 'সতেরোটি গরিলা', 'सत्रह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 17, prompt);
  const thirteen = paths('two gorillas, two koalas, two scooters, two pangolins, two violins, two capybaras, two wombats, two ukuleles, two numbats, two harmonicas, two echidnas, two okapis and two tapirs');
  assert.ok(thirteen.length > 700 && thirteen.length <= 960, 'thirteen groups ' + thirteen.length);
  assert.ok(thirteen.some(p => /saddle blanket/.test(p.name)), 'tapir pair inside thirteen groups');
  for (const subject of ['টাপির', 'ফেনেক শিয়াল', 'রোড সুইপার', 'চেরি পিকার', 'ডালসিমার', 'কালিম্বা']) {
    const prompt = `তিনটি ঘুমন্ত ${subject} মেরুন বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি হার পরা`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7e3542').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  for (const subject of ['टापिर', 'फेनेक लोमड़ी', 'रोड स्वीपर', 'चेरी पिकर', 'डलसीमर', 'कलिंबा']) {
    const prompt = `तीन सोया ${subject} मैरून रिबन, नीला चश्मा, हरा मफलर और बैंगनी हार पहना`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7e3542').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
  }
  const scene = directPulseVectorScene({ caption: 'Seventeen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 17 && scene.quality.totalPaths <= 300, 'seventeen producer copies fit budget');
});

test('round 21: long sixteen subjects overlap, EN long count sixteen+accessory, BN/HI long twelve ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const sixteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees and a binturong rests on a branch.';
  const staged = extractStagedSubjects(sixteen);
  assert.equal(staged.length, 16);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'sixteen-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(sixteen).length <= 960, 'sixteen paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Sixteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 16);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 32);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, আর একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, और एक बिंटुरोंग डाल पर आराम कर रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 12, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /prehensile curl/.test(p.name)), prompt.slice(0, 20) + ' binturong');
  }
  for (const subject of ['binturong', 'serval', 'water truck', 'scissor lift', 'erhu', 'steelpan']) {
    const drawn = paths(`a ${subject} with a maroon bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#7e3542'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with maroon bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a binturong rests on a branch.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7e3542').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
});

test('round 22: flaw fixes sweeper brush, cherry arc, kalimba glasses, serval head, dulcimer bridges, tapir trunk', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys) };
  };
  const sweeper = paths('a road sweeper brush spinning');
  assert.ok(span(sweeper, /brush/i).w >= 240, 'sweeper brush span kept');
  assert.equal(sweeper.filter(p => /brush bristle/.test(p.name)).length, 9, 'one broom-skirt brush, not a splash');
  assert.ok(sweeper.filter(p => /spin arc/.test(p.name)).length <= 2, 'spin arcs quiet');
  const cherry = paths('a cherry picker basket raised');
  assert.ok(!cherry.some(p => /lift arc/.test(p.name)), 'no blue arc over the basket');
  assert.ok(span(cherry, /basket/i).top < span(paths('a cherry picker'), /basket/i).top, 'basket raised higher');
  const kal = paths('a kalimba with a maroon bow, blue glasses, a green scarf and a purple necklace');
  assert.ok(span(kal, /Accessory \/ lens/).bot <= span(kal, /tine/i).top + 4, 'glasses perch clear above the tines');
  assert.ok(span(kal, /Accessory \/ (scarf|band)/).top > span(kal, /tine/i).bot, 'kalimba bands still clear of tines');
  assert.ok(planVectorForgeBrain('a serval').proportions.includes('head a step bigger'));
  const dul = paths('a dulcimer hammer striking');
  assert.ok(dul.some(p => /zigzag bridge/.test(p.name) && p.stroke === '#5a3a22'), 'bridges dark wood, not muddy yellow');
  assert.ok(!dul.some(p => /zigzag bridge/.test(p.name) && p.stroke === '#e8c84a'), 'no yellow zigzag');
  assert.ok(dul.some(p => /hammer head/.test(p.name) && p.fill === '#e8dcc0'), 'hammer head pale wood');
  assert.ok(span(paths('a tapir trunk sniffing'), /trunk/i).w >= 130, 'tapir trunk reaches clear of the face');
});

test('round 22: blind subjects fossa, caracal, vacuum truck, telehandler, shamisen, cajon + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['fossa', /body-length tail|long whisker/], ['caracal', /black ear tuft/],
    ['vacuum truck', /debris tank|suction hose/], ['telehandler', /telescopic boom|fork carriage/],
    ['shamisen', /skin membrane|bachi/], ['cajon', /tapa panel|sound hole/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি ফোসা', /body-length tail/], ['একটি কারাকাল', /black ear tuft/],
    ['একটি ভ্যাকুয়াম ট্রাক', /debris tank/], ['একটি টেলিহ্যান্ডলার', /telescopic boom/],
    ['একটি শামিসেন', /skin membrane/], ['একটি কাহোন', /tapa panel/],
    ['एक फोसा', /body-length tail/], ['एक काराकल', /black ear tuft/],
    ['एक वैक्यूम ट्रक', /debris tank/], ['एक टेलीहैंडलर', /telescopic boom/],
    ['एक शमिसेन', /skin membrane/], ['एक काहोन', /tapa panel/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 22: poses tail curling, ear swivelling, spraying, platform rising, bow playing, mallet striking', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a binturong tail curling').pose, 'curled');
  assert.ok(paths('a binturong tail curling').some(p => /curling spiral/.test(p.name)));
  assert.equal(planVectorForgeBrain('a serval ear swivelling').pose, 'alert');
  assert.ok(paths('a serval ear swivelling').some(p => /ear swivel arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a water truck spraying').pose, 'spraying');
  assert.ok(paths('a water truck spraying').filter(p => /water spray fan/.test(p.name)).length
    > paths('a water truck').filter(p => /water spray fan/.test(p.name)).length, 'spraying fans wider than resting');
  assert.equal(planVectorForgeBrain('a scissor lift platform rising').pose, 'raised');
  const platTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /platform/i.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(platTop('a scissor lift platform rising') < platTop('a scissor lift'), 'rising platform higher than standing');
  assert.equal(planVectorForgeBrain('an erhu bow playing').pose, 'playing');
  assert.ok(paths('an erhu bow playing').some(p => /bow arc/.test(p.name)));
  assert.ok(!paths('an erhu bow playing').some(p => /Accessory \/ bow/.test(p.name)), 'instrument bow is not a hair bow');
  assert.equal(planVectorForgeBrain('a steelpan mallet striking').pose, 'playing');
  assert.ok(paths('a steelpan mallet striking').some(p => /mallet impact star/.test(p.name)));
});

test('round 22: count eighteen EN/BN/HI, fourteen mixed groups, BN/HI count+pose+four accessories, twelfth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['eighteen gorillas', 'আঠারোটি গরিলা', 'अट्ठारह गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 18, prompt);
  const fourteen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas and two caracals');
  assert.ok(fourteen.length > 700 && fourteen.length <= 960, 'fourteen groups ' + fourteen.length);
  assert.ok(fourteen.some(p => /black ear tuft/.test(p.name)), 'caracal pair inside fourteen groups');
  for (const [subject, pose, signal] of [['বিণ্টুরং', 'লেজ গুটাচ্ছে', /curling spiral/], ['সার্ভাল', 'কান ঘোরাচ্ছে', /ear swivel arc/],
    ['পানির ট্রাক', 'পানি ছিটাচ্ছে', /spray arc/], ['সিজার লিফট', 'প্ল্যাটফর্ম উঠছে', /lift arrow/],
    ['এরহু', 'ছড়ি বাজাচ্ছে', /bow arc/], ['স্টিলপ্যান', 'ম্যালেট মারছে', /mallet impact/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি জলপাই বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7d8c4f').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['बिंटुरोंग', 'पूंछ लपेट', /curling spiral/], ['सर्वाल', 'कान घुमा', /ear swivel arc/],
    ['पानी का ट्रक', 'पानी छिड़क', /spray arc/], ['सीज़र लिफ्ट', 'प्लेटफ़ॉर्म उठ', /lift arrow/],
    ['एरहू', 'गज बजा', /bow arc/], ['स्टीलपैन', 'मैलेट मार', /mallet impact/]] as [string, string, RegExp][]) {
    const prompt = `तीन जैतूनी धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7d8c4f').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Eighteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 18 && scene.quality.totalPaths <= 300, 'eighteen producer copies fit budget');
});

test('round 22: long seventeen subjects overlap, EN long count seventeen+accessory, BN/HI long thirteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const seventeen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch and a fossa prowls by the fence.';
  const staged = extractStagedSubjects(seventeen);
  assert.equal(staged.length, 17);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'seventeen-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(seventeen).length <= 960, 'seventeen paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Seventeen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 17);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 34);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, আর একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, और एक सर्वाल घास में खड़ा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 13, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /huge ear/.test(p.name)), prompt.slice(0, 20) + ' serval');
  }
  for (const subject of ['fossa', 'caracal', 'vacuum truck', 'telehandler', 'shamisen', 'cajon']) {
    const drawn = paths(`a ${subject} with an olive bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#7d8c4f'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with olive bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a fossa prowls by the fence.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7d8c4f').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /body-length tail/.test(p.name)), 'fossa inside long scene');
});

test('round 23: flaw fixes caracal ears, fossa head, shamisen bachi, dulcimer arc, vacuum door, cajon hole', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs) };
  };
  assert.ok(planVectorForgeBrain('a caracal').proportions.includes('wider shorter ears'));
  const ear = span(paths('a caracal'), /wide ear/);
  assert.ok(ear.w > ear.h, 'caracal ears wider than tall, not deer-like');
  assert.ok(span(paths('a caracal'), /black ear tuft/).h < 130, 'caracal tufts shorter');
  assert.ok(planVectorForgeBrain('a fossa').proportions.includes('head a step bigger'));
  const bachi = paths('a shamisen bachi striking');
  assert.ok(bachi.some(p => /bachi grip/.test(p.name)), 'bachi is held, not a flag');
  assert.ok(span(bachi, /bachi plectrum/).h >= 200, 'bachi fan reads at thumbnail size');
  const dul = paths('a dulcimer hammer striking');
  assert.ok(dul.filter(p => /hammer arc/.test(p.name)).length <= 1, 'one quiet strike arc');
  assert.ok(dul.filter(p => /impact star/.test(p.name)).length <= 3, 'impact ticks quiet');
  const vac = paths('a vacuum truck');
  assert.ok(!vac.some(p => /door hub|clamp ring/.test(p.name)), 'rear door is not a wheel');
  assert.ok(vac.some(p => /door hinge/.test(p.name)) && vac.some(p => /latch bar/.test(p.name)), 'hinged door with latch');
  assert.ok(span(vac, /tank stripe/).h <= 30, 'tank stripe half as thick');
  const caj = paths('a cajon hand slapping');
  assert.ok(span(caj, /sound hole/).w <= 90, 'sound hole inside the side face');
  assert.ok(span(caj, /sound hole rim/).right < 830, 'sound hole rim unclipped');
});

test('round 23: blind subjects civet, margay, hydro excavator, rough-terrain crane, koto, djembe + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['civet', /black mask|neck band|ringed tail/], ['margay', /long ringed tail|ear white spot/],
    ['hydro excavator', /spray wand|dug hole|water tank/], ['rough-terrain crane', /operator cab|off-road tyre|crate load/],
    ['koto', /movable bridge/], ['djembe', /rope tension|skin head/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি সিভেট', /black mask/], ['একটি মার্গে', /long ringed tail/],
    ['একটি হাইড্রো এক্সকাভেটর', /spray wand/], ['একটি রাফ-টেরেইন ক্রেন', /operator cab/],
    ['একটি কোতো', /movable bridge/], ['একটি জেম্বে', /rope tension/],
    ['एक सिवेट', /black mask/], ['एक मारगे', /long ringed tail/],
    ['एक हाइड्रो एक्सकेवेटर', /spray wand/], ['एक रफ-टेरेन क्रेन', /operator cab/],
    ['एक कोतो', /movable bridge/], ['एक जेम्बे', /rope tension/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 23: poses fossa tail curling/sniffing, caracal ears erect, vacuum hose lowering, telehandler boom raised, shamisen bachi striking, cajon hand slapping', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a fossa tail curling').pose, 'curled');
  assert.ok(paths('a fossa tail curling').some(p => /curling spiral/.test(p.name)));
  assert.equal(planVectorForgeBrain('a fossa sniffing').pose, 'probing');
  assert.ok(paths('a fossa sniffing').some(p => /sniff arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a caracal ears erect').pose, 'alert');
  assert.ok(paths('a caracal ears erect').some(p => /erect ear arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a vacuum truck hose lowering').pose, 'lowering');
  const nozzleBot = (prompt: string) => Math.max(...paths(prompt).filter(p => /suction nozzle/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(nozzleBot('a vacuum truck hose lowering') > nozzleBot('a vacuum truck'), 'lowering nozzle reaches the grate');
  assert.equal(planVectorForgeBrain('a telehandler boom raised').pose, 'raised');
  const crateTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /Detail \/ crate$/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(crateTop('a telehandler boom raised') < crateTop('a telehandler'), 'raised pallet higher than standing');
  assert.equal(planVectorForgeBrain('a shamisen bachi striking').pose, 'playing');
  assert.ok(paths('a shamisen bachi striking').some(p => /bachi impact star/.test(p.name)));
  assert.equal(planVectorForgeBrain('a cajon hand slapping').pose, 'playing');
  assert.ok(paths('a cajon hand slapping').some(p => /slap impact star/.test(p.name)));
});

test('round 23: count nineteen EN/BN/HI, fifteen mixed groups, BN/HI count+pose+four accessories, thirteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['nineteen gorillas', 'ঊনিশটি গরিলা', 'उन्नीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 19, prompt);
  const fifteen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals and two civets');
  assert.ok(fifteen.length > 700 && fifteen.length <= 960, 'fifteen groups ' + fifteen.length);
  assert.ok(fifteen.some(p => /black mask/.test(p.name)), 'civet pair inside fifteen groups');
  const fifteenBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল আর দুটি সিভেট');
  assert.ok(fifteenBn.length <= 960 && fifteenBn.some(p => /black mask/.test(p.name)), 'fifteen BN groups ' + fifteenBn.length);
  for (const [subject, pose, signal] of [['ফোসা', 'লেজ গুটাচ্ছে', /curling spiral/], ['কারাকাল', 'কান খাড়া', /erect ear arc/],
    ['ভ্যাকুয়াম ট্রাক', 'হোস নামাচ্ছে', /suction dust/], ['টেলিহ্যান্ডলার', 'বুম তোলা', /lift arrow/],
    ['শামিসেন', 'বাচি মারছে', /bachi impact/], ['কাহোন', 'হাতে চাপড়', /slap impact/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি ল্যাভেন্ডার বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#a58fd0').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['फोसा', 'पूंछ लपेट', /curling spiral/], ['काराकल', 'कान खड़े', /erect ear arc/],
    ['वैक्यूम ट्रक', 'होज़ उतार', /suction dust/], ['टेलीहैंडलर', 'बूम उठा', /lift arrow/],
    ['शमिसेन', 'बाची मार', /bachi impact/], ['काहोन', 'हाथ थाप', /slap impact/]] as [string, string, RegExp][]) {
    const prompt = `तीन लैवेंडर धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#a58fd0').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Nineteen gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 19 && scene.quality.totalPaths <= 300, 'nineteen producer copies fit budget');
});

test('round 23: long eighteen subjects overlap, EN long count eighteen+accessory, BN/HI long fourteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const eighteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence and a civet walks by the hedge.';
  const staged = extractStagedSubjects(eighteen);
  assert.equal(staged.length, 18);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'eighteen-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(eighteen).length <= 960, 'eighteen paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Eighteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 18);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 36);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, আর একটি সিভেট ঝোপের পাশে হাঁটছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, और एक सिवेट झाड़ी के पास चल रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 14, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /black mask/.test(p.name)), prompt.slice(0, 20) + ' civet');
  }
  for (const subject of ['civet', 'margay', 'hydro excavator', 'rough-terrain crane', 'koto', 'djembe']) {
    const drawn = paths(`a ${subject} with a lavender bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#a58fd0'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with lavender bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a fossa tail curling by the fence.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#a58fd0').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /curling spiral/.test(p.name)), 'fossa pose inside long scene');
});

test('round 24: flaw fixes koto board/bridges, margay eye, shamisen grip, hydro boiler, crane pads, fossa arc', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.ok(span(paths('a koto'), /^Body$/).h < 210, 'koto board thinner, not a log');
  const bridgeH = paths('a koto').filter(p => /movable bridge/.test(p.name))
    .map(p => Math.max(...p.nodes.map(n => n.y)) - Math.min(...p.nodes.map(n => n.y)));
  assert.ok(new Set(bridgeH.map(h => Math.round(h / 6))).size >= 4, 'bridge heights vary: ' + bridgeH.map(h => Math.round(h)).join(','));
  const eye = span(paths('a margay'), /Head \/ eye$/);
  assert.ok(eye.h >= 34, 'margay eye bigger: ' + eye.h);
  const grip = span(paths('a shamisen bachi striking'), /bachi grip/);
  assert.ok(grip.w > 180 && grip.right > 640, 'bachi grip arm comes from the right, off the neck');
  assert.ok(span(paths('a hydro excavator'), /boiler cabinet/).w > 100, 'boiler cabinet wider');
  const pads = paths('a rough-terrain crane').filter(p => /outrigger pad/.test(p.name));
  assert.ok(pads.length === 2 && pads.every(p => Math.max(...p.nodes.map(n => n.x)) - Math.min(...p.nodes.map(n => n.x)) > 120), 'outrigger pads bigger');
  assert.ok(span(paths('a fossa sniffing'), /sniff arc/).right < 840, 'sniff arc clear of the right leaf');
});

test('round 24: blind subjects genet, ocelot, crawler crane, suction dredger, conga, gayageum + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['genet', /dorsal stripe|genet spot/], ['ocelot', /chain rosette|cheek stripe/],
    ['crawler crane', /lattice boom|crawler track/], ['suction dredger', /suction ladder|cutter head/],
    ['conga', /side lug|stand leg/], ['gayageum', /curved head|tassel/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি জেনেট', /dorsal stripe/], ['একটি ওসেলট', /chain rosette/],
    ['একটি ক্রলার ক্রেন', /lattice boom/], ['একটি সাকশন ড্রেজার', /suction ladder/],
    ['একটি কঙ্গা', /side lug/], ['একটি গায়াগেউম', /curved head/],
    ['एक जेनेट', /dorsal stripe/], ['एक ओसेलॉट', /chain rosette/],
    ['एक क्रॉलर क्रेन', /lattice boom/], ['एक सक्शन ड्रेजर', /suction ladder/],
    ['एक कोंगा', /side lug/], ['एक गायागुम', /curved head/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 24: poses civet crest raised, margay climbing, hydro wand spraying, crane hook lowering, koto plucking, djembe bass slap', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a civet crest raised').pose, 'alert');
  assert.ok(paths('a civet crest raised').some(p => /crest arc/.test(p.name)));
  const crestH = (prompt: string) => { const m = paths(prompt).filter(p => /dorsal crest/.test(p.name)); return Math.max(...m.flatMap(p => p.nodes.map(n => n.y))) - Math.min(...m.flatMap(p => p.nodes.map(n => n.y))); };
  assert.ok(crestH('a civet crest raised') > crestH('a civet') * 1.6, 'raised crest taller');
  assert.equal(planVectorForgeBrain('a margay climbing').pose, 'climbing');
  assert.ok(paths('a margay climbing').some(p => /climbing branch/.test(p.name)));
  assert.equal(planVectorForgeBrain('a hydro excavator wand spraying').pose, 'spraying');
  assert.ok(paths('a hydro excavator wand spraying').some(p => /wand spray arc/.test(p.name)));
  assert.equal(planVectorForgeBrain('a rough-terrain crane hook lowering').pose, 'lowering');
  const crateTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /crate load/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(crateTop('a rough-terrain crane hook lowering') > crateTop('a rough-terrain crane'), 'lowering crate nearer the ground');
  assert.ok(paths('a rough-terrain crane hook lowering').some(p => /lower arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a koto plucking').pose, 'playing');
  assert.ok(paths('a koto plucking').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a djembe bass slap').pose, 'playing');
  assert.ok(paths('a djembe bass slap').some(p => /bass ring/.test(p.name)));
});

test('round 24: count twenty EN/BN/HI, sixteen mixed groups, BN/HI count+pose+four accessories, fourteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty gorillas', 'কুড়িটি গরিলা', 'बीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 20, prompt);
  const sixteen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets and two genets');
  assert.ok(sixteen.length > 700 && sixteen.length <= 960, 'sixteen groups ' + sixteen.length);
  assert.ok(sixteen.some(p => /dorsal stripe/.test(p.name)), 'genet pair inside sixteen groups');
  const sixteenBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট আর দুটি জেনেট');
  assert.ok(sixteenBn.length <= 960 && sixteenBn.some(p => /dorsal stripe/.test(p.name)), 'sixteen BN groups ' + sixteenBn.length);
  for (const [subject, pose, signal] of [['সিভেট', 'ঝুঁটি খাড়া', /crest arc/], ['মার্গে', 'ডালে উঠছে', /climbing branch/],
    ['হাইড্রো এক্সকাভেটর', 'ওয়ান্ডে পানি', /wand spray arc/], ['রাফ-টেরেইন ক্রেন', 'হুক নামাচ্ছে', /lower arrow/],
    ['কোতো', 'তার টোকা', /pluck ring/], ['জেম্বে', 'বেস চাপড়', /bass ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি মিন্ট বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7fc8a9').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['सिवेट', 'कलगी खड़ी', /crest arc/], ['मारगे', 'चढ़ रही', /climbing branch/],
    ['हाइड्रो एक्सकेवेटर', 'वैंड छिड़क', /wand spray arc/], ['रफ-टेरेन क्रेन', 'हुक उतार', /lower arrow/],
    ['कोतो', 'तार छेड़', /pluck ring/], ['जेम्बे', 'बास थाप', /bass ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन मिंट धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7fc8a9').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 20 && scene.quality.totalPaths <= 300, 'twenty producer copies fit budget');
});

test('round 24: long nineteen subjects overlap, EN long count nineteen+accessory, BN/HI long fifteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const nineteen = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge and a genet slips past the gate.';
  const staged = extractStagedSubjects(nineteen);
  assert.equal(staged.length, 19);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'nineteen-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(nineteen).length <= 960, 'nineteen paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Nineteen gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 19);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 38);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, আর একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, और एक जेनेट गेट के पास से जा रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 15, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /dorsal stripe/.test(p.name)), prompt.slice(0, 20) + ' genet');
  }
  for (const subject of ['genet', 'ocelot', 'crawler crane', 'suction dredger', 'conga', 'gayageum']) {
    const drawn = paths(`a ${subject} with a mint bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#7fc8a9'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with mint bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a civet crest raised by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#7fc8a9').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /crest arc/.test(p.name)), 'civet pose inside long scene');
});

test('round 25: flaw fixes genet ears, ocelot chain, crawler lattice, dredger spud, gayageum head, margay branch', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.equal(paths('a genet').filter(p => /pointed ear/.test(p.name)).length, 2, 'genet two ears, no crown spike');
  assert.ok(span(paths('a genet'), /pointed ear/).h < 130, 'genet ears shorter');
  assert.ok(paths('an ocelot').filter(p => /chain link/.test(p.name)).length === 2, 'ocelot rosettes linked in chains');
  assert.ok(span(paths('an ocelot'), /chain rosette/).w > 340, 'chain rosettes span the flank');
  assert.equal(paths('a crawler crane').filter(p => /lattice brace/.test(p.name)).length, 4, 'one open diagonal per bay');
  assert.ok(span(paths('a suction dredger'), /spud pole/).w < 40, 'spud pole thinner');
  assert.ok(span(paths('a gayageum'), /curved head$/).h > 150, 'gayageum curved head taller');
  assert.ok(paths('a gayageum').some(p => /curved head rim/.test(p.name)), 'curved head rim traces the hook');
  assert.ok(span(paths('a margay climbing'), /climbing branch/).top > 780, 'margay branch under the feet');
});

test('round 25: blind subjects kinkajou, jaguarundi, reach stacker, bucket-wheel excavator, berimbau, geomungo + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['kinkajou', /prehensile curl/], ['jaguarundi', /plain long tail|plain fur/],
    ['reach stacker', /spreader|shipping container/], ['bucket-wheel excavator', /bucket wheel|bucket tooth/],
    ['berimbau', /gourd resonator|steel string/], ['geomungo', /raised fret|plectrum stick/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি কিঙ্কাজু', /prehensile curl/], ['একটি জাগুয়ারুন্ডি', /plain long tail/],
    ['একটি রিচ স্ট্যাকার', /spreader/], ['একটি বাকেট-হুইল এক্সকাভেটর', /bucket wheel/],
    ['একটি বেরিম্বাউ', /gourd resonator/], ['একটি গেওমুঙ্গো', /raised fret/],
    ['एक किंकाजू', /prehensile curl/], ['एक जगुआरुंडी', /plain long tail/],
    ['एक रीच स्टैकर', /spreader/], ['एक बकेट-व्हील एक्सकेवेटर', /bucket wheel/],
    ['एक बेरिंबाउ', /gourd resonator/], ['एक गेओमुंगो', /raised fret/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 25: poses genet tail raised, ocelot prowling, crawler hook lowering, dredger spoil spraying, conga slap, gayageum plucking', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a genet tail raised').pose, 'alert');
  assert.ok(paths('a genet tail raised').some(p => /raised ringed tail/.test(p.name)));
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /ringed tail/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('a genet tail raised') < tailTop('a genet') - 120, 'raised tail arcs up');
  assert.equal(planVectorForgeBrain('an ocelot prowling').pose, 'prowling');
  assert.ok(paths('an ocelot prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a crawler crane hook lowering').pose, 'lowering');
  const crateTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /crate load/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(crateTop('a crawler crane hook lowering') > crateTop('a crawler crane'), 'lowering crate nearer the ground');
  assert.ok(paths('a crawler crane hook lowering').some(p => /lower arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a suction dredger spoil spraying').pose, 'spraying');
  assert.ok(paths('a suction dredger spoil spraying').filter(p => /spoil spray/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a conga slap').pose, 'playing');
  assert.ok(paths('a conga slap').some(p => /slap impact star/.test(p.name)));
  assert.equal(planVectorForgeBrain('a gayageum plucking').pose, 'playing');
  assert.ok(paths('a gayageum plucking').some(p => /pluck ring/.test(p.name)));
});

test('round 25: count twenty-one EN/BN/HI, seventeen mixed groups, BN/HI count+pose+four accessories, fifteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-one gorillas', 'একুশটি গরিলা', 'इक्कीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 21, prompt);
  const seventeen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets and two kinkajous');
  assert.ok(seventeen.length > 700 && seventeen.length <= 960, 'seventeen groups ' + seventeen.length);
  assert.ok(seventeen.some(p => /prehensile curl/.test(p.name)), 'kinkajou pair inside seventeen groups');
  const seventeenBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট আর দুটি কিঙ্কাজু');
  assert.ok(seventeenBn.length <= 960 && seventeenBn.some(p => /prehensile curl/.test(p.name)), 'seventeen BN groups ' + seventeenBn.length);
  for (const [subject, pose, signal] of [['জেনেট', 'লেজ তোলা', /raised ringed tail/], ['ওসেলট', 'গুঁড়ি মেরে', /prowl paw/],
    ['ক্রলার ক্রেন', 'হুক নামাচ্ছে', /lower arrow/], ['সাকশন ড্রেজার', 'মাটি ছিটাচ্ছে', /spoil spray/],
    ['কঙ্গা', 'চাপড়', /slap impact star/], ['গায়াগেউম', 'তার টোকা', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি পীচ বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#f2a56b').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['जेनेट', 'पूंछ उठी', /raised ringed tail/], ['ओसेलॉट', 'दबे पाँव', /prowl paw/],
    ['क्रॉलर क्रेन', 'हुक उतार', /lower arrow/], ['सक्शन ड्रेजर', 'मिट्टी छिड़क', /spoil spray/],
    ['कोंगा', 'थाप', /slap impact star/], ['गायागुम', 'तार छेड़', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन पीच धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#f2a56b').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-one gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 21 && scene.quality.totalPaths <= 300, 'twenty-one producer copies fit budget');
});

test('round 25: long twenty subjects overlap, EN long count twenty+accessory, BN/HI long sixteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twenty = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate and an ocelot prowling by the grass.';
  const staged = extractStagedSubjects(twenty);
  assert.equal(staged.length, 20);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twenty).length <= 960, 'twenty paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 20);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 40);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, আর একটি ওসেলট ঘাসের পাশে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, और एक ओसेलॉट घास के पास है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 16, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /chain rosette/.test(p.name)), prompt.slice(0, 20) + ' ocelot');
  }
  for (const subject of ['kinkajou', 'jaguarundi', 'reach stacker', 'bucket-wheel excavator', 'berimbau', 'geomungo']) {
    const drawn = paths(`a ${subject} with a peach bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#f2a56b'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the fifteen colours on a new subject.
  for (const prompt of ['একটি পীচ বো, মিন্ট চশমা, ল্যাভেন্ডার স্কার্ফ আর জলপাই গলার হার পরা কিঙ্কাজু',
    'एक पीच धनुष, मिंट चश्मा, लैवेंडर मफलर और जैतूनी हार पहना किंकाजू']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#f2a56b'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#7fc8a9'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#a58fd0'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#7d8c4f'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with peach bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a genet tail raised by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#f2a56b').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /raised ringed tail/.test(p.name)), 'genet pose inside long scene');
});

test('round 26: flaw fixes kinkajou curl+fur, jaguarundi flat head, reach pivot, berimbau hand, geomungo frets, bucket bench', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.ok(span(paths('a kinkajou'), /prehensile curl/).w > 130, 'kinkajou curl bigger');
  assert.ok(paths('a kinkajou').filter(p => /fur mark/.test(p.name)).length >= 10, 'kinkajou fur marks on body');
  assert.ok(paths('a jaguarundi').some(p => /flat crown/.test(p.name)), 'jaguarundi flat crown');
  assert.ok(span(paths('a jaguarundi'), /flat crown/).h < 70, 'flat crown is flat');
  const pivot = span(paths('a reach stacker'), /boom pivot$/);
  const cab = span(paths('a reach stacker'), /operator cab/);
  assert.ok(pivot.right < cab.left + 10, 'boom pivot separate from cab');
  assert.ok(paths('a reach stacker').some(p => /pivot tower/.test(p.name)), 'pivot on its own tower');
  assert.ok(paths('a berimbau playing').some(p => /shaker hand/.test(p.name)), 'berimbau shaker in hand');
  assert.ok(paths('a berimbau').some(p => /shaker arm/.test(p.name)), 'shaker arm even at rest');
  assert.ok(span(paths('a geomungo'), /raised fret/).h > 76, 'geomungo frets taller');
  assert.ok(paths('a geomungo').filter(p => /fret cap/.test(p.name)).length >= 8, 'fret caps read');
  assert.ok(paths('a bucket-wheel excavator digging').filter(p => /bite notch/.test(p.name)).length >= 3, 'wheel bites bench');
  assert.ok(span(paths('a bucket-wheel excavator'), /dirt bench/).h > 330, 'bench face tall against wheel');
});

test('round 26: blind subjects tayra, oncilla, straddle carrier, dragline excavator, kora, balafon + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['tayra', /pale head|throat patch/], ['oncilla', /dense rosette|big round ear/],
    ['straddle carrier', /gantry leg|top beam/], ['dragline excavator', /drag bucket|drag cable/],
    ['kora', /calabash body|tuning ring/], ['balafon', /wooden key|gourd resonator/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি টায়রা', /pale head/], ['একটি অনসিলা', /dense rosette/],
    ['একটি স্ট্র্যাডল ক্যারিয়ার', /gantry leg/], ['একটি ড্র্যাগলাইন এক্সকাভেটর', /drag bucket/],
    ['একটি কোরা', /calabash body/], ['একটি বালাফন', /wooden key/],
    ['एक टायरा', /pale head/], ['एक ऑन्सिला', /dense rosette/],
    ['एक स्ट्रैडल कैरियर', /gantry leg/], ['एक ड्रैगलाइन एक्सकेवेटर', /drag bucket/],
    ['एक कोरा', /calabash body/], ['एक बालाफ़ोन', /wooden key/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 26: poses kinkajou tail curling, jaguarundi prowling, reach container raised, bucket digging, berimbau/geomungo playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a kinkajou tail curling').pose, 'curled');
  assert.ok(paths('a kinkajou tail curling').some(p => /branch stub/.test(p.name)), 'curl wraps branch');
  const curlW = (prompt: string) => {
    const m = paths(prompt).filter(p => /prehensile curl/.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x));
    return Math.max(...xs) - Math.min(...xs);
  };
  assert.ok(curlW('a kinkajou tail curling') > curlW('a kinkajou'), 'curling curl bigger still');
  assert.equal(planVectorForgeBrain('a jaguarundi prowling').pose, 'prowling');
  assert.ok(paths('a jaguarundi prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a reach stacker container raised').pose, 'raised');
  const contTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /shipping container/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(contTop('a reach stacker container raised') < contTop('a reach stacker') - 60, 'container raised higher');
  assert.equal(planVectorForgeBrain('a bucket-wheel excavator digging').pose, 'digging');
  assert.ok(paths('a bucket-wheel excavator digging').filter(p => /flying dirt|bite streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a berimbau playing').pose, 'playing');
  assert.ok(paths('a berimbau playing').filter(p => /shaker shake arc/.test(p.name)).length >= 3);
  assert.equal(planVectorForgeBrain('a geomungo playing').pose, 'playing');
  assert.ok(paths('a geomungo playing').some(p => /pluck ring/.test(p.name)));
});

test('round 26: count twenty-two EN/BN/HI, eighteen mixed groups, BN/HI count+pose+four accessories, sixteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-two gorillas', 'বাইশটি গরিলা', 'बाईस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 22, prompt);
  const eighteen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous and two tayras');
  assert.ok(eighteen.length > 700 && eighteen.length <= 960, 'eighteen groups ' + eighteen.length);
  assert.ok(eighteen.some(p => /pale head|throat patch/.test(p.name)), 'tayra pair inside eighteen groups');
  const eighteenBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু আর দুটি টায়রা');
  assert.ok(eighteenBn.length <= 960 && eighteenBn.some(p => /pale head|throat patch/.test(p.name)), 'eighteen BN groups ' + eighteenBn.length);
  for (const [subject, pose, signal] of [['কিঙ্কাজু', 'লেজ পেঁচাচ্ছে', /branch stub/], ['জাগুয়ারুন্ডি', 'গুঁড়ি মেরে', /prowl paw/],
    ['রিচ স্ট্যাকার', 'কন্টেইনার তোলা', /lift arrow/], ['বাকেট-হুইল এক্সকাভেটর', 'খুঁড়ছে', /bite streak/],
    ['বেরিম্বাউ', 'বাজাচ্ছে', /shaker shake arc/], ['গেওমুঙ্গো', 'বাজাচ্ছে', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি প্রবাল বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e86a5a').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['किंकाजू', 'पूंछ लपेट', /branch stub/], ['जगुआरुंडी', 'दबे पाँव', /prowl paw/],
    ['रीच स्टैकर', 'कंटेनर उठा', /lift arrow/], ['बकेट-व्हील एक्सकेवेटर', 'खोद रहा', /bite streak/],
    ['बेरिंबाउ', 'बजा रहा', /shaker shake arc/], ['गेओमुंगो', 'बजा रहा', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन मूंगा धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e86a5a').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-two gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 22 && scene.quality.totalPaths <= 300, 'twenty-two producer copies fit budget');
});

test('round 26: long twenty-one subjects overlap, EN long count twenty-one+accessory, BN/HI long seventeen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentyOne = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass and a kinkajou rests by the leaves.';
  const staged = extractStagedSubjects(twentyOne);
  assert.equal(staged.length, 21);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-one-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentyOne).length <= 960, 'twenty-one paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-one gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 21);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 42);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, আর একটি কিঙ্কাজু পাতার পাশে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, और एक किंकाजू पत्तों के पास है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 17, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /prehensile curl/.test(p.name)), prompt.slice(0, 20) + ' kinkajou');
  }
  for (const subject of ['tayra', 'oncilla', 'straddle carrier', 'dragline excavator', 'kora', 'balafon']) {
    const drawn = paths(`a ${subject} with a coral bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#e86a5a'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the sixteen colours on a new subject.
  for (const prompt of ['একটি প্রবাল বো, মিন্ট চশমা, ল্যাভেন্ডার স্কার্ফ আর জলপাই গলার হার পরা টায়রা',
    'एक मूंगा धनुष, मिंट चश्मा, लैवेंडर मफलर और जैतूनी हार पहना टायरा']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#e86a5a'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#7fc8a9'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#a58fd0'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#7d8c4f'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with coral bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a kinkajou tail curling by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e86a5a').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /branch stub/.test(p.name)), 'kinkajou pose inside long scene');
});

test('round 27: flaw fixes tayra bushier+contrast, oncilla rosettes, straddle brace, dragline bucket, kora fan, balafon steps', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.ok(span(paths('a tayra'), /bushy tail$/).h > 110, 'tayra tail bushier');
  assert.ok(paths('a tayra').some(p => /pale head/.test(p.name) && p.fill === '#ecd9b8'), 'tayra head paler against dark body');
  assert.ok(paths('an oncilla').filter(p => /dense rosette/.test(p.name)).length >= 18, 'oncilla rosettes denser');
  assert.ok(span(paths('an oncilla'), /dense rosette/).w > 0 && paths('an oncilla').filter(p => /dense rosette/.test(p.name)).every(p => {
    const xs = p.nodes.map(n => n.x); return Math.max(...xs) - Math.min(...xs) < 52;
  }), 'oncilla rosettes smaller');
  assert.ok(paths('a straddle carrier').filter(p => /cross brace/.test(p.name)).every(p => p.stroke === '#8fa8bc' && p.width <= 7), 'straddle brace lighter');
  assert.ok(span(paths('a dragline excavator digging'), /drag bucket/).right > 880, 'dragline bucket deeper into bench');
  assert.ok(paths('a kora').filter(p => /string fan/.test(p.name)).length >= 13, 'kora fan thirteen strings');
  assert.ok(paths('a kora').filter(p => /fan edge/.test(p.name)).length >= 2, 'kora fan edges read');
  const keyTops = paths('a balafon').filter(p => /wooden key/.test(p.name))
    .map(p => Math.min(...p.nodes.map(n => n.y))).sort((a, b) => a - b);
  assert.ok(keyTops.length === 8 && keyTops[7] - keyTops[0] > 130, 'balafon key steps readable ' + (keyTops[7] - keyTops[0]));
  assert.ok(paths('a balafon').filter(p => /key step/.test(p.name)).length >= 8, 'balafon step edges highlighted');
});

test('round 27: blind subjects olinguito, kodkod, rubber-tyred gantry crane, rope shovel, ngoni, mbira + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['olinguito', /round face|woolly fur/], ['kodkod', /dark spot|short thick tail/],
    ['rubber-tyred gantry crane', /top girder|bogie|stacked container/], ['rope shovel', /dipper stick|dipper bucket/],
    ['ngoni', /boat body|skin face/], ['mbira', /metal key|bottlecap buzzer/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি অলিঙ্গুইতো', /round face/], ['একটি কডকড', /dark spot/],
    ['একটি রাবার-টায়ার গ্যান্ট্রি ক্রেন', /top girder/], ['একটি রোপ শোভেল', /dipper bucket/],
    ['একটি ঙোনি', /boat body/], ['একটি এমবিরা', /metal key/],
    ['एक ओलिंगुइतो', /round face/], ['एक कोडकोड', /dark spot/],
    ['एक रबर-टायर गैंट्री क्रेन', /top girder/], ['एक रोप शॉवेल', /dipper bucket/],
    ['एक न्गोनी', /boat body/], ['एक एम्बिरा', /metal key/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 27: poses tayra tail raised, oncilla prowling, straddle container raised, dragline digging, kora/balafon playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a tayra tail raised').pose, 'alert');
  assert.ok(paths('a tayra tail raised').some(p => /raised plume tip/.test(p.name)), 'tayra plume up');
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /bushy tail$/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('a tayra tail raised') < tailTop('a tayra') - 120, 'raised tail far higher');
  assert.equal(planVectorForgeBrain('an oncilla prowling').pose, 'prowling');
  assert.ok(paths('an oncilla prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a straddle carrier container raised').pose, 'raised');
  const contTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /shipping container/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(contTop('a straddle carrier container raised') < contTop('a straddle carrier') - 60, 'container raised higher');
  assert.equal(planVectorForgeBrain('a dragline excavator digging').pose, 'digging');
  assert.ok(paths('a dragline excavator digging').filter(p => /flying dirt|drag streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a kora playing').pose, 'playing');
  assert.ok(paths('a kora playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a balafon playing').pose, 'playing');
  assert.ok(paths('a balafon playing').filter(p => /strike ring/.test(p.name)).length >= 3);
});

test('round 27: count twenty-three EN/BN/HI, nineteen mixed groups, BN/HI count+pose+four accessories, seventeenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-three gorillas', 'তেইশটি গরিলা', 'तेईस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 23, prompt);
  const nineteen = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras and two oncillas');
  assert.ok(nineteen.length > 700 && nineteen.length <= 960, 'nineteen groups ' + nineteen.length);
  assert.ok(nineteen.some(p => /dense rosette|big round ear/.test(p.name)), 'oncilla pair inside nineteen groups');
  const nineteenBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা আর দুটি অনসিলা');
  assert.ok(nineteenBn.length <= 960 && nineteenBn.some(p => /dense rosette|big round ear/.test(p.name)), 'nineteen BN groups ' + nineteenBn.length);
  for (const [subject, pose, signal] of [['টায়রা', 'লেজ তোলা', /raised plume tip/], ['অনসিলা', 'গুঁড়ি মেরে', /prowl paw/],
    ['স্ট্র্যাডল ক্যারিয়ার', 'কন্টেইনার তোলা', /lift arrow/], ['ড্র্যাগলাইন এক্সকাভেটর', 'খুঁড়ছে', /drag streak/],
    ['কোরা', 'বাজাচ্ছে', /pluck ring/], ['বালাফন', 'বাজাচ্ছে', /strike ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি ফিরোজা-সবুজ বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#3aa6a0').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['टायरा', 'पूंछ उठी', /raised plume tip/], ['ऑन्सिला', 'दबे पाँव', /prowl paw/],
    ['स्ट्रैडल कैरियर', 'कंटेनर उठा', /lift arrow/], ['ड्रैगलाइन एक्सकेवेटर', 'खोद रहा', /drag streak/],
    ['कोरा', 'बजा रहा', /pluck ring/], ['बालाफ़ोन', 'बजा रहा', /strike ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन फ़िरोज़ी-हरा धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#3aa6a0').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  // Turquoise never eats teal: bare ফিরোজা/फ़िरोज़ी stays teal.
  for (const prompt of ['একটি ফিরোজা বো পরা টায়রা', 'एक फ़िरोज़ी धनुष पहना टायरा'])
    assert.ok(paths(prompt).some(p => p.name === 'Accessory / bow' && p.fill === '#398f91'), prompt);
  const scene = directPulseVectorScene({ caption: 'Twenty-three gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 23 && scene.quality.totalPaths <= 300, 'twenty-three producer copies fit budget');
});

test('round 27: long twenty-two subjects overlap, EN long count twenty-two+accessory, BN/HI long eighteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentyTwo = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves and a tayra walks by the hedge.';
  const staged = extractStagedSubjects(twentyTwo);
  assert.equal(staged.length, 22);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-two-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentyTwo).length <= 960, 'twenty-two paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-two gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 22);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 44);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, আর একটি টায়রা ঝোপের পাশে হাঁটছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, और एक टायरा झाड़ी के पास चल रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 18, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /pale head|throat patch/.test(p.name)), prompt.slice(0, 20) + ' tayra');
  }
  for (const subject of ['olinguito', 'kodkod', 'rubber-tyred gantry crane', 'rope shovel', 'ngoni', 'mbira']) {
    const drawn = paths(`a ${subject} with a turquoise bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#3aa6a0'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the seventeen colours on a new subject.
  for (const prompt of ['একটি ফিরোজা-সবুজ বো, প্রবাল চশমা, মিন্ট স্কার্ফ আর ল্যাভেন্ডার গলার হার পরা অলিঙ্গুইতো',
    'एक फ़िरोज़ी-हरा धनुष, मूंगा चश्मा, मिंट मफलर और लैवेंडर हार पहना ओलिंगुइतो']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#3aa6a0'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#e86a5a'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#7fc8a9'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#a58fd0'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with turquoise bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a kinkajou tail curling by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#3aa6a0').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /branch stub/.test(p.name)), 'kinkajou pose inside long scene');
});

test('round 28: flaw fixes olinguito fur+face, kodkod smaller darker, RTG trolley cab separate, rope bucket, ngoni boat, mbira rows', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.ok(paths('an olinguito').filter(p => /irregular woolly fur/.test(p.name)).length >= 14, 'olinguito fur irregular');
  assert.ok(span(paths('an olinguito'), /round face/).w > 230, 'olinguito teddy face bigger');
  assert.ok(paths('a kodkod').some(p => /Body/.test(p.name) && p.fill === '#5f4f40'), 'kodkod darker');
  assert.ok(span(paths('a kodkod'), /dark spot/).w < span(paths('an oncilla'), /dense rosette/).w, 'kodkod smaller than oncilla');
  const rtg = paths('a rubber-tyred gantry crane');
  assert.ok(span(rtg, /Detail \/ trolley$/).bot <= span(rtg, /top girder/).top + 4, 'RTG trolley rides on girder, separate');
  assert.ok(rtg.filter(p => /trolley wheel/.test(p.name)).length >= 2, 'RTG trolley wheels read');
  assert.ok(span(rtg, /operator cab/).right < span(rtg, /stacked container/).left - 20, 'RTG cab clear of stack');
  assert.ok(span(paths('a rope shovel digging'), /dipper bucket/).right > 920, 'rope shovel bucket deeper into bench');
  assert.ok(span(paths('a ngoni'), /boat body/).bot > 750, 'ngoni boat body deeper');
  assert.ok(paths('a ngoni').some(p => /small sound hole/.test(p.name)), 'ngoni sound holes unequal, not eyes');
  const upper = span(paths('a mbira'), /upper metal key/), lower = span(paths('a mbira'), /lower metal key/);
  assert.ok(upper.n === 8 && lower.n === 9 && lower.top - upper.bot > 24, 'mbira two key rows separate');
});

test('round 28: blind subjects olingo, pampas cat, terminal tractor, bucket chain excavator, xalam, sansa + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['olingo', /plain long tail|sleek fur/], ['pampas cat', /grey spot|leg stripe/],
    ['terminal tractor', /fifth wheel|rear door/], ['bucket chain excavator', /chain bucket|ladder boom/],
    ['xalam', /oval boat body|long neck/], ['sansa', /calabash bowl|metal key/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি অলিঙ্গো', /plain long tail/], ['একটি পাম্পাস বিড়াল', /grey spot/],
    ['একটি টার্মিনাল ট্রাক্টর', /fifth wheel/], ['একটি বাকেট চেইন এক্সকাভেটর', /chain bucket/],
    ['একটি জালাম', /oval boat body/], ['একটি সানসা', /calabash bowl/],
    ['एक ओलिंगो', /plain long tail/], ['एक पम्पास बिल्ली', /grey spot/],
    ['एक टर्मिनल ट्रैक्टर', /fifth wheel/], ['एक बकेट चेन एक्सकेवेटर', /chain bucket/],
    ['एक ख़ालाम', /oval boat body/], ['एक सांसा', /calabash bowl/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 28: poses olinguito tail raised, kodkod prowling, RTG container raised, rope shovel digging, ngoni/mbira playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an olinguito tail raised').pose, 'alert');
  assert.ok(paths('an olinguito tail raised').some(p => /raised plume tip/.test(p.name)), 'olinguito plume up');
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /bushy tail$/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('an olinguito tail raised') < tailTop('an olinguito') - 120, 'raised tail far higher');
  assert.equal(planVectorForgeBrain('a kodkod prowling').pose, 'prowling');
  assert.ok(paths('a kodkod prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a rubber-tyred gantry crane container raised').pose, 'raised');
  const contTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /shipping container/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(contTop('a rubber-tyred gantry crane container raised') < contTop('a rubber-tyred gantry crane') - 60, 'container raised higher');
  assert.equal(planVectorForgeBrain('a rope shovel digging').pose, 'digging');
  assert.ok(paths('a rope shovel digging').filter(p => /flying dirt|dig streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a ngoni playing').pose, 'playing');
  assert.ok(paths('a ngoni playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a mbira playing').pose, 'playing');
  assert.ok(paths('a mbira playing').some(p => /key ring/.test(p.name)));
});

test('round 28: count twenty-four EN/BN/HI, twenty mixed groups, BN/HI count+pose+four accessories, eighteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-four gorillas', 'চব্বিশটি গরিলা', 'चौबीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 24, prompt);
  const twenty = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras, two oncillas and two olinguitos');
  assert.ok(twenty.length > 700 && twenty.length <= 960, 'twenty groups ' + twenty.length);
  assert.ok(twenty.some(p => /irregular woolly fur|round face/.test(p.name)), 'olinguito pair inside twenty groups');
  const twentyBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা, দুটি অনসিলা আর দুটি অলিঙ্গুইতো');
  assert.ok(twentyBn.length <= 960 && twentyBn.some(p => /irregular woolly fur|round face/.test(p.name)), 'twenty BN groups ' + twentyBn.length);
  for (const [subject, pose, signal] of [['অলিঙ্গুইতো', 'লেজ তোলা', /raised plume tip/], ['কডকড', 'গুঁড়ি মেরে', /prowl paw/],
    ['রাবার-টায়ার গ্যান্ট্রি ক্রেন', 'কন্টেইনার তোলা', /lift arrow/], ['রোপ শোভেল', 'খুঁড়ছে', /dig streak/],
    ['ঙোনি', 'বাজাচ্ছে', /pluck ring/], ['এমবিরা', 'বাজাচ্ছে', /key ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি অ্যাম্বার বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e8a33d').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['ओलिंगुइतो', 'पूंछ उठी', /raised plume tip/], ['कोडकोड', 'दबे पाँव', /prowl paw/],
    ['रबर-टायर गैंट्री क्रेन', 'कंटेनर उठा', /lift arrow/], ['रोप शॉवेल', 'खोद रहा', /dig streak/],
    ['न्गोनी', 'बजा रहा', /pluck ring/], ['एम्बिरा', 'बजा रहा', /key ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन एम्बर धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e8a33d').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  // Amber never eats mbira: অ্যাম্বার/एम्बर colour, এমবিরা/एम्बिरা subject.
  for (const prompt of ['একটি অ্যাম্বার বো পরা এমবিরা', 'एक एम्बर धनुष पहना एम्बिरा']) {
    assert.ok(paths(prompt).some(p => p.name === 'Accessory / bow' && p.fill === '#e8a33d'), prompt);
    assert.ok(paths(prompt).some(p => /lower metal key/.test(p.name)), prompt + ' mbira kept');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-four gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 24 && scene.quality.totalPaths <= 300, 'twenty-four producer copies fit budget');
});

test('round 28: long twenty-three subjects overlap, EN long count twenty-three+accessory, BN/HI long nineteen ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentyThree = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves, an olinguito walks by the hedge and a tayra walks by the hedge.';
  const staged = extractStagedSubjects(twentyThree);
  assert.equal(staged.length, 23);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-three-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentyThree).length <= 960, 'twenty-three paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-three gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 23);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 46);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, একটি অনসিলা ঝোপের পাশে আছে, আর একটি টায়রা ঝোপের পাশে হাঁটছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, एक ऑन्सिला झाड़ी के पास है, और एक टायरा झाड़ी के पास चल रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 19, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /pale head|throat patch/.test(p.name)), prompt.slice(0, 20) + ' tayra');
  }
  for (const subject of ['olingo', 'pampas cat', 'terminal tractor', 'bucket chain excavator', 'xalam', 'sansa']) {
    const drawn = paths(`a ${subject} with an amber bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#e8a33d'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the eighteen colours on a new subject.
  for (const prompt of ['একটি অ্যাম্বার বো, ফিরোজা-সবুজ চশমা, প্রবাল স্কার্ফ আর মিন্ট গলার হার পরা অলিঙ্গো',
    'एक एम्बर धनुष, फ़िरोज़ी-हरा चश्मा, मूंगा मफलर और मिंट हार पहना ओलिंगो']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#e8a33d'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#3aa6a0'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#e86a5a'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#7fc8a9'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with amber bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a kinkajou tail curling by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#e8a33d').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /branch stub/.test(p.name)), 'kinkajou pose inside long scene');
});

test('round 29: flaw fixes olingo sleeker, pampas tail bushier, terminal fifth-wheel+door, bucket chain buckets+return, xalam pegs, sansa bowl+fan', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  assert.ok(paths('an olingo').some(p => /sleek flank line/.test(p.name)), 'olingo sleek flank');
  assert.ok(span(paths('an olingo'), /plain long tail/).h < span(paths('an olinguito'), /bushy tail$/).h, 'olingo tail thinner than olinguito plume');
  assert.ok(span(paths('a pampas cat'), /bushy ringed tail/).h > 120, 'pampas tail bushier');
  assert.ok(paths('a pampas cat').filter(p => /Tail \/ fur stroke/.test(p.name)).length >= 5, 'pampas tail fur');
  const term = paths('a terminal tractor');
  assert.ok(span(term, /fifth wheel plate/).w > 260, 'fifth wheel plate bigger');
  assert.ok(term.some(p => /rear door outline/.test(p.name)) && term.some(p => /door glass/.test(p.name)), 'cab door clearer');
  const chain = paths('a bucket chain excavator');
  assert.ok(span(chain, /chain bucket/).w > 100, 'chain buckets bigger');
  assert.ok(chain.some(p => /return run chain/.test(p.name)) && chain.filter(p => /return bucket$/.test(p.name)).length >= 6, 'return run visible');
  const xalam = paths('a xalam');
  assert.ok(xalam.filter(p => /peg knob/.test(p.name)).length >= 10, 'xalam peg knobs');
  assert.ok(xalam.some(p => /neck highlight/.test(p.name)), 'xalam neck clearer');
  const sansa = paths('a sansa');
  assert.ok(span(sansa, /calabash bowl/).bot > 820, 'sansa bowl deeper');
  assert.ok(span(sansa, /metal key/).w > span(sansa, /bridge bar/).w, 'sansa keys fan wider than bridge');
});

test('round 29: blind subjects ringtail, geoffroy cat, mobile harbour crane, continuous miner, akonting, kundi + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['ringtail', /banded bushy tail|black band/], ["geoffroy's cat", /solid spot|cheek stripe/],
    ['mobile harbour crane', /pedestal|harbour boom/], ['continuous miner', /pick drum|coal face/],
    ['akonting', /round gourd body|through stick/], ['kundi', /arched neck|boat resonator/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি রিংটেইল', /banded bushy tail/], ['একটি জিওফ্রে বিড়াল', /solid spot/],
    ['একটি মোবাইল হারবার ক্রেন', /harbour boom/], ['একটি কন্টিনিউয়াস মাইনার', /pick drum/],
    ['একটি আকোন্টিং', /round gourd body/], ['একটি কুন্ডি', /arched neck/],
    ['एक रिंगटेल', /banded bushy tail/], ['एक जियोफ्रे बिल्ली', /solid spot/],
    ['एक मोबाइल हार्बर क्रेन', /harbour boom/], ['एक कंटीन्यूअस माइनर', /pick drum/],
    ['एक अकोंटिंग', /round gourd body/], ['एक कुंडी', /arched neck/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 29: poses olingo tail raised, pampas prowling, terminal fifth-wheel raised, bucket chain digging, xalam/sansa playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an olingo tail raised').pose, 'alert');
  assert.ok(paths('an olingo tail raised').some(p => /raised sleek tip/.test(p.name)), 'olingo sleek tip up');
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /plain long tail/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('an olingo tail raised') < tailTop('an olingo') - 120, 'raised tail far higher');
  assert.equal(planVectorForgeBrain('a pampas cat prowling').pose, 'prowling');
  assert.ok(paths('a pampas cat prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a terminal tractor fifth-wheel raised').pose, 'raised');
  const fwTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /fifth wheel plate/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(fwTop('a terminal tractor fifth-wheel raised') < fwTop('a terminal tractor') - 30, 'fifth wheel raised higher');
  assert.ok(paths('a terminal tractor fifth-wheel raised').some(p => /lift arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a bucket chain excavator digging').pose, 'digging');
  assert.ok(paths('a bucket chain excavator digging').filter(p => /flying dirt|dig streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a xalam playing').pose, 'playing');
  assert.ok(paths('a xalam playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a sansa playing').pose, 'playing');
  assert.ok(paths('a sansa playing').some(p => /key ring/.test(p.name)));
});

test('round 29: count twenty-five EN/BN/HI, twenty-one mixed groups, BN/HI count+pose+four accessories, nineteenth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-five gorillas', 'পঁচিশটি গরিলা', 'पच्चीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 25, prompt);
  const twentyOne = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras, two oncillas, two olinguitos and two olingos');
  assert.ok(twentyOne.length > 700 && twentyOne.length <= 960, 'twenty-one groups ' + twentyOne.length);
  assert.ok(twentyOne.some(p => /sleek flank|plain long tail/.test(p.name)), 'olingo pair inside twenty-one groups');
  const twentyOneBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা, দুটি অনসিলা, দুটি অলিঙ্গুইতো আর দুটি অলিঙ্গো');
  assert.ok(twentyOneBn.length <= 960 && twentyOneBn.some(p => /sleek flank|plain long tail/.test(p.name)), 'twenty-one BN groups ' + twentyOneBn.length);
  for (const [subject, pose, signal] of [['অলিঙ্গো', 'লেজ তোলা', /raised sleek tip/], ['পাম্পাস বিড়াল', 'গুঁড়ি মেরে', /prowl paw/],
    ['টার্মিনাল ট্রাক্টর', 'চাকা তোলা', /lift arrow/], ['বাকেট চেইন এক্সকাভেটর', 'খুঁড়ছে', /dig streak/],
    ['জালাম', 'বাজাচ্ছে', /pluck ring/], ['সানসা', 'বাজাচ্ছে', /key ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি ম্যাজেন্টা বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c74b9b').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['ओलिंगो', 'पूंछ उठी', /raised sleek tip/], ['पम्पास बिल्ली', 'दबे पाँव', /prowl paw/],
    ['टर्मिनल ट्रैक्टर', 'पहिया उठा', /lift arrow/], ['बकेट चेन एक्सकेवेटर', 'खोद रहा', /dig streak/],
    ['ख़ालाम', 'बजा रहा', /pluck ring/], ['सांसा', 'बजा रहा', /key ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन मैजेंटा धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c74b9b').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-five gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 25 && scene.quality.totalPaths <= 300, 'twenty-five producer copies fit budget');
});

test('round 29: long twenty-four subjects overlap, EN long count twenty-four+accessory, BN/HI long twenty ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentyFour = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves, an olinguito walks by the hedge, a ringtail rests by the rocks and a tayra walks by the hedge.';
  const staged = extractStagedSubjects(twentyFour);
  assert.equal(staged.length, 24);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-four-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentyFour).length <= 960, 'twenty-four paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-four gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 24);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 48);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, একটি অনসিলা ঝোপের পাশে আছে, একটি অলিঙ্গো ঝোপের পাশে আছে, আর একটি টায়রা ঝোপের পাশে হাঁটছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, एक ऑन्सिला झाड़ी के पास है, एक ओलिंगो झाड़ी के पास है, और एक टायरा झाड़ी के पास चल रहा है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 20, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /pale head|throat patch/.test(p.name)), prompt.slice(0, 20) + ' tayra');
  }
  for (const subject of ['ringtail', "geoffroy's cat", 'mobile harbour crane', 'continuous miner', 'akonting', 'kundi']) {
    const drawn = paths(`a ${subject} with a magenta bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c74b9b'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the nineteen colours on a new subject.
  for (const prompt of ['একটি ম্যাজেন্টা বো, অ্যাম্বার চশমা, ফিরোজা-সবুজ স্কার্ফ আর প্রবাল গলার হার পরা রিংটেইল',
    'एक मैजेंटा धनुष, एम्बर चश्मा, फ़िरोज़ी-हरा मफलर और मूंगा हार पहना रिंगटेल']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#c74b9b'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#e8a33d'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#3aa6a0'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#e86a5a'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with magenta bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a kinkajou tail curling by the hedge.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c74b9b').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /branch stub/.test(p.name)), 'kinkajou pose inside long scene');
});

test('round 30: flaw fixes ringtail eye-ring, geoffroy cheek stripes, harbour lattice+quay, miner drum+face, akonting stick, kundi pegs+fan', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), top: Math.min(...ys), bot: Math.max(...ys), right: Math.max(...xs), left: Math.min(...xs) };
  };
  const ring = paths('a ringtail');
  assert.ok(ring.some(p => /eye ring outline/.test(p.name)) && ring.some(p => /pale eye ring/.test(p.name)) && ring.some(p => /pale brow patch/.test(p.name)), 'ringtail eye ring, no mask');
  assert.ok(span(ring, /banded bushy tail/).h > 90, 'ringtail tail bushier');
  assert.ok(paths("a geoffroy's cat").filter(p => /cheek stripe/.test(p.name)).length >= 3, 'geoffroy three cheek stripes');
  const harbour = paths('a mobile harbour crane');
  assert.ok(harbour.filter(p => /boom lattice brace/.test(p.name)).length >= 10, 'harbour boom lattice');
  assert.ok(harbour.some(p => /quay edge/.test(p.name)) && harbour.filter(p => /quay bollard/.test(p.name)).length >= 2, 'quay bollards');
  assert.ok(harbour.filter(p => /harbour wave/.test(p.name)).length >= 2, 'harbour water waves');
  const miner = paths('a continuous miner');
  assert.ok(span(miner, /pick drum/).w > 220, 'miner drum bigger');
  assert.ok(miner.filter(p => /drum pick/.test(p.name)).length >= 14, 'miner picks');
  assert.ok(miner.some(p => /coal cut notch/.test(p.name)) && miner.filter(p => /coal strata/.test(p.name)).length >= 3, 'coal face notch+strata');
  const akon = paths('an akonting');
  assert.ok(span(akon, /through stick$/).h > 260 && akon.some(p => /through stick knob/.test(p.name)), 'akonting through-stick clear');
  const kundi = paths('a kundi');
  assert.ok(kundi.filter(p => /arch peg/.test(p.name)).length >= 5 && kundi.filter(p => /peg knob/.test(p.name)).length >= 5, 'kundi arch pegs');
  assert.ok(kundi.filter(p => /fan string/.test(p.name)).length >= 5, 'kundi string fan in order');
});

test('round 30: blind subjects andean mountain cat, fishing cat, ship-to-shore crane, longwall shearer, bolon, seperewa + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['andean mountain cat', /long thick ringed tail|andean ring/], ['fishing cat', /fishing spot|pond ripple/],
    ['ship-to-shore crane', /portal leg|horizontal boom/], ['longwall shearer', /twin pick drum|roof shield/],
    ['bolon', /huge bass gourd|bass string/], ['seperewa', /tall arched neck|fan string/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি আন্দিয়ান পাহাড়ি বিড়াল', /long thick ringed tail/], ['একটি মেছো বিড়াল', /fishing spot/],
    ['একটি শিপ-টু-শোর ক্রেন', /horizontal boom/], ['একটি লংওয়াল শিয়ারার', /twin pick drum/],
    ['একটি বোলোন', /huge bass gourd/], ['একটি সেপেরেওয়া', /tall arched neck/],
    ['एक एंडियन पहाड़ी बिल्ली', /long thick ringed tail/], ['एक मछुआ बिल्ली', /fishing spot/],
    ['एक शिप-टू-शोर क्रेन', /horizontal boom/], ['एक लॉन्गवॉल शियरर', /twin pick drum/],
    ['एक बोलोन', /huge bass gourd/], ['एक सेपेरेवा', /tall arched neck/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 30: poses ringtail tail raised, geoffroy prowling, harbour container raised, miner cutting, akonting/kundi playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a ringtail tail raised').pose, 'alert');
  assert.ok(paths('a ringtail tail raised').some(p => /raised plume tip/.test(p.name)), 'ringtail plume up');
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /banded bushy tail/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('a ringtail tail raised') < tailTop('a ringtail') - 120, 'raised tail far higher');
  assert.equal(planVectorForgeBrain("a geoffroy's cat prowling").pose, 'prowling');
  assert.ok(paths("a geoffroy's cat prowling").some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a mobile harbour crane container raised').pose, 'raised');
  assert.ok(paths('a mobile harbour crane container raised').some(p => /lift arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a continuous miner cutting').pose, 'digging');
  assert.ok(paths('a continuous miner cutting').filter(p => /flying coal|dig streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('an akonting playing').pose, 'playing');
  assert.ok(paths('an akonting playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a kundi playing').pose, 'playing');
  assert.ok(paths('a kundi playing').some(p => /pluck ring/.test(p.name)));
});

test('round 30: count twenty-six EN/BN/HI, twenty-two mixed groups, BN/HI count+pose+four accessories, twentieth colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-six gorillas', 'ছাব্বিশটি গরিলা', 'छब्बीस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 26, prompt);
  const twentyTwo = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras, two oncillas, two olinguitos, two olingos and two ringtails');
  assert.ok(twentyTwo.length > 700 && twentyTwo.length <= 960, 'twenty-two groups ' + twentyTwo.length);
  assert.ok(twentyTwo.some(p => /banded bushy tail|desert rock/.test(p.name)), 'ringtail pair inside twenty-two groups');
  const twentyTwoBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা, দুটি অনসিলা, দুটি অলিঙ্গুইতো, দুটি অলিঙ্গো আর দুটি রিংটেইল');
  assert.ok(twentyTwoBn.length <= 960 && twentyTwoBn.some(p => /banded bushy|desert rock/.test(p.name)), 'twenty-two BN groups ' + twentyTwoBn.length);
  for (const [subject, pose, signal] of [['রিংটেইল', 'লেজ তোলা', /raised plume/], ['জিওফ্রে বিড়াল', 'গুঁড়ি মেরে', /prowl paw/],
    ['মোবাইল হারবার ক্রেন', 'কন্টেইনার তোলা', /lift arrow/], ['কন্টিনিউয়াস মাইনার', 'কয়লা কাটছে', /dig streak/],
    ['আকোন্টিং', 'বাজাচ্ছে', /pluck ring/], ['কুন্ডি', 'বাজাচ্ছে', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি ইন্ডিগো বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#4b5cc4').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['रिंगटेल', 'पूंछ उठी', /raised plume/], ['जियोफ्रे बिल्ली', 'दबे पाँव', /prowl paw/],
    ['मोबाइल हार्बर क्रेन', 'कंटेनर उठा', /lift arrow/], ['कंटीन्यूअस माइनर', 'कोयला काट', /dig streak/],
    ['अकोंटिंग', 'बजा रहा', /pluck ring/], ['कुंडी', 'बजा रहा', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन इंडिगो धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#4b5cc4').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-six gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 26 && scene.quality.totalPaths <= 300, 'twenty-six producer copies fit budget');
});

test('round 30: long twenty-five subjects overlap, EN long count twenty-five+accessory, BN/HI long twenty-one ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentyFive = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves, an olinguito walks by the hedge, a ringtail rests by the rocks, a tayra walks by the hedge and a fishing cat waits by the reeds.';
  const staged = extractStagedSubjects(twentyFive);
  assert.equal(staged.length, 25);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-five-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentyFive).length <= 960, 'twenty-five paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-five gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 25);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 50);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, একটি অনসিলা ঝোপের পাশে আছে, একটি অলিঙ্গো ঝোপের পাশে আছে, একটি টায়রা ঝোপের পাশে হাঁটছে, আর একটি রিংটেইল পাথরের পাশে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, एक ऑन्सिला झाड़ी के पास है, एक ओलिंगो झाड़ी के पास है, एक टायरा झाड़ी के पास चल रहा है, और एक रिंगटेल पत्थर के पास है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 21, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /desert rock|cactus/.test(p.name)), prompt.slice(0, 20) + ' ringtail');
  }
  for (const subject of ['andean mountain cat', 'fishing cat', 'ship-to-shore crane', 'longwall shearer', 'bolon', 'seperewa']) {
    const drawn = paths(`a ${subject} with an indigo bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#4b5cc4'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the twenty colours on a new subject.
  for (const prompt of ['একটি ইন্ডিগো বো, ম্যাজেন্টা চশমা, অ্যাম্বার স্কার্ফ আর ফিরোজা-সবুজ গলার হার পরা আন্দিয়ান পাহাড়ি বিড়াল',
    'एक इंडिगो धनुष, मैजेंटा चश्मा, एम्बर मफलर और फ़िरोज़ी-हरा हार पहना एंडियन पहाड़ी बिल्ली']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#4b5cc4'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#c74b9b'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#e8a33d'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#3aa6a0'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with indigo bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a ringtail tail raised by the rocks.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#4b5cc4').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /raised plume|desert rock/.test(p.name)), 'ringtail pose inside long scene');
});

test('round 31: flaw fixes andean tail+rocks, fishing reeds+pond, sts hull+cab, longwall shields, bolon strings+pegs, seperewa fan', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const andean = paths('an andean mountain cat');
  assert.ok(span(andean, /long thick ringed tail/).h > 110, 'andean tail fatter');
  assert.ok(andean.filter(p => /andean ring band/.test(p.name)).length >= 5, 'andean five ring bands');
  assert.ok(andean.some(p => /rocky slope/.test(p.name)) && andean.filter(p => /rock facet/.test(p.name)).length >= 2, 'angular rocks on slope');
  const fishing = paths('a fishing cat');
  assert.ok(fishing.filter(p => /cattail head/.test(p.name)).length >= 4, 'fishing cattail reeds');
  assert.ok(span(fishing, /pond ripple/).w > 260, 'fishing wide pond');
  const sts = paths('a ship-to-shore crane');
  assert.ok(sts.some(p => /ship deck/.test(p.name)) && sts.some(p => /waterline stripe/.test(p.name)), 'sts hull deck+waterline');
  assert.ok(sts.filter(p => /porthole/.test(p.name)).length >= 5, 'sts portholes');
  assert.ok(span(sts, /cab glass/).h > 60, 'sts cab glass wraps down');
  const lw = paths('a longwall shearer');
  assert.ok(lw.filter(p => /roof shield/.test(p.name)).length >= 5, 'longwall five shields');
  assert.ok(lw.filter(p => /shield canopy/.test(p.name)).length >= 5 && lw.filter(p => /shield base shoe/.test(p.name)).length >= 5, 'shield canopies+shoes');
  const bolon = paths('a bolon');
  assert.ok(bolon.filter(p => /bass string/.test(p.name)).length >= 4 && bolon.filter(p => /string anchor/.test(p.name)).length >= 4, 'bolon spread strings');
  assert.ok(bolon.filter(p => /peg knob/.test(p.name)).length >= 8, 'bolon peg knobs both ends');
  const sep = paths('a seperewa');
  assert.ok(sep.filter(p => /fan string/.test(p.name)).length >= 10, 'seperewa ten fan strings');
  assert.ok(span(sep, /fan string/).w > 300, 'seperewa fan radiates wide');
});

test('round 31: blind subjects rusty-spotted cat, flat-headed cat, empty container handler, roadheader, likembe, soku + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['rusty-spotted cat', /rust spot|rusty ringed/], ['flat-headed cat', /flat cranium|white chin/],
    ['empty container handler', /outer mast|top-lift spreader/], ['roadheader', /conical cutting head|head pick/],
    ['likembe', /box resonator|iron tongue/], ['soku', /single string|curved bow/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি মরচে-দাগি বিড়াল', /rust spot/], ['একটি চ্যাপ্টা-মাথা বিড়াল', /flat cranium/],
    ['একটি খালি কন্টেইনার হ্যান্ডলার', /top-lift spreader/], ['একটি রোডহেডার', /conical cutting head/],
    ['একটি লিকেম্বে', /box resonator/], ['একটি সোকু', /single string/],
    ['एक जंग-धब्बेदार बिल्ली', /rust spot/], ['एक चपटे सिर वाली बिल्ली', /flat cranium/],
    ['एक खाली कंटेनर हैंडलर', /top-lift spreader/], ['एक रोडहेडर', /conical cutting head/],
    ['एक लिकेम्बे', /box resonator/], ['एक सोकु', /single string/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 31: poses andean tail raised, fishing prowling, sts container raised, longwall cutting, bolon/seperewa playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('an andean mountain cat tail raised').pose, 'alert');
  assert.ok(paths('an andean mountain cat tail raised').some(p => /raised plume tip/.test(p.name)), 'andean plume up');
  const tailTop = (prompt: string) => Math.min(...paths(prompt).filter(p => /long thick ringed tail/.test(p.name)).flatMap(p => p.nodes.map(n => n.y)));
  assert.ok(tailTop('an andean mountain cat tail raised') < tailTop('an andean mountain cat') - 120, 'raised tail far higher');
  assert.equal(planVectorForgeBrain('a fishing cat prowling').pose, 'prowling');
  assert.ok(paths('a fishing cat prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('a ship-to-shore crane container raised').pose, 'raised');
  assert.ok(paths('a ship-to-shore crane container raised').some(p => /lift arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a longwall shearer cutting').pose, 'digging');
  assert.ok(paths('a longwall shearer cutting').filter(p => /flying coal|dig streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a bolon playing').pose, 'playing');
  assert.ok(paths('a bolon playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a seperewa playing').pose, 'playing');
  assert.ok(paths('a seperewa playing').some(p => /pluck ring/.test(p.name)));
  // New-subject poses ride along for the next round.
  assert.equal(planVectorForgeBrain('a rusty-spotted cat tail raised').pose, 'alert');
  assert.equal(planVectorForgeBrain('a flat-headed cat prowling').pose, 'prowling');
  assert.equal(planVectorForgeBrain('an empty container handler container raised').pose, 'raised');
  assert.equal(planVectorForgeBrain('a roadheader cutting').pose, 'digging');
  assert.equal(planVectorForgeBrain('a likembe playing').pose, 'playing');
  assert.equal(planVectorForgeBrain('a soku playing').pose, 'playing');
});

test('round 31: count twenty-seven EN/BN/HI, twenty-three mixed groups, BN/HI count+pose+four accessories, twenty-first colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-seven gorillas', 'সাতাশটি গরিলা', 'सत्ताईस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 27, prompt);
  const twentyThree = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras, two oncillas, two olinguitos, two olingos, two ringtails and two andean mountain cats');
  assert.ok(twentyThree.length > 700 && twentyThree.length <= 960, 'twenty-three groups ' + twentyThree.length);
  assert.ok(twentyThree.some(p => /long thick ringed tail|andean rock/.test(p.name)), 'andean pair inside twenty-three groups');
  const twentyThreeBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা, দুটি অনসিলা, দুটি অলিঙ্গুইতো, দুটি অলিঙ্গো, দুটি রিংটেইল আর দুটি আন্দিয়ান পাহাড়ি বিড়াল');
  assert.ok(twentyThreeBn.length <= 960 && twentyThreeBn.some(p => /long thick|andean rock/.test(p.name)), 'twenty-three BN groups ' + twentyThreeBn.length);
  for (const [subject, pose, signal] of [['আন্দিয়ান পাহাড়ি বিড়াল', 'লেজ তোলা', /raised plume/], ['মেছো বিড়াল', 'গুঁড়ি মেরে', /prowl paw/],
    ['শিপ-টু-শোর ক্রেন', 'কন্টেইনার তোলা', /lift arrow/], ['লংওয়াল শিয়ারার', 'কয়লা কাটছে', /dig streak/],
    ['বোলোন', 'বাজাচ্ছে', /pluck ring/], ['সেপেরেওয়া', 'বাজাচ্ছে', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি সায়ান বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#35b6c9').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['एंडियन पहाड़ी बिल्ली', 'पूंछ उठी', /raised plume/], ['मछुआ बिल्ली', 'दबे पाँव', /prowl paw/],
    ['शिप-टू-शोर क्रेन', 'कंटेनर उठा', /lift arrow/], ['लॉन्गवॉल शियरर', 'कोयला काट', /dig streak/],
    ['बोलोन', 'बजा रहा', /pluck ring/], ['सेपेरेवा', 'बजा रहा', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन सियान धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#35b6c9').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-seven gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 27 && scene.quality.totalPaths <= 300, 'twenty-seven producer copies fit budget');
});

test('round 31: long twenty-six subjects overlap, EN long count twenty-six+accessory, BN/HI long twenty-two ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentySix = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves, an olinguito walks by the hedge, a ringtail rests by the rocks, a tayra walks by the hedge, a fishing cat waits by the reeds and a rusty-spotted cat slips past the leaves.';
  const staged = extractStagedSubjects(twentySix);
  assert.equal(staged.length, 26);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-six-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentySix).length <= 960, 'twenty-six paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-six gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 26);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 52);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, একটি অনসিলা ঝোপের পাশে আছে, একটি অলিঙ্গো ঝোপের পাশে আছে, একটি টায়রা ঝোপের পাশে হাঁটছে, একটি রিংটেইল পাথরের পাশে আছে, আর একটি আন্দিয়ান পাহাড়ি বিড়াল পাথরের পাশে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, एक ऑन्सिला झाड़ी के पास है, एक ओलिंगो झाड़ी के पास है, एक टायरा झाड़ी के पास चल रहा है, एक रिंगटेल पत्थर के पास है, और एक एंडियन पहाड़ी बिल्ली पत्थर के पास है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 22, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /andean rock|long thick/.test(p.name)), prompt.slice(0, 20) + ' andean');
  }
  for (const subject of ['rusty-spotted cat', 'flat-headed cat', 'empty container handler', 'roadheader', 'likembe', 'soku']) {
    const drawn = paths(`a ${subject} with a cyan bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#35b6c9'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the twenty-one colours on a new subject.
  for (const prompt of ['একটি সায়ান বো, ম্যাজেন্টা চশমা, অ্যাম্বার স্কার্ফ আর ফিরোজা-সবুজ গলার হার পরা মরচে-দাগি বিড়াল',
    'एक सियान धनुष, मैजेंटा चश्मा, एम्बर मफलर और फ़िरोज़ी-हरा हार पहना जंग-धब्बेदार बिल्ली']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#35b6c9'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#c74b9b'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#e8a33d'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#3aa6a0'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with cyan bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and an andean mountain cat tail raised by the rocks.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#35b6c9').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /raised plume|andean rock/.test(p.name)), 'andean pose inside long scene');
});

test('round 32: flaw fixes rusty bands, flat cranium, ech mast gap, roadheader cone, likembe V, soku bow+scarf', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const span = (list: ReturnType<typeof paths>, re: RegExp) => {
    const m = list.filter(p => re.test(p.name));
    const xs = m.flatMap(p => p.nodes.map(n => n.x)), ys = m.flatMap(p => p.nodes.map(n => n.y));
    return { n: m.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), minX: Math.min(...xs), maxY: Math.max(...ys) };
  };
  const rusty = paths('a rusty-spotted cat');
  assert.ok(rusty.filter(p => /rust ring band/.test(p.name)).length >= 3, 'rusty three bands on tail');
  const flat = paths('a flat-headed cat');
  assert.ok(flat.some(p => /flat top line/.test(p.name)), 'flat cranium top line');
  assert.ok(span(flat, /small low ear/).w > 60, 'flat ears bigger');
  const ech = paths('an empty container handler');
  assert.ok(ech.some(p => /mast carriage/.test(p.name)), 'ech carriage bridges mast to box');
  assert.ok(span(ech, /empty container/).minX < 620, 'ech container butts the mast');
  const rh = paths('a roadheader');
  assert.ok(rh.filter(p => /head pick/.test(p.name)).length >= 11, 'roadheader eleven picks');
  assert.ok(span(rh, /conical cutting head/).h > 200, 'roadheader cone bigger');
  assert.ok(rh.filter(p => /rock crack/.test(p.name)).length >= 3, 'rock face cracks');
  const lik = paths('a likembe');
  const tongues = lik.filter(p => /iron tongue/.test(p.name));
  const lens = tongues.map(p => Math.max(...p.nodes.map(n => n.y)) - Math.min(...p.nodes.map(n => n.y)));
  assert.ok(Math.max(...lens) - Math.min(...lens) > 90, 'likembe deep V ' + lens.join(','));
  assert.ok(lik.filter(p => /rattle ring$/.test(p.name)).length >= 5, 'likembe rattle rings');
  const soku = paths('a soku with a scarlet bow, blue glasses, a green scarf and a purple necklace');
  assert.ok(soku.some(p => /curved bow/.test(p.name)) && soku.some(p => /single string/.test(p.name)), 'soku bow+string');
  const scarf = soku.filter(p => p.name === 'Accessory / scarf' || /scarf tail/.test(p.name));
  assert.ok(scarf.length && Math.min(...scarf.flatMap(p => p.nodes.map(n => n.y))) > 700, 'soku scarf at gourd foot, off the face');
});

test('round 32: blind subjects marbled cat, bay cat, laden container handler, tunnel boring machine, krar, masenqo + BN/HI aliases', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const [subject, signal] of [['marbled cat', /marbled blotch|blotched tail/], ['bay cat', /plain chestnut|plain back/],
    ['laden container handler', /laden container|twin tyre/], ['tunnel boring machine', /cutterhead disc|disc cutter/],
    ['krar', /lyre arm|crossbar|bowl resonator/], ['masenqo', /diamond soundbox|single string/]] as [string, RegExp][]) {
    assert.equal(planVectorForgeBrain('a ' + subject).subject, subject);
    assert.ok(paths('a ' + subject).some(p => signal.test(p.name)), subject);
  }
  for (const [prompt, signal] of [['একটি মার্বেল-দাগি বিড়াল', /marbled blotch/], ['একটি খয়েরি বিড়াল', /plain chestnut/],
    ['একটি লোডেড কন্টেইনার হ্যান্ডলার', /laden container/], ['একটি টানেল বোরিং মেশিন', /cutterhead disc/],
    ['একটি ক্রার', /bowl resonator/], ['একটি মাসেনকো', /diamond soundbox/],
    ['एक संगमरमरी बिल्ली', /marbled blotch/], ['एक खैरी बिल्ली', /plain chestnut/],
    ['एक लदा कंटेनर हैंडलर', /laden container/], ['एक सुरंग बोरिंग मशीन', /cutterhead disc/],
    ['एक क्रार', /bowl resonator/], ['एक मासेंको', /diamond soundbox/]] as [string, RegExp][])
    assert.ok(paths(prompt).some(p => signal.test(p.name)), prompt);
});

test('round 32: poses rusty tail raised, flat prowling, ech container raised, roadheader cutting, likembe/soku playing', () => {
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  assert.equal(planVectorForgeBrain('a rusty-spotted cat tail raised').pose, 'alert');
  assert.ok(paths('a rusty-spotted cat tail raised').some(p => /raised plume tip/.test(p.name)));
  assert.equal(planVectorForgeBrain('a flat-headed cat prowling').pose, 'prowling');
  assert.ok(paths('a flat-headed cat prowling').some(p => /prowl paw/.test(p.name)));
  assert.equal(planVectorForgeBrain('an empty container handler container raised').pose, 'raised');
  assert.ok(paths('an empty container handler container raised').some(p => /lift arrow/.test(p.name)));
  assert.equal(planVectorForgeBrain('a roadheader cutting').pose, 'digging');
  assert.ok(paths('a roadheader cutting').filter(p => /flying rock|dig streak/.test(p.name)).length >= 5);
  assert.equal(planVectorForgeBrain('a likembe playing').pose, 'playing');
  assert.ok(paths('a likembe playing').some(p => /pluck ring/.test(p.name)));
  assert.equal(planVectorForgeBrain('a soku playing').pose, 'playing');
  assert.ok(paths('a soku playing').some(p => /pluck ring/.test(p.name)));
  // New-subject poses ride along for the next round.
  assert.equal(planVectorForgeBrain('a marbled cat tail raised').pose, 'alert');
  assert.equal(planVectorForgeBrain('a bay cat prowling').pose, 'prowling');
  assert.equal(planVectorForgeBrain('a laden container handler container raised').pose, 'raised');
  assert.equal(planVectorForgeBrain('a tunnel boring machine cutting').pose, 'digging');
  assert.equal(planVectorForgeBrain('a krar playing').pose, 'playing');
  assert.equal(planVectorForgeBrain('a masenqo playing').pose, 'playing');
});

test('round 32: count twenty-eight EN/BN/HI, twenty-four mixed groups, BN/HI count+pose+four accessories, twenty-second colour', async () => {
  const { directPulseVectorScene } = await import('./pulseVectorForgeProducer');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  for (const prompt of ['twenty-eight gorillas', 'আটাশটি গরিলা', 'अट्ठाईस गोरिल्ला'])
    assert.equal(paths(prompt).filter(p => p.name.endsWith(': Head')).length, 28, prompt);
  const twentyFour = paths('two gorillas, two koalas, two capybaras, two pangolins, two quokkas, two wombats, two numbats, two echidnas, two okapis, two tapirs, two servals, two binturongs, two fossas, two caracals, two civets, two genets, two kinkajous, two tayras, two oncillas, two olinguitos, two olingos, two ringtails, two andean mountain cats and two marbled cats');
  assert.ok(twentyFour.length <= 960, 'twenty-four groups ' + twentyFour.length);
  assert.equal(twentyFour.filter(p => p.name.endsWith(': Head')).length, 48, 'twenty-four pairs staged');
  assert.ok(twentyFour.some(p => /marbled blotch/.test(p.name)), 'marbled pair inside twenty-four groups');
  const twentyFourBn = paths('দুটি গরিলা, দুটি কোয়ালা, দুটি ক্যাপিবারা, দুটি প্যাঙ্গোলিন, দুটি কোয়োকা, দুটি ওমব্যাট, দুটি নামবাট, দুটি একিডনা, দুটি ওকাপি, দুটি টাপির, দুটি সার্ভাল, দুটি বিণ্টুরং, দুটি ফোসা, দুটি কারাকাল, দুটি সিভেট, দুটি জেনেট, দুটি কিঙ্কাজু, দুটি টায়রা, দুটি অনসিলা, দুটি অলিঙ্গুইতো, দুটি অলিঙ্গো, দুটি রিংটেইল, দুটি আন্দিয়ান পাহাড়ি বিড়াল আর দুটি মার্বেল-দাগি বিড়াল');
  assert.ok(twentyFourBn.length <= 960 && twentyFourBn.some(p => /marbled blotch/.test(p.name)), 'twenty-four BN groups ' + twentyFourBn.length);
  for (const [subject, pose, signal] of [['মরচে-দাগি বিড়াল', 'লেজ তোলা', /raised plume/], ['চ্যাপ্টা-মাথা বিড়াল', 'গুঁড়ি মেরে', /prowl paw/],
    ['খালি কন্টেইনার হ্যান্ডলার', 'কন্টেইনার তোলা', /lift arrow/], ['রোডহেডার', 'কয়লা কাটছে', /dig streak/],
    ['লিকেম্বে', 'বাজাচ্ছে', /pluck ring/], ['সোকু', 'বাজাচ্ছে', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `তিনটি স্কারলেট বো, নীল চশমা, সবুজ স্কার্ফ আর বেগুনি গলার হার পরা ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#d64541').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  for (const [subject, pose, signal] of [['जंग-धब्बेदार बिल्ली', 'पूंछ उठी', /raised plume/], ['चपटे सिर वाली बिल्ली', 'दबे पाँव', /prowl paw/],
    ['खाली कंटेनर हैंडलर', 'कंटेनर उठा', /lift arrow/], ['रोडहेडर', 'कोयला काट', /dig streak/],
    ['लिकेम्बे', 'बजा रहा', /pluck ring/], ['सोकु', 'बजा रहा', /pluck ring/]] as [string, string, RegExp][]) {
    const prompt = `तीन स्कारलेट धनुष, नीला चश्मा, हरा मफलर और बैंगनी हार पहने ${pose} ${subject}`;
    const drawn = paths(prompt);
    assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#d64541').length, 6, prompt);
    assert.ok(drawn.filter(p => /lens/.test(p.name)).length >= 3, prompt);
    assert.ok(drawn.some(p => signal.test(p.name)), prompt + ' pose');
  }
  const scene = directPulseVectorScene({ caption: 'Twenty-eight gorillas stand in a row in the field.', durationSec: 4 });
  assert.ok(scene && scene.subjects.length === 28 && scene.quality.totalPaths <= 300, 'twenty-eight producer copies fit budget');
});

test('round 32: long twenty-seven subjects overlap, EN long count twenty-seven+accessory, BN/HI long twenty-three ownership, new-subject accessories', async () => {
  const { extractStagedSubjects } = await import('./vectorPromptPlanner');
  const paths = (prompt: string) => generateOfflineVectorFromPrompt(prompt).graphic.paths;
  const twentySeven = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the fields. A watermill stands at the back, a pangolin walks in front, a gorilla beats its chest, a scooter waits nearby, a violin rests on a stone, a saxophone gleams, a kiwi probes the soil, an alpaca grazes, a capybara rests by the pond, a wombat digs near the fence, a ukulele rests on a mat, a harmonica gleams on a leaf, an echidna sniffs the grass, a grain silo rises behind the fence, a tapir walks by the trees, a binturong rests on a branch, a fossa prowls by the fence, a civet walks by the hedge, a genet slips past the gate, an ocelot prowling by the grass, a kinkajou rests by the leaves, an olinguito walks by the hedge, a ringtail rests by the rocks, a tayra walks by the hedge, a fishing cat waits by the reeds, a rusty-spotted cat slips past the leaves and a marbled cat rests by the hedge.';
  const staged = extractStagedSubjects(twentySeven);
  assert.equal(staged.length, 27);
  let maxOv = 0;
  for (let i = 0; i < staged.length; i++) for (let j = i + 1; j < staged.length; j++) {
    const a = staged[i].slot, b = staged[j].slot;
    const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    maxOv = Math.max(maxOv, ov / Math.min((a.right - a.left) * (a.bottom - a.top), (b.right - b.left) * (b.bottom - b.top)));
  }
  assert.ok(maxOv < 0.62, 'twenty-seven-subject max overlap ' + maxOv.toFixed(3));
  assert.ok(paths(twentySeven).length <= 960, 'twenty-seven paths');
  const longEn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Twenty-seven gorillas with red bows stand near the fence, a koala rests on a branch, and a scooter waits beside the path.';
  assert.equal(extractStagedSubjects(longEn).find(e => e.subject === 'gorilla')?.count, 27);
  assert.equal(paths(longEn).filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#c84b54').length, 54);
  for (const prompt of [
    'একটি বিস্তারিত ভেক্টর দৃশ্য ইলাস্ট্রেশন, গ্রামের মাঠে সকালের নরম আলো আর শান্ত আকাশের নিচে সবুজ ক্ষেত আর নীরব পথ। একটি লাল স্কার্ফ পরা গরিলা বেড়ার কাছে দাঁড়িয়ে আছে, একটি ঘুমন্ত কোয়ালা ডালে বিশ্রাম নিচ্ছে, একটি স্কুটার পথের পাশে অপেক্ষা করছে, একটি ক্যাপিবারা পুকুর পাড়ে বসে আছে, একটি বেহালা পাথরের ওপর রাখা আছে, একটি ওমব্যাট মাটি খুঁড়ছে, একটি উকুলেলে মাদুরের ওপর রাখা আছে, একটি হারমোনিকা পাতার ওপর ঝলমল করছে, একটি একিডনা ঘাসে শুঁকছে, একটি ওকাপি বেড়ার পাশে দাঁড়িয়ে আছে, একটি টাপির ঝোপের পাশে হাঁটছে, একটি বিণ্টুরং ডালে বিশ্রাম নিচ্ছে, একটি সার্ভাল ঘাসে দাঁড়িয়ে আছে, একটি সিভেট ঝোপের পাশে হাঁটছে, একটি জেনেট গেটের পাশ দিয়ে যাচ্ছে, একটি ওসেলট ঘাসের পাশে আছে, একটি কিঙ্কাজু পাতার পাশে আছে, একটি অনসিলা ঝোপের পাশে আছে, একটি অলিঙ্গো ঝোপের পাশে আছে, একটি টায়রা ঝোপের পাশে হাঁটছে, একটি রিংটেইল পাথরের পাশে আছে, একটি আন্দিয়ান পাহাড়ি বিড়াল পাথরের পাশে আছে, আর একটি মার্বেল-দাগি বিড়াল ঝোপের পাশে আছে।',
    'एक विस्तृत वेक्टर दृश्य इलस्ट्रेशन, गाँव के मैदान में सुबह की नरम रोशनी और शांत आकाश के नीचे हरे खेत और शांत रास्ते। एक लाल मफलर पहना गोरिल्ला बाड़ के पास खड़ा है, एक सोया कोआला डाल पर आराम कर रहा है, एक स्कूटर रास्ते के पास खड़ा है, एक कैपीबारा तालाब किनारे बैठा है, एक वायलिन पत्थर पर रखा है, एक वॉम्बैट मिट्टी खोद रहा है, एक उकुलेले चटाई पर रखा है, एक हारमोनिका पत्ते पर चमक रहा है, एक एकिडना घास सूंघ रहा है, एक ओकापी बाड़ के पास खड़ा है, एक टापिर झाड़ी के पास चल रहा है, एक बिंटुरोंग डाल पर आराम कर रहा है, एक सर्वाल घास में खड़ा है, एक सिवेट झाड़ी के पास चल रहा है, एक जेनेट गेट के पास से जा रहा है, एक ओसेलॉट घास के पास है, एक किंकाजू पत्तों के पास है, एक ऑन्सिला झाड़ी के पास है, एक ओलिंगो झाड़ी के पास है, एक टायरा झाड़ी के पास चल रहा है, एक रिंगटेल पत्थर के पास है, एक एंडियन पहाड़ी बिल्ली पत्थर के पास है, और एक संगमरमरी बिल्ली झाड़ी के पास है।',
  ]) {
    assert.equal(extractStagedSubjects(prompt).length, 23, prompt.slice(0, 20));
    assert.equal(paths(prompt).filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#c84b54').length, 1, prompt.slice(0, 20));
    assert.ok(paths(prompt).some(p => /marbled blotch/.test(p.name)), prompt.slice(0, 20) + ' marbled');
  }
  for (const subject of ['marbled cat', 'bay cat', 'laden container handler', 'tunnel boring machine', 'krar', 'masenqo']) {
    const drawn = paths(`a ${subject} with a scarlet bow, blue glasses, a green scarf and a purple necklace`);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#d64541'), subject);
    assert.ok(drawn.filter(p => p.name.startsWith('Accessory')).length >= 8, subject);
  }
  // BN/HI four of the twenty-two colours on a new subject.
  for (const prompt of ['একটি স্কারলেট বো, ম্যাজেন্টা চশমা, অ্যাম্বার স্কার্ফ আর ফিরোজা-সবুজ গলার হার পরা মার্বেল-দাগি বিড়াল',
    'एक स्कारलेट धनुष, मैजेंटा चश्मा, एम्बर मफलर और फ़िरोज़ी-हरा हार पहना संगमरमरी बिल्ली']) {
    const drawn = paths(prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / bow' && p.fill === '#d64541'), prompt);
    assert.ok(drawn.some(p => /lens ring/.test(p.name) && p.stroke === '#c74b9b'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / scarf' && p.fill === '#e8a33d'), prompt);
    assert.ok(drawn.some(p => p.name === 'Accessory / collar' && p.fill === '#3aa6a0'), prompt);
  }
  const longOwn = 'A detailed vector scene illustration in a village clearing with soft morning light and a calm sky above the green fields and quiet lanes. Three sleeping gorillas with scarlet bows rest near the fence, a koala with blue glasses rests on a branch, a capybara with a green scarf rests by the pond, and a rusty-spotted cat tail raised by the leaves.';
  const drawn = paths(longOwn);
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / bow') && p.fill === '#d64541').length, 6);
  assert.ok(drawn.some(p => /arm pillow/.test(p.name)), 'sleeping pose kept');
  assert.equal(drawn.filter(p => p.name.endsWith('Accessory / scarf') && p.fill === '#4d9161').length, 1);
  assert.ok(drawn.some(p => /raised plume|rust spot/.test(p.name)), 'rusty pose inside long scene');
});
