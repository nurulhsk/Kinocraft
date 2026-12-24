import test from 'node:test';
import assert from 'node:assert/strict';
import { planBgmSections, bgmBedWeightsAt, withRoyaltySectionBeds, sectionBedWeightAt, proceduralFallbackForRoyalty, royaltyPreviewFallbackTrackId } from './pulseBgmSections';
import { createDefaultBackgroundMusicConfig } from './voxScoreEngine';
import { ROYALTY_FREE_BEDS } from '../data/bgmLibrary';
import type { AudioEmotionCue } from './pulseEmotion';

const cue = (sceneId: string, emotion: AudioEmotionCue['emotion']): AudioEmotionCue =>
  ({ sceneId, chapter: 0, emotion, intensity: .5, change: 'steady', evidence: [] });

test('bed changes with emotion section, short blips absorbed', () => {
  const scenes = Array.from({ length: 12 }, (_, i) => ({ id: 's' + i, duration: 4 }));
  const cues = scenes.map((s, i) => cue(s.id, i < 4 ? 'curiosity' : i === 4 ? 'tension' : i < 9 ? 'sadness' : 'hope'));
  const sections = planBgmSections(scenes, cues);
  assert.deepEqual(sections.map(s => s.emotion), ['curiosity', 'sadness', 'hope']);
  assert.equal(sections[0].startSec, 0);
  assert.equal(sections[sections.length - 1].endSec, 48);
  for (let i = 1; i < sections.length; i++) assert.equal(sections[i].startSec, sections[i - 1].endSec);
});
test('owner verdict: three-scene emotion stretch at 2.2s scenes keeps its own bed', () => {
  // Her sea audio: 34 scenes over ~74s. A wonder -> tension -> hope
  // story in 3-scene stretches (~6.6s each) must change bed twice,
  // not be absorbed into one illogical bed for the whole video.
  const scenes = Array.from({ length: 9 }, (_, i) => ({ id: 's' + i, duration: 2.2 }));
  const cues = scenes.map((s, i) => cue(s.id, i < 3 ? 'curiosity' : i < 6 ? 'tension' : 'hope'));
  const sections = planBgmSections(scenes, cues);
  assert.deepEqual(sections.map(s => s.emotion), ['curiosity', 'tension', 'hope']);
  // A one-scene blip at a story turn joins the next section, so the
  // new bed starts at the turn; a blip inside a stretch is carried.
  const turn = planBgmSections(
    [{ id: 'a', duration: 10 }, { id: 'b', duration: 2.2 }, { id: 'c', duration: 10 }],
    [cue('a', 'calm'), cue('b', 'tension'), cue('c', 'hope')]);
  assert.deepEqual(turn.map(s => [s.emotion, s.startSec]), [['calm', 0], ['hope', 10]]);
  const inside = planBgmSections(
    [{ id: 'a', duration: 10 }, { id: 'b', duration: 2.2 }, { id: 'c', duration: 10 }],
    [cue('a', 'calm'), cue('b', 'tension'), cue('c', 'calm')]);
  assert.deepEqual(inside.map(s => s.emotion), ['calm']);
  assert.equal(inside[0].endSec, 22.2);
});
test('owner verdict: two-scene emotion turn keeps its own bed, one-scene blip still absorbed', () => {
  // At ~2.2s scenes a two-scene turn is 4.4s — under the old 5s
  // minimum it was absorbed whole: hopeful ending kept the
  // tension bed, curious opener played calm, sadness joined the
  // next bed early. BGM not matching the scene (2026-12-24).
  const mk = (emotions: AudioEmotionCue['emotion'][]) => {
    const scenes = emotions.map((_, i) => ({ id: 's' + i, duration: 2.2 }));
    return planBgmSections(scenes, emotions.map((e, i) => cue('s' + i, e)));
  };
  assert.deepEqual(
    mk(['tension', 'tension', 'tension', 'tension', 'hope', 'hope']).map(s => s.emotion),
    ['tension', 'hope']);
  assert.deepEqual(
    mk(['curiosity', 'curiosity', 'calm', 'calm', 'calm', 'calm']).map(s => s.emotion),
    ['curiosity', 'calm']);
  assert.deepEqual(
    mk(['calm', 'calm', 'calm', 'sadness', 'sadness', 'hope', 'hope', 'hope']).map(s => s.emotion),
    ['calm', 'sadness', 'hope']);
  // One-scene blip inside a stretch is still carried, no flip-flop.
  assert.deepEqual(
    mk(['calm', 'calm', 'calm', 'tension', 'calm', 'calm', 'calm']).map(s => s.emotion),
    ['calm']);
  // Two very short scenes (2.4s total) do not establish a bed.
  const short = planBgmSections(
    [{ id: 'a', duration: 10 }, { id: 'b', duration: 1.2 }, { id: 'c', duration: 1.2 }, { id: 'd', duration: 10 }],
    [cue('a', 'calm'), cue('b', 'tension'), cue('c', 'tension'), cue('d', 'calm')]);
  assert.deepEqual(short.map(s => s.emotion), ['calm']);
});
test('owner verdict: one-scene hook opener and ending keep their own bed', () => {
  // Edge sections have one boundary, no flip-flop: absorbing a
  // ~2.2s curious hook into calm, or a hopeful final line into
  // tension, is BGM not matching the scene (2026-12-24).
  const mk = (pairs: [AudioEmotionCue['emotion'], number][]) =>
    planBgmSections(
      pairs.map(([, d], i) => ({ id: 's' + i, duration: d })),
      pairs.map(([e], i) => cue('s' + i, e)));
  assert.deepEqual(
    mk([['curiosity', 2.2], ['calm', 4.4], ['calm', 4.4]]).map(s => [s.emotion, s.startSec]),
    [['curiosity', 0], ['calm', 2.2]]);
  assert.deepEqual(
    mk([['tension', 4.4], ['tension', 4.4], ['hope', 2.2]]).map(s => [s.emotion, s.startSec]),
    [['tension', 0], ['hope', 8.8]]);
  assert.deepEqual(
    mk([['hope', 4.4], ['hope', 4.4], ['sadness', 2.2]]).map(s => s.emotion),
    ['hope', 'sadness']);
  // Inside blip still absorbed; a tiny edge (<1.8s) still joins.
  assert.deepEqual(
    mk([['calm', 4.4], ['tension', 2.2], ['calm', 4.4]]).map(s => s.emotion), ['calm']);
  assert.deepEqual(
    mk([['calm', 10], ['hope', 0.9]]).map(s => s.emotion), ['calm']);
  assert.deepEqual(
    mk([['curiosity', 0.9], ['calm', 10]]).map(s => s.emotion), ['calm']);
});
test('crossfade weights are equal-power at the boundary, single bed elsewhere', () => {
  const sections = planBgmSections(
    [{ id: 'a', duration: 20 }, { id: 'b', duration: 20 }],
    [cue('a', 'calm'), cue('b', 'hope')]);
  assert.equal(bgmBedWeightsAt(sections, 5).length, 1);
  const mid = bgmBedWeightsAt(sections, 20);
  assert.equal(mid.length, 2);
  assert.ok(Math.abs(mid[0].weight ** 2 + mid[1].weight ** 2 - 1) < 1e-6);
  assert.equal(bgmBedWeightsAt(sections, 35)[0].trackId, 'track-hope-rise');
});
test('royalty beds attach per section and crossfade weight follows section', () => {
  const sections = planBgmSections(
    [{ id: 'a', duration: 20 }, { id: 'b', duration: 20 }, { id: 'c', duration: 20 }],
    [cue('a', 'curiosity'), cue('b', 'sadness'), cue('c', 'hope')]);
  const royalty = withRoyaltySectionBeds(sections);
  assert.ok(royalty);
  assert.equal(royalty.beds.length, 3);
  assert.ok(royalty.sections.every(s => s.url?.includes('upload.wikimedia.org')));
  const sadUrl = royalty.sections[1].url!;
  assert.equal(sectionBedWeightAt(royalty.sections, sadUrl, 30), 1);
  assert.equal(sectionBedWeightAt(royalty.sections, sadUrl, 10), 0);
  const mid = sectionBedWeightAt(royalty.sections, sadUrl, 20);
  assert.ok(mid > 0.4 && mid < 0.85, `crossfade weight ${mid}`);
});
test('royalty bed unreachable falls back to procedural section beds, user custom never replaced', () => {
  const sections = planBgmSections(
    [{ id: 'a', duration: 30 }, { id: 'b', duration: 10 }],
    [cue('a', 'sadness'), cue('b', 'hope')]);
  const royalty = withRoyaltySectionBeds(sections)!;
  const config = { ...createDefaultBackgroundMusicConfig(null), source: 'custom' as const,
    trackId: null, customAudioUrl: royalty.sections[0].url, sectionBeds: royalty.sections,
    bgmCredits: 'CC0-1.0 record', narrativeContinuity: true };
  const fb = proceduralFallbackForRoyalty(config)!;
  assert.equal(fb.source, 'library');
  assert.equal(fb.trackId, 'track-sad-piano'); // longest section
  assert.deepEqual(fb.sectionBeds?.map(s => s.trackId), ['track-sad-piano', 'track-hope-rise']);
  assert.ok(fb.sectionBeds?.every(s => !s.url && !s.bedId));
  assert.equal(fb.bgmCredits, undefined);
  assert.equal(fb.customAudioUrl, undefined);
  // Single-bed royalty config: mood recovered from the bed itself.
  const sad = ROYALTY_FREE_BEDS.find(b => b.moods[0] === 'sadness')!;
  const single = proceduralFallbackForRoyalty({ ...config, sectionBeds: undefined, customAudioUrl: sad.url })!;
  assert.equal(single.trackId, 'track-sad-piano');
  assert.equal(single.sectionBeds, undefined);
  // User's own custom music (no licence record) is never swapped.
  assert.equal(proceduralFallbackForRoyalty({ ...config, bgmCredits: undefined }), null);
  assert.equal(proceduralFallbackForRoyalty(createDefaultBackgroundMusicConfig('track-lofi-focus')), null);
});
test('preview royalty failure falls back to procedural beds, user custom never swapped', () => {
  const sections = planBgmSections(
    [{ id: 'a', duration: 30 }, { id: 'b', duration: 10 }],
    [cue('a', 'sadness'), cue('b', 'hope')]);
  const royalty = withRoyaltySectionBeds(sections)!;
  // Any section bed failing carries the whole video procedurally,
  // longest section's bed first, section plan intact for crossfade.
  assert.equal(royaltyPreviewFallbackTrackId(royalty.sections[1].url!, royalty.sections), 'track-sad-piano');
  // Single-bed royalty: mood recovered from the bed itself.
  const sad = ROYALTY_FREE_BEDS.find(b => b.moods[0] === 'sadness')!;
  assert.equal(royaltyPreviewFallbackTrackId(sad.url, undefined), 'track-sad-piano');
  // User's own custom music is never silently replaced.
  assert.equal(royaltyPreviewFallbackTrackId('blob:user-song', royalty.sections), null);
  assert.equal(royaltyPreviewFallbackTrackId('https://example.com/mine.mp3', undefined), null);
});
test('owner verdict: returning mood rotates royalty bed, neighbours never share one', () => {
  // Sadness returning three times replayed the identical track
  // (one fixed sound repeating). The library declares a second
  // sadness bed; rotation must use it, then come back, and the
  // credits must carry every bed actually played.
  const mk = (emotions: AudioEmotionCue['emotion'][]) => {
    const scenes = emotions.map((_, i) => ({ id: 's' + i, duration: 12 }));
    return withRoyaltySectionBeds(planBgmSections(
      scenes, emotions.map((e, i) => cue('s' + i, e))))!;
  };
  const r = mk(['sadness', 'hope', 'sadness', 'calm', 'sadness', 'hope', 'urgency', 'hope']);
  const ids = r.sections.map(s => s.bedId);
  assert.notEqual(ids[0], ids[2], 'second sadness is not the first track again');
  assert.equal(ids[4], ids[0], 'third sadness rotates back');
  assert.notEqual(ids[1], ids[5], 'second hope differs');
  assert.notEqual(ids[5], ids[7], 'third hope differs from second');
  for (let i = 1; i < ids.length; i++) assert.notEqual(ids[i], ids[i - 1], 'neighbouring sections share no bed');
  assert.deepEqual(new Set(r.beds.map(b => b.id)), new Set(ids), 'credits carry every played bed');
  // Every rotated bed still declares the section emotion.
  for (const s of r.sections) {
    const bed = ROYALTY_FREE_BEDS.find(b => b.id === s.bedId)!;
    assert.ok(bed.moods.includes(s.emotion), `${bed.id} declares ${s.emotion}`);
  }
});
