import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustToValue, checkValueHierarchy, composeScene, compositionLayers,
  drawForegroundFrame, drawLeadingLines, framingForSetting, hierarchyValues,
  leadingLinesFor, negativeSpaceFor, placeHero, placeSecondary,
  scaleContrastOf, thirdsPoints, thumbnailReadability, valueOf,
  valueSeparation, auditComposition, detailDensityCap, focalContrast,
  hierarchyBudgetFor, isElementAllowedInSetting, measureNegativeSpace,
  quietBackgroundFill, scaleRelationships, sceneTypeForSetting,
  suppressClutter, MAX_SUPPORTING,
  type CompositionElement, type CompositionInput,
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

// ------------------------------------------------ composition clarity

const heroEl: CompositionElement = {
  kind: 'coin-stack', role: 'hero', cx: 0.36, baseY: 0.9, h: 0.58, w: 0.3,
  fill: '#2e1c0e', relevance: 1,
};

test('hierarchy budget: 1 hero, max 2 supporting, sparkles earned only', () => {
  for (const sceneType of ['portrait', 'object', 'interior', 'place', 'landscape', 'crowd', 'abstract'] as const) {
    const b = hierarchyBudgetFor({ sceneType });
    assert.equal(b.hero, 1);
    assert.ok(b.maxSupporting <= MAX_SUPPORTING, sceneType);
    assert.ok(b.minNegativeRatio >= 0.3, sceneType);
  }
  assert.equal(hierarchyBudgetFor({ setting: 'kitchen' }).maxSparkles, 0);
  assert.equal(hierarchyBudgetFor({ setting: 'field', emotion: 'joy' }).maxSparkles, 2);
  assert.equal(hierarchyBudgetFor({ setting: 'field', emotion: 'grief' }).maxSparkles, 0);
  assert.ok(hierarchyBudgetFor({ emotion: 'lonely' }).minNegativeRatio >= 0.55);
  assert.equal(hierarchyBudgetFor({ shot: 'close-up' }).maxSupporting, 1);
  // Detail density is tightest where the hero fills the frame.
  assert.ok(detailDensityCap({ sceneType: 'portrait' }).maxBackgroundElements
    < detailDensityCap({ sceneType: 'landscape' }).maxBackgroundElements);
  assert.equal(sceneTypeForSetting('kitchen'), 'interior');
  assert.equal(sceneTypeForSetting('field'), 'landscape');
  assert.equal(sceneTypeForSetting('field', 'close-up'), 'portrait');
});

test('scale relationships cap details below hero and floor people', () => {
  const sc = scaleRelationships(0.58, { setting: 'kitchen' });
  assert.ok(sc.detailMaxH <= 0.58 * 0.55 + 1e-9);
  assert.ok(sc.supportingMaxH < 0.58 && sc.supportingIdealH < sc.supportingMaxH);
  assert.ok(sc.personMinH >= 0.26, `person floor ${sc.personMinH}`);
  assert.ok(sc.personIdealH > sc.personMinH && sc.personMaxH < 0.58);
  assert.ok(sc.backgroundMaxH < 0.58);
});

test('suppressClutter drops wrong-scene road/fence/tent, keeps them at home', () => {
  const els: CompositionElement[] = [heroEl,
    { kind: 'road', role: 'setting-prop', h: 0.2, relevance: 0.3 },
    { kind: 'fence', role: 'setting-prop', h: 0.18, relevance: 0.3 },
    { kind: 'tent', role: 'supporting', h: 0.3, relevance: 0.4 }];
  const kitchen = suppressClutter(els, { setting: 'kitchen' });
  assert.deepEqual(kitchen.kept.map((e) => e.kind), ['coin-stack']);
  assert.ok(kitchen.dropped.every((d) => d.reason === 'wrong-setting'));
  // A sentence that explicitly names the road keeps it (as a subject).
  const named = suppressClutter(
    [heroEl, { kind: 'road', role: 'supporting', h: 0.3, relevance: 1, explicit: true }],
    { setting: 'kitchen' });
  assert.equal(named.kept.length, 2);
  assert.ok(isElementAllowedInSetting({ kind: 'tent', role: 'supporting', h: 0.3 }, 'field'));
  assert.ok(!isElementAllowedInSetting({ kind: 'tent', role: 'supporting', h: 0.3 }, 'classroom'));
  assert.ok(isElementAllowedInSetting({ kind: 'cracked-pot', role: 'detail', h: 0.3 }, 'kitchen'));
});

