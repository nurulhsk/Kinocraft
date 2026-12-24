import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhanceGeneratedScenes } from './pulseBridge';
import { auditMotionSmoothness, balanceCombinedMotion, capAutoSubjectScale, castGraphCurves, castLyricMotion, companionMotionFor, exitTimingFor, followThroughTracks, graphicElement, GRAPH_CURVES, heroRevealPlan, motionNatureOf, planSceneMotion, rebaseMotionTracks, reconcileExitWithTransition, repairMotionSpikes, storyMotionContexts } from './motionDirector';
import { extractMeaning } from './director';
import type { Scene } from '../../types/studio';
import { computeElementAnimationState } from '../../utils/timeline';
import { easingProgress, motionPose } from '../../utils/motionComposer';

const mk = (caption: string, i: number) => ({
  id: `s${i}`, title: `Lyric ${i + 1}`, caption, duration: 4,
  backgroundType: 'solid', backgroundColor: '#101318',
  transition: 'cut', elements: [],
}) as unknown as Scene;

const SONG = [
  'Tonight the river carries my name away',
  'I miss the empty chair beside the window',
  'Dance with me under the festival lights',
  'Tonight the river carries my name away',
  'Stay',
  'Why did the morning leave without a word',
];

test('song flow: LyricMotion owns typography, bridge directs the world behind it', () => {
  const { scenes: b } = enhanceGeneratedScenes(SONG.map(mk), '9:16', { song: true });
  for (const [i, s] of b.entries()) {
    assert.equal(s.caption, SONG[i], 'lyric caption untouched');
    assert.equal(s.duration, 4, 'duration/sync untouched');
    assert.ok(!s.elements.some(e => e.label === 'Director headline'),
      'no Director headline stacked over the lyric');
    assert.ok(!s.elements.some(e => e.label === 'Director eyebrow'),
      'no Director eyebrow over the lyric');
    assert.ok(s.lyricMotion?.layout, 'per-line LyricMotion cast present');
    assert.ok(!s.cameraMotion?.enabled, 'background never moves: no camera motion, song included');
    assert.deepEqual(s.cameraMotion?.from, s.cameraMotion?.to, 'still camera pose');
    if (i > 0) assert.equal(s.transition, 'cut', 'song cuts on the lyric line');
  }
  // Chorus repeat rhymes with first occurrence, stronger, but
  // never looks unchanged against the line before it.
  assert.equal(b[3].lyricMotion?.animation, b[0].lyricMotion?.animation, 'chorus animation rhymes');
  assert.notEqual(b[3].lyricMotion?.layout, b[2].lyricMotion?.layout, 'chorus still changes frame');
  assert.ok((b[3].lyricMotion?.intensity ?? 0) > (b[0].lyricMotion?.intensity ?? 0),
    'chorus repeat stronger');
  // Short line lands centre stage; layouts vary line to line.
  assert.ok(['centerpiece', 'spotlight'].includes(b[4].lyricMotion?.layout ?? ''),
    'one-word line centre stage');
  const layouts = b.map(s => s.lyricMotion?.layout);
  for (let i = 1; i < layouts.length; i++)
    if (SONG[i] !== SONG[i - 1])
      assert.notEqual(layouts[i], layouts[i - 1], `layout varies at line ${i}`);
});

test('song flow: user-chosen lyric layout is kept, pace still cast', () => {
  const { scenes: b } = enhanceGeneratedScenes(SONG.map(mk), '9:16',
    { song: true, lyricBase: { layout: 'orbit', animation: 'elastic' } });
  for (const s of b) {
    assert.equal(s.lyricMotion?.layout, 'orbit', 'user layout kept');
    assert.equal(s.lyricMotion?.animation, 'elastic', 'user animation kept');
    assert.ok((s.lyricMotion?.speed ?? 0) > 0, 'pace cast around user choice');
  }
});

test('explainer flow never gets LyricMotion', () => {
  const { scenes: b } = enhanceGeneratedScenes(SONG.map(mk), '16:9');
  for (const s of b) assert.equal(s.lyricMotion, undefined);
});

test('MotionGraph curves cast by meaning, never linear', () => {
  const tracks = { x: [
    { at: 0, value: 0, easing: 'smooth' as const },
    { at: 0.5, value: 2, easing: 'smooth' as const },
    { at: 1, value: 4, easing: 'smooth' as const },
  ] };
  const calm = castGraphCurves(tracks, 0.5, extractMeaning('The river flows quietly home'));
  assert.deepEqual(calm.x?.[0].curve, GRAPH_CURVES.anticipate, 'segment into cue anticipates');
  assert.deepEqual(calm.x?.[1].curve, GRAPH_CURVES.cinematic, 'segment out settles');
  const joy = castGraphCurves(tracks, 0.5, extractMeaning('Happy celebration dance festival joy'));
  assert.deepEqual(joy.x?.[0].curve, GRAPH_CURVES.overshoot, 'joy overshoots into cue');
  // Bounded velocity, character kept: stock curves peaked
  // 2.86x (cinematic, 7% first quarter), 5.98x (overshoot)
  // and 6.64x (quickOut, 48% in the first tenth).
  const stats = (curve: typeof GRAPH_CURVES.cinematic) => {
    const f = (t: number) => easingProgress('bezier', t, curve);
    let peak = 0;
    for (let i = 0; i < 600; i++) peak = Math.max(peak, Math.abs((f((i + 1) / 600) - f(i / 600)) * 600));
    const ys = Array.from({ length: 601 }, (_, i) => f(i / 600));
    return { f, peak, min: Math.min(...ys), max: Math.max(...ys) };
  };
  const cinematic = stats(GRAPH_CURVES.cinematic);
  assert.ok(cinematic.peak < 1.7 && cinematic.f(0.25) > 0.1, 'cinematic settles without stuck-then-rush');
  const quick = stats(GRAPH_CURVES.quickOut);
  assert.ok(quick.peak < 1.7 && quick.f(0.1) < 0.2, 'quickOut leaves fast without a first-frame lurch');
  const over = stats(GRAPH_CURVES.overshoot);
  assert.ok(over.peak < 3.1 && over.max > 1.04 && over.max < 1.09, 'overshoot keeps its settle, bounded');
  const ant = stats(GRAPH_CURVES.anticipate);
  assert.ok(ant.peak < 2.2 && ant.min < -0.03 && ant.min > -0.08, 'anticipate pulls back visibly, not 10%');
  // Departure from rest: the cue segment follows a hold or a
  // cinematic segment landing at zero velocity, so no curve may
  // start at speed. Initial velocity of a bezier is y1/x1; the
  // old overshoot started at 2.90x mean (8.7% of travel in the
  // first 60fps frame of a 0.55s segment), anticipate -0.87x,
  // quickOut 1.47x. Character bounds above still hold.
  for (const [name, curve] of Object.entries(GRAPH_CURVES)) {
    const init = curve[1] / curve[0];
    assert.ok(Math.abs(init) < 0.7, `${name} departs from rest (init ${init.toFixed(2)}x)`);
    const firstFrame = Math.abs(easingProgress('bezier', 1 / 33, curve));
    assert.ok(firstFrame < 0.025, `${name} first frame under 2.5% of travel (${(firstFrame * 100).toFixed(1)}%)`);
    const landing = Math.abs((1 - curve[3]) / (1 - curve[2]));
    assert.ok(landing < 0.6, `${name} lands gently into the next segment (${landing.toFixed(2)}x)`);
  }
  for (const t of [calm, joy])
    for (const k of t.x ?? []) assert.notEqual(k.easing, 'linear');
  // Directed scenes carry graph curves on subject tracks.
  const { scenes: b } = enhanceGeneratedScenes(SONG.map(mk), '16:9');
  const withCurves = b.filter(s => s.elements.some(e =>
    Object.values(e.motionTracks ?? {}).flat().some(k => k.easing === 'bezier' && k.curve)));
  assert.ok(withCurves.length >= 4, 'graph curves reach directed scenes');
});

test('owner verdict: background never moves, generated scenes carry no camera motion', () => {
  const lines = [
    'What if the ocean hid a mountain beneath it?',
    'At 1000 meters the sunlight is completely gone',
    'The train journey crossed the whole country slowly',
    'And that is why the deep keeps its secrets',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  for (const s of b) {
    assert.ok(!s.cameraMotion?.enabled, 'no automatic camera motion drags the background');
    assert.deepEqual(s.cameraMotion?.from, s.cameraMotion?.to, 'still pose, descent included');
    assert.equal(s.cameraMotion?.from.zoom, 1, 'no static crop zoom either');
  }
});

test('lyric cast: emotion and length decide layout family', () => {
  const sad = castLyricMotion({ caption: 'I miss you in the empty house tonight',
    meaning: extractMeaning('I miss you in the empty house tonight, grief and tears'), index: 1 });
  assert.ok(['nostalgia', 'book', 'poetry', 'romance'].includes(sad.settings.layout ?? ''));
  assert.ok((sad.settings.intensity ?? 1) <= 1, 'grief intensity restrained');
  const long = castLyricMotion({ caption: 'one two three four five six seven eight nine ten eleven',
    meaning: extractMeaning('one two three four five six seven eight nine ten eleven'), index: 1 });
  assert.ok(['two-column', 'split'].includes(long.settings.layout ?? ''),
    'long line never squeezed into one column');
});

test('one primary motion: physics owns relation, loop stands down; exit anticipates; short hero per character', () => {
  const caption = 'The ball bounces over the garden wall';
  const plan = planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: 'sport',
    duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: 'Bounce',
    cueSec: 1.2, hasRelation: true, total: 4,
  });
  assert.ok(plan.relation.physicsMotion, 'bounce line casts PhysicsMotion');
  assert.equal(plan.relation.loopAnimation, 'none', 'no loop fights physics');
  const xs = plan.subject.motionTracks.x ?? [];
  assert.ok(xs.some(k => Math.abs(k.at - 0.92) < 0.01), 'exit anticipation key before leaving (on 60fps grid)');
  assert.equal(plan.headlineType.split, 'character', 'short hero reveals per character');
  const long = planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: 'sport',
    duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: 'A very long headline here',
    cueSec: 1.2, hasRelation: false, total: 4,
  });
  assert.equal(long.headlineType.split, 'word', 'long hero reveals per word');
});

test('follow-through: answering layer lags, overshoots, settles; physics stands it down', () => {
  const joy = followThroughTracks(0.4, extractMeaning('Happy celebration dance festival joy'));
  const scale = joy.scale ?? [];
  const peak = scale.reduce((a, k) => (k.value > a.value ? k : a), scale[0]);
  assert.ok(peak.value > 1.02 && peak.value <= 1.031, 'joy follow-through overshoots gently, never forced (owner 2026-12-24)');
  assert.ok(peak.at > 0.4, 'answer lags the subject cue, never simultaneous');
  assert.ok(scale.some(k => k.at > peak.at && k.value < 1), 'damped counter-settle after overshoot');
  assert.equal(scale[scale.length - 1].value, 1, 'settles exactly at rest');
  assert.ok(!joy.x && !joy.y, 'no absolute x/y track (would teleport the layer)');
  // Grief: heavy things do not bounce or rotate.
  const grief = followThroughTracks(0.4, extractMeaning('Grief and tears, she misses him, sorrow'));
  assert.ok(Math.max(...(grief.scale ?? []).map(k => k.value)) < 1.03, 'grief barely overshoots');
  assert.ok(!grief.rotation, 'grief gets no rotation sway');
  // Relation carries follow-through through the bridge; when
  // PhysicsMotion owns the relation, follow-through stands down.
  const plan = planSceneMotion({
    caption: 'The city woke before the market opened',
    meaning: extractMeaning('The city woke before the market opened'),
    subjectKind: 'city', duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero: 'City', cueSec: 1, hasRelation: true, total: 4,
  });
  // Subject swings in on the open verb; relation answers on a
  // different channel (never the same move, never fade/zoom).
  assert.equal(plan.subject.animation, 'rotate-in', 'opened object swings in, no zoom pulse (owner evening verdict)');
  assert.ok(plan.relation.animation !== 'rotate-in'
    && plan.relation.animation !== 'fade'
    && plan.relation.animation !== 'zoom-in',
    `relation answers differently, got ${plan.relation.animation}`);
  assert.ok(plan.comparison.right.rotation?.length, 'comparison right side answers with a tilt');
  const bounce = planSceneMotion({
    caption: 'The ball bounces over the garden wall',
    meaning: extractMeaning('The ball bounces over the garden wall'),
    subjectKind: 'sport', duration: 4, index: 1, seed: 7, accent: '#FFB35C',
    hero: 'Bounce', cueSec: 1.2, hasRelation: true, total: 4,
  });
  assert.ok(bounce.relation.physicsMotion, 'physics cast');
  assert.equal(bounce.relation.motionTracks, undefined, 'one primary motion: physics owns relation');
});

