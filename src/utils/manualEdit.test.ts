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

test('owner verdict: layer order, Foley clear/score and stagger do not freeze the layer whole', async () => {
  const { markManualFields } = await import('./manualEdit');
  // Same class as lock/hide: bring-forward, clearing/scoring Foley
  // and stagger timing each change one field (or the timing fields),
  // but the App handlers marked the layer whole — so Build Scenes
  // carried the stale art/position/animation over and the
  // regenerated layer never landed underneath her choice.
  const boat = () => el({
    id: 'boat', type: 'image', label: 'Director subject visual: Boat',
    text: 'old art', x: 10, animation: 'fade', zIndex: 2,
    soundFx: { enabled: true, preset: 'bell' } as unknown as CanvasElement['soundFx'],
  });
  const generated = [scene('n', 'Boat line', [
    el({
      id: 'n1', type: 'image', label: 'Director subject visual: Boat',
      text: 'new art', x: 55, animation: 'slide-up', zIndex: 2,
      soundFx: { enabled: true, preset: 'whoosh' } as unknown as CanvasElement['soundFx'],
    }),
  ])];
  const regen = (layer: CanvasElement) =>
    preserveManualEdits([scene('o', 'Boat line', [layer])], generated)[0].elements[0];

  const ordered = regen(markManualFields(boat(), { zIndex: 3 }));
  assert.equal(ordered.zIndex, 3); // her layer order survives
  assert.equal(ordered.text, 'new art'); // regenerated layer lands underneath
  assert.equal(ordered.x, 55);
  assert.equal(ordered.animation, 'slide-up');

  const cleared = regen(markManualFields(boat(), { soundFx: undefined }));
  assert.equal(cleared.soundFx, undefined); // cleared sound stays cleared
  assert.equal(cleared.text, 'new art');
  assert.equal(cleared.x, 55);

  const scoredFx = { enabled: true, preset: 'coin' } as unknown as CanvasElement['soundFx'];
  const scored = regen(markManualFields(boat(), { soundFx: scoredFx }));
  assert.deepEqual(scored.soundFx, scoredFx); // her Foley choice survives
  assert.equal(scored.text, 'new art');

  const staggered = regen(markManualFields(boat(), {
    clipWindow: { start: 0.2, end: 4.5 }, animation: 'fade', exitAnimation: 'fade-out',
  }));
  assert.deepEqual(staggered.clipWindow, { start: 0.2, end: 4.5 }); // her timing survives
  assert.equal(staggered.animation, 'fade');
  assert.equal(staggered.exitAnimation, 'fade-out');
  assert.equal(staggered.text, 'new art'); // content still refreshes
  assert.equal(staggered.x, 55);

  // Second regeneration: choices still hers, content still refreshes.
  const [again] = preserveManualEdits(
    [scene('o', 'Boat line', [ordered])], generated);
  assert.equal(again.elements[0].zIndex, 3);
  assert.equal(again.elements[0].text, 'new art');

  // A layer she already edited whole is never downgraded by these.
  const wholeLayer = markManualFields(
    el({ id: 'w', x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
    { zIndex: 9 },
  );
  assert.equal(wholeLayer.manualFields, undefined);
  assert.equal(wholeLayer.x, 33);
  assert.equal(wholeLayer.zIndex, 9);
});

test('owner verdict: Inspector sound, timing and motion settings do not freeze the layer whole', async () => {
  const { applyHandElementPatch } = await import('./manualEdit');
  // Same class as lock/hide, through the other door: assigning or
  // clearing a layer's sound in the Inspector, trimming its clip
  // window on the layer timeline, or changing entrance/delay/loop/
  // exit went through handleUpdateElement as a whole-layer edit —
  // Build Scenes then carried the stale art/position/words over and
  // the regenerated layer never landed underneath her setting.
  const boat = () => el({
    id: 'boat', type: 'image', label: 'Director subject visual: Boat',
    text: 'old art', x: 10, animation: 'fade',
    soundFx: { enabled: true, preset: 'bell' } as unknown as CanvasElement['soundFx'],
  });
  const generated = [scene('n', 'Boat line', [
    el({
      id: 'n1', type: 'image', label: 'Director subject visual: Boat',
      text: 'new art', x: 55, animation: 'slide-up', delay: 0.4,
      soundFx: { enabled: true, preset: 'whoosh' } as unknown as CanvasElement['soundFx'],
    }),
  ])];
  const regen = (layer: CanvasElement) =>
    preserveManualEdits([scene('o', 'Boat line', [layer])], generated)[0].elements[0];

  const herFx = { enabled: true, preset: 'coin' } as unknown as CanvasElement['soundFx'];
  const sounded = regen(applyHandElementPatch(boat(), { soundFx: herFx }));
  assert.deepEqual(sounded.soundFx, herFx); // her Inspector sound survives
  assert.equal(sounded.text, 'new art'); // regenerated layer lands underneath
  assert.equal(sounded.x, 55);

  const silenced = regen(applyHandElementPatch(boat(), { soundFx: undefined }));
  assert.equal(silenced.soundFx, undefined); // cleared in Inspector stays cleared
  assert.equal(silenced.text, 'new art');

  const trimmed = regen(applyHandElementPatch(boat(), { clipWindow: { start: 0.2, end: 4.5 } }));
  assert.deepEqual(trimmed.clipWindow, { start: 0.2, end: 4.5 }); // her trim survives
  assert.equal(trimmed.text, 'new art');
  assert.equal(trimmed.x, 55);

  const retimed = regen(applyHandElementPatch(boat(), {
    animation: 'pop', easing: 'ease-out', animDuration: 0.9, delay: 1.2,
    loopAnimation: 'float', loopSpeed: 1.5, exitAnimation: 'fade-out', exitDuration: 0.8,
  }));
  assert.equal(retimed.animation, 'pop'); // her motion settings survive
  assert.equal(retimed.delay, 1.2);
  assert.equal(retimed.loopAnimation, 'float');
  assert.equal(retimed.exitAnimation, 'fade-out');
  assert.equal(retimed.text, 'new art'); // content still refreshes
  assert.equal(retimed.x, 55);

  // Second regeneration: settings still hers, content still refreshes.
  const [again] = preserveManualEdits([scene('o', 'Boat line', [retimed])], generated);
  assert.equal(again.elements[0].animation, 'pop');
  assert.equal(again.elements[0].text, 'new art');

  // A patch mixing a setting with content is still whole-layer, and
  // a setting never downgrades a layer she already edited whole.
  const mixed = applyHandElementPatch(boat(), { soundFx: herFx, x: 33 });
  assert.equal(mixed.manualFields, undefined);
  assert.equal(mixed.x, 33);
  const whole = applyHandElementPatch(
    el({ id: 'w', x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
    { delay: 2 },
  );
  assert.equal(whole.manualFields, undefined);
  assert.equal(whole.x, 33);
  assert.equal(whole.delay, 2);
});

test('owner verdict: motion-engine settings do not freeze the layer whole', async () => {
  const { applyHandElementPatch } = await import('./manualEdit');
  // Same class as entrance/loop settings, through the motion
  // panels: adding Motion Composer keyframes or Type/Physics/
  // Depth/Particle/Data/Geo motion, linking the layer, or setting
  // graphic-motion speed went through handleUpdateElement as a
  // whole-layer edit — Build Scenes then carried the stale
  // art/position over and the regenerated layer never landed
  // underneath her motion.
  const boat = () => el({
    id: 'boat', type: 'image', label: 'Director subject visual: Boat',
    text: 'old art', x: 10, animation: 'fade',
  });
  const generated = [scene('n', 'Boat line', [
    el({
      id: 'n1', type: 'image', label: 'Director subject visual: Boat',
      text: 'new art', x: 55, animation: 'slide-up', delay: 0.4,
    }),
  ])];
  const regen = (layer: CanvasElement) =>
    preserveManualEdits([scene('o', 'Boat line', [layer])], generated)[0].elements[0];

  const settings: Partial<CanvasElement>[] = [
    { motionTracks: { x: [{ t: 0, v: 0 }, { t: 1, v: 5 }] } } as unknown as Partial<CanvasElement>,
    { typeMotion: { kind: 'wave' } } as unknown as Partial<CanvasElement>,
    { physicsMotion: { kind: 'bounce' } } as unknown as Partial<CanvasElement>,
    { depthMotion: { depth: 0.5 } } as unknown as Partial<CanvasElement>,
    { particleForge: { kind: 'spark' } } as unknown as Partial<CanvasElement>,
    { layerLink: { parentId: 'p1' } } as unknown as Partial<CanvasElement>,
    { dataMotion: { kind: 'bar' } } as unknown as Partial<CanvasElement>,
    { geoMotion: { kind: 'route' } } as unknown as Partial<CanvasElement>,
    { graphicSpeed: 2, graphicFlowSpeed: 1.5, graphicMechanismSpeed: 0.5, graphicIntensity: 0.8 },
  ];
  for (const patch of settings) {
    const merged = regen(applyHandElementPatch(boat(), patch));
    for (const [key, value] of Object.entries(patch))
      assert.deepEqual(
        (merged as unknown as Record<string, unknown>)[key], value,
        `her ${key} setting survives regeneration`,
      );
    assert.equal(merged.text, 'new art'); // regenerated layer lands underneath
    assert.equal(merged.x, 55);
    assert.equal(merged.animation, 'slide-up');
  }

  // Clearing keyframes is her choice too, and a second regeneration
  // keeps the setting while content still refreshes.
  const cleared = regen(applyHandElementPatch(
    el({ id: 'boat', type: 'image', label: 'Director subject visual: Boat', text: 'old art', x: 10,
      motionTracks: { x: [{ t: 0, v: 0 }] } } as unknown as Partial<CanvasElement>),
    { motionTracks: undefined },
  ));
  assert.equal(cleared.motionTracks, undefined);
  assert.equal(cleared.text, 'new art');
  const keyframed = regen(applyHandElementPatch(boat(), settings[0]));
  const [again] = preserveManualEdits([scene('o', 'Boat line', [keyframed])], generated);
  assert.deepEqual(again.elements[0].motionTracks, settings[0].motionTracks);
  assert.equal(again.elements[0].text, 'new art');

  // A patch mixing a motion setting with content is still
  // whole-layer, and a setting never downgrades a layer she
  // already edited whole.
  const mixed = applyHandElementPatch(boat(), { ...settings[0], x: 33 });
  assert.equal(mixed.manualFields, undefined);
  assert.equal(mixed.x, 33);
  const whole = applyHandElementPatch(
    el({ id: 'w', x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
    { physicsMotion: { kind: 'bounce' } } as unknown as Partial<CanvasElement>,
  );
  assert.equal(whole.manualFields, undefined);
  assert.equal(whole.x, 33);
});

test('owner verdict: animated-graphic settings do not freeze the layer whole', async () => {
  const { applyHandElementPatch } = await import('./manualEdit');
  // Same class as DataMotion/GeoMotion settings, through the
  // neighbouring Inspector panels: SceneBuilder parts,
  // Documentary data and the graphic accent colour went through
  // handleUpdateElement as whole-layer edits — Build Scenes then
  // carried the stale graphic over and the regenerated layer
  // never landed underneath her settings. The motion settings'
  // own Reset patch mixes secondaryColor in, so even resetting
  // graphic speed froze the layer whole.
  const graphic = () => el({
    id: 'g', type: 'animated-graphic', label: 'Director graphic: Chart',
    text: 'old art', x: 10, animation: 'fade',
  });
  const generated = [scene('n', 'Boat line', [
    el({
      id: 'n1', type: 'animated-graphic', label: 'Director graphic: Chart',
      text: 'new art', x: 55, animation: 'slide-up', delay: 0.4,
    }),
  ])];
  const regen = (layer: CanvasElement) =>
    preserveManualEdits([scene('o', 'Boat line', [layer])], generated)[0].elements[0];

  const settings: Partial<CanvasElement>[] = [
    { sceneParts: [{ id: 'p1', label: 'Her part' }] } as unknown as Partial<CanvasElement>,
    { documentary: { title: 'Her title' } } as unknown as Partial<CanvasElement>,
    { secondaryColor: '#f3b866' },
    // The Inspector's Reset motion settings patch, verbatim shape.
    { graphicSpeed: 1, graphicFlowSpeed: 1, graphicMechanismSpeed: 1, graphicIntensity: 1, secondaryColor: '#f3b866' },
  ];
  for (const patch of settings) {
    const merged = regen(applyHandElementPatch(graphic(), patch));
    for (const [key, value] of Object.entries(patch))
      assert.deepEqual(
        (merged as unknown as Record<string, unknown>)[key], value,
        `her ${key} setting survives regeneration`,
      );
    assert.equal(merged.text, 'new art'); // regenerated layer lands underneath
    assert.equal(merged.x, 55);
    assert.equal(merged.animation, 'slide-up');
  }

  // Second regeneration: settings still hers, content still refreshes.
  const edited = regen(applyHandElementPatch(graphic(), settings[0]));
  const [again] = preserveManualEdits([scene('o', 'Boat line', [edited])], generated);
  assert.deepEqual(again.elements[0].sceneParts, settings[0].sceneParts);
  assert.equal(again.elements[0].text, 'new art');

  // A patch mixing a graphic setting with content is still
  // whole-layer, and a setting never downgrades a layer she
  // already edited whole.
  const mixed = applyHandElementPatch(graphic(), { secondaryColor: '#f3b866', x: 33 });
  assert.equal(mixed.manualFields, undefined);
  assert.equal(mixed.x, 33);
  const whole = applyHandElementPatch(
    el({ id: 'w', x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
    { sceneParts: [{ id: 'p1', label: 'Her part' }] } as unknown as Partial<CanvasElement>,
  );
  assert.equal(whole.manualFields, undefined);
  assert.equal(whole.x, 33);
});

test('owner verdict: Inspector style tweaks do not freeze the layer whole', async () => {
  const { applyHandElementPatch } = await import('./manualEdit');
  // Same class as sound/timing/motion settings, through the
  // Inspector style controls: lowering a generated object's
  // opacity, rotating it, recolouring it, or resizing/re-fonting
  // a headline went through handleUpdateElement as a whole-layer
  // edit — Build Scenes then carried the stale art/words/position
  // over and the regenerated layer never landed underneath her
  // tweak. A direct zIndex patch froze it too, though
  // bring-forward/send-back was already field-level.
  const headline = () => el({
    id: 'h', type: 'heading', label: 'Director headline',
    text: 'Old words', x: 10, animation: 'fade', color: '#111111', fontSize: 40,
  });
  const generated = [scene('n', 'Boat line', [
    el({
      id: 'n1', type: 'heading', label: 'Director headline',
      text: 'New words', x: 55, animation: 'slide-up', color: '#eeeeee', fontSize: 60,
    }),
  ])];
  const regen = (layer: CanvasElement) =>
    preserveManualEdits([scene('o', 'Boat line', [layer])], generated)[0].elements[0];

  const tweaks: Partial<CanvasElement>[] = [
    { opacity: 0.5 },
    { rotation: 12 },
    { color: '#ff0000' },
    { bgColor: '#00ff00' },
    { fontSize: 72 },
    { fontFamily: 'serif' },
    { badgeStyle: 'pill' } as unknown as Partial<CanvasElement>,
    { zIndex: 7 },
  ];
  for (const patch of tweaks) {
    const merged = regen(applyHandElementPatch(headline(), patch));
    for (const [key, value] of Object.entries(patch))
      assert.deepEqual(
        (merged as unknown as Record<string, unknown>)[key], value,
        `her ${key} tweak survives regeneration`,
      );
    assert.equal(merged.text, 'New words'); // regenerated layer lands underneath
    assert.equal(merged.x, 55);
    assert.equal(merged.animation, 'slide-up');
  }

  // Second regeneration: tweak still hers, content still refreshes.
  const edited = regen(applyHandElementPatch(headline(), { opacity: 0.5 }));
  const [again] = preserveManualEdits([scene('o', 'Boat line', [edited])], generated);
  assert.equal(again.elements[0].opacity, 0.5);
  assert.equal(again.elements[0].text, 'New words');

  // A patch mixing a style tweak with content is still
  // whole-layer, and a tweak never downgrades a layer she
  // already edited whole.
  const mixed = applyHandElementPatch(headline(), { opacity: 0.5, x: 33 });
  assert.equal(mixed.manualFields, undefined);
  assert.equal(mixed.x, 33);
  const whole = applyHandElementPatch(
    el({ id: 'w', x: 33, text: 'Her words', manualEdit: true, manualOrigin: 'heading|Director headline' }),
    { opacity: 0.5 },
  );
  assert.equal(whole.manualFields, undefined);
  assert.equal(whole.x, 33);
});

test('owner verdict: repo-plan apply and Fix safe issues do not undo her hand edits', async () => {
  const { fixQualityIssues } = await import('../optional/repoLinks/qualityGate');
  // "Make scenes different" re-enhances her own scenes and used to
  // replace the timeline raw through applyRepoPlanScenes — her
  // moved layer, her deleted layer and her hand-added scene all
  // vanished in one click, unlike Build Scenes. The App door now
  // preserves manual edits the same way; this is that merge.
  const moved = el({
    id: 'b', type: 'shape', label: 'Boat', text: undefined, x: 80,
    manualEdit: true, manualOrigin: 'shape|Boat',
  });
  const current = [
    scene('s1', 'The boat crossed the river', [moved], { manualDeleted: ['shape|Tree'] }),
    scene('s2', 'My own added scene here', [], { manualAdded: true }),
  ];
  const enhanced = [scene('g1', 'The boat crossed the river', [
    el({ id: 'gb', type: 'shape', label: 'Boat', text: undefined, x: 30 }),
    el({ id: 'gt', type: 'shape', label: 'Tree', text: undefined, x: 60, zIndex: 2 }),
  ])];
  const applied = preserveManualEdits(current, enhanced);
  assert.equal(applied.length, 2);
  assert.equal(applied[0].elements.length, 1); // deleted Tree stays deleted
  assert.equal(applied[0].elements[0].x, 80); // her moved Boat, not the re-enhanced one
  assert.equal(applied[1].caption, 'My own added scene here');

  // "Fix safe issues" must not repair her own choices away: a
  // hand-set duration, a manual cut and a hand-timed layer are
  // hers, while the same faults on generated scenes still fix.
  const hers = scene('s1', 'The boat crossed the river', [
    el({ id: 'b', type: 'shape', label: 'Boat', text: undefined, delay: 14, manualEdit: true, manualOrigin: 'shape|Boat' }),
  ], {
    duration: 14, manualFields: ['duration', 'transition'],
    transition: 'cut', transitionSource: 'manual', transitionDuration: 2,
  });
  const generated = scene('g1', 'The boat crossed the river', [
    el({ id: 'gb', type: 'shape', label: 'Boat', text: undefined, delay: 14 }),
  ], { duration: 14, transition: 'cut', transitionDuration: 2 });
  const opening = scene('s0', 'Opening line here now', []);
  const [fixedHers] = fixQualityIssues([opening, hers]).slice(1);
  assert.equal(fixedHers.duration, 14);
  assert.equal(fixedHers.transitionSource, 'manual');
  assert.equal(fixedHers.elements[0].delay, 14);
  const [fixedGenerated] = fixQualityIssues([opening, generated]).slice(1);
  assert.equal(fixedGenerated.duration, 12);
  assert.equal(fixedGenerated.transitionSource, 'smart');
  assert.ok(fixedGenerated.elements[0].delay < 12);
});

test('owner verdict: agent work she commanded survives Build Scenes, agent can still revise it', async () => {
  const { applyActions, isManualLayer, validateActions } = await import('./kinoAgent');
  const { applyHandElementPatch } = await import('./manualEdit');
  // Probe 2026-12-24: agent edits carried no manual marks, so the
  // next regeneration undid ALL of them — moved boat back, added
  // lighthouse gone, removed tree resurrected, background /
  // transition / duration / loop reverted. Her command to the
  // local agent is her choice, marked like the same hand edit.
  const boat = el({ id: 'boat', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30 });
  const tree = el({ id: 'tree', type: 'image', label: 'Director subject visual: Tree', text: undefined, x: 60, y: 30, width: 30, height: 30, zIndex: 2 });
  const current = [scene('s1', 'The boat crossed', [boat, tree], { backgroundColor: '#123456' })];
  const { scenes: agentScenes } = applyActions(current as never, [
    { kind: 'move-layer', scene: 0, layer: 'boat', x: 5, y: 8 },
    { kind: 'set-motion', scene: 0, layer: 'boat', loop: 'sway' },
    { kind: 'remove-layer', scene: 0, layer: 'tree' },
    { kind: 'add-layer', scene: 0, label: 'Lighthouse', x: 70, y: 20, width: 20, height: 40 },
    { kind: 'set-background', scene: 0, color: '#2E5E3F' },
    { kind: 'set-transition', scene: 0, transition: 'dip-black' },
    { kind: 'set-duration', scene: 0, duration: 8 },
  ] as never);
  const regenerated = [scene('n1', 'The boat crossed', [
    el({ id: 'nb', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30, loopAnimation: 'float' }),
    el({ id: 'nt', type: 'image', label: 'Director subject visual: Tree', text: undefined, x: 60, y: 30, width: 30, height: 30, zIndex: 2 }),
  ], { backgroundColor: '#999999', transition: 'slide', duration: 4 })];
  const [merged] = preserveManualEdits(agentScenes as never, regenerated);
  assert.equal(merged.backgroundColor, '#2E5E3F');
  assert.equal(merged.transition, 'dip-black');
  assert.equal(merged.duration, 8);
  const labels = merged.elements.map(e => e.label);
  assert.ok(!labels.some(l => l.includes('Tree')), 'removed tree stays removed');
  assert.ok(labels.includes('Lighthouse'), 'added lighthouse survives');
  const mergedBoat = merged.elements.find(e => e.label.includes('Boat'))!;
  assert.equal(mergedBoat.x, 5);
  assert.equal(mergedBoat.y, 8);
  assert.equal(mergedBoat.loopAnimation, 'sway');

  // The agent may revise its own work in a later command (it is
  // not locked out by its own preservation marks), including
  // scene fields it set — but a hand patch makes the layer fully
  // hers and agent-proof.
  assert.equal(isManualLayer(mergedBoat as never), false);
  const revise = validateActions(agentScenes as never, [
    { kind: 'move-layer', scene: 0, layer: 'boat', x: 12, y: 12 },
    { kind: 'set-background', scene: 0, color: '#2B4C7E' },
    { kind: 'set-duration', scene: 0, duration: 6 },
    { kind: 'set-transition', scene: 0, transition: 'slide' },
  ]);
  assert.equal(revise.rejected.length, 0, JSON.stringify(revise.rejected));
  const handTouched = applyHandElementPatch(mergedBoat, { opacity: 0.8 });
  assert.equal(handTouched.agentEdited, undefined);
  assert.equal(isManualLayer(handTouched as never), true);
});

test('owner verdict: agent field-level work stays agent-revisable after Build Scenes, hers does not', async () => {
  const { applyActions, isManualLayer, validateActions } = await import('./kinoAgent');
  const { applyHandElementPatch } = await import('./manualEdit');
  // Probe 2026-12-24: agent work survived regeneration, but the
  // agentEdited/agentFields markers did not ride the field-level
  // merge — after ONE Build Scenes the agent was locked out of
  // revising its own loop/background/duration ("her manual
  // edit/choice"), though she never touched them. The earlier
  // guard validated revision on the pre-regeneration scenes, so
  // it never saw this.
  const boat = el({ id: 'boat', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30 });
  const current = [scene('s1', 'The boat crossed', [boat], { backgroundColor: '#123456' })];
  const { scenes: agentScenes } = applyActions(current as never, [
    { kind: 'set-motion', scene: 0, layer: 'boat', loop: 'sway' },
    { kind: 'set-background', scene: 0, color: '#2E5E3F' },
    { kind: 'set-duration', scene: 0, duration: 8 },
    { kind: 'set-transition', scene: 0, transition: 'dip-black' },
  ] as never);
  const regenerated = [scene('n1', 'The boat crossed', [
    el({ id: 'nb', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30, loopAnimation: 'float' }),
  ], { backgroundColor: '#999999', transition: 'slide', duration: 4 })];
  const [merged] = preserveManualEdits(agentScenes as never, regenerated);
  assert.equal(merged.elements[0].loopAnimation, 'sway'); // agent choice preserved
  assert.equal(merged.backgroundColor, '#2E5E3F');
  assert.equal(merged.duration, 8);
  assert.equal(merged.transition, 'dip-black');
  assert.equal(merged.elements[0].agentEdited, true); // …and still the agent's to revise
  assert.deepEqual(
    [...(merged.agentFields ?? [])].sort(),
    ['backgroundColor', 'duration', 'transition'],
  );
  assert.equal(isManualLayer(merged.elements[0] as never), false);
  const revise = validateActions([merged] as never, [
    { kind: 'set-motion', scene: 0, layer: 'boat', loop: 'bob' },
    { kind: 'set-background', scene: 0, color: '#2B4C7E' },
    { kind: 'set-duration', scene: 0, duration: 6 },
    { kind: 'set-transition', scene: 0, transition: 'slide' },
  ]);
  assert.equal(revise.rejected.length, 0, JSON.stringify(revise.rejected));

  // Second regeneration: markers still ride, revision still open.
  const [again] = preserveManualEdits([merged], regenerated);
  assert.equal(again.elements[0].agentEdited, true);
  assert.deepEqual([...(again.agentFields ?? [])].sort(), ['backgroundColor', 'duration', 'transition']);

  // Her hand on the layer after regeneration makes it fully hers.
  const handTouched = applyHandElementPatch(merged.elements[0], { opacity: 0.8 });
  assert.equal(handTouched.agentEdited, undefined);
  assert.equal(isManualLayer(handTouched as never), true);

  // A scene field she set by hand (manualFields without
  // agentFields) must NOT become agent-revisable through the merge.
  const hers = [scene('s1', 'The boat crossed', [boat], {
    backgroundColor: '#2E5E3F', duration: 8, transition: 'dip-black',
    transitionSource: 'manual', manualFields: ['backgroundColor', 'duration', 'transition'],
  })];
  const [mergedHers] = preserveManualEdits(hers, regenerated);
  assert.equal(mergedHers.backgroundColor, '#2E5E3F'); // her choices preserved
  assert.equal(mergedHers.agentFields, undefined);
  const reviseHers = validateActions([mergedHers] as never, [
    { kind: 'set-background', scene: 0, color: '#2B4C7E' },
    { kind: 'set-duration', scene: 0, duration: 6 },
  ]);
  assert.equal(reviseHers.rejected.length, 2, JSON.stringify(reviseHers.rejected));

  // Orphan path: the line vanishes for one build and returns on
  // the next — the restored agent choices stay agent-revisable.
  const neighbour = scene('s2', 'Market opened at dawn', []);
  const withNeighbour = [...(agentScenes as unknown as Scene[]), neighbour];
  const vanished = preserveManualEdits(withNeighbour, [
    scene('n2', 'Market opened at dawn', []),
  ]);
  const returned = preserveManualEdits(vanished, [
    scene('n2', 'Market opened at dawn', []),
    scene('n1', 'The boat crossed', [
      el({ id: 'nb', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30, loopAnimation: 'float' }),
    ], { backgroundColor: '#999999', transition: 'slide', duration: 4 }),
  ]);
  const boatScene = returned.find(s => s.caption === 'The boat crossed')!;
  assert.equal(boatScene.backgroundColor, '#2E5E3F');
  assert.equal(boatScene.duration, 8);
  assert.equal(boatScene.elements[0].loopAnimation, 'sway');
  assert.equal(boatScene.elements[0].agentEdited, true);
  assert.ok(boatScene.agentFields?.includes('backgroundColor'));
  assert.ok(boatScene.agentFields?.includes('duration'));
});

test('owner verdict: her applied style/bridge over agent work is hers, agent cannot revise it', async () => {
  const { applyActions, isManualLayer, validateActions } = await import('./kinoAgent');
  const { markManualFields, markManualSceneFields } = await import('./manualEdit');
  const { smartBridgeProject } = await import('./smartBridge');
  // Probe 2026-12-24: the agent set background/transition/
  // duration on her command (agentFields, revisable by design).
  // She then applied her OWN visual style / smart bridge over
  // them — but markManualSceneFields left the agentFields marker,
  // so a later agent command could still revise her applied
  // background and bridge as if they were the agent's own work.
  // Her hand scene patch already cleared the marker; the shared
  // bulk-apply door (and the same-value shortcut) did not.
  const boat = el({ id: 'boat', type: 'image', label: 'Director subject visual: Boat', text: undefined, x: 30, y: 30, width: 30, height: 30 });
  const { scenes: agentScenes } = applyActions([
    scene('s1', 'Opening line here', []),
    scene('s2', 'Chapter 2', [boat]),
  ] as never, [
    { kind: 'set-background', scene: 1, color: '#2E5E3F' },
    { kind: 'set-transition', scene: 1, transition: 'dip-black' },
    { kind: 'set-duration', scene: 1, duration: 8 },
    { kind: 'set-motion', scene: 1, layer: 'boat', loop: 'sway' },
  ] as never);
  const agentScene = agentScenes[1] as unknown as Scene;
  assert.deepEqual([...(agentScene.agentFields ?? [])].sort(),
    ['backgroundColor', 'duration', 'transition']);

  // Her applied visual-style background becomes hers; the agent's
  // untouched duration stays agent-revisable.
  const style = VISUAL_STYLES[0];
  const styled = applyVisualStyle(project(agentScenes as unknown as Scene[]), style,
    { colors: false, typography: false, backgrounds: true, captions: false });
  assert.equal(styled.scenes[1].backgroundColor, style.background);
  assert.ok(!styled.scenes[1].agentFields?.includes('backgroundColor'));
  assert.ok(styled.scenes[1].agentFields?.includes('duration'));
  const reviseBg = validateActions(styled.scenes as never, [
    { kind: 'set-background', scene: 1, color: '#2B4C7E' },
    { kind: 'set-duration', scene: 1, duration: 6 },
  ]);
  assert.equal(reviseBg.rejected.length, 1, JSON.stringify(reviseBg.rejected)); // bg hers, duration agent's
  // Regeneration keeps her background and does not resurrect the
  // agent marker over it.
  const [merged] = preserveManualEdits([styled.scenes[1]], [
    scene('n2', 'Chapter 2', [boat], { backgroundColor: '#999999', duration: 4 }),
  ]);
  assert.equal(merged.backgroundColor, style.background);
  assert.ok(!merged.agentFields?.includes('backgroundColor'));

  // Her explicitly applied smart bridge (targeted, replacing the
  // agent's transition) becomes hers too.
  const bridged = smartBridgeProject(agentScenes as unknown as Scene[], 1);
  assert.equal(bridged[1].transitionSource, 'smart');
  assert.ok(!bridged[1].agentFields?.includes('transition'));
  assert.ok(bridged[1].agentFields?.includes('backgroundColor')); // untouched agent field stays
  const reviseBridge = validateActions(bridged as never, [
    { kind: 'set-transition', scene: 1, transition: 'slide' },
  ]);
  assert.equal(reviseBridge.rejected.length, 1, JSON.stringify(reviseBridge.rejected));

  // Applying the SAME value herself is still her choice: the
  // identity shortcut must not keep the agent marker.
  const sameDuration = markManualSceneFields(agentScene, { duration: 8 });
  assert.ok(!sameDuration.agentFields?.includes('duration'));
  const agentBoat = agentScene.elements[0];
  assert.equal(agentBoat.agentEdited, true);
  const sameLoop = markManualFields(agentBoat, { loopAnimation: 'sway' });
  assert.equal(sameLoop.agentEdited, undefined);
  assert.equal(isManualLayer(sameLoop as never), true);

  // Her background choice is not only a colour: an image
  // background she applied was unprotected, and an agent
  // gradient replaced it outright (set-background only checked
  // backgroundColor). The agent's own gradient stays revisable.
  const imageBg = [scene('s1', 'Opening line here', [], {
    backgroundType: 'image', backgroundImage: 'her-photo.jpg',
    manualFields: ['backgroundType', 'backgroundImage'],
  })];
  const overImage = validateActions(imageBg as never, [
    { kind: 'set-background', scene: 0, gradient: 'linear-gradient(#111,#222)' },
  ]);
  assert.equal(overImage.rejected.length, 1, JSON.stringify(overImage.rejected));
  const { scenes: agentGradient } = applyActions(
    [scene('s1', 'Opening line here', [])] as never,
    [{ kind: 'set-background', scene: 0, gradient: 'linear-gradient(#111,#222)' }] as never);
  const reviseGradient = validateActions(agentGradient as never, [
    { kind: 'set-background', scene: 0, color: '#2B4C7E' },
  ]);
  assert.equal(reviseGradient.rejected.length, 0, JSON.stringify(reviseGradient.rejected));
});

test('owner verdict: duplicating a rescued layer or its carrier scene does not copy the rescue stamp', async () => {
  const { duplicateHandLayer, duplicateSceneLayers } = await import('./manualEdit');
  const boat = 'the boat crossed the wide river at dawn';
  const parked = el({
    id: 'st', type: 'image', label: 'Her sticker',
    manualEdit: true, manualAdded: true, manualRescuedFrom: boat,
  });
  // Copy she makes in the carrier scene belongs to that scene:
  // copying the stamp sent it home with the original when the
  // lost line returned, sticker twice at home, none where she
  // put the copy (probe).
  const copy = duplicateHandLayer(parked, { id: 'st2', x: 14, y: 14, zIndex: 6 });
  assert.equal(copy.id, 'st2');
  assert.equal(copy.manualAdded, true);
  assert.equal(copy.manualRescuedFrom, undefined);
  assert.equal(parked.manualRescuedFrom, boat); // original still goes home
  // Duplicating the carrier scene whole: duplicate is her scene,
  // its layers stay in it; unstamped layers pass through as-is.
  const plain = el({ id: 'b', label: 'Director subject visual: Market' });
  const layers = duplicateSceneLayers([plain, { ...parked, id: 'st-copy' }]);
  assert.equal(layers[0], plain);
  assert.equal(layers[1].manualRescuedFrom, undefined);
});

test('owner verdict: pasting a copied layer into another scene lands usable, timing and links intact', async () => {
  const { pasteHandLayer } = await import('./manualEdit');
  const boat = 'the boat crossed the wide river at dawn';
  // Copied from a long scene: locked, hidden, rescued stamp,
  // linked to a parent in that scene, timed late in it.
  const copied = el({
    id: 'src', type: 'image', label: 'Her sticker', x: 10, y: 12,
    manualEdit: true, manualAdded: true, manualRescuedFrom: boat,
    manualOrigin: 'image|Her sticker', agentEdited: true,
    locked: true, hidden: true, delay: 9,
    clipWindow: { start: 8, end: 10 },
    layerLink: { parentId: 'parent-in-source', anchorX: 20, anchorY: 20, anchorRotation: 0 },
  });
  const target = [el({ id: 't1', label: 'Director subject visual: Market' })];
  // Pasted into a 4s scene where the parent does not exist:
  // hers there (no stamp/provenance to send it home or let the
  // agent revise it), unlocked and visible so she can use it,
  // dead parent link dropped, and timing pulled inside the
  // scene — a 9s delay / 8–10s window in a 4s scene would
  // never appear at all. Window length is preserved.
  const pasted = pasteHandLayer(copied, target, 4, { id: 'p1', x: 14, y: 16, zIndex: 9 });
  assert.equal(pasted.id, 'p1');
  assert.equal(pasted.manualAdded, true);
  assert.equal(pasted.manualRescuedFrom, undefined);
  assert.equal(pasted.manualOrigin, undefined);
  assert.equal(pasted.agentEdited, undefined);
  assert.equal(pasted.locked, undefined);
  assert.equal(pasted.hidden, undefined);
  assert.equal(pasted.layerLink, undefined);
  assert.ok(pasted.delay < 4, `delay ${pasted.delay} inside scene`);
  assert.deepEqual(pasted.clipWindow, { start: 2, end: 4 });
  assert.equal(copied.manualRescuedFrom, boat); // original untouched
  assert.equal(copied.locked, true);
  // Pasting back where the parent really is keeps the link.
  const home = pasteHandLayer(copied, [el({ id: 'parent-in-source' })], 12, { id: 'p2', x: 14, y: 16, zIndex: 9 });
  assert.equal(home.layerLink?.parentId, 'parent-in-source');
  assert.equal(home.delay, 9); // fits the longer scene, unchanged
  assert.deepEqual(home.clipWindow, { start: 8, end: 10 });
  // Window longer than the whole target scene becomes the scene.
  const squeezed = pasteHandLayer(
    { ...copied, clipWindow: { start: 1, end: 9 } }, target, 4, { id: 'p3', x: 14, y: 16, zIndex: 9 });
  assert.deepEqual(squeezed.clipWindow, { start: 0, end: 4 });
});
