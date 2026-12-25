import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_SYSTEM_PROMPT,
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

test('owner verdict: agent move/resize/check judge the rotated visual box, not the raw box', () => {
  // 40x10 bar turned 90° in 16:9: visual box is ~5.6 wide,
  // ~71.1 tall about the centre. Raw-box validation accepted a
  // move parking it mostly off-frame (visual top -28.6) and
  // rejected a move keeping it fully visible (raw right 100,
  // visual right 82.8) — opposite of every hand tool.
  const bar = (extra: Partial<AgentElement> = {}) => el({
    id: 'bar', label: 'Director subject visual: bar',
    x: 30, y: 45, width: 40, height: 10, rotation: 90,
    loopAnimation: 'float', ...extra });
  const scenes = [scene([bg(), bar()])];
  const offFrame = validateActions(scenes, [
    { kind: 'move-layer', scene: 0, layer: 'bar', x: 2, y: 2 }]);
  assert.equal(offFrame.actions.length, 0);
  assert.match(offFrame.rejected[0].reason, /inside frame/);
  const visible = validateActions(scenes, [
    { kind: 'move-layer', scene: 0, layer: 'bar', x: 60, y: 45 }]);
  assert.equal(visible.actions.length, 1);
  assert.equal(visible.rejected.length, 0);
  // Checker reads the same visual box.
  const cropped = [scene([bg(), bar({ x: 2, y: 2 })])];
  assert.ok(checkScenes(cropped).some(i => i.code === 'object-box'));
  const inside = [scene([bg(), bar({ x: 60, y: 45 })])];
  assert.equal(checkScenes(inside).filter(i => i.code === 'object-box').length, 0);
  // Stage aspect matters: in 9:16 the same bar is ~22.5 tall
  // visually, so y=10 fits there and not in 16:9.
  const portrait = validateActions(scenes, [
    { kind: 'move-layer', scene: 0, layer: 'bar', x: 30, y: 10 }], { aspect: 9 / 16 });
  assert.equal(portrait.actions.length, 1);
  const landscape = validateActions(scenes, [
    { kind: 'move-layer', scene: 0, layer: 'bar', x: 30, y: 10 }]);
  assert.equal(landscape.actions.length, 0);
  // Rotated typography: raw box inside, visual box cropped.
  const head = [scene([bg(), el(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Boat', x: 30, y: 45,
    width: 40, height: 10, rotation: 90, zIndex: 20 })])];
  assert.equal(validateActions(head, [
    { kind: 'move-layer', scene: 0, layer: 'head', x: 30, y: 2 }]).actions.length, 0);
  assert.equal(validateActions(head, [
    { kind: 'move-layer', scene: 0, layer: 'head', x: 60, y: 45 }]).actions.length, 1);
  // Unrotated behaviour unchanged.
  const plain = [scene([bg(), el()])];
  assert.equal(validateActions(plain, [
    { kind: 'move-layer', scene: 0, layer: 'boat', x: 50, y: 2 }]).actions.length, 0);
  assert.equal(validateActions(plain, [
    { kind: 'move-layer', scene: 0, layer: 'boat', x: 40, y: 50 }]).actions.length, 1);
});

