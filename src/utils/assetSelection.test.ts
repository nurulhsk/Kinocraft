import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessAssetFit, evaluateAssetGate, planAssetSelection,
  rankAssetsForSegment, selectAssetForSegment,
  type AssetCandidate, type AssetSegmentNeed,
} from './assetSelection';

const cleared = { status: 'cleared' as const };
const asset = (over: Partial<AssetCandidate> = {}): AssetCandidate => ({
  id: 'a1', name: 'River at dawn', kind: 'photo', tags: ['river', 'village'],
  tones: ['hope'], approved: true, licence: cleared, width: 1920, height: 1080, ...over,
});
const need = (over: Partial<AssetSegmentNeed> = {}): AssetSegmentNeed => ({
  segmentIndex: 0, subjects: ['river'], tone: 'hope',
  targetWidth: 1920, targetHeight: 1080, ...over,
});

/* gate */
test('gate: approved + cleared passes; unapproved excluded always, however relevant', () => {
  assert.ok(evaluateAssetGate(asset()).eligible);
  const d = selectAssetForSegment(need(), [asset({ approved: false })]);
  assert.equal(d.kind, 'fallback');
  assert.ok(d.ranking.excluded[0].codes.includes('not-approved'));
  assert.equal(d.ranking.ranked.length, 0);
});

test('gate: pending/restricted/unknown licence and refused commercial use excluded', () => {
  for (const licence of [
    { status: 'pending' as const }, { status: 'restricted' as const },
    { status: 'unknown' as const }, { status: 'cleared' as const, commercialUse: false },
  ]) assert.ok(!evaluateAssetGate(asset({ licence })).eligible, JSON.stringify(licence));
});

test('gate: expiry judged against asOf only — expired and unverifiable excluded', () => {
  const expiring = asset({ licence: { status: 'cleared', expiresAt: '2026-06-01' } });
  assert.ok(evaluateAssetGate(expiring, '2026-01-01').eligible);
  assert.ok(evaluateAssetGate(expiring, '2026-12-01').codes.includes('licence-expired'));
  assert.ok(evaluateAssetGate(expiring).codes.includes('licence-unverifiable'));
  assert.ok(evaluateAssetGate(asset({ licence: { status: 'cleared', expiresAt: 'junk' } }), '2026-01-01')
    .codes.includes('licence-unverifiable'));
});

test('gate: unapproved best match never beats a weaker approved asset', () => {
  const d = selectAssetForSegment(need(), [
    asset({ id: 'perfect-but-unapproved', approved: false }),
    asset({ id: 'approved', tags: ['river'], tones: [] }),
  ]);
  assert.equal(d.kind, 'asset');
  assert.equal(d.kind === 'asset' && d.assetId, 'approved');
});

/* scoring, incl. en/bn/hi */
test('scoring: Bengali and Hindi subjects match English tags, and reverse', () => {
  const bn = selectAssetForSegment(need({ subjects: ['নদী', 'গ্রাম'] }), [asset()]);
  assert.equal(bn.kind, 'asset');
  assert.deepEqual(bn.kind === 'asset' && bn.ranking.ranked[0].matchedSubjects, ['river', 'village']);
  const hi = selectAssetForSegment(need({ subjects: ['river'] }),
    [asset({ tags: [], tagsByLanguage: { hi: ['नदी'], bn: ['গ্রাম'] } })]);
  assert.equal(hi.kind, 'asset');
  const romanised = selectAssetForSegment(need({ subjects: ['kisan', 'khet'] }),
    [asset({ tags: ['কৃষক', 'মাঠ'], tones: [] })]);
  assert.equal(romanised.kind, 'asset');
});

test('scoring: subject + tone match outranks subject-only; reasons explain ranking', () => {
  const { ranked } = rankAssetsForSegment(need(), [
    asset({ id: 'subject-only', tones: ['fear'] }),
    asset({ id: 'subject-and-tone' }),
  ]);
  assert.equal(ranked[0].assetId, 'subject-and-tone');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[0].reasons.some(r => r.includes('tone matches: hope')));
  assert.ok(ranked[0].breakdown.subject > 0 && ranked[0].breakdown.fit > 0);
});

test('scoring: narration text subject hit adds relevance', () => {
  const plain = rankAssetsForSegment(need(), [asset()]).ranked[0];
  const withText = rankAssetsForSegment(
    need({ narrationText: 'নদী দিয়ে নৌকা যায়' }), [asset()]).ranked[0];
  assert.ok(withText.breakdown.narrationText > plain.breakdown.narrationText);
});

test('scoring: deterministic — same input, same order; ties break on id; inputs unmutated', () => {
  const candidates = [asset({ id: 'b' }), asset({ id: 'a' })];
  const snapshot = JSON.stringify(candidates);
  const first = rankAssetsForSegment(need(), candidates).ranked.map(r => r.assetId);
  const second = rankAssetsForSegment(need(), [...candidates].reverse()).ranked.map(r => r.assetId);
  assert.deepEqual(first, ['a', 'b']);
  assert.deepEqual(second, first);
  assert.equal(JSON.stringify(candidates), snapshot);
});

