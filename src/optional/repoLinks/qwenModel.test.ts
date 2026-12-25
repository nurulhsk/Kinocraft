import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateModelPlan, planWithQwen, probeQwen, diagnoseQwen, planPrompt, __resetProbeCache, modelBgmPlan, illustrateMissingSubjects, extractPlanJson, resolveQwenPlan, qwenPlanCoverageMessage, modelComparisonRatio, modelSubjectIsKnown, modelGrammarSvg, repairModelContinuity, modelCameraPose, QWEN_SYSTEM_PROMPT } from './qwenModel';
import { subjectForCaption } from './subjectVisual';
import { enhanceGeneratedScenes } from './pulseBridge';
import type { Scene } from '../../types/studio';

const scene = (caption: string, duration = 4): Scene => ({
  id: caption.slice(0, 8), caption, duration, backgroundColor: '#123',
  transition: 'fade', elements: [],
} as unknown as Scene);

// Blind script: never used in training data or brain rules tuning.
const CAPTIONS = [
  'A lighthouse keeper counted ships that never came home.',
  'Every winter the harbour froze solid enough to walk on.',
  'Then one night a bell rang from under the ice.',
  'He followed the sound until the ice sang back.',
];
/* SAMPLE model output, written by hand to prove the
 * validation/application path. It is NOT a real Qwen run —
 * no Ollama/model exists in this environment. Real end-to-end
 * stays unproven until it runs on Alisha's machine. */
const SAMPLE = {
  topic: 'Lighthouse keeper and the bell under the ice', arc: 'loneliness to wonder',
  bgmMood: 'sparse piano, cold strings warming at the end',
  lines: [
    { i: 0, role: 'hook', emotion: 'sad', subject: 'lighthouse', action: 'keeper counts absent ships', visual: 'lighthouse over an empty harbour at dusk', hero: 'The Keeper', eyebrow: 'THE EMPTY HARBOUR', grammar: 'subject', transition: 'cut', camera: 'push-in', cueWord: 'lighthouse', sfx: null, bg: '#101820', accent: '#FFB35C' },
    { i: 1, role: 'build', emotion: 'calm', subject: 'frozen harbour ice', action: 'ice locks the water', visual: 'flat frozen sea with footprints crossing', hero: 'Frozen Harbour', eyebrow: 'EVERY WINTER', grammar: 'subject', transition: 'dissolve', camera: 'pan-right', cueWord: 'froze', sfx: null, bg: '#16222E', accent: '#A8E4FF' },
    { i: 2, role: 'turn', emotion: 'fear', subject: 'bell under ice', action: 'a bell rings below the surface', visual: 'dark ice with a glowing bell shape beneath', hero: 'The Bell', eyebrow: 'ONE NIGHT', grammar: 'subject', transition: 'dip-black', camera: 'tilt-down', cueWord: 'bell', sfx: 'distant bell', bg: '#0A0F16', accent: '#FFD35C' },
    { i: 3, role: 'payoff', emotion: 'wonder', subject: 'singing ice', action: 'ice answers with light', visual: 'cracks of light spreading through ice', hero: 'Ice Sings', eyebrow: 'THE ANSWER', grammar: 'concept', transition: 'zoom', camera: 'pull-out', cueWord: 'sang', sfx: null, bg: '#14202C', accent: '#5CFFE0' },
  ],
};

test('sample plan validates and repairs bad fields', () => {
  const plan = validateModelPlan(SAMPLE, CAPTIONS, 'sample');
  assert.ok(plan); assert.equal(plan.lines.length, 4);
  const bad = validateModelPlan({ lines: [
    { i: 0, hero: 'Object', emotion: 'angry', transition: 'spin', camera: 'fly', bg: 'red', eyebrow: 'x'.repeat(60) },
    { i: 1, hero: CAPTIONS[1], transition: 'dissolve' },
    { i: 2, transition: 'dissolve' }, { i: 3, transition: 'dissolve' },
  ] }, CAPTIONS, 'sample');
  assert.ok(bad);
  assert.equal(bad.lines[0].hero, ''); // generic hero dropped
  assert.equal(bad.lines[0].emotion, 'calm'); // unknown emotion clamped
  assert.equal(bad.lines[0].bg, null); // invalid hex dropped
  assert.ok(bad.lines[1].hero.split(' ').length <= 3); // whole caption never hero
  assert.equal(validateModelPlan(null, CAPTIONS, 'x'), null);
  assert.equal(validateModelPlan({ lines: [] }, CAPTIONS, 'x'), null);
});

test('model plan actually changes PulseCut scenes vs brain fallback', () => {
  const input = CAPTIONS.map(c => scene(c));
  const fallback = enhanceGeneratedScenes(input, '16:9');
  const plan = validateModelPlan(SAMPLE, CAPTIONS, 'sample-labelled');
  const directed = enhanceGeneratedScenes(input, '16:9', { modelPlan: plan });
  assert.equal(fallback.modelUsed, null);
  assert.equal(directed.modelUsed, 'sample-labelled');
  const heroOf = (s: Scene) => s.elements.find(e => /headline|hero/i.test(e.label))?.text ?? '';
  assert.match(heroOf(directed.scenes[0]), /Keeper/);
  assert.match(heroOf(directed.scenes[2]), /Bell/);
  assert.equal(directed.scenes[2].transition, 'dip-black');
  assert.equal(directed.scenes[3].transition, 'cut'); // model zoom transition remapped: owner banned it
  assert.notEqual(directed.scenes[0].backgroundColor, fallback.scenes[0].backgroundColor);
  // Captions/durations/sync untouched either way.
  directed.scenes.forEach((s, i) => {
    assert.equal(s.caption, CAPTIONS[i]); assert.equal(s.duration, 4);
  });
});

test('probe + plan fall back to null when no local model (mock fetch)', async () => {
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  assert.equal(await probeQwen(dead), null);
  assert.equal(await planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: dead }), null);
});

test('diagnoseQwen names the exact missing step (mock fetch)', async () => {
  const tags = (models: unknown[]) => (async () => ({ ok: true, json: async () => ({ models }) })) as unknown as typeof fetch;
  const ready = await diagnoseQwen(tags([{ name: 'qwen3:4b', size: 2_500_000_000 }]));
  assert.equal(ready.state, 'ready'); assert.equal(ready.model, 'qwen3:4b');
  const noModel = await diagnoseQwen(tags([{ name: 'llama3:8b', size: 4_700_000_000 }]));
  assert.equal(noModel.state, 'no-model'); assert.match(noModel.hint, /ollama pull qwen3:4b/);
  assert.match(noModel.hint, /still running, wait/); // pull in progress is a wait, not a redo
  // Server up, CORS refuses: cors fetch rejects, no-cors resolves opaque.
  const blocked = (async (_url: string, init?: RequestInit) => {
    if (init?.mode === 'no-cors') return { ok: false, type: 'opaque' };
    throw new Error('CORS');
  }) as unknown as typeof fetch;
  const origin = await diagnoseQwen(blocked);
  assert.equal(origin.state, 'origin-blocked'); assert.match(origin.hint, /OLLAMA_ORIGINS/);
  assert.match(origin.hint, /allow local network access, choose Allow/);
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  const off = await diagnoseQwen(dead);
  assert.equal(off.state, 'not-running'); assert.match(off.hint, /ollama\.com/);
});

test('first probe survives Chrome local-network Allow prompt (loopback declared, slow tags)', async () => {
  // Chrome 142+ asks before a public HTTPS page may reach
  // loopback; the fetch must declare targetAddressSpace and
  // the probe must not abort at 900ms while she clicks Allow,
  // or the first real run silently brain-falls-back with
  // Ollama running and the model pulled.
  const seen: unknown[] = [];
  const slow = (async (_url: string, init?: RequestInit) => {
    seen.push((init as any)?.targetAddressSpace);
    await new Promise(r => setTimeout(r, 1100));
    return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  assert.equal(await probeQwen(slow), 'qwen3:4b');
  assert.deepEqual(seen, ['loopback']);
});

test('mock Ollama end-to-end: probe finds qwen3:4b, plan returns validated', async () => {
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(SAMPLE) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const model = await probeQwen(mock);
  {
    assert.equal(model, 'qwen3:4b');
    const plan = await planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock });
    assert.ok(plan); assert.equal(plan.lines.length, 4); assert.equal(plan.model, 'qwen3:4b');
  }
  assert.match(planPrompt(CAPTIONS, [4, 4, 4, 4], 0, 4), /lighthouse keeper/);
});


test('streaming plan: progress ticks per line while tokens flow, torn NDJSON survives', async () => {
  // First real run on her CPU: stream:false meant minutes of
  // frozen toast. The chat call must stream, progress must
  // move before the chunk finishes, and a chunk boundary
  // tearing an NDJSON line must not lose the plan.
  const full = JSON.stringify(SAMPLE);
  const third = Math.ceil(full.length / 3);
  const parts = [full.slice(0, third), full.slice(third, third * 2), full.slice(third * 2)];
  const ndjson = parts.map(c => JSON.stringify({ message: { content: c } })).join('\n') + '\n';
  const bytes = new TextEncoder().encode(ndjson);
  let streamFlag: unknown;
  const mock = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    streamFlag = JSON.parse(String(init?.body)).stream;
    // Deliver in slices that tear lines mid-JSON.
    let at = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at >= bytes.length) { controller.close(); return; }
        controller.enqueue(bytes.slice(at, at + 97)); at += 97;
      },
    });
    return { ok: true, body, json: async () => { throw new Error('streamed body has no json()'); } };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const seen: number[] = [];
  const plan = await planWithQwen(CAPTIONS, [4, 4, 4, 4],
    { fetchFn: mock, onProgress: d => seen.push(d) });
  assert.equal(streamFlag, true);
  assert.ok(plan); assert.equal(plan.lines.length, 4);
  assert.ok(seen.some(d => d > 0 && d < 4), `intermediate progress ticked: ${seen}`);
  assert.equal(seen[seen.length - 1], 4);
});

test('schema does not force null grammar fields on every line (CPU decode budget)', async () => {
  // First real run on her CPU: 20 required fields/line meant
  // ~6 nulls decoded per subject line — minutes per chunk,
  // partial plan, most scenes brain-directed and unchanged.
  // Grammar-content fields must be omittable; a reply omitting
  // them validates with null/[] defaults, and a comparison
  // line carrying them still keeps them.
  let required: string[] = [];
  const mock = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    const body = JSON.parse(String(init?.body));
    required = body.format.properties.lines.items.required;
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(SAMPLE) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const plan = await planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock, ignoreCache: true });
  assert.ok(plan);
  for (const f of ['left', 'right', 'leftValue', 'rightValue', 'value', 'items'])
    assert.ok(!required.includes(f), `${f} must not be forced on every line`);
  assert.equal(plan.lines[0].left, null);
  assert.deepEqual(plan.lines[0].items, []);
  const cmp = validateModelPlan({ lines: [{ i: 0, grammar: 'comparison',
    subject: 'harbour', hero: 'Harbour', left: 'winter', right: 'summer' }] },
    ['Winter ice held ten ships while summer water held two.'], 'sample');
  assert.equal(cmp?.lines[0].left, 'winter');
  assert.equal(cmp?.lines[0].right, 'summer');
});

test('stalled stream salvages finished lines, re-plans only the missing range', async () => {
  // Her CPU finishes 2 of 4 lines then stalls past the cap.
  // Those 2 must stay directed and only lines 2-3 re-plan —
  // discarding finished work and redoing the whole chunk is
  // minutes of her waiting thrown away.
  const partial = '{"topic":"x","lines":['
    + JSON.stringify(SAMPLE.lines[0]) + ','
    + JSON.stringify({ ...SAMPLE.lines[1], visual: 'ice } brace inside a string' }) + ','
    + '{"i":2,"hero":"torn';
  let chats = 0;
  const prompts: string[] = [];
  const mock = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chats++;
    prompts.push(JSON.parse(String(init?.body)).messages[1].content);
    if (chats === 1) {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(
            JSON.stringify({ message: { content: partial } }) + '\n'));
          // Real fetch ties the body to the abort signal.
          init?.signal?.addEventListener('abort', () =>
            controller.error(new Error('aborted')));
        },
      });
      return { ok: true, body, json: async () => { throw new Error('streamed'); } };
    }
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(
      { topic: 'x', arc: '', bgmMood: '', lines: SAMPLE.lines.slice(2) }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const plan = await planWithQwen(CAPTIONS, [4, 4, 4, 4],
    { fetchFn: mock, chunkTimeoutMs: 80 });
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.i), [0, 1, 2, 3]);
  assert.equal(chats, 2); // one stall + one missing-range re-plan, no full redo
  assert.match(prompts[1], /2\. \(4\.0s\) Then one night/);
  assert.doesNotMatch(prompts[1], /PLAN THESE LINES ONLY[^\n]*\n0\./);
});

test('double generate shares one in-flight plan, both callers get progress', async () => {
  // One CPU model: two concurrent plans for the same script
  // queue inside Ollama and both crawl past their budgets.
  // The second call must join the first, not start its own.
  let chats = 0;
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chats++;
    await new Promise(r => setTimeout(r, 40));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(SAMPLE) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const seenA: number[] = [], seenB: number[] = [];
  const [a, b] = await Promise.all([
    planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock, onProgress: d => seenA.push(d) }),
    planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock, onProgress: d => seenB.push(d) }),
  ]);
  assert.equal(chats, 1);
  assert.ok(a); assert.equal(a, b);
  assert.equal(a.lines.length, 4);
  assert.equal(seenA[seenA.length - 1], 4);
  assert.equal(seenB[seenB.length - 1], 4);
  // Settled entry dropped: a later call plans again, not stuck
  // on the finished promise.
  const again = await planWithQwen(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock });
  assert.ok(again);
  assert.equal(chats, 2);
});

/* Blind round 2: script never used in brain tuning. SAMPLE plan
 * hand-written, labelled — proves application path only. */
const BLIND = [
  'The tide mill only worked when the sea remembered to return.',
  'Twice a day the great wheel woke and ground the village flour.',
  'Then the channel silted, and the wheel slowed to a stop.',
  'Children now swim where the millstones once turned.',
];
const BLIND_PLAN = {
  topic: 'Tide mill lost to silt', arc: 'rhythm to stillness to play',
  bgmMood: 'warm folk strings thinning to silence, bright at the end',
  lines: [
    { i: 0, role: 'hook', emotion: 'wonder', subject: 'tide mill', action: 'waits for returning sea', visual: 'stone mill beside a tidal channel at dawn', hero: 'Tide Mill', eyebrow: 'WHEN THE SEA RETURNS', grammar: 'subject', transition: 'cut', camera: 'push-in', cueWord: 'mill', sfx: 'water flow', bg: '#0E2233', accent: '#FFC46B' },
    { i: 1, role: 'build', emotion: 'joy', subject: 'mill wheel', action: 'grinds flour', visual: 'great wooden wheel turning, flour sacks', hero: 'The Wheel', eyebrow: 'TWICE A DAY', grammar: 'subject', transition: 'slide', camera: 'pan-right', cueWord: 'wheel', sfx: null, bg: '#173A2E', accent: '#FFE08A' },
    { i: 2, role: 'turn', emotion: 'sad', subject: 'silted channel', action: 'wheel stops', visual: 'mud-choked channel, still wheel', hero: 'The Silence', eyebrow: 'THE CHANNEL SILTED', grammar: 'subject', transition: 'dip-black', camera: 'static', cueWord: 'slowed', sfx: 'whoosh', bg: '#101820', accent: '#9FB6C9' },
    { i: 3, role: 'close', emotion: 'joy', subject: 'children swimming', action: 'swim in mill pond', visual: 'children splashing where millstones were', hero: 'New Life', eyebrow: 'WHERE STONES TURNED', grammar: 'subject', transition: 'zoom', camera: 'pull-out', cueWord: 'swim', sfx: 'water splash', bg: '#0B3049', accent: '#7FE7DC' },
  ],
};

test('blind: model BGM/SFX/art actually applied, decorative sfx dropped', async () => {
  const plan = validateModelPlan(BLIND_PLAN, BLIND, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[2].sfx, null); // whoosh decoration dropped
  const bgm = modelBgmPlan(plan, [4, 4, 4, 4]);
  assert.ok(bgm); assert.equal(bgm.sections.length, 4);
  assert.match(bgm.reason, /warm folk/);
  assert.equal(bgm.sections[2].emotion, 'sad');
  // Beyond-library illustration orchestration (mock draw).
  const drawn: string[] = [];
  const art = await illustrateMissingSubjects(plan, {
    known: (subject) => subject === 'mill wheel',
    draw: async (prompt) => { drawn.push(prompt); return { imageUrl: 'data:image/svg+xml,x', label: prompt.slice(0, 30) }; },
  });
  assert.equal(drawn.length, 3); // known subject skipped
  assert.ok(art[0] && art[2] && art[3] && !art[1]);
  const input = BLIND.map(c => scene(c));
  const directed = enhanceGeneratedScenes(input, '16:9', { modelPlan: plan, modelArt: art });
  assert.equal(directed.bgmPlan?.trackId, bgm.trackId);
  const subj = (s: Scene) => s.elements.find(e => e.label.startsWith('Director subject'));
  assert.match(subj(directed.scenes[0])?.label ?? '', /Director subject visual/);
  assert.equal((subj(directed.scenes[0]) as any)?.soundFx?.preset, 'pro-water-flow');
  assert.equal((subj(directed.scenes[2]) as any)?.soundFx, undefined); // model null/decorative = no sfx
  assert.equal((subj(directed.scenes[3]) as any)?.soundFx?.preset, 'pro-water-splash');
  directed.scenes.forEach((s, i) => { assert.equal(s.caption, BLIND[i]); assert.equal(s.duration, 4); });
});

test('validation repairs: unspoken cue, unreadable accent, repeated bg', () => {
  const plan = validateModelPlan({ topic: 'x', arc: 'y', bgmMood: 'z', lines: [
    { i: 0, role: 'hook', emotion: 'calm', subject: 'tide mill', action: 'waits', visual: 'mill', hero: 'Tide Mill', eyebrow: 'A', grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'zebra', sfx: null, bg: '#102030', accent: '#122232' },
    { i: 1, role: 'build', emotion: 'calm', subject: 'wheel', action: 'turns', visual: 'wheel', hero: 'Wheel', eyebrow: 'B', grammar: 'comparison', transition: 'cut', camera: 'static', cueWord: 'wheel', sfx: null, bg: '#102030', accent: '#FFCC66' },
  ] }, BLIND.slice(0, 2), 'sample');
  assert.ok(plan);
  assert.notEqual(plan.lines[0].cueWord, 'zebra');
  assert.equal(plan.lines[0].accent, null);
  assert.equal(plan.lines[1].bg, null);
  assert.equal(plan.lines[1].grammar, 'subject'); // no comparison in caption
});

test('extractPlanJson survives think tags and code fences', () => {
  const wrapped = `<think>planning…</think>\n\`\`\`json\n${JSON.stringify(SAMPLE)}\n\`\`\``;
  const plan = validateModelPlan(extractPlanJson(wrapped), CAPTIONS, 'sample');
  assert.ok(plan); assert.equal(plan.lines.length, 4);
  assert.equal(extractPlanJson('no json here'), null);
  assert.equal(extractPlanJson(''), null);
});

test('long script prompt stays bounded with opening/window/closing', () => {
  const many = Array.from({ length: 240 }, (_, i) => `Line number ${i} about the long river journey home.`);
  const prompt = planPrompt(many, many.map(() => 4), 120, 130);
  assert.ok(prompt.length < 6000, `prompt ${prompt.length} chars`);
  assert.match(prompt, /240 lines total/);
  assert.match(prompt, /0\. \(4\.0s\) Line number 0/); // opening
  assert.match(prompt, /125\. \(4\.0s\) Line number 125/); // window
  assert.match(prompt, /239\. \(4\.0s\) Line number 239/); // closing
  assert.doesNotMatch(prompt, /Line number 60 /); // middle omitted
});

test('partial chunk failure keeps finished direction, cached for resume', async () => {
  const captions = Array.from({ length: 15 }, (_, i) => `Scene ${i} the keeper watches the harbour light.`);
  let calls = 0;
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    calls++;
    if (calls > 1) return { ok: false, json: async () => ({}) };
    const lines = Array.from({ length: 10 }, (_, i) => ({ ...SAMPLE.lines[i % 4], i }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const plan = await planWithQwen(captions, captions.map(() => 4), { fetchFn: mock });
  assert.ok(plan); assert.equal(plan.lines.length, 10); // first chunk kept
});

test('repairs: duplicate eyebrow, numberless data, all-static camera stays static', () => {
  const caps = Array.from({ length: 8 }, (_, i) => 'The harbour light turns slowly toward home.');
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: caps.map((_, i) => ({
    i, role: 'build', emotion: 'calm', subject: 'harbour light', action: 'turns', visual: 'light',
    hero: 'Harbour Light', eyebrow: 'THE HARBOUR', grammar: i === 0 ? 'data' : 'subject',
    transition: 'cut', camera: 'static', cueWord: 'harbour', sfx: null, bg: null, accent: null,
  })) }, caps, 'sample');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'subject'); // no number spoken
  assert.equal(plan.lines[1].eyebrow, ''); // duplicate dropped
  assert.ok(plan.lines.every(l => l.camera === 'static')); // no forced push/pull invented
});

/* Blind round 3: new script (salt pans), sample plan labelled. */
test('blind: chunk failure keeps later chunks; thin chunk retries', async () => {
  const captions = Array.from({ length: 25 }, (_, i) => `Salt pan scene ${i} the white fields shimmer at noon.`);
  let calls = 0;
  const mock = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    calls++;
    const body = JSON.parse(init.body);
    const user = body.messages[1].content as string;
    if (user.includes('Plan ONLY lines 10 to 19')) return { ok: false, json: async () => ({}) };
    const from = user.includes('lines 20 to 24') ? 20 : 0;
    const count = from === 20 ? 5 : 10;
    // First chunk first attempt returns only 2 lines (thin) -> retry.
    const n = from === 0 && calls === 1 ? 2 : count;
    const lines = Array.from({ length: n }, (_, k) => ({ ...SAMPLE.lines[k % 4], i: from + k }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const plan = await planWithQwen(captions, captions.map(() => 4), { fetchFn: mock });
  assert.ok(plan);
  assert.equal(plan.lines.length, 15); // 0-9 (after retry) + 20-24, middle gap falls back
  assert.ok(plan.lines.some(l => l.i === 24));
});

test('blind: dedupe art, BGM covers partial plan, run repairs, aspect prompt', async () => {
  const caps = [
    'A dog waited by the salt pan gate every dawn.',
    'The dog watched the workers rake the white crust.',
    'At noon the dog slept in the thin shade.',
    'Then rain erased the pans in one grey hour.',
  ];
  const plan = validateModelPlan({ topic: 'dog at salt pans', arc: 'wait to loss', bgmMood: 'dry strings', lines: caps.map((_, i) => ({
    i, role: 'build', emotion: i === 3 ? 'sad' : 'calm', subject: 'dog', action: 'waits',
    visual: i < 3 ? 'a dog sitting by a salt pan gate' : 'rain over white salt pans',
    hero: '', eyebrow: `PART ${i}`, grammar: 'subject', transition: 'dissolve',
    camera: 'push-in', cueWord: i === 3 ? 'rain' : 'dog', sfx: 'sound effect', bg: null, accent: null,
  })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].hero, 'dog'); // subject fallback hero
  assert.equal(plan.lines[0].sfx, null); // generic sfx dropped
  assert.equal(plan.lines[2].transition, 'cut'); // dissolve banned outright, not just broken up
  assert.equal(plan.lines[2].camera, 'static'); // third moving scene rests (rest budget)
  assert.equal(plan.lines[3].camera, 'push-in'); // a rested scene may move again
  let draws = 0;
  const art = await illustrateMissingSubjects(plan, {
    known: () => false,
    draw: async () => { draws++; return { imageUrl: 'data:image/svg+xml,x', label: 'dog' }; },
  });
  assert.equal(draws, 2); // one dog drawing reused x3 + rain
  assert.ok(art[0] && art[1] && art[2] && art[3]);
  // Partial plan BGM: only lines 1 and 3 known, still full cover.
  const partial = { ...plan, lines: [plan.lines[1], plan.lines[3]] };
  const bgm = modelBgmPlan(partial, [4, 4, 4, 4]);
  assert.ok(bgm);
  assert.equal(bgm.sections[0].fromSec, 0);
  assert.equal(bgm.sections[bgm.sections.length - 1].toSec, 16);
  assert.match(planPrompt(caps, [4, 4, 4, 4], 0, 4, '9:16'), /vertical/);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '9:16', { modelPlan: plan, modelArt: art });
  assert.equal(directed.modelUsed, 'sample-labelled');
  directed.scenes.forEach((sc, i) => { assert.equal(sc.caption, caps[i]); assert.equal(sc.duration, 4); });
});

test('partial plan: honest coverage, cached resume plans only missing lines', async () => {
  const captions = Array.from({ length: 15 }, (_, i) => `Resume scene ${i} the keeper watches the harbour light.`);
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  let chatCalls = 0; const prompts: string[] = [];
  const flaky = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chatCalls++; prompts.push(JSON.parse(init.body).messages[1].content);
    if (chatCalls > 1) return { ok: false, status: 500, json: async () => ({}) };
    const lines = Array.from({ length: 10 }, (_, i) => ({ ...SAMPLE.lines[i % 4], i }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const first = await resolveQwenPlan(captions, captions.map(() => 4), { fetchFn: flaky });
  assert.ok(first.plan); assert.equal(first.plan.lines.length, 10);
  // Toast must not claim full direction for a partial plan.
  assert.match(qwenPlanCoverageMessage(first.plan, 15, false), /only 10 of 15 lines.*brain directing the other 5/);
  assert.match(qwenPlanCoverageMessage({ ...first.plan, lines: [...first.plan.lines, ...first.plan.lines.slice(0, 5)] }, 15, true), /cached plan directing all 15/);
  // Ollama stopped: saved partial still directs its 10 lines.
  __resetProbeCache();
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  const offline = await resolveQwenPlan(captions, captions.map(() => 4), { fetchFn: dead });
  assert.ok(offline.plan); assert.equal(offline.plan.lines.length, 10);
  assert.equal(offline.cached, true); assert.equal(offline.model, null);
  // Rebuild resumes ONLY the missing lines, not from line 0.
  chatCalls = 0; prompts.length = 0;
  const healthy = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chatCalls++; prompts.push(JSON.parse(init.body).messages[1].content);
    const lines = Array.from({ length: 5 }, (_, k) => ({ ...SAMPLE.lines[k % 4], i: 10 + k }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const second = await resolveQwenPlan(captions, captions.map(() => 4), { fetchFn: healthy });
  assert.ok(second.plan); assert.equal(second.plan.lines.length, 15);
  assert.equal(chatCalls, 1, 'one resume chunk, finished lines not re-planned');
  assert.match(prompts[0], /Plan ONLY lines 10 to 14/);
  delete (globalThis as any).localStorage;
});

test('cached plan resolves with Ollama dead (no live model needed)', async () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(SAMPLE) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const first = await resolveQwenPlan(CAPTIONS, [4, 4, 4, 4], { fetchFn: mock });
  assert.ok(first.plan); assert.equal(first.cached, false);
  __resetProbeCache();
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  const second = await resolveQwenPlan(CAPTIONS, [4, 4, 4, 4], { fetchFn: dead });
  assert.ok(second.plan); assert.equal(second.cached, true); assert.equal(second.model, null);
  assert.equal(second.plan.lines.length, 4);
  delete (globalThis as any).localStorage;
});

/* Blind round 4: monsoon ferry script, mock chunks labelled —
 * proves seam repair/cache integrity, NOT a real Qwen run. */
test('blind: chunk seams repaired, cache verified, art cap by frequency', async () => {
  const caps = Array.from({ length: 22 }, (_, i) => `Ferry scene ${i} the river rises under the wooden boat.`);
  const prompts: string[] = [];
  const mock = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    const user = JSON.parse(init.body).messages[1].content as string;
    prompts.push(user);
    const from = user.includes('lines 20 to 21') ? 20 : user.includes('lines 10 to 19') ? 10 : 0;
    const n = Math.min(10, 22 - from);
    // Every chunk restarts identically: same eyebrow/bg/dissolve —
    // seam at lines 9->10 and 19->20 must be repaired on merge.
    const lines = Array.from({ length: n }, (_, k) => ({
      i: from + k, role: 'build', emotion: 'calm', subject: 'wooden ferry', action: 'crosses',
      visual: 'wooden ferry on a wide river', hero: 'The Ferry', eyebrow: 'THE RIVER',
      grammar: 'subject', transition: 'dissolve', camera: 'push-in', cueWord: 'river',
      sfx: null, bg: '#10222E', accent: '#FFC46B',
    }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 'monsoon ferry', arc: 'crossing', bgmMood: 'rain strings', lines }) } }) };
  }) as unknown as typeof fetch;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  };
  __resetProbeCache();
  const plan = await planWithQwen(caps, caps.map(() => 4), { fetchFn: mock });
  assert.ok(plan); assert.equal(plan.lines.length, 22);
  assert.match(prompts[1], /Already decided: topic "monsoon ferry"/); // seam context sent
  for (let i = 1; i < 22; i++) {
    assert.ok(!(plan.lines[i].eyebrow && plan.lines[i].eyebrow === plan.lines[i - 1].eyebrow), `eyebrow seam ${i}`);
    assert.ok(!(plan.lines[i].bg && plan.lines[i].bg === plan.lines[i - 1].bg), `bg seam ${i}`);
  }
  assert.ok(plan.lines.some(l => l.transition === 'cut'));
  assert.ok(plan.lines.some(l => l.camera === 'static'));
  // Cache integrity: tamper stored captions -> plan refused.
  const key = [...store.keys()].find(k => k.includes('qwen-plan'))!;
  const wrapped = JSON.parse(store.get(key)!);
  wrapped.captions = caps.map(() => 'A different script entirely.');
  store.set(key, JSON.stringify(wrapped));
  __resetProbeCache();
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  const refused = await resolveQwenPlan(caps, caps.map(() => 4), { fetchFn: dead });
  assert.equal(refused.plan, null); // collision/tamper never directs
  // Art cap: frequent late subject beats one-off early subjects.
  const many = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    ...Array.from({ length: 6 }, (_, i) => ({ i, role: 'build', emotion: 'calm', subject: `rare${i}`, action: 'x', visual: `rare subject ${i}`, hero: 'Rare', eyebrow: `P${i}`, grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'river', sfx: null, bg: null, accent: null })),
    ...Array.from({ length: 4 }, (_, k) => ({ i: 6 + k, role: 'build', emotion: 'calm', subject: 'ferry dog', action: 'waits', visual: 'dog on ferry deck', hero: 'Ferry Dog', eyebrow: `D${k}`, grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'river', sfx: null, bg: null, accent: null })),
  ] }, caps.slice(0, 10), 'sample-labelled');
  assert.ok(many);
  const art = await illustrateMissingSubjects(many, {
    known: () => false, cap: 3,
    draw: async (prompt) => ({ imageUrl: 'data:image/svg+xml,x', label: prompt.slice(0, 40) }),
  });
  assert.ok(art[6] && art[9], 'frequent subject illustrated despite late start');
  assert.equal(Object.keys(art).length, 6); // dog x4 + 2 rare
  delete (globalThis as any).localStorage;
});

test('blind: model grammar content composes comparison/data/list/map/typography', () => {
  // Blind script, sample plan hand-written + labelled: proves
  // application path only, NOT a real Qwen run (no Ollama here).
  const caps = [
    'The old ferry took an hour, the new bridge takes six minutes.',
    'Only 18 percent of the wells still hold water in May.',
    'Bring rope, a lantern and dry matches for the crossing.',
    'The trail ends at the salt pans beyond the river.',
    'Some debts are paid in silence, not money.',
    'A comparison with no sides and a chart with no number.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', visual: 'x', eyebrow: 'E', transition: 'cut', camera: 'static', sfx: null, bg: null, accent: null };
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { ...base, i: 0, subject: 'ferry and bridge', hero: 'Six Minutes', grammar: 'comparison', cueWord: 'bridge', left: 'old ferry', right: 'new bridge', value: null, items: [] },
    { ...base, i: 1, subject: 'wells in May', hero: '18 Percent', grammar: 'data', cueWord: 'percent', left: null, right: null, value: '18%', items: [] },
    { ...base, i: 2, subject: 'crossing kit', hero: 'The Kit', grammar: 'list', cueWord: 'rope', left: null, right: null, value: null, items: ['rope', 'lantern', 'dry matches'] },
    { ...base, i: 3, subject: 'salt pans', hero: 'Salt Pans', grammar: 'map', cueWord: 'trail', left: null, right: null, value: null, items: [] },
    { ...base, i: 4, subject: 'silence', hero: 'In Silence', grammar: 'typography', cueWord: 'silence', left: null, right: null, value: null, items: [] },
    { ...base, i: 5, subject: 'nothing', hero: 'Nothing', grammar: 'comparison', cueWord: 'comparison', left: null, right: null, value: '99%', items: [] },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.grammar),
    ['comparison', 'data', 'list', 'map', 'typography', 'subject']); // sideless comparison repaired
  assert.equal(plan.lines[5].value, null); // invented number dropped with grammar
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const labels = directed.scenes.map(s => s.elements.map(e => e.label).join(' | '));
  assert.match(labels[0], /comparison/);
  assert.match(labels[1], /model data: 18%/);
  assert.match(labels[2], /model list: rope, lantern, dry matches/);
  assert.match(labels[3], /model map/);
  assert.doesNotMatch(labels[4], /Director subject visual/); // typography: no literal subject stacked
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

/* Blind round 5: seed-vault script, mock Ollama labelled —
 * proves never-throw fallback + trained-model preference +
 * honest data grammar, NOT a real Qwen run (no Ollama here). */
test('blind: malformed model body falls back, tuned model preferred, data bar honest', async () => {
  const caps = [
    'Inside the mountain, a vault keeps seeds from every valley.',
    'The shelves hold 40 percent of the crops the region once grew.',
    'Its coldest room sits 120 metres under solid rock.',
  ];
  const { modelGrammarSvg } = await import('./qwenModel');
  // Probe prefers a future Kinocraft fine-tune over base qwen3:4b.
  const tags = (async () => ({ ok: true, json: async () => ({ models: [
    { name: 'qwen3:4b', size: 2_500_000_000 },
    { name: 'qwen3-kinocraft:latest', size: 2_500_000_000 },
    { name: 'qwen3:4b-cloud', size: 2_500_000_000, remote_host: 'x' },
  ] }) })) as unknown as typeof fetch;
  __resetProbeCache();
  assert.equal(await probeQwen(tags), 'qwen3-kinocraft:latest');
  // Malformed JSON body: planWithQwen must return null, not throw.
  const broken = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: async () => { throw new Error('truncated body'); } };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  assert.equal(await planWithQwen(caps, [4, 4, 4], { fetchFn: broken }), null);
  const plan = validateModelPlan({ topic: 'seed vault', arc: 'keeping', bgmMood: 'cold strings', lines: [
    { i: 1, role: 'build', emotion: 'wonder', subject: 'seed shelves', action: 'hold', visual: 'shelves of seed jars', hero: '40 Percent', eyebrow: 'THE SHELVES', grammar: 'data', transition: 'cut', camera: 'static', cueWord: 'percent', sfx: null, bg: null, accent: null, left: null, right: null, value: '40%', items: [] },
    { i: 2, role: 'build', emotion: 'calm', subject: 'coldest room under rock', action: 'sits', visual: 'room deep in mountain', hero: '120 Metres', eyebrow: 'UNDER ROCK', grammar: 'data', transition: 'cut', camera: 'static', cueWord: 'metres', sfx: null, bg: null, accent: null, left: null, right: null, value: '120 metres', items: [] },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  const pct = decodeURIComponent(modelGrammarSvg(plan.lines[0], '#FFC46B', '#A8E4FF')!);
  assert.match(pct, /width="28\.8"/); // 40% of the 72-unit track
  const metres = decodeURIComponent(modelGrammarSvg(plan.lines[1], '#FFC46B', '#A8E4FF')!);
  assert.doesNotMatch(metres, /width="72"/); // no invented proportion bar
  assert.match(metres, /120 metres/);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

/* Blind round 6: river/train script, sample plan hand-written +
 * labelled — application path only, NOT a real Qwen run. */
test('blind: comparison sized by spoken measures, static honoured, subject lands on cue', () => {
  const caps = [
    'The night train crawls 40 kilometres while the river runs 160 kilometres to the sea.',
    'After the funeral, the house kept its silence all winter.',
    'Nobody noticed the small brass key under the mat.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', visual: 'x', eyebrow: 'E', transition: 'cut', sfx: null, bg: null, accent: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { ...base, i: 0, subject: 'train and river', hero: 'The River Wins', grammar: 'comparison', camera: 'pan-right', cueWord: 'river', left: 'night train', right: 'river', leftValue: '40 kilometres', rightValue: '160 kilometres' },
    { ...base, i: 1, emotion: 'sad', subject: 'silent house', hero: 'The Silence', grammar: 'subject', camera: 'static', cueWord: 'silence', left: null, right: null, leftValue: null, rightValue: null },
    { ...base, i: 2, subject: 'brass key', visual: 'small brass key under a mat', hero: 'The Key', grammar: 'subject', camera: 'push-in', cueWord: 'key', left: null, right: null, leftValue: null, rightValue: null },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(modelComparisonRatio(plan.lines[0]), 0.25); // 40km vs 160km
  assert.equal(modelComparisonRatio({ ...plan.lines[0], leftValue: 'an hour', rightValue: 'six minutes' }), 10);
  assert.equal(modelComparisonRatio({ ...plan.lines[0], leftValue: '40 kilometres', rightValue: 'six minutes' }), 1); // unlike units: honest equal
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const cmpEls = directed.scenes[0].elements.filter(e => e.type === 'image' && /Director subject visual/.test(e.label));
  if (cmpEls.length === 2) assert.ok(cmpEls[1].width > cmpEls[0].width, 'river side drawn bigger');
  else assert.match(directed.scenes[0].elements.map(e => e.label).join('|'), /comparison/);
  // Model stillness is a decision: static camera stays static.
  assert.equal((directed.scenes[1].cameraMotion as any)?.enabled, false);
  // Subject lands on its spoken cue word, not fixed 0.15s.
  const subj = directed.scenes[2].elements.find(e => e.label.startsWith('Director subject'));
  assert.ok(subj && (subj.delay ?? 0) > 1, `subject delay ${subj?.delay} should wait for "key"`);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

/* Blind round 7: night-market/glacier script, sample plan
 * hand-written + labelled — application path only, NOT a real
 * Qwen run (no Ollama in this environment). */
test('blind: invented grammar content repaired, cached art survives reload', async () => {
  const { cachedModelArt } = await import('./qwenModel');
  const caps = [
    'The glacier retreated 180 metres in a single summer.',
    'Porters carried tea, salt and batteries up the pass.',
    'The old rope bridge swayed above the gorge at dawn.',
    'A dog slept beside the night market stalls.',
    'The same dog followed the lantern seller home.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut', camera: 'static', sfx: null, bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    // Invented percent from a metres line: data must fall back.
    { ...base, i: 0, subject: 'glacier', visual: 'ice wall', hero: '180 Metres', grammar: 'data', cueWord: 'glacier', value: '18%', bg: '#FFF6D8', sfx: 'explosion' },
    // One invented list item filtered, grounded two remain.
    { ...base, i: 1, subject: 'porter kit', visual: 'packs', hero: 'The Load', grammar: 'list', cueWord: 'tea', items: ['tea', 'salt', 'rocket fuel'] },
    // Comparison sides grounded, measures invented: dropped.
    { ...base, i: 2, subject: 'rope bridge', visual: 'bridge over gorge', hero: 'The Crossing', grammar: 'comparison', cueWord: 'bridge', left: 'rope bridge', right: 'gorge', leftValue: 'ten hours', rightValue: 'two minutes', sfx: 'wind' },
    { ...base, i: 3, subject: 'dog', visual: 'a dog sleeping by market stalls', hero: 'The Dog', grammar: 'subject', cueWord: 'dog' },
    { ...base, i: 4, subject: 'dog', visual: 'a dog sleeping by market stalls', hero: 'Following Home', grammar: 'subject', cueWord: 'dog' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'subject'); // 18% invented from 180 metres
  assert.equal(plan.lines[0].value, null);
  assert.equal(plan.lines[0].bg, null); // near-white bg would hide white type
  assert.equal(plan.lines[0].sfx, null); // no explosion in this line
  assert.deepEqual(plan.lines[1].items, ['tea', 'salt']); // rocket fuel invented
  assert.equal(plan.lines[2].grammar, 'comparison');
  assert.equal(plan.lines[2].leftValue, null); // ten hours never spoken
  assert.equal(plan.lines[2].rightValue, null);
  assert.equal(modelComparisonRatio(plan.lines[2]), 1); // honest equal, no invented proportion
  // Cached art: drawn once, then read back synchronously with
  // no live model (reload / Ollama stopped keeps the dog).
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  let draws = 0;
  const art = await illustrateMissingSubjects(plan, {
    known: () => false,
    draw: async () => { draws++; return { imageUrl: 'data:image/svg+xml,%3Csvg/%3E', label: 'market dog' }; },
  });
  // List lines are never illustrated; comparison SIDES are
  // (each side is displayed art), subject dog drawn once.
  assert.ok(art[3] && art[4] && !art[1] && art[2]?.left && art[2]?.right);
  const reloaded = cachedModelArt(plan);
  assert.equal(reloaded[3]?.label, 'market dog');
  assert.equal(reloaded[4]?.label, 'market dog');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan, modelArt: reloaded });
  assert.match(directed.scenes[3].elements.map(e => e.label).join('|'), /market dog/);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
  delete (globalThis as any).localStorage;
});

/* Blind round 8: harbour script, sample plan hand-written +
 * labelled — application path only, NOT a real Qwen run. */
test('blind: model grammar wins over brain, chunk retry/deadline/404/draw-timeout bounded', async () => {
  const caps = [
    'A whale outweighs a bus, yet the ferry carries both across the harbour.',
    'Only 18 percent of the boats returned to the harbour in May.',
    'The harbour bell rang over the water at dawn.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut', camera: 'static', sfx: null, bg: null, accent: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { ...base, i: 0, subject: 'ferry and whale', visual: 'ferry beside a whale', hero: 'The Ferry', grammar: 'comparison', cueWord: 'ferry', left: 'ferry', right: 'whale' },
    { ...base, i: 1, subject: 'boats in May', visual: 'boats in harbour', hero: '18 Percent', grammar: 'data', cueWord: 'percent', value: '18%', left: null, right: null },
    { ...base, i: 2, subject: 'harbour bell', visual: 'bell over water', hero: 'The Bell', grammar: 'subject', cueWord: 'bell', left: null, right: null },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const cmpText = directed.scenes[0].elements.map(e => `${e.label} ${e.text ?? ''}`).join(' | ');
  assert.match(cmpText, /[Ff]erry/);
  assert.doesNotMatch(cmpText, /comparison.*[Bb]us|[Bb]us.*comparison/); // brain sides do not override model
  const dataLabels = directed.scenes[1].elements.map(e => e.label).join(' | ');
  assert.match(dataLabels, /model data: 18%/);
  assert.doesNotMatch(dataLabels, /motion graphic|relation/); // no brain stack on model grammar
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));

  // Chunk retry: first reply echoes out-of-chunk lines + 1 real
  // line; the cooler retry plans the whole chunk and must win.
  const many = Array.from({ length: 12 }, (_, i) => `Harbour line number ${i} about the tide.`);
  const line = (i: number) => ({ i, role: 'build', emotion: 'calm', subject: 'tide', action: 'moves', visual: 'tide water', hero: 'The Tide', eyebrow: `E${i}`, grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'tide', sfx: null, bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] });
  let chatCalls = 0;
  const echoMock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chatCalls++;
    const lines = chatCalls === 1 ? [line(0), line(10), line(11)]
      : chatCalls === 2 ? Array.from({ length: 10 }, (_, i) => line(i))
      : [line(10), line(11)];
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const replanned = await planWithQwen(many, many.map(() => 4), { fetchFn: echoMock });
  assert.ok(replanned);
  assert.equal(replanned.lines.length, 12); // retry coverage won, not the echo

  // Deadline: a hung model returns brain fallback, not a hang.
  const hangMock = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const t0 = Date.now();
  assert.equal(await planWithQwen(caps, [4, 4, 4], { fetchFn: hangMock, deadlineMs: 60 }), null);
  assert.ok(Date.now() - t0 < 5000, 'deadline bounded the wait');

  // 404 (model gone) stops after one call, not every chunk.
  let goneCalls = 0;
  const goneMock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    goneCalls++;
    return { ok: false, status: 404, json: async () => ({}) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  assert.equal(await planWithQwen(many, many.map(() => 4), { fetchFn: goneMock }), null);
  assert.equal(goneCalls, 1);

  // Hung illustration draw times out to brain fallback.
  const dogPlan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { ...base, i: 0, subject: 'dog', visual: 'a dog by the harbour', hero: 'The Dog', grammar: 'subject', cueWord: 'dog', left: null, right: null },
  ] }, ['A dog waited by the harbour.'], 'sample-labelled');
  assert.ok(dogPlan);
  const artProgress: [number, number][] = [];
  const art = await illustrateMissingSubjects(dogPlan, {
    known: () => false, drawTimeoutMs: 30,
    draw: () => new Promise(() => { /* never resolves */ }),
    onProgress: (d, t) => artProgress.push([d, t]),
  });
  assert.deepEqual(art, {});
  // Stage reported before the first (hung) draw, not only after
  // it: otherwise the progress bar lingers at the plan's 12/12.
  assert.deepEqual(artProgress[0], [0, 1]);
});

/* Blind round 9: kiln/ice script, sample plan hand-written +
 * labelled — application path only, NOT a real Qwen run. */
test('blind: whole-caption hero dropped, partial grounding rejected, waits bounded', async () => {
  const caps = [
    'Ice sings.',
    'The train crossed the river before dawn.',
    'Porters stacked coal beside the kiln door.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', transition: 'cut', camera: 'static', sfx: null, bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    // Hero is the whole 2-word caption; eyebrow repeats hero.
    { ...base, i: 0, subject: 'singing ice', visual: 'cracks of light in ice', hero: 'Ice Sings', eyebrow: 'ICE SINGS', grammar: 'subject', cueWord: 'ice' },
    // One stem grounded each, invented modifiers: not grounded.
    { ...base, i: 1, subject: 'train and river', visual: 'train over river', hero: 'The Crossing', eyebrow: 'BEFORE DAWN', grammar: 'comparison', cueWord: 'train', left: 'steam train', right: 'river boat' },
    { ...base, i: 2, subject: 'kiln door', visual: 'coal by a kiln', hero: 'The Kiln', eyebrow: 'THE KILN', grammar: 'list', cueWord: 'coal', items: ['coal', 'steam coal', 'kiln door'] },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.notEqual(plan.lines[0].hero.toLowerCase(), 'ice sings'); // caption not duplicated as type
  assert.equal(plan.lines[0].eyebrow, ''); // eyebrow repeating hero dropped
  assert.equal(plan.lines[1].grammar, 'subject'); // steam/boat invented
  assert.deepEqual(plan.lines[2].items, ['coal', 'kiln door']); // steam coal filtered
  assert.equal(plan.lines[2].eyebrow, ''); // eyebrow == hero
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));

  // A small renamed copy must not outrank the real 4B base.
  const tags = (async () => ({ ok: true, json: async () => ({ models: [
    { name: 'qwen3:4b', size: 2_500_000_000 },
    { name: 'qwen3-kinocraft-tiny:latest', size: 300_000_000 },
  ] }) })) as unknown as typeof fetch;
  __resetProbeCache();
  assert.equal(await probeQwen(tags), 'qwen3:4b');

  // Headers arrive, body stalls: deadline still bounds the wait.
  const stallMock = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: () => new Promise((_, reject) =>
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const t0 = Date.now();
  assert.equal(await planWithQwen(caps, [4, 4, 4], { fetchFn: stallMock, deadlineMs: 60 }), null);
  assert.ok(Date.now() - t0 < 5000, 'stalled body bounded by deadline');

  // One hung draw must not queue the rest behind the same CPU.
  const artPlan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [0, 1, 2].map(i => ({
    ...base, i, subject: `thing ${i}`, visual: `unknown subject number ${i}`, hero: 'Thing',
    eyebrow: `E${i}`, grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase().replace(/[^a-z]/g, ''),
  })) }, caps, 'sample-labelled');
  assert.ok(artPlan);
  let drawCalls = 0;
  const art = await illustrateMissingSubjects(artPlan, {
    known: () => false, drawTimeoutMs: 30,
    draw: () => { drawCalls++; return new Promise(() => { /* hung CPU */ }); },
  });
  assert.deepEqual(art, {});
  assert.equal(drawCalls, 1); // no pile-up behind the orphaned call
});

/* Blind round 10: cable-car numbers script, sample plan
 * hand-written + labelled — application path only, NOT a real
 * Qwen run. Model decisions the brain used to override. */
test('blind: model static/emotion/typography win over brain structure', () => {
  const caps = [
    'The cable car climbed 200 metres above the gorge.',
    'At 600 metres the wind took the roof tiles one by one.',
    'By 900 metres only the bell rope still moved.',
    'She waited in the silence for an answer.',
  ];
  const base = { role: 'build', emotion: 'sad', subject: 'cable car', action: 'climbs',
    visual: 'cable car over a gorge', hero: 'The Climb', grammar: 'subject',
    transition: 'cut', camera: 'static', cueWord: 'metres', sfx: null,
    accent: '#FFB35C', left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'climb', arc: 'grief', bgmMood: 'sparse piano', lines: [
    { ...base, i: 0, eyebrow: 'STAGE ONE', bg: '#101820' },
    { ...base, i: 1, eyebrow: 'STAGE TWO', bg: '#16222E' },
    { ...base, i: 2, eyebrow: 'STAGE THREE', bg: '#0A0F16' },
    { ...base, i: 3, grammar: 'typography', hero: 'Silence', subject: 'silence',
      visual: '', cueWord: 'silence', eyebrow: 'THE WAIT', bg: '#14202C' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
  // Measured-descent structure must not tilt a model-static scene.
  for (let i = 0; i < 3; i++)
    assert.equal((directed.scenes[i] as any).cameraMotion.enabled, false, `scene ${i} stays static`);
  // Sad model emotion paces motion: no urgent zoom-in entrance.
  const subj0 = directed.scenes[0].elements.find(e => e.label.startsWith('Director subject'));
  assert.ok(subj0); assert.notEqual(subj0.animation, 'zoom-in');
  // Typography grammar: type in the central band, not a side column.
  const head = directed.scenes[3].elements.find(e => e.label === 'Director headline');
  assert.ok(head); assert.ok(head.width >= 70 && head.y >= 38, `central type band ${head.x},${head.y},${head.width}`);
  // Brain-only path unchanged: numbers script still tilts.
  const brainOnly = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', {});
  assert.equal((brainOnly.scenes[0] as any).cameraMotion.enabled, true);
});

/* Blind round: orchid glasshouse script, sample plan hand-written
 * + labelled — application path only, NOT a real Qwen run.
 * Invented figures in type, stopword cue, weak contrast, and a
 * cached base plan blocking the future tuned model. */
test('blind: invented figures/stopword cue/contrast repaired; tuned model re-plans cached script', async () => {
  const caps = [
    'The orchid keeper misted forty seedlings before dawn.',
    'A moth found the warm lamp and circled it twice.',
    'By noon the glass roof dripped onto the stone path.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'tends', grammar: 'subject',
    transition: 'cut', camera: 'push-in', sfx: null,
    left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'glasshouse', arc: 'dawn to noon', bgmMood: 'soft strings', lines: [
    { ...base, i: 0, subject: 'orchid seedlings', visual: 'rows of orchid seedlings in mist',
      hero: '90 Seedlings', eyebrow: 'DAY 12', cueWord: 'seedlings', bg: '#999999', accent: '#FFD35C' },
    { ...base, i: 1, subject: 'moth and lamp', visual: 'a moth circling a warm lamp',
      hero: 'The Moth', eyebrow: 'THE LAMP', cueWord: 'the', bg: '#14202C', accent: '#2A3A4A' },
    { ...base, i: 2, subject: 'glass roof', visual: 'water dripping from a glass roof',
      hero: 'Forty Drops', eyebrow: 'BY NOON', cueWord: 'dripped', bg: '#101820', accent: '#FFB35C' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.notEqual(plan.lines[0].hero, '90 Seedlings'); // invented figure never on screen
  assert.equal(plan.lines[0].eyebrow, ''); // DAY 12 never spoken
  assert.equal(plan.lines[0].bg, null); // white type on #999 is ~2.9:1, unreadable
  assert.equal(plan.lines[1].cueWord, 'moth'); // layer lands on the named thing, not "the"
  assert.equal(plan.lines[1].accent, null); // accent ~1.4:1 on its bg
  assert.notEqual(plan.lines[2].hero, 'Forty Drops'); // forty belongs to line 0, not this line
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((sc, i) => { assert.equal(sc.caption, caps[i]); assert.equal(sc.duration, 4); });

  // Cached base plan must not block the tuned model later.
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  const sampleFor = (hero: string) => ({ topic: 'glasshouse', arc: 'dawn', bgmMood: 'strings',
    lines: caps.map((c, i) => ({ ...base, i, subject: 'orchid seedlings', visual: 'seedlings in mist',
      hero, eyebrow: `PART ${i}`, cueWord: c.split(' ')[2].toLowerCase(), bg: '#101820', accent: '#FFB35C' })) });
  let tuned = false;
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: tuned
        ? [{ name: 'kinocraft-qwen3:4b', size: 2_500_000_000 }, { name: 'qwen3:4b', size: 2_500_000_000 }]
        : [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(sampleFor(tuned ? 'Tuned Hero' : 'Base Hero')) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const first = await resolveQwenPlan(caps, [4, 4, 4], { fetchFn: mock });
  assert.ok(first.plan); assert.equal(first.plan.model, 'qwen3:4b');
  assert.equal(first.plan.lines[0].hero, 'Base Hero');
  tuned = true; __resetProbeCache();
  const second = await resolveQwenPlan(caps, [4, 4, 4], { fetchFn: mock });
  assert.ok(second.plan);
  assert.equal(second.cached, false); // re-planned by the tuned copy, not stuck on base cache
  assert.equal(second.plan.model, 'kinocraft-qwen3:4b');
  assert.equal(second.plan.lines[0].hero, 'Tuned Hero');
  __resetProbeCache();
  const dead = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  const third = await resolveQwenPlan(caps, [4, 4, 4], { fetchFn: dead });
  assert.ok(third.plan); assert.equal(third.cached, true);
  assert.match(third.plan.model, /kinocraft-qwen3:4b/); // tuned cache survives Ollama stopped
  delete (globalThis as any).localStorage;
});

/* Blind round 11: axolotl/dog/ferry script, sample plan
 * hand-written + labelled — application path only, NOT a real
 * Qwen run. Setting words in the visual must not outvote the
 * named subject, generic library kinds are not "known", model
 * cuts survive self-check, and a partial tuned re-plan must not
 * replace a complete cached plan. */
test('blind: subject alone decides known/art; model cuts and full cache survive', async () => {
  const caps = [
    'The axolotl in the library tank watched the readers come and go.',
    'A loyal dog waited by the harbour gate every single morning.',
    'Ninety seedlings survived the first frost on the ridge.',
    'The ferry left before the fog lifted over the water.',
    'Nobody on the pier waved at the departing boat.',
    'By noon the harbour belonged to the silence.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'waits', grammar: 'subject',
    transition: 'cut', camera: 'static', sfx: null, accent: '#FFB35C',
    left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'waiting', arc: 'watch to silence', bgmMood: 'sparse piano', lines: [
    { ...base, i: 0, subject: 'axolotl', visual: 'an axolotl swimming in a library tank',
      hero: 'The Axolotl', eyebrow: 'THE TANK', cueWord: 'axolotl', bg: '#101820' },
    { ...base, i: 1, subject: 'dog', visual: 'a loyal dog waiting by the harbour gate',
      hero: 'The Dog', eyebrow: 'EVERY MORNING', cueWord: 'dog', bg: '#16222E' },
    { ...base, i: 2, subject: 'forty seedlings', visual: 'seedlings in frost',
      hero: '', eyebrow: 'THE RIDGE', cueWord: 'seedlings', bg: '#0A0F16' },
    { ...base, i: 3, subject: 'ferry', visual: 'ferry leaving in fog',
      hero: 'The Ferry', eyebrow: 'BEFORE THE FOG', cueWord: 'ferry', bg: '#14202C' },
    { ...base, i: 4, subject: 'boat', visual: 'boat departing the pier',
      hero: 'No Wave', eyebrow: 'THE PIER', cueWord: 'boat', bg: '#101820' },
    { ...base, i: 5, subject: 'silence', visual: '', grammar: 'typography',
      hero: 'Silence', eyebrow: 'BY NOON', cueWord: 'silence', bg: '#16222E' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  // Invented word-number must not reach the screen via the
  // subject-fallback hero either (line said ninety).
  assert.notEqual(plan.lines[2].hero, 'forty seedlings');
  // Known = the SUBJECT alone, specifically drawable. Setting
  // words in the visual (library/harbour) and generic kinds
  // (dog -> animal cat art) do not count.
  assert.equal(modelSubjectIsKnown('axolotl', subjectForCaption), false);
  assert.equal(modelSubjectIsKnown('dog', subjectForCaption), false);
  assert.equal(modelSubjectIsKnown('tide mill', subjectForCaption), false);
  assert.equal(modelSubjectIsKnown('lighthouse', subjectForCaption), true);
  const prompts: string[] = [];
  const art = await illustrateMissingSubjects(plan, {
    known: subject => modelSubjectIsKnown(subject, subjectForCaption),
    draw: async prompt => { prompts.push(prompt);
      return { imageUrl: 'data:image/svg+xml,x', label: prompt.split('Subject: ')[1]?.split('.')[0] ?? 'art' }; },
  });
  assert.ok(prompts.some(p => /axolotl/i.test(p)), 'axolotl illustrated, not library art');
  assert.ok(prompts.some(p => /\bdog\b/i.test(p)), 'dog illustrated, not generic animal');
  assert.ok(art[0] && art[1]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan, modelArt: art });
  directed.scenes.forEach((s, i) => { assert.equal(s.caption, caps[i]); assert.equal(s.duration, 4); });
  const subjLabel = (i: number) => directed.scenes[i].elements
    .find(e => e.label.startsWith('Director subject visual'))?.label ?? '';
  assert.match(subjLabel(0), /axolotl/i);
  assert.doesNotMatch(subjLabel(0), /library/i);
  // Without drawn art the setting still must not become subject.
  const noArt = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const noArtLabel = noArt.scenes[0].elements
    .find(e => e.label.startsWith('Director subject visual'))?.label ?? '';
  assert.doesNotMatch(noArtLabel, /library/i);
  // Model's deliberate sharp cuts survive the self-check.
  assert.deepEqual(directed.scenes.slice(3).map(s => s.transition), ['cut', 'cut', 'cut']);
  // List cards: ink follows the fill (dark accent, white text).
  const listSvg = decodeURIComponent(modelGrammarSvg(
    { ...plan.lines[0], grammar: 'list', items: ['rope', 'lamp'] }, '#1B2A3A', '#FFE08A') ?? '');
  assert.match(listSvg, /fill="#1B2A3A"[^>]*\/><text[^>]*fill="#FFFFFF"/);

  // Partial tuned re-plan keeps the complete cached plan.
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  let tuned = false;
  const mock = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: tuned
        ? [{ name: 'kinocraft-qwen3:4b', size: 2_500_000_000 }]
        : [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    const lines = tuned ? plan.lines.slice(0, 2) : plan.lines;
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(
      { topic: 'waiting', arc: 'watch', bgmMood: 'piano', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const first = await resolveQwenPlan(caps, caps.map(() => 4), { fetchFn: mock });
  assert.ok(first.plan); assert.equal(first.plan.lines.length, caps.length);
  tuned = true; __resetProbeCache();
  const second = await resolveQwenPlan(caps, caps.map(() => 4), { fetchFn: mock });
  assert.ok(second.plan);
  assert.equal(second.plan.lines.length, caps.length, 'partial re-plan does not shrink direction');
  assert.equal(second.cached, true);
  assert.equal(second.model, 'kinocraft-qwen3:4b', 'live model still available for illustration');
  delete (globalThis as any).localStorage;
});

/* Blind round 12: black-river/dog script, sample plan
 * hand-written + labelled — application path only, NOT a real
 * Qwen run. Negated subjects must not be drawn as present,
 * negated sounds must not play, a present subject with a
 * negated action stays, the same subject rephrased across
 * lines gets ONE drawing, and a draw timeout aborts the
 * underlying Ollama call instead of orphaning it. */
test('blind: negation honoured, subject continuity, draw abort', async () => {
  const caps = [
    'No bridge crossed the black river that winter.',
    'The ferry was not late; it left before dawn.',
    'The old dog did not bark at the gate.',
    'No bell rang from the tower that night.',
    'A loyal dog waited by the harbour gate every morning.',
    'In the rain the dogs still watched the empty road.',
  ];
  const base = { role: 'build', emotion: 'sad', action: 'waits', grammar: 'subject',
    transition: 'cut', camera: 'static', sfx: null, accent: '#FFB35C',
    left: null, right: null, leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'absence', arc: 'waiting', bgmMood: 'sparse piano', lines: [
    { ...base, i: 0, subject: 'bridge', visual: 'a bridge over a black river',
      hero: 'The Bridge', eyebrow: 'THAT WINTER', cueWord: 'bridge', bg: '#101820' },
    { ...base, i: 1, subject: 'ferry', visual: 'ferry leaving before dawn',
      hero: 'The Ferry', eyebrow: 'BEFORE DAWN', cueWord: 'ferry', bg: '#16222E' },
    { ...base, i: 2, subject: 'old dog', visual: 'an old dog at a gate',
      hero: 'The Dog', eyebrow: 'AT THE GATE', cueWord: 'dog', bg: '#0A0F16', sfx: 'dog bark' },
    { ...base, i: 3, subject: 'bell', visual: 'a bell in a tower',
      hero: 'The Bell', eyebrow: 'THAT NIGHT', cueWord: 'bell', bg: '#14202C', sfx: 'tower bell' },
    { ...base, i: 4, subject: 'loyal dog', visual: 'a loyal dog waiting by the harbour gate',
      hero: 'Every Morning', eyebrow: 'THE GATE', cueWord: 'dog', bg: '#101820' },
    { ...base, i: 5, subject: 'dogs', visual: 'dogs watching an empty road in rain',
      hero: 'The Empty Road', eyebrow: 'IN THE RAIN', cueWord: 'dogs', bg: '#16222E' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  // Absent bridge/bell: typography of absence, no drawn thing.
  assert.equal(plan.lines[0].grammar, 'typography');
  assert.equal(plan.lines[0].visual, '');
  assert.match(plan.lines[0].hero, /^No bridge$/i);
  assert.equal(plan.lines[3].grammar, 'typography');
  assert.equal(plan.lines[3].sfx, null, 'no bell rang = no bell sound');
  // Present ferry (property negated) and present dog (action
  // negated) stay subject scenes; only the bark sound drops.
  assert.equal(plan.lines[1].grammar, 'subject');
  assert.equal(plan.lines[2].grammar, 'subject');
  assert.equal(plan.lines[2].sfx, null, 'dog did not bark = no bark');
  // Bridge scene carries no director subject visual.
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => { assert.equal(s.caption, caps[i]); assert.equal(s.duration, 4); });
  const subj0 = directed.scenes[0].elements
    .find(e => e.label.startsWith('Director subject visual'));
  assert.equal(subj0, undefined, 'absent bridge is not drawn');

  // Same subject, rephrased visuals (dog/dogs, lines 2/4/5):
  // one draw, one drawing reused — continuity + cap honesty.
  const prompts: string[] = [];
  const art = await illustrateMissingSubjects(plan, {
    known: subject => modelSubjectIsKnown(subject, subjectForCaption),
    draw: async prompt => { prompts.push(prompt);
      return { imageUrl: 'data:image/svg+xml,dog', label: 'dog' }; },
  });
  assert.equal(prompts.filter(p => /dog/i.test(p)).length, 1, 'dog drawn once');
  assert.ok(art[2] && art[2] === art[4] && art[4] === art[5], 'same drawing reused');

  // Draw timeout aborts the underlying call (signal fires),
  // instead of leaving it holding the shared CPU model.
  let aborted = false;
  const hung = await illustrateMissingSubjects(plan, {
    known: () => false, cap: 1, drawTimeoutMs: 20,
    draw: (_prompt, signal) => new Promise<null>(resolve => {
      signal.addEventListener('abort', () => { aborted = true; resolve(null); });
    }),
  });
  assert.equal(aborted, true, 'timeout cancels the Ollama draw');
  assert.deepEqual(hung, {});
});

/* Blind round 12: farm script, sample plan hand-written +
 * labelled — application path only, NOT a real Qwen run. */
test('blind: comparison sides get own art, never generic animal twice', async () => {
  const { cachedModelArt } = await import('./qwenModel');
  const caps = [
    'The farm dog guarded the yard while the cart horse rested.',
    'By dawn the same dog was waiting at the gate.',
    'The horse pulled the first cart to market.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut',
    camera: 'static', sfx: null, bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'farm', arc: 'dawn', bgmMood: 'folk', lines: [
    { ...base, i: 0, subject: 'dog and horse', visual: 'dog and horse in a yard',
      hero: 'The Yard', grammar: 'comparison', cueWord: 'dog', left: 'farm dog', right: 'cart horse' },
    { ...base, i: 1, subject: 'dog', visual: 'a dog waiting at a gate',
      hero: 'The Gate', grammar: 'subject', cueWord: 'dog' },
    { ...base, i: 2, subject: 'horse', visual: 'a horse pulling a cart',
      hero: 'To Market', grammar: 'subject', cueWord: 'horse' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'comparison');
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  const prompts: string[] = [];
  const art = await illustrateMissingSubjects(plan, {
    known: subject => modelSubjectIsKnown(subject, subjectForCaption),
    draw: async prompt => { prompts.push(prompt);
      const label = /dog/i.test(prompt) ? 'farm dog' : 'cart horse';
      return { imageUrl: `data:image/svg+xml,${label}`, label }; },
  });
  // Dog and horse each drawn ONCE though each appears as a
  // comparison side AND a subject scene (continuity + cap).
  assert.equal(prompts.length, 2);
  assert.equal(art[0]?.left?.label, 'farm dog');
  assert.equal(art[0]?.right?.label, 'cart horse');
  assert.equal(art[1], art[0]?.left);
  assert.equal(art[2], art[0]?.right);
  // Cached side art survives reload / Ollama stopped.
  const reloaded = cachedModelArt(plan);
  assert.equal(reloaded[0]?.left?.label, 'farm dog');
  assert.equal(reloaded[0]?.right?.label, 'cart horse');
  delete (globalThis as any).localStorage;
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9',
    { modelPlan: plan, modelArt: art });
  const labels = directed.scenes[0].elements.map(e => e.label).join('|');
  assert.match(labels, /comparison left visual: farm dog/);
  assert.match(labels, /comparison right visual: cart horse/);
  // Without drawn art the generic 'animal' kind must NOT show
  // (same cat twice): honest labelled bars instead.
  const bare = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const bareLabels = bare.scenes[0].elements.map(e => e.label).join('|');
  assert.doesNotMatch(bareLabels, /Director comparison (left|right)( visual)?\|/);
  assert.match(bareLabels, /Director comparison: farm dog vs cart horse/);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

/* Blind round 13: marsh chapel script, sample plan hand-written
 * + labelled — application path only, NOT a real Qwen run.
 * Absence after the head word (silent / never came / stopped /
 * no one heard) kept illogical SFX and drew the absent train;
 * dog-vs-dogs drew one animal twice; "3.5 percent" data and
 * "twice as fast" measures broke on tokenising/relative words. */
test('blind: silent/never/stopped honoured, same-side and decimal repairs', () => {
  const caps = [
    'The chapel bell was silent through the whole flood.',
    'The mail train never arrived at the marsh station.',
    'Then the rain stopped and nobody heard the foghorn.',
    'The ferry was not late, and its horn sounded twice.',
    'The new skiff was twice as fast as the old skiff.',
    'Only 3.5 percent of the reed beds survived the salt.',
    'A heron is patient, but herons are also loud at dawn.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut',
    camera: 'static', bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'marsh chapel', arc: 'flood to dawn', bgmMood: 'sparse piano', lines: [
    { ...base, i: 0, subject: 'chapel bell', visual: 'a silent bell in a flooded chapel',
      hero: 'The Bell', grammar: 'subject', cueWord: 'bell', sfx: 'bell' },
    { ...base, i: 1, subject: 'mail train', visual: 'a train arriving at a marsh station',
      hero: 'The Train', grammar: 'subject', cueWord: 'train', sfx: 'train' },
    { ...base, i: 2, subject: 'rain', visual: 'rain over the marsh',
      hero: 'The Rain', grammar: 'subject', cueWord: 'rain', sfx: 'rain' },
    { ...base, i: 3, subject: 'ferry', visual: 'a ferry crossing at dawn',
      hero: 'The Ferry', grammar: 'subject', cueWord: 'ferry', sfx: 'horn' },
    { ...base, i: 4, subject: 'skiff', visual: 'two skiffs racing',
      hero: 'The Skiff', grammar: 'comparison', cueWord: 'skiff',
      left: 'new skiff', right: 'old skiff', leftValue: 'twice' },
    { ...base, i: 5, subject: 'reed beds', visual: 'reed beds in salt water',
      hero: 'Reed Beds', grammar: 'data', cueWord: 'reed', value: '3.5%' },
    { ...base, i: 6, subject: 'heron', visual: 'a heron at dawn',
      hero: 'The Heron', grammar: 'comparison', cueWord: 'heron',
      left: 'heron', right: 'herons' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  // Silent bell / stopped rain: drawn, but no sound.
  assert.equal(plan.lines[0].grammar, 'subject');
  assert.equal(plan.lines[0].sfx, null);
  assert.equal(plan.lines[2].sfx, null);
  // Train that never arrived: absent — typography, no SFX.
  assert.equal(plan.lines[1].grammar, 'typography');
  assert.equal(plan.lines[1].sfx, null);
  assert.match(plan.lines[1].hero, /No .*train/i);
  // Property negation does not silence a real horn.
  assert.equal(plan.lines[3].grammar, 'subject');
  assert.equal(plan.lines[3].sfx, 'horn');
  // Relative measure sizes the comparison; decimal data stands.
  assert.equal(plan.lines[4].grammar, 'comparison');
  assert.equal(modelComparisonRatio(plan.lines[4]), 2);
  assert.equal(plan.lines[5].grammar, 'data');
  assert.equal(plan.lines[5].value, '3.5%');
  // Same thing both sides is not a comparison.
  assert.equal(plan.lines[6].grammar, 'subject');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const anySfx = (s: Scene) => s.elements.some(e => (e as any).soundFx);
  assert.equal(anySfx(directed.scenes[0]), false, 'silent bell makes no sound');
  assert.equal(anySfx(directed.scenes[1]), false, 'absent train makes no sound');
  assert.equal(anySfx(directed.scenes[2]), false, 'stopped rain makes no sound');
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('blind: lakh/compound/month measures size comparisons by the claim', () => {
  const caps = [
    'The new tank holds five lakh litres, the old one only fifty thousand litres.',
    'A month of rain fell after a year of drought records.',
    'The walk takes twenty-five minutes, the bus takes five minutes.',
    'One hundred and twenty homes lost power, compared with forty homes last winter.',
    'The rope is three quarters of a metre, the ribbon half a metre.',
    'The field is two hectares, the garden only half an acre.',
    'The pond holds five thousand litres, not a drop more.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut',
    camera: 'static', bg: null, accent: null, value: null, items: [], sfx: null,
    grammar: 'comparison', visual: 'two things side by side', hero: 'Compare' };
  const plan = validateModelPlan({ topic: 'measures', arc: 'sizes', bgmMood: 'steady', lines: [
    { ...base, i: 0, subject: 'tank', cueWord: 'tank', left: 'new tank', right: 'old tank',
      leftValue: 'five lakh litres', rightValue: 'fifty thousand litres' },
    { ...base, i: 1, subject: 'rain', cueWord: 'rain', left: 'month of rain', right: 'year of drought',
      leftValue: 'a month', rightValue: 'a year' },
    { ...base, i: 2, subject: 'walk', cueWord: 'walk', left: 'walk', right: 'bus',
      leftValue: 'twenty-five minutes', rightValue: 'five minutes' },
    { ...base, i: 3, subject: 'homes', cueWord: 'homes', left: 'homes', right: 'winter homes',
      leftValue: 'one hundred and twenty', rightValue: 'forty' },
    { ...base, i: 4, subject: 'rope', cueWord: 'rope', left: 'rope', right: 'ribbon',
      leftValue: 'three quarters of a metre', rightValue: 'half a metre' },
    { ...base, i: 5, subject: 'field', cueWord: 'field', left: 'field', right: 'garden',
      leftValue: 'two hectares', rightValue: 'half an acre' },
    // Invented scale word: line said thousand, model wrote lakh.
    { ...base, i: 6, subject: 'pond', cueWord: 'pond', left: 'pond', right: 'drop',
      leftValue: 'five lakh litres', rightValue: null },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  const ratios = plan.lines.map(l => modelComparisonRatio(l));
  assert.equal(ratios[0], 10, 'five lakh vs fifty thousand');
  assert.ok(Math.abs(ratios[1] - 1 / 12) < 0.01, 'a month vs a year');
  assert.equal(ratios[2], 5, 'twenty-five vs five minutes');
  assert.equal(ratios[3], 3, 'one hundred and twenty vs forty');
  assert.equal(ratios[4], 1.5, 'three quarters vs half a metre');
  assert.ok(ratios[5] > 9 && ratios[5] < 10.5, 'two hectares vs half an acre');
  // The invented lakh is dropped, not drawn: honest equal sides.
  assert.equal(plan.lines[6].leftValue, null);
  assert.equal(ratios[6], 1);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

/* Blind round: orchard/ferry script, sample plan hand-written +
 * labelled — application path only, NOT a real Qwen run. */
test('blind: future content stays future, idioms present, cached art frees cap', async () => {
  const caps = [
    'No doubt the footbridge held through the winter storm.',
    'Not only the orchard survived, the bees returned too.',
    'The orchard earned more than the cart track ever did.',
    'She packed apples and honey for the market.',
    'Fifty percent of the hives were full by midsummer.',
    'Then the solar ferry reached Port Sable at last.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut',
    camera: 'static', sfx: null, bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'orchard', arc: 'storm to ferry', bgmMood: 'warm', lines: [
    { ...base, i: 0, subject: 'footbridge', visual: 'a footbridge over a swollen stream',
      hero: 'The Footbridge', grammar: 'subject', cueWord: 'footbridge' },
    { ...base, i: 1, subject: 'orchard', visual: 'orchard rows with beehives',
      hero: 'The Orchard', grammar: 'subject', cueWord: 'orchard' },
    // Right side only exists in a future line: comparison demotes.
    { ...base, i: 2, subject: 'orchard', visual: 'orchard and ferry side by side',
      hero: 'Earnings', grammar: 'comparison', cueWord: 'orchard',
      left: 'orchard', right: 'solar ferry' },
    // Future item filtered; grounded items remain a list.
    { ...base, i: 3, subject: 'market pack', visual: 'a packed crate',
      hero: 'For Market', grammar: 'list', cueWord: 'apples',
      items: ['apples', 'honey', 'solar ferry'] },
    { ...base, i: 4, subject: 'hives', visual: 'rows of hives',
      hero: 'The Hives', grammar: 'data', cueWord: 'hives', value: 'fifty percent' },
    // Place named only here grounds here; earlier map would leak.
    { ...base, i: 5, subject: 'Port Sable', visual: 'a harbour route',
      hero: 'Port Sable', grammar: 'map', cueWord: 'ferry' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  // Idiom negation presents its subject, never "No footbridge".
  assert.equal(plan.lines[0].grammar, 'subject');
  assert.equal(plan.lines[1].grammar, 'subject');
  assert.doesNotMatch(plan.lines[0].hero, /^No /);
  // Nothing from line 5 appears in lines 2-3.
  assert.equal(plan.lines[2].grammar, 'subject');
  assert.equal(plan.lines[2].right, null);
  assert.deepEqual(plan.lines[3].items, ['apples', 'honey']);
  assert.equal(plan.lines[5].grammar, 'map');
  // Word percent fills half the bar, not an empty one.
  const svg = decodeURIComponent(modelGrammarSvg(plan.lines[4], '#FFB35C', '#A8E4FF') ?? '');
  assert.match(svg, /width="36\.0"/);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));

  // Cached drawings are free: with cap 1, a cached subject must
  // not eat the slot a fresh subject needs.
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  const artPlan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { ...base, i: 0, subject: 'axolotl', visual: 'an axolotl in a tank',
      hero: 'Axolotl', grammar: 'subject', cueWord: 'axolotl' },
    { ...base, i: 1, subject: 'pangolin', visual: 'a pangolin curled in leaves',
      hero: 'Pangolin', grammar: 'subject', cueWord: 'pangolin' },
  ] }, ['The axolotl watched.', 'The pangolin slept.'], 'sample-labelled');
  assert.ok(artPlan);
  let draws = 0;
  const draw = async () => { draws++; return { imageUrl: 'data:image/svg+xml,%3Csvg/%3E', label: `drawn ${draws}` }; };
  const first = await illustrateMissingSubjects(artPlan, { known: () => false, draw, cap: 1 });
  assert.equal(draws, 1);
  assert.ok(first[0] && !first[1], 'cap 1 draws one fresh subject');
  // Second run: line 0 is cached (free), cap 1 must reach line 1.
  const second = await illustrateMissingSubjects(artPlan, { known: () => false, draw, cap: 1 });
  assert.equal(draws, 2, 'cached art does not consume the fresh-draw cap');
  assert.ok(second[0] && second[1], 'both subjects have art');
  delete (globalThis as any).localStorage;
});

test('irregular plurals ground; future subject never drawn early (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Two men lifted the gate together.',
    'Wolves moved through the pine forest.',
    'The village slept under a thin moon.',
    'Only later did the ferry reach the harbour.',
  ];
  const base = { role: 'build', emotion: 'calm', action: 'x', eyebrow: 'E', transition: 'cut',
    camera: 'static', sfx: null, bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null, items: [] };
  const plan = validateModelPlan({ topic: 'village', arc: 'night to ferry', bgmMood: 'calm', lines: [
    // Singular item over a plural line is the same thing spoken.
    { ...base, i: 0, subject: 'man', visual: 'a man lifting the gate',
      hero: 'Men', grammar: 'list', cueWord: 'men', items: ['man', 'gate'] },
    { ...base, i: 1, subject: 'wolf', visual: 'a wolf in the forest',
      hero: 'Wolves', grammar: 'list', cueWord: 'wolves', items: ['wolf', 'forest'] },
    // The ferry exists only in line 3: drawing/naming it in the
    // sleeping-village scene leaks the future. Honest typography.
    { ...base, i: 2, subject: 'ferry', visual: 'a ferry arriving at the harbour',
      hero: 'Ferry', grammar: 'subject', cueWord: 'village' },
    { ...base, i: 3, subject: 'ferry', visual: 'a ferry at the harbour',
      hero: 'Ferry', grammar: 'subject', cueWord: 'ferry' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'list');
  assert.deepEqual(plan.lines[0].items, ['man', 'gate']);
  assert.equal(plan.lines[1].grammar, 'list');
  assert.deepEqual(plan.lines[1].items, ['wolf', 'forest']);
  assert.equal(plan.lines[2].grammar, 'typography');
  assert.equal(plan.lines[2].subject, '');
  assert.equal(plan.lines[2].visual, '');
  assert.equal(plan.lines[2].hero, '');
  // Once spoken, the same subject directs normally.
  assert.equal(plan.lines[3].grammar, 'subject');
  assert.equal(plan.lines[3].subject, 'ferry');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('sfx grounded in spoken line only; crossed comparison measures uncrossed (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'The harbour was quiet long before dawn.',
    'Her hopes sank slowly that winter.',
    'The old crane lifted two tonnes, but the new crane lifts twenty tonnes.',
    'Children now swim where the millstones once turned.',
    'The ferry was not late, and its horn sounded twice.',
    'It rang twice across the frozen harbour.',
    'Unlike the old crane, which lifted two tonnes, the new crane lifts twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const plan = validateModelPlan({ topic: 'harbour cranes', arc: 'quiet to lift', bgmMood: 'sparse', lines: [
    // Model invents the bell in its own action/visual over a
    // line that says quiet: its own fields cannot ground SFX.
    { ...base, i: 0, subject: 'harbour bell', action: 'bell rings over water',
      visual: 'a bell ringing above a quiet harbour', hero: 'The Harbour',
      eyebrow: 'BEFORE DAWN', grammar: 'subject', cueWord: 'harbour', sfx: 'bell' },
    // Metaphor pictured as an anchor does not earn a splash.
    { ...base, i: 1, subject: 'anchor', action: 'anchor splashes down',
      visual: 'an anchor splashing into dark water', hero: 'Sinking Hopes',
      eyebrow: 'THAT WINTER', grammar: 'concept', cueWord: 'hopes', sfx: 'water splash' },
    // Measures grounded but assigned to the wrong sides: the
    // claim is old 2t vs new 20t (ratio 0.1), not 10.
    { ...base, i: 2, subject: 'crane', action: 'lifts', visual: 'two cranes',
      hero: 'The Cranes', eyebrow: 'THEN AND NOW', grammar: 'comparison',
      cueWord: 'crane', sfx: null, left: 'old crane', right: 'new crane',
      leftValue: 'twenty tonnes', rightValue: 'two tonnes' },
    // Natural neighbour of a spoken word still sounds.
    { ...base, i: 3, subject: 'children swimming', action: 'swim',
      visual: 'children splashing', hero: 'New Life', eyebrow: 'NOW',
      grammar: 'subject', cueWord: 'swim', sfx: 'water splash' },
    { ...base, i: 4, subject: 'ferry', action: 'crosses', visual: 'a ferry at dawn',
      hero: 'The Ferry', eyebrow: 'ON TIME', grammar: 'subject', cueWord: 'ferry', sfx: 'horn' },
    // Pronoun line: the spoken ringing grounds the bell.
    { ...base, i: 5, subject: 'chapel bell', action: 'rings', visual: 'a bell over ice',
      hero: 'The Bell', eyebrow: 'TWICE', grammar: 'subject', cueWord: 'rang', sfx: 'bell' },
    // Correctly paired measures in a fronted layout stay put.
    { ...base, i: 6, subject: 'crane', action: 'lifts', visual: 'two cranes',
      hero: 'The Cranes', eyebrow: 'UNLIKE BEFORE', grammar: 'comparison',
      cueWord: 'crane', sfx: null, left: 'new crane', right: 'old crane',
      leftValue: 'twenty tonnes', rightValue: 'two tonnes' },
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].sfx, null, 'quiet harbour earns no invented bell');
  assert.equal(plan.lines[1].sfx, null, 'metaphor anchor earns no splash');
  assert.equal(plan.lines[2].leftValue, 'two tonnes');
  assert.equal(plan.lines[2].rightValue, 'twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[2]), 0.1);
  assert.equal(plan.lines[3].sfx, 'water splash');
  assert.equal(plan.lines[4].sfx, 'horn');
  assert.equal(plan.lines[5].sfx, 'bell');
  assert.equal(plan.lines[6].leftValue, 'twenty tonnes', 'correct pairing untouched');
  assert.equal(plan.lines[6].rightValue, 'two tonnes');
  assert.equal(modelComparisonRatio(plan.lines[6]), 10);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const anySfx = (s: Scene) => s.elements.some(e => (e as any).soundFx);
  assert.equal(anySfx(directed.scenes[0]), false);
  assert.equal(anySfx(directed.scenes[1]), false);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unreal sfx silent, negated grammar content dropped, measures paired (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Imagine a bell ringing over the sleeping harbour.',
    'Tomorrow the bell will ring at dawn.',
    'Did the bell ring that night?',
    'If the rain fell, the tank would fill.',
    'The bell rang so loud it would wake the dead.',
    'Was that thunder? The rain hammered the tin roof all night.',
    'It was not a ferry but a train that crossed the causeway.',
    'The kit held no nets, only hooks and lines.',
    'The tank holds 500 litres and weighs 2 tonnes.',
    'In 2024, five percent of the wells still flowed.',
    'Only three point five percent of the wells still flow.',
    'The fare rose from ₹500 to $10 overnight.',
    'The old fare was ₹500 and the new fare is ₹1000.',
    'The rope measured 40 centimetres against the post.',
    'Twenty five percent of the roof had rusted through.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'harbour measures', arc: 'quiet to counted',
    bgmMood: 'sparse', lines: [
    line(0, { subject: 'bell', hero: 'The Bell', cueWord: 'bell', sfx: 'bell' }),
    line(1, { subject: 'bell', hero: 'The Bell', cueWord: 'bell', sfx: 'bell' }),
    line(2, { subject: 'bell', hero: 'The Bell', cueWord: 'bell', sfx: 'bell' }),
    line(3, { subject: 'rain', hero: 'The Rain', cueWord: 'rain', sfx: 'rain' }),
    // Real event; the "would" far after it must not mute it.
    line(4, { subject: 'bell', hero: 'The Bell', cueWord: 'bell', sfx: 'bell' }),
    // Question sentence, then an asserted event: rain sounds.
    line(5, { subject: 'rain', hero: 'The Rain', cueWord: 'rain', sfx: 'rain' }),
    // Absent side must not be pictured as a comparison side.
    line(6, { subject: 'train', hero: 'The Train', cueWord: 'train',
      grammar: 'comparison', left: 'ferry', right: 'train' }),
    // Absent item drops; the presented items stay a list.
    line(7, { subject: 'kit', hero: 'The Kit', cueWord: 'kit',
      grammar: 'list', items: ['nets', 'hooks', 'lines'] }),
    // Number and unit both spoken, paired with other things:
    // "500 tonnes" is a claim the line never made.
    line(8, { subject: 'tank', hero: 'The Tank', cueWord: 'tank',
      grammar: 'data', value: '500 tonnes' }),
    // A date before the measure does not poison its parse.
    line(9, { subject: 'wells', hero: 'Five Percent', cueWord: 'wells',
      grammar: 'data', value: 'five percent' }),
    line(10, { subject: 'wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'three point five percent' }),
    // Currency symbols are different families, never a ratio.
    line(11, { subject: 'fare', hero: 'The Fare', cueWord: 'fare',
      grammar: 'comparison', left: 'old fare', right: 'new fare',
      leftValue: '₹500', rightValue: '$10' }),
    // Same currency by symbol still sizes the sides.
    line(12, { subject: 'fare', hero: 'The Fare', cueWord: 'fare',
      grammar: 'comparison', left: 'old fare', right: 'new fare',
      leftValue: '₹500', rightValue: '1000 rupees' }),
    // Same unit under another spelling still grounds.
    line(13, { subject: 'rope', hero: 'The Rope', cueWord: 'rope',
      grammar: 'data', value: '40 cm' }),
    // Dropping the twenty from a compound measure is a
    // different claim, not a grounded suffix.
    line(14, { subject: 'roof', hero: 'The Roof', cueWord: 'roof',
      grammar: 'data', value: 'five percent' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  for (const i of [0, 1, 2, 3])
    assert.equal(plan.lines[i].sfx, null, `unreal event line ${i} stays silent`);
  assert.equal(plan.lines[4].sfx, 'bell', 'asserted ringing still sounds');
  assert.equal(plan.lines[5].sfx, 'rain', 'asserted rain after a question sounds');
  assert.notEqual(plan.lines[6].grammar, 'comparison', 'absent ferry is no side');
  assert.equal(plan.lines[7].grammar, 'list');
  assert.deepEqual(plan.lines[7].items, ['hooks', 'lines']);
  assert.notEqual(plan.lines[8].grammar, 'data', 'crossed number-unit demotes');
  assert.equal(plan.lines[9].grammar, 'data');
  assert.equal(plan.lines[9].value, 'five percent');
  assert.equal(plan.lines[10].grammar, 'data');
  const svg = decodeURIComponent(modelGrammarSvg(plan.lines[10], '#FFFFFF', '#888888') ?? '');
  assert.match(svg, /width="2\.5"/, 'three point five percent fills 3.5% of the bar');
  assert.equal(modelComparisonRatio(plan.lines[11]), 1, 'rupees vs dollars: honest equal');
  assert.equal(modelComparisonRatio(plan.lines[12]), 0.5, 'same currency sizes sides');
  assert.equal(plan.lines[13].grammar, 'data');
  assert.equal(plan.lines[13].value, '40 cm');
  assert.notEqual(plan.lines[14].grammar, 'data', 'compound measure cannot shrink');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const anySfx = (s: Scene) => s.elements.some(e => (e as any).soundFx);
  assert.equal(anySfx(directed.scenes[0]), false);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('absent things and non-events stay absent in every field (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'No bridge crossed the wide river.',
    'The bridge was never built over the gorge.',
    'The lighthouse had vanished from the point.',
    'The ferry failed to arrive that morning.',
    'The bell almost rang, but the rope snapped.',
    'She dreamed the thunder cracked over the hills.',
    'The rain hammered the tin roof all night.',
    'It was not a ferry but a train that crossed the causeway.',
    'The kit held no nets, only hooks and lines.',
    'The dog did not bark at the gate.',
    'The ferry was not late for the crossing.',
    'The rain nearly fell, then the clouds moved on.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'absences', arc: 'missing to present',
    bgmMood: 'sparse', lines: [
    // Subject is the present river; the absent bridge hides in
    // the visual brief and hero type.
    line(0, { subject: 'river', visual: 'a bridge over a wide river', hero: 'Bridge', cueWord: 'river' }),
    line(1, { subject: 'bridge', visual: 'a bridge over a gorge', hero: 'Bridge', cueWord: 'bridge' }),
    line(2, { subject: 'lighthouse', visual: 'a lighthouse on the point', hero: 'Lighthouse', cueWord: 'lighthouse' }),
    line(3, { subject: 'ferry', visual: 'a ferry arriving', hero: 'Ferry', cueWord: 'ferry', sfx: 'ferry horn' }),
    // The bell exists; its ringing does not.
    line(4, { subject: 'bell', visual: 'a bell', hero: 'Bell', cueWord: 'bell', sfx: 'bell' }),
    line(5, { subject: 'thunder', visual: 'thunder over hills', hero: 'Thunder', cueWord: 'thunder', sfx: 'thunder' }),
    // Asserted event still sounds.
    line(6, { subject: 'rain', visual: 'rain on a tin roof', hero: 'Rain', cueWord: 'rain', sfx: 'rain' }),
    // Presented side of a negation is not poisoned by it.
    line(7, { subject: 'train', visual: 'a train crossing a causeway', hero: 'Train', cueWord: 'train' }),
    line(8, { subject: 'kit', visual: 'nets hooks and lines', hero: 'Kit', cueWord: 'kit',
      grammar: 'list', items: ['nets', 'hooks', 'lines'] }),
    // Present subject, negated action: dog drawn, no bark.
    line(9, { subject: 'dog', visual: 'a dog at a gate', hero: 'Dog', cueWord: 'dog', sfx: 'bark' }),
    // Property negation: ferry present and audible.
    line(10, { subject: 'ferry', visual: 'a ferry crossing', hero: 'Ferry', cueWord: 'ferry', sfx: 'ferry horn' }),
    // Non-event pictured as happening in the brief.
    line(11, { subject: 'rain', visual: 'rain falling', hero: 'Rain', cueWord: 'rain', sfx: 'rain' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].visual, 'a river', 'absent bridge leaves the brief');
  assert.equal(plan.lines[0].hero, 'river', 'absent bridge leaves hero type');
  for (const i of [1, 2, 3]) {
    assert.equal(plan.lines[i].grammar, 'typography', `absent subject line ${i} is typography`);
    assert.equal(plan.lines[i].visual, '');
    assert.match(plan.lines[i].hero, /^No /);
  }
  assert.equal(plan.lines[3].sfx, null, 'ferry that failed to arrive makes no horn');
  assert.equal(plan.lines[4].grammar, 'subject', 'bell itself still drawn');
  assert.equal(plan.lines[4].sfx, null, 'almost-rang bell is silent');
  assert.equal(plan.lines[5].sfx, null, 'dreamed thunder is silent');
  assert.equal(plan.lines[6].sfx, 'rain', 'asserted rain still sounds');
  assert.equal(plan.lines[7].visual, 'a train crossing a causeway');
  assert.equal(plan.lines[7].hero, 'Train');
  assert.deepEqual(plan.lines[8].items, ['hooks', 'lines']);
  assert.equal(plan.lines[8].visual, 'a kit', 'absent nets leave the brief');
  assert.equal(plan.lines[9].grammar, 'subject');
  assert.equal(plan.lines[9].sfx, null);
  assert.equal(plan.lines[10].grammar, 'subject');
  assert.equal(plan.lines[10].sfx, 'ferry horn', 'not-late ferry still sounds');
  assert.equal(plan.lines[11].sfx, null, 'nearly-fell rain is silent');
  assert.equal(plan.lines[11].visual, 'a rain', 'non-event verb leaves the brief');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  const anySfx = (s: Scene) => s.elements.some(e => (e as any).soundFx);
  for (const i of [3, 4, 5, 9, 11])
    assert.equal(anySfx(directed.scenes[i]), false, `directed scene ${i} has no soundFx`);
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('invented names, measure qualifiers and map pins stay honest (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'The village slept under a quiet sky.',
    'More than fifty percent of the wells ran dry that summer.',
    'Nearly ninety percent of the boats came home.',
    'Mina walked to the market before dawn.',
    'The old keeper watched the harbour light.',
    'Silence settled over the frozen harbour.',
    'The ferry crossed to Port Sable before dawn.',
    'About forty percent of the orchard survived the frost.',
    'The new net held over two hundred fish, the old net barely fifty.',
    'The tower bell rang over the sleeping village.',
    'The Paris train left before dawn.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'names and bounds', arc: 'quiet to counted',
    bgmMood: 'sparse', lines: [
    // Invented landmark over a village the script never names.
    line(0, { subject: 'Paris tower', visual: 'the Eiffel Tower over Paris',
      hero: 'Paris', cueWord: 'village', sfx: 'bell' }),
    // Qualifier dropped by the model is restored.
    line(1, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    line(2, { subject: 'boats', visual: 'boats coming home', hero: 'The Boats', cueWord: 'boats',
      grammar: 'data', value: 'ninety percent' }),
    // A person is not a place to pin.
    line(3, { subject: 'Mina', visual: 'a route to the market', hero: 'Mina', cueWord: 'market',
      grammar: 'map' }),
    line(4, { subject: 'keeper', visual: 'a keeper by the light', hero: 'The Keeper',
      cueWord: 'keeper', grammar: 'map' }),
    // Neither is an abstraction.
    line(5, { subject: 'silence', visual: 'still frozen water', hero: 'Silence',
      cueWord: 'silence', grammar: 'map' }),
    // A spoken place name keeps its pin.
    line(6, { subject: 'Port Sable', visual: 'a harbour route', hero: 'Port Sable',
      cueWord: 'ferry', grammar: 'map' }),
    line(7, { subject: 'orchard', visual: 'frosted trees', hero: 'The Orchard',
      cueWord: 'orchard', grammar: 'data', value: 'forty percent' }),
    line(8, { subject: 'nets', visual: 'two nets', hero: 'The Nets', cueWord: 'net',
      grammar: 'comparison', left: 'new net', right: 'old net',
      leftValue: 'two hundred', rightValue: 'fifty' }),
    // Invented name hiding only in the brief and hero type.
    line(9, { subject: 'bell', visual: 'a bell over Paris rooftops', hero: 'Paris Bell',
      cueWord: 'bell', sfx: 'bell' }),
    // A name the line itself speaks is present, not invented.
    line(10, { subject: 'Paris train', visual: 'a train leaving Paris', hero: 'Paris Train',
      cueWord: 'train' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'typography', 'invented landmark is not drawn');
  assert.equal(plan.lines[0].subject, '');
  assert.equal(plan.lines[0].visual, '');
  assert.equal(plan.lines[0].hero, '', 'invented name leaves hero type');
  assert.equal(plan.lines[0].sfx, null);
  assert.equal(plan.lines[1].grammar, 'data');
  assert.equal(plan.lines[1].value, 'more than fifty percent', 'qualifier restored');
  const svg1 = decodeURIComponent(modelGrammarSvg(plan.lines[1], '#FFFFFF', '#888888') ?? '');
  assert.match(svg1, /width="36\.0"/, 'solid fill reaches the spoken fifty');
  assert.match(svg1, /opacity="0\.45"/, 'lighter segment carries the more-than');
  assert.equal(plan.lines[2].value, 'nearly ninety percent');
  const svg2 = decodeURIComponent(modelGrammarSvg(plan.lines[2], '#FFFFFF', '#888888') ?? '');
  assert.match(svg2, /width="57\.6"/, 'nearly: solid stops short of ninety');
  assert.match(svg2, /opacity="0\.45"/);
  assert.equal(plan.lines[3].grammar, 'subject', 'Mina is a person, not a pin');
  assert.equal(plan.lines[4].grammar, 'subject', 'keeper is a person, not a pin');
  assert.equal(plan.lines[5].grammar, 'concept', 'silence is an idea, not a pin');
  assert.equal(plan.lines[6].grammar, 'map', 'spoken place keeps its pin');
  assert.equal(plan.lines[6].subject, 'Port Sable');
  assert.equal(plan.lines[7].value, 'about forty percent');
  assert.equal(plan.lines[8].leftValue, 'over two hundred');
  assert.equal(plan.lines[8].rightValue, 'barely fifty');
  assert.equal(modelComparisonRatio(plan.lines[8]), 4, 'qualified measures still size sides');
  assert.equal(plan.lines[9].grammar, 'subject', 'bell itself still drawn');
  assert.equal(plan.lines[9].visual, 'a bell', 'invented name leaves the brief');
  assert.equal(plan.lines[9].hero, 'bell', 'invented name leaves hero type');
  assert.equal(plan.lines[9].sfx, 'bell', 'asserted ringing still sounds');
  assert.equal(plan.lines[10].grammar, 'subject');
  assert.equal(plan.lines[10].subject, 'Paris train', 'spoken name is present');
  assert.equal(plan.lines[10].visual, 'a train leaving Paris');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('ranges, signs, lowercase names, map shapes and sfx cue stay honest (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'The old harbour bell waited in the fog, and then at last it rang across the water.',
    'Between forty and fifty percent of the wells ran dry that summer.',
    'The share rose from twenty percent to fifty percent in a year.',
    'The village slept under a quiet sky.',
    'The beekeeper counted the hives at dawn.',
    'Loneliness settled over the empty station.',
    'The temperature fell to minus five degrees before dawn.',
    'More than half the wells — fifty percent of them — ran dry.',
    'The fortress guarded the river crossing.',
    'The neighbourhood woke to the sound of rain.',
    'Fifty percent of the orchard survived the frost.',
    'The cold deepened from minus five degrees to minus ten degrees.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'spans and signs', arc: 'quiet to counted',
    bgmMood: 'sparse', lines: [
    // Cue on the early subject would fire the bell before it rings.
    line(0, { subject: 'bell', visual: 'a harbour bell', hero: 'The Bell',
      cueWord: 'bell', sfx: 'bell rang' }),
    // A spoken range is the claim, not its upper endpoint.
    line(1, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    // A change keeps both ends, not only where it started.
    line(2, { subject: 'share', visual: 'a rising share', hero: 'The Share', cueWord: 'share',
      grammar: 'data', value: 'twenty percent' }),
    // Lowercase invented landmark, named in type too.
    line(3, { subject: 'paris tower', visual: 'the eiffel tower over paris',
      hero: 'Paris', eyebrow: 'PARIS', cueWord: 'village' }),
    // Unlisted profession / abstraction keep no pin.
    line(4, { subject: 'beekeeper', visual: 'hives at dawn', hero: 'The Beekeeper',
      cueWord: 'beekeeper', grammar: 'map' }),
    line(5, { subject: 'loneliness', visual: 'an empty station', hero: 'Loneliness',
      cueWord: 'loneliness', grammar: 'map' }),
    // Signed measure keeps its sign.
    line(6, { subject: 'temperature', visual: 'frost', hero: 'The Cold', cueWord: 'temperature',
      grammar: 'data', value: 'minus five degrees' }),
    // Qualifier across the clause, through "half".
    line(7, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    // Place shapes that merely look like people/ideas keep pins.
    line(8, { subject: 'fortress', visual: 'a fortress', hero: 'The Fortress',
      cueWord: 'fortress', grammar: 'map' }),
    line(9, { subject: 'neighbourhood', visual: 'a neighbourhood', hero: 'The Neighbourhood',
      cueWord: 'neighbourhood', grammar: 'map' }),
    // Digit value over a word-spoken line is the same claim.
    line(10, { subject: 'orchard', visual: 'frosted trees', hero: 'The Orchard',
      cueWord: 'orchard', grammar: 'data', value: '50 percent' }),
    // Signed span keeps both ends.
    line(11, { subject: 'cold', visual: 'deepening frost', hero: 'The Cold', cueWord: 'cold',
      grammar: 'data', value: 'minus ten degrees' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].sfx, 'bell rang');
  assert.equal(plan.lines[0].cueWord, 'rang', 'sound lands on the event verb, not the early subject');
  assert.equal(plan.lines[1].grammar, 'data', 'range data is not demoted');
  assert.equal(plan.lines[1].value, '40 to 50 percent', 'whole spoken span kept');
  const svg1 = decodeURIComponent(modelGrammarSvg(plan.lines[1], '#FFFFFF', '#888888') ?? '');
  assert.match(svg1, /width="28\.8"/, 'solid fill reaches the low end');
  assert.match(svg1, /x="42\.8"[^>]*width="7\.2"[^>]*opacity="0\.45"/, 'light segment spans to the high end');
  assert.equal(plan.lines[2].value, '20 to 50 percent', 'change keeps both ends');
  assert.equal(plan.lines[3].grammar, 'typography', 'lowercase invented landmark is not drawn');
  assert.equal(plan.lines[3].subject, '');
  assert.equal(plan.lines[3].visual, '');
  assert.equal(plan.lines[3].hero, '', 'invented name leaves hero type');
  assert.equal(plan.lines[3].eyebrow, '', 'invented name leaves eyebrow type');
  assert.equal(plan.lines[4].grammar, 'subject', 'beekeeper is a person, not a pin');
  assert.equal(plan.lines[5].grammar, 'concept', 'loneliness is an idea, not a pin');
  assert.equal(plan.lines[6].grammar, 'data');
  assert.equal(plan.lines[6].value, 'minus five degrees');
  assert.equal(plan.lines[7].value, 'more than fifty percent', 'distant qualifier restored');
  assert.equal(plan.lines[8].grammar, 'map', 'fortress is a place');
  assert.equal(plan.lines[9].grammar, 'map', 'neighbourhood is a place');
  assert.equal(plan.lines[10].grammar, 'data', 'digit value grounds on spoken words');
  assert.equal(plan.lines[10].value, '50 percent');
  assert.equal(plan.lines[11].value, '-5 to -10 degrees', 'signed span kept');
  // A positive value over a signed line is a different claim.
  const unsigned = validateModelPlan({ topic: 'x', arc: 'x', bgmMood: 'x', lines: [
    line(6, { subject: 'temperature', visual: 'frost', hero: 'The Cold',
      cueWord: 'temperature', grammar: 'data', value: 'five degrees' }),
  ] }, caps, 'sample-labelled');
  assert.equal(unsigned?.lines[0].grammar, 'subject', 'unsigned value does not ground on a signed line');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('contraction negation and dash ranges stay honest (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    "The harbour bell didn't ring that night.",
    "It wasn't a ferry but a train that crossed the river.",
    "The ferry wasn't late, and its horn sounded twice.",
    'Between 40-50 percent of the wells ran dry.',
    'The wells ran 40–50 percent dry that summer.',
    "The dog didn't bark at the gate.",
    "She couldn't hear the thunder over the rain.",
    "The bridge wasn't built until the next spring.",
    'The old crane lifted 2-3 tonnes, the new crane twenty tonnes.',
    'The walk took twenty-five minutes, the ride five minutes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'contractions and spans', arc: 'quiet to counted',
    bgmMood: 'sparse', lines: [
    // A sound that didn't happen makes no SFX; the bell is drawn.
    line(0, { subject: 'bell', visual: 'a harbour bell', hero: 'The Bell',
      cueWord: 'bell', sfx: 'bell ring' }),
    // The absent ferry is not a comparison side.
    line(1, { subject: 'train', visual: 'a train', hero: 'The Train', cueWord: 'train',
      grammar: 'comparison', left: 'ferry', right: 'train' }),
    // Property negation keeps the present ferry and its horn.
    line(2, { subject: 'ferry', visual: 'a ferry', hero: 'The Ferry', cueWord: 'ferry',
      sfx: 'horn sounded' }),
    // Endpoint value over a dash range becomes the whole span.
    line(3, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    // Dash range value is a span, never a 90% sum.
    line(4, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: '40-50 percent' }),
    line(5, { subject: 'dog', visual: 'a dog at a gate', hero: 'The Dog', cueWord: 'dog',
      sfx: 'dog bark' }),
    // Unheard thunder makes no sound.
    line(6, { subject: 'rain', visual: 'rain', hero: 'The Rain', cueWord: 'rain',
      sfx: 'thunder' }),
    // A bridge that wasn't built is absence typography.
    line(7, { subject: 'bridge', visual: 'a bridge', hero: 'The Bridge', cueWord: 'bridge' }),
    // Dash-range measure sizes by its midpoint, not its sum.
    line(8, { subject: 'crane', visual: 'cranes', hero: 'The Crane', cueWord: 'crane',
      grammar: 'comparison', left: 'old crane', right: 'new crane',
      leftValue: '2-3 tonnes', rightValue: 'twenty tonnes' }),
    // A compound number is one amount, never a range.
    line(9, { subject: 'walk', visual: 'a path', hero: 'The Walk', cueWord: 'walk',
      grammar: 'comparison', left: 'walk', right: 'ride',
      leftValue: 'twenty-five minutes', rightValue: 'five minutes' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'subject', 'bell itself still drawn');
  assert.equal(plan.lines[0].sfx, null, "didn't ring makes no sound");
  assert.equal(plan.lines[1].grammar, 'subject', "wasn't a ferry is not a side");
  assert.equal(plan.lines[2].sfx, 'horn sounded', "wasn't late keeps the horn");
  assert.equal(plan.lines[3].value, '40 to 50 percent', 'dash span kept whole');
  assert.equal(plan.lines[4].grammar, 'data');
  assert.equal(plan.lines[4].value, '40-50 percent');
  const svg4 = decodeURIComponent(modelGrammarSvg(plan.lines[4], '#FFFFFF', '#888888') ?? '');
  assert.match(svg4, /width="28\.8"/, 'solid fill reaches the low end, not 90%');
  assert.match(svg4, /x="42\.8"[^>]*width="7\.2"[^>]*opacity="0\.45"/, 'light segment spans to the high end');
  assert.equal(plan.lines[5].sfx, null, "didn't bark makes no sound");
  assert.equal(plan.lines[6].sfx, null, "couldn't hear makes no sound");
  assert.equal(plan.lines[7].grammar, 'typography', "wasn't built is absence");
  assert.equal(plan.lines[8].grammar, 'comparison');
  assert.equal(modelComparisonRatio(plan.lines[8]), 0.125, 'range midpoint sizes the side');
  assert.equal(modelComparisonRatio(plan.lines[9]), 5, 'twenty-five is one amount');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('rate/compound/fraction measures and negated measures stay honest (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'The pump moved five litres per day, the old pump ten litres per week.',
    'The cart rolled ten metres per second, the train thirty-six kilometres per hour.',
    'The plot covered one hectare, the yard five thousand square metres.',
    'The tank held two cubic metres, the bucket five hundred litres.',
    'It was not fifty percent but ninety percent of the wells that ran dry.',
    'People thought fifty percent had failed, but really ninety percent had failed.',
    'The old crane lifted not two tonnes but twenty tonnes, the new crane five tonnes.',
    'One in five wells ran dry that summer.',
    'The walk took a couple of hours, the ride thirty minutes.',
    'Three quarters of the wells ran dry, half the orchard survived.',
    'No fewer than fifty percent of the wells ran dry.',
    'The village slept under a quiet sky.',
    'One well stood in five villages that summer.',
    'The cart rolled 36 km/h, the runner 10 m/s.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'thing',
    action: '', visual: 'a thing', hero: 'The Thing', eyebrow: `PART ${i}`,
    grammar: 'subject', cueWord: caps[i].split(' ')[1].toLowerCase(), sfx: null, ...extra });
  const plan = validateModelPlan({ topic: 'rates and corrections', arc: 'counted to corrected',
    bgmMood: 'sparse', lines: [
    // A rate claim sizes by the rate, not drawn equal.
    line(0, { subject: 'pump', visual: 'pumps', hero: 'The Pumps', cueWord: 'pump',
      grammar: 'comparison', left: 'pump', right: 'old pump',
      leftValue: 'five litres per day', rightValue: 'ten litres per week' }),
    // Equal speeds in different units draw equal.
    line(1, { subject: 'cart', visual: 'a cart and train', hero: 'Speed', cueWord: 'cart',
      grammar: 'comparison', left: 'cart', right: 'train',
      leftValue: 'ten metres per second', rightValue: 'thirty-six kilometres per hour' }),
    line(2, { subject: 'plot', visual: 'plots of land', hero: 'The Plots', cueWord: 'plot',
      grammar: 'comparison', left: 'plot', right: 'yard',
      leftValue: 'one hectare', rightValue: 'five thousand square metres' }),
    line(3, { subject: 'tank', visual: 'a tank and bucket', hero: 'The Tank', cueWord: 'tank',
      grammar: 'comparison', left: 'tank', right: 'bucket',
      leftValue: 'two cubic metres', rightValue: 'five hundred litres' }),
    // The denied figure is not the claim; the corrected one is.
    line(4, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    line(5, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    line(6, { subject: 'crane', visual: 'cranes', hero: 'The Cranes', cueWord: 'crane',
      grammar: 'comparison', left: 'old crane', right: 'new crane',
      leftValue: 'two tonnes', rightValue: 'five tonnes' }),
    // A spoken fraction is a share with a proportion bar.
    line(7, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'one in five' }),
    line(8, { subject: 'walk', visual: 'a path', hero: 'The Walk', cueWord: 'walk',
      grammar: 'comparison', left: 'walk', right: 'ride',
      leftValue: 'a couple of hours', rightValue: 'thirty minutes' }),
    line(9, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'comparison', left: 'wells', right: 'orchard',
      leftValue: 'three quarters', rightValue: 'half' }),
    // A negated bound flips direction, never inverts.
    line(10, { subject: 'wells', visual: 'dry wells', hero: 'The Wells', cueWord: 'wells',
      grammar: 'data', value: 'fifty percent' }),
    // The model does not override the flat-illustration style.
    line(11, { subject: 'village', hero: 'The Village', cueWord: 'village',
      visual: 'photorealistic close-up photograph of a crying woman face, cinematic 3d render' }),
    // One well in five villages is not a one-in-five share.
    line(12, { subject: 'well', visual: 'a well', hero: 'The Well', cueWord: 'well',
      grammar: 'data', value: 'one in five' }),
    line(13, { subject: 'cart', visual: 'a cart and runner', hero: 'Speed', cueWord: 'cart',
      grammar: 'comparison', left: 'cart', right: 'runner',
      leftValue: '36 km/h', rightValue: '10 m/s' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].leftValue, 'five litres per day', 'rate measure grounds whole');
  assert.equal(modelComparisonRatio(plan.lines[0]), 3.5, 'five a day beats ten a week');
  assert.equal(modelComparisonRatio(plan.lines[1]), 1, 'ten m/s equals thirty-six km/h');
  assert.equal(modelComparisonRatio(plan.lines[2]), 2, 'hectare against square metres');
  assert.equal(modelComparisonRatio(plan.lines[3]), 4, 'cubic metres against litres');
  assert.equal(plan.lines[4].value, 'ninety percent', 'corrected measure replaces the denied one');
  assert.equal(plan.lines[5].value, 'ninety percent', 'believed-away measure replaced');
  assert.equal(plan.lines[6].leftValue, 'twenty tonnes', 'comparison sizes by the corrected measure');
  assert.equal(modelComparisonRatio(plan.lines[6]), 4);
  assert.equal(plan.lines[7].grammar, 'data');
  const svg7 = decodeURIComponent(modelGrammarSvg(plan.lines[7], '#FFFFFF', '#888888') ?? '');
  assert.match(svg7, /width="14\.4"/, 'one in five fills a fifth of the bar');
  assert.equal(modelComparisonRatio(plan.lines[8]), 4, 'a couple of hours against thirty minutes');
  assert.equal(modelComparisonRatio(plan.lines[9]), 1.5, 'three quarters against half');
  assert.equal(plan.lines[10].value, 'at least fifty percent', 'no fewer than is a lower bound');
  assert.equal(plan.lines[11].visual, 'a village', 'photorealistic brief falls back to the subject');
  assert.equal(plan.lines[12].grammar, 'subject', 'no spoken fraction, no data scene');
  assert.equal(modelComparisonRatio(plan.lines[13]), 1, 'abbreviated speeds convert');
  // An invented rate still drops to honest equal sides.
  const invented = validateModelPlan({ topic: 'x', arc: 'x', bgmMood: 'x', lines: [
    line(0, { subject: 'pump', visual: 'pumps', hero: 'The Pumps', cueWord: 'pump',
      grammar: 'comparison', left: 'pump', right: 'old pump',
      leftValue: 'fifty litres per day', rightValue: 'ten litres per week' }),
  ] }, caps, 'sample-labelled');
  assert.equal(invented?.lines[0].leftValue, null, 'invented rate does not ground');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unreal measures carry their marker, denied ranges repair (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'If fifty percent of the wells failed, the village would thirst.',
    'Imagine fifty percent of the wells running dry.',
    'What if ninety percent of the rain never came?',
    'The wells might lose fifty percent of their water.',
    'By next year, fifty percent of the wells could run dry.',
    'She asked whether fifty percent had failed.',
    'It was not between forty and fifty percent but ninety percent that failed.',
    'Between forty and fifty percent of the wells failed.',
    'If more than fifty percent of the wells failed, the village would thirst.',
    'Fifty percent of the wells ran dry that summer.',
    'Fifty percent ran dry, and the village would thirst by August.',
    'In May, fifty percent of the wells ran dry.',
    'How many wells failed? Fifty percent of them.',
    'The old crane lifted ten tonnes, the new crane would lift twenty tonnes.',
    'Suppose the new crane lifted twenty tonnes, twice the old crane at ten tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'wells',
    action: '', visual: 'dry wells', hero: 'The Wells', eyebrow: `PART ${i}`,
    grammar: 'data', cueWord: 'wells', sfx: null, value: 'fifty percent', ...extra });
  const plan = validateModelPlan({ topic: 'supposed wells', arc: 'supposed to counted',
    bgmMood: 'sparse', lines: [
    line(0, {}), line(1, {}),
    line(2, { subject: 'rain', visual: 'rain clouds', hero: 'The Rain', cueWord: 'rain',
      value: 'ninety percent' }),
    line(3, {}), line(4, {}), line(5, {}),
    // The denied range is not the claim; the corrected figure is.
    line(6, { value: 'between forty and fifty percent' }),
    // An asserted range keeps its whole spoken span.
    line(7, { value: 'between forty and fifty percent' }),
    // Condition and bound both ride on the value.
    line(8, {}),
    // Asserted measures stay bare — no marker invented.
    line(9, {}), line(10, {}), line(11, {}), line(12, {}),
    // Only the projected side carries its marker.
    line(13, { subject: 'crane', visual: 'cranes', hero: 'The Cranes', cueWord: 'crane',
      grammar: 'comparison', left: 'old crane', right: 'new crane',
      leftValue: 'ten tonnes', rightValue: 'twenty tonnes', value: null }),
    line(14, { subject: 'crane', visual: 'cranes', hero: 'The Cranes', cueWord: 'crane',
      grammar: 'comparison', left: 'new crane', right: 'old crane',
      leftValue: 'twenty tonnes', rightValue: 'ten tonnes', value: null }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].value, 'if fifty percent', 'conditional is not fact');
  assert.equal(plan.lines[1].value, 'if fifty percent', 'imagined is not fact');
  assert.equal(plan.lines[2].value, 'ninety percent?', 'asked is not fact');
  assert.equal(plan.lines[3].value, 'might fifty percent');
  assert.equal(plan.lines[4].value, 'could fifty percent');
  assert.equal(plan.lines[5].value, 'fifty percent?', 'whether is a question');
  assert.equal(plan.lines[6].value, 'ninety percent', 'denied range replaced by the correction');
  assert.equal(plan.lines[7].grammar, 'data');
  assert.equal(plan.lines[7].value, 'between forty and fifty percent', 'asserted range kept whole');
  const svg7 = decodeURIComponent(modelGrammarSvg(plan.lines[7], '#FFFFFF', '#888888') ?? '');
  assert.match(svg7, /width="28\.8"/, 'range bar solid to the low end, not summed to ninety');
  assert.equal(plan.lines[8].value, 'if more than fifty percent', 'marker and bound both kept');
  assert.equal(plan.lines[9].value, 'fifty percent', 'asserted stays bare');
  assert.equal(plan.lines[10].value, 'fifty percent', 'a later would does not unrealise it');
  assert.equal(plan.lines[11].value, 'fifty percent', 'May the month is not a modal');
  assert.equal(plan.lines[12].value, 'fifty percent', 'asserted answer after a question stays bare');
  assert.equal(plan.lines[13].leftValue, 'ten tonnes', 'asserted side bare');
  assert.equal(plan.lines[13].rightValue, 'would twenty tonnes', 'projected side marked');
  assert.equal(modelComparisonRatio(plan.lines[13]), 0.5, 'marker does not break sizing');
  assert.equal(plan.lines[14].leftValue, 'if twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[14]), 2, 'supposed comparison still sizes by its claim');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('goal measures and measure hero carry their marker (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'The village aims to cut water use by fifty percent this year.',
    'The village wants to save fifty percent of its water.',
    'Their goal is fifty percent less waste by winter.',
    'The target is fifty percent by next spring.',
    'She plans to plant fifty percent more trees.',
    'They hope to reach fifty percent coverage soon.',
    'If fifty percent of the wells failed, the village would thirst.',
    'Fifty percent of the wells ran dry that summer.',
    'The goal was met: fifty percent less waste by winter.',
    'She aims high, and fifty percent of the wells already ran dry.',
    'If between forty and fifty percent of the wells failed, the village would thirst.',
    'The old crane lifted ten tonnes, the new crane aims to lift twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'wells',
    action: '', visual: 'dry wells', hero: 'Fifty Percent', eyebrow: `PART ${i}`,
    grammar: 'data', cueWord: 'wells', sfx: null, value: 'fifty percent', ...extra });
  const plan = validateModelPlan({ topic: 'goal wells', arc: 'aim to counted',
    bgmMood: 'sparse', lines: [
    line(0, { eyebrow: 'FIFTY PERCENT CUT' }), line(1, {}), line(2, {}), line(3, {}), line(4, {}), line(5, {}),
    line(6, {}), line(7, {}), line(8, {}), line(9, {}), line(10, {}),
    line(11, { subject: 'crane', visual: 'cranes', hero: 'The Cranes',
      eyebrow: 'THE CRANES', cueWord: 'crane', grammar: 'comparison',
      left: 'old crane', right: 'new crane',
      leftValue: 'ten tonnes', rightValue: 'twenty tonnes', value: null }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  for (let i = 0; i < 6; i++) {
    assert.equal(plan.lines[i].value, 'goal fifty percent', `goal line ${i} is not achieved fact`);
    assert.equal(plan.lines[i].hero, 'Goal Fifty Percent', `goal hero ${i} marked too`);
  }
  assert.equal(plan.lines[0].eyebrow, 'GOAL FIFTY PERCENT CUT', 'goal eyebrow marked too');
  assert.equal(plan.lines[6].value, 'if fifty percent');
  assert.equal(plan.lines[6].hero, 'If Fifty Percent', 'supposed hero is not bare fact');
  assert.equal(plan.lines[7].value, 'fifty percent', 'asserted stays bare');
  assert.equal(plan.lines[7].hero, 'Fifty Percent', 'asserted hero stays bare');
  assert.equal(plan.lines[8].value, 'fifty percent', 'a met goal is asserted');
  assert.equal(plan.lines[9].value, 'fifty percent', 'aims high does not unrealise an asserted figure');
  assert.equal(plan.lines[10].value, 'if 40 to 50 percent', 'range expansion keeps its marker');
  assert.equal(plan.lines[11].leftValue, 'ten tonnes', 'asserted side bare');
  assert.equal(plan.lines[11].rightValue, 'goal twenty tonnes', 'goal side marked');
  assert.equal(modelComparisonRatio(plan.lines[11]), 0.5, 'goal marker does not break sizing');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('noun goals, trailing qualifiers and claimed figures keep their marker (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    "The village's ambition: fifty percent less waste.",
    'Their ambition is fifty percent less waste.',
    'The pledge is fifty percent less waste.',
    'Their promise: fifty percent less waste by winter.',
    'Fifty percent or more of the wells ran dry.',
    'Fifty percent or so of the wells ran dry.',
    'Fifty percent at most ran dry.',
    'Fifty percent at least ran dry.',
    'The wells might, over the long coming months of drought and heat, lose fifty percent.',
    'The minister claimed fifty percent of the wells had run dry.',
    'According to rumours, fifty percent of the wells ran dry.',
    'An estimated fifty percent of the wells ran dry.',
    'Fifty percent of the wells ran dry, give or take.',
    'Upwards of fifty percent of the wells ran dry.',
    'Some fifty percent of the wells ran dry.',
    'The ambition was met: fifty percent less waste.',
    'The village would thirst, and fifty percent of the wells ran dry.',
    'The report said fifty percent of the wells ran dry.',
    'If more than fifty percent of the wells failed, the village would thirst.',
    'The old crane would lift ten tonnes, the new crane lifted twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [] };
  const line = (i: number, extra: object) => ({ ...base, i, subject: 'wells',
    action: '', visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'WELLS',
    grammar: 'data', cueWord: 'wells', sfx: null, value: 'fifty percent', ...extra });
  const plan = validateModelPlan({ topic: 'marked wells', arc: 'claim to counted',
    bgmMood: 'sparse', lines: [
    ...caps.slice(0, 19).map((_, i) => line(i, {})),
    line(19, { subject: 'crane', visual: 'cranes', hero: 'The Cranes',
      eyebrow: 'THE CRANES', cueWord: 'crane', grammar: 'comparison',
      left: 'old crane', right: 'new crane',
      leftValue: 'ten tonnes', rightValue: 'twenty tonnes', value: null }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  const want = ['goal fifty percent', 'goal fifty percent', 'goal fifty percent',
    'goal fifty percent', 'more than fifty percent', 'about fifty percent',
    'up to fifty percent', 'at least fifty percent', 'might fifty percent',
    'claimed fifty percent', 'claimed fifty percent', 'estimated fifty percent',
    'about fifty percent', 'more than fifty percent', 'about fifty percent',
    'fifty percent', 'fifty percent', 'fifty percent',
    'if more than fifty percent'];
  want.forEach((w, i) => assert.equal(plan.lines[i].value, w, `line ${i}`));
  assert.equal(plan.lines[0].hero, 'Goal Fifty Percent', 'noun-goal hero marked');
  assert.equal(plan.lines[4].hero, 'More than Fifty Percent', 'trailing-bound hero marked');
  assert.equal(plan.lines[9].hero, 'Claimed Fifty Percent', 'claimed hero marked');
  assert.equal(plan.lines[15].hero, 'Fifty Percent', 'met ambition hero bare');
  // Marker + qualifier together still draws the bound segment,
  // not an exact fill (solid to 50, light segment beyond).
  const svg = decodeURIComponent(modelGrammarSvg(plan.lines[18], '#FFB35C', '#A8E4FF') ?? '');
  assert.match(svg, /x="50\.0" y="54" width="7\.2"[^>]*opacity="0\.45"/,
    'if-more-than bar carries its bound segment');
  assert.equal(plan.lines[19].leftValue, 'would ten tonnes');
  assert.equal(plan.lines[19].rightValue, 'twenty tonnes',
    'distant modal does not unrealise the asserted side');
  assert.equal(modelComparisonRatio(plan.lines[19]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('uncertain, conditional and promised measures keep their marker (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Her dream: fifty percent less waste.',
    'Their vision is fifty percent less waste.',
    'The resolution: fifty percent less waste.',
    'Fifty percent, more or less, of the wells ran dry.',
    'Close to fifty percent of the wells ran dry.',
    'Unless rain comes, fifty percent of the wells run dry.',
    'Provided the rain fails, fifty percent of the wells run dry.',
    'Assuming no rain, fifty percent of the wells run dry.',
    'Perhaps fifty percent of the wells ran dry.',
    'Probably fifty percent of the wells ran dry.',
    'Fifty percent of the wells probably ran dry.',
    'Surveys suggest fifty percent of the wells ran dry.',
    'Experts believe fifty percent of the wells ran dry.',
    'The mayor promised fifty percent less waste.',
    'She pledged to cut waste by fifty percent.',
    'The plan calls for fifty percent less waste.',
    'The law requires fifty percent less waste.',
    'Officials say fifty percent of the wells ran dry.',
    'The dream came true: fifty percent less waste.',
    'Her dream was realised, with fifty percent less waste.',
    'Fifty percent of the wells ran dry.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, left: null, right: null, leftValue: null, rightValue: null,
    items: [] };
  const plan = validateModelPlan({ topic: 'uncertain wells', arc: 'dream to counted',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i, subject: 'wells',
      action: '', visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'WELLS',
      grammar: 'data', cueWord: 'wells', sfx: null, value: 'fifty percent' })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  const want = ['goal fifty percent', 'goal fifty percent', 'goal fifty percent',
    'about fifty percent', 'about fifty percent', 'if fifty percent',
    'if fifty percent', 'if fifty percent', 'maybe fifty percent',
    'maybe fifty percent', 'maybe fifty percent', 'maybe fifty percent',
    'maybe fifty percent', 'goal fifty percent', 'goal fifty percent',
    'goal fifty percent', 'goal fifty percent', 'fifty percent',
    'fifty percent', 'fifty percent', 'fifty percent'];
  want.forEach((w, i) => assert.equal(plan.lines[i].value, w, `line ${i}`));
  assert.equal(plan.lines[0].hero, 'Goal Fifty Percent', 'dream hero marked');
  assert.equal(plan.lines[7].hero, 'If Fifty Percent',
    'conditional negator does not clear the measure hero');
  assert.equal(plan.lines[8].hero, 'Maybe Fifty Percent', 'uncertain hero marked');
  assert.equal(plan.lines[17].hero, 'Fifty Percent', 'plain report hero bare');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('future-dated and scheduled measures keep their marker (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Next year fifty percent of the wells run dry.',
    'Tomorrow fifty percent of the wells run dry.',
    'By 2030, fifty percent of the wells run dry.',
    'In five years, fifty percent of the wells run dry.',
    'Fifty percent of the wells run dry next year.',
    'Without rain, fifty percent of the wells run dry.',
    'Fifty percent of the wells run dry without rain.',
    'Fifty percent of the wells are expected to run dry.',
    'Fifty percent of the wells are set to run dry.',
    'Fifty percent of the wells are due to run dry.',
    'Fifty percent of the wells are on track to run dry.',
    'Fifty percent of the wells are likely to run dry.',
    'Last year fifty percent of the wells ran dry.',
    'The next year, fifty percent of the wells ran dry.',
    'Without warning, fifty percent of the wells ran dry.',
    'In May, fifty percent of the wells ran dry.',
    'Five years ago fifty percent of the wells ran dry.',
    'Next, fifty percent of the wells ran dry.',
    'By then, fifty percent of the wells had run dry.',
    'The old crane lifted ten tonnes, and next year the new crane lifts twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'fear', transition: 'cut', camera: 'static',
    bg: null, accent: null, items: [] };
  const plan = validateModelPlan({ topic: 'future wells', arc: 'now to next year',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i, subject: 'wells',
      action: '', visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'WELLS',
      grammar: i === caps.length - 1 ? 'comparison' : 'data', cueWord: 'wells',
      sfx: null, value: i === caps.length - 1 ? null : 'fifty percent',
      left: i === caps.length - 1 ? 'old crane' : null,
      right: i === caps.length - 1 ? 'new crane' : null,
      leftValue: i === caps.length - 1 ? 'ten tonnes' : null,
      rightValue: i === caps.length - 1 ? 'twenty tonnes' : null })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  const want = ['will fifty percent', 'will fifty percent', 'will fifty percent',
    'will fifty percent', 'will fifty percent', 'if fifty percent',
    'if fifty percent', 'forecast fifty percent', 'will fifty percent',
    'will fifty percent', 'will fifty percent', 'maybe fifty percent',
    'fifty percent', 'fifty percent', 'fifty percent', 'fifty percent',
    'fifty percent', 'fifty percent', 'fifty percent'];
  want.forEach((w, i) => assert.equal(plan.lines[i].value, w, `line ${i}`));
  assert.equal(plan.lines[0].hero, 'Will Fifty Percent', 'future hero marked');
  assert.equal(plan.lines[7].hero, 'Forecast Fifty Percent', 'expected hero marked');
  assert.equal(plan.lines[12].hero, 'Fifty Percent', 'asserted past hero bare');
  assert.equal(plan.lines[19].leftValue, 'ten tonnes',
    'trailing future phrase does not unrealise the asserted side');
  assert.equal(plan.lines[19].rightValue, 'will twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[19]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('imminent and inevitable measures keep their marker (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Come summer, fifty percent of the wells run dry.',
    'In the coming years, fifty percent of the wells run dry.',
    'Over the coming decade, fifty percent of the wells run dry.',
    'Within five years, fifty percent of the wells run dry.',
    'Before long, fifty percent of the wells run dry.',
    'Soon fifty percent of the wells run dry.',
    'Fifty percent of the wells run dry soon.',
    'Eventually fifty percent of the wells run dry.',
    'One day fifty percent of the wells run dry.',
    'In the near future, fifty percent of the wells run dry.',
    'In the years ahead, fifty percent of the wells run dry.',
    'Fifty percent of the wells are bound to run dry.',
    'Fifty percent of the wells are destined to run dry.',
    'Fifty percent of the wells are sure to run dry.',
    'Fifty percent of the wells are slated to run dry.',
    'Fifty percent of the wells are going to run dry.',
    'Fifty percent of the wells are about to run dry.',
    'The wells are bound to lose fifty percent of their water.',
    // A modal in another clause neither erases nor steals it.
    'Next year fifty percent of the wells run dry, and the village could thirst.',
    'The village would thirst, and next year fifty percent of the wells run dry.',
    'By next year, fifty percent of the wells could run dry.',
    // Asserted past stays bare.
    'Eventually fifty percent of the wells ran dry.',
    'Soon fifty percent of the wells ran dry.',
    'Come summer that year, fifty percent of the wells ran dry.',
    'Fifty percent of the wells were bound to run dry.',
    'The old crane lifted ten tonnes, and come summer the new crane lifts twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'fear', transition: 'cut', camera: 'static',
    bg: null, accent: null, items: [] };
  const plan = validateModelPlan({ topic: 'imminent wells', arc: 'now to soon',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i, subject: 'wells',
      action: '', visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'WELLS',
      grammar: i === caps.length - 1 ? 'comparison' : 'data', cueWord: 'wells',
      sfx: null, value: i === caps.length - 1 ? null : 'fifty percent',
      left: i === caps.length - 1 ? 'old crane' : null,
      right: i === caps.length - 1 ? 'new crane' : null,
      leftValue: i === caps.length - 1 ? 'ten tonnes' : null,
      rightValue: i === caps.length - 1 ? 'twenty tonnes' : null })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  const want = [...Array(20).fill('will fifty percent'), 'could fifty percent',
    'fifty percent', 'fifty percent', 'fifty percent', 'fifty percent'];
  want.forEach((w, i) => assert.equal(plan.lines[i].value, w, `line ${i}`));
  assert.equal(plan.lines[0].hero, 'Will Fifty Percent', 'imminent hero marked');
  assert.equal(plan.lines[11].hero, 'Will Fifty Percent', 'bound hero marked');
  assert.equal(plan.lines[21].hero, 'Fifty Percent', 'asserted past hero bare');
  assert.equal(plan.lines[25].leftValue, 'ten tonnes',
    'imminent phrase does not unrealise the asserted side');
  assert.equal(plan.lines[25].rightValue, 'will twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[25]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('spoken order and asserted sound (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'She packed rope, lanterns and bread for the crossing.',
    'First came the drums, then the banners, finally the riders.',
    'Third came the rope, first the bread, second the lanterns.',
    'She asked if the bell had rung.',
    'He wondered whether the bell had rung.',
    'The minister claimed the bell rang at midnight.',
    'Allegedly, the bell rang at midnight.',
    'She hoped for the bell to ring.',
    'The bell rang, she claimed, at midnight.',
    'She said the bell rang at midnight.',
    'The report said the bell rang at midnight.',
    'She asked the keeper, and then the bell rang.',
    'The minister claimed victory, and the bell rang.',
    'If the rain stopped, the bell rang.',
    'If the bell rang, she smiled.',
    'The bell waited in the fog all night long.',
    'Rain hammered the roof while thunder rolled far away.',
    'Suddenly the bell waited in the fog.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, value: null, left: null, right: null,
    leftValue: null, rightValue: null };
  const list = (items: string[]) => ({ grammar: 'list', subject: 'supplies',
    action: '', visual: 'packed supplies', hero: 'Supplies', eyebrow: 'THE KIT',
    cueWord: 'packed', sfx: null, items });
  const bell = (cueWord = 'bell', sfx: string | null = 'bell ring') =>
    ({ grammar: 'subject', subject: 'bell', action: '', visual: 'bell in fog',
      hero: 'Bell', eyebrow: 'THE BELL', cueWord, sfx, items: [] });
  const plan = validateModelPlan({ topic: 'order', arc: 'kit to bell',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i,
      ...(i === 0 ? list(['bread', 'rope', 'lanterns'])
        : i === 1 ? { ...list(['riders', 'drums', 'banners']), cueWord: 'drums' }
        : i === 2 ? { ...list(['rope', 'lanterns', 'bread']), cueWord: 'rope' }
        : i === 15 ? bell('long', null)
        : i === 16 ? { grammar: 'subject', subject: 'rain', action: '',
            visual: 'rain on roof', hero: 'Rain', eyebrow: 'THE RAIN',
            cueWord: 'away', sfx: 'rain', items: [] }
        : i === 17 ? bell('suddenly', null)
        : bell()) })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Cards draw in spoken order; a ranked line in rank order.
  assert.deepEqual(plan.lines[0].items, ['rope', 'lanterns', 'bread']);
  assert.deepEqual(plan.lines[1].items, ['drums', 'banners', 'riders']);
  assert.deepEqual(plan.lines[2].items, ['bread', 'lanterns', 'rope']);
  // Embedded question / claimed / hoped sounds never happened.
  for (let i = 3; i <= 8; i++) assert.equal(plan.lines[i].sfx, null, `line ${i}`);
  // Plain report and asserted main-clause events still sound.
  for (let i = 9; i <= 13; i++) assert.equal(plan.lines[i].sfx, 'bell ring', `line ${i}`);
  assert.equal(plan.lines[14].sfx, null, 'conditional-clause bell silent');
  // Unrelated trailing cue re-aims at the named thing; a
  // reveal cue before the subject stays as directed.
  assert.equal(plan.lines[15].cueWord, 'bell');
  assert.equal(plan.lines[16].cueWord, 'rain');
  assert.equal(plan.lines[17].cueWord, 'suddenly');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('trailing rank, cue smuggling and heading measures (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'Lanterns third, bread first, rope second went into the kit.',
    'The riders came last, the drums came first, the banners came second.',
    'Step two was the rope, step one the bread, step three the lanterns.',
    'Rope was step two, bread was step one, lanterns were step three.',
    'First came the drums, then the banners, finally the riders.',
    'She packed rope, lanterns and bread for the crossing.',
    'The bell waited in the fog all night long.',
    'The bell waited in the fog all night long.',
    'The bell waited in the fog all night long.',
    'The bell waited in the fog all night long.',
    'Rain hammered the roof while thunder rolled far away.',
    'The bell rang across the harbour at midnight.',
    'Fifty percent of the wells are heading for loss.',
    'Fifty percent of the wells are on course to run dry.',
    'Fifty percent of the wells are on track for loss.',
    'Fifty percent of the wells are set for loss.',
    'The wells are heading to lose fifty percent.',
    'Fifty percent of the wells are moving towards loss.',
    'Fifty percent of the wells were heading for loss that year.',
    'Fifty percent of the wells ran dry.',
    'The old crane lifted ten tonnes, the new crane is heading for twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, value: null, left: null, right: null,
    leftValue: null, rightValue: null };
  const list = (items: string[], cueWord = 'kit') => ({ grammar: 'list', subject: 'supplies',
    action: '', visual: 'packed supplies', hero: 'Supplies', eyebrow: 'THE KIT',
    cueWord, sfx: null, items });
  const bell = (extra: object) => ({ grammar: 'subject', subject: 'bell', action: '',
    visual: 'bell in fog', hero: 'Bell', eyebrow: 'THE BELL', cueWord: 'long',
    sfx: null, items: [], ...extra });
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const plan = validateModelPlan({ topic: 'rank', arc: 'kit to wells',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i,
      ...(i === 0 || i === 2 || i === 3 ? list(['rope', 'lanterns', 'bread'])
        : i === 1 || i === 4 ? list(['banners', 'riders', 'drums'], 'riders')
        : i === 5 ? list(['bread', 'rope', 'lanterns'], 'packed')
        : i === 6 ? bell({ visual: 'bell in fog all night long' })
        : i === 7 ? bell({ action: 'waits all night long' })
        : i === 8 ? bell({ hero: 'Long Night' })
        : i === 9 ? bell({ subject: 'bell long' })
        : i === 10 ? { grammar: 'subject', subject: 'rain', action: 'hammers roof',
            visual: 'rain on roof', hero: 'Rain', eyebrow: 'THE RAIN',
            cueWord: 'hammered', sfx: 'rain', items: [] }
        : i === 11 ? bell({ cueWord: 'midnight', visual: 'bell ringing at midnight',
            sfx: 'bell ring' })
        : i === 20 ? { grammar: 'comparison', subject: 'crane', action: '',
            visual: 'cranes', hero: 'The Cranes', eyebrow: 'THE CRANES',
            cueWord: 'crane', sfx: null, items: [], left: 'old crane',
            right: 'new crane', leftValue: 'ten tonnes', rightValue: 'twenty tonnes' }
        : data()) })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Trailing and step ranks sort by rank, not mention; the
  // unranked list keeps spoken order.
  assert.deepEqual(plan.lines[0].items, ['bread', 'rope', 'lanterns']);
  assert.deepEqual(plan.lines[1].items, ['drums', 'banners', 'riders']);
  assert.deepEqual(plan.lines[2].items, ['bread', 'rope', 'lanterns']);
  assert.deepEqual(plan.lines[3].items, ['bread', 'rope', 'lanterns']);
  assert.deepEqual(plan.lines[4].items, ['drums', 'banners', 'riders']);
  assert.deepEqual(plan.lines[5].items, ['rope', 'lanterns', 'bread']);
  // Copying the trailing word into visual/action/hero/subject
  // does not smuggle the late cue through.
  for (let i = 6; i <= 9; i++) assert.equal(plan.lines[i].cueWord, 'bell', `line ${i}`);
  // The real event verb cue stays; a trailing time word moves
  // to the event verb the SFX claims.
  assert.equal(plan.lines[10].cueWord, 'hammered');
  assert.equal(plan.lines[11].cueWord, 'rang');
  // Heading measures are projections, marked in value and hero.
  for (let i = 12; i <= 17; i++) {
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Past narration and asserted figures stay bare; the heading
  // clause does not unrealise the asserted comparison side.
  assert.equal(plan.lines[18].value, 'fifty percent');
  assert.equal(plan.lines[19].value, 'fifty percent');
  assert.equal(plan.lines[20].leftValue, 'ten tonnes');
  assert.equal(plan.lines[20].rightValue, 'will twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[20]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('ordinal ranks, chain-verb cues and scheduled measures (blind, sample-labelled)', () => {
  // Blind script, hand-written sample plan — application path
  // proof only, not a real Qwen run (no Ollama in this env).
  const caps = [
    'She packed ninth bread, seventh rope and eighth lanterns.',
    'She packed bread ninth, rope seventh and lanterns eighth.',
    'The third green bread, the first red rope and the second blue lantern were packed.',
    'The 3rd bread, the 1st rope and the 2nd lanterns were packed.',
    'Bread 3rd, rope 1st, lanterns 2nd.',
    'She packed twenty-first bread, twentieth rope and twenty-second lanterns.',
    'Lanterns third, green bread first, rope second went into the kit.',
    'The bell waited and then rang at midnight.',
    'The bell waited in the fog, gulls cried far away.',
    'Rain hammered the roof and flooded the lane.',
    'The bell will ring at midnight.',
    'The bell is going to ring at midnight.',
    'Fifty percent of the wells stand to run dry.',
    'Fifty percent of the wells are tipped to run dry.',
    'Fifty percent of the wells are anticipated to run dry.',
    'Fifty percent of the wells threaten to run dry.',
    'Fifty percent of the wells are in danger of running dry.',
    'Fifty percent of the wells risk running dry.',
    'The wells stand to lose fifty percent.',
    'The wells are anticipated to lose fifty percent.',
    'The wells threaten to lose fifty percent.',
    'The wells were bound to lose fifty percent that year.',
    'The wells were heading to lose fifty percent that year.',
    'Fifty percent of the wells ran dry.',
    'The old crane lifted ten tonnes, the new crane stands to lift twenty tonnes.',
  ];
  const base = { role: 'build', emotion: 'calm', transition: 'cut', camera: 'static',
    bg: null, accent: null, value: null, left: null, right: null,
    leftValue: null, rightValue: null };
  const list = (cueWord = 'packed') => ({ grammar: 'list', subject: 'supplies',
    action: '', visual: 'packed supplies', hero: 'Supplies', eyebrow: 'THE KIT',
    cueWord, sfx: null, items: ['bread', 'rope', 'lanterns'] });
  const bell = (extra: object) => ({ grammar: 'subject', subject: 'bell',
    action: 'rings', visual: 'bell in fog', hero: 'Bell', eyebrow: 'THE BELL',
    cueWord: 'bell', sfx: 'bell', items: [], ...extra });
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const plan = validateModelPlan({ topic: 'rank', arc: 'kit to wells',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({ ...base, i,
      ...(i <= 5 ? list()
        : i === 6 ? list('kit')
        : i === 7 ? bell({ cueWord: 'rang' })
        : i === 8 ? bell({ cueWord: 'cried', action: 'gulls cry', sfx: null })
        : i === 9 ? { grammar: 'subject', subject: 'rain', action: 'floods the lane',
            visual: 'rain on roof', hero: 'Rain', eyebrow: 'THE RAIN',
            cueWord: 'flooded', sfx: 'rain', items: [] }
        : i === 10 || i === 11 ? bell({ cueWord: 'ring', sfx: null })
        : i === 24 ? { grammar: 'comparison', subject: 'crane', action: '',
            visual: 'cranes', hero: 'The Cranes', eyebrow: 'THE CRANES',
            cueWord: 'crane', sfx: null, items: [], left: 'old crane',
            right: 'new crane', leftValue: 'ten tonnes', rightValue: 'twenty tonnes' }
        : data()) })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Ranks past fifth, adjective-bridged, digit and compound
  // ordinals sort by rank in both leading and trailing form;
  // a trailing rank before an adjective item stays trailing.
  for (let i = 0; i <= 4; i++)
    assert.deepEqual(plan.lines[i].items, ['rope', 'lanterns', 'bread'], `line ${i}`);
  assert.deepEqual(plan.lines[5].items, ['rope', 'bread', 'lanterns']);
  assert.deepEqual(plan.lines[6].items, ['bread', 'rope', 'lanterns']);
  // A second verb in the same subject's chain is the event
  // cue; a new clause's verb does not smuggle through, and a
  // base verb after a modal is the event.
  assert.equal(plan.lines[7].cueWord, 'rang');
  assert.equal(plan.lines[7].sfx, 'bell');
  assert.equal(plan.lines[8].cueWord, 'bell');
  assert.equal(plan.lines[9].cueWord, 'flooded');
  assert.equal(plan.lines[10].cueWord, 'ring');
  assert.equal(plan.lines[11].cueWord, 'ring');
  // Scheduled measures carry their marker in value and hero,
  // before or after the figure; threaten/risk/danger is a
  // maybe, anticipated a forecast.
  const markers: Record<number, string> = { 12: 'will', 13: 'will',
    14: 'forecast', 15: 'maybe', 16: 'maybe', 17: 'maybe',
    18: 'will', 19: 'forecast', 20: 'maybe' };
  for (const [i, marker] of Object.entries(markers)) {
    assert.equal(plan.lines[Number(i)].value, `${marker} fifty percent`, `line ${i}`);
    assert.equal(plan.lines[Number(i)].hero,
      `${marker[0].toUpperCase()}${marker.slice(1)} Fifty Percent`, `line ${i}`);
  }
  // Past narration and asserted figures stay bare; the
  // scheduled clause does not unrealise the asserted side.
  for (let i = 21; i <= 23; i++) {
    assert.equal(plan.lines[i].value, 'fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Fifty Percent', `line ${i}`);
  }
  assert.equal(plan.lines[24].leftValue, 'ten tonnes');
  assert.equal(plan.lines[24].rightValue, 'will twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[24]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('noun-form scheduled measures and article figures (blind probe, sample plan labelled)', () => {
  const caps = [
    'She packed the third tall green wooden bread, the first small red round rope and the second old blue square lanterns.',
    'She packed lanterns third, tall green wooden bread first and rope second.',
    'Fifty percent of the wells are poised for loss.',
    'Fifty percent are on the verge of running dry.',
    'Fifty percent are slated for loss.',
    'Fifty percent face running dry.',
    'Fifty percent look set to run dry.',
    'Fifty percent seem likely to run dry.',
    'Fifty percent teeter on the edge of running dry.',
    'The wells are poised for a fifty percent loss.',
    'The wells face a fifty percent loss.',
    'The wells suffered a fifty percent loss.',
    'Fifty percent were poised for loss that year.',
    'The old crane lifted ten tonnes, the new crane is poised for twenty tonnes.',
  ];
  const list = () => ({ grammar: 'list', subject: 'pack', action: '',
    visual: 'packed kit', hero: 'Pack', eyebrow: 'THE PACK',
    cueWord: 'packed', sfx: null, items: ['bread', 'rope', 'lanterns'] });
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const plan = validateModelPlan({ topic: 'poised', arc: 'kit to wells',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i <= 1 ? list()
        : i === 13 ? { grammar: 'comparison', subject: 'crane', action: '',
            visual: 'cranes', hero: 'The Cranes', eyebrow: 'THE CRANES',
            cueWord: 'crane', sfx: null, items: [], left: 'old crane',
            right: 'new crane', leftValue: 'ten tonnes', rightValue: 'twenty tonnes' }
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Three adjectives between rank and head noun still rank.
  assert.deepEqual(plan.lines[0].items, ['rope', 'lanterns', 'bread']);
  assert.deepEqual(plan.lines[1].items, ['bread', 'rope', 'lanterns']);
  const markers: Record<number, string> = { 2: 'will', 3: 'will', 4: 'will',
    5: 'will', 6: 'will', 7: 'maybe', 8: 'maybe', 9: 'will', 10: 'will' };
  for (const [i, marker] of Object.entries(markers)) {
    assert.equal(plan.lines[Number(i)].grammar, 'data', `line ${i}`);
    assert.equal(plan.lines[Number(i)].value, `${marker} fifty percent`, `line ${i}`);
    assert.equal(plan.lines[Number(i)].hero,
      `${marker[0].toUpperCase()}${marker.slice(1)} Fifty Percent`, `line ${i}`);
  }
  // An article before the figure is not an addend: "a fifty
  // percent loss" is fifty, asserted and bare, not 51 demoted.
  assert.equal(plan.lines[11].grammar, 'data');
  assert.equal(plan.lines[11].value, 'fifty percent');
  assert.equal(plan.lines[12].value, 'fifty percent');
  assert.equal(plan.lines[13].leftValue, 'ten tonnes');
  assert.equal(plan.lines[13].rightValue, 'will twenty tonnes');
  assert.equal(modelComparisonRatio(plan.lines[13]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('trajectory measures, percent deltas, five-adjective ranks (blind probe, sample plan labelled)', () => {
  const caps = [
    'She packed the third tall green wooden heavy old bread, the first small red round light new rope and the second plain blue square soft warm lanterns.',
    'Fifty percent of the wells are heading into trouble.',
    'Fifty percent of the wells are sliding towards ruin.',
    'Fifty percent of the wells are drifting towards failure.',
    'Fifty percent of the wells are on a path to ruin.',
    'Fifty percent of the wells are staring at ruin.',
    'The wells are sliding towards a fifty percent loss.',
    'The wells are on a path to lose fifty percent.',
    'Fifty percent of the wells were heading into trouble that year.',
    'Fifty percent of the wells ran dry last year.',
    'The old crane lifts ten tonnes, the new crane fifty percent more.',
    'The old crane lifts ten tonnes, the new crane fifty percent less.',
  ];
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const comp = (rightValue: string) => ({ grammar: 'comparison',
    subject: 'crane', action: '', visual: 'cranes', hero: 'The Cranes',
    eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null, items: [],
    left: 'old crane', right: 'new crane',
    leftValue: 'ten tonnes', rightValue });
  const plan = validateModelPlan({ topic: 'trajectory', arc: 'kit to wells',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 ? { grammar: 'list', subject: 'pack', action: '',
            visual: 'packed kit', hero: 'Pack', eyebrow: 'THE PACK',
            cueWord: 'packed', sfx: null, items: ['bread', 'rope', 'lanterns'] }
        : i === 10 ? comp('fifty percent more')
        : i === 11 ? comp('fifty percent less')
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Five adjectives between rank and head noun still rank.
  assert.deepEqual(plan.lines[0].items, ['rope', 'lanterns', 'bread']);
  // Trajectory is a projection, not an asserted fact.
  for (let i = 1; i <= 7; i++) {
    assert.equal(plan.lines[i].grammar, 'data', `line ${i}`);
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Past narration stays asserted and bare.
  assert.equal(plan.lines[8].value, 'fifty percent');
  assert.equal(plan.lines[9].value, 'fifty percent');
  // A percent delta sizes as a factor of the other side.
  assert.equal(modelComparisonRatio(plan.lines[10]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[11]), 2);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('decline idioms, multiplicative factors, fold measures (blind probe, sample plan labelled)', () => {
  const caps = [
    'Fifty percent of the wells are heading downhill.',
    'Fifty percent of the wells are heading south.',
    'Fifty percent of the wells are heading in the wrong direction.',
    'Fifty percent of the wells are going downhill.',
    'Fifty percent of the wells are in freefall.',
    'Fifty percent of the wells are on the slide.',
    'Fifty percent of the wells ran dry last year.',
    'Fifty percent of the boats are sinking fast.',
    'The harbour traffic grew tenfold in a decade.',
    'The new crane lifts three times as much as the old crane.',
    'The new crane lifts four times the weight of the old crane.',
    'The new crane is half again as strong as the old crane.',
    'The new crane lifts a third as much as the old crane.',
    'The old crane lifts ten tonnes, the new crane three times as much.',
  ];
  const data = (value = 'fifty percent') => ({ grammar: 'data',
    subject: 'wells', action: '', visual: 'dry wells', hero: 'Fifty Percent',
    eyebrow: 'THE WELLS', cueWord: 'wells', sfx: null, value, items: [] });
  const comp = (leftValue: string | null, rightValue: string) => ({
    grammar: 'comparison', subject: 'crane', action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null,
    items: [], left: 'old crane', right: 'new crane', leftValue, rightValue });
  const plan = validateModelPlan({ topic: 'decline', arc: 'wells to cranes',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 8 ? { ...data('tenfold'), subject: 'harbour traffic',
            hero: 'Tenfold', cueWord: 'traffic' }
        : i === 9 ? comp(null, 'three times as much')
        : i === 10 ? comp(null, 'four times')
        : i === 11 ? comp(null, 'half again as much')
        : i === 12 ? comp(null, 'a third as much')
        : i === 13 ? comp('ten tonnes', 'three times as much')
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Decline idioms are trajectory, not asserted fact.
  for (let i = 0; i <= 5; i++) {
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Past narration and a physical present event stay bare.
  assert.equal(plan.lines[6].value, 'fifty percent');
  assert.equal(plan.lines[7].value, 'fifty percent');
  // A fold measure is a spoken claim, not a demotion.
  assert.equal(plan.lines[8].grammar, 'data');
  assert.equal(plan.lines[8].value, 'tenfold');
  // Multiplicative factors size against the other side.
  assert.equal(modelComparisonRatio(plan.lines[9]), 0.333);
  assert.equal(modelComparisonRatio(plan.lines[10]), 0.25);
  assert.equal(modelComparisonRatio(plan.lines[11]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[12]), 3);
  assert.equal(modelComparisonRatio(plan.lines[13]), 0.333);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('decline verbs, doubled measures, order of magnitude (blind probe, sample plan labelled)', () => {
  const caps = [
    'Fifty percent of the wells are plummeting.',
    'Fifty percent of the shares are tanking.',
    'Fifty percent of the wells are nosediving.',
    'Fifty percent of the wells are spiralling downwards.',
    'Fifty percent of the wells are falling off a cliff.',
    'Fifty percent of the wells are in a death spiral.',
    'The wells are plummeting: fifty percent will run dry.',
    'Fifty percent of the boats are plummeting to the seabed.',
    'Fifty percent of the wells were plummeting that year.',
    'The harbour traffic doubled in a decade.',
    'The harbour traffic tripled in a decade.',
    'The harbour traffic halved in a decade.',
    'The new crane is an order of magnitude stronger than the old crane.',
    'The new crane is two orders of magnitude stronger than the old crane.',
    'The new crane lifts doubled weight beside the old crane.',
  ];
  const data = (value = 'fifty percent') => ({ grammar: 'data',
    subject: 'wells', action: '', visual: 'dry wells', hero: 'Fifty Percent',
    eyebrow: 'THE WELLS', cueWord: 'wells', sfx: null, value, items: [] });
  const comp = (rightValue: string) => ({ grammar: 'comparison',
    subject: 'crane', action: '', visual: 'cranes', hero: 'The Cranes',
    eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null, items: [],
    left: 'old crane', right: 'new crane', leftValue: null, rightValue });
  const plan = validateModelPlan({ topic: 'decline verbs', arc: 'wells to cranes',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 9 ? { ...data('doubled'), subject: 'harbour traffic', hero: 'Doubled', cueWord: 'traffic' }
        : i === 10 ? { ...data('tripled'), subject: 'harbour traffic', hero: 'Tripled', cueWord: 'traffic' }
        : i === 11 ? { ...data('halved'), subject: 'harbour traffic', hero: 'Halved', cueWord: 'traffic' }
        : i === 12 ? comp('an order of magnitude')
        : i === 13 ? comp('two orders of magnitude')
        : i === 14 ? comp('doubled')
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  for (let i = 0; i <= 6; i++) {
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Physical destination and past narration stay asserted.
  assert.equal(plan.lines[7].value, 'fifty percent');
  assert.equal(plan.lines[8].value, 'fifty percent');
  // Doubled/tripled/halved are spoken claims, not demotions.
  assert.equal(plan.lines[9].grammar, 'data');
  assert.equal(plan.lines[9].value, 'doubled');
  assert.equal(plan.lines[10].value, 'tripled');
  assert.equal(plan.lines[11].value, 'halved');
  // An order of magnitude sizes tenfold, two a hundredfold
  // (clamped), doubled twofold — never honest-equal.
  assert.equal(modelComparisonRatio(plan.lines[12]), 0.1);
  assert.equal(modelComparisonRatio(plan.lines[13]), 1 / 12);
  assert.equal(modelComparisonRatio(plan.lines[14]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('meltdown decline, fraction shares, change-by factors (blind probe, sample plan labelled)', () => {
  const caps = [
    'Fifty percent of the wells are in meltdown.',
    'Fifty percent of the shares are cratering.',
    'Fifty percent of the wells are imploding.',
    'Fifty percent of the wells are falling apart.',
    'Fifty percent of the wells are coming apart.',
    'Fifty percent of the wells are unraveling.',
    'The wells are in meltdown, fifty percent of them dry.',
    'Fifty percent of the bridges are collapsing into the river.',
    'Fifty percent of the wells were in meltdown that year.',
    'The old crane lifts ten tonnes, the new crane a quarter of that.',
    'The old crane lifts ten tonnes, the new crane three quarters of that.',
    'The old crane lifts ten tonnes, the new crane fifty percent of that.',
    'The new crane is up by half on the old crane.',
    'The new crane is down by a third on the old crane.',
    'The new crane grew by fifty percent over the old crane.',
    'The new crane fell by fifty percent under the old crane.',
    'The new crane lifts half more than the old crane.',
    'The new crane lifts a third less than the old crane.',
  ];
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const comp = (leftValue: string | null, rightValue: string) => ({
    grammar: 'comparison', subject: 'crane', action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null,
    items: [], left: 'old crane', right: 'new crane', leftValue, rightValue });
  const plan = validateModelPlan({ topic: 'meltdown', arc: 'wells to cranes',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 9 ? comp('ten tonnes', 'a quarter')
        : i === 10 ? comp('ten tonnes', 'three quarters')
        : i === 11 ? comp('ten tonnes', 'fifty percent')
        : i === 12 ? comp(null, 'up by half')
        : i === 13 ? comp(null, 'down by a third')
        : i === 14 ? comp(null, 'grew by fifty percent')
        : i === 15 ? comp(null, 'fell by fifty percent')
        : i === 16 ? comp(null, 'half more')
        : i === 17 ? comp(null, 'a third less')
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  for (let i = 0; i <= 6; i++) {
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Physical collapse and past narration stay asserted.
  assert.equal(plan.lines[7].value, 'fifty percent');
  assert.equal(plan.lines[8].value, 'fifty percent');
  // A fraction/percent share of the other side sizes as
  // that factor, never honest-equal.
  assert.equal(modelComparisonRatio(plan.lines[9]), 4);
  assert.equal(modelComparisonRatio(plan.lines[10]), 1.333);
  assert.equal(modelComparisonRatio(plan.lines[11]), 2);
  // Change-by direction is part of the claim: up by half
  // is 1.5x (not the inverted relative half), down by a
  // third is two-thirds, grew/fell by fifty percent
  // likewise, half more / a third less without percent.
  assert.equal(modelComparisonRatio(plan.lines[12]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[13]), 1.5);
  assert.equal(modelComparisonRatio(plan.lines[14]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[15]), 2);
  assert.equal(modelComparisonRatio(plan.lines[16]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[17]), 1.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('abstract collapse/growth trend and mixed-number factors (blind probe, sample plan labelled)', () => {
  const caps = [
    'Fifty percent of the wells are collapsing.',
    'Fifty percent of the wells are going under.',
    'Fifty percent of the shares are bleeding out.',
    'Fifty percent of the shares are booming.',
    'Fifty percent of the prices are soaring.',
    'Fifty percent of the sales are skyrocketing.',
    'Fifty percent of the demand is surging.',
    'Fifty percent of the shares are on the rise.',
    'Fifty percent of the sales are taking off.',
    'The shares are booming, fifty percent of them rising.',
    'The wells are collapsing, fifty percent of them dry.',
    'Fifty percent of the bridges are collapsing into the river.',
    'Fifty percent of the boats are going under the water.',
    'Fifty percent of the patients are bleeding out.',
    'Fifty percent of the planes are soaring.',
    'Fifty percent of the wells were collapsing that year.',
    'The new crane lifts one and a half times as much as the old crane.',
    'The new crane lifts two and a quarter times as much as the old crane.',
    'The new crane lifts one and three quarters times as much as the old crane.',
    'The new crane lifts one-and-a-half times as much as the old crane.',
    'The old crane lifts two tonnes, the new crane three and a half tonnes.',
    'The old crane lifts ten tonnes, the new crane a half of that.',
    'The old crane lifts ten tonnes, the new crane three quarters of that.',
  ];
  const data = () => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'Fifty Percent', eyebrow: 'THE WELLS',
    cueWord: 'wells', sfx: null, value: 'fifty percent', items: [] });
  const comp = (leftValue: string | null, rightValue: string) => ({
    grammar: 'comparison', subject: 'crane', action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null,
    items: [], left: 'old crane', right: 'new crane', leftValue, rightValue });
  const plan = validateModelPlan({ topic: 'trend', arc: 'wells to cranes',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 16 ? comp(null, 'one and a half times as much')
        : i === 17 ? comp(null, 'two and a quarter times as much')
        : i === 18 ? comp(null, 'one and three quarters times as much')
        : i === 19 ? comp(null, 'one-and-a-half times as much')
        : i === 20 ? comp('two tonnes', 'three and a half tonnes')
        : i === 21 ? comp('ten tonnes', 'a half')
        : i === 22 ? comp('ten tonnes', 'three quarters')
        : data()), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Abstract collapse and growth trend are trajectories,
  // either direction, before or after the figure.
  for (let i = 0; i <= 10; i++) {
    assert.equal(plan.lines[i].value, 'will fifty percent', `line ${i}`);
    assert.equal(plan.lines[i].hero, 'Will Fifty Percent', `line ${i}`);
  }
  // Physical destination/subject and past narration stay
  // asserted and bare.
  for (let i = 11; i <= 15; i++)
    assert.equal(plan.lines[i].value, 'fifty percent', `line ${i}`);
  // A mixed number is a count factor, never a share:
  // one and a half times drew equal, two and a quarter
  // inverted, one and three quarters drew equal.
  assert.equal(modelComparisonRatio(plan.lines[16]), 0.667);
  assert.equal(modelComparisonRatio(plan.lines[17]), 0.444);
  assert.equal(modelComparisonRatio(plan.lines[18]), 0.571);
  assert.equal(modelComparisonRatio(plan.lines[19]), 0.667);
  // With a unit it already summed right; plain shares
  // keep sizing as shares of the other side.
  assert.equal(modelComparisonRatio(plan.lines[20]), 0.571);
  assert.equal(modelComparisonRatio(plan.lines[21]), 2);
  assert.equal(modelComparisonRatio(plan.lines[22]), 1.333);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('ordinal fractions, as-much-again and out-of-every measures (blind probe, sample plan labelled)', () => {
  const caps = [
    'The old crane lifts ten tonnes, the new crane a fifth of that.',
    'The old crane lifts ten tonnes, the new crane one sixth of that.',
    'The old crane lifts ten tonnes, the new crane five sixths of that.',
    'The old crane lifts ten tonnes, the new crane a seventh of that.',
    'The old crane lifts ten tonnes, the new crane seven eighths of that.',
    'The old crane lifts ten tonnes, the new crane a ninth of that.',
    'The old crane lifts ten tonnes, the new crane five twelfths of that.',
    'The new crane lifts a sixth as much as the old crane.',
    'The new crane lifts five sixths as much as the old crane.',
    'The new crane lifts as much again as the old crane.',
    'The new crane lifts half as much again as the old crane.',
    'The old crane lifts a sixth of that, the new crane ten tonnes.',
    'The new crane lifts one and a sixth times as much as the old crane.',
    'The old rope is a metre, the new rope five sixths of a metre.',
    // Guards: invented fraction / doubling the line never spoke.
    'The old crane lifts ten tonnes, the new crane a little of that.',
    'The new crane lifts more than the old crane.',
    'Three out of every ten wells ran dry.',
    'One in every five wells ran dry.',
    'A sixth of the wells ran dry.',
    'Five sixths of the wells ran dry.',
    'Seven eighths of the wells ran dry.',
  ];
  const comp = (leftValue: string | null, rightValue: string | null) => ({
    grammar: 'comparison', subject: 'crane', action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: 'crane', sfx: null,
    items: [], left: 'old crane', right: 'new crane', leftValue, rightValue });
  const data = (value: string) => ({ grammar: 'data', subject: 'wells', action: '',
    visual: 'dry wells', hero: 'The Wells', eyebrow: 'WELLS',
    cueWord: 'wells', sfx: null, value, items: [] });
  const plan = validateModelPlan({ topic: 'fractions', arc: 'cranes to wells',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 ? comp('ten tonnes', 'a fifth')
        : i === 1 ? comp('ten tonnes', 'one sixth')
        : i === 2 ? comp('ten tonnes', 'five sixths')
        : i === 3 ? comp('ten tonnes', 'a seventh')
        : i === 4 ? comp('ten tonnes', 'seven eighths')
        : i === 5 ? comp('ten tonnes', 'a ninth')
        : i === 6 ? comp('ten tonnes', 'five twelfths')
        : i === 7 ? comp(null, 'a sixth as much')
        : i === 8 ? comp(null, 'five sixths as much')
        : i === 9 ? comp(null, 'as much again')
        : i === 10 ? comp(null, 'half as much again')
        : i === 11 ? comp('a sixth', 'ten tonnes')
        : i === 12 ? comp(null, 'one and a sixth times as much')
        : i === 13 ? comp('a metre', 'five sixths of a metre')
        : i === 14 ? comp('ten tonnes', 'a sixth')
        : i === 15 ? comp(null, 'as much again')
        : i === 16 ? data('three out of every ten')
        : i === 17 ? data('one in every five')
        : i === 18 ? data('a sixth')
        : i === 19 ? data('five sixths')
        : data('seven eighths')), i })) }, caps, 'sample-labelled');
  assert.ok(plan);
  // Ordinal denominators past fifth existed nowhere: article
  // forms dropped, counted forms drew equal against mass.
  const ratios = [5, 6, 1.2, 7, 1.143, 9, 2.4, 6, 1.2, 0.5, 0.667, 0.167, 0.857, 1.2];
  ratios.forEach((r, i) => assert.equal(modelComparisonRatio(plan.lines[i]), r, `line ${i}`));
  // Invented fraction/doubling stays dropped, sides honest.
  assert.equal(plan.lines[14].rightValue, null);
  assert.equal(plan.lines[15].rightValue, null);
  assert.equal(modelComparisonRatio(plan.lines[14]), 1);
  assert.equal(modelComparisonRatio(plan.lines[15]), 1);
  // "Out of every" and ordinal-fraction data keep their
  // grammar and proportion bar instead of demoting.
  for (let i = 16; i <= 20; i++) {
    assert.equal(plan.lines[i].grammar, 'data', `line ${i}`);
    assert.ok(modelGrammarSvg(plan.lines[i], '#FFB35C', '#223344'), `line ${i}`);
  }
  // Mixed number with unit: integer plus fraction, never
  // the running amount divided by the denominator.
  const mixedCaps = ['The old rope is a metre, the new rope two and three quarters of a metre.',
    'The old crane lifts two tonnes, the new crane three and a half tonnes.'];
  const mixed = validateModelPlan({ topic: 'mixed', arc: 'a', bgmMood: 'x',
    lines: mixedCaps.map((_, i) => ({ ...(i === 0
      ? { ...comp('a metre', 'two and three quarters of a metre'), subject: 'rope', left: 'old rope', right: 'new rope', cueWord: 'rope' }
      : comp('two tonnes', 'three and a half tonnes')), i })) }, mixedCaps, 'sample-labelled');
  assert.ok(mixed);
  assert.equal(modelComparisonRatio(mixed.lines[0]), 0.364);
  assert.equal(modelComparisonRatio(mixed.lines[1]), 0.571);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('decimal sentences, spoken ratios, unit-and-fraction measures (blind probe, sample plan labelled)', () => {
  const caps = [
    // A decimal point is not a sentence end: splitting there
    // inflated the token count past the caption and crashed
    // validation outright on this line.
    'The old crane lifts 2.5 tonnes, the new crane 5 tonnes.',
    'If 3.5 percent of the wells fail, the village thirsts.',
    'The crane lifts 2.5 tonnes. Fifty percent of the wells ran dry.',
    // A spoken ratio is a factor, not a range or a count sum.
    'The old crane lifts ten tonnes, the new crane three to one against it.',
    'The new crane outlifts the old crane three-to-one.',
    'The ratio is 3:1 between the new crane and the old crane.',
    'The new crane outlifts the old crane one to three.',
    'The new crane outlifts the old crane 2:3 in the trial.',
    // A unit plus a fraction of that unit adds, never divides.
    'The old wait was two hours, the new wait an hour and a half.',
    'The old wait was two hours, the new wait an hour and three quarters.',
    'The old wait was four hours, the new wait two hours and a half.',
    // Guards: invented ratio / unit-fraction the line never
    // spoke, and a unit range that is not a ratio.
    'The new crane lifts more than the old crane.',
    'The old wait was two hours, and half the wells ran dry.',
    'The old crane lifts ten tonnes, the new crane one to five tonnes.',
  ];
  const comp = (leftValue: string | null, rightValue: string | null,
    left = 'old crane', right = 'new crane', subject = 'crane') => ({
    grammar: 'comparison', subject, action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: subject,
    sfx: null, items: [], left, right, leftValue, rightValue });
  const data = (value: string) => ({ grammar: 'data', subject: 'wells',
    action: '', visual: 'dry wells', hero: 'The Wells', eyebrow: 'WELLS',
    cueWord: 'wells', sfx: null, value, items: [] });
  const wait = (l: string | null, r: string | null) =>
    comp(l, r, 'old wait', 'new wait', 'wait');
  const plan = validateModelPlan({ topic: 'ratios', arc: 'cranes to waits',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 ? comp('2.5 tonnes', '5 tonnes')
        : i === 1 ? data('3.5 percent')
        : i === 2 ? data('fifty percent')
        : i === 3 ? comp('ten tonnes', 'three to one')
        : i === 4 ? comp(null, 'three-to-one')
        : i === 5 ? comp(null, '3:1')
        : i === 6 ? comp(null, 'one to three')
        : i === 7 ? comp(null, '2:3')
        : i === 8 ? wait('two hours', 'an hour and a half')
        : i === 9 ? wait('two hours', 'an hour and three quarters')
        : i === 10 ? wait('four hours', 'two hours and a half')
        : i === 11 ? comp(null, 'three to one')
        : i === 12 ? wait('two hours', 'two hours and a half')
        : comp('ten tonnes', 'one to five tonnes')), i })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Decimal comparison sizes instead of crashing; the
  // supposed decimal keeps its marker; the asserted figure
  // after a decimal sentence stays bare.
  assert.equal(modelComparisonRatio(plan.lines[0]), 0.5);
  assert.equal(plan.lines[1].value, 'if 3.5 percent');
  assert.equal(plan.lines[2].value, 'fifty percent');
  // Ratios size their side threefold / a third / two-thirds,
  // never honest-equal.
  const ratios = [0.333, 0.333, 0.333, 3, 1.5];
  ratios.forEach((r, k) =>
    assert.equal(modelComparisonRatio(plan.lines[3 + k]), r, `line ${3 + k}`));
  // Unit-and-fraction: 1.5h / 1.75h / 2.5h against the old
  // wait, grounded whole instead of dropped or divided.
  assert.equal(plan.lines[8].rightValue, 'an hour and a half');
  assert.equal(modelComparisonRatio(plan.lines[8]), 1.333);
  assert.equal(modelComparisonRatio(plan.lines[9]), 1.143);
  assert.equal(plan.lines[10].rightValue, 'two hours and a half');
  assert.equal(modelComparisonRatio(plan.lines[10]), 1.6);
  // Invented claims stay dropped; a unit range sizes by its
  // midpoint, not as a ratio.
  assert.equal(plan.lines[11].rightValue, null);
  assert.equal(plan.lines[12].rightValue, null);
  assert.equal(modelComparisonRatio(plan.lines[13]), 3.333);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('abbreviations, subunit measures, odds proportions (blind probe, sample plan labelled)', () => {
  const caps = [
    // An abbreviation dot is not a sentence end: the
    // conditional governing the figure was cut off at "Dr."
    // and "e.g.", so supposed figures drew as asserted facts.
    'If Dr. Rao is right, fifty percent of the wells will fail.',
    'Dr. Rao said fifty percent of the wells ran dry.',
    'If the wells fail, e.g. fifty percent of them, the village thirsts.',
    'St. Mary hospital lost fifty percent of its beds.',
    // A real sentence end still scopes: the asserted figure
    // after it stays bare.
    'If fifty percent fail, we thirst. Fifty percent of the wells ran dry.',
    // Subunits / spoken units that drew equal or dropped.
    'The old price was fifty cents, the new price two dollars.',
    'The old boat made ten knots, the new boat twenty kilometres per hour.',
    'The old sack weighed ten stone, the new sack seventy kilograms.',
    'The old crew had a score of men, the new crew forty men.',
    'The share rose up ten percentage points in a year.',
    'The rate rose fifty basis points in a year.',
    // A compound temperature unit grounds whole instead of
    // demoting the grounded scene.
    'The temperature reached thirty degrees celsius.',
    'The old day reached thirty degrees celsius, the new day eighty-six degrees fahrenheit.',
    // Odds are proportions; a bare ratio sizes its side.
    'The odds are three to one against recovery.',
    'The odds are one to three against recovery.',
    'The ratio of new crane to old crane is two to three.',
    // Guards: invented subunit measure, unit range not ratio.
    'The old price was fifty cents.',
    'The old crane lifts ten tonnes, the new crane one to five tonnes.',
  ];
  const comp = (leftValue: string | null, rightValue: string | null,
    left = 'old crane', right = 'new crane', subject = 'crane') => ({
    grammar: 'comparison', subject, action: '', visual: 'cranes',
    hero: 'The Cranes', eyebrow: 'THE CRANES', cueWord: subject,
    sfx: null, items: [], left, right, leftValue, rightValue });
  const data = (value: string, subject = 'wells') => ({ grammar: 'data', subject,
    action: '', visual: 'dry wells', hero: 'The Wells', eyebrow: 'WELLS',
    cueWord: subject, sfx: null, value, items: [] });
  const plan = validateModelPlan({ topic: 'abbreviations', arc: 'wells to odds',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 || i === 1 || i === 2 || i === 4 ? data('fifty percent')
        : i === 3 ? data('fifty percent', 'hospital')
        : i === 5 ? comp('fifty cents', 'two dollars', 'old price', 'new price', 'price')
        : i === 6 ? comp('ten knots', 'twenty kilometres per hour', 'old boat', 'new boat', 'boat')
        : i === 7 ? comp('ten stone', 'seventy kilograms', 'old sack', 'new sack', 'sack')
        : i === 8 ? comp('a score of men', 'forty men', 'old crew', 'new crew', 'crew')
        : i === 9 ? data('ten percentage points', 'share')
        : i === 10 ? data('fifty basis points', 'rate')
        : i === 11 ? data('thirty degrees celsius', 'temperature')
        : i === 12 ? comp('thirty degrees celsius', 'eighty-six degrees fahrenheit', 'old day', 'new day', 'day')
        : i === 13 ? data('three to one', 'odds')
        : i === 14 ? data('one to three', 'odds')
        : i === 15 ? comp(null, 'two to three')
        : i === 16 ? comp('fifty cents', 'two dollars', 'old price', 'new price', 'price')
        : comp('ten tonnes', 'one to five tonnes')), i })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Conditional scope survives abbreviations; plain reports
  // and the asserted second sentence stay bare.
  assert.equal(plan.lines[0].value, 'if fifty percent');
  assert.equal(plan.lines[1].value, 'fifty percent');
  assert.equal(plan.lines[2].value, 'if fifty percent');
  assert.equal(plan.lines[3].value, 'fifty percent');
  assert.equal(plan.lines[4].value, 'fifty percent');
  // Conversions size the claim, never honest-equal.
  assert.equal(modelComparisonRatio(plan.lines[5]), 0.25);
  assert.equal(modelComparisonRatio(plan.lines[6]), 0.926);
  assert.equal(modelComparisonRatio(plan.lines[7]), 0.907);
  assert.equal(modelComparisonRatio(plan.lines[8]), 0.5);
  const barOf = (i: number) => {
    const svg = decodeURIComponent(
      (modelGrammarSvg(plan.lines[i], '#ffffff', '#000000') ?? '').split(',')[1] ?? '');
    return /<rect x="14" y="54" width="([\d.]+)" height="7" rx="3.5" fill="#ffffff"\/>/.exec(svg)?.[1];
  };
  assert.equal(barOf(9), '7.2'); // ten percentage points = 10% of the scale
  assert.equal(barOf(10), '0.4'); // fifty basis points = 0.5%
  // Compound temperature grounds; sides keep their measures.
  assert.equal(plan.lines[11].grammar, 'data');
  assert.equal(plan.lines[11].value, 'thirty degrees celsius');
  assert.equal(plan.lines[12].leftValue, 'thirty degrees celsius');
  assert.equal(plan.lines[12].rightValue, 'eighty-six degrees fahrenheit');
  // Odds against: 3:1 against is a quarter chance, 1:3
  // against is three quarters — opposite bars, not one rule.
  assert.equal(barOf(13), '18.0');
  assert.equal(barOf(14), '54.0');
  assert.equal(modelComparisonRatio(plan.lines[15]), 1.5);
  // Invented dollars drop; a unit range stays a range.
  assert.equal(plan.lines[16].rightValue, null);
  assert.equal(modelComparisonRatio(plan.lines[17]), 3.333);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('temperature scales convert, etc. ends a sentence, bare range is not a ratio', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const caps = [
    'If the wells fail, etc. Fifty percent ran dry.',
    'If the wells fail, etc., fifty percent of them run dry.',
    'The old day reached ten degrees celsius, the new day eighty-six degrees fahrenheit.',
    'The old day reached thirty degrees celsius, the new day eighty-six degrees fahrenheit.',
    'The old night fell to zero degrees celsius, the new night thirty degrees celsius.',
    'The old night fell to thirty-two degrees fahrenheit, the new night thirty degrees celsius.',
    'The old crew had forty to fifty men, the new crew forty-five men.',
    'The ratio of new crane to old crane is two to three.',
    'The old week swung thirty-two to eighty-six degrees fahrenheit, the new week fifteen degrees celsius.',
    'The old chamber held three hundred kelvin, the new chamber twenty-seven degrees celsius.',
  ];
  const comp = (leftValue: string | null, rightValue: string | null,
    left = 'old day', right = 'new day', subject = 'day') => ({
    grammar: 'comparison', subject, action: '', visual: 'days',
    hero: 'The Days', eyebrow: 'THE DAYS', cueWord: subject,
    sfx: null, items: [], left, right, leftValue, rightValue });
  const data = (value: string) => ({ grammar: 'data', subject: 'wells',
    action: '', visual: 'dry wells', hero: 'The Wells', eyebrow: 'WELLS',
    cueWord: 'wells', sfx: null, value, items: [] });
  const plan = validateModelPlan({ topic: 'temperature', arc: 'cold to warm',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i < 2 ? data('fifty percent')
        : i === 2 ? comp('ten degrees celsius', 'eighty-six degrees fahrenheit')
        : i === 3 ? comp('thirty degrees celsius', 'eighty-six degrees fahrenheit')
        : i === 4 ? comp('zero degrees celsius', 'thirty degrees celsius', 'old night', 'new night', 'night')
        : i === 5 ? comp('thirty-two degrees fahrenheit', 'thirty degrees celsius', 'old night', 'new night', 'night')
        : i === 6 ? comp('forty to fifty', 'forty-five', 'old crew', 'new crew', 'crew')
        : i === 7 ? comp(null, 'two to three', 'old crane', 'new crane', 'crane')
        : i === 8 ? comp('thirty-two to eighty-six degrees fahrenheit', 'fifteen degrees celsius', 'old week', 'new week', 'week')
        : comp('three hundred kelvin', 'twenty-seven degrees celsius', 'old chamber', 'new chamber', 'chamber')), i })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // "etc." before a capital ends the sentence: the asserted
  // figure stays bare; mid-sentence "etc.," keeps the "if".
  assert.equal(plan.lines[0].value, 'fifty percent');
  assert.equal(plan.lines[1].value, 'if fifty percent');
  // Cross-scale temperature sizes by converted amount:
  // 10C against 86F (=30C) is a third, 30C against 86F equal,
  // explicit zero and 32F (=0C) are measures, not dropped.
  assert.equal(modelComparisonRatio(plan.lines[2]), 0.333);
  assert.equal(modelComparisonRatio(plan.lines[3]), 1);
  assert.equal(modelComparisonRatio(plan.lines[4]), 1 / 12);
  assert.equal(modelComparisonRatio(plan.lines[5]), 1 / 12);
  // A bare forty-to-fifty is a range (midpoint 45), while a
  // small spoken ratio still sizes its side.
  assert.equal(modelComparisonRatio(plan.lines[6]), 1);
  assert.equal(modelComparisonRatio(plan.lines[7]), 1.5);
  // A Fahrenheit range converts both ends with the offset:
  // 32-86F is 0-30C, midpoint 15C.
  assert.equal(modelComparisonRatio(plan.lines[8]), 1);
  assert.equal(modelComparisonRatio(plan.lines[9]), 0.994);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('spoken units convert: horsepower, carats, fathoms, light years, fluid ounces, calories', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const caps = [
    'The old engine made one hundred horsepower, the new engine seventy-five kilowatts.',
    'The old gem weighed ten carats, the new gem one gram.',
    'The old dose was five hundred milligrams, the new dose one gram.',
    'The old rope measured ten fathoms, the new rope twenty metres.',
    'The old star lay ten light years away, the new star three parsecs away.',
    'The old bottle held sixteen fluid ounces, the new bottle half a litre.',
    'The old snack gave two hundred calories, the new snack eight hundred kilojoules.',
    'The old sack weighed eight ounces, the new sack one pound.',
    'The old engine made one hundred horsepower, the new engine seventy-five kilowatts.',
  ];
  const comp = (subject: string, leftValue: string, rightValue: string) => ({
    grammar: 'comparison', subject, action: '', visual: subject,
    hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
    sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
    leftValue, rightValue });
  const plan = validateModelPlan({ topic: 'units', arc: 'old to new',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 ? comp('engine', 'one hundred horsepower', 'seventy-five kilowatts')
        : i === 1 ? comp('gem', 'ten carats', 'one gram')
        : i === 2 ? comp('dose', 'five hundred milligrams', 'one gram')
        : i === 3 ? comp('rope', 'ten fathoms', 'twenty metres')
        : i === 4 ? comp('star', 'ten light years', 'three parsecs')
        : i === 5 ? comp('bottle', 'sixteen fluid ounces', 'half a litre')
        : i === 6 ? comp('snack', 'two hundred calories', 'eight hundred kilojoules')
        : i === 7 ? comp('sack', 'eight ounces', 'one pound')
        // Invented ninety kilowatts (line says seventy-five
        // in cap 0's family, here nothing): must drop.
        : comp('engine', 'one hundred horsepower', 'ninety kilowatts')), i })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // 100hp = 74.6kW; 10 carats = 2g; 500mg = half a gram;
  // 10 fathoms = 18.3m; 10 ly against 3 parsecs; 16 fl oz
  // against half a litre; food calories are kilocalories.
  assert.equal(modelComparisonRatio(plan.lines[0]), 0.994);
  assert.equal(modelComparisonRatio(plan.lines[1]), 2);
  assert.equal(modelComparisonRatio(plan.lines[2]), 0.5);
  assert.equal(modelComparisonRatio(plan.lines[3]), 0.914);
  assert.equal(plan.lines[4].leftValue, 'ten light years');
  assert.equal(modelComparisonRatio(plan.lines[4]), 1.022);
  assert.equal(modelComparisonRatio(plan.lines[5]), 0.946);
  assert.equal(modelComparisonRatio(plan.lines[6]), 1.046);
  assert.equal(modelComparisonRatio(plan.lines[7]), 0.5);
  assert.equal(plan.lines[8].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('data and frequency units convert: megabytes, megabits per second, rpm, hertz', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const caps = [
    'The old phone held five hundred megabytes, the new phone two gigabytes.',
    'The old line gave ten megabits per second, the new line one hundred megabits per second.',
    'The old file was five hundred kilobytes, the new file two megabytes.',
    'The old drive stored one terabyte, the new drive five hundred gigabytes.',
    'The old motor spun at three thousand revolutions per minute, the new motor fifty hertz.',
    'The old screen refreshed sixty times per second, the new screen thirty times per second.',
    'The old line gave ten mbps, the new line one hundred megabits per second.',
    'The old home used ten kilowatt hours, the new home thirty-six thousand kilojoules.',
    'The old phone held five hundred megabytes, the new phone two gigabytes.',
  ];
  const comp = (subject: string, leftValue: string, rightValue: string) => ({
    grammar: 'comparison', subject, action: '', visual: subject,
    hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
    sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
    leftValue, rightValue });
  const plan = validateModelPlan({ topic: 'data', arc: 'old to new',
    bgmMood: 'sparse', lines: caps.map((_, i) => ({
      ...(i === 0 ? comp('phone', 'five hundred megabytes', 'two gigabytes')
        : i === 1 ? comp('line', 'ten megabits per second', 'one hundred megabits per second')
        : i === 2 ? comp('file', 'five hundred kilobytes', 'two megabytes')
        : i === 3 ? comp('drive', 'one terabyte', 'five hundred gigabytes')
        : i === 4 ? comp('motor', 'three thousand revolutions per minute', 'fifty hertz')
        : i === 5 ? comp('screen', 'sixty times per second', 'thirty times per second')
        : i === 6 ? comp('line', 'ten mbps', 'one hundred megabits per second')
        : i === 7 ? comp('home', 'ten kilowatt hours', 'thirty-six thousand kilojoules')
        // Invented ninety gigabytes (line says two): must drop.
        : comp('phone', 'five hundred megabytes', 'ninety gigabytes')), i })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // No data units existed: 500 vs 2 parsed as bare counts
  // and drew at the clamp, inverting the claim; megabits
  // per second and times per second dropped outright;
  // revolutions per minute truncated at the value cap.
  assert.equal(modelComparisonRatio(plan.lines[0]), 0.25);
  assert.equal(modelComparisonRatio(plan.lines[1]), 0.1);
  assert.equal(modelComparisonRatio(plan.lines[2]), 0.25);
  assert.equal(modelComparisonRatio(plan.lines[3]), 2);
  assert.equal(modelComparisonRatio(plan.lines[4]), 1);
  assert.equal(modelComparisonRatio(plan.lines[5]), 2);
  assert.equal(modelComparisonRatio(plan.lines[6]), 0.1);
  assert.equal(modelComparisonRatio(plan.lines[7]), 1);
  assert.equal(plan.lines[8].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('physical and binary units convert: psi, radians, volts, amps, newtons, mebibytes, ppm', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['tyre', 'The old tyre held ten psi, the new tyre one bar.', 'ten psi', 'one bar'],
    ['tank', 'The old tank held one hundred kilopascals, the new tank one atmosphere.', 'one hundred kilopascals', 'one atmosphere'],
    ['gauge', 'The old gauge read seven hundred sixty millimetres of mercury, the new gauge one atmosphere.', 'seven hundred sixty millimetres of mercury', 'one atmosphere'],
    ['turn', 'The old turn was ninety degrees, the new turn one point five seven radians.', 'ninety degrees', 'one point five seven radians'],
    ['drift', 'The old drift was sixty arcminutes, the new drift one degree.', 'sixty arcminutes', 'one degree'],
    ['signal', 'The old signal was five hundred millivolts, the new signal one volt.', 'five hundred millivolts', 'one volt'],
    ['line', 'The old line carried two kilo volts, the new line one thousand volts.', 'two kilo volts', 'one thousand volts'],
    ['charger', 'The old charger gave five hundred milliamps, the new charger one amp.', 'five hundred milliamps', 'one amp'],
    ['jug', 'The old jug held five decilitres, the new jug one litre.', 'five decilitres', 'one litre'],
    ['grain', 'The old grain measured five hundred micrometres, the new grain one millimetre.', 'five hundred micrometres', 'one millimetre'],
    ['lamp', 'The old lamp used five hundred milliwatts, the new lamp one watt.', 'five hundred milliwatts', 'one watt'],
    ['store', 'The old store held five hundred twelve mebibytes, the new store one gibibyte.', 'five hundred twelve mebibytes', 'one gibibyte'],
    ['drive', 'The old drive held one thousand gibibytes, the new drive one tebibyte.', 'one thousand gibibytes', 'one tebibyte'],
    ['fall', 'The old fall accelerated at ten metres per second squared, the new fall one g-force.', 'ten metres per second squared', 'one g-force'],
    ['cable', 'The old cable pulled with five hundred newtons, the new cable one kilonewton.', 'five hundred newtons', 'one kilonewton'],
    ['water', 'The old water held five thousand parts per million, the new water one percent.', 'five thousand parts per million', 'one percent'],
    // Invented ninety psi (line says ten): must drop.
    ['tyre', 'The old tyre held ten psi, the new tyre one bar.', 'ten psi', 'ninety psi'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'physical units', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // No pressure/angle/voltage/current/force family existed,
  // and SI-prefixed/binary units were unknown words: the
  // amounts parsed as bare counts (10 against 1, 500 against
  // 1, 512 against 1) and drew at the clamp, inverting half
  // and quarter claims; parts per million dropped outright.
  assert.deepEqual(plan.lines.slice(0, 16).map(l => modelComparisonRatio(l)),
    [0.689, 0.987, 1, 1.001, 1, 0.5, 2, 0.5, 0.5, 0.5, 0.5, 0.5, 0.977, 1.02, 0.5, 0.5]);
  assert.equal(plan.lines[16].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('torque/luminance/density/fuel/mach units convert, fuel reciprocal', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['engine', 'The old engine made one hundred newton metres, the new engine one hundred pound feet.', 'one hundred newton metres', 'one hundred pound feet'],
    ['screen', 'The old screen glowed at five hundred nits, the new screen one thousand candela per square metre.', 'five hundred nits', 'one thousand candela per square metre'],
    ['room', 'The old room lit at one hundred lux, the new room ten foot candles.', 'one hundred lux', 'ten foot candles'],
    ['block', 'The old block weighed one gram per cubic centimetre, the new block one thousand kilograms per cubic metre.', 'one gram per cubic centimetre', 'one thousand kilograms per cubic metre'],
    ['car', 'The old car did fifty miles per gallon, the new car five litres per hundred kilometres.', 'fifty miles per gallon', 'five litres per hundred kilometres'],
    ['car', 'The old car did twenty kilometres per litre, the new car five litres per hundred kilometres.', 'twenty kilometres per litre', 'five litres per hundred kilometres'],
    ['jet', 'The old jet flew at mach two, the new jet two thousand four hundred fifty kilometres per hour.', 'mach two', 'two thousand four hundred fifty kilometres per hour'],
    // Invented ninety pound feet (line says one hundred): drop.
    ['engine', 'The old engine made one hundred newton metres, the new engine one hundred pound feet.', 'one hundred newton metres', 'ninety pound feet'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'compound units', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // No torque/luminance/illuminance/density family existed:
  // newton metres dropped, nits and lux drew equal, density
  // inverted at the clamp; fuel economy is an inverse pair
  // (mpg/km-per-litre against litres per hundred km) and
  // drew equal; mach two against km/h drew equal.
  assert.deepEqual(plan.lines.slice(0, 7).map(l => modelComparisonRatio(l)),
    [0.738, 0.5, 0.929, 1, 0.941, 1, 1]);
  assert.equal(plan.lines[7].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('colloquial/count/power measures convert: millennium, gross, baker dozen, threescore, powers, quid, kilos', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['wait', 'The old wait was a millennium, the new wait five hundred years.', 'a millennium', 'five hundred years'],
    ['box', 'The old box held a gross of eggs, the new box seventy-two eggs.', 'a gross', 'seventy-two'],
    ['box', "The old box held a baker's dozen, the new box twelve rolls.", "a baker's dozen", 'twelve'],
    ['age', 'The old age was threescore years, the new age thirty years.', 'threescore years', 'thirty years'],
    ['count', 'The old count was ten to the sixth power, the new count one million.', 'ten to the sixth power', 'one million'],
    ['count', 'The old count was six orders of magnitude, the new count one million.', 'six orders of magnitude', 'one million'],
    ['count', 'The old count was two to the power of ten, the new count one thousand twenty-four.', 'two to the power of ten', 'one thousand twenty-four'],
    ['dose', 'The old dose was five cc, the new dose ten millilitres.', 'five cc', 'ten millilitres'],
    ['price', 'The old price was five quid, the new price ten pounds sterling.', 'five quid', 'ten pounds sterling'],
    ['price', 'The old price was five bucks, the new price ten dollars.', 'five bucks', 'ten dollars'],
    ['weight', 'The old weight was ten kilos, the new weight five kilograms.', 'ten kilos', 'five kilograms'],
    ['speed', 'The old speed was sixty klicks per hour, the new speed thirty kilometres per hour.', 'sixty klicks per hour', 'thirty kilometres per hour'],
    // Invented seventh power (line says sixth): must drop.
    ['count', 'The old count was ten to the sixth power, the new count one million.', 'ten to the seventh power', 'one million'],
    // Invented gross (line says seventy-two only): must drop.
    ['box', 'The old box held seventy-two eggs, the new box twelve eggs.', 'a gross', 'twelve'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'colloquial measures', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Millennium/gross/threescore dropped outright and drew
  // equal; baker's dozen parsed as twelve; ten to the sixth
  // power and six orders of magnitude drew at the clamp
  // against one million, inverting equal claims; cc, quid,
  // bucks, kilos and klicks drew honest-equal.
  assert.deepEqual(plan.lines.slice(0, 12).map(l => modelComparisonRatio(l)),
    [2, 2, 1.083, 2, 1, 1, 1, 0.5, 0.5, 0.5, 2, 2]);
  assert.equal(plan.lines[12].leftValue, null);
  assert.equal(plan.lines[13].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('aspect and dimension by-forms size by aspect or area, never a sum', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['screen', 'The old screen was sixteen by nine, the new screen four by three.', 'sixteen by nine', 'four by three'],
    ['screen', 'The old screen was nine by sixteen, the new screen sixteen by nine.', 'nine by sixteen', 'sixteen by nine'],
    ['screen', 'The old screen was twenty-one by nine, the new screen sixteen by nine.', 'twenty-one by nine', 'sixteen by nine'],
    ['photo', 'The old photo was three by two, the new photo one by one.', 'three by two', 'one by one'],
    ['screen', 'The old screen was 16 by 9, the new screen 4 by 3.', '16 by 9', '4 by 3'],
    ['screen', 'The old screen was 16:9, the new screen four by three.', '16:9', 'four by three'],
    ['print', 'The old print was ten by eight inches, the new print five by four inches.', 'ten by eight inches', 'five by four inches'],
    ['room', 'The old room was ten by eight metres, the new room five by four metres.', 'ten by eight metres', 'five by four metres'],
    ['screen', 'The old screen was 1920 by 1080, the new screen 1280 by 720.', '1920 by 1080', '1280 by 720'],
    // Invented twenty-one by nine (line says four by three): drop.
    ['screen', 'The old screen was sixteen by nine, the new screen four by three.', 'sixteen by nine', 'twenty-one by nine'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'aspect measures', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // "Sixteen by nine" summed to 25 against 7 and drew 3.571
  // for a 1.333 claim; nine-by-sixteen drew equal; unit
  // dimensions dropped outright and drew equal.
  assert.deepEqual(plan.lines.slice(0, 9).map(l => modelComparisonRatio(l)),
    [1.333, 0.316, 1.313, 1.5, 1.333, 1.333, 4, 4, 2.25]);
  assert.equal(plan.lines[9].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('log scales convert exponentially: decibels, quake magnitude, pH, euro cents', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['sound', 'The old sound was thirty decibels, the new sound sixty decibels.', 'thirty decibels', 'sixty decibels'],
    ['sound', 'The old sound was sixty decibels, the new sound seventy decibels.', 'sixty decibels', 'seventy decibels'],
    ['quake', 'The old quake was magnitude six, the new quake magnitude seven.', 'magnitude six', 'magnitude seven'],
    ['quake', 'The old quake was magnitude six point five, the new quake magnitude six.', 'magnitude six point five', 'magnitude six'],
    ['juice', 'The old juice was pH three, the new juice pH six.', 'pH three', 'pH six'],
    ['juice', 'The old juice had a pH of four, the new juice a pH of five.', 'pH of four', 'pH of five'],
    ['price', 'The old price was fifty euro cents, the new price one euro.', 'fifty euro cents', 'one euro'],
    // "Orders of magnitude" is a count, not an earthquake.
    ['count', 'The old count was six orders of magnitude, the new count one million.', 'six orders of magnitude', 'one million'],
    // Invented ninety decibels (line says sixty): must drop.
    ['sound', 'The old sound was thirty decibels, the new sound sixty decibels.', 'thirty decibels', 'ninety decibels'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'log scales', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Log scales drew linearly: thirty against sixty decibels
  // at 0.5 (intensity ratio 1/1000, clamped), magnitude six
  // against seven at 0.941 (energy ratio 1/31.6, clamped),
  // pH three against six at 0.5 when lower pH is a thousand
  // times more acidic; fifty euro cents dropped outright.
  assert.deepEqual(plan.lines.slice(0, 8).map(l => modelComparisonRatio(l)),
    [1 / 12, 0.1, 1 / 12, 5.623, 12, 10, 0.5, 1]);
  assert.equal(plan.lines[8].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('named scales convert to their quantity: Richter, f-stop, Beaufort, pixel height, lumens', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['quake', 'The old quake was six on the Richter scale, the new quake seven on the Richter scale.', 'six on the Richter scale', 'seven on the Richter scale'],
    ['quake', 'The old quake was magnitude six, the new quake seven on the Richter scale.', 'magnitude six', 'seven on the Richter scale'],
    ['quake', 'The old quake was six point five on the Richter scale, the new quake magnitude six.', 'six point five on the Richter scale', 'magnitude six'],
    ['lens', 'The old lens was f two point eight, the new lens f five point six.', 'f two point eight', 'f five point six'],
    ['lens', 'The old lens was f/2.8, the new lens f/5.6.', 'f/2.8', 'f/5.6'],
    ['wind', 'The old wind was Beaufort six, the new wind Beaufort twelve.', 'Beaufort six', 'Beaufort twelve'],
    ['screen', 'The old screen was seven twenty p, the new screen ten eighty p.', 'seven twenty p', 'ten eighty p'],
    ['screen', 'The old screen was 720p, the new screen 1080p.', '720p', '1080p'],
    ['lamp', 'The old lamp gave five hundred lumens, the new lamp one thousand lumens.', 'five hundred lumens', 'one thousand lumens'],
    // Lumens against candela is two quantities: honest-equal,
    // never the clamp the bare counts drew.
    ['lamp', 'The old lamp gave five hundred lumens, the new lamp one candela.', 'five hundred lumens', 'one candela'],
    // Invented f one point four (line says f five point six):
    // must drop.
    ['lens', 'The old lens was f two point eight, the new lens f five point six.', 'f two point eight', 'f one point four'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'named scales', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Named scales drew by their number, not their quantity:
  // Richter six against seven at 0.857 linear and equal
  // against "magnitude six", f/2.8 against f/5.6 at 0.5
  // when the smaller f-number admits four times the light,
  // Beaufort six against twelve at 0.5, and 720p against
  // 1080p at 0.667 linear ("seven twenty p" summed to 27).
  assert.deepEqual(plan.lines.slice(0, 10).map(l => modelComparisonRatio(l)),
    [1 / 12, 1 / 12, 5.623, 4, 4, 0.354, 0.444, 0.444, 0.5, 1]);
  assert.equal(plan.lines[10].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('spelled compound rates convert: frames/dots per, milliamp/watt hours, words per minute', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['camera', 'The old camera shot twenty-four frames per second, the new camera sixty frames per second.', 'twenty-four frames per second', 'sixty frames per second'],
    ['camera', 'The old camera shot 24 fps, the new camera sixty frames per second.', '24 fps', 'sixty frames per second'],
    ['screen', 'The old screen refreshed at sixty frames per second, the new screen one hundred twenty hertz.', 'sixty frames per second', 'one hundred twenty hertz'],
    ['print', 'The old print was three hundred dots per inch, the new print six hundred pixels per inch.', 'three hundred dots per inch', 'six hundred pixels per inch'],
    ['battery', 'The old battery held five thousand milliamp hours, the new battery ten thousand milliamp hours.', 'five thousand milliamp hours', 'ten thousand milliamp hours'],
    ['battery', 'The old battery held five amp hours, the new battery five thousand milliamp hours.', 'five amp hours', 'five thousand milliamp hours'],
    ['battery', 'The old battery held five hundred watt hours, the new battery one kilowatt hour.', 'five hundred watt hours', 'one kilowatt hour'],
    ['reader', 'The old reader read one hundred words per minute, the new reader two hundred words per minute.', 'one hundred words per minute', 'two hundred words per minute'],
    ['patient', 'The old patient took ten breaths per minute, the new patient twenty breaths per minute.', 'ten breaths per minute', 'twenty breaths per minute'],
    ['water', 'The old water held five milligrams per litre, the new water five grams per litre.', 'five milligrams per litre', 'five grams per litre'],
    // Invented ninety frames per second (line says sixty):
    // must drop.
    ['camera', 'The old camera shot twenty-four frames per second, the new camera sixty frames per second.', 'twenty-four frames per second', 'ninety frames per second'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'compound rates', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Spelled compound units dropped outright and drew equal:
  // frames/dots/pixels/words/breaths per… (head noun not
  // measure vocab), milliamp/watt hours (torn into current/
  // power overwritten by time); milligrams per litre drew
  // equal against grams per litre, a thousandfold claim.
  assert.deepEqual(plan.lines.slice(0, 10).map(l => modelComparisonRatio(l)),
    [0.4, 0.4, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1 / 12]);
  assert.equal(plan.lines[10].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('count-noun rates convert: people per area, deaths per hundred thousand, per capita', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['city', 'The old city held five hundred people per square kilometre, the new city one thousand people per square kilometre.', 'five hundred people per square kilometre', 'one thousand people per square kilometre'],
    ['city', 'The old city held five hundred people per square mile, the new city five hundred people per square kilometre.', 'five hundred people per square mile', 'five hundred people per square kilometre'],
    ['town', 'The old town built ten homes per hectare, the new town ten homes per acre.', 'ten homes per hectare', 'ten homes per acre'],
    ['rate', 'The old rate was ten deaths per hundred thousand people, the new rate twenty deaths per hundred thousand people.', 'ten deaths per hundred thousand people', 'twenty deaths per hundred thousand people'],
    ['rate', 'The old rate was ten deaths per hundred thousand people, the new rate ten deaths per million people.', 'ten deaths per hundred thousand people', 'ten deaths per million people'],
    ['income', 'The old income was one hundred dollars per capita, the new income two hundred dollars per person.', 'one hundred dollars per capita', 'two hundred dollars per person'],
    // Per capita against per household is two denominators:
    // honest-equal, never sized as the same claim.
    ['income', 'The old income was one hundred dollars per capita, the new income one hundred dollars per household.', 'one hundred dollars per capita', 'one hundred dollars per household'],
    ['school', 'The old school had thirty students per teacher, the new school fifteen students per teacher.', 'thirty students per teacher', 'fifteen students per teacher'],
    ['health', 'The old health count was ten cases per million, the new health count ten cases per hundred thousand.', 'ten cases per million', 'ten cases per hundred thousand'],
    ['clinic', 'The old clinic had five doctors per ten thousand people, the new clinic five doctors per hundred thousand people.', 'five doctors per ten thousand people', 'five doctors per hundred thousand people'],
    // Invented ninety deaths (line says twenty): must drop.
    ['rate', 'The old rate was ten deaths per hundred thousand people, the new rate twenty deaths per hundred thousand people.', 'ten deaths per hundred thousand people', 'ninety deaths per hundred thousand people'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'count rates', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Count-noun rates dropped outright and drew equal: the
  // head noun (people, homes, deaths) was not measure
  // vocab, the denominator amount (hundred thousand) had
  // nowhere to go, and "per square kilometre" would have
  // divided by length, not area. Per capita drew right only
  // by bare-dollar coincidence.
  assert.deepEqual(plan.lines.slice(0, 10).map(l => modelComparisonRatio(l)),
    [0.5, 0.386, 0.405, 0.5, 10, 0.5, 1, 2, 0.1, 10]);
  assert.equal(plan.lines[10].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unknown counted nouns are their own family: goats per hectare, wells per village, dollars per goat', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['farm', 'The old farm kept ten goats per hectare, the new farm twenty goats per hectare.', 'ten goats per hectare', 'twenty goats per hectare'],
    ['farm', 'The old farm kept ten goats per hectare, the new farm ten goats per acre.', 'ten goats per hectare', 'ten goats per acre'],
    ['village', 'The old village had two wells per village, the new village four wells per village.', 'two wells per village', 'four wells per village'],
    ['town', 'The old town had three libraries per ten thousand residents, the new town six libraries per ten thousand residents.', 'three libraries per ten thousand residents', 'six libraries per ten thousand residents'],
    ['ward', 'The old ward counted ten falls per hundred wards, the new ward twenty falls per hundred wards.', 'ten falls per hundred wards', 'twenty falls per hundred wards'],
    ['farm', 'The old farm kept ten dairy goats per hectare, the new farm twenty dairy goats per hectare.', 'ten dairy goats per hectare', 'twenty dairy goats per hectare'],
    ['route', 'The old route had three bus stops, the new route six bus stops.', 'three bus stops', 'six bus stops'],
    // An elliptical side omitting the noun is the same claim.
    ['farm', 'The old farm kept ten goats per hectare, the new farm twenty per hectare.', 'ten goats per hectare', 'twenty per hectare'],
    // Different counted things never size against each
    // other: honest-equal with both values kept, never the
    // cross-thing 0.5 the ignored noun drew.
    ['income', 'The old income was one hundred dollars per goat, the new income two hundred dollars per sheep.', 'one hundred dollars per goat', 'two hundred dollars per sheep'],
    ['farm', 'The old farm kept ten goats, the new farm twenty sheep.', 'ten goats', 'twenty sheep'],
    ['farm', 'The old farm kept ten goats per hectare, the new farm ten sheep per hectare.', 'ten goats per hectare', 'ten sheep per hectare'],
    // Invented thirty goats (line says twenty): must drop.
    ['farm', 'The old farm kept ten goats per hectare, the new farm twenty goats per hectare.', 'ten goats per hectare', 'thirty goats per hectare'],
    // Invented sheep (line counts goats): must drop, not
    // ground on the twenty alone.
    ['farm', 'The old farm kept ten goats, the new farm twenty goats.', 'ten goats', 'twenty sheep'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'unknown counted nouns', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // The curated count-noun table cannot list every thing a
  // script counts: "ten goats per hectare", "three
  // libraries per ten thousand residents" and "ten falls
  // per hundred beds" dropped outright and drew equal,
  // while dollars per goat against dollars per sheep and
  // plain goats against sheep sized cross-thing at 0.5.
  assert.deepEqual(plan.lines.slice(0, 11).map(l => modelComparisonRatio(l)),
    [0.5, 0.405, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 1, 1]);
  // Honest-equal cross-thing sides keep their values; only
  // invented measures drop.
  assert.equal(plan.lines[8].rightValue, 'two hundred dollars per sheep');
  assert.equal(plan.lines[9].rightValue, 'twenty sheep');
  assert.equal(plan.lines[11].rightValue, null);
  assert.equal(plan.lines[12].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('context-named scales convert: star magnitude, stops, hurricane category, force wind, 4k video', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['star', 'The old star was magnitude five star, the new star magnitude six star.', 'magnitude five star', 'magnitude six star'],
    ['star', 'The old star had apparent magnitude two, the new star apparent magnitude three.', 'apparent magnitude two', 'apparent magnitude three'],
    ['star', 'The old star was magnitude one star, the new star magnitude six star.', 'magnitude one star', 'magnitude six star'],
    ['quake', 'The old quake was magnitude six earthquake, the new quake magnitude seven earthquake.', 'magnitude six earthquake', 'magnitude seven earthquake'],
    ['lamp', 'The old lamp was three stops brighter, the new lamp one stop brighter.', 'three stops brighter', 'one stop brighter'],
    ['room', 'The old room was two stops darker, the new room four stops darker.', 'two stops darker', 'four stops darker'],
    ['storm', 'The old storm was a category three hurricane, the new storm a category five hurricane.', 'category three hurricane', 'category five hurricane'],
    ['storm', 'The old storm was a category one hurricane, the new storm a category five hurricane.', 'category one hurricane', 'category five hurricane'],
    ['wind', 'The old wind was force six wind, the new wind force twelve wind.', 'force six wind', 'force twelve wind'],
    ['wind', 'The old wind was force six gale, the new wind beaufort twelve.', 'force six gale', 'beaufort twelve'],
    ['camera', 'The old camera shot four k video, the new camera ten eighty p video.', 'four k video', 'ten eighty p video'],
    ['camera', 'The old camera shot 4k video, the new camera 1080p video.', '4k video', '1080p video'],
    ['camera', 'The old camera shot eight k video, the new camera four k video.', 'eight k video', 'four k video'],
    // Context absent stays a plain count: 4k followers are
    // not a resolution, bus stops are not exposure stops.
    ['channel', 'The old channel had four k followers, the new channel eight k followers.', 'four k followers', 'eight k followers'],
    ['route', 'The old route had three bus stops, the new route six bus stops.', 'three bus stops', 'six bus stops'],
    // Star brightness against quake energy is two scales:
    // honest-equal, never sized as one claim.
    ['reading', 'The old reading was magnitude five star, the new reading magnitude six earthquake.', 'magnitude five star', 'magnitude six earthquake'],
    // Invented eight k (line says four k): must drop.
    ['camera', 'The old camera shot four k video, the new camera ten eighty p video.', 'eight k video', 'ten eighty p video'],
    // Invented category five (line says four): must drop.
    ['storm', 'The old storm was a category three hurricane, the new storm a category four hurricane.', 'category three hurricane', 'category five hurricane'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'context scales', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // The context names the scale: star magnitude dropped
  // outright (and is an inverse log — smaller is brighter,
  // five magnitudes a hundredfold), earthquake magnitude
  // drew equal, photographic stops drew linear, hurricane
  // category and force wind drew linear/equal, and four k
  // video against ten eighty p inverted at the clamp.
  assert.deepEqual(plan.lines.slice(0, 16).map(l => modelComparisonRatio(l)),
    [2.512, 2.512, 12, 1 / 12, 4, 0.25, 0.706, 0.5, 0.354, 0.354,
     4, 4, 4, 0.5, 0.5, 1]);
  assert.equal(plan.lines[16].leftValue, null);
  assert.equal(plan.lines[17].rightValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('everyday spoken units convert: tablespoons, quintals, tola, katha, imperial gallons, megs, pairs', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['spoon', 'The old spoon held two tablespoons, the new spoon three teaspoons.', 'two tablespoons', 'three teaspoons'],
    ['spoon', 'The old spoon held two teaspoons, the new spoon five millilitres.', 'two teaspoons', 'five millilitres'],
    ['cup', 'The old cup held two cups, the new cup two hundred forty millilitres.', 'two cups', 'two hundred forty millilitres'],
    ['cup', 'The old cup held one cup, the new cup sixteen tablespoons.', 'one cup', 'sixteen tablespoons'],
    ['sack', 'The old sack weighed two quintals, the new sack one hundred kilograms.', 'two quintals', 'one hundred kilograms'],
    ['sack', 'The old sack weighed fifty kilograms, the new sack one quintal.', 'fifty kilograms', 'one quintal'],
    ['ring', 'The old ring weighed ten grams, the new ring one tola.', 'ten grams', 'one tola'],
    ['ring', 'The old ring weighed one bhori, the new ring one tola.', 'one bhori', 'one tola'],
    ['rice', 'The old rice sack held one maund, the new rice sack forty seers.', 'one maund', 'forty seers'],
    ['rice', 'The old rice sack held ten kilograms, the new rice sack one maund.', 'ten kilograms', 'one maund'],
    ['plot', 'The old plot was forty katha, the new plot one bigha.', 'forty katha', 'one bigha'],
    ['plot', 'The old plot was one bigha, the new plot one acre.', 'one bigha', 'one acre'],
    ['tank', 'The old tank held two imperial gallons, the new tank one gallon.', 'two imperial gallons', 'one gallon'],
    ['file', 'The old file was two hundred fifty megs, the new file one gigabyte.', 'two hundred fifty megs', 'one gigabyte'],
    ['file', 'The old file was five gigs, the new file ten gigabytes.', 'five gigs', 'ten gigabytes'],
    // Link speed megs are megabits, not megabytes.
    ['link', 'The old link ran ten megs per second, the new link twenty megabits per second.', 'ten megs per second', 'twenty megabits per second'],
    ['shoes', 'The old shop sold a pair of shoes, the new shop four shoes.', 'a pair of shoes', 'four shoes'],
    ['shoes', 'The old shop sold two pairs of shoes, the new shop four shoes.', 'two pairs of shoes', 'four shoes'],
    // Invented three tablespoons (line says two): must drop.
    ['spoon', 'The old spoon held two tablespoons, the new spoon three teaspoons.', 'three tablespoons', 'three teaspoons'],
    // Invented ninety megs (line says two hundred fifty).
    ['file', 'The old file was two hundred fifty megs, the new file one gigabyte.', 'ninety megs', 'one gigabyte'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'everyday units', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Kitchen volume, South Asian land/weight, imperial
  // volume, colloquial data and pairs had no conversion:
  // every one drew honest-equal (pairs at half the claim).
  assert.deepEqual(plan.lines.slice(0, 18).map(l => modelComparisonRatio(l)),
    [2, 2, 2, 1, 2, 0.5, 0.857, 1, 1, 0.268, 2, 0.331,
     2.402, 0.25, 0.5, 0.5, 0.5, 1]);
  assert.equal(plan.lines[18].leftValue, null);
  assert.equal(plan.lines[19].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('spoken rates without per convert: a/an, every, each, daily, per dozen', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['speed', 'The old speed was twenty metres a second, the new speed thirty six kilometres per hour.', 'twenty metres a second', 'thirty six kilometres per hour'],
    ['speed', 'The old speed was sixty kilometres an hour, the new speed thirty kilometres per hour.', 'sixty kilometres an hour', 'thirty kilometres per hour'],
    ['flow', 'The old flow was ten litres a minute, the new flow three hundred litres per hour.', 'ten litres a minute', 'three hundred litres per hour'],
    ['wage', 'The old wage was ten dollars an hour, the new wage eighty dollars per day.', 'ten dollars an hour', 'eighty dollars per day'],
    ['price', 'The old price was twenty rupees a kilo, the new price ten rupees per kilogram.', 'twenty rupees a kilo', 'ten rupees per kilogram'],
    ['price', 'The old price was sixty rupees a litre, the new price thirty rupees per litre.', 'sixty rupees a litre', 'thirty rupees per litre'],
    ['bell', 'The old bell rang three times a day, the new bell once a week.', 'three times a day', 'once a week'],
    ['ferry', 'The old ferry sailed twice a day, the new ferry once a day.', 'twice a day', 'once a day'],
    ['hens', 'The old hens laid ten eggs a day, the new hens five eggs per day.', 'ten eggs a day', 'five eggs per day'],
    ['growth', 'The old growth was five percent a year, the new growth ten percent per year.', 'five percent a year', 'ten percent per year'],
    ['flow', 'The old flow was ten litres every day, the new flow twenty litres per day.', 'ten litres every day', 'twenty litres per day'],
    ['bell', 'The old bell rang three times every week, the new bell once every week.', 'three times every week', 'once every week'],
    ['wage', 'The old wage was ten dollars each hour, the new wage five dollars per hour.', 'ten dollars each hour', 'five dollars per hour'],
    ['bell', 'The old bell rang three times daily, the new bell once weekly.', 'three times daily', 'once weekly'],
    ['flow', 'The old flow was ten litres daily, the new flow twenty litres per day.', 'ten litres daily', 'twenty litres per day'],
    ['wage', 'The old wage was ten dollars hourly, the new wage five dollars per hour.', 'ten dollars hourly', 'five dollars per hour'],
    ['price', 'The old price was sixty rupees per dozen, the new price ten rupees per egg.', 'sixty rupees per dozen', 'ten rupees per egg'],
    ['price', 'The old price was twenty dollars per pair, the new price five dollars per shoe.', 'twenty dollars per pair', 'five dollars per shoe'],
    ['flow', 'The old flow was ten litres every two days, the new flow five litres per day.', 'ten litres every two days', 'five litres per day'],
    ['flow', 'The old flow was ten litres every other day, the new flow five litres per day.', 'ten litres every other day', 'five litres per day'],
    ['bell', 'The old bell rang twice a second, the new bell two hertz.', 'twice a second', 'two hertz'],
    ['ticket', 'The old ticket cost ten dollars a ticket, the new ticket five dollars per ticket.', 'ten dollars a ticket', 'five dollars per ticket'],
    // Controls: of/half before an hour is a duration, never
    // a rate — these sized right before and must stay right.
    ['wait', 'The old wait was a quarter of an hour, the new wait thirty minutes.', 'a quarter of an hour', 'thirty minutes'],
    ['wait', 'The old wait was half an hour, the new wait one hour.', 'half an hour', 'one hour'],
    ['wait', 'The old wait was an hour and a half, the new wait three hours.', 'an hour and a half', 'three hours'],
    // Invented twenty metres a second (line says ten).
    ['speed', 'The old speed was ten metres a second, the new speed thirty six kilometres per hour.', 'twenty metres a second', 'thirty six kilometres per hour'],
    // Invented three times daily (line says once).
    ['bell', 'The old bell rang once daily, the new bell twice daily.', 'three times daily', 'twice daily'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'spoken rates', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // The denominator spoken as a/an/every/each/daily was
  // never read as a rate: every one drew honest-equal, and
  // "three times a day" dropped outright. Per dozen/pair
  // multiplied the numerator instead of dividing by it.
  assert.deepEqual(plan.lines.slice(0, 25).map(l => modelComparisonRatio(l)),
    [2, 2, 2, 3, 2, 2, 12, 2, 2, 0.5, 0.5, 3, 2, 12, 0.5,
     2, 0.5, 2, 1, 1, 1, 2, 0.5, 0.5, 0.5]);
  assert.equal(plan.lines[25].leftValue, null);
  assert.equal(plan.lines[26].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('compound mixed-unit measures sum their segments: hours+minutes, dollars+cents, feet+inches', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['wait', 'The old wait was ninety seconds, the new wait one minute thirty seconds.', 'ninety seconds', 'one minute thirty seconds'],
    ['journey', 'The old journey took two hours fifteen minutes, the new journey one hour.', 'two hours fifteen minutes', 'one hour'],
    ['journey', 'The old journey took one hour fifteen minutes, the new journey seventy five minutes.', 'one hour fifteen minutes', 'seventy five minutes'],
    ['price', 'The old price was one dollar fifty cents, the new price three dollars.', 'one dollar fifty cents', 'three dollars'],
    ['price', 'The old price was two pounds fifty pence, the new price five pounds sterling.', 'two pounds fifty pence', 'five pounds sterling'],
    ['man', 'The old man stood six feet two inches, the new man three feet one inch.', 'six feet two inches', 'three feet one inch'],
    ['boxer', 'The old boxer weighed ten stone seven pounds, the new boxer five stone.', 'ten stone seven pounds', 'five stone'],
    ['sack', 'The old sack weighed two kilograms five hundred grams, the new sack five kilograms.', 'two kilograms five hundred grams', 'five kilograms'],
    ['ribbon', 'The old ribbon measured one metre fifty centimetres, the new ribbon three metres.', 'one metre fifty centimetres', 'three metres'],
    ['jug', 'The old jug held two litres five hundred millilitres, the new jug five litres.', 'two litres five hundred millilitres', 'five litres'],
    ['wait', 'The old wait lasted one year six months, the new wait three years.', 'one year six months', 'three years'],
    ['trip', 'The old trip lasted two weeks three days, the new trip seventeen days.', 'two weeks three days', 'seventeen days'],
    ['price', 'The old price was ten rupees fifty paise, the new price twenty one rupees.', 'ten rupees fifty paise', 'twenty one rupees'],
    ['journey', 'The old journey took two hours and fifteen minutes, the new journey one hour.', 'two hours and fifteen minutes', 'one hour'],
    ['shift', 'The old shift ran one hour fifteen minutes per day, the new shift seventy five minutes per day.', 'one hour fifteen minutes per day', 'seventy five minutes per day'],
    ['field', 'The old field yielded two kilograms five hundred grams per square kilometre, the new field five kilograms per square kilometre.', 'two kilograms five hundred grams per square kilometre', 'five kilograms per square kilometre'],
    // Invented three hours fifteen minutes (line says two).
    ['journey', 'The old journey took two hours fifteen minutes, the new journey one hour.', 'three hours fifteen minutes', 'one hour'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'compound measures', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // The bare numbers added and the last unit sized the whole:
  // one hour fifteen minutes drew 0.213 against seventy-five
  // minutes, one dollar fifty cents 0.17 against three
  // dollars, five feet six inches 0.167 against sixty-six
  // inches — every compound claim shrank or inverted.
  assert.deepEqual(plan.lines.slice(0, 16).map(l => modelComparisonRatio(l)),
    [1, 2.25, 1, 0.5, 0.5, 2, 2.1, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 2.25, 1, 0.5]);
  assert.equal(plan.lines[16].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('adjective counted rates, group-and-a-half, fraction of counted things', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['herd', 'The old herd was ten dairy goats a day, the new herd five dairy goats per day.', 'ten dairy goats a day', 'five dairy goats per day'],
    ['herd', 'The old herd was ten dairy goats every day, the new herd five dairy goats per day.', 'ten dairy goats every day', 'five dairy goats per day'],
    ['herd', 'The old herd was ten small dairy goats a day, the new herd five small dairy goats per day.', 'ten small dairy goats a day', 'five small dairy goats per day'],
    ['herd', 'The old herd was ten dairy goats each day, the new herd five dairy goats per day.', 'ten dairy goats each day', 'five dairy goats per day'],
    ['herd', 'The old herd was ten dairy goats every two days, the new herd five dairy goats per day.', 'ten dairy goats every two days', 'five dairy goats per day'],
    ['herd', 'The old herd was twenty five dairy goats a day, the new herd five dairy goats per day.', 'twenty five dairy goats a day', 'five dairy goats per day'],
    // Cross-thing stays honest-equal: cows are not goats.
    ['herd', 'The old herd was ten dairy cows a day, the new herd five dairy goats per day.', 'ten dairy cows a day', 'five dairy goats per day'],
    ['basket', 'The old basket held a dozen and a half eggs, the new basket nine eggs.', 'a dozen and a half eggs', 'nine eggs'],
    ['basket', 'The old basket held one and a half dozen eggs, the new basket nine eggs.', 'one and a half dozen eggs', 'nine eggs'],
    ['basket', 'The old basket held three and a half dozen eggs, the new basket twenty one eggs.', 'three and a half dozen eggs', 'twenty one eggs'],
    ['basket', 'The old basket held a dozen and three quarters eggs, the new basket twenty one eggs.', 'a dozen and three quarters eggs', 'twenty one eggs'],
    ['shelf', 'The old shelf held a pair and a half of shoes, the new shelf three shoes.', 'a pair and a half of shoes', 'three shoes'],
    ['shelf', 'The old shelf held two and a half pairs of shoes, the new shelf five shoes.', 'two and a half pairs of shoes', 'five shoes'],
    ['crew', 'The old crew numbered a score and a half men, the new crew thirty men.', 'a score and a half men', 'thirty men'],
    ['village', 'The old village saw three out of four people leave, the new village one out of two people leave.', 'three out of four people', 'one out of two people'],
    ['village', 'The old village saw three in four people leave, the new village one in two people leave.', 'three in four people', 'one in two people'],
    ['wells', 'The old wells failed three out of every ten wells, the new wells one out of every ten wells.', 'three out of every ten wells', 'one out of every ten wells'],
    ['village', 'The old village saw three people out of four hundred leave, the new village one person out of two hundred leave.', 'three people out of four hundred', 'one person out of two hundred'],
    // Controls: unit-and-a-half and half-a-dozen already sized
    // right and must stay right.
    ['wait', 'The old wait was an hour and a half, the new wait three hours.', 'an hour and a half', 'three hours'],
    ['basket', 'The old basket held half a dozen eggs, the new basket three eggs.', 'half a dozen eggs', 'three eggs'],
    // Invented twenty dairy goats a day (line says ten).
    ['herd', 'The old herd was ten dairy goats a day, the new herd five dairy goats per day.', 'twenty dairy goats a day', 'five dairy goats per day'],
    // Invented two dozen and a half eggs (line says a dozen).
    ['basket', 'The old basket held a dozen and a half eggs, the new basket nine eggs.', 'two dozen and a half eggs', 'nine eggs'],
    // Invented three out of five people (line says four).
    ['village', 'The old village saw three out of four people leave, the new village one out of two people leave.', 'three out of five people', 'one out of two people'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'counted forms', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // An adjective before the counted noun broke the a/every/
  // each rate ("ten dairy goats a day" drew equal, "ten
  // small dairy goats a day" dropped); a group-and-a-half
  // was half an item, not half the group (a dozen and a
  // half drew 1.389 against nine); and a fraction of
  // counted things summed its sides (three out of four
  // people drew 2.333 for a 1.5 claim).
  assert.deepEqual(plan.lines.slice(0, 20).map(l => modelComparisonRatio(l)),
    [2, 2, 2, 2, 1, 5, 1, 2, 2, 2, 1, 1, 1, 1, 1.5, 1.5, 3, 1.5, 0.5, 2]);
  assert.equal(plan.lines[20].leftValue, null);
  assert.equal(plan.lines[21].leftValue, null);
  assert.equal(plan.lines[22].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('scientific notation, powers, roots, trillion scales, grouped multipliers', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['speed', 'The old speed was three times ten to the eighth metres per second, the new speed one hundred fifty million metres per second.', 'three times ten to the eighth metres per second', 'one hundred fifty million metres per second'],
    ['atoms', 'The old atoms numbered six point zero two times ten to the twenty third atoms, the new atoms three point zero one times ten to the twenty third atoms.', 'six point zero two times ten to the twenty third atoms', 'three point zero one times ten to the twenty third atoms'],
    ['length', 'The old length was five times ten to the minus three metres, the new length five millimetres.', 'five times ten to the minus three metres', 'five millimetres'],
    ['count', 'The old count was two to the tenth, the new count five hundred twelve.', 'two to the tenth', 'five hundred twelve'],
    ['count', 'The old count was ten to the power of minus three, the new count one thousandth.', 'ten to the power of minus three', 'one thousandth'],
    ['area', 'The old area was ten squared, the new area fifty.', 'ten squared', 'fifty'],
    ['volume', 'The old volume was two cubed, the new volume four.', 'two cubed', 'four'],
    ['root', 'The old root was the cube root of twenty seven, the new root three.', 'cube root of twenty seven', 'three'],
    ['root', 'The old root was the square root of sixteen, the new root two.', 'square root of sixteen', 'two'],
    ['debt', 'The old debt was one trillion dollars, the new debt five hundred billion dollars.', 'one trillion dollars', 'five hundred billion dollars'],
    ['people', 'The old people numbered one thousand five hundred million people, the new people one point five billion people.', 'one thousand five hundred million people', 'one point five billion people'],
    ['crowd', 'The old crowd was two thousand five hundred thousand, the new crowd two point five million.', 'two thousand five hundred thousand', 'two point five million'],
    // Controls: descending scales still add, a bare ratio is
    // still a factor, times-as-much still multiplies.
    ['crowd', 'The old crowd was one million five hundred thousand, the new crowd three million.', 'one million five hundred thousand', 'three million'],
    ['odds', 'The old odds were three to one, the new odds one to one.', 'three to one', 'one to one'],
    ['crane', 'The old crane lifted three times as much, the new crane ten tonnes.', 'three times as much', 'ten tonnes'],
    // Invented four times ten to the eighth (line says three).
    ['speed', 'The old speed was three times ten to the eighth metres per second, the new speed one hundred fifty million metres per second.', 'four times ten to the eighth metres per second', 'one hundred fifty million metres per second'],
    // Invented ten to the ninth (line says eighth).
    ['count', 'The old count was ten to the eighth, the new count one hundred million.', 'ten to the ninth', 'one hundred million'],
    // Invented two trillion dollars (line says one).
    ['debt', 'The old debt was one trillion dollars, the new debt five hundred billion dollars.', 'two trillion dollars', 'five hundred billion dollars'],
    // Ordinal denominators past hundredth, and a share
    // against a plain count is two dimensionless amounts.
    ['share', 'The old share was one millionth, the new share one thousandth.', 'one millionth', 'one thousandth'],
    // Invented one thousandth (line says one hundredth).
    ['share', 'The old share was one hundredth, the new share one tenth.', 'one thousandth', 'one tenth'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'scientific notation', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Scientific notation hit the bare-ratio branch and drew
  // at the clamp ("three times ten to the eighth" against
  // three hundred million), the power-of form at the
  // opposite clamp, "ten to the minus three" drew a range
  // midpoint of 3.5, trillion was an unknown counted noun
  // (0.083 against one thousand billion), a grouped
  // multiplier scaled only its last group ("one thousand
  // five hundred million" drew 0.333 against 1.5 billion),
  // and bare squared/cubed/root inverted ("ten squared"
  // 0.1 against one hundred, cube root 9 against three).
  assert.deepEqual(plan.lines.slice(0, 15).map(l => modelComparisonRatio(l)),
    [2, 2, 1, 2, 1, 2, 2, 1, 2, 2, 1, 1, 0.5, 3, 3]);
  assert.equal(plan.lines[15].leftValue, null);
  assert.equal(plan.lines[16].leftValue, null);
  assert.equal(plan.lines[17].leftValue, null);
  assert.equal(modelComparisonRatio(plan.lines[18]), 1 / 12);
  assert.equal(plan.lines[19].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('computed quantities: groups, fraction of a quantity, arithmetic', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['bottles', 'The old crate held five packs of six bottles, the new crate thirty bottles.', 'five packs of six bottles', 'thirty bottles'],
    ['seats', 'The old hall had four rows of five seats, the new hall twenty seats.', 'four rows of five seats', 'twenty seats'],
    ['students', 'The old class had three groups of ten students, the new class fifteen students.', 'three groups of ten students', 'fifteen students'],
    ['sacks', 'The old load was three bags of five kilograms, the new load fifteen kilograms.', 'three bags of five kilograms', 'fifteen kilograms'],
    ['bottles', 'The old shelf held two bottles of five hundred millilitres, the new shelf one litre.', 'two bottles of five hundred millilitres', 'one litre'],
    ['share', 'The old share was half of twenty, the new share five.', 'half of twenty', 'five'],
    ['share', 'The old share was a quarter of one hundred, the new share fifty.', 'a quarter of one hundred', 'fifty'],
    ['share', 'The old share was ten percent of two hundred, the new share ten.', 'ten percent of two hundred', 'ten'],
    ['share', 'The old share was one third of ninety, the new share fifteen.', 'one third of ninety', 'fifteen'],
    ['students', 'The old class kept two thirds of ninety students, the new class thirty students.', 'two thirds of ninety students', 'thirty students'],
    ['price', 'The old price was ten percent of two hundred dollars, the new price ten dollars.', 'ten percent of two hundred dollars', 'ten dollars'],
    ['count', 'The old count was three times four, the new count six.', 'three times four', 'six'],
    ['count', 'The old count was four multiplied by five, the new count ten.', 'four multiplied by five', 'ten'],
    ['count', 'The old count was twenty divided by four, the new count ten.', 'twenty divided by four', 'ten'],
    ['people', 'The old people numbered one and a half lakh people, the new people seventy five thousand people.', 'one and a half lakh people', 'seventy five thousand people'],
    ['man', 'The old man stood six foot two, the new man three feet one inch.', 'six foot two', 'three feet one inch'],
    ['boxer', 'The old boxer weighed ten stone seven, the new boxer five stone.', 'ten stone seven', 'five stone'],
    // Controls: factor, unstated whole and frequency forms
    // keep their old meaning.
    ['crane', 'The old crane lifted three times as much, the new crane ten tonnes.', 'three times as much', 'ten tonnes'],
    ['load', 'The old load was a quarter of that, the new load ten tonnes.', 'a quarter of that', 'ten tonnes'],
    ['dose', 'The old dose was three times a day, the new dose once a week.', 'three times a day', 'once a week'],
    // Invented five packs of seven bottles (line says six).
    ['bottles', 'The old crate held five packs of six bottles, the new crate thirty bottles.', 'five packs of seven bottles', 'thirty bottles'],
    // Invented half of thirty (line says twenty).
    ['share', 'The old share was half of twenty, the new share five.', 'half of thirty', 'five'],
    // Invented three times five (line says four).
    ['count', 'The old count was three times four, the new count six.', 'three times five', 'six'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'computed quantities', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // Grouped things summed instead of multiplying ("five
  // packs of six bottles" drew 0.367 against thirty), a
  // fraction of a stated quantity drew at the clamp ("half
  // of twenty" against five), "ten percent of two hundred"
  // drew 1.2 for twofold, "three times four" dropped,
  // "twenty divided by four" summed to 24, "one and a half
  // lakh" dropped its scale (0.083), and elliptical "six
  // foot two" / "ten stone seven" drew 2.595 / 3.4.
  assert.deepEqual(plan.lines.slice(0, 20).map(l => modelComparisonRatio(l)),
    [1, 1, 2, 1, 1, 2, 0.5, 2, 2, 2, 2, 2, 2, 0.5, 2, 2, 2.1, 3, 0.25, 12]);
  assert.equal(plan.lines[20].leftValue, null);
  assert.equal(plan.lines[21].leftValue, null);
  assert.equal(plan.lines[22].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('negation scopes over a coordinated list; positive scope breaks survive', () => {
  const caps = [
    'She travelled without a map, a compass or a phone.',
    'She packed neither rope nor a lamp nor a tent.',
    'She never packed rope, a lamp or a tent.',
    'She packed everything except rope, a lamp and a tent.',
    'She travelled without a map, but with a compass and a phone.',
    'She packed rope, not a lamp, and a tent.',
    'She packed rope, a lamp and a tent.',
    'A bicycle at ten kilometres per hour is not faster than a train at eighty kilometres per hour.',
  ];
  const mk = (i: number, o: object) => ({ i, role: 'build', emotion: 'calm', subject: '', action: '',
    visual: '', hero: '', eyebrow: '', grammar: 'list', transition: 'cut', camera: 'static',
    cueWord: '', sfx: null, bg: '#101820', accent: '#FFB35C', ...o });
  const plan = validateModelPlan({ lines: [
    mk(0, { items: ['Map', 'Compass', 'Phone'] }),
    mk(1, { items: ['Rope', 'Lamp', 'Tent'] }),
    mk(2, { items: ['Rope', 'Lamp', 'Tent'] }),
    mk(3, { items: ['Rope', 'Lamp', 'Tent'] }),
    mk(4, { items: ['Map', 'Compass', 'Phone'] }),
    mk(5, { items: ['Rope', 'Lamp', 'Tent'] }),
    mk(6, { items: ['Rope', 'Lamp', 'Tent'] }),
    mk(7, { grammar: 'comparison', left: 'Bicycle', right: 'Train',
      leftValue: '10 km/h', rightValue: '80 km/h' }),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  // Every coordinated item under the negator is absent, not
  // just the first one beside it.
  for (const i of [0, 1, 2, 3]) assert.deepEqual(plan.lines[i].items, [], caps[i]);
  // "but with…" / appositive / plain positive lists present.
  assert.deepEqual(plan.lines[4].items, ['Compass', 'Phone']);
  assert.deepEqual(plan.lines[5].items, ['Rope', 'Tent']);
  assert.deepEqual(plan.lines[6].items, ['Rope', 'Lamp', 'Tent']);
  // A comparative standard is present: the train survives.
  assert.equal(plan.lines[7].grammar, 'comparison');
  assert.equal(plan.lines[7].right, 'Train');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('colloquial money, odds probability and below-zero measures', () => {
  // Blind script; sample plan hand-written and labelled —
  // application path proof, not a real Qwen run.
  const cases: Array<[string, string, string, string]> = [
    ['price', 'The old price was a grand, the new price five hundred dollars.', 'a grand', 'five hundred dollars'],
    ['price', 'The old price was two grand, the new price one thousand dollars.', 'two grand', 'one thousand dollars'],
    ['price', 'The old price was half a grand, the new price two hundred fifty dollars.', 'half a grand', 'two hundred fifty dollars'],
    ['price', 'The old price was five k dollars, the new price twenty five hundred dollars.', 'five k dollars', 'twenty five hundred dollars'],
    ['price', 'The old price was a tenner, the new price five quid.', 'a tenner', 'five quid'],
    ['price', 'The old price was a fiver, the new price ten quid.', 'a fiver', 'ten quid'],
    ['odds', 'The old odds were five to two against, the new odds five to two on.', 'five to two against', 'five to two on'],
    ['odds', 'The old odds were three to one against, the new odds three to one on.', 'three to one against', 'three to one on'],
    ['odds', 'The old odds were even, the new odds five to two against.', 'even', 'five to two against'],
    ['chance', 'The old chance was fifty percent, the new chance five to two against.', 'fifty percent', 'five to two against'],
    ['night', 'The old night fell to ten degrees below zero, the new night to five degrees below zero.', 'ten degrees below zero', 'five degrees below zero'],
    ['night', 'The old night fell to ten below zero, the new night rose to five degrees celsius.', 'ten below zero', 'five degrees celsius'],
    // Control: a plain ratio with no direction stays a ratio.
    ['ratio', 'The old ratio was two to three, the new ratio one to three.', 'two to three', 'one to three'],
    // Invented money: a grand piano is not a thousand dollars.
    ['price', 'The old price bought a grand piano, the new price five hundred dollars.', 'a grand', 'five hundred dollars'],
    // Invented below-zero amount (line says ten).
    ['night', 'The old night fell to ten below zero, the new night to five below zero.', 'twenty below zero', 'five below zero'],
    // Invented even odds (line says five to two against).
    ['odds', 'The old odds were five to two against, the new odds five to two on.', 'even', 'five to two on'],
  ];
  const caps = cases.map(c => c[1]);
  const plan = validateModelPlan({ topic: 'money odds cold', arc: 'old to new',
    bgmMood: 'sparse', lines: cases.map(([subject, , leftValue, rightValue], i) => ({
      i, grammar: 'comparison', subject, action: '', visual: subject,
      hero: 'The ' + subject, eyebrow: subject.toUpperCase(), cueWord: subject,
      sfx: null, items: [], left: 'old ' + subject, right: 'new ' + subject,
      leftValue, rightValue })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  // A grand/tenner/fiver/k-money drew honest-equal, odds
  // against and on drew equal (direction ignored), even
  // odds dropped, and degrees-below-zero dropped outright.
  assert.deepEqual(plan.lines.slice(0, 13).map(l => modelComparisonRatio(l)),
    [2, 2, 2, 2, 2, 0.5, 0.4, 0.333, 1.75, 1.75, 2, 2, 2]);
  assert.equal(plan.lines[13].leftValue, null);
  assert.equal(plan.lines[14].leftValue, null);
  assert.equal(plan.lines[15].leftValue, null);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unreal subjects carry a reality marker; asserted ones stay bare', () => {
  const caps = [
    'Was there a dog waiting by the gate?',
    'She imagined Paris in the spring.',
    'If a boat arrives tomorrow, we will cross.',
    'Tomorrow a train will bring her home.',
    'She dreamed of a lighthouse on the hill.',
    'He hoped a letter would come.',
    'She imagined Paris, then visited Paris in the spring.',
    'The dog waited by the gate.',
    'Paris glowed in the spring.',
  ];
  const subj = ['dog', 'Paris', 'boat', 'train', 'lighthouse', 'letter', 'Paris', 'dog', 'Paris'];
  const plan = validateModelPlan({ lines: caps.map((c, i) => ({
    i, grammar: subj[i] === 'Paris' ? 'map' : 'subject', subject: subj[i],
    visual: 'a ' + subj[i], hero: subj[i], eyebrow: '', cueWord: subj[i].toLowerCase(),
    sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].hero, 'dog?');
  assert.equal(plan.lines[1].eyebrow, 'IMAGINED');
  assert.equal(plan.lines[2].eyebrow, 'IF');
  assert.equal(plan.lines[3].eyebrow, 'TOMORROW');
  assert.equal(plan.lines[4].eyebrow, 'DREAMED');
  assert.equal(plan.lines[5].eyebrow, 'HOPED');
  // Asserted occurrence presents it; plain present stays bare.
  for (const i of [6, 7, 8]) assert.equal(plan.lines[i].eyebrow, '', caps[i]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('wider unreal family carries its marker; repeats and relative never-came hold', () => {
  const cases: [string, string, string][] = [
    ['She wondered whether a dog waited by the gate.', 'subject', 'dog'],
    ['He asked if a boat had come.', 'subject', 'boat'],
    ['Suppose a bridge crossed the river here.', 'subject', 'bridge'],
    ['Picture a lighthouse on the hill.', 'subject', 'lighthouse'],
    ['In her dream, a lighthouse stood on the hill.', 'subject', 'lighthouse'],
    ['She feared a storm would take the roof.', 'subject', 'storm'],
    ['They expected a letter by morning.', 'subject', 'letter'],
    ['The village planned a bridge over the river.', 'subject', 'bridge'],
    ['He promised her a house by the sea.', 'subject', 'house'],
    ['She wanted a boat of her own.', 'subject', 'boat'],
    ['A boat might come at dawn.', 'subject', 'boat'],
    ['The minister claimed a bridge stood here.', 'subject', 'bridge'],
    ['Allegedly a dog waited by the gate.', 'subject', 'dog'],
    ['She searched for a well all morning.', 'subject', 'well'],
    ['They waited for a train that never came.', 'subject', 'train'],
    ['She remembered the lighthouse on the hill.', 'subject', 'lighthouse'],
    ['Next spring a bridge will cross the river.', 'subject', 'bridge'],
    ['Soon a train will bring her home.', 'subject', 'train'],
    ['If the old boat held ten people and the new boat held twenty people, they could cross together.', 'comparison', 'boat'],
    ['The dog waited by the gate.', 'subject', 'dog'],
    ['She built a bridge over the river.', 'subject', 'bridge'],
    ['She looked at the lighthouse on the hill.', 'subject', 'lighthouse'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: c[1], subject: c[2], visual: 'a ' + c[2], hero: c[2], eyebrow: '',
    cueWord: c[2], sfx: null, items: [],
    left: c[1] === 'comparison' ? 'old boat' : '', right: c[1] === 'comparison' ? 'new boat' : '',
    leftValue: c[1] === 'comparison' ? 'ten people' : '',
    rightValue: c[1] === 'comparison' ? 'twenty people' : '' })) },
    caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'WONDERED', 'ASKED', 'SUPPOSED', 'IMAGINED', 'DREAMED', 'FEARED', 'EXPECTED',
    'PLANNED', 'PROMISED', 'WANTED', 'MIGHT', 'CLAIMED', 'CLAIMED', 'SOUGHT', 'AWAITED',
    'REMEMBERED', 'TO COME', 'TO COME', 'IF', '', '', '',
  ]);
  // The train that never came is absent typography; AWAITED
  // says why, it is not drawn arriving.
  assert.equal(plan.lines[14].grammar, 'typography');
  assert.equal(plan.lines[14].hero, 'No train');
  assert.equal(modelComparisonRatio(plan.lines[18]), 0.5);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('reported, fictional, hedged and counterfactual subjects carry markers', () => {
  const cases: [string, string][] = [
    ['She said a boat would come at dawn.', 'boat'],
    ['He told her a train had arrived.', 'train'],
    ['According to the minister, a bridge stood here.', 'bridge'],
    ['Legend says a lighthouse guarded the bay.', 'lighthouse'],
    ['The story tells of a dog that waited.', 'dog'],
    ['In the film, a train crossed the desert.', 'train'],
    ['Perhaps a boat waited beyond the fog.', 'boat'],
    ['Maybe a dog waited by the gate.', 'dog'],
    ['Probably a train had already left.', 'train'],
    ['A boat may come at dawn.', 'boat'],
    ['A boat could come at dawn.', 'boat'],
    ['He pretended a dog followed him home.', 'dog'],
    ['Were a bridge to cross here, the village would change.', 'bridge'],
    ['Had there been a bridge, they would have crossed.', 'bridge'],
    ['She needed a boat to cross.', 'boat'],
    ['They lacked a bridge over the river.', 'bridge'],
    // Asserted controls stay bare: narrator confirmation, a
    // present boat she says goodbye to, capability, plain fact.
    ['She said the boat came at dawn, and it did.', 'boat'],
    ['She said goodbye to the boat at dawn.', 'boat'],
    ['The boat could cross the river in an hour.', 'boat'],
    ['The boat waited beyond the fog.', 'boat'],
    ['In the village, a train crossed the fields.', 'train'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'REPORTED', 'REPORTED', 'REPORTED', 'LEGEND', 'IN THE STORY', 'IN THE FILM',
    'MAYBE', 'MAYBE', 'PROBABLY', 'MIGHT', 'MIGHT', 'PRETENDED', 'IF', 'IF',
    'NEEDED', '', '', '', '', '', '',
  ]);
  // Lacking is absence: typography, not the present bridge.
  assert.equal(plan.lines[15].grammar, 'typography');
  assert.equal(plan.lines[15].hero, 'No bridge');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('reported modifiers, belief, trailing government and scheduled subjects carry markers', () => {
  const cases: [string, string][] = [
    ['She said boats would come at dawn.', 'boat'],
    ['She said the old boat waited beyond the fog.', 'boat'],
    ['She said Paris glowed at night.', 'Paris'],
    ['They say a boat waited beyond the fog.', 'boat'],
    ['Word came that a train had arrived.', 'train'],
    ['She believed a boat waited beyond the fog.', 'boat'],
    ['He thought a dog followed him home.', 'dog'],
    ['She assumed a bridge crossed the river.', 'bridge'],
    ['It seemed a boat waited beyond the fog.', 'boat'],
    ['She wishes a boat would come.', 'boat'],
    ['She prayed for a boat to come.', 'boat'],
    ['They demanded a bridge over the river.', 'bridge'],
    ['She ordered a boat from the yard.', 'boat'],
    ['She saw a lighthouse in a dream.', 'lighthouse'],
    ['A boat, she imagined, waited beyond the fog.', 'boat'],
    ['A boat waited, perhaps, beyond the fog.', 'boat'],
    ['A train had probably left already.', 'train'],
    ['Next spring a bridge crosses the river.', 'bridge'],
    ['A bridge would have crossed the river.', 'bridge'],
    ['She would have built a bridge over the river.', 'bridge'],
    ['A train is due to arrive at dawn.', 'train'],
    ['A bridge is set to cross the river.', 'bridge'],
    ['The bridge remained unbuilt for years.', 'bridge'],
    // Asserted controls stay bare: addressed/greeted boat,
    // bought boat, seen lighthouse, past-tense next year,
    // a boat that actually appeared, plain fact.
    ['She said goodbye to the old boat at dawn.', 'boat'],
    ['She said to the boat, stay here.', 'boat'],
    ['She bought a boat from the yard.', 'boat'],
    ['She saw a lighthouse on the hill.', 'lighthouse'],
    ['The next year a bridge crossed the river.', 'bridge'],
    ['A boat appeared beyond the fog.', 'boat'],
    ['A boat waited beyond the fog.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED', 'BELIEVED',
    'THOUGHT', 'SUPPOSED', 'SEEMED', 'HOPED', 'HOPED', 'WANTED', 'TO COME',
    'DREAMED', 'IMAGINED', 'MAYBE', 'PROBABLY', 'TO COME', 'IF', 'IF',
    'TO COME', 'TO COME', '', '', '', '', '', '', '', '',
  ]);
  // Unbuilt is absence: typography, not the present bridge.
  assert.equal(plan.lines[22].grammar, 'typography');
  assert.equal(plan.lines[22].hero, 'No bridge');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('depiction, plan, supposed-to, predicted and former subjects carry markers', () => {
  const cases: [string, string][] = [
    ['In the painting, a boat crossed the bay.', 'boat'],
    ['On the poster, a train crossed the desert.', 'train'],
    ['In the song, a lighthouse guarded the bay.', 'lighthouse'],
    ['In the poem, a dog waited by the gate.', 'dog'],
    ['In the plan, a bridge crossed the river.', 'bridge'],
    ['On paper, a bridge crossed the river.', 'bridge'],
    ['The proposal showed a bridge over the river.', 'bridge'],
    ['In the blueprint, a house stood by the sea.', 'house'],
    ['She painted a boat on the wall.', 'boat'],
    ['She drew a bridge over the river.', 'bridge'],
    ['The train was supposed to arrive at dawn.', 'train'],
    ['The ferry was meant to come at dawn.', 'ferry'],
    ['A boat should have come by now.', 'boat'],
    ['She whispered that a boat waited beyond the fog.', 'boat'],
    ['He predicted a bridge would cross the river.', 'bridge'],
    ['They forecast a storm would take the roof.', 'storm'],
    ['She admitted a boat had waited beyond the fog.', 'boat'],
    ['He warned that a storm was coming.', 'storm'],
    ['"A boat is coming," she said.', 'boat'],
    ['There used to be a lighthouse on the hill.', 'lighthouse'],
    ['The former lighthouse stood on the hill.', 'lighthouse'],
    ['In case a boat came, she waited by the shore.', 'boat'],
    ['A train about to arrive shook the platform.', 'train'],
    // Asserted controls stay bare: present boat beside a
    // painting, the boat itself painted, a lighthouse she
    // used to visit, a proposal beside a real bridge.
    ['She hung the painting beside the boat.', 'boat'],
    ['She painted the boat red in the yard.', 'boat'],
    ['She used to visit the lighthouse every summer.', 'lighthouse'],
    ['The proposal lay beside the bridge on the table.', 'bridge'],
    ['The boat crossed the bay at dawn.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'IN THE PAINTING', 'IN THE POSTER', 'IN THE SONG', 'IN THE POEM',
    'PLANNED', 'ON PAPER', 'PROPOSED', 'PLANNED', 'IN THE PAINTING',
    'IN THE PICTURE', 'SUPPOSED', 'SUPPOSED', 'EXPECTED', 'REPORTED',
    'PREDICTED', 'PREDICTED', 'REPORTED', 'REPORTED', 'REPORTED',
    'FORMER', 'FORMER', 'IF', 'TO COME', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('modified depiction carries its marker; compound places and present neighbours stay bare', () => {
  const cases: [string, string][] = [
    ['In the old painting, a boat crossed the bay.', 'boat'],
    ['In her faded painting, a boat crossed the bay.', 'boat'],
    ['On the torn poster, a train crossed the desert.', 'train'],
    ['In the old village song, a lighthouse guarded the bay.', 'lighthouse'],
    ['In the new plan, a bridge crossed the river.', 'bridge'],
    ['Inside the painting, a boat crossed the bay.', 'boat'],
    ['Within the old story, a dog waited by the gate.', 'dog'],
    ['In the family photograph, a house stood by the sea.', 'house'],
    ['On the harbour map, a lighthouse guarded the bay.', 'lighthouse'],
    ['She painted a small boat on the wall.', 'boat'],
    ['She drew an old bridge over the river.', 'bridge'],
    ['The painting showed a boat crossing the bay.', 'boat'],
    ['The old poster showed a train crossing the desert.', 'train'],
    ['Her song told of a lighthouse on the hill.', 'lighthouse'],
    ['In the old photo album, a house stood by the sea.', 'house'],
    // Asserted controls stay bare: a present thing beside a
    // depiction, the thing itself painted, a real thing in a
    // compound place (studio/wall/room), a film poster and a
    // told story next to a present train/dog.
    ['She hung the old painting beside the boat.', 'boat'],
    ['She painted the old boat red in the yard.', 'boat'],
    ['In the old village, a train crossed the fields.', 'train'],
    ['In the painting studio, a boat waited for repair.', 'boat'],
    ['On the poster wall, a train waited at the station.', 'train'],
    ['In the map room, a lighthouse model stood on the table.', 'lighthouse'],
    ['She hung the film poster beside the train.', 'train'],
    ['She told the story beside the dog.', 'dog'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'IN THE PAINTING', 'IN THE PAINTING', 'IN THE POSTER', 'IN THE SONG',
    'PLANNED', 'IN THE PAINTING', 'IN THE STORY', 'IN THE PHOTO',
    'IN THE MAP', 'IN THE PAINTING', 'IN THE PICTURE', 'IN THE PAINTING',
    'IN THE POSTER', 'IN THE SONG', 'IN THE PHOTO',
    '', '', '', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('coordinated depiction, long modifiers and inner-life frames carry markers', () => {
  const cases: [string, string][] = [
    ['She painted a boat and a house on the wall.', 'house'],
    ['She drew a bridge and a lighthouse.', 'lighthouse'],
    ['In the painting, a boat and a house stood by the sea.', 'house'],
    ['In the very old faded village painting, a boat crossed.', 'boat'],
    ['The painting showed a boat and a house.', 'house'],
    ['Her song told of a lighthouse and a boat.', 'boat'],
    ['In her memory, a boat crossed the bay.', 'boat'],
    ['In her mind, a lighthouse guarded the bay.', 'lighthouse'],
    ['In a vision, a bridge crossed the river.', 'bridge'],
    ['In a nightmare, a dog followed her.', 'dog'],
    ['Her memory of a boat stayed with her.', 'boat'],
    // Asserted controls stay bare: present neighbour, a new
    // clause after painting, compound place, definite things
    // themselves painted.
    ['She painted a boat beside the house.', 'house'],
    ['She painted a boat and then walked to the house.', 'house'],
    ['In the painting studio, a boat and a house waited.', 'house'],
    ['She painted the boat and the house red.', 'house'],
    ['The house stood by the sea.', 'house'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'IN THE PAINTING', 'IN THE PICTURE', 'IN THE PAINTING', 'IN THE PAINTING',
    'IN THE PAINTING', 'IN THE SONG', 'REMEMBERED', 'IMAGINED', 'VISION',
    'DREAMED', 'REMEMBERED', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('mediated depiction, hearsay-of, longing and optative carry markers', () => {
  const cases: [string, string][] = [
    ['She painted a boat and a sinking house.', 'house'],
    ['In the letter, a boat waited beyond the fog.', 'boat'],
    ['In the old newspaper, a train crossed the desert.', 'train'],
    ['On television, a boat crossed the bay.', 'boat'],
    ['In the video, a train crossed the desert.', 'train'],
    ['In the advertisement, a house stood by the sea.', 'house'],
    ['In the storybook, a lighthouse guarded the bay.', 'lighthouse'],
    ['In the cartoon, a dog followed her.', 'dog'],
    ['She spoke of a boat beyond the fog.', 'boat'],
    ['There was talk of a bridge over the river.', 'bridge'],
    ['She had heard of a lighthouse on the hill.', 'lighthouse'],
    ['The old people tell of a lighthouse on the hill.', 'lighthouse'],
    ['She longed for a boat to take her home.', 'boat'],
    ['She yearned for a house by the sea.', 'house'],
    ['May a boat come for her.', 'boat'],
    ['Let there be a bridge over the river.', 'bridge'],
    ['In her heart, a boat crossed the bay.', 'boat'],
    // Asserted controls stay bare: present neighbour beside a
    // letter/television, a compound place, speaking to and
    // hearing the present boat itself.
    ['She read the letter beside the boat.', 'boat'],
    ['In the letterbox, a boat waited for repair.', 'boat'],
    ['She watched television beside the boat.', 'boat'],
    ['She spoke to the boat at dawn.', 'boat'],
    ['She heard the boat knock against the pier.', 'boat'],
    ['The boat crossed the bay at dawn.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'IN THE PAINTING', 'IN THE LETTER', 'IN THE NEWSPAPER', 'ON TELEVISION',
    'IN THE VIDEO', 'IN THE ADVERTISEMENT', 'IN THE STORYBOOK', 'IN THE CARTOON',
    'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED', 'HOPED', 'HOPED',
    'HOPED', 'HOPED', 'IMAGINED', '', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('simile, as-though, mirror and diary/radio depiction carry markers', () => {
  const cases: [string, string][] = [
    ['She moved across the floor like a boat on calm water.', 'boat'],
    ['Her voice rose like a lighthouse beam over the crowd.', 'lighthouse'],
    ['She spoke as though a bridge stood between them.', 'bridge'],
    ['Tools such as a boat carried the village through winter.', 'boat'],
    ['In the mirror, a boat crossed behind her.', 'boat'],
    ['In her reflection, a lighthouse guarded the bay.', 'lighthouse'],
    ['In the diary, a boat waited beyond the fog.', 'boat'],
    ['In the old journal, a train crossed the desert.', 'train'],
    ['On the radio, a boat crossed the bay.', 'boat'],
    ['In the podcast, a bridge crossed the river.', 'bridge'],
    ['In the email, a train crossed the desert.', 'train'],
    ['In the speech, a bridge crossed the river.', 'bridge'],
    ['The diary described a boat beyond the fog.', 'boat'],
    // Asserted controls stay bare: liked is not like, a
    // present subject compared to something else, a present
    // thing beside a mirror/diary/radio, a compound place.
    ['She liked the boat at the pier.', 'boat'],
    ['The boat moved like a shadow over the water.', 'boat'],
    ['She stood beside the mirror near the boat.', 'boat'],
    ['She read the diary beside the boat.', 'boat'],
    ['She listened to the radio beside the boat.', 'boat'],
    ['In the radio studio, a boat waited for repair.', 'boat'],
    ['The train crossed the desert at dawn.', 'train'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'AS IF', 'AS IF', 'AS IF', 'EXAMPLE', 'IN THE MIRROR', 'IN THE REFLECTION',
    'IN THE DIARY', 'IN THE JOURNAL', 'ON THE RADIO', 'IN THE PODCAST',
    'IN THE EMAIL', 'IN THE SPEECH', 'IN THE DIARY',
    '', '', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('metaphor, screen/simulation and theory/fantasy depiction carry markers', () => {
  const cases: [string, string][] = [
    ['She was a lighthouse in the dark village.', 'lighthouse'],
    ['Her anger was a storm over the harbour.', 'storm'],
    ['He became a bridge between the two families.', 'bridge'],
    ['She served as a bridge between the villages.', 'bridge'],
    ['As a boat, she drifted across the floor.', 'boat'],
    ['On the screen, a boat crossed the bay.', 'boat'],
    ['On screen, a train crossed the desert.', 'train'],
    ['In the simulation, a bridge crossed the river.', 'bridge'],
    ['In the game, a boat crossed the bay.', 'boat'],
    ['In the model, a bridge crossed the river.', 'bridge'],
    ['In theory, a boat could cross the bay.', 'boat'],
    ['Theoretically, a train crosses the desert.', 'train'],
    ['In fantasy, a boat crossed the bay.', 'boat'],
    ['In fiction, a lighthouse guarded the bay.', 'lighthouse'],
    ['The screen showed a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: a literal person role, a
    // compound occupation, a real boat identified, a real
    // place compound, in reality, a present neighbour.
    ['She was a teacher in the village school.', 'teacher'],
    ['She became a mother that winter.', 'mother'],
    ['She was a lighthouse keeper on the rock.', 'lighthouse'],
    ['He was a boat captain on the river.', 'boat'],
    ['It was a boat at the pier.', 'boat'],
    ['In the model village, a boat waited by the pond.', 'boat'],
    ['In the game room, a boat waited for repair.', 'boat'],
    ['She was in a boat on the river.', 'boat'],
    ['As a boat builder, she mended the hull.', 'boat'],
    ['In reality, a boat crossed the bay.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'AS IF', 'AS IF', 'AS IF', 'AS IF', 'AS IF', 'ON THE SCREEN',
    'ON THE SCREEN', 'IN THE SIMULATION', 'IN THE GAME', 'IN THE MODEL',
    'IN THEORY', 'IN THEORY', 'IN FANTASY', 'IN FICTION', 'ON THE SCREEN',
    '', '', '', '', '', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('named, definite and place/abstract-subject metaphor carry AS IF', () => {
  const cases: [string, string][] = [
    ['Mira was a lighthouse for the village.', 'lighthouse'],
    ['Old Tomas became a bridge between the families.', 'bridge'],
    ['She was the lighthouse of the village.', 'lighthouse'],
    ['Mira was the anchor of the family.', 'anchor'],
    ['Her voice was the storm that broke the silence.', 'storm'],
    ['The village was a boat in the flood.', 'boat'],
    ['The harbour was a mirror at dawn.', 'mirror'],
    ['Time was a river that carried them away.', 'river'],
    // Asserted controls stay bare: literal person/place
    // roles, a literal classification, a real boat
    // identified, a compound occupation.
    ['Mira was a teacher in the village.', 'teacher'],
    ['Mira was the teacher of the village school.', 'teacher'],
    ['The harbour was a port on the coast.', 'port'],
    ['The lighthouse was a tower on the rock.', 'tower'],
    ['It was the boat at the pier.', 'boat'],
    ['She was a lighthouse keeper on the rock.', 'lighthouse'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'AS IF', 'AS IF', 'AS IF', 'AS IF', 'AS IF', 'AS IF', 'AS IF', 'AS IF',
    '', '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unreal adjectives, counterfactual and future frames carry markers', () => {
  const cases: [string, string][] = [
    ['In an ideal world, a bridge crossed the river.', 'bridge'],
    ['In another life, a boat carried her home.', 'boat'],
    ['In an alternate universe, a lighthouse guarded the bay.', 'lighthouse'],
    ['An imaginary boat waited at the pier.', 'boat'],
    ['A fictional lighthouse guarded the bay.', 'lighthouse'],
    ['A hypothetical bridge crossed the river.', 'bridge'],
    ['A mythical boat carried the dead.', 'boat'],
    ['A make-believe bridge crossed the garden.', 'bridge'],
    ['A virtual bridge crossed the river.', 'bridge'],
    ['A rumoured boat waited at the pier.', 'boat'],
    ['Should a boat arrive, we leave at once.', 'boat'],
    ['Were she a lighthouse, ships would follow.', 'lighthouse'],
    ['In the future, a bridge crosses the river.', 'bridge'],
    ['Someday a boat comes for her.', 'boat'],
    ['One day a bridge crosses the river.', 'bridge'],
    ['In years to come, a bridge stands here.', 'bridge'],
    // Asserted controls stay bare: a present boat, a toy,
    // a past world, a legendary (possibly real) boat, and a
    // past-tense one-day story fact.
    ['The boat waited at the pier.', 'boat'],
    ['She bought a toy boat at the market.', 'boat'],
    ['In the old world, a boat crossed the river.', 'boat'],
    ['A legendary boat crossed the river.', 'boat'],
    ['One day a bridge crossed the river.', 'bridge'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'AS IF', 'AS IF', 'AS IF', 'IMAGINED', 'IN FICTION', 'IF', 'LEGEND',
    'IMAGINED', 'IN THE SIMULATION', 'CLAIMED', 'IF', 'IF',
    'TO COME', 'TO COME', 'TO COME', 'TO COME',
    '', '', '', '', '',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('modal, scheduled and infinitive subjects carry markers, cannot-have is absent', () => {
  const cases: [string, string][] = [
    ['A boat is going to come at dawn.', 'boat'],
    ['A boat is to come at dawn.', 'boat'],
    ['A boat was to have come at dawn.', 'boat'],
    ['Had she built a bridge, they would cross.', 'bridge'],
    ['A bridge would cross the river.', 'bridge'],
    ['A boat could have come in the night.', 'boat'],
    ['A boat must have come in the night.', 'boat'],
    ['A boat ought to come at dawn.', 'boat'],
    ['A boat needs to come at dawn.', 'boat'],
    ['A boat has to come at dawn.', 'boat'],
    ['For a boat to come, the tide must rise.', 'boat'],
    ['A boat was expected at dawn.', 'boat'],
    ['A boat was due at dawn.', 'boat'],
    ['A boat is scheduled to arrive at dawn.', 'boat'],
    ['A boat cannot have come in the night.', 'boat'],
    // Asserted controls stay bare: past fact, habitual
    // must/should/would, a present boat going to a place,
    // capability of a present boat.
    ['The boat came yesterday.', 'boat'],
    ['A boat must come every morning.', 'boat'],
    ['A boat should come every morning.', 'boat'],
    ['A boat would come every morning.', 'boat'],
    ['The boat is going to the pier.', 'boat'],
    ['The boat could cross the river.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    'TO COME', 'TO COME', 'TO COME', 'IF', 'IF', 'MIGHT', 'PROBABLY',
    'EXPECTED', 'NEEDED', 'NEEDED', 'IF', 'EXPECTED', 'EXPECTED',
    'EXPECTED', '', '', '', '', '', '', '',
  ]);
  assert.equal(plan.lines[14].grammar, 'typography');
  assert.equal(plan.lines[14].hero, 'No boat');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('pre-head absence adjectives demote to typography, existing things stay', () => {
  const cases: [string, string][] = [
    ['An unbuilt bridge crossed the river in the drawing.', 'bridge'],
    ['A missing boat waited at the pier.', 'boat'],
    ['The nonexistent bridge crossed the river.', 'bridge'],
    ['The non-existent ferry crossed at dawn.', 'ferry'],
    ['A vanished lighthouse guarded the bay.', 'lighthouse'],
    ['The absent ferry crossed at dawn.', 'ferry'],
    ['A disappeared train crossed the desert.', 'train'],
    // Asserted controls stay drawn: unfinished/lost/demolished
    // things exist, a missing-persons report is present, and
    // a plain present boat is untouched.
    ['An unfinished bridge crossed the river.', 'bridge'],
    ['A lost boat drifted on the river.', 'boat'],
    ['The demolished bridge lay in the river.', 'bridge'],
    ['A missing persons report waited on the desk.', 'report'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.grammar), [
    'typography', 'typography', 'typography', 'typography',
    'typography', 'typography', 'typography',
    'subject', 'subject', 'subject', 'subject', 'subject',
  ]);
  assert.deepEqual(plan.lines.slice(0, 7).map(l => l.hero), [
    'No bridge', 'No boat', 'No bridge', 'No ferry',
    'No lighthouse', 'No ferry', 'No train',
  ]);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('going-to/is-to any verb and negated future arrival carry marker or absence', () => {
  const cases: [string, string][] = [
    ['A bell is going to ring at midnight.', 'bell'],
    ['A storm is going to break over the harbour.', 'storm'],
    ['A boat is going to sail at dawn.', 'boat'],
    ['A bridge is going to be built here.', 'bridge'],
    ['A boat was going to sail at dawn.', 'boat'],
    ['A bell is to ring at midnight.', 'bell'],
    ['A bridge is to be built here.', 'bridge'],
    ['A boat is certain to come at dawn.', 'boat'],
    ['A boat is bound to come at dawn.', 'boat'],
    ['A boat is sure to come at dawn.', 'boat'],
    ['A boat is yet to come.', 'boat'],
    ['A boat has yet to arrive.', 'boat'],
    ['A boat is still to come.', 'boat'],
    ['A boat is gonna come at dawn.', 'boat'],
    ["A boat'll come at dawn.", 'boat'],
    // Negated future arrival is absence: typography.
    ['A boat will not come at dawn.', 'boat'],
    ["A boat won't come at dawn.", 'boat'],
    ['A boat will never come.', 'boat'],
    ['A boat is not going to come at dawn.', 'boat'],
    ["A boat isn't going to come at dawn.", 'boat'],
    ['A boat is never going to come.', 'boat'],
    ['A boat is not coming at dawn.', 'boat'],
    ["A boat'll never come.", 'boat'],
    // Asserted controls stay bare: destination travel,
    // idioms, a present boat that will not sink, ready /
    // coming present things, past fact.
    ['The boat is going to the pier.', 'boat'],
    ['A child is going to school.', 'child'],
    ['A boat is going to sea at dawn.', 'boat'],
    ['A boat is going to Paris.', 'boat'],
    ['The boat is to blame for the delay.', 'boat'],
    ['A house is to let on the hill.', 'house'],
    ['The boat will not sink in the storm.', 'boat'],
    ['A boat is ready to sail at dawn.', 'boat'],
    ['A boat is coming at dawn.', 'boat'],
    ['The bell rang at midnight.', 'bell'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    ...Array(15).fill('TO COME'), ...Array(18).fill(''),
  ]);
  assert.deepEqual(plan.lines.slice(15, 23).map(l => l.grammar),
    Array(8).fill('typography'));
  assert.deepEqual(plan.lines.slice(15, 23).map(l => l.hero),
    Array(8).fill('No boat'));
  assert.deepEqual(plan.lines.slice(23).map(l => l.grammar),
    Array(10).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('absence adjective crosses modifiers, present compounds stay, SOUGHT kept', () => {
  const cases: [string, string][] = [
    ['An unbuilt wooden bridge crossed the river.', 'bridge'],
    ['A missing small boat waited at the pier.', 'boat'],
    ['The nonexistent stone bridge crossed the river.', 'bridge'],
    ['The non-existent old ferry crossed at dawn.', 'ferry'],
    ['A vanished old lighthouse guarded the bay.', 'lighthouse'],
    ['The absent morning ferry crossed at dawn.', 'ferry'],
    ['A disappeared night train crossed the desert.', 'train'],
    ['An unbuilt long wooden bridge crossed the river.', 'bridge'],
    ['She searched for the missing boat all night.', 'boat'],
    // Asserted controls: a noun between absence adjective
    // and head owns the absence — report and mast present.
    ['A missing persons report waited on the desk.', 'report'],
    ['The missing boat mast stood above the water.', 'mast'],
    ['A wooden bridge crossed the river.', 'bridge'],
    ['An unfinished wooden bridge crossed the river.', 'bridge'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.grammar), [
    ...Array(9).fill('typography'), ...Array(4).fill('subject'),
  ]);
  assert.equal(plan.lines[8].hero, 'No boat');
  assert.equal(plan.lines[8].eyebrow, 'SOUGHT');
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('imminent/future-duration forms marked, named destinations stay bare', () => {
  const cases: [string, string][] = [
    ['A boat is poised to sail at dawn.', 'boat'],
    ['A bridge is primed to open at dawn.', 'bridge'],
    ['The boat is on the verge of sinking.', 'boat'],
    ['The bridge is on the brink of collapse.', 'bridge'],
    ['The bridge is on the point of collapse.', 'bridge'],
    ['In two days a boat comes to the pier.', 'boat'],
    ['A boat arrives in two days.', 'boat'],
    ['Within a week a bridge crosses the river.', 'bridge'],
    ['Two days from now a boat comes.', 'boat'],
    ['A boat comes in 3 days.', 'boat'],
    // Asserted controls: a capitalised destination is a
    // present thing travelling, however unlisted the place;
    // ready is a present state; elapsed duration is past.
    ['A boat is going to Chittagong at dawn.', 'boat'],
    ['The train is going to Sylhet tonight.', 'train'],
    ['A boat is going to sail at dawn.', 'boat'],
    ['A boat is ready to sail at dawn.', 'boat'],
    ['The bridge was built in two days.', 'bridge'],
    ['The boat crossed in a day.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow), [
    ...Array(10).fill('TO COME'), '', '', 'TO COME', '', '', '',
  ]);
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(16).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('absence crosses material/size/colour/season modifiers, noun adjuncts stay present', () => {
  const cases: [string, string][] = [
    ['An unbuilt bamboo bridge crossed the river.', 'bridge'],
    ['A missing tiny boat waited at the pier.', 'boat'],
    ['A vanished pink lighthouse guarded the bay.', 'lighthouse'],
    ['The absent monsoon ferry crossed at dawn.', 'ferry'],
    ['An unbuilt clay bridge crossed the river.', 'bridge'],
    ['A disappeared giant train crossed the desert.', 'train'],
    // Asserted controls: a noun adjunct owns the absence
    // even ending in -al; asserted/unfinished things draw.
    ['The missing signal mast stood above the water.', 'mast'],
    ['A missing hospital report waited on the desk.', 'report'],
    ['The missing animal shelter stood by the road.', 'shelter'],
    ['A bamboo bridge crossed the river.', 'bridge'],
    ['An unfinished bamboo bridge crossed the river.', 'bridge'],
    ['The signal mast stood above the water.', 'mast'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.grammar), [
    ...Array(6).fill('typography'), ...Array(6).fill('subject'),
  ]);
  assert.deepEqual(plan.lines.slice(0, 6).map(l => l.hero),
    ['No bridge', 'No boat', 'No lighthouse', 'No ferry', 'No bridge', 'No train']);
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('contracted would marked, compound absence demotes, habitual duration bare', () => {
  const cases: [string, string][] = [
    ["A boat'd come at dawn.", 'boat'],
    ["A boat'd be waiting at dawn.", 'boat'],
    ['If a boat came, she would wait.', 'boat'],
    ['An unbuilt wooden foot bridge crossed the river.', 'bridge'],
    ['A missing iron railway bridge crossed the gorge.', 'bridge'],
    ['The absent stone lighthouse keeper waited.', 'keeper'],
    ['An unbuilt foot bridge crossed the river.', 'bridge'],
    // Asserted controls: 'd + participle is had (past
    // fact), a habitual duration is a routine, and a noun
    // adjunct still owns its absence.
    ["The boat'd crossed the river by dawn.", 'boat'],
    ["The boat'd been waiting since dawn.", 'boat'],
    ['Each morning within an hour the ferry crosses.', 'ferry'],
    ['Every day in an hour she crosses the river.', 'river'],
    ['The missing boat mast stood above the water.', 'mast'],
    ['A wooden foot bridge crossed the river.', 'bridge'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 3).map(l => l.eyebrow),
    ['IF', 'IF', 'IF']);
  assert.deepEqual(plan.lines.slice(3, 7).map(l => l.grammar),
    Array(4).fill('typography'));
  assert.deepEqual(plan.lines.slice(3, 7).map(l => l.hero),
    ['No bridge', 'No bridge', 'No keeper', 'No bridge']);
  assert.deepEqual(plan.lines.slice(7).map(l => l.grammar),
    Array(6).fill('subject'));
  assert.deepEqual(plan.lines.slice(7).map(l => l.eyebrow),
    Array(6).fill(''));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('absence crosses -y/material modifiers and swing/arch compounds, slated marked', () => {
  const cases: [string, string][] = [
    ['An unbuilt wicker bridge crossed the river.', 'bridge'],
    ['A missing rusty boat waited at the pier.', 'boat'],
    ['A vanished misty lighthouse guarded the bay.', 'lighthouse'],
    ['A missing striped boat waited at the pier.', 'boat'],
    ['The absent snowy ferry crossed at dawn.', 'ferry'],
    ['An unconstructed bridge crossed the river.', 'bridge'],
    ['A missing iron swing bridge crossed the gorge.', 'bridge'],
    ['An unbuilt stone arch bridge crossed the river.', 'bridge'],
    ['A bridge is slated to open at dawn.', 'bridge'],
    // Asserted controls: a noun adjunct owns the absence
    // even ending in -al; asserted things stay drawn bare.
    ['The missing journal entry waited on the desk.', 'entry'],
    ['A missing pedal boat waited at the pier.', 'boat'],
    ['The missing medal ceremony opened at dawn.', 'ceremony'],
    ['A rusty boat waited at the pier.', 'boat'],
    ['A wicker bridge crossed the river.', 'bridge'],
    ['A boat is on its way to the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 8).map(l => l.grammar),
    Array(8).fill('typography'));
  assert.deepEqual(plan.lines.slice(0, 8).map(l => l.hero),
    ['No bridge', 'No boat', 'No lighthouse', 'No boat',
     'No ferry', 'No bridge', 'No bridge', 'No bridge']);
  assert.equal(plan.lines[8].grammar, 'subject');
  assert.equal(plan.lines[8].eyebrow, 'TO COME');
  assert.deepEqual(plan.lines.slice(9).map(l => l.grammar),
    Array(6).fill('subject'));
  assert.deepEqual(plan.lines.slice(9).map(l => l.eyebrow),
    Array(6).fill(''));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('inner-life synonyms, passive reporting, may/unlikely, future/ex adjectives marked', () => {
  const cases: [string, string][] = [
    ['She daydreamed about a boat.', 'boat'],
    ['She fantasized about a boat.', 'boat'],
    ['She visualized a boat.', 'boat'],
    ['She recalled a boat.', 'boat'],
    ['A boat was rumoured to wait at the pier.', 'boat'],
    ['A boat was said to wait at the pier.', 'boat'],
    ['A boat was believed to wait at the pier.', 'boat'],
    ['A boat was thought to wait at the pier.', 'boat'],
    ['A future lighthouse guarded the bay.', 'lighthouse'],
    ['A would-be lighthouse guarded the bay.', 'lighthouse'],
    ['An ex-lighthouse guarded the bay.', 'lighthouse'],
    ['The bridge may open at dawn.', 'bridge'],
    ['The bridge is unlikely to open at dawn.', 'bridge'],
    ['The bridge is preparing to open at dawn.', 'bridge'],
    ['The bridge is gearing up to open at dawn.', 'bridge'],
    // Asserted controls: habitual would is past routine,
    // an old lighthouse and a present boat stay bare.
    ['The boat would wait at the pier every dawn.', 'boat'],
    ['The old lighthouse guarded the bay.', 'lighthouse'],
    ['The boat waited at the pier.', 'boat'],
    ['She boarded the boat at dawn.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 15).map(l => l.eyebrow), [
    'DREAMED', 'IMAGINED', 'IMAGINED', 'REMEMBERED',
    'CLAIMED', 'REPORTED', 'BELIEVED', 'THOUGHT',
    'TO COME', 'TO COME', 'FORMER',
    'MIGHT', 'MAYBE', 'TO COME', 'TO COME',
  ]);
  assert.deepEqual(plan.lines.slice(15).map(l => l.eyebrow),
    Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(19).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('conjured, reputed/understood passive, on-track future marked', () => {
  const cases: [string, string][] = [
    ['She conjured a boat from the mist.', 'boat'],
    ['A boat was reputed to wait at the pier.', 'boat'],
    ['A boat was understood to wait at the pier.', 'boat'],
    ['The bridge is on track to open at dawn.', 'bridge'],
    // Asserted controls stay bare. (Photographed a boat
    // is IN THE PHOTO since the depiction-verb round.)
    ['She photographed a boat at dawn.', 'boat'],
    ['A half-built bridge crossed the river.', 'bridge'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.eyebrow),
    ['IMAGINED', 'CLAIMED', 'BELIEVED', 'TO COME', 'IN THE PHOTO', '', '']);
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(7).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('apparition, hallucinated, alleged/presumed passive, in-line future, unwritten absent', () => {
  const cases: [string, string][] = [
    ['A phantom boat crossed the bay.', 'boat'],
    ['A ghost boat crossed the bay.', 'boat'],
    ['She hallucinated a boat on the water.', 'boat'],
    ['A boat was alleged to wait at the pier.', 'boat'],
    ['A boat was presumed to wait at the pier.', 'boat'],
    ['The bridge is in line to open at dawn.', 'bridge'],
    ['The bridge is on course to open at dawn.', 'bridge'],
    ['An unwritten letter waited on the desk.', 'letter'],
    // Asserted controls: an unsent letter exists, a
    // forgotten boat is still there, a written letter
    // and a present boat stay bare.
    ['An unsent letter waited on the desk.', 'letter'],
    ['She forgot the boat at the pier.', 'boat'],
    ['A written letter waited on the desk.', 'letter'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '',
    leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 7).map(l => l.eyebrow),
    ['APPARITION', 'APPARITION', 'IMAGINED', 'CLAIMED', 'SUPPOSED', 'TO COME', 'TO COME']);
  // Unwritten = absent: honest typography, not a letter.
  assert.equal(plan.lines[7].grammar, 'typography');
  assert.match(plan.lines[7].hero, /No letter/i);
  assert.deepEqual(plan.lines.slice(8).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.slice(8).map(l => l.grammar), Array(4).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('illusory/envisaged/dreaded/reportedly/upcoming/erstwhile synonyms marked', () => {
  const cases: [string, string][] = [
    ['An illusory boat crossed the bay.', 'boat'],
    ['A mirage boat crossed the bay.', 'boat'],
    ['She envisaged a boat on the water.', 'boat'],
    ['She fancied a boat on the water.', 'boat'],
    ['She mused about a boat on the water.', 'boat'],
    ['She dreaded a boat in the fog.', 'boat'],
    ['She anticipated a boat at dawn.', 'boat'],
    ['She craved a boat of her own.', 'boat'],
    ['She pined for a boat of her own.', 'boat'],
    ['Reportedly, a boat waited at the pier.', 'boat'],
    ['Apparently a boat waited at the pier.', 'boat'],
    ['A boat was whispered to wait at the pier.', 'boat'],
    ['She mistook a shadow for a boat.', 'boat'],
    ['An upcoming bridge crossed the river.', 'bridge'],
    ['A forthcoming lighthouse guarded the bay.', 'lighthouse'],
    ['A soon-to-be lighthouse guarded the bay.', 'lighthouse'],
    ['An erstwhile lighthouse guarded the bay.', 'lighthouse'],
    // Asserted controls stay bare: present boat, unopened
    // letter, half-built bridge, dreaded definite boat ride.
    ['The boat waited at the pier.', 'boat'],
    ['An unopened letter waited on the desk.', 'letter'],
    ['A half-built bridge crossed the river.', 'bridge'],
    ['She dreaded the boat ride home.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 17).map(l => l.eyebrow),
    ['APPARITION', 'APPARITION', 'IMAGINED', 'IMAGINED', 'THOUGHT', 'FEARED',
     'EXPECTED', 'WANTED', 'HOPED', 'REPORTED', 'SEEMED', 'REPORTED', 'AS IF',
     'TO COME', 'TO COME', 'TO COME', 'FORMER']);
  assert.deepEqual(plan.lines.slice(17).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(21).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('unreal adjective crosses modifiers, after-head government, made-up/talked-about marked', () => {
  const cases: [string, string][] = [
    ['A future wooden lighthouse guarded the bay.', 'lighthouse'],
    ['An upcoming stone bridge crossed the river.', 'bridge'],
    ['A former wooden lighthouse guarded the bay.', 'lighthouse'],
    ['An erstwhile stone lighthouse guarded the bay.', 'lighthouse'],
    ['A phantom old wooden boat crossed the bay.', 'boat'],
    ['An imaginary old wooden boat crossed the bay.', 'boat'],
    ['A fictional old stone lighthouse guarded the bay.', 'lighthouse'],
    ['A future lighthouse keeper watched the bay.', 'keeper'],
    ['A future train station stood by the river.', 'station'],
    ['A would-be wooden lighthouse guarded the bay.', 'lighthouse'],
    ['A boat she dreamed of waited at the pier.', 'boat'],
    ['A boat she hoped for waited at the pier.', 'boat'],
    ['A boat she wanted waited at the pier.', 'boat'],
    ['A boat existed only in her imagination.', 'boat'],
    ['A boat of her imagination waited at the pier.', 'boat'],
    ['A boat that existed only on paper crossed the bay.', 'boat'],
    ['A boat that lived only in legend crossed the bay.', 'boat'],
    ['She made up a boat that crossed the bay.', 'boat'],
    ['An invisible boat crossed the bay.', 'boat'],
    ['A fabled boat crossed the bay.', 'boat'],
    ['A so-called wooden boat waited at the pier.', 'boat'],
    ['She talked about a boat that crossed the bay.', 'boat'],
    ['She heard about a boat that crossed the bay.', 'boat'],
    ['She sang about a boat that crossed the bay.', 'boat'],
    // Asserted controls stay bare: present boat/lighthouse/
    // keeper, a real invention, reconciliation beside a
    // present boat, a boat in a real harbour, and the
    // former owner of a present boat.
    ['The boat waited at the pier.', 'boat'],
    ['A wooden lighthouse guarded the bay.', 'lighthouse'],
    ['The lighthouse keeper watched the bay.', 'keeper'],
    ['She invented a folding boat in her workshop.', 'boat'],
    ['She made up with the boat crew at dawn.', 'boat'],
    ['A boat in her harbour waited at the pier.', 'boat'],
    ['The former owner of a boat waved from the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 24).map(l => l.eyebrow),
    ['TO COME', 'TO COME', 'FORMER', 'FORMER', 'APPARITION', 'IMAGINED',
     'IN FICTION', 'TO COME', 'TO COME', 'TO COME', 'DREAMED', 'HOPED',
     'WANTED', 'IMAGINED', 'IMAGINED', 'ON PAPER', 'LEGEND', 'IMAGINED',
     'APPARITION', 'LEGEND', 'CLAIMED', 'REPORTED', 'REPORTED', 'IN THE SONG']);
  assert.deepEqual(plan.lines.slice(24).map(l => l.eyebrow), Array(7).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(31).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('theoretical/intended/pending/conceived/described/one-time/late/boatless marked', () => {
  const cases: [string, string][] = [
    ['A theoretical bridge crossed the river.', 'bridge'],
    ['An intended lighthouse guarded the bay.', 'lighthouse'],
    ['A pending bridge crossed the river.', 'bridge'],
    ['She conceived a boat that crossed the bay.', 'boat'],
    ['She described a boat that crossed the bay.', 'boat'],
    ['She mentioned a boat that crossed the bay.', 'boat'],
    ['She read about a boat that crossed the bay.', 'boat'],
    ['A one-time lighthouse guarded the bay.', 'lighthouse'],
    ['The late lighthouse keeper watched the bay.', 'keeper'],
    ['A boatless harbour waited in silence.', 'boat'],
    ['A bridgeless village waited in silence.', 'bridge'],
    // Asserted controls stay bare: tardy boat, described
    // present boat, present boat/bridge/harbour.
    ['The late boat waited at the pier.', 'boat'],
    ['She described the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
    ['A wooden bridge crossed the river.', 'bridge'],
    ['The harbour waited in silence.', 'harbour'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 9).map(l => l.eyebrow),
    ['IN THEORY', 'PLANNED', 'TO COME', 'IMAGINED', 'REPORTED',
     'REPORTED', 'REPORTED', 'FORMER', 'FORMER']);
  // -less compounds are absence: honest typography.
  assert.deepEqual(plan.lines.slice(9, 11).map(l => l.grammar),
    ['typography', 'typography']);
  assert.deepEqual(plan.lines.slice(9, 11).map(l => l.hero),
    ['No boat', 'No bridge']);
  assert.deepEqual(plan.lines.slice(11).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.slice(11).map(l => l.grammar), Array(5).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('metaphorical/notional/awaited/requested/alluded/foresaw/desired marked', () => {
  const cases: [string, string][] = [
    ['A metaphorical bridge crossed the river.', 'bridge'],
    ['A figurative boat crossed the bay.', 'boat'],
    ['Metaphorically, a boat crossed the bay.', 'boat'],
    ['A notional lighthouse guarded the bay.', 'lighthouse'],
    ['A conceptual bridge crossed the river.', 'bridge'],
    ['She awaited a boat at the pier.', 'boat'],
    ['She was awaiting a boat at the pier.', 'boat'],
    ['She requested a boat at dawn.', 'boat'],
    ['She alluded to a boat that crossed the bay.', 'boat'],
    ['She referenced a boat that crossed the bay.', 'boat'],
    ['She cited a boat that crossed the bay.', 'boat'],
    ['She invoked a lighthouse over the bay.', 'lighthouse'],
    ['She foresaw a boat crossing the bay.', 'boat'],
    ['A desired boat crossed the bay.', 'boat'],
    // Asserted controls stay bare: literal boat, present
    // boat, long-awaited boat that has arrived, cited
    // present boat.
    ['The literal boat waited at the pier.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
    ['A long-awaited boat crossed the bay.', 'boat'],
    ['She cited the boat beside her.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 14).map(l => l.eyebrow),
    ['AS IF', 'AS IF', 'AS IF', 'IN THEORY', 'IN THEORY', 'AWAITED',
     'AWAITED', 'WANTED', 'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED',
     'PREDICTED', 'WANTED']);
  assert.deepEqual(plan.lines.slice(14).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(18).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('frame-noun/symbolic/abstract marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the prayer, a boat crossed the bay.', 'boat'],
    ['In the hope, a boat crossed the bay.', 'boat'],
    ['In the fear, a boat crossed the bay.', 'boat'],
    ['In the expectation, a boat crossed the bay.', 'boat'],
    ['In the prediction, a boat crossed the bay.', 'boat'],
    ['In the prophecy, a boat crossed the bay.', 'boat'],
    ['In the report, a boat crossed the bay.', 'boat'],
    ['In the account, a boat crossed the bay.', 'boat'],
    ['In the description, a boat crossed the bay.', 'boat'],
    ['In the announcement, a boat crossed the bay.', 'boat'],
    ['In the statement, a boat crossed the bay.', 'boat'],
    ['In the claim, a boat crossed the bay.', 'boat'],
    ['In the hypothesis, a boat crossed the bay.', 'boat'],
    ['In the speculation, a boat crossed the bay.', 'boat'],
    ['In the conjecture, a boat crossed the bay.', 'boat'],
    ['In the assumption, a boat crossed the bay.', 'boat'],
    ['In the belief, a boat crossed the bay.', 'boat'],
    ['In the opinion, a boat crossed the bay.', 'boat'],
    ['In the idea, a boat crossed the bay.', 'boat'],
    ['In the notion, a boat crossed the bay.', 'boat'],
    ['In the concept, a boat crossed the bay.', 'boat'],
    ['A symbolic bridge crossed the river.', 'bridge'],
    ['An allegorical boat crossed the bay.', 'boat'],
    ['An emblematic lighthouse guarded the bay.', 'lighthouse'],
    ['An archetypal boat crossed the bay.', 'boat'],
    ['A prototypical boat crossed the bay.', 'boat'],
    ['An abstract boat crossed the bay.', 'boat'],
    // Asserted controls stay bare.
    ['The boat waited at the pier.', 'boat'],
    ['In the harbour, a boat waited at the pier.', 'boat'],
    ['In the report office, a boat waited for repair.', 'boat'],
    ['A wooden bridge crossed the river.', 'bridge'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 27).map(l => l.eyebrow),
    ['HOPED', 'HOPED', 'FEARED', 'EXPECTED', 'PREDICTED', 'PREDICTED',
     'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED', 'REPORTED', 'CLAIMED',
     'SUPPOSED', 'SUPPOSED', 'SUPPOSED', 'SUPPOSED', 'BELIEVED', 'THOUGHT',
     'IMAGINED', 'IN THEORY', 'IN THEORY', 'AS IF', 'AS IF', 'AS IF',
     'EXAMPLE', 'EXAMPLE', 'IN THE ABSTRACT']);
  assert.deepEqual(plan.lines.slice(27).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(31).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('depiction-frame/thought-verb/purported/booked/passive marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the mural, a boat crossed the bay.', 'boat'],
    ['In the tapestry, a boat crossed the bay.', 'boat'],
    ['In the illustration, a boat crossed the bay.', 'boat'],
    ['In the drawing, a boat crossed the bay.', 'boat'],
    ['In the sketch, a boat crossed the bay.', 'boat'],
    ['In the footage, a boat crossed the bay.', 'boat'],
    ['In the recording, a boat crossed the bay.', 'boat'],
    ['In the broadcast, a boat crossed the bay.', 'boat'],
    ['In the episode, a boat crossed the bay.', 'boat'],
    ['In the chapter, a boat crossed the bay.', 'boat'],
    ['In the ballad, a boat crossed the bay.', 'boat'],
    ['In her version, a boat crossed the bay.', 'boat'],
    ['In the chronicle, a boat crossed the bay.', 'boat'],
    ['She contemplated a boat crossing the bay.', 'boat'],
    ['She pondered a boat crossing the bay.', 'boat'],
    ['She speculated about a boat crossing the bay.', 'boat'],
    ['She theorized a boat crossed the bay.', 'boat'],
    ['She hypothesized a boat crossed the bay.', 'boat'],
    ['She postulated a bridge over the river.', 'bridge'],
    ['She surmised a boat waited at the pier.', 'boat'],
    ['She reckoned a boat waited at the pier.', 'boat'],
    ['She inferred a boat waited at the pier.', 'boat'],
    ['A purported boat crossed the bay.', 'boat'],
    ['A reputed boat crossed the bay.', 'boat'],
    ['An ostensible boat crossed the bay.', 'boat'],
    ['A scheduled boat crossed the bay.', 'boat'],
    ['She commissioned a bridge over the river.', 'bridge'],
    ['She booked a boat for dawn.', 'boat'],
    ['She reserved a boat for dawn.', 'boat'],
    ['A bridge was planned over the river.', 'bridge'],
    ['A boat was envisioned crossing the bay.', 'boat'],
    ['A boat was hoped for at the pier.', 'boat'],
    ['A demolished bridge crossed the river.', 'bridge'],
    ['A dismantled bridge crossed the river.', 'bridge'],
    // Asserted controls stay bare: present boat, compound
    // places, definite booked/contemplated boat, ruined and
    // abandoned things still standing.
    ['The boat waited at the pier.', 'boat'],
    ['In the drawing room, a boat waited for repair.', 'boat'],
    ['In the chapter house, a boat waited for repair.', 'boat'],
    ['She booked the boat beside her for dawn.', 'boat'],
    ['She contemplated the boat beside her.', 'boat'],
    ['A ruined lighthouse guarded the bay.', 'lighthouse'],
    ['An abandoned boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 34).map(l => l.eyebrow),
    ['IN THE MURAL', 'IN THE TAPESTRY', 'IN THE ILLUSTRATION', 'IN THE DRAWING',
     'IN THE SKETCH', 'IN THE FOOTAGE', 'IN THE RECORDING', 'IN THE BROADCAST',
     'IN THE EPISODE', 'IN THE CHAPTER', 'IN THE BALLAD', 'IN THE VERSION',
     'IN THE CHRONICLE', 'THOUGHT', 'THOUGHT', 'THOUGHT', 'THOUGHT', 'THOUGHT',
     'THOUGHT', 'THOUGHT', 'THOUGHT', 'THOUGHT', 'CLAIMED', 'CLAIMED', 'CLAIMED',
     'EXPECTED', 'PLANNED', 'TO COME', 'TO COME', 'PLANNED', 'IMAGINED',
     'HOPED', 'FORMER', 'FORMER']);
  assert.deepEqual(plan.lines.slice(34).map(l => l.eyebrow), Array(7).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(41).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('album/destroyed/cancelled/photographed marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the album, a boat crossed the bay.', 'boat'],
    ['In the portrait, a boat crossed the bay.', 'boat'],
    ['In the manuscript, a boat crossed the bay.', 'boat'],
    ['In the scroll, a boat crossed the bay.', 'boat'],
    ['In the engraving, a boat crossed the bay.', 'boat'],
    ['In the fresco, a boat crossed the bay.', 'boat'],
    ['In the mosaic, a boat crossed the bay.', 'boat'],
    ['In the comic, a boat crossed the bay.', 'boat'],
    ['In the opera, a boat crossed the bay.', 'boat'],
    ['In the anthem, a boat crossed the bay.', 'boat'],
    ['In the archive, a boat crossed the bay.', 'boat'],
    ['In the inscription, a boat crossed the bay.', 'boat'],
    ['In the canvas, a boat crossed the bay.', 'boat'],
    ['In the print, a boat crossed the bay.', 'boat'],
    ['A razed bridge crossed the river.', 'bridge'],
    ['A destroyed bridge crossed the river.', 'bridge'],
    ['A collapsed bridge crossed the river.', 'bridge'],
    ['A burnt bridge crossed the river.', 'bridge'],
    ['A cancelled boat crossed the bay.', 'boat'],
    ['A canceled boat crossed the bay.', 'boat'],
    ['A postponed boat crossed the bay.', 'boat'],
    ['She photographed a boat crossing the bay.', 'boat'],
    ['She narrated a boat crossing the bay.', 'boat'],
    ['She recited a boat crossing the bay.', 'boat'],
    ['She hummed about a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound places, delayed/
    // damaged things still present, definite photographed boat.
    ['In the portrait gallery, a boat waited for repair.', 'boat'],
    ['In the album shop, a boat waited for repair.', 'boat'],
    ['A delayed boat waited at the pier.', 'boat'],
    ['A damaged bridge crossed the river.', 'bridge'],
    ['She photographed the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 25).map(l => l.eyebrow),
    ['IN THE ALBUM', 'IN THE PORTRAIT', 'IN THE MANUSCRIPT', 'IN THE SCROLL',
     'IN THE ENGRAVING', 'IN THE FRESCO', 'IN THE MOSAIC', 'IN THE COMIC',
     'IN THE OPERA', 'IN THE ANTHEM', 'IN THE ARCHIVE', 'IN THE INSCRIPTION',
     'IN THE CANVAS', 'IN THE PRINT', 'FORMER', 'FORMER', 'FORMER', 'FORMER',
     'CANCELLED', 'CANCELLED', 'TO COME', 'IN THE PHOTO', 'IN THE STORY',
     'IN THE STORY', 'IN THE SONG']);
  assert.deepEqual(plan.lines.slice(25).map(l => l.eyebrow), Array(6).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(31).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('sculpture/textbook/sculpted/filmed/retired marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the sculpture, a boat crossed the bay.', 'boat'],
    ['In the statue, a boat crossed the bay.', 'boat'],
    ['In the relief, a boat crossed the bay.', 'boat'],
    ['In the carving, a boat crossed the bay.', 'boat'],
    ['In the miniature, a boat crossed the bay.', 'boat'],
    ['In the diorama, a boat crossed the bay.', 'boat'],
    ['In the hologram, a boat crossed the bay.', 'boat'],
    ['In the silhouette, a boat crossed the bay.', 'boat'],
    ['In the tattoo, a boat crossed the bay.', 'boat'],
    ['In the graffiti, a boat crossed the bay.', 'boat'],
    ['In the billboard, a boat crossed the bay.', 'boat'],
    ['In the textbook, a boat crossed the bay.', 'boat'],
    ['In the atlas, a boat crossed the bay.', 'boat'],
    ['In the diagram, a boat crossed the bay.', 'boat'],
    ['In the catalogue, a boat crossed the bay.', 'boat'],
    ['In the brochure, a boat crossed the bay.', 'boat'],
    ['She sculpted a boat crossing the bay.', 'boat'],
    ['She carved a boat crossing the bay.', 'boat'],
    ['She engraved a boat crossing the bay.', 'boat'],
    ['She illustrated a boat crossing the bay.', 'boat'],
    ['She depicted a boat crossing the bay.', 'boat'],
    ['She filmed a boat crossing the bay.', 'boat'],
    ['She animated a boat crossing the bay.', 'boat'],
    ['She recorded a boat crossing the bay.', 'boat'],
    ['A retired ferry crossed the bay.', 'ferry'],
    ['A scrapped ferry crossed the bay.', 'ferry'],
    ['A decommissioned ferry crossed the bay.', 'ferry'],
    ['A mothballed ferry crossed the bay.', 'ferry'],
    // Asserted controls stay bare: compound places, definite
    // filmed boat, rusty thing still present.
    ['In the sculpture garden, a boat waited for repair.', 'boat'],
    ['In the textbook shop, a boat waited for repair.', 'boat'],
    ['She filmed the boat beside her.', 'boat'],
    ['A rusty ferry crossed the bay.', 'ferry'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 28).map(l => l.eyebrow),
    ['IN THE SCULPTURE', 'IN THE STATUE', 'IN THE RELIEF', 'IN THE CARVING',
     'IN THE MINIATURE', 'IN THE DIORAMA', 'IN THE HOLOGRAM', 'IN THE SILHOUETTE',
     'IN THE TATTOO', 'IN THE GRAFFITI', 'IN THE BILLBOARD', 'IN THE TEXTBOOK',
     'IN THE ATLAS', 'IN THE DIAGRAM', 'IN THE CATALOGUE', 'IN THE BROCHURE',
     'IN THE SCULPTURE', 'IN THE SCULPTURE', 'IN THE ENGRAVING', 'IN THE ILLUSTRATION',
     'IN THE ILLUSTRATION', 'IN THE FILM', 'IN THE FILM', 'IN THE RECORDING',
     'FORMER', 'FORMER', 'FORMER', 'FORMER']);
  assert.deepEqual(plan.lines.slice(28).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(33).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('embroidery/coin/flag/manga/fable/stitched/sunken/deferred marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the embroidery, a boat crossed the bay.', 'boat'],
    ['In the quilt, a boat crossed the bay.', 'boat'],
    ['In the coin, a boat crossed the bay.', 'boat'],
    ['In the stamp, a boat crossed the bay.', 'boat'],
    ['In the banknote, a boat crossed the bay.', 'boat'],
    ['In the logo, a boat crossed the bay.', 'boat'],
    ['In the emblem, a boat crossed the bay.', 'boat'],
    ['In the flag, a boat crossed the bay.', 'boat'],
    ['In the watermark, a boat crossed the bay.', 'boat'],
    ['In the manga, a boat crossed the bay.', 'boat'],
    ['In the anime, a boat crossed the bay.', 'boat'],
    ['In the fable, a boat crossed the bay.', 'boat'],
    ['In the riddle, a boat crossed the bay.', 'boat'],
    ['In the proverb, a boat crossed the bay.', 'boat'],
    ['She embroidered a boat crossing the bay.', 'boat'],
    ['She stitched a boat crossing the bay.', 'boat'],
    ['She tattooed a boat crossing the bay.', 'boat'],
    ['She printed a boat crossing the bay.', 'boat'],
    ['A sunken boat crossed the bay.', 'boat'],
    ['A wrecked boat crossed the bay.', 'boat'],
    ['A gutted ferry crossed the bay.', 'ferry'],
    ['A shelved ferry crossed the bay.', 'ferry'],
    ['A deferred boat crossed the bay.', 'boat'],
    ['A rescheduled boat crossed the bay.', 'boat'],
    ['An aborted ferry crossed the bay.', 'ferry'],
    ['She joked about a boat crossing the bay.', 'boat'],
    ['She gossiped about a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound places, definite
    // printed boat, rusty thing still present.
    ['In the flag shop, a boat waited for repair.', 'boat'],
    ['In the coin shop, a boat waited for repair.', 'boat'],
    ['She printed the boat beside her.', 'boat'],
    ['A rusty boat crossed the bay.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 27).map(l => l.eyebrow),
    ['IN THE EMBROIDERY', 'IN THE QUILT', 'IN THE COIN', 'IN THE STAMP',
     'IN THE BANKNOTE', 'IN THE LOGO', 'IN THE EMBLEM', 'IN THE FLAG',
     'IN THE WATERMARK', 'IN THE MANGA', 'IN THE ANIME', 'IN THE STORY',
     'IN THE STORY', 'IN THE STORY', 'IN THE EMBROIDERY', 'IN THE EMBROIDERY',
     'IN THE TATTOO', 'IN THE PRINT', 'FORMER', 'FORMER', 'FORMER', 'FORMER',
     'TO COME', 'TO COME', 'CANCELLED', 'REPORTED', 'REPORTED']);
  assert.deepEqual(plan.lines.slice(27).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(32).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('woodcut/stained-glass/doodled/defunct/boasted marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the woodcut, a boat crossed the bay.', 'boat'],
    ['In the lithograph, a boat crossed the bay.', 'boat'],
    ['In the screenprint, a boat crossed the bay.', 'boat'],
    ['In the needlework, a boat crossed the bay.', 'boat'],
    ['In the cross-stitch, a boat crossed the bay.', 'boat'],
    ['In the stained glass, a boat crossed the bay.', 'boat'],
    ['In the virtual reality, a boat crossed the bay.', 'boat'],
    ['In the metaverse, a boat crossed the bay.', 'boat'],
    ['In the chess set, a boat crossed the bay.', 'boat'],
    ['In the jigsaw puzzle, a boat crossed the bay.', 'boat'],
    ['In the snow globe, a boat crossed the bay.', 'boat'],
    ['She doodled a boat crossing the bay.', 'boat'],
    ['She traced a boat crossing the bay.', 'boat'],
    ['She whittled a boat crossing the bay.', 'boat'],
    ['She knitted a boat crossing the bay.', 'boat'],
    ['She crocheted a boat crossing the bay.', 'boat'],
    ['A defunct ferry crossed the bay.', 'ferry'],
    ['An extinct bird crossed the bay.', 'bird'],
    ['A dissolved company crossed the bay.', 'company'],
    ['A disbanded band crossed the bay.', 'band'],
    ['She boasted about a boat crossing the bay.', 'boat'],
    ['She complained about a boat crossing the bay.', 'boat'],
    ['She lectured about a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // sketched boat, obsolete/abandoned thing still present.
    ['In the woodcut shop, a boat waited for repair.', 'boat'],
    ['In the snow globe shop, a boat waited for repair.', 'boat'],
    ['She sketched the boat beside her.', 'boat'],
    ['An obsolete ferry crossed the bay.', 'ferry'],
    ['An abandoned ferry crossed the bay.', 'ferry'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 23).map(l => l.eyebrow),
    ['IN THE WOODCUT', 'IN THE LITHOGRAPH', 'IN THE SCREENPRINT', 'IN THE NEEDLEWORK',
     'IN THE CROSS-STITCH', 'IN THE STAINED GLASS', 'IN VIRTUAL REALITY', 'IN THE METAVERSE',
     'IN THE CHESS SET', 'IN THE PUZZLE', 'IN THE SNOW GLOBE', 'IN THE DOODLE',
     'IN THE DRAWING', 'IN THE SCULPTURE', 'IN THE KNITTING', 'IN THE CROCHET',
     'FORMER', 'FORMER', 'FORMER', 'FORMER', 'REPORTED', 'REPORTED', 'REPORTED']);
  assert.deepEqual(plan.lines.slice(23).map(l => l.eyebrow), Array(6).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(29).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('slideshow/livestream/blog/streamed/discussed/discontinued marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the slideshow, a boat crossed the bay.', 'boat'],
    ['In the presentation, a boat crossed the bay.', 'boat'],
    ['In the webinar, a boat crossed the bay.', 'boat'],
    ['In the livestream, a boat crossed the bay.', 'boat'],
    ['In the infographic, a boat crossed the bay.', 'boat'],
    ['In the timeline, a boat crossed the bay.', 'boat'],
    ['In the whiteboard, a boat crossed the bay.', 'boat'],
    ['In the chalkboard, a boat crossed the bay.', 'boat'],
    ['In the noticeboard, a boat crossed the bay.', 'boat'],
    ['In the storyboard, a boat crossed the bay.', 'boat'],
    ['In the webpage, a boat crossed the bay.', 'boat'],
    ['In the website, a boat crossed the bay.', 'boat'],
    ['In the blog, a boat crossed the bay.', 'boat'],
    ['In the newsletter, a boat crossed the bay.', 'boat'],
    ['In the magazine, a boat crossed the bay.', 'boat'],
    ['In the pamphlet, a boat crossed the bay.', 'boat'],
    ['In the leaflet, a boat crossed the bay.', 'boat'],
    ['In the flyer, a boat crossed the bay.', 'boat'],
    ['In the worksheet, a boat crossed the bay.', 'boat'],
    ['In the handbook, a boat crossed the bay.', 'boat'],
    ['In the cookbook, a boat crossed the bay.', 'boat'],
    ['In the dictionary, a boat crossed the bay.', 'boat'],
    ['She streamed a boat crossing the bay.', 'boat'],
    ['She uploaded a boat crossing the bay.', 'boat'],
    ['She posted a boat crossing the bay.', 'boat'],
    ['She discussed a boat crossing the bay.', 'boat'],
    ['She debated a boat crossing the bay.', 'boat'],
    ['A discontinued ferry crossed the bay.', 'ferry'],
    ['A withdrawn ferry crossed the bay.', 'ferry'],
    ['An expired licence hung beside the door.', 'licence'],
    ['A revoked licence hung beside the door.', 'licence'],
    ['A lapsed membership ended that winter.', 'membership'],
    ['A deceased keeper crossed the bay.', 'keeper'],
    ['A bygone ferry crossed the bay.', 'ferry'],
    // Asserted controls stay bare: compound place, definite
    // streamed boat, obsolete thing still present.
    ['In the slideshow shop, a boat waited for repair.', 'boat'],
    ['She streamed the boat beside her.', 'boat'],
    ['She discussed the boat beside her.', 'boat'],
    ['An obsolete ferry crossed the bay.', 'ferry'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 34).map(l => l.eyebrow),
    ['IN THE SLIDESHOW', 'IN THE PRESENTATION', 'IN THE WEBINAR', 'IN THE LIVESTREAM',
     'IN THE INFOGRAPHIC', 'IN THE TIMELINE', 'IN THE WHITEBOARD', 'IN THE CHALKBOARD',
     'IN THE NOTICEBOARD', 'IN THE STORYBOARD', 'IN THE WEBPAGE', 'IN THE WEBSITE',
     'IN THE BLOG', 'IN THE NEWSLETTER', 'IN THE MAGAZINE', 'IN THE PAMPHLET',
     'IN THE LEAFLET', 'IN THE FLYER', 'IN THE WORKSHEET', 'IN THE HANDBOOK',
     'IN THE COOKBOOK', 'IN THE DICTIONARY', 'IN THE LIVESTREAM', 'IN THE UPLOAD',
     'IN THE POST', 'REPORTED', 'REPORTED', 'FORMER', 'FORMER', 'FORMER',
     'FORMER', 'FORMER', 'FORMER', 'FORMER']);
  assert.deepEqual(plan.lines.slice(34).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(39).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('app/dashboard/screenshot/contract/texted/abolished marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the app, a boat crossed the bay.', 'boat'],
    ['In the dashboard, a boat crossed the bay.', 'boat'],
    ['In the notification, a boat crossed the bay.', 'boat'],
    ['In the calendar, a boat crossed the bay.', 'boat'],
    ['In the spreadsheet, a boat crossed the bay.', 'boat'],
    ['In the database, a boat crossed the bay.', 'boat'],
    ['In the screenshot, a boat crossed the bay.', 'boat'],
    ['In the thumbnail, a boat crossed the bay.', 'boat'],
    ['In the meme, a boat crossed the bay.', 'boat'],
    ['In the emoji, a boat crossed the bay.', 'boat'],
    ['In the sticker, a boat crossed the bay.', 'boat'],
    ['In the wallpaper, a boat crossed the bay.', 'boat'],
    ['In the screensaver, a boat crossed the bay.', 'boat'],
    ['In the subtitle, a boat crossed the bay.', 'boat'],
    ['In the caption, a boat crossed the bay.', 'boat'],
    ['In the transcript, a boat crossed the bay.', 'boat'],
    ['In the contract, a boat crossed the bay.', 'boat'],
    ['In the invoice, a boat crossed the bay.', 'boat'],
    ['In the receipt, a boat crossed the bay.', 'boat'],
    ['In the ticket, a boat crossed the bay.', 'boat'],
    ['In the passport, a boat crossed the bay.', 'boat'],
    ['She texted a boat crossing the bay.', 'boat'],
    ['She emailed a boat crossing the bay.', 'boat'],
    ['She messaged a boat crossing the bay.', 'boat'],
    ['She tweeted a boat crossing the bay.', 'boat'],
    ['She blogged a boat crossing the bay.', 'boat'],
    ['She podcasted a boat crossing the bay.', 'boat'],
    ['She screenshotted a boat crossing the bay.', 'boat'],
    ['An abolished ferry crossed the bay.', 'ferry'],
    ['A repealed law crossed the bay.', 'law'],
    ['An annulled licence hung beside the door.', 'licence'],
    ['A voided licence hung beside the door.', 'licence'],
    ['A terminated ferry crossed the bay.', 'ferry'],
    ['A bankrupt company crossed the bay.', 'company'],
    ['An insolvent company crossed the bay.', 'company'],
    ['A liquidated company crossed the bay.', 'company'],
    ['A shuttered ferry crossed the bay.', 'ferry'],
    // Asserted controls stay bare: compound place, definite
    // texted boat, banned/closed thing still present.
    ['In the app shop, a boat waited for repair.', 'boat'],
    ['She texted the boat beside her.', 'boat'],
    ['A banned ferry crossed the bay.', 'ferry'],
    ['A closed boat crossed the bay.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 37).map(l => l.eyebrow),
    ['IN THE APP', 'IN THE DASHBOARD', 'IN THE NOTIFICATION', 'IN THE CALENDAR',
     'IN THE SPREADSHEET', 'IN THE DATABASE', 'IN THE SCREENSHOT', 'IN THE THUMBNAIL',
     'IN THE MEME', 'IN THE EMOJI', 'IN THE STICKER', 'IN THE WALLPAPER',
     'IN THE SCREENSAVER', 'IN THE SUBTITLE', 'IN THE CAPTION', 'IN THE TRANSCRIPT',
     'IN THE CONTRACT', 'IN THE INVOICE', 'IN THE RECEIPT', 'IN THE TICKET',
     'IN THE PASSPORT', 'IN THE TEXT', 'IN THE EMAIL', 'IN THE MESSAGE',
     'IN THE POST', 'IN THE BLOG', 'IN THE PODCAST', 'IN THE SCREENSHOT',
     'FORMER', 'FORMER', 'FORMER', 'FORMER', 'FORMER', 'FORMER', 'FORMER',
     'FORMER', 'FORMER']);
  assert.deepEqual(plan.lines.slice(37).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(42).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('chart/graph/list/feed/reel/charted/modelled/designed marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the chart, a boat crossed the bay.', 'boat'],
    ['In the graph, a boat crossed the bay.', 'boat'],
    ['In the table, a boat crossed the bay.', 'boat'],
    ['In the list, a boat crossed the bay.', 'boat'],
    ['In the menu, a boat crossed the bay.', 'boat'],
    ['In the form, a boat crossed the bay.', 'boat'],
    ['In the file, a boat crossed the bay.', 'boat'],
    ['In the folder, a boat crossed the bay.', 'boat'],
    ['In the record, a boat crossed the bay.', 'boat'],
    ['In the register, a boat crossed the bay.', 'boat'],
    ['In the ledger, a boat crossed the bay.', 'boat'],
    ['In the directory, a boat crossed the bay.', 'boat'],
    ['In the feed, a boat crossed the bay.', 'boat'],
    ['In the chat, a boat crossed the bay.', 'boat'],
    ['In the inbox, a boat crossed the bay.', 'boat'],
    ['In the profile, a boat crossed the bay.', 'boat'],
    ['In the reel, a boat crossed the bay.', 'boat'],
    ['In the clip, a boat crossed the bay.', 'boat'],
    ['In the gif, a boat crossed the bay.', 'boat'],
    ['In the animation, a boat crossed the bay.', 'boat'],
    ['In the avatar, a boat crossed the bay.', 'boat'],
    ['In the icon, a boat crossed the bay.', 'boat'],
    ['In the sign, a boat crossed the bay.', 'boat'],
    ['In the label, a boat crossed the bay.', 'boat'],
    ['In the cover, a boat crossed the bay.', 'boat'],
    ['In the page, a boat crossed the bay.', 'boat'],
    ['She charted a boat crossing the bay.', 'boat'],
    ['She listed a boat crossing the bay.', 'boat'],
    ['She catalogued a boat crossing the bay.', 'boat'],
    ['She filed a boat crossing the bay.', 'boat'],
    ['She archived a boat crossing the bay.', 'boat'],
    ['She modelled a boat crossing the bay.', 'boat'],
    ['She simulated a boat crossing the bay.', 'boat'],
    ['She designed a boat crossing the bay.', 'boat'],
    ['She drafted a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // charted boat, plain present boat.
    ['In the chart shop, a boat waited for repair.', 'boat'],
    ['She charted the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 35).map(l => l.eyebrow),
    ['IN THE CHART', 'IN THE GRAPH', 'IN THE TABLE', 'IN THE LIST',
     'IN THE MENU', 'IN THE FORM', 'IN THE FILE', 'IN THE FOLDER',
     'IN THE RECORD', 'IN THE REGISTER', 'IN THE LEDGER', 'IN THE DIRECTORY',
     'IN THE FEED', 'IN THE CHAT', 'IN THE INBOX', 'IN THE PROFILE',
     'IN THE REEL', 'IN THE CLIP', 'IN THE GIF', 'IN THE ANIMATION',
     'IN THE AVATAR', 'IN THE ICON', 'IN THE SIGN', 'IN THE LABEL',
     'IN THE COVER', 'IN THE PAGE', 'IN THE CHART', 'IN THE LIST',
     'IN THE CATALOGUE', 'IN THE FILE', 'IN THE ARCHIVE', 'IN THE MODEL',
     'IN THE SIMULATION', 'PLANNED', 'PLANNED']);
  assert.deepEqual(plan.lines.slice(35).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(38).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('roadmap/itinerary/schedule/mapped/outlined/superseded marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the roadmap, a boat crossed the bay.', 'boat'],
    ['In the itinerary, a boat crossed the bay.', 'boat'],
    ['In the timetable, a boat crossed the bay.', 'boat'],
    ['In the schedule, a boat crossed the bay.', 'boat'],
    ['In the agenda, a boat crossed the bay.', 'boat'],
    ['In the minutes, a boat crossed the bay.', 'boat'],
    ['In the memo, a boat crossed the bay.', 'boat'],
    ['In the syllabus, a boat crossed the bay.', 'boat'],
    ['In the curriculum, a boat crossed the bay.', 'boat'],
    ['In the roster, a boat crossed the bay.', 'boat'],
    ['In the rota, a boat crossed the bay.', 'boat'],
    ['In the outline, a boat crossed the bay.', 'boat'],
    ['She mapped a boat crossing the bay.', 'boat'],
    ['She plotted a boat crossing the bay.', 'boat'],
    ['She outlined a boat crossing the bay.', 'boat'],
    ['She scheduled a boat crossing the bay.', 'boat'],
    ['A superseded boat waited at the pier.', 'boat'],
    ['An inoperative boat waited at the pier.', 'boat'],
    ['A deactivated boat waited at the pier.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // mapped boat, outdated/disabled boat still present.
    ['In the roadmap shop, a boat waited for repair.', 'boat'],
    ['She mapped the boat beside her.', 'boat'],
    ['An outdated boat waited at the pier.', 'boat'],
    ['A disabled boat waited at the pier.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 19).map(l => l.eyebrow),
    ['IN THE ROADMAP', 'IN THE ITINERARY', 'IN THE TIMETABLE', 'IN THE SCHEDULE',
     'IN THE AGENDA', 'IN THE MINUTES', 'IN THE MEMO', 'IN THE SYLLABUS',
     'IN THE CURRICULUM', 'IN THE ROSTER', 'IN THE ROTA', 'IN THE OUTLINE',
     'IN THE MAP', 'IN THE CHART', 'IN THE OUTLINE', 'EXPECTED',
     'FORMER', 'FORMER', 'FORMER']);
  assert.deepEqual(plan.lines.slice(19).map(l => l.eyebrow), Array(5).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(24).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('workbook/scrapbook/encyclopedia/googled/pinned/moulded marked, present controls bare', () => {
  const cases: [string, string][] = [
    ['In the workbook, a boat crossed the bay.', 'boat'],
    ['In the scrapbook, a boat crossed the bay.', 'boat'],
    ['In the sketchbook, a boat crossed the bay.', 'boat'],
    ['In the encyclopedia, a boat crossed the bay.', 'boat'],
    ['In the almanac, a boat crossed the bay.', 'boat'],
    ['In the yearbook, a boat crossed the bay.', 'boat'],
    ['In the logbook, a boat crossed the bay.', 'boat'],
    ['In the guestbook, a boat crossed the bay.', 'boat'],
    ['In the songbook, a boat crossed the bay.', 'boat'],
    ['In the guidebook, a boat crossed the bay.', 'boat'],
    ['In the phrasebook, a boat crossed the bay.', 'boat'],
    ['In the rulebook, a boat crossed the bay.', 'boat'],
    ['In the playbook, a boat crossed the bay.', 'boat'],
    ['In the thesaurus, a boat crossed the bay.', 'boat'],
    ['In the anthology, a boat crossed the bay.', 'boat'],
    ['In the gazette, a boat crossed the bay.', 'boat'],
    ['In the bulletin, a boat crossed the bay.', 'boat'],
    ['In the gazetteer, a boat crossed the bay.', 'boat'],
    ['She googled a boat crossing the bay.', 'boat'],
    ['She pinned a boat crossing the bay.', 'boat'],
    ['She snapped a boat crossing the bay.', 'boat'],
    ['She moulded a boat crossing the bay.', 'boat'],
    ['She stencilled a boat crossing the bay.', 'boat'],
    ['She embossed a boat crossing the bay.', 'boat'],
    ['She screenprinted a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // googled boat, capsized boat still present, plain boat.
    ['In the workbook shop, a boat waited for repair.', 'boat'],
    ['She googled the boat beside her.', 'boat'],
    ['A capsized boat waited at the pier.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 25).map(l => l.eyebrow),
    ['IN THE WORKBOOK', 'IN THE SCRAPBOOK', 'IN THE SKETCHBOOK',
     'IN THE ENCYCLOPEDIA', 'IN THE ALMANAC', 'IN THE YEARBOOK',
     'IN THE LOGBOOK', 'IN THE GUESTBOOK', 'IN THE SONGBOOK',
     'IN THE GUIDEBOOK', 'IN THE PHRASEBOOK', 'IN THE RULEBOOK',
     'IN THE PLAYBOOK', 'IN THE THESAURUS', 'IN THE ANTHOLOGY',
     'IN THE GAZETTE', 'IN THE BULLETIN', 'IN THE GAZETTEER',
     'IN THE SEARCH', 'IN THE POST', 'IN THE PHOTO',
     'IN THE SCULPTURE', 'IN THE STENCIL', 'IN THE PRINT',
     'IN THE PRINT']);
  assert.deepEqual(plan.lines.slice(25).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(29).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('playlist/wishlist/bookmark/trailer/bookmarked/shortlisted marked, present controls bare', () => {
  const nouns = ['playlist','wishlist','watchlist','waitlist','shortlist','bookmark','backlog','index','glossary','appendix','bibliography','credits','trailer','teaser','demo','prototype','mockup'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She bookmarked a boat crossing the bay.', 'boat'],
    ['She shortlisted a boat crossing the bay.', 'boat'],
    ['She wishlisted a boat crossing the bay.', 'boat'],
    ['She waitlisted a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // bookmarked boat, boat present in a real queue/cart.
    ['In the playlist shop, a boat waited for repair.', 'boat'],
    ['She bookmarked the boat beside her.', 'boat'],
    ['In the queue, a boat waited at the pier.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 21).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()),
     'IN THE BOOKMARK', 'IN THE SHORTLIST', 'IN THE WISHLIST', 'IN THE WAITLIST']);
  assert.deepEqual(plan.lines.slice(21).map(l => l.eyebrow), Array(4).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(25).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('certificate/patent/treaty/scripture/patented marked, present controls bare', () => {
  const nouns = ['certificate','diploma','licence','license','permit','visa','testament','deed','patent','affidavit','summons','warrant','petition','verdict','decree','treaty','agreement','prescription','scripture','psalm','verse'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She patented a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // patented boat, plain present boat.
    ['In the patent office, a boat waited for repair.', 'boat'],
    ['She patented the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 22).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()), 'IN THE PATENT']);
  assert.deepEqual(plan.lines.slice(22).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(25).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('screenplay/schematic/crossword/banner/scripted/storyboarded marked, present controls bare', () => {
  const nouns = ['screenplay','libretto','script','score','schematic','flowchart','crossword','sudoku','chessboard','dartboard','scoreboard','leaderboard','signboard','placard','banner','hoarding'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She scripted a boat crossing the bay.', 'boat'],
    ['She storyboarded a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // scripted boat, plain present boat.
    ['In the banner shop, a boat waited for repair.', 'boat'],
    ['She scripted the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 18).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()),
     'IN THE SCRIPT', 'IN THE STORYBOARD']);
  assert.deepEqual(plan.lines.slice(18).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(21).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('symphony/sonnet/lullaby/saga/composed/rhymed marked, present controls bare', () => {
  const nouns = ['symphony','sonata','concerto','aria','duet','quartet','chant','carol','lullaby','rhyme','stanza','couplet','haiku','sonnet','epic','saga'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She composed a boat crossing the bay.', 'boat'],
    ['She rhymed a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // composed boat, plain present boat.
    ['In the symphony hall, a boat waited for repair.', 'boat'],
    ['She composed the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 18).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()),
     'IN THE SONG', 'IN THE POEM']);
  assert.deepEqual(plan.lines.slice(18).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(21).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('headline/editorial/review/article/thesis/reviewed marked, present controls bare', () => {
  const nouns = ['headline','editorial','column','review','interview','obituary','paragraph','footnote','article','essay','thesis','dissertation','monograph','treatise'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She reviewed a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // reviewed boat, plain present boat.
    ['In the headline office, a boat waited for repair.', 'boat'],
    ['She reviewed the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 15).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()), 'IN THE REVIEW']);
  assert.deepEqual(plan.lines.slice(15).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(18).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('ballet/musical/concert/performance/show/staged marked, present controls bare', () => {
  const nouns = ['ballet','musical','concert','recital','performance','show','revue','pantomime','pageant','circus','cabaret','vaudeville','oratorio','cantata','requiem','overture'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She staged a boat crossing the bay.', 'boat'],
    // Asserted controls stay bare: compound place, definite
    // staged boat, plain present boat.
    ['In the concert hall, a boat waited for repair.', 'boat'],
    ['She staged the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 17).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()), 'IN THE PERFORMANCE']);
  assert.deepEqual(plan.lines.slice(17).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(20).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('memoir/biography/parable/parody/parodied marked, present controls bare', () => {
  const nouns = ['memoir','biography','autobiography','parable','allegory','anecdote','limerick','ode','elegy','satire','parody','novella','testimonial','confession','apology','manifesto'];
  const cases: [string, string][] = [
    ...nouns.map(n => [`In the ${n}, a boat crossed the bay.`, 'boat'] as [string, string]),
    ['She parodied a boat crossing the bay.', 'boat'],
    ['In the memoir office, a boat waited for repair.', 'boat'],
    ['She parodied the boat beside her.', 'boat'],
    ['The boat waited at the pier.', 'boat'],
  ];
  const caps = cases.map(c => c[0]);
  const plan = validateModelPlan({ lines: cases.map((c, i) => ({
    i, grammar: 'subject', subject: c[1], visual: 'a ' + c[1], hero: c[1], eyebrow: '',
    cueWord: c[1], sfx: null, items: [], left: '', right: '', leftValue: '', rightValue: '' })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 17).map(l => l.eyebrow),
    [...nouns.map(n => 'IN THE ' + n.toUpperCase()), 'IN THE PARODY']);
  assert.deepEqual(plan.lines.slice(17).map(l => l.eyebrow), Array(3).fill(''));
  assert.deepEqual(plan.lines.map(l => l.grammar), Array(20).fill('subject'));
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c)), '16:9', { modelPlan: plan });
  directed.scenes.forEach((s, i) => assert.equal(s.caption, caps[i]));
});

test('owner verdict: model cannot reintroduce dissolve/blur/wipe/zoom, static honoured', () => {
  const caps = ['The ferry crossed at dawn.', 'It was faster than the road.', 'Then winter closed the bay.', 'A new chapter began inland.', 'The bell rang once.', 'Silence held the harbour.'];
  const raw = ['dissolve', 'wipe', 'blur-dissolve', 'dip-black', 'zoom', 'slide'];
  const plan = validateModelPlan({ lines: caps.map((c, i) => ({
    i, grammar: 'subject', subject: 'ferry', visual: 'a ferry', hero: 'Ferry', eyebrow: `P${i}`,
    transition: raw[i], camera: 'static', cueWord: 'ferry', sfx: null, items: [],
  })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.transition),
    ['cut', 'slide', 'cut', 'dip-black', 'cut', 'slide']);
  assert.ok(plan.lines.every(l => l.camera === 'static'));
  // Cached pre-ban plan repaired on the continuity path too.
  const cached = plan.lines.map((l, i) => ({ ...l, transition: raw[i] as typeof l.transition }));
  assert.deepEqual(repairModelContinuity(cached).map(l => l.transition),
    ['cut', 'slide', 'cut', 'dip-black', 'cut', 'slide']);
  assert.match(QWEN_SYSTEM_PROMPT, /Never dissolve, blur, wipe or zoom/);
  assert.match(QWEN_SYSTEM_PROMPT, /Camera is static by default/);
});

test('system prompt fits the real Ollama context and CPU budget', () => {
  // Sent on every chunk: prompt + 10-line chunk + output budget
  // must fit num_ctx 8192 on her 8GB Ryzen 5, and prefill must
  // stay cheap. The exhaustive marker/measure lists are enforced
  // by repair code; the prompt teaches the principle only.
  assert.ok(QWEN_SYSTEM_PROMPT.length < 6500,
    `prompt ${QWEN_SYSTEM_PROMPT.length} chars blows the chunk context budget`);
  for (const rule of [/IMAGINED/, /TO COME/, /No boat/, /never bare/,
    /at most 14 words/, /never filling the whole screen/,
    /Copy every measure whole/, /not asserted fact/])
    assert.match(QWEN_SYSTEM_PROMPT, rule);
});

test('owner verdict: model camera gentle single-axis, third moving scene rests', () => {
  // Pose caps: zoom never past the motion track's push-in cap,
  // one axis moves at a time, travel small, overscan >= 1 so the
  // frame never exposes empty background.
  for (const cam of ['push-in', 'pull-out', 'pan-left', 'pan-right', 'tilt-up', 'tilt-down'] as const) {
    for (const flip of [false, true]) {
      const p = modelCameraPose(cam, flip);
      assert.ok(p.from.zoom >= 1 && p.from.zoom <= 1.045, `${cam} from zoom`);
      assert.ok(p.to.zoom >= 1 && p.to.zoom <= 1.045, `${cam} to zoom`);
      const axes = [p.from.x !== p.to.x, p.from.y !== p.to.y, p.from.zoom !== p.to.zoom]
        .filter(Boolean).length;
      assert.equal(axes, 1, `${cam} single axis`);
      assert.ok(Math.abs(p.to.x - p.from.x) <= 4, `${cam} pan travel`);
      assert.ok(Math.abs(p.to.y - p.from.y) <= 5, `${cam} tilt travel`);
    }
  }
  assert.equal(modelCameraPose('static', false).enabled, false);
  // Rest budget: alternating axes still counts as forced motion.
  const caps = ['The ferry crossed at dawn.', 'Gulls followed the wake.', 'The harbour bell rang.', 'Then the water went still.', 'A lamp lit the pier.', 'Night held the bay.'];
  const cams = ['push-in', 'pan-right', 'tilt-down', 'pull-out', 'push-in', 'pan-left'];
  const plan = validateModelPlan({ lines: caps.map((c, i) => ({
    i, grammar: 'subject', subject: 'ferry', visual: 'a ferry', hero: 'Ferry', eyebrow: `P${i}`,
    transition: 'cut', camera: cams[i], cueWord: 'ferry', sfx: null, items: [],
  })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.camera),
    ['push-in', 'pan-right', 'static', 'pull-out', 'push-in', 'static']);
  // Same budget across a chunk seam on the continuity path.
  const cached = plan.lines.map((l, i) => ({ ...l, camera: cams[i] as typeof l.camera }));
  assert.deepEqual(repairModelContinuity(cached).map(l => l.camera),
    ['push-in', 'pan-right', 'static', 'pull-out', 'push-in', 'static']);
});

/* First-real-run readiness: a 10-line chunk decoding past its
 * budget on her CPU must split and retry smaller, not mark the
 * model dead and brain-fallback the whole video. Mock Ollama
 * hangs on wide chunks, answers narrow ones. */
test('owner machine: slow wide chunk splits instead of abandoning Qwen', async () => {
  const caps = Array.from({ length: 12 }, (_, i) => `Harbour scene ${i} the ferry crossed the quiet water.`);
  const ranges: string[] = [];
  const mock = (async (url: string, init?: any) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    const user = JSON.parse(init.body).messages[1].content as string;
    const m = user.match(/Plan ONLY lines (\d+) to (\d+)/)!;
    const from = Number(m[1]), to = Number(m[2]) + 1;
    ranges.push(`${from}-${to}`);
    if (to - from > 5) // too wide for this CPU: hangs until abort
      return new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const lines = Array.from({ length: to - from }, (_, k) => ({
      i: from + k, role: 'build', emotion: 'calm', subject: 'ferry', action: 'crosses',
      visual: 'ferry on quiet water', hero: 'The Ferry', eyebrow: `P${from + k}`,
      grammar: 'subject', transition: 'cut', camera: 'static', cueWord: 'ferry',
      sfx: null, bg: null, accent: null, left: null, right: null,
      leftValue: null, rightValue: null, value: null, items: [],
    }));
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 't', arc: 'a', bgmMood: 'm', lines }) } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const plan = await planWithQwen(caps, caps.map(() => 4),
    { fetchFn: mock, chunkTimeoutMs: 40, deadlineMs: 10_000 });
  assert.ok(plan, 'plan survives wide-chunk timeouts');
  assert.equal(plan.lines.length, 12); // every line still model-directed
  assert.ok(ranges.includes('0-10') && ranges.includes('0-5') && ranges.includes('5-10'),
    `split happened: ${ranges.join(',')}`);
});

/* Owner screenshot 2026-12-24: hero "There's" huge over the
 * corporations line. Stopword-only hero must be dropped;
 * content heroes survive. Sample-labelled, not a real run. */
test('owner verdict: stopword-only hero dropped, content hero kept', () => {
  const caps = [
    "There's a beautiful word that corporations have.",
    'It is what it is, the harbour master said.',
    'The ferry crossed the quiet water at dawn.',
    'No bridge ever reached the far shore.',
  ];
  const heroes = ["There's", 'What It Is', 'The Ferry', 'No Bridge'];
  const plan = validateModelPlan({ lines: caps.map((c, i) => ({
    i, grammar: 'subject', subject: 'corporations', visual: 'city towers',
    hero: heroes[i], eyebrow: `P${i}`, transition: 'cut', camera: 'static',
    cueWord: 'corporations', sfx: null, items: [],
  })) }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.notEqual(plan.lines[0].hero, "There's", "There's is not typography");
  assert.equal(plan.lines[0].hero, 'corporations', 'subject type takes over');
  assert.notEqual(plan.lines[1].hero, 'What It Is');
  assert.equal(plan.lines[2].hero, 'The Ferry');
  assert.equal(plan.lines[3].hero, 'No Bridge');
});

/* Owner verdict 2026-12-24: typography words random and
 * unnecessary, illogical overlay not matching the scene.
 * Hero/eyebrow unrelated to line/subject/visual drop;
 * interpretive type touching the line survives. */
test('owner verdict: random hero/eyebrow dropped, related type kept', () => {
  const caps = [
    "There's a beautiful word that corporations have for it.",
    'Interest rates rose for the third month in a row.',
    'The ferry crossed the quiet water at dawn.',
    'Time flies when you are happy.',
    'She finally let go of the letter she had kept for years.',
  ];
  const mk = (i: number, subject: string, visual: string, hero: string, eyebrow: string) => ({
    i, grammar: 'subject', subject, visual, hero, eyebrow,
    transition: 'cut', camera: 'static', cueWord: 'the', sfx: null, items: [],
  });
  const plan = validateModelPlan({ lines: [
    mk(0, 'corporations', 'city towers', 'Freedom', 'SOMEWHERE'),
    mk(1, 'festival market', 'bunting stalls', 'Celebration', 'PARTY TIME'),
    mk(2, 'ferry', 'ferry on quiet water', 'Beautiful', 'DAWN'),
    mk(3, 'clock', 'clock with wings', 'Time Flies', 'HAPPY HOURS'),
    mk(4, 'letter', 'letter drifting away', 'Letting Go', 'AT LAST'),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].hero, 'corporations');
  assert.ok(!plan.lines[0].eyebrow.includes('SOMEWHERE'));
  assert.notEqual(plan.lines[1].hero, 'Celebration');
  assert.equal(plan.lines[1].eyebrow, '');
  assert.equal(plan.lines[2].hero, 'ferry', 'adjective-only hero is not the named thing');
  assert.equal(plan.lines[3].hero, 'Time Flies');
  assert.equal(plan.lines[4].hero, 'Letting Go');
  assert.equal(plan.lines[4].eyebrow, 'AT LAST');
});

/* Owner verdict 2026-12-24, next gap: mutually-invented
 * fields. A hero/eyebrow that matches only the model's own
 * invented visual/subject/action — none of which touches
 * the spoken line — is still random type over an illogical
 * object. Invented fields cannot vouch for each other;
 * type must anchor to the script (this line or earlier,
 * so pronoun-continuity subjects keep their name). */
test('owner verdict: invented visual cannot vouch for hero/eyebrow', () => {
  const caps = [
    "There's a beautiful word that corporations have for it.",
    'Interest rates rose for the third month in a row.',
    'The Titanic struck the iceberg in the dark.',
    'It sank slowly beneath the cold water.',
    'Time flies when you are happy.',
  ];
  const mk = (i: number, subject: string, visual: string, action: string,
    hero: string, eyebrow: string) => ({
    i, grammar: 'subject', subject, visual, action, hero, eyebrow,
    transition: 'cut', camera: 'static', cueWord: 'the', sfx: null, items: [],
  });
  const plan = validateModelPlan({ lines: [
    mk(0, 'festival market', 'party balloons and celebration bunting',
      'celebrating wildly', 'Celebration', 'PARTY BALLOONS'),
    mk(1, 'rocket', 'rocket launch over the pad', 'launching upward',
      'Rocket Launch', 'LAUNCH DAY'),
    mk(2, 'Titanic', 'ship striking iceberg', 'striking the iceberg',
      'Titanic', 'THE ICEBERG'),
    mk(3, 'Titanic', 'ship sinking beneath water', 'sinking slowly',
      'Titanic', 'COLD WATER'),
    mk(4, 'clock', 'clock with wings', 'flying fast', 'Time Flies', 'HAPPY HOURS'),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.notEqual(plan.lines[0].hero, 'Celebration',
    'hero matching only the invented visual is still random');
  assert.ok(!/festival|market/i.test(plan.lines[0].hero),
    'fallback must not reintroduce the invented subject as type');
  assert.equal(plan.lines[0].eyebrow, '');
  assert.notEqual(plan.lines[1].hero, 'Rocket Launch');
  assert.ok(!/rocket/i.test(plan.lines[1].hero));
  assert.equal(plan.lines[1].eyebrow, '');
  assert.equal(plan.lines[2].hero, 'Titanic');
  assert.equal(plan.lines[3].hero, 'Titanic',
    'pronoun line keeps the subject named in an earlier line');
  assert.equal(plan.lines[4].hero, 'Time Flies',
    'interpretive type touching the line survives');
});

test('owner verdict: invented object demoted, symbol of spoken word kept', () => {
  const caps = [
    "There's a beautiful word that corporations have for it.",
    'Interest rates rose for the third month in a row.',
    'What if Everest sank beneath the sea?',
    'Time flies when you are happy.',
    'Clean energy is growing fast.',
    'The ferry crossed the harbour at dawn.',
  ];
  const mk = (i: number, subject: string, visual: string, action: string,
    hero: string) => ({
    i, grammar: 'subject', subject, visual, action, hero, eyebrow: '',
    transition: 'cut', camera: 'static', cueWord: 'the', sfx: null, items: [],
  });
  const plan = validateModelPlan({ lines: [
    mk(0, 'festival market', 'party balloons and bunting', 'celebrating wildly', 'Corporations'),
    mk(1, 'rocket', 'rocket launch over the pad', 'launching upward', 'Interest Rates'),
    mk(2, 'mountain', 'huge mountain submerged in ocean', 'sinking beneath waves', 'Everest'),
    mk(3, 'clock', 'clock with wings', 'flying fast', 'Time Flies'),
    mk(4, 'solar panel', 'solar panels under the sun', 'gathering sunlight', 'Clean Energy'),
    mk(5, 'boat', 'small boat crossing the harbour', 'crossing the water', 'Ferry'),
  ] }, caps, 'sample-labelled');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'typography',
    'festival market over corporations is an illogical object');
  assert.equal(plan.lines[0].subject, '');
  assert.equal(plan.lines[1].grammar, 'typography',
    'rocket over interest rates is an illogical object');
  assert.equal(plan.lines[2].subject, 'mountain',
    'mountain is the category of the named Everest');
  assert.equal(plan.lines[3].subject, 'clock',
    'clock is the symbol of the spoken time');
  assert.equal(plan.lines[4].subject, 'solar panel',
    'solar panel belongs to clean energy');
  assert.equal(plan.lines[5].subject, 'boat',
    'boat whose visual touches the harbour stays');
});

test('owner verdict: plan layers compose separate objects on spoken words, type only when needed', () => {
  const caps = [
    'The boat crossed the river past the lighthouse at dawn.',
    'The village had no bridge that winter.',
  ];
  const plan = validateModelPlan({ topic: 't', arc: 'a', bgmMood: 'm', lines: [
    { i: 0, role: 'hook', emotion: 'calm', subject: 'boat', action: 'crosses the river',
      visual: 'boat on a river near a lighthouse', hero: '', eyebrow: '', grammar: 'subject',
      transition: 'cut', camera: 'static', cueWord: 'boat', sfx: null, bg: '#10202E', accent: '#FFD35C',
      layers: [
        { object: 'lighthouse', cueWord: 'lighthouse', action: 'stands past the crossing' },
        { object: 'boat', cueWord: 'boat', action: 'crosses' },
        { object: 'river', cueWord: 'river', action: 'flows under the boat' },
        { object: 'rocket', cueWord: 'dawn', action: 'launches' },
        { object: 'boat', cueWord: 'crossed', action: 'duplicate' },
      ] },
    { i: 1, role: 'build', emotion: 'sad', subject: 'village', action: 'waits through winter',
      visual: 'village in winter', hero: 'No Bridge', eyebrow: '', grammar: 'subject',
      transition: 'cut', camera: 'static', cueWord: 'village', sfx: null, bg: '#14202C', accent: '#A8E4FF',
      layers: [
        { object: 'bridge', cueWord: 'bridge', action: 'spans the river' },
        { object: 'village', cueWord: 'village', action: 'waits' },
      ] },
  ] }, caps, 'sample');
  assert.ok(plan);
  // Spoken order, invented rocket and duplicate dropped.
  assert.deepEqual(plan.lines[0].layers.map(l => l.object), ['boat', 'river', 'lighthouse']);
  assert.deepEqual(plan.lines[0].layers.map(l => l.cueWord), ['boat', 'river', 'lighthouse']);
  // Objects carry the scene: empty hero stays empty, no stamped type.
  assert.equal(plan.lines[0].hero, '');
  // Negated bridge is not a present layer; village stays.
  assert.deepEqual(plan.lines[1].layers.map(l => l.object), ['village']);
  // Bridge composes planned layers as separate elements landing
  // on their cue words (relation + tertiary), not one object.
  const directed = enhanceGeneratedScenes(caps.map(c => scene(c, 5)), '16:9', { modelPlan: plan });
  const ids = directed.scenes[0].elements.map(e => e.id);
  assert.ok(ids.some(id => id.endsWith('-director-relation')), 'planned second object is its own element');
  assert.ok(ids.some(id => id.endsWith('-director-relation-2')), 'planned third object is its own element');
  const rel = directed.scenes[0].elements.find(e => e.id.endsWith('-director-relation'))!;
  const ter = directed.scenes[0].elements.find(e => e.id.endsWith('-director-relation-2'))!;
  assert.ok((ter.delay ?? 0) > (rel.delay ?? 0), 'later spoken word lands later');
});

test('owner verdict: Stop aborts the Ollama call, no split/retry, next build resumes', async () => {
  const caps = ['A clockmaker wound the tower clock at dawn.', 'The gears turned though no hands moved.'];
  let chatCalls = 0;
  const hanging = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    chatCalls++;
    // A CPU line that never finishes until aborted.
    await new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    });
    return { ok: true, json: async () => ({ message: { content: '{}' } }) };
  }) as unknown as typeof fetch;
  __resetProbeCache();
  const ctl = new AbortController();
  const stopped = planWithQwen(caps, [4, 4], { fetchFn: hanging, signal: ctl.signal, ignoreCache: true });
  await new Promise(r => setTimeout(r, 30));
  ctl.abort();
  assert.equal(await stopped, null);
  // User abort is not a timeout: no split halves, no retry
  // burning her CPU after she said stop.
  assert.equal(chatCalls, 1);
  // Building again right after Stop must plan for real, not
  // join the aborted in-flight plan or a poisoned probe cache.
  const healthy = (async (url: string) => {
    if (String(url).endsWith('/api/tags'))
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b', size: 2_500_000_000 }] }) };
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ topic: 'clock', arc: 'a', bgmMood: 'calm', lines: [
      { i: 0, subject: 'tower clock', visual: 'tower clock at dawn', hero: 'Tower Clock', grammar: 'subject' },
      { i: 1, subject: 'gears', visual: 'turning gears', hero: 'Gears', grammar: 'subject' },
    ] }) } }) };
  }) as unknown as typeof fetch;
  const resumed = await planWithQwen(caps, [4, 4], { fetchFn: healthy, ignoreCache: true });
  assert.ok(resumed); assert.equal(resumed.lines.length, 2);
  // Illustration Stop: in-flight draw aborted, no further draws.
  const plan = validateModelPlan({ lines: [
    { i: 0, subject: 'dog', visual: 'a dog by the gate', grammar: 'subject' },
    { i: 1, subject: 'cat', visual: 'a cat on the roof', grammar: 'subject' },
  ] }, ['A dog waited by the gate.', 'A cat slept on the roof.'], 'sample');
  assert.ok(plan);
  let draws = 0;
  const ctl2 = new AbortController();
  const artPromise = illustrateMissingSubjects(plan, {
    known: () => false, signal: ctl2.signal,
    draw: async () => { draws++; await new Promise(() => {}); return null; },
  });
  await new Promise(r => setTimeout(r, 20));
  ctl2.abort();
  assert.deepEqual(await artPromise, {});
  assert.equal(draws, 1);
});

test('owner verdict: composed layers keep symbol objects, drop redundant type, present things stay', () => {
  const caps = [
    'The boat crossed the river past the lighthouse at dawn.',
    'Clean energy from the sun and wind reached the village.',
    'Not only the boat but the train arrived late.',
    'There was no bridge over the river that winter.',
    'The pots kept water cool without a single drop of electricity.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', ...o,
  });
  const plan = validateModelPlan({ lines: [
    mk(0, { subject: 'boat', visual: 'boat on river near lighthouse', action: 'crosses river',
      hero: 'Boat', cueWord: 'boat', layers: [
        { object: 'boat', cueWord: 'boat', action: 'crosses' },
        { object: 'river', cueWord: 'river', action: 'flows' },
        { object: 'lighthouse', cueWord: 'lighthouse', action: 'stands' }] }),
    mk(1, { subject: 'solar panel', visual: 'solar panels and wind turbine over village',
      action: 'reaches village', hero: 'Clean Energy', cueWord: 'energy', layers: [
        { object: 'solar panel', cueWord: 'sun', action: 'gathers sunlight' },
        { object: 'wind turbine', cueWord: 'wind', action: 'turns' },
        { object: 'village', cueWord: 'village', action: 'receives power' }] }),
    mk(2, { subject: 'boat', visual: 'boat and train arriving', action: 'arrives late',
      hero: 'Late', cueWord: 'boat', layers: [
        { object: 'boat', cueWord: 'boat', action: 'arrives' },
        { object: 'train', cueWord: 'train', action: 'arrives' }] }),
    mk(3, { subject: 'river', visual: 'river in winter', action: 'flows',
      hero: 'No Bridge', cueWord: 'river', layers: [
        { object: 'bridge', cueWord: 'bridge', action: 'spans' },
        { object: 'river', cueWord: 'river', action: 'flows' }] }),
    mk(4, { subject: 'pots', visual: 'clay pots in shade', action: 'keep water cool',
      hero: 'Cool Water', cueWord: 'pots', layers: [
        { object: 'pots', cueWord: 'pots', action: 'stand' },
        { object: 'electricity', cueWord: 'electricity', action: 'powers' }] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  // Hero naming a composed layer is unnecessary type.
  assert.equal(plan.lines[0].hero, '');
  assert.deepEqual(plan.lines[0].layers.map(l => l.object), ['boat', 'river', 'lighthouse']);
  // Symbol layer composes; concept hero the layers cannot say stays.
  assert.deepEqual(plan.lines[1].layers.map(l => l.object),
    ['solar panel', 'wind turbine', 'village']);
  assert.equal(plan.lines[1].hero, 'Clean Energy');
  // "Not only the boat" asserts the boat.
  assert.deepEqual(plan.lines[2].layers.map(l => l.object), ['boat', 'train']);
  // Absent bridge drops; the present river scene and its
  // absence title stay.
  assert.equal(plan.lines[3].grammar, 'subject');
  assert.deepEqual(plan.lines[3].layers.map(l => l.object), ['river']);
  assert.equal(plan.lines[3].hero, 'No Bridge');
  // "Without a single drop of electricity" draws no electricity.
  assert.deepEqual(plan.lines[4].layers.map(l => l.object), ['pots']);
});

test('owner verdict: phrase cueWords and absent-then-present things keep their layers', () => {
  const caps = [
    'The boat crossed the river past the lighthouse at dawn.',
    'No bridge stood there then, but the bridge opened in spring beside the village.',
    'The village had no bridge that winter.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', hero: '', ...o,
  });
  const plan = validateModelPlan({ lines: [
    // The model writes cues as phrases; matching the whole
    // phrase against single caption words dropped boat and
    // lighthouse and collapsed the scene to one object.
    mk(0, { subject: 'boat', visual: 'boat river lighthouse', action: 'crosses river',
      cueWord: 'boat', layers: [
        { object: 'boat', cueWord: 'the boat', action: 'crosses' },
        { object: 'river', cueWord: 'river', action: 'flows' },
        { object: 'lighthouse', cueWord: 'past the lighthouse', action: 'stands' }] }),
    // Absent first, present later: the arrival is the line.
    mk(1, { subject: 'bridge', visual: 'bridge village spring', action: 'opened in spring',
      cueWord: 'bridge', layers: [
        { object: 'bridge', cueWord: 'bridge', action: 'opens' },
        { object: 'village', cueWord: 'village', action: 'waits' }] }),
    // Absent throughout stays absent.
    mk(2, { subject: 'village', visual: 'village winter', action: 'waits through winter',
      cueWord: 'village', layers: [
        { object: 'village', cueWord: 'village', action: 'waits' },
        { object: 'bridge', cueWord: 'bridge', action: 'spans' }] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  assert.deepEqual(plan.lines[0].layers.map(l => l.object),
    ['boat', 'river', 'lighthouse']);
  assert.deepEqual(plan.lines[0].layers.map(l => l.cueWord),
    ['boat', 'river', 'lighthouse']);
  assert.equal(plan.lines[1].grammar, 'subject',
    'bridge that opened is present, not typography');
  assert.deepEqual(plan.lines[1].layers.map(l => l.object),
    ['bridge', 'village']);
  assert.deepEqual(plan.lines[2].layers.map(l => l.object), ['village'],
    'bridge absent all line is still not drawn');
});

test('owner verdict: awaited and metaphor things are not present layers, future event stays', () => {
  const caps = [
    'The village waited for the train that would come tomorrow.',
    'A river of money flowed through the market every morning.',
    'Her anger was a storm over the village fields.',
    'Money flowed like a river through the market.',
    'Tomorrow the ferry will cross the river to the village.',
    'The train the village waited for finally arrived at the station.',
    'The river of water reached the village fields.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', hero: '', ...o,
  });
  const L = (object: string) => ({ object, cueWord: object, action: 'stands' });
  const plan = validateModelPlan({ lines: [
    mk(0, { subject: 'village', visual: 'village waiting', action: 'waits',
      cueWord: 'village', layers: [L('village'), L('train')] }),
    mk(1, { subject: 'market', visual: 'market morning', action: 'flows',
      cueWord: 'market', layers: [L('river'), L('money'), L('market')] }),
    mk(2, { subject: 'village', visual: 'village fields', action: 'stands',
      cueWord: 'village', layers: [L('storm'), L('village'), L('fields')] }),
    mk(3, { subject: 'market', visual: 'market money', action: 'flowed',
      cueWord: 'market', layers: [L('money'), L('river'), L('market')] }),
    mk(4, { subject: 'ferry', visual: 'ferry river village', action: 'will cross',
      cueWord: 'ferry', layers: [L('ferry'), L('river'), L('village')] }),
    mk(5, { subject: 'train', visual: 'train station', action: 'arrived',
      cueWord: 'train', layers: [L('train'), L('village'), L('station')] }),
    mk(6, { subject: 'river', visual: 'river village fields', action: 'reached fields',
      cueWord: 'river', layers: [L('river'), L('village'), L('fields')] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  // The awaited train has not arrived in this scene.
  assert.deepEqual(plan.lines[0].layers.map(l => l.object), ['village']);
  // Metaphor-literal river/storm are the idea, not water/weather.
  assert.deepEqual(plan.lines[1].layers.map(l => l.object), ['money', 'market']);
  assert.deepEqual(plan.lines[2].layers.map(l => l.object), ['village', 'fields']);
  assert.deepEqual(plan.lines[3].layers.map(l => l.object), ['money', 'market']);
  // A whole future-event line keeps its layers; the reality
  // eyebrow, not layer removal, carries its marker.
  assert.deepEqual(plan.lines[4].layers.map(l => l.object),
    ['ferry', 'river', 'village']);
  // Awaited then arrived in the same line is present.
  assert.deepEqual(plan.lines[5].layers.map(l => l.object),
    ['train', 'village', 'station']);
  // Concrete "of" phrase is literal and stays.
  assert.deepEqual(plan.lines[6].layers.map(l => l.object),
    ['river', 'village', 'fields']);
});

test('owner verdict: gone and conditional things are not present layers, dream and future stay', () => {
  const caps = [
    'If the bridge were built, the village would reach the market.',
    'The old mill burned down years ago, and only the river remains.',
    'The bridge that once stood here is gone, the river flows alone.',
    'He wished for a house beside the river fields.',
    'She dreamed of a boat sailing past the lighthouse.',
    'If the rain comes tomorrow, the farmers will plant the fields.',
    'The bridge burned down last night while the village watched.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', hero: '', ...o,
  });
  const L = (object: string) => ({ object, cueWord: object, action: 'stands' });
  const plan = validateModelPlan({ lines: [
    mk(0, { subject: 'village', visual: 'village market', action: 'would reach',
      cueWord: 'village', layers: [L('bridge'), L('village'), L('market')] }),
    mk(1, { subject: 'river', visual: 'river remains', action: 'remains',
      cueWord: 'river', layers: [L('mill'), L('river')] }),
    mk(2, { subject: 'river', visual: 'river flows', action: 'flows alone',
      cueWord: 'river', layers: [L('bridge'), L('river')] }),
    mk(3, { subject: 'river', visual: 'river fields', action: 'wished',
      cueWord: 'river', layers: [L('house'), L('river'), L('fields')] }),
    mk(4, { subject: 'boat', visual: 'boat lighthouse', action: 'sailing',
      cueWord: 'boat', layers: [L('boat'), L('lighthouse')] }),
    mk(5, { subject: 'farmers', visual: 'farmers fields', action: 'will plant',
      cueWord: 'farmers', layers: [L('rain'), L('farmers'), L('fields')] }),
    mk(6, { subject: 'bridge', visual: 'bridge village', action: 'burned down',
      cueWord: 'bridge', layers: [L('bridge'), L('village')] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  // Conditional creation is not standing in the present scene.
  assert.deepEqual(plan.lines[0].layers.map(l => l.object),
    ['village', 'market']);
  // Gone things do not stand beside what remains.
  assert.deepEqual(plan.lines[1].layers.map(l => l.object), ['river']);
  assert.deepEqual(plan.lines[2].layers.map(l => l.object), ['river']);
  // Wished-for house is absent; the place beside it is present.
  assert.deepEqual(plan.lines[3].layers.map(l => l.object),
    ['river', 'fields']);
  // A dream scene is pictured as a dream, layers stay.
  assert.deepEqual(plan.lines[4].layers.map(l => l.object),
    ['boat', 'lighthouse']);
  // Conditional future event keeps its layers.
  assert.deepEqual(plan.lines[5].layers.map(l => l.object),
    ['rain', 'farmers', 'fields']);
  // The destruction event itself is that scene.
  assert.deepEqual(plan.lines[6].layers.map(l => l.object),
    ['bridge', 'village']);
});

test('owner verdict: irregular plural layers compose, spoken figure keeps its hero', () => {
  const caps = [
    'The leaves fell over the village path at dawn.',
    'The women carried water past the market.',
    'The geese crossed the river beside the fields.',
    'Forty taka bought rice at the market.',
    '40 taka bought rice at the market.',
    'Ninety taka bought rice at the market.',
    'No leaves remained on the village path.',
    'Forty-five taka bought rice at the market.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', hero: '', ...o,
  });
  const L = (object: string, cueWord = object) =>
    ({ object, cueWord, action: 'stands' });
  const plan = validateModelPlan({ lines: [
    mk(0, { subject: 'leaves', visual: 'leaves village path', action: 'fell',
      cueWord: 'leaves', layers: [L('leaf', 'leaves'), L('leaves'), L('village'), L('path')] }),
    mk(1, { subject: 'women', visual: 'women water market', action: 'carried water',
      cueWord: 'women', layers: [L('woman', 'women'), L('water'), L('market')] }),
    mk(2, { subject: 'geese', visual: 'geese river fields', action: 'crossed river',
      cueWord: 'geese', layers: [L('goose', 'geese'), L('river'), L('fields')] }),
    mk(3, { subject: 'rice', visual: 'rice market', action: 'bought rice',
      cueWord: 'rice', hero: '40 Taka', layers: [L('rice'), L('market')] }),
    mk(4, { subject: 'rice', visual: 'rice market', action: 'bought rice',
      cueWord: 'rice', hero: 'Forty Taka', layers: [L('rice'), L('market')] }),
    mk(5, { subject: 'rice', visual: 'rice market', action: 'bought rice',
      cueWord: 'rice', hero: '40 Taka', layers: [L('rice'), L('market')] }),
    mk(6, { subject: 'village', visual: 'village path', action: 'remained',
      cueWord: 'village', hero: 'No Leaves',
      layers: [L('leaf', 'leaves'), L('village'), L('path')] }),
    mk(7, { subject: 'rice', visual: 'rice market', action: 'bought rice',
      cueWord: 'rice', hero: '45 Taka', layers: [L('rice'), L('market')] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  // Leaf/leaves, woman/women, goose/geese are one named thing;
  // the layer lands on the spoken irregular word, once.
  assert.deepEqual(plan.lines[0].layers.map(l => l.object),
    ['leaf', 'village', 'path']);
  assert.deepEqual(plan.lines[0].layers.map(l => l.cueWord),
    ['leaves', 'village', 'path']);
  assert.deepEqual(plan.lines[1].layers.map(l => l.object),
    ['woman', 'water', 'market']);
  assert.deepEqual(plan.lines[2].layers.map(l => l.object),
    ['goose', 'river', 'fields']);
  // The same figure in digits or words is spoken, not invented;
  // a different figure still drops.
  assert.equal(plan.lines[3].hero, '40 Taka');
  assert.equal(plan.lines[4].hero, 'Forty Taka');
  assert.equal(plan.lines[5].hero, '');
  // Negated irregular plural stays absent.
  assert.deepEqual(plan.lines[6].layers.map(l => l.object),
    ['village', 'path']);
  assert.equal(plan.lines[7].hero, '45 Taka');
});

test('owner verdict: absent subject hands scene to present layer, not drawn as main object', () => {
  const caps = [
    'If the bridge were built, the village would reach the market.',
    'The bridge that once stood here is gone, the river flows alone.',
    'The village waited for the train that would come tomorrow.',
    'A river of money flowed through the market every morning.',
    'No bridge stood there then, but the bridge opened in spring.',
    'Tomorrow the ferry will cross the river to the village.',
    'She dreamed of a boat sailing past the lighthouse.',
  ];
  const mk = (i: number, o: Record<string, unknown>) => ({
    i, grammar: 'subject', transition: 'cut', camera: 'static',
    sfx: null, items: [], eyebrow: '', hero: '', ...o,
  });
  const L = (object: string) => ({ object, cueWord: object, action: 'stands' });
  const plan = validateModelPlan({ lines: [
    mk(0, { subject: 'bridge', visual: 'bridge village market', action: 'would reach',
      cueWord: 'bridge', layers: [L('bridge'), L('village'), L('market')] }),
    mk(1, { subject: 'bridge', visual: 'bridge river', action: 'is gone',
      cueWord: 'bridge', layers: [L('bridge'), L('river')] }),
    mk(2, { subject: 'train', visual: 'train village', action: 'would come',
      cueWord: 'train', layers: [L('village'), L('train')] }),
    mk(3, { subject: 'river', visual: 'river money market', action: 'flowed',
      cueWord: 'river', layers: [L('river'), L('money'), L('market')] }),
    mk(4, { subject: 'bridge', visual: 'bridge village', action: 'opened',
      cueWord: 'bridge', layers: [L('bridge'), L('village')] }),
    mk(5, { subject: 'ferry', visual: 'ferry river village', action: 'will cross',
      cueWord: 'ferry', layers: [L('ferry'), L('river'), L('village')] }),
    mk(6, { subject: 'boat', visual: 'boat lighthouse', action: 'sailing',
      cueWord: 'boat', layers: [L('boat'), L('lighthouse')] }),
  ] }, caps, 'sample');
  assert.ok(plan);
  // The absent thing is not the main object either.
  assert.equal(plan.lines[0].subject, 'village');
  assert.equal(plan.lines[1].subject, 'river');
  assert.notEqual(plan.lines[1].hero, 'bridge');
  assert.equal(plan.lines[2].subject, 'village');
  assert.equal(plan.lines[3].subject, 'money');
  // Present, future-event and dream subjects stay.
  assert.equal(plan.lines[4].subject, 'bridge');
  assert.equal(plan.lines[5].subject, 'ferry');
  assert.equal(plan.lines[6].subject, 'boat');
});

test('owner verdict: lazy repeated subject does not repeat one illustration every scene', () => {
  // Live 9638a16: one object repeating every scene. A lazy
  // small model returns the same subject line after line;
  // prefix grounding kept it because it was named earlier.
  const caps = [
    'The boat crossed the river at dawn.',
    'It sank slowly beneath the cold water.',
    'The boat rose again beside the lighthouse.',
    'Children carried baskets through the market.',
    'The train climbed toward the mountain station.',
    'Farmers planted seedlings in the wet field.',
  ];
  const lazy = { lines: caps.map((_, i) => ({
    i, subject: 'boat', action: 'boat crosses', visual: 'boat on river',
    hero: '', eyebrow: '', grammar: 'subject', transition: 'cut',
    camera: 'static', cueWord: 'boat', sfx: null, bg: null,
    accent: null, layers: [],
  })) };
  const plan = validateModelPlan(lazy, caps, 'sample');
  assert.ok(plan);
  // Mentioned and pronoun-continuity lines keep the boat.
  assert.equal(plan.lines[0].subject, 'boat');
  assert.equal(plan.lines[1].subject, 'boat');
  assert.equal(plan.lines[2].subject, 'boat');
  // Lines naming new things get their own named thing, and
  // the stuck subject does not return after one repair.
  assert.equal(plan.lines[3].subject, 'children');
  assert.equal(plan.lines[4].subject, 'train');
  assert.equal(plan.lines[5].subject, 'farmers');
  // Chunk seam: first line of a chunk repeating the previous
  // chunk's subject over an unmentioning caption is repaired
  // in the merged continuity pass too.
  const seamCaps = [caps[0], 'A lighthouse guided the ferry past the rocks.'];
  const seam = repairModelContinuity([
    { ...plan.lines[0], i: 0 },
    { ...plan.lines[0], i: 1 },
  ], seamCaps);
  assert.equal(seam[1].subject, 'lighthouse');
});

test('owner verdict: lazy empty layers seed composition from named things', () => {
  // Live 9638a16: one illustration, no composition. The small
  // model returned layers: [] on joined lines; the plan must
  // still compose the things the caption names.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'No bridge crossed the river, but the ferry reached the village.',
    'Hope carried the village through the long winter.',
    'The candle burned alone.',
  ];
  const subs = ['boat', 'ferry', 'hope', 'candle'];
  const plan = validateModelPlan({ lines: caps.map((_, i) => ({
    i, subject: subs[i], action: 'moves', visual: subs[i], hero: '',
    eyebrow: '', grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: subs[i], sfx: null, bg: null, accent: null, layers: [],
  })) }, caps, 'sample');
  assert.ok(plan);
  assert.deepEqual(plan.lines[0].layers.map(l => l.object),
    ['boat', 'river', 'lighthouse']);
  assert.deepEqual(plan.lines[0].layers.map(l => l.cueWord),
    ['boat', 'river', 'lighthouse']);
  // Negated bridge is not seeded; present things compose.
  assert.deepEqual(plan.lines[1].layers.map(l => l.object),
    ['river', 'ferry', 'village']);
  // Abstract line and lone-object line stay unseeded.
  assert.deepEqual(plan.lines[2].layers, []);
  assert.deepEqual(plan.lines[3].layers, []);
});

test('owner verdict: lazy near-twin backgrounds and stale typography do not repeat', () => {
  // Live 9638a16: faded background repeating, one thing in
  // every scene. Two lazy-model forms the stale-subject
  // repair did not cover: backgrounds nudged one hex digit
  // per line (exact-equality never fired), and grammar
  // 'typography' with the same hero over every later line
  // (non-subject grammar zeroes layers, so the named things
  // never composed).
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Farmers carried rice to the market in the morning.',
    'Children opened their books beside the school garden.',
    'The train reached the station after the rain.',
  ];
  const plan = validateModelPlan({ lines: caps.map((_, i) => ({
    i, subject: '', action: '', visual: '', hero: 'The Boat',
    eyebrow: 'THE BOAT', grammar: 'typography', transition: 'cut',
    camera: 'static', cueWord: 'the', sfx: null,
    bg: ['#1A2A3A', '#1B2B3B', '#19293A', '#5A2A3A'][i],
    accent: null, layers: [],
  })) }, caps, 'sample');
  assert.ok(plan);
  // The line that speaks the boat keeps its type; later
  // lines compose the things they name instead.
  assert.equal(plan.lines[0].grammar, 'typography');
  assert.deepEqual(plan.lines[1].layers.map(l => l.object),
    ['farmers', 'rice', 'market']);
  assert.deepEqual(plan.lines[2].layers.map(l => l.object),
    ['children', 'books', 'school', 'garden']);
  assert.deepEqual(plan.lines[3].layers.map(l => l.object),
    ['train', 'station', 'rain']);
  assert.ok(plan.lines.slice(1).every(l => l.hero !== 'The Boat'));
  // Near-twin backgrounds drop after the first kept one
  // (a dropped twin does not re-arm the next); a genuinely
  // different world stays.
  assert.equal(plan.lines[0].bg, '#1A2A3A');
  assert.equal(plan.lines[1].bg, null);
  assert.equal(plan.lines[2].bg, null);
  assert.equal(plan.lines[3].bg, '#5A2A3A');
});

test('owner verdict: stale visual, hero, grammar and alternating subject do not repeat one illustration', () => {
  // Live 9638a16: one illustration repeating every scene.
  // Repairing the subject was not enough: the model's visual
  // ("boat on river" — what beyond-library illustration draws
  // and caches), hero ("The Boat"), grammar content
  // (comparison/list/map over boat+river) and an alternating
  // or synonym-swapped subject all kept the same picture over
  // lines naming other things.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Farmers carried rice to the market in the morning.',
    'Children opened their books beside the school garden.',
    'The train reached the station after the rain.',
    'Women filled pots at the village well.',
    'The ferry returned to the harbour at dusk.',
  ];
  const base = caps.map((_, i) => ({
    i, subject: 'boat', action: 'boat crosses', visual: 'boat on river',
    hero: 'The Boat', eyebrow: '', grammar: 'subject', transition: 'cut',
    camera: 'static', cueWord: 'boat', sfx: null, bg: null,
    accent: null, layers: [] as never[],
  }));
  const plan = validateModelPlan({ lines: base.map((l, i) => ({
    ...l,
    grammar: ['subject', 'comparison', 'subject', 'list', 'map', 'typography'][i],
    subject: ['boat', 'boat', 'ship', 'boat', 'boat', 'boat'][i],
    left: 'boat', right: 'river', items: ['boat', 'river'],
  })) }, caps, 'sample');
  assert.ok(plan);
  // Every line composes the things it names; no stale visual
  // or hero survives past the line that speaks the boat.
  assert.deepEqual(plan.lines.map(l => l.layers.map(x => x.object).join('+')), [
    'boat+river+lighthouse', 'farmers+rice+market',
    'children+books+school+garden', 'train+station+rain',
    'women+pots+village+well', 'ferry+harbour',
  ]);
  assert.ok(plan.lines.slice(1).every(l => l.visual !== 'boat on river'));
  assert.ok(plan.lines.slice(1).every(l => l.hero !== 'The Boat'));
  assert.ok(plan.lines.slice(1).every(l => l.grammar === 'subject'));
  // A spoken comparison keeps its grammar and sides.
  const cmpCaps = ['The ferry was slower than the train to the station.'];
  const cmp = validateModelPlan({ lines: [{
    i: 0, subject: 'ferry', action: '', visual: 'ferry and train',
    hero: '', eyebrow: '', grammar: 'comparison', transition: 'cut',
    camera: 'static', cueWord: 'ferry', sfx: null, bg: null,
    accent: null, layers: [], left: 'ferry', right: 'train',
  }] }, cmpCaps, 'sample');
  assert.ok(cmp);
  assert.equal(cmp.lines[0].grammar, 'comparison');
});

test('owner verdict: frozen layer cue and faded accent do not dump or repeat', () => {
  // Live 9638a16: same thing repeating, faded whiteish.
  // A lazy model can name the right layers yet cue every
  // one on "the" (or one shared verb), so the whole
  // composition dumped at the scene's first word instead
  // of building word by word; and a washed near-white
  // accent on every line survived whenever bg was null,
  // overriding the brain's emotion accent in the bridge.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Farmers carried rice to the market in the morning.',
  ];
  const plan = validateModelPlan({ lines: [
    { i: 0, subject: 'boat', action: '', visual: 'boat', hero: '',
      eyebrow: '', grammar: 'subject', transition: 'cut',
      camera: 'static', cueWord: 'boat', sfx: null, bg: null,
      accent: '#F2F0E6',
      layers: ['boat', 'river', 'lighthouse'].map(object =>
        ({ object, cueWord: 'the', action: 'floats gently' })) },
    { i: 1, subject: 'farmers', action: '', visual: 'farmers', hero: '',
      eyebrow: '', grammar: 'subject', transition: 'cut',
      camera: 'static', cueWord: 'farmers', sfx: null, bg: null,
      accent: '#C6B2FF',
      layers: ['farmers', 'rice', 'market'].map(object =>
        ({ object, cueWord: 'carried', action: 'floats gently' })) },
  ] }, caps, 'sample');
  assert.ok(plan);
  // Each layer lands on its own spoken mention, in order.
  assert.deepEqual(plan.lines[0].layers.map(l => `${l.object}@${l.cueWord}`),
    ['boat@boat', 'river@river', 'lighthouse@lighthouse']);
  assert.deepEqual(plan.lines[1].layers.map(l => `${l.object}@${l.cueWord}`),
    ['farmers@farmers', 'rice@rice', 'market@market']);
  // Washed accent drops; a saturated pastel is a real
  // colour choice and stays.
  assert.equal(plan.lines[0].accent, null);
  assert.equal(plan.lines[1].accent, '#C6B2FF');
});

test('owner verdict: frozen saturated accent does not repeat every scene', () => {
  // Live 9638a16: same thing repeating. Backgrounds and
  // washed accents were repaired, but a lazy model repeating
  // one saturated accent (or a one-digit nudge of it) on
  // every line survived, and the bridge lets it override
  // the designed emotion accent — same type/graphic colour
  // in every scene.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Farmers carried rice to the market in the morning.',
    'Children opened their books beside the school garden.',
    'The train reached the station after the rain.',
  ];
  const subj = ['boat', 'farmers', 'children', 'train'];
  const accents = ['#FFB35C', '#FFB35C', '#FEB45D', '#5CD6FF'];
  const plan = validateModelPlan({ lines: caps.map((_, i) => ({
    i, subject: subj[i], action: '', visual: subj[i], hero: '',
    eyebrow: '', grammar: 'subject', transition: 'cut',
    camera: 'static', cueWord: subj[i], sfx: null, bg: null,
    accent: accents[i], layers: [],
  })) }, caps, 'sample');
  assert.ok(plan);
  // First accent is a real choice; its exact repeat and
  // near-twin drop so the emotion accent varies the scene;
  // a genuinely different accent stays.
  assert.deepEqual(plan.lines.map(l => l.accent),
    ['#FFB35C', null, null, '#5CD6FF']);
  // Across a chunk seam the same frozen accent drops too.
  const seam = repairModelContinuity([
    { ...plan.lines[0], i: 9 },
    { ...plan.lines[3], i: 10, accent: '#FFB45C' },
  ], caps);
  assert.equal(seam[1].accent, null);
});

test('owner verdict: frozen emotion does not calm every scene', () => {
  // BGM does not match the scene: a lazy model repeating
  // calm on every line was never checked against the
  // caption, and model emotion drives BGM sections, motion
  // pace and accent — one calm/slow bed under disaster,
  // loss and celebration alike.
  const caps = [
    'The bridge gave way and three workers were swept into the river.',
    'Her son never returned from the sea that winter.',
    'Children cheered when clean water finally reached the village.',
    'Run, the flood is coming, hurry to the high ground now!',
    'The quiet river flowed past the sleeping village.',
    'Nobody knew what waited inside the dark cave.',
  ];
  const subj = ['bridge', 'son', 'children', 'flood', 'river', 'cave'];
  const mk = (emotions: string[], captions: string[], subjects: string[]) =>
    validateModelPlan({ lines: captions.map((_, i) => ({
      i, subject: subjects[i], action: '', visual: subjects[i], hero: '',
      eyebrow: '', grammar: 'subject', transition: 'cut',
      camera: 'static', cueWord: subjects[i], sfx: null, bg: null,
      accent: null, emotion: emotions[i], layers: [],
    })) }, captions, 'sample');
  const frozen = mk(caps.map(() => 'calm'), caps, subj);
  assert.ok(frozen);
  assert.deepEqual(frozen.lines.map(l => l.emotion),
    ['fear', 'sad', 'joy', 'urgent', 'calm', 'wonder']);
  // A genuinely calm script stays calm — no contrary
  // evidence, no invented emotion.
  const calmCaps = [
    'The quiet river flowed past the village.',
    'A gentle breeze moved through the paddy.',
    'The sleeping village rested under the moon.',
    'Still water reflected the morning sky.',
  ];
  const calm = mk(calmCaps.map(() => 'calm'), calmCaps,
    ['river', 'breeze', 'village', 'water']);
  assert.ok(calm);
  assert.deepEqual(calm.lines.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm']);
  // A model that varies its emotion is the director: its
  // read is not overridden by a keyword, even on a line
  // whose words point the other way.
  const varied = mk(['fear', 'sad', 'calm'], caps.slice(0, 3), subj.slice(0, 3));
  assert.ok(varied);
  assert.deepEqual(varied.lines.map(l => l.emotion), ['fear', 'sad', 'calm']);
});

test('owner verdict: absent sound source does not sound, idiom negation asserts', () => {
  // SFX must match the scene: "bell toll" / "rain patter"
  // over "no bell rang" / "no rain fell" kept sounding
  // because only the phrase's last word (toll/patter, never
  // spoken) was judged for negation. And "no doubt the bell
  // rang" demoted and muted the asserted bell.
  const one = (cap: string, subject: string, sfx: string) => {
    const p = validateModelPlan({ lines: [{ i: 0, subject,
      visual: subject, action: '', hero: '', eyebrow: '',
      grammar: 'subject', transition: 'cut', camera: 'static',
      cueWord: subject, sfx, bg: null, accent: null,
      emotion: 'calm', layers: [] }] }, [cap], 'sample');
    assert.ok(p);
    return p.lines[0];
  };
  // Absent source: silent, whatever the sound is called.
  assert.equal(one('No bell rang that night in the village.',
    'village', 'bell toll').sfx, null);
  assert.equal(one('No rain fell on the dry fields that month.',
    'fields', 'rain patter').sfx, null);
  assert.equal(one('Not a bell rang in the empty tower.',
    'tower', 'bell toll').sfx, null);
  assert.equal(one('The village heard no bell that night.',
    'village', 'bell toll').sfx, null);
  assert.equal(one('There was no sound of rain on the roof.',
    'roof', 'rain patter').sfx, null);
  // Absent first, present later: the arrival sounds.
  assert.equal(one(
    'No bell rang that morning, but by evening the bell rang twice.',
    'bell', 'bell toll').sfx, 'bell toll');
  // Another asserted sound in the same line still sounds.
  assert.equal(one('No bell rang, but the dog barked at the gate.',
    'dog', 'dog bark').sfx, 'dog bark');
  // Idiom negation asserts: subject drawn, sound kept.
  const doubt = one('No doubt the bell rang at dawn over the harbour.',
    'bell', 'bell toll');
  assert.equal(doubt.subject, 'bell');
  assert.equal(doubt.grammar, 'subject');
  assert.equal(doubt.sfx, 'bell toll');
  assert.equal(one(
    'No sooner had the bell rung than the children ran out.',
    'bell', 'bell toll').sfx, 'bell toll');
  // Plain asserted control unchanged.
  assert.equal(one('The bell rang at dawn over the harbour.',
    'bell', 'bell toll').sfx, 'bell toll');
});

test('owner verdict: frozen typography over joined lines composes objects, needed type stays', () => {
  // One object + typography is not a video: a lazy model
  // sticking on grammar 'typography' with a grounded hero
  // (Boat / Children / Train / Women) escaped the stale
  // repair, which only caught a repeated unspoken hero —
  // and typography grammar zeroes the layers, so joined
  // lines rendered as one word of type each.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Children carried baskets through the market to school.',
    'The train reached the station in heavy rain.',
    'Women filled pots at the village well.',
  ];
  const hero = ['Boat', 'Children', 'Train', 'Women'];
  const mk = (captions: string[], heroes: string[]) =>
    validateModelPlan({ lines: captions.map((_, i) => ({
      i, subject: heroes[i].toLowerCase(), visual: heroes[i].toLowerCase(),
      action: '', hero: heroes[i], eyebrow: '', grammar: 'typography',
      transition: 'cut', camera: 'static',
      cueWord: heroes[i].toLowerCase(), sfx: null, bg: null,
      accent: null, emotion: 'calm', layers: [],
    })) }, captions, 'sample');
  const frozen = mk(caps, hero);
  assert.ok(frozen);
  // First scene of the run keeps its type (hook); the
  // frozen rest compose their named objects instead.
  assert.deepEqual(frozen.lines.map(l => l.grammar),
    ['typography', 'subject', 'subject', 'subject']);
  assert.deepEqual(frozen.lines.map(l => l.hero), ['Boat', '', '', '']);
  assert.deepEqual(frozen.lines[1].layers.map(x => x.object),
    ['children', 'baskets', 'market', 'school']);
  assert.deepEqual(frozen.lines[3].layers.map(x => x.cueWord),
    ['women', 'pots', 'village', 'well']);
  // A lone typography line is a choice, not a freeze.
  const lone = mk([caps[0]], ['Boat']);
  assert.ok(lone);
  assert.equal(lone.lines[0].grammar, 'typography');
  assert.equal(lone.lines[0].hero, 'Boat');
  // Concept, question and figure type in a run is type the
  // objects cannot say; it keeps its scenes.
  const needed = validateModelPlan({ lines: [
    { i: 0, subject: 'factory', visual: 'factory', action: '',
      hero: 'Greenwashing', eyebrow: '', grammar: 'typography',
      transition: 'cut', camera: 'static', cueWord: 'factory',
      sfx: null, bg: null, accent: null, emotion: 'calm', layers: [] },
    { i: 1, subject: 'river', visual: 'river', action: '',
      hero: 'Clean?', eyebrow: '', grammar: 'typography',
      transition: 'cut', camera: 'static', cueWord: 'river',
      sfx: null, bg: null, accent: null, emotion: 'calm', layers: [] },
    { i: 2, subject: 'rice', visual: 'rice', action: '',
      hero: 'Forty Taka', eyebrow: '', grammar: 'typography',
      transition: 'cut', camera: 'static', cueWord: 'rice',
      sfx: null, bg: null, accent: null, emotion: 'calm', layers: [] },
  ] }, [
    'They call it greenwashing when corporations paint the factory green.',
    'Clean where, exactly, when the river runs black?',
    'Forty taka bought the rice, the boat fare and the lamp oil.',
  ], 'sample');
  assert.ok(needed);
  assert.deepEqual(needed.lines.map(l => l.grammar),
    ['typography', 'typography', 'typography']);
  assert.deepEqual(needed.lines.map(l => l.hero),
    ['Greenwashing', 'Clean?', 'Forty Taka']);
});

test('owner verdict: joined line under typography/concept composes its planned layers, needed type stays', () => {
  // The prompt/training teach layers alongside every
  // grammar, but the validator zeroed layers for
  // non-subject grammar: a lone typography line joining
  // named things rendered as one word of type, the model's
  // own composition discarded (one object + typography).
  const caps = [
    'The children carried baskets of mangoes to the market.',
    'Freedom meant the bird, the open sky and the river below.',
    'What does freedom mean to a caged bird?',
    'Solar panels and wind turbines cut the bill to forty taka.',
  ];
  const mk = (i: number, grammar: string, hero: string,
    layers: { object: string; cueWord: string; action: string }[],
    extra: Record<string, unknown> = {}) => ({
    i, subject: layers[0]?.object ?? '', visual: layers.map(x => x.object).join(' '),
    action: '', hero, eyebrow: '', grammar, transition: 'cut',
    camera: 'static', cueWord: layers[0]?.cueWord ?? '', sfx: null,
    bg: null, accent: null, emotion: 'calm', layers, ...extra,
  });
  const plan = validateModelPlan({ lines: [
    mk(0, 'typography', 'Children', [
      { object: 'children', cueWord: 'children', action: 'carry' },
      { object: 'basket', cueWord: 'baskets', action: 'holds' },
      { object: 'mango', cueWord: 'mangoes', action: 'fills' },
      { object: 'market', cueWord: 'market', action: 'waits' },
    ]),
    mk(1, 'concept', 'Freedom', [
      { object: 'bird', cueWord: 'bird', action: 'flies' },
      { object: 'sky', cueWord: 'sky', action: 'opens' },
      { object: 'river', cueWord: 'river', action: 'flows' },
    ]),
    // Lone concept type is a choice: one layer, question
    // hero — the type is the scene, untouched.
    mk(2, 'concept', 'Freedom', [
      { object: 'bird', cueWord: 'bird', action: 'waits' },
    ]),
    // Data grammar keeps its graphic: the value is the
    // scene's structured content, not discarded type.
    mk(3, 'data', 'Forty Taka', [
      { object: 'solar panel', cueWord: 'Solar', action: 'shines' },
      { object: 'wind turbine', cueWord: 'wind', action: 'turns' },
    ], { value: 'forty taka' }),
  ] }, caps, 'sample');
  assert.ok(plan);
  assert.equal(plan.lines[0].grammar, 'subject');
  assert.deepEqual(plan.lines[0].layers.map(x => x.object),
    ['children', 'basket', 'mango', 'market']);
  assert.deepEqual(plan.lines[0].layers.map(x => x.cueWord),
    ['children', 'baskets', 'mangoes', 'market']);
  // Hero merely naming a composed layer drops.
  assert.equal(plan.lines[0].hero, '');
  assert.equal(plan.lines[1].grammar, 'subject');
  assert.deepEqual(plan.lines[1].layers.map(x => x.object),
    ['bird', 'sky', 'river']);
  // Concept hero the layers do not name stays as type.
  assert.equal(plan.lines[1].hero, 'Freedom');
  assert.equal(plan.lines[2].grammar, 'concept');
  assert.equal(plan.lines[3].grammar, 'data');
  assert.equal(plan.lines[3].value, 'forty taka');
});

test('owner verdict: silent, pictured and read-about sounds do not sound, frozen list does not return', () => {
  // SFX scene-এর সঙ্গে মেলে না: the source was present but
  // the event was not happening — a bell tower that stood
  // silent tolled, a train inside a picture whistled, a
  // storm read about in a book thundered. And the frozen
  // rice/lentils/oil list returned over a school line
  // naming only one concrete thing.
  const line = (i: number, o: Record<string, unknown> = {}) => ({
    i, subject: '', visual: '', action: '', hero: '', eyebrow: '',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: '', sfx: null, bg: null, accent: null,
    emotion: 'calm', layers: [], ...o,
  });
  const caps = [
    'The bell tower stood silent over the harbour.',
    'In the picture, a train crossed the bridge.',
    'She read about the storm in an old book.',
    'The dog was asleep by the gate all afternoon.',
    'The bell rang across the harbour at dawn.',
    'She looked at the picture, then the bell rang outside.',
    'The dog barked at the gate.',
  ];
  const plan = validateModelPlan({ lines: [
    line(0, { subject: 'bell tower', visual: 'bell tower', sfx: 'bell toll', cueWord: 'bell' }),
    line(1, { subject: 'train', visual: 'train', sfx: 'train whistle', cueWord: 'train' }),
    line(2, { subject: 'storm', visual: 'storm', sfx: 'thunder rumble', cueWord: 'storm' }),
    line(3, { subject: 'dog', visual: 'dog', sfx: 'dog bark', cueWord: 'dog' }),
    line(4, { subject: 'bell', visual: 'bell', sfx: 'bell toll', cueWord: 'bell' }),
    line(5, { subject: 'bell', visual: 'bell', sfx: 'bell toll', cueWord: 'bell' }),
    line(6, { subject: 'dog', visual: 'dog', sfx: 'dog bark', cueWord: 'dog' }),
  ] }, caps, 'sample');
  assert.ok(plan);
  assert.deepEqual(plan.lines.map(l => l.sfx),
    [null, null, null, null, 'bell toll', 'bell toll', 'dog bark']);
  const listCaps = [
    'The shop sold rice, lentils and oil to the village.',
    'The school taught reading, writing and arithmetic.',
  ];
  const frozen = validateModelPlan({ lines: listCaps.map((_, i) =>
    line(i, { grammar: 'list', subject: 'rice', visual: 'rice lentils oil',
      items: ['rice', 'lentils', 'oil'], cueWord: 'rice' })) },
    listCaps, 'sample');
  assert.ok(frozen);
  assert.equal(frozen.lines[0].grammar, 'list');
  assert.deepEqual(frozen.lines[0].items, ['rice', 'lentils', 'oil']);
  assert.equal(frozen.lines[1].grammar, 'subject');
  assert.equal(frozen.lines[1].subject, 'school');
  assert.deepEqual(frozen.lines[1].items, []);
});

test('owner verdict: visual and action do not picture the opposite of the line', () => {
  // Grounded words pictured the reverse of the script:
  // prices fell under a rising visual, the candle went
  // out burning brightly, the dried river flowed full,
  // crying children laughed happily. Sequence and second
  // thing controls keep their state.
  const line = (i: number, o: Record<string, unknown> = {}) => ({
    i, subject: '', visual: '', action: '', hero: '', eyebrow: '',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: '', sfx: null, bg: null, accent: null,
    emotion: 'calm', layers: [], ...o,
  });
  const caps = [
    'The prices fell sharply this winter.',
    'The candle went out in the wind.',
    'The river dried up in the summer.',
    'The children cried at the empty house.',
    'The village burned to ashes overnight.',
    'The prices rose sharply this winter.',
    'The boat floated safely to the harbour.',
    'The prices fell while wages rose.',
  ];
  const plan = validateModelPlan({ lines: [
    line(0, { subject: 'prices', visual: 'prices rising to the sky', action: 'rises', cueWord: 'prices' }),
    line(1, { subject: 'candle', visual: 'candle burning brightly', action: 'burns bright', cueWord: 'candle' }),
    line(2, { subject: 'river', visual: 'river flowing full of water', action: 'flows', cueWord: 'river' }),
    line(3, { subject: 'children', visual: 'children laughing happily', action: 'laugh', cueWord: 'children' }),
    line(4, { subject: 'village', visual: 'village safe and peaceful', action: 'stands safe', cueWord: 'village',
      layers: [{ object: 'village', cueWord: 'village', action: 'stands safe' }] }),
    line(5, { subject: 'prices', visual: 'prices rising', action: 'rises', cueWord: 'prices' }),
    line(6, { subject: 'boat', visual: 'boat floating to harbour', action: 'floats', cueWord: 'boat' }),
    line(7, { subject: 'wages', visual: 'wages rising', action: 'rises', cueWord: 'wages' }),
  ] }, caps, 'sample');
  assert.ok(plan);
  assert.deepEqual(plan.lines.slice(0, 5).map(l => l.action), ['', '', '', '', '']);
  assert.ok(plan.lines.slice(0, 5).every(l => !/rising|burning|flowing|laughing|peaceful/.test(l.visual)));
  assert.equal(plan.lines[4].layers[0]?.action ?? '', '');
  assert.equal(plan.lines[5].visual, 'prices rising');
  assert.equal(plan.lines[5].action, 'rises');
  assert.equal(plan.lines[6].visual, 'boat floating to harbour');
  assert.equal(plan.lines[7].visual, 'wages rising');
  assert.equal(plan.lines[7].action, 'rises');
});

test('owner verdict: frozen and alternating transitions rest, earned transition stays', () => {
  // Motion same in every scene: a lazy model sliding every
  // line survived as slide,slide,cut repeating, and
  // alternating slide/dip-black transitioned every scene.
  const line = (i: number, o: Record<string, unknown> = {}) => ({
    i, subject: '', visual: '', action: '', hero: '', eyebrow: '',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: '', sfx: null, bg: null, accent: null,
    emotion: 'calm', layers: [], ...o,
  });
  const caps = [
    'The boat crossed the river at dawn.',
    'Children carried baskets to the market.',
    'The train climbed past the mountain.',
    'Women filled pots at the village well.',
    'The lighthouse warned ships from the rocks.',
    'Farmers planted rice in the wet field.',
    'The bell rang over the harbour.',
    'Rain fell on the tin roofs.',
  ];
  const subs = ['boat', 'children', 'train', 'women', 'lighthouse', 'farmers', 'bell', 'rain'];
  const frozen = validateModelPlan({ lines: caps.map((_, i) =>
    line(i, { subject: subs[i], visual: subs[i], cueWord: subs[i], transition: 'slide' })) },
    caps, 'sample');
  assert.ok(frozen);
  assert.deepEqual(frozen.lines.map(l => l.transition),
    ['slide', 'cut', 'cut', 'cut', 'slide', 'cut', 'cut', 'cut']);
  const alternating = validateModelPlan({ lines: caps.map((_, i) =>
    line(i, { subject: subs[i], visual: subs[i], cueWord: subs[i],
      transition: i % 2 ? 'dip-black' : 'slide' })) }, caps, 'sample');
  assert.ok(alternating);
  assert.deepEqual(alternating.lines.map(l => l.transition),
    ['slide', 'cut', 'cut', 'dip-black', 'cut', 'cut', 'slide', 'cut']);
  // Sparse varied choices and a caption-earned chapter dip
  // stay exactly as directed.
  const earnedCaps = [...caps];
  earnedCaps[3] = 'Years later, women filled pots at the village well.';
  const earned = validateModelPlan({ lines: caps.map((_, i) =>
    line(i, { subject: subs[i], visual: subs[i], cueWord: subs[i],
      transition: i === 2 ? 'slide' : i === 3 ? 'dip-black' : 'cut' })) },
    earnedCaps, 'sample');
  assert.ok(earned);
  assert.deepEqual(earned.lines.map(l => l.transition),
    ['cut', 'cut', 'slide', 'dip-black', 'cut', 'cut', 'cut', 'cut']);
  // Seam: the same frozen run straddling chunks rests too.
  const seam = repairModelContinuity(frozen.lines.map((l, i) =>
    ({ ...l, transition: 'slide' as const })), caps);
  assert.deepEqual(seam.map(l => l.transition),
    ['slide', 'cut', 'cut', 'cut', 'slide', 'cut', 'cut', 'cut']);
});

test('owner verdict: inert source does not sound, later asserted event does', () => {
  // SFX must match the scene: a source present but inert
  // (rusting train, frozen river, closed market, rain that
  // stayed dry, birds that had left, fire gone out) kept
  // its event sound. Mirror fault: a silent/sleeping source
  // that then truly sounds was muted whole.
  const sfxOf = (caption: string, subject: string, sfx: string) =>
    validateModelPlan({ lines: [{ i: 0, subject, visual: subject,
      action: '', hero: '', eyebrow: '', grammar: 'subject',
      transition: 'cut', camera: 'static', cueWord: subject,
      sfx, bg: null, accent: null, emotion: 'calm', layers: [] }] },
      [caption], 'sample')?.lines[0]?.sfx;
  assert.equal(sfxOf('The old train sat rusting in the yard.', 'train', 'train whistle'), null);
  assert.equal(sfxOf('The river was frozen under thick ice.', 'river', 'water splash'), null);
  assert.equal(sfxOf('The market was closed and the stalls were empty.', 'market', 'market chatter'), null);
  assert.equal(sfxOf('Rain clouds gathered but the ground stayed dry.', 'rain', 'rain patter'), null);
  assert.equal(sfxOf('Birds had left the empty nest for winter.', 'bird', 'bird chirp'), null);
  assert.equal(sfxOf('The fire went out in the night.', 'fire', 'fire crackle'), null);
  assert.equal(sfxOf('The bell stood silent while the dog barked.', 'bell', 'bell toll'), null);
  // Asserted events, including after an inert start, sound.
  assert.equal(sfxOf('The bell rang over the village at dawn.', 'bell', 'bell toll'), 'bell toll');
  assert.equal(sfxOf('The bell tower stood silent, then the bell rang.', 'bell', 'bell toll'), 'bell toll');
  assert.equal(sfxOf('The dog slept, then barked at the gate.', 'dog', 'dog bark'), 'dog bark');
  assert.equal(sfxOf('The rain stopped, then the rain fell again.', 'rain', 'rain patter'), 'rain patter');
  assert.equal(sfxOf('The river was frozen, then the river flowed again.', 'river', 'water splash'), 'water splash');
});

test('owner verdict: handled or looked-at source does not sound, asserted event does', () => {
  // SFX must match the scene: a source only gazed at or
  // carried/held kept its event sound — "looked at the bell
  // in the museum case" tolled, "carried the drum" beat.
  // The line asserts handling, not the sound. A later
  // asserted event in the same line still sounds.
  const sfxOf = (caption: string, subject: string, sfx: string) =>
    validateModelPlan({ lines: [{ i: 0, subject, visual: subject,
      action: '', hero: '', eyebrow: '', grammar: 'subject',
      transition: 'cut', camera: 'static', cueWord: subject,
      sfx, bg: null, accent: null, emotion: 'calm', layers: [] }] },
      [caption], 'sample')?.lines[0]?.sfx;
  assert.equal(sfxOf('She looked at the bell in the museum case.', 'bell', 'bell toll'), null);
  assert.equal(sfxOf('She looked at the old brass bell in the case.', 'bell', 'bell toll'), null);
  assert.equal(sfxOf('He pointed at the drum on the shelf.', 'drum', 'drum beat'), null);
  assert.equal(sfxOf('He pointed at the dog by the gate.', 'dog', 'dog bark'), null);
  assert.equal(sfxOf('He carried the drum across the field.', 'drum', 'drum beat'), null);
  assert.equal(sfxOf('She held the bell in both hands.', 'bell', 'bell toll'), null);
  assert.equal(sfxOf('The boy picked up the conch from the sand.', 'conch', 'conch blow'), null);
  // Handling something else on the way to the source is not
  // handling the source.
  assert.equal(sfxOf('Children carried baskets to the market at dawn.', 'market', 'market chatter'), 'market chatter');
  // Asserted events sound, including after handling/gazing.
  assert.equal(sfxOf('The bell rang over the village at dawn.', 'bell', 'bell toll'), 'bell toll');
  assert.equal(sfxOf('He beat the drum at the festival.', 'drum', 'drum beat'), 'drum beat');
  assert.equal(sfxOf('She looked at the bell, then it rang loudly.', 'bell', 'bell toll'), 'bell toll');
  assert.equal(sfxOf('He carried the drum, then beat it at the gate.', 'drum', 'drum beat'), 'drum beat');
  assert.equal(sfxOf('She held the bell and rang it twice.', 'bell', 'bell toll'), 'bell toll');
  assert.equal(sfxOf('The dog slept and barked at the gate.', 'dog', 'dog bark'), 'dog bark');
});

test('owner verdict: alternating eyebrow and colours rest, grounded return stays', () => {
  // Consecutive-repeat repairs never fired on a lazy model
  // cycling two templates: THE BOAT / THE RIVER eyebrows
  // over children, train and women lines, and two
  // background/accent colours flipping every scene — the
  // same frame in alternating dress.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Farmers carried rice to the market in the morning.',
    'Children opened their books beside the school garden.',
    'The train reached the station after the rain.',
    'Women filled pots at the village well.',
    'The ferry returned to the harbour at dusk.',
  ];
  const subjects = ['boat', 'farmers', 'children', 'train', 'women', 'ferry'];
  const plan = validateModelPlan({ lines: caps.map((_, i) => ({
    i, subject: subjects[i], action: '', visual: subjects[i],
    hero: '', eyebrow: i % 2 ? 'THE RIVER' : 'THE BOAT',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: subjects[i], sfx: null,
    bg: i % 2 ? '#123A5A' : '#5A123A',
    accent: i % 2 ? '#FFCC66' : '#66CCFF', layers: [],
  })) }, caps, 'sample');
  assert.ok(plan);
  // First cycle is a choice; stale returns rest.
  assert.equal(plan.lines[0].eyebrow, 'THE BOAT');
  assert.deepEqual(plan.lines.slice(2).map(l => l.eyebrow),
    ['', '', '', '']);
  assert.deepEqual(plan.lines.map(l => l.bg),
    ['#5A123A', '#123A5A', null, null, null, null]);
  assert.deepEqual(plan.lines.map(l => l.accent),
    ['#66CCFF', '#FFCC66', null, null, null, null]);
  // A grounded eyebrow return and a section colour
  // returning after a longer gap are continuity, kept.
  const caps2 = [
    'The boat crossed the river.',
    'Farmers carried rice to the market.',
    'The boat returned past the lighthouse.',
    'Children opened books at school.',
    'Women filled pots at the well.',
    'The train reached the station.',
    'The ferry returned to the harbour.',
  ];
  const subjects2 = ['boat', 'farmers', 'boat', 'children', 'women',
    'train', 'ferry'];
  const plan2 = validateModelPlan({ lines: caps2.map((_, i) => ({
    i, subject: subjects2[i], action: '', visual: subjects2[i],
    hero: '', eyebrow: i === 2 ? 'THE BOAT' : i === 0 ? 'THE BOAT' : '',
    grammar: 'subject', transition: 'cut', camera: 'static',
    cueWord: subjects2[i], sfx: null,
    bg: ['#5A123A', '#123A5A', '#1E5B4A', '#33566E', '#6B4A2A',
      '#5A123A', '#123A5A'][i],
    accent: null, layers: [],
  })) }, caps2, 'sample');
  assert.ok(plan2);
  assert.equal(plan2.lines[2].eyebrow, 'THE BOAT');
  assert.equal(plan2.lines[5].bg, '#5A123A');
  // The cycle rests across a chunk seam too.
  const seam = repairModelContinuity(plan.lines.map(l => ({ ...l,
    eyebrow: l.i % 2 ? 'THE RIVER' : 'THE BOAT',
    bg: l.i % 2 ? '#123A5A' : '#5A123A',
    accent: l.i % 2 ? '#FFCC66' : '#66CCFF' })), caps);
  assert.deepEqual(seam.slice(2).map(l => l.eyebrow), ['', '', '', '']);
  assert.deepEqual(seam.slice(2).map(l => l.bg), [null, null, null, null]);
});

test('owner verdict: frozen and alternating concept type composes objects, needed concept stays', () => {
  // Frozen-typography repair judged only grammar
  // 'typography': a lazy model sticking on 'concept', or
  // alternating typography/concept so no run formed, over
  // joined lines rendered the same one-word-of-type scene
  // every time, layers zeroed either way.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Children carried baskets through the market to school.',
    'The train reached the station in heavy rain.',
    'Women filled pots at the village well.',
  ];
  const hero = ['Boat', 'Children', 'Train', 'Women'];
  const mk = (grammars: string[], heroes: string[] = hero) =>
    validateModelPlan({ lines: caps.map((_, i) => ({
      i, subject: heroes[i].toLowerCase(), visual: heroes[i].toLowerCase(),
      action: '', hero: heroes[i], eyebrow: '', grammar: grammars[i],
      transition: 'cut', camera: 'static',
      cueWord: heroes[i].toLowerCase(), sfx: null, bg: null,
      accent: null, emotion: 'calm', layers: [],
    })) }, caps, 'sample');
  // Concept freeze: first keeps its type, the rest compose.
  const frozen = mk(['concept', 'concept', 'concept', 'concept']);
  assert.ok(frozen);
  assert.deepEqual(frozen.lines.map(l => l.grammar),
    ['concept', 'subject', 'subject', 'subject']);
  assert.deepEqual(frozen.lines[1].layers.map(x => x.object),
    ['children', 'baskets', 'market', 'school']);
  assert.deepEqual(frozen.lines[3].layers.map(x => x.cueWord),
    ['women', 'pots', 'village', 'well']);
  // Alternating dress is the same freeze.
  const alternating = mk(['typography', 'concept', 'typography', 'concept']);
  assert.ok(alternating);
  assert.deepEqual(alternating.lines.map(l => l.grammar),
    ['typography', 'subject', 'subject', 'subject']);
  // A concept hero the objects cannot say keeps its run.
  const needed = mk(['concept', 'concept', 'concept', 'concept'],
    ['Freedom', 'Freedom', 'Freedom', 'Freedom']);
  assert.ok(needed);
  // "Freedom" spoken nowhere, repeated over joined lines,
  // is stale type and rests like a repeated unspoken
  // typography hero; a grounded concept word below is
  // never flattened into the objects it names the
  // meaning of.
  assert.deepEqual(needed.lines.map(l => l.grammar),
    ['concept', 'subject', 'subject', 'subject']);
  const groundedCaps = [
    'Freedom meant the bird over the river.',
    'Freedom was the open road past the village.',
    'Freedom sounded like rain on the tin roof.',
    'Freedom waited beside the harbour gate.',
  ];
  const grounded = validateModelPlan({ lines: groundedCaps.map((_, i) => ({
    i, subject: 'freedom', visual: 'freedom', action: '', hero: 'Freedom',
    eyebrow: '', grammar: 'concept', transition: 'cut', camera: 'static',
    cueWord: 'Freedom', sfx: null, bg: null, accent: null,
    emotion: 'calm', layers: [],
  })) }, groundedCaps, 'sample');
  assert.ok(grounded);
  assert.deepEqual(grounded.lines.map(l => l.grammar),
    ['concept', 'concept', 'concept', 'concept']);
  assert.deepEqual(grounded.lines.map(l => l.hero),
    ['Freedom', 'Freedom', 'Freedom', 'Freedom']);
  // The freeze rests across a chunk seam too: two type
  // scenes ending a chunk, two opening the next.
  const seamLines = caps.map((_, i) => ({
    i, role: 'build' as const, emotion: 'calm' as const,
    subject: hero[i].toLowerCase(), action: '',
    visual: hero[i].toLowerCase(), hero: hero[i], eyebrow: '',
    grammar: (i < 2 ? 'typography' : 'concept') as 'typography' | 'concept',
    transition: 'cut' as const, camera: 'static' as const,
    cueWord: hero[i].toLowerCase(), sfx: null, bg: null, accent: null,
    left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [], layers: [],
  }));
  const seam = repairModelContinuity(seamLines, caps);
  assert.deepEqual(seam.map(l => l.grammar),
    ['typography', 'subject', 'subject', 'subject']);
  assert.deepEqual(seam[2].layers.map(x => x.object),
    ['train', 'station', 'rain']);
});

test('owner verdict: alternating emotion rests, evidence-backed alternation stays', () => {
  // The frozen-emotion repair judged a run of one emotion,
  // so a lazy model flipping joy/sad/joy/sad over neutral
  // lines never formed a run — yet emotion drives the BGM
  // section, accent, grade and motion pace, and every
  // second scene was a grief-still fade.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Children carried baskets through the market to school.',
    'The train reached the station in heavy rain.',
    'Women filled pots at the village well.',
    'Farmers loaded rice onto the ferry at dawn.',
    'The bell rang over the harbour at noon.',
  ];
  const subj = ['boat', 'children', 'train', 'women', 'farmers', 'bell'];
  const mk = (emotions: string[], captions: string[] = caps,
      subjects: string[] = subj) =>
    validateModelPlan({ lines: captions.map((_, i) => ({
      i, subject: subjects[i], visual: subjects[i], action: '',
      hero: '', eyebrow: '', grammar: 'subject', transition: 'cut',
      camera: 'static', cueWord: subjects[i], sfx: null, bg: null,
      accent: null, emotion: emotions[i], layers: [],
    })) }, captions, 'sample');
  const alt = mk(['joy', 'sad', 'joy', 'sad', 'joy', 'sad']);
  assert.ok(alt);
  assert.deepEqual(alt.lines.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm', 'calm', 'calm']);
  // A real celebration/loss alternation carries its
  // evidence in every caption and stays as directed.
  const evCaps = [
    'The children cheered and laughed at the fair.',
    'That night the old ferryman died alone.',
    'In the morning they celebrated the harvest.',
    'The widow wept beside the empty house.',
  ];
  const ev = mk(['joy', 'sad', 'joy', 'sad'], evCaps,
    ['children', 'ferryman', 'harvest', 'widow']);
  assert.ok(ev);
  assert.deepEqual(ev.lines.map(l => l.emotion),
    ['joy', 'sad', 'joy', 'sad']);
  // One evidence-backed line inside a template cycle
  // keeps its feeling; the rest rest.
  const mixedCaps = [...caps];
  mixedCaps[1] = 'That night the old ferryman died alone.';
  const mixed = mk(['joy', 'sad', 'joy', 'sad', 'joy', 'sad'], mixedCaps);
  assert.ok(mixed);
  assert.deepEqual(mixed.lines.map(l => l.emotion),
    ['calm', 'sad', 'calm', 'calm', 'calm', 'calm']);
  // A single return is an arc, not a cycle.
  const arc = mk(['joy', 'sad', 'joy', 'calm', 'wonder', 'calm']);
  assert.ok(arc);
  assert.deepEqual(arc.lines.map(l => l.emotion),
    ['joy', 'sad', 'joy', 'calm', 'wonder', 'calm']);
  // The cycle rests across a chunk seam too.
  const seamLines = caps.slice(0, 4).map((_, i) => ({
    i, role: 'build' as const,
    emotion: (i % 2 ? 'sad' : 'joy') as 'joy' | 'sad',
    subject: subj[i], action: '', visual: subj[i], hero: '',
    eyebrow: '', grammar: 'subject' as const,
    transition: 'cut' as const, camera: 'static' as const,
    cueWord: subj[i], sfx: null, bg: null, accent: null,
    left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [], layers: [],
  }));
  const seam = repairModelContinuity(seamLines, caps.slice(0, 4));
  assert.deepEqual(seam.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm']);
});

test('owner verdict: three-emotion cycle rests, evidence-backed cycle stays', () => {
  // The alternating-emotion rest judged a strict
  // two-emotion flip, so the same lazy template in
  // period three — joy/sad/wonder/joy/sad/wonder over
  // neutral lines — passed untouched, flipping the
  // BGM section, accent and motion pace every scene.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Children carried baskets through the market to school.',
    'The train reached the station in heavy rain.',
    'Women filled pots at the village well.',
    'Farmers loaded rice onto the ferry at dawn.',
    'The bell rang over the harbour at noon.',
  ];
  const subj = ['boat', 'children', 'train', 'women', 'farmers', 'bell'];
  const mk = (emotions: string[], captions: string[] = caps,
      subjects: string[] = subj) =>
    validateModelPlan({ lines: captions.map((_, i) => ({
      i, subject: subjects[i], visual: subjects[i], action: '',
      hero: '', eyebrow: '', grammar: 'subject', transition: 'cut',
      camera: 'static', cueWord: subjects[i], sfx: null, bg: null,
      accent: null, emotion: emotions[i], layers: [],
    })) }, captions, 'sample');
  const cycle = mk(['joy', 'sad', 'wonder', 'joy', 'sad', 'wonder']);
  assert.ok(cycle);
  assert.deepEqual(cycle.lines.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm', 'calm', 'calm']);
  // A real celebration/loss/mystery cycle carries its
  // evidence in every caption and stays as directed.
  const evCaps = [
    'The children cheered and laughed at the fair.',
    'That night the old ferryman died alone.',
    'Nobody knew what waited under the ice.',
    'In the morning they celebrated the harvest.',
    'The widow wept beside the empty house.',
    'An amazing light rose over the harbour.',
  ];
  const ev = mk(['joy', 'sad', 'wonder', 'joy', 'sad', 'wonder'],
    evCaps, ['children', 'ferryman', 'ice', 'harvest', 'widow', 'light']);
  assert.ok(ev);
  assert.deepEqual(ev.lines.map(l => l.emotion),
    ['joy', 'sad', 'wonder', 'joy', 'sad', 'wonder']);
  // One evidence-backed line inside a template cycle
  // keeps its feeling; the rest rest.
  const mixedCaps = [...caps];
  mixedCaps[4] = 'That night the old ferryman died alone.';
  const mixed = mk(['joy', 'sad', 'wonder', 'joy', 'sad', 'wonder'],
    mixedCaps);
  assert.ok(mixed);
  assert.deepEqual(mixed.lines.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm', 'sad', 'calm']);
  // One turn plus a return is an arc, not a cycle.
  const arc = mk(['joy', 'sad', 'wonder', 'joy', 'calm', 'wonder']);
  assert.ok(arc);
  assert.deepEqual(arc.lines.map(l => l.emotion),
    ['joy', 'sad', 'wonder', 'joy', 'calm', 'wonder']);
  // The cycle rests across a chunk seam too.
  const seamLines = caps.map((_, i) => ({
    i, role: 'build' as const,
    emotion: (['joy', 'sad', 'wonder'] as const)[i % 3],
    subject: subj[i], action: '', visual: subj[i], hero: '',
    eyebrow: '', grammar: 'subject' as const,
    transition: 'cut' as const, camera: 'static' as const,
    cueWord: subj[i], sfx: null, bg: null, accent: null,
    left: null, right: null, leftValue: null, rightValue: null,
    value: null, items: [], layers: [],
  }));
  const seam = repairModelContinuity(seamLines, caps);
  assert.deepEqual(seam.map(l => l.emotion),
    ['calm', 'calm', 'calm', 'calm', 'calm', 'calm']);
});

test('owner verdict: frozen and alternating action rests, grounded repeat stays', () => {
  // Subject, eyebrow, colour, emotion, transition and
  // type-grammar templates all rest when a lazy model
  // cycles them, but the action field never did: probe
  // showed "waits quietly" on all six neutral lines (and
  // a waits/stands alternation) passing untouched, so
  // every beyond-library subject was drawn in the same
  // still pose whatever the line said it was doing.
  const caps = [
    'The boat crossed the river past the lighthouse.',
    'Children carried baskets through the market to school.',
    'The train reached the station in heavy rain.',
    'Women filled pots at the village well.',
    'Farmers loaded rice onto the ferry at dawn.',
    'The bell rang over the harbour at noon.',
  ];
  const subj = ['boat', 'children', 'train', 'women', 'farmers', 'bell'];
  const mk = (actions: string[], captions: string[] = caps,
      subjects: string[] = subj, layers?: (i: number) => unknown[]) =>
    validateModelPlan({ lines: captions.map((_, i) => ({
      i, subject: subjects[i], visual: subjects[i],
      action: actions[i], hero: '', eyebrow: '',
      grammar: 'subject', transition: 'cut', camera: 'static',
      cueWord: subjects[i], sfx: null, bg: null, accent: null,
      emotion: 'calm', layers: layers ? layers(i) : [],
    })) }, captions, 'sample');
  // Frozen: first scene keeps it, the cycle rests, a
  // return after a longer gap is a motif and stays.
  const frozen = mk(Array(6).fill('waits quietly'));
  assert.ok(frozen);
  assert.deepEqual(frozen.lines.map(l => l.action),
    ['waits quietly', '', '', '', '', 'waits quietly']);
  // Alternating two poses is the same cycle in dress.
  const alt = mk(caps.map((_, i) =>
    i % 2 ? 'stands still' : 'waits quietly'));
  assert.ok(alt);
  assert.deepEqual(alt.lines.map(l => l.action),
    ['waits quietly', 'stands still', '', '', '', '']);
  // A real waiting sequence grounds its action in every
  // caption and keeps it every scene.
  const waitCaps = [
    'The boat waited quietly by the jetty.',
    'All morning the ferry waited quietly for the tide.',
    'The children waited quietly at the gate.',
    'She waited quietly beside the well.',
  ];
  const grounded = mk(Array(4).fill('waits quietly'),
    waitCaps, ['boat', 'ferry', 'children', 'well']);
  assert.ok(grounded);
  assert.deepEqual(grounded.lines.map(l => l.action),
    Array(4).fill('waits quietly'));
  // Varied grounded actions are untouched.
  const varied = mk(['crosses river', 'carries baskets',
    'reaches station', 'fills pots', 'loads rice',
    'rings harbour']);
  assert.ok(varied);
  assert.deepEqual(varied.lines.map(l => l.action),
    ['crosses river', 'carries baskets', 'reaches station',
     'fills pots', 'loads rice', 'rings harbour']);
  // Layer actions rest across scenes the same way.
  const layered = mk(Array(6).fill(''), caps, subj,
    i => [{ object: subj[i], cueWord: subj[i],
            action: 'waits quietly' }]);
  assert.ok(layered);
  assert.deepEqual(
    layered.lines.map(l => l.layers[0]?.action ?? ''),
    ['waits quietly', '', '', '', '', 'waits quietly']);
  // The cycle rests across a chunk seam too.
  const seamLines = caps.slice(0, 4).map((_, i) => ({
    i, role: 'build' as const, emotion: 'calm' as const,
    subject: subj[i], action: 'waits quietly',
    visual: subj[i], hero: '', eyebrow: '',
    grammar: 'subject' as const, transition: 'cut' as const,
    camera: 'static' as const, cueWord: subj[i], sfx: null,
    bg: null, accent: null, left: null, right: null,
    leftValue: null, rightValue: null, value: null,
    items: [], layers: [],
  }));
  const seam = repairModelContinuity(seamLines, caps.slice(0, 4));
  assert.deepEqual(seam.map(l => l.action),
    ['waits quietly', '', '', '']);
});
