import test from 'node:test';
import assert from 'node:assert/strict';
import { sentenceIllustrationElements } from './sentenceIllustration';
import { analyzeRelation, captionObjects, cleanComposition, mutedTestQc } from './cleanComposition';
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
  const hero = els.find(e => !/Place background|Midground|Foreground|Relation/.test(e.label));
  const pts = (hero?.vectorGraphic?.paths ?? []).flatMap(p => p.nodes);
  if (!pts.length) return { w: 0, h: 0 };
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

test('rich layered scene: quiet place background, multiple objects, depth (owner 2026-12-23)', () => {
  for (const [name, captions] of Object.entries(SCRIPTS)) {
    captions.forEach((caption, i) => {
      const r = sentenceIllustrationElements(caption, i, `${name}${i}`, 0, '16:9', { captions, index: i });
      const names = layerNames(r.elements);
      assert.ok(r.elements.length >= 3 && r.elements.length <= 6,
        `${name} ${i} layers ${names.join(',')}`);
      assert.ok(names.some(n => /Place background/.test(n)), `${name} ${i} place background`);
      assert.ok(names.some(n => /Midground context/.test(n)), `${name} ${i} midground depth`);
      const pathNames = allNames(r.elements);
      assert.doesNotMatch(pathNames,
        /marine snow|bubble|ambient|particle|paper grain|sparkle|speck|caustic|starfield|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|halo|pattern ground|diagonal stripe|foreground (branch|frame|leaf)|window frame|doorway/i,
        `${name} ${i} scatter: ${pathNames}`);
      const bgPaths = r.elements[0].vectorGraphic?.paths ?? [];
      assert.ok(bgPaths.length >= 3, `${name} ${i} rich background ${bgPaths.length}`);
      const mid = r.elements.find(e => /Midground/.test(e.label));
      const objectPaths = (mid?.vectorGraphic?.paths ?? [])
        .filter(p => !/ground plane|depth plane|ground shadow/i.test(p.name));
      // Multiple logical objects: midground secondary/support, or a
      // secondary drawn inside the hero itself (Challenger submersible).
      const heroEl = r.elements.find(e => !/Place background|Midground|Foreground|Relation/.test(e.label));
      const groups = new Set([...objectPaths, ...(heroEl?.vectorGraphic?.paths ?? [])]
        .map(p => p.name.split(' ').slice(0, 4).join(' ')));
      assert.ok(objectPaths.length >= 2 || groups.size >= 4,
        `${name} ${i} secondary/support objects ${objectPaths.length} groups ${groups.size}`);
      const box = heroBox(r.elements);
      assert.ok(box.w > 150 && box.h > 100, `${name} ${i} hero readable ${box.w}x${box.h}`);
    });
  }
});

test('professional density: gradient shading, outline line, detail contours, ground shadow', () => {
  const r = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9', { captions: SEA, index: 3 });
  const hero = r.elements.find(e => !/Place background|Midground|Foreground|Relation/.test(e.label));
  const paths = hero?.vectorGraphic?.paths ?? [];
  assert.ok(paths.some(p => p.gradient), 'layered gradient shading on hero');
  assert.ok(paths.some(p => p.stroke !== 'none' && p.width >= 2), 'consistent outline line');
  assert.ok(paths.some(p => /detail contour/.test(p.name)), 'detail contour parts');
  assert.match(allNames(r.elements), /Hero ground shadow/, 'ground shadow anchors hero');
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

test('relational composition: hero + secondary/context + relation visual, caption untouched', () => {
  const everest = sentenceIllustrationElements(SEA[0], 0, 'e', 0, '16:9', { captions: SEA, index: 0 });
  assert.match(allNames(everest.elements), /Relation waterline/);
  assert.match(allNames(everest.elements), /Relation depth gauge/);
  const titanic = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9', { captions: SEA, index: 3 });
  const markerY = (els: Elements) => {
    const p = els.flatMap(e => e.vectorGraphic?.paths ?? [])
      .find(p => p.name === 'Relation depth gauge marker');
    return p ? Math.min(...p.nodes.map(n => n.y)) : -1;
  };
  assert.ok(markerY(titanic.elements) > markerY(everest.elements),
    'deeper caption puts the gauge marker lower');
  const mars = sentenceIllustrationElements(SEA[6], 6, 'm', 0, '16:9', { captions: SEA, index: 6 });
  assert.match(allNames(mars.elements), /Relation split divider/);
  assert.match(allNames(mars.elements), /Relation scale bar/);
  const cases: [string, RegExp][] = [
    ['The new phone is smaller than the old computer.', /Relation scale bar hero/],
    ['The caterpillar becomes a butterfly.', /Relation becomes arrow/],
    ['Rain causes the river to flood the village.', /Relation causes arrow/],
    ['The box contains twelve gold coins.', /Caption secondary Box front face/],
    ['The satellite floats above the Earth.', /Relation horizon line/],
    ['The farmer walks to the paddy field at sunrise.', /Relation motion path/],
  ];
  for (const [caption, rx] of cases) {
    const r = sentenceIllustrationElements(caption, 0, 'c', 0, '16:9', {});
    assert.match(allNames(r.elements), rx, caption);
    assert.ok(layerNames(r.elements).some(n => /^Relation/.test(n))
      || /Caption secondary Box/.test(allNames(r.elements)), caption);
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
  assert.match(allNames(r.elements), /Relation motion path/);
  // Waterline secondary is the relation visual itself, not a duplicate object.
  const sea = sentenceIllustrationElements(
    'Its peak would still be 2 km underwater.', 0, 's', 0, '16:9',
    { direction: { ...direction, subject: 'Mount Everest peak', action: 'sits submerged',
      relation: 'under', secondary: 'the waterline', setting: 'underwater trench' } as never });
  assert.match(allNames(sea.elements), /Relation waterline/);
  assert.doesNotMatch(allNames(sea.elements), /Proposition secondary/);
});

test('owner 2026-12-23: secondary only when named; caption objects drawn, gauge subtle', () => {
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
  // Depth gauge is a thin faded rail at the frame edge, not a column.
  const titanic = sentenceIllustrationElements(SEA[3], 3, 't', 0, '16:9',
    { captions: SEA, index: 3 });
  const rail = titanic.elements.flatMap(e => e.vectorGraphic?.paths ?? [])
    .find(p => p.name === 'Relation depth gauge rail');
  assert.ok(rail, 'gauge rail present');
  const railXs = rail.nodes.map(n => n.x);
  assert.ok(Math.max(...railXs) - Math.min(...railXs) <= 12, 'gauge rail thin');
  assert.ok(Math.min(...railXs) > 900, 'gauge at frame edge');
  assert.ok((rail.appearance?.opacity ?? 1) <= 0.6, 'gauge faded');
  assert.doesNotMatch(allNames(titanic.elements), /depth marker line/);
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
