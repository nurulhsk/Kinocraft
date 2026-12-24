import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AgentDecisionCache, AgentHistory, actionsFromPlanJson, applyActions,
  checkScenes, createOllamaAgentModel, observeScenes, parseCommand,
  planFromCaptions, runAgentCommand, runAgentLoop, summaryText,
  validateActions, type AgentElement, type AgentScene,
} from './kinoAgent';

const el = (extra: Partial<AgentElement> = {}): AgentElement => ({
  id: 'boat', type: 'image', label: 'Director subject visual: boat',
  x: 24, y: 30, width: 52, height: 40, color: '#ffffff', fontSize: 16,
  opacity: 1, animation: 'fade', delay: 0.4, zIndex: 10, diagram: true, ...extra,
});
const bg = (): AgentElement => el({ id: 'bg', label: 'Director backdrop: poster',
  x: 0, y: 0, width: 100, height: 100, delay: 0, zIndex: -12, fullBleed: true });
const scene = (elements: AgentElement[], extra: Partial<AgentScene> = {}): AgentScene => ({
  id: 's1', title: 'Boat', duration: 5, backgroundType: 'gradient',
  backgroundColor: '#16283F', transition: 'cut',
  caption: 'The boat crossed the river past the lighthouse', elements, ...extra,
});

test('observe: compact summary, manual/background flags, no full JSON dump', () => {
  const scenes = [scene([bg(), el(), el({ id: 'mine', label: 'My note', manualEdit: true })])];
  const [s] = observeScenes(scenes);
  assert.equal(s.layers[0].background, true);
  assert.equal(s.layers[2].manual, true);
  assert.ok(summaryText(scenes).length < 400);
});

test('manual layers are never modified or deleted, by command or model plan', () => {
  const scenes = [scene([bg(), el({ manualEdit: true }), el({ id: 'lamp', label: 'Director subject visual: lighthouse' })])];
  const byCommand = runAgentCommand(scenes, 'remove the boat');
  assert.equal(byCommand.actions.length, 0);
  assert.match(byCommand.rejected[0].reason, /manual/);
  const byPlan = validateActions(scenes, { actions: [
    { kind: 'move-layer', scene: 0, layer: 'boat', x: 10, y: 10 },
    { kind: 'remove-layer', scene: 0, layer: 'boat' },
    { kind: 'set-motion', scene: 0, layer: 'boat', loop: 'float' },
  ] });
  assert.equal(byPlan.actions.length, 0);
  assert.equal(byPlan.rejected.length, 3);
  // Untouched reference identity: nothing was applied.
  assert.equal(byCommand.scenes, scenes);
});

test('background never gets motion, never moves, never removed', () => {
  const scenes = [scene([bg(), el()])];
  const r = validateActions(scenes, [
    { kind: 'set-motion', scene: 0, layer: 'bg', loop: 'float' },
    { kind: 'move-layer', scene: 0, layer: 'bg', x: 5, y: 5 },
    { kind: 'remove-layer', scene: 0, layer: 'bg' },
  ]);
  assert.equal(r.actions.length, 0);
  assert.equal(r.rejected.length, 3);
  const cmd = runAgentCommand(scenes, 'animate the background float');
  assert.equal(cmd.actions.length, 0);
  // Checker catches a background that already moves.
  const bad = [scene([el({ ...bg(), loopAnimation: 'float' }), el()])];
  assert.ok(checkScenes(bad).some(i => i.code === 'background-moves'));
});

test('invalid actions rejected with reasons: unknown, banned transition, full-screen box, caption typography', () => {
  const scenes = [scene([bg(), el()])];
  const r = validateActions(scenes, [
    { kind: 'explode', scene: 0 },
    { kind: 'set-transition', scene: 0, transition: 'dissolve' },
    { kind: 'add-layer', scene: 0, label: 'Director subject visual: whale', x: 0, y: 0, width: 100, height: 100 },
    { kind: 'set-typography', scene: 0, text: 'The boat crossed the river past' },
    { kind: 'set-motion', scene: 0, layer: 'boat', delay: 4.9, animDuration: 0.55 },
    { kind: 'move-layer', scene: 9, layer: 'boat', x: 1, y: 1 },
  ]);
  assert.equal(r.actions.length, 0);
  assert.equal(r.rejected.length, 6);
  assert.ok(r.rejected.every(x => x.reason.length > 8));
});

test('command agent: move / resize / headline / add / bgm / Bengali remove, immutably', () => {
  const scenes = [scene([bg(), el(),
    el({ id: 'head', type: 'heading', label: 'Director headline', text: 'Old', zIndex: 20 })])];
  const moved = runAgentCommand(scenes, 'scene 1: move the boat left');
  assert.equal(moved.scenes[0].elements[1].x, 14);
  assert.equal(scenes[0].elements[1].x, 24); // input untouched
  const bigger = runAgentCommand(scenes, 'make the boat bigger');
  assert.ok(bigger.scenes[0].elements[1].width > 52);
  const head = runAgentCommand(scenes, 'make the headline "No Bridge"');
  assert.equal(head.scenes[0].elements[2].text, 'No Bridge');
  const added = runAgentCommand(scenes, 'add a lighthouse');
  assert.ok(added.scenes[0].elements.some(e => /lighthouse/.test(e.label)));
  assert.equal(runAgentCommand(scenes, 'calm music').bgm?.mood, 'calm');
  const bn = runAgentCommand(scenes, 'boat বাদ দাও');
  assert.equal(bn.scenes[0].elements.length, 2);
  const unknown = parseCommand('make it pop somehow please', scenes);
  assert.equal(unknown.actions.length, 0);
  assert.ok(unknown.rejected[0].reason.includes('not understood') ||
            unknown.rejected.length > 0);
});

