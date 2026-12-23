import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGradeTransitionEffects } from './pulseGradeTransitionEffects';
import type { Scene } from '../types/studio';

const mk = (caption: string, i: number): Scene => ({
  id: `s${i}`, title: caption, duration: 3, backgroundType: 'solid',
  backgroundColor: '#224466', transition: 'cut', caption, elements: [],
});

test('default is neutral grade, clean cut, no effects — naming a place earns nothing', () => {
  const caps = [
    'The village market opens beside the fields.',
    'Then she walks home through the village lane.',
    'Now look at the sea and the boats near the shore.',
    'More people gather while the town wakes up.',
  ];
  const scenes = caps.map(mk);
  applyGradeTransitionEffects(scenes, caps, null, []);
  for (const s of scenes) {
    assert.equal(s.colorGrade?.exposure, 0, `neutral exposure: ${s.caption}`);
    assert.equal(s.colorGrade?.saturation, 100);
    assert.equal(s.colorGrade?.warmth, 0);
    assert.equal(s.colorGrade?.hue, 0);
    assert.ok(!s.elements.some(e => e.label.startsWith('Effects /')), `no effects: ${s.caption}`);
  }
  // Everyday words (then/now/look/more/while) earn no transition.
  assert.deepEqual(scenes.slice(1).map(s => s.transition), ['cut', 'cut', 'cut']);
  // Captions untouched.
  assert.deepEqual(scenes.map(s => s.caption), caps);
});

test('earned shifts are subtle, matched, and continuity-smoothed', () => {
  const caps = [
    'Drop Mount Everest into the deepest ocean on Earth.',
    'At 30 metres the red light disappears.',
    'Keep going deeper into darkness at 1000 metres.',
    'The Titanic rests in the dark abyss.',
    'But sunlight and hope return at the bright surface.',
    'Finally we see the golden morning light over the village home.',
  ];
  const scenes = caps.map(mk);
  applyGradeTransitionEffects(scenes, caps, null, []);
  for (const s of scenes) {
    const g = s.colorGrade!;
    assert.ok(g.exposure >= -0.1 && g.exposure <= 0.12, `subtle exposure ${g.exposure}`);
    assert.ok(g.saturation >= 88 && g.saturation <= 112, `subtle saturation ${g.saturation}`);
    assert.ok(Math.abs(g.warmth) <= 16, `subtle warmth ${g.warmth}`);
    assert.ok(Math.abs(g.hue) <= 4, `subtle hue ${g.hue}`);
    assert.ok(g.contrast >= 98 && g.contrast <= 108, `subtle contrast ${g.contrast}`);
  }
  // Direction still matches meaning: abyss cooler/darker than golden finale.
  assert.ok(scenes[3].colorGrade!.exposure < scenes[5].colorGrade!.exposure);
  assert.ok(scenes[3].colorGrade!.warmth < scenes[5].colorGrade!.warmth);
  assert.ok(scenes[3].colorGrade!.saturation < scenes[5].colorGrade!.saturation);
  // No grade jump between adjacent scenes.
  for (let i = 1; i < scenes.length; i++) {
    const a = scenes[i - 1].colorGrade!; const b = scenes[i].colorGrade!;
    assert.ok(Math.abs(b.exposure - a.exposure) <= 0.081, `exposure step ${i}`);
    assert.ok(Math.abs(b.saturation - a.saturation) <= 10, `saturation step ${i}`);
    assert.ok(Math.abs(b.warmth - a.warmth) <= 12, `warmth step ${i}`);
    assert.ok(Math.abs(b.hue - a.hue) <= 3, `hue step ${i}`);
  }
  // Transitions sparse and earned, never a special on every join.
  const tr = scenes.slice(1).map(s => s.transition);
  assert.ok(tr.filter(t => t !== 'cut').length <= 2, `sparse transitions: ${tr.join(',')}`);
  // Effects only on strong cues, soft, never consecutive.
  const fx = scenes.map(s => s.elements.some(e => e.label.startsWith('Effects /')));
  assert.ok(fx.filter(Boolean).length <= 2, `effects sparse: ${fx.join(',')}`);
  for (let i = 1; i < fx.length; i++) assert.ok(!(fx[i] && fx[i - 1]), 'no consecutive effects');
  const fxEl = scenes.flatMap(s => s.elements).find(e => e.label.startsWith('Effects /'));
  if (fxEl) {
    assert.ok(fxEl.opacity <= 0.55, 'effects soft');
    assert.ok(fxEl.imageUrl?.startsWith('data:image/svg+xml'));
  }
});

test('adjacent similar scenes: strict delta limits, no random jump', () => {
  const caps = [
    'The village fields are quiet in the morning.',
    'Golden sunlight falls on the village fields.',
    'The village fields rest under the evening sky.',
    'Families return home through the village lanes.',
  ];
  const scenes = caps.map(mk);
  applyGradeTransitionEffects(scenes, caps, null, []);
  for (let i = 1; i < scenes.length; i++) {
    const a = scenes[i - 1].colorGrade!; const b = scenes[i].colorGrade!;
    assert.ok(Math.abs(b.exposure - a.exposure) <= 0.046, `exposure step ${i}: ${a.exposure}->${b.exposure}`);
    assert.ok(Math.abs(b.saturation - a.saturation) <= 6, `saturation step ${i}`);
    assert.ok(Math.abs(b.warmth - a.warmth) <= 7, `warmth step ${i}: ${a.warmth}->${b.warmth}`);
    assert.ok(Math.abs(b.hue - a.hue) <= 2, `hue step ${i}`);
  }
});

test('strong meanings still earn their transition, weak ones do not pile up', () => {
  const caps = [
    'The harbour town wakes beside the sea.',
    'Below the surface, the water turned darker and colder with every metre.',
    'The village wells held less water than the river carried last year.',
    'Suddenly, a warning bell rang across the harbour.',
    'Years later, the village fields were green again.',
  ];
  const scenes = caps.map(mk);
  applyGradeTransitionEffects(scenes, caps, null, []);
  assert.equal(scenes[1].transition, 'slide-up', 'explicit descent');
  assert.equal(scenes[2].transition, 'cut', 'comparison restrained after descent — no pile-up');
  assert.equal(scenes[3].transition, 'cut', 'shock cut');
  assert.equal(scenes[4].transition, 'dip-black', 'chapter turn to a new world');
});

test('manual grade and transition untouched; rerun removes unearned generated effects', () => {
  const caps = [
    'The village market opens beside the fields.',
    'Keep going deeper into darkness at 1000 metres.',
    'The town square fills with people.',
  ];
  const scenes = caps.map(mk);
  scenes[1].colorGrade = { enabled: true, exposure: 0.1, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0, mode: 'manual' };
  scenes[1].transition = 'wipe'; scenes[1].transitionSource = 'manual';
  // Stale generated effect on a scene that earns none.
  scenes[0].elements.push({
    id: 's0-effects', type: 'image', label: 'Effects / vignette-glow',
    x: 0, y: 0, width: 100, height: 100, color: '#fff', fontSize: 30,
    opacity: 1, animation: 'fade', easing: 'ease-out', animDuration: 0.8, delay: 0, zIndex: 9,
  } as Scene['elements'][number]);
  applyGradeTransitionEffects(scenes, caps, null, []);
  assert.equal(scenes[1].colorGrade.exposure, 0.1);
  assert.equal(scenes[1].transition, 'wipe');
  assert.ok(!scenes[0].elements.some(e => e.label.startsWith('Effects /')), 'stale effect removed');
  assert.deepEqual(scenes.map(s => s.caption), caps);
});