test('hero reveal lands on its spoken word and holds, never half-revealed most of the scene', () => {
  const meaning = extractMeaning('If you dropped Mount Everest into the deepest ocean trench');
  // Cue word late in a 4s scene (the "Ever…" at 2.3s flaw).
  const plan = heroRevealPlan({ hero: 'Everest', cueSec: 2.0, duration: 4, meaning });
  assert.ok(plan.headlineStartSec < 2.0, 'hero anticipates its word');
  assert.ok(Math.abs(plan.landSec - 2.22) < 0.05, 'hero lands just after the word is spoken');
  assert.ok(plan.revealSec <= 1.05, 'reveal budgeted, not compounded');
  assert.ok(4 - plan.landSec >= 0.8, 'landed hero holds readable');
  assert.ok(plan.eyebrowStartSec < plan.headlineStartSec, 'eyebrow first');
  assert.ok(plan.typeDurationSec + plan.staggerSec * 6 <= plan.revealSec + 0.02,
    'type duration + stagger span fit the one budget');
  // Cue very late: reveal compresses/anticipates so hold survives.
  const late = heroRevealPlan({ hero: 'Trench', cueSec: 3.4, duration: 4, meaning });
  assert.ok(4 - late.landSec >= 0.8, 'late cue still leaves hold time');
  // Through the bridge: headline delay + reveal ends with hold,
  // eyebrow before headline, scrim coordinated with type on dim art.
  const lines = [
    'If you dropped Mount Everest into the deepest ocean trench',
    'At 1000 meters underwater the sunlight is completely gone',
    'The whale swims beside the boat at dawn',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  // Composed object scenes (whale+boat) carry no headline by
  // owner rule — typography only when needed. Reveal timing is
  // judged where type actually exists.
  assert.ok(b.some(s => s.elements.some(e => e.label === 'Director headline')),
    'type scenes present');
  for (const s of b) {
    const head = s.elements.find(e => e.label === 'Director headline');
    if (!head) continue;
    const eye = s.elements.find(e => e.label === 'Director eyebrow')!;
    const tm = head.typeMotion!;
    const items = tm.split === 'character'
      ? (head.text ?? '').length : (head.text ?? '').split(/\s+/).length;
    const revealEnd = head.delay + tm.duration + tm.stagger * Math.max(0, items - 1);
    assert.ok(revealEnd <= s.duration - 0.75,
      `hero fully landed with hold (ends ${revealEnd.toFixed(2)} of ${s.duration})`);
    assert.ok(eye.delay < head.delay, 'eyebrow enters before hero');
    assert.ok((head.animDuration ?? 9) <= 0.4, 'element fade does not compound the type reveal');
    const scrim = s.elements.find(e => e.label === 'Director text scrim');
    if (scrim) assert.ok(Math.abs(scrim.delay - eye.delay) <= 0.1,
      'scrim arrives with the type, never alone');
  }
  // Dim underwater scene: scrim protects type over pale art.
  assert.ok(b[1].elements.some(e => e.label === 'Director text scrim'),
    'dim scene gets feathered scrim behind type');
});

test('short scene: hero reveal compresses so type lands, holds, then exits — never ghosting', () => {
  // 1.2s grief scene, cue late: old fixed reveal + 0.35s fade
  // meant the hero arrived as its exit began.
  const grief = extractMeaning('Grief filled the silent room after she died');
  const exit = exitTimingFor('Grief filled the silent room after she died', grief, 1.2);
  const plan = heroRevealPlan({ hero: 'Grief', cueSec: 0.8, duration: 1.2,
    meaning: grief, exitSec: exit.typeSec });
  assert.ok(plan.landSec + exit.typeSec <= 1.2 - 0.15,
    `landed hero holds before exit (land ${plan.landSec}, exit ${exit.typeSec})`);
  assert.ok(plan.headlineFadeSec <= plan.revealSec,
    'element fade done by land, not a second reveal');
  assert.ok(plan.eyebrowStartSec < plan.headlineStartSec, 'eyebrow still first');
  assert.ok(plan.eyebrowStartSec + plan.eyebrowDurationSec + exit.typeSec <= 1.2 + 0.02,
    'eyebrow also settles before its exit');
  // Through the bridge at 0.9s: headline fade fitted, not fixed.
  const { scenes: b } = enhanceGeneratedScenes(
    [{ ...mk('Grief filled the silent room after she died', 0), duration: 0.9 }], '16:9');
  const head = b[0].elements.find(e => e.label === 'Director headline')!;
  const tm = head.typeMotion!;
  const items = tm.split === 'character'
    ? (head.text ?? '').length : (head.text ?? '').split(/\s+/).length;
  const revealEnd = head.delay + tm.duration + tm.stagger * Math.max(0, items - 1);
  assert.ok(head.delay + (head.animDuration ?? 9) <= revealEnd + 0.02,
    'element fade done by land, never compounding the reveal');
  assert.ok(revealEnd + (head.exitDuration ?? 0) <= 0.9 - 0.1,
    `landed hero holds before exit in 0.9s scene (land ${revealEnd.toFixed(2)})`);
  assert.ok(head.delay + (head.animDuration ?? 0) + (head.exitDuration ?? 0) <= 0.9 + 0.02,
    'headline arrives, holds, leaves inside the scene');
});

import { fitEyebrowFont } from './motionDirector';
test('eyebrow reads: bigger floor, edge-backdrop contrast, soft wide scrim', () => {
  assert.ok(fitEyebrowFont('THE QUESTION', 42, '16:9') >= 28,
    'short eyebrow set large, not a whisper');
  assert.ok(fitEyebrowFont('A VERY LONG EYEBROW THAT MUST STILL FIT', 36, '16:9') >= 17,
    'long eyebrow shrinks but never below readable floor');
  const lines = [
    'If you dropped Mount Everest into the deepest ocean trench',
    'The whale swims beside the boat at dawn',
    'At 1000 meters underwater the sunlight is completely gone',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  for (const s of b) {
    const eye = s.elements.find(e => e.label === 'Director eyebrow');
    const head = s.elements.find(e => e.label === 'Director headline');
    if (!eye || !head) continue; // composed objects, no type (owner rule)
    const scrim = s.elements.find(e => e.label === 'Director text scrim');
    assert.ok(eye.fontSize >= 17, 'eyebrow font above floor in scene');
    if (scrim) {
      // Feather spread wider than the actual words it protects
      // (bed is sized to the hero word, not the whole text zone),
      // and gentler opacity: soft shadow, not a dark blob.
      const heroWordW = (head.fontSize ?? 96) * 0.62 *
        Math.max(...(head.text ?? '').split(/\s+/).map(w => w.length)) / 1040 * 100;
      // Bed hugs the words (visible4: wide bed read as a soft
      // oval blob) — feather margin past the hero word, not +16.
      assert.ok(scrim.width > heroWordW + 6, 'scrim feather spread past hero word');
      assert.ok((scrim.opacity ?? 1) <= 0.8, 'scrim opacity softened');
      assert.ok(scrim.x < eye.x && scrim.y < eye.y, 'eyebrow inside scrim plateau');
      const scrimSvg = decodeURIComponent(scrim.imageUrl ?? '');
      assert.ok(scrimSvg.includes('radialGradient') && !scrimSvg.includes('<rect'),
        'scrim is a radial feather, never a rectangle silhouette behind type');
    }
  }
});

test('direction is the verb, amplitude is the emotion', () => {
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: 'Hero',
    cueSec: 1.2, hasRelation: false, total: 5,
  });
  const endX = (p: ReturnType<typeof plan>) => p.subject.motionTracks.x!.at(-1)!.value;
  const endY = (p: ReturnType<typeof plan>) => p.subject.motionTracks.y!.at(-1)!.value;
  const journey = plan('The train crossed the wide river toward the city');
  const returning = plan('At last she returned back home to the village');
  const sinking = plan('The heavy stone sank deeper below the dark water');
  const rising = plan('The bright balloon rose and climbed into the sky');
  assert.ok(endX(journey) > 1.8, `journey travels sideways, got ${endX(journey)}`);
  assert.ok(endX(returning) < 0, `return travels back, got ${endX(returning)}`);
  assert.ok(endY(sinking) > 2, `descent keeps sinking, got ${endY(sinking)}`);
  assert.ok(endY(rising) < -2, `rising keeps lifting, got ${endY(rising)}`);
  const grief = plan('She sat alone with her grief and tears in silence');
  const joy = plan('Everyone laughed and danced with joy at the festival');
  // Grief does not travel. Joy without a travel verb gets ONE
  // carrying move — the slow living loop alone (owner
  // 2026-12-24 21:40: "the most hated thing is the motion
  // parts"; drift+bob tracks stacked under the loop wobbled).
  assert.equal(endX(grief), 0, 'grief does not travel');
  assert.equal(endX(joy), 0, 'joy does not journey on tracks');
  assert.notEqual(joy.subject.loopAnimation, 'none', 'joy lives on its loop');
  assert.equal(grief.subject.loopAnimation, 'none', 'grief loop still');
  const peak = (p: ReturnType<typeof plan>) =>
    Math.max(1, ...(p.subject.motionTracks.scale ?? []).map(k => k.value));
  assert.equal(peak(grief), 1, 'grief world does not swell');
  assert.equal(peak(joy), 1, 'joy world does not swell; the pop is at the object (owner evening verdict)');
  assert.ok(journey.engines.some(e => e.engine.includes('direction')),
    'direction engine called only when the verb earns it');
});

test('waveform verify: cue lands on real voice, flat waveform falls back', async () => {
  const { voiceWordTime, voiceEnergyIn, voiceBeatsIn } = await import('./motionDirector');
  // 12s voice, 120 peaks (0.1s each); scene 4-8s, onset at 6.0s.
  const waveform = Array.from({ length: 120 }, (_, i) =>
    i === 60 ? 0.95 : i > 60 && i < 70 ? 0.6 : 0.12);
  const voice = { waveform, durationSec: 12, beatTimes: [6.0, 6.5] };
  const t = voiceWordTime(voice, 4, 4, 1.4, 'Everest');
  assert.ok(t !== null && Math.abs(t - 2.0) < 0.15, `cue on onset 2.0s, got ${t}`);
  assert.ok((voiceEnergyIn(voice, 4, 4) ?? 0) > 0.3, 'energy from peaks');
  assert.ok(voiceBeatsIn(voice, 4, 4).includes(2), 'real beats in scene');
  // Exact Whisper word time beats the waveform.
  const exact = voiceWordTime({ ...voice, cues: [{ startSec: 4, endSec: 8,
    text: 'Mount Everest sinks', wordTimes: [
      { startSec: 4.2, endSec: 4.6, text: 'Mount' },
      { startSec: 5.35, endSec: 5.9, text: 'Everest' }] }] },
    4, 4, 1.4, 'Everest');
  assert.equal(exact, 1.35);
  // Flat/silent waveform cannot verify: estimate stands.
  const flat = { waveform: Array(120).fill(0.02), durationSec: 12 };
  assert.equal(voiceWordTime(flat, 4, 4, 1.4, 'Everest'), null);
  assert.equal(voiceEnergyIn(flat, 4, 4), null);
  assert.deepEqual(voiceBeatsIn(flat, 4, 4), []);
  // Bridge: voice energy reaches motion, captions untouched.
  const scenes = [mk('The heavy stone sank deeper below the dark water', 0)];
  const { scenes: b } = enhanceGeneratedScenes(scenes, '16:9', { voice });
  assert.equal(b[0].caption, scenes[0].caption);
  assert.equal(b[0].duration, 4);
});

test('60fps rendering grid: directed times land on rendered frames', async () => {
  const { RENDER_FPS, snapFrameTime, snapTrackTimes } = await import('./motionDirector');
  assert.equal(RENDER_FPS, 60);
  for (const t of [0.15, 0.333, 1.234, 2.22, 3.97]) {
    const snapped = snapFrameTime(t);
    assert.ok(Math.abs(snapped * 60 - Math.round(snapped * 60)) < 1e-4,
      `${t} -> ${snapped} is a 60fps frame`);
    assert.ok(Math.abs(snapped - t) <= 1 / 120 + 1e-9, 'nearest frame, never far');
  }
  const tracks = snapTrackTimes({ scale: [
    { at: 0, value: 1, easing: 'smooth' }, { at: 0.311, value: 1.05, easing: 'smooth' },
    { at: 0.313, value: 1.02, easing: 'smooth' }, { at: 1, value: 1, easing: 'smooth' }] }, 4);
  const ats = tracks.scale!.map(k => k.at);
  for (let i = 1; i < ats.length; i++)
    assert.ok(ats[i] > ats[i - 1], 'keys strictly increasing, none collapse');
  for (const at of ats)
    assert.ok(Math.abs(at * 4 * 60 - Math.round(at * 4 * 60)) < 1e-4,
      `key at ${at} is on the 60fps grid`);
  // Hero timing + bridge layer delays are frame-aligned too.
  const meaning = extractMeaning('Mount Everest sinks below the sea');
  const plan = heroRevealPlan({ hero: 'Everest', cueSec: 2.03, duration: 4, meaning });
  for (const t of [plan.eyebrowStartSec, plan.headlineStartSec, plan.landSec])
    assert.ok(Math.abs(t * 60 - Math.round(t * 60)) < 1e-4, `${t} frame-aligned`);
  const { scenes: b } = enhanceGeneratedScenes(
    [mk('The heavy stone sank deeper below the dark water', 0)], '16:9');
  for (const e of b[0].elements) {
    const d = e.delay ?? 0;
    if (d > 0 && e.label?.startsWith('Director'))
      assert.ok(Math.abs(d * 60 - Math.round(d * 60)) < 0.02,
        `${e.label} delay ${d} near a 60fps frame`);
  }
});