test('undo/redo restores snapshots and caps depth', () => {
  const h = new AgentHistory(2);
  const s0 = [scene([bg(), el()])];
  const s1 = runAgentCommand(s0, 'move the boat left').scenes;
  h.push(s0);
  assert.equal(h.undo(s1), s0);
  assert.equal(h.redo(s0), s1);
  h.push(s0); h.push(s1); h.push(s0);
  assert.equal(h.depth, 2);
});

test('repair loop: fake model fixes checker issues, max rounds honoured', async () => {
  // Scene starts with a banned transition + no object layer.
  const scenes = [scene([bg()], { transition: 'dissolve' })];
  let calls = 0;
  const model = async (prompt: string) => {
    calls++;
    if (prompt.includes('Fix ONLY')) {
      if (prompt.includes('no living motion'))
        return JSON.stringify({ actions: [
          { kind: 'set-motion', scene: 0, layer: 'Director subject visual: boat',
            entrance: 'slide-up', loop: 'float' },
        ] });
      return JSON.stringify({ actions: [
        { kind: 'set-transition', scene: 0, transition: 'cut' },
        { kind: 'add-layer', scene: 0, label: 'Director subject visual: boat', delay: 0.4 },
      ] });
    }
    return JSON.stringify({ actions: [{ kind: 'set-bgm', mood: 'calm' }] });
  };
  const r = await runAgentLoop(scenes, { model, maxRounds: 2 });
  assert.equal(r.issues.length, 0);
  assert.equal(r.scenes[0].transition, 'cut');
  assert.ok(r.scenes[0].elements.some(e => /boat/.test(e.label)));
  assert.ok(calls >= 2 && r.rounds >= 1);
});

test('cache: second identical request makes no model call', async () => {
  const scenes = [scene([bg(), el()])];
  const cache = new AgentDecisionCache();
  let calls = 0;
  const model = async () => { calls++;
    return JSON.stringify({ actions: [{ kind: 'set-motion', scene: 0, layer: 'boat', loop: 'float' }] }); };
  const first = await runAgentLoop(scenes, { model, cache, command: 'make it feel alive somehow' });
  const second = await runAgentLoop(scenes, { model, cache, command: 'make it feel alive somehow' });
  assert.equal(calls, 1);
  assert.equal(first.fromCache, false);
  assert.equal(second.fromCache, true);
  assert.equal(second.scenes[0].elements[1].loopAnimation, 'float');
});

test('plan JSON: PulseCut line shape becomes word-timed separate layers', () => {
  const scenes = [scene([bg()])];
  const r = actionsFromPlanJson(scenes, { bgmMood: 'calm', lines: [{
    i: 0, transition: 'cut', hero: 'The Crossing',
    layers: [{ object: 'boat', cueWord: 'boat', action: 'crosses' },
             { object: 'lighthouse', cueWord: 'lighthouse', action: 'stands' }],
  }] });
  const applied = applyActions(scenes, r.actions);
  const objects = applied.scenes[0].elements.filter(e => /subject visual/.test(e.label));
  assert.equal(objects.length, 2);
  assert.ok(objects[1].delay > objects[0].delay); // spoken order
  assert.equal(applied.bgm?.mood, 'calm');
});

test('autonomous: line-by-line, other-scene actions dropped, manual preserved', async () => {
  const mine = el({ id: 'mine', label: 'My boat', manualAdded: true });
  const scenes = [scene([bg(), mine]),
    scene([bg()], { id: 's2', caption: 'Then the bell rang over the harbour' })];
  const model = async () => JSON.stringify({ actions: [
    { kind: 'add-layer', scene: 0, label: 'Director subject visual: river' },
    { kind: 'add-layer', scene: 1, label: 'Director subject visual: bell' },
    { kind: 'remove-layer', scene: 0, layer: 'mine' },
  ] });
  const r = await planFromCaptions(scenes, model, { maxRounds: 0 });
  assert.ok(r.scenes[0].elements.some(e => e.id === 'mine'));
  assert.ok(r.scenes[0].elements.some(e => /river/.test(e.label)));
  assert.ok(!r.scenes[0].elements.some(e => /bell/.test(e.label)));
  assert.ok(r.scenes[1].elements.some(e => /bell/.test(e.label)));
  assert.ok(!r.issues.some(i => i.code.startsWith('manual')));
});