/* fit */
test('fit: exact, crop-safe, letterbox, upscale-risk, unusable, unknown', () => {
  assert.equal(assessAssetFit({ width: 1920, height: 1080 }, 1920, 1080).verdict, 'exact');
  assert.equal(assessAssetFit({ width: 1600, height: 1000 }, 1920, 1080).verdict, 'upscale-risk');
  assert.equal(assessAssetFit({ width: 2560, height: 1440 }, 1920, 1080).verdict, 'exact');
  assert.equal(assessAssetFit({ width: 1080, height: 1920 }, 1920, 1080).verdict, 'letterbox');
  assert.equal(assessAssetFit({ width: 320, height: 180 }, 1920, 1080).verdict, 'unusable');
  assert.equal(assessAssetFit({}, 1920, 1080).verdict, 'unknown');
});

test('fit: unusable resolution is excluded from selection, letterbox still selectable', () => {
  const tiny = selectAssetForSegment(need(), [asset({ width: 320, height: 180 })]);
  assert.equal(tiny.kind, 'fallback');
  assert.ok(tiny.ranking.excluded[0].codes.includes('fit-unusable'));
  const portrait = selectAssetForSegment(need(), [asset({ width: 1080, height: 1920 })]);
  assert.equal(portrait.kind, 'asset');
  assert.equal(portrait.kind === 'asset' && portrait.fit.verdict, 'letterbox');
});

/* variety / no-repeat */
test('variety: plan never repeats an asset; second segment takes the next best', () => {
  const plan = planAssetSelection(
    [need({ segmentIndex: 0 }), need({ segmentIndex: 1 })],
    [asset({ id: 'best' }), asset({ id: 'second', tones: [] })]);
  assert.deepEqual(plan.usedAssetIds, ['best', 'second']);
  assert.equal(plan.summary.selected, 2);
});

test('variety: exhaustion falls back instead of repeating the only asset', () => {
  const plan = planAssetSelection(
    [need({ segmentIndex: 0 }), need({ segmentIndex: 1 })], [asset()]);
  assert.equal(plan.decisions[0].kind, 'asset');
  assert.equal(plan.decisions[1].kind, 'fallback');
  assert.ok(plan.decisions[1].ranking.excluded.some(e => e.codes.includes('already-used')));
});

test('variety: cooldown allows a repeat only after enough segments', () => {
  const needs = [0, 1, 2, 3].map(i => need({ segmentIndex: i }));
  const plan = planAssetSelection(needs, [asset()], { repeatCooldownSegments: 2 });
  assert.deepEqual(plan.decisions.map(d => d.kind), ['asset', 'fallback', 'fallback', 'asset']);
});

test('variety: same kind as previous segment is penalised', () => {
  const { ranked } = rankAssetsForSegment(need(), [asset()], { previousKind: 'photo' });
  assert.equal(ranked[0].breakdown.varietyPenalty, 5);
});

/* fallback */
test('fallback: nothing approved matches subjects -> typography, no substitute invented', () => {
  const d = selectAssetForSegment(need({ subjects: ['mountain'] }), [asset()]);
  assert.equal(d.kind, 'fallback');
  assert.equal(d.kind === 'fallback' && d.fallback, 'typography');
  assert.ok(d.reasons.some(r => r.includes('no asset invented')));
});

test('fallback: existing scene asset is preserved when nothing approved matches', () => {
  const d = selectAssetForSegment(
    need({ subjects: ['mountain'], existingAssetId: 'scene-copy-7' }), [asset()]);
  assert.equal(d.kind, 'fallback');
  assert.equal(d.kind === 'fallback' && d.fallback, 'preserve-existing');
  assert.equal(d.kind === 'fallback' && d.existingAssetId, 'scene-copy-7');
});

test('fallback: known-unapproved existing asset is NOT preserved; typography instead', () => {
  const d = selectAssetForSegment(
    need({ subjects: ['mountain'], existingAssetId: 'bad' }),
    [asset({ id: 'bad', approved: false, tags: ['mountain'] })]);
  assert.equal(d.kind, 'fallback');
  assert.equal(d.kind === 'fallback' && d.fallback, 'typography');
});

test('fallback: below-threshold approved match is not forced in', () => {
  const d = selectAssetForSegment(need(), [asset()], { minScore: 99 });
  assert.equal(d.kind, 'fallback');
  assert.ok(d.reasons.some(r => r.includes('below the 99 threshold')));
});

test('plan summary counts selections and fallbacks across segments', () => {
  const plan = planAssetSelection([
    need({ segmentIndex: 0 }),
    need({ segmentIndex: 1, subjects: ['mountain'], existingAssetId: 'keep-me' }),
    need({ segmentIndex: 2, subjects: ['sea'] }),
  ], [asset()]);
  assert.deepEqual(
    [plan.summary.selected, plan.summary.preserveExisting, plan.summary.typography], [1, 1, 1]);
});