test('owner verdict: background never moves, journey/return lines get no camera pan', () => {
  const lines = [
    'The river carries the boat toward the distant sea',
    'Mountains rise slowly beyond the quiet green valley',
    'A small village wakes under the soft morning light',
    'Then the traveller came back home at last',
    'The road continues past the fields of golden wheat',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  for (const s of b) {
    assert.ok(!s.cameraMotion?.enabled, 'journey/return carried by object layers, not frame pan');
    assert.deepEqual(s.cameraMotion?.from, s.cameraMotion?.to);
  }
});

test('earned camera move is single-axis, never a diagonal pull', () => {
  // Owner 2026-12-24: frame pulled diagonally while zooming,
  // like someone dragging it. One earned move = one axis.
  const lines = [
    "There's a beautiful word that corporations have",
    'What if the ocean hid a mountain beneath it?',
    'At 1000 meters the sunlight is completely gone',
    'The train journey crossed the whole country slowly',
    'And that is why the deep keeps its secrets',
  ];
  const { scenes: b } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  for (const s of b) {
    const f = s.cameraMotion!.from, t = s.cameraMotion!.to;
    const axes = [Math.abs(t.x - f.x) > 0.01, Math.abs(t.y - f.y) > 0.01,
      Math.abs(t.zoom - f.zoom) > 0.001].filter(Boolean).length;
    assert.ok(axes <= 1, `single-axis camera, got ${JSON.stringify(s.cameraMotion)}`);
  }
});

test('combined motion: compounding camera+subject damped, counter-move untouched', () => {
  const cam = (fromX: number, toX: number, fromZ = 1.03, toZ = 1.05) => ({
    enabled: true as const, easing: 'smooth' as const, start: 0 as const, end: 100 as const,
    from: { x: fromX, y: 50, zoom: fromZ }, to: { x: toX, y: 50, zoom: toZ },
  });
  const leftward = { x: [{ at: 0, value: 0, easing: 'smooth' as const },
    { at: 1, value: -4, easing: 'smooth' as const }] };
  // Camera pans right (world thrown left) + subject travels left
  // = compounding screen speed -> damped, endpoints direction kept.
  const compounded = balanceCombinedMotion(leftward, cam(48, 52));
  assert.ok(compounded.damped, 'compounding damped');
  const endX = compounded.tracks.x![1].value;
  assert.ok(endX < 0 && endX > -4, `travel reduced not reversed: ${endX}`);
  // Same subject, camera pans left: counter-move, subject holds
  // in frame like a tracking shot -> untouched.
  const counter = balanceCombinedMotion(leftward, cam(52, 48));
  assert.equal(counter.damped, false, 'counter-move left alone');
  assert.equal(counter.tracks.x![1].value, -4);
  // Push-in zoom + scale overshoot would double growth.
  const pop = { scale: [{ at: 0, value: 1, easing: 'smooth' as const },
    { at: 0.4, value: 1.12, easing: 'ease-out' as const },
    { at: 1, value: 1, easing: 'smooth' as const }] };
  const zoomed = balanceCombinedMotion(pop, cam(50, 50, 1.01, 1.09));
  assert.ok(zoomed.damped, 'zoom+overshoot damped');
  assert.ok(zoomed.tracks.scale![1].value < 1.12, 'overshoot reduced');
  // Vertical verb reversal: descent tilt down 47->53 throws the
  // subject up ~6 on screen against its own +2.6 sink — net it
  // rose while the narration sank. Tilt damped so net screen
  // motion (travel - tilt) keeps the verb's direction.
  const camY = (fromY: number, toY: number) => ({
    enabled: true as const, easing: 'smooth' as const, start: 0 as const, end: 100 as const,
    from: { x: 50, y: fromY, zoom: 1.03 }, to: { x: 50, y: toY, zoom: 1.03 },
  });
  const sink = { y: [{ at: 0, value: 0, easing: 'smooth' as const },
    { at: 1, value: 2.6, easing: 'smooth' as const }] };
  const descent = balanceCombinedMotion(sink, camY(47, 53));
  assert.ok(descent.damped, 'descent tilt damped');
  const tilt = descent.camera.to.y - descent.camera.from.y;
  assert.ok(tilt > 0 && tilt < 2.6, `tilt follows but never reverses the sink: ${tilt}`);
  assert.ok(2.6 - tilt > 0.8, 'subject net screen motion still sinks calmly');
  assert.ok(descent.camera.to.y > 50, 'descent framing still sits lower');
  assert.equal(descent.tracks.y![1].value, 2.6, 'sink track itself untouched');
  // Rise mirror: tilt-reveal up against a lift.
  const lift = { y: [{ at: 0, value: 0, easing: 'smooth' as const },
    { at: 1, value: -2.4, easing: 'smooth' as const }] };
  const rise = balanceCombinedMotion(lift, camY(53, 48));
  const riseTilt = rise.camera.to.y - rise.camera.from.y;
  assert.ok(riseTilt < 0 && riseTilt > -2.4, `rise tilt damped: ${riseTilt}`);
  assert.ok(-2.4 - riseTilt < -0.8, 'subject net screen motion still rises');
  // Compounding vertical: sink against a tilt up adds screen
  // speeds — travel damped, direction kept.
  const compoundedY = balanceCombinedMotion(sink, camY(53, 47));
  assert.ok(compoundedY.damped, 'compounding tilt+sink damped');
  const endY = compoundedY.tracks.y![1].value;
  assert.ok(endY > 0 && endY < 2.6, `sink reduced not reversed: ${endY}`);
  // A gentle tilt already under the budget is left alone.
  const gentle = balanceCombinedMotion(sink, camY(49.5, 50.5));
  assert.equal(gentle.damped, false, 'gentle tilt untouched');
});

test('60fps smoothness audit samples the rendering grid, spikes named', () => {
  const calm = auditMotionSmoothness(
    { x: [{ at: 0, value: 0, easing: 'smooth' }, { at: 1, value: 3, easing: 'smooth' }] }, 4);
  assert.equal(calm.frames, 240, '4s at 60fps = 240 rendered frames');
  assert.equal(calm.spikes, 0, 'gentle drift has no velocity spikes');
  assert.ok(calm.maxStepPct < 0.1, `calm step ${calm.maxStepPct}%/frame`);
  const lurch = auditMotionSmoothness(
    { x: [{ at: 0, value: 0, easing: 'hold' }, { at: 0.5, value: 0, easing: 'hold' },
      { at: 0.51, value: 6, easing: 'linear' }, { at: 1, value: 6, easing: 'smooth' }] }, 4);
  assert.ok(lurch.spikes > 0, 'sudden jump counted as spike');
  assert.ok(lurch.maxStepPct > 1, `lurch step ${lurch.maxStepPct}%/frame`);
  // Every directed scene carries the audit in its engine cast.
  const plan = planSceneMotion({
    caption: 'The river carries the boat toward the sea',
    meaning: extractMeaning('The river carries the boat toward the sea'),
    subjectKind: 'sea', duration: 4, index: 0, seed: 7, accent: '#fff',
    hero: 'River', cueSec: 1, hasRelation: true,
  });
  assert.ok(plan.engines.some(e => e.engine.includes('60fps audit')),
    'directed scene audited on the rendering grid');
});

test('spike repair: lurch re-timed calm, endpoints kept, calm untouched', () => {
  const lurch = { x: [{ at: 0, value: 0, easing: 'hold' as const },
    { at: 0.5, value: 0, easing: 'hold' as const },
    { at: 0.51, value: 6, easing: 'linear' as const },
    { at: 1, value: 6, easing: 'smooth' as const }] };
  const fixed = repairMotionSpikes(lurch, 4);
  assert.ok(fixed.repaired, 'lurch repaired');
  assert.ok(fixed.after.maxStepPct < fixed.before.maxStepPct / 3,
    `step ${fixed.before.maxStepPct} -> ${fixed.after.maxStepPct}`);
  assert.equal(fixed.tracks.x![0].value, 0, 'start value kept');
  assert.equal(fixed.tracks.x![fixed.tracks.x!.length - 1].value, 6, 'end value kept');
  assert.equal(fixed.tracks.x![0].at, 0, 'start time kept');
  assert.equal(fixed.tracks.x![fixed.tracks.x!.length - 1].at, 1, 'end time kept');
  const calm = { x: [{ at: 0, value: 0, easing: 'smooth' as const },
    { at: 1, value: 3, easing: 'smooth' as const }] };
  const untouched = repairMotionSpikes(calm, 4);
  assert.equal(untouched.repaired, false, 'calm track untouched');
  assert.equal(untouched.tracks, calm);
});

test('StoryMotion: whole-story arc restrains camera, tension scales travel', () => {
  const caps = [
    'A quiet village wakes beside the river',
    'The children walk to school in the morning',
    'Then the water began to sink below the bridge',
    'Deeper and deeper the trench fell into darkness below',
    'No sunlight reaches the bottom of the abyss',
    'A small light glows in the deep',
    'And slowly the diver rises back to the surface',
    'Morning returns over the calm sea',
  ];
  const ctx = storyMotionContexts(caps);
  assert.equal(ctx.length, caps.length);
  const whole = ctx.filter(c => c.cameraWholeFrame).length;
  assert.equal(whole, 0, 'background never moves: zero whole-frame scenes');
  assert.ok(ctx[4].depthEnd > ctx[0].depthEnd, 'depth accumulates across story');
  // Locked scene through the real bridge: camera pose static
  // (from == to), captions/durations untouched, framing still
  // differs from its neighbour.
  const { scenes: b } = enhanceGeneratedScenes(caps.map(mk), '16:9');
  const locked = b.filter((sc, i) => !ctx[i].cameraWholeFrame);
  assert.equal(locked.length, caps.length, 'every scene locked, layer motion carries');
  for (const sc of locked) {
    assert.deepEqual(sc.cameraMotion?.from, sc.cameraMotion?.to,
      'locked camera does not drift');
  }
  b.forEach((sc, i) => {
    assert.equal(sc.caption, caps[i]);
    assert.equal(sc.duration, 4);
  });
  // Tension scales subject travel: same line, calm vs climax.
  const base = { caption: 'The river carries the boat toward the sea',
    meaning: extractMeaning('The river carries the boat toward the sea'),
    subjectKind: 'sea' as const, duration: 4, index: 2, seed: 7,
    accent: '#fff', hero: 'River', cueSec: 1, hasRelation: false };
  const calm = planSceneMotion({ ...base, story: { ...ctx[0], tension: 0.1, tempo: 0.8 } });
  const climax = planSceneMotion({ ...base, story: { ...ctx[0], tension: 0.95, tempo: 1.2 } });
  const travel = (pl: typeof calm) => Math.abs(
    (pl.subject.motionTracks.x?.at(-1)?.value ?? 0));
  assert.ok(travel(climax) > travel(calm),
    `climax travels further: ${travel(climax)} > ${travel(calm)}`);
  assert.ok(climax.engines.some(e => e.engine === 'StoryMotion'),
    'StoryMotion actually cast, not listed');
});

test('move-hold-move: long still line rests after the cue, travelling line never holds', () => {
  const still = 'The old lighthouse stands above the quiet harbour';
  const plan = planSceneMotion({
    caption: still, meaning: extractMeaning(still), subjectKind: 'sea',
    duration: 5, index: 1, seed: 7, accent: '#FFB35C', hero: 'Lighthouse',
    cueSec: 1.2, hasRelation: false, total: 4,
  });
  const xs = plan.subject.motionTracks.x ?? [];
  const hold = xs.filter((k, i) => i > 0 && Math.abs(k.value - xs[i - 1].value) < 1e-9
    && k.at - xs[i - 1].at >= 0.25);
  assert.ok(hold.length, 'subject holds still for a real stretch after the cue');
  assert.ok(plan.engines.some(e => e.engine === 'MotionComposer hold'), 'hold cast, not silent');
  // A journey line keeps travelling: no long flat stretch.
  const journey = 'They crossed the desert and travelled toward the distant city';
  const jp = planSceneMotion({
    caption: journey, meaning: extractMeaning(journey), subjectKind: 'city',
    duration: 5, index: 1, seed: 7, accent: '#FFB35C', hero: 'Desert',
    cueSec: 1.2, hasRelation: false, total: 4,
  });
  const jx = jp.subject.motionTracks.x ?? [];
  assert.ok(!jx.some((k, i) => i > 0 && Math.abs(k.value - jx[i - 1].value) < 1e-9
    && k.at - jx[i - 1].at >= 0.25), 'journey never holds');
  // Short scenes have no time to rest.
  const short = planSceneMotion({
    caption: still, meaning: extractMeaning(still), subjectKind: 'sea',
    duration: 2, index: 1, seed: 7, accent: '#FFB35C', hero: 'Lighthouse',
    cueSec: 0.6, hasRelation: false, total: 4,
  });
  assert.ok(!short.engines.some(e => e.engine === 'MotionComposer hold'),
    'short scene does not hold');
});

test('exit choreography: emotion-paced, staggered, capped, on the 60fps grid', () => {
  const grief = exitTimingFor('Grief filled the silent room after she died', extractMeaning('Grief filled the silent room after she died'), 4);
  const urgent = exitTimingFor('The village celebrated with dancing and festival lights', extractMeaning('The village celebrated with dancing and festival lights'), 4);
  assert.ok(grief.subjectSec > urgent.subjectSec, 'grief lingers longer than urgency');
  // Stagger: type leaves first (longest window), subject last.
  assert.ok(grief.typeSec > grief.relationSec && grief.relationSec > grief.subjectSec,
    'exit starts stagger type -> relation -> subject');
  // Short scene: exit never eats the scene.
  const short = exitTimingFor('Grief filled the silent room after she died', extractMeaning('Grief filled the silent room after she died'), 1.2);
  assert.ok(short.typeSec <= 1.2 * 0.22 + 1 / 60, 'short-scene exit capped');
  for (const sec of [grief.subjectSec, grief.relationSec, grief.typeSec])
    assert.ok(Math.abs(sec * 60 - Math.round(sec * 60)) < 1e-3, 'exit on 60fps grid');
  // Bridge wiring: directed type/subject carry paced exits,
  // captions/durations untouched.
  const lines = ['Mount Everest would sink into the deepest ocean trench',
    'The village celebrated under festival lights and music'];
  const { scenes } = enhanceGeneratedScenes(lines.map(mk), '16:9', {});
  for (const [i, sc] of scenes.entries()) {
    assert.equal(sc.caption, lines[i]); assert.equal(sc.duration, 4);
    const head = sc.elements.find(e => e.label === 'Director headline');
    // Composed object scene may carry no headline (owner rule);
    // where type exists it exits paced, never pops at the cut.
    if (head) {
      assert.equal(head.exitAnimation, 'fade-out', 'headline exits, never pops at the cut');
      assert.ok((head.exitDuration ?? 0) > 0.24, 'headline exit paced');
    }
    const subj = sc.elements.find(e => e.label.startsWith('Director subject') || e.id.endsWith('-director-subject'));
    if (subj && head) assert.ok((subj.exitDuration ?? 0) > 0.24
      && (subj.exitDuration ?? 9) < (head.exitDuration ?? 0),
      'subject exit window paced shorter than type');
    // Every directed layer carries an exit decision — none pops:
    // comparison/concept/grade/scrim/body included.
    for (const e of sc.elements.filter(e => e.label.startsWith('Director')))
      assert.ok(e.exitAnimation !== undefined, `${e.label} has an exit decision`);
  }
});

test('renderer honours exitDuration: grief exit starts earlier, both gone at cut', () => {
  const el = (exitDuration: number) => ({ animation: 'fade' as const, easing: 'ease-out' as const,
    animDuration: 0.5, delay: 0, opacity: 1, exitAnimation: 'fade-out' as const, exitDuration });
  const grief = el(0.8), urgent = el(0.3);
  // 0.5s before the cut grief is already leaving, urgency still full.
  assert.ok(computeElementAnimationState(grief, 3.5, 4).opacity < 0.95);
  assert.equal(computeElementAnimationState(urgent, 3.5, 4).opacity, 1);
  // Both fully gone at the cut; undirected default still 0.45s.
  assert.ok(computeElementAnimationState(grief, 4, 4).opacity < 0.05);
  assert.ok(computeElementAnimationState(urgent, 4, 4).opacity < 0.05);
  const plain = { animation: 'fade' as const, animDuration: 0.5, delay: 0, opacity: 1,
    exitAnimation: 'fade-out' as const };
  assert.equal(computeElementAnimationState(plain, 3.5, 4).opacity, 1);
  assert.ok(computeElementAnimationState(plain, 3.8, 4).opacity < 1);
});

test('hold follows the voice pause: long pause rests long, no pause rests short', async () => {
  const { voicePauseAfter } = await import('./motionDirector');
  // 6s scene, peaks every 0.1s: loud, quiet 1.5-3.5s, loud.
  const waveform = Array.from({ length: 60 }, (_, i) =>
    i >= 15 && i < 35 ? 0.03 : 0.8);
  const voice = { waveform, durationSec: 6 };
  const pause = voicePauseAfter(voice, 0, 6, 1.2);
  assert.ok(pause && pause.startSec <= 1.6 && pause.endSec >= 3.4,
    `quiet stretch found: ${JSON.stringify(pause)}`);
  const loud = { waveform: Array.from({ length: 60 }, () => 0.8), durationSec: 6 };
  assert.equal(voicePauseAfter(loud, 0, 6, 1.2), null, 'no pause verified as null');
  const still = 'The old lighthouse stands above the quiet harbour';
  const base = { caption: still, meaning: extractMeaning(still),
    subjectKind: 'sea' as const, duration: 6, index: 1, seed: 7,
    accent: '#FFB35C', hero: 'Lighthouse', cueSec: 1.2,
    hasRelation: false, total: 4 };
  const holdSpan = (p: ReturnType<typeof planSceneMotion>) => {
    // The hold segment itself: from the cue key (cueSec 1.2/6s
    // = 0.2) to the next key. A still line's whole x track is
    // flat now (no forced drift), so longest-flat measures the
    // exit gather, not the hold.
    const xs = p.subject.motionTracks.x ?? [];
    const cueIdx = xs.findIndex(k => Math.abs(k.at - 0.2) < 0.02);
    return cueIdx >= 0 && xs[cueIdx + 1] ? xs[cueIdx + 1].at - xs[cueIdx].at : 0;
  };
  const long = planSceneMotion({ ...base, voicePause: pause });
  const short = planSceneMotion({ ...base, voicePause: null });
  assert.ok(holdSpan(long) > holdSpan(short) + 0.1,
    `pause hold ${holdSpan(long).toFixed(2)} > no-pause hold ${holdSpan(short).toFixed(2)}`);
  assert.ok(long.engines.some(e => e.reason.includes('voice pause')),
    'hold reason names the voice pause, not silent');
});

test('exit is transition-aware: dissolve carries subject, cut needs paced exit', () => {
  const line = 'Grief filled the silent room after she died';
  const cut = exitTimingFor(line, extractMeaning(line), 4, 'cut');
  const dissolve = exitTimingFor(line, extractMeaning(line), 4, 'dissolve');
  const push = exitTimingFor(line, extractMeaning(line), 4, 'slide-up');
  assert.notEqual(cut.subjectAnimation, 'none', 'hard cut: layer itself must leave');
  assert.equal(dissolve.subjectAnimation, 'none', 'dissolve carries the subject out');
  assert.equal(push.subjectAnimation, 'none', 'push carries the subject out');
  assert.equal(dissolve.relationAnimation, 'none');
  // Type still leaves before the cut in every case (no ghost text).
  assert.ok(dissolve.typeSec > dissolve.subjectSec);
  // Renderer truth: carried subject is still fully present at the
  // cut for the dissolve to fade; cut-exit subject is gone.
  const carried = { animation: 'fade' as const, easing: 'ease-out' as const,
    animDuration: 0.5, delay: 0, opacity: 1,
    exitAnimation: dissolve.subjectAnimation, exitDuration: dissolve.subjectSec };
  assert.equal(computeElementAnimationState(carried, 4, 4).opacity, 1,
    'subject present at cut, transition fades it (no double fade)');
  const leaving = { ...carried, exitAnimation: cut.subjectAnimation,
    exitDuration: cut.subjectSec };
  assert.ok(computeElementAnimationState(leaving, 4, 4).opacity < 0.05);
  // Bridge: scene before a transition holds its subject; the
  // final scene (no outgoing transition) exits on its own.
  const lines = ['Mount Everest would sink into the deepest ocean trench',
    'The village celebrated under festival lights and music',
    'Grief filled the silent room after she died'];
  const { scenes } = enhanceGeneratedScenes(lines.map(mk), '16:9', {});
  const subjOf = (i: number) => scenes[i].elements.find(e =>
    e.id.endsWith('-director-subject') || e.label === 'Director concept'
    || e.label.startsWith('Director subject visual'));
  if (scenes[1].transition !== 'cut' && subjOf(0))
    assert.equal(subjOf(0)?.exitAnimation, 'none',
      'subject before a transition is carried, not pre-faded');
  const last = subjOf(2);
  if (last) assert.notEqual(last.exitAnimation, 'none',
    'final scene subject exits itself');
  // Comparison + body layers get exits too.
  const cmpScene = { ...mk('A blue whale is heavier than a city bus', 0),
    elements: [{ id: 'b1', type: 'body', label: 'Note', text: 'heavier',
      x: 10, y: 70, width: 40, height: 8, opacity: 1, delay: 0,
      animation: 'fade', zIndex: 5, hidden: false }] } as unknown as Scene;
  const { scenes: cmpScenes } = enhanceGeneratedScenes([cmpScene], '16:9', {});
  for (const e of cmpScenes[0].elements.filter(e =>
    e.label.startsWith('Director comparison') || e.id === 'b1'))
    assert.ok(e.exitAnimation !== undefined, `${e.label} exit decided`);
});

test('entrance budget: short scene settles and holds, never ghosts into exit', async () => {
  const { entranceTimingFor, fitEntranceDuration } = await import('./motionDirector');
  const line = 'Grief filled the silent room after she died';
  const meaning = extractMeaning(line);
  // Long scene: full emotion-paced window untouched.
  const longExit = exitTimingFor(line, meaning, 4);
  const long = entranceTimingFor(meaning, 4, longExit);
  assert.ok(Math.abs(long.subjectSec - 0.85 * 1.25) <= 1 / 60,
    `long grief entrance keeps its pace: ${long.subjectSec}`);
  // Short scene: delay + entrance + hold + exit fits duration.
  const shortExit = exitTimingFor(line, meaning, 1.2);
  const short = entranceTimingFor(meaning, 1.2, shortExit);
  assert.ok(short.subjectSec < long.subjectSec, 'short scene entrance budgeted down');
  assert.ok(0.15 + short.subjectSec + shortExit.subjectSec <= 1.2 - 0.18 + 1 / 60,
    `settles with hold before exit: in ${short.subjectSec} out ${shortExit.subjectSec}`);
  assert.ok(Math.abs(short.subjectSec * 60 - Math.round(short.subjectSec * 60)) < 1e-3,
    'entrance on 60fps grid');
  // Late cue word: entrance fitted to what remains, floor kept.
  const late = fitEntranceDuration(0.85, 2.6, 4, 0.5);
  assert.ok(2.6 + late + 0.5 <= 4 - 0.18 + 1 / 60, `late cue fits: ${late}`);
  assert.ok(fitEntranceDuration(0.85, 3.9, 4, 0.5) >= 0.18, 'floor kept');
  // Bridge: 1.2s directed scene subject fully present mid-scene
  // (renderer truth), captions/duration untouched.
  const scene = { ...mk(line, 0), duration: 1.2 } as unknown as Scene;
  const { scenes } = enhanceGeneratedScenes([scene], '16:9', {});
  assert.equal(scenes[0].caption, line); assert.equal(scenes[0].duration, 1.2);
  const subj = scenes[0].elements.find(e => e.id.endsWith('-director-subject')
    || e.label.startsWith('Director subject visual'));
  if (subj) {
    assert.ok((subj.delay ?? 0) + (subj.animDuration ?? 0)
      + (subj.exitDuration ?? 0) <= 1.2 - 0.18 + 1 / 30,
      `bridge subject budgeted: delay ${subj.delay} in ${subj.animDuration} out ${subj.exitDuration}`);
    const mid = computeElementAnimationState(subj, 0.75, 1.2);
    assert.ok(mid.opacity > 0.9, `fully present mid-scene, not ghosting: ${mid.opacity}`);
  }
  for (const e of scenes[0].elements.filter(e => e.label.startsWith('Director')))
    assert.ok((e.delay ?? 0) + (e.animDuration ?? 0) <= 1.2 + 1 / 30,
      `${e.label} entrance ends inside the scene`);
});

test('exit reconciles with final transition: self-check vary cannot resurrect double fade', () => {
  const el = (label: string, exitAnimation: string) => ({
    id: label, type: 'image', label, x: 0, y: 0, width: 50, height: 50,
    opacity: 1, delay: 0, animation: 'fade', zIndex: 10, hidden: false,
    exitAnimation, exitDuration: 0.6 });
  const scene = { ...mk('The stone keeps sinking below the dark water', 0),
    elements: [el('Director subject visual: sea', 'slide-down-out'),
      el('Director headline', 'fade-out'),
      el('Director background v11', 'none'),
      el('Director particles', 'fade-out')] } as unknown as Scene;
  // Planned for a cut, then self-check varied it to dissolve:
  // carried layers hold, type still leaves first.
  const carried = reconcileExitWithTransition(scene, 'dissolve');
  const by = (s: Scene, l: string) => s.elements.find(e => e.label === l);
  assert.equal(by(carried, 'Director subject visual: sea')?.exitAnimation, 'none');
  assert.equal(by(carried, 'Director particles')?.exitAnimation, 'none');
  assert.equal(by(carried, 'Director headline')?.exitAnimation, 'fade-out',
    'type leaves first even when frame carries');
  // And back: dissolve planned, final is a hard cut — paced
  // exit restored from the caption verb (descent sinks out).
  const cut = reconcileExitWithTransition(carried, 'cut');
  assert.equal(by(cut, 'Director subject visual: sea')?.exitAnimation, 'slide-down-out');
  assert.equal(by(cut, 'Director background v11')?.exitAnimation, 'none',
    'background holds to the cut either way');
  // Bridge invariant: every scene before a non-cut transition
  // holds its directed subject; captions/durations untouched.
  const lines = ['Mount Everest would sink into the deepest ocean trench',
    'The village celebrated under festival lights and music',
    'Grief filled the silent room after she died',
    'The train crossed the long bridge at dawn'];
  const { scenes } = enhanceGeneratedScenes(lines.map(mk), '16:9', {});
  scenes.forEach((sc, i) => {
    assert.equal(sc.caption, lines[i]); assert.equal(sc.duration, 4);
    if (i + 1 < scenes.length && scenes[i + 1].transition !== 'cut')
      for (const e of sc.elements.filter(e => e.label.startsWith('Director')
        && !/eyebrow|headline|scrim/i.test(e.label)))
        assert.equal(e.exitAnimation, 'none',
          `${e.label} carried by ${scenes[i + 1].transition}, not pre-faded`);
  });
});

test('earned loop only: no forced bob/pulse/sway by kind alone (owner 2026-12-24)', () => {
  const plan = (caption: string, subjectKind: never) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind,
    duration: 4, index: 1, seed: 5, accent: '#FFB35C', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  assert.notEqual(plan('The market opened in the morning', 'market' as never).relation.loopAnimation, 'none', 'neutral relation lives (owner: no motion at all)');
  assert.notEqual(plan('The song was written long ago', 'music' as never).relation.loopAnimation, 'pulse', 'music does not pulse without a beat; living loop instead');
  // The earned loop is the subject's own; the companion lives
  // on a different channel (owner: same animation everywhere).
  assert.equal(plan('The drum beat shook the hall', 'music' as never).subject.loopAnimation, 'pulse');
  assert.notEqual(plan('The drum beat shook the hall', 'music' as never).relation.loopAnimation, 'pulse');
  assert.equal(plan('The forest stood silent and still', 'forest' as never).relation.loopAnimation, 'none');
  assert.equal(plan('Wind moved through the forest', 'forest' as never).subject.loopAnimation, 'sway');
  assert.notEqual(plan('Wind moved through the forest', 'forest' as never).relation.loopAnimation, 'sway');
  assert.equal(plan('Her heart was full of hope', 'heart' as never).subject.loopAnimation, 'heartbeat');
  assert.notEqual(plan('Her heart was full of hope', 'heart' as never).relation.loopAnimation, 'heartbeat');
  assert.equal(plan('The whale swims beside the boat', 'sea' as never).subject.loopAnimation, 'float');
  assert.notEqual(plan('The whale swims beside the boat', 'sea' as never).relation.loopAnimation, 'float');
  // Neutral follow-through is a tilt settle, NO zoom pulse
  // (owner evening verdict: same zoom-shrink on every object).
  const neutral = followThroughTracks(0.4, extractMeaning('The report was published on Tuesday'));
  assert.ok(!neutral.scale, 'neutral object does not zoom at all');
  assert.ok(neutral.rotation?.length, 'neutral answer tilts and settles');
});

test('owner verdict evening: single object keeps living motion, not removed', () => {
  // She said unnecessary motion is bad, never no motion. The
  // earned loop went only to a relation object, so one-object
  // scenes sat still. Subject now carries it when alone.
  const alone = (caption: string, subjectKind: never) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind,
    duration: 4, index: 1, seed: 5, accent: '#FFB35C', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  assert.equal(alone('The whale swims in the deep sea', 'sea' as never).subject.loopAnimation, 'float');
  assert.equal(alone('Wind moved through the forest', 'forest' as never).subject.loopAnimation, 'sway');
  assert.equal(alone('Her heart was full of hope', 'heart' as never).subject.loopAnimation, 'heartbeat');
  // Still line stays still — living, not forced.
  assert.equal(alone('The forest stood silent and still', 'forest' as never).subject.loopAnimation, 'none');
  // Entrance/exit still varied by verb on the same object.
  const rise = alone('The balloon rises and climbs into the sky', 'sky' as never);
  assert.notEqual(rise.subject.exitAnimation, 'zoom-out');
});

test('owner verdict: auto motion never casts blur entrance or blur type', () => {
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  for (const caption of [
    'She sat alone with her grief and tears in silence',
    'Fear filled the dark empty room at night',
    'He missed her every lonely evening after she died',
  ]) assert.notEqual(plan(caption).subject.animation, 'blur-in', caption);
  const fear = castLyricMotion({ caption: 'I am afraid of the dark and the silence tonight', index: 1,
    meaning: extractMeaning('I am afraid of the dark and the silence tonight') });
  assert.notEqual(fear.settings.animation, 'blur');
});

test('owner verdict: subject entrance never stacks on carrying tracks', () => {
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  // Channel/window-aware de-stack (2026-12-24 late): the old
  // any-track-anywhere rule faded the SUBJECT in on nearly
  // every verb line — entrance variety existed only on the
  // relation object. The subject is its own transparent layer
  // now; track travel after the entrance settles is sequence,
  // not stacking, so the verb arrival survives on the subject.
  assert.equal(plan('Emergency, evacuate the building immediately').subject.animation,
    'slide-left', 'urgency subject cuts in, emphasis answers after');
  assert.equal(plan('The ship sank down below the deep water').subject.animation,
    'slide-down', 'sinking subject arrives descending, then keeps sinking');
  assert.equal(plan('The balloon rises and climbs into the sky').subject.animation,
    'slide-up', 'rising subject arrives upward, grow track is another channel');
  // Joy tracks are still now (no world swell), so the pop IS
  // the one carrying move.
  assert.equal(plan('Happy celebration dance festival joy and laughter').subject.animation, 'pop');
  // Calm hook: paper settles turning (kind cast), never zoom.
  const hook = plan('The report was published on Tuesday morning', 0);
  assert.equal(hook.subject.animation, 'rotate-in');
});

test('owner verdict: subject itself arrives with the verb, not fade everywhere', () => {
  // Probe 2026-12-24 late: 7 of 10 verb lines faded the
  // primary object in while only the relation object carried
  // the verb gesture — her "entrance/exit not good, same
  // animation" complaint in mechanical form.
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 5, index, seed: 7, accent: '#e8a33d', hero: '',
    cueSec: 2.5, hasRelation: true,
  });
  const cases: [string, string][] = [
    ['The boat sank beside the lighthouse', 'slide-down'],
    ['The train crossed the river toward the village', 'slide-right'],
    ['The sun rose over the fields', 'slide-up'],
    ['The children bounced the ball in the yard', 'bounce-in'],
    ['The wheel turned slowly all morning', 'rotate-in'],
    ['The ferry arrived at the harbour', 'slide-right'],
    ['The bird flew over the lake', 'slide-up'],
  ];
  for (const [caption, expected] of cases)
    assert.equal(plan(caption).subject.animation, expected, caption);
  // Heavy line stays quiet: variation never forces a gesture.
  assert.equal(plan('She sat alone with her grief and tears in silence').subject.animation,
    'fade', 'grief subject arrives quietly');
});

