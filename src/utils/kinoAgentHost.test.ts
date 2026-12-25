import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentResultSummary, applyAgentBgm, applyAgentCaptions, fillAgentArt, libraryArtFor, needsAgentArt, spliceRebuiltScenes } from './kinoAgentHost';
import { runAgentCommand } from './kinoAgent';
import { createDefaultBackgroundMusicConfig } from './voxScoreEngine';
import type { CanvasElement, Scene } from '../types/studio';

const el = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'boat', type: 'image', label: 'Director subject visual: boat',
  x: 24, y: 30, width: 52, height: 40, color: '#ffffff', fontSize: 16,
  opacity: 1, animation: 'fade', delay: 0.4, zIndex: 10, diagram: true, ...extra,
});
const scene = (elements: CanvasElement[]): Scene => ({
  id: 's1', title: 'Boat', duration: 5, backgroundType: 'gradient',
  backgroundColor: '#16283F', transition: 'cut',
  caption: 'The boat crossed the river past the lighthouse', elements,
} as Scene);

test('owner verdict: agent-added object gets real transparent art, manual layer untouched', async () => {
  const mine = el({ id: 'mine', label: 'My note', manualEdit: true });
  const before = [scene([mine])];
  const result = runAgentCommand(before as never, 'add a lighthouse');
  assert.equal(result.actions.length, 1);
  const art = await fillAgentArt(result.scenes as Scene[]);
  const added = art.scenes[0].elements.find(e => /-agent-\d+$/.test(e.id))!;
  assert.ok(added.imageUrl?.startsWith('data:image/svg+xml'), 'library art filled');
  assert.equal(added.fullBleed, false);
  assert.equal(added.diagram, true);
  // Transparent cut-out: no full-canvas background rect baked in.
  const svg = decodeURIComponent(added.imageUrl!.split(',')[1]);
  assert.ok(!/<rect[^>]*width="480"[^>]*height="300"/.test(svg), 'no baked background');
  // Her manual layer is the same object, byte for byte.
  assert.equal(art.scenes[0].elements.find(e => e.id === 'mine'), mine);
  assert.deepEqual(art.filled, ['lighthouse']);
});

test('beyond-library object: VectorForge draw fills it, failure is honest', async () => {
  const result = runAgentCommand([scene([])] as never, 'add a quokka');
  assert.equal(result.actions.length, 1);
  const noDraw = await fillAgentArt(result.scenes as Scene[]);
  assert.deepEqual(noDraw.unfilled, ['quokka']);
  const drawn = await fillAgentArt(result.scenes as Scene[], {
    drawVector: async name => `data:image/svg+xml,${name}`,
  });
  assert.deepEqual(drawn.filled, ['quokka']);
  const failed = await fillAgentArt(result.scenes as Scene[], {
    drawVector: async () => { throw new Error('ollama off'); },
  });
  assert.deepEqual(failed.unfilled, ['quokka']);
});

test('needsAgentArt only matches brand-new agent layers without art', () => {
  assert.equal(needsAgentArt(el({ id: 's1-agent-3' })), true);
  assert.equal(needsAgentArt(el({ id: 's1-agent-3', imageUrl: 'x' })), false);
  assert.equal(needsAgentArt(el({ id: 's1-agent-3', manualEdit: true })), false);
  assert.equal(needsAgentArt(el({ id: 'boat' })), false);
  assert.ok(libraryArtFor('lighthouse'));
  assert.equal(libraryArtFor('quokka'), null);
});

test('agent BGM: her manual choice survives model suggestion, typed command wins', () => {
  const hers = { ...createDefaultBackgroundMusicConfig(null), manualChoice: true, baseVolume: 0.5, enabled: true };
  assert.equal(applyAgentBgm(hers, { enabled: false }, false), hers);
  const commanded = applyAgentBgm(hers, { enabled: false }, true);
  assert.equal(commanded.enabled, false);
  assert.equal(commanded.manualChoice, true);
  const auto = createDefaultBackgroundMusicConfig(null);
  assert.equal(applyAgentBgm(auto, { volume: 0.2 }, false).baseVolume, 0.2);
  assert.equal(applyAgentBgm(auto, undefined, true), auto);
});

test('summary says what changed and what was refused, never "complete"', () => {
  const result = runAgentCommand([scene([el({ manualEdit: true })])] as never, 'remove the boat');
  const text = agentResultSummary(result as never);
  assert.match(text, /refused:.*manual/);
  assert.ok(!/complete/i.test(text));
});

test('owner verdict: rebuild runs PulseCut itself, only requested scene changes', () => {
  const s = (id: string, extra: Partial<Scene> = {}): Scene =>
    ({ ...scene([]), id, caption: `line ${id}`, ...extra } as Scene);
  const current = [s('a'), s('b'), s('c', { manualAdded: true })];
  // PulseCut re-directed the whole timeline (new objects, same ids).
  const rebuiltAll = [s('a', { title: 'A2' }), s('b', { title: 'B2' }), s('c', { title: 'C2' })];
  const { scenes, rebuilt } = spliceRebuiltScenes(current, rebuiltAll, [1, 2, 9]);
  assert.deepEqual(rebuilt, [1]);
  assert.equal(scenes[0], current[0], 'unrequested scene is the same object');
  assert.equal(scenes[1].title, 'B2', 'requested scene is the PulseCut rebuild');
  assert.equal(scenes[2], current[2], 'her hand-added scene is never rebuilt');
  // Nothing replaced -> original array back, no fake change.
  const none = spliceRebuiltScenes(current, current, [0]);
  assert.equal(none.scenes, current);
  assert.deepEqual(none.rebuilt, []);
  // Summary: past tense when PulseCut ran, honest when it did not —
  // never "rebuild it with Build Scenes" sent back to her.
  const result = runAgentCommand(current as never, 'rebuild scene 2');
  assert.deepEqual(result.rebuildRequests.map(r => r.scene), [1]);
  assert.match(agentResultSummary(result as never, undefined, [1]), /PulseCut rebuilt scene 2/);
  const notRun = agentResultSummary(result as never);
  assert.match(notRun, /did not run/);
  assert.ok(!/with Build Scenes/.test(notRun));
});

test('owner verdict: agent captions land on her showCaptions toggle only when asked', () => {
  assert.equal(applyAgentCaptions(true, false), false);
  assert.equal(applyAgentCaptions(false, true), true);
  assert.equal(applyAgentCaptions(true, undefined), true);
  assert.equal(applyAgentCaptions(false, undefined), false);
});
