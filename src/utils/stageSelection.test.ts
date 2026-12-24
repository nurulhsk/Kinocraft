import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleSelectionAt, isDecorativeOverlay } from './stageSelection';
import type { CanvasElement } from '../types/studio';

const el = (id: string, label: string, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id, type: 'image', label, x: 0, y: 0, width: 100, height: 100,
  color: '#fff', fontSize: 16, opacity: 1, animation: 'fade', delay: 0, zIndex: 1, ...extra,
});

test('owner verdict: full-frame effect layers never block the separate object layer', () => {
  // Every full-frame decorative/effect layer is click-through while
  // editing, particles and letterbox included — the object under
  // them stays reachable on the stage.
  for (const label of [
    'Director backdrop: Boat', 'Director background effect v11',
    'Director grade overlay', 'Director text scrim', 'Director song dim',
    'Director particles', 'Director letterbox top', 'Director letterbox bottom',
    // Typographic background/effect grounds: same rule.
    'Scene Template / colour-block ground', 'Vector Forge / pattern ground',
  ]) assert.ok(isDecorativeOverlay(el('x', label)), label);
  // Real layers are never click-through.
  for (const label of [
    'Director subject visual: Boat', 'Director headline', 'Director eyebrow',
    'Director comparison left visual: Boat', 'Her own sticker',
    'Scene Template / icon disc', 'Evidence / chart bar',
    'MotionForge / list build card',
  ]) assert.ok(!isDecorativeOverlay(el('x', label)), label);
});

test('owner verdict: selected backdrop cycles to the object, never traps her', () => {
  const scene = [
    el('backdrop', 'Director backdrop: Boat', { zIndex: 9 }),
    el('object', 'Director subject visual: Boat', { x: 30, y: 30, width: 40, height: 40, zIndex: 10 }),
    el('particles', 'Director particles', { zIndex: 12 }),
    el('headline', 'Director headline', { type: 'heading', x: 10, y: 8, width: 50, height: 14, zIndex: 20 }),
  ];
  // Backdrop selected in Layers panel, click on the object: object wins.
  assert.equal(cycleSelectionAt(scene, 'backdrop', 50, 50), 'object');
  // Particles selected, same: object wins, particles never in the stack.
  assert.equal(cycleSelectionAt(scene, 'particles', 50, 50), 'object');
  // Object selected, click again over headline+object overlap cycles.
  const overlap = [
    el('object', 'Director subject visual: Boat', { x: 30, y: 30, width: 40, height: 40, zIndex: 10 }),
    el('headline', 'Director headline', { type: 'heading', x: 30, y: 30, width: 40, height: 40, zIndex: 20 }),
  ];
  assert.equal(cycleSelectionAt(overlap, 'headline', 50, 50), 'object');
  assert.equal(cycleSelectionAt(overlap, 'object', 50, 50), 'headline');
  // Nothing real under the point: selection stays.
  assert.equal(cycleSelectionAt(scene, 'backdrop', 95, 95), null);
});

test('owner verdict: compiled background and paper grain never block the object', () => {
  // Compiled sentence-illustration scene: still background plane
  // (the one full-frame layer), hero object in its own box, paper
  // grain effect topmost covering most of the frame. Before this,
  // grain/background were not decorative, so a paused click on the
  // hero hit grain first and the separate object layer could not
  // be reached on stage — the baked-layer verdict at click level.
  const scene = [
    el('bg', 'Sentence illustration / ship-boat / Setting background', { zIndex: -12 }),
    el('hero', 'Sentence illustration / ship-boat / Hero ship-boat',
      { x: 10, y: 30, width: 60, height: 50, zIndex: 18 }),
    el('word', 'Sentence illustration / ship-boat / word',
      { type: 'heading', x: 10, y: 32, width: 40, height: 12, zIndex: 20 }),
    el('grain', 'Sentence illustration / ship-boat / Paper grain',
      { x: 5, y: 6, width: 84, height: 86, zIndex: 25 }),
    el('frame', 'Sentence illustration / ship-boat / Foreground frame vignette',
      { x: 0, y: 0, width: 100, height: 60, zIndex: 24 }),
  ];
  for (const id of ['bg', 'grain', 'frame']) {
    assert.ok(isDecorativeOverlay(scene.find((e) => e.id === id)!), id);
  }
  for (const id of ['hero', 'word']) {
    assert.ok(!isDecorativeOverlay(scene.find((e) => e.id === id)!), id);
  }
  // Grain selected in the panel, click on the hero: hero wins.
  assert.equal(cycleSelectionAt(scene, 'grain', 40, 50), 'hero');
  assert.equal(cycleSelectionAt(scene, 'bg', 40, 50), 'hero');
  // Cycling from the hero reaches the word, never grain/background.
  assert.equal(cycleSelectionAt(scene, 'hero', 20, 35), 'word');
  assert.equal(cycleSelectionAt(scene, 'word', 20, 35), 'hero');
  // VectorForge staged background/effect parts are setting, not objects.
  for (const label of [
    'Vector Forge / Background sky', 'Vector Forge / Background effect / rain',
    'Vector Forge / Background effect / clouds',
  ]) assert.ok(isDecorativeOverlay(el('x', label, { width: 103, height: 103 })), label);
  assert.ok(!isDecorativeOverlay(el('x', 'Vector Forge / Boat hull')));
  // Her own added layer is never click-through, even named like grain.
  assert.ok(!isDecorativeOverlay(el('x',
    'Sentence illustration / ship-boat / Paper grain', { manualAdded: true })));
  // A full-frame layer that is not a compiled background stays hers.
  assert.ok(!isDecorativeOverlay(el('x', 'Her full-frame photo')));
});
