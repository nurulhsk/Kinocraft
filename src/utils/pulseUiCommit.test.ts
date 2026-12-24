import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preserveManualEdits } from './pulseUiCommit';
import type { Scene, CanvasElement } from '../types/studio';

const el = (id: string, label: string, extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id, type: 'heading', label, x: 10, y: 10, width: 40, height: 20,
  color: '#fff', fontSize: 48, opacity: 1, animation: 'fade', delay: 0, zIndex: 1, ...extra,
});
const scene = (id: string, caption: string, elements: CanvasElement[], extra: Partial<Scene> = {}): Scene => ({
  id, title: caption, duration: 2, backgroundType: 'solid', backgroundColor: '#111',
  transition: 'cut', caption, elements, ...extra,
});

test('owner verdict: manual edits survive Build Scenes regeneration', () => {
  const current = [scene('old-1', "There's a beautiful word", [
    el('a', 'Director headline', { text: 'Her words', x: 33, manualEdit: true }),
    el('b', 'Director subject visual', { zIndex: 2 }),
    el('c', 'Her own sticker', { type: 'image', manualEdit: true, zIndex: 3 }),
  ], { manualDeleted: ['image|Director grade overlay'], manualFields: ['backgroundColor'], backgroundColor: '#224422', transition: 'slide', transitionSource: 'manual' })];
  const generated = [scene('new-1', "There's a beautiful word", [
    el('n1', 'Director headline', { text: "There's" }),
    el('n2', 'Director subject visual', { zIndex: 2, x: 55 }),
    el('n3', 'Director grade overlay', { type: 'image', zIndex: 4 }),
  ], { backgroundColor: '#999999' })];
  const [merged] = preserveManualEdits(current, generated);
  const headline = merged.elements.find(e => e.label === 'Director headline')!;
  assert.equal(headline.text, 'Her words'); // her text, not regenerated
  assert.equal(headline.x, 33);
  assert.ok(merged.elements.some(e => e.label === 'Her own sticker')); // added layer kept
  assert.ok(!merged.elements.some(e => e.label === 'Director grade overlay')); // deletion kept
  assert.equal(merged.elements.find(e => e.label === 'Director subject visual')!.x, 55); // untouched refreshes
  assert.equal(merged.backgroundColor, '#224422'); // her scene field wins
  assert.equal(merged.transition, 'slide'); // manual transition kept
  assert.equal(merged.transitionSource, 'manual');
});

test('unmatched regenerated scene is untouched; caption match beats position', () => {
  const current = [
    scene('o1', 'First line', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Second line', []),
  ];
  const generated = [
    scene('n1', 'Second line', [el('x', 'Director headline', { text: 'New' })]),
    scene('n2', 'First line', [el('y', 'Director headline', { text: 'Regen' })]),
    scene('n3', 'Brand new line', [el('z', 'Director headline', { text: 'Fresh' })]),
  ];
  const merged = preserveManualEdits(current, generated);
  assert.equal(merged[1].elements[0].text, 'Mine');
  assert.equal(merged[0].elements[0].text, 'New');
  assert.equal(merged[2].elements[0].text, 'Fresh');
});

test('duplicate/rename/delete-one do not wipe same-label layers', () => {
  const current = [scene('o', 'Line', [
    el('a', 'Director headline', { text: 'Original' }),
    el('dup', 'Director headline', { text: 'Copy', manualEdit: true, manualAdded: true, zIndex: 2 }),
    el('ren', 'My title', { manualEdit: true, manualOrigin: 'heading|Director eyebrow', zIndex: 3 }),
  ], { manualDeleted: ['heading|Director subject visual'] })];
  const generated = [scene('n', 'Line', [
    el('n1', 'Director headline', { text: 'Regen' }),
    el('n2', 'Director eyebrow', { zIndex: 3 }),
    el('n3', 'Director subject visual', { zIndex: 4 }),
    el('n4', 'Director subject visual', { zIndex: 5 }),
  ])];
  const [merged] = preserveManualEdits(current, generated);
  assert.equal(merged.elements.filter(e => e.label === 'Director headline').length, 2); // original + her copy
  assert.ok(!merged.elements.some(e => e.label === 'Director eyebrow')); // renamed layer replaces it
  assert.ok(merged.elements.some(e => e.label === 'My title'));
  assert.equal(merged.elements.filter(e => e.label === 'Director subject visual').length, 1); // one deletion, one stays
});

test('owner verdict: hand-added/duplicated scenes survive regeneration whole', () => {
  const current = [
    scene('o1', 'First line', [el('a', 'Director headline', { text: 'Old' })]),
    scene('dup', 'First line', [el('d', 'Director headline', { text: 'Her duplicate' })], { manualAdded: true, title: 'First line Copy' }),
    scene('mine', 'My own scene', [el('m', 'Scene Heading', { text: 'Mine' })], { manualAdded: true }),
  ];
  const generated = [scene('n1', 'First line', [el('x', 'Director headline', { text: 'Regen' })])];
  const merged = preserveManualEdits(current, generated);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].elements[0].text, 'Regen'); // generated scene matched the original, not the duplicate
  assert.equal(merged[1].title, 'First line Copy');
  assert.equal(merged[1].elements[0].text, 'Her duplicate');
  assert.equal(merged[2].caption, 'My own scene');
  // Reload re-direct regenerates from the same scenes (same ids):
  // her scenes must not double.
  const reloaded = preserveManualEdits(current, current.map(s => ({ ...s })));
  assert.equal(reloaded.length, 3);
});