test('suppressClutter: one hero, two supporting, most relevant win', () => {
  const els: CompositionElement[] = [heroEl,
    { kind: 'second-hero', role: 'hero', cx: 0.7, h: 0.5, relevance: 0.9 },
    { kind: 'cracked-pot', role: 'detail', cx: 0.68, h: 0.62, relevance: 0.95 },
    { kind: 'grocery-bag', role: 'detail', cx: 0.85, h: 0.4, relevance: 0.8 },
    { kind: 'receipt', role: 'detail', cx: 0.15, h: 0.34, relevance: 0.6 },
    { kind: 'receipt', role: 'detail', cx: 0.2, h: 0.3, relevance: 0.5 }];
  const { kept, dropped } = suppressClutter(els, { setting: 'kitchen' });
  assert.equal(kept.filter((e) => e.role === 'hero').length, 1);
  assert.equal(kept.filter((e) => e.role === 'detail').length, 2);
  assert.ok(dropped.some((d) => d.reason === 'extra-hero'));
  assert.ok(dropped.some((d) => d.reason === 'over-budget' && d.element.kind === 'receipt'));
  // The giant detail survives only by shrinking below the hero.
  const pot = kept.find((e) => e.kind === 'cracked-pot')!;
  assert.ok(pot.h <= 0.58 * 0.55 + 1e-9, `pot h ${pot.h}`);
  assert.ok(pot.adjusted?.some((a) => a.includes('giant detail')));
});

test('suppressClutter: random sparkles go, earned sparkles stay small and clear', () => {
  const random = suppressClutter([heroEl,
    { kind: 'sparkle-a', role: 'sparkle', cx: 0.8, baseY: 0.3, h: 0.05, relevance: 0.2 },
    { kind: 'sparkle-b', role: 'sparkle', cx: 0.15, baseY: 0.25, h: 0.04, relevance: 0.1 }],
  { setting: 'kitchen' });
  assert.equal(random.kept.length, 1);
  assert.ok(random.dropped.every((d) => d.reason === 'random-sparkle'));

  const earned = suppressClutter([heroEl,
    { kind: 'sun-sparkle', role: 'sparkle', cx: 0.85, baseY: 0.2, h: 0.12, relevance: 0.9 },
    { kind: 'hero-sparkle', role: 'sparkle', cx: 0.36, baseY: 0.5, h: 0.05, relevance: 0.9 }],
  { setting: 'field', emotion: 'joy' });
  const kept = earned.kept.filter((e) => e.role === 'sparkle');
  assert.equal(kept.length, 1);
  assert.ok(kept[0].h <= 0.06, 'sparkle shrunk to cap');
  assert.ok(earned.dropped.some((d) => d.element.kind === 'hero-sparkle'));
});

test('suppressClutter: tiny people grow or go, loud background is quieted', () => {
  const { kept, dropped } = suppressClutter([heroEl,
    { kind: 'witness', role: 'person', cx: 0.78, baseY: 0.95, h: 0.14, relevance: 0.8 },
    { kind: 'bystander', role: 'person', cx: 0.9, baseY: 0.95, h: 0.12, relevance: 0.2 },
    { kind: 'dark-fence', role: 'background', cx: 0.85, baseY: 0.8, h: 0.4, w: 0.3, fill: '#1a1208', relevance: 0.3 }],
  { setting: 'field', backgroundFill: '#f7e3bc' });
  const witness = kept.find((e) => e.kind === 'witness')!;
  assert.ok(witness.h >= 0.26, `witness grown to ${witness.h}`);
  assert.ok(dropped.some((d) => d.element.kind === 'bystander' && d.reason === 'too-small-to-read'));
  const fence = kept.find((e) => e.kind === 'dark-fence');
  if (fence) {
    assert.ok(valueSeparation(fence.fill!, '#f7e3bc') <= 0.21, 'background quieted');
    assert.ok(fence.adjusted?.some((a) => a.includes('quieted')));
  }
});

test('negative space is enforced by dropping least relevant clutter', () => {
  const crowd: CompositionElement[] = [heroEl,
    ...[0.08, 0.24, 0.55, 0.72, 0.9].map((cx, i): CompositionElement => ({
      kind: `bg-${i}`, role: 'background', cx, baseY: 0.95, h: 0.75, w: 0.52, relevance: 0.2,
    }))];
  assert.ok(measureNegativeSpace(crowd) < 0.3);
  const { kept, dropped, budget } = suppressClutter(crowd, { setting: 'field', emotion: 'lonely' });
  assert.ok(measureNegativeSpace(kept) >= budget.minNegativeRatio - 0.01,
    `kept negative ${measureNegativeSpace(kept)} vs floor ${budget.minNegativeRatio}`);
  assert.ok(dropped.some((d) => d.reason === 'negative-space'));
  assert.ok(kept.some((e) => e.role === 'hero'));
});

