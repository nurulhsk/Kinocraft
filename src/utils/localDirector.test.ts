import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalDirectorPrompt, parseLocalDirection, parseLocalDirectionSalvage, mergeLocalWithRule, LOCAL_MODEL_ID, localCameraMotion, localProposition, localVisualHint, modelWeightsCached, modelLoadProgressLabel, chooseLocalDirectorBackend, directLocalBatches,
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
  assert.match(system,/absolute 1-based sentence number/);
  assert.match(system,/original language and script/);
  assert.doesNotMatch(system,/Mount Everest|Mars surface map|farmer with plough/);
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
  assert.equal(modelWeightsCached(['https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx_data']), true);
  assert.equal(LOCAL_MODEL_ID,'Agentic-Company/Qwen3-1.7B-ONNX-external-data');
  assert.equal(modelWeightsCached(['https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx']), false);
  assert.equal(modelWeightsCached(['https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/config.json']), false);
  assert.equal(modelWeightsCached([]), false);
  assert.match(modelLoadProgressLabel(true, 40), /from cache/);
  assert.doesNotMatch(modelLoadProgressLabel(true, 40), /Downloading/);
  assert.match(modelLoadProgressLabel(false, 40), /cache when supported/);
});

test('17 scene run asks only 8 + 8 + 1 actual rows with full script context', async () => {
  const captions = Array.from({ length: 17 }, (_, i) => `Sentence ${i + 1} about a distinct subject.`);
  const windows: number[][] = [];
  const rows = await directLocalBatches(captions, async (prompt, range) => {
    assert.match(prompt.user, /1\. Sentence 1/);
    assert.match(prompt.user, /17\. Sentence 17/);
    assert.match(prompt.user, new RegExp(`Direct ONLY numbered sentences ${range.from + 1} through ${range.to}\\.`));
    assert.match(prompt.user, new RegExp(`JSON array of ${range.to - range.from} objects:`));
    const batch = Array.from({ length: range.to - range.from }, (_, offset) => ({
      ...ROW, scene:range.from+offset+1, subject: `submersible ${range.from + offset + 1}`, meaning: `scene ${range.from + offset + 1}`,
    }));
    // Same chat-output shape as Transformers.js v3.7.2.
    return [{ generated_text: [{ role: 'user', content: prompt.user }, { role: 'assistant', content: JSON.stringify(batch) }] }];
  }, (from, to) => windows.push([from, to]));
  assert.deepEqual(windows, [[0, 8], [8, 16], [16, 17]]);
  const direction = parseLocalDirection(rows, 17)!;
  assert.equal(direction.length, 17);
  assert.equal(direction[8].index, 8);
  assert.equal(direction[8].meaning, 'scene 9');
  assert.equal(direction[16].meaning, 'scene 17');
});

test('malformed batch, unfinished reasoning and empty captions never shift scene direction', async () => {
  const captions = ['One', 'Two'];
  assert.deepEqual(await directLocalBatches(captions, async () => [{ generated_text: JSON.stringify([ROW]) }], () => {}), [null, null]);
  await assert.rejects(() => directLocalBatches(['One', ''], async () => { assert.fail('must not invoke generator'); }, () => {}), /non-empty caption/);
  assert.deepEqual(await directLocalBatches(['One'], async () => [{ generated_text: '<think>' + JSON.stringify([ROW]) }], () => {}), [null]);
  assert.deepEqual(await directLocalBatches(['One'], async () => [{ generated_text: [{ role: 'user', content: JSON.stringify([ROW]) }] }], () => {}), [null]);
  assert.throws(() => buildLocalDirectorPrompt(captions, { from: 1, to: 3 }), /Invalid local director scene range/);
});

