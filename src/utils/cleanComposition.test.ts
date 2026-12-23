import test from 'node:test';
import assert from 'node:assert/strict';
import { sentenceIllustrationElements } from './sentenceIllustration';
import { analyzeRelation, captionObjects, cleanComposition, inferPlaceKind, mutedTestQc } from './cleanComposition';
import { HEROES, matchGeneral } from './sentenceGeneral';
import { generalComposition } from './sentenceGeneral';
import { worldComposition } from './sentenceWorld';

const SEA = [
  'If you dropped Mount Everest into the deepest ocean trench, its peak would still be 2 km underwater.',
  'At 30 meters, red light is already gone.',
  'At 1000 meters, sunlight is gone forever. Everything down here has to make its own light.',
  'At 3,800 meters, the Titanic is still resting in the dark.',
  'At 8,300 meters, the deepest fish ever filmed, a pale little snailfish, drifts past you.',
  'Almost 11,000 meters, the Challenger Deep.',
  'We have better maps of Mars than of the bottom of our own ocean.',
];
const SCRIPTS: Record<string, string[]> = {
  sea: SEA,
  space: ['The rocket launches from Earth at dawn.', 'The astronaut floats weightless in the space station.',
    'A satellite passes the moon.', 'The spacecraft travels to Mars.'],
  village: ['The farmer walks to the paddy field at sunrise.', 'His goat follows him along the village path.',
    'Mother cooks rice in the courtyard kitchen.', 'Children play beside the pond.',
    'Rain clouds gather over the bamboo hut.', 'The family eats together at home.'],
  money: ['The price rose 40 percent this year for every family.',
    'But the small daily leaks drained the savings quietly.',
    'Why does the money vanish before the month ends?',
    'Plug the small leaks first, and the savings return.'],
};

type Elements = ReturnType<typeof sentenceIllustrationElements>['elements'];
const layerNames = (els: Elements) => els.map(e => e.label.split('/').pop()?.trim() ?? '');
const allNames = (els: Elements) =>
  els.flatMap(e => e.vectorGraphic?.paths.map(p => p.name) ?? []).join(' ');
