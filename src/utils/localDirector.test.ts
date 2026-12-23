import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalDirectorPrompt, parseLocalDirection, parseLocalDirectionSalvage, mergeLocalWithRule, LOCAL_MODEL_ID, localCameraMotion, localProposition, localVisualHint, modelWeightsCached, modelLoadProgressLabel, chooseLocalDirectorBackend, directLocalBatches,
  LOCAL_DIRECTOR_BATCH_SIZE, LOCAL_DIRECTOR_TOKENS_PER_SCENE, LOCAL_REVIEW_MAX_NEW_TOKENS, localDirectorMaxNewTokens,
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
  // The prompt no longer asks for the full engines/plan schema
  // (timeout fix): compact keys only, a fraction of the old size.
  const { system } = buildLocalDirectorPrompt(['One.']);
  assert.doesNotMatch(system, /"engines"|"plan"/);
  assert.match(system, /"motion"/);
  assert.match(system, /"renderer"/);
  assert.match(system, /"palette"/);
  assert.ok(system.length < 2600, `system prompt ${system.length} chars`);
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

test('17 scene run asks only 2-scene batches actual rows with full script context', async () => {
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
  assert.deepEqual(windows, Array.from({length:9},(_,i)=>[i*2,Math.min(17,i*2+2)]));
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

test('salvage keeps usable Qwen scenes, rule fills gaps', () => {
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
  // The prompt example is one compact row and parses as-is.
  const { system } = buildLocalDirectorPrompt(['One.']);
  const example = system.slice(system.indexOf('Example: ') + 9);
  const exampleRow = JSON.parse(example);
  assert.deepEqual(Object.keys(exampleRow).sort(),
    ['action','camera','emotion','motion','palette','relation','renderer','scene','secondary','setting','subject']);
  assert.ok(parseLocalDirection([exampleRow], 1));
});

const COMPACT = {
  scene: 1, subject: 'submersible', action: 'sinks', relation: 'toward',
  secondary: 'the trench floor', setting: 'open sea surface', emotion: 'wonder',
  camera: 'slide-down', motion: 'sink', renderer: 'vector',
  palette: ['#062a4a', '#7dd3fc', '#e0f2fe'],
};

test('compact row fills engines/plan defaults; downstream shape unchanged', () => {
  const out = parseLocalDirection([COMPACT], 1)![0];
  assert.equal(out.meaning, 'submersible sinks toward the trench floor');
  assert.equal(out.intention, 'statement');
  assert.equal(out.style, 'flat vector illustration');
  assert.equal(out.camera, 'slide-down');
  assert.equal(out.engines?.vector?.draw, 'submersible sinks toward the trench floor');
  assert.equal(out.engines?.vector?.background, 'clean');
  assert.deepEqual(out.engines?.motion, { how: 'sink', speed: 'normal' });
  assert.deepEqual(out.engines?.camera, { move: 'slide-down', reason: '' });
  assert.deepEqual(out.engines?.chroma?.palette, ['#062a4a', '#7dd3fc', '#e0f2fe']);
  assert.ok((out.engines?.chroma?.warmth ?? 0) < 0, 'blue palette reads cool');
  assert.equal(out.engines?.template?.layout, 'illustration');
  assert.deepEqual(out.engines?.renderer, { kind: 'vector', reason: '' });
  // Literal-copy engines stay null: never invented without the caption.
  for (const key of ['caption', 'type', 'evidence', 'documentary', 'asset', 'audio'] as const) {
    assert.equal(out.engines?.[key], null, key);
  }
  assert.equal(out.plan?.backgroundColour, '#062a4a');
  assert.equal(out.plan?.heroColour, '#7dd3fc');
  assert.equal(out.plan?.layers.find(l => l.role === 'hero')?.name, 'submersible');
  assert.equal(out.plan?.layers.find(l => l.role === 'hero')?.movement, 'bob');
  assert.equal(out.plan?.layers.find(l => l.role === 'secondary')?.colour, '#e0f2fe');
  assert.equal(localVisualHint(out),
    'submersible sinks toward the trench floor in open sea surface, flat vector illustration');
});

test('compact renderer variants: typographic/data give no vector; bad fields default', () => {
  const typo = parseLocalDirection([{ ...COMPACT, renderer: 'typographic' }], 1)![0];
  assert.equal(typo.engines?.vector, null);
  assert.equal(typo.engines?.template?.layout, 'typographic');
  assert.equal(typo.engines?.renderer?.kind, 'typographic');
  const data = parseLocalDirection([{ ...COMPACT, renderer: 'd3-data' }], 1)![0];
  assert.equal(data.engines?.vector, null);
  assert.equal(data.engines?.renderer?.kind, 'd3-data');
  const three = parseLocalDirection([{ ...COMPACT, renderer: 'three3d' }], 1)![0];
  assert.equal(three.engines?.renderer?.kind, 'three3d');
  assert.ok(three.engines?.vector?.draw);
  const bad = parseLocalDirection([{ ...COMPACT, renderer: 'hologram', motion: 'explode', palette: ['red'] }], 1)![0];
  assert.equal(bad.engines?.renderer, null); // no default engine
  assert.equal(bad.engines?.motion, null);
  assert.equal(bad.engines?.chroma, null);
  assert.equal(bad.plan, undefined);
  // Palette also accepted as a comma string; missing setting keeps the row.
  const { setting: _s, ...noSetting } = COMPACT;
  const loose = parseLocalDirection([{ ...noSetting, palette: '#062, #7df' }], 1)![0];
  assert.equal(loose.setting, '');
  assert.equal(loose.plan?.heroColour, '#77ddff');
  assert.doesNotMatch(localVisualHint(loose), / in ,/);
});

test('old full schema still parses exactly; explicit engine nulls preserved', () => {
  const row = { ...ROW, engines: { vector: null, type: { headline: 'descent', effect: 'rise' } },
    plan: { backgroundColour: '#111111', heroColour: '#eeeeee', composition: 'c',
      layers: [{ name: 'submersible', role: 'hero', colour: '#eeeeee', size: 'large', position: 'centre', movement: 'still' }] } };
  const out = parseLocalDirection([row], 1)![0];
  assert.equal(out.engines?.vector, null);
  assert.equal(out.engines?.type?.headline, 'descent');
  assert.equal(out.plan?.backgroundColour, '#111111');
});

test('generation budget: batch of 2, ~100 tokens/scene, review capped at 160', () => {
  assert.equal(LOCAL_DIRECTOR_BATCH_SIZE, 2);
  assert.equal(LOCAL_DIRECTOR_TOKENS_PER_SCENE, 100);
  assert.equal(localDirectorMaxNewTokens(2), 240);
  assert.ok(localDirectorMaxNewTokens(2) / 2 <= 130);
  assert.equal(localDirectorMaxNewTokens(1), 140);
  assert.ok(LOCAL_REVIEW_MAX_NEW_TOKENS <= 160);
});

test('partial rows post after every batch, cumulative, nulls included', async () => {
  const captions = Array.from({ length: 9 }, (_, i) => `Sentence ${i + 1}.`);
  const partials: unknown[][] = [];
  const rows = await directLocalBatches(captions, async (_prompt, { from, to }) => {
    if (from === 4 || from === 6) return [{ generated_text: 'not json' }]; // failed batches
    const batch = Array.from({ length: to - from }, (_, o) => ({
      ...COMPACT, scene: from + o + 1, subject: `subject ${from + o + 1}`,
    }));
    return [{ generated_text: JSON.stringify(batch) }];
  }, () => {}, partial => partials.push([...partial]));
  assert.deepEqual(partials.map(p => p.length), [2, 4, 6, 8, 9]);
  assert.deepEqual(partials[3].slice(4), [null, null, null, null]);
  assert.equal(rows.length, 9);
  const salvage = parseLocalDirectionSalvage(rows, 9);
  assert.equal(salvage.filter(Boolean).length, 5);
  assert.equal(salvage[8]?.subject, 'subject 9');
});

test('truncated batch keeps complete prefix rows, null-fills the rest', async () => {
  const captions = ['One.', 'Two.', 'Three.', 'Four.'];
  const complete = [1, 2].map(scene => JSON.stringify({ ...COMPACT, scene, subject: `subject ${scene}` }));
  const truncated = `[${complete.join(',')},{"scene":3,"subject":"cut off mid-row`;
  const rows = await directLocalBatches(captions,
    async () => [{ generated_text: truncated }], () => {});
  assert.equal((rows[0] as { scene: number }).scene, 1);
  assert.equal((rows[1] as { scene: number }).scene, 2);
  assert.deepEqual(rows.slice(2), [null, null]);
  // A truncated first row with the wrong scene identity salvages nothing.
  const wrong = await directLocalBatches(['One.'],
    async () => [{ generated_text: '[{"scene":7,"subject":"x"' }], () => {});
  assert.deepEqual(wrong, [null]);
});

test('salvage keeps complete rows from a truncated array, never shifts', () => {
  const row = (scene: number, subject: string) => JSON.stringify({ ...COMPACT, scene, subject });
  // Cut off mid-row, no closing bracket (token cap / clean stop).
  const truncated = `[${row(1, 'submersible')},null,${row(3, 'snailfish')},{"scene":4,"subject":"cut`;
  const out = parseLocalDirectionSalvage(truncated, 5);
  assert.equal(out[0]?.subject, 'submersible');
  assert.equal(out[1], null);
  assert.equal(out[2]?.subject, 'snailfish');
  assert.deepEqual(out.slice(3), [null, null]);
  // Broken JSON after complete rows salvages the same prefix.
  const broken = `[${row(1, 'submersible')},${row(2, 'abyss')},@@@]`;
  assert.deepEqual(parseLocalDirectionSalvage(broken, 3).map(d => d?.subject ?? null),
    ['submersible', 'abyss', null]);
  assert.deepEqual(parseLocalDirectionSalvage('no array here', 2), [null, null]);
});

test('inference failure clean-stops: finished rows kept, no further batches burned', async () => {
  const captions = Array.from({ length: 9 }, (_, i) => `Sentence ${i + 1}.`);
  let calls = 0;
  const partials: unknown[][] = [];
  const rows = await directLocalBatches(captions, async (_prompt, { from, to }) => {
    calls++;
    if (from === 4) throw Error('OOM: device lost');
    const batch = Array.from({ length: to - from }, (_, o) => ({
      ...COMPACT, scene: from + o + 1, subject: `subject ${from + o + 1}`,
    }));
    return [{ generated_text: JSON.stringify(batch) }];
  }, () => {}, partial => partials.push([...partial]));
  assert.equal(calls, 3, 'later batches never attempted on a dead device');
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.slice(4), [null, null, null, null, null]);
  assert.deepEqual(partials.map(p => p.length), [2, 4], 'no false batch-done partial');
  const salvage = parseLocalDirectionSalvage(rows, 9);
  assert.equal(salvage.filter(Boolean).length, 4);
  // Failure on the very first batch returns all-null immediately.
  let firstCalls = 0;
  const none = await directLocalBatches(captions, async () => {
    firstCalls++; throw Error('OOM');
  }, () => {});
  assert.equal(firstCalls, 1);
  assert.deepEqual(none, Array(9).fill(null));
});

test('script decides renderer: illustration not mandatory, no vector default', () => {
  const { system } = buildLocalDirectorPrompt(['Time heals everything.']);
  assert.match(system, /SCRIPT decides/);
  assert.match(system, /illustration is NOT mandatory/);
  assert.doesNotMatch(system, /vector = flat illustration, the default/);
  const typo = parseLocalDirection([{ ...COMPACT, renderer: 'typographic', subject: 'time', action: 'heals', relation: '', secondary: '' }], 1)![0];
  assert.equal(typo.engines?.vector, null, 'typographic scene draws no illustration');
  assert.equal(typo.style, 'typographic');
  const data = parseLocalDirection([{ ...COMPACT, renderer: 'd3-data' }], 1)![0];
  assert.equal(data.engines?.vector, null);
  assert.equal(data.style, 'data visualization');
});
