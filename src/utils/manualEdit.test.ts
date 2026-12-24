import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLayoutFixes, applyVisualStyle, reviewProject } from './designSense';
import { VISUAL_STYLES } from './chromaCraft';
import { directProject } from './kinoDirector';
import { preserveManualEdits } from './pulseUiCommit';
import type { CanvasElement, Scene, VideoProject } from '../types/studio';

const el = (extra: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'a', type: 'heading', label: 'Director headline', text: 'Old words',
  x: 95, y: 10, width: 20, height: 20, color: '#111111', fontSize: 40,
  opacity: 1, animation: 'slide-up', delay: 0, zIndex: 1, ...extra,
});
const scene = (id: string, caption: string, elements: CanvasElement[], extra: Partial<Scene> = {}): Scene => ({
  id, title: caption, duration: 5, backgroundType: 'solid', backgroundColor: '#ffffff',
  transition: 'cut', caption, elements, ...extra,
});
const project = (scenes: Scene[]): VideoProject => ({
  id: 'p', name: 'Test', category: 'Test', aspectRatio: '16:9', updatedAt: '',
  audioTrackId: null, audioVolume: 1, audioMuted: false, showCaptions: true, scenes,
});

test('owner verdict: applied style + layout fix survive Build Scenes, rest of layer refreshes', () => {
  const style = VISUAL_STYLES[0];
  const styled = applyVisualStyle(project([scene('s', 'Boat line', [el()])]), style,
    { colors: true, typography: true, backgrounds: true, captions: false });
  const issue = reviewProject(styled).find(i => i.fix)!;
  const fixed = applyLayoutFixes(styled, [issue.id]);
  assert.equal(fixed.scenes[0].elements[0].x, 80); // bounds fix applied

  const regenerated = [scene('n', 'Boat line', [
    el({ id: 'n1', text: 'Regen words', x: 10, y: 44, color: '#eeeeee', fontFamily: undefined, zIndex: 7 }),
  ], { backgroundColor: '#999999' })];
  const [merged] = preserveManualEdits(fixed.scenes, regenerated);
  assert.equal(merged.backgroundColor, style.background); // her applied background
  const headline = merged.elements[0];
  assert.equal(headline.color, style.foreground); // her applied colour
  assert.equal(headline.fontFamily, style.headingFont); // her applied font
  assert.equal(headline.x, 80); // her applied layout fix, not back out of bounds
  assert.equal(headline.text, 'Regen words'); // untouched fields still refresh
  assert.equal(headline.y, 44);
  assert.equal(headline.zIndex, 7);
  assert.ok(headline.manualFields?.includes('color'));
  // A second regeneration keeps the same choices (marks ride along).
  const [again] = preserveManualEdits([merged], regenerated);
  assert.equal(again.elements[0].color, style.foreground);
  assert.equal(again.elements[0].x, 80);
  assert.equal(again.backgroundColor, style.background);
});

test('owner verdict: style already matching is still her choice after regeneration', () => {
  const style = VISUAL_STYLES[0];
  const already = project([scene('s', 'Boat line', [
    el({ x: 10, color: style.foreground, fontFamily: style.headingFont }),
  ], { backgroundColor: style.background })]);
  const styled = applyVisualStyle(already, style,
    { colors: true, typography: true, backgrounds: true, captions: false });
  const [merged] = preserveManualEdits(styled.scenes, [scene('n', 'Boat line', [
    el({ id: 'n1', x: 10, color: '#eeeeee' }),
  ], { backgroundColor: '#999999' })]);
  assert.equal(merged.backgroundColor, style.background);
  assert.equal(merged.elements[0].color, style.foreground);
});