test('owner verdict: no forced emphasis zoom pulse on calm/grief scenes', () => {
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  const peak = (caption: string) =>
    Math.max(1, ...(plan(caption).subject.motionTracks?.scale ?? []).map(k => k.value));
  // Calm/grief/fear: the full-frame world does not swell at all.
  assert.equal(peak('The report was published on Tuesday morning'), 1);
  assert.equal(peak('She sat alone with her grief and tears in silence'), 1);
  assert.equal(peak('Fear filled the dark empty room at night'), 1);
  // Urgency still leans in, but under half the old +6% pulse.
  const urgent = peak('Emergency, evacuate the building immediately');
  assert.ok(urgent > 1 && urgent <= 1.03, `urgent emphasis ${urgent}`);
});

test('owner verdict: auto subject scale budget caps whole-frame swell', () => {
  // Cause-response accent shape (-6% -> +12%) and joy spring (+8%)
  // must never reach the full-frame world at object scale.
  const accent = capAutoSubjectScale({ scale: [
    { at: 0, value: 1, easing: 'smooth' }, { at: 0.22, value: 0.94, easing: 'smooth' },
    { at: 0.48, value: 1.12, easing: 'smooth' }, { at: 1, value: 1, easing: 'smooth' },
  ] });
  assert.equal(accent.capped, true);
  const vals = (accent.tracks.scale ?? []).map(k => k.value);
  assert.ok(Math.max(...vals) <= 1.04, `peak ${Math.max(...vals)}`);
  assert.ok(Math.min(...vals) >= 0.98, `dip ${Math.min(...vals)}`);
  // A gentle earned emphasis passes through untouched.
  const gentle = capAutoSubjectScale({ scale: [
    { at: 0, value: 1, easing: 'smooth' }, { at: 0.5, value: 1.028, easing: 'smooth' }, { at: 1, value: 1, easing: 'smooth' },
  ] });
  assert.equal(gentle.capped, false);
  // End to end: a joyful cause line with a relation object stays
  // inside the budget in the directed plan itself.
  const caption = 'Because the rain came, the whole village celebrated with joy and dancing';
  const plan = planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'Joy',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const peak = Math.max(1, ...(plan.subject.motionTracks?.scale ?? []).map(k => k.value));
  assert.ok(peak <= 1.041, `directed peak ${peak}`);
});

