import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyGradeTransitionEffects } from './pulseGradeTransitionEffects';
import type { Scene } from '../types/studio';

const mk = (caption: string, i: number): Scene => ({
  id: `s${i}`, title: caption, duration: 3, backgroundType: 'solid',
  backgroundColor: '#224466', transition: 'cut', caption, elements: [],
});
const caps = [
  'Drop Mount Everest into the deepest ocean on Earth.',
  'At 30 metres the red light disappears.',
  'Keep going down, deeper into darkness at 1000 metres.',
  'The Titanic rests in the dark abyss.',
  'But sunlight and hope return at the bright surface.',
  'Finally we see the golden morning light over the village home.',
];

test('visible grade journey, earned transitions, effects', () => {
  const scenes = caps.map(mk);
  applyGradeTransitionEffects(scenes, caps, null, []);
  // every scene graded + enabled
  for (const s of scenes) assert.equal(s.colorGrade?.enabled, true);
  // deep dark scene visibly darker/cooler than bright warm finale
  assert.ok(scenes[3].colorGrade!.exposure < scenes[5].colorGrade!.exposure - 0.15);
  for (const s of scenes) assert.ok(s.colorGrade!.exposure >= -0.28, 'never crush to black');
  assert.ok(scenes[3].colorGrade!.warmth < scenes[5].colorGrade!.warmth - 20);
  assert.ok(scenes[3].colorGrade!.saturation < scenes[5].colorGrade!.saturation - 20);
  // transitions: not all cut
  const tr = scenes.slice(1).map(s => s.transition);
  assert.ok(tr.filter(t => t !== 'cut').length >= 2 && tr.filter(t => t !== 'cut').length <= 4, `earned, not constant: ${tr.join(',')}`);
  // effects overlay present where earned, full-bleed svg (preview+export)
  const fx = scenes.filter(s => s.elements.some(e => e.label.startsWith('Effects /')));
  assert.ok(fx.length >= 4);
  assert.ok(fx[0].elements[0].imageUrl?.startsWith('data:image/svg+xml'));
});

test('manual grade and transition untouched', () => {
  const scenes = caps.map(mk);
  scenes[2].colorGrade = { enabled: true, exposure: 0.1, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0, mode: 'manual' };
  scenes[2].transition = 'wipe'; scenes[2].transitionSource = 'manual';
  applyGradeTransitionEffects(scenes, caps, null, []);
  assert.equal(scenes[2].colorGrade.exposure, 0.1);
  assert.equal(scenes[2].transition, 'wipe');
});
