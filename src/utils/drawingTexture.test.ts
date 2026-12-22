import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, L, type Composition, type Pt } from './sentenceDraw';
import { STYLES } from './sentenceStyle';
import {
  EMOTION_GRADES, EMOTION_TEXTURES, emotionTexture,
  grainOverlay, gradeColor, gradeComposition, gradePalette, gradePaths,
  gradeSettingPalette, hatchFill, hatchInPolygon, lightSteps, luminance,
  mixColor, rimLightBand, shadeColor, shadowBands, stippleFill,
  stippleInPolygon, texturedShape, valueSteps,
  type EmotionGrade,
} from './drawingTexture';

const HEX = /^#[0-9a-f]{6}$/;
const SQUARE: Pt[] = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];
const EMOTIONS: EmotionGrade[] = ['joy', 'sorrow', 'fear', 'hope', 'anger'];

const sat = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};
const channels = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};
const meanX = (paths: { nodes: { x: number }[] }[]) => {
  const xs = paths.flatMap((p) => p.nodes.map((n) => n.x));
  return xs.reduce((a, b) => a + b, 0) / xs.length;
};

test('every painter emits flat VectorPaths only — hex or none, no gradient', () => {
  const d = new D(true);
  const all = [
    ...hatchInPolygon(d, 'Wall', SQUARE, '#8a4a1c'),
    ...stippleInPolygon(d, 'Wall', SQUARE, '#8a4a1c'),
    ...grainOverlay(d, 'Paper', '#3a2413', { altColor: '#ffffff' }),
    ...shadowBands(d, 'Wall', SQUARE, '#c96f2e', { steps: 3 }),
    ...rimLightBand(d, 'Wall', SQUARE, '#c96f2e', undefined, { steps: 2 }),
    ...texturedShape(d, 'Hero', SQUARE, '#c96f2e', { emotion: 'fear', stipple: {} }),
  ];
  assert.ok(all.length > 50);
  for (const p of all) {
    assert.match(p.fill, new RegExp(`^(${HEX.source.slice(1, -1)}|none)$`), `${p.name} fill`);
    assert.match(p.stroke, new RegExp(`^(${HEX.source.slice(1, -1)}|none)$`), `${p.name} stroke`);
    assert.equal(p.gradient, undefined, `${p.name} has no gradient`);
    assert.equal(p.shadow, undefined, `${p.name} has no blur shadow`);
    assert.equal(p.glow, undefined, `${p.name} has no glow`);
    for (const n of p.nodes) {
      assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000, `${p.name} node in frame`);
    }
  }
});

test('hatching: clipped to shape, cross doubles families, angle matters, seeded', () => {
  for (const landscape of [true, false]) {
    const d = new D(landscape);
    const diag = hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { seed: 4 });
    assert.ok(diag.length >= 5, 'diagonal lines drawn');
    assert.ok(diag.every((p) => !p.closed && p.fill === 'none' && p.stroke === '#5f4626'));
    // Clipped: every node inside the square's frame-space bounds.
    const x0 = d.OX + 0.3 * d.W - 1, x1 = d.OX + 0.7 * d.W + 1;
    const y0 = d.OY + 0.3 * d.H - 1, y1 = d.OY + 0.7 * d.H + 1;
    for (const p of diag) for (const n of p.nodes) {
      assert.ok(n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1, 'hatch node inside shape');
    }
    const cross = hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { style: 'cross', seed: 4 });
    assert.ok(cross.length > diag.length * 1.5, 'cross-hatch adds second family');
    const horiz = hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { style: 'horizontal', seed: 4 });
    assert.ok(horiz.every((p) => Math.abs(p.nodes[0].y - p.nodes[1].y) < 0.2), 'horizontal stays level');
    const vert = hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { style: 'vertical', seed: 4 });
    assert.ok(vert.every((p) => Math.abs(p.nodes[0].x - p.nodes[1].x) < 0.2), 'vertical stays plumb');
    // Deterministic per seed; different seed wobbles placement.
    assert.deepEqual(hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { seed: 4 }), diag);
    assert.notDeepEqual(hatchInPolygon(d, 'Roof', SQUARE, '#5f4626', { seed: 9 }), diag);
    // Tighter spacing = denser tone.
    const dense = hatchFill(d, 'Roof', { x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, '#5f4626', { spacing: 0.015 });
    assert.ok(dense.length > diag.length * 1.8, 'spacing controls density');
  }
  // Concave shape: hatch segments stay in the two arms, none bridge the notch.
  const d = new D(true);
  const ell: Pt[] = [[0.2, 0.2], [0.45, 0.2], [0.45, 0.55], [0.8, 0.55], [0.8, 0.8], [0.2, 0.8]];
  const lines = hatchInPolygon(d, 'Ell', ell, '#333333', { style: 'horizontal', spacing: 0.03, jitter: 0 });
  assert.ok(lines.length >= 8);
  for (const p of lines) {
    const mx = ((p.nodes[0].x + p.nodes[1].x) / 2 - d.OX) / d.W;
    const my = ((p.nodes[0].y + p.nodes[1].y) / 2 - d.OY) / d.H;
    assert.ok(!(mx > 0.46 && my < 0.54), `segment midpoint ${mx},${my} not in notch`);
  }
});