test('exact Qwen weights distinguish devices, prefer cached compatible variant, handle unsupported GPU', async () => {
  const root = 'https://huggingface.co/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/';
  const q8 = root + 'model_quantized.onnx_data';
  const q4f16 = root + 'model_q4f16.onnx_data';
  const supported = { requestAdapter: async () => ({ features: { has: (name: string) => name === 'shader-f16' } }) };
  const unsupported = { requestAdapter: async () => ({ features: { has: () => false } }) };
  const unavailable = { requestAdapter: async () => null };
  assert.equal(modelWeightsCached([q8], 'q4f16'), false);
  assert.equal(modelWeightsCached([q4f16], 'q8'), false);
  assert.equal(modelWeightsCached([root + 'model.onnx']), false);
  assert.equal(modelWeightsCached([q8 + '?download=true']), false);
  assert.equal(modelWeightsCached([q8.replace('/resolve/main/', '/resolve/old-revision/')]), false);
  assert.equal(modelWeightsCached(['https://other.example/Agentic-Company/Qwen3-1.7B-ONNX-external-data/resolve/main/onnx/model_q4f16.onnx_data']), false);
  assert.deepEqual(await chooseLocalDirectorBackend(supported, []), { device:'webgpu', dtype:'q4f16', sizeMb:1426, cachedWeights:false });
  assert.deepEqual(await chooseLocalDirectorBackend(supported, [q8]), { device:'wasm', dtype:'q8', sizeMb:1742, cachedWeights:true });
  assert.deepEqual(await chooseLocalDirectorBackend(supported, [q8, q4f16]), { device:'webgpu', dtype:'q4f16', sizeMb:1426, cachedWeights:true });
  assert.equal((await chooseLocalDirectorBackend(unsupported, [q4f16])).dtype, 'q8');
  assert.equal((await chooseLocalDirectorBackend(unavailable, [])).device, 'wasm');
  assert.equal((await chooseLocalDirectorBackend({ requestAdapter: async () => { throw Error('denied'); } }, [])).device, 'wasm');
});

test('scene identities reject swapped, duplicated and batch-relative rows before timeline application',async()=>{
 const captions=['A farmer with a plough works in a field.','ধানক্ষেতে কৃষক লাঙল চালাচ্ছেন।'];
 const make=(scene:number)=>({...ROW,scene,subject:scene===1?'farmer with plough':'ধানক্ষেতে কৃষক'});
 const reply=(rows:unknown[])=>async()=>[{generated_text:JSON.stringify(rows)}];
 const out=await directLocalBatches(captions,reply([make(1),make(2)]),()=>{});
 assert.equal(parseLocalDirection(out,2)?.[0].subject,'farmer with plough');
 for(const bad of [[make(2),make(1)],[make(1),make(1)],[make(0),make(1)],[ROW,ROW]]){
  // Salvage: identity-mismatched batch becomes null rows, never shifted.
  assert.deepEqual(await directLocalBatches(captions,reply(bad),()=>{}),[null,null]);
 }
 const punctuation={...make(1),meaning:'Source punctuation ,] stays literal'};
 const parsed=await directLocalBatches([captions[0]],reply([punctuation]),()=>{});
 assert.equal(parseLocalDirection(parsed,1)?.[0].meaning,punctuation.meaning);
 assert.equal(parseLocalDirection([make(2),make(1)],2),null);
});

test('salvage keeps usable Qwen scenes, rule fills gaps; example has engines+plan', () => {
  const out = parseLocalDirectionSalvage(JSON.stringify([
    { ...ROW, scene: 1 }, { scene: 2, meaning: 'x' },
    { ...ROW, scene: 3, subject: 'snailfish', setting: 'trench floor' }]), 4);
  assert.equal(out[0]?.subject, 'submersible');
  assert.equal(out[1], null);
  assert.equal(out[2]?.subject, 'snailfish');
  assert.equal(out[3], null);
  const rule = parseLocalDirection(JSON.stringify([1,2,3,4].map(i =>
    ({ ...ROW, subject: `rule ${i}`, setting: `place ${i}` }))), 4)!;
  const merged = mergeLocalWithRule(out, rule, ['a','b','c','d']);
  assert.equal(merged[1].subject, 'rule 2');
  assert.equal(merged[2].subject, 'snailfish');
  const { system } = buildLocalDirectorPrompt(['One.']);
  assert.match(system, /"engines":\{"vector"/);
  assert.match(system, /"plan":\{"backgroundColour"/);
  assert.match(system, /"role":"hero"/);
});