test('owner verdict: deleted generated scene stays deleted, her scene order survives regeneration', () => {
  // She deleted one of two "Same line" scenes (tombstone on the
  // first remaining scene) and reordered: Second, Same, First.
  const current = [
    scene('o2', 'Second line', [], { manualOrder: 0, manualDeletedScenes: ['same line'] }),
    scene('o1a', 'Same line', [el('a', 'Director headline', { text: 'Kept' })], { manualOrder: 1 }),
    scene('o1', 'First line', [], { manualOrder: 2 }),
  ];
  const generated = [
    scene('n1', 'First line', []),
    scene('n2', 'Same line', [el('x', 'Director headline', { text: 'Regen A' })]),
    scene('n3', 'Same line', [el('y', 'Director headline', { text: 'Regen B' })]),
    scene('n4', 'Second line', []),
  ];
  const merged = preserveManualEdits(current, generated);
  assert.deepEqual(merged.map(s => s.caption), ['Second line', 'Same line', 'First line']); // her order, one Same removed
  assert.ok(merged[0].manualDeletedScenes?.includes('same line')); // deletion remembered next build
  assert.deepEqual(merged.map(s => s.manualOrder), [0, 1, 2]);
  // Reload re-direct from the same scenes: nothing filtered/doubled.
  const reloaded = preserveManualEdits(current, current.map(s => ({ ...s })));
  assert.deepEqual(reloaded.map(s => s.caption), ['Second line', 'Same line', 'First line']);
  // Re-adding that caption by hand cancels the tombstone.
  const reAdded = [...current, scene('mine', 'Same line', [], { manualAdded: true, title: 'Mine' })];
  const merged2 = preserveManualEdits(reAdded, generated);
  assert.equal(merged2.filter(s => s.caption === 'Same line').length, 3); // two generated + hers
});

test('owner verdict: hand-edited caption still matches and survives regeneration', () => {
  // She rewrote the caption in Caption Studio / inspector and set
  // highlights + a caption window. Scene count also changed, so
  // position fallback cannot save her — matching must use the
  // caption the scene had before her edit.
  const current = [
    scene('o1', 'Her own words now', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })], {
      manualCaptionOrigin: 'the original spoken line',
      manualFields: ['caption', 'captionHighlightedWords', 'captionWindow'],
      captionHighlightedWords: [1, 3],
      captionWindow: { startSec: 0.2, endSec: 1.8 },
    }),
    scene('o2', 'Second line', []),
  ];
  const generated = [
    scene('n0', 'A new opening line', []),
    scene('n1', 'The original spoken line', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Second line', []),
  ];
  const merged = preserveManualEdits(current, generated);
  assert.equal(merged.length, 3);
  assert.equal(merged[1].caption, 'Her own words now'); // her caption, not regenerated
  assert.deepEqual(merged[1].captionHighlightedWords, [1, 3]);
  assert.deepEqual(merged[1].captionWindow, { startSec: 0.2, endSec: 1.8 });
  assert.equal(merged[1].elements[0].text, 'Mine'); // her layer edit rides along
  assert.equal(merged[1].manualCaptionOrigin, 'the original spoken line'); // next build still matches
});

test('owner verdict: hand-cleared SFX and hand grade survive regeneration', () => {
  // She cleared the layer SFX in the Foley panel and set a scene
  // grade in ChromaCraft. Build Scenes must not bring the sound
  // back or overwrite her grade with the regenerated one.
  const grade = { enabled: true, exposure: 12 } as Scene['colorGrade'];
  const current = [scene('o', 'Boat line', [
    el('a', 'Director subject visual', { manualEdit: true, manualOrigin: 'heading|Director subject visual', soundFx: undefined }),
    el('b', 'Director headline', { text: 'Old' }),
  ], { manualFields: ['colorGrade'], colorGrade: grade })];
  const generated = [scene('n', 'Boat line', [
    el('n1', 'Director subject visual', { soundFx: { enabled: true, preset: 'pro-soft-slide' } as CanvasElement['soundFx'] }),
    el('n2', 'Director headline', { text: 'Regen' }),
  ], { colorGrade: { enabled: true, exposure: -20 } as Scene['colorGrade'] })];
  const [merged] = preserveManualEdits(current, generated);
  assert.equal(merged.elements.find(e => e.label === 'Director subject visual')!.soundFx, undefined);
  assert.deepEqual(merged.colorGrade, grade);
  assert.equal(merged.elements.find(e => e.label === 'Director headline')!.text, 'Regen'); // untouched still refreshes
});
