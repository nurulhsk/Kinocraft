import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stagedSubjectElements, subjectArtSvg, subjectsForCaption } from './subjectVisual';

const cornerDisc = (svg: string) =>
  [...svg.matchAll(/<circle cx="(\d+(?:\.\d+)?)" cy="(\d+(?:\.\d+)?)" r="(\d+(?:\.\d+)?)"/g)]
    .some(([, cx, cy, r]) => +cy <= 82 && +r >= 20 && (+cx <= 115 || +cx >= 365));

test('staged scenes: no baked corner sun on indoor/city subjects, sun kept in sun worlds', () => {
  for (const kind of ['pottery', 'city', 'spinningwheel'] as const) {
    const svg = subjectArtSvg(kind, '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
    assert.equal(cornerDisc(svg), false, `${kind} must not carry a random corner sun`);
  }
  const farm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9' });
  assert.equal(cornerDisc(farm), true, 'farm keeps its sun');
  const darkFarm = subjectArtSvg('farm', '#E8873A', '#BFD8C8', { fullFrame: true, stage: 'poster', aspect: '16:9', light: 'dark' });
  assert.equal(cornerDisc(darkFarm), false, 'no sun at dark light even outdoors');
});

test('staged backdrop fades to the ground, no hard bottom edge, shadow stays under subject', () => {
  for (const stage of ['poster', 'hero-right', 'close'] as const) {
    const svg = subjectArtSvg('pottery', '#B56545', '#A79CA3', { fullFrame: true, stage, aspect: '16:9' });
    // backdrop is a gradient fading to transparent at its base
    assert.match(svg, /radialGradient id="bd-pottery-/, `${stage} backdrop gradient`);
    assert.match(svg, /offset="1"[^>]*stop-opacity="0"/, `${stage} backdrop fades out`);
    // backdrop opacity capped so the disc/arch never dominates
    const op = Number(svg.match(/offset="0"[^>]*stop-opacity="([\d.]+)"/)?.[1] ?? 1);
    assert.ok(op <= 0.44, `${stage} backdrop opacity ${op} too strong`);
    // ground shadow travels with the object layer (object coords,
    // rx 112 of the 480-wide art, diffused visible28)
    const shadow = svg.match(/<ellipse cx="[\d.]+" cy="[\d.]+" rx="([\d.]+)" ry="[\d.]+" fill="#000" opacity="\.018"\/>/);
    assert.ok(shadow, `${stage} shadow present`);
    assert.ok(Number(shadow![1]) <= 120, `${stage} shadow rx ${shadow![1]} too wide`);
  }
});

test('wrong-art guards: finance market is not a festival, emotion is not a heart', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  assert.ok(!kinds('The market crashed on Monday morning').includes('market'));
  assert.ok(kinds('The market crashed on Monday morning').includes('chart'));
  assert.ok(kinds('Interest rates rose again this month').includes('chart'));
  assert.ok(!kinds('Time flies when you are happy').includes('heart'));
  assert.ok(kinds('She fell in love with all her heart').includes('heart'));
  assert.ok(kinds('Joy and happy celebration filled the market street').includes('market'));
  // city art carries no baked accent sun on any path
  assert.equal(cornerDisc(subjectArtSvg('city', '#57A773', '#BFD8C8', {})), false);
});

test('metaphor objects draw no literal art, literal controls stay', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  assert.ok(!kinds('A wave of anger spread through the crowd').includes('sea'));
  assert.ok(!kinds('A flood of messages arrived overnight').includes('rain'));
  assert.ok(!kinds('He planted the idea in their minds').includes('farm'));
  assert.ok(!kinds('The bridge between the two families broke').includes('bridge'));
  assert.ok(!kinds('The window of opportunity is closing').includes('home'));
  assert.ok(!kinds('The heart of the problem is money').includes('heart'));
  assert.ok(!kinds('The job market is tough for graduates').includes('market'));
  assert.ok(kinds('She planted seeds in the garden').includes('farm'));
  assert.ok(kinds('The bridge connects two villages').includes('bridge'));
  assert.ok(kinds('She sells vegetables at the morning market').includes('market'));
});

