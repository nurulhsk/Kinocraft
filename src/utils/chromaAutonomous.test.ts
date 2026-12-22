import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFrame, statsFromPalette, decideAutonomousGrade, decideAutonomousSequence } from './chromaAutonomous';
import { applyGradePixels, normalizeGrade, NEUTRAL_GRADE } from './chromaCraft';

test('tone decides intent: fear is dark/cool, hope is bright/warm', () => {
  const fear = decideAutonomousGrade({ tone: 'fear' });
  const hope = decideAutonomousGrade({ tone: 'hope' });
  assert.equal(fear.look, 'Night');
  assert.equal(hope.look, 'Soft');
  assert.ok((fear.grade.exposure ?? 0) < (hope.grade.exposure ?? 0));
  assert.ok(fear.grade.warmth < hope.grade.warmth);
  assert.equal(fear.grade.mode, 'autonomous');
  assert.equal(fear.grade.enabled, true);
});

test('arc evolves the grade journey', () => {
  const hook = decideAutonomousGrade({ tone: 'neutral', arc: 'hook' });
  const resolution = decideAutonomousGrade({ tone: 'neutral', arc: 'resolution' });
  assert.ok((resolution.grade.exposure ?? 0) > (hook.grade.exposure ?? 0));
  assert.ok(resolution.grade.warmth > hook.grade.warmth);
});

test('dark scene gets bounded exposure correction, never destruction', () => {
  const dark = analyzeFrame(new Uint8ClampedArray([18, 22, 30, 255, 24, 28, 36, 255]));
  const d = decideAutonomousGrade({ tone: 'neutral', stats: dark });
  assert.ok((d.grade.exposure ?? 0) > 0.2, 'lifts a dark scene');
  assert.ok((d.grade.exposure ?? 0) <= 0.65, 'bounded');
  const bright = analyzeFrame(new Uint8ClampedArray([245, 240, 235, 255, 250, 248, 240, 255]));
  const b = decideAutonomousGrade({ tone: 'neutral', stats: bright });
  assert.ok((b.grade.exposure ?? 0) < 0, 'pulls back a blown scene');
  assert.ok((b.grade.exposure ?? 0) >= -0.65);
});

test('white balance corrects a colour cast within bounds', () => {
  const orangeCast = analyzeFrame(new Uint8ClampedArray([200, 140, 80, 255, 190, 135, 75, 255]));
  const d = decideAutonomousGrade({ tone: 'neutral', stats: orangeCast });
  assert.ok((d.grade.wbB ?? 1) > 1, 'adds blue against orange cast');
  assert.ok((d.grade.wbR ?? 1) < 1, 'pulls red down');
  for (const g of [d.grade.wbR, d.grade.wbG, d.grade.wbB]) {
    assert.ok((g ?? 1) >= 0.88 && (g ?? 1) <= 1.14);
  }
});

test('continuity smoothing: grade evolves, never jumps filter to filter', () => {
  const [first, second] = decideAutonomousSequence([
    { tone: 'fear', arc: 'conflict' },
    { tone: 'hope', arc: 'resolution' },
  ]);
  const rawHope = decideAutonomousGrade({ tone: 'hope', arc: 'resolution' });
  // Blended second grade sits between the fear grade and raw hope.
  assert.ok((second.grade.exposure ?? 0) > (first.grade.exposure ?? 0));
  assert.ok((second.grade.exposure ?? 0) < (rawHope.grade.exposure ?? 0));
  assert.ok(second.reasons.some(r => r.includes('continuity')));
  // Topic shift establishes the new look faster.
  const [, shifted] = decideAutonomousSequence([
    { tone: 'fear' },
    { tone: 'hope', topicShift: true },
  ]);
  assert.ok((shifted.grade.exposure ?? 0) > (second.grade.exposure ?? 0));
});

test('extreme stats stay inside safety bounds', () => {
  for (const stats of [
    analyzeFrame(new Uint8ClampedArray([0, 0, 0, 255])),
    analyzeFrame(new Uint8ClampedArray([255, 255, 255, 255])),
    analyzeFrame(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255])),
  ]) {
    const d = decideAutonomousGrade({ tone: 'wonder', stats });
    assert.ok(d.grade.contrast >= 82 && d.grade.contrast <= 132);
    assert.ok(d.grade.saturation >= 52 && d.grade.saturation <= 150);
    assert.ok(Math.abs(d.grade.warmth) <= 55);
  }
});

test('palette stats measure the scene deterministically', () => {
  const a = statsFromPalette('#101820', ['#F4B860', '#68C5BD']);
  assert.deepEqual(a, statsFromPalette('#101820', ['#F4B860', '#68C5BD']));
  assert.ok(a.meanLuma < 0.4);
  assert.ok(a.sampleCount > 0);
});

test('pixel transform: filmic, bounded, alpha and captions protected', () => {
  const grade = decideAutonomousGrade({ tone: 'anger' }).grade;
  const pixels = new Uint8ClampedArray([
    120, 90, 70, 255,   // skin-ish midtone
    40, 120, 50, 200,   // green
    255, 255, 255, 255, // caption white
    0, 0, 0, 255,       // caption pill black
  ]);
  const before = [...pixels];
  applyGradePixels(pixels, grade);
  assert.equal(pixels[7], 200, 'alpha untouched');
  assert.ok(pixels[8] > 235, 'caption white stays readable');
  assert.ok(pixels[12] < 25, 'caption black stays readable');
  assert.notDeepEqual([...pixels.slice(0, 3)], before.slice(0, 3), 'picture is graded');
  for (const v of pixels) assert.ok(v >= 0 && v <= 255);
});

test('disabled/manual grade shape is unchanged for old projects', () => {
  assert.deepEqual(normalizeGrade(), NEUTRAL_GRADE);
  const pixels = new Uint8ClampedArray([100, 120, 140, 255]);
  applyGradePixels(pixels, NEUTRAL_GRADE);
  assert.deepEqual([...pixels], [100, 120, 140, 255]);
});
