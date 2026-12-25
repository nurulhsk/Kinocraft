import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleSelectionAt, isDecorativeOverlay, pointInElement } from './stageSelection';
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

test('owner verdict: full-frame decorative pattern is effect, object pattern is hers', () => {
  // Offline/PulseCut editorial scene: full-frame pattern effect at
  // z0 under the separate object/text layers. It must not own the
  // click or sit in the cycle stack; the object above it does.
  const scene = [
    el('pattern', 'Decorative pattern', { type: 'pattern-visual', zIndex: 0 }),
    el('icon', 'Topic illustration', { type: 'vector-icon', x: 67, y: 25, width: 26, height: 40, zIndex: 2 }),
    el('text', 'Narration excerpt', { type: 'heading', x: 7, y: 23, width: 54, height: 52, zIndex: 3 }),
  ];
  assert.ok(isDecorativeOverlay(scene[0]));
  assert.equal(cycleSelectionAt(scene, 'pattern', 75, 40), 'icon');
  assert.equal(cycleSelectionAt(scene, 'icon', 75, 40), null);
  // An object-sized pattern asset is a real layer, never click-through,
  // and her own full-frame pattern stays hers.
  assert.ok(!isDecorativeOverlay(el('x', 'Kinetic Backdrop',
    { type: 'pattern-visual', x: 50, y: 10, width: 42, height: 80 })));
  assert.ok(!isDecorativeOverlay(el('x', 'Decorative pattern',
    { type: 'pattern-visual', manualAdded: true })));
});

test('owner verdict: still setting bands never own the object click', () => {
  // Compiled scene measured 2026-12-24: the wide foreground reed
  // band (93x23) sat over the hero ship's centre and the street
  // road band (100x20) over the hospital detail's centre, so a
  // paused click on the object selected transparent setting.
  const scene = [
    el('river', 'Sentence illustration / ship-boat / Setting midground / Riverbank river',
      { x: 0, y: 48.5, width: 100, height: 51.5, zIndex: 5 }),
    el('hero', 'Sentence illustration / ship-boat / Hero ship-boat',
      { x: 26, y: 45, width: 62, height: 55, zIndex: 8 }),
    el('reed', 'Sentence illustration / ship-boat / Foreground and people / Riverbank reed',
      { x: 6, y: 72, width: 93, height: 23, zIndex: 12 }),
    el('sun', 'Sentence illustration / ship-boat / Setting background / Riverbank sun',
      { x: 70, y: 5, width: 14, height: 18, zIndex: 1 }),
    el('train', 'Sentence illustration / train / Setting midground / Station train',
      { x: 17, y: 38, width: 83, height: 35, zIndex: 5 }),
    el('witness', 'Sentence illustration / school / Foreground and people / Witness',
      { x: 80, y: 68, width: 13, height: 27, zIndex: 17 }),
    el('lamp', 'Sentence illustration / street / Foreground and people / Street lamp',
      { x: 88, y: 40, width: 8, height: 40, zIndex: 14 }),
  ];
  for (const id of ['river', 'reed']) {
    assert.ok(isDecorativeOverlay(scene.find((e) => e.id === id)!), id);
  }
  // Atmosphere, living midground, people and a grabbable narrow
  // foreground object stay clickable; her own band stays hers.
  for (const id of ['hero', 'sun', 'train', 'witness', 'lamp']) {
    assert.ok(!isDecorativeOverlay(scene.find((e) => e.id === id)!), id);
  }
  assert.ok(!isDecorativeOverlay(el('x',
    'Sentence illustration / ship-boat / Foreground and people / Riverbank reed',
    { x: 6, y: 72, width: 93, height: 23, manualAdded: true })));
  // Numbered foreground plane, slightly narrower stone band: same
  // ground, same rule.
  assert.ok(isDecorativeOverlay(el('x',
    'Sentence illustration / farm-crop / Foreground and people 1 / Field stone',
    { x: 11, y: 87, width: 82, height: 9 })));
  // Click on the hero centre (57, 72) reaches the hero, and a
  // panel-selected reed band hands the click to the hero too.
  assert.equal(cycleSelectionAt(scene, 'reed', 57, 72), 'hero');
  assert.equal(cycleSelectionAt(scene, 'river', 57, 72), 'hero');
});

