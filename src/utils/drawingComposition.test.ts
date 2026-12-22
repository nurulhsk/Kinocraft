import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustToValue, checkValueHierarchy, composeScene, compositionLayers,
  drawForegroundFrame, drawLeadingLines, framingForSetting, hierarchyValues,
  leadingLinesFor, negativeSpaceFor, placeHero, placeSecondary,
  scaleContrastOf, thirdsPoints, thumbnailReadability, valueOf,
  valueSeparation, type CompositionInput,
} from './drawingComposition';
import { D } from './sentenceDraw';
import { SETTING_PALETTE_PRESETS, type SettingPalette } from './sentenceSettings';
import { STYLES } from './sentenceStyle';

const pal: SettingPalette = { ...SETTING_PALETTE_PRESETS.warmEarthy };
const base: CompositionInput = { landscape: true, palette: pal };

test('thirds grid points sit on the 1/3 and 2/3 lines', () => {
  const pts = thirdsPoints();
  assert.equal(pts.length, 4);
  for (const { point } of pts) {
    assert.ok(Math.abs(point[0] - 1 / 3) < 1e-9 || Math.abs(point[0] - 2 / 3) < 1e-9);
    assert.ok(Math.abs(point[1] - 1 / 3) < 1e-9 || Math.abs(point[1] - 2 / 3) < 1e-9);
  }
});

test('hero placement follows gaze look-room on a thirds line', () => {
  const right = placeHero({ ...base, gaze: 'right' });
  assert.equal(right.anchor, 'left-third');
  assert.ok(Math.abs(right.cx - 1 / 3) < 0.01, `cx ${right.cx}`);
  const left = placeHero({ ...base, gaze: 'left' });
  assert.equal(left.anchor, 'right-third');
  assert.ok(Math.abs(left.cx - 2 / 3) < 0.01);
  // Variant rotates the side when there is no gaze to serve.
  assert.notEqual(placeHero({ ...base, variant: 0 }).anchor,
    placeHero({ ...base, variant: 1 }).anchor);
  // Centre is reserved for close-ups / joy.
  assert.equal(placeHero({ ...base, shot: 'close-up' }).anchor, 'centre');
  assert.equal(placeHero({ ...base, emotion: 'joy' }).anchor, 'centre');
  assert.notEqual(placeHero({ ...base, emotion: 'lonely' }).anchor, 'centre');
});

test('hero stays inside the frame in both aspects, focal point above base', () => {
  for (const landscape of [true, false]) {
    for (const shot of ['wide', 'medium', 'close-up'] as const) {
      const p = placeHero({ ...base, landscape, shot, gaze: 'right', heroAspect: 1.4 });
      assert.ok(p.cx - p.w / 2 >= 0.02, `${landscape} ${shot} left edge`);
      assert.ok(p.cx + p.w / 2 <= 0.98, `${landscape} ${shot} right edge`);
      assert.ok(p.baseY - p.h >= 0, 'head inside frame');
      assert.ok(p.focal[1] < p.baseY && p.focal[1] > p.baseY - p.h);
    }
  }
  // Portrait heroes shrink, matching sentenceGeneral's convention.
  assert.ok(placeHero({ ...base, landscape: false }).h < placeHero(base).h);
});

test('negative space grows for lonely/grief and shrinks the hero', () => {
  assert.ok(negativeSpaceFor('lonely').targetRatio > negativeSpaceFor('neutral').targetRatio);
  assert.ok(negativeSpaceFor('grief').targetRatio > negativeSpaceFor('joy').targetRatio);
  assert.ok(negativeSpaceFor('lonely').horizonY > negativeSpaceFor('tension').horizonY);
  const lonely = composeScene({ ...base, emotion: 'lonely', shot: 'wide' });
  const joy = composeScene({ ...base, emotion: 'joy', shot: 'wide' });
  assert.ok(lonely.hero.h < joy.hero.h * 0.7);
  assert.ok(lonely.negativeRatio > joy.negativeRatio);
  assert.equal(lonely.framing, 'none'); // emptiness is the frame
});