test('ollama caller: resolves qwen3:4b, keep_alive 0, small context', async () => {
  const seen: any[] = [];
  const fetchFn = (async (url: string, init?: any) => {
    seen.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    return { ok: true, json: async () => url.endsWith('/api/tags')
      ? { models: [{ name: 'qwen3:4b' }] }
      : { message: { content: '{"actions":[]}' } } };
  }) as unknown as typeof fetch;
  const model = createOllamaAgentModel({ fetchFn });
  assert.equal(await model('prompt', {}), '{"actions":[]}');
  const chat = seen.find(s => s.url.endsWith('/api/chat'));
  assert.equal(chat.body.model, 'qwen3:4b');
  assert.equal(chat.body.keep_alive, 0);
  assert.equal(chat.body.think, false);
  assert.ok(chat.body.options.num_ctx <= 4096);
});

test('owner verdict: naming the object never resolves to its backdrop; commanded headline is her choice', () => {
  const backdrop = el({ id: 'bd', label: 'Director backdrop: boat', x: 0, y: 0, width: 100, height: 100, zIndex: 9, fullBleed: true, delay: 0 });
  const scenes = [scene([backdrop, el()])];
  const moved = runAgentCommand(scenes, 'move the boat left');
  assert.equal(moved.actions.length, 1);
  assert.equal((moved.actions[0] as any).layer, 'boat');
  assert.equal(moved.scenes[0].elements.find(e => e.id === 'bd'), backdrop);
  // She commanded the headline: allowed over an object scene.
  const head = runAgentCommand(scenes, 'make the headline "No Bridge"');
  assert.equal(head.actions.length, 1);
  // The same headline proposed by a model stays refused.
  const proposed = validateActions(scenes, { actions: [{ kind: 'set-typography', scene: 0, text: 'No Bridge' }] });
  assert.equal(proposed.actions.length, 0);
});

test('owner verdict: simple command never summons the model for pre-existing issues, repair failure keeps the edit', async () => {
  // Scene already breaks rules before the agent touches it.
  const bad = scene([el({ label: 'Director headline', type: 'heading', text: 'the and of' })]);
  let calls = 0;
  const model = async () => { calls++; throw new Error('ollama off'); };
  const r = await runAgentLoop([bad], { command: 'add a lighthouse', model });
  assert.equal(r.actions.length, 1);
  assert.equal(calls, 0);
  assert.ok(r.scenes[0].elements.some(e => /lighthouse/.test(e.label)));
});

test('owner verdict: checker sees repeated static object on faded white, fix repairs without model', async () => {
  // Live 9638a16 shape: 12 scenes, same boat, no motion, near-white.
  const scenes = Array.from({ length: 12 }, (_, i) => scene(
    [bg(), el({ id: `obj${i}`, animation: 'none', delay: 0 })],
    { id: `s${i}`, backgroundType: 'color', backgroundColor: '#F7F7F5',
      caption: `line ${i} about something different happening here` }));
  const codes = new Set(checkScenes(scenes).map(i => i.code));
  assert.ok(codes.has('repeated-object'));
  assert.ok(codes.has('static-object'));
  assert.ok(codes.has('faded-background'));

  let calls = 0;
  const model = async () => { calls++; throw new Error('must not summon Qwen'); };
  const r = await runAgentLoop(scenes, { command: 'fix the video', model });
  assert.equal(calls, 0);
  // Varied motion, not one pair repeated; backgrounds designed + varied.
  const pairs = new Set(r.scenes.map(s =>
    `${s.elements[1].animation}/${s.elements[1].loopAnimation}`));
  assert.ok(pairs.size >= 4, [...pairs].join(' '));
  assert.ok(r.scenes.every(s => s.backgroundColor !== '#F7F7F5'));
  assert.ok(new Set(r.scenes.map(s => s.backgroundColor)).size >= 4);
  // Background layers themselves never got motion.
  assert.ok(r.scenes.every(s => !s.elements[0].loopAnimation));
  // Repeated scenes (all but first) requested for PulseCut rebuild.
  assert.deepEqual(r.rebuildRequests.map(x => x.scene),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // No new issues introduced (pre-existing repeat is baseline;
  // the rebuild requests above are how it gets fixed, host-side).
  assert.deepEqual(r.issues, []);

  // Specific asks repair only their class; Bengali works too.
  const bgOnly = parseCommand('background is bad fix it', scenes);
  assert.ok(bgOnly.actions.length === 12 &&
    bgOnly.actions.every(a => a.kind === 'set-background'));
  const motionOnly = parseCommand('সব object নাড়াও', scenes);
  assert.ok(motionOnly.actions.length === 12 &&
    motionOnly.actions.every(a => a.kind === 'set-motion'));
  // Manual static object + manual background are her choice: untouched.
  const mine = [scene([bg(), el({ animation: 'none', manualEdit: true })],
    { backgroundType: 'color', backgroundColor: '#FFFFFF',
      manualFields: ['backgroundColor'] })];
  assert.equal(checkScenes(mine).filter(i =>
    i.code === 'static-object' || i.code === 'faded-background').length, 0);
});
