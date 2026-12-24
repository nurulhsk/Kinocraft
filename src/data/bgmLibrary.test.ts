import test from 'node:test';
import assert from 'node:assert/strict';
import { ROYALTY_FREE_BEDS, bedLicenceOk, selectRoyaltyFreeBed, bgmCreditsText } from './bgmLibrary';

test('every catalog bed is bundling-safe CC0 with full licence record', () => {
  assert.ok(ROYALTY_FREE_BEDS.length >= 4);
  for (const bed of ROYALTY_FREE_BEDS) assert.ok(bedLicenceOk(bed), bed.id);
  assert.equal(new Set(ROYALTY_FREE_BEDS.map(b => b.id)).size, ROYALTY_FREE_BEDS.length);
});
test('mood selection picks a bed per emotion, sadness first-choice exact', () => {
  assert.equal(selectRoyaltyFreeBed('sadness')?.id, 'rf-melancholia');
  assert.ok(selectRoyaltyFreeBed('urgency'));
  assert.ok(selectRoyaltyFreeBed('hope'));
  assert.ok(selectRoyaltyFreeBed('neutral'));
});
test('every emotion has a first-choice royalty bed (no procedural-only mood)', () => {
  for (const emotion of ['neutral','calm','sadness','curiosity','tension','urgency','hope'] as const) {
    const bed = selectRoyaltyFreeBed(emotion);
    assert.ok(bed, emotion);
    assert.equal(bed.moods[0], emotion, emotion);
  }
});
test('credits retain licence, creator and source', () => {
  const text = bgmCreditsText(ROYALTY_FREE_BEDS.slice(0, 1));
  assert.match(text, /CC0-1\.0/); assert.match(text, /Loyalty Freak Music/); assert.match(text, /commons\.wikimedia\.org/);
});