test('whole-layer hand edit is never downgraded by a bulk style', () => {
  const style = VISUAL_STYLES[0];
  const handEdited = project([scene('s', 'Boat line', [
    el({ x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
  ])]);
  const styled = applyVisualStyle(handEdited, style,
    { colors: true, typography: true, backgrounds: false, captions: false });
  assert.equal(styled.scenes[0].elements[0].manualFields, undefined);
  const [merged] = preserveManualEdits(styled.scenes, [scene('n', 'Boat line', [
    el({ id: 'n1', x: 10, text: 'Regen words' }),
  ])]);
  assert.equal(merged.elements[0].text, 'Her words'); // whole layer still hers
  assert.equal(merged.elements[0].x, 33);
});

test('owner verdict: applied KinoDirector bridge + Foley survive Build Scenes', () => {
  const current = project([
    scene('s1', 'Forest line', []),
    scene('s2', 'Chapter 2', [el({ x: 10 })]),
  ]);
  const directed = directProject(current, {
    mode: 'documentary', bridges: true, foley: true, music: false,
    replaceUnmarked: true, sceneIds: ['s1', 's2'],
  }).project;
  const applied = directed.scenes[1];
  assert.equal(applied.transition, 'dip-black');
  assert.ok(applied.elements[0].soundFx?.enabled);

  const regenerated = [
    scene('n1', 'Forest line', []),
    scene('n2', 'Chapter 2', [el({ id: 'n2a', x: 10, text: 'Regen words' })], { transition: 'slide' }),
  ];
  const merged = preserveManualEdits(directed.scenes, regenerated);
  assert.equal(merged[1].transition, 'dip-black'); // applied bridge kept
  assert.equal(merged[1].transitionSource, 'smart');
  assert.deepEqual(merged[1].elements[0].soundFx, applied.elements[0].soundFx); // applied Foley kept
  assert.equal(merged[1].elements[0].text, 'Regen words'); // rest refreshes
});

test('owner verdict: Build Scenes never resets her project toggles (captions off, muted, volume, style)', async () => {
  const { applyGeneratedProjectCommit } = await import('./manualEdit');
  const { createDefaultBackgroundMusicConfig } = await import('./voxScoreEngine');
  const captionStyle = { preset: 'karaoke-pill' } as unknown as VideoProject['captionStyle'];
  const hers: VideoProject = {
    ...project([scene('s', 'Old line', [])]),
    showCaptions: false, // she switched captions off by hand
    audioMuted: true, // she muted the project by hand
    audioVolume: 0.4,
    captionStyle,
  };
  const music = { ...createDefaultBackgroundMusicConfig('track-9'), enabled: true };
  const voiceover = {
    name: 'sea.wav', audioUrl: 'blob:sea', durationSec: 74, waveform: [0.5],
    beatTimes: [], pauseTimes: [], cutMode: 'pauses' as const, visualStyle: 'editorial' as const,
  };
  const next = applyGeneratedProjectCommit(hers, {
    scenes: [scene('n', 'New line', [])], voiceover,
    backgroundMusic: music, audioTrackId: 'track-9',
  });
  assert.equal(next.showCaptions, false); // regeneration must not switch captions back on
  assert.equal(next.audioMuted, true); // …nor unmute her project
  assert.equal(next.audioVolume, 0.4);
  assert.equal(next.captionStyle, captionStyle);
  assert.equal(next.scenes[0].caption, 'New line'); // generated timeline still lands
  assert.equal(next.voiceover, voiceover);
  assert.equal(next.backgroundMusic, music);
  assert.equal(next.audioTrackId, 'track-9');
  // A fresh project keeps its defaults through the same commit:
  // captions on, unmuted — first build behaviour unchanged.
  const fresh = applyGeneratedProjectCommit(project([]), { scenes: [scene('n', 'First', [])] });
  assert.equal(fresh.showCaptions, true);
  assert.equal(fresh.audioMuted, false);
  assert.equal(fresh.voiceover, undefined); // no voiceover patch, none invented
});

test('owner verdict: generated commit never overwrites her hand-chosen BGM', async () => {
  const { applyGeneratedProjectCommit } = await import('./manualEdit');
  const { createDefaultBackgroundMusicConfig } = await import('./voxScoreEngine');
  // She picked this track herself (manualChoice). A generated patch
  // carrying an auto-directed bed must not replace it — whichever
  // build path produced the patch.
  const herMusic = { ...createDefaultBackgroundMusicConfig('her-track'), enabled: true, manualChoice: true };
  const hers: VideoProject = {
    ...project([scene('s', 'Old line', [])]),
    backgroundMusic: herMusic, audioTrackId: 'her-track',
  };
  const autoMusic = { ...createDefaultBackgroundMusicConfig('auto-track'), enabled: true };
  const next = applyGeneratedProjectCommit(hers, {
    scenes: [scene('n', 'New line', [])],
    backgroundMusic: autoMusic, audioTrackId: 'auto-track',
  });
  assert.equal(next.backgroundMusic, herMusic); // her track stays
  assert.equal(next.audioTrackId, 'her-track');
  assert.equal(next.scenes[0].caption, 'New line'); // generated timeline still lands
  // Her BGM switched OFF by hand is also a choice: an auto bed must
  // not switch it back on.
  const offMusic = { ...herMusic, enabled: false };
  const off = applyGeneratedProjectCommit(
    { ...hers, backgroundMusic: offMusic },
    { scenes: [scene('n', 'New line', [])], backgroundMusic: autoMusic, audioTrackId: 'auto-track' },
  );
  assert.equal(off.backgroundMusic, offMusic);
  assert.equal(off.backgroundMusic?.enabled, false);
  // A patch that IS her explicit new choice still lands.
  const newChoice = { ...createDefaultBackgroundMusicConfig('new-track'), enabled: true, manualChoice: true };
  const chosen = applyGeneratedProjectCommit(hers, {
    scenes: [scene('n', 'New line', [])],
    backgroundMusic: newChoice, audioTrackId: 'new-track',
  });
  assert.equal(chosen.backgroundMusic, newChoice);
  assert.equal(chosen.audioTrackId, 'new-track');
  // No manual choice on the project: auto direction lands as before.
  const auto = applyGeneratedProjectCommit(project([]), {
    scenes: [scene('n', 'First', [])],
    backgroundMusic: autoMusic, audioTrackId: 'auto-track',
  });
  assert.equal(auto.backgroundMusic, autoMusic);
  assert.equal(auto.audioTrackId, 'auto-track');
});

test('owner verdict: locking or hiding a layer does not freeze it whole across regeneration', async () => {
  const { applyHandElementPatch } = await import('./manualEdit');
  // She only locked the boat against accidental drags and hid the
  // headline for now — neither is a content choice, so Build Scenes
  // must still land the regenerated art/position/words underneath,
  // with her toggles riding on top. Before this, both stale layers
  // were carried whole and unlocking/unhiding revealed the old ones.
  const boat = applyHandElementPatch(
    el({ id: 'boat', type: 'image', label: 'Director subject visual: Boat', text: 'old art', x: 10 }),
    { locked: true },
  );
  const headline = applyHandElementPatch(el({ id: 'h', x: 5, zIndex: 2 }), { hidden: true });
  assert.deepEqual(boat.manualFields, ['locked']);
  assert.deepEqual(headline.manualFields, ['hidden']);
  const generated = [scene('n', 'Boat line', [
    el({ id: 'n1', type: 'image', label: 'Director subject visual: Boat', text: 'new art', x: 55, animation: 'slide-up' }),
    el({ id: 'n2', text: 'Regen words', x: 20, zIndex: 2 }),
  ])];
  const [merged] = preserveManualEdits([scene('o', 'Boat line', [boat, headline])], generated);
  const mergedBoat = merged.elements.find(e => e.label.includes('Boat'))!;
  assert.equal(mergedBoat.locked, true); // her lock survives
  assert.equal(mergedBoat.text, 'new art'); // regenerated layer lands underneath
  assert.equal(mergedBoat.x, 55);
  assert.equal(mergedBoat.animation, 'slide-up');
  const mergedHeadline = merged.elements.find(e => e.label === 'Director headline')!;
  assert.equal(mergedHeadline.hidden, true); // still hidden, as she left it
  assert.equal(mergedHeadline.text, 'Regen words'); // unhiding later shows the new words
  assert.equal(mergedHeadline.x, 20);
  // Second regeneration: toggles still hers, content still refreshes.
  const [again] = preserveManualEdits([merged], generated);
  assert.equal(again.elements.find(e => e.label.includes('Boat'))!.locked, true);
  assert.equal(again.elements.find(e => e.label === 'Director headline')!.hidden, true);
  // Unlocking/unhiding by hand is her choice too, and a content
  // patch is still whole-layer; a lock toggle never downgrades a
  // layer she already edited whole.
  const unlocked = applyHandElementPatch(mergedBoat, { locked: false });
  assert.equal(unlocked.locked, false);
  assert.deepEqual(unlocked.manualFields, ['locked']);
  const moved = applyHandElementPatch(el({ id: 'm' }), { x: 33 });
  assert.equal(moved.manualFields, undefined);
  assert.equal(moved.manualEdit, true);
  const whole = applyHandElementPatch(moved, { locked: true });
  assert.equal(whole.manualFields, undefined); // not downgraded to field-level
  assert.equal(whole.x, 33);
  assert.equal(whole.locked, true);
});