test('stipple: density, determinism, falloff thins toward a side, stays in shape', () => {
  const d = new D(true);
  const even = stippleFill(d, 'Ground', { x: 0.1, y: 0.6, w: 0.8, h: 0.35 }, '#6e4a26', { density: 120, seed: 3 });
  assert.equal(even.length, 120);
  assert.deepEqual(stippleFill(d, 'Ground', { x: 0.1, y: 0.6, w: 0.8, h: 0.35 }, '#6e4a26', { density: 120, seed: 3 }), even);
  const faded = stippleFill(d, 'Ground', { x: 0.1, y: 0.6, w: 0.8, h: 0.35 }, '#6e4a26',
    { density: 300, seed: 3, falloff: 0.95, falloffToward: 'right' });
  assert.ok(meanX(faded) < meanX(even) - 40, 'falloff biases dots away from right side');
  // Triangle: no dot centroid outside it (barycentric sign check).
  const tri: Pt[] = [[0.2, 0.8], [0.5, 0.2], [0.8, 0.8]];
  const dots = stippleInPolygon(d, 'Hill', tri, '#26563a', { density: 80, seed: 5 });
  assert.equal(dots.length, 80);
  for (const p of dots) {
    const cx = (p.nodes.reduce((a, n) => a + n.x, 0) / p.nodes.length - d.OX) / d.W;
    const cy = (p.nodes.reduce((a, n) => a + n.y, 0) / p.nodes.length - d.OY) / d.H;
    assert.ok(cy <= 0.81 && cy >= 0.2 + Math.abs(cx - 0.5) * 2 - 0.03, `dot ${cx},${cy} in triangle`);
  }
  assert.ok(stippleFill(d, 'G', { x: 0, y: 0, w: 1, h: 1 }, '#000000', { density: 99999 }).length <= 600, 'density capped');
});

test('grain: two inks alternate, seeded, region respected, capped', () => {
  const d = new D(false);
  const grain = grainOverlay(d, 'Paper', '#2e3a4a', { altColor: '#ffffff', density: 100, seed: 2 });
  assert.equal(grain.length, 100);
  assert.equal(new Set(grain.map((p) => p.fill)).size, 2, 'both inks present');
  assert.deepEqual(grainOverlay(d, 'Paper', '#2e3a4a', { altColor: '#ffffff', density: 100, seed: 2 }), grain);
  const patch = grainOverlay(d, 'Sky', '#2e3a4a', { density: 60, region: { x: 0, y: 0, w: 1, h: 0.3 } });
  for (const p of patch) for (const n of p.nodes) assert.ok(n.y <= d.OY + 0.32 * d.H, 'grain inside region');
  assert.ok(grainOverlay(d, 'Paper', '#000000', { density: 99999 }).length <= 800, 'grain capped');
});

