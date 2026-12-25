import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handDeleteScene, preserveManualEdits } from './pulseUiCommit';
import { layerToAsset } from './assetVault';
import { placeLibraryLayer } from './manualEdit';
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

test('owner verdict: duplicating the tombstone carrier does not delete an extra scene', () => {
  // She deleted ONE generated "Same line" scene; the tombstone rides
  // on the first remaining scene. Duplicating that scene used to
  // copy the tombstone, so regeneration deleted BOTH "Same line"
  // scenes. One hand deletion must filter exactly one scene.
  const current = [
    scene('a', 'First line', [], { manualDeletedScenes: ['same line'] }),
    scene('a-copy', 'First line', [], { manualAdded: true, title: 'First line Copy', manualDeletedScenes: ['same line'] }),
  ];
  const generated = [
    scene('n1', 'First line', []),
    scene('n2', 'Same line', []),
    scene('n3', 'Same line', []),
  ];
  const merged = preserveManualEdits(current, generated);
  assert.equal(merged.filter(s => s.caption === 'Same line').length, 1); // one deleted, one stays
  assert.ok(merged.some(s => s.title === 'First line Copy')); // her duplicate kept whole
  // The clone left as sole carrier still remembers the deletion.
  const soleCarrier = preserveManualEdits([current[1]], generated);
  assert.equal(soleCarrier.filter(s => s.caption === 'Same line').length, 1);
  // Two distinct deletions accumulated in one list still filter two.
  const twice = preserveManualEdits(
    [scene('a', 'First line', [], { manualDeletedScenes: ['same line', 'same line'] })],
    generated,
  );
  assert.equal(twice.filter(s => s.caption === 'Same line').length, 0);
});

test('owner verdict: hand-added scene keeps its place and itself on regeneration/reload', () => {
  // She reordered the timeline with her own scene first; splicing it
  // back at its old index after the generated scenes re-sorted put
  // it second. Her order is one order for the whole timeline.
  const current = [
    scene('a', 'Alpha', [], { manualOrder: 2 }),
    scene('hand', 'Hand scene', [el('h1', 'My photo', { type: 'image', x: 33 })], { manualAdded: true, manualOrder: 0 }),
    scene('b', 'Beta', [], { manualOrder: 1 }),
  ];
  const generated = [scene('n1', 'Alpha', []), scene('n2', 'Beta', [])];
  assert.deepEqual(preserveManualEdits(current, generated).map(s => s.caption),
    ['Hand scene', 'Beta', 'Alpha']);
  // Reload re-direct regenerates from the current scenes, hand-added
  // included, same ids: the bridge version must not replace hers.
  const reloadGen = [
    scene('a', 'Alpha', [el('g1', 'Director subject visual: boat', { type: 'image' })]),
    scene('hand', 'Hand scene', [el('g2', 'Director subject visual: village', { type: 'image', x: 50 })]),
    scene('b', 'Beta', []),
  ];
  const reloaded = preserveManualEdits(current, reloadGen);
  const hand = reloaded.find(s => s.caption === 'Hand scene')!;
  assert.deepEqual(hand.elements.map(e => [e.label, e.x]), [['My photo', 33]]);
  assert.equal(reloaded.filter(s => s.caption === 'Hand scene').length, 1); // no doubling
});

