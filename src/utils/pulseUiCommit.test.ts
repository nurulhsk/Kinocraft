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