test('secondary sits opposite, further back, at clear scale contrast', () => {
  const hero = placeHero({ ...base, gaze: 'right' });
  const [sec, third] = placeSecondary(base, hero, 2);
  assert.ok(sec.cx > 0.5, 'opposite third');
  assert.ok(sec.baseY < hero.baseY, 'further back');
  assert.ok(third.h < sec.h, 'each secondary smaller');
  const { ratio, verdict } = scaleContrastOf(hero.h, [sec.h, third.h]);
  assert.ok(ratio >= 1.9 && verdict !== 'weak', `ratio ${ratio}`);
  // Silhouettes keep clear air between them.
  assert.ok(Math.abs(sec.cx - hero.cx) >= (hero.w + sec.w) / 2 + 0.05);
  assert.equal(scaleContrastOf(0.6, []).verdict, 'none');
  assert.equal(scaleContrastOf(0.6, [0.55]).verdict, 'weak');
  assert.equal(scaleContrastOf(0.6, [0.2]).verdict, 'dramatic');
});

test('leading lines converge on the hero and taper', () => {
  const hero = placeHero({ ...base, gaze: 'left' });
  const lines = leadingLinesFor(hero, 'river');
  assert.equal(lines.length, 2);
  const [band, diagonal] = lines;
  assert.ok(Math.abs(band.to[0] - hero.cx) < hero.w, 'band ends at hero base');
  assert.ok(band.widthNear > band.widthFar, 'band tapers toward hero');
  assert.ok(band.from[1] >= 1, 'band enters from the bottom edge');
  assert.ok(diagonal.from[0] < 0.1, 'diagonal crosses from opposite corner');
  assert.ok(Math.abs(diagonal.to[0] - hero.cx) < hero.w);
});

test('leading lines draw as flat palette shapes for every kind', () => {
  const d = new D(true);
  const hero = placeHero(base);
  for (const kind of ['path', 'river', 'road', 'rail', 'shadow'] as const) {
    const paths = drawLeadingLines(d, leadingLinesFor(hero, kind), pal);
    assert.ok(paths.length >= 2, kind);
    for (const p of paths) {
      assert.match(p.fill, /^#[0-9a-f]{6}$/i, `${kind} ${p.name}`);
      assert.equal(p.gradient, undefined, 'flat fill, no gradient');
      assert.ok(p.nodes.length >= 3);
    }
  }
});

test('foreground framing belongs to the place and never covers centre', () => {
  assert.equal(framingForSetting('field'), 'branch');
  assert.equal(framingForSetting('home-interior', 'neutral', 0), 'window');
  assert.equal(framingForSetting('home-interior', 'neutral', 1), 'doorway');
  assert.equal(framingForSetting('field', 'lonely'), 'none');

  const d = new D(true);
  for (const kind of ['branch', 'window', 'doorway'] as const) {
    const paths = drawForegroundFrame(d, kind, pal, 'left');
    assert.ok(paths.length >= 4, kind);
    for (const p of paths) {
      // Flat paint: filled shapes carry fill, twig lines carry stroke.
      assert.match(p.closed ? p.fill : p.stroke, /^#[0-9a-f]{6}$/i, `${kind} ${p.name}`);
      assert.equal(p.gradient, undefined);
      for (const n of p.nodes) {
        assert.ok(n.x >= 0 && n.x <= 1000 && n.y >= 0 && n.y <= 1000, `${p.name} node in canvas`);
      }
    }
    // No framing shape's centre lands in the middle of the frame
    // (window sill / doorway arch span the width but hug top/bottom).
    for (const p of paths) {
      const xs = p.nodes.map((n) => n.x / 1000), ys = p.nodes.map((n) => (n.y - 219) / 562);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      assert.ok(!(cx > 0.35 && cx < 0.65 && cy > 0.3 && cy < 0.7),
        `${kind} ${p.name} intrudes on centre (${cx.toFixed(2)},${cy.toFixed(2)})`);
    }
  }
  assert.deepEqual(drawForegroundFrame(d, 'none', pal), []);
  // Branch mirrors to the requested side.
  const right = drawForegroundFrame(d, 'branch', pal, 'right');
  assert.ok(Math.min(...right.flatMap((p) => p.nodes.map((n) => n.x))) > 500);
});

test('value hierarchy orders hero > secondary > background in every style', () => {
  for (const style of Object.values(STYLES)) {
    const v = hierarchyValues(style.palette);
    assert.ok(v.ordered, `${style.id}: hero ${v.separation.hero} secondary ${v.separation.secondary}`);
    assert.ok(v.separation.hero >= 0.35, `${style.id} hero separation`);
    assert.ok(v.separation.secondary >= 0.12, `${style.id} secondary separation`);
    assert.ok(v.values.foreground < v.values.background, `${style.id} framing is a silhouette`);
    for (const hex of [v.background, v.secondary, v.hero, v.foreground]) {
      assert.match(hex, /^#[0-9a-f]{6}$/i);
    }
  }
  for (const preset of Object.values(SETTING_PALETTE_PRESETS)) {
    assert.ok(hierarchyValues(preset).ordered);
  }
});

test('colour helpers: value, separation, adjust to target', () => {
  assert.ok(valueOf('#ffffff') > 0.99 && valueOf('#000000') < 0.01);
  assert.ok(valueSeparation('#000000', '#ffffff') > 0.99);
  assert.ok(Math.abs(valueOf(adjustToValue('#b8432f', 0.1)) - 0.1) < 0.02);
  assert.ok(Math.abs(valueOf(adjustToValue('#31435c', 0.7)) - 0.7) < 0.02);
});

test('checkValueHierarchy flags competing or merging fills', () => {
  assert.ok(checkValueHierarchy({ background: '#f7e3bc', secondary: '#a9713f', hero: '#3a2413' }).ordered);
  const competing = checkValueHierarchy({ background: '#f7e3bc', secondary: '#3a2413', hero: '#6e4a26' });
  assert.ok(!competing.ordered && competing.issues.some((i) => i.includes('competes')));
  const merging = checkValueHierarchy({ background: '#f7e3bc', hero: '#eed9ae' });
  assert.ok(!merging.ordered && merging.issues.some((i) => i.includes('too close')));
});

test('thumbnail readability scores contrast, size and separation', () => {
  const good = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc',
    heroHeight: 0.58, heroWidth: 0.25, heroCx: 1 / 3,
    secondaryFill: '#a9713f', secondaryHeight: 0.29,
  });
  assert.ok(good.pass && good.score >= 85 && good.grade === 'A', JSON.stringify(good));
  assert.deepEqual(good.issues, []);

  const washed = thumbnailReadability({
    heroFill: '#e8d5ae', backgroundFill: '#f7e3bc', heroHeight: 0.58, heroWidth: 0.25,
  });
  assert.ok(!washed.pass && washed.parts.contrast < 30);
  assert.ok(washed.issues.some((i) => i.includes('separate')));

  const tiny = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc', heroHeight: 0.15, heroWidth: 0.07,
  });
  assert.ok(tiny.parts.size <= 45 && tiny.issues.some((i) => i.includes('too small')));

  const competing = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc', heroHeight: 0.58, heroWidth: 0.25,
    secondaryFill: '#33200f', secondaryHeight: 0.52,
  });
  assert.ok(competing.parts.separation < 40);
  assert.ok(competing.issues.some((i) => i.includes('nearly hero-sized')));

  const edge = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc',
    heroHeight: 0.58, heroWidth: 0.3, heroCx: 0.1,
  });
  assert.ok(edge.issues.some((i) => i.includes('frame edge')));
});