test('owner verdict: foreground floor material is setting at any width, objects stay clickable', () => {
  // Compiled scenes measured 2026-12-25: the kitchen/home/library
  // rug (38 wide), riverbank stone/clay, field dirt and workshop
  // sawdust sat under the old width>=80 gate, so the floor slid
  // up, drifted against the still setting, owned the click over
  // its box and staggered like an object. The 100-wide riverbank
  // near strip escaped by name. Floor/ground material is setting
  // whatever its width; foreground objects and people are not.
  for (const [label, width] of [
    ['Sentence illustration / water-drop / Foreground and people / Kitchen rug', 38],
    ['Sentence illustration / village-home / Foreground and people / Home rug', 38],
    ['Sentence illustration / village-home / Foreground and people / Riverbank stone', 7],
    ['Sentence illustration / village-home / Foreground and people / Riverbank clay', 10],
    ['Sentence illustration / farm-crop / Foreground and people / Field dirt', 30],
    ['Sentence illustration / workshop / Foreground and people / Workshop sawdust', 16],
    ['Sentence illustration / village-home / Foreground and people / Riverbank near', 100],
  ] as const) {
    assert.ok(isDecorativeOverlay(el('x', label, { x: 30, y: 85, width, height: 10 })), label);
  }
  for (const [label, width] of [
    ['Sentence illustration / water-drop / Foreground and people / Kitchen stool', 13],
    ['Sentence illustration / water-drop / Foreground and people / Kitchen basket', 11],
    ['Sentence illustration / school / Foreground and people / Library ladder', 10],
    ['Sentence illustration / village-home / Foreground and people / Home plant', 14],
    ['Sentence illustration / school / Foreground and people / Witness', 17],
    ['Sentence illustration / street / Foreground and people / Street lamp', 8],
  ] as const) {
    assert.ok(!isDecorativeOverlay(el('x', label, { x: 30, y: 60, width, height: 20 })), label);
  }
  // Her own rug stays hers.
  assert.ok(!isDecorativeOverlay(el('x',
    'Sentence illustration / village-home / Foreground and people / Home rug',
    { x: 30, y: 81, width: 38, height: 18, manualAdded: true })));
});

test('owner verdict: click cycle follows the rotated layer she sees, not its unrotated box', () => {
  // A wide bar rotated 90° draws as a vertical strip; the cycle
  // stack used the unrotated box, so it invented the bar at empty
  // points and skipped it where the strip actually is.
  const scene = [
    el('bottom', 'Boat', { x: 40, y: 10, width: 20, height: 80, zIndex: 1 }),
    el('mid', 'Lighthouse', { x: 40, y: 10, width: 20, height: 80, zIndex: 2 }),
    el('bar', 'Banner', { x: 10, y: 45, width: 80, height: 10, zIndex: 3, rotation: 90 }),
  ];
  assert.equal(cycleSelectionAt(scene, 'bar', 50, 20, 1), 'mid');
  assert.equal(cycleSelectionAt(scene, 'mid', 50, 20, 1), 'bottom');
  assert.equal(cycleSelectionAt(scene, 'bottom', 50, 20, 1), 'bar');
  // Inside the unrotated box but off the drawn strip: no stack.
  assert.equal(cycleSelectionAt(scene, 'mid', 20, 50, 1), null);
  // Aspect matters: on a 9:16 stage the same bar's strip is
  // shorter in y-percent, so (50,20) misses and (50,30) hits.
  const bar = scene[2];
  assert.ok(!pointInElement(bar, 50, 20, 9 / 16));
  assert.ok(pointInElement(bar, 50, 30, 9 / 16));
  // Unrotated layers keep the plain box test at any aspect.
  assert.ok(pointInElement(scene[0], 50, 20, 9 / 16));
  assert.ok(!pointInElement(scene[0], 20, 50, 9 / 16));
});