test('owner verdict: agent resize grows about the centre and summary shows the rotated visual box', () => {
  // Top-left anchored resize drifted the centre on every grow
  // (44,45 -> 49,48.75 at 1.25x) and rejected growing a layer
  // near the right edge that centred growth fits. The summary
  // also hid rotation: a 40x10 bar at 90° read as a horizontal
  // 40-wide box while standing ~6 wide, ~71 tall on stage.
  const nearEdge = [scene([bg(), el({ x: 64, y: 30, width: 30, height: 40 })])];
  const grown = validateActions(nearEdge, [
    { kind: 'resize-layer', scene: 0, layer: 'boat', scale: 1.2 }]);
  assert.equal(grown.actions.length, 1);
  assert.equal(grown.rejected.length, 0);
  const centred = [scene([bg(), el({ x: 24, y: 30, width: 40, height: 30 })])];
  const v = validateActions(centred, [
    { kind: 'resize-layer', scene: 0, layer: 'boat', scale: 1.25 }]);
  const boat = applyActions(centred, v.actions).scenes[0].elements[1];
  assert.equal(boat.x + boat.width / 2, 44);
  assert.equal(boat.y + boat.height / 2, 45);
  // Shrinking centres too; an explicit x/y still wins.
  const shrunk = validateActions(centred, [
    { kind: 'resize-layer', scene: 0, layer: 'boat', scale: 0.5 }]);
  const small = applyActions(centred, shrunk.actions).scenes[0].elements[1];
  assert.equal(small.x + small.width / 2, 44);
  const placed = validateActions(centred, [
    { kind: 'resize-layer', scene: 0, layer: 'boat', width: 20, height: 20, x: 10, y: 10 }]);
  const at = applyActions(centred, placed.actions).scenes[0].elements[1];
  assert.equal(at.x, 10);
  assert.equal(at.y, 10);
  // Rotated layer: summary carries rotation + visual box, and
  // the visual box follows the stage aspect (9:16 bar is ~23
  // tall visually, not ~71).
  const bar = [scene([bg(), el({ id: 'bar', label: 'Director subject visual: bar',
    x: 30, y: 45, width: 40, height: 10, rotation: 90 })])];
  assert.match(summaryText(bar), /rot90 vis\[47,14,6,71\]/);
  assert.match(summaryText(bar, undefined, 9 / 16), /rot90 vis\[\d+,\d+,\d+,23\]/);
  const [obs] = observeScenes(bar);
  assert.equal(obs.layers[1].rotation, 90);
  assert.deepEqual(obs.layers[1].visual, [47, 14, 6, 71]);
  // Unrotated layers gain no suffix — prompt stays compact.
  assert.doesNotMatch(summaryText(centred), /rot|vis\[/);
  assert.equal(observeScenes(centred)[0].layers[1].visual, null);
});

test('owner verdict: agent typography size uses the visible 8-240 range, summary shows fs, bigger scales glyphs', () => {
  // Generation makes 10px rules, 76-128px headlines and a 230px
  // question mark, and her typed Inspector field accepts 8-240,
  // but the agent validator rejected everything outside 14-160,
  // the summary hid the current size, the prompt never listed
  // fontSize, "make the headline bigger" grew only the box, and
  // "set the headline font size to 200px" was not understood.
  const scenes = [scene([bg(), el(),
    el({ id: 'head', type: 'heading', label: 'Director headline', text: 'Why?',
      x: 10, y: 8, width: 80, height: 16, fontSize: 100, zIndex: 20 })])];
  for (const fs of [8, 10, 12.5, 69.92, 200, 230, 240])
    assert.equal(validateActions(scenes, [
      { kind: 'set-typography', scene: 0, layer: 'head', fontSize: fs }]).actions.length, 1, `fs ${fs}`);
  for (const fs of [7, 241, Number.NaN, Number.POSITIVE_INFINITY])
    assert.equal(validateActions(scenes, [
      { kind: 'set-typography', scene: 0, layer: 'head', fontSize: fs }]).actions.length, 0, `fs ${fs}`);
  // Summary shows fs on typography only; objects stay compact.
  assert.match(summaryText(scenes), /"Director headline" heading \[10,8,80,16\] z20 fs100/);
  assert.equal(observeScenes(scenes)[0].layers[1].fontSize, null);
  assert.equal(observeScenes(scenes)[0].layers[2].fontSize, 100);
  // Explicit command lands exact; past the end clamps like her
  // typed field instead of refusing.
  const set = runAgentCommand(scenes, 'set the headline font size to 200px');
  assert.equal(set.scenes[0].elements[2].fontSize, 200);
  const clamped = runAgentCommand(scenes, 'make the text 400px');
  assert.equal(clamped.scenes[0].elements[2].fontSize, 240);
  // Bigger/smaller on type scales the letters, box untouched.
  const bigger = runAgentCommand(scenes, 'make the headline bigger');
  assert.equal(bigger.scenes[0].elements[2].fontSize, 120);
  assert.equal(bigger.scenes[0].elements[2].width, 80);
  const smaller = runAgentCommand(scenes, 'make the headline smaller');
  assert.equal(smaller.scenes[0].elements[2].fontSize, 80);
  // Object bigger still resizes the box, as before.
  const boat = runAgentCommand(scenes, 'make the boat bigger');
  assert.ok(boat.scenes[0].elements[1].width > 52);
  // Her manual headline is still never touched.
  const mine = [scene([bg(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Mine', fontSize: 100, manualEdit: true })])];
  assert.equal(runAgentCommand(mine, 'make the headline bigger').actions.length, 0);
  assert.equal(runAgentCommand(mine, 'set the headline font size to 200px').actions.length, 0);
});

test('owner verdict: agent motion timing uses the visible ranges, summary shows tempo, slower retimes', () => {
  // Her typed Inspector fields accept entrance 0.18-2.5s, loop
  // speed 0.25-2.5x and exit 0.2s-40% of scene, but set-motion
  // carried no loopSpeed/exitDuration at all (proposals were
  // silently dropped), animDuration was unvalidated (negative
  // and NaN stored straight onto the layer), the summary hid
  // current motion/tempo, the prompt never listed the timing
  // fields, and "make the boat motion slower" was not understood.
  const boat = el({ animation: 'slide-up', animDuration: 0.55,
    loopAnimation: 'float', loopSpeed: 0.35,
    exitAnimation: 'fade-out', exitDuration: 0.45 });
  const scenes = [scene([bg(), boat])];
  const ok = validateActions(scenes, [{ kind: 'set-motion', scene: 0,
    layer: 'boat', animDuration: 0.18, loopSpeed: 0.25, exitDuration: 2 }]);
  assert.equal(ok.actions.length, 1);
  const applied = applyActions(scenes, ok.actions).scenes[0].elements[1];
  assert.equal(applied.animDuration, 0.18);
  assert.equal(applied.loopSpeed, 0.25);
  assert.equal(applied.exitDuration, 2);
  assert.ok(applied.manualFields?.includes('loopSpeed'));
  assert.ok(applied.manualFields?.includes('exitDuration'));
  for (const bad of [
    { animDuration: -5 }, { animDuration: 0.05 }, { animDuration: 2.6 },
    { animDuration: Number.NaN }, { delay: Number.NaN },
    { loopSpeed: 0.1 }, { loopSpeed: 3 }, { loopSpeed: Number.NaN },
    { exitDuration: 0.1 }, { exitDuration: 2.1 }, { exitDuration: Number.NaN },
  ])
    assert.equal(validateActions(scenes, [
      { kind: 'set-motion', scene: 0, layer: 'boat', ...bad }]).actions.length,
      0, JSON.stringify(bad));
  // Summary shows current motion + tempo on objects, not on BG.
  assert.match(summaryText(scenes),
    /slide-up\/float\/fade-out in0\.55 ls0\.35 out0\.45/);
  assert.equal(observeScenes(scenes)[0].layers[0].motion, null);
  // Slower/faster scale the living loop from its current speed.
  const slower = runAgentCommand(scenes, 'make the boat motion slower');
  assert.equal(slower.scenes[0].elements[1].loopSpeed, 0.25); // 0.35x0.7, floored
  const faster = runAgentCommand(scenes, 'make the boat motion faster');
  assert.equal(faster.scenes[0].elements[1].loopSpeed, 0.49);
  // Explicit numbers land exact; past the end clamps like her
  // typed fields instead of refusing.
  assert.equal(runAgentCommand(scenes,
    'set the boat loop speed to 0.3').scenes[0].elements[1].loopSpeed, 0.3);
  assert.equal(runAgentCommand(scenes,
    'set the boat loop speed to 9').scenes[0].elements[1].loopSpeed, 2.5);
  assert.equal(runAgentCommand(scenes,
    'set the boat entrance duration 1.2s').scenes[0].elements[1].animDuration, 1.2);
  assert.equal(runAgentCommand(scenes,
    'set the boat exit duration 0.7s').scenes[0].elements[1].exitDuration, 0.7);
  // No loop: slower stretches the entrance instead.
  const still = [scene([bg(), el({ loopAnimation: 'none', animDuration: 0.5 })])];
  assert.equal(runAgentCommand(still,
    'make the boat motion slower').scenes[0].elements[1].animDuration, 0.65);
  // Corrupted stored timing is named by the checker; her manual
  // layer with the same values is never summoned against.
  const broken = [scene([bg(), el({ animDuration: -5 })])];
  assert.ok(checkScenes(broken).some(i => i.code === 'motion-timing'));
  const mine = [scene([bg(), el({ animDuration: -5, manualEdit: true })])];
  assert.ok(!checkScenes(mine).some(i => i.code === 'motion-timing'));
  // Her manual layer is still never retimed by command.
  const manual = [scene([bg(), el({ manualEdit: true, loopAnimation: 'float', loopSpeed: 0.35 })])];
  assert.equal(runAgentCommand(manual, 'make the boat motion slower').actions.length, 0);
});

test('owner verdict: agent rotation/opacity use the hand judgement, summary shows opacity, rotate command lands', () => {
  // Her typed Inspector fields wrap rotation into -180..180
  // and set opacity 0-100% exactly, but the agent had no
  // rotation/opacity action at all: "rotate the boat 15
  // degrees" and "make the boat opacity 50%" were "not
  // understood", a model set-rotation was an unknown kind,
  // and the summary showed rot with no way to change it.
  const scenes = [scene([bg(), el({ x: 70, y: 10, width: 20, height: 20, opacity: 0.5 })])];
  const ok = validateActions(scenes, [
    { kind: 'set-transform', scene: 0, layer: 'boat', rotation: 270, opacity: 0.25 },
    { kind: 'set-rotation', scene: 0, layer: 'boat', rotation: -12.5 },
    { kind: 'set-opacity', scene: 0, layer: 'boat', opacity: 1 },
  ]);
  assert.equal(ok.actions.length, 3);
  const applied = applyActions(scenes, [ok.actions[0]]).scenes[0].elements[1];
  assert.equal(applied.rotation, -90); // 270 wraps, typed-field judgement
  assert.equal(applied.opacity, 0.25);
  assert.ok(applied.manualFields?.includes('rotation'));
  assert.ok(applied.manualFields?.includes('opacity'));
  for (const bad of [
    { rotation: Number.NaN }, { rotation: Infinity },
    { opacity: 1.5 }, { opacity: -0.1 }, { opacity: Number.NaN }, {},
  ])
    assert.equal(validateActions(scenes, [
      { kind: 'set-transform', scene: 0, layer: 'boat', ...bad }]).actions.length,
      0, JSON.stringify(bad));
  // Background never rotates/fades by agent; manual untouched.
  assert.equal(validateActions(scenes, [
    { kind: 'set-transform', scene: 0, layer: 'bg', rotation: 15 }]).actions.length, 0);
  const manual = [scene([bg(), el({ manualEdit: true })])];
  assert.equal(runAgentCommand(manual, 'rotate the boat 15 degrees').actions.length, 0);
  assert.equal(runAgentCommand(scenes, 'rotate the background 15 degrees').actions.length, 0);
  // Centre held; a bleed layer turns without bleeding further.
  const bleed = [scene([bg(), el({ x: 82, y: 30, width: 20, height: 20 })])];
  const turned = runAgentCommand(bleed, 'rotate the boat 45 degrees').scenes[0].elements[1];
  assert.equal(turned.rotation, 45);
  assert.ok(Math.abs(turned.x - 80.96) < 0.02, `x=${turned.x}`);
  // A covering effect layer scales up so corners stay covered.
  const effect = [scene([bg(), el({ id: 'fx', label: 'Director background effect',
    x: -1.5, y: -1.5, width: 103, height: 103 })])];
  const fx = validateActions(effect, [
    { kind: 'set-transform', scene: 0, layer: 'fx', rotation: 10 }]);
  assert.equal(fx.actions.length, 1);
  const fxApplied = applyActions(effect, fx.actions).scenes[0].elements[1];
  assert.ok(fxApplied.width > 103 && fxApplied.height > 103);
  assert.ok(Math.abs(fxApplied.x + fxApplied.width / 2 - 50) < 0.02);
  // Commands: absolute, by/left relative, straighten, opacity
  // percent/fraction/clamp; no number refused, never guessed.
  assert.equal(runAgentCommand(scenes,
    'rotate the boat 15 degrees').scenes[0].elements[1].rotation, 15);
  assert.equal(runAgentCommand(scenes,
    'tilt the boat -12.5 degrees').scenes[0].elements[1].rotation, -12.5);
  const tilted = [scene([bg(), el({ x: 40, y: 30, width: 20, height: 20, rotation: 10 })])];
  assert.equal(runAgentCommand(tilted,
    'rotate the boat by 15 degrees').scenes[0].elements[1].rotation, 25);
  assert.equal(runAgentCommand(tilted,
    'rotate the boat left 15 degrees').scenes[0].elements[1].rotation, -5);
  assert.equal(runAgentCommand(tilted,
    'straighten the boat').scenes[0].elements[1].rotation, 0);
  assert.equal(runAgentCommand(scenes,
    'make the boat opacity 50%').scenes[0].elements[1].opacity, 0.5);
  assert.equal(runAgentCommand(scenes,
    'set the boat opacity to 0.25').scenes[0].elements[1].opacity, 0.25);
  assert.equal(runAgentCommand(scenes,
    'make the boat opacity 150%').scenes[0].elements[1].opacity, 1);
  assert.equal(parseCommand('rotate the boat', scenes).actions.length, 0);
  assert.equal(parseCommand('make the boat more transparent', scenes).actions.length, 0);
  // Spin is still the living loop, not a static rotation.
  assert.equal(runAgentCommand(scenes,
    'spin the boat').scenes[0].elements[1].loopAnimation, 'spin-slow');
  // Summary shows faded opacity; prompt lists the action.
  assert.match(summaryText(scenes), /op50/);
  assert.match(AGENT_SYSTEM_PROMPT, /set-transform\{scene,layer,rotation,opacity\}/);
  // Corrupted stored transform is named; hers never summoned.
  const broken = [scene([bg(), el({ opacity: 1.5 })])];
  assert.ok(checkScenes(broken).some(i => i.code === 'transform'));
  const brokenRot = [scene([bg(), el({ rotation: Number.NaN })])];
  assert.ok(checkScenes(brokenRot).some(i => i.code === 'transform'));
  const mine = [scene([bg(), el({ opacity: 1.5, manualEdit: true })])];
  assert.ok(!checkScenes(mine).some(i => i.code === 'transform'));
});

test('owner verdict: agent align lands the visual edge on the margin, corner and covering included', () => {
  // Her Inspector align buttons land the visual edge on the
  // 6/94 margin, but the agent could not align at all: "align
  // the boat left" was not understood, a model align-layer was
  // an unknown kind, and move-to-centre centred the raw box.
  const scenes = [scene([bg(), el({ x: 40, y: 40, width: 20, height: 20 })])];
  const left = runAgentCommand(scenes, 'align the boat left');
  assert.equal(left.scenes[0].elements[1].x, 6);
  assert.equal(left.scenes[0].elements[1].y, 40); // only its axis moves
  assert.ok(left.scenes[0].elements[1].manualEdit); // marked like a hand align
  assert.equal(runAgentCommand(scenes, 'align the boat to the right')
    .scenes[0].elements[1].x, 74);
  assert.equal(runAgentCommand(scenes, 'put the boat at the top')
    .scenes[0].elements[1].y, 6);
  assert.equal(runAgentCommand(scenes, 'align the boat bottom')
    .scenes[0].elements[1].y, 74);
  // One-axis centre centres only that axis; bare centre both.
  const off = [scene([bg(), el({ x: 10, y: 10, width: 20, height: 20 })])];
  const centreH = runAgentCommand(off, 'center the boat horizontally')
    .scenes[0].elements[1];
  assert.equal(centreH.x, 40);
  assert.equal(centreH.y, 10);
  const centreV = runAgentCommand(off, 'centre the boat vertically')
    .scenes[0].elements[1];
  assert.equal(centreV.x, 10);
  assert.equal(centreV.y, 40);
  const centred = runAgentCommand(off, 'move the boat to center')
    .scenes[0].elements[1];
  assert.equal(centred.x, 40);
  assert.equal(centred.y, 40);
  // A corner settles both axes, neither direction dropped.
  const corner = runAgentCommand(scenes, 'align the boat top left')
    .scenes[0].elements[1];
  assert.equal(corner.x, 6);
  assert.equal(corner.y, 6);
  assert.equal(runAgentCommand(scenes, 'boat বামে align করো')
    .scenes[0].elements[1].x, 6);
  assert.equal(parseCommand('align the boat', scenes).actions.length, 0);
  // Rotated: the visual edge she sees lands on the margin —
  // a 40x10 bar at 90° is a 5.63-wide strip, so align-left
  // puts its raw x at -11.19, not 6.
  const bar = [scene([bg(), el({ x: 30, y: 45, width: 40, height: 10, rotation: 90 })])];
  const barLeft = runAgentCommand(bar, 'align the boat left', 0, 16 / 9)
    .scenes[0].elements[1];
  assert.ok(Math.abs(barLeft.x - -11.19) < 0.02, `x=${barLeft.x}`);
  assert.equal(barLeft.y, 45);
  // Model proposals: same judgement, aliases included; a
  // contradictory or unknown mode is refused with a reason.
  const proposed = validateActions(scenes, [
    { kind: 'align-layer', scene: 0, layer: 'boat', mode: 'right' },
    { kind: 'align', scene: 0, layer: 'boat', alignment: 'left+top' },
    { kind: 'align-layer', scene: 0, layer: 'boat', mode: 'diagonal' },
    { kind: 'align-layer', scene: 0, layer: 'boat', mode: 'left+right' },
  ]);
  assert.equal(proposed.actions.length, 2);
  assert.equal(proposed.rejected.length, 2);
  // Background never aligns; hers is never touched.
  assert.equal(runAgentCommand(scenes, 'align the background left').actions.length, 0);
  const manual = [scene([bg(), el({ manualEdit: true })])];
  assert.equal(runAgentCommand(manual, 'align the boat left').actions.length, 0);
  // A bleed layer aligns its sent axis without being refused
  // for the other axis's bleed, which align does not touch.
  const bleed = [scene([bg(), el({ x: 82, y: -4, width: 20, height: 20 })])];
  const bleedLeft = runAgentCommand(bleed, 'align the boat left')
    .scenes[0].elements[1];
  assert.equal(bleedLeft.x, 6);
  assert.equal(bleedLeft.y, -4);
  // A rotated covering effect at its exact covering size
  // rests under align-left instead of baring a corner.
  const effect = [scene([bg(), el({ id: 'fx', label: 'Director background effect',
    x: -21.31, y: -21.31, width: 142.61, height: 142.61, rotation: 15 })])];
  const fx = validateActions(effect, [
    { kind: 'align-layer', scene: 0, layer: 'fx', mode: 'left' }], { aspect: 16 / 9 });
  assert.equal(fx.actions.length, 1);
  const fxApplied = applyActions(effect, fx.actions).scenes[0].elements[1];
  assert.ok(Math.abs(fxApplied.x - -21.31) < 0.02, `x=${fxApplied.x}`);
  assert.equal(fxApplied.y, -21.31);
  // Prompt lists the action so Qwen can propose it.
  assert.match(AGENT_SYSTEM_PROMPT, /align-layer\{scene,layer,mode\}/);
});

test('owner verdict: agent distribute equalises visual gaps, outer edges held, setting and type never spread', () => {
  // "Spread the objects evenly" was not understood at all and a
  // model distribute-layers was an unknown kind, so evening a
  // row meant hand-dragging every object. Equal gaps between
  // the boxes she sees, outer edges where they stand.
  const row = [scene([bg(),
    el({ id: 'boat', x: 6, y: 40, width: 20, height: 20 }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 30, y: 42, width: 20, height: 20 }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      x: 74, y: 38, width: 20, height: 20 }),
    el({ id: 'band', label: 'Sentence illustration / river / Foreground and people / Riverbank reed',
      x: 6, y: 82, width: 93, height: 14 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 8, width: 60, height: 12 }),
  ])];
  const spread = runAgentCommand(row, 'spread the objects evenly horizontally');
  assert.equal(spread.actions.length, 1);
  const byId = Object.fromEntries(spread.scenes[0].elements.map(e => [e.id, e]));
  assert.equal(byId.boat.x, 6); // outer edges held
  assert.equal(byId.house.x, 40); // gaps 14 and 14
  assert.equal(byId.tree.x, 74);
  assert.equal(byId.house.y, 42); // other axis untouched
  assert.equal(byId.band.x, 6); // setting band never spread
  assert.equal(byId.head.x, 20); // typography never spread
  assert.ok(byId.house.manualEdit); // marked like a hand move
  assert.equal(runAgentCommand(row, 'objects গুলো সমান দূরত্বে সাজাও')
    .scenes[0].elements.find(e => e.id === 'house')!.x, 40);
  // Vertical column, axis inferred from the column they form.
  const column = [scene([bg(),
    el({ id: 'a', label: 'Director subject visual: apple', x: 40, y: 6, width: 20, height: 20 }),
    el({ id: 'b', label: 'Director subject visual: basket', x: 42, y: 24, width: 20, height: 20 }),
    el({ id: 'c', label: 'Director subject visual: candle', x: 38, y: 74, width: 20, height: 20 }),
  ])];
  const vertical = runAgentCommand(column, 'distribute the objects evenly');
  const colById = Object.fromEntries(vertical.scenes[0].elements.map(e => [e.id, e]));
  assert.equal(colById.a.y, 6);
  assert.equal(colById.b.y, 40);
  assert.equal(colById.c.y, 74);
  assert.equal(colById.b.x, 42);
  // Rotated: gaps are between visual boxes, not raw boxes — a
  // 40x10 bar at 90 degrees is a 5.63-wide strip on stage.
  const rotated = [scene([bg(),
    el({ id: 'boat', x: 6, y: 40, width: 20, height: 20 }),
    el({ id: 'bar', label: 'Director subject visual: pole',
      x: 24, y: 45, width: 40, height: 10, rotation: 90 }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      x: 74, y: 40, width: 20, height: 20 }),
  ])];
  const rotSpread = runAgentCommand(rotated,
    'spread the objects evenly horizontally', 0, 16 / 9);
  const bar = rotSpread.scenes[0].elements.find(e => e.id === 'bar')!;
  // Span 6..94, visual widths 20 + 5.625 + 20, gap 21.1875:
  // strip starts at 47.19, so raw x = 47.19 + 2.81 - 20.
  assert.ok(Math.abs(bar.x - 30) < 0.02, `x=${bar.x}`);
  assert.equal(bar.y, 45);
  // Named subset spreads only those; one named object is
  // refused, never silently widened to everything.
  const subset = runAgentCommand(row,
    'distribute the boat, lighthouse and tree evenly');
  assert.equal(subset.actions.length, 1);
  assert.equal(runAgentCommand(row, 'distribute the boat evenly')
    .actions.length, 0);
  // Model proposals: same judgement, alias included; manual,
  // typography and unknown layers refused with reasons.
  const proposed = validateActions(row, [
    { kind: 'distribute-layers', scene: 0, axis: 'horizontal' },
    { kind: 'distribute', scene: 0, axis: 'diagonal' },
    { kind: 'distribute-layers', scene: 0, axis: 'horizontal',
      layers: ['boat', 'head', 'tree'] },
    { kind: 'distribute-layers', scene: 0, axis: 'horizontal',
      layers: ['boat', 'ghost', 'tree'] },
  ]);
  assert.equal(proposed.actions.length, 1);
  assert.equal(proposed.rejected.length, 3);
  const manual = [scene([bg(),
    el({ id: 'boat', x: 6, y: 40, width: 20, height: 20, manualEdit: true }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 30, y: 40, width: 20, height: 20 }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      x: 74, y: 40, width: 20, height: 20 }),
  ])];
  // Hers is left out of the default spread (2 left: refused),
  // and naming her layer is refused outright.
  assert.equal(runAgentCommand(manual, 'spread the objects evenly')
    .actions.length, 0);
  assert.equal(validateActions(manual, [
    { kind: 'distribute-layers', scene: 0, axis: 'horizontal',
      layers: ['boat', 'house', 'tree'] }]).actions.length, 0);
  // Too wide for the span: refused, never overlapped or shrunk.
  const crowded = [scene([bg(),
    el({ id: 'a', label: 'Director subject visual: apple', x: 6, y: 40, width: 30, height: 20 }),
    el({ id: 'b', label: 'Director subject visual: basket', x: 34, y: 40, width: 30, height: 20 }),
    el({ id: 'c', label: 'Director subject visual: candle', x: 64, y: 40, width: 30, height: 20 }),
  ])];
  const refused = runAgentCommand(crowded, 'spread the objects evenly horizontally');
  assert.equal(refused.actions.length, 0);
  assert.match(refused.rejected[0].reason, /overlap/);
  // Prompt lists the action so Qwen can propose it.
  assert.match(AGENT_SYSTEM_PROMPT, /distribute-layers\{scene,axis,layers\?\}/);
});

test('owner verdict: align all objects means objects, named pair both move', () => {
  // "Align all objects left" also aligned the headline and the
  // background effect, proposed the setting band and the locked
  // layer just to refuse them, and "align the boat and
  // lighthouse left" moved only the boat.
  const row = [scene([bg(),
    el({ id: 'boat', x: 30, y: 40, width: 20, height: 20 }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 55, y: 42, width: 20, height: 20 }),
    el({ id: 'band', label: 'Sentence illustration / river / Foreground and people / Riverbank reed',
      x: 3, y: 82, width: 93, height: 14 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 8, width: 60, height: 12 }),
    el({ id: 'fx', label: 'Director background effect',
      x: -2, y: -2, width: 104, height: 104 }),
    el({ id: 'mine', label: 'Director subject visual: jar',
      x: 70, y: 40, width: 20, height: 20, manualEdit: true }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      x: 10, y: 60, width: 20, height: 20, locked: true }),
  ])];
  const byId = (r: ReturnType<typeof runAgentCommand>) =>
    Object.fromEntries(r.scenes[0].elements.map(e => [e.id, e]));
  const objects = runAgentCommand(row, 'align all objects left');
  assert.equal(objects.actions.length, 2);
  assert.equal(objects.rejected.length, 0);
  assert.equal(byId(objects).boat.x, 6);
  assert.equal(byId(objects).house.x, 6);
  assert.equal(byId(objects).head.x, 20); // typography is not an object
  assert.equal(byId(objects).band.x, 3); // setting ground never stacks
  assert.equal(byId(objects).fx.x, -2); // effect never stacks
  assert.equal(byId(objects).mine.x, 70); // hers untouched
  assert.equal(byId(objects).lock.x, 10); // locked left out, not refused
  assert.equal(byId(runAgentCommand(row, 'সব object বামে align করো')).head.x, 20);
  // "Everything" may take typography, still never setting ground.
  const everything = runAgentCommand(row, 'align everything left');
  assert.equal(everything.actions.length, 3);
  assert.equal(byId(everything).head.x, 6);
  assert.equal(byId(everything).band.x, 3);
  assert.equal(byId(everything).fx.x, -2);
  // A named pair aligns both, headline named by its role word too;
  // a single name still aligns only that one.
  const pair = runAgentCommand(row, 'align the boat and lighthouse left');
  assert.equal(pair.actions.length, 2);
  assert.equal(byId(pair).house.x, 6);
  assert.equal(byId(pair).head.x, 20);
  const withHead = runAgentCommand(row, 'align the boat and headline left');
  assert.equal(withHead.actions.length, 2);
  assert.equal(byId(withHead).head.x, 6);
  assert.equal(byId(withHead).house.x, 55);
  const single = runAgentCommand(row, 'align the boat left');
  assert.equal(single.actions.length, 1);
  assert.equal(byId(single).house.x, 55);
});