test('owner verdict: earned loop is the one carrying move, no stacking', () => {
  // A swimming whale earned a float loop, yet the relation also
  // slid in AND scale-pulsed on the cue — three gestures on one
  // layer, the "forcibly animated, odd" the owner rejected.
  const plan = planSceneMotion({
    caption: 'The whale swims beside the boat at dawn',
    meaning: extractMeaning('The whale swims beside the boat at dawn'),
    subjectKind: 'sea', duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero: 'Whale', cueSec: 1, hasRelation: true, total: 4,
  });
  // Owner verdict live 9638a16 (same animation on every
  // object): the earned float is the whale's; the boat lives
  // on a different channel instead of copying it in lockstep.
  assert.equal(plan.subject.loopAnimation, 'float', 'earned loop on the subject');
  assert.notEqual(plan.relation.loopAnimation, 'float', 'companion does not copy the earned loop');
  assert.notEqual(plan.relation.loopAnimation, 'none', 'companion still lives in the hold');
  assert.notEqual(plan.relation.animation, plan.subject.animation,
    'companion arrives from its own side');
  assert.equal(plan.relation.motionTracks, undefined, 'no follow-through stacked on the loop');
  // No loop earned: follow-through still carries the answer.
  const calm = planSceneMotion({
    caption: 'The city woke before the market opened',
    meaning: extractMeaning('The city woke before the market opened'),
    subjectKind: 'city', duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero: 'City', cueSec: 1, hasRelation: true, total: 4,
  });
  assert.notEqual(calm.relation.loopAnimation, 'none', 'calm relation lives in the hold');
  assert.notEqual(calm.relation.animation, calm.subject.animation,
    'companion does not copy the opened gesture entrance');
});

test('owner verdict: physics/follow-through is the relation carrying move, entrance does not fight it', () => {
  const mkPlan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero: 'Fall', cueSec: 1, hasRelation: true, total: 4,
  });
  // Falling line: gravity owns the relation object — it must not
  // slide UP into place against the physics.
  const falling = mkPlan('The stone falls from the cliff into the river below');
  assert.ok(falling.relation.physicsMotion, 'gravity cast');
  assert.equal(falling.relation.animation, 'fade', 'no slide-up fighting gravity');
  // Joy line: follow-through scale pulse carries the answer — no
  // spring pop overshoot stacked on the same cue.
  const joy = mkPlan('The whole village celebrated with joy and laughter');
  assert.ok(joy.relation.physicsMotion, 'joy spring physics carries the object');
  assert.equal(joy.relation.animation, 'fade', 'no pop stacked on the physics');
  assert.ok(!joy.relation.motionTracks?.scale?.length, 'no scale pulse stacked');
  // Graphic layer: same rule at element build.
  const zone = { x: 50, y: 40, width: 46, height: 44 };
  const carried = graphicElement('s1', {
    kind: 'gears', cue: 'gears', reason: 'test', loopAnimation: 'none',
    motionTracks: { scale: [{ at: 0, value: 1 }, { at: 1, value: 1 }] },
  } as never, zone, 1, '#fff', '#000');
  assert.equal(carried.animation, 'slide-up', 'graphic arrives with a gesture, tracks answer after');
  const plain = graphicElement('s1', {
    kind: 'gears', cue: 'gears', reason: 'test', loopAnimation: 'none',
  } as never, zone, 1, '#fff', '#000');
  assert.equal(plain.animation, 'slide-up', 'unmoved graphic still slides in');
});

test('owner verdict: neutral hero type does not travel, earned type stays gentle', () => {
  const mk = (caption: string, hero: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero, cueSec: 1, hasRelation: false, total: 4,
  });
  const neutral = mk('The report lists the districts of the province', 'Districts');
  assert.equal(neutral.headlineType.effect, 'fade', 'neutral type fades, no forced rise');
  assert.ok(neutral.headlineType.distance <= 12, 'type travel gentle');
  assert.ok(neutral.eyebrowType.distance <= 6, 'eyebrow travel gentle');
  const joy = mk('The whole village celebrated with joy and laughter', 'Joy');
  assert.equal(joy.headlineType.effect, 'rise', 'joy still earns rise');
});

test('owner verdict: the leave continues the verb, exit family complete', () => {
  // Entrances had ten kinds, exits four — rising/turning/returning
  // lines all collapsed to fade/down/right (same animation).
  const exitOf = (caption: string) =>
    exitTimingFor(caption, extractMeaning(caption), 4, 'cut').subjectAnimation;
  assert.equal(exitOf('The balloon rises above the rooftops'), 'slide-up-out');
  assert.equal(exitOf('The wheel turns and the season changed'), 'rotate-out');
  assert.equal(exitOf('At dusk the boats return to the harbour'), 'slide-left-out');
  assert.equal(exitOf('The stone sinks below the surface'), 'slide-down-out');
  assert.equal(exitOf('The report lists the districts'), 'rotate-out',
    'paper turns away, kind-cast exit');
});

test('owner verdict evening: object animation differs by verb, no default zoom-shrink', () => {
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const lines = [
    'The balloon rises and climbs into the sky',
    'The stone sinks below the dark water',
    'The train travels across the wide river',
    'The wheel turns and the season changed',
    'The ball bounces over the garden wall',
    'Everyone laughed and danced with joy at the festival',
    'The report lists the districts of the province',
    'She sat alone with her grief and tears in silence',
  ];
  const entrances = new Set<string>(); const exits = new Set<string>();
  for (const line of lines) {
    const p = plan(line);
    entrances.add(p.relation.animation); exits.add(p.subject.exitAnimation);
    assert.notEqual(p.subject.animation, 'zoom-in', `no auto zoom-in: ${line}`);
    assert.notEqual(p.subject.exitAnimation, 'zoom-out', `no auto zoom-out: ${line}`);
    assert.notEqual(p.relation.exitAnimation, 'zoom-out', `relation no zoom-out: ${line}`);
    // No anticipation shrink-dip on the answering object.
    for (const k of p.relation.motionTracks?.scale ?? [])
      assert.ok(k.value >= 0.98, `no shrink-dip ${k.value}: ${line}`);
  }
  assert.ok(entrances.size >= 5, `entrance variety ${[...entrances]}`);
  assert.ok(exits.size >= 4, `exit variety ${[...exits]}`);
  // Follow-through cast by verb: grow grows, shrink recedes,
  // turn rotates, neutral tilts, grief is still — none is the
  // old identical scale pulse.
  const ft = (caption: string) => followThroughTracks(0.4, extractMeaning(caption), 1, 4, caption);
  assert.ok(Math.max(...(ft('The tree grows taller every year').scale ?? []).map(k => k.value)) > 1, 'grow grows');
  assert.ok(Math.min(...(ft('The savings shrink and decline every month').scale ?? []).map(k => k.value)) < 1, 'shrink recedes');
  const turn = ft('The wheel turns and the season changed');
  assert.ok(turn.rotation?.length && !turn.scale, 'turn rotates, no zoom');
  const neutral = ft('The report lists the districts of the province');
  assert.ok(neutral.rotation?.length && !neutral.scale, 'neutral tilts, no zoom');
  assert.deepEqual(ft('She sat alone with her grief and tears'), {}, 'grief object is still');
});

test('owner verdict: past-tense narration still casts varied entrance/exit, not fade everywhere', () => {
  // Her scripts narrate in past tense. The verb cast only knew
  // present forms, so sank/crossed/rose/grew/dropped lines all
  // collapsed to fade in / fade out, and every third element
  // slid in from the left — the same animation again.
  const plan = (caption: string, index: number) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 3, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: 12,
  });
  const lines = [
    'The whale sank into the deep',
    'The boat crossed the river',
    'The train left the city',
    'The sun rose over the fields',
    'The tree grew taller every year',
    'The price dropped sharply',
    'The children ran toward the school',
    'The door closed behind her',
    'The candle burned in the home',
  ];
  const entrances = new Set<string>(); const exits = new Set<string>();
  const tertiary = new Set<string>();
  lines.forEach((line, i) => {
    const p = plan(line, i);
    entrances.add(p.relation.animation);
    exits.add(p.subject.exitAnimation);
    tertiary.add(`${p.tertiary.animation}/${p.tertiary.exitAnimation}`);
    assert.notEqual(p.relation.animation, 'zoom-in', `no zoom-in: ${line}`);
    assert.notEqual(p.subject.exitAnimation, 'zoom-out', `no zoom-out: ${line}`);
  });
  assert.ok(entrances.size >= 5, `past-tense entrance variety ${[...entrances]}`);
  assert.ok(exits.size >= 4, `past-tense exit variety ${[...exits]}`);
  assert.ok(tertiary.size >= 3, `tertiary side rotates ${[...tertiary]}`);
  // Direction truth: sinking leaves downward, rising leaves upward.
  assert.equal(plan('The whale sank into the deep', 0).subject.exitAnimation, 'slide-down-out');
  assert.equal(plan('The sun rose over the fields', 3).subject.exitAnimation, 'slide-up-out');
  // Heavy line still quiet: variation never forces motion.
  const grief = plan('She sat alone with her grief and tears in silence', 2);
  assert.equal(grief.tertiary.animation, 'fade', 'grief tertiary quiet fade');
});

test('owner verdict: living motion restored, varied, no forced zoom (overcorrection)', () => {
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 2.2, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 0.8, hasRelation: true, total: 6,
  });
  // Neutral object actually moves — ONE carrying move: the slow
  // living loop alone. No drift/bob tracks stacked under it
  // (owner 2026-12-24 21:40: motion parts most hated; the stack
  // wobbled with 3-5 direction reversals per scene).
  const neutral = plan('The report lists the districts of the province', 2);
  const xs = neutral.subject.motionTracks.x ?? [];
  const ys = neutral.subject.motionTracks.y ?? [];
  assert.ok(xs.every(k => k.value === 0), `no generic drift track ${JSON.stringify(xs)}`);
  assert.ok(ys.every(k => k.value === 0), 'no generic bob track');
  assert.notEqual(neutral.subject.loopAnimation, 'none', 'neutral subject lives on its loop');
  assert.ok(neutral.subject.loopSpeed <= 0.6,
    `generic loop is a slow breath, got ${neutral.subject.loopSpeed}`);
  assert.ok(!neutral.subject.motionTracks.scale, 'living motion is never zoom');
  assert.ok(neutral.engines.some(e => e.engine === 'MotionComposer living motion'),
    'living motion cast, not silent');
  // Living channel is kind-cast, not slot-rotated: the same
  // line at any scene index keeps its nature loop (paper
  // sways), and different natures live differently.
  const subjectLoops = new Set([0, 1, 2].map(i =>
    plan('The report lists the districts of the province', i).subject.loopAnimation));
  assert.equal(subjectLoops.size, 1, `same line, same nature loop ${[...subjectLoops]}`);
  const natureLoops = new Set([
    'The boat rests beside the wooden jetty',
    'A candle burns in the window',
    'The train waits at the small station',
    'The mountain stands above the cold valley',
  ].map((line, i) => plan(line, i).subject.loopAnimation));
  assert.ok(natureLoops.size >= 4, `loop varies by nature ${[...natureLoops]}`);
  // Relation object lives too: enveloped loop + tilt, no zoom.
  // No x/y track — those are absolute positions and a bob
  // around 0 teleports the relation layer to the top edge.
  const rel = neutral.relation.motionTracks;
  assert.ok(!rel?.x && !rel?.y, 'relation tracks never teleport (no absolute x/y)');
  assert.ok(!rel?.scale, 'relation never zooms');
  assert.notEqual(neutral.relation.loopAnimation, 'none',
    'relation object has a living loop');
  const loops = new Set([
    'The boat rests beside the wooden jetty',
    'A candle burns in the window',
    'The train waits at the small station',
    'The mountain stands above the cold valley',
  ].map((line, i) => plan(line, i).relation.loopAnimation));
  assert.ok(loops.size >= 3, `relation loop varies by nature ${[...loops]}`);
  // Companion breath is slow too, off the subject's period.
  assert.ok(neutral.relation.loopSpeed <= 0.6,
    `relation loop slow, got ${neutral.relation.loopSpeed}`);
  assert.ok(neutral.tertiary.loopSpeed <= 0.6,
    `tertiary loop slow, got ${neutral.tertiary.loopSpeed}`);
  // Grief stays still: living motion does not force the heavy lines.
  const grief = plan('She sat alone with her grief and tears in silence', 2);
  assert.equal(grief.subject.motionTracks.x?.at(-1)?.value ?? 0, 0, 'grief subject still');
  assert.ok(!grief.engines.some(e => e.engine === 'MotionComposer living motion'),
    'no living drift on grief');
  // Entrance variety survives the breath underneath it.
  assert.equal(plan('The report was published on Tuesday morning', 0).subject.animation, 'rotate-in',
    'paper settles turning, kind-cast entrance');
});

