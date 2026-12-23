import test from 'node:test';
import assert from 'node:assert/strict';
import { sentenceIllustrationElements } from './sentenceIllustration';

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

function heroBox(elements: ReturnType<typeof sentenceIllustrationElements>['elements']) {
  const hero = elements[1];
  const pts = (hero?.vectorGraphic?.paths ?? []).flatMap(p => p.nodes);
  if (!pts.length) return { w: 0, h: 0 };
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

test('clean composition: one hero, quiet background, no scatter (owner 2026-12-23)', () => {
  for (const [name, captions] of Object.entries(SCRIPTS)) {
    captions.forEach((caption, i) => {
      const r = sentenceIllustrationElements(caption, i, `${name}${i}`, 0, '16:9', { captions, index: i });
      assert.ok(r.elements.length <= 3, `${name} ${i} layers ${r.elements.length}`);
      const names = r.elements.flatMap(e => e.vectorGraphic?.paths.map(p => p.name) ?? []).join(' ');
      assert.doesNotMatch(names, /marine snow|bubble|ambient|particle|paper grain|sparkle|speck|caustic|starfield|darkness (top|bottom|left|right)|vignette|light ray|light cone|fish silhouette|halo|upper band|background horizon|world band \d|pattern ground|diagonal stripe|colour block (ring|diagonal|band)|foreground (branch|frame|leaf)|window frame|doorway/i,
        `${name} ${i} scatter: ${names}`);
      assert.match(names, /Clean background field/, `${name} ${i} clean field`);
      const bgPaths = r.elements[0].vectorGraphic?.paths ?? [];
      assert.ok(bgPaths.length <= 5, `${name} ${i} bg shapes ${bgPaths.length}`);
      const box = heroBox(r.elements);
      assert.ok(box.w > 150 && box.h > 120, `${name} ${i} hero readable ${box.w}x${box.h}`);
    });
  }
});

test('background illustration only when place is meaning', () => {
  const money = sentenceIllustrationElements(SCRIPTS.money[0], 0, 'm', 0, '16:9',
    { captions: SCRIPTS.money, index: 0 });
  const moneyBg = money.elements[0].vectorGraphic?.paths.map(p => p.name) ?? [];
  assert.ok(moneyBg.every(n => n.startsWith('Clean')), moneyBg.join(' '));
  const village = sentenceIllustrationElements(SCRIPTS.village[0], 0, 'v', 0, '16:9',
    { captions: SCRIPTS.village, index: 0 });
  const villageBg = village.elements[0].vectorGraphic?.paths.map(p => p.name) ?? [];
  assert.ok(villageBg.length >= 1, `place shapes kept: ${villageBg.join(' ')}`);
  assert.ok(villageBg.length <= 7);
});

test('no corner-cut/pattern template in ANY script, hero identifiable (owner screenshot 2026-12-23)', () => {
  const all = { ...SCRIPTS,
    tech: ['Our new app launches today with faster search.', 'Revenue grew 40 percent this year.', 'Why pay more for less?'],
    history: ['The king built a temple by the river.', 'War came to the old city at night.', 'The empire fell and the palace burned.'] };
  for (const [name, captions] of Object.entries(all)) {
    captions.forEach((caption, i) => {
      const r = sentenceIllustrationElements(caption, i, `g${name}${i}`, 0, '16:9', { captions, index: i });
      const names = r.elements.flatMap(e => e.vectorGraphic?.paths.map(p => p.name) ?? []).join(' ');
      assert.doesNotMatch(names, /darkness|vignette|light ray|pattern|halo|world band \d/i, `${name} ${i}: ${names}`);
      const box = heroBox(r.elements);
      assert.ok(box.w > 150 && box.h > 100, `${name} ${i} thumbnail hero ${box.w}x${box.h}`);
    });
  }
});