test('composeScene plans a coherent, thumbnail-readable frame', () => {
  const plan = composeScene({ ...base, setting: 'field', gaze: 'right', emotion: 'hope' });
  assert.equal(plan.hero.anchor, 'left-third');
  assert.equal(plan.framing, 'branch');
  assert.equal(plan.framingSide, 'right'); // opposite the hero
  assert.equal(plan.leadingLines[0].kind, 'path');
  assert.ok(plan.scaleContrast >= 1.9);
  assert.ok(plan.values.ordered);
  assert.ok(plan.thumbnail.pass, JSON.stringify(plan.thumbnail));
  assert.ok(plan.horizonY > 0.5 && plan.horizonY < 0.85);
  assert.match(plan.signature, /left-third\|medium\|hope\|path\|branch/);

  const interior = composeScene({ ...base, setting: 'home-interior', variant: 1 });
  assert.equal(interior.framing, 'doorway');
  assert.equal(interior.leadingLines[0].kind, 'shadow');

  const portrait = composeScene({ ...base, landscape: false, setting: 'riverbank' });
  assert.equal(portrait.leadingLines[0].kind, 'river');
  assert.ok(portrait.thumbnail.pass, JSON.stringify(portrait.thumbnail));
});

test('compositionLayers emits sentenceDraw layers, framing frontmost', () => {
  const d = new D(true);
  const plan = composeScene({ ...base, setting: 'garden', gaze: 'left' });
  const layers = compositionLayers(d, plan, pal);
  assert.equal(layers.length, 2);
  assert.equal(layers[0].name, 'Composition leading lines');
  assert.match(layers[1].name, /Foreground frame branch/);
  assert.ok(layers[1].delay > layers[0].delay);
  for (const layer of layers) assert.ok(layer.paths.length >= 3);
});
