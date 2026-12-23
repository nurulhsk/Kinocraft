import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalDirectorPrompt, parseLocalDirection, parseLocalDirectionSalvage, mergeLocalWithRule, LOCAL_MODEL_ID, localCameraMotion, localProposition, localVisualHint, modelWeightsCached, modelLoadProgressLabel,
} from './localDirector';

const ROW = {
  meaning: 'The descent begins', emotion: 'wonder', intention: 'statement',
  subject: 'submersible', action: 'sinks', secondary: 'the trench floor', relation: 'toward',
  setting: 'open sea surface', style: 'deep blue flat vector',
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
  assert.equal(localVisualHint(out![0]),
    'submersible sinks toward the trench floor in open sea surface, deep blue flat vector');
});

test('proposition: prompt demands subject+action+relation+secondary, muted claim', () => {
  const { system } = buildLocalDirectorPrompt(['Its peak would still be 2 km underwater.']);
  assert.match(system, /"action"/);
  assert.match(system, /"secondary"/);
  assert.match(system, /"relation"/);
  assert.match(system, /PROPOSITION, not noun/);
  assert.match(system, /under", secondary "the waterline"/);
  assert.match(system, /better than", secondary "the ocean floor"/);
  assert.match(system, /never copy their content/);
});

test('proposition parses and reaches the visual hint (Everest under, Mars better than)', () => {
  const everest = { ...ROW, subject: 'Mount Everest peak', action: 'sits submerged',
    relation: 'under', secondary: 'the waterline', setting: 'deep ocean trench' };
  const mars = { ...ROW, subject: 'Mars surface map', action: 'is charted in detail',
    relation: 'better than', secondary: 'the ocean floor', setting: 'split map panel' };
  const out = parseLocalDirection(JSON.stringify([everest, mars]), 2)!;
  assert.equal(localProposition(out[0]), 'Mount Everest peak sits submerged under the waterline');
  assert.match(localVisualHint(out[0]), /Mount Everest peak sits submerged under the waterline/);
  assert.equal(localProposition(out[1]), 'Mars surface map is charted in detail better than the ocean floor');
  assert.match(localVisualHint(out[1]), /better than the ocean floor/);
});

test('strict proposition: noun-only and half propositions fall back (null)', () => {
  const { action: _a, ...noAction } = ROW;
  assert.equal(parseLocalDirection(JSON.stringify([noAction]), 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, action: '' }]), 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, action: 'none' }]), 1), null);
  // secondary without relation, and relation without secondary
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, relation: '' }]), 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, secondary: '' }]), 1), null);
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, relation: 'none' }]), 1), null);
  // secondary repeating the subject is not a second thing
  assert.equal(parseLocalDirection(JSON.stringify([{ ...ROW, secondary: 'Submersible' }]), 1), null);
});

test('single-subject sentence: secondary+relation both empty still parses', () => {
  const out = parseLocalDirection(JSON.stringify([
    { ...ROW, action: 'sinks into darkness', secondary: '', relation: '' },
    { ...ROW, subject: 'abyss', action: 'waits below', secondary: 'none', relation: 'n/a' },
  ]), 2)!;
  assert.equal(out[0].secondary, '');
  assert.equal(out[0].relation, '');
  assert.equal(out[1].secondary, '');
  assert.equal(localProposition(out[0]), 'submersible sinks into darkness');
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
  assert.equal(LOCAL_MODEL_ID, 'Agentic-Company/Qwen3-1.7B-ONNX-external-data');
  assert.equal(modelWeightsCached(['https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx_data']), true);
  assert.equal(modelWeightsCached(['https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx']), false);
  assert.equal(modelWeightsCached(['https://huggingface.co/onnx-community/Qwen3-1.7B-ONNX/resolve/main/onnx/model_q4f16.onnx']), false);
  assert.equal(modelWeightsCached([]), false);
  assert.match(modelLoadProgressLabel(true, 40), /from cache/);
  assert.doesNotMatch(modelLoadProgressLabel(true, 40), /Downloading/);
  assert.match(modelLoadProgressLabel(false, 40), /one time only/);
});

test('scene plan parses and drives hint; malformed plan drops, direction survives', () => {
  const plan = {
    backgroundColour: '#06283d', heroColour: '#ff7a1a',
    composition: 'Diver left, reef right',
    layers: [
      { name: 'deep blue water', role: 'background', colour: '#06283d', size: 'large', position: 'centre', movement: 'shimmer' },
      { name: 'orange diver with torch', role: 'hero', colour: '#ff7a1a', size: 'large', position: 'left', movement: 'bob' },
      { name: 'bogus', role: 'sideways', colour: 'red', size: 'huge', position: 'up', movement: 'explode' },
    ],
  };
  const out = parseLocalDirection(JSON.stringify([{ ...ROW, plan }]), 1);
  assert.equal(out?.[0].plan?.heroColour, '#ff7a1a');
  assert.equal(out?.[0].plan?.layers.length, 2); // bogus layer dropped
  assert.match(localVisualHint(out![0]), /orange diver with torch/);
  const bad = parseLocalDirection(JSON.stringify([{ ...ROW, plan: { backgroundColour: 'blue' } }]), 1);
  assert.equal(bad?.length, 1);
  assert.equal(bad?.[0].plan, undefined);
});

test('batch prompt asks only for the batch, whole script as context', () => {
  const caps = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}.`);
  const { system, user } = buildLocalDirectorPrompt(caps, { from: 6, to: 10 });
  assert.match(user, /Direct ONLY sentences 7 to 10/);
  assert.match(user, /exactly 4 objects/);
  assert.match(system, /"plan"/);
  assert.match(system, /"layers"/);
});

test('salvage: bad row and short batch keep usable Qwen scenes', () => {
  const bad = { meaning: 'x' };
  const out = parseLocalDirectionSalvage(JSON.stringify([ROW, bad,
    { ...ROW, subject: 'snailfish', setting: 'trench floor' }]), 4);
  assert.equal(out.length, 4);
  assert.equal(out[0]?.subject, 'submersible');
  assert.equal(out[1], null);
  assert.equal(out[2]?.subject, 'snailfish');
  assert.equal(out[3], null);
  const rule = parseLocalDirection(JSON.stringify([
    { ...ROW, subject: 'rule one', setting: 'rule place' },
    { ...ROW, subject: 'rule two', setting: 'rule place two' },
    { ...ROW, subject: 'rule three', setting: 'rule place three' },
    { ...ROW, subject: 'rule four', setting: 'rule place four' },
  ]), 4)!;
  const merged = mergeLocalWithRule(out, rule, ['a', 'b', 'c', 'd']);
  assert.equal(merged[0].subject, 'submersible');
  assert.equal(merged[1].subject, 'rule two');
  assert.equal(merged[2].subject, 'snailfish');
  assert.equal(merged[3].subject, 'rule four');
});

test('prompt example carries full engines and plan objects', () => {
  const { system } = buildLocalDirectorPrompt(['One.']);
  assert.match(system, /"engines":\{"vector"/);
  assert.match(system, /"renderer":\{"kind":"vector"/);
  assert.match(system, /"plan":\{"backgroundColour"/);
  assert.match(system, /"role":"hero"/);
});