test('owner verdict: every layer command targets all objects and named pairs, explicit edits are not repair', () => {
  // Align learned targeting first; the other commands had not:
  // "move/make bigger/rotate/remove the boat and lighthouse"
  // touched only the boat, and "move all objects left",
  // "remove all objects" (the "move" inside remove) and "make
  // all objects motion slower" were swallowed by repair, which
  // put motion on the setting band/effect and refused the
  // locked layer instead of doing the edit she asked for.
  const row = [scene([bg(),
    el({ id: 'boat', x: 30, y: 40, width: 20, height: 20 }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 55, y: 42, width: 20, height: 20 }),
    el({ id: 'band', label: 'Sentence illustration / river / Foreground and people / Riverbank reed',
      x: 3, y: 82, width: 93, height: 14 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 8, width: 60, height: 12 }),
    el({ id: 'fx', label: 'Director background effect',
      x: -2, y: -2, width: 104, height: 104 }),
    el({ id: 'mine', label: 'Director subject visual: jar',
      x: 70, y: 40, width: 20, height: 20, manualEdit: true }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      x: 10, y: 60, width: 20, height: 20, locked: true }),
  ])];
  const byId = (r: ReturnType<typeof runAgentCommand>) =>
    Object.fromEntries(r.scenes[0].elements.map(e => [e.id, e]));
  // Move: pair and all-objects move both objects only;
  // everything may take typography, never setting ground.
  for (const cmd of ['move all objects left',
                     'move the boat and lighthouse left',
                     'সব object বামে সরাও']) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.actions.length, 2, cmd);
    assert.equal(r.rejected.length, 0, cmd);
    assert.equal(byId(r).boat.x, 20, cmd);
    assert.equal(byId(r).house.x, 45, cmd);
    assert.equal(byId(r).head.x, 20, cmd);
    assert.equal(byId(r).band.x, 3, cmd);
    assert.equal(byId(r).fx.x, -2, cmd);
    assert.equal(byId(r).mine.x, 70, cmd);
    assert.equal(byId(r).lock.x, 10, cmd);
  }
  assert.equal(byId(runAgentCommand(row, 'move everything left')).head.x, 10);
  // Resize / rotate / tempo: pair and all-objects alike.
  const bigger = runAgentCommand(row, 'make all objects bigger');
  assert.equal(bigger.actions.length, 2);
  assert.equal(byId(bigger).house.width, 24);
  assert.equal(byId(bigger).head.width, 60);
  const pairBigger = runAgentCommand(row, 'make the boat and lighthouse bigger');
  assert.equal(pairBigger.actions.length, 2);
  const rotated = runAgentCommand(row, 'rotate the boat and lighthouse 15 degrees');
  assert.equal(rotated.actions.length, 2);
  assert.equal(byId(rotated).house.rotation, 15);
  assert.equal(byId(rotated).head.rotation ?? 0, 0);
  const slower = runAgentCommand(row, 'make all objects motion slower');
  assert.equal(slower.actions.length, 2);
  assert.equal(slower.rejected.length, 0);
  assert.ok(slower.actions.every(a => a.kind === 'set-motion'));
  // Remove: pair and all-objects remove both, setting/type/
  // hers/locked stay; an unnamed remove is still refused.
  for (const cmd of ['remove the boat and lighthouse', 'remove all objects']) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.actions.length, 2, cmd);
    assert.deepEqual(r.scenes[0].elements.map(e => e.id),
      ['bg', 'band', 'head', 'fx', 'mine', 'lock'], cmd);
  }
  assert.equal(runAgentCommand(row, 'remove it').actions.length, 0);
  // Repair still repairs: animate-all gives living motion to
  // the objects only, no band/effect motion, no locked refusal.
  const animate = runAgentCommand(row, 'animate all objects');
  assert.equal(animate.actions.length, 2);
  assert.equal(animate.rejected.length, 0);
  assert.ok(animate.actions.every(a =>
    a.kind === 'set-motion' && (a.layer === 'boat' || a.layer === 'house')));
  // Single-name commands still touch only that layer.
  const single = runAgentCommand(row, 'move the boat left');
  assert.equal(single.actions.length, 1);
  assert.equal(byId(single).house.x, 55);
});

test('owner verdict: agent restack steps paint order, front/back and relative land, locked and hers never crossed', () => {
  // Covering order was hand-only: "bring the boat forward",
  // "send the headline to back", "put the boat behind the
  // headline" and "boat সামনে আনো" were not understood, and a
  // model restack proposal was an unknown action kind — while
  // align/distribute on the same layers already worked.
  const stack = [scene([bg(),
    el({ id: 'boat', x: 30, y: 40, width: 20, height: 20, zIndex: 10 }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 55, y: 42, width: 20, height: 20, zIndex: 11 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 8, width: 60, height: 12, zIndex: 20 }),
  ])];
  const paint = (r: ReturnType<typeof runAgentCommand>) =>
    [...r.scenes[0].elements]
      .sort((a, b) => a.zIndex - b.zIndex).map(e => e.id);
  const byId = (r: ReturnType<typeof runAgentCommand>) =>
    Object.fromEntries(r.scenes[0].elements.map(e => [e.id, e]));
  // One step crosses exactly one neighbour, neighbour untouched.
  const fwd = runAgentCommand(stack, 'bring the boat forward');
  assert.deepEqual(paint(fwd), ['bg', 'house', 'boat', 'head']);
  assert.equal(byId(fwd).house, stack[0].elements[2]);
  assert.ok(byId(fwd).boat.manualFields?.includes('zIndex'));
  assert.equal(byId(fwd).boat.agentEdited, true);
  const back1 = runAgentCommand(stack, 'send the lighthouse back');
  assert.deepEqual(paint(back1), ['bg', 'house', 'boat', 'head']);
  // Front crosses everything; back stops above the background.
  assert.deepEqual(paint(runAgentCommand(stack, 'bring the boat to front')),
    ['bg', 'house', 'head', 'boat']);
  assert.deepEqual(paint(runAgentCommand(stack, 'boat সামনে আনো')),
    ['bg', 'house', 'head', 'boat']);
  const toBack = runAgentCommand(stack, 'send the headline to back');
  assert.deepEqual(paint(toBack), ['bg', 'head', 'boat', 'house']);
  assert.ok(byId(toBack).head.zIndex > byId(toBack).bg.zIndex);
  assert.deepEqual(paint(runAgentCommand(stack, 'headline পেছনে পাঠাও')),
    ['bg', 'head', 'boat', 'house']);
  // Relative lands beside the named layer; already-there refused.
  assert.deepEqual(paint(runAgentCommand(stack,
    'put the boat in front of the lighthouse')),
    ['bg', 'house', 'boat', 'head']);
  assert.deepEqual(paint(runAgentCommand(stack,
    'put the headline behind the boat')),
    ['bg', 'head', 'boat', 'house']);
  const already = runAgentCommand(stack, 'put the boat behind the headline');
  assert.equal(already.actions.length, 0);
  assert.match(already.rejected[0].reason, /already behind/);
  assert.equal(runAgentCommand(stack, 'bring the headline to front')
    .actions.length, 0);
  assert.equal(runAgentCommand(stack, 'send the boat to back')
    .actions.length, 0);
  // Background never restacks; locked/hers are never crossed.
  assert.equal(validateActions(stack, [{ kind: 'restack-layer',
    scene: 0, layer: 'bg', direction: 'front' }]).actions.length, 0);
  const guarded = [scene([bg(),
    el({ id: 'boat', x: 30, y: 40, width: 20, height: 20, zIndex: 10 }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      x: 55, y: 42, width: 20, height: 20, zIndex: 11, locked: true }),
    el({ id: 'mine', label: 'Director subject visual: jar',
      x: 70, y: 40, width: 20, height: 20, zIndex: 12, manualEdit: true }),
  ])];
  const blocked = runAgentCommand(guarded, 'bring the boat forward');
  assert.equal(blocked.actions.length, 0);
  assert.match(blocked.rejected[0].reason, /locked/);
  assert.match(runAgentCommand(guarded, 'bring the boat to front')
    .rejected[0].reason, /never crossed/);
  // Equal-z type trio: one step swaps only the neighbours and
  // the fractional ranks keep that order under any array order
  // (regeneration rebuilds the array in generated order).
  const trio = [scene([bg(),
    el({ id: 'eyebrow', type: 'body', label: 'Director eyebrow',
      x: 20, y: 4, width: 40, height: 6, zIndex: 20 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 12, width: 60, height: 12, zIndex: 20 }),
    el({ id: 'body', type: 'body', label: 'Director body',
      x: 20, y: 28, width: 60, height: 10, zIndex: 20 }),
  ])];
  const stepped = runAgentCommand(trio, 'bring the eyebrow forward');
  assert.equal(stepped.actions.length, 1);
  const byZ = [...stepped.scenes[0].elements].reverse()
    .sort((a, b) => a.zIndex - b.zIndex).map(e => e.id);
  assert.deepEqual(byZ, ['bg', 'head', 'eyebrow', 'body']);
  // A named pair restacks as a block, relative order kept.
  const pairFwd = runAgentCommand(stack,
    'bring the boat and lighthouse forward');
  assert.equal(pairFwd.actions.length, 2);
  assert.deepEqual(paint(pairFwd), ['bg', 'head', 'boat', 'house']);
  assert.deepEqual(paint(runAgentCommand(stack,
    'bring all objects to front')), ['bg', 'head', 'boat', 'house']);
  assert.deepEqual(paint(runAgentCommand(stack,
    'send all objects to back')), ['bg', 'boat', 'house', 'head']);
  // Model proposal + alias validate; bad direction refused.
  assert.equal(validateActions(stack, [{ kind: 'bring-forward',
    scene: 0, layer: 'boat', direction: 'forward' }]).actions.length, 1);
  assert.equal(validateActions(stack, [{ kind: 'restack-layer',
    scene: 0, layer: 'boat', direction: 'sideways' }]).actions.length, 0);
  // Summary shows z so Qwen can see what covers what; prompt
  // lists the action; checker names a broken z.
  assert.match(summaryText(stack), /z10/);
  assert.match(AGENT_SYSTEM_PROMPT,
    /restack-layer\{scene,layer,direction,relativeTo\?\}/);
  const broken = [scene([bg(), el({ zIndex: NaN })])];
  assert.ok(checkScenes(broken).some(i => i.code === 'layer-order'));
  const repaired = validateActions(broken, [{ kind: 'restack-layer',
    scene: 0, layer: 'boat', direction: 'front' }]);
  assert.equal(repaired.actions.length, 1);
});

test('owner verdict: agent hide/show and lock/unlock use the hand toggle judgement, summary shows state', () => {
  // Eye/lock were hand-only: "hide the boat", "show the jar",
  // "lock the boat", "unlock the tree" and the Bengali forms
  // were not understood, a model proposal was an unknown
  // kind, and the summary showed a hidden jar as present and
  // a locked tree as editable.
  const row = [scene([bg(),
    el({ x: 24, y: 30, width: 30, height: 30 }),
    el({ id: 'house', label: 'Director subject visual: lighthouse',
      x: 60, y: 30, width: 20, height: 20, zIndex: 11 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      x: 20, y: 8, width: 60, height: 12, zIndex: 20 }),
    el({ id: 'ghost', label: 'Director subject visual: jar',
      hidden: true, x: 10, y: 65, width: 15, height: 15, zIndex: 12 }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      locked: true, x: 75, y: 65, width: 15, height: 15, zIndex: 13 }),
    el({ id: 'mine', label: 'Director subject visual: note',
      manualEdit: true, x: 40, y: 65, width: 15, height: 15, zIndex: 14 }),
  ])];
  const byId = (r: ReturnType<typeof runAgentCommand>) =>
    Object.fromEntries(r.scenes[0].elements.map(e => [e.id, e]));
  // Single named layer, field-marked like her hand toggle so
  // regeneration keeps the state without freezing the layer.
  const hid = runAgentCommand(row, 'hide the boat');
  assert.equal(byId(hid).boat.hidden, true);
  assert.deepEqual(byId(hid).boat.manualFields, ['hidden']);
  assert.equal(byId(hid).boat.agentEdited, true);
  assert.equal(byId(runAgentCommand(row, 'boat লুকাও')).boat.hidden, true);
  assert.equal(byId(runAgentCommand(row, 'show the jar')).ghost.hidden, false);
  assert.equal(byId(runAgentCommand(row, 'jar দেখাও')).ghost.hidden, false);
  const locked = runAgentCommand(row, 'lock the boat');
  assert.equal(byId(locked).boat.locked, true);
  assert.deepEqual(byId(locked).boat.manualFields, ['locked']);
  assert.equal(byId(runAgentCommand(row, 'boat লক করো')).boat.locked, true);
  // Unlock reaches the locked layer (the locked guard must
  // not block its own undo); a locked layer then edits again.
  const unlocked = runAgentCommand(locked.scenes, 'unlock the boat');
  assert.equal(byId(unlocked).boat.locked, false);
  assert.equal(runAgentCommand(locked.scenes, 'move the boat left')
    .actions.length, 0);
  assert.equal(runAgentCommand(unlocked.scenes, 'move the boat left')
    .actions.length, 1);
  assert.equal(byId(runAgentCommand(row, 'tree আনলক করো')).lock.locked, false);
  // Pair and all-objects: objects only, already-in-state and
  // hers left out silently, hidden/locked reached when the
  // command is show/unlock; everything adds the headline.
  const pair = runAgentCommand(row, 'lock the boat and lighthouse');
  assert.equal(pair.actions.length, 2);
  assert.equal(byId(pair).head.locked, undefined);
  const hideAll = runAgentCommand(row, 'hide all objects');
  assert.deepEqual(hideAll.actions.map(a =>
    a.kind === 'set-layer-state' ? a.layer : a.kind),
    ['boat', 'house', 'lock']);
  assert.equal(byId(hideAll).head.hidden, undefined);
  assert.equal(byId(hideAll).mine.hidden, undefined);
  assert.deepEqual(runAgentCommand(row, 'show all objects')
    .actions.map(a => a.kind === 'set-layer-state' ? a.layer : a.kind),
    ['ghost']);
  assert.deepEqual(runAgentCommand(row, 'unlock all objects')
    .actions.map(a => a.kind === 'set-layer-state' ? a.layer : a.kind),
    ['lock']);
  assert.equal(runAgentCommand(row, 'hide everything').actions.length, 4);
  // Already in the asked state, hers, and hiding the
  // background are refused with reasons, never re-set.
  for (const [cmd, reason] of [
    ['hide the jar', /already hidden/],
    ['show the boat', /already visible/],
    ['lock the tree', /already locked/],
    ['unlock the boat', /already unlocked/],
    ['hide the note', /manual/],
    ['hide the background', /never hidden/],
  ] as const) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.actions.length, 0, cmd);
    assert.match(r.rejected[0].reason, reason, cmd);
  }
  // Quoted headline is typography, not a show command.
  assert.equal(runAgentCommand(row, 'show the headline "No Bridge"')
    .actions[0]?.kind, 'set-typography');
  // Model proposal + aliases validate; bad state refused.
  assert.equal(validateActions(row, [{ kind: 'hide-layer',
    scene: 0, layer: 'boat' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-layer-state',
    scene: 0, layer: 'boat', visible: false }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-layer-state',
    scene: 0, layer: 'boat', hidden: 'yes' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-layer-state',
    scene: 0, layer: 'boat' }]).actions.length, 0);
  // Summary shows state so Qwen can see it; prompt lists the
  // action; checker names broken state and a bare frame, and
  // a deliberately hidden object is a choice, not a fault.
  assert.match(summaryText(row), /HIDDEN/);
  assert.match(summaryText(row), /LOCKED/);
  assert.match(AGENT_SYSTEM_PROMPT,
    /set-layer-state\{scene,layer,hidden,locked\}/);
  const chosen = [scene([bg(), el({ hidden: true,
    manualFields: ['hidden'] })])];
  assert.ok(!checkScenes(chosen).some(i => i.code === 'no-object-layer'));
  const unmarked = [scene([bg(), el({ hidden: true })])];
  assert.ok(checkScenes(unmarked).some(i => i.code === 'no-object-layer'));
  const bare = [scene([el({ ...bg(), hidden: true }), el()])];
  assert.ok(checkScenes(bare).some(i => i.code === 'background-hidden'));
  const corrupt = [scene([bg(),
    el({ hidden: 'yes' as unknown as boolean })])];
  assert.ok(checkScenes(corrupt).some(i => i.code === 'layer-state'));
});