test('owner verdict: third composed element never copies relation animation', () => {
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 3.2, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 0.8, hasRelation: true, total: 6,
  });
  for (const [caption, i] of [
    ['The boat and the lighthouse stand in the rain', 1],
    ['Clean energy grows across the districts', 2],
    ['The ferry carries people across the river', 3],
  ] as const) {
    const p = plan(caption, i);
    assert.notEqual(p.tertiary.animation, p.relation.animation,
      `${caption}: tertiary entrance differs from relation`);
    assert.notEqual(p.tertiary.exitAnimation, p.relation.exitAnimation,
      `${caption}: tertiary exit differs from relation`);
    if (p.relation.loopAnimation !== 'none')
      assert.notEqual(p.tertiary.loopAnimation, p.relation.loopAnimation,
        `${caption}: tertiary loop differs from relation`);
    assert.ok(p.tertiary.loopSpeed < p.relation.loopSpeed + 0.01,
      'tertiary breathes off-pace, not in sync');
    assert.ok(!['zoom-in', 'blur-in'].includes(p.tertiary.animation), 'no zoom/blur entrance');
    assert.notEqual(p.tertiary.exitAnimation, 'zoom-out', 'no zoom exit');
  }
  // Heavy line: variation never forces motion — quiet fade, no loop.
  const grief = plan('She sat alone with her grief and tears in silence', 2);
  assert.equal(grief.tertiary.loopAnimation, 'none', 'grief tertiary still');
});

test('owner verdict: separated object motion stays on its own box, backdrop still', () => {
  // Background/object are separate layers now; subject tracks are
  // offsets around rest but pose x/y is absolute. Unrebased, the
  // object teleported from its box (x≈24,y≈23) to the frame
  // corner on play — whole-frame motion in a new form.
  const rebased = rebaseMotionTracks({
    x: [{ at: 0, value: 0, easing: 'smooth' }, { at: 1, value: 1.6, easing: 'smooth' }],
    y: [{ at: 0, value: 0, easing: 'smooth' }, { at: 0.5, value: -1.15, easing: 'smooth' }],
    rotation: [{ at: 0, value: 0, easing: 'smooth' }, { at: 1, value: 2.4, easing: 'smooth' }],
  }, { x: 24, y: 23 });
  assert.equal(rebased?.x?.[0].value, 24);
  assert.equal(rebased?.x?.[1].value, 25.6);
  assert.equal(rebased?.y?.[1].value, 21.85);
  assert.equal(rebased?.rotation?.[1].value, 2.4, 'rotation is box-independent');
  assert.equal(rebaseMotionTracks(undefined, { x: 24, y: 23 }), undefined);

  for (const caption of [
    'She sells clay pots at the morning market',
    'The boat sailed toward the lighthouse at dawn',
    'Clean energy for every village home',
  ]) {
    const scene = enhanceGeneratedScenes([mk(caption, 0)], '16:9').scenes[0];
    const object = scene.elements.find(e => e.id.endsWith('-director-subject'));
    const backdrop = scene.elements.find(e => e.id.endsWith('-director-subject-backdrop'));
    assert.ok(object && backdrop, `${caption}: separate backdrop + object layers`);
    assert.ok(object!.width < 100 && object!.height < 100, 'object has its own box, not full frame');
    assert.equal(backdrop!.motionTracks, undefined, 'backdrop carries no object motion');
    assert.ok(!backdrop!.loopAnimation || backdrop!.loopAnimation === 'none', 'backdrop does not loop');
    for (const t of [0, 1, 2, 3.2]) {
      const pose = motionPose(object!, t, scene.duration);
      assert.ok(Math.abs(pose.x - object!.x) <= 3.2,
        `${caption} t=${t}: pose x ${pose.x.toFixed(2)} stays at box x ${object!.x.toFixed(2)}`);
      assert.ok(Math.abs(pose.y - object!.y) <= 3.2,
        `${caption} t=${t}: pose y ${pose.y.toFixed(2)} stays at box y ${object!.y.toFixed(2)}`);
    }
  }
});

test('owner verdict: relation object never copies subject entrance in composed scene', () => {
  // Probe of 12 explainer lines: subject and relation arrived
  // with the identical slide/pop in most scenes (both slide-left,
  // both pop, both slide-right) — lockstep, the "same animation
  // on every object" the owner rejected on live 9638a16.
  const lines = [
    'The village well had run dry that summer',
    'Neighbours queued for warm loaves at dawn',
    'The train pulled into the station slowly',
    'Children planted trees along the dusty road',
    'The bridge joined the village to the town',
    'The river carried the boat beside the lighthouse',
  ];
  lines.forEach((caption, i) => {
    const p = planSceneMotion({
      caption, meaning: extractMeaning(caption), subjectKind: null,
      duration: 2.4, index: i, seed: 5, accent: '#fff', hero: 'X',
      cueSec: 0.7, hasRelation: true, total: lines.length,
    });
    if (p.relation.animation !== 'fade')
      assert.notEqual(p.relation.animation, p.subject.animation,
        `${caption}: relation arrives from its own side`);
    assert.ok(!['zoom-in', 'blur-in'].includes(p.relation.animation),
      `${caption}: no zoom/blur relation entrance`);
    assert.notEqual(p.tertiary.animation, p.relation.animation,
      `${caption}: tertiary still differs from relation`);
  });
  // Heavy line: variation never forces motion — quiet fade stays.
  const grief = planSceneMotion({
    caption: 'She sat alone with her grief and tears in silence',
    meaning: extractMeaning('She sat alone with her grief and tears in silence'),
    subjectKind: null, duration: 3.2, index: 2, seed: 5, accent: '#fff',
    hero: 'X', cueSec: 0.8, hasRelation: true, total: 6,
  });
  assert.equal(grief.relation.animation, 'fade', 'grief relation quiet fade');
});

test('owner verdict: companion exit is not a copy of the subject verb exit', () => {
  // Probe: boat sank beside lighthouse gave BOTH slide-down-out;
  // kite rose gave both slide-up-out. The verb exit is the
  // subject's; the companion answers on another channel.
  const lines = [
    'The boat sank beside the lighthouse',
    'The kite rose above the village',
    'The wheel turned beside the mill',
    'The train crossed the river',
    'The ferry returned to the harbour',
  ];
  for (const line of lines) {
    const e = exitTimingFor(line, extractMeaning(line), 4, 'cut');
    assert.notEqual(e.subjectAnimation, 'fade-out', line);
    assert.notEqual(e.relationAnimation, e.subjectAnimation,
      `${line}: relation ${e.relationAnimation} copies subject`);
    assert.notEqual(e.relationAnimation, 'none', line);
  }
  // Grief keeps the shared quiet fade — variation never forces
  // a travel exit onto a heavy line.
  const griefLine = 'Grief filled the silent room after she died';
  const grief = exitTimingFor(griefLine, extractMeaning(griefLine), 4, 'cut');
  assert.equal(grief.relationAnimation, grief.subjectAnimation);
});

