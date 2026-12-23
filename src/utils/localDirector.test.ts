import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalDirectorPrompt, parseLocalDirection, localCameraMotion, localVisualHint, modelWeightsCached, modelLoadProgressLabel,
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

test('per-engine Qwen decisions parse tuned, invalid engine becomes null only', () => {
  const row = { ...ROW, engines: {
    vector: { draw: 'submersible sinking', avoid: 'chart', background: 'clean' },
    motion: { how: 'sink', speed: 'slow' },
    camera: { move: 'slide-down', reason: 'descent' },
    chroma: { palette: ['#062a4a', '#7dd3fc', 'red'], warmth: -99, saturation: 500 },
    caption: { emphasis: 'descent' }, type: null,
    evidence: { kind: 'figure', figure: '1000' },
    template: { layout: 'illustration' }, documentary: null,
    asset: { icon: 'waves' }, audio: { cue: 'sync-word', word: 'descent' },
  } };
  const out = parseLocalDirection(JSON.stringify([row]), 1)![0];
  assert.equal(out.engines?.vector?.draw, 'submersible sinking');
  assert.equal(out.engines?.vector?.background, 'clean');
  assert.equal(out.engines?.motion?.how, 'sink');
  assert.equal(out.engines?.chroma?.palette.length, 2);
  assert.equal(out.engines?.chroma?.warmth, -40);
  assert.equal(out.engines?.chroma?.saturation, 140);
  assert.equal(out.engines?.type, null);
  const bad = parseLocalDirection(JSON.stringify([{ ...ROW, engines: {
    vector: { draw: '' }, motion: { how: 'explode' }, chroma: { palette: ['red'] },
    audio: { cue: 'shout' },
  } }]), 1)![0];
  assert.equal(bad.engines?.vector, null);
  assert.equal(bad.engines?.motion, null);
  assert.equal(bad.engines?.chroma, null);
  assert.equal(bad.engines?.audio, null);
  const { system } = buildLocalDirectorPrompt(['One.']);
  assert.match(system, /"engines"/);
  assert.match(system, /need-based/);
  assert.match(system, /never random joined shapes/);
});

test('cached weights say loading from cache, not downloading', () => {
  assert.equal(modelWeightsCached(['https://huggingface.co/onnx-community/Qwen3-1.7B-ONNX/resolve/main/onnx/model_q4f16.onnx']), true);
  assert.equal(modelWeightsCached(['https://huggingface.co/onnx-community/Qwen3-1.7B-ONNX/resolve/main/config.json']), false);
  assert.equal(modelWeightsCached([]), false);
  assert.match(modelLoadProgressLabel(true, 40), /from cache/);
  assert.doesNotMatch(modelLoadProgressLabel(true, 40), /Downloading/);
  assert.match(modelLoadProgressLabel(false, 40), /one time only/);
});