test('owner verdict: agent duplicate copies offset on top, scene duration command lands, hers never touched', () => {
  const row = [scene([bg(), el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 60, width: 20, zIndex: 11 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'Old', x: 20, y: 8, width: 40, height: 12, zIndex: 20 }),
    el({ id: 'mine', label: 'My note', x: 70, y: 70, width: 20,
      height: 10, manualEdit: true, zIndex: 21 }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      x: 5, y: 60, width: 15, height: 30, locked: true, zIndex: 9 })])];
  // Named copy lands offset (+4/+4) on top; original untouched;
  // copy is agent work preserved across regeneration.
  const dup = runAgentCommand(row, 'duplicate the boat');
  assert.equal(dup.actions.length, 1);
  const copy = dup.scenes[0].elements.at(-1)!;
  assert.equal(copy.x, 28); assert.equal(copy.y, 34);
  assert.equal(copy.zIndex, 22);
  assert.notEqual(copy.id, 'boat');
  assert.equal(copy.manualAdded, true);
  assert.equal(copy.agentEdited, true);
  assert.equal(dup.scenes[0].elements[1].x, 24);
  assert.equal(row[0].elements.length, 6);
  // Bengali + pair + all-objects (headline/hers/locked left out).
  assert.equal(runAgentCommand(row, 'boat কপি করো').actions.length, 1);
  assert.equal(runAgentCommand(row, 'duplicate the boat and lighthouse')
    .actions.length, 2);
  const all = runAgentCommand(row, 'duplicate all objects');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer),
    ['boat', 'lamp']);
  // Near the frame edge the copy steps back, never under the
  // original and never past the frame.
  const edge = [scene([bg(), el({ x: 46, width: 52 })])];
  const edgeCopy = runAgentCommand(edge, 'copy the boat')
    .scenes[0].elements.at(-1)!;
  assert.equal(edgeCopy.x, 42);
  // Unnamed / scene copy refused, never guessed; manual,
  // locked and background refused with reasons.
  assert.equal(parseCommand('duplicate it', row).actions.length, 0);
  assert.equal(parseCommand('duplicate scene 1', row).actions.length, 0);
  assert.match(runAgentCommand(row, 'duplicate the background')
    .rejected[0].reason, /background/);
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'mine' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'lock' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'copy-layer',
    scene: 0, layer: 'boat' }]).actions.length, 1);
  assert.match(AGENT_SYSTEM_PROMPT, /duplicate-layer\{scene,layer,toScene\?\}/);
  // Duration command: exact, Bengali digits, relative by,
  // clamped to 1-12; no number refused; entrance duration is
  // motion tempo, not scene duration; hers never overridden.
  assert.equal(runAgentCommand(row, 'scene 1 duration 8 seconds')
    .scenes[0].duration, 8);
  assert.equal(runAgentCommand(row, 'scene 1 ৮ সেকেন্ড করো')
    .scenes[0].duration, 8);
  assert.equal(runAgentCommand(row, 'make scene 1 longer by 2 seconds')
    .scenes[0].duration, 7);
  assert.equal(runAgentCommand(row, 'shorten scene 1 by 2 seconds')
    .scenes[0].duration, 3);
  assert.equal(runAgentCommand(row, 'scene 1 duration 30 seconds')
    .scenes[0].duration, 12);
  assert.equal(parseCommand('make scene 1 longer', row).actions.length, 0);
  assert.equal(runAgentCommand(row, 'entrance duration 1.2s')
    .actions[0]?.kind, 'set-motion');
  const hers = [scene([bg(), el()], { manualFields: ['duration'] })];
  assert.equal(runAgentCommand(hers, 'scene 1 duration 8 seconds')
    .actions.length, 0);
});

test('owner verdict: agent arrival delay lands on the layer, never shrinks the scene', () => {
  const row = [scene([bg(), el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      delay: 1.2, zIndex: 11 }),
    el({ id: 'mine', label: 'My note', manualEdit: true, zIndex: 21 }),
    el({ id: 'lock', label: 'Director subject visual: tree',
      locked: true, zIndex: 9 })])];
  // Absolute forms land on that second; the scene keeps its
  // own duration (the old reading shrank the scene to 2s).
  const abs = runAgentCommand(row, 'boat delay 2 seconds');
  assert.equal(abs.scenes[0].elements[1].delay, 2);
  assert.equal(abs.scenes[0].duration, 5);
  assert.equal(runAgentCommand(row, 'make the boat appear at 1.5 seconds')
    .scenes[0].elements[1].delay, 1.5);
  assert.equal(runAgentCommand(row, 'scene 1 boat start delay 3')
    .scenes[0].elements[1].delay, 3);
  // Relative forms shift from where the layer stands, in
  // English and Bengali; a pair shift keeps spoken spacing.
  assert.equal(runAgentCommand(row, 'delay the boat by 1 second')
    .scenes[0].elements[1].delay, 1.4);
  assert.equal(runAgentCommand(row, 'boat ২ সেকেন্ড পরে আসুক')
    .scenes[0].elements[1].delay, 2.4);
  assert.equal(runAgentCommand(row, 'boat ১ সেকেন্ড দেরি করে আসুক')
    .scenes[0].elements[1].delay, 1.4);
  const pair = runAgentCommand(row,
    'delay the boat and lighthouse by 1 second');
  assert.equal(pair.scenes[0].elements[1].delay, 1.4);
  assert.equal(pair.scenes[0].elements[2].delay, 2.2);
  // Earlier shifts back and clamps at the scene start; a
  // late absolute clamps so entrance finishes before cut.
  assert.equal(runAgentCommand(row, 'boat 1 second earlier')
    .scenes[0].elements[1].delay, 0);
  assert.equal(runAgentCommand(row, 'boat delay 30 seconds')
    .scenes[0].elements[1].delay, 4.45);
  // No number refused, never guessed; scene duration and
  // entrance duration keep their own readings.
  assert.equal(parseCommand('make the boat come later', row)
    .actions.length, 0);
  assert.equal(parseCommand('boat পরে আসুক', row).actions.length, 0);
  assert.equal(runAgentCommand(row, 'scene 1 duration 8 seconds')
    .scenes[0].duration, 8);
  assert.equal(runAgentCommand(row, 'scene 1 ৮ সেকেন্ড করো')
    .scenes[0].duration, 8);
  // Hers, locked and background never delayed by agent.
  assert.equal(runAgentCommand(row, 'delay all objects by 1 second')
    .actions.length, 2);
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'mine', delay: 2 }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'lock', delay: 2 }]).actions.length, 0);
  assert.match(runAgentCommand(row, 'background delay 2 seconds')
    .rejected[0].reason, /background/);
  assert.match(AGENT_SYSTEM_PROMPT, /delay in set-motion is the layer start time/);
});

test('owner verdict: agent copy to another scene lands there, never in place or refused', () => {
  const row = [scene([bg(), el({ delay: 4.2, animDuration: 0.55,
      clipWindow: { start: 3.5, end: 4.8 },
      layerLink: { parentId: 'ghost', anchorX: 50, anchorY: 50,
        anchorRotation: 0 } }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 60, width: 20, zIndex: 11 }),
    el({ id: 'mine', label: 'My note', manualEdit: true, zIndex: 21 })]),
    scene([bg(), el({ id: 'jar', label: 'Director subject visual: jar',
      x: 60, width: 20, zIndex: 10 })],
      { id: 's2', caption: 'The jar sat by the well', duration: 3 })];
  // Target scene is the destination, not the source: copy
  // lands in scene 2 at the composed spot, on top there,
  // timing pulled inside its 3s, dead link dropped, source
  // scene untouched.
  const r = runAgentCommand(row, 'copy the boat to scene 2');
  assert.equal(r.actions.length, 1);
  assert.equal(r.scenes[0].elements.length, 4);
  const copy = r.scenes[1].elements.at(-1)!;
  assert.equal(copy.label, 'Director subject visual: boat');
  assert.equal(copy.x, 24); assert.equal(copy.y, 30);
  assert.equal(copy.zIndex, 11);
  assert.equal(copy.delay, 2.45);
  assert.deepEqual(copy.clipWindow, { start: 1.7, end: 3 });
  assert.equal(copy.layerLink, undefined);
  assert.equal(copy.manualAdded, true);
  assert.equal(copy.agentEdited, true);
  assert.equal(row[1].elements.length, 2);
  // Every phrasing lands in scene 2, Bengali included — the
  // Bengali form used to copy in place ignoring the target.
  for (const cmd of ['duplicate the boat into scene 2',
      'copy the boat from scene 1 to scene 2',
      'copy scene 1 boat to scene 2',
      'copy the boat to the next scene',
      'boat scene 2 te copy koro',
      'boat ২ নম্বর সিনে কপি করো',
      'boat পরের সিনে কপি করো'])
    assert.equal(runAgentCommand(row, cmd).scenes[1].elements.length, 3, cmd);
  // Pair copies both, stacked in target order.
  const pair = runAgentCommand(row,
    'copy the boat and lighthouse to scene 2');
  assert.equal(pair.actions.length, 2);
  assert.equal(pair.scenes[1].elements.length, 4);
  // Same-scene duplicate keeps the offset judgement; a
  // missing target is refused naming it, never copied home.
  const home = runAgentCommand(row, 'duplicate the boat');
  assert.equal(home.scenes[0].elements.at(-1)!.x, 28);
  assert.equal(home.scenes[1].elements.length, 2);
  const missing = runAgentCommand(row, 'copy the boat to scene 9');
  assert.equal(missing.actions.length, 0);
  assert.match(missing.rejected[0].reason, /target scene 9/);
  assert.equal(parseCommand('duplicate scene 1', row).actions.length, 0);
  // Model proposal carries toScene; hers/background refused
  // cross-scene too; prompt lists the field.
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'boat', toScene: 1 }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'mine', toScene: 1 }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'bg', toScene: 1 }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'duplicate-layer',
    scene: 0, layer: 'boat', toScene: 7 }]).actions.length, 0);
  assert.match(AGENT_SYSTEM_PROMPT, /duplicate-layer\{scene,layer,toScene\?\}/);
});

