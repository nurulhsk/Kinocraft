import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, L, type Composition, type Pt } from './sentenceDraw';
import { STYLES } from './sentenceStyle';
import {
  EMOTION_GRADES, EMOTION_TEXTURES, PALETTE_TOPICS, auditPalette, chromaOf,
  contrastRatio, designedPalette, designedPaletteForSetting, emotionTexture,
  enforceValueHierarchy, focalGrain, grainOverlay, gradeColor,
  gradeComposition, gradePalette, gradePaths, gradeSettingPalette,
  harmonyColors, hatchFill, hatchInPolygon, hueOf, isSparkleNoise,
  lightSteps, luminance, mixColor, paletteForScript, rimLightBand,
  saturationOf, shadeColor, shadowBands, stippleFill, stippleInPolygon,
  texturedShape, topicForScript, valueSteps, withoutSparkleNoise,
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
  assert.ok(grainOverlay(d, 'Paper', '#000000', { density: 99999 }).length <= 240, 'grain capped — tooth, not confetti');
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
  // Chroma, not HSV saturation: joy also lifts lightness, which lowers
  // (max-min)/max even as the colour gets more colourful.
  assert.ok(chromaOf(joy) > chromaOf(base), 'joy saturates');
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

test('designed palettes: every topic audits clean, hero leads, bg quiet', () => {
  for (const topic of PALETTE_TOPICS) {
    const p = designedPalette(topic);
    const audit = auditPalette(p);
    assert.deepEqual(audit.issues, [], `${topic} hierarchy clean`);
    assert.equal(p.topic, topic);
    // Superset of SettingPalette: all six legacy roles present as hex.
    for (const role of ['sky', 'far', 'mid', 'ground', 'accent', 'wall'] as const) {
      assert.match(p[role], HEX, `${topic}.${role}`);
    }
    // Hero is the most colourful role and reads against sky + ground.
    for (const role of ['sky', 'far', 'mid', 'ground', 'wall', 'support'] as const) {
      assert.ok(chromaOf(p.hero) >= chromaOf(p[role]) - 0.04,
        `${topic}: hero chroma leads over ${role}`);
    }
    assert.ok(contrastRatio(p.hero, p.sky) >= 2.4, `${topic}: hero vs sky`);
    assert.ok(contrastRatio(p.hero, p.ground) >= 1.5, `${topic}: hero vs ground`);
    // Value ladder: light scenes descend sky>far>mid>ground, dark ascend.
    if (p.tone === 'light') {
      assert.ok(luminance(p.sky) > luminance(p.far) && luminance(p.far) > luminance(p.mid)
        && luminance(p.mid) > luminance(p.ground), `${topic}: light value ladder`);
    } else {
      assert.ok(luminance(p.mid) > luminance(p.far) && luminance(p.far) > luminance(p.sky),
        `${topic}: dark value ladder`);
      assert.ok(luminance(p.hero) > luminance(p.mid), `${topic}: hero brightest in dark scene`);
    }
    // Derived steps agree with their base.
    assert.ok(luminance(p.heroDark) < luminance(p.hero) && luminance(p.heroLight) > luminance(p.hero));
    assert.ok(luminance(p.waterDeep) < luminance(p.water));
    // Emotion grades keep the ladder broadly intact (sorrow may mute
    // accent-vs-ground, but background never becomes a saturated block).
    for (const e of EMOTIONS) {
      const graded = designedPalette(topic, e);
      const issues = auditPalette(graded).issues;
      assert.ok(!issues.some((i) => i.startsWith('background-too-saturated')),
        `${topic}/${e}: no saturated background (${issues})`);
      assert.ok(!issues.some((i) => i.includes('grey')),
        `${topic}/${e}: no grey-dominant ground/floor (${issues})`);
      assert.equal(graded.emotion, e);
    }
  }
});

test('semantic colour: sea is water, interior floor is warm, script picks topic', () => {
  const sea = designedPalette('sea-coast');
  assert.ok(channels(sea.water).b > channels(sea.water).g, 'sea water is blue-family');
  assert.ok(hueOf(sea.mid) > 165 && hueOf(sea.mid) < 230, 'sea mid is teal-blue, not field green');
  const home = designedPalette('interior-home');
  assert.ok(channels(home.floor).r > channels(home.floor).b, 'interior floor warm');
  assert.ok(saturationOf(home.floor) > 0.25, 'interior floor is material, not grey');

  assert.equal(topicForScript('The fisherman watched the tide over the sea'), 'sea-coast');
  assert.equal(topicForScript('সমুদ্রের ঢেউ নৌকাকে ভাসিয়ে নিল'), 'sea-coast');
  assert.equal(topicForScript('समुद्र की लहरें नाव को ले गईं'), 'sea-coast');
  assert.equal(topicForScript('The bank loan ate her salary and budget'), 'money-editorial');
  assert.equal(topicForScript('Centuries ago the king built this monument'), 'history-heritage');
  assert.equal(topicForScript('A rocket carried the satellite into orbit'), 'cosmic-science');
  assert.equal(paletteForScript('village farmer harvests the paddy field').topic, 'field-village');

  // Repair path: a green-field palette used at a riverbank becomes water;
  // a grey-road palette used indoors becomes a warm floor.
  const greenField = { sky: '#bfe3f2', far: '#8fc7a8', mid: '#4e9a6b', ground: '#7a9a52', accent: '#e4572e', wall: '#f6ecd8' };
  const river = designedPaletteForSetting('riverbank', greenField);
  assert.ok(channels(river.water).b >= channels(river.water).g, 'riverbank water corrected to blue');
  assert.ok(!auditPalette(river).issues.some((i) => i.startsWith('sea-')), 'no sea-reads-green after repair');
  const greyRoad = { sky: '#eef1f6', far: '#b9c4d6', mid: '#5b6b82', ground: '#555552', accent: '#e8a13a', wall: '#f7f8fa' };
  const interior = designedPaletteForSetting('home-interior', greyRoad);
  assert.ok(saturationOf(interior.ground) > 0.18 && channels(interior.ground).r > channels(interior.ground).b,
    'interior ground warmed from road grey');
  assert.deepEqual(auditPalette(interior, { setting: 'home-interior' }).issues, []);
  // No base: the setting's own designed palette.
  assert.equal(designedPaletteForSetting('hospital-room').topic, 'clinical-care');
  assert.equal(designedPaletteForSetting('night-street').tone, 'dark');
});

test('enforceValueHierarchy repairs saturated blocks; audit names the failures', () => {
  const bad = { sky: '#1e90ff', far: '#00c853', mid: '#ffea00', ground: '#808080', accent: '#9e9e9e', wall: '#ff4081' };
  const before = auditPalette(bad);
  assert.equal(before.ok, false);
  assert.ok(before.issues.some((i) => i.startsWith('background-too-saturated')), before.issues.join(','));
  assert.ok(before.issues.includes('ground-grey-dominant'), before.issues.join(','));

  const fixed = enforceValueHierarchy(bad);
  assert.ok(chromaOf(fixed.sky) < chromaOf(bad.sky) * 0.6, 'sky block quieted');
  assert.ok(luminance(fixed.sky) > luminance(fixed.far) && luminance(fixed.far) > luminance(fixed.mid)
    && luminance(fixed.mid) > luminance(fixed.ground), 'value ladder restored');
  assert.ok(saturationOf(fixed.ground) > saturationOf(bad.ground), 'grey ground re-coloured warm');
  assert.deepEqual(bad.sky, '#1e90ff', 'input not mutated');
  assert.deepEqual(enforceValueHierarchy(bad, { strength: 0 }), bad, 'strength 0 is identity');

  // Already-designed palettes pass through near-identical (clamp, not repaint).
  const designed = designedPalette('field-village');
  const again = enforceValueHierarchy(designed);
  for (const role of ['sky', 'far', 'mid', 'ground', 'accent', 'wall'] as const) {
    assert.equal(again[role], designed[role], `${role} unchanged when already in hierarchy`);
  }
  // Neutral grading through the live path still repairs hierarchy.
  const graded = gradeSettingPalette(STYLES['folk-earthy'].palette, 'neutral', { strength: 0.45 });
  assert.ok(chromaOf(graded.far) <= chromaOf(STYLES['folk-earthy'].palette.far), 'far quieted by grading');
  assert.ok(contrastRatio(graded.accent, graded.sky) >= 2.4, 'accent leads after grading');
  // Opting out grades colours exactly as given.
  assert.deepEqual(
    gradeSettingPalette(STYLES['folk-earthy'].palette, 'neutral', { valueHierarchy: false }),
    STYLES['folk-earthy'].palette);
});

test('harmony rules place hues by scheme and assign value by role', () => {
  const comp = harmonyColors('#2f7285', 'complementary');
  const hueGap = Math.abs(((hueOf(comp.accent) - hueOf(comp.base) + 540) % 360) - 180);
  assert.ok(Math.abs(hueGap - 180) < 12, `complementary accent opposite base (${hueGap})`);
  assert.ok(chromaOf(comp.accent) > chromaOf(comp.support), 'accent more colourful than support');
  assert.ok(luminance(comp.paper) > 0.85 && luminance(comp.ink) < 0.2, 'paper/ink at the poles');
  const mono = harmonyColors('#8a6238', 'monochromatic');
  assert.ok(Math.abs(hueOf(mono.accent) - hueOf(mono.base)) < 12, 'monochromatic stays in family');
  const tri = harmonyColors('#b8432f', 'triadic');
  for (const c of Object.values(tri)) assert.match(c, HEX);
  assert.ok(contrastRatio(comp.accent, comp.paper) > 2.4, 'harmony accent reads on paper');
});

test('texture only where the eye goes: focal grain/hatch/stipple, no sparkle', () => {
  const d = new D(true);
  const centroid = (paths: { nodes: { x: number; y: number }[] }[]) => {
    const ns = paths.flatMap((p) => p.nodes);
    return {
      x: (ns.reduce((a, n) => a + n.x, 0) / ns.length - d.OX) / d.W,
      y: (ns.reduce((a, n) => a + n.y, 0) / ns.length - d.OY) / d.H,
    };
  };
  const focal = focalGrain(d, 'Paper', '#3a2413', [0.25, 0.3], { altColor: '#ffffff', density: 120, seed: 4 });
  const c = centroid(focal);
  assert.ok(Math.hypot(c.x - 0.25, c.y - 0.3) < 0.16, `grain gathers at focus (${c.x},${c.y})`);
  // Muted inks: the white alt ink never survives as sparkle white.
  for (const p of focal) assert.notEqual(p.fill, '#ffffff', 'no sparkle-white grain');
  const inks = [...new Set(focal.map((p) => p.fill))];
  assert.equal(inks.length, 2);
  assert.ok(contrastRatio(inks[0], inks[1]) < 2.2, 'grain inks low-contrast against each other');

  const full: Pt[] = [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]];
  const evenHatch = hatchInPolygon(d, 'Wall', full, '#5f4626', { seed: 2 });
  const focalHatch = hatchInPolygon(d, 'Wall', full, '#5f4626', { seed: 2, focus: [0.3, 0.35], focusRadius: 0.22 });
  assert.ok(focalHatch.length < evenHatch.length, 'focal hatch covers less of the shape');
  for (const p of focalHatch) for (const n of p.nodes) {
    const fx = (n.x - d.OX) / d.W, fy = (n.y - d.OY) / d.H;
    assert.ok(Math.hypot((fx - 0.3) * d.W / d.S, (fy - 0.35) * d.H / d.S) < 0.26,
      'hatch node inside focal disc');
  }
  const focalStipple = stippleInPolygon(d, 'Ground', full, '#6e4a26',
    { density: 90, seed: 3, focus: [0.7, 0.7], focusRadius: 0.25 });
  const sc = centroid(focalStipple);
  assert.ok(Math.hypot(sc.x - 0.7, sc.y - 0.7) < 0.22, `stipple gathers at focus (${sc.x},${sc.y})`);

  // Sparkle noise is strippable; meaningful paths untouched.
  const paths = [
    d.poly('Hero', SQUARE, '#c96f2e'),
    d.sparkle('Layer detail sparkle 1', 0.2, 0.2, 0.03, '#ffd968'),
    d.sparkle('Metaphor sparkle', 0.8, 0.16, 0.035, '#c96f2e'),
    d.sparkle('Hero glint sparkle', 0.5, 0.4, 0.02, '#ffd968'),
  ];
  assert.ok(isSparkleNoise(paths[1]) && !isSparkleNoise(paths[0]));
  assert.deepEqual(withoutSparkleNoise(paths).map((p) => p.name), ['Hero']);
  assert.deepEqual(withoutSparkleNoise(paths, { keep: /glint/ }).map((p) => p.name),
    ['Hero', 'Hero glint sparkle']);
});

test('gradePaths quiets large background blocks, keeps small hero colour', () => {
  const d = new D(true);
  const backdrop: Pt[] = [[0, 0], [1, 0], [1, 0.62], [0, 0.62]];
  const heroSq: Pt[] = [[0.42, 0.4], [0.58, 0.4], [0.58, 0.72], [0.42, 0.72]];
  const paths = [d.poly('Sky block', backdrop, '#1e90ff'), d.poly('Hero', heroSq, '#e4572e')];
  const graded = gradePaths(paths, 'neutral');
  assert.ok(chromaOf(graded[0].fill) < chromaOf('#1e90ff') * 0.55, 'large saturated block muted');
  assert.ok(luminance(graded[0].fill) > 0.6, 'light block pushed quiet-light');
  assert.equal(graded[1].fill, '#e4572e', 'small hero fill keeps its colour');
  const raw = gradePaths(paths, 'neutral', { valueHierarchy: false });
  assert.equal(raw[0].fill, '#1e90ff', 'opt-out leaves blocks as drawn');
});
