import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteKineticKeyframe, fallbackLetters, moveKineticKeyframe, sampleLetter,
  seedKineticKeyframes, upsertKineticKeyframe, type KineticTextData,
} from './kineticType';

const letters = fallbackLetters('HI');
const data: KineticTextData = { letters, keyframes: seedKineticKeyframes(letters, '#ffffff', 4), fill: '#ffffff', fontName: 'test' };

test('kinetic layer morphs between keyframes at scene time', () => {
  const at0 = sampleLetter(letters[0].base, '#ffffff', data.keyframes[0], 0);
  const atMid = sampleLetter(letters[0].base, '#ffffff', data.keyframes[0], 2);
  assert.notDeepEqual(atMid.points, at0.points);
  assert.equal(atMid.fill, '#ff784b');
});

test('drag warp upserts a keyframe at the playhead, move and delete work', () => {
  const warped = letters[0].base.map(p => ({ ...p, x: p.x + 20 }));
  const next = upsertKineticKeyframe(data, 0, { time: 1, points: warped, fill: '#ffffff', easing: 'bounce' });
  assert.equal(next.keyframes[0].length, 4);
  const moved = moveKineticKeyframe(next, 0, 1, 1.5);
  assert.ok(moved.keyframes[0].some(k => k.time === 1.5));
  const deleted = deleteKineticKeyframe(moved, 0, 1.5);
  assert.equal(deleted.keyframes[0].length, 3);
});