test('relevance gate: metaphor/verb/abstract words draw no unrelated object', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  // Owner verdict 2026-12-24: many illogical objects unrelated to
  // the audio/script — honest typography instead of wrong art.
  assert.ok(!kinds("There's a beautiful word that corporations have for firing people").includes('city'));
  assert.ok(!kinds('Energy flows where attention goes').includes('solar'));
  assert.ok(!kinds('Power corrupts even good people').includes('solar'));
  assert.ok(!kinds('Train your mind to stay calm').includes('train'));
  assert.ok(!kinds('Train your mind to stay calm').includes('transport'));
  assert.ok(!kinds('The key to success is consistency').includes('home'));
  assert.ok(!kinds('A mountain of debt followed him for years').includes('mountain'));
  assert.ok(!kinds('An ocean of data surrounds every decision').includes('sea'));
  assert.ok(!kinds('A sea of faces filled the hall').includes('sea'));
  assert.ok(!kinds('A cloud of doubt hung over the plan').includes('rain'));
  assert.ok(!kinds('A river of people filled the street').includes('rain'));
  assert.ok(!kinds('Words can build bridges between strangers').includes('bridge'));
  assert.ok(!kinds('Your goal is to learn one thing deeply').includes('sport'));
  assert.ok(!kinds('Match made in heaven, they said').includes('sport'));
  assert.ok(!kinds('Book a flight before prices rise').includes('school'));
  assert.ok(!kinds('Leaf through the book slowly').includes('forest'));
  assert.ok(!kinds('The price of convenience is your privacy').includes('money'));
  assert.ok(!kinds('The body of work speaks for itself').includes('health'));
  assert.ok(!kinds('Brain of the computer failed').includes('health'));
  assert.ok(!kinds('The market rewards patience').includes('market'));
  assert.ok(kinds('The market rewards patience').includes('chart'));
  // Literal controls keep their illustration.
  assert.ok(kinds('The solar panel powers the home all day').includes('solar'));
  assert.ok(kinds('The price of rice rose again').includes('money'));
  assert.ok(kinds('He scored a goal in the final match').includes('sport'));
  assert.ok(kinds('The train crossed the river at dawn').includes('train'));
  assert.ok(kinds('She turned the key to the door').includes('home'));
  assert.ok(kinds('The bridge over the river connects two villages').includes('bridge'));
  assert.ok(kinds('City buildings and traffic filled the street').includes('city'));
  assert.ok(kinds('A wave crashed on the shore').includes('sea'));
});

test('absence gate: negated things are not drawn as present', () => {
  const kinds = (l: string) => subjectsForCaption(l).map(x => x.kind);
  // Owner-visible flaw 2026-12-24: 'without electricity' drew a
  // solar panel; existence-negated subjects are illogical objects.
  assert.ok(!kinds('But her pots keep water cool without a single drop of electricity').includes('solar'));
  assert.ok(!kinds('The village has no electricity at night').includes('solar'));
  assert.ok(kinds('The village has no electricity at night').includes('village'));
  assert.ok(!kinds('There is no bridge over the river').includes('bridge'));
  assert.ok(kinds('There is no bridge over the river').includes('rain'));
  assert.ok(!kinds('No rain fell that summer, and the fields cracked').includes('rain'));
  assert.ok(kinds('No rain fell that summer, and the fields cracked').includes('farm'));
  assert.ok(!kinds('Without money, they still shared their food').includes('money'));
  assert.ok(kinds('Without money, they still shared their food').includes('food'));
  assert.ok(!kinds('A village without a road still finds its way').includes('transport'));
  assert.ok(!kinds('The river dried up, so no boats could pass').includes('boat'));
  assert.ok(!kinds('Rain never fell that year').includes('rain'));
  // Present subjects under other negation stay.
  assert.ok(kinds('The train did not stop at the small station').includes('train'));
  assert.ok(kinds('The boat never reached the lighthouse').includes('boat'));
  assert.ok(kinds('The boat never reached the lighthouse').includes('lighthouse'));
  assert.ok(kinds('No doubt the train was late that morning').includes('train'));
  assert.ok(kinds('She no longer sells pots at the market').includes('market'));
  assert.ok(kinds('The solar panel powers the home all day').includes('solar'));
  // Named again later = present after all.
  assert.ok(kinds('No electricity then, but the panel brought electricity back').includes('solar'));
});

