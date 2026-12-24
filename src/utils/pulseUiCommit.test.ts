import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handDeleteScene, preserveManualEdits } from './pulseUiCommit';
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