test('flat value steps are discrete and ordered', () => {
  const two = valueSteps('#c96f2e', 2);
  const three = valueSteps('#c96f2e', 3);
  assert.equal(two.length, 2); assert.equal(three.length, 3);
  assert.equal(two[0], '#c96f2e');
  assert.ok(luminance(two[1]) < luminance(two[0]));
  assert.ok(luminance(three[1]) < luminance(three[0]) && luminance(three[2]) < luminance(three[1]));
  assert.ok(luminance(three[1]) > luminance(three[2]) && luminance(three[1]) > luminance(two[1]),
    'mid step sits between base and deep step');
  const lights = lightSteps('#c96f2e', 3);
  assert.ok(luminance(lights[2]) > luminance(lights[1]) && luminance(lights[1]) > luminance(lights[0]));
  assert.equal(mixColor('#000000', '#ffffff', 0.5), '#808080');
  assert.ok(luminance(shadeColor('#c96f2e', 0.4)) > luminance('#c96f2e'));
  assert.ok(luminance(shadeColor('#c96f2e', -0.4)) < luminance('#c96f2e'));
});

test('shadow bands sit opposite the light, rim band on the light edge', () => {
  const d = new D(true);
  const centreX = d.OX + 0.5 * d.W;
  for (const steps of [2, 3] as const) {
    const bands = shadowBands(d, 'Box', SQUARE, '#c96f2e', { steps, lightFrom: 'left' });
    assert.equal(bands.length, steps, `${steps} hard steps`);
    assert.ok(meanX(bands) > centreX, 'shadow on right when light from left');
    const lums = bands.map((p) => luminance(p.fill));
    assert.ok(lums.every((v, i) => i === 0 || v < lums[i - 1]), 'bands darken toward shadow edge');
    assert.ok(lums[0] < luminance('#c96f2e'), 'even first step is darker than base');
  }
  const flipped = shadowBands(d, 'Box', SQUARE, '#c96f2e', { lightFrom: 'right' });
  assert.ok(meanX(flipped) < centreX, 'shadow flips with light direction');

  const rim = rimLightBand(d, 'Box', SQUARE, '#c96f2e', undefined, { lightFrom: 'left' });
  assert.equal(rim.length, 1);
  assert.ok(meanX(rim) < centreX, 'rim on left edge when light from left');
  assert.ok(luminance(rim[0].fill) > luminance('#c96f2e'), 'rim brighter than base');
  const rim2 = rimLightBand(d, 'Box', SQUARE, '#c96f2e', '#ffd968', { lightFrom: 'top', steps: 2 });
  assert.equal(rim2.length, 2);
  assert.ok(luminance(rim2[1].fill) > luminance(rim2[0].fill), 'outer rim stripe brightest');
  assert.ok(meanX(rim) < meanX(shadowBands(d, 'Box', SQUARE, '#c96f2e', { lightFrom: 'left' })),
    'rim and shadow on opposite sides');
});