test('cue decides the picture: river/waterfall/flood/drought are not the rain cloud', () => {
  const artFor = (cue: string) => subjectArtSvg('rain', '#E8873A', '#BFD8C8', { cue });
  const rain = artFor('rain');
  assert.ok(rain.includes('#5CD6FF'), 'rain keeps its falling streaks');
  for (const cue of ['river', 'waterfall', 'flood', 'drought']) {
    const svg = artFor(cue);
    assert.ok(!svg.includes('#5CD6FF'), `${cue} must not draw falling rain`);
    assert.notEqual(svg, rain, `${cue} art differs from rain art`);
  }
  assert.ok(artFor('river').includes('#2E7FA3'), 'river is a winding river between banks');
  // Drought object is a transparent cut-out: crack strokes + dead
  // trees remain, the baked earth band (its own background) is gone.
  assert.ok(artFor('drought').includes('M30 240 l70-14'), 'drought keeps its crack strokes');
  assert.ok(!artFor('drought').includes('M0 205 H480'), 'drought carries no baked earth band');
  // No cue = kind default unchanged (secondary/composite callers).
  assert.equal(subjectArtSvg('rain', '#E8873A', '#BFD8C8'), rain);
});

test('owner verdict: object is a separate transparent layer from the background', () => {
  for (const aspect of ['16:9', '9:16'] as const) {
    const [backdrop, object] = stagedSubjectElements('boat', 'Boat', 's1-director-subject',
      '#E8873A', '#BFD8C8', { stage: 'hero-right', aspect, worldBg: '#D8E4D8' });
    // Two layers: background backdrop + object, never one baked frame.
    assert.equal(backdrop.id, 's1-director-subject-backdrop');
    assert.match(backdrop.label, /^Director backdrop:/);
    assert.deepEqual([backdrop.x, backdrop.y, backdrop.width, backdrop.height], [0, 0, 100, 100]);
    assert.equal(object.id, 's1-director-subject');
    assert.match(object.label, /^Director subject visual:/);
    assert.equal(object.fullBleed, false);
    // Object has its OWN box with margin — not the whole frame — so
    // selecting/moving/resizing/motion touches the object alone.
    assert.ok(object.width < 100 && object.height < 100, `${aspect} object box ${object.width}x${object.height}`);
    assert.ok(object.x > 0 && object.y > 0, `${aspect} object margin`);
    const svgOf = (el: typeof object) => decodeURIComponent(el.imageUrl!.split(',').slice(1).join(','));
    // Object SVG is transparent: no full-canvas background rect, no
    // backdrop gradient/arch baked in. Backdrop carries the stage.
    assert.doesNotMatch(svgOf(object), /<rect width="480" height="300"/);
    assert.doesNotMatch(svgOf(object), /radialGradient id="bd-/);
    assert.match(svgOf(backdrop), /radialGradient id="bd-/);
  }
});

test('cue decides the picture: lake/coast are not the sailboat, road/journey are not the car', () => {
  const sea = (cue: string) => subjectArtSvg('sea', '#E8873A', '#BFD8C8', { cue });
  const ocean = sea('ocean');
  assert.ok(ocean.includes('M150 178'), 'ocean keeps the sailboat');
  for (const cue of ['lake', 'pond', 'coast', 'beach']) {
    assert.ok(!sea(cue).includes('M150 178'), `${cue} must not draw the sailboat`);
    assert.notEqual(sea(cue), ocean, `${cue} art differs from ocean art`);
    // Staged object layer must not resurrect the sailboat either.
    const [, object] = stagedSubjectElements('sea', cue, 's1', '#E8873A', '#BFD8C8',
      { stage: 'poster', aspect: '16:9', cue, worldBg: '#D8E4D8' });
    const objSvg = decodeURIComponent(object.imageUrl!.split(',').slice(1).join(','));
    assert.ok(!objSvg.includes('M150 198'), `${cue} staged object has no sailboat hull`);
  }
  assert.ok(sea('lake').includes('#57A8C4'), 'lake is still water with reeds');
  assert.ok(sea('coast').includes('#E8D29A'), 'coast is sand meeting the wave edge');
  const tr = (cue: string) => subjectArtSvg('transport', '#E8873A', '#BFD8C8', { cue });
  const car = tr('car');
  for (const cue of ['road', 'journey', 'travel', 'flight']) {
    assert.notEqual(tr(cue), car, `${cue} art differs from car art`);
  }
  assert.ok(!tr('road').includes('M85 240'), 'road draws the road, not the car');
  assert.ok(tr('journey').includes('#A85B3A'), 'journey is path, signpost, suitcase');
  // No cue = kind defaults unchanged (secondary/composite callers).
  assert.equal(subjectArtSvg('sea', '#E8873A', '#BFD8C8'), ocean);
  assert.equal(subjectArtSvg('transport', '#E8873A', '#BFD8C8'), car);
});

test('cue decides the picture: dog/bird/elephant/horse are not the cat', () => {
  const artFor = (cue: string) => subjectArtSvg('animal', '#E8873A', '#BFD8C8', { cue });
  const cat = artFor('cat');
  assert.ok(cat.includes('#F2A65A'), 'cat keeps the cat face');
  for (const cue of ['dog', 'bird', 'elephant', 'horse']) {
    const svg = artFor(cue);
    assert.notEqual(svg, cat, `${cue} art differs from cat art`);
    assert.ok(!svg.includes('M172 105'), `${cue} must not draw cat ears`);
    // Transparent object: no baked background rect, sits on any world.
    assert.doesNotMatch(svg, /<rect width="480" height="300"/, `${cue} object is backgroundless`);
    // Staged separate object layer carries the same animal, not the cat.
    const [, object] = stagedSubjectElements('animal', cue, 's1', '#E8873A', '#BFD8C8',
      { stage: 'poster', aspect: '16:9', cue, worldBg: '#D8E4D8' });
    const objSvg = decodeURIComponent(object.imageUrl!.split(',').slice(1).join(','));
    assert.ok(!objSvg.includes('M172 105'), `${cue} staged object has no cat ears`);
  }
  assert.ok(artFor('dog').includes('#B07A45'), 'dog is a dog');
  assert.ok(artFor('elephant').includes('#8FA3B8'), 'elephant is an elephant');
  // No cue = kind default unchanged (secondary/composite callers).
  assert.equal(subjectArtSvg('animal', '#E8873A', '#BFD8C8'), cat);
});

test('owner verdict: relation object carries no baked background band', () => {
  // Relation/tertiary/extra objects are drawn frameless; stripping
  // only the canvas rect left full-width ground/water/road bands in
  // the object layer, so moving the object moved a chunk of its own
  // background over the scene. Object must be backgroundless.
  const band = /<path d="M0 (?!300 )[\d.]+ [^"]*480[^"]*(?:V300 H0Z|V0 H0Z)"/;
  const plank = /<path d="M0 [\d.]+ H480/;
  for (const kind of ['sea', 'forest', 'village', 'boat', 'farm', 'transport', 'factory',
    'rain', 'lighthouse', 'mangrove', 'winter', 'runner', 'bus', 'train'] as const) {
    const svg = subjectArtSvg(kind, '#E8873A', '#BFD8C8', {});
    assert.doesNotMatch(svg, band, `${kind} object has no baked environment band`);
    assert.doesNotMatch(svg, plank, `${kind} object has no baked ground plank`);
    assert.doesNotMatch(svg, /<rect width="480" height="300"/, `${kind} object is transparent`);
    // Ground shadow travels with the object instead of the band.
    assert.match(svg, /<ellipse cx="240" cy="272" rx="112"/, `${kind} object shadow`); // visible28: diffuse shadow, no oval rim
  }
  // Subject shapes survive the cut-out.
  assert.ok(subjectArtSvg('boat', '#E8873A', '#BFD8C8', {}).includes('M105 205'), 'boat hull stays');
  assert.ok(subjectArtSvg('village', '#E8873A', '#BFD8C8', {}).includes('M140 245'), 'house stays');
  assert.ok(subjectArtSvg('transport', '#E8873A', '#BFD8C8', {}).includes('M85 240'), 'car stays');
  // Bridge deck/cables are the object itself, not background.
  assert.match(subjectArtSvg('bridge', '#E8873A', '#BFD8C8', {}), /M0 196 H480/, 'bridge deck stays');
  assert.doesNotMatch(subjectArtSvg('bridge', '#E8873A', '#BFD8C8', {}), band, 'bridge water band gone');
  // No duplicate random sun riding on the object layer; sun worlds keep theirs.
  for (const kind of ['boat', 'bridge', 'rain', 'sea'] as const)
    assert.equal(cornerDisc(subjectArtSvg(kind, '#E8873A', '#BFD8C8', {})), false, `${kind} object has no corner sun`);
  assert.equal(cornerDisc(subjectArtSvg('farm', '#E8873A', '#BFD8C8', {})), true, 'farm object keeps its sun');
  assert.equal(cornerDisc(subjectArtSvg('farm', '#E8873A', '#BFD8C8', { light: 'dark' })), false, 'no sun at dark light');
  // Staged primary object layer is cut out the same way.
  const [, object] = stagedSubjectElements('forest', 'Forest', 's1', '#E8873A', '#BFD8C8',
    { stage: 'poster', aspect: '16:9', worldBg: '#D8E4D8' });
  const objSvg = decodeURIComponent(object.imageUrl!.split(',').slice(1).join(','));
  assert.doesNotMatch(objSvg, band, 'staged forest object has no baked ground band');
});

test('owner verdict: named things compose — homes, coins, candle with home and trees', () => {
  // Probe 2026-12-24 (blind explainer script): "smoke drifted
  // over the homes" drew factory alone (plural homes/houses had
  // no cue), "counted their coins" drew no money, and "a candle
  // burned in the small home while the storm shook the trees"
  // drew one lone candle — candle sat in the craft-primary set,
  // so home/forest were suppressed as craft context. One object
  // per scene is not mandatory; the caption decides how many.
  const kinds = (l: string) => subjectsForCaption(l).map(s => s.kind);
  assert.ok(kinds('Smoke from the factory drifted over the homes at dawn').includes('home'),
    'homes compose beside the factory');
  assert.ok(kinds('The family counted their coins and bought food for the week').includes('money'),
    'coins are money in the scene');
  const candle = kinds('A candle burned in the small home while the storm shook the trees');
  assert.ok(candle.includes('candle') && candle.includes('home') && candle.includes('forest'),
    `candle composes with home and trees: ${candle}`);
  // Guards stay: metaphor/absence lines still draw no such object.
  assert.ok(!kinds('The window of opportunity opened for the family').includes('home'));
  assert.ok(!kinds('They had no coins left for the journey').includes('money'));
});

test('owner verdict: named place/thing gets its own object and label, not generic repeat', () => {
  // Probe 2026-12-24: train+station composed as one train (the
  // station word was swallowed by the train cue), a dry village
  // well drew generic village houses, neighbours drew houses,
  // a lake was labelled Sea, a bakery Café, and dough/loaves/
  // oven all repeated the same food bowl. Each named thing is
  // its own separate layer with its own name and picture.
  const kinds = (l: string) => subjectsForCaption(l).map(s => s.kind);
  const labels = (l: string) => subjectsForCaption(l).map(s => s.label);
  const trainStation = kinds('The train pulled into the station at dawn');
  assert.ok(trainStation.includes('train') && trainStation.includes('station'),
    `train and station compose: ${trainStation}`);
  assert.ok(kinds('The village well had run dry').includes('well'), 'the well itself is drawn');
  const neighbours = kinds('Neighbours queued for warm loaves');
  assert.ok(neighbours.includes('people') && !neighbours.includes('village'),
    `neighbours are people, not houses: ${neighbours}`);
  assert.ok(labels('The still lake reflected the trees').includes('Lake'), 'lake labelled Lake');
  assert.ok(labels('The bakery stood at the edge of town').includes('Bakery'), 'bakery labelled Bakery');
  assert.ok(labels('The ferry carried people to the market').includes('Market'),
    'plain market is not a celebration');
  const oven = kinds('She slid the loaves into the hot oven');
  assert.ok(oven.includes('food') && oven.includes('oven'), `loaves and oven compose: ${oven}`);
  // Bread and dough are different pictures, not the same bowl.
  const bread = subjectArtSvg('food', '#E8873A', '#BFD8C8', { cue: 'loaves' });
  const dough = subjectArtSvg('food', '#E8873A', '#BFD8C8', { cue: 'dough' });
  assert.notEqual(bread, dough, 'bread art differs from dough art');
  // Guards: space station has no platform; adverb well is no well.
  assert.ok(!kinds('The astronaut watched Earth from the space station').includes('station'));
  assert.ok(!kinds('She was well known in the village as well').includes('well'));
});

test('owner verdict: named game, instrument and pots draw themselves, not the kind default', () => {
  // Visible probe 2026-12-24: a football line drew the cricket
  // wicket/bat/red ball, piano and guitar lines drew the same
  // floating music notes, and her own 'pots keep water cool
  // without electricity' drew nothing at all.
  const kinds = (l: string) => subjectsForCaption(l).map(s => s.kind);
  const art = (kind: Parameters<typeof subjectArtSvg>[0], cue: string) =>
    subjectArtSvg(kind, '#E8873A', '#BFD8C8', { cue });
  assert.ok(kinds('She practised the piano every morning').includes('piano'), 'piano is the piano object');
  assert.ok(!kinds('She practised the piano every morning').includes('music'), 'no generic notes beside it');
  assert.ok(kinds('Her pots keep water cool without electricity').includes('pottery'), 'named pots are drawn');
  assert.ok(!kinds('Her pots keep water cool without electricity').includes('solar'), 'absent electricity stays absent');
  assert.ok(!kinds('The city is a melting pot of cultures').includes('pottery'), 'melting pot is metaphor');
  // Cue art differs per named thing; defaults stay for controls.
  assert.notEqual(art('sport', 'football'), art('sport', 'cricket'), 'football is not cricket art');
  assert.equal(art('sport', 'cricket'), subjectArtSvg('sport', '#E8873A', '#BFD8C8'), 'cricket keeps its picture');
  assert.notEqual(art('music', 'guitar'), art('music', 'song'), 'guitar is not floating notes');
  assert.notEqual(art('music', 'violin'), art('music', 'guitar'), 'violin differs from guitar');
  assert.notEqual(art('music', 'drums'), art('music', 'song'), 'drums are not floating notes');
  assert.equal(art('music', 'song'), subjectArtSvg('music', '#E8873A', '#BFD8C8'), 'song keeps the notes');
  const pots = art('pottery', 'pots');
  assert.notEqual(pots, art('pottery', 'potter'), 'water pots are not the kiln workshop');
  assert.ok(!pots.includes('#F28C28'), 'no kiln fire beside cool water pots');
});

test('owner verdict: everyday named things are drawn, not nothing or the cat', () => {
  // Visible probe 2026-12-24: needle/shirt and nurse/hospital
  // lines drew nothing at all, sheep/monkeys/bananas were not
  // drawn, goat/cow/hen/monkey fell back to the cat face, a
  // stone mortar drew a mountain, and a fisherman was labelled
  // Fish. Named thing = its own object, label and picture.
  const hits = (l: string) => subjectsForCaption(l);
  const kinds = (l: string) => hits(l).map(s => s.kind);
  assert.ok(kinds('She threaded the needle and mended the torn shirt').includes('sewing'));
  assert.equal(hits('The nurse checked the patient in the hospital ward')[0]?.label, 'Nurse');
  assert.ok(!kinds('She gave a patient answer as stone').includes('health'), 'patient adjective stays no hospital');
  const sheep = hits('A shepherd led his sheep across the bridge');
  assert.ok(sheep.some(s => s.label === 'Sheep') && sheep.some(s => s.kind === 'bridge'), 'sheep and bridge compose');
  const monkeys = hits('Monkeys stole bananas from the market stall');
  assert.ok(monkeys.some(s => s.label === 'Monkey') && monkeys.some(s => s.label === 'Banana'), 'monkey and banana compose');
  assert.ok(!kinds('Grandmother ground spices with a stone mortar').includes('mountain'), 'stone mortar is not a mountain');
  const fisher = hits('The fisherman cast his net into the harbour');
  assert.ok(fisher.some(s => s.label === 'Harbour') && fisher.some(s => s.kind === 'people'), 'fisherman is a person at the harbour');
  assert.ok(!fisher.some(s => s.label === 'Fish'), 'fisherman is not a fish');
  const art = (cue: string) => subjectArtSvg('animal', '#E8873A', '#BFD8C8', { cue });
  const cat = subjectArtSvg('animal', '#E8873A', '#BFD8C8');
  for (const cue of ['monkey', 'sheep', 'goat', 'cow', 'hen']) {
    assert.notEqual(art(cue), cat, `${cue} is not the cat face`);
  }
  assert.notEqual(art('monkey'), art('sheep'), 'monkey differs from sheep');
  assert.notEqual(subjectArtSvg('food', '#E8873A', '#BFD8C8', { cue: 'bananas' }),
    subjectArtSvg('food', '#E8873A', '#BFD8C8'), 'banana is not the food bowl');
});

test('owner verdict: turbine and battery draw themselves, not the solar panel', () => {
  // Visible probe 2026-12-24: 'wind turbine turned above the
  // fields' drew a solar panel labelled generic Energy; battery
  // lines drew the same panel. Named machine = its own object.
  const hit = (l: string) => subjectsForCaption(l).find(s => s.kind === 'solar');
  assert.equal(hit('The wind turbine turned above the fields and the village homes')?.label, 'Wind turbine');
  assert.equal(hit('A battery stored the charge for the night')?.label, 'Battery');
  assert.equal(hit('Solar panels on the roof powered the school')?.label, 'Solar panel');
  const art = (cue: string) => subjectArtSvg('solar', '#E8873A', '#BFD8C8', { cue });
  assert.notEqual(art('wind turbine'), art('solar'), 'turbine is not panel art');
  assert.notEqual(art('battery'), art('solar'), 'battery is not panel art');
  assert.notEqual(art('battery'), art('wind turbine'), 'battery differs from turbine');
  assert.equal(art('solar'), subjectArtSvg('solar', '#E8873A', '#BFD8C8'), 'solar keeps the panel');
  assert.ok(!art('wind turbine').includes('#1D4E79'), 'no panel blue in turbine cut-out');
});

test('owner verdict: boat and fish, lighthouse and coast, farmers and fields compose', () => {
  // Live 9638a16 verdict: one object repeating every scene. Root
  // cause in subject selection: the sea cue claimed the boat /
  // lighthouse word itself, collided with that kind at the same
  // cue index, and the dedupe dropped sea — so the fish/coast
  // named later never composed. farm\w* claimed 'farmers' the
  // same way and dropped the people from their own scene.
  const hits = (l: string) => subjectsForCaption(l);
  const kinds = (l: string) => hits(l).map(s => s.kind);
  assert.ok(kinds('The boat carried fish across the sea').includes('boat'));
  assert.equal(hits('The boat carried fish across the sea').find(s => s.kind === 'sea')?.label, 'Fish');
  assert.ok(kinds('At night the lighthouse watched the dark coast').includes('lighthouse'));
  assert.equal(hits('At night the lighthouse watched the dark coast').find(s => s.kind === 'sea')?.label, 'Coast');
  assert.ok(kinds('Farmers planted rice in the wet fields').includes('people'), 'farmers are people in the scene');
  assert.ok(kinds('Farmers planted rice in the wet fields').includes('farm'), 'fields compose beside them');
  // Controls: a lone ship is still drawn, a lone sea still sea.
  assert.ok(kinds('The ship sank below the waves').includes('boat'), 'ship alone keeps its object');
  assert.ok(kinds('The sea was calm at dawn').includes('sea'));
  // Fish art is a transparent fish, not a second sailboat.
  const fish = subjectArtSvg('sea', '#E8873A', '#BFD8C8', { cue: 'fish' });
  assert.notEqual(fish, subjectArtSvg('sea', '#E8873A', '#BFD8C8'), 'fish is not sailboat art');
  assert.ok(!fish.includes('width="480" height="300"'), 'fish cut-out has no baked background rect');
});

test('owner verdict: postman, teacher and radio draw themselves, not only the place', () => {
  // Visible probe 2026-12-24: 'postman delivered letters to
  // every house' drew home+village only, 'teacher wrote sums
  // on the blackboard' drew only the students' book, and
  // 'radio played songs in the tea stall' drew floating notes
  // beside the café. Named thing = its own object and label.
  const hits = (l: string) => subjectsForCaption(l);
  const kinds = (l: string) => hits(l).map(s => s.kind);
  const post = hits('The postman delivered letters to every house in the village');
  assert.equal(post.find(s => s.kind === 'letter')?.label, 'Postman');
  assert.ok(kinds('The postman delivered letters to every house in the village').includes('home'), 'house composes beside the postman');
  assert.ok(!kinds('The letter A stands at the start of the alphabet').includes('letter'), 'alphabet letter is not an envelope');
  assert.equal(hits('The teacher wrote sums on the blackboard for her students')[0]?.label, 'Teacher');
  assert.equal(hits('The radio played songs in the tea stall').find(s => s.kind === 'music')?.label, 'Radio');
  assert.ok(kinds('The radio played songs in the tea stall').includes('cafe'), 'tea stall composes beside the radio');
  // Cue art differs; defaults stay for controls, no baked rect.
  const radio = subjectArtSvg('music', '#E8873A', '#BFD8C8', { cue: 'radio' });
  assert.notEqual(radio, subjectArtSvg('music', '#E8873A', '#BFD8C8', { cue: 'song' }), 'radio is not floating notes');
  assert.ok(!radio.includes('width="480" height="300"'), 'radio cut-out has no baked background rect');
  const board = subjectArtSvg('school', '#E8873A', '#BFD8C8', { cue: 'blackboard' });
  assert.notEqual(board, subjectArtSvg('school', '#E8873A', '#BFD8C8'), 'blackboard is not the open book');
  assert.equal(subjectArtSvg('school', '#E8873A', '#BFD8C8', { cue: 'students' }),
    subjectArtSvg('school', '#E8873A', '#BFD8C8'), 'students keep the book');
  const envelope = subjectArtSvg('letter', '#E8873A', '#BFD8C8', { cue: 'postman' });
  assert.ok(!envelope.includes('width="480" height="300"'), 'envelope cut-out has no baked background rect');
});
