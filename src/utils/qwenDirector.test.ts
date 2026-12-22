import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQwenPrompt, parseQwenDirection, qwenCameraMotion, qwenVisualHint,
} from './qwenDirector';

const ROW = {
  meaning: 'The descent begins', emotion: 'wonder', intention: 'statement',
  subject: 'submersible', setting: 'open sea surface', style: 'deep blue flat vector',
  camera: 'slide-down',
};

test('prompt reads whole script once, numbered, JSON only', () => {
  const { system, user } = buildQwenPrompt(['First line.', 'Second line.']);
  assert.match(system, /WHOLE script/);
  assert.match(system, /ONLY a JSON array/);
  assert.match(system, /most scenes are "locked"/);
  assert.match(user, /1\. First line\./);
  assert.match(user, /2\. Second line\./);
});

test('valid direction parses; unknown camera locks instead of failing', () => {
  const out = parseQwenDirection(JSON.stringify([ROW, { ...ROW, camera: 'spin wildly' }]), 2);
  assert.equal(out?.length, 2);
  assert.equal(out?.[0].camera, 'slide-down');
  assert.equal(out?.[1].camera, 'locked');
  assert.equal(qwenVisualHint(out![0]), 'submersible in open sea surface, deep blue flat vector');
});

test('invalid JSON, wrong count, missing fields all fall back (null)', () => {
  assert.equal(parseQwenDirection('not json at all', 1), null);
  assert.equal(parseQwenDirection(JSON.stringify([ROW]), 2), null);
  assert.equal(parseQwenDirection(JSON.stringify([{ ...ROW, subject: '' }]), 1), null);
  assert.equal(parseQwenDirection(JSON.stringify([{ meaning: 'x' }]), 1), null);
  assert.equal(parseQwenDirection(null, 1), null);
  assert.equal(parseQwenDirection('[]', 0), null);
});

test('markdown-wrapped JSON and {scenes:[...]} still parse', () => {
  assert.equal(parseQwenDirection('```json\n' + JSON.stringify([ROW]) + '\n```', 1)?.length, 1);
  assert.equal(parseQwenDirection({ scenes: [ROW] }, 1)?.length, 1);
});

test('camera mapping: locked is no camera, moves overscan', () => {
  assert.equal(qwenCameraMotion('locked'), undefined);
  for (const cam of ['zoom-in', 'zoom-out', 'slide-down', 'slide-up', 'slide-side'] as const) {
    const m = qwenCameraMotion(cam)!;
    assert.ok(m.enabled && m.from.zoom >= 1 && m.to.zoom >= 1, cam);
  }
});