test('owner verdict: agent rename names the layer, role names and hers never renamed', () => {
  const row = [scene([bg(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'No Bridge', x: 10, y: 8, width: 80, height: 16, zIndex: 20 }),
    el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20 }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15 })])];
  // Every phrasing lands on the named layer with her name.
  for (const cmd of ['rename the boat to Ferry',
      'rename boat to "Ferry"', 'call the boat Ferry',
      'boat-এর নাম Ferry রাখো', 'scene 1: rename the boat to Ferry']) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.actions.length, 1, cmd);
    assert.equal(r.scenes[0].elements.find(e => e.id === 'boat')!.label,
      'Ferry', cmd);
  }
  assert.equal(runAgentCommand(row, 'name the lighthouse Beacon')
    .scenes[0].elements.find(e => e.id === 'lamp')!.label, 'Beacon');
  // Applied rename is field-marked with the generated
  // identity kept, so regeneration reapplies her name.
  const renamed = runAgentCommand(row, 'rename the boat to Ferry')
    .scenes[0].elements.find(e => e.id === 'boat')!;
  assert.deepEqual(renamed.manualFields, ['label']);
  assert.equal(renamed.manualOrigin, 'image|Director subject visual: boat');
  assert.equal(renamed.agentEdited, true);
  // No name / no layer / a pair is refused, never guessed.
  for (const cmd of ['rename the boat', 'rename it to Ferry',
      'rename boat and lighthouse to Pair'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // Role names carry classification; hers/locked never
  // touched; a colliding or reclassifying name refused.
  for (const cmd of ['rename the headline to Title',
      'rename the background to Sky', 'rename the sticker to Star',
      'rename the tree to Pine', 'rename the boat to Lighthouse',
      'rename the boat to Director headline'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // Model proposal + alias validate the same way; prompt
  // lists the kind; checker names a nameless layer.
  assert.equal(validateActions(row, [{ kind: 'rename-layer',
    scene: 0, layer: 'boat', label: 'Ferry' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'rename',
    scene: 0, layer: 'lamp', name: 'Beacon' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'rename-layer',
    scene: 0, layer: 'head', label: 'Title' }]).actions.length, 0);
  assert.match(AGENT_SYSTEM_PROMPT, /rename-layer\{scene,layer,label\}/);
  assert.ok(checkScenes([scene([bg(), el({ label: '  ' })])])
    .some(i => i.code === 'layer-label'));
});

test('owner verdict: agent recolour uses the hand swatch judgement, summary shows colour', () => {
  const row = [scene([bg(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'No Bridge', x: 10, y: 8, width: 80, height: 16,
      zIndex: 20, color: '#F7F3EA' }),
    el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20 }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15 })])];
  const boatOf = (r: ReturnType<typeof runAgentCommand>) =>
    r.scenes[0].elements.find(e => e.id === 'boat')!;
  // Every phrasing lands on the named layer, exact colour.
  for (const cmd of ['make the boat red', 'boat-এর রঙ লাল করো',
      'boat का रंग लाल करो', 'paint the boat red'])
    assert.equal(boatOf(runAgentCommand(row, cmd)).color, '#b33a3a', cmd);
  assert.equal(runAgentCommand(row, 'make the headline amber')
    .scenes[0].elements.find(e => e.id === 'head')!.color, '#c07a1e');
  assert.equal(boatOf(runAgentCommand(row,
    'set the boat color to #2266CC')).color, '#2266cc');
  // Applied colour is field-marked like her hand swatch.
  const red = boatOf(runAgentCommand(row, 'make the boat red'));
  assert.deepEqual(red.manualFields, ['color']);
  assert.equal(red.agentEdited, true);
  // Pair and all-objects recolour each object, never the
  // headline, hers or the locked layer.
  const pair = runAgentCommand(row, 'make the boat and lighthouse red');
  assert.equal(pair.actions.length, 2);
  const all = runAgentCommand(row, 'make all objects teal');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer)
    .sort(), ['boat', 'lamp']);
  assert.equal(all.scenes[0].elements.find(e => e.id === 'head')!.color,
    '#F7F3EA');
  // No colour named is refused, never guessed; hers/locked
  // and the already-standing colour are refused with reasons.
  for (const cmd of ['change the boat colour', 'make the sticker red',
      'make the tree red', 'set the boat color to #ffffff'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // A colour word alone is not a recolour ask: move/add/
  // resize keep their own readings, background its own.
  const moved = runAgentCommand(row, 'move the red boat left');
  assert.ok(boatOf(moved).x < 24);
  assert.equal(boatOf(moved).color, '#ffffff');
  assert.equal(parseCommand('add a red whale', row).actions[0].kind,
    'add-layer');
  const kite = [scene([bg(), el({ id: 'kite',
    label: 'Director subject visual: red kite', color: '#B33A3A' })])];
  const bigger = runAgentCommand(kite, 'make the red kite bigger');
  assert.ok(bigger.scenes[0].elements[1].width > 52);
  assert.equal(bigger.scenes[0].elements[1].color, '#B33A3A');
  const bgRed = runAgentCommand(row, 'make the background red');
  assert.equal(bgRed.actions[0].kind, 'set-background');
  assert.equal(bgRed.scenes[0].backgroundColor, '#B33A3A');
  // Model proposal + alias validate the same way; a colour
  // name instead of #rrggbb and the background are refused.
  assert.equal(validateActions(row, [{ kind: 'set-color',
    scene: 0, layer: 'boat', color: '#B33A3A' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-colour',
    scene: 0, layer: 'lamp', colour: '#14555A' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-color',
    scene: 0, layer: 'boat', color: 'red' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-color',
    scene: 0, layer: 'bg', color: '#B33A3A' }]).actions.length, 0);
  // Summary shows the standing colour; prompt lists the
  // kind; checker names a broken colour, hers untouched.
  assert.match(summaryText(row), /col#ffffff/);
  assert.match(AGENT_SYSTEM_PROMPT, /set-color\{scene,layer,color,target\?\}/);
  assert.ok(checkScenes([scene([bg(), el({ color: 'red' })])])
    .some(i => i.code === 'layer-color'));
  assert.ok(!checkScenes([scene([bg(),
    el({ color: 'red', manualEdit: true })])])
    .some(i => i.code === 'layer-color'));
});

test('owner verdict: surface and secondary colour land on their own channel, never the accent', () => {
  const row = [scene([bg(),
    el({ bgColor: '#1b1f29', secondaryColor: '#f3b866' }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20, bgColor: '#1b1f29' }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true,
      bgColor: '#1b1f29' }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15, bgColor: '#1b1f29' })])];
  const boatOf = (r: ReturnType<typeof runAgentCommand>) =>
    r.scenes[0].elements.find(e => e.id === 'boat')!;
  // Surface ask writes bgColor only; accent/secondary stand.
  for (const cmd of ['make the boat surface red',
      'set the boat surface fill to red',
      'boat-এর ভেতরের রঙ লাল করো']) {
    const boat = boatOf(runAgentCommand(row, cmd));
    assert.equal(boat.bgColor, '#b33a3a', cmd);
    assert.equal(boat.color, '#ffffff', cmd);
    assert.equal(boat.secondaryColor, '#f3b866', cmd);
    assert.deepEqual(boat.manualFields, ['bgColor'], cmd);
    assert.equal(boat.agentEdited, true, cmd);
  }
  // Secondary ask writes secondaryColor only.
  for (const cmd of ['make the boat secondary color teal',
      'set the boat secondary colour to #14555A']) {
    const boat = boatOf(runAgentCommand(row, cmd));
    assert.equal(boat.secondaryColor, '#14555a', cmd);
    assert.equal(boat.color, '#ffffff', cmd);
    assert.equal(boat.bgColor, '#1b1f29', cmd);
    assert.deepEqual(boat.manualFields, ['secondaryColor'], cmd);
  }
  // Plain recolour is still the accent; background its own.
  assert.equal(boatOf(runAgentCommand(row, 'make the boat red')).color,
    '#b33a3a');
  assert.equal(runAgentCommand(row, 'make the background red')
    .actions[0].kind, 'set-background');
  // All-objects surface reaches each object fill, never
  // hers or the locked layer.
  const all = runAgentCommand(row, 'make all objects surface teal');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer)
    .sort(), ['boat', 'lamp']);
  assert.ok(all.actions.every(a =>
    (a as { target?: string }).target === 'surface'));
  // No colour named, hers, locked and already-standing
  // channel are refused with reasons, never guessed.
  for (const cmd of ['change the boat surface colour',
      'make the sticker surface red', 'make the tree surface red',
      'set the boat surface fill to #1b1f29',
      'set the boat secondary colour to #f3b866'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // A layer with no fill / no graphic channel refuses the
  // channel instead of inventing one she cannot see.
  const bare = [scene([bg(), el()])];
  assert.match(validateActions(bare, [{ kind: 'set-color', scene: 0,
    layer: 'boat', color: '#b33a3a', target: 'surface' }])
    .rejected[0].reason, /no surface fill/);
  assert.match(validateActions(bare, [{ kind: 'set-color', scene: 0,
    layer: 'boat', color: '#b33a3a', target: 'secondary' }])
    .rejected[0].reason, /no secondary colour/);
  // Animated graphic carries the secondary channel by hand
  // even unset (Inspector default #f3b866 already standing).
  const gfx = [scene([bg(), el({ type: 'animated-graphic' })])];
  assert.equal(validateActions(gfx, [{ kind: 'set-color', scene: 0,
    layer: 'boat', color: '#14555a', target: 'secondary' }])
    .actions.length, 1);
  assert.equal(validateActions(gfx, [{ kind: 'set-color', scene: 0,
    layer: 'boat', color: '#f3b866', target: 'secondary' }])
    .actions.length, 0);
  // Model fields/aliases read the channel; unknown target
  // and background are refused.
  assert.deepEqual(validateActions(row, [{ kind: 'set-color', scene: 0,
    layer: 'boat', bgColor: '#b33a3a' }]).actions[0],
    { kind: 'set-color', scene: 0, layer: 'boat',
      color: '#b33a3a', target: 'surface' });
  assert.equal(validateActions(row, [{ kind: 'set-secondary-color',
    scene: 0, layer: 'boat', color: '#14555a' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-color', scene: 0,
    layer: 'boat', color: '#b33a3a', target: 'glow' }])
    .actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-color', scene: 0,
    layer: 'bg', color: '#b33a3a', target: 'surface' }])
    .actions.length, 0);
  // Summary shows both channels; checker names broken
  // fill/secondary, hers untouched.
  assert.match(summaryText(row), /surf#1b1f29 sec#f3b866/);
  const broken = checkScenes([scene([bg(),
    el({ bgColor: 'red', secondaryColor: 'teal' })])])
    .filter(i => i.code === 'layer-color');
  assert.equal(broken.length, 2);
  assert.ok(!checkScenes([scene([bg(), el({ bgColor: 'red',
    secondaryColor: 'teal', manualEdit: true })])])
    .some(i => i.code === 'layer-color'));
});

test('owner verdict: agent flip mirrors in place, summary shows flip, background and hers never flipped', () => {
  const row = [scene([bg(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'River', x: 10, y: 8, width: 80, height: 16, zIndex: 20 }),
    el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20 }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15 })])];
  const of = (r: ReturnType<typeof runAgentCommand>, id: string) =>
    r.scenes[0].elements.find(e => e.id === id)!;
  // Bare flip is horizontal; box/timing never move.
  for (const cmd of ['flip the boat', 'flip the boat horizontally',
      'mirror the boat', 'boat উল্টে দাও']) {
    const r = runAgentCommand(row, cmd);
    assert.equal(of(r, 'boat').flipX, true, cmd);
    assert.ok(!of(r, 'boat').flipY, cmd);
    assert.equal(of(r, 'boat').x, 24, cmd);
    assert.equal(of(r, 'boat').width, 52, cmd);
  }
  // Field-marked like her hand Inspector flip, agent-revisable.
  const flipped = of(runAgentCommand(row, 'flip the boat'), 'boat');
  assert.deepEqual(flipped.manualFields, ['flipX']);
  assert.equal(flipped.agentEdited, true);
  // Vertical and upside-down (both axes); toggling back and
  // unflip clear; unflip of an unflipped layer is refused.
  assert.equal(of(runAgentCommand(row, 'flip the boat vertically'),
    'boat').flipY, true);
  const upside = of(runAgentCommand(row, 'flip the boat upside down'),
    'boat');
  assert.equal(upside.flipX, true);
  assert.equal(upside.flipY, true);
  const once = runAgentCommand(row, 'flip the boat').scenes;
  assert.equal(of(runAgentCommand(once, 'flip the boat'), 'boat').flipX,
    false);
  assert.equal(of(runAgentCommand(once, 'unflip the boat'), 'boat').flipX,
    false);
  assert.equal(parseCommand('unflip the boat', row).actions.length, 0);
  // Pair and all-objects flip each object, never headline,
  // hers or the locked layer; background refused by name.
  assert.equal(runAgentCommand(row,
    'flip the boat and lighthouse').actions.length, 2);
  const all = runAgentCommand(row, 'flip all objects');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer)
    .sort(), ['boat', 'lamp']);
  assert.ok(!of(all, 'head').flipX);
  for (const cmd of ['flip the background', 'flip the sticker',
      'flip the tree'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // A flip named as motion keeps its own reading.
  assert.ok(!parseCommand('make the headline flip animation', row)
    .actions.some(a => a.kind === 'flip-layer'));
  // Model proposal + alias validate the same way; bad axis,
  // non-boolean flipped, already-standing and background
  // are refused with reasons.
  assert.equal(validateActions(row, [{ kind: 'flip-layer',
    scene: 0, layer: 'boat', axis: 'vertical' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'mirror-layer',
    scene: 0, layer: 'lamp', direction: 'x' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'flip-layer',
    scene: 0, layer: 'boat', axis: 'diagonal' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'flip-layer',
    scene: 0, layer: 'boat', flipped: 'yes' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'flip-layer',
    scene: 0, layer: 'boat', flipped: false }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'flip-layer',
    scene: 0, layer: 'bg' }]).actions.length, 0);
  // Summary shows standing flip; prompt lists the kind;
  // checker names a broken flip, hers untouched.
  assert.match(summaryText(once), /flipX/);
  assert.match(AGENT_SYSTEM_PROMPT, /flip-layer\{scene,layer,axis,flipped\?\}/);
  assert.ok(checkScenes([scene([bg(),
    el({ flipX: 'yes' as unknown as boolean })])])
    .some(i => i.code === 'layer-flip'));
  assert.ok(!checkScenes([scene([bg(),
    el({ flipX: 'yes' as unknown as boolean, manualEdit: true })])])
    .some(i => i.code === 'layer-flip'));
});

test('owner verdict: agent clip window trims the layer, never shrinks the scene, summary shows clip', () => {
  const row = [scene([bg(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'River', x: 10, y: 8, width: 80, height: 16, zIndex: 20 }),
    el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20, clipWindow: { start: 1, end: 4 } }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15 })])];
  const of = (r: ReturnType<typeof runAgentCommand>, id: string) =>
    r.scenes[0].elements.find(e => e.id === id)!;
  // Range, Bengali range and explicit clip land on the layer;
  // the scene itself never shrinks (it used to: duration 4).
  for (const cmd of ['show the boat from 1 to 4 seconds',
      'boat ১ থেকে ৪ সেকেন্ড পর্যন্ত থাকুক',
      'set the boat clip window 1 to 4',
      'boat start at 1 second end at 4 seconds']) {
    const r = runAgentCommand(row, cmd);
    assert.deepEqual(of(r, 'boat').clipWindow, { start: 1, end: 4 }, cmd);
    assert.equal(r.scenes[0].duration, 5, cmd);
  }
  // Field-marked like her hand in/out timing, agent-revisable.
  const trimmed = of(runAgentCommand(row,
    'show the boat from 1 to 4 seconds'), 'boat');
  assert.deepEqual(trimmed.manualFields, ['clipWindow']);
  assert.equal(trimmed.agentEdited, true);
  // End-only forms keep the standing start; start-only keeps
  // the standing end; full-scene restore clears the window.
  assert.deepEqual(of(runAgentCommand(row,
    'hide the boat after 3 seconds'), 'boat').clipWindow,
    { start: 0, end: 3 });
  assert.deepEqual(of(runAgentCommand(row,
    'boat ৩ সেকেন্ড পর্যন্ত থাকুক'), 'boat').clipWindow,
    { start: 0, end: 3 });
  assert.deepEqual(of(runAgentCommand(row,
    'show all objects until 3 seconds'), 'lamp').clipWindow,
    { start: 1, end: 3 }, 'omitted edge keeps where it stands');
  assert.equal(of(runAgentCommand(row,
    'show the lighthouse for the full scene'), 'lamp').clipWindow,
    undefined);
  assert.equal(of(runAgentCommand(row,
    'lighthouse পুরো সিন থাকুক'), 'lamp').clipWindow, undefined);
  // Delay, scene duration and bare hide/show keep their own
  // readings — clip parsing must not steal them.
  assert.equal(of(runAgentCommand(row, 'boat delay 2 seconds'),
    'boat').delay, 2);
  assert.equal(of(runAgentCommand(row,
    'make the boat appear at 1.5 seconds'), 'boat').delay, 1.5);
  assert.equal(runAgentCommand(row,
    'scene 1 duration 8 seconds').scenes[0].duration, 8);
  assert.equal(of(runAgentCommand(row, 'hide the boat'),
    'boat').hidden, true);
  // Pair and all-objects trim each object, never headline,
  // hers or the locked layer; headline by role word works.
  assert.equal(runAgentCommand(row,
    'show the boat and lighthouse from 0.5 to 4.5 seconds')
    .actions.length, 2);
  const all = runAgentCommand(row, 'show all objects until 3 seconds');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer)
    .sort(), ['boat', 'lamp']);
  assert.deepEqual(of(runAgentCommand(row,
    'show the headline until 2 seconds'), 'head').clipWindow,
    { start: 0, end: 2 });
  for (const cmd of ['background until 3 seconds',
      'show the sticker from 1 to 4 seconds',
      'show the tree from 1 to 4 seconds',
      'show the boat from 4 to 1 seconds',
      'show from 1 to 4 seconds',
      'show the boat for the full scene'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // Model proposal + alias validate the same way; reversed,
  // string, missing-edge and background-trim are refused.
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'boat', start: 1, end: 4 }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'trim-layer',
    scene: 0, layer: 'boat', from: 1, until: 4 }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'lamp', start: null, end: null }])
    .actions.length, 1, 'null clears both edges');
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'boat', start: 4, end: 1 }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'boat', start: '1' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'boat' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-clip-window',
    scene: 0, layer: 'bg', end: 3 }]).actions.length, 0);
  // Summary shows the standing window; prompt lists the kind;
  // checker names a broken window and a trimmed background,
  // hers untouched, and the background can be restored.
  assert.match(summaryText(row), /clip1-4s/);
  assert.match(AGENT_SYSTEM_PROMPT,
    /set-clip-window\{scene,layer,start,end\}/);
  assert.ok(checkScenes([scene([bg(),
    el({ clipWindow: { start: 4, end: 2 } })])])
    .some(i => i.code === 'layer-clip'));
  const trimmedBg = [scene([
    el({ ...bg(), clipWindow: { start: 0, end: 3 } }), el()])];
  assert.ok(checkScenes(trimmedBg).some(i => i.code === 'layer-clip'));
  assert.equal(runAgentCommand(trimmedBg, 'background full scene')
    .scenes[0].elements[0].clipWindow, undefined);
  assert.ok(!checkScenes([scene([bg(),
    el({ clipWindow: { start: 4, end: 2 }, manualEdit: true })])])
    .some(i => i.code === 'layer-clip'));
});