function heroBox(els: Elements) {
  // Hero objects arrive layer by layer (ground/structure/props/people):
  // the hero is the union of its object layers.
  const pts = els
    .filter(e => !/Place background|Midground|Foreground|Relation|Secondary|Support/.test(e.label))
    .flatMap(e => e.vectorGraphic?.paths ?? []).flatMap(p => p.nodes);
  if (!pts.length) return { w: 0, h: 0 };
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

test('rich layered scene: quiet place background, multiple objects, depth (owner 2026-12-23)', () => {
  for (const [name, captions] of Object.entries(SCRIPTS)) {
    captions.forEach((caption, i) => {
      const r = sentenceIllustrationElements(caption, i, `${name}${i}`, 0, '16:9', { captions, index: i });
      const names = layerNames(r.elements);
      // Few backgrounds (owner 2026-12-23): place + midground + hero
      // object layers; richness is asserted on paths/groups below.
      assert.ok(r.elements.length >= 3 && r.elements.length <= 16,
        `${name} ${i} layers ${names.join(',')}`);
      assert.ok(names.some(n => /Place background/.test(n)), `${name} ${i} place background`);
      assert.ok(names.some(n => /Midground context/.test(n)), `${name} ${i} midground depth`);
      const pathNames = allNames(r.elements);
      assert.doesNotMatch(pathNames,
        /marine snow|bubble|ambient|particle|paper grain|sparkle|speck|caustic|starfield|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|halo|pattern ground|diagonal stripe|foreground (branch|frame|leaf)|window frame|doorway/i,
        `${name} ${i} scatter: ${pathNames}`);
      const bgPaths = r.elements[0].vectorGraphic?.paths ?? [];
      assert.ok(bgPaths.length >= 3, `${name} ${i} rich background ${bgPaths.length}`);
      const objectPaths = r.elements
        .filter(e => /Midground|Secondary|Support/.test(e.label))
        .flatMap(e => e.vectorGraphic?.paths ?? [])
        .filter(p => !/ground plane|depth plane|ground shadow/i.test(p.name));
      // Multiple logical objects: midground secondary/support, or a
      // secondary drawn inside the hero itself (Challenger submersible).
      const heroEl = r.elements.find(e => !/Place background|Midground|Foreground|Relation|Secondary|Support/.test(e.label));
      const groups = new Set([...objectPaths, ...(heroEl?.vectorGraphic?.paths ?? [])]
        .map(p => p.name.split(' ').slice(0, 4).join(' ')));
      assert.ok(objectPaths.length >= 2 || groups.size >= 4,
        `${name} ${i} secondary/support objects ${objectPaths.length} groups ${groups.size}`);
      const box = heroBox(r.elements);
      assert.ok(box.w > 150 && box.h > 100, `${name} ${i} hero readable ${box.w}x${box.h}`);
    });
  }
});

test('professional density: script-derived shading, outline, real hero detail', () => {
  const r = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9', { captions: SEA, index: 3 });
  const paths = r.elements
    .filter(e => !/Place background|Midground|Foreground|Relation|Secondary|Support/.test(e.label))
    .flatMap(e => e.vectorGraphic?.paths ?? []);
  assert.ok(paths.some(p => p.gradient), 'layered gradient shading on hero');
  assert.ok(paths.some(p => p.stroke !== 'none' && p.width >= 2), 'consistent outline line');
  // Detail is drawn parts (funnels, portholes, windows), never scaled
  // copy outlines stamped inside shapes.
  assert.doesNotMatch(allNames(r.elements), /detail contour/);
  assert.ok(paths.length >= 25, `hero detail parts ${paths.length}`);
  assert.doesNotMatch(allNames(r.elements), /Hero ground shadow/, 'no shadow plate underwater');
  // No diagram clutter anywhere in the sea script.
  SEA.forEach((caption, i) => {
    const scene = sentenceIllustrationElements(caption, i, 'sea', 0, '16:9', { captions: SEA, index: i });
    assert.doesNotMatch(allNames(scene.elements),
      /\b(arrow|gauge|ruler|scale bar|split divider|common baseline|motion path|height line)\b/i, caption);
    const placePaths = scene.elements
      .filter(e => /Place background|Midground|Foreground/.test(e.label))
      .reduce((n, e) => n + (e.vectorGraphic?.paths.length ?? 0), 0);
    assert.ok(placePaths >= 20, `${caption} layered place paths ${placePaths}`);
  });
});

test('relation detection is general, depth number parsed in metres', () => {
  assert.equal(analyzeRelation(SEA[0])?.kind, 'depth');
  assert.equal(analyzeRelation(SEA[0])?.depthMetres, 2000);
  assert.equal(analyzeRelation(SEA[3])?.depthMetres, 3800);
  assert.equal(analyzeRelation('The cat sleeps under the table.')?.kind, 'under');
  assert.equal(analyzeRelation('The satellite floats above the Earth.')?.kind, 'above');
  assert.equal(analyzeRelation('The new phone is smaller than the old computer.')?.kind, 'scale');
  assert.equal(analyzeRelation('The new phone is smaller than the old computer.')?.heroSmaller, true);
  assert.equal(analyzeRelation(SEA[6])?.kind, 'compare');
  assert.equal(analyzeRelation('The caterpillar becomes a butterfly.')?.kind, 'becomes');
  assert.equal(analyzeRelation('Rain causes the river to flood.')?.kind, 'causes');
  assert.equal(analyzeRelation('The box contains twelve coins.')?.kind, 'contains');
  assert.equal(analyzeRelation('The boat drifts past the harbour.')?.kind, 'moves');
  assert.equal(analyzeRelation('A quiet village at dawn.'), null);
  assert.equal(analyzeRelation('Keep going.', 'diver sinking underwater')?.kind, 'depth');
});

test('relational composition: physical staging, no diagram marks, caption untouched', () => {
  const everest = sentenceIllustrationElements(SEA[0], 0, 'e', 0, '16:9', { captions: SEA, index: 0 });
  assert.match(allNames(everest.elements), /Relation waterline surface band/);
  assert.match(allNames(everest.elements), /Everest snow cap/);
  assert.match(allNames(everest.elements), /Everest rock strata/);
  // Deeper scene = darker place (depth veil stronger), not a ruler.
  const titanic = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9', { captions: SEA, index: 3 });
  const veilOpacity = (els: Elements) => els.flatMap(e => e.vectorGraphic?.paths ?? [])
    .find(p => p.name === 'Relation depth veil')?.appearance?.opacity ?? 0;
  assert.ok(veilOpacity(titanic.elements) > veilOpacity(everest.elements),
    'deeper caption darkens the place');
  assert.match(allNames(titanic.elements), /Titanic funnel 3/);
  assert.match(allNames(titanic.elements), /Titanic debris boiler/);
  const cases: [string, RegExp][] = [
    ['The new phone is smaller than the old computer.', /Caption secondary Computer monitor/],
    ['The caterpillar becomes a butterfly.', /Caption hero Butterfly/],
    ['Rain causes the river to flood the village.', /Caption secondary Storm cloud/],
    ['The box contains twelve gold coins.', /Caption secondary Box front face/],
    ['The satellite floats above the Earth.', /Caption secondary Earth body/],
    ['The farmer walks to the paddy field at sunrise.', /Place paddy terrace/],
  ];
  for (const [caption, rx] of cases) {
    const r = sentenceIllustrationElements(caption, 0, 'c', 0, '16:9', {});
    assert.match(allNames(r.elements), rx, caption);
    assert.doesNotMatch(allNames(r.elements),
      /\b(arrow|gauge|ruler|scale bar|split divider|common baseline|motion path|height line)\b/i, caption);
    assert.ok(!r.elements.some(e => e.text === caption), caption);
  }
});

test('muted test QC: proposition, place and objects must all read with sound off', () => {
  const world = worldComposition(SEA[0], 0, true, SEA);
  const cleanedWorld = cleanComposition(world.composition, SEA[0], true, 0);
  assert.deepEqual(mutedTestQc(SEA[0], cleanedWorld), { pass: true, issues: [] });
  const caption = 'Rain causes the river to flood the village.';
  const general = generalComposition(caption, 0, true, {});
  const cleanedGeneral = cleanComposition(general.composition, caption, true, 0);
  assert.equal(mutedTestQc(caption, cleanedGeneral).pass, true,
    mutedTestQc(caption, cleanedGeneral).issues.join('; '));
  const iconOnly = {
    background: '#223344', texts: [],
    layers: [
      { name: 'Clean background', animation: 'fade' as const, delay: 0, paths: [] },
      { name: 'Hero fish', animation: 'zoom-in' as const, delay: 0.1, paths: [] },
    ],
  };
  assert.equal(mutedTestQc(SEA[0], iconOnly).pass, false);
});

test('proposition fields: director secondary is drawn in the relation', () => {
  const direction = {
    subject: 'farmer with plough', action: 'ploughs', relation: 'across',
    secondary: 'field furrows', setting: 'green field at sunrise',
    style: 'flat vector', emotion: 'calm', intention: 'statement',
  };
  const r = sentenceIllustrationElements('The farmer ploughs the field at dawn.', 0, 'p', 0, '16:9',
    { direction: direction as never });
  assert.match(allNames(r.elements), /Proposition secondary/);
  assert.doesNotMatch(allNames(r.elements), /motion path|arrow/i);
  // Waterline secondary is the relation visual itself, not a duplicate object.
  const sea = sentenceIllustrationElements(
    'Its peak would still be 2 km underwater.', 0, 's', 0, '16:9',
    { direction: { ...direction, subject: 'Mount Everest peak', action: 'sits submerged',
      relation: 'under', secondary: 'the waterline', setting: 'underwater trench' } as never });
  assert.match(allNames(sea.elements), /Relation waterline surface band/);
  assert.doesNotMatch(allNames(sea.elements), /Proposition secondary/);
});

test('owner 2026-12-23: secondary only when named; caption objects drawn, no diagram marks', () => {
  // No submersible (or fish companion) in any sea scene that does not
  // name one; Mars compare is Mars vs ocean floor, not a submersible.
  SEA.forEach((caption, i) => {
    const r = sentenceIllustrationElements(caption, i, 'sea', 0, '16:9',
      { captions: SEA, index: i });
    assert.doesNotMatch(allNames(r.elements), /submersible/i, caption);
  });
  const mars = sentenceIllustrationElements(SEA[6], 6, 'm', 0, '16:9',
    { captions: SEA, index: 6 });
  assert.match(allNames(mars.elements), /Caption hero Mars body/);
  assert.match(allNames(mars.elements), /Caption secondary Ocean floor seabed/);
  // No ruler/gauge at the frame edge: depth is darkness + surface.
  const titanic = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9',
    { captions: SEA, index: 3 });
  assert.doesNotMatch(allNames(titanic.elements), /gauge|ruler|depth marker/i);
  // Caption-named pairs draw those exact catalogue objects.
  const cases: [string, RegExp, RegExp, RegExp][] = [
    ['The new phone is smaller than the old computer.',
      /Caption hero Phone body/, /Caption secondary Computer monitor/, /Chip/],
    ['The caterpillar becomes a butterfly.',
      /Caption hero Butterfly upper wing/, /Caption secondary Caterpillar segment/, /abstract|Winding path/i],
    ['Rain causes the river to flood the village.',
      /Caption hero River flood water/, /Caption secondary Storm cloud/, /Tornado/],
    ['The box contains twelve gold coins.',
      /Caption hero Great coin/, /Caption secondary Box front face/, /container outline|Library|Street/],
    ['The satellite floats above the Earth.',
      /Caption hero Satellite bus/, /Caption secondary Earth body/, /ground reference|Office/],
  ];
  for (const [caption, heroRx, secRx, badRx] of cases) {
    const r = sentenceIllustrationElements(caption, 0, 'c', 0, '16:9', {});
    assert.match(allNames(r.elements), heroRx, caption);
    assert.match(allNames(r.elements), secRx, caption);
    assert.doesNotMatch(allNames(r.elements), badRx, caption);
    assert.equal(captionObjects(caption).length >= 2, true, caption);
  }
  // Rain is drawn once, as the cause — not duplicated as the effect.
  const rain = sentenceIllustrationElements(
    'Rain causes the river to flood the village.', 0, 'r', 0, '16:9', {});
  const clouds = rain.elements.flatMap(e => e.vectorGraphic?.paths ?? [])
    .filter(p => p.name === 'Caption secondary Storm cloud');
  assert.equal(clouds.length, 1);
  assert.match(allNames(rain.elements), /Flood village hut/);
  // Hero catalogue gaps are filled and matchable generally.
  for (const [caption, key] of [
    ['A caterpillar on a leaf.', 'caterpillar'],
    ['A butterfly in the garden.', 'butterfly'],
    ['The river flood reached the village.', 'river-flood'],
    ['The box contains coins.', 'box'],
    ['Life on the Earth.', 'earth'],
    ['The bottom of our own ocean is unmapped.', 'ocean-floor'],
  ] as [string, string][]) {
    assert.ok(HEROES[key], `${key} in catalogue`);
    assert.equal(matchGeneral(caption).hero, key, caption);
  }
});