test('focal contrast: hero must out-separate every competitor', () => {
  const fc = focalContrast('#2e1c0e', '#f7e3bc', [
    { kind: 'fence', fill: '#241608' }, { kind: 'hill', fill: '#c9a86a' }]);
  assert.equal(fc.strongest?.kind, 'fence');
  assert.ok(fc.margin < 0.13, `margin ${fc.margin}`);
  const quiet = quietBackgroundFill('#241608', '#f7e3bc', 0.2);
  assert.ok(valueSeparation(quiet, '#f7e3bc') <= 0.21);
  assert.equal(quietBackgroundFill('#c9a86a', '#f7e3bc', 0.45), '#c9a86a');
});

test('auditComposition scores the cluttered round-1 frame as failing, clean frame passing', () => {
  const cluttered = auditComposition([heroEl,
    { kind: 'road', role: 'setting-prop', h: 0.2, relevance: 0.3 },
    { kind: 'cracked-pot', role: 'detail', cx: 0.68, h: 0.62, relevance: 0.9 },
    { kind: 'grocery-bag', role: 'detail', cx: 0.85, h: 0.5, relevance: 0.8 },
    { kind: 'receipt', role: 'detail', cx: 0.12, h: 0.4, relevance: 0.6 },
    { kind: 'witness', role: 'person', cx: 0.9, baseY: 0.95, h: 0.13, relevance: 0.7 },
    { kind: 'sparkle-a', role: 'sparkle', cx: 0.8, baseY: 0.25, h: 0.05, relevance: 0.1 }],
  { setting: 'kitchen', backgroundFill: '#f7e3bc' });
  assert.ok(!cluttered.pass && cluttered.score < 60, JSON.stringify(cluttered.violations));
  assert.ok(cluttered.violations.some((v) => v.includes('road')));
  assert.ok(cluttered.violations.some((v) => v.includes('too small to read')));
  assert.ok(cluttered.dropped.length >= 3);
  assert.equal(cluttered.fixes.length, cluttered.violations.length);

  const clean = auditComposition([heroEl,
    { kind: 'cracked-pot', role: 'detail', cx: 0.7, baseY: 0.92, h: 0.3, w: 0.18, fill: '#a9713f', relevance: 0.9 }],
  { setting: 'kitchen', backgroundFill: '#f7e3bc' });
  assert.ok(clean.pass && clean.score >= 85, JSON.stringify(clean));
  assert.ok(clean.focalMargin !== null && clean.focalMargin > 0.13);
});

test('thumbnail clarity part punishes clutter census', () => {
  const clean = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc', heroHeight: 0.58, heroWidth: 0.25,
    supportingCount: 1, detailCount: 1, sparkleCount: 0, negativeRatio: 0.55,
  });
  const cluttered = thumbnailReadability({
    heroFill: '#2e1c0e', backgroundFill: '#f7e3bc', heroHeight: 0.58, heroWidth: 0.25,
    supportingCount: 4, detailCount: 5, sparkleCount: 3, negativeRatio: 0.15,
  });
  assert.equal(clean.parts.clarity, 100);
  assert.ok(cluttered.parts.clarity < 40 && cluttered.score < clean.score);
  assert.ok(cluttered.issues.some((i) => i.includes('supporting elements compete')));
});

test('composeScene wires the budget: capped secondary, quiet interior, clarity report', () => {
  const plan = composeScene({ ...base, setting: 'field', secondaryCount: 5 });
  assert.equal(plan.secondary.length, MAX_SUPPORTING);
  assert.equal(plan.budget.hero, 1);
  assert.ok(plan.clarity.pass, JSON.stringify(plan.clarity.violations));
  assert.equal(plan.thumbnail.parts.clarity, 100);

  // Interior shadow line: one band, not band + duplicate shadow wedge.
  const interior = composeScene({ ...base, setting: 'home-interior' });
  assert.equal(interior.leadingLines.length, 1);
  // Close-up: no foreground framing competing with the face.
  assert.equal(composeScene({ ...base, setting: 'field', shot: 'close-up' }).framing, 'none');
  // Hero readability floor outside deliberate lonely wide shots.
  assert.ok(placeHero({ ...base, shot: 'wide', emotion: 'calm' }).h >= 0.36);
  // Caller-supplied elements are audited in the plan.
  const audited = composeScene({ ...base, setting: 'kitchen', elements: [heroEl,
    { kind: 'tent', role: 'supporting', h: 0.4, relevance: 0.4 }] });
  assert.ok(audited.clarity.violations.some((v) => v.includes('tent')));
});