test('owner verdict: agent easing lands the curve she named, never the entrance or tempo, summary shows ez', () => {
  const row = [scene([bg(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'River', x: 10, y: 8, width: 80, height: 16, zIndex: 20 }),
    el({ animDuration: 0.9 }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      x: 70, width: 20, easing: 'elastic' }),
    el({ id: 'mine', label: 'My sticker', manualEdit: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      locked: true, x: 5, width: 15 })])];
  const of = (r: ReturnType<typeof runAgentCommand>, id: string) =>
    r.scenes[0].elements.find(e => e.id === id)!;
  // Explicit, predicate and Bengali forms land the curve;
  // entrance and directed tempo stay exactly as they stood
  // (the preset menu would retime to 0.85s — naming a curve
  // is not naming a tempo).
  for (const [cmd, curve] of [
      ['make the boat entrance elastic', 'elastic'],
      ['set the boat easing to bounce', 'bounce'],
      ['boat-এর easing spring করো', 'spring'],
      ['make the boat motion smooth', 'ease-in-out'],
      ['set the boat curve to ease in out', 'ease-in-out'],
      ['make the headline easing linear', 'linear']] as const) {
    const r = runAgentCommand(row, cmd);
    const layer = cmd.includes('headline') ? 'head' : 'boat';
    assert.equal(of(r, layer).easing, curve, cmd);
    assert.equal(of(r, 'boat').animation, 'fade', cmd);
    assert.equal(of(r, 'boat').animDuration, 0.9, cmd);
  }
  // Field-marked like her preset click, agent-revisable.
  const curved = of(runAgentCommand(row,
    'make the boat entrance elastic'), 'boat');
  assert.deepEqual(curved.manualFields, ['easing']);
  assert.equal(curved.agentEdited, true);
  // A curve on no entrance brings the preset fallback
  // entrance, or the curve would be invisible.
  const still = [scene([bg(), el({ animation: 'none' })])];
  const lamp = runAgentCommand(still,
    'set the boat easing to spring').scenes[0].elements[1];
  assert.equal(lamp.easing, 'spring');
  assert.equal(lamp.animation, 'pop');
  // Pair and all-objects curve each object, never headline,
  // hers or the locked layer.
  assert.equal(runAgentCommand(row,
    'make the boat and lighthouse easing elastic').actions.length, 1,
    'lighthouse already plays elastic — refused, boat lands');
  const all = runAgentCommand(row, 'make all objects easing smooth');
  assert.deepEqual(all.actions.map(a => (a as { layer: string }).layer)
    .sort(), ['boat', 'lamp']);
  // Bare bounce keeps its entrance reading; a curve word
  // alone is not an ask; competing edits keep theirs.
  assert.equal(of(runAgentCommand(row, 'make the boat bounce'),
    'boat').animation, 'bounce-in');
  assert.equal(of(runAgentCommand(row, 'make the boat bounce'),
    'boat').easing, undefined);
  assert.equal(parseCommand('add an elastic band', row)
    .actions[0]?.kind, 'add-layer', 'curve word alone is an object');
  assert.equal(parseCommand('make the spring bigger', row)
    .actions[0]?.kind, 'resize-layer', 'competing edit keeps its reading');
  for (const cmd of ['change the boat easing',
      'make it elastic',
      'background easing elastic',
      'make the sticker easing elastic',
      'make the tree easing elastic',
      'make the lighthouse easing elastic'])
    assert.equal(parseCommand(cmd, row).actions.length, 0, cmd);
  // Model proposal, alias and curve field validate the same
  // way; unknown curve, entrance-none curve and the curve
  // already playing are refused with reasons.
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'boat', easing: 'elastic' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-easing',
    scene: 0, layer: 'boat', curve: 'Spring' }]).actions.length, 1);
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'boat', easing: 'wobbly' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'boat', entrance: 'none',
    easing: 'elastic' }]).actions.length, 0);
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'lamp', easing: 'elastic' }]).actions.length, 0,
    'already playing, asked alone');
  assert.equal(validateActions(row, [{ kind: 'set-motion',
    scene: 0, layer: 'bg', easing: 'elastic' }]).actions.length, 0);
  // Summary shows the standing curve; prompt lists the
  // field; checker names a broken stored curve, hers exempt.
  assert.match(summaryText(row), /ezelastic/);
  assert.match(AGENT_SYSTEM_PROMPT, /easing/);
  assert.ok(checkScenes([scene([bg(), el({ easing: 'wobbly' })])])
    .some(i => i.code === 'motion-easing'));
  assert.ok(!checkScenes([scene([bg(),
    el({ easing: 'wobbly', manualEdit: true })])])
    .some(i => i.code === 'motion-easing'));
});

test('owner verdict: transition duration retimes the bridge, never the scene or a layer, summary shows it', () => {
  const row = [scene([bg(), el({ loopAnimation: 'float' })],
      { transition: 'slide', transitionDuration: 0.55 }),
    scene([bg(), el()], { id: 's2', transition: 'dip-black',
      transitionDuration: 0.7 })];
  // Exact, kind+tempo, scene-named Bengali and relative
  // forms land on the bridge; scene duration and the
  // boat's loop stay exactly as they stood (both used to
  // be stolen: scene shrank to 1s, loop retimed instead).
  for (const [cmd, idx, kind, secs] of [
      ['set the transition duration to 1 second', 0, 'slide', 1],
      ['transition slide 0.9 seconds', 0, 'slide', 0.9],
      ['scene 2 transition duration ০.৯ সেকেন্ড', 1, 'dip-black', 0.9],
      ['make the transition slower', 0, 'slide', 0.72],
      ['make the transition faster', 0, 'slide', 0.41],
      ['ট্রানজিশন ধীরে করো', 0, 'slide', 0.72]] as const) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.scenes[idx].transition, kind, cmd);
    assert.equal(r.scenes[idx].transitionDuration, secs, cmd);
    assert.equal(r.scenes[idx].duration, 5, cmd);
    assert.equal(r.scenes[0].elements[1].loopSpeed, undefined, cmd);
  }
  // Field-marked like her gallery slider, agent-revisable;
  // a duration-only retime keeps the transition source, so
  // a later kind change is not blocked by its own retime.
  const retimed = runAgentCommand(
    [scene([bg(), el()], { transition: 'slide',
      transitionDuration: 0.55, transitionSource: 'smart' })],
    'transition duration 1 second');
  assert.deepEqual(retimed.scenes[0].manualFields, ['transitionDuration']);
  assert.deepEqual(retimed.scenes[0].agentFields, ['transitionDuration']);
  assert.equal(retimed.scenes[0].transitionSource, 'smart');
  assert.equal(runAgentCommand(retimed.scenes, 'transition dip-black')
    .scenes[0].transition, 'dip-black');
  // Kind and tempo protect separately: her duration does
  // not block a kind change (standing tempo kept), her
  // kind does not block a retime, her applied bridge
  // blocks both halves she set.
  const herTempo = [scene([bg(), el()], { transition: 'slide',
    transitionDuration: 0.55, manualFields: ['transitionDuration'] })];
  assert.equal(runAgentCommand(herTempo, 'transition dip-black')
    .scenes[0].transitionDuration, 0.55);
  assert.equal(runAgentCommand(herTempo,
    'transition duration 1 second').actions.length, 0);
  assert.equal(runAgentCommand(
    [scene([bg(), el()], { transition: 'slide',
      transitionDuration: 0.55, transitionSource: 'manual' })],
    'make the transition slower').actions.length, 0);
  // Cut has no bridge tempo, already-standing and cap/floor
  // relative asks are refused with reasons, no number is
  // refused, banned kind stays banned; competing readings
  // (boat tempo, scene duration) keep theirs.
  const cut = [scene([bg(), el()], { transition: 'cut',
    transitionDuration: 0 })];
  for (const cmd of ['transition duration 1 second',
      'make the transition slower', 'transition duration',
      'change the transition', 'transition dissolve'])
    assert.equal(parseCommand(cmd, cut).actions.length, 0, cmd);
  assert.equal(parseCommand('transition duration 0.55 seconds', row)
    .actions.length, 0, 'already standing');
  assert.equal(parseCommand('make the transition slower',
    [scene([bg(), el()], { transition: 'slide',
      transitionDuration: 1.5 })]).actions.length, 0, 'at cap');
  assert.equal(runAgentCommand(row, 'make the boat motion slower')
    .actions[0]?.kind, 'set-motion');
  assert.equal(runAgentCommand(row, 'scene 1 duration 8 seconds')
    .scenes[0].duration, 8);
  // Model proposal, alias and transitionDuration field
  // validate the same way; out-of-range, non-number and
  // empty proposals are refused, a broken cut duration can
  // be cleared to 0.
  assert.equal(validateActions(row, [{ kind: 'set-transition',
    scene: 0, duration: 1 }]).actions.length, 1);
  assert.equal(validateActions(row,
    [{ kind: 'set-transition-duration', scene: 0,
      transitionDuration: 0.9 }]).actions.length, 1);
  for (const bad of [{ kind: 'set-transition', scene: 0, duration: 3 },
      { kind: 'set-transition', scene: 0, duration: 'fast' },
      { kind: 'set-transition', scene: 0 }])
    assert.equal(validateActions(row, [bad]).actions.length, 0);
  assert.equal(validateActions(cut, [{ kind: 'set-transition',
    scene: 0, duration: 0 }]).actions.length, 0, 'already clear');
  assert.equal(validateActions(
    [scene([bg(), el()], { transition: 'cut', transitionDuration: 3 })],
    [{ kind: 'set-transition', scene: 0, duration: 0 }])
    .actions.length, 1, 'clear broken cut duration');
  // Summary shows the standing bridge tempo; prompt lists
  // the field; checker names a broken stored duration,
  // hers exempt.
  assert.match(summaryText(row), /slide 0\.55s/);
  assert.match(AGENT_SYSTEM_PROMPT, /set-transition\{scene,transition\?,duration\?\}/);
  assert.ok(checkScenes([scene([bg(), el()],
    { transition: 'slide', transitionDuration: 4.2 })])
    .some(i => i.code === 'transition-duration'));
  assert.ok(!checkScenes([scene([bg(), el()],
    { transition: 'slide', transitionDuration: 4.2,
      manualFields: ['transitionDuration'] })])
    .some(i => i.code === 'transition-duration'));
});

test('owner verdict: caption pill toggles as project captions, never hides a layer', () => {
  const row = [scene([bg(), el(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'Old', zIndex: 20 })])];
  for (const [cmd, enabled] of [
    ['hide the caption', false], ['show the captions', true],
    ['captions off', false], ['turn captions on', true],
    ['add captions', true], ['remove the subtitles', false],
    ['caption বন্ধ করো', false], ['ক্যাপশন লুকাও', false],
    ['ক্যাপশন দেখাও', true], ['कैप्शन छिपाओ', false],
  ] as const) {
    const r = runAgentCommand(row, cmd);
    assert.deepEqual(r.actions, [{ kind: 'set-captions', enabled }], cmd);
    assert.equal(r.captions, enabled, cmd);
    assert.equal(r.scenes, row, `${cmd}: no layer/scene touched`);
    assert.equal(r.scenes[0].elements[1].hidden, undefined, cmd);
  }
  // Standing state: already off/on is refused, not a silent no-op.
  assert.equal(runAgentCommand(row, 'hide the caption', 0, undefined, false)
    .actions.length, 0);
  assert.match(runAgentCommand(row, 'hide the caption', 0, undefined, false)
    .rejected[0].reason, /already off/);
  assert.equal(runAgentCommand(row, 'show the captions', 0, undefined, true)
    .actions.length, 0);
  // Competing readings keep theirs: layer hide, caption-sign
  // object, quoted headline; caption size is refused honestly
  // instead of resizing the boat.
  assert.equal(runAgentCommand(row, 'hide the boat').actions[0]?.kind,
    'set-layer-state');
  assert.equal(runAgentCommand(row, 'add a caption sign').actions[0]?.kind,
    'add-layer');
  assert.equal(runAgentCommand(row, 'make the headline "Caption"')
    .scenes[0].elements[2].text, 'Caption');
  const bigger = runAgentCommand(row, 'make the caption bigger');
  assert.equal(bigger.actions.length, 0);
  assert.match(bigger.rejected[0].reason, /Caption Studio/);
  // Model proposal + aliases validate the same way; a missing
  // or non-boolean enabled is refused, never guessed.
  assert.deepEqual(validateActions(row,
    [{ kind: 'set-captions', enabled: false }]).actions,
    [{ kind: 'set-captions', enabled: false }]);
  assert.deepEqual(validateActions(row,
    [{ kind: 'hide-captions' }]).actions,
    [{ kind: 'set-captions', enabled: false }]);
  for (const bad of [{ kind: 'set-captions' },
      { kind: 'set-captions', enabled: 'off' },
      { kind: 'toggle-captions' }])
    assert.equal(validateActions(row, [bad]).actions.length, 0);
  assert.equal(validateActions(row,
    [{ kind: 'set-captions', enabled: false }],
    { showCaptions: false }).actions.length, 0, 'already off');
  assert.match(AGENT_SYSTEM_PROMPT, /set-captions\{enabled\}/);
});

test('owner verdict: headline font family sets like her Inspector select, never invents a font', () => {
  const row = [scene([bg(), el(),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'River', fontSize: 64, fontFamily: 'display', zIndex: 20 }),
    el({ id: 'eye', type: 'body', label: 'Director eyebrow',
      text: 'NEWS', fontSize: 24, zIndex: 21 })])];
  for (const [cmd, layer, fontFamily] of [
    ['make the headline serif', 'head', 'serif'],
    ['headline font mono', 'head', 'mono'],
    ['use serif font for the headline', 'head', 'serif'],
    ['make the headline font sans-serif', 'head', 'sans'],
    ['make the eyebrow display font', 'eye', 'display'],
    ['headline original font', 'head', null],
    ['হেডলাইন ফন্ট সেরিফ করো', 'head', 'serif'],
    ['headline सेरिफ करो', 'head', 'serif'],
  ] as const) {
    const r = runAgentCommand(row, cmd);
    assert.deepEqual(r.actions, [{ kind: 'set-typography', scene: 0,
      layer, fontFamily }], cmd);
    const changed = r.scenes[0].elements.find(e => e.id === layer)!;
    assert.equal(changed.fontFamily, fontFamily ?? undefined, cmd);
    assert.ok(changed.manualFields?.includes('fontFamily'), cmd);
    assert.equal(changed.agentEdited, true, cmd);
  }
  // All typography means typography only; the boat beside
  // it is never proposed just to be refused.
  assert.deepEqual(runAgentCommand(row, 'make all typography mono').actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontFamily: 'mono' },
     { kind: 'set-typography', scene: 0, layer: 'eye', fontFamily: 'mono' }]);
  assert.equal(runAgentCommand(row, 'make all typography mono')
    .scenes[0].elements[1].fontFamily, undefined);
  // Competing readings keep theirs: object add, quoted
  // headline words, resize, caption pill.
  assert.equal(runAgentCommand(row, 'add a serif sign').actions[0]?.kind,
    'add-layer');
  assert.equal(runAgentCommand(row, 'make the headline "Serif"')
    .scenes[0].elements[2].text, 'Serif');
  assert.equal(runAgentCommand(row, 'make the serif headline bigger')
    .actions[0]?.kind, 'set-typography');
  assert.ok(runAgentCommand(row, 'make the serif headline bigger')
    .scenes[0].elements[2].fontSize > 64);
  assert.match(runAgentCommand(row, 'caption font serif')
    .rejected[0].reason, /Caption Studio/);
  const boat = runAgentCommand(row, 'make the boat serif');
  assert.equal(boat.actions.length, 0);
  assert.match(boat.rejected[0].reason, /typography choice/);
  assert.match(runAgentCommand(row, 'headline font please')
    .rejected[0].reason, /needs a family/);
  // Model proposals validate the same way: aliases land,
  // unknown/invented-custom/object/already-standing refuse.
  assert.deepEqual(validateActions(row, [{ kind: 'set-typography',
    scene: 0, layer: 'head', fontFamily: 'Georgia' }]).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontFamily: 'serif' }]);
  for (const bad of [
      { kind: 'set-typography', scene: 0, layer: 'head', fontFamily: 'wobbly' },
      { kind: 'set-typography', scene: 0, layer: 'head', fontFamily: 'custom-invented' },
      { kind: 'set-typography', scene: 0, layer: 'boat', fontFamily: 'serif' },
      { kind: 'set-typography', scene: 0, layer: 'head', fontFamily: 'display' },
      { kind: 'set-typography', scene: 0, layer: 'eye', fontFamily: null }])
    assert.equal(validateActions(row, [bad]).actions.length, 0,
      JSON.stringify(bad));
  // Hers/locked are never touched; a saved custom font can
  // be cleared on her command but never invented.
  const hers = [scene([bg(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'River', fontFamily: 'serif',
    manualEdit: true, manualFields: ['fontFamily'] })])];
  assert.equal(runAgentCommand(hers, 'make the headline mono')
    .actions.length, 0);
  const custom = [scene([bg(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'River',
    fontFamily: 'custom-12345678-1234-1234-1234-123456789abc' })])];
  assert.match(summaryText(custom), /fontcustom/);
  assert.equal(runAgentCommand(custom, 'headline original font')
    .scenes[0].elements[1].fontFamily, undefined);
  // Summary/prompt/checker: standing family visible, field
  // listed, broken stored family named, hers exempt.
  assert.match(summaryText(row), /fs64 fontdisplay/);
  assert.match(AGENT_SYSTEM_PROMPT,
    /set-typography\{scene,layer\?,text,fontSize,fontFamily\?,fontWeight\?,textCase\?,letterSpacing\?,lineHeight\?\}/);
  const broken = [scene([bg(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'River', fontFamily: 'wobbly' })])];
  assert.ok(checkScenes(broken).some(i => i.code === 'layer-font'));
  const brokenHers = [scene([bg(), el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'River', fontFamily: 'wobbly',
    manualEdit: true })])];
  assert.ok(!checkScenes(brokenHers).some(i => i.code === 'layer-font'));
});