test('owner verdict: earned subject loop never copies onto companion layers', () => {
  // Probe: diver+submarine both float at 0.91, heart+window
  // both heartbeat, stars+village both shimmer — the earned
  // loop belongs to the subject kind/verb, yet every composed
  // layer copied it. Entrance and exit were de-lockstepped in
  // earlier rounds; the living loop was the remaining copy.
  const cases = [
    ['The diver drifted beneath the waves beside the submarine', 'diver', 'float'],
    ['Wind moved through the forest above the farm', 'forest', 'sway'],
    ['The bee flew over the flowers in the garden', 'bee', 'bob'],
    ['The drum beat carried the song through the market', 'music', 'pulse'],
    ['Her heart beat beside the quiet window', 'heart', 'heartbeat'],
    ['Stars shimmered over the village at night', 'space', 'shimmer'],
  ] as const;
  cases.forEach(([caption, kind, earned], i) => {
    const p = planSceneMotion({
      caption, meaning: extractMeaning(caption), subjectKind: kind,
      duration: 3.2, index: i, seed: 5, accent: '#fff', hero: 'X',
      cueSec: 0.8, hasRelation: true, total: cases.length,
    });
    assert.equal(p.subject.loopAnimation, earned, `${caption}: subject keeps its earned loop`);
    assert.notEqual(p.relation.loopAnimation, earned, `${caption}: relation does not copy it`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: relation still lives`);
    assert.notEqual(p.tertiary.loopAnimation, earned, `${caption}: tertiary does not copy it`);
    assert.notEqual(p.tertiary.loopAnimation, p.relation.loopAnimation,
      `${caption}: tertiary loop differs from relation`);
    assert.notEqual(p.tertiary.loopAnimation, 'none', `${caption}: tertiary still lives`);
    assert.notEqual(p.relation.loopSpeed, p.subject.loopSpeed,
      `${caption}: companion period offset from subject`);
    assert.notEqual(p.relation.animation, p.subject.animation,
      `${caption}: relation entrance differs from subject`);
    assert.notEqual(p.tertiary.animation, p.subject.animation,
      `${caption}: tertiary entrance differs from subject`);
    assert.notEqual(p.tertiary.animation, p.relation.animation,
      `${caption}: tertiary entrance differs from relation`);
  });
  // Heavy line: de-lockstepping never forces motion — the
  // companion and third layer stay still with the grief.
  const grief = planSceneMotion({
    caption: 'She sat alone with her grief and tears in silence',
    meaning: extractMeaning('She sat alone with her grief and tears in silence'),
    subjectKind: 'heart', duration: 3.2, index: 2, seed: 5, accent: '#fff',
    hero: 'X', cueSec: 0.8, hasRelation: true, total: 6,
  });
  assert.equal(grief.relation.loopAnimation, 'none', 'grief relation still');
  assert.equal(grief.tertiary.loopAnimation, 'none', 'grief tertiary still');
});

test('owner verdict: comparison sides move by their own clause, not one copied swell', () => {
  // Probe: "Prices rose while wages fell", "city grew bigger
  // but the forest shrank", "solar increased while coal
  // declined" all gave BOTH comparison sides a scale-up track
  // — the side the line says fell/shrank/declined grew on
  // screen, because the whole caption was read once and the
  // grow family won. Same animation on every object again,
  // and wrong in meaning.
  const peak = (t?: { value: number }[]) =>
    (t ?? []).reduce((a, k) => (k.value > a ? k.value : a), -Infinity);
  const trough = (t?: { value: number }[]) =>
    (t ?? []).reduce((a, k) => (k.value < a ? k.value : a), Infinity);
  const contrast = [
    'Prices rose while wages fell in the village',
    'The city grew bigger but the forest shrank',
    'Solar power increased while coal declined',
  ];
  contrast.forEach((caption, i) => {
    const p = planSceneMotion({
      caption, meaning: extractMeaning(caption), subjectKind: null,
      duration: 4, index: i, seed: 7, accent: '#e8a33d', hero: 'X',
      cueSec: 1.2, hasRelation: true, total: contrast.length,
    });
    assert.ok(peak(p.comparison.left.scale) > 1,
      `${caption}: rising side grows`);
    assert.ok(trough(p.comparison.right.scale) < 1,
      `${caption}: falling side recedes, never grows`);
    assert.ok(peak(p.comparison.right.scale) <= 1,
      `${caption}: falling side has no swell`);
  });
  // Negated direction asserts nothing: that side settles,
  // it does not enact the verb it denies.
  const neg = planSceneMotion({
    caption: 'Prices did not rise while wages fell',
    meaning: extractMeaning('Prices did not rise while wages fell'),
    subjectKind: null, duration: 4, index: 1, seed: 7,
    accent: '#e8a33d', hero: 'X', cueSec: 1.2, hasRelation: true, total: 4,
  });
  assert.ok(!(neg.comparison.left.scale ?? []).some(k => k.value > 1),
    'negated rise does not grow');
  assert.ok(trough(neg.comparison.right.scale) < 1, 'wages still fall');
  // No clause direction: sides never lean in sync — the tilt
  // mirrors, and a whole-line scale claim is answered on the
  // tilt channel, not copied as a second swell.
  const calm = planSceneMotion({
    caption: 'The boat crossed the river past the lighthouse',
    meaning: extractMeaning('The boat crossed the river past the lighthouse'),
    subjectKind: null, duration: 4, index: 0, seed: 7,
    accent: '#e8a33d', hero: 'X', cueSec: 1.2, hasRelation: true, total: 4,
  });
  const lTilt = peak(calm.comparison.left.rotation);
  const rTilt = trough(calm.comparison.right.rotation);
  assert.ok(lTilt > 0 && rTilt < 0, 'comparison tilts mirror, not lockstep');
  const claim = planSceneMotion({
    caption: 'The city grew bigger than the village',
    meaning: extractMeaning('The city grew bigger than the village'),
    subjectKind: null, duration: 4, index: 1, seed: 7,
    accent: '#e8a33d', hero: 'X', cueSec: 1.2, hasRelation: true, total: 4,
  });
  assert.ok(peak(claim.comparison.left.scale) > 1, 'claim side grows');
  assert.ok(!claim.comparison.right.scale, 'answer side does not copy the swell');
  assert.ok(claim.comparison.right.rotation?.length, 'answer side tilts instead');
});

test('owner verdict: entrance/exit/travel follow the asserted verb, not any sinking word', () => {
  // Probe: entrance/exit scanned the whole caption in fixed
  // family priority (descent first), so "Prices rose while
  // wages fell", "did not sink, it rose" and "tomorrow will
  // sink" all entered slide-down, exited slide-down-out and
  // travelled down — motion meaning the opposite of the line.
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const travelY = (caption: string) => {
    const y = plan(caption).subject.motionTracks?.y ?? [];
    return y[y.length - 1]?.value ?? 0;
  };
  // First asserted verb leads; later clause does not override.
  assert.equal(plan('Prices rose while wages fell').subject.animation, 'slide-up');
  assert.equal(plan('Prices rose while wages fell').subject.exitAnimation, 'slide-up-out');
  assert.ok(travelY('Prices rose while wages fell') < 0, 'rising subject travels up');
  assert.equal(plan('Wages fell while prices rose').subject.animation, 'slide-down');
  assert.equal(plan('The ferry crossed the river before the storm sank the boat').subject.animation,
    'slide-right');
  // Negated verb does not enact; the asserted one does.
  assert.equal(plan('The boat did not sink, it rose with the tide').subject.animation, 'slide-up');
  assert.equal(plan('No boat came that winter, but the ferry crossed in spring').subject.animation,
    'slide-right');
  // Future sinking does not sink this scene.
  assert.notEqual(plan('Tomorrow the boat will sink beneath the waves').subject.animation, 'slide-down');
  assert.notEqual(plan('Tomorrow the boat will sink beneath the waves').subject.exitAnimation,
    'slide-down-out');
  assert.ok(travelY('Tomorrow the boat will sink beneath the waves') <= 0,
    'future descent does not travel down now');
  // Subordinate opener hands the scene to its main clause.
  assert.equal(plan('When the rain fell, the children ran home').subject.animation, 'slide-right');
  // State adjective is not the event; aspectual infinitive is.
  assert.equal(plan('The closed market opened at dawn').subject.animation, 'rotate-in');
  assert.equal(plan('The boat began to sink slowly').subject.animation, 'slide-down');
  // Controls unchanged.
  assert.equal(plan('The boat sank beside the lighthouse').subject.animation, 'slide-down');
  assert.equal(plan('The boat sank beside the lighthouse').subject.exitAnimation, 'slide-down-out');
  assert.equal(plan('She sat alone with her grief and tears in silence').subject.animation, 'fade');
});

test('owner verdict: physics and follow-through enact only the asserted action', () => {
  // Probe: physicsFor scanned the whole caption by keyword
  // priority, so a negated, future, hoped-for or stopped
  // action still cast PhysicsMotion — and bare nouns cast it
  // with no action at all ("the ball sat still" bounced,
  // "drew a circle on the map" orbited), standing the living
  // loop down for physics the script never asked for. The
  // follow-through answer likewise always grew when any grow
  // word appeared anywhere, even negated or in a later clause.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const mode = (caption: string) => plan(caption).relation.physicsMotion?.mode;
  // Not happening in this scene: no physics cast.
  assert.equal(mode('The ball did not fall, it rolled across the floor'), undefined);
  assert.equal(mode('Tomorrow the old bridge will collapse into the river'), undefined);
  assert.equal(mode('The children hoped the kite would bounce back'), undefined);
  assert.equal(mode('The clock stopped ticking long ago'), undefined);
  // A noun with no action is not physics.
  assert.equal(mode('The ball sat still beside the garden wall'), undefined);
  assert.equal(mode('She drew a circle around the village on the map'), undefined);
  // Asserted physical verbs still cast, first one spoken wins.
  assert.equal(mode('The ball bounces over the garden wall'), 'bounce');
  assert.equal(mode('The pendulum swings above the market gate'), 'pendulum');
  assert.equal(mode('The earth orbits the sun every year'), 'orbit');
  assert.equal(mode('Her hands tremble as she opens the letter'), 'oscillate');
  assert.equal(mode('The stone fell and bounced down the steps'), 'gravity');
  // Follow-through answers the asserted change, in order.
  const ft = (caption: string) =>
    followThroughTracks(0.4, extractMeaning(caption), 1, 4, caption);
  const peak = (caption: string) =>
    Math.max(...(ft(caption).scale ?? []).map(k => k.value));
  const trough = (caption: string) =>
    Math.min(...(ft(caption).scale ?? []).map(k => k.value));
  assert.ok(trough('The city did not grow, it shrank') < 1,
    'negated grow does not swell; the asserted shrink recedes');
  assert.ok(!ft('Tomorrow prices will rise sharply').scale,
    'future rise does not swell this scene');
  assert.ok(trough('Wages fell while prices rose') < 1,
    'first asserted change leads the answer');
  assert.ok(peak('The forest grew taller every year') > 1,
    'asserted growth still grows');
});

test('owner verdict: ended, negated, future and metaphor atmosphere does not move', () => {
  // Probe: particlesFor and the earned-loop gates scanned the
  // whole caption by keyword, so "the rain stopped", "no rain
  // came", "tomorrow the rain will come", "waited for the
  // rain" and "a storm of anger" all rained over the scene;
  // "the fire went out" kept embers, "a sea of faces" bubbled,
  // a cancelled celebration sparked, and a sleeping volcano
  // with no lava still cast embers from its kind alone. The
  // loop gates matched: no wind swayed the forest, no beat
  // pulsed the music, a bee that could not fly bobbed.
  const plan = (caption: string, kind: never = null as never) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: kind,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const particles = (caption: string, kind?: never) =>
    plan(caption, kind).particles?.kind;
  // Not present in this scene: no atmosphere falls.
  assert.equal(particles('Then the rain stopped and the sky cleared'), undefined);
  assert.equal(particles('No rain came that winter, the fields stayed dry'), undefined);
  assert.equal(particles('Tomorrow the rain will come to the village'), undefined);
  assert.equal(particles('They waited for the rain through the dry months'), undefined);
  assert.equal(particles('A storm of anger swept through the meeting'), undefined);
  assert.equal(particles('The fire went out and the room turned cold'), undefined);
  assert.equal(particles('The sea of faces filled the station square'), undefined);
  assert.equal(particles('The celebration was cancelled, no festival came'), undefined);
  assert.equal(particles('Snow will fall tomorrow on the hills'), undefined);
  assert.equal(particles('The volcano slept, no lava, no eruption', 'volcano' as never), undefined,
    'kind never resurrects an atmosphere the line denies');
  // Present atmosphere still falls; last mention wins.
  assert.equal(particles('Rain fell on the roof all night'), 'rain');
  assert.equal(particles('The rain stopped, then rain fell again over the fields'), 'rain');
  assert.equal(particles('They waited for the rain, and at last the rain came'), 'rain');
  assert.equal(particles('Lava flowed from the volcano', 'volcano' as never), 'embers');
  // Earned loop needs its earning word present, and generic
  // living rotation never lands on the denied channel.
  assert.notEqual(plan('No wind moved through the forest that night', 'forest' as never)
    .subject.loopAnimation, 'sway', 'no wind, no sway');
  assert.equal(plan('Wind moved through the forest', 'forest' as never)
    .subject.loopAnimation, 'sway');
  assert.notEqual(plan('The music had no beat, only a slow melody', 'music' as never)
    .subject.loopAnimation, 'pulse', 'no beat, no pulse');
  assert.equal(plan('The drum beat shook the hall', 'music' as never)
    .subject.loopAnimation, 'pulse');
  assert.notEqual(plan('The bee could not fly, its wings were torn', 'bee' as never)
    .subject.loopAnimation, 'bob', 'a bee that cannot fly does not bob');
  assert.equal(plan('The bee flew over the garden', 'bee' as never)
    .subject.loopAnimation, 'bob');
});

test('owner verdict: absent, future and metaphor concepts do not enact a graphic', () => {
  // Probe: graphicFor scanned the whole caption by keyword, so
  // "no battery left" filled cells, "the rocket did not
  // launch" and "tomorrow the rocket will launch" ascended,
  // "waited for the satellite" orbited, "the gears stopped
  // turning" counter-rotated, "a network of rivers" sent
  // packets, "the wind turbine stood still" rotated, "traffic
  // never moved" flowed, "no trees were cut" removed the
  // forest, a never-taken journey spotlighted India, and
  // future prices charted as measured data. An animated
  // graphic enacts its concept; the script denies these.
  const graphic = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  }).graphic?.kind;
  for (const line of [
    'There was no battery left in the lamp',
    'The rocket did not launch that morning',
    'Tomorrow the rocket will launch from the pad',
    'They waited for the satellite to pass overhead',
    'The gears stopped turning years ago',
    'A network of rivers crossed the delta',
    'If the battery charges, the lamp will glow',
    'The wind turbine stood still, no blades turning',
    'The wind turbine stood still all day',
    'Traffic never moved on the flooded road',
    'No trees were cut, the forest stood whole',
    'The radar stopped scanning the coast',
    'His heart stopped in the night',
    'No coins moved between the accounts',
    'She never travelled to India, the map stayed folded',
    'Prices will reach 40 and then 65 taka, more than before',
  ]) assert.equal(graphic(line), undefined, line);
  // Present concepts still enact; an absent concept yields to
  // a present one later in the same line.
  assert.equal(graphic('The battery charged through the afternoon'), 'battery');
  assert.equal(graphic('The rocket launched at dawn'), 'rocket');
  assert.equal(graphic('Electrons orbit the nucleus of the atom'), 'orbit');
  assert.equal(graphic('Wind turbines turned above the fields'), 'turbine');
  assert.equal(graphic('Cars moving through traffic filled the bridge'), 'traffic');
  assert.equal(graphic('The forest was lost, trees cut for the road'), 'forest');
  assert.equal(graphic('No gears turned in the silent mill, but the battery charged the lamp'), 'battery');
  assert.equal(graphic('The turbine stood still, but the battery charged the lamp'), 'battery');
  assert.equal(graphic('The journey crossed India from coast to coast'), 'gm-highlight');
  assert.equal(graphic('India and Japan signed the map agreement together'), 'gm-highlight');
  assert.equal(graphic('Rice cost 40 taka, now it costs 65 taka, more than before'), 'dm-compare');
});

test('owner verdict: preset, return, stillness and cause enact only when asserted', () => {
  // Probe: preset casting scanned the whole caption with grow
  // priority — "did not grow, it shrank", "tomorrow prices
  // will rise" and "hoped the garden would grow" all swelled
  // +4%, negated/future disappear receded, "wages fell while
  // prices rose" grew. Returning travelled back on "never
  // came back home" / "tomorrow she will come back home".
  // Denied stillness ("not still", "no silence remained")
  // froze every layer. A negated because still choreographed
  // cause-response. Motion must follow the asserted meaning.
  const plan = (caption: string, hasRelation = false) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation, total: 4,
  });
  const peak = (c: string, r = false) => Math.max(1,
    ...(plan(c, r).subject.motionTracks.scale ?? []).map(k => k.value));
  const trough = (c: string, r = false) => Math.min(1,
    ...(plan(c, r).subject.motionTracks.scale ?? []).map(k => k.value));
  // Asserted magnitude moves; denied/future/hoped does not.
  assert.ok(peak('The village grew slowly, more and more families came') > 1.02);
  assert.ok(trough('The city did not grow, it shrank year by year') < 0.98,
    'shrinking city recedes, never swells on the denied grow');
  assert.equal(peak('The city did not grow, it shrank year by year'), 1);
  assert.equal(peak('Tomorrow prices will rise sharply in the market'), 1);
  assert.equal(peak('She hoped the garden would grow again'), 1);
  assert.ok(trough('Wages fell while prices rose in the town') < 0.98,
    'first asserted magnitude wins, not grow priority');
  assert.equal(trough('The forest did not disappear, it stood whole'), 1);
  assert.equal(trough('Tomorrow the ice will disappear from the lake'), 1);
  assert.equal(peak('Rice cost more than before in the market'), 1,
    'bare more is a comparison, not growth');
  assert.ok(peak('More and more boats came to the harbour') > 1.02);
  const presetOf = (c: string) => plan(c).engines
    .find(e => e.engine === 'MotionPresetLibrary')?.reason ?? '';
  assert.match(presetOf('The swing went back and forth over the garden'),
    /gentle-oscillation/);
  assert.doesNotMatch(presetOf('The swing did not move, back and forth nothing went'), /gentle-oscillation/);
  assert.ok(plan('The swing went back and forth over the garden')
    .subject.motionTracks.rotation?.some(k => k.value !== 0),
    'oscillation rotation actually reaches the subject tracks');
  assert.ok(!plan('The swing did not move, back and forth nothing went')
    .subject.motionTracks.rotation?.some(k => k.value !== 0));
  // Returning travels back only when the return happens.
  const endX = (c: string) => plan(c).subject.motionTracks.x!.at(-1)!.value;
  assert.ok(endX('At last she came back home to the village') < -2);
  assert.ok(endX('She never came back home to the village') > -2,
    'never returned: living drift only, no return travel');
  assert.ok(endX('Tomorrow she will come back home') > -2);
  assert.ok(endX('He did not go back home that night') > -2);
  // Denied stillness does not freeze; present stillness does.
  assert.notEqual(plan('The boat was not still, it rocked on the waves')
    .subject.loopAnimation, 'none');
  assert.equal(plan('The boat lay still on the quiet water')
    .subject.loopAnimation, 'none');
  assert.notEqual(plan('No silence remained, the drums began')
    .subject.loopAnimation, 'none');
  assert.equal(plan('The hall was silent and empty').subject.loopAnimation, 'none');
  // Negated cause does not choreograph; asserted cause does.
  assert.equal(peak('It was not because of the rain that the road flooded', true), 1);
  assert.equal(trough('It was not because of the rain that the road flooded', true), 1);
  assert.ok(trough('Because the rain fell, the road flooded badly', true) < 0.98);
});

test('owner verdict: one carrying move, no stacked wobble (motion most hated)', () => {
  // 2026-12-24 21:40 IST: "The most hated thing is the motion
  // parts." Total-pose probe: neutral subject had drift track +
  // bob track + loop stacked, 3-5 direction reversals, 52-98px
  // wandering path per 4s scene. Now: verb travel OR slow loop.
  const plan = (caption: string, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  for (const [caption, i] of [
    ['The market opened in the morning', 0],
    ['Clean energy reached the village', 2],
    ['The children carried baskets to the school', 3],
  ] as const) {
    const p = plan(caption, i);
    const xs = (p.subject.motionTracks.x ?? []).map(k => k.value);
    const ys = (p.subject.motionTracks.y ?? []).map(k => k.value);
    // Track travel is monotonic — no anticipation pull-back.
    const mono = (v: number[]) => v.every((x, j) => j === 0
      || Math.sign(x - v[j - 1]) === Math.sign(v.at(-1)! - v[0]) || x === v[j - 1]);
    assert.ok(mono(xs), `${caption}: x track monotonic ${xs}`);
    assert.ok(ys.every(v => v === 0), `${caption}: no bob track under the loop`);
    assert.notEqual(p.subject.loopAnimation, 'none', `${caption}: subject still lives`);
    assert.ok(p.subject.loopSpeed <= 0.6, `${caption}: slow breath ${p.subject.loopSpeed}`);
  }
  // Earned loop keeps its pace; grief stays still.
  const swim = planSceneMotion({
    caption: 'The whale swims beside the boat', meaning: extractMeaning('The whale swims beside the boat'),
    subjectKind: 'sea' as never, duration: 4, index: 1, seed: 5, accent: '#fff',
    hero: 'X', cueSec: 1, hasRelation: true, total: 4,
  });
  assert.equal(swim.subject.loopAnimation, 'float');
  assert.ok(swim.subject.loopSpeed > 0.6, 'earned float keeps pace');
});

test('owner verdict: motion cast follows the line, not a period-3 slot cycle', () => {
  // Live a9351b8: "Motion is same in every scene." Probe: 12 calm
  // composed scenes ran subject bob/sway/float, relation
  // sway/float/bob, tertiary float/bob/sway — period 3 forever —
  // at identical speeds and entrance/exit durations.
  const lines = [
    'The boat waited near the harbour wall',
    'Children carried baskets to the market',
    'The lighthouse stood over the dark coast',
    'Farmers stored rice in the village barn',
    'The train rested beside the quiet station',
    'Women filled pots at the old well',
    'The baker opened the shop before dawn',
    'Fishermen mended nets along the shore',
    'The teacher wrote lessons on the board',
    'Goats grazed beside the narrow road',
    'The ferry crossed toward the far bank',
    'Potters shaped clay in the small workshop',
  ];
  const plans = lines.map((caption, index) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index, seed: 7, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: lines.length,
  }));
  // No slot repeats its loop every 3 scenes through the video.
  for (const slot of ['subject', 'relation', 'tertiary'] as const) {
    const seq = plans.map(p => p[slot].loopAnimation);
    const period3 = seq.filter((v, i) => i >= 3 && v === seq[i - 3]).length;
    assert.ok(period3 < seq.length - 3,
      `${slot} loop is not a period-3 cycle: ${seq.join(',')}`);
    assert.ok(seq.every(v => v !== 'none'), `${slot} still lives in every scene`);
  }
  // Layers never share a channel within a scene.
  for (const p of plans) {
    assert.notEqual(p.relation.loopAnimation, p.subject.loopAnimation);
    assert.notEqual(p.tertiary.loopAnimation, p.relation.loopAnimation);
    assert.notEqual(p.tertiary.loopAnimation, p.subject.loopAnimation);
  }
  // Tempo shades per line: speeds and durations are not one
  // constant stamped on every scene, and stay slow/budgeted.
  assert.ok(new Set(plans.map(p => p.subject.loopSpeed)).size >= 6,
    'subject loop speed varies per line');
  assert.ok(plans.every(p => p.subject.loopSpeed <= 0.6), 'generic breath stays slow');
  assert.ok(new Set(plans.map(p => p.subject.entranceDuration)).size >= 4,
    'entrance duration varies per line');
  assert.ok(new Set(plans.map(p => p.subject.exitDuration)).size >= 3,
    'exit duration varies per line');
  // Same line rebuilt = same motion (deterministic, no reshuffle).
  const again = planSceneMotion({
    caption: lines[4], meaning: extractMeaning(lines[4]), subjectKind: null,
    duration: 4, index: 4, seed: 7, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: lines.length,
  });
  assert.equal(again.subject.loopAnimation, plans[4].subject.loopAnimation);
  assert.equal(again.subject.loopSpeed, plans[4].subject.loopSpeed);
  assert.equal(again.subject.entranceDuration, plans[4].subject.entranceDuration);
  // Denied channel never lands by elimination on the third layer:
  // a forest with no wind does not sway anywhere in the scene.
  const forest = planSceneMotion({
    caption: 'The forest stood beside the quiet village',
    meaning: extractMeaning('The forest stood beside the quiet village'),
    subjectKind: 'forest' as never, duration: 4, index: 2, seed: 7,
    accent: '#fff', hero: 'X', cueSec: 1, hasRelation: true, total: 4,
  });
  assert.notEqual(forest.subject.loopAnimation, 'sway');
  assert.notEqual(forest.relation.loopAnimation, 'sway');
  assert.notEqual(forest.tertiary.loopAnimation, 'sway',
    'tertiary does not inherit the denied sway by elimination');
});

test('owner verdict: entrance/loop/exit kind-cast by nature, not slot rotation', () => {
  // Live a9351b8: "Motion is same in every scene" — all of it.
  // Probe of 16 calm composed scenes before this cast: subject
  // entrance only slide/pop, loop only float/bob/sway permuted
  // by hash/index, subject+relation exit fade-out nearly
  // everywhere. Kind casting: what the object IS decides how
  // it arrives, lives and leaves; companions complement.
  const plan = (caption: string, kind: string | null, index = 1) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: kind as never,
    duration: 3.5, index, seed: 5, accent: '#fff', hero: 'X',
    cueSec: 1, hasRelation: true, total: 16,
  });
  const cases: [string, string | null, string, string, string][] = [
    // caption, kind, entrance, loop, exit
    ['The boat rests beside the wooden jetty', 'boat', 'slide-up', 'float', 'slide-down-out'],
    ['A candle burns in the window', 'candle', 'pop', 'shimmer', 'slide-up-out'],
    ['Mount Everest stands under the cold sea', 'everest', 'slide-down', 'pulse', 'slide-down-out'],
    ['The train waits at the small station', 'train', 'slide-right', 'bob', 'slide-right-out'],
    ['Children carry baskets through the village', 'people', 'slide-left', 'bob', 'slide-left-out'],
    ['The letter waits on the wooden table', 'letter', 'rotate-in', 'sway', 'rotate-out'],
    ['A clock hangs above the classroom door', null, 'rotate-in', 'spin-slow', 'rotate-out'],
    ['The village market opens beside the river', 'market', 'rotate-in', 'bob', 'rotate-out'],
  ];
  for (const [caption, kind, ent, loop, exit] of cases) {
    const p = plan(caption, kind);
    assert.equal(p.subject.animation, ent, `${caption} entrance`);
    assert.equal(p.subject.loopAnimation, loop, `${caption} loop`);
    assert.equal(p.subject.exitAnimation, exit, `${caption} exit`);
    // Companions never copy the subject channel.
    assert.notEqual(p.relation.animation, p.subject.animation, `${caption} relation entrance`);
    assert.notEqual(p.relation.loopAnimation, p.subject.loopAnimation, `${caption} relation loop`);
    assert.notEqual(p.relation.exitAnimation, p.subject.exitAnimation, `${caption} relation exit`);
    assert.notEqual(p.tertiary.loopAnimation, p.subject.loopAnimation, `${caption} tertiary loop`);
    assert.notEqual(p.tertiary.loopAnimation, p.relation.loopAnimation, `${caption} tertiary/relation loop`);
  }
  // Same line, any index: same cast. No slot rotation.
  for (const i of [0, 1, 2, 5]) {
    const p = plan('The boat rests beside the wooden jetty', 'boat', i);
    assert.equal(`${p.subject.animation}/${p.subject.loopAnimation}/${p.subject.exitAnimation}`,
      'slide-up/float/slide-down-out', `index ${i} does not rotate the cast`);
  }
  // Denied direction: future sinking does not sink by nature.
  const future = plan('Tomorrow the boat will sink beneath the waves', 'boat');
  assert.notEqual(future.subject.exitAnimation, 'slide-down-out');
  // Denied channel: forest with no wind never sways anywhere.
  const forest = plan('The forest stood beside the quiet village', 'forest');
  assert.notEqual(forest.subject.loopAnimation, 'sway');
  assert.notEqual(forest.relation.loopAnimation, 'sway');
  assert.notEqual(forest.tertiary.loopAnimation, 'sway');
  // Grief stays quiet under kind casting.
  const grief = plan('She sat alone with her grief and tears in silence', null);
  assert.equal(grief.subject.animation, 'fade');
  assert.equal(grief.subject.loopAnimation, 'none');
  assert.equal(grief.subject.exitAnimation, 'fade-out');
});

test('owner verdict: companions move as what they are, not by slot', () => {
  // Live a9351b8: "Motion is same in every scene" — all of it.
  // Probe after subject kind-casting: relation loop float 9/16
  // scenes, tertiary sway 11/16, extra objects pure slot
  // rotation — the plan never learned the companion's kind.
  const plan = (caption: string, s: string, r: string, t: string) =>
    planSceneMotion({
      caption, meaning: extractMeaning(caption), subjectKind: s as never,
      relationKind: r as never, tertiaryKind: t as never,
      duration: 4, index: 1, seed: 7, accent: '#fff', hero: 'X',
      cueSec: 1, hasRelation: true, total: 16,
    });
  // Lighthouse companion shimmers/lifts; train companion bobs
  // through; letter companion turns — own nature, not complement.
  const a = plan('The boat waited near the harbour wall', 'boat', 'lighthouse', 'people');
  assert.equal(a.relation.animation, 'pop');
  assert.equal(a.relation.loopAnimation, 'shimmer');
  assert.equal(a.relation.exitAnimation, 'slide-up-out');
  assert.equal(a.tertiary.loopAnimation, 'bob');
  const b = plan('Women filled pots at the old well', 'well', 'train', 'letter');
  assert.equal(b.relation.loopAnimation, 'bob');
  assert.equal(b.relation.exitAnimation, 'slide-right-out');
  assert.notEqual(b.tertiary.loopAnimation, b.relation.loopAnimation);
  assert.notEqual(b.tertiary.loopAnimation, b.subject.loopAnimation);
  // Same subject, different companion kind = different motion.
  const c = plan('The boat waited near the harbour wall', 'boat', 'factory', 'people');
  assert.notEqual(c.relation.loopAnimation, a.relation.loopAnimation);
  // Extra-object cast (bridge 4th/5th layer) by own kind.
  assert.equal(companionMotionFor({ kind: 'candle' as never, caption: 'x' }).loopAnimation, 'shimmer');
  assert.equal(companionMotionFor({ kind: 'train' as never, caption: 'x' }).animation, 'slide-right');
  assert.equal(companionMotionFor({ kind: 'letter' as never, caption: 'x' }).exitAnimation, 'rotate-out');
  // Still line: companion stays quiet, no forced nature motion.
  const still = companionMotionFor({ kind: 'train' as never, caption: 'x', still: true });
  assert.equal(still.loopAnimation, 'none');
  assert.equal(still.animation, 'fade');
});

test('owner verdict: known kind casts its own nature, not a caption noun', () => {
  // Live a9351b8: "Motion is same in every scene" — all of it.
  // The library has 313 kinds, the nature table named 90; the
  // rest fell through to the caption scan, so a known object
  // inherited motion from an unrelated noun in its line: the
  // cobbler floated like water (river), the aurora settled
  // like a mountain, fireworks sank out, the balloon
  // shimmered like a building. Kind name casts first now.
  const cases: [string, string, string][] = [
    // kind, caption with a misleading other noun, nature
    ['cobbler', 'The cobbler repaired shoes by the river', 'living'],
    ['aurora', 'The aurora lit the mountain snow', 'light'],
    ['fireworks', 'Fireworks burst over the river', 'light'],
    ['balloon', 'The balloon drifted over the village', 'light'],
    ['bonsai', 'The bonsai sat beside the stone wall', 'plant'],
    ['coracle', 'The coracle crossed to the village', 'water'],
    ['quilt', 'The quilt covered the children', 'paper'],
    ['snowleopard', 'The snow leopard crossed the mountain', 'living'],
    ['millstone', 'The millstone ground rice in the village', 'rotating'],
    ['piano', 'The piano stood in the school hall', 'living'],
    // Person suffix beats material: builder/farmer is a person.
    ['dhowbuilder', 'The dhow builder worked by the sea', 'living'],
    ['kelpfarmer', 'The kelp farmer waded in the sea', 'living'],
    ['wheelwright', 'The wheelwright mended carts in the village', 'living'],
  ];
  for (const [kind, caption, nature] of cases)
    assert.equal(motionNatureOf(caption, kind as never), nature,
      `${kind} casts ${nature}, not the caption's other noun`);
  // The cast reaches the layer: fireworks lift away, never sink.
  const fw = companionMotionFor({ kind: 'fireworks' as never,
    caption: 'Fireworks burst over the river' });
  assert.equal(fw.exitAnimation, 'slide-up-out');
  assert.notEqual(fw.loopAnimation, 'float');
  // No kind: caption scan still casts (clock line unchanged).
  assert.equal(motionNatureOf('A clock hangs above the door', null), 'rotating');
  assert.equal(motionNatureOf('Something changed quietly', null), 'generic');
});

test('owner verdict: late cue entrance readable, easing cast by nature not one curve', async () => {
  const { fitEntranceDuration } = await import('./motionDirector');
  // Companion cued at 2.55s in a 4s scene used to snap in over
  // 0.18s because the 0.8s hold reserve crushed the entrance.
  const late = fitEntranceDuration(0.85, 2.55, 4, 0.53);
  assert.ok(late >= 0.45, `late entrance readable, not a snap: ${late}`);
  assert.ok(2.55 + late + 0.53 <= 4 - 0.18 + 1 / 60,
    `still fits with minimum hold: ${late}`);
  // Roomy window keeps the desired pace untouched; impossible
  // window keeps the floor.
  assert.equal(fitEntranceDuration(0.85, 0.15, 4, 0.5), 0.85);
  assert.ok(fitEntranceDuration(0.85, 3.9, 4, 0.5) >= 0.18);
  // Easing follows nature: water drifts in, travel decelerates,
  // light pops — not one ease-out curve on every object.
  const water = companionMotionFor({ kind: 'sea' as never,
    caption: 'The sea lay calm beside the village' });
  const vehicle = companionMotionFor({ kind: 'train' as never,
    caption: 'The train rolled past the station' });
  const light = companionMotionFor({ kind: 'candle' as never,
    caption: 'The candle glowed in the window' });
  assert.equal(water.easing, 'ease-in-out');
  assert.equal(vehicle.easing, 'ease-out');
  assert.equal(light.easing, 'spring');
  // Through the bridge: composed objects no longer all share
  // one easing, and no late companion entrance is a snap.
  const lines = [
    'The boat crossed the river toward the village',
    'The lighthouse stood beside the quiet harbour',
    'The farmer carried rice from the green field',
    'The train rolled past the small station',
    'The market filled with baskets of mangoes',
    'The old tree shaded the well near the road',
  ];
  const { scenes } = enhanceGeneratedScenes(lines.map(mk), '16:9');
  const objs = scenes.flatMap(s => s.elements.filter(e =>
    e.label.startsWith('Director subject visual')));
  assert.ok(new Set(objs.map(e => e.easing)).size >= 3,
    `easings vary: ${[...new Set(objs.map(e => e.easing))].join(',')}`);
  for (const e of objs)
    assert.ok((e.animDuration ?? 0) >= 0.3,
      `${e.label} entrance not a snap: ${e.animDuration}s at delay ${e.delay}`);
});