test('Qwen plan hero is drawn, setting words do not outvote it', () => {
  // Proof regression 2026-12-23: plan hero "orange diver with torch"
  // in a coral-reef setting drew a pufferfish (fish rule tied diver
  // on score and won by order). The planned hero must be the diver,
  // recoloured to the plan hero colour on the plan background.
  const direction = {
    subject: 'orange diver with torch', action: 'descends',
    secondary: 'coral reef', relation: 'toward',
    setting: 'deep blue water over a coral reef',
    style: 'rich flat vector illustration', emotion: 'wonder',
    intention: 'statement',
    plan: {
      backgroundColour: '#06283d', heroColour: '#ff7a1a',
      composition: 'Diver left swimming right, reef below',
      layers: [
        { name: 'deep blue water', role: 'background' as const, colour: '#06283d', size: 'large' as const, position: 'centre' as const, movement: 'shimmer' as const },
        { name: 'orange diver with torch', role: 'hero' as const, colour: '#ff7a1a', size: 'large' as const, position: 'left' as const, movement: 'bob' as const },
        { name: 'coral reef', role: 'secondary' as const, colour: '#e8836b', size: 'medium' as const, position: 'bottom' as const, movement: 'still' as const },
      ],
    },
  };
  const r = sentenceIllustrationElements(
    'The diver descends toward the coral reef with a torch.', 1, 'd', 0, '16:9',
    { captions: ['A boat crosses the bay.', 'The diver descends toward the coral reef with a torch.'],
      index: 1, direction });
  assert.equal(r.family, 'diver');
  assert.equal(r.background, '#06283d');
  assert.match(allNames(r.elements), /Diver body/);
  assert.match(allNames(r.elements), /Diver air tank/);
});