test('emotion grades move colour the way the feeling reads', () => {
  const base = '#4d9161'; // mid green
  // Joy: warmer and more saturated.
  const joy = gradeColor(base, 'joy');
  assert.ok(channels(joy).r - channels(joy).b > channels(base).r - channels(base).b, 'joy warms');
  assert.ok(sat(joy) > sat(base), 'joy saturates');
  // Sorrow: desaturated and bluer.
  const sorrow = gradeColor('#c96f2e', 'sorrow');
  assert.ok(sat(sorrow) < sat('#c96f2e') * 0.75, 'sorrow desaturates');
  assert.ok(channels(sorrow).b > channels('#c96f2e').b, 'sorrow turns blue');
  // Fear: darker overall, contrast stretched (dark crushes, light holds).
  assert.ok(luminance(gradeColor(base, 'fear')) < luminance(base), 'fear darkens');
  const darkGap = luminance('#3a3a3a') - luminance(gradeColor('#3a3a3a', 'fear'));
  const lightGap = luminance('#d8d8d8') - luminance(gradeColor('#d8d8d8', 'fear'));
  assert.ok(darkGap > lightGap, 'fear crushes shadows more than highlights');
  // Hope: dawn lift, shadows lift most.
  assert.ok(luminance(gradeColor(base, 'hope')) > luminance(base), 'hope brightens');
  const hopeDark = luminance(gradeColor('#2e3a4a', 'hope')) - luminance('#2e3a4a');
  const hopeLight = luminance(gradeColor('#e8e2d8', 'hope')) - luminance('#e8e2d8');
  assert.ok(hopeDark > hopeLight, 'hope lifts shadows like dawn');
  assert.ok(channels(gradeColor('#8fa3b8', 'hope')).r > channels('#8fa3b8').r, 'hope warms toward peach');
  // Anger: red stays hot, everything else drains.
  const angerRed = gradeColor('#c22e2e', 'anger');
  const angerGreen = gradeColor(base, 'anger');
  assert.ok(sat(angerRed) > sat(angerGreen), 'anger keeps red saturated');
  assert.ok(sat(angerGreen) < sat(base), 'anger desaturates non-reds');
  assert.ok(channels(angerRed).r > channels(angerRed).g * 2, 'anger red still reads red');
  // Strength 0 and neutral are identity; partial strength sits between.
  for (const e of EMOTIONS) assert.equal(gradeColor(base, e, { strength: 0 }), base);
  assert.equal(gradeColor(base, 'neutral'), base);
  const half = luminance(gradeColor(base, 'fear', { strength: 0.5 }));
  assert.ok(half < luminance(base) && half > luminance(gradeColor(base, 'fear')), 'strength scales');
  // Every grade of every style palette colour stays a valid hex.
  for (const style of Object.values(STYLES)) {
    for (const e of EMOTIONS) {
      for (const c of Object.values(gradeSettingPalette(style.palette, e))) assert.match(c, HEX);
    }
  }
});

test('gradePalette: keys preserved, input untouched, accent/sky specials', () => {
  const pal = { ...STYLES['folk-earthy'].palette };
  const before = { ...pal };
  const anger = gradeSettingPalette(pal, 'anger');
  assert.deepEqual(Object.keys(anger).sort(), Object.keys(pal).sort());
  assert.deepEqual(pal, before, 'input palette not mutated');
  assert.ok(channels(anger.accent).r > channels(anger.accent).g * 1.8, 'anger accent forced red');
  const hope = gradeSettingPalette(pal, 'hope');
  assert.ok(channels(hope.sky).r >= channels(hope.sky).b, 'hope sky dawns warm');
  const fear = gradeSettingPalette(STYLES['editorial-modern'].palette, 'fear');
  assert.ok(luminance(fear.sky) < luminance(STYLES['editorial-modern'].palette.sky) / 2, 'fear sky darkens hard');
  // Generic records (detail tints) grade too.
  const { accent, accentDark, ink } = STYLES['folk-earthy'].detail;
  const detail = gradePalette({ accent, accentDark, ink }, 'joy');
  assert.match(detail.accent, HEX);
  // Five emotions, five visibly different palettes from one base.
  const looks = new Set(EMOTIONS.map((e) => JSON.stringify(gradeSettingPalette(pal, e))));
  assert.equal(looks.size, EMOTIONS.length);
});