test('owner verdict: copy style dresses the target, never duplicates a layer', () => {
  const row = [scene([bg(),
    el({ color: '#FF0000', bgColor: '#00FF00', secondaryColor: '#0000FF',
      opacity: 0.5, badgeStyle: 'minimal' }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      color: '#111111', bgColor: '#222222', secondaryColor: '#333333',
      opacity: 1, badgeStyle: 'card', x: 60, delay: 1.2 }),
    el({ id: 'head', type: 'heading', label: 'Director headline',
      text: 'River', fontSize: 64, fontFamily: 'serif', color: '#FF0000',
      opacity: 0.5, zIndex: 20 }),
    el({ id: 'eye', type: 'body', label: 'Director eyebrow',
      text: 'NEWS', fontSize: 24, fontFamily: 'sans', color: '#111111',
      zIndex: 21 })])];
  for (const cmd of [
      'copy the boat style to the lighthouse',
      'copy style from boat to lighthouse',
      "apply the boat's style to the lighthouse",
      'boat-এর style lighthouse-এ কপি করো',
      'lighthouse-এ boat-এর style কপি করো']) {
    const r = runAgentCommand(row, cmd);
    assert.equal(r.actions.length, 1, cmd);
    assert.equal(r.actions[0].kind, 'copy-style', cmd);
    assert.equal(r.scenes[0].elements.length, 5, cmd);
    const lamp = r.scenes[0].elements.find(e => e.id === 'lamp')!;
    assert.equal(lamp.color, '#ff0000', cmd);
    assert.equal(lamp.bgColor, '#00ff00', cmd);
    assert.equal(lamp.secondaryColor, '#0000ff', cmd);
    assert.equal(lamp.opacity, 0.5, cmd);
    assert.equal(lamp.badgeStyle, 'minimal', cmd);
    // Art/box/timing untouched; fields marked agent-revisable.
    assert.equal(lamp.x, 60, cmd);
    assert.equal(lamp.delay, 1.2, cmd);
    assert.ok(lamp.manualFields?.includes('color'), cmd);
    assert.equal(lamp.agentEdited, true, cmd);
  }
  // Typography to typography carries font + size, not words.
  const type = runAgentCommand(row, 'copy the headline style to the eyebrow');
  const eye = type.scenes[0].elements.find(e => e.id === 'eye')!;
  assert.equal(eye.fontFamily, 'serif');
  assert.equal(eye.fontSize, 64);
  assert.equal(eye.text, 'NEWS');
  // A channel the source does not wear clears the target's;
  // a channel neither wears is never invented.
  const bare = [scene([bg(), el({ color: '#FF0000' }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      color: '#111111', bgColor: '#222222', x: 60 })])];
  const cleared = runAgentCommand(bare,
    'copy the boat style to the lighthouse')
    .scenes[0].elements.find(e => e.id === 'lamp')!;
  assert.equal(cleared.bgColor, undefined);
  assert.equal(cleared.secondaryColor, undefined);
  assert.equal(cleared.badgeStyle, undefined);
  // Competing readings keep theirs; one layer alone refuses.
  assert.equal(runAgentCommand(row, 'duplicate the boat')
    .actions[0]?.kind, 'duplicate-layer');
  assert.equal(runAgentCommand(row, 'make the headline "Style"')
    .scenes[0].elements[3].text, 'Style');
  assert.match(runAgentCommand(row, 'copy the boat style')
    .rejected[0].reason, /both layers/);
  // Model proposals validate the same way: aliases land,
  // same-layer/background/already-matching refuse; her
  // manual layer may lend style but never receive it.
  assert.equal(validateActions(row, [{ kind: 'apply-style', scene: 0,
    source: 'boat', target: 'lamp' }]).actions[0]?.kind, 'copy-style');
  for (const bad of [
      { kind: 'copy-style', scene: 0, layer: 'boat', toLayer: 'boat' },
      { kind: 'copy-style', scene: 0, layer: 'bg', toLayer: 'lamp' },
      { kind: 'copy-style', scene: 0, layer: 'boat', toLayer: 'bg' },
      { kind: 'copy-style', scene: 0, layer: 'boat' }])
    assert.equal(validateActions(row, [bad]).actions.length, 0,
      JSON.stringify(bad));
  const hers = [scene([bg(),
    el({ color: '#FF0000', manualEdit: true }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      color: '#111111', x: 60 })])];
  assert.equal(runAgentCommand(hers,
    'copy the boat style to the lighthouse')
    .scenes[0].elements[2].color, '#ff0000');
  const hersTarget = [scene([bg(), el({ color: '#FF0000' }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      color: '#111111', manualEdit: true, x: 60 })])];
  assert.equal(runAgentCommand(hersTarget,
    'copy the boat style to the lighthouse').actions.length, 0);
  const matching = runAgentCommand(
    runAgentCommand(row, 'copy the boat style to the lighthouse').scenes,
    'copy the boat style to the lighthouse');
  assert.equal(matching.actions.length, 0);
  assert.match(matching.rejected[0].reason, /already matches/);
  // Summary/prompt: badge dress visible, kind listed.
  assert.match(summaryText(row), /badgeminimal/);
  assert.match(AGENT_SYSTEM_PROMPT, /copy-style\{scene,layer,toLayer\}/);
});

test('owner verdict: stagger comes/goes layer by layer, never hers or the background', () => {
  const row = [scene([bg(), el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse', zIndex: 11 }),
    el({ id: 'tree', label: 'Director subject visual: tree', zIndex: 12,
      animation: 'pop', exitAnimation: 'zoom-out' })])];
  for (const cmd of ['stagger the layers', 'stagger layers in scene 1',
      'make the layers come in one by one',
      'layer গুলো একটা একটা করে আসুক', 'scene 1 stagger করো',
      'सभी layer एक-एक करके आएं'])
    assert.equal(parseCommand(cmd, row).actions[0]?.kind,
      'stagger-layers', cmd);
  const r = runAgentCommand(row, 'stagger the layers');
  const byId = Object.fromEntries(
    r.scenes[0].elements.map(e => [e.id, e]));
  // Background holds the whole scene, untouched reference.
  assert.equal(byId.bg, row[0].elements[0]);
  // Back-to-front in, front-to-back out.
  assert.deepEqual(byId.boat.clipWindow, { start: 0, end: 5 });
  assert.deepEqual(byId.lamp.clipWindow, { start: 0.18, end: 4.82 });
  assert.deepEqual(byId.tree.clipWindow, { start: 0.36, end: 4.64 });
  // Chosen animations kept; none gains a fade in/out.
  assert.equal(byId.tree.animation, 'pop');
  assert.equal(byId.tree.exitAnimation, 'zoom-out');
  assert.equal(byId.lamp.exitAnimation, 'fade-out');
  // Field-marked agent work, revisable, art unclaimed.
  assert.equal(byId.lamp.agentEdited, true);
  assert.ok(byId.lamp.manualFields?.includes('clipWindow'));
  assert.ok(!byId.lamp.manualFields?.includes('x'));
  // Model proposal + alias validate the same way.
  assert.equal(validateActions(row,
    [{ kind: 'stagger-layers', scene: 0 }]).actions[0]?.kind,
    'stagger-layers');
  assert.equal(validateActions(row,
    [{ kind: 'stagger', scene: 0 }]).actions[0]?.kind,
    'stagger-layers');
  // Hers/locked/hidden/setting never stagger; too few or
  // too short is refused with the reason, not a no-op.
  const guarded = [scene([bg(), el({ manualEdit: true }),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      zIndex: 11, locked: true }),
    el({ id: 'tree', label: 'Director subject visual: tree',
      zIndex: 12, hidden: true })])];
  const refused = runAgentCommand(guarded, 'stagger the layers');
  assert.equal(refused.actions.length, 0);
  assert.match(refused.rejected[0].reason, /at least 2/);
  assert.equal(refused.scenes, guarded);
  const short = [scene([bg(), el(),
    el({ id: 'lamp', label: 'Director subject visual: lighthouse',
      zIndex: 11 })], { duration: 1 })];
  assert.match(runAgentCommand(short, 'stagger the layers')
    .rejected[0].reason, /over 1\.2s/);
  // One named layer alone, a quoted headline and a stagger
  // sign keep their own readings.
  assert.equal(runAgentCommand(row, 'stagger the boat')
    .actions.length, 0);
  assert.notEqual(parseCommand('make the headline "Stagger"', row)
    .actions[0]?.kind, 'stagger-layers');
  assert.notEqual(parseCommand('add a stagger sign', row)
    .actions[0]?.kind, 'stagger-layers');
  assert.match(AGENT_SYSTEM_PROMPT, /stagger-layers\{scene\}/);
});

test('owner verdict: scene title renames the scene, never a layer or headline', () => {
  const row = [scene([bg(), el()]),
    scene([bg(), el()], { id: 's2', title: 'River' })];
  for (const [cmd, sceneIdx, title] of [
      ['rename scene 1 to Morning Ferry', 0, 'Morning Ferry'],
      ['rename the scene to Morning Ferry', 0, 'Morning Ferry'],
      ['set scene 2 title to Evening River', 1, 'Evening River'],
      ['title the scene Morning Ferry', 0, 'Morning Ferry'],
      ['scene 2 title Evening River', 1, 'Evening River'],
      ['scene title Morning Ferry রাখো', 0, 'Morning Ferry'],
      ['সিনের টাইটেল Morning Ferry রাখো', 0, 'Morning Ferry'],
      ['scene 2-এর নাম Evening River রাখো', 1, 'Evening River'],
      ['सीन का टाइटल Morning Ferry रखो', 0, 'Morning Ferry'],
      ['rename scene 1 to "Morning Ferry"', 0, 'Morning Ferry']] as const) {
    const a = parseCommand(cmd, row).actions[0];
    assert.equal(a?.kind, 'set-scene-title', cmd);
    assert.equal(a && 'scene' in a ? a.scene : -1, sceneIdx, cmd);
    assert.equal(a && 'title' in a ? a.title : '', title, cmd);
  }
  const r = runAgentCommand(row, 'rename scene 1 to Morning Ferry');
  assert.equal(r.scenes[0].title, 'Morning Ferry');
  assert.equal(r.scenes[1], row[1]);
  // Field-marked agent work, revisable, scene unclaimed.
  assert.ok(r.scenes[0].manualFields?.includes('title'));
  assert.ok(r.scenes[0].agentFields?.includes('title'));
  assert.ok(!r.scenes[0].manualFields?.includes('duration'));
  assert.equal(runAgentCommand(r.scenes,
    'rename scene 1 to Evening Ferry').scenes[0].title, 'Evening Ferry');
  // Model proposal + aliases validate the same way.
  for (const kind of ['set-scene-title', 'rename-scene', 'set-title'])
    assert.equal(validateActions(row,
      [{ kind, scene: 0, title: 'Morning Ferry' }]).actions[0]?.kind,
      'set-scene-title', kind);
  assert.equal(validateActions(row,
    [{ kind: 'rename', scene: 0, title: 'Morning Ferry' }])
    .actions[0]?.kind, 'set-scene-title');
  // Hers, already-standing, empty and over-long refused.
  const hers = [scene([bg(), el()], { manualFields: ['title'] })];
  const refused = runAgentCommand(hers, 'rename scene 1 to Morning Ferry');
  assert.equal(refused.actions.length, 0);
  assert.match(refused.rejected[0].reason, /manual choice/);
  assert.equal(refused.scenes, hers);
  assert.match(runAgentCommand(row, 'rename scene 1 to Boat')
    .rejected[0].reason, /already/);
  assert.match(runAgentCommand(row, 'rename scene 1')
    .rejected[0].reason, /needs the new title/);
  assert.equal(validateActions(row,
    [{ kind: 'set-scene-title', scene: 0, title: 'x'.repeat(81) }])
    .actions.length, 0);
  // Layer rename and quoted headline keep their readings.
  assert.equal(parseCommand('rename the boat to Ferry', row)
    .actions[0]?.kind, 'rename-layer');
  assert.equal(parseCommand('make the headline "Title"', row)
    .actions[0]?.kind, 'set-typography');
  // Checker names a broken title, hers exempt; summary and
  // prompt carry the standing title and the kind.
  assert.ok(checkScenes([scene([bg(), el()], { title: '' })])
    .some(i => i.code === 'scene-title'));
  assert.ok(!checkScenes([scene([bg(), el()],
    { title: '', manualFields: ['title'] })])
    .some(i => i.code === 'scene-title'));
  assert.match(summaryText(row), /title"Boat"/);
  assert.match(AGENT_SYSTEM_PROMPT, /set-scene-title\{scene,title\}/);
});