test('subject places differ, village heroes grounded, no abstract/reddish place (owner 2026-12-23)', () => {
  // Science != village != tech at the place-kind level.
  assert.equal(inferPlaceKind('The scientist runs an experiment in the laboratory', '#fff'), 'science');
  assert.equal(inferPlaceKind('Introducing a faster editor, rendering timeline', '#fff'), 'tech');
  assert.equal(inferPlaceKind('Monsoon rain fills the village pond', '#fff'), 'village-pond');
  assert.equal(inferPlaceKind('The farmer walks to the paddy field', '#fff'), 'paddy');
  assert.equal(inferPlaceKind('Mother cooks rice, grandmother tells a story', '#fff'), 'courtyard');
  assert.equal(inferPlaceKind('The well is dry, everyone worries about water', '#fff'), 'dryland');
  assert.equal(inferPlaceKind('Together they dig a canal', '#fff'), 'canal');
  const village = [
    'Monsoon rain fills the village pond again.',
    'The farmer walks to the green paddy field at sunrise.',
    'Children sail paper boats beside the bamboo hut.',
    'Mother cooks rice while grandmother tells a story.',
    'The well is dry and everyone worries about water.',
    'Together they dig a canal and hope returns.',
  ];
  const placeSigs = new Set<string>();
  village.forEach((caption, i) => {
    const r = sentenceIllustrationElements(caption, i, `v${i}`, 0, '16:9', { captions: village, index: i });
    const names = allNames(r.elements);
    assert.doesNotMatch(names, /editorial disc|editorial ring|abstract/i, caption);
    const place = r.elements
      .filter(e => /Place background|Midground/.test(e.label))
      .flatMap(e => e.vectorGraphic?.paths ?? []);
    placeSigs.add(place.map(pth => `${pth.name}:${pth.fill}:${pth.nodes.map(n => `${Math.round(n.x / 20)},${Math.round(n.y / 20)}`).join('.')}`).join('|'));
    // Grounded: hero bottom reaches the frame ground, no floating box.
    const heroPaths = r.elements.filter(e => /Hero /.test(e.label) && !/part/.test(e.label))
      .flatMap(e => e.vectorGraphic?.paths ?? []);
    const ys = heroPaths.flatMap(pth => pth.nodes.map(n => n.y));
    assert.ok(Math.max(...ys) > 740, `${caption} hero grounded, bottom ${Math.max(...ys)}`);
    // No black edges: hero strokes stay soft and thin.
    for (const pth of heroPaths) {
      assert.ok(pth.width <= 3.2, `${caption} ${pth.name} edge width ${pth.width}`);
      assert.notEqual(pth.stroke.toLowerCase(), '#000000', `${caption} ${pth.name} black edge`);
    }
    // No face/hand micro detail on people.
    assert.doesNotMatch(names, /\b(Farmer|Mother|Woman|Elder|Child|Grandmother|Digger)[^|]*\b(eye|mouth|finger|hand)\b/i, caption);
  });
  assert.equal(placeSigs.size, village.length, 'each village subject has its own place geometry');
  // Few backgrounds, objects layer by layer: one place background +
  // one midground, hero split into staggered object layers.
  const r = sentenceIllustrationElements(village[5], 5, 'canal', 0, '16:9', { captions: village, index: 5 });
  const labels = layerNames(r.elements);
  assert.equal(labels.filter(n => /Place background/.test(n)).length, 1);
  assert.equal(labels.filter(n => /Midground/.test(n)).length, 1);
  assert.ok(!labels.some(n => /Foreground/.test(n)), 'no third background layer');
  const heroLabels = labels.filter(n => /Hero canal-field/.test(n));
  assert.ok(heroLabels.length >= 2, `hero object layers ${heroLabels.join(',')}`);
});

test('script decides: clean background forces no place illustration', () => {
  const caption = 'The farmer walks to the green paddy field at sunrise.';
  const general = generalComposition(caption, 1, true, {});
  const clean = cleanComposition(general.composition, caption, true, 1, 'clean');
  const names = clean.layers.map(l => l.name);
  assert.ok(names.some(n => /Clean background/.test(n)), names.join(','));
  assert.ok(!names.some(n => /Place background|Midground/.test(n)), names.join(','));
  assert.ok(clean.layers.length >= 2, 'objects still arrive layer by layer');
  const placed = cleanComposition(general.composition, caption, true, 1, 'place');
  assert.ok(placed.layers.some(l => /Place background/.test(l.name)));
});