test('gradePaths / gradeComposition recolour without touching geometry', () => {
  const d = new D(true);
  const paths = [d.poly('Hero', SQUARE, '#c96f2e'), d.line('Edge', [[0.3, 0.3], [0.7, 0.3]], '#3a2413', 0.006),
    d.poly('Hole', SQUARE, 'none', '#3a2413', 0.004)];
  const graded = gradePaths(paths, 'sorrow');
  assert.deepEqual(graded.map((p) => p.nodes), paths.map((p) => p.nodes), 'geometry identical');
  assert.deepEqual(graded.map((p) => p.name), paths.map((p) => p.name));
  assert.equal(graded[2].fill, 'none', "'none' stays none");
  assert.notEqual(graded[0].fill, paths[0].fill);

  const comp: Composition = {
    background: '#f7e3bc',
    texts: [{ text: 'x', x: 0.1, y: 0.1, width: 0.5, height: 0.1, fontSize: 40, color: '#3a2413', delay: 0 }],
    layers: [L('hero', paths, 'fade', 0)],
  };
  const out = gradeComposition(comp, 'fear');
  assert.ok(luminance(out.background) < luminance(comp.background));
  assert.notEqual(out.texts[0].color, comp.texts[0].color);
  assert.equal(out.layers[0].paths.length, paths.length);
  assert.equal(comp.background, '#f7e3bc', 'original composition untouched');
});

test('texturedShape paints base → shadow → hatch → stipple → rim, emotion-aware', () => {
  const d = new D(true);
  const fear = texturedShape(d, 'Hero', SQUARE, '#c96f2e', { emotion: 'fear', stipple: { density: 40 }, seed: 6 });
  assert.equal(fear[0].name, 'Hero');
  assert.equal(fear[0].fill, gradeColor('#c96f2e', 'fear'), 'base graded by emotion');
  const idx = (re: RegExp) => fear.findIndex((p) => re.test(p.name));
  assert.ok(idx(/shadow step/) > 0, 'shadow after base');
  assert.ok(idx(/hatch/) > idx(/shadow step/), 'hatch over shadow');
  assert.ok(idx(/stipple/) > idx(/hatch/), 'stipple over hatch');
  assert.ok(idx(/rim light/) > idx(/stipple/), 'rim last');
  assert.equal(fear.filter((p) => /shadow step/.test(p.name)).length, 3, 'fear uses 3 shadow steps');
  // Joy: no hatch, rim present, 2 steps — recipe follows feeling.
  const joy = texturedShape(d, 'Hero', SQUARE, '#c96f2e', { emotion: 'joy', seed: 6 });
  assert.equal(joy.filter((p) => /hatch/.test(p.name)).length, 0, 'joy stays clean, no hatch');
  assert.ok(joy.some((p) => /rim light/.test(p.name)), 'joy gets rim light');
  assert.equal(joy.filter((p) => /shadow step/.test(p.name)).length, 2);
  // Overrides win over the recipe.
  const bare = texturedShape(d, 'Hero', SQUARE, '#c96f2e', { emotion: 'fear', shadow: false, hatch: false, rim: false });
  assert.equal(bare.length, 1, 'all texture off = base only');
  // Deterministic.
  assert.deepEqual(texturedShape(d, 'Hero', SQUARE, '#c96f2e', { emotion: 'fear', stipple: { density: 40 }, seed: 6 }), fear);
});

test('descriptors complete and distinct; bad colour rejected', () => {
  for (const e of [...EMOTIONS, 'neutral'] as EmotionGrade[]) {
    assert.equal(EMOTION_GRADES[e].id, e);
    assert.equal(EMOTION_TEXTURES[e].emotion, e);
    assert.ok(EMOTION_GRADES[e].description.length > 10);
  }
  assert.ok(EMOTION_TEXTURES.fear.grainDensity > EMOTION_TEXTURES.joy.grainDensity);
  assert.ok(EMOTION_TEXTURES.fear.hatchSpacing < EMOTION_TEXTURES.joy.hatchSpacing);
  const copy = emotionTexture('fear');
  copy.grainDensity = 0;
  assert.notEqual(EMOTION_TEXTURES.fear.grainDensity, 0, 'recipe copy is not shared state');
  assert.throws(() => gradeColor('red', 'joy'), TypeError);
  assert.throws(() => hatchInPolygon(new D(true), 'X', SQUARE, 'none'), TypeError);
  assert.deepEqual(hatchInPolygon(new D(true), 'X', [[0, 0], [1, 1]], '#000000'), [], 'degenerate shape is empty, not a crash');
});
