import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalDirectorPrompt, parseLocalDirection, localCameraMotion, localVisualHint,
} from './localDirector';

const ROW = {
  meaning: 'The descent begins', emotion: 'wonder', intention: 'statement',
  subject: 'submersible', setting: 'open sea surface', style: 'deep blue flat vector',
  camera: 'slide-down',
};

test('prompt reads whole script once, numbered, JSON only', () => {
  const { system, user } = buildLocalDirectorPrompt(['First line.', 'Second line.']);
  assert.match(system, /WHOLE script/);
  assert.match(system, /ONLY a JSON array/);
  assert.match(system, /most scenes are "locked"/);
  assert.match(user, /1\. First line\./);
  assert.match(user, /2\. Second line\./);
});

test('valid direction parses; unknown camera locks instead of failing', () => {
  const out = parseLocalDirection(JSON.stringify([ROW, { ...ROW, camera: 'spin wildly' }]), 2);
  assert.equal(out?.length, 2);
  assert.equal(out?.[0].camera, 'slide-down');
  assert.equal(out?.[1].camera, 'locked');
  assert.equal(localVisualHint(out![0]), 'submersible in open sea surface, deep blue flat vector');
});

test('invalid JSON, wrong count, missing fields all fall back (null)', () => {
  assert.equal(parseLocalDirection('not json at all', 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([ROW]), 2), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, subject: '' }]), 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ meaning: 'x' }]), 1), null);
  assert.equal(parseLocalDirection(null, 1), null);
  assert.equal(parseLocalDirection('[]', 0), null);
});

test('markdown-wrapped JSON and {scenes:[...]} still parse', () => {
  assert.equal(parseLocalDirection('```json\n' + JSON.stringify([ROW]) + '\n```', 1)?.length, 1);
  assert.equal(parseLocalDirection({ scenes: [ROW] }, 1)?.length, 1);
});

test('camera mapping: locked is no camera, moves overscan', () => {
  assert.equal(localCameraMotion('locked'), undefined);
  for (const cam of ['zoom-in', 'zoom-out', 'slide-down', 'slide-up', 'slide-side'] as const) {
    const m = localCameraMotion(cam)!;
    assert.ok(m.enabled && m.from.zoom >= 1 && m.to.zoom >= 1, cam);
  }
});