test('owner verdict: relabelled subject neither duplicates her object nor resurrects a deleted one', () => {
  // She hand-moved THE subject object; regeneration picks a
  // different subject label for the same line. Exact-label matching
  // left her Boat AND the new Ferry on stage together.
  const moved = [scene('o', 'The boat crossed the river', [
    el('bd', 'Director backdrop: Boat', { type: 'image', zIndex: 9 }),
    el('sub', 'Director subject visual: Boat', { type: 'image', x: 33, manualEdit: true, manualOrigin: 'image|Director subject visual: Boat', zIndex: 10 }),
  ])];
  const relabelled = [scene('n', 'The boat crossed the river', [
    el('nbd', 'Director backdrop: Ferry', { type: 'image', zIndex: 9 }),
    el('nsub', 'Director subject visual: Ferry', { type: 'image', x: 55, zIndex: 10 }),
  ])];
  const [merged] = preserveManualEdits(moved, relabelled);
  assert.deepEqual(merged.elements.map(e => [e.label, e.x]),
    [['Director backdrop: Ferry', 10], ['Director subject visual: Boat', 33]]);
  // She deleted the subject object; it must not return renamed.
  const deleted = [scene('o', 'The boat crossed the river',
    [el('bd', 'Director backdrop: Boat', { type: 'image', zIndex: 9 })],
    { manualDeleted: ['image|Director subject visual: Boat'] })];
  assert.deepEqual(preserveManualEdits(deleted, relabelled)[0].elements.map(e => e.label),
    ['Director backdrop: Ferry']);
  // Composed scene: she moved the SECOND object and regeneration
  // relabels only it — the first object must not be consumed.
  const composed = [scene('o', 'Boat and lighthouse', [
    el('a', 'Director subject visual: Boat', { type: 'image', x: 11, zIndex: 10 }),
    el('b', 'Director subject visual: Lighthouse', { type: 'image', x: 60, manualEdit: true, manualOrigin: 'image|Director subject visual: Lighthouse', zIndex: 11 }),
  ])];
  const composedGen = [scene('n', 'Boat and lighthouse', [
    el('x', 'Director subject visual: Boat', { type: 'image', x: 20, zIndex: 10 }),
    el('y', 'Director subject visual: Tower', { type: 'image', x: 62, zIndex: 11 }),
  ])];
  assert.deepEqual(preserveManualEdits(composed, composedGen)[0].elements.map(e => [e.label, e.x]),
    [['Director subject visual: Boat', 20], ['Director subject visual: Lighthouse', 60]]);
  // Whisper re-transcription punctuation + a changed scene count:
  // her edit still finds its scene.
  const punctCurrent = [
    scene('o1', 'The boat crossed the river', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Second line', []),
  ];
  const punctGen = [
    scene('n0', 'A new opening', []),
    scene('n1', 'The boat crossed the river.', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Second line', []),
  ];
  assert.equal(preserveManualEdits(punctCurrent, punctGen)[1].elements[0].text, 'Mine');
});

test('owner verdict: re-transcribed or split caption still finds her manual edits', () => {
  // Whisper re-transcription changed a word and the scene count
  // changed too — exact caption matching lost her edit.
  const wordCurrent = [
    scene('o1', 'The boat crossed the wide river at dawn', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Second line here', []),
  ];
  const wordGen = [
    scene('n0', 'A new opening line', []),
    scene('n1', 'The boat crossed the wide river at dusk', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Second line here', []),
  ];
  assert.equal(preserveManualEdits(wordCurrent, wordGen)[1].elements[0].text, 'Mine');
  // Contraction + number form ("forty" -> "40").
  const numCurrent = [
    scene('o1', "There's forty taka in the tin box", [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Second line here', []),
  ];
  const numGen = [
    scene('n0', 'New opening', []),
    scene('n1', 'There is 40 taka in the tin box', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Second line here', []),
  ];
  assert.equal(preserveManualEdits(numCurrent, numGen)[1].elements[0].text, 'Mine');
  // The line split into two scenes: her edit rides the first half.
  const splitCurrent = [
    scene('o1', 'The boat crossed the river and reached the village', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Second line here', []),
  ];
  const splitGen = [
    scene('n1', 'The boat crossed the river', [el('x', 'Director headline', { text: 'Regen A' })]),
    scene('n2', 'and reached the village', [el('y', 'Director headline', { text: 'Regen B' })]),
    scene('n3', 'Second line here', []),
  ];
  assert.deepEqual(preserveManualEdits(splitCurrent, splitGen).map(s => s.elements[0]?.text),
    ['Mine', 'Regen B', undefined]);
  // A similar neighbouring line that matches exactly keeps its own
  // scene; similarity never steals it for the edited line.
  const neighbourCurrent = [
    scene('o1', 'The boat crossed the wide river at dawn', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'The boat crossed the wide river at dusk', [el('b', 'Director headline', { text: 'Neighbour', manualEdit: true })]),
  ];
  const neighbourGen = [
    scene('n0', 'A new opening line', []),
    scene('n1', 'The boat crossed the wide river at dusk', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'The boat crossed the wide river at dawn', [el('y', 'Director headline', { text: 'Regen' })]),
  ];
  assert.deepEqual(preserveManualEdits(neighbourCurrent, neighbourGen).slice(1).map(s => s.elements[0].text),
    ['Neighbour', 'Mine']);
  // She deleted the SECOND composed object; regeneration relabels
  // both. The kept object must stay, the deleted one must not
  // return renamed.
  const deletedSecond = [scene('o', 'Boat and lighthouse', [
    el('a', 'Director subject visual: Boat', { type: 'image', zIndex: 10 }),
  ], { manualDeleted: ['image|Director subject visual: Lighthouse'] })];
  const relabelledBoth = [scene('n', 'Boat and lighthouse', [
    el('x', 'Director subject visual: Ferry', { type: 'image', zIndex: 10 }),
    el('y', 'Director subject visual: Tower', { type: 'image', zIndex: 11 }),
  ])];
  assert.deepEqual(preserveManualEdits(deletedSecond, relabelledBoth)[0].elements.map(e => e.label),
    ['Director subject visual: Ferry']);
});

test('owner verdict: her own added layer survives its scene losing its line', () => {
  // Re-transcription merged her first line away: the scene found no
  // counterpart and her own photo layer vanished with it. Content
  // she added herself is rescued onto the nearest surviving scene;
  // a generated headline she merely edited belongs to the lost
  // line and is not carried onto a wrong scene.
  const current = [
    scene('o1', 'The boat crossed the river', [
      el('p', 'My photo', { type: 'image', x: 33, zIndex: 12, manualEdit: true, manualAdded: true }),
      el('h', 'Director headline', { text: 'Mine', manualEdit: true }),
    ]),
    scene('o2', 'The village woke early today', [el('b', 'Director headline', { text: 'Kept', manualEdit: true })]),
  ];
  const generated = [
    scene('n1', 'The village woke early today', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'A brand new closing line here', []),
  ];
  const merged = preserveManualEdits(current, generated);
  assert.deepEqual(merged[0].elements.map(e => [e.label, e.text ?? e.x]),
    [['Director headline', 'Kept'], ['My photo', 33]]);
  assert.ok(!merged.some(s => s.elements.some(e => e.text === 'Mine')));
  // No duplication when the scene does match: rescue stays silent.
  const matched = preserveManualEdits(current, [
    scene('n1', 'The boat crossed the river', []),
    scene('n2', 'The village woke early today', []),
  ]);
  assert.equal(matched.flatMap(s => s.elements).filter(e => e.label === 'My photo').length, 1);
});

test('owner verdict: duplicate occurrence, short line and merged lines keep her edits', () => {
  // Repeated caption, her edit on the SECOND occurrence, and
  // regeneration inserts another same-caption scene at the top:
  // first-come matching put her edit on the wrong occurrence.
  const dupCurrent = [
    scene('o1', 'Opening line here', []),
    scene('o2', 'The river rose', [el('a', 'Director headline', { text: 'First' })]),
    scene('o3', 'Middle line here', []),
    scene('o4', 'The river rose', [el('b', 'Director headline', { text: 'MineSecond', manualEdit: true })]),
    scene('o5', 'Closing line here', []),
  ];
  const dupGen = [
    scene('n0', 'The river rose', [el('x0', 'Director headline', { text: 'Regen0' })]),
    scene('n1', 'Opening line here', []),
    scene('n2', 'The river rose', [el('x2', 'Director headline', { text: 'Regen2' })]),
    scene('n3', 'Middle line here', []),
    scene('n4', 'The river rose', [el('x4', 'Director headline', { text: 'Regen4' })]),
    scene('n5', 'Closing line here', []),
  ];
  assert.deepEqual(preserveManualEdits(dupCurrent, dupGen).map(s => s.elements[0]?.text),
    ['Regen0', undefined, 'Regen2', undefined, 'MineSecond', undefined]);
  // Short line re-transcribed ("Boat sank" -> "Boat sunk") with a
  // changed scene count: her edit still finds its scene, while a
  // merely similar short line does not steal it.
  const shortCurrent = [
    scene('o1', 'Boat sank', [el('a', 'Director headline', { text: 'Mine', manualEdit: true })]),
    scene('o2', 'Village woke early', []),
  ];
  const shortGen = [
    scene('n0', 'New opening line', []),
    scene('n1', 'Boat sunk', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Village woke early', []),
  ];
  assert.equal(preserveManualEdits(shortCurrent, shortGen)[1].elements[0].text, 'Mine');
  const stealGen = [
    scene('n0', 'New opening line', []),
    scene('n1', 'Boat rose', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Village woke early', []),
  ];
  assert.equal(preserveManualEdits(shortCurrent, stealGen)[1].elements[0].text, 'Regen');
  // Two of her lines merged into one generated scene: similarity
  // tied, neither matched, both scenes' manual edits vanished.
  const mergedCurrent = [
    scene('o1', 'The boat crossed the river', [el('a', 'Director headline', { text: 'BoatMine', manualEdit: true })]),
    scene('o2', 'and reached the village shore', [el('b', 'Director headline', { text: 'VillageMine', manualEdit: true })]),
    scene('o3', 'Closing line here', []),
  ];
  const mergedGen = [
    scene('n1', 'The boat crossed the river and reached the village shore', [el('x', 'Director headline', { text: 'Regen' })]),
    scene('n2', 'Closing line here', []),
  ];
  assert.deepEqual(preserveManualEdits(mergedCurrent, mergedGen)[0].elements.map(e => e.text),
    ['BoatMine', 'VillageMine']);
});

test('owner verdict: deleted scene stays deleted when re-transcribed, orphan layer deletion remembered', () => {
  // She deleted "the boat crossed the river"; Whisper reworded it
  // on the next build and the exact tombstone let it walk back in.
  const current = [scene('o1', 'Remaining scene stays here', [], { manualDeletedScenes: ['the boat crossed the river'] })];
  const generated = [
    scene('n1', 'Remaining scene stays here', []),
    scene('n2', 'The boat crossed the wide river', []),
    scene('n3', 'A wholly different closing line', []),
  ];
  assert.deepEqual(preserveManualEdits(current, generated).map(s => s.caption),
    ['Remaining scene stays here', 'A wholly different closing line']);
  // A merely similar line she kept is never tombstone-filtered.
  const kept = [
    scene('o1', 'The boat crossed the wide river', [el('a', 'Director headline', { text: 'Kept', manualEdit: true })]),
    scene('o2', 'Remaining scene stays here', [], { manualDeletedScenes: ['the boat crossed the river'] }),
  ];
  const keptGen = [scene('n1', 'The boat crossed the wide river', []), scene('n2', 'Remaining scene stays here', [])];
  assert.equal(preserveManualEdits(kept, keptGen).length, 2);
  // Her layer deletion on a scene whose line vanished rides the
  // nearest surviving scene instead of being forgotten — as an
  // orphan record with the lost caption, not the carrier's own
  // deletion record.
  const orphan = [
    scene('o1', 'The boat crossed the river', [], { manualDeleted: ['image|Director grade overlay'] }),
    scene('o2', 'The village woke early today', []),
  ];
  const orphanGen = [scene('n1', 'The village woke early today', []), scene('n2', 'Brand new closing line here', [])];
  const merged = preserveManualEdits(orphan, orphanGen);
  assert.ok(merged.some(s => s.manualOrphanDeleted?.some(r => r.keys.includes('image|Director grade overlay'))));
  assert.ok(!merged.some(s => s.manualDeleted?.includes('image|Director grade overlay')));
});

test('owner verdict: orphan deletion never deletes in the carrier scene, applies when its line returns', () => {
  // She deleted the grade overlay on the BOAT scene. That line
  // vanished in re-transcription and the record rode the village
  // scene as its own manualDeleted — so on the next build the
  // village scene's overlay, which she never deleted there, was
  // removed too.
  const current = [
    scene('o1', 'The boat crossed the river', [], { manualDeleted: ['image|Director grade overlay'] }),
    scene('o2', 'The village woke early today', [el('g', 'Director grade overlay', { type: 'image' })]),
  ];
  const gen1 = [
    scene('n1', 'The village woke early today', [el('g1', 'Director grade overlay', { type: 'image' })]),
    scene('n2', 'Brand new closing line here', []),
  ];
  const build1 = preserveManualEdits(current, gen1);
  assert.ok(build1[0].elements.some(e => e.label === 'Director grade overlay'));
  // Next build, boat line still absent: village overlay stays.
  const gen2 = [
    scene('n3', 'The village woke early today', [el('g2', 'Director grade overlay', { type: 'image' })]),
    scene('n4', 'Brand new closing line here', []),
  ];
  const build2 = preserveManualEdits(build1, gen2);
  assert.ok(build2[0].elements.some(e => e.label === 'Director grade overlay'));
  // The boat line returns merged into the village caption: now
  // the deletion she made is honoured on that scene.
  const gen3 = [
    scene('n5', 'The village woke early today and the boat crossed the river',
      [el('g3', 'Director grade overlay', { type: 'image' })]),
    scene('n6', 'Brand new closing line here', []),
  ];
  const build3 = preserveManualEdits(build2, gen3);
  assert.ok(!build3[0].elements.some(e => e.label === 'Director grade overlay'));
  assert.ok(build3[0].manualDeleted?.includes('image|Director grade overlay'));
  // Her sticker from a vanished opening scene rescues onto the
  // neighbour beside it, not whichever scene sits at its index.
  const stickerCurrent = [
    scene('o1', 'Vanished opening line completely',
      [el('st', 'Her sticker', { type: 'image', manualEdit: true, manualAdded: true })]),
    scene('o2', 'Beta line here now', []),
    scene('o3', 'Gamma line here now', []),
  ];
  const stickerGen = [scene('n1', 'Gamma line here now', []), scene('n2', 'Beta line here now', [])];
  const rescued = preserveManualEdits(stickerCurrent, stickerGen);
  assert.equal(rescued.find(s => s.elements.some(e => e.id === 'st'))?.caption, 'Beta line here now');
});

test('owner verdict: duplicating a scene then deleting the original does not resurrect it', () => {
  // She duplicated "First line", then deleted the ORIGINAL. The
  // duplicate existed before the deletion, so it is not a re-add:
  // regeneration must keep her duplicate and Second line only.
  const before = [
    scene('o1', 'First line', [el('a', 'Director headline', { text: 'Original' })]),
    scene('dup', 'First line', [el('d', 'Director headline', { text: 'Her duplicate' })],
      { manualAdded: true, title: 'First line Copy' }),
    scene('o2', 'Second line', []),
  ];
  const current = handDeleteScene(before, 0);
  assert.deepEqual(current.map(s => s.id), ['dup', 'o2']);
  const generated = [scene('n1', 'First line', []), scene('n2', 'Second line', [])];
  const merged = preserveManualEdits(current, generated);
  assert.deepEqual(merged.map(s => s.title), ['First line Copy', 'Second line']);
  // Deletion still remembered on the next build too.
  const again = preserveManualEdits(merged, generated);
  assert.deepEqual(again.map(s => s.title), ['First line Copy', 'Second line']);
  // But a scene she adds AFTER deleting that caption is a re-add
  // and still cancels the tombstone.
  const reAdded = [...current, scene('mine', 'First line', [], { manualAdded: true, title: 'Mine' })];
  assert.equal(preserveManualEdits(reAdded, generated).filter(s => s.caption === 'First line').length, 3);
});

test('owner verdict: scene duplicated after reordering stays where she put it', () => {
  // She reordered Alpha/Beta/Gamma, then duplicated Beta — the copy
  // sits between Beta and Gamma but carries no manualOrder (the
  // duplicate handler clears it). Keying it by its old timeline
  // index collided with Gamma's manualOrder, so Build Scenes moved
  // her copy after Gamma.
  const current = [
    scene('a', 'Alpha line', [], { manualOrder: 0 }),
    scene('b', 'Beta line', [], { manualOrder: 1 }),
    scene('bcopy', 'Beta line', [], { manualAdded: true, title: 'Beta line Copy' }),
    scene('c', 'Gamma line', [], { manualOrder: 2 }),
  ];
  const generated = [scene('n1', 'Alpha line', []), scene('n2', 'Beta line', []), scene('n3', 'Gamma line', [])];
  assert.deepEqual(preserveManualEdits(current, generated).map(s => s.title),
    ['Alpha line', 'Beta line', 'Beta line Copy', 'Gamma line']);
  // Two hand scenes between the same neighbours keep their order,
  // and a hand scene before the first reordered scene stays first.
  const twoBetween = [
    scene('a', 'Alpha line', [], { manualOrder: 0 }),
    scene('b', 'Beta line', [], { manualOrder: 1 }),
    scene('h1', 'Hand one', [], { manualAdded: true }),
    scene('h2', 'Hand two', [], { manualAdded: true }),
    scene('c', 'Gamma line', [], { manualOrder: 2 }),
  ];
  assert.deepEqual(preserveManualEdits(twoBetween, generated).map(s => s.title),
    ['Alpha line', 'Beta line', 'Hand one', 'Hand two', 'Gamma line']);
  const handFirst = [
    scene('mine', 'My opener', [], { manualAdded: true }),
    scene('c', 'Gamma line', [], { manualOrder: 0 }),
    scene('a', 'Alpha line', [], { manualOrder: 1 }),
  ];
  assert.deepEqual(preserveManualEdits(handFirst, generated.slice(0, 1).concat(generated[2])).map(s => s.title),
    ['My opener', 'Gamma line', 'Alpha line']);
  // No reorder at all, but regeneration inserts a new opening line:
  // her scene stays between the neighbours she placed it between,
  // not at its old index in front of Alpha.
  const shifted = [
    scene('a', 'Alpha line', []),
    scene('mine', 'My scene', [], { manualAdded: true }),
    scene('b', 'Beta line', []),
  ];
  const shiftedGen = [scene('n0', 'New opening line', []), scene('n1', 'Alpha line', []), scene('n2', 'Beta line', [])];
  assert.deepEqual(preserveManualEdits(shifted, shiftedGen).map(s => s.title),
    ['New opening line', 'Alpha line', 'My scene', 'Beta line']);
});

test('owner verdict: deleted scene stays deleted when its tombstone carrier loses its line', () => {
  // Distinct deletions ride distinct carriers (delete one scene,
  // reorder, delete another). When one carrier's line disappears in
  // re-transcription while the other carrier survives, the lost
  // carrier's tombstone used to vanish with it — the scene she
  // deleted walked back in on the next build.
  const current = [
    scene('a', 'Alpha line about boats', [], { manualDeletedScenes: ['xray deleted line'] }),
    scene('b', 'Beta line about markets', [], { manualDeletedScenes: ['yankee deleted line'] }),
    scene('c', 'Gamma line about trains', []),
  ];
  const firstBuild = preserveManualEdits(current, [
    scene('g-b', 'Beta line about markets', []),
    scene('g-c', 'Gamma line about trains', []),
  ]);
  assert.deepEqual(firstBuild.map(s => s.caption),
    ['Beta line about markets', 'Gamma line about trains']);
  // Both deleted lines return in the next transcription: both stay out.
  const secondBuild = preserveManualEdits(firstBuild, [
    scene('g2-x', 'Xray deleted line', []),
    scene('g2-y', 'Yankee deleted line', []),
    scene('g2-b', 'Beta line about markets', []),
    scene('g2-c', 'Gamma line about trains', []),
  ]);
  assert.deepEqual(secondBuild.map(s => s.caption),
    ['Beta line about markets', 'Gamma line about trains']);
  // A duplicated carrier still counts once: topping up must not
  // make one deletion filter two same-caption scenes.
  const duplicatedCarrier = [
    scene('a', 'Alpha line about boats', [], { manualDeletedScenes: ['river rose'] }),
    scene('a-copy', 'Alpha line about boats', [], { manualAdded: true, manualDeletedScenes: ['river rose'] }),
    scene('b', 'Beta line about markets', []),
  ];
  const kept = preserveManualEdits(duplicatedCarrier, [
    scene('g-a', 'Alpha line about boats', []),
    scene('g-r1', 'River rose', []),
    scene('g-r2', 'River rose', []),
    scene('g-b', 'Beta line about markets', []),
  ]);
  assert.equal(kept.filter(s => s.caption === 'River rose').length, 1);
});

test('owner verdict: second same-label object edited/deleted, split line keeps her scene choices', () => {
  // She moved the SECOND of two same-label boats: regeneration must
  // consume the second regenerated boat, not erase the first she kept.
  const moved = preserveManualEdits(
    [scene('o', 'Boat and boat crossed', [
      el('a', 'Director subject visual: Boat', { type: 'image', zIndex: 10, x: 20 }),
      el('b', 'Director subject visual: Boat', { type: 'image', zIndex: 11, x: 70, manualEdit: true }),
    ])],
    [scene('n', 'Boat and boat crossed', [
      el('n1', 'Director subject visual: Boat', { type: 'image', zIndex: 10, x: 20 }),
      el('n2', 'Director subject visual: Boat', { type: 'image', zIndex: 11, x: 60 }),
    ])]);
  assert.deepEqual(moved[0].elements.map(e => [e.id, e.x]), [['n1', 20], ['b', 70]]);
  // She deleted the second boat and kept the first.
  const deleted = preserveManualEdits(
    [scene('o', 'Boat and boat', [
      el('a', 'Director subject visual: Boat', { type: 'image', zIndex: 10, x: 20 }),
    ], { manualDeleted: ['image|Director subject visual: Boat'] })],
    [scene('n', 'Boat and boat', [
      el('n1', 'Director subject visual: Boat', { type: 'image', zIndex: 10, x: 20 }),
      el('n2', 'Director subject visual: Boat', { type: 'image', zIndex: 11, x: 60 }),
    ])]);
  assert.deepEqual(deleted[0].elements.map(e => e.id), ['n1']);
  // Re-transcription splits her line in two: her background,
  // transition and layer deletion carry to BOTH halves, while her
  // own sticker stays with the first half only.
  const split = preserveManualEdits(
    [scene('o', 'The boat crossed the wide river past the lighthouse at dawn', [
      el('s', 'Her sticker', { type: 'image', zIndex: 12, manualEdit: true, manualAdded: true }),
    ], { manualDeleted: ['image|Director grade overlay'], manualFields: ['backgroundColor'],
      backgroundColor: '#224422', transition: 'slide', transitionSource: 'manual' })],
    [scene('n1', 'The boat crossed the wide river', [
       el('x2', 'Director grade overlay', { type: 'image', zIndex: 4 })], { backgroundColor: '#999999' }),
     scene('n2', 'past the lighthouse at dawn', [
       el('y1', 'Director subject visual: Lighthouse', { type: 'image', zIndex: 10 }),
       el('y2', 'Director grade overlay', { type: 'image', zIndex: 4 })], { backgroundColor: '#888888' })]);
  assert.equal(split[0].backgroundColor, '#224422');
  assert.equal(split[1].backgroundColor, '#224422'); // second half keeps her colour
  assert.equal(split[1].transition, 'slide');
  assert.ok(!split[1].elements.some(e => e.label === 'Director grade overlay')); // deletion honoured
  assert.ok(split[0].elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split[1].elements.some(e => e.label === 'Her sticker')); // not duplicated
});

test('owner verdict: scene choices survive their line vanishing and returning', () => {
  // Her boat scene: hand background, manual transition, moved boat.
  const current = [
    scene('a', 'Alpha village morning light', [el('a1', 'Director subject visual: Village', { type: 'image' })]),
    scene('b', 'The boat crossed the wide river',
      [el('b1', 'Director subject visual: Boat', { type: 'image', x: 70, manualEdit: true })],
      { manualFields: ['backgroundColor'], backgroundColor: '#224422', transition: 'slide', transitionSource: 'manual' }),
    scene('c', 'Gamma market evening crowd', [el('c1', 'Director subject visual: Market', { type: 'image' })]),
  ];
  // Build 1: the boat line vanishes in re-transcription. Her
  // choices must not land on the carrier neighbour.
  const build1 = preserveManualEdits(current, [
    scene('n1', 'Alpha village morning light', [el('x1', 'Director subject visual: Village', { type: 'image' })], { backgroundColor: '#999999' }),
    scene('n2', 'Gamma market evening crowd', [el('x2', 'Director subject visual: Market', { type: 'image' })], { backgroundColor: '#888888' }),
  ]);
  assert.equal(build1[0].backgroundColor, '#999999'); // carrier untouched
  assert.equal(build1[0].transition, 'cut');
  // Build 2: the boat line returns — every choice comes back with it.
  const build2 = preserveManualEdits(build1, [
    scene('m1', 'Alpha village morning light', [el('y1', 'Director subject visual: Village', { type: 'image' })], { backgroundColor: '#999999' }),
    scene('m2', 'The boat crossed the wide river', [el('y2', 'Director subject visual: Boat', { type: 'image', x: 30 })], { backgroundColor: '#777777' }),
    scene('m3', 'Gamma market evening crowd', [el('y3', 'Director subject visual: Market', { type: 'image' })], { backgroundColor: '#888888' }),
  ]);
  const boat = build2.find(s => s.caption.includes('boat'))!;
  assert.equal(boat.backgroundColor, '#224422');
  assert.equal(boat.transition, 'slide');
  assert.equal(boat.elements.find(e => e.label.includes('Boat'))!.x, 70);
  // And they stay hers on the next ordinary build (record consumed,
  // choices now the scene's own manual record again).
  const build3 = preserveManualEdits(build2, [
    scene('k1', 'Alpha village morning light', [el('z1', 'Director subject visual: Village', { type: 'image' })], { backgroundColor: '#999999' }),
    scene('k2', 'The boat crossed the wide river', [el('z2', 'Director subject visual: Boat', { type: 'image', x: 30 })], { backgroundColor: '#777777' }),
    scene('k3', 'Gamma market evening crowd', [el('z3', 'Director subject visual: Market', { type: 'image' })], { backgroundColor: '#888888' }),
  ]);
  const boat3 = build3.find(s => s.caption.includes('boat'))!;
  assert.equal(boat3.backgroundColor, '#224422');
  assert.equal(boat3.elements.find(e => e.label.includes('Boat'))!.x, 70);
});

test('owner verdict: deleting or duplicating the orphan carrier does not lose the lost line records', () => {
  // The boat line vanished earlier: its layer deletion and hand
  // background ride as orphan records on the village carrier scene.
  const carrier = scene('v', 'the village woke at dawn', [el('v1', 'Director headline')], {
    manualOrphanDeleted: [{ caption: 'the boat crossed the river', keys: ['image|Director grade overlay'] }],
    manualOrphanChoices: [{ caption: 'the boat crossed the river', fields: { backgroundColor: '#224422' } }],
  });
  const other = scene('o', 'the market opened slowly', [el('o1', 'Director headline')]);
  const returning = () => [
    scene('n1', 'the market opened slowly', [el('x', 'Director headline')]),
    scene('n2', 'the boat crossed the river',
      [el('y', 'Director headline'), el('g', 'Director grade overlay', { type: 'image', zIndex: 4 })],
      { backgroundColor: '#777777' }),
  ];
  // She deletes the carrier scene by hand: the records are about
  // the boat line, not the carrier, so they must move, not vanish.
  const afterDelete = handDeleteScene([carrier, other], 0);
  assert.equal(afterDelete[0].manualOrphanDeleted?.length, 1);
  assert.equal(afterDelete[0].manualOrphanChoices?.length, 1);
  const merged = preserveManualEdits(afterDelete, returning());
  const boat = merged.find(s => s.caption.includes('boat'))!;
  assert.equal(boat.backgroundColor, '#224422'); // her choice returns with the line
  assert.ok(!boat.elements.some(e => e.label === 'Director grade overlay')); // deletion honoured
  // Older duplicate of the carrier (records copied onto the hand
  // scene) beside the original, then the original deleted: the
  // stranded copy must be harvested once — applied, not doubled,
  // and stripped from the duplicate so it cannot strand again.
  const dup = { ...carrier, id: 'v-copy', manualAdded: true, title: 'the village woke at dawn Copy' };
  const afterDupDelete = handDeleteScene([carrier, dup, other], 0);
  const merged2 = preserveManualEdits(afterDupDelete, returning());
  const boat2 = merged2.find(s => s.caption.includes('boat'))!;
  assert.equal(boat2.backgroundColor, '#224422');
  assert.ok(!boat2.elements.some(e => e.label === 'Director grade overlay'));
  const dupAfter = merged2.find(s => s.id === 'v-copy')!;
  assert.equal(dupAfter.manualOrphanDeleted, undefined);
  assert.equal(dupAfter.manualOrphanChoices, undefined);
});

test('owner verdict: returned line keeps caption origin and her order into the next build', () => {
  // She rewrote the boat caption, set its background, moved the
  // boat, and reordered it last. The line vanishes for one build,
  // returns on the next — caption/background/object came back,
  // but caption origin and order did not, so the build after
  // (scene count changed) matched nothing and reset everything.
  const current = [
    scene('b', 'Her own words now',
      [el('b1', 'Director subject visual: Boat', { type: 'image', x: 70, manualEdit: true })],
      { manualCaptionOrigin: 'the boat crossed the wide river',
        manualFields: ['caption', 'backgroundColor'], backgroundColor: '#224422', manualOrder: 5 }),
    scene('v', 'Village market opened at dawn', [], { manualOrder: 0 }),
    scene('c', 'Children carried baskets home', [], { manualOrder: 1 }),
  ];
  const build1 = preserveManualEdits(current, [
    scene('n2', 'Village market opened at dawn', []),
    scene('n3', 'Children carried baskets home', []),
  ]);
  const build2 = preserveManualEdits(build1, [
    scene('m1', 'The boat crossed the wide river',
      [el('x', 'Director subject visual: Boat', { type: 'image', x: 30 })], { backgroundColor: '#777777' }),
    scene('m2', 'Village market opened at dawn', []),
    scene('m3', 'Children carried baskets home', []),
  ]);
  const boat2 = build2.find(s => s.caption === 'Her own words now')!;
  assert.ok(boat2); // her caption returns with the line
  assert.equal(boat2.backgroundColor, '#224422');
  assert.equal(boat2.elements[0].x, 70);
  assert.equal(boat2.manualCaptionOrigin, 'the boat crossed the wide river');
  assert.equal(boat2.manualOrder, 5);
  assert.equal(build2[build2.length - 1], boat2); // her order, this build
  // Next build, scene count changed: origin matching must hold.
  const build3 = preserveManualEdits(build2, [
    scene('p0', 'A brand new opening line here', []),
    scene('p1', 'The boat crossed the wide river',
      [el('y', 'Director subject visual: Boat', { type: 'image', x: 30 })], { backgroundColor: '#888888' }),
    scene('p2', 'Village market opened at dawn', []),
    scene('p3', 'Children carried baskets home', []),
  ]);
  const boat3 = build3.find(s => s.caption === 'Her own words now')!;
  assert.ok(boat3);
  assert.equal(boat3.backgroundColor, '#224422');
  assert.equal(boat3.elements[0].x, 70);
});

test('owner verdict: split line second half keeps its own caption and timing, her style carries', () => {
  // She edited one line's caption, title, duration and highlights;
  // re-transcription splits that line in two. Her style choices
  // (background, transition) carry to both halves, but stamping
  // her full edited caption and hand-set duration onto the second
  // half put the wrong words over its voice and doubled the line's
  // length. Identity/timing stay with the first half.
  const split = preserveManualEdits(
    [scene('o', 'Boat at dawn', [
      el('s', 'Her sticker', { type: 'image', zIndex: 12, manualEdit: true, manualAdded: true }),
    ], { manualCaptionOrigin: 'the boat crossed the wide river past the lighthouse at dawn',
      manualFields: ['caption', 'title', 'duration', 'backgroundColor', 'captionHighlightedWords'],
      title: 'Her title', duration: 8, backgroundColor: '#224422', captionHighlightedWords: [0, 2],
      transition: 'slide', transitionSource: 'manual' })],
    [scene('n1', 'The boat crossed the wide river', [], { backgroundColor: '#999999', duration: 2.1 }),
     scene('n2', 'past the lighthouse at dawn', [], { backgroundColor: '#888888', duration: 1.9 })]);
  assert.equal(split[0].caption, 'Boat at dawn'); // her words, first half
  assert.equal(split[0].duration, 8);
  assert.equal(split[1].caption, 'past the lighthouse at dawn'); // its own spoken words
  assert.equal(split[1].duration, 1.9); // not doubled
  assert.deepEqual(split[1].captionHighlightedWords, undefined);
  assert.equal(split[1].backgroundColor, '#224422'); // style still hers
  assert.equal(split[1].transition, 'slide');
  assert.ok(!split[1].manualFields?.includes('caption')); // no re-stamp next build
  assert.ok(!split[1].manualFields?.includes('duration'));
  // Second regeneration: halves stay themselves, nothing drifts back.
  const again = preserveManualEdits(split,
    [scene('m1', 'The boat crossed the wide river', [], { duration: 2.1 }),
     scene('m2', 'past the lighthouse at dawn', [], { duration: 1.9 })]);
  assert.equal(again[0].caption, 'Boat at dawn');
  assert.equal(again[1].caption, 'past the lighthouse at dawn');
  assert.equal(again[1].duration, 1.9);
});

test('owner verdict: split line second half keeps her layer style, not a duplicated whole layer', () => {
  // She dimmed and hid the boat and cleared its sound (field-level
  // choices), moved the lighthouse whole, and added her own
  // sticker; re-transcription splits the line in two. Scene style
  // already carried to both halves, but the second half's boat
  // came back full opacity, visible and sounding — her layer
  // choices were dropped there. Field-level choices merge onto
  // the second half's own regenerated boat; whole/added layers
  // land only on the first half, never duplicated; absolute
  // timing stays with the generated word timing.
  const boat = (id: string, extra: Partial<CanvasElement> = {}) => el(id, 'Director subject visual: Boat', {
    type: 'image', zIndex: 2, soundFx: { preset: 'pro-water-splash', enabled: true, volume: 0.4 } as CanvasElement['soundFx'], ...extra,
  });
  const split = preserveManualEdits(
    [scene('o', 'the boat crossed the wide river past the lighthouse at dawn', [
      boat('boat', { opacity: 0.5, hidden: true, soundFx: undefined, delay: 3.4,
        clipWindow: { start: 3.4, end: 4 }, manualEdit: true,
        manualFields: ['opacity', 'hidden', 'soundFx', 'delay', 'clipWindow'],
        manualOrigin: 'image|Director subject visual: Boat' }),
      el('moved', 'Director relation visual: Lighthouse', { type: 'image', x: 70, zIndex: 3, manualEdit: true }),
      el('sticker', 'Her sticker', { type: 'image', zIndex: 12, manualEdit: true, manualAdded: true }),
    ], { manualFields: ['backgroundColor'], backgroundColor: '#224422' })],
    [scene('n1', 'The boat crossed the wide river', [boat('b1', { delay: 0.4 }),
       el('l1', 'Director relation visual: Lighthouse', { type: 'image', zIndex: 3 })]),
     scene('n2', 'past the lighthouse at dawn', [boat('b2', { x: 44, delay: 0.9 }),
       el('l2', 'Director relation visual: Lighthouse', { type: 'image', zIndex: 3 })])]);
  const secondBoat = split[1].elements.find(e => e.label.includes('Boat'))!;
  assert.equal(secondBoat.opacity, 0.5); // her dimming carries
  assert.equal(secondBoat.hidden, true); // her hide carries
  assert.equal(secondBoat.soundFx, undefined); // cleared sound stays cleared
  assert.equal(secondBoat.x, 44); // generated geometry refreshes
  assert.equal(secondBoat.delay, 0.9); // generated word timing, not her old-line delay
  assert.equal(secondBoat.clipWindow, undefined);
  assert.ok(!secondBoat.manualFields?.includes('delay')); // no re-stamp next build
  assert.equal(split[1].elements.filter(e => e.label.includes('Lighthouse')).length, 1);
  assert.equal(split[1].elements.find(e => e.label.includes('Lighthouse'))!.x, 10); // whole move not duplicated
  assert.ok(!split[1].elements.some(e => e.label === 'Her sticker')); // added layer not duplicated
  assert.equal(split[0].elements.find(e => e.label.includes('Lighthouse'))!.x, 70);
  assert.ok(split[0].elements.some(e => e.label === 'Her sticker'));
  // Lines merge back: one boat with her choices, not a twin riding whole.
  const back = preserveManualEdits(split,
    [scene('m1', 'The boat crossed the wide river past the lighthouse at dawn', [boat('bm')])]);
  const boats = back[0].elements.filter(e => e.label.includes('Boat'));
  assert.equal(boats.length, 1);
  assert.equal(boats[0].opacity, 0.5);
  assert.equal(boats[0].hidden, true);
  assert.equal(boats[0].soundFx, undefined);
});

test('owner verdict: merged lines keep the joined caption and timing, her line identity returns on split', () => {
  // She edited both lines' captions/titles/durations; Whisper
  // merges them into one scene. Stamping one donor's identity
  // onto the joined scene put her first line's words over both
  // lines' voice, erased the second line, and stretched the
  // scene to a single-line duration. The merged scene keeps its
  // generated joined caption/timing and her style; each line's
  // identity rides as an orphan record and lands again when
  // re-transcription splits the lines back apart.
  const merged = preserveManualEdits(
    [scene('o1', 'Boat at dawn', [], { manualCaptionOrigin: 'the boat crossed the wide river',
       manualFields: ['caption', 'title', 'duration', 'backgroundColor', 'captionHighlightedWords'],
       title: 'Her title', duration: 8, backgroundColor: '#224422', captionHighlightedWords: [0, 2] }),
     scene('o2', 'Village shore', [], { manualCaptionOrigin: 'and reached the village shore',
       manualFields: ['caption', 'duration'], duration: 6 }),
     scene('o3', 'Closing line here', [])],
    [scene('n1', 'The boat crossed the wide river and reached the village shore', [],
       { backgroundColor: '#999999', duration: 4.2 }),
     scene('n2', 'Closing line here', [])]);
  assert.equal(merged[0].caption, 'The boat crossed the wide river and reached the village shore');
  assert.equal(merged[0].duration, 4.2); // joined timing, not her single-line 8 or 6
  assert.notEqual(merged[0].title, 'Her title');
  assert.deepEqual(merged[0].captionHighlightedWords, undefined);
  assert.equal(merged[0].backgroundColor, '#224422'); // style still hers
  assert.ok(!merged[0].manualFields?.includes('caption')); // no re-stamp next build
  assert.ok(!merged[0].manualFields?.includes('duration'));
  assert.equal(merged[0].manualCaptionOrigin, undefined);
  // Split back apart: each line's identity lands on its own scene.
  const back = preserveManualEdits(merged,
    [scene('m1', 'The boat crossed the wide river', [], { duration: 2.1 }),
     scene('m2', 'and reached the village shore', [], { duration: 1.9 }),
     scene('m3', 'Closing line here', [])]);
  assert.equal(back[0].caption, 'Boat at dawn');
  assert.equal(back[0].title, 'Her title');
  assert.equal(back[0].duration, 8);
  assert.deepEqual(back[0].captionHighlightedWords, [0, 2]);
  assert.equal(back[0].manualCaptionOrigin, 'the boat crossed the wide river');
  assert.equal(back[1].caption, 'Village shore');
  assert.equal(back[1].duration, 6);
  assert.equal(back[2].caption, 'Closing line here');
});

test('owner verdict: five lines merged keep every donor, split back restores each line style', () => {
  // Donors were capped at three: the fourth/fifth line survived
  // only as orphan identity, whose style repainted the merged
  // scene with the last donor's background, and every line came
  // back wearing that one colour when they split apart again.
  const lines = ['the boat crossed the wide river', 'and reached the village shore',
    'where children waited with lamps', 'while bells rang over the water',
    'and gulls circled above the harbour'];
  const merged = preserveManualEdits(
    lines.map((c, i) => scene('o' + i, 'Her line ' + (i + 1), [], {
      manualCaptionOrigin: c, manualFields: ['caption', 'duration', 'backgroundColor'],
      duration: 5 + i, backgroundColor: '#10000' + i })),
    [scene('n', lines.join(' '), [], { duration: 9, backgroundColor: '#999999' })]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].caption, lines.join(' ')); // joined words, not one line's edit
  assert.equal(merged[0].duration, 9);
  assert.equal(merged[0].backgroundColor, '#100000'); // first donor, not the last
  // Still merged next build: no record repaints it.
  const again = preserveManualEdits(merged,
    [scene('n2', lines.join(' '), [], { duration: 9, backgroundColor: '#999999' })]);
  assert.equal(again[0].backgroundColor, '#100000');
  // Split back apart: each line's own identity and style return.
  const back = preserveManualEdits(again,
    lines.map((c, i) => scene('m' + i, c, [], { duration: 2 })));
  back.forEach((s, i) => {
    assert.equal(s.caption, 'Her line ' + (i + 1));
    assert.equal(s.duration, 5 + i);
    assert.equal(s.backgroundColor, '#10000' + i);
  });
});

test('owner verdict: lost line returning merged keeps joined caption and timing, identity lands on split', () => {
  // Her edited line vanishes (choices orphan-ride a neighbour),
  // then returns merged with the next line. The orphan record
  // used to stamp her single-line caption/title/duration onto
  // the joined scene — her words over both lines' voice, the
  // second line erased, duration stretched. Style lands on the
  // merged scene; identity waits in the record and lands whole
  // when the line returns as its own scene.
  const vanished = preserveManualEdits(
    [scene('o1', 'Boat at dawn', [], { manualCaptionOrigin: 'the boat crossed the wide river',
       manualFields: ['caption', 'title', 'duration', 'backgroundColor', 'captionHighlightedWords'],
       title: 'Her title', duration: 8, backgroundColor: '#224422', captionHighlightedWords: [0, 2],
       manualOrder: 0 }),
     scene('o2', 'Closing line here', [], { manualOrder: 1 })],
    [scene('n2', 'Closing line here', [])]);
  const merged = preserveManualEdits(vanished,
    [scene('m1', 'The boat crossed the wide river and reached the village shore', [],
       { backgroundColor: '#999999', duration: 4.2 }),
     scene('m2', 'Closing line here', [])]);
  assert.equal(merged[0].caption, 'The boat crossed the wide river and reached the village shore');
  assert.equal(merged[0].duration, 4.2); // joined timing, not her single-line 8
  assert.notEqual(merged[0].title, 'Her title');
  assert.deepEqual(merged[0].captionHighlightedWords, undefined);
  assert.equal(merged[0].backgroundColor, '#224422'); // style still lands
  assert.ok(!merged[0].manualFields?.includes('caption')); // no re-stamp next build
  assert.ok(!merged[0].manualFields?.includes('duration'));
  assert.equal(merged[0].manualCaptionOrigin, undefined); // not the half-line
  // Split back apart: her identity lands on its own scene.
  const back = preserveManualEdits(merged,
    [scene('x1', 'The boat crossed the wide river', [], { duration: 2.1 }),
     scene('x2', 'and reached the village shore', [], { duration: 1.9 }),
     scene('x3', 'Closing line here', [])]);
  const boat = back.find(s => s.caption === 'Boat at dawn')!;
  assert.ok(boat);
  assert.equal(boat.title, 'Her title');
  assert.equal(boat.duration, 8);
  assert.deepEqual(boat.captionHighlightedWords, [0, 2]);
  assert.equal(boat.manualCaptionOrigin, 'the boat crossed the wide river');
  assert.ok(back.some(s => s.caption === 'and reached the village shore' && s.duration === 1.9));
});

test('owner verdict: layer deleted in a lost duplicate occurrence does not delete it in the kept one', () => {
  // Same line twice: she kept the boat in the first occurrence,
  // deleted it in the second. Re-transcription drops one
  // occurrence (neighbours identify the survivor as the first).
  // The second occurrence's deletion became an orphan record and
  // applied in the same build to the kept occurrence — deleting
  // the boat she kept. The record must ride until the lost
  // occurrence itself returns.
  const boat = (id: string) => el(id, 'Director subject visual: Boat', { type: 'image' });
  const current = [
    scene('a0', 'the market opened early', []),
    scene('a1', 'the boat crossed the river', [boat('boat1')]),
    scene('a2', 'children waved from the bank', []),
    scene('b1', 'the boat crossed the river', [],
      { manualDeleted: ['image|Director subject visual: Boat'] }),
    scene('b2', 'night fell over the village', []),
  ];
  const generated = [
    scene('n0', 'the market opened early', []),
    scene('n1', 'the boat crossed the river', [boat('nboat')]),
    scene('n2', 'children waved from the bank', []),
    scene('n3', 'night fell over the village', []),
  ];
  const merged = preserveManualEdits(current, generated);
  const kept = merged.find(s => s.caption === 'the boat crossed the river')!;
  assert.ok(kept.elements.some(e => e.label === 'Director subject visual: Boat')); // hers kept
  assert.equal(kept.manualDeleted, undefined); // deletion not stamped here
  assert.ok(merged.some(s => s.manualOrphanDeleted?.some(r => r.caption === 'the boat crossed the river')));
  // The lost occurrence returns as its own scene (no kept
  // duplicate in the way): the deletion lands there.
  const returned = preserveManualEdits(
    [scene('c0', 'the market opened early', [],
       { manualOrphanDeleted: [{ caption: 'the boat crossed the river',
          keys: ['image|Director subject visual: Boat'] }] })],
    [scene('m0', 'the market opened early', []),
     scene('m1', 'the boat crossed the river', [boat('mboat')])]);
  assert.ok(!returned[1].elements.some(e => e.label === 'Director subject visual: Boat'));
  assert.deepEqual(returned[1].manualDeleted, ['image|Director subject visual: Boat']);
});

test('owner verdict: second same-label object survives its line vanishing and returning', () => {
  // Direct regeneration already consumed the SECOND of two
  // same-label boats when she moved/deleted it. The orphan path
  // did not: when her line vanished for one build and returned,
  // her moved second boat replaced the first she kept (duplicating
  // the second), her opacity tweak landed on the first, and her
  // deletion of the second deleted the kept first instead.
  const line = 'the boat crossed the river past the lighthouse';
  const market = 'the market opened at dawn today';
  const boat = (id: string, zIndex: number, extra: Partial<CanvasElement> = {}) =>
    el(id, 'Director subject visual: Boat', { type: 'image', zIndex, ...extra });
  const vanish = (current: Scene[]) =>
    preserveManualEdits(current, [scene('n2', market, [])]);
  const returned = (afterVanish: Scene[], label = 'Boat') => preserveManualEdits(afterVanish, [
    scene('m1', line, [
      el('g1', `Director subject visual: ${label}`, { type: 'image', zIndex: 10, x: 20 }),
      el('g2', `Director subject visual: ${label}`, { type: 'image', zIndex: 11, x: 30 }),
    ]),
    scene('m2', market, []),
  ])[0];
  // Moved second boat: kept first stays, hers lands second —
  // also when regeneration relabels both boats Ferry.
  const movedCurrent = [
    scene('o1', line, [boat('a', 10, { x: 20 }),
      boat('b', 11, { x: 77, manualEdit: true, manualOrigin: 'image|Director subject visual: Boat' })]),
    scene('o2', market, []),
  ];
  assert.deepEqual(returned(vanish(movedCurrent)).elements.map(e => [e.zIndex, e.x]),
    [[10, 20], [11, 77]]);
  assert.deepEqual(returned(vanish(movedCurrent), 'Ferry').elements.map(e => [e.label, e.zIndex, e.x]),
    [['Director subject visual: Ferry', 10, 20], ['Director subject visual: Boat', 11, 77]]);
  // Field-level opacity on the second boat refreshes underneath
  // on the second, never restyles the first.
  const restyledCurrent = [
    scene('o1', line, [boat('a', 10, { x: 20 }),
      boat('b', 11, { opacity: 0.4, manualEdit: true, manualFields: ['opacity'],
        manualOrigin: 'image|Director subject visual: Boat' })]),
    scene('o2', market, []),
  ];
  assert.deepEqual(returned(vanish(restyledCurrent)).elements.map(e => [e.zIndex, e.x, e.opacity]),
    [[10, 20, 1], [11, 30, 0.4]]);
  // Deleted second boat, kept first: only the first returns —
  // also under a Ferry relabel.
  const deletedCurrent = [
    scene('o1', line, [boat('a', 10, { x: 20 })],
      { manualDeleted: ['image|Director subject visual: Boat'] }),
    scene('o2', market, []),
  ];
  assert.deepEqual(returned(vanish(deletedCurrent)).elements.map(e => [e.zIndex, e.x]),
    [[10, 20]]);
  assert.deepEqual(returned(vanish(deletedCurrent), 'Ferry').elements.map(e => [e.label, e.zIndex]),
    [['Director subject visual: Ferry', 10]]);
});

test('owner verdict: line split into three pieces keeps her choices in every piece', () => {
  // A longer line split into three generated scenes matched
  // nothing at all — no piece alone was similar enough — so her
  // background, transition, layer deletion and dimmed/hidden
  // boat all vanished; when the first two pieces did match, the
  // third (adjacent only to a secondary) lost them and the
  // deleted overlay walked back in there. A contiguous run of
  // pieces covering her line is one split, however many pieces,
  // including a two-word final piece. Her sticker stays with
  // the first piece, and a neighbouring subset line is not
  // swallowed once her line is covered.
  const boat = (id: string, extra: Partial<CanvasElement> = {}) =>
    el(id, 'Director subject visual: Boat', { type: 'image', zIndex: 2, ...extra });
  const overlay = (id: string) =>
    el(id, 'Director grade overlay', { type: 'image', zIndex: 4 });
  const split = preserveManualEdits(
    [scene('o', 'the boat crossed the wide river past the lighthouse toward the village shore at dawn', [
       boat('boat', { opacity: 0.5, hidden: true, manualEdit: true,
         manualFields: ['opacity', 'hidden'],
         manualOrigin: 'image|Director subject visual: Boat' }),
       el('sticker', 'Her sticker', { type: 'image', zIndex: 12, manualEdit: true, manualAdded: true }),
     ], { manualDeleted: ['image|Director grade overlay'],
       manualFields: ['backgroundColor'], backgroundColor: '#224422',
       transition: 'slide', transitionSource: 'manual', manualOrder: 3 }),
     scene('z', 'closing line here now', [], { manualOrder: 4 })],
    [scene('n1', 'the boat crossed the wide river past', [boat('b1'), overlay('g1')], { backgroundColor: '#999999' }),
     scene('n2', 'the lighthouse toward the village shore', [boat('b2'), overlay('g2')], { backgroundColor: '#888888' }),
     scene('n3', 'at dawn', [boat('b3'), overlay('g3')], { backgroundColor: '#777777' }),
     scene('n4', 'the boat crossed the river', [boat('b4')], { backgroundColor: '#666666' }),
     scene('nz', 'closing line here now', [])]);
  for (const piece of split.slice(0, 3)) {
    assert.equal(piece.backgroundColor, '#224422'); // her colour, every piece
    assert.equal(piece.transition, 'slide');
    assert.ok(!piece.elements.some(e => e.label === 'Director grade overlay')); // deletion honoured
    const pieceBoat = piece.elements.find(e => e.label.includes('Boat'))!;
    assert.equal(pieceBoat.opacity, 0.5); // her dimming carries
    assert.equal(pieceBoat.hidden, true); // her hide carries
  }
  assert.deepEqual(split.slice(0, 3).map(s => s.manualOrder), [3, 3.001, 3.002]);
  assert.ok(split[0].elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split[1].elements.some(e => e.label === 'Her sticker')); // not duplicated
  assert.ok(!split[2].elements.some(e => e.label === 'Her sticker'));
  // Neighbouring subset line keeps its own generated scene.
  assert.equal(split[3].backgroundColor, '#666666');
  assert.equal(split[3].transition, 'cut');
  assert.equal(split[3].elements[0].opacity, 1);
  // Pieces merge back into her line: one boat with her choices,
  // no twin riding whole, deleted overlay stays deleted.
  const back = preserveManualEdits(split,
    [scene('m1', 'the boat crossed the wide river past the lighthouse toward the village shore at dawn',
       [boat('bm'), overlay('gm')]),
     scene('m4', 'the boat crossed the river', [boat('b4m')]),
     scene('mz', 'closing line here now', [])]);
  const joined = back.find(s => s.caption.includes('lighthouse toward'))!;
  const boats = joined.elements.filter(e => e.label.includes('Boat'));
  assert.equal(boats.length, 1);
  assert.equal(boats[0].opacity, 0.5);
  assert.equal(boats[0].hidden, true);
  assert.ok(!joined.elements.some(e => e.label === 'Director grade overlay'));
  assert.equal(joined.backgroundColor, '#224422');
});

test('owner verdict: lost line returning split keeps her choices in every piece', () => {
  // Her line vanished for one build, so her choices rode a
  // neighbour as orphan records. When the line returned split
  // into three pieces, only the first piece got her background,
  // transition, dimmed/hidden boat and layer deletion — the
  // other pieces reset, the deleted overlay walked back in
  // there, and with no order key sorting scattered them ahead
  // of the first piece. A covering run of pieces is one split
  // return: identity/whole layers on the first piece, style,
  // transition, deletion and layer style on every piece, each
  // with its own order key. A neighbouring subset line is not
  // swallowed once her line is covered.
  const line = 'the boat crossed the wide river past the lighthouse toward the village shore at dawn';
  const boat = (id: string, extra: Partial<CanvasElement> = {}) =>
    el(id, 'Director subject visual: Boat', { type: 'image', zIndex: 2, ...extra });
  const overlay = (id: string) =>
    el(id, 'Director grade overlay', { type: 'image', zIndex: 4 });
  const vanished = preserveManualEdits(
    [scene('o', line, [
       boat('boat', { opacity: 0.5, hidden: true, manualEdit: true,
         manualFields: ['opacity', 'hidden'],
         manualOrigin: 'image|Director subject visual: Boat' }),
       el('moved', 'Director subject visual: Lighthouse', { type: 'image', zIndex: 6, x: 77,
         manualEdit: true, manualOrigin: 'image|Director subject visual: Lighthouse' }),
     ], { manualDeleted: ['image|Director grade overlay'],
       manualFields: ['backgroundColor', 'caption', 'duration'],
       backgroundColor: '#224422', caption: 'Her edited caption',
       manualCaptionOrigin: line, duration: 8,
       transition: 'slide', transitionSource: 'manual', manualOrder: 3 }),
     scene('z', 'closing line here now', [], { manualOrder: 4 })],
    [scene('nz', 'closing line here now', [])]);
  const back = preserveManualEdits(vanished,
    [scene('n1', 'the boat crossed the wide river past', [boat('b1'), overlay('g1')], { backgroundColor: '#999999' }),
     scene('n2', 'the lighthouse toward the village shore', [boat('b2'), overlay('g2')], { backgroundColor: '#888888' }),
     scene('n3', 'at dawn', [boat('b3'), overlay('g3')], { backgroundColor: '#777777' }),
     scene('n4', 'the boat crossed the river', [boat('b4')], { backgroundColor: '#666666' }),
     scene('nz2', 'closing line here now', [])]);
  const pieces = back.slice(0, 3);
  assert.deepEqual(pieces.map(s => s.manualOrder), [3, 3.001, 3.002]); // in order, not scattered
  for (const piece of pieces) {
    assert.equal(piece.backgroundColor, '#224422'); // her colour, every piece
    assert.equal(piece.transition, 'slide');
    assert.ok(!piece.elements.some(e => e.label === 'Director grade overlay')); // deletion honoured
    const pieceBoat = piece.elements.find(e => e.label.includes('Boat'))!;
    assert.equal(pieceBoat.opacity, 0.5); // her dimming carries
    assert.equal(pieceBoat.hidden, true); // her hide carries
  }
  // Identity stays with the first piece only.
  assert.equal(pieces[0].caption, 'Her edited caption');
  assert.equal(pieces[0].duration, 8);
  assert.equal(pieces[1].caption, 'the lighthouse toward the village shore');
  assert.equal(pieces[1].duration, 2);
  // Whole moved layer lands once, not duplicated per piece.
  assert.equal(back.flatMap(s => s.elements).filter(e => e.x === 77).length, 1);
  assert.ok(pieces[0].elements.some(e => e.x === 77));
  // Neighbouring subset line keeps its own generated scene.
  const neighbour = back.find(s => s.caption === 'the boat crossed the river')!;
  assert.equal(neighbour.backgroundColor, '#666666');
  assert.equal(neighbour.transition, 'cut');
  assert.equal(neighbour.elements[0].opacity, 1);
  // Pieces merge back into her line: one boat with her choices,
  // deleted overlay stays deleted, her colour survives.
  const joined = preserveManualEdits(back,
    [scene('m1', line, [boat('bm'), overlay('gm')]),
     scene('m4', 'the boat crossed the river', [boat('b4m')]),
     scene('mz', 'closing line here now', [])])
    .find(s => s.caption.includes('lighthouse toward'))!;
  const boats = joined.elements.filter(e => e.label.includes('Boat'));
  assert.equal(boats.length, 1);
  assert.equal(boats[0].opacity, 0.5);
  assert.equal(boats[0].hidden, true);
  assert.ok(!joined.elements.some(e => e.label === 'Director grade overlay'));
  assert.equal(joined.backgroundColor, '#224422');
});

test('owner verdict: deleted scene returning split stays deleted, merged with a kept line keeps that line', () => {
  // She deleted the boat line and kept the market line, with her
  // own background and duration on it. Re-transcription then
  // reshaped the deleted line two ways, and per-scene tombstone
  // filtering failed both: split into pieces, the first piece
  // consumed the tombstone and the last piece walked back in;
  // merged with the kept line, the whole merged scene was
  // similar enough to the tombstone to be filtered, taking the
  // kept line with it.
  const deletedLine = 'the boat crossed the wide river at dawn';
  const keptLine = 'the market opened early';
  const current = handDeleteScene([
    scene('o1', deletedLine, [el('a', 'Director subject visual: Boat', { type: 'image' })]),
    scene('o2', keptLine, [el('b', 'Director subject visual: Market', { type: 'image' })],
      { manualFields: ['backgroundColor', 'duration'], backgroundColor: '#224422', duration: 6 }),
  ], 0);
  // Split return: every piece is the deleted scene, none survives.
  const split = preserveManualEdits(current, [
    scene('n1', 'the boat crossed the wide', []),
    scene('n2', 'river at dawn', []),
    scene('n3', keptLine, []),
  ]);
  assert.deepEqual(split.map(s => s.caption), [keptLine]);
  assert.ok(split[0].manualDeletedScenes?.includes(deletedLine)); // still remembered
  // Kept fragment scenes that merely share the deleted line's
  // words are hers, not pieces of the deleted scene.
  const keptFragments = preserveManualEdits(
    [scene('k1', 'the boat crossed', []),
     scene('k2', 'river at dawn', [], { manualDeletedScenes: [deletedLine] })],
    [scene('g1', 'the boat crossed', []),
     scene('g2', 'river at dawn', [])]);
  assert.equal(keptFragments.length, 2);
  // Merged return: the joined scene survives with her kept
  // line's style, but not its identity — the joined caption and
  // generated timing stay, and the tombstone rides on.
  const merged = preserveManualEdits(current, [
    scene('m1', `${deletedLine} ${keptLine}`,
      [el('x', 'Director subject visual: Market', { type: 'image' })],
      { backgroundColor: '#999999', duration: 4 }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].caption, `${deletedLine} ${keptLine}`);
  assert.equal(merged[0].duration, 4); // not her single-line duration
  assert.equal(merged[0].backgroundColor, '#224422'); // her kept style lands
  assert.ok(merged[0].manualDeletedScenes?.includes(deletedLine));
  // Split back apart: the deleted line is filtered again and
  // her kept line returns whole, identity included.
  const back = preserveManualEdits(merged, [
    scene('s1', deletedLine, []),
    scene('s2', keptLine, [el('y', 'Director subject visual: Market', { type: 'image' })],
      { backgroundColor: '#888888', duration: 2 }),
  ]);
  assert.deepEqual(back.map(s => s.caption), [keptLine]);
  assert.equal(back[0].backgroundColor, '#224422');
  assert.equal(back[0].duration, 6);
});

test('owner verdict: rescued added layer goes home when its lost line returns', () => {
  const boat = 'the boat crossed the wide river at dawn';
  const market = 'the market opened beside the old ferry ghat';
  const kids = 'children carried baskets home through the lane';
  const sticker = () => el('st', 'Her sticker',
    { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5 });
  const current = [
    scene('o1', boat, [el('a', 'Director subject visual: Boat'), sticker()]),
    scene('o2', market, [el('b', 'Director subject visual: Market')]),
    scene('o3', kids, [el('c', 'Director subject visual: Children')]),
  ];
  // Boat line vanishes: her sticker is rescued onto the market
  // scene, stamped with the line it came from.
  const vanished = preserveManualEdits(current, [
    scene('n2', market, [el('nb', 'Director subject visual: Market')]),
    scene('n3', kids, [el('nc', 'Director subject visual: Children')]),
  ]);
  const parked = vanished[0].elements.find(e => e.label === 'Her sticker')!;
  assert.ok(parked);
  assert.equal(parked.manualRescuedFrom, boat);
  // Line still gone: sticker stays parked, stamp kept.
  const stillGone = preserveManualEdits(vanished, [
    scene('s2', market, [el('sb', 'Director subject visual: Market')]),
    scene('s3', kids, [el('sc', 'Director subject visual: Children')]),
  ]);
  assert.ok(stillGone[0].elements.some(e => e.label === 'Her sticker'
    && e.manualRescuedFrom === boat));
  // Exact return: sticker goes home, market scene loses it, and
  // the rescue stamp clears.
  const back = preserveManualEdits(vanished, [
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m2', market, [el('mb', 'Director subject visual: Market')]),
    scene('m3', kids, [el('mc', 'Director subject visual: Children')]),
  ]);
  const home = back[0].elements.find(e => e.label === 'Her sticker')!;
  assert.ok(home);
  assert.equal(home.manualRescuedFrom, undefined);
  assert.ok(!back[1].elements.some(e => e.label === 'Her sticker'));
  // Split return: sticker lands on the first piece only.
  const split = preserveManualEdits(vanished, [
    scene('p1', 'the boat crossed the wide', [el('pa', 'Director subject visual: Boat')]),
    scene('p2', 'river at dawn', [el('pb', 'Director subject visual: River')]),
    scene('p3', market, [el('pc', 'Director subject visual: Market')]),
    scene('p4', kids, [el('pd', 'Director subject visual: Children')]),
  ]);
  assert.ok(split[0].elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split[1].elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split[2].elements.some(e => e.label === 'Her sticker'));
  // Merged return keeps the stamp, so splitting back apart still
  // sends the sticker to the boat line, not the market line.
  const merged = preserveManualEdits(vanished, [
    scene('q1', `${boat} ${market}`, [el('qa', 'Director subject visual: Boat')]),
    scene('q3', kids, [el('qc', 'Director subject visual: Children')]),
  ]);
  assert.ok(merged[0].elements.some(e => e.label === 'Her sticker'
    && e.manualRescuedFrom === boat));
  const apart = preserveManualEdits(merged, [
    scene('r1', boat, [el('ra', 'Director subject visual: Boat')]),
    scene('r2', market, [el('rb', 'Director subject visual: Market')]),
    scene('r3', kids, [el('rc', 'Director subject visual: Children')]),
  ]);
  assert.ok(apart[0].elements.some(e => e.label === 'Her sticker'
    && !e.manualRescuedFrom));
  assert.ok(!apart[1].elements.some(e => e.label === 'Her sticker'));
  // Carrier scene vanishes too: the sticker re-parks with its
  // first home remembered, then still goes home on return.
  const carrierGone = preserveManualEdits(vanished, [
    scene('t3', kids, [el('tc', 'Director subject visual: Children')]),
  ]);
  assert.ok(carrierGone[0].elements.some(e => e.label === 'Her sticker'
    && e.manualRescuedFrom === boat));
  const homeAtLast = preserveManualEdits(carrierGone, [
    scene('u1', boat, [el('ua', 'Director subject visual: Boat')]),
    scene('u3', kids, [el('uc', 'Director subject visual: Children')]),
  ]);
  assert.ok(homeAtLast[0].elements.some(e => e.label === 'Her sticker'));
  assert.ok(!homeAtLast[1].elements.some(e => e.label === 'Her sticker'));
});

test('owner verdict: hand-deleting a rescued layer carrier re-parks it, own layers go with the scene', () => {
  const boat = 'the boat crossed the wide river at dawn';
  const market = 'the market opened beside the old ferry ghat';
  const kids = 'children carried baskets home through the lane';
  const lanes = 'lanterns lit the narrow lane behind the school';
  // Her boat sticker is parked on the market scene (boat line
  // vanished in an earlier build); the market scene also carries
  // a sticker that is its own. She deletes the market scene by
  // hand: the boat sticker belongs to another line and must
  // re-park on a neighbour, the market sticker goes with its
  // scene, and the market tombstone still lands.
  const current = [
    scene('o0', lanes, [el('l', 'Director subject visual: Lantern')]),
    scene('o2', market, [
      el('b', 'Director subject visual: Market'),
      el('st', 'Her sticker', { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5, manualRescuedFrom: boat }),
      el('own', 'Market sticker', { type: 'image', manualEdit: true, manualAdded: true, zIndex: 6 }),
    ]),
    scene('o3', kids, [el('c', 'Director subject visual: Children')]),
  ];
  const afterDelete = handDeleteScene(current, 1);
  assert.deepEqual(afterDelete.map(s => s.caption), [lanes, kids]);
  // Nearest generated neighbour (previous first, as in the
  // build-time rescue) carries it, stamp intact.
  const parked = afterDelete[0].elements.find(e => e.label === 'Her sticker')!;
  assert.ok(parked);
  assert.equal(parked.manualRescuedFrom, boat);
  assert.ok(!afterDelete.some(s => s.elements.some(e => e.label === 'Market sticker')));
  assert.ok(afterDelete[0].manualDeletedScenes?.includes(market));
  // Boat line returns in a later build: the sticker still goes
  // home and the carrier loses it; the deleted market scene
  // stays deleted.
  const back = preserveManualEdits(afterDelete, [
    scene('m0', lanes, [el('ml', 'Director subject visual: Lantern')]),
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m2', market, [el('mb', 'Director subject visual: Market')]),
    scene('m3', kids, [el('mc', 'Director subject visual: Children')]),
  ]);
  assert.deepEqual(back.map(s => s.caption), [lanes, boat, kids]);
  const home = back[1].elements.find(e => e.label === 'Her sticker')!;
  assert.ok(home);
  assert.equal(home.manualRescuedFrom, undefined);
  assert.ok(!back[0].elements.some(e => e.label === 'Her sticker'));
  // A hand-added carrier re-parks onto a generated neighbour
  // too, never stranding the layer where the goes-home loop
  // cannot see it; with only hand scenes left it still survives
  // on the nearest one rather than vanishing.
  const handCarrier = handDeleteScene([
    scene('dup', market, [
      el('st2', 'Her sticker', { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5, manualRescuedFrom: boat }),
    ], { manualAdded: true }),
    scene('mine', 'my own scene', [], { manualAdded: true }),
    scene('o3', kids, []),
  ], 0);
  assert.ok(handCarrier[1].elements.some(e => e.label === 'Her sticker'
    && e.manualRescuedFrom === boat));
  assert.ok(!handCarrier[0].elements.some(e => e.label === 'Her sticker'));
  const onlyHand = handDeleteScene([
    scene('o2', market, [
      el('st3', 'Her sticker', { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5, manualRescuedFrom: boat }),
    ]),
    scene('mine', 'my own scene', [], { manualAdded: true }),
  ], 0);
  assert.ok(onlyHand[0].elements.some(e => e.label === 'Her sticker'));
});

test('owner verdict: rescued layer stranded on her own scene goes home when its line returns', () => {
  const boat = 'the boat crossed the wide river at dawn';
  const market = 'the market opened beside the old ferry ghat';
  const kids = 'children carried baskets home through the lane';
  const sticker = (id = 'st') => el(id, 'Her sticker',
    { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5, manualRescuedFrom: boat });
  // She hand-deleted the market carrier when only her own scene
  // remained, so the boat sticker re-parked on her scene. The
  // goes-home loop only scanned generated scenes: when the boat
  // line returned, the sticker stayed in her scene and the boat
  // scene came back without it (probe).
  const stranded = handDeleteScene([
    scene('o2', market, [sticker()]),
    scene('mine', 'my own scene', [], { manualAdded: true }),
  ], 0);
  assert.ok(stranded[0].elements.some(e => e.label === 'Her sticker'));
  // Line still gone: it stays parked on her scene, stamp kept —
  // not moved to a generated neighbour she did not put it in.
  const stillGone = preserveManualEdits(stranded, [
    scene('s3', kids, [el('sc', 'Director subject visual: Children')]),
  ]);
  assert.ok(stillGone.find(s => s.caption === 'my own scene')!
    .elements.some(e => e.label === 'Her sticker' && e.manualRescuedFrom === boat));
  assert.ok(!stillGone.find(s => s.caption === kids)!
    .elements.some(e => e.label === 'Her sticker'));
  // Boat line returns: sticker goes home, stamp clears, and her
  // scene no longer carries a second copy.
  const back = preserveManualEdits(stranded, [
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m3', kids, [el('mc', 'Director subject visual: Children')]),
  ]);
  const home = back.find(s => s.caption === boat)!
    .elements.find(e => e.label === 'Her sticker')!;
  assert.ok(home);
  assert.equal(home.manualRescuedFrom, undefined);
  assert.ok(!back.find(s => s.caption === 'my own scene')!
    .elements.some(e => e.label === 'Her sticker'));
  // Split return from her scene lands on the first piece too.
  const split = preserveManualEdits(stranded, [
    scene('p1', 'the boat crossed the wide', [el('pa', 'Director subject visual: Boat')]),
    scene('p2', 'river at dawn', [el('pb', 'Director subject visual: River')]),
    scene('p3', kids, [el('pc', 'Director subject visual: Children')]),
  ]);
  assert.ok(split.find(s => s.caption === 'the boat crossed the wide')!
    .elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split.find(s => s.caption === 'river at dawn')!
    .elements.some(e => e.label === 'Her sticker'));
  assert.ok(!split.find(s => s.caption === 'my own scene')!
    .elements.some(e => e.label === 'Her sticker'));
  // A duplicate of the carrier is her scene whole: when the
  // original sticker already went home from the generated
  // carrier, the duplicate's copy stays in the duplicate.
  // The real duplicate handler gives the copy a NEW element id
  // (and used to copy the rescue stamp with it), so the copy
  // travelled home too — duplicate empty, boat scene with the
  // sticker twice (probe).
  const duplicated = preserveManualEdits([
    scene('o2', market, [sticker()]),
    scene('dup', market, [sticker('st-copy')], { manualAdded: true, title: 'Market Copy' }),
  ], [
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m2', market, [el('mb', 'Director subject visual: Market')]),
  ]);
  assert.equal(duplicated.find(s => s.caption === boat)!
    .elements.filter(e => e.label === 'Her sticker').length, 1);
  const copy = duplicated.find(s => s.title === 'Market Copy')!
    .elements.find(e => e.label === 'Her sticker')!;
  assert.ok(copy);
  assert.equal(copy.manualRescuedFrom, undefined);
});

test('owner verdict: duplicated rescued layer copy stays where she made it, distinct layers still go home', () => {
  const boat = 'the boat crossed the wide river at dawn';
  const market = 'the market opened beside the old ferry ghat';
  const kids = 'children carried baskets home through the lane';
  const sticker = (id: string, label = 'Her sticker') => el(id, label,
    { type: 'image', manualEdit: true, manualAdded: true, zIndex: 5, manualRescuedFrom: boat });
  // Two distinct layers from the same lost line — one parked on
  // the generated carrier, one stranded on her own scene — both
  // go home; the duplicate guard must not strand the second.
  const distinct = preserveManualEdits([
    scene('o2', market, [sticker('st')]),
    scene('mine', 'my own scene', [sticker('rb', 'Her ribbon')], { manualAdded: true }),
  ], [
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m2', market, [el('mb', 'Director subject visual: Market')]),
  ]);
  const home = distinct.find(s => s.caption === boat)!;
  assert.ok(home.elements.some(e => e.label === 'Her sticker'));
  assert.ok(home.elements.some(e => e.label === 'Her ribbon'));
  assert.ok(!distinct.find(s => s.caption === 'my own scene')!
    .elements.some(e => e.label === 'Her ribbon'));
  // Duplicate copy whose original carrier is gone is the sole
  // survivor: it still goes home instead of stranding.
  const sole = preserveManualEdits([
    scene('dup', market, [sticker('st-copy')], { manualAdded: true, title: 'Market Copy' }),
    scene('o3', kids, []),
  ], [
    scene('m1', boat, [el('ma', 'Director subject visual: Boat')]),
    scene('m2', market, [el('mb', 'Director subject visual: Market')]),
    scene('m3', kids, [el('mc', 'Director subject visual: Children')]),
  ]);
  assert.ok(sole.find(s => s.caption === boat)!
    .elements.some(e => e.label === 'Her sticker' && !e.manualRescuedFrom));
  assert.ok(!sole.find(s => s.title === 'Market Copy')!
    .elements.some(e => e.label === 'Her sticker'));
});

test('owner verdict: vault copy of a rescued layer stays where she placed it, original still goes home', () => {
  const boat = 'the boat crossed the river';
  const market = 'the market opened at dawn';
  const rescued = el('st', 'Her sticker', {
    type: 'image', manualEdit: true, manualAdded: true,
    manualRescuedFrom: boat, agentEdited: true,
  });
  // Saving to the vault strips provenance from the template...
  const asset = layerToAsset(rescued, 'Sticker');
  assert.ok(!('manualRescuedFrom' in asset.elementTemplate));
  assert.ok(!('agentEdited' in asset.elementTemplate));
  assert.ok(!('manualAdded' in asset.elementTemplate));
  // ...and placing clears it too, so a vault asset saved before
  // the strip (stamp still in its template) also stays put.
  const oldTemplate = { ...asset.elementTemplate, manualRescuedFrom: boat, agentEdited: true };
  const placed = placeLibraryLayer(oldTemplate, { id: 'vault-copy', x: 30, y: 30, zIndex: 5 });
  assert.equal(placed.manualRescuedFrom, undefined);
  assert.equal(placed.agentEdited, undefined);
  assert.equal(placed.manualAdded, true);
  // She places the vault copy in the market scene while the
  // original rescued sticker is still parked there too. The boat
  // line returns: the original goes home, her vault copy stays.
  const merged = preserveManualEdits([
    scene('o2', market, [rescued, placed]),
    scene('o3', 'the harbour bell rang', []),
  ], [
    scene('n1', boat, [el('b1', 'Director headline')]),
    scene('n2', market, [el('m1', 'Director headline')]),
    scene('n3', 'the harbour bell rang', [el('h1', 'Director headline')]),
  ]);
  const home = merged.find(s => s.caption === boat)!;
  assert.equal(home.elements.filter(e => e.label === 'Her sticker').length, 1);
  const marketScene = merged.find(s => s.caption === market)!;
  assert.equal(marketScene.elements.filter(e => e.label === 'Her sticker').length, 1);
  assert.ok(marketScene.elements.some(e => e.id === 'vault-copy'));
});