test('owner verdict: headline font weight sets like her Inspector select, never silently stored', () => {
  const head = () => el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Morning Ferry', fontSize: 64, zIndex: 20 });
  const eye = () => el({ id: 'eye', type: 'body',
    label: 'Director eyebrow', text: 'RIVER', fontSize: 20, zIndex: 21 });
  const row = [scene([bg(), el(), head(), eye()])];
  // Absolute, relative, all-typography, Bengali/Hindi forms.
  assert.deepEqual(parseCommand('make the eyebrow bold', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', fontWeight: 700 }]);
  assert.deepEqual(parseCommand('headline font weight 900', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontWeight: 900 }]);
  assert.deepEqual(parseCommand('headline font weight ৯০০', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontWeight: 900 }]);
  assert.deepEqual(parseCommand('make the headline bolder', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontWeight: 900 }]);
  assert.deepEqual(parseCommand('make the headline lighter', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', fontWeight: 500 }]);
  assert.equal(parseCommand('make all typography semibold', row).actions.length, 2);
  assert.equal(parseCommand('हेडलाइन बोल्ड करो', row).rejected[0].reason
    .includes('already uses bold'), true);
  // Heading design weight is already bold: refused with the
  // bolder hint, never a silent explicit re-set.
  const already = parseCommand('make the headline bold', row);
  assert.equal(already.actions.length, 0);
  assert.match(already.rejected[0].reason, /already uses bold \(700\).*bolder/);
  assert.match(parseCommand('হেডলাইন বোল্ড করো', row).rejected[0].reason,
    /already uses bold/);
  // Controls keep their readings: colour black, object add,
  // quoted words, caption pill.
  assert.equal(parseCommand('make the headline black', row).actions[0]?.kind,
    'set-color');
  assert.equal(parseCommand('add a bold sign', row).actions[0]?.kind, 'add-layer');
  assert.equal((parseCommand('make the headline "Bold"', row).actions[0] as
    { text?: string }).text, 'Bold');
  assert.match(parseCommand('make the caption bold', row).rejected[0].reason,
    /Caption Studio/);
  assert.match(parseCommand('make the boat bold', row).rejected[0].reason,
    /typography choice/);
  assert.match(parseCommand('headline font weight', row).rejected[0].reason,
    /needs a weight/);
  // Apply field-marks only fontWeight; summary shows fw;
  // original weight clears the override back.
  const applied = applyActions(row,
    parseCommand('make the headline bolder', row).actions);
  const appliedHead = applied.scenes[0].elements.find(e => e.id === 'head')!;
  assert.equal(appliedHead.fontWeight, 900);
  assert.deepEqual(appliedHead.manualFields, ['fontWeight']);
  assert.match(summaryText(applied.scenes), /fw900/);
  const cleared = applyActions(applied.scenes,
    parseCommand('headline original weight', applied.scenes).actions);
  assert.equal(cleared.scenes[0].elements
    .find(e => e.id === 'head')!.fontWeight, undefined);
  // Model names land, unknown/object/already refused;
  // copy-style carries weight typography to typography.
  assert.deepEqual(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', fontWeight: 'semibold' }])
    .actions, [{ kind: 'set-typography', scene: 0, layer: 'eye', fontWeight: 600 }]);
  assert.equal(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', fontWeight: 'wobbly' },
     { kind: 'set-typography', scene: 0, layer: 'boat', fontWeight: 700 }])
    .rejected.length, 2);
  const copied = validateActions(applied.scenes,
    [{ kind: 'copy-style', scene: 0, layer: 'head', toLayer: 'eye' }]);
  assert.equal((copied.actions[0] as { style?: Record<string, unknown> })
    .style?.fontWeight, 900);
  // Hers never touched; checker names a broken weight.
  const hers = [scene([bg(), el(), { ...head(), manualEdit: true }])];
  assert.equal(parseCommand('make the headline bolder', hers).actions.length, 0);
  assert.ok(checkScenes([scene([bg(), el(), { ...head(), fontWeight: 1234 }])])
    .some(i => i.code === 'layer-font-weight'));
  assert.match(AGENT_SYSTEM_PROMPT, /fontWeight\?/);
});

test('owner verdict: headline text case sets like her Inspector select, never silently dropped', () => {
  const head = () => el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Morning Ferry', fontSize: 64, zIndex: 20 });
  const eye = () => el({ id: 'eye', type: 'body',
    label: 'Director eyebrow', text: 'river news', fontSize: 20, zIndex: 21 });
  const row = [scene([bg(), el(), head(), eye()])];
  // Uppercase/all caps/title/lowercase, all-typography,
  // Bengali/Hindi forms.
  assert.deepEqual(parseCommand('make the headline uppercase', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', textCase: 'uppercase' }]);
  assert.deepEqual(parseCommand('headline all caps', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', textCase: 'uppercase' }]);
  assert.deepEqual(parseCommand('headline title case', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', textCase: 'title' }]);
  assert.deepEqual(parseCommand('make the eyebrow lowercase', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', textCase: 'lowercase' }]);
  assert.equal(parseCommand('make all typography uppercase', row).actions.length, 2);
  assert.deepEqual(parseCommand('হেডলাইন বড় হাতের করো', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', textCase: 'uppercase' }]);
  assert.deepEqual(parseCommand('हेडलाइन बड़े अक्षर करो', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', textCase: 'uppercase' }]);
  // Controls keep their readings: object add, quoted words,
  // caption pill, scene title.
  assert.equal(parseCommand('add an uppercase sign', row).actions[0]?.kind, 'add-layer');
  assert.equal((parseCommand('make the headline "Uppercase"', row).actions[0] as
    { text?: string }).text, 'Uppercase');
  assert.match(parseCommand('make the caption uppercase', row).rejected[0].reason,
    /Caption Studio/);
  assert.match(parseCommand('make the boat uppercase', row).rejected[0].reason,
    /typography choice/);
  assert.match(parseCommand('headline case', row).rejected[0].reason,
    /needs a case/);
  // Apply field-marks only textCase, stored words untouched;
  // summary shows case; original case clears the override.
  const applied = applyActions(row,
    parseCommand('make the headline uppercase', row).actions);
  const appliedHead = applied.scenes[0].elements.find(e => e.id === 'head')!;
  assert.equal(appliedHead.textCase, 'uppercase');
  assert.equal(appliedHead.text, 'Morning Ferry');
  assert.deepEqual(appliedHead.manualFields, ['textCase']);
  assert.match(summaryText(applied.scenes), /caseuppercase/);
  assert.match(parseCommand('make the headline uppercase', applied.scenes)
    .rejected[0].reason, /already uses uppercase case/);
  const cleared = applyActions(applied.scenes,
    parseCommand('headline original case', applied.scenes).actions);
  assert.equal(cleared.scenes[0].elements
    .find(e => e.id === 'head')!.textCase, undefined);
  // Model names land, unknown/object/already refused;
  // copy-style carries case typography to typography.
  assert.deepEqual(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', textCase: 'all caps' }])
    .actions, [{ kind: 'set-typography', scene: 0, layer: 'eye', textCase: 'uppercase' }]);
  assert.equal(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', textCase: 'wobbly' },
     { kind: 'set-typography', scene: 0, layer: 'boat', textCase: 'uppercase' }])
    .rejected.length, 2);
  const copied = validateActions(applied.scenes,
    [{ kind: 'copy-style', scene: 0, layer: 'head', toLayer: 'eye' }]);
  assert.equal((copied.actions[0] as { style?: Record<string, unknown> })
    .style?.textCase, 'uppercase');
  // Hers never touched; checker names a broken case.
  const hers = [scene([bg(), el(), { ...head(), manualEdit: true }])];
  assert.equal(parseCommand('make the headline uppercase', hers).actions.length, 0);
  assert.ok(checkScenes([scene([bg(), el(), { ...head(), textCase: 'wobbly' }])])
    .some(i => i.code === 'layer-text-case'));
  assert.match(AGENT_SYSTEM_PROMPT, /textCase\?/);
});

test('owner verdict: headline letter spacing sets like her Inspector select, never silently dropped', () => {
  const head = () => el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Morning Ferry', fontSize: 64, zIndex: 20 });
  const eye = () => el({ id: 'eye', type: 'body',
    label: 'Director eyebrow', text: 'RIVER NEWS', fontSize: 20, zIndex: 21 });
  const row = [scene([bg(), el(), head(), eye()])];
  // Named, exact em/percent/px, relative, all-typography,
  // Bengali/Hindi forms.
  assert.deepEqual(parseCommand('make the headline letter spacing wide', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0.05 }]);
  assert.deepEqual(parseCommand('headline letter spacing 0.1em', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0.1 }]);
  assert.deepEqual(parseCommand('headline tracking 10%', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0.1 }]);
  assert.deepEqual(parseCommand('headline letter spacing 4px', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0.063 }]);
  assert.deepEqual(parseCommand('increase headline letter spacing', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0 }]);
  assert.deepEqual(parseCommand('make the eyebrow tracking narrower', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', letterSpacing: -0.025 }]);
  assert.equal(parseCommand('make all typography tracking wider', row).actions.length, 2);
  assert.deepEqual(parseCommand('হেডলাইন অক্ষরের ফাঁক বাড়াও', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0 }]);
  assert.deepEqual(parseCommand('हेडलाइन अक्षर अंतर बढ़ाओ', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0 }]);
  // Controls keep their readings: object add, quoted words,
  // caption pill, object layer, missing value.
  assert.equal(parseCommand('add a wide letter spacing sign', row).actions[0]?.kind,
    'add-layer');
  assert.equal((parseCommand('make the headline "Letter Spacing"', row).actions[0] as
    { text?: string }).text, 'Letter Spacing');
  assert.match(parseCommand('caption letter spacing wide', row).rejected[0].reason,
    /Caption Studio/);
  assert.match(parseCommand('make the boat letter spacing wide', row).rejected[0].reason,
    /typography choice/);
  assert.match(parseCommand('headline letter spacing', row).rejected[0].reason,
    /needs a spacing/);
  assert.match(parseCommand('headline original letter spacing', row).rejected[0].reason,
    /already uses the original letter spacing/);
  // Apply field-marks only letterSpacing; summary shows
  // track; original spacing clears the override.
  const applied = applyActions(row,
    parseCommand('headline letter spacing 0.1em', row).actions);
  const appliedHead = applied.scenes[0].elements.find(e => e.id === 'head')!;
  assert.equal(appliedHead.letterSpacing, 0.1);
  assert.deepEqual(appliedHead.manualFields, ['letterSpacing']);
  assert.match(summaryText(applied.scenes), /track0\.1em/);
  assert.match(parseCommand('headline letter spacing 0.1em', applied.scenes)
    .rejected[0].reason, /already uses 0\.1em letter spacing/);
  const cleared = applyActions(applied.scenes,
    parseCommand('headline original letter spacing', applied.scenes).actions);
  assert.equal(cleared.scenes[0].elements
    .find(e => e.id === 'head')!.letterSpacing, undefined);
  // Model names land, unknown/object/already refused;
  // copy-style carries tracking typography to typography.
  assert.deepEqual(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', letterSpacing: 'wide' }])
    .actions, [{ kind: 'set-typography', scene: 0, layer: 'eye', letterSpacing: 0.05 }]);
  assert.equal(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', letterSpacing: 'wobbly' },
     { kind: 'set-typography', scene: 0, layer: 'eye', letterSpacing: 0.31 },
     { kind: 'set-typography', scene: 0, layer: 'boat', letterSpacing: 0.1 }])
    .rejected.length, 3);
  const copied = validateActions(applied.scenes,
    [{ kind: 'copy-style', scene: 0, layer: 'head', toLayer: 'eye' }]);
  assert.equal((copied.actions[0] as { style?: Record<string, unknown> })
    .style?.letterSpacing, 0.1);
  // Hers never touched; checker names broken tracking.
  const hers = [scene([bg(), el(), { ...head(), manualEdit: true }])];
  assert.equal(parseCommand('make the headline letter spacing wide', hers)
    .actions.length, 0);
  assert.ok(checkScenes([scene([bg(), el(), { ...head(), letterSpacing: 0.31 }])])
    .some(i => i.code === 'layer-letter-spacing'));
  assert.match(AGENT_SYSTEM_PROMPT, /letterSpacing\?/);
});

test('owner verdict: headline line height sets like her Inspector select, never silently dropped', () => {
  const head = () => el({ id: 'head', type: 'heading',
    label: 'Director headline', text: 'Morning Ferry', fontSize: 64, zIndex: 20 });
  const eye = () => el({ id: 'eye', type: 'body',
    label: 'Director eyebrow', text: 'RIVER NEWS', fontSize: 20, zIndex: 21 });
  const row = [scene([bg(), el(), head(), eye()])];
  // Named, exact unitless/percent/px, relative,
  // all-typography, Bengali/Hindi forms.
  assert.deepEqual(parseCommand('make the headline line height loose', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.75 }]);
  assert.deepEqual(parseCommand('headline line height 1.5', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.5 }]);
  assert.deepEqual(parseCommand('headline leading 150%', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.5 }]);
  assert.deepEqual(parseCommand('headline line height 96px', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.5 }]);
  assert.deepEqual(parseCommand('increase headline line spacing', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.25 }]);
  assert.deepEqual(parseCommand('make the eyebrow line height tighter', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', lineHeight: 1.3 }]);
  assert.equal(parseCommand('make all typography line height loose', row).actions.length, 2);
  assert.deepEqual(parseCommand('হেডলাইন লাইনের ফাঁক বাড়াও', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.25 }]);
  assert.deepEqual(parseCommand('हेडलाइन लाइन अंतर बढ़ाओ', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', lineHeight: 1.25 }]);
  // Controls keep their readings: object add, quoted
  // words, caption pill, object layer, missing value,
  // letter spacing beside it untouched.
  assert.equal(parseCommand('add a loose line height sign', row).actions[0]?.kind,
    'add-layer');
  assert.equal((parseCommand('make the headline "Line Height"', row).actions[0] as
    { text?: string }).text, 'Line Height');
  assert.match(parseCommand('caption line height loose', row).rejected[0].reason,
    /Caption Studio/);
  assert.match(parseCommand('make the boat line height loose', row).rejected[0].reason,
    /typography choice/);
  assert.match(parseCommand('headline line height', row).rejected[0].reason,
    /needs a height/);
  assert.match(parseCommand('headline original line height', row).rejected[0].reason,
    /already uses the original line height/);
  assert.deepEqual(parseCommand('headline letter spacing wide', row).actions,
    [{ kind: 'set-typography', scene: 0, layer: 'head', letterSpacing: 0.05 }]);
  // Apply field-marks only lineHeight; summary shows lh;
  // original line height clears the override.
  const applied = applyActions(row,
    parseCommand('headline line height 1.5', row).actions);
  const appliedHead = applied.scenes[0].elements.find(e => e.id === 'head')!;
  assert.equal(appliedHead.lineHeight, 1.5);
  assert.deepEqual(appliedHead.manualFields, ['lineHeight']);
  assert.match(summaryText(applied.scenes), /lh1\.5/);
  assert.match(parseCommand('headline line height 1.5', applied.scenes)
    .rejected[0].reason, /already uses 1\.5 line height/);
  const cleared = applyActions(applied.scenes,
    parseCommand('headline original line height', applied.scenes).actions);
  assert.equal(cleared.scenes[0].elements
    .find(e => e.id === 'head')!.lineHeight, undefined);
  // Model names land, unknown/object/already refused;
  // copy-style carries leading typography to typography.
  assert.deepEqual(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', lineHeight: 'loose' }])
    .actions, [{ kind: 'set-typography', scene: 0, layer: 'eye', lineHeight: 1.75 }]);
  assert.equal(validateActions(row,
    [{ kind: 'set-typography', scene: 0, layer: 'eye', lineHeight: 'wobbly' },
     { kind: 'set-typography', scene: 0, layer: 'eye', lineHeight: 2.1 },
     { kind: 'set-typography', scene: 0, layer: 'boat', lineHeight: 1.5 }])
    .rejected.length, 3);
  const copied = validateActions(applied.scenes,
    [{ kind: 'copy-style', scene: 0, layer: 'head', toLayer: 'eye' }]);
  assert.equal((copied.actions[0] as { style?: Record<string, unknown> })
    .style?.lineHeight, 1.5);
  // Hers never touched; checker names broken leading.
  const hers = [scene([bg(), el(), { ...head(), manualEdit: true }])];
  assert.equal(parseCommand('make the headline line height loose', hers)
    .actions.length, 0);
  assert.ok(checkScenes([scene([bg(), el(), { ...head(), lineHeight: 2.1 }])])
    .some(i => i.code === 'layer-line-height'));
  assert.match(AGENT_SYSTEM_PROMPT, /lineHeight\?/);
});
