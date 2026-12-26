import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enhanceGeneratedScenes } from './pulseBridge';
import { auditMotionSmoothness, backgroundEffectMotionFor, balanceCombinedMotion, capAutoSubjectScale, castGraphCurves, castLyricMotion, companionMotionFor, exitTimingFor, followThroughTracks, graphicElement, GRAPH_CURVES, heroRevealPlan, motionNatureOf, particleElement, planSceneMotion, reactingPeopleMotionFor, rebaseMotionTracks, settingFadeFor, reconcileExitWithTransition, repairMotionSpikes, storyMotionContexts } from './motionDirector';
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
  assert.ok(journey.operations.some(e => e.capability.includes('direction')),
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
  assert.ok(plan.operations.some(e => e.capability.includes('60fps audit')),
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
  assert.ok(climax.operations.some(e => e.capability === 'StoryMotion'),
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
  assert.ok(plan.operations.some(e => e.capability === 'MotionComposer hold'), 'hold cast, not silent');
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
  assert.ok(!short.operations.some(e => e.capability === 'MotionComposer hold'),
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
  assert.ok(long.operations.some(e => e.reason.includes('voice pause')),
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
  // Reconciled 2026-12-24 late (integration): emotion/intent now
  // set tempo, not direction — a building arrives as built
  // things do (slide-up) even on an urgent line; urgency lives
  // in the entrance pace. The old slide-left expectation was
  // the emotion-template cast the nature round removed.
  assert.equal(plan('Emergency, evacuate the building immediately').subject.animation,
    'slide-up', 'urgent building still arrives as built, emphasis answers after');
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
  assert.equal(carried.animation, 'rotate-in', 'gears arrive turning, tracks answer after');
  const plain = graphicElement('s1', {
    kind: 'gears', cue: 'gears', reason: 'test', loopAnimation: 'none',
  } as never, zone, 1, '#fff', '#000');
  assert.equal(plain.animation, 'rotate-in', 'unmoved graphic still arrives as what it is');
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

test('owner verdict: type cast follows nature inside the emotion family, not one template', () => {
  // Headline effect was a pure emotion template (joy=rise,
  // urgent=scale, question=focus) with identical 12px travel,
  // and the eyebrow always faded at 0.03/6 — typography moved
  // identically in every scene even after objects were cast
  // by nature. Emotion now sets the family, nature picks.
  const mk = (caption: string, kind: string | null) => planSceneMotion({
    caption, meaning: extractMeaning(caption),
    subjectKind: kind as never,
    duration: 4, index: 1, seed: 3, accent: '#8FE3FF',
    hero: 'River', cueSec: 1, hasRelation: true, total: 4,
  });
  const joyCaption = 'The children laughed and danced at the festival';
  const joyEffects = new Set(
    ['candle', 'mountain', 'train', 'letter', 'boat']
      .map(k => mk(joyCaption, k).headlineType.effect));
  assert.ok(joyEffects.size >= 4,
    `joy headline cast by nature, got ${[...joyEffects].join('/')}`);
  assert.equal(mk(joyCaption, 'candle').headlineType.effect, 'scale', 'joyful light scales up');
  assert.equal(mk(joyCaption, 'mountain').headlineType.effect, 'drop', 'joyful heavy settles');
  assert.equal(mk(joyCaption, 'letter').headlineType.effect, 'flip', 'joyful paper flips');
  const urgentCaption = 'Hurry, close the gate before the water comes';
  assert.equal(mk(urgentCaption, 'train').headlineType.effect, 'slide', 'urgent vehicle slides');
  assert.equal(mk(urgentCaption, 'boat').headlineType.effect, 'wipe', 'urgent water wipes');
  // Eyebrow: quiet nature reveal, grief keeps plain fade,
  // travel inside the gentle cap, stagger shaded per line.
  assert.equal(mk('The boat crossed the river at dawn', 'boat').eyebrowType.effect, 'wipe');
  assert.equal(mk('The letter arrived from the old house', 'letter').eyebrowType.effect, 'type');
  const sad = mk('She wept beside the empty chair all evening', 'boat');
  assert.equal(sad.headlineType.effect, 'fade', 'grief headline only fades');
  assert.equal(sad.eyebrowType.effect, 'fade', 'grief eyebrow only fades');
  for (const k of ['candle', 'mountain', 'train', 'letter', 'boat']) {
    const p = mk(joyCaption, k);
    assert.ok(p.headlineType.distance <= 12 && p.headlineType.distance >= 9,
      'headline travel gentle but shaded');
    assert.ok(p.eyebrowType.distance <= 6, 'eyebrow travel gentle');
  }
  const staggers = new Set([
    'The boat crossed the river past the lighthouse',
    'Farmers carried rice across the flooded field',
    'The old clock ticked above the quiet market',
    'Children ran toward the school gate laughing',
  ].map(c => mk(c, null).eyebrowType.stagger));
  assert.ok(staggers.size >= 3, 'eyebrow stagger shaded per line, not 0.03 forever');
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
  assert.ok(neutral.operations.some(e => e.capability === 'MotionComposer living motion'),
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
  assert.ok(!grief.operations.some(e => e.capability === 'MotionComposer living motion'),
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

test('owner verdict: physics weight follows the line, not one cast per mode', () => {
  // Probe: every physics mode had exactly one cast — a light
  // ball and a heavy stone bounced identically, a great bell
  // and a gently swinging small lamp shared one pendulum, a
  // dry leaf fell at a crashed iron gate's speed, trembling
  // hands shook like a violent quake. Motion same in every
  // scene, physics edition.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: true, total: 4,
  });
  const phys = (caption: string) => plan(caption).relation.physicsMotion!;
  const ball = phys('The light ball bounces over the garden wall');
  const stone = phys('The heavy stone bounces down the steps');
  assert.ok(ball.restitution > stone.restitution, 'light ball rebounds higher than heavy stone');
  assert.ok(ball.amplitude > stone.amplitude, 'light ball travels further');
  const bell = phys('The great bell swings above the market gate');
  const lamp = phys('The small lamp swings gently in the breeze');
  assert.ok(bell.speed < lamp.speed, 'great bell swings slower than small lamp');
  assert.ok(bell.angle > lamp.angle, 'great bell swings wider');
  const leaf = phys('The dry leaf fell slowly to the ground');
  const gate = phys('The iron gate crashed down onto the road');
  assert.ok(leaf.speed < gate.speed, 'leaf drifts down, gate crashes down');
  assert.ok(gate.restitution < leaf.restitution, 'crashed gate stays down');
  const hands = phys('Her hands tremble as she opens the letter');
  const house = phys('The whole house shook violently in the quake');
  assert.ok(hands.amplitude < house.amplitude, 'tremble is smaller than a violent shake');
  const moon = phys('The moon orbits the earth every month');
  const satellite = phys('The tiny satellite orbits the planet');
  assert.ok(moon.speed < satellite.speed, 'moon orbits slower than a tiny satellite');
  // Explicit weight outranks the thing's usual nature.
  const smallBell = phys('The small bell swings above the door');
  assert.ok(smallBell.speed > bell.speed, 'small bell swings quicker than the great bell');
  // Negated intensity does not cast heavy.
  const notHeavy = phys('The ball bounces, not heavily, over the wall');
  assert.ok(notHeavy.restitution > stone.restitution, 'not heavily is not a heavy cast');
  // Neutral lines shade by seed: neighbours differ, the same
  // line rebuilt keeps its cast.
  const a = phys('The children jump and laugh in the yard');
  const b = phys('The farmers jump across the narrow ditch');
  assert.notDeepEqual(a, b, 'neutral bounce scenes do not share one tempo');
  assert.deepEqual(phys('The children jump and laugh in the yard'), a,
    'same line rebuilds with the same cast');
  // Asserted-action gate unchanged.
  assert.equal(plan('The ball did not fall, it rolled across the floor').relation.physicsMotion,
    undefined, 'negated fall still casts no physics');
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
  const presetOf = (c: string) => plan(c).operations
    .find(e => e.capability === 'MotionPresetLibrary')?.reason ?? '';
  // Back and forth now carries its own swing tracks (see
  // assertedOscillation), so the rotation preset stands
  // down instead of stacking a second tilt on the swing.
  assert.match(plan('The swing went back and forth over the garden')
    .operations.map(e => e.reason).join(' '), /back-forth swings/);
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
    // No bob track under the loop: y is flat, or the
    // opened market's small monotonic hinge lift.
    assert.ok(mono(ys) && Math.max(...ys.map(Math.abs)) < 0.2,
      `${caption}: no bob track under the loop ${ys}`);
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
    // Opens swings in and stays open (hinge cast): the
    // leave fades where it stands, never rotating back
    // out as if closing again.
    ['The village market opens beside the river', 'market', 'rotate-in', 'bob', 'fade-out'],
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

test('owner verdict: late entrance keeps its cast pace, no 0.45s plateau or cliff', async () => {
  const { fitEntranceDuration } = await import('./motionDirector');
  // Probe: the old budget capped every late entrance at
  // exactly 0.45s — desired 0.55s (quick light) and 1.15s
  // (slow heavy) arrived identically — and cliffed 0.67s ->
  // 0.45s when the cue moved 2.05s -> 2.3s in a 4s scene.
  const at = (desired: number, delay: number) =>
    fitEntranceDuration(desired, delay, 4, 0.48);
  // Cast ordering survives a scarce window: slower desired
  // pace still arrives slower, at every late cue.
  for (const delay of [2.3, 2.5, 2.55, 2.8]) {
    const quick = at(0.55, delay), mid = at(0.85, delay), slow = at(1.15, delay);
    assert.ok(quick < mid && mid < slow,
      `delay ${delay}: quick ${quick} < mid ${mid} < slow ${slow}`);
    // A real hold remains after the arrival.
    assert.ok(4 - delay - slow - 0.48 >= 0.18,
      `delay ${delay}: hold kept after slow arrival`);
  }
  // No cliff: cueing later shrinks the entrance smoothly,
  // never by more than the cue itself moved.
  let prev = at(0.85, 1.8);
  for (let delay = 1.9; delay <= 2.91; delay += 0.1) {
    const cur = at(0.85, delay);
    assert.ok(cur <= prev + 1 / 60 && prev - cur <= 0.1 + 1 / 60,
      `delay ${delay.toFixed(1)}: ${prev} -> ${cur} is a cliff`);
    prev = cur;
  }
  // Desired pace is never inflated; roomy window untouched;
  // impossible window keeps the floor.
  assert.equal(at(0.35, 2.55), 0.35);
  assert.equal(fitEntranceDuration(0.85, 0.15, 4, 0.5), 0.85);
  assert.ok(fitEntranceDuration(0.85, 3.9, 4, 0.5) >= 0.18);
});

test('owner verdict: companion second choice follows its nature, not one fallback', () => {
  // Live a9351b8: "Motion is same in every scene" — all of it.
  // Probe 2026-12-24 late: when the subject already used the
  // companion's nature entrance/exit (boat + forest both
  // slide-up, candle + lighthouse both pop), the companion
  // fell back to ONE fixed list for every kind — 9 of 10 kinds
  // arrived slide-left and left slide-left-out, whatever they
  // were. The complement answer is cast by nature too.
  const kinds = ['boat', 'forest', 'village', 'people', 'candle',
    'train', 'letter', 'everest', 'factory', 'clockwork'];
  const seconds = kinds.map(kind => {
    const base = companionMotionFor({ kind: kind as never, caption: 'x' });
    const second = companionMotionFor({ kind: kind as never, caption: 'x',
      avoidEntrance: [base.animation], avoidLoop: [base.loopAnimation],
      avoidExit: [base.exitAnimation] });
    // Never a copy of the taken channel, on any channel.
    assert.notEqual(second.animation, base.animation, `${kind} entrance`);
    assert.notEqual(second.loopAnimation, base.loopAnimation, `${kind} loop`);
    assert.notEqual(second.exitAnimation, base.exitAnimation, `${kind} exit`);
    return second;
  });
  assert.ok(new Set(seconds.map(s => s.animation)).size >= 5,
    `second entrances vary by nature: ${seconds.map(s => s.animation).join(',')}`);
  assert.ok(new Set(seconds.map(s => s.exitAnimation)).size >= 4,
    `second exits vary by nature: ${seconds.map(s => s.exitAnimation).join(',')}`);
  assert.ok(seconds.filter(s => s.animation === 'slide-left').length <= 2,
    'slide-left is no longer the universal companion answer');
  // Nature second choices read as the thing itself.
  const secondOf = (kind: string) => {
    const base = companionMotionFor({ kind: kind as never, caption: 'x' });
    return companionMotionFor({ kind: kind as never, caption: 'x',
      avoidEntrance: [base.animation], avoidExit: [base.exitAnimation] });
  };
  assert.equal(secondOf('boat').animation, 'slide-right'); // water drifts in sideways
  assert.equal(secondOf('candle').animation, 'slide-up'); // light rises
  assert.equal(secondOf('candle').exitAnimation, 'fade-out'); // light dies in place
  assert.equal(secondOf('letter').animation, 'slide-down'); // page drops
  // Heavy never bobs, even as a third loop channel.
  const heavy = companionMotionFor({ kind: 'everest' as never, caption: 'x',
    avoidLoop: ['pulse', 'shimmer'] });
  assert.notEqual(heavy.loopAnimation, 'bob');
  // Denied direction removed from the whole list, not only
  // swapped at the head: tomorrow's sinking never sinks out
  // through the fallback either.
  const future = companionMotionFor({ kind: 'boat' as never,
    caption: 'Tomorrow the boat will sink beneath the waves',
    avoidExit: ['slide-right-out', 'fade-out', 'rotate-out'] });
  assert.notEqual(future.exitAnimation, 'slide-down-out');
  // Through the plan: subject boat slide-up, relation forest
  // (also slide-up by nature) answers as a plant, not slide-left.
  const p = planSceneMotion({
    caption: 'The boat rests beside the green forest',
    meaning: extractMeaning('The boat rests beside the green forest'),
    subjectKind: 'boat' as never, relationKind: 'forest' as never,
    duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'Boat',
    cueSec: 1, hasRelation: true, total: 12,
  });
  assert.equal(p.subject.animation, 'slide-up');
  assert.equal(p.relation.animation, 'rotate-in');
});

test('owner verdict: reacting people and atmosphere move as what they are, not one copied cast', () => {
  // Reaction cast follows the named reaction.
  assert.equal(reactingPeopleMotionFor({ caption: 'The crowd cheered for the boat' }).animation, 'pop');
  assert.equal(reactingPeopleMotionFor({ caption: 'Children laughed at the kite' }).animation, 'bounce-in');
  const grief = reactingPeopleMotionFor({ caption: 'The village wept for the lost ferry' });
  assert.equal(grief.animation, 'fade');
  assert.equal(grief.loopAnimation, 'sway');
  assert.ok(grief.loopSpeed < 0.4, 'grief sways slowly, no cheer bob');
  assert.equal(reactingPeopleMotionFor({ caption: 'Neighbours gathered round the well' }).animation, 'slide-left');
  // No channel copies the subject's, and speeds/durations are
  // the people's own line shade, not one constant.
  const lines = ['The crowd cheered when the boat came home',
    'The market cheered for the new bridge',
    'The team cheered at the station gate',
    'The whole village cheered for the harvest'];
  const casts = lines.map(caption => reactingPeopleMotionFor({
    caption, avoidEntrance: ['pop'], avoidLoop: ['bob'],
    avoidExit: ['slide-left-out'] }));
  assert.ok(casts.every(c => c.animation !== 'pop' && c.loopAnimation !== 'bob'
    && c.exitAnimation !== 'slide-left-out'), 'subject channels never copied');
  const speeds = lines.map(caption =>
    reactingPeopleMotionFor({ caption }).loopSpeed);
  assert.ok(new Set(speeds).size >= 3, `people speed shaded per line: ${speeds}`);
  // Atmosphere establishes by kind: rain quick, snow slow,
  // sparks fastest; same kind shaded by seed, layer never travels.
  const mkP = (kind: string, seed: number) => particleElement('s',
    { kind, count: 50, speed: 1, size: 2, seed, color: '#ffffff' } as never, 0.2);
  assert.ok(mkP('rain', 3).animDuration! < 0.85);
  assert.ok(mkP('snow', 3).animDuration! > 1.25);
  assert.ok(mkP('sparks', 3).animDuration! < mkP('dust', 3).animDuration!);
  assert.notEqual(mkP('rain', 3).animDuration, mkP('rain', 97).animDuration);
  assert.equal(mkP('rain', 3).animation, 'fade');
  // Through the bridge: reacting people no longer pop/bob at
  // the subject's speed with the subject's exit in every scene.
  const { scenes } = enhanceGeneratedScenes([
    'The crowd cheered when the boat reached the shore',
    'Children laughed as the kite climbed over the village',
    'Rain fell over the river and the fields',
    'Snow drifted over the mountain village',
  ].map(mk));
  const people = scenes.flatMap(s => s.elements)
    .filter(e => /People reacting/.test(e.label));
  assert.ok(people.length >= 2, 'reacting people composed');
  assert.ok(new Set(people.map(e => e.animation)).size >= 2,
    `people entrances vary: ${people.map(e => e.animation)}`);
  const parts = scenes.flatMap(s => s.elements)
    .filter(e => e.label === 'Director particles');
  assert.ok(parts.length >= 2, 'atmosphere composed');
  assert.ok(new Set(parts.map(e => e.animDuration)).size >= 2
    && new Set(parts.map(e => e.delay)).size >= 2,
    `atmosphere timing varies: ${parts.map(e => `${e.delay}/${e.animDuration}`)}`);
});

test('owner verdict: tempo cast by nature, not one metronome under varied directions', () => {
  // Live a9351b8: "Motion is same in every scene" — all of it.
  // Probe 2026-12-24 late: same caption, ten kinds — the
  // candle's pop and the mountain's settle took the identical
  // 0.817s, every loop breathed at the identical 0.5, every
  // exit the identical 0.383s. Kind casting varied direction
  // and channel; tempo was still one metronome. Weight is
  // tempo: light quick and lively, heavy slow, place slow to
  // establish, travel keeps moving.
  const caption = 'Something waits in the quiet place';
  const planFor = (kind: string, relationKind = 'forest', tertiaryKind = 'village') =>
    planSceneMotion({
      caption, meaning: extractMeaning(caption),
      subjectKind: kind as never, relationKind: relationKind as never,
      tertiaryKind: tertiaryKind as never,
      duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'X',
      cueSec: 1, hasRelation: true, total: 12,
    });
  const kinds = ['boat', 'candle', 'everest', 'train', 'people',
    'forest', 'letter', 'clockwork', 'factory', 'village'];
  const plans = kinds.map(k => planFor(k));
  assert.ok(new Set(plans.map(p => p.subject.entranceDuration)).size >= 8,
    `entrance tempo varies by nature: ${plans.map(p => p.subject.entranceDuration)}`);
  assert.ok(new Set(plans.map(p => p.subject.loopSpeed)).size >= 8,
    `loop tempo varies by nature: ${plans.map(p => p.subject.loopSpeed)}`);
  assert.ok(new Set(plans.map(p => p.subject.exitDuration)).size >= 5,
    `exit tempo varies by nature: ${plans.map(p => p.subject.exitDuration)}`);
  // Weight reads correctly, all inside the calm breath budget.
  const candle = planFor('candle').subject;
  const mountain = planFor('everest').subject;
  assert.ok(candle.entranceDuration < mountain.entranceDuration - 0.2,
    'light arrives quicker than weight settles');
  assert.ok(mountain.loopSpeed < candle.loopSpeed - 0.15,
    'mountain breathes slower than candle shimmers');
  assert.ok(mountain.exitDuration > candle.exitDuration,
    'weight sinks out slower than light lifts away');
  assert.ok(plans.every(p => p.subject.loopSpeed <= 0.62
    && p.relation.loopSpeed <= 0.62 && p.tertiary.loopSpeed <= 0.62),
    'lively natures stay a breath, never a jiggle');
  assert.ok(plans.every(p => p.subject.entranceDuration >= 0.45),
    'quick natures still arrive readably, no snap');
  // Companion tempo is the COMPANION's nature, not the
  // subject's: a lighthouse beside a boat breathes as light,
  // a forest beside a mountain as a plant.
  const lightRel = planFor('boat', 'lighthouse').relation;
  const plantRel = planFor('everest', 'forest').relation;
  assert.ok(lightRel.loopSpeed > plantRel.loopSpeed + 0.08,
    `relation tempo own nature: light ${lightRel.loopSpeed} vs plant ${plantRel.loopSpeed}`);
  assert.ok(lightRel.entranceDuration < plantRel.entranceDuration,
    'relation arrival tempo own nature');
  // Tertiary and extra-object tempo factors come from their
  // own kind too (companionMotionFor carries them).
  const heavyThird = planFor('boat', 'forest', 'everest').tertiary;
  const lightThird = planFor('boat', 'forest', 'candle').tertiary;
  assert.ok(heavyThird.loopSpeed < lightThird.loopSpeed,
    'tertiary tempo own nature, not one constant factor');
  assert.ok(companionMotionFor({ kind: 'candle' as never, caption }).loopFactor
    > companionMotionFor({ kind: 'everest' as never, caption }).loopFactor);
  // Earned loop keeps its own pace exactly; grief timing
  // stays exact and unshaded by nature tempo.
  const swim = planSceneMotion({
    caption: 'The diver swam beneath the quiet waves',
    meaning: extractMeaning('The diver swam beneath the quiet waves'),
    subjectKind: 'diver' as never, duration: 4, index: 1, seed: 5,
    accent: '#fff', hero: 'Diver', cueSec: 1, hasRelation: false, total: 12,
  });
  assert.ok(swim.subject.loopSpeed > 0.62, 'earned float keeps pace');
  const grief = (kind: string) => planSceneMotion({
    caption: 'The village was weeping for the lost ferry',
    meaning: extractMeaning('The village was weeping for the lost ferry'),
    subjectKind: kind as never, duration: 4, index: 1, seed: 5,
    accent: '#fff', hero: 'Village', cueSec: 1, hasRelation: true, total: 12,
  });
  assert.equal(grief('candle').subject.entranceDuration,
    grief('everest').subject.entranceDuration,
    'grief entrance timing exact, nature tempo does not shade stillness');
});

test('owner verdict: graphic layer arrives as what it is, not one slide-up', () => {
  // Probe: all 22 graphic kinds entered slide-up/ease-out/0.8s
  // at speed 1, intensity 0.9 — the mechanism layer was the
  // last metronome cast ("motion is same in every scene").
  const zone = { x: 50, y: 40, width: 46, height: 44 };
  const el = (kind: string, scene = 'scene-7', extra: object = {}) =>
    graphicElement(scene, { kind, cue: kind, reason: 'test',
      loopAnimation: 'none', ...extra } as never, zone, 1.2, '#fff', '#000');
  const kinds = ['orbit', 'atom', 'dna', 'heart', 'network', 'chip',
    'battery', 'gears', 'radar', 'wave', 'rocket', 'turbine', 'solar',
    'water-cycle', 'traffic', 'pipeline', 'scale', 'coins', 'factory',
    'forest', 'dm-compare', 'gm-highlight'];
  const cast = kinds.map(k => el(k));
  assert.ok(new Set(cast.map(e => e.animation)).size >= 5,
    `entrance cast by kind: ${cast.map(e => e.animation)}`);
  assert.ok(new Set(cast.map(e => e.easing)).size >= 3, 'easing cast by kind');
  assert.ok(new Set(cast.map(e => e.animDuration)).size >= 10,
    'entrance tempo shaded, not one 0.8s');
  assert.equal(el('gears').animation, 'rotate-in', 'rotating turns in');
  assert.equal(el('traffic').animation, 'slide-right', 'flow travels sideways');
  assert.equal(el('heart').animation, 'pop', 'pulse pops');
  assert.equal(el('forest').animation, 'fade', 'forest loss fades quiet');
  assert.equal(el('dm-compare').graphicSpeed, 1, 'data keeps own-duration sync');
  assert.equal(el('gm-highlight').graphicSpeed, 1, 'geo keeps own-duration sync');
  // Same kind, neighbouring scenes: tempo never identical twice.
  const scenes = ['scene-1', 'scene-2', 'scene-3', 'scene-4']
    .map(s => el('gears', s));
  assert.ok(new Set(scenes.map(e => e.animDuration)).size >= 3,
    'same graphic, different scene tempo');
  assert.ok(new Set(scenes.map(e => e.graphicSpeed)).size >= 3,
    'mechanism speed shaded per scene');
  assert.ok(cast.every(e => (e.animDuration ?? 0) >= 0.5
    && (e.animDuration ?? 9) <= 1.1), 'arrivals stay calm and readable');
  // Physics still owns the move: clean fade, no stacked gesture.
  const phys = el('gears', 'scene-7', { physicsMotion: { kind: 'gravity' } });
  assert.equal(phys.animation, 'fade', 'physics graphic fades, one carrying move');
});

test('owner verdict: graphic layer leaves as what it is, not the relation exit', () => {
  // Probe 2026-12-24 late: entrance nature-cast, yet every
  // graphic kind copied the relation exit whole (slide-down-out
  // in the identical 0.467s) — orbit, traffic, heart, forest
  // all left as the companion object.
  const zone = { x: 50, y: 40, width: 46, height: 44 };
  const el = (kind: string, scene = 'scene-7', extra: object = {},
    exitSec = 0.467, exitAnimation = 'slide-down-out') =>
    graphicElement(scene, { kind, cue: kind, reason: 'test',
      loopAnimation: 'none', ...extra } as never, zone, 1.2,
      '#fff', '#000', exitSec, exitAnimation as never);
  assert.equal(el('orbit').exitAnimation, 'rotate-out', 'rotating turns out');
  assert.equal(el('traffic').exitAnimation, 'slide-right-out', 'flow continues sideways');
  assert.equal(el('heart').exitAnimation, 'slide-up-out', 'pulse lifts out');
  assert.equal(el('wave').exitAnimation, 'slide-down-out', 'wave settles down');
  assert.equal(el('forest').exitAnimation, 'fade-out', 'forest loss fades quiet');
  assert.equal(el('dm-compare').exitAnimation, 'slide-down-out', 'data bars sink');
  const kinds = ['orbit', 'network', 'heart', 'rocket', 'forest',
    'dm-compare', 'gm-highlight', 'coins'];
  const cast = kinds.map(k => el(k));
  assert.ok(new Set(cast.map(e => e.exitAnimation)).size >= 4,
    `exit cast by kind: ${cast.map(e => e.exitAnimation)}`);
  assert.ok(new Set(cast.map(e => e.exitDuration)).size >= 4,
    'exit tempo shaded, not one copied 0.467s');
  assert.ok(cast.every(e => (e.exitDuration ?? 0) >= 0.24
    && (e.exitDuration ?? 9) <= 0.467 * 1.3 + 0.02),
    'exits stay inside the cast budget');
  // Physics keeps one carrying move out too; a frame-carrying
  // transition still holds the graphic to the cut.
  const phys = el('gears', 'scene-7', { physicsMotion: { kind: 'gravity' } });
  assert.equal(phys.exitAnimation, 'fade-out', 'physics graphic fades out');
  const held = el('orbit', 'scene-7', {}, 0.467, 'none');
  assert.equal(held.exitAnimation, 'none', 'transition carries the graphic');
  assert.equal(held.exitDuration, 0.467, 'held exit window untouched');
});

test('owner verdict: graphic emotion sets tempo and quietness, nature keeps direction', () => {
  // Probe 2026-12-24 late: the graphic layer never heard the
  // line's emotion — gears in a grief scene rotated in/out at
  // full mechanism speed, a heart in a death line popped
  // spring and lifted out, while every object around it
  // faded and held still.
  const zone = { x: 50, y: 40, width: 46, height: 44 };
  const el = (kind: string, emotion?: string) =>
    graphicElement('scene-7', { kind, cue: kind, reason: 'test',
      loopAnimation: 'none' } as never, zone, 1.2,
      '#fff', '#000', 0.467, 'slide-down-out' as never,
      emotion as never);
  for (const kind of ['gears', 'heart', 'traffic', 'rocket']) {
    const grief = el(kind, 'sad');
    assert.equal(grief.animation, 'fade', `${kind} grief fades in, no gesture`);
    assert.equal(grief.exitAnimation, 'fade-out', `${kind} grief fades out`);
    assert.ok((grief.graphicSpeed ?? 9) < el(kind).graphicSpeed!,
      `${kind} mechanism slows in grief`);
    assert.ok((grief.graphicIntensity ?? 9) < el(kind).graphicIntensity!,
      `${kind} mechanism dims in grief`);
    assert.ok((grief.animDuration ?? 0) > (el(kind).animDuration ?? 9),
      `${kind} arrival slower in grief`);
  }
  assert.equal(el('heart', 'fear').animation, 'fade', 'fear heart does not pop');
  // Joy/urgency shade pace up but direction stays the kind's.
  assert.equal(el('traffic', 'joy').animation, 'slide-right', 'joy flow still travels');
  assert.equal(el('heart', 'joy').animation, 'pop', 'joy pulse still pops');
  assert.ok((el('gears', 'joy').graphicSpeed ?? 0) > (el('gears').graphicSpeed ?? 9),
    'joy mechanism livelier');
  assert.ok((el('gears', 'urgent').animDuration ?? 9) < (el('gears').animDuration ?? 0),
    'urgent arrival quicker');
  // Calm is the nature cast alone, unchanged; data keeps sync.
  assert.equal(el('gears', 'calm').animation, el('gears').animation);
  assert.equal(el('gears', 'calm').graphicSpeed, el('gears').graphicSpeed);
  assert.equal(el('dm-compare', 'sad').graphicSpeed, 1, 'data sync kept in grief');
  assert.equal(el('gm-highlight', 'sad').graphicSpeed, 1, 'geo sync kept in grief');
});

test('owner verdict: emotion and question set tempo, not one entrance for every kind', () => {
  // Probe 2026-12-24 late: kind casting existed only on calm
  // lines. Joy and question made EVERY kind pop/spring and joy
  // sent every kind slide-right-out; urgency made every kind
  // slide-left in and fade out — an emotional video was the
  // same motion in every scene again. Emotion/intent now set
  // tempo (pace/window); direction stays the object's own.
  const kinds = ['sea', 'candle', 'everest', 'train', 'people',
    'forest', 'letter', 'clockwork', 'factory', 'village'];
  const planFor = (caption: string, kind: string | null) =>
    planSceneMotion({
      caption, meaning: extractMeaning(caption),
      subjectKind: kind as never, relationKind: 'forest' as never,
      tertiaryKind: 'letter' as never,
      duration: 4, index: 1, seed: 5, accent: '#fff', hero: 'X',
      cueSec: 1, hasRelation: true, total: 12,
    });
  for (const caption of [
    'Happy celebration and joyful festival light',
    'Hurry quickly, the urgent deadline is here',
    'Why is this here?',
  ]) {
    const plans = kinds.map(k => planFor(caption, k));
    assert.ok(new Set(plans.map(p => p.subject.animation)).size >= 5,
      `${caption}: entrance cast by kind, got ${plans.map(p => p.subject.animation)}`);
    assert.ok(new Set(plans.map(p => p.subject.exitAnimation)).size >= 5,
      `${caption}: exit cast by kind, got ${plans.map(p => p.subject.exitAnimation)}`);
    assert.ok(plans.filter(p => p.subject.animation === 'pop').length <= 2,
      `${caption}: pop is light's arrival, not every object's`);
  }
  // The object keeps its own gesture under feeling.
  const joy = 'Happy celebration and joyful festival light';
  assert.equal(planFor(joy, 'train').subject.animation, 'slide-right',
    'joyful train still travels in');
  assert.equal(planFor(joy, 'everest').subject.animation, 'slide-down',
    'joyful mountain still settles, never pops');
  assert.equal(planFor(joy, 'letter').subject.exitAnimation, 'rotate-out',
    'joyful letter still turns away');
  assert.equal(planFor('Why is this here?', 'letter').subject.animation,
    'rotate-in', 'questioned letter still turns; type asks');
  assert.equal(planFor('Hurry quickly, the urgent deadline is here', 'candle')
    .subject.animation, 'pop', 'urgent candle still pops as light');
  // Tempo still carries the feeling: urgent leaves faster
  // than joy, joy faster than calm, same kind throughout.
  const urgentExit = planFor('Hurry quickly, the urgent deadline is here', 'train')
    .subject.exitDuration;
  const joyExit = planFor(joy, 'train').subject.exitDuration;
  const calmExit = planFor('The quiet scene rests in soft light', 'train')
    .subject.exitDuration;
  assert.ok(urgentExit < joyExit && joyExit <= calmExit,
    `feeling in tempo: urgent ${urgentExit} joy ${joyExit} calm ${calmExit}`);
  // Abstract line has no nature: feeling still casts it, and
  // grief/fear stillness is untouched.
  assert.equal(planFor('Happy celebration dance festival joy and laughter', null)
    .subject.animation, 'pop', 'abstract joy pops');
  assert.equal(planFor('The village was weeping for the lost ferry', 'train')
    .subject.animation, 'fade', 'grief still fades, nature does not force');
});

test('owner verdict: background effect moves only when atmosphere earns it', () => {
  // Probe of 12 enhanced scenes: the pattern effect floated
  // at exactly 0.35 in every scene — market, factory, train,
  // grief — the same whole-frame drift whatever the line
  // said. Her rule: background never moves, an effect over
  // it only if needed. Atmosphere earns the drift; a place,
  // machine or people line keeps the effect still and the
  // separate objects carry the life.
  assert.equal(backgroundEffectMotionFor(
    'The market opened and women sold mangoes', 'market' as never).loopAnimation,
    'none', 'market line: effect still');
  assert.equal(backgroundEffectMotionFor(
    'The factory chimney smoked above the town', 'factory' as never).loopAnimation,
    'float', 'present smoke air drifts slow');
  assert.equal(backgroundEffectMotionFor(
    'Workers repaired the bridge in the morning', 'bridge' as never).loopAnimation,
    'none', 'no atmosphere named: effect still');
  assert.equal(backgroundEffectMotionFor(
    'The ferry crossed the river at dawn', 'boat' as never).loopAnimation,
    'float', 'present river floats');
  assert.equal(backgroundEffectMotionFor(
    'A candle burned in the window', 'candle' as never).loopAnimation,
    'shimmer', 'present light shimmers');
  assert.equal(backgroundEffectMotionFor(
    'Birds flew over the forest toward the hills', 'bird' as never).loopAnimation,
    'sway', 'present leaves sway');
  assert.equal(backgroundEffectMotionFor(
    'No rain fell and the river dried', 'rain' as never).loopAnimation,
    'none', 'denied atmosphere never drifts, kind does not resurrect it');
  assert.equal(backgroundEffectMotionFor(
    'The river carried her away forever', 'boat' as never, 'sad').loopAnimation,
    'none', 'grief effect still');
  const speeds = new Set([
    'The ferry crossed the river at dawn',
    'Rain filled the field and the stream rose',
    'The sea wind pushed waves to the shore',
    'Monsoon water covered the village lane',
  ].map(c => backgroundEffectMotionFor(c).loopSpeed));
  assert.ok(speeds.size > 1, `effect speed shades per line: ${[...speeds]}`);
  // The bridge itself: effect still on a market scene,
  // drifting only where the line earns it.
  const { scenes: out } = enhanceGeneratedScenes([
    mk('The market opened and women sold mangoes and cloth', 0),
    mk('The ferry crossed the river past the lighthouse', 1),
    mk('Children walked to school along the village lane', 2),
  ] as never, '16:9');
  const fx = out.map(s => s.elements.find(
    e => e.label === 'Director background effect v11'));
  assert.equal(fx[0]?.loopAnimation, 'none', 'bridge market effect still');
  assert.equal(fx[1]?.loopAnimation, 'float', 'bridge river effect drifts');
  assert.equal(fx[2]?.loopAnimation, 'none', 'bridge school effect still');
});

test('owner verdict: lyric cast follows the line inside the emotion family, not one template', () => {
  // Probe 2026-12-24 late: a calm song cast float/serif at
  // speed 0.91, intensity 1 on EVERY line (layouts only
  // alternating romance/poetry); a joyful song cast impact
  // poster/baseline at identical tempo throughout — the song
  // form of "motion is same in every scene". Emotion sets the
  // family/tempo band; the thing the line names picks the
  // layout/animation inside it, tempo shaded per line.
  const castSong = (lines: string[]) => {
    let previousLayout: never;
    return lines.map((caption, index) => {
      const r = castLyricMotion({ caption,
        meaning: extractMeaning(caption), index, previousLayout });
      previousLayout = r.settings.layout as never;
      return r.settings;
    });
  };
  const calm = castSong([
    'Tonight the river carries my name away',
    'Your letter waits beside the quiet window',
    'The village road remembers our slow footsteps',
    'A candle burns for you in winter',
    'The train is leaving through the morning mist',
    'The old tree leans over the still pond',
  ]);
  assert.ok(new Set(calm.map(s => s.animation)).size >= 4,
    `calm animations cast by line: ${calm.map(s => s.animation)}`);
  assert.ok(new Set(calm.map(s => s.layout)).size >= 5,
    `calm layouts cast by line: ${calm.map(s => s.layout)}`);
  assert.ok(new Set(calm.map(s => s.speed)).size >= 4, 'calm tempo shaded per line');
  assert.ok(new Set(calm.map(s => s.intensity)).size >= 4, 'calm intensity shaded per line');
  assert.equal(calm[0].animation, 'float', 'river line arcs and floats');
  assert.equal(calm[1].layout, 'book', 'letter line reads like a book page');
  assert.equal(calm[4].animation, 'slide', 'train line slides like a ribbon');
  for (let i = 1; i < calm.length; i++)
    assert.notEqual(calm[i].layout, calm[i - 1].layout, 'never same layout twice running');
  const joy = castSong([
    'Dance with me under the festival lights tonight',
    'Happy hearts are singing in the bright market',
    'We celebrate together with laughter and drums',
    'Joyful colours fly above the dancing crowd',
  ]);
  assert.ok(new Set(joy.map(s => s.layout)).size >= 3,
    `joy layouts cast by line: ${joy.map(s => s.layout)}`);
  assert.ok(joy.some(s => s.animation !== 'impact'),
    'joy is not impact on every line');
  assert.ok(joy.every(s => (s.intensity ?? 0) >= 1.1 && (s.intensity ?? 9) <= 1.4),
    'joy intensity stays in its band');
  // Grief stays restrained and in its serif family whatever
  // the line names; fear never casts blur.
  const sad = castSong([
    'Grief and tears beside the river tonight',
    'A candle fades beside your empty chair',
    'Tears fall for you beside the candle',
  ]);
  assert.ok(sad.every(s => (s.intensity ?? 9) <= 0.8), 'grief intensity restrained');
  assert.ok(sad.every(s => ['nostalgia', 'book', 'poetry', 'romance'].includes(s.layout ?? '')),
    `grief layouts stay in family: ${sad.map(s => s.layout)}`);
  const fear = castLyricMotion({
    caption: 'I am afraid of the dark and the silence tonight', index: 1,
    meaning: extractMeaning('I am afraid of the dark and the silence tonight') });
  assert.notEqual(fear.settings.animation, 'blur', 'fear never blur (owner verdict)');
  // Short/long/question shapes keep their reading rules.
  const short = castLyricMotion({ caption: 'Stay with me', index: 0,
    meaning: extractMeaning('Stay with me') });
  assert.ok(['centerpiece', 'spotlight'].includes(short.settings.layout ?? ''));
  const long = castLyricMotion({ index: 0,
    caption: 'the train carries every letter through the village toward the morning river',
    meaning: extractMeaning('the train carries every letter through the village toward the morning river') });
  assert.ok(['two-column', 'split'].includes(long.settings.layout ?? ''),
    'long line never squeezed');
  // Same line rebuilt: same cast (no random reshuffle).
  const again = castLyricMotion({ caption: 'Tonight the river carries my name away',
    meaning: extractMeaning('Tonight the river carries my name away'), index: 9 });
  assert.equal(again.settings.layout, calm[0].layout);
  assert.equal(again.settings.animation, calm[0].animation);
  assert.equal(again.settings.speed, calm[0].speed);
});

test('owner verdict: atmosphere intensity follows the line, not one cast per kind', () => {
  // Probe 2026-12-24 late: gentle rain, a violent storm,
  // light snow, a blizzard and thick fog all cast the
  // identical particle count/speed/size (rain pinned at the
  // low-tier cap 50, speed 1) — the atmosphere moved the
  // same whatever the line said, the weather form of
  // "motion is same in every scene".
  const particles = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'Rain',
    cueSec: 1, hasRelation: true, total: 4,
  }).particles;
  const gentle = particles('A gentle rain fell over the quiet village')!;
  const storm = particles('A violent storm lashed the harbour with rain')!;
  assert.equal(gentle.kind, 'rain'); assert.equal(storm.kind, 'rain');
  assert.ok(gentle.count < storm.count,
    `gentle rain thinner than storm: ${gentle.count} vs ${storm.count}`);
  assert.ok(gentle.speed < storm.speed, 'gentle rain slower than storm');
  assert.ok(gentle.size < storm.size, 'gentle rain finer than storm');
  assert.ok(storm.count <= 50, 'heavy stays inside the low-tier cap');
  const lightSnow = particles('Light snow dusted the rooftops')!;
  const blizzard = particles('A blizzard buried the mountain road')!;
  assert.equal(blizzard.kind, 'snow', 'blizzard itself casts snow');
  assert.ok(lightSnow.count < blizzard.count && lightSnow.speed < blizzard.speed,
    'light snow thinner and slower than blizzard');
  const drizzle = particles('A fine drizzle wet the lane')!;
  assert.equal(drizzle.kind, 'rain', 'drizzle itself casts rain');
  assert.ok(drizzle.count < storm.count, 'drizzle thinner than storm');
  // Neutral weather shades by line: neighbouring rain scenes
  // never share one tempo, same line rebuilt is identical.
  const neutral = [
    'Rain fell on the roof all night',
    'Rain came over the fields at dawn',
    'The rain reached the village by evening',
    'Rain washed the market steps clean',
  ].map(c => particles(c)!);
  assert.ok(new Set(neutral.map(p => p.speed)).size >= 3,
    `neutral rain tempo shaded per line: ${neutral.map(p => p.speed)}`);
  assert.deepEqual(particles(neutral[0] && 'Rain fell on the roof all night'), neutral[0],
    'same line rebuilt, same atmosphere');
  // Absent weather still casts nothing, intensity words or not.
  assert.equal(particles('No heavy rain came that winter'), undefined);
});

test('owner verdict: atmosphere leaves as what it is, not the relation exit copied', () => {
  // Probe 2026-12-24 late, 12 enhanced scenes: the particle
  // layer copied the relation exit whole — full-frame weather
  // slid down out of the frame in the identical 0.467s in
  // scene after scene. The layer never travels, in or out;
  // particles move inside it while it fades, sparks die fast,
  // gathered snow lingers, rain in between, seed-shaded.
  const mkP = (kind: string, seed: number, exitSec = 0.467,
    exitAnimation: never = 'slide-down-out' as never) => particleElement('s',
    { kind, count: 50, speed: 1, size: 2, seed, color: '#ffffff' } as never,
    0.2, exitSec, exitAnimation);
  for (const kind of ['rain', 'snow', 'sparks', 'smoke', 'stars'])
    assert.equal(mkP(kind, 3).exitAnimation, 'fade-out',
      `${kind} atmosphere fades, never travels out`);
  assert.ok(mkP('sparks', 3).exitDuration! < mkP('rain', 3).exitDuration!,
    'sparks die faster than rain leaves');
  assert.ok(mkP('snow', 3).exitDuration! > mkP('rain', 3).exitDuration!,
    'gathered snow lingers longer than rain');
  assert.notEqual(mkP('rain', 3).exitDuration, mkP('rain', 97).exitDuration,
    'same kind shaded by seed, not one window');
  assert.equal(mkP('rain', 3).exitDuration, mkP('rain', 3).exitDuration,
    'same line rebuilt, same leave');
  // A transition carrying the frame still holds atmosphere.
  assert.equal(mkP('rain', 3, 0.467, 'none' as never).exitAnimation, 'none');
  // Through the bridge: no particle layer travels out, and
  // neighbouring weather scenes do not share one exit window.
  const { scenes } = enhanceGeneratedScenes([
    'Rain fell over the river and the fields',
    'Snow covered the mountain village through the night',
    'The factory smoke rose above the river and the fields',
    'A candle burned in the window of the small house',
  ].map(mk));
  const parts = scenes.flatMap(s => s.elements)
    .filter(e => e.label === 'Director particles');
  assert.ok(parts.length >= 3, 'atmosphere composed');
  assert.ok(parts.every(e => e.exitAnimation === 'fade-out'
    || e.exitAnimation === 'none'),
    `atmosphere never travels out: ${parts.map(e => e.exitAnimation)}`);
  assert.ok(new Set(parts.map(e => e.exitDuration)).size >= 2,
    `atmosphere exit varies: ${parts.map(e => e.exitDuration)}`);
});

test('owner verdict: type timing shaded by line, not one emotion-constant window', () => {
  // Probe 2026-12-24 late: objects moved at their own nature
  // tempo, but type timing was emotion-constant — every calm
  // 4s scene eyebrow exactly 0.467s, headline fade exactly
  // 0.35s, type exit exactly 0.567s. Same tempo every scene.
  const lines = [
    'The school bell rang across the courtyard',
    'Rain filled the bucket under the tin roof',
    'The boat crossed the river past the lighthouse',
    'Farmers carried baskets of rice to the market',
    'The train rolled through the green valley',
    'Children flew kites above the village field',
  ];
  const exits = lines.map(l => exitTimingFor(l, extractMeaning(l), 4, 'cut'));
  assert.ok(new Set(exits.map(e => e.typeSec)).size >= 3,
    `type exit varies by line: ${exits.map(e => e.typeSec)}`);
  for (const e of exits)
    assert.ok(e.typeSec > e.relationSec, 'type still leaves first');
  const plans = lines.map(l => heroRevealPlan({
    hero: 'Bell', cueSec: 0.8, duration: 4,
    meaning: extractMeaning(l), caption: l, exitSec: 0.55 }));
  assert.ok(new Set(plans.map(p => p.eyebrowDurationSec)).size >= 3,
    `eyebrow window varies by line: ${plans.map(p => p.eyebrowDurationSec)}`);
  assert.ok(new Set(plans.map(p => p.headlineFadeSec)).size >= 2,
    `headline fade varies by line: ${plans.map(p => p.headlineFadeSec)}`);
  assert.ok(new Set(plans.map(p => p.revealSec)).size >= 3,
    `reveal budget varies by line: ${plans.map(p => p.revealSec)}`);
  for (const p of plans)
    assert.ok(p.landSec + 0.55 <= 4 - 0.15,
      `type still lands and holds before exit (land ${p.landSec})`);
  // Same line rebuilt: same timing (no random reshuffle).
  const again = heroRevealPlan({ hero: 'Bell', cueSec: 0.8, duration: 4,
    meaning: extractMeaning(lines[0]), caption: lines[0], exitSec: 0.55 });
  assert.equal(again.eyebrowDurationSec, plans[0].eyebrowDurationSec);
  assert.equal(again.revealSec, plans[0].revealSec);
  // Grief keeps its exact slow type timing, unshaded.
  const griefLine = 'Grief filled the silent room after she died';
  const grief = exitTimingFor(griefLine, extractMeaning(griefLine), 4, 'cut');
  assert.ok(Math.abs(grief.typeSec - 0.833333) < 1 / 60,
    `grief type exit exact: ${grief.typeSec}`);
});

test('owner verdict: stillness freezes its owner, not the whole cast', () => {
  const plan = (caption: string, subjectKind: any, relationKind: any) =>
    planSceneMotion({ caption, meaning: extractMeaning(caption),
      subjectKind, relationKind, tertiaryKind: 'forest' as any,
      duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: '',
      cueSec: 1, hasRelation: true, total: 6 });
  // A stopped subject stays stopped; the world beside it lives.
  for (const [caption, s, r] of [
    ['The bus stopped beside the tea stall', 'bus', 'market'],
    ['The clock stopped ticking above the market', 'clock', 'market'],
    ['The boat sat still while waves rocked the harbour', 'boat', 'sea'],
    ['The rain stopped and children ran to the market', 'rain', 'people'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject still`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: companion lives`);
    assert.notEqual(p.tertiary.loopAnimation, 'none', `${caption}: tertiary lives`);
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
  }
  // A silent companion does not stop the subject running past it.
  const past = plan('Children ran past the silent bell', 'people', 'bell');
  assert.notEqual(past.subject.loopAnimation, 'none', 'children keep living');
  assert.equal(past.relation.loopAnimation, 'none', 'the silent bell is still');
  assert.notEqual(past.tertiary.loopAnimation, 'none', 'tertiary lives');
  // Scene-wide stillness and grief hold every layer.
  for (const [caption, s, r] of [
    ['Everything was still in the village', 'village', 'forest'],
    ['Silence fell over the village', 'village', 'forest'],
    ['Grief and tears filled the quiet house', 'house', 'people'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject still`);
    assert.equal(p.relation.loopAnimation, 'none', `${caption}: companion still`);
    assert.equal(p.tertiary.loopAnimation, 'none', `${caption}: tertiary still`);
    assert.equal(p.stillness.scene, true, `${caption}: scene stillness`);
  }
  // Denied stillness freezes nobody.
  const denied = plan('The boat was not still, it rocked on the waves', 'boat', 'sea');
  assert.notEqual(denied.subject.loopAnimation, 'none', 'denied stillness: subject lives');
});

test('owner verdict: stillness rests the arrival and leave, not only the loop', () => {
  // Probe: scene-still lines slid/rotated their cast in and
  // out and tilted the companion in follow-through; only the
  // loops rested. A still owner fades in and out; the living
  // cast beside it keeps its own motion.
  const plan = (caption: string, subjectKind: any, relationKind: any) =>
    planSceneMotion({ caption, meaning: extractMeaning(caption),
      subjectKind, relationKind, tertiaryKind: 'forest' as any,
      duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: '',
      cueSec: 1, hasRelation: true, total: 6 });
  for (const [caption, s, r] of [
    ['Everything was still in the village', 'village', 'forest'],
    ['Silence fell over the village', 'village', 'forest'],
    ['The silent morning held the harbour', 'sea', 'boat'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.subject.animation, 'fade', `${caption}: subject fades in`);
    assert.equal(p.relation.animation, 'fade', `${caption}: companion fades in`);
    assert.equal(p.subject.exitAnimation, 'fade-out', `${caption}: subject fades out`);
    assert.equal(p.relation.exitAnimation, 'fade-out', `${caption}: companion fades out`);
    assert.equal(p.relation.motionTracks, undefined, `${caption}: no follow-through tilt`);
    assert.deepEqual(p.comparison, { left: {}, right: {} }, `${caption}: comparison rests`);
  }
  // A stopped subject rests; the stall beside it still arrives.
  const bus = plan('The bus stopped beside the tea stall', 'bus', 'market');
  assert.equal(bus.subject.animation, 'fade', 'stopped bus fades in');
  assert.equal(bus.subject.exitAnimation, 'fade-out', 'stopped bus fades out');
  assert.notEqual(bus.relation.animation, 'fade', 'tea stall arrives its own way');
  assert.notEqual(bus.relation.loopAnimation, 'none', 'tea stall lives');
  // A silent companion rests; the children running past do not.
  const past = plan('Children ran past the silent bell', 'people', 'bell');
  assert.equal(past.relation.animation, 'fade', 'silent bell fades in');
  assert.equal(past.relation.exitAnimation, 'fade-out', 'silent bell fades out');
  assert.notEqual(past.subject.animation, 'fade', 'children arrive travelling');
  // Denied stillness keeps its travelling arrival.
  const denied = plan('The boat was not still, it rocked on the waves', 'boat', 'sea');
  assert.notEqual(denied.subject.animation, 'fade', 'denied stillness: subject travels in');
});

test('owner verdict: scene-wide stillness phrases rest the whole cast, exceptions live', () => {
  // Probe 2026-12-25: stillness said without the word
  // "still" was not read at all — "nothing moved" slid and
  // bobbed its cast, "a hush settled" rotated it in, "the
  // whole village was quiet and still" rested only the
  // subject. The opposite fault: "the whole village watched
  // the still boat" froze every layer on the word "whole".
  const plan = (caption: string, subjectKind: any, relationKind: any) =>
    planSceneMotion({ caption, meaning: extractMeaning(caption),
      subjectKind, relationKind, tertiaryKind: 'forest' as any,
      duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: '',
      cueSec: 1, hasRelation: true, total: 6 });
  for (const [caption, s, r] of [
    ['Nothing moved in the empty market', 'market', 'people'],
    ['A hush settled over the school', 'school', 'people'],
    ['The whole village was quiet and still', 'village', 'people'],
    ['Nobody stirred in the courtyard', 'village', 'people'],
    ['Over the village, silence fell', 'village', 'forest'],
    ['The market was quiet and silent', 'market', 'people'],
    ['The air was still above the river', 'sea', 'boat'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.stillness.scene, true, `${caption}: scene stillness`);
    assert.equal(p.subject.animation, 'fade', `${caption}: subject fades in`);
    assert.equal(p.relation.animation, 'fade', `${caption}: companion fades in`);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject still`);
    assert.equal(p.relation.loopAnimation, 'none', `${caption}: companion still`);
    assert.equal(p.tertiary.loopAnimation, 'none', `${caption}: tertiary still`);
    assert.equal(p.subject.exitAnimation, 'fade-out', `${caption}: subject fades out`);
    assert.equal(p.relation.exitAnimation, 'fade-out', `${caption}: companion fades out`);
  }
  // An exception names the one mover: it lives, the rest rests.
  for (const caption of [
    'Nothing moved except the curtain',
    'Nothing moved but the children ran',
  ]) {
    const p = plan(caption, 'house', 'people');
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject rests`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: mover lives`);
  }
  // "Whole" watching a still thing is not scene stillness:
  // only the boat rests, the village lives.
  const watched = plan('The whole village watched the still boat', 'village', 'boat');
  assert.equal(watched.stillness.scene, false, 'whole watching: not scene');
  assert.notEqual(watched.subject.loopAnimation, 'none', 'village lives');
  assert.equal(watched.relation.loopAnimation, 'none', 'still boat rests');
  // Quiet/hushed alone do not freeze a living scene.
  for (const [caption, s, r] of [
    ['The quiet market opened at dawn', 'market', 'people'],
    ['She spoke in a hushed voice beside the river', 'people', 'sea'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
    assert.notEqual(p.subject.loopAnimation, 'none', `${caption}: subject lives`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: companion lives`);
  }
  // The mechanism layer rests in a still scene too, calm
  // nature cast unchanged, data sync kept.
  const zone = { x: 50, y: 40, width: 46, height: 44 };
  const el = (kind: string, still: boolean) =>
    graphicElement('scene-7', { kind, cue: kind, reason: 'test',
      loopAnimation: 'none' } as never, zone, 1.2,
      '#fff', '#000', 0.467, 'slide-down-out' as never,
      'calm' as never, still);
  for (const kind of ['gears', 'heart', 'traffic', 'rocket']) {
    const stillEl = el(kind, true);
    assert.equal(stillEl.animation, 'fade', `${kind} still scene fades in`);
    assert.equal(stillEl.exitAnimation, 'fade-out', `${kind} still scene fades out`);
    assert.ok((stillEl.graphicSpeed ?? 9) < el(kind, false).graphicSpeed!,
      `${kind} mechanism slows when still`);
    assert.ok((stillEl.graphicIntensity ?? 9) < el(kind, false).graphicIntensity!,
      `${kind} mechanism dims when still`);
    assert.ok((stillEl.animDuration ?? 0) > (el(kind, false).animDuration ?? 9),
      `${kind} arrival slower when still`);
  }
  assert.equal(el('gears', false).animation, 'rotate-in', 'calm gears unchanged');
  assert.equal(el('dm-compare', true).graphicSpeed, 1, 'data sync kept when still');
});

test('owner verdict: follow-through answers at the line weight, not one emotion template', () => {
  // Probe: ten neutral composed lines all answered with a
  // byte-identical tilt (+2.4deg at 0.475, -0.96 at 0.654) —
  // the companion leaned the same way, same amount, same
  // timing in every scene, whatever the line said.
  const ft = (caption: string) =>
    followThroughTracks(0.4, extractMeaning(caption), 1, 4, caption);
  const lines = [
    'The boat waited beside the lighthouse',
    'The market opened near the river',
    'The train stood beyond the village',
    'The farmers gathered under the banyan tree',
    'The bell hung above the school gate',
    'The ferry crossed toward the far bank',
    'The garden rested behind the clinic',
    'The library faced the quiet harbour',
    'The workshop stood beside the canal',
    'The children walked past the mango grove',
  ];
  const answers = lines.map(ft);
  const signatures = new Set(answers.map(a => JSON.stringify(a)));
  assert.ok(signatures.size >= 8,
    `neutral answers differ by line: ${signatures.size}/10 distinct`);
  const peaks = answers.map(a =>
    (a.rotation ?? []).reduce((m, k) => Math.abs(k.value) > Math.abs(m) ? k.value : m, 0));
  assert.ok(peaks.some(p => p > 0) && peaks.some(p => p < 0),
    `tilt leans both ways across lines: ${peaks}`);
  assert.ok(new Set(peaks.map(p => Math.abs(p))).size >= 5,
    `tilt weight varies by line: ${peaks}`);
  for (const a of answers) {
    assert.ok(!a.scale, 'neutral answer still never zooms');
    assert.equal(a.rotation?.[a.rotation.length - 1].value, 0,
      'answer settles exactly at rest');
  }
  // Same line rebuilt: same answer (no random reshuffle).
  assert.deepEqual(ft(lines[0]), answers[0]);
  // Meaning untouched: grow grows, shrink recedes, grief rests,
  // joy overshoot stays inside its gentle cap.
  assert.ok(Math.max(...(ft('The prices grew through the winter').scale ?? [])
    .map(k => k.value)) > 1, 'grow still grows');
  assert.ok(Math.min(...(ft('The wages shrank through the winter').scale ?? [])
    .map(k => k.value)) < 1, 'shrink still recedes');
  assert.deepEqual(ft('She sat alone with her grief and tears'), {},
    'grief still rests');
  const joy = ft('Happy children celebrated at the festival');
  assert.ok(Math.max(...(joy.scale ?? []).map(k => k.value)) <= 1.031,
    'joy overshoot inside cap');
});

test('owner verdict: travel direction follows the line, entrance track exit one move', () => {
  // Probe: returning ferry, westward boat and to-the-left
  // walker all entered slide-right and left slide-right-out;
  // the return entrance reversed against its own leftward
  // track/exit. Direction is the spoken word, monotonic.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: true, total: 6 });
  const endX = (caption: string) =>
    plan(caption).subject.motionTracks.x!.at(-1)!.value;
  for (const line of [
    'The ferry returned to the village',
    'She came back home at dusk',
    'The boat sailed west toward the sunset',
    'He walked to the left of the market',
  ]) {
    const p = plan(line);
    assert.equal(p.subject.animation, 'slide-left', `${line}: enters moving left`);
    assert.equal(p.subject.exitAnimation, 'slide-left-out', `${line}: leaves left`);
    assert.ok(endX(line) < 0, `${line}: track travels left, got ${endX(line)}`);
  }
  for (const line of [
    'The ferry crossed the river',
    'The boat sailed east toward the harbour',
    'The children ran toward the school',
    'The train left the station',
  ]) {
    const p = plan(line);
    assert.equal(p.subject.animation, 'slide-right', `${line}: enters moving right`);
    assert.equal(p.subject.exitAnimation, 'slide-right-out', `${line}: leaves right`);
  }
  assert.ok(endX('The boat sailed east toward the harbour') > 0,
    'eastward track travels right');
  // Negated direction does not enact; the asserted one does.
  const neg = plan('The boat did not sail west, it sailed east');
  assert.equal(neg.subject.animation, 'slide-right',
    'negated west ignored, east travels');
  assert.equal(neg.subject.exitAnimation, 'slide-right-out');
  // Same line rebuilt: same direction cast.
  assert.equal(plan('The boat sailed west toward the sunset').subject.animation,
    'slide-left');
});

test('owner verdict: vertical direction follows the line, entrance track exit one move', () => {
  // Probe: uphill and downhill both travelled slide-right
  // with the identical track, a caravan headed north slid
  // DOWN (heavy nature against the spoken direction), birds
  // north and south both rose, climbed downstairs rose.
  // North/uphill/upstairs is up-screen, south/downhill/
  // downstairs down-screen, monotonic through the scene.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: true, total: 6 });
  const endY = (caption: string) =>
    plan(caption).subject.motionTracks.y!.at(-1)!.value;
  const endX = (caption: string) =>
    plan(caption).subject.motionTracks.x!.at(-1)!.value;
  for (const line of [
    'The caravan headed north to the hills',
    'She walked uphill to the temple',
    'He climbed upstairs to the roof room',
    'The porters carried the sacks up the slope',
    'The birds flew north over the lake',
    'The northbound train crossed the bridge',
  ]) {
    const p = plan(line);
    assert.equal(p.subject.animation, 'slide-up', `${line}: enters moving up`);
    assert.equal(p.subject.exitAnimation, 'slide-up-out', `${line}: leaves up`);
    assert.ok(endY(line) < 0, `${line}: track travels up, got ${endY(line)}`);
    assert.equal(endX(line), 0, `${line}: no sideways drift stacked on it`);
  }
  for (const line of [
    'The caravan headed south to the coast',
    'She walked downhill to the river',
    'He walked downstairs to the courtyard',
    'The cart rolled down the slope to the gate',
    'The birds flew south over the lake',
    'She climbed down the ladder to the yard',
  ]) {
    const p = plan(line);
    assert.equal(p.subject.animation, 'slide-down', `${line}: enters moving down`);
    assert.equal(p.subject.exitAnimation, 'slide-down-out', `${line}: leaves down`);
    assert.ok(endY(line) > 0, `${line}: track travels down, got ${endY(line)}`);
    assert.equal(endX(line), 0, `${line}: no sideways drift stacked on it`);
  }
  // Negated direction does not enact; the asserted one does.
  const neg = plan('The boat did not sail north, it sailed south');
  assert.equal(neg.subject.animation, 'slide-down',
    'negated north ignored, south travels');
  assert.equal(neg.subject.exitAnimation, 'slide-down-out');
  // Future/hoped direction rests: no vertical track or exit.
  for (const line of [
    'Tomorrow the caravan will head north',
    'She hoped to travel north one day',
    'She never went south again',
  ]) {
    assert.equal(endY(line), 0, `${line}: no vertical travel yet`);
    assert.notEqual(plan(line).subject.exitAnimation, 'slide-up-out', line);
    assert.notEqual(plan(line).subject.exitAnimation, 'slide-down-out', line);
  }
  // Descriptors do not enact: wind FROM the north, a
  // southern road, an upstairs room, an uphill battle and
  // down-the-lane idiom keep their own cast, no vertical
  // track forced on them.
  for (const line of [
    'North winds crossed the plain',
    'The southern road crossed the plain',
    'The upstairs room stayed quiet all morning',
    'It was an uphill battle for the small school',
    'He walked down the lane to the market',
  ]) {
    assert.equal(endY(line), 0, `${line}: descriptor, no vertical travel`);
  }
  // Sleeping upstairs is no vertical travel either:
  // the wake/sleep cast settles her asleep in
  // place, a small sink, never a travel strip.
  assert.ok(endY('She slept upstairs beside the window') > 0.4
    && endY('She slept upstairs beside the window') < 1,
  'slept upstairs settles in place, does not travel');
  // Same line rebuilt: same direction cast.
  assert.equal(plan('She walked uphill to the temple').subject.animation,
    'slide-up');
});

test('owner verdict: earned loop tempo follows kind and line intensity, not one pace', () => {
  // Probe 2026-12-25: every earned loop ran at exactly
  // 1/pace — slow heart, fast heart, soft drum, loud drum,
  // gentle sea, violent sea, soft-breeze forest and
  // storm forest ALL looped at 0.91 in calm lines. The
  // channel was earned; its tempo was one metronome.
  const plan = (caption: string, kind: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption),
    subjectKind: kind as never, duration: 4, index: 1, seed: 7,
    accent: '#fff', hero: '', cueSec: 1, hasRelation: true, total: 6 });
  const speed = (caption: string, kind: string) =>
    plan(caption, kind).subject.loopSpeed;
  // Intensity moves the same kind's life.
  assert.ok(speed('Her heart beat fast as she ran', 'heart')
    > speed('The heart beat slowly in the quiet room', 'heart') + 0.2,
    'fast heart beats quicker than slow heart');
  assert.ok(speed('The drum beat loudly through the night', 'music')
    > speed('The drum beat softly through the night', 'music') + 0.2,
    'loud drum pulses quicker than soft drum');
  assert.ok(speed('The forest swayed in a fierce storm wind', 'forest')
    > speed('The forest swayed in a soft breeze', 'forest') + 0.15,
    'storm forest sways quicker than breeze forest');
  assert.ok(speed('Waves crashed and drifted violently over the sea', 'sea')
    > speed('Waves drifted gently over the sea', 'sea') + 0.15,
    'violent sea floats quicker than gentle sea');
  // Kind weight: a bee's hover is livelier than deep water
  // or starlight in the same calm register.
  assert.ok(speed('The bee flew over the flowers', 'bee')
    > speed('The diver swam deep under the water', 'diver') + 0.1,
    'bee bob livelier than diver float');
  assert.ok(speed('The bee flew over the flowers', 'bee')
    > speed('Stars shimmered over the village', 'space') + 0.1,
    'bee bob livelier than star shimmer');
  // No two earned kinds share one exact tempo across a set.
  const speeds = [
    speed('The heart beat in the quiet room', 'heart'),
    speed('The bee flew over the flowers', 'bee'),
    speed('Waves drifted over the sea', 'sea'),
    speed('The forest swayed in the wind', 'forest'),
    speed('The drum beat through the night', 'music'),
    speed('Stars shimmered over the village', 'space'),
    speed('The volcano erupted with lava', 'volcano'),
  ];
  assert.ok(new Set(speeds).size >= 5,
    `earned tempos differ by kind: ${speeds}`);
  // Negated intensity does not enact; earned pace still
  // clears the generic breath cap, and rebuild is stable.
  assert.ok(speed('The heart beat, not fast, in the quiet room', 'heart')
    < speed('Her heart beat fast as she ran', 'heart'),
    'negated fast does not quicken the heart');
  assert.ok(speed('The diver swam beneath the quiet waves', 'diver') > 0.62,
    'earned float still keeps its pace over the generic breath');
  assert.equal(speed('The bee flew over the flowers', 'bee'),
    speed('The bee flew over the flowers', 'bee'),
    'same line rebuilt, same earned tempo');
  // Companion life follows intensity too, mildly.
  assert.ok(companionMotionFor({ kind: 'forest' as never,
      caption: 'The boat crossed while the forest swayed in a fierce storm' }).loopFactor
    > companionMotionFor({ kind: 'forest' as never,
      caption: 'The boat crossed while the forest swayed in a soft breeze' }).loopFactor,
    'companion forest sways quicker in storm than breeze');
});

test('owner verdict: follow-through answers at the companion weight, not one tilt for every kind', () => {
  // Probe: one caption, companion kind swapped — mountain
  // (heavy), candle (light), train (vehicle), village
  // (built), people (living) — all answered with a
  // byte-identical tilt (-2.07deg at frac 0.35, counter
  // +1.04 at 0.554), because the companion kind never
  // reached the follow-through cast. Weight is lag,
  // amplitude and settle time.
  const caption = 'The boat waited beside the harbour wall';
  const plan = (relationKind: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: 'boat',
    relationKind: relationKind as never, duration: 4, index: 1,
    seed: 7, accent: '#fff', hero: '', cueSec: 1,
    hasRelation: true, total: 6 });
  const kinds = ['mountain', 'candle', 'train', 'village', 'people'];
  const answers = kinds.map(k => plan(k).relation.motionTracks);
  for (const [i, a] of answers.entries())
    assert.ok(a?.rotation?.length, `${kinds[i]} companion answers`);
  const signatures = new Set(answers.map(a => JSON.stringify(a)));
  assert.ok(signatures.size >= 4,
    `companion answers differ by kind: ${signatures.size}/5 distinct`);
  const peakOf = (a: typeof answers[number]) =>
    Math.max(...(a?.rotation ?? []).map(k => Math.abs(k.value)));
  const cueOf = (a: typeof answers[number]) =>
    (a?.rotation ?? []).reduce((m, k) =>
      Math.abs(k.value) > Math.abs(m.value) ? k : m,
      { at: 0, value: 0 }).at;
  const heavy = answers[0], light = answers[1];
  assert.ok(peakOf(heavy) < peakOf(light) * 0.75,
    `heavy answers smaller than light: ${peakOf(heavy)} vs ${peakOf(light)}`);
  assert.ok(cueOf(heavy) > cueOf(light),
    `heavy answers later than light: ${cueOf(heavy)} vs ${cueOf(light)}`);
  // Direct cast: grow/shrink meaning and caps untouched at
  // every weight, grief rests, generic keeps the old cast.
  const ft = (line: string, nature: Parameters<typeof followThroughTracks>[5]) =>
    followThroughTracks(0.4, extractMeaning(line), 1, 4, line, nature);
  assert.ok(Math.max(...(ft('The prices grew through the winter', 'heavy')
    .scale ?? []).map(k => k.value)) > 1, 'heavy grow still grows');
  assert.ok(Math.min(...(ft('The wages shrank through the winter', 'light')
    .scale ?? []).map(k => k.value)) < 1, 'light shrink still recedes');
  assert.deepEqual(ft('She sat alone with her grief and tears', 'light'), {},
    'grief rests at every weight');
  const joyLight = ft('Happy children celebrated at the festival', 'light');
  assert.ok(Math.max(...(joyLight.scale ?? []).map(k => k.value)) <= 1.031,
    'light joy overshoot inside cap');
  assert.deepEqual(
    followThroughTracks(0.4, extractMeaning(caption), 1, 4, caption),
    ft(caption, 'generic'), 'unknown kind keeps the previous cast');
  // Same line and kind rebuilt: same answer.
  assert.deepEqual(plan('mountain').relation.motionTracks, heavy);
});

test('owner verdict: setting fade tempo follows the line, not one 0.5s metronome', () => {
  // Probe: 12 varied enhanced scenes — backdrop and effect
  // fade 0.5s/delay 0, grade 0.9s/delay 0.1 in every scene.
  const lines = [
    'The ferry crossed the wide river at dawn beside the lighthouse',
    'Children laughed in the market while drums beat near the stalls',
    'The old library stood quiet above the village road and garden',
    'Rain hammered the tin roof as the kettle whistled in the kitchen',
    'A train rolled past the fields toward the distant station',
    'The candle flickered beside the window through the long night',
    'Farmers harvested golden rice under a bright morning sun',
    'The mountain rose above clouds while eagles circled slowly',
    'Workers built a bridge across the gorge with steel cables',
    'The sea waves crashed against rocks below the cliff path',
    'Students opened their books as the school bell rang loudly',
    'A bicycle sped down the lane past mango trees and ponds',
  ];
  const backdrops = lines.map(l => settingFadeFor(l, 'calm', 'backdrop'));
  assert.ok(new Set(backdrops.map(b => b.animDuration)).size >= 8,
    `backdrop tempo varies by line: ${backdrops.map(b => b.animDuration).join(',')}`);
  assert.ok(backdrops.every(b => b.delay === 0),
    'backdrop present at the cut, frame never empty');
  const effects = lines.map(l => settingFadeFor(l, 'calm', 'effect'));
  assert.ok(effects.every(e => e.delay === 0), 'effect present at the cut');
  assert.ok(lines.some((l, i) => effects[i].animDuration !== backdrops[i].animDuration),
    'effect and backdrop do not fade in lockstep');
  const grades = lines.map(l => settingFadeFor(l, 'calm', 'grade'));
  assert.ok(new Set(grades.map(g => g.animDuration)).size >= 8
    && new Set(grades.map(g => g.delay)).size >= 6,
    'grade tempo and arrival vary by line');
  // Emotion pace: grief establishes slowly, urgency quickly.
  const line = 'The boat waited beside the harbour wall';
  assert.ok(settingFadeFor(line, 'sad', 'backdrop').animDuration
    > settingFadeFor(line, 'urgent', 'backdrop').animDuration,
    'grief backdrop slower than urgent');
  assert.ok(settingFadeFor(line, 'fear', 'grade').animDuration
    > settingFadeFor(line, 'urgent', 'grade').animDuration,
    'fear grade slower than urgent');
  // Same line rebuilt: same tempo, snapped to the 60fps grid.
  assert.deepEqual(settingFadeFor(line, 'calm', 'grade'),
    settingFadeFor(line, 'calm', 'grade'));
  for (const f of [...backdrops, ...grades])
    assert.ok(Math.abs(f.animDuration * 60 - Math.round(f.animDuration * 60)) < 1e-4,
      'fade tempo on the 60fps grid');
  // End to end: enhanced scenes carry the shaded setting tempo.
  const { scenes } = enhanceGeneratedScenes(lines.map(mk), '16:9', {});
  const bd = scenes.flatMap(sc => sc.elements
    .filter(e => e.label.startsWith('Director backdrop')));
  assert.ok(bd.length >= 8, `backdrop layers present: ${bd.length}`);
  assert.ok(new Set(bd.map(e => e.animDuration)).size >= 6,
    `enhanced backdrop tempo varies: ${bd.map(e => e.animDuration).join(',')}`);
  assert.ok(bd.every(e => e.animation === 'fade' && (e.delay ?? 0) === 0
    && !e.motionTracks && (!e.loopAnimation || e.loopAnimation === 'none')),
    'backdrop still never travels, only its fade tempo follows the line');
});

test('owner verdict: magnitude preset size and speed follow the line intensity, not one swell', () => {
  // Probe: "rose sharply", "grew slowly" and "increased a
  // little" all swelled to exactly +4.0% on identical timing —
  // the preset was cast by meaning, its size/speed by nobody,
  // and the damped peak sat on the zoom cap every scene.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  const peak = (c: string) => Math.max(0,
    ...(plan(c).subject.motionTracks.scale ?? []).map(k => Math.abs(k.value - 1)));
  const land = (c: string) => {
    const sc = plan(c).subject.motionTracks.scale ?? [];
    const p = Math.max(0, ...sc.map(k => Math.abs(k.value - 1)));
    return sc.find(k => Math.abs(k.value - 1) >= p - 1e-9)?.at ?? 0;
  };
  const sharp = 'Prices rose sharply in the market';
  const slow = 'The village grew slowly over the years';
  const little = 'Her savings increased a little each month';
  const plain = 'The garden grew through the spring';
  assert.ok(peak(sharp) > peak(plain) && peak(plain) > peak(slow),
    `sharp ${peak(sharp)} > plain ${peak(plain)} > slow ${peak(slow)}`);
  assert.ok(peak(little) < peak(plain), 'a little increase barely swells');
  assert.ok(land(sharp) < land(plain) && land(plain) < land(slow),
    `sharp lands sooner (${land(sharp)}), slow later (${land(slow)})`);
  assert.ok(peak(sharp) <= 0.04 + 1e-9, 'zoom cap still bounds the sharp swell');
  // Decline mirrors growth; negated intensity does not enact.
  assert.ok(peak('The forest shrank rapidly after the fire')
    > peak('The forest shrank gradually after the dry summer'));
  assert.ok(peak('Prices rose, not sharply, in the market') < peak(sharp),
    'denied sharpness does not swell sharp');
  // Turning accent: suddenly answers wider and sooner than instead.
  assert.ok(peak('Suddenly the ferry turned toward the ghat')
    > peak('Instead the children built a bridge of planks'));
  // Same line rebuilt: identical cast.
  assert.deepEqual(plan(plain).subject.motionTracks.scale,
    plan(plain).subject.motionTracks.scale);
});

test('owner verdict: held breath, froze and no sound rest their owner, exceptions live', () => {
  // Probe: "not a sound was heard", "the lane held its
  // breath", "everything froze" and "time stood still" slid
  // and bobbed the whole cast; "silence, then drums began"
  // and "everything was still except the river" froze the
  // mover too; "he froze" and "the children held their
  // breath" rested nobody.
  const plan = (caption: string, subjectKind: any, relationKind: any) =>
    planSceneMotion({ caption, meaning: extractMeaning(caption),
      subjectKind, relationKind, tertiaryKind: 'forest' as any,
      duration: 4, index: 1, seed: 7, accent: '#FFB35C', hero: '',
      cueSec: 1, hasRelation: true, total: 6 });
  for (const [caption, s, r] of [
    ['Not a sound was heard in the empty market', 'market', 'people'],
    ['The lane held its breath before the procession', 'village', 'people'],
    ['Everything froze when the bell stopped', 'village', 'bell'],
    ['The whole village held its breath', 'village', 'people'],
    ['No sound came from the harbour', 'sea', 'boat'],
    ['The ferry ghat was quiet and still', 'sea', 'boat'],
    ['The world seemed to stop', 'village', 'people'],
    ['Time stood still in the village', 'village', 'people'],
    ['Everyone held their breath in the hall', 'people', 'bell'],
    ['All was quiet in the house', 'house', 'people'],
    ['Not a word was spoken in the hall', 'house', 'people'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.stillness.scene, true, `${caption}: scene stillness`);
    assert.equal(p.subject.animation, 'fade', `${caption}: subject fades in`);
    assert.equal(p.relation.animation, 'fade', `${caption}: companion fades in`);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject still`);
    assert.equal(p.relation.loopAnimation, 'none', `${caption}: companion still`);
    assert.equal(p.tertiary.loopAnimation, 'none', `${caption}: tertiary still`);
    assert.equal(p.subject.exitAnimation, 'fade-out', `${caption}: subject fades out`);
    assert.equal(p.relation.exitAnimation, 'fade-out', `${caption}: companion fades out`);
  }
  // One owner freezing / holding their breath rests alone;
  // the living cast beside it keeps its motion.
  for (const [caption, s, r] of [
    ['He froze at the doorway', 'people', 'house'],
    ['The children held their breath as the tiger passed', 'people', 'forest'],
    ['Her hands froze over the keys', 'people', 'house'],
    ['The boat froze in the ice beside the lighthouse', 'boat', 'lighthouse'],
    ['She held her breath beside the boat', 'people', 'boat'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: owner rests`);
    assert.equal(p.subject.animation, 'fade', `${caption}: owner fades in`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: companion lives`);
  }
  // The exempted / arriving mover lives, the rest rests.
  for (const caption of [
    'Everything froze except the river',
    'Everything was still except the river',
    'Silence, then drums began in the courtyard',
    'A hush, then drums began in the school',
    'The lane held its breath, then children ran out',
    'Not a sound was heard, but the boat rocked on',
  ]) {
    const p = plan(caption, 'village', 'people');
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
    assert.equal(p.subject.loopAnimation, 'none', `${caption}: subject rests`);
    assert.notEqual(p.relation.loopAnimation, 'none', `${caption}: mover lives`);
  }
  // Transitive, denied, future and dive-preparation forms
  // enact their action, not stillness; quiet alone neither.
  for (const [caption, s, r] of [
    ['Winter froze the pond beside the school', 'sea', 'school'],
    ['The market froze her savings for a year', 'market', 'people'],
    ['He held his breath and dove under the boat', 'people', 'boat'],
    ['She never held her breath underwater', 'people', 'sea'],
    ['Tomorrow everything will freeze in the cold', 'village', 'people'],
    ['The market was quiet at noon', 'market', 'people'],
  ] as const) {
    const p = plan(caption, s, r);
    assert.equal(p.stillness.scene, false, `${caption}: not scene stillness`);
    assert.equal(p.stillness.subject, false, `${caption}: subject not frozen`);
    assert.notEqual(p.subject.loopAnimation, 'none', `${caption}: subject lives`);
  }
});

test('owner verdict: urgency emphasis follows strength, denied urgency does not swell', () => {
  // Probe: emergency, hurry, urgent adjective, anger — and
  // even "not urgent" / "no emergency" / "do not hurry" — all
  // swelled exactly +2.8%. Strength was cast by nobody and a
  // denied urgency enacted like a real one.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#e8a33d', hero: 'X',
    cueSec: 1, hasRelation: false, total: 4,
  });
  const peak = (c: string) => Math.max(1,
    ...(plan(c).subject.motionTracks.scale ?? []).map(k => k.value));
  const emergency = peak('Emergency, evacuate the building immediately');
  const hurry = peak('Hurry to the ferry before it leaves');
  const letter = peak('The urgent letter reached the village office');
  const angry = peak('Angry words filled the crowded market square');
  assert.ok(emergency > hurry && hurry > letter && letter > angry,
    `emergency ${emergency} > hurry ${hurry} > letter ${letter} > angry ${angry}`);
  assert.ok(emergency <= 1.03, 'cap still bounds the strongest lean');
  assert.equal(new Set([emergency, hurry, letter, angry]).size, 4,
    'no two urgent scenes share one identical peak');
  // Denied urgency: the world does not swell at all.
  for (const c of [
    'This is not urgent, take your time with the letter',
    // Stands, not opens: an opening market now earns
    // its own hinge scale, which is not urgency swell.
    'No emergency here, the market stands as usual',
    'Do not hurry, the ferry waits for everyone',
  ]) assert.equal(peak(c), 1, c);
  // An asserted emergency after a denial still leans in.
  assert.ok(peak('It was not urgent yesterday, but evacuate immediately')
    > letter, 'contrast emergency enacts');
  // Same line rebuilt: identical cast.
  assert.deepEqual(
    plan('Emergency, evacuate the building immediately')
      .subject.motionTracks.scale,
    plan('Emergency, evacuate the building immediately')
      .subject.motionTracks.scale);
});

test('owner verdict: travel distance follows the line, not one strip for every journey', () => {
  // Probe: a few steps, across the village and far across
  // the country all travelled exactly 2.38; sank a little
  // and sank deep both 2.6; rose slightly and soared high
  // both -2.4. Direction was cast, distance was not.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const endX = (c: string) => plan(c).subject.motionTracks.x!.at(-1)!.value;
  const endY = (c: string) => plan(c).subject.motionTracks.y!.at(-1)!.value;
  const few = endX('She walked a few steps to the gate');
  const village = endX('She walked across the village to the market');
  const far = endX('She travelled far across the country to the distant city');
  assert.ok(few > 0 && few < village && village < far,
    `few steps ${few} < village ${village} < far ${far}`);
  assert.ok(endX('The boat crossed the narrow canal')
    < endX('The boat crossed the wide ocean'), 'narrow < wide crossing');
  const backNear = endX('He came back home');
  const backFar = endX('He came back from the far distant country');
  assert.ok(backFar < backNear && backNear < 0,
    `far return ${backFar} travels further back than ${backNear}`);
  const sankLittle = endY('The stone sank a little in the pond');
  const sankDeep = endY('The stone sank deep below the dark water');
  assert.ok(sankLittle > 0 && sankLittle < sankDeep,
    `sank a little ${sankLittle} < sank deep ${sankDeep}`);
  const roseSlightly = endY('The kite rose slightly above the roof');
  const soared = endY('The kite soared high above the hills');
  assert.ok(soared < roseSlightly && roseSlightly < 0,
    `soared ${soared} rises further than slightly ${roseSlightly}`);
  // A denied far is itself short; an asserted far after a
  // denial still travels far.
  assert.ok(endX('The gate was not far, she walked to it') < village,
    'not far stays short');
  assert.ok(endX('It was not a short walk, she travelled far to the city')
    > village, 'asserted far after denial travels far');
  // No two of these journeys share one identical strip, and
  // the same line rebuilt travels the same distance.
  assert.equal(new Set([few, village, far, sankLittle, sankDeep]).size, 5);
  assert.equal(endX('She travelled far across the country to the distant city'), far);
});

test('owner verdict: speed verbs travel, travel timing follows the spoken speed', () => {
  // Probe: rushed/strolled/crawled/sped/drifted/raced cast
  // NO travel track at all (x/y stayed 0) while walked/ran
  // travelled, and "ran far" was byte-identical to "walked
  // far" — same destination on the same clock. Speed verbs
  // are journeys, and speed is spoken timing.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!
    .map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!
    .map(k => k.value);
  const share = (v: number[]) => v[1] / v.at(-1)!;
  // Every speed verb now journeys, entrance track exit one move.
  for (const c of [
    'She rushed to the market', 'She strolled to the market',
    'The train crawled through the valley',
    'The train sped through the valley',
    'The boat drifted across the river',
    'The boat raced across the river',
    'She went to the market', 'She headed to the market',
  ]) {
    assert.ok(xs(c).at(-1)! > 1, `${c} travels`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  assert.ok(ys('The stone plunged into the pond').at(-1)! > 1,
    'plunged descends');
  assert.equal(plan('The stone plunged into the pond')
    .subject.exitAnimation, 'slide-down-out');
  // Same destination, different clock: running covers more
  // of the strip by the cue than walking, strolling least,
  // and the far pair ends at the identical distance.
  const ranFar = xs('She ran far across the country');
  const walkedFar = xs('She walked far across the country');
  assert.equal(ranFar.at(-1), walkedFar.at(-1),
    'same destination, same distance');
  assert.ok(share(ranFar) > share(walkedFar),
    `ran share ${share(ranFar)} > walked ${share(walkedFar)}`);
  assert.ok(share(xs('She rushed to the market'))
    > share(xs('She walked to the market'))
    && share(xs('She walked to the market'))
    > share(xs('She strolled to the market')),
  'rushed sooner than walked sooner than strolled');
  assert.ok(share(xs('The train sped through the valley'))
    > share(xs('The train crawled through the valley')),
  'sped sooner than crawled');
  // Vertical speed too: plunged is most of the way down by
  // mid-scene, sank slowly is not; rushed uphill rises.
  const plunged = ys('The stone plunged into the pond');
  const sankSlowly = ys('The stone sank slowly into the pond');
  assert.ok(plunged[1] / plunged.at(-1)!
    > sankSlowly[1] / sankSlowly.at(-1)!, 'plunge lands sooner');
  assert.ok(ys('She rushed uphill to the temple').at(-1)! < -1,
    'rushed uphill rises');
  assert.ok(ys('She strolled downhill to the river').at(-1)! > 1,
    'strolled downhill descends');
  // Denied/future/hoped speed and noun spellings do not enact.
  assert.ok(share(xs('She did not run, she walked slowly to the market'))
    < share(xs('She walked to the market')), 'denied run stays slow');
  assert.ok(share(xs('Not slowly, she ran to the market'))
    > share(xs('She walked to the market')), 'asserted run is fast');
  for (const c of [
    'Tomorrow she will run quickly to the market',
    'She hoped to run quickly to the market',
    'The race began at dawn', 'Rush hour filled the station',
    'She took a stroll in the garden',
  ]) assert.equal(xs(c).at(-1), 0, c);
  assert.ok(Math.abs(share(
    xs('She walked past the fast food stall to the market')) - 0.35) < 0.01,
  'fast food casts no speed');
  // Same line rebuilt: identical cast.
  assert.deepEqual(xs('She rushed to the market'),
    xs('She rushed to the market'));
});

test('owner verdict: reacting people enact only the asserted reaction, at its intensity', () => {
  const r = (caption: string) => reactingPeopleMotionFor({ caption });
  // Denied/future/hoped reactions cast no gesture: no pop,
  // bounce or gathering arrival for a reaction that did not
  // happen; the people simply establish and sway.
  for (const c of [
    'No one cheered when the boat left',
    'Nobody gasped at the falling kite',
    'The crowd never cheered for the boat',
    'No children laughed at the kite',
    'None of the neighbours gathered round the well',
    'Tomorrow the crowd will cheer for the boat',
    'She hoped the children would laugh at the kite',
  ]) {
    assert.equal(r(c).animation, 'slide-up', c);
    assert.equal(r(c).loopAnimation, 'sway', c);
  }
  // An asserted reaction after the denial still enacts.
  assert.equal(r('The crowd did not cheer, they wept instead').animation,
    'fade');
  // Spoken order: first reaction arrives, last reaction
  // lives and leaves — wept-then-cheered is not grief sway
  // through the payoff, cheered-then-silent does not bob on.
  const payoff = r('The crowd wept, then cheered for the returning boat');
  assert.equal(payoff.animation, 'fade');
  assert.equal(payoff.loopAnimation, 'bob');
  assert.equal(payoff.exitAnimation, 'slide-up-out');
  const hushed = r('The crowd cheered, then fell silent');
  assert.equal(hushed.animation, 'pop');
  assert.equal(hushed.loopAnimation, 'sway');
  assert.equal(hushed.exitAnimation, 'fade-out');
  assert.ok(hushed.loopSpeed < payoff.loopSpeed);
  // Intensity is spoken, not seed noise: loud lives quicker
  // and arrives sooner than soft, barely slowest of all.
  assert.ok(r('The crowd cheered loudly').loopSpeed
    > r('The crowd cheered softly').loopSpeed);
  assert.ok(r('The crowd cheered loudly').entranceDuration
    < r('The crowd cheered softly').entranceDuration);
  assert.ok(r('The crowd barely cheered').loopSpeed
    < r('The crowd cheered for the boat').loopSpeed);
  // "Quietly" modifying a laugh is its intensity, not a
  // second quiet reaction replacing the bounce/bob.
  const giggle = r('Children giggled quietly at the kite');
  assert.equal(giggle.animation, 'bounce-in');
  assert.equal(giggle.loopAnimation, 'bob');
  assert.ok(giggle.loopSpeed
    < r('Children laughed loudly at the kite').loopSpeed);
  // A quiet clause of its own is the reaction; the leave
  // follows the reaction, not one slide-left-out for all.
  assert.equal(r('The crowd stood in silence').animation, 'fade');
  assert.equal(r('Children laughed at the kite').exitAnimation,
    'slide-right-out');
  assert.equal(r('The village wept for the lost ferry').exitAnimation,
    'fade-out');
  // Subject channels are still never copied.
  const avoided = reactingPeopleMotionFor({
    caption: 'The crowd cheered for the boat',
    avoidEntrance: ['pop'], avoidLoop: ['bob'],
    avoidExit: ['slide-up-out'] });
  assert.notEqual(avoided.animation, 'pop');
  assert.notEqual(avoided.loopAnimation, 'bob');
  assert.notEqual(avoided.exitAnimation, 'slide-up-out');
});

test('owner verdict: phrasal particle is the direction, idioms do not travel', () => {
  // Probe: shot up / set off / set out / took off / pulled
  // away / stepped back / stepped forward / poured down all
  // sat at x/y 0 on a nature fallback, floated up/down and
  // came up travelled sideways, departed/left entered and
  // exited sideways on a track that never moved, and
  // "leaves fell down" slid right because the noun "leaves"
  // matched the leave verb before "fell".
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const endX = (c: string) => plan(c).subject.motionTracks.x!.at(-1)!.value;
  const endY = (c: string) => plan(c).subject.motionTracks.y!.at(-1)!.value;
  // Up/down particles travel vertically, entrance track
  // exit one move; shot up lands sooner than floated up.
  for (const c of ['Prices shot up this year',
    'The balloon floated up into the sky',
    'The sun came up over the hills',
    'The plane took off from the runway']) {
    assert.ok(endY(c) < -1 && endX(c) === 0, `${c} rises`);
    assert.equal(plan(c).subject.animation, 'slide-up', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-up-out', c);
  }
  for (const c of ['Rain poured down on the roof',
    'Leaves fell down from the tree',
    'The balloon floated down to the ground']) {
    assert.ok(endY(c) > 1 && endX(c) === 0, `${c} descends`);
    assert.equal(plan(c).subject.animation, 'slide-down', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-down-out', c);
  }
  const shotY = plan('The kite shot up into the sky')
    .subject.motionTracks.y!.map(k => k.value);
  const floatY = plan('The balloon floated up into the sky')
    .subject.motionTracks.y!.map(k => k.value);
  assert.ok(shotY[1] / shotY.at(-1)! > floatY[1] / floatY.at(-1)!,
    'shot up sooner than floated up');
  // Away/off/out/forward/leave travel right; back/home
  // return left; departure travels like arrival does.
  for (const c of ['The boat set off across the river',
    'She set out for the market',
    'The children took off running',
    'The ferry pulled away from the jetty',
    'He stepped forward to the gate',
    'The tide went out from the shore',
    'The ferry departed from the jetty',
    'She left home for the city']) {
    assert.ok(endX(c) > 1, `${c} travels right`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  for (const c of ['She stepped back from the edge',
    'The crowd moved back from the fire',
    'The birds flew back to the nest',
    'She came home to the village']) {
    assert.ok(endX(c) < -1, `${c} returns left`);
    assert.equal(plan(c).subject.animation, 'slide-left', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-left-out', c);
  }
  // Idiom/object spellings and denied/future phrases cast
  // no journey; an asserted phrase after a denial does.
  for (const c of ['She shot the arrow at the target',
    'She set the table for dinner',
    'She took off her shawl',
    'He set off the alarm by accident',
    'She ran out of money at the market',
    'He looked back at the village',
    'Tomorrow the boat will set off across the river',
    'She hoped to set out for the market']) {
    assert.equal(endX(c), 0, c);
    assert.equal(endY(c), 0, c);
  }
  // Drifting off to sleep is no journey either: the
  // wake/sleep cast settles her asleep in place,
  // a small sink, never a travel strip.
  assert.ok(Math.abs(endX('She drifted off to sleep in the chair')) < 0.3
    && endY('She drifted off to sleep in the chair') > 0.4
    && endY('She drifted off to sleep in the chair') < 1,
  'drifted off to sleep settles in place, does not travel');
  assert.ok(endX('The boat did not set off, it pulled away from the jetty') > 1,
    'asserted phrase after denial travels');
  // Approach reading: came up TO the gate travels sideways
  // to it, it does not rise.
  assert.ok(endX('She came up to the gate and waited') > 1
    && endY('She came up to the gate and waited') === 0,
  'came up to the gate approaches, does not rise');
  // Same line rebuilt: identical cast.
  assert.deepEqual(plan('Prices shot up this year').subject.motionTracks,
    plan('Prices shot up this year').subject.motionTracks);
});

test('owner verdict: reacting people arrive on their reaction word, denied reaction brings no crowd', () => {
  // Probe: the bridge timed every reacting-people layer on a
  // hard-coded "cheered" — laughed/wept/gasped/fell-silent
  // crowds landed at the 0.15s fallback, present before their
  // reaction was spoken; "did not cheer, they wept" landed on
  // the denied word; "no one cheered" still composed a
  // neutral crowd enacting the reaction that never happened.
  const r = (caption: string) => reactingPeopleMotionFor({ caption });
  assert.equal(r('The crowd cheered for the boat').cueWord, 'cheered');
  assert.equal(r('Children laughed at the kite').cueWord, 'laughed');
  assert.equal(r('The village wept for the ferry').cueWord, 'wept');
  assert.equal(r('The librarian gasped at the lamp').cueWord, 'gasped');
  assert.equal(r('The crowd fell silent at the shore').cueWord, 'fell');
  assert.equal(r('The crowd did not cheer, they wept instead').cueWord,
    'wept');
  for (const c of ['No one cheered when the boat left',
    'Nobody laughed at the kite',
    'The crowd never cheered for the boat',
    'Tomorrow the crowd will cheer for the boat']) {
    assert.equal(r(c).deniedOnly, true, c);
    assert.equal(r(c).cueWord, null, c);
  }
  // A payoff act after the denial still brings the people,
  // arriving on that act; smiling faces are a gathering.
  const smiling = r('Nobody cheered, but every face was smiling');
  assert.equal(smiling.deniedOnly, false);
  assert.equal(smiling.cueWord, 'smiling');
  assert.equal(r('No one cheered, but they ordered the whole crate')
    .cueWord, 'ordered');
  assert.equal(r('The family ordered the whole crate').cueWord,
    'ordered');
  // Through the bridge: asserted reactions arrive on their
  // word (not the 0.15s fallback), denied ones compose no
  // people layer at all.
  const lines = [
    'The crowd cheered when the boat reached the shore',
    'Children laughed as the kite climbed over the village',
    'The village wept when the ferry left the harbour',
    'No one cheered when the boat reached the shore',
    'Nobody laughed as the kite climbed over the village',
  ];
  const { scenes } = enhanceGeneratedScenes(lines.map(mk));
  const people = scenes.map(s => s.elements
    .filter(e => /People reacting/.test(e.label)));
  assert.equal(people[0].length, 1);
  assert.ok(people[1][0].delay! > 0.3,
    `laughed crowd on its word: ${people[1][0].delay}`);
  assert.ok(people[2][0].delay! > 0.5,
    `wept crowd on its word: ${people[2][0].delay}`);
  assert.equal(people[3].length, 0, 'no one cheered, no crowd');
  assert.equal(people[4].length, 0, 'nobody laughed, no crowd');
});

test('owner verdict: arc motion curves, idioms and denied arcs do not', () => {
  // Probe: circled/twirled/spiralled cast no verb (x/y 0),
  // walked/ran around travelled one straight strip, jumped
  // over/across bounced in place, jumped up/down were the
  // identical bounce, turned around rotated with no reversal.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  // Around curves through (lift mid-path) and lands ahead,
  // not a straight strip; circle curves out and back near
  // its start; spin turns on the spot.
  for (const c of ['She walked around the market',
    'The children ran around the courtyard',
    'The ferry went around the bend']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} lands ahead`);
    assert.ok(Math.min(...ys(c)) < -0.5, `${c} curves, not straight`);
    assert.ok(Math.max(...rs(c)) > 1.5, `${c} banks into the curve`);
  }
  for (const c of ['The boat circled the island',
    'The birds circled above the field']) {
    assert.ok(Math.max(...xs(c)) > 1, `${c} curves out`);
    assert.ok(Math.abs(xs(c).at(-1)!) < 0.5, `${c} comes back near start`);
    assert.equal(plan(c).subject.exitAnimation, 'rotate-out', c);
  }
  for (const c of ['The dancer spun around the courtyard',
    'The dancer twirled across the stage']) {
    assert.ok(Math.max(...rs(c)) > 4, `${c} turns`);
    assert.ok(Math.abs(xs(c).at(-1)!) < 0.5, `${c} stays on the spot`);
  }
  // Turnaround reverses; around the corner travels through.
  assert.ok(xs('The ferry turned around at the jetty').at(-1)! < -1,
    'turned around reverses');
  assert.ok(xs('He turned around the corner').at(-1)! > 1.5,
    'around the corner travels through');
  // Spiral particle is the vertical direction, curve on top.
  assert.ok(ys('Smoke spiralled up from the chimney').at(-1)! < -1.5
    && Math.max(...xs('Smoke spiralled up from the chimney')) > 0.5,
  'spiralled up curves up');
  assert.ok(ys('The leaf spiralled down to the ground').at(-1)! > 1.5
    && Math.max(...xs('The leaf spiralled down to the ground')) > 0.5,
  'spiralled down curves down');
  // Leap crosses and lands; jump up lands back, jump down
  // lands lower — not one identical bounce.
  for (const c of ['She hopped over the puddle',
    'The frog leapt across the pond',
    'The ball bounced over the wall']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} crosses`);
    assert.ok(Math.min(...ys(c)) < -1, `${c} arcs`);
    assert.equal(ys(c).at(-1), 0, `${c} lands`);
  }
  assert.ok(Math.min(...ys('The children jumped up with joy')) < -1
    && ys('The children jumped up with joy').at(-1) === 0,
  'jumped up lands back');
  assert.ok(ys('The goat jumped down from the rock').at(-1)! > 1,
    'jumped down lands lower');
  // Metaphor/object/setting and denied/future arcs cast no
  // curve; an asserted arc after a denial does.
  for (const c of ['Prices jumped sharply',
    'Her heart leapt with joy',
    'The children jumped rope',
    'He looked around the room',
    'The road turned around the hill',
    'She spun the wheel around',
    'Tomorrow the boat will circle the island',
    'She did not walk around the market',
    'She hoped to twirl across the stage']) {
    assert.equal(xs(c).at(-1), 0, c);
    assert.equal(ys(c).at(-1), 0, c);
    assert.ok(!rs(c).some(v => Math.abs(v) > 0.01), c);
  }
  assert.ok(xs('She did not walk around the market, she ran around the courtyard')
    .at(-1)! > 1.5, 'asserted arc after denial curves');
  // Same line rebuilt: identical curve.
  assert.deepEqual(plan('The boat circled the island').subject.motionTracks,
    plan('The boat circled the island').subject.motionTracks);
});

test('owner verdict: companion arrival and leave follow line intensity, not one nature clock', () => {
  // Probe 2026-12-25: forest in fierce storm vs soft breeze,
  // train rushing vs crawling past, candle flickering
  // fiercely vs glowing faintly — entrance/exit factors were
  // byte-identical per nature (1.12/1.0, 0.88/0.9, 0.72/0.85);
  // only the living loop heard the line. Arrival/leave are
  // motion too: strong brings the companion sooner, soft
  // later, and a denied intensity enacts neither.
  const cast = (kind: string, caption: string) =>
    companionMotionFor({ kind: kind as never, caption });
  const storm = cast('forest',
    'The boat crossed while the forest swayed in a fierce storm');
  const breeze = cast('forest',
    'The boat crossed while the forest swayed in a soft breeze');
  assert.ok(storm.entranceFactor < breeze.entranceFactor - 0.1,
    `storm forest arrives sooner: ${storm.entranceFactor} vs ${breeze.entranceFactor}`);
  assert.ok(storm.exitFactor < breeze.exitFactor - 0.08,
    `storm forest leaves sooner: ${storm.exitFactor} vs ${breeze.exitFactor}`);
  const rushed = cast('train',
    'The station watched as the train rushed past');
  const crawled = cast('train',
    'The station watched as the train crawled past');
  assert.ok(rushed.entranceFactor < crawled.entranceFactor - 0.08,
    'rushed train arrives sooner than crawled train');
  assert.ok(rushed.exitFactor < crawled.exitFactor - 0.06,
    'rushed train leaves sooner than crawled train');
  const fierce = cast('candle',
    'The letter waited while the candle flickered fiercely');
  const faint = cast('candle',
    'The letter waited while the candle glowed faintly');
  assert.ok(fierce.entranceFactor < faint.entranceFactor - 0.06,
    'fierce candle arrives sooner than faint candle');
  assert.ok(fierce.exitFactor < faint.exitFactor - 0.05,
    'fierce candle leaves sooner than faint candle');
  // Denied intensity enacts neither direction; an asserted
  // soft intensity after the denial still slows the cast.
  const denied = cast('forest',
    'The boat crossed, no storm touched the forest');
  const neutral = cast('forest',
    'The boat crossed while the forest stood beside the river');
  assert.ok(Math.abs(denied.entranceFactor - neutral.entranceFactor) < 0.09,
    'denied storm does not quicken the forest arrival');
  assert.ok(denied.loopFactor < storm.loopFactor,
    'denied storm does not quicken the forest life');
  const contrast = cast('forest',
    'The boat crossed, not a fierce storm but a soft breeze moved the forest');
  assert.ok(contrast.entranceFactor > storm.entranceFactor + 0.1,
    'asserted breeze after denied storm slows the arrival');
  assert.ok(contrast.loopFactor < neutral.loopFactor,
    'asserted breeze after denied storm slows the life');
  // Neighbouring same-nature companions are not one clock,
  // and the same line rebuilt keeps its cast exactly.
  const a = cast('forest', 'The boat crossed beside the forest');
  const b = cast('forest', 'The ferry waited beside the forest');
  assert.notEqual(a.entranceFactor, b.entranceFactor,
    'same-nature companions shade by line');
  assert.deepEqual(cast('forest', 'The boat crossed beside the forest'), a,
    'same line rebuilt, same companion cast');
  // Still companion rests exactly as before.
  const still = companionMotionFor({ kind: 'forest' as never,
    caption: 'The forest stood still in a fierce storm', still: true });
  assert.equal(still.animation, 'fade');
  assert.equal(still.loopAnimation, 'none');
  assert.equal(still.exitAnimation, 'fade-out');
});

test('owner verdict: paired-direction phrases oscillate on their axis, denied and idiom phrases rest', () => {
  // Probe 2026-12-25: paced back and forth travelled x=0,
  // waved side to side cast nothing, drifted in and out
  // travelled one way and left slide-right-out, bounced up
  // and down only jumped up, and turned round and round
  // reversed left on the turnaround arc.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  // Back/forth and side/side swing sideways both ways and
  // return near the start; the leave does not depart one way.
  for (const c of ['She paced back and forth in the room',
    'The boat rocked back and forth on the waves',
    'The pendulum swung to and fro',
    'The flag waved side to side in the wind',
    'He shook his head from side to side']) {
    assert.ok(Math.max(...xs(c)) > 0.7, `${c} swings one way`);
    assert.ok(Math.min(...xs(c)) < -0.7, `${c} swings back`);
    assert.equal(xs(c).at(-1), 0, `${c} returns near start`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Up/down rises AND falls; in/out enters and returns.
  const bounce = 'The child bounced up and down on the bed';
  assert.ok(Math.min(...ys(bounce)) < -0.8, 'bounced up');
  assert.ok(Math.max(...ys(bounce)) > 0.5, 'and down');
  assert.equal(ys(bounce).at(-1), 0, 'lands back');
  const harbour = 'The boat drifted in and out of the harbour';
  assert.ok(Math.max(...xs(harbour)) > 0.7, 'drifted in');
  assert.ok(Math.min(...xs(harbour)) < -0.2, 'and out again');
  assert.equal(xs(harbour).at(-1), 0, 'returns');
  assert.equal(plan(harbour).subject.exitAnimation, 'fade-out',
    'in and out does not leave one way');
  // Round and round turns in place, never a reversal travel.
  const wheel = 'The wheel turned round and round';
  assert.ok(Math.max(...rs(wheel)) > 4, 'wheel turns');
  assert.ok(Math.abs(xs(wheel).at(-1)!) < 0.5, 'wheel stays');
  assert.equal(plan(wheel).subject.animation, 'rotate-in', wheel);
  assert.equal(plan(wheel).subject.exitAnimation, 'rotate-out', wheel);
  // Up and down the lane paces along it, sideways.
  const lane = 'She walked up and down the lane looking for the house';
  assert.ok(Math.max(...xs(lane)) > 0.7 && Math.min(...xs(lane)) < -0.7,
    'up and down the lane paces sideways');
  // Intensity widens the swing; gentle narrows it.
  assert.ok(Math.max(...xs('The boat rocked wildly back and forth in the storm'))
    > Math.max(...xs('The boat rocked gently back and forth')) + 0.3,
  'wild swing wider than gentle');
  // Denied, future, hoped/waited-for and idiom phrases cast
  // no oscillation; an asserted phrase after a denial does.
  for (const c of ['She did not pace back and forth in the room',
    'Tomorrow the boat will swing back and forth',
    'She hoped to swing back and forth on the swing',
    'She waited for the boat to come in and out of the harbour',
    'He stayed in and out of trouble all year']) {
    assert.ok(!xs(c).some(v => Math.abs(v) > 0.01), c);
    assert.ok(!ys(c).some(v => Math.abs(v) > 0.01), c);
  }
  assert.ok(Math.max(...xs(
    'She did not pace back and forth, she rocked back and forth in the chair')) > 0.7,
  'asserted oscillation after denial swings');
  // Same line rebuilt: identical swing.
  assert.deepEqual(plan(harbour).subject.motionTracks,
    plan(harbour).subject.motionTracks);
});

test('owner verdict: extra objects do not copy each other, not only the composed three', () => {
  // Probe 2026-12-25 through the bridge: scenes naming five
  // things gave extra-1 and extra-2 the SAME living loop
  // (sway/sway in both probed scenes) — each extra avoided
  // subject/relation/tertiary channels but never the extra
  // cast before it, so the 4th and 5th layers lived in
  // lockstep, the sameness she named. Same-nature extras
  // also shared one seed clock (seed from caption only).
  const lines = [
    'The boat crossed the river past the lighthouse and the train near the village market',
    'Children walked to the school past the river bridge and the market stalls with baskets',
  ];
  const { scenes } = enhanceGeneratedScenes(
    lines.map((caption, i) => ({ ...mk(caption, i), duration: 5 })),
    '16:9', {});
  for (const s of scenes) {
    const extras = s.elements.filter(e =>
      /-director-extra-\d+$/.test(e.id));
    assert.ok(extras.length >= 2,
      `scene composes two extras: ${s.caption}`);
    assert.notEqual(extras[0].loopAnimation, extras[1].loopAnimation,
      `extras live on different channels: ${extras.map(e => e.loopAnimation)}`);
    assert.notEqual(extras[1].loopAnimation, 'none',
      'crowded scene fifth layer still lives, not frozen');
    assert.notEqual(extras[0].animation, extras[1].animation,
      `extras arrive on different channels: ${extras.map(e => e.animation)}`);
  }
  // Salt shades a same-nature companion off its neighbour's
  // clock; no salt keeps the previous cast exactly.
  const base = companionMotionFor({ kind: 'forest' as never,
    caption: 'The boat crossed beside the forest' });
  const salted = companionMotionFor({ kind: 'forest' as never,
    caption: 'The boat crossed beside the forest', salt: 1 });
  assert.notEqual(salted.entranceFactor, base.entranceFactor,
    'salted companion arrival shades off the neighbour clock');
  assert.deepEqual(companionMotionFor({ kind: 'forest' as never,
    caption: 'The boat crossed beside the forest' }), base,
    'unsalted cast unchanged, same line rebuilt identically');
});

test('owner verdict: companion hears its own clause intensity, not the neighbour clause', () => {
  // Probe 2026-12-25: a calm forest beside a rushed boat and
  // a storm forest beside a drifting boat arrived/lived/left
  // on identical factors — heavy won the WHOLE caption, so
  // the neighbour clause cast the companion. A crawling
  // train under a loud crowd arrived fast; a faint candle
  // beside a rushed train flickered fast.
  const cast = (kind: string, caption: string, ownText: string) =>
    companionMotionFor({ kind: kind as never, caption, ownText });
  const calmForest = cast('forest',
    'The boat rushed past while the forest stood calm', 'forest');
  const stormForest = cast('forest',
    'The boat drifted slowly while the forest swayed in a fierce storm',
    'forest');
  assert.ok(calmForest.entranceFactor > stormForest.entranceFactor + 0.15,
    `calm forest arrives later than storm forest: ${calmForest.entranceFactor} vs ${stormForest.entranceFactor}`);
  assert.ok(calmForest.loopFactor < stormForest.loopFactor - 0.15,
    'calm forest lives slower than storm forest');
  assert.ok(calmForest.exitFactor > stormForest.exitFactor + 0.1,
    'calm forest leaves later than storm forest');
  const crawled = cast('train',
    'The crowd cheered loudly while the train crawled past', 'train');
  const rushed = cast('train',
    'The candle glowed faintly while the train rushed past', 'train');
  assert.ok(crawled.entranceFactor > rushed.entranceFactor + 0.1,
    'crawled train arrives later despite the loud crowd');
  assert.ok(crawled.loopFactor < rushed.loopFactor - 0.2,
    'crawled train lives slower despite the loud crowd');
  const faint = cast('candle',
    'The train rushed past while the candle glowed faintly', 'candle');
  const fierce = cast('candle',
    'The village slept quietly while the candle flickered fiercely',
    'candle');
  assert.ok(faint.loopFactor < fierce.loopFactor - 0.2,
    'faint candle lives slower despite the rushed train');
  // Denied intensity in the companion's own clause is its
  // judgement: the neighbour's rush does not quicken it.
  const denied = cast('forest',
    'The boat rushed past while no storm touched the forest', 'forest');
  assert.ok(denied.entranceFactor > stormForest.entranceFactor + 0.05,
    'denied storm forest is not quickened by the rushed boat');
  // A fronted scene setting still reaches a companion whose
  // own clause carries no intensity, and no own text keeps
  // the established whole-line cast exactly.
  const setting = cast('forest',
    'In a fierce storm, the boat crossed beside the forest', 'forest');
  const whole = companionMotionFor({ kind: 'forest' as never,
    caption: 'In a fierce storm, the boat crossed beside the forest' });
  assert.deepEqual(setting, whole,
    'fronted storm setting still casts the forest, cast unchanged');
  assert.deepEqual(companionMotionFor({ kind: 'forest' as never,
    caption: 'The boat rushed past while the forest stood calm',
    ownText: 'lighthouse' }),
    companionMotionFor({ kind: 'forest' as never,
      caption: 'The boat rushed past while the forest stood calm' }),
    'unmentioned companion keeps the whole-line cast');
  // The relation loop hears its own clause too (it was the
  // one companion life with no intensity at all): same line,
  // naming the relation slows its loop against the whole
  // caption's rush.
  const plan = (relationText?: string) => planSceneMotion({
    caption: 'The boat rushed past while the forest stood calm',
    meaning: extractMeaning(
      'The boat rushed past while the forest stood calm'),
    subjectKind: 'boat' as never, relationKind: 'forest' as never,
    relationText, duration: 4, index: 1, seed: 7, accent: '#fff',
    hero: 'Boat', cueSec: 1.2, hasRelation: true, total: 5,
  });
  assert.ok(plan('forest').relation.loopSpeed
    < plan().relation.loopSpeed,
    `relation loop follows its calm clause: ${plan('forest').relation.loopSpeed} vs ${plan().relation.loopSpeed}`);
  // Relation arrival/leave hear the own clause too (probe:
  // naming the relation slowed only the loop; entrance
  // 0.933s and exit 0.55s stayed identical to the whole-
  // caption cast, so the neighbour's rush still brought
  // the calm forest in and took it out).
  assert.ok(plan('forest').relation.entranceDuration
    > plan().relation.entranceDuration + 0.1,
    `calm relation arrives later than whole-caption cast: ${plan('forest').relation.entranceDuration} vs ${plan().relation.entranceDuration}`);
  assert.ok(plan('forest').relation.exitDuration
    > plan().relation.exitDuration + 0.05,
    `calm relation leaves later than whole-caption cast: ${plan('forest').relation.exitDuration} vs ${plan().relation.exitDuration}`);
  // Tertiary scales from the unshaded base window, so the
  // relation clause's calm never slows the third layer.
  assert.equal(plan('forest').tertiary.entranceDuration,
    plan().tertiary.entranceDuration,
    'tertiary arrival does not inherit relation calm');
  assert.equal(plan('forest').tertiary.exitDuration,
    plan().tertiary.exitDuration,
    'tertiary leave does not inherit relation calm');
  const planFor = (caption: string, relationText?: string) =>
    planSceneMotion({
      caption, meaning: extractMeaning(caption),
      subjectKind: 'boat' as never, relationKind: 'forest' as never,
      relationText, duration: 4, index: 1, seed: 7, accent: '#fff',
      hero: 'Boat', cueSec: 1.2, hasRelation: true, total: 5,
    });
  // Denied storm in the relation clause: the rushed boat
  // does not quicken its arrival or leave.
  const deniedLine = 'The boat rushed past while no storm touched the forest';
  assert.ok(planFor(deniedLine, 'forest').relation.entranceDuration
    > planFor(deniedLine).relation.entranceDuration + 0.05,
    'denied-storm relation is not quickened by the rushed boat');
  assert.ok(planFor(deniedLine, 'forest').relation.exitDuration
    > planFor(deniedLine).relation.exitDuration,
    'denied-storm relation leave is not quickened either');
  // Fronted scene setting still reaches the relation, and
  // naming it changes nothing there.
  const settingLine = 'In a fierce storm, the boat crossed beside the forest';
  assert.equal(planFor(settingLine, 'forest').relation.entranceDuration,
    planFor(settingLine).relation.entranceDuration,
    'fronted storm setting casts relation arrival unchanged');
  assert.equal(planFor(settingLine, 'forest').relation.exitDuration,
    planFor(settingLine).relation.exitDuration,
    'fronted storm setting casts relation leave unchanged');
  // A still relation rests at its exact slow fade: the
  // neighbour's rush never quickens it.
  const stillLine = 'The boat rushed past while the forest stood still';
  assert.equal(planFor(stillLine, 'forest').relation.entranceDuration,
    planFor(stillLine, 'forest').relation.entranceBaseDuration,
    'still relation arrival unshaded by neighbour rush');
  assert.equal(planFor(stillLine, 'forest').relation.exitDuration,
    planFor(stillLine, 'forest').relation.exitBaseDuration,
    'still relation leave unshaded by neighbour rush');
  assert.equal(planFor(stillLine, 'forest').relation.loopAnimation,
    'none', 'still relation loop rests');
});

test('owner verdict: passage shapes its path, idioms and setting shapes do not', () => {
  // Probe 2026-12-25: ducked under / squeezed through /
  // slipped between / passed under / stepped over cast NO
  // verb at all (x/y 0, nature fallback), climbed over the
  // wall rose straight up and never landed on the other
  // side, jumped the fence / leapt the ditch / vaulted the
  // gate bounced in place, jumped to her feet was a plain
  // bounce, and looped/curved/wound/zigzagged cast nothing.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  // Under dips below and lands level ahead, entering and
  // leaving in the travel direction.
  for (const c of ['She ducked under the branch',
    'The boat passed under the bridge']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} passes through`);
    assert.ok(Math.max(...ys(c)) > 0.5, `${c} dips under`);
    assert.equal(ys(c).at(-1), 0, `${c} lands level`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  // Over lifts gently and lands on the other side — climbed
  // over no longer rises and stays up.
  for (const c of ['He climbed over the wall',
    'She stepped over the puddle']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} crosses`);
    assert.ok(Math.min(...ys(c)) < -0.7, `${c} lifts over`);
    assert.equal(ys(c).at(-1), 0, `${c} lands other side`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  // Through/between weaves an S, banking both ways.
  for (const c of ['The children squeezed through the gate',
    'She slipped between the stalls',
    'He crawled through the tunnel',
    'She zigzagged through the crowd',
    'She wound through the crowd to the gate',
    'The boat curved around the bend']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} travels through`);
    assert.ok(Math.min(...ys(c)) < -0.4, `${c} weaves up`);
    assert.ok(Math.max(...ys(c)) > 0.2, `${c} weaves back down`);
    assert.ok(Math.max(...rs(c)) > 1.2
      && Math.min(...rs(c)) < -1, `${c} banks both ways`);
  }
  // Looped around completes the loop, back near its start.
  const looped = 'The boat looped around the island';
  assert.ok(Math.max(...xs(looped)) > 1, 'looped curves out');
  assert.ok(Math.abs(xs(looped).at(-1)!) < 0.5, 'looped comes back');
  assert.equal(plan(looped).subject.exitAnimation, 'rotate-out', looped);
  // A jumped object is crossed; to her feet rises and lands
  // standing where she was.
  for (const c of ['She jumped the fence into the garden',
    'She leapt the ditch', 'He vaulted the gate']) {
    assert.ok(xs(c).at(-1)! > 1.5, `${c} crosses`);
    assert.ok(Math.min(...ys(c)) < -1, `${c} arcs`);
    assert.equal(ys(c).at(-1), 0, `${c} lands`);
  }
  for (const c of ['She jumped to her feet',
    'He sprang to his feet']) {
    assert.ok(Math.min(...ys(c)) < -1, `${c} rises`);
    assert.equal(ys(c).at(-1), 0, `${c} lands standing`);
    assert.ok(Math.abs(xs(c).at(-1)!) < 0.5, `${c} stays in place`);
  }
  // Smoke curls up in a spiral; a dipping kite descends.
  const smoke = 'Smoke curled from the chimney';
  assert.ok(ys(smoke).at(-1)! < -1.5
    && Math.max(...xs(smoke)) > 0.5, 'curled smoke spirals up');
  assert.ok(ys('The kite dipped toward the field').at(-1)! > 1.5,
    'dipped kite descends');
  // Idiom, abstract object, setting shape and denied/future/
  // hoped passage cast no shaped path; an asserted passage
  // after a denial does.
  for (const c of ['He ducked the question',
    'He squeezed the lemon into the bowl',
    'She passed the exam with joy',
    'He passed over the detail in silence',
    'He jumped the gun at the start',
    'The children jumped rope in the yard',
    'She jumped at the chance',
    'The road curved around the hill',
    'The river wound through the valley',
    'The road wound through the hills',
    'The wound healed slowly',
    'She fed the duck beside the pond',
    'She did not duck under the branch',
    'Tomorrow she will squeeze through the gate',
    'She hoped to slip between the stalls']) {
    assert.equal(xs(c).at(-1), 0, c);
    assert.equal(ys(c).at(-1), 0, c);
  }
  assert.ok(xs('She did not jump the fence, she climbed over the wall')
    .at(-1)! > 1.5, 'asserted passage after denial crosses');
  // Ran through her notes is idiom: the bare journey verb
  // travels straight, but no passage weave is cast.
  const notes = 'She ran through her notes before class';
  assert.ok(Math.max(...ys(notes)) - Math.min(...ys(notes)) < 0.2,
    'ran through notes does not weave');
  assert.ok(!rs(notes).some(v => Math.abs(v) > 0.01),
    'ran through notes does not bank');
  // Walked over TO a place is a plain journey, no lift.
  const overTo = 'She walked over to the window';
  assert.ok(xs(overTo).at(-1)! > 1.5, 'walked over to travels');
  assert.ok(Math.min(...ys(overTo)) > -0.2, 'walked over to does not lift');
  // Same line rebuilt: identical passage.
  assert.deepEqual(plan('She ducked under the branch').subject.motionTracks,
    plan('She ducked under the branch').subject.motionTracks);
});

test('owner verdict: posture moves into its held pose, idioms and denied posture rest', () => {
  // Probe 2026-12-25: sat/knelt/crouched/bent/leaned/peeked/
  // bowed/stooped/squatted cast nothing at x/y 0, sat down
  // entered slide-up against the spoken move, and reached up
  // travelled sideways. A posture now moves into a held pose.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  // Settle sinks and stays seated, entering downward, held
  // to the cut instead of sinking out.
  for (const c of ['She sat down on the step',
    'He knelt down beside the bed',
    'She crouched down behind the wall',
    'The children squatted by the fire',
    'He lay down on the mat']) {
    assert.ok(ys(c).at(-1)! > 0.8, `${c} settles down and holds`);
    assert.equal(plan(c).subject.animation, 'slide-down', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Bend/bow/stoop tilts down and stays bent.
  for (const c of ['He bent over the desk', 'She bowed her head',
    'He stooped under the beam', 'She hunched over the sewing']) {
    assert.ok(ys(c).at(-1)! > 0.6, `${c} bends down`);
    assert.ok(rs(c).at(-1)! > 3, `${c} tilts and holds`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Lean shifts and tilts toward its particle.
  const fwd = 'She leaned forward to listen';
  assert.ok(xs(fwd).at(-1)! > 0.8 && rs(fwd).at(-1)! > 2, 'lean forward');
  assert.equal(plan(fwd).subject.animation, 'slide-right', fwd);
  const back = 'He leaned back in the chair';
  assert.ok(xs(back).at(-1)! < -0.8 && rs(back).at(-1)! < -2, 'lean back');
  assert.equal(plan(back).subject.animation, 'slide-left', back);
  // Peek slides out, tilts, and partly comes back.
  for (const c of ['He peeked around the door',
    'She peered through the fence', 'She leaned out of the window']) {
    assert.ok(Math.max(...xs(c)) > 0.9, `${c} peeks out`);
    assert.ok(xs(c).at(-1)! < Math.max(...xs(c)), `${c} partly returns`);
    assert.ok(Math.max(...rs(c)) > 2.5, `${c} tilts out`);
  }
  // Reach stretches up/out and holds — not a sideways journey.
  for (const c of ['He reached up for the jar',
    'She stretched up to the shelf']) {
    assert.ok(ys(c).at(-1)! < -0.8, `${c} reaches up`);
    assert.ok(Math.abs(xs(c).at(-1)!) < 0.6, `${c} does not travel sideways`);
    assert.equal(plan(c).subject.animation, 'slide-up', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  assert.ok(xs('He reached out to the child').at(-1)! > 0.9,
    'reach out stretches toward');
  assert.ok(ys('She sat up in bed').at(-1)! < -0.6, 'sit up rises and holds');
  // Oscillation outranks posture: leaned back and forth swings.
  const swing = 'She leaned back and forth in the chair';
  assert.ok(Math.max(...xs(swing)) > 0.9
    && Math.min(...xs(swing)) < -0.9, 'leaned back and forth swings');
  // Idiom and denied/future/hoped posture cast no pose.
  for (const c of ['He bent the rule for her',
    'She bowed out of the contest',
    'He leaned on her friends for support',
    'He stretched the truth a little',
    'She sat the exam in June',
    'She laid down the book',
    'She did not sit down, she stood by the door',
    'Tomorrow she will kneel down',
    'She hoped to lean forward']) {
    assert.equal(xs(c).at(-1), 0, c);
    assert.equal(ys(c).at(-1), 0, c);
  }
  // Reached the station is still the arrival journey.
  assert.ok(xs('She reached the station at dawn').at(-1)! > 1.5,
    'reached the station travels');
  // Same line rebuilt: identical posture.
  assert.deepEqual(plan('She sat down on the step').subject.motionTracks,
    plan('She sat down on the step').subject.motionTracks);
});

test('owner verdict: subject arrival and leave follow its own clause, not one nature clock', () => {
  // Probe 2026-12-25: rushed and drifted boats left in
  // exactly 0.45s both, entrances only seed shade apart,
  // and a neutral crossing arrived slower than either —
  // companion arrival/leave had learned line intensity,
  // the subject's own clock had not. Naming the subject
  // judges its clause alone: drift beside a storm forest
  // is slow, neutral beside storm/calm is neutral, a
  // comma-fronted storm setting still casts it, denied
  // rush and stillness rest exact.
  const plan = (caption: string, named = true) => planSceneMotion({
    caption, meaning: extractMeaning(caption),
    subjectKind: 'boat' as never, relationKind: 'forest' as never,
    relationText: 'forest',
    ...(named ? { subjectText: 'boat' } : {}),
    duration: 4, index: 1, seed: 7, accent: '#fff',
    hero: 'Boat', cueSec: 1.2, hasRelation: true, total: 5,
  });
  const drift = 'The boat drifted slowly while the forest swayed in a fierce storm';
  assert.ok(plan(drift).subject.entranceDuration
    > plan(drift, false).subject.entranceDuration + 0.15,
    `drifting subject arrives later than whole-caption cast: ${plan(drift).subject.entranceDuration} vs ${plan(drift, false).subject.entranceDuration}`);
  assert.ok(plan(drift).subject.exitDuration
    > plan(drift, false).subject.exitDuration + 0.05,
    'drifting subject leaves later than whole-caption cast');
  // Tertiary scales from unshaded bases: subject calm
  // never slows the third layer.
  assert.equal(plan(drift).tertiary.entranceDuration,
    plan(drift, false).tertiary.entranceDuration,
    'tertiary arrival does not inherit subject calm');
  assert.equal(plan(drift).tertiary.exitDuration,
    plan(drift, false).tertiary.exitDuration,
    'tertiary leave does not inherit subject calm');
  const rush = 'The boat rushed past while the forest stood calm';
  assert.ok(plan(rush).subject.entranceDuration
    < plan(drift).subject.entranceDuration - 0.1,
    'rushed subject arrives sooner than drifting subject');
  assert.ok(plan(rush).subject.exitDuration
    < plan(drift).subject.exitDuration - 0.1,
    'rushed subject leaves sooner than drifting subject');
  // Neutral subject: neighbour storm does not quicken it,
  // neighbour calm does not slow it.
  const neutralStorm = 'The boat crossed the river while the forest swayed in a fierce storm';
  assert.ok(plan(neutralStorm).subject.entranceDuration
    > plan(neutralStorm, false).subject.entranceDuration + 0.05,
    'neutral subject not quickened by neighbour storm');
  const neutralCalm = 'The boat crossed the river while the forest stood calm';
  assert.ok(plan(neutralCalm).subject.entranceDuration
    < plan(neutralCalm, false).subject.entranceDuration - 0.05,
    'neutral subject not slowed by neighbour calm');
  // Fronted setting, denied rush, still subject: naming
  // changes nothing, exact cast preserved.
  for (const c of [
    'In a fierce storm, the boat crossed beside the forest',
    'The boat did not rush past the forest',
    'The boat stood still while the forest swayed in a fierce storm',
  ]) {
    assert.equal(plan(c).subject.entranceDuration,
      plan(c, false).subject.entranceDuration, c);
    assert.equal(plan(c).subject.exitDuration,
      plan(c, false).subject.exitDuration, c);
  }
  assert.equal(plan('The boat stood still while the forest swayed in a fierce storm')
    .subject.loopAnimation, 'none', 'still subject loop rests');
  // Earned loop hears the own clause too: a slow heart
  // beside a raging storm does not beat at storm pace.
  const heart = (named: boolean) => planSceneMotion({
    caption: 'The heart beat slowly while the storm raged outside',
    meaning: extractMeaning(
      'The heart beat slowly while the storm raged outside'),
    subjectKind: 'heart' as never,
    ...(named ? { subjectText: 'heart' } : {}),
    duration: 4, index: 1, seed: 7, accent: '#fff',
    hero: 'Heart', cueSec: 1, hasRelation: false, total: 5,
  });
  assert.ok(heart(true).subject.loopSpeed
    < heart(false).subject.loopSpeed - 0.2,
    `slow heart beats slower than whole-caption cast: ${heart(true).subject.loopSpeed} vs ${heart(false).subject.loopSpeed}`);
});

test('owner verdict: subject journey speed and distance hear its own clause, not the neighbour', () => {
  // Probe 2026-12-25: a neutral boat crossing beside
  // children who rushed covered 47% of its strip by the cue
  // and breathed at 0.48, beside strolling children 22% and
  // 0.36; children walking far stretched the boat's crossing
  // to 3.21, a few steps shrank it to 1.31. Arrival/leave/
  // loop already judged the subject clause; its journey
  // timing, distance and generic breath still read the
  // whole caption. Naming the subject judges its clause
  // alone; its own rush/drift and far/little still cast,
  // a comma-fronted setting still rides along.
  const plan = (caption: string, named = true) => planSceneMotion({
    caption, meaning: extractMeaning(caption),
    subjectKind: 'boat' as never, relationKind: 'forest' as never,
    relationText: 'forest',
    ...(named ? { subjectText: 'boat' } : {}),
    duration: 4, index: 1, seed: 7, accent: '#fff',
    hero: 'Boat', cueSec: 1.2, hasRelation: true, total: 5,
  });
  const xs = (c: string, named = true) =>
    plan(c, named).subject.motionTracks.x!.map(k => k.value);
  const neutral = [
    'The boat crossed the river while the children rushed along the bank',
    'The boat crossed the river while the children strolled along the bank',
    'The boat crossed the river while the children walked far across the country',
    'The boat crossed the river while the children walked a few steps',
  ];
  for (const c of neutral)
    assert.deepEqual(xs(c), xs(neutral[0]),
      `neighbour speed/distance does not cast the subject: ${c}`);
  assert.ok(xs(neutral[0])[1] < xs(neutral[0], false)[1] - 0.2,
    'rushed neighbour no longer hurries the neutral subject by the cue');
  assert.ok(plan(neutral[0]).subject.loopSpeed
    < plan(neutral[0], false).subject.loopSpeed - 0.03,
    'rushed neighbour no longer quickens the generic breath');
  assert.ok(plan(neutral[1]).subject.loopSpeed
    > plan(neutral[1], false).subject.loopSpeed + 0.03,
    'strolling neighbour no longer slows the generic breath');
  // Own spoken speed/distance still cast exactly.
  const rushFar = 'The boat rushed far across the river beside the forest';
  const driftLittle = 'The boat drifted a little beside the forest';
  assert.deepEqual(xs(rushFar), xs(rushFar, false));
  assert.deepEqual(xs(driftLittle), xs(driftLittle, false));
  assert.ok(xs(rushFar).at(-1)! > xs(driftLittle).at(-1)! + 1.5,
    'own far crossing still travels further than own little drift');
  assert.ok(xs(rushFar)[1] / xs(rushFar).at(-1)!
    > xs(driftLittle)[1] / xs(driftLittle).at(-1)! + 0.2,
    'own rush still covers more of its strip by the cue');
  // Fronted setting and denied rush: naming changes nothing.
  for (const c of [
    'In a fierce storm, the boat crossed beside the forest',
    'The boat did not rush past the forest',
  ]) assert.deepEqual(xs(c), xs(c, false), c);
});

test('owner verdict: subject verb and direction hear its own clause, not the neighbour', () => {
  // Probe 2026-12-25: children who sank/rose/came back/
  // headed north or west, a wheel spinning round and round,
  // children sitting down and a ball rolling — all in the
  // neighbour clause — cast the named boat's carrying move:
  // it sank, rose, returned, travelled up/left, oscillated,
  // sat and rolled though its own clause only crossed.
  // Speed/distance already judged the subject clause; the
  // verb, direction and shape now do too.
  const plan = (caption: string, named = true) => planSceneMotion({
    caption, meaning: extractMeaning(caption),
    subjectKind: 'boat' as never, relationKind: 'forest' as never,
    relationText: 'forest',
    ...(named ? { subjectText: 'boat' } : {}),
    duration: 4, index: 1, seed: 7, accent: '#fff',
    hero: 'Boat', cueSec: 1.2, hasRelation: true, total: 5,
  });
  const cast = (c: string, named = true) => {
    const p = plan(c, named).subject;
    return [p.animation, p.exitAnimation,
      p.motionTracks.x!.map(k => k.value),
      p.motionTracks.y!.map(k => k.value)];
  };
  const neighbours = [
    'The children sank the toy while the boat crossed the river',
    'The children rose early while the boat crossed the river',
    'The children came back home while the boat crossed the river',
    'The children headed north while the boat crossed the river',
    'The children headed west while the boat crossed the river',
    'The wheel spun round and round while the boat crossed the river',
    'The children sat down while the boat crossed the river',
    'The ball rolled across the yard while the boat crossed the river',
  ];
  for (const c of neighbours) {
    assert.deepEqual(cast(c), cast(neighbours[0]),
      `neighbour verb does not cast the subject: ${c}`);
    assert.notDeepEqual(cast(c), cast(c, false),
      `unnamed whole-line cast differed, so the clause is what fixed it: ${c}`);
  }
  // Its own verb/direction still cast exactly.
  for (const c of [
    'The boat sank beside the forest',
    'The boat headed north beside the forest',
    'The boat came back home beside the forest',
  ]) assert.deepEqual(cast(c), cast(c, false), c);
});

test('owner verdict: ground travel moves in its own shape, idioms do not travel', () => {
  // Probe 2026-12-25: rolled/followed/chased/pushed/pulled/
  // dragged/hauled cast nothing at x/y 0 on a nature
  // fallback, and rolled down only sank straight down with
  // no rolling travel or turn. Ground travel now moves in
  // its own shape, entrance/track/exit one direction.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  // A roll turns as it travels; down the lane is a rolling
  // diagonal, not a straight sink; a train rolls without
  // its whole body turning over.
  for (const c of ['The ball rolled across the yard',
    'The wheel rolled along the road',
    'She rolled the barrel to the gate']) {
    assert.ok(xs(c).at(-1)! > 2, `${c} rolls across`);
    assert.ok(rs(c).at(-1)! > 8, `${c} turns as it rolls`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  const downLane = 'The barrel rolled down the lane';
  assert.ok(xs(downLane).at(-1)! > 2 && ys(downLane).at(-1)! > 1.2,
    'rolled down the lane travels diagonally');
  assert.ok(rs(downLane).at(-1)! > 8, 'rolled down still turns');
  const train = 'The train rolled past the station';
  assert.ok(xs(train).at(-1)! > 2, 'train rolls past');
  assert.ok(Math.abs(rs(train).at(-1)!) < 4,
    'train body does not turn over');
  // The established vertical slope cast stands: down the
  // slope enters, travels and leaves down with x 0 — the
  // roll still turns on it.
  const slope = 'The cart rolled down the slope to the gate';
  assert.equal(plan(slope).subject.animation, 'slide-down', slope);
  assert.equal(plan(slope).subject.exitAnimation, 'slide-down-out', slope);
  assert.equal(xs(slope).at(-1), 0, 'slope cast stays vertical');
  assert.ok(ys(slope).at(-1)! > 1.2 && rs(slope).at(-1)! > 8,
    'slope roll descends turning');
  // Chase covers more ground than follow, which trails;
  // push/pull/drag move less, in effort steps with a
  // working tilt, drag sagging lowest.
  const chase = 'The cat chased the mouse';
  const follow = 'The dog followed the children';
  assert.ok(xs(chase).at(-1)! > xs(follow).at(-1)! + 0.5,
    'chase covers more ground than follow');
  assert.ok(xs(follow).at(-1)! > 1.5, 'follow travels behind');
  for (const c of ['She pushed the cart to the market',
    'He pulled the rope toward the boat',
    'She dragged the sack across the floor',
    'He hauled the net onto the deck']) {
    assert.ok(xs(c).at(-1)! > 1.2 && xs(c).at(-1)! < 2.1,
      `${c} moves in effort steps`);
    assert.equal(plan(c).subject.animation, 'slide-right', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  assert.ok(Math.max(...rs('She pushed the cart to the market')) > 1.5
    && Math.min(...rs('She pushed the cart to the market')) < -0.4,
    'push rocks with the effort');
  assert.ok(Math.min(...rs('He pulled the rope toward the boat')) < -1.5,
    'pull leans back against the load');
  assert.ok(ys('She dragged the sack across the floor').at(-1)!
    > ys('She pushed the cart to the market').at(-1)!,
    'drag sags lower than push');
  // Back/home returns left through entrance, track and
  // exit; away/off leaves right.
  for (const c of ['The hungry dog followed the baker home',
    'She pushed the cart back to the shed']) {
    assert.ok(xs(c).at(-1)! < -1.5, `${c} returns`);
    assert.equal(plan(c).subject.animation, 'slide-left', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-left-out', c);
  }
  for (const c of ['He chased the goat away from the garden',
    'She dragged the sack off the path']) {
    assert.ok(xs(c).at(-1)! > 1.2, `${c} leaves`);
    assert.equal(plan(c).subject.exitAnimation, 'slide-right-out', c);
  }
  // Oscillation outranks ground travel.
  const swing = 'The ball rolled back and forth on the floor';
  assert.ok(Math.max(...xs(swing)) > 0.9
    && Math.min(...xs(swing)) < -0.9, 'rolled back and forth swings');
  // Idiom, atmosphere, passive sequence and denied/future/
  // hoped ground travel cast no ground move; an asserted
  // pull after a denied push does.
  for (const c of ['She followed the rules of the house',
    'He chased his dreams for years',
    'She pushed her luck at the fair',
    'He pulled strings to get the job',
    'She dragged his feet',
    'He rolled her eyes at the joke',
    'He rolled the dough on the board',
    'Fog rolled in that evening',
    'Thunder rolled over the hills',
    'Dinner was followed by songs',
    'She pushed the meeting back',
    'He pulled the gloves on',
    'The meeting dragged on for hours',
    'She pulled over by the gate',
    'Tomorrow she will drag the sack home',
    'She hoped to chase the mouse']) {
    assert.equal(xs(c).at(-1), 0, c);
    assert.equal(ys(c).at(-1), 0, c);
  }
  assert.ok(xs('She did not push the cart, she pulled it to the shed')
    .at(-1)! > 1.2, 'asserted pull after denial travels');
  assert.ok(xs('She began to push the cart').at(-1)! > 1.2,
    'began to push travels');
  // Same line rebuilt: identical ground travel.
  assert.deepEqual(plan(chase).subject.motionTracks,
    plan(chase).subject.motionTracks);
});

test('owner verdict: in-place trembling moves where it stands, idioms and noun spellings rest', () => {
  // Probe 2026-12-25: trembled/rocked/fluttered/rustled/
  // shook/shivered/flickered/vibrated/flapped/rattled cast
  // nothing at x/y 0 on a nature fallback entrance, so the
  // one motion the line names never happened. Trembling now
  // moves in place in its own shape, entrance/track/exit
  // staying where the object stands.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) => (plan(c).subject.motionTracks.rotation ?? [])
    .map(k => k.value);
  const peak = (a: number[]) => Math.max(...a.map(Math.abs));
  // Every kind moves in place and returns near its start:
  // sideways peak both ways, end at rest, fade/rotate in,
  // fade out — never a travelling slide.
  for (const c of ['Her hands trembled over the letter',
    'She shivered in the cold',
    'The leaves rustled in the wind',
    'The house shook in the storm',
    'The bridge vibrated under the train',
    'The window rattled in the gale']) {
    assert.ok(Math.max(...xs(c)) > 0.15
      && Math.min(...xs(c)) < -0.15, `${c} shudders both ways`);
    assert.equal(xs(c).at(-1), 0, `${c} returns to rest`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The boat rocked on the waves',
    'The curtain fluttered in the breeze',
    'The flag flapped above the school',
    'The flag swayed above the school',
    'The bird flapped its wings']) {
    assert.ok(peak(rs(c)) > 1.2, `${c} tilts as it moves`);
    assert.equal(xs(c).at(-1), 0, `${c} stays in place`);
    assert.equal(plan(c).subject.animation, 'rotate-in', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Shapes differ by kind: a rock tilts wider than a
  // tremble shudders, a flutter lifts higher than a rustle,
  // a shake judders harder than a tremble.
  assert.ok(peak(rs('The boat rocked on the waves'))
    > peak(rs('Her hands trembled over the letter')) + 0.8,
    'rock tilts wider than tremble');
  assert.ok(Math.min(...ys('The flag flapped above the school'))
    < Math.min(...ys('The leaves rustled in the wind')) - 0.3,
    'flutter lifts higher than rustle');
  assert.ok(peak(xs('The house shook in the storm'))
    > peak(xs('Her hands trembled over the letter')) + 0.15,
    'shake judders harder than tremble');
  // A flicker breathes in scale, in place; a light blinking
  // flickers, a person blinking does not.
  const candle = 'The candle flickered on the table';
  const scale = plan(candle).subject.motionTracks.scale!
    .map(k => k.value);
  assert.ok(Math.min(...scale) < 0.995
    && Math.max(...scale) > 1.005, 'flicker breathes in scale');
  assert.equal(scale.at(-1), 1, 'flicker settles');
  assert.ok(peak(xs('The light blinked above the door')) > 0.04,
    'light blinked flickers');
  assert.equal(peak(xs('She blinked at the bright light')), 0,
    'person blinking rests');
  // Intensity is spoken: violently shook wider than gently
  // rocked at the same shape family scale, and a denied
  // shiver does not poison an asserted tremble after it.
  assert.ok(peak(xs('The house shook violently in the storm'))
    > peak(xs('The house shook in the storm')),
    'violent shake wider');
  assert.ok(peak(rs('The cradle rocked gently in the corner'))
    < peak(rs('The boat rocked on the waves')),
    'gentle rock narrower');
  assert.ok(peak(xs('She did not shiver, she trembled with cold')) > 0.15,
    'asserted tremble after denial moves');
  assert.ok(peak(xs('She began to tremble')) > 0.15,
    'began to tremble moves');
  // Oscillation outranks trembling; stillness rests it.
  const swing = 'The boat rocked back and forth on the waves';
  assert.ok(Math.max(...xs(swing)) > 0.9
    && Math.min(...xs(swing)) < -0.9, 'rocked back and forth swings');
  assert.equal(peak(xs('Nothing moved, her hands trembling')), 0,
    'scene stillness rests trembling');
  // Noun/adjective spellings, transitive gesture/metaphor
  // and denied/future/hoped trembling cast no tremble.
  // (Rocking a baby to sleep rests as trembling but
  // now moves as sleep — see the wake/sleep guard.)
  for (const c of ['She shook his hand at the gate',
    'He shook his head slowly',
    'The news shook the village',
    'The rocking chair stood by the window',
    'The rock stood by the river',
    'A flutter of wings filled the yard',
    'A rustle in the leaves filled the yard',
    'He did not tremble, he stood firm',
    'Tomorrow the candle will flicker',
    'She hoped the leaves would rustle']) {
    assert.equal(peak(xs(c)), 0, c);
    assert.equal(peak(ys(c)), 0, c);
  }
  // Same line rebuilt: identical trembling.
  assert.deepEqual(plan(candle).subject.motionTracks,
    plan(candle).subject.motionTracks);
});

test('owner verdict: liquid flow falls in its own shape, idioms and noun spellings rest', () => {
  // Probe 2026-12-25: dripped/leaked/spilled/trickled/
  // poured/oozed/streamed/overflowed cast nothing at
  // x/y 0 on a nature fallback entrance, so the one
  // motion the line names never happened. Flow now falls
  // downward in its own shape and does not return.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const peak = (a: number[]) => Math.max(...a.map(Math.abs));
  // Falling kinds enter from above and keep falling out;
  // spreading kinds settle in, stay spread, fade out.
  for (const c of ['Water dripped from the tap',
    'Rain poured from the roof',
    'Tears streamed down her face',
    'She poured the tea into the cup']) {
    assert.ok(ys(c).at(-1)! > 0.9, `${c} ends below its start`);
    assert.equal(plan(c).subject.animation, 'slide-down', c);
    assert.equal(plan(c).subject.exitAnimation, 'slide-down-out', c);
  }
  for (const c of ['The roof leaked in the rain',
    'Milk spilled across the table',
    'The stream trickled over the stones',
    'Oil oozed from the cracked jar',
    'The bucket overflowed in the yard']) {
    assert.ok(ys(c).at(-1)! > 0.5, `${c} sinks and stays`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Shapes differ by kind: a pour falls further than a
  // drip, a spill spreads sideways wider than a trickle
  // wanders, an overflow rises before it spills down,
  // a spill widens inside the 4% auto cap.
  assert.ok(ys('Rain poured from the roof').at(-1)!
    > ys('Water dripped from the tap').at(-1)! + 0.6,
    'pour falls further than drip');
  assert.ok(xs('Milk spilled across the table').at(-1)!
    > xs('The stream trickled over the stones').at(-1)! + 0.3,
    'spill spreads wider than trickle');
  assert.ok(Math.min(...ys('The bucket overflowed in the yard')) < -0.1,
    'overflow rises to the brim first');
  const spillScale = plan('Milk spilled across the table')
    .subject.motionTracks.scale!.map(k => k.value);
  assert.ok(Math.max(...spillScale) > 1.02
    && Math.max(...spillScale) <= 1.04,
    'spill widens inside the zoom cap');
  // Intensity is spoken; a denied drip does not poison
  // an asserted pour after it; began-to flows.
  assert.ok(peak(ys('Rain poured heavily from the roof'))
    > peak(ys('Rain poured gently from the roof')),
    'heavy pour falls further');
  assert.ok(ys('The tap did not drip, it poured').at(-1)! > 1.5,
    'asserted pour after denial falls');
  assert.ok(ys('Water began to drip from the tap').at(-1)! > 0.9,
    'began to drip falls');
  // Stillness rests flow entirely.
  assert.equal(peak(ys('Nothing moved, water dripping from the tap')), 0,
    'scene stillness rests flow');
  // Idioms, people travelling, noun/adjective spellings
  // and denied/future/hoped flow cast no flow.
  for (const c of ['She spilled the secret to her sister',
    'He spilled the beans at dinner',
    'He leaked the news to the paper',
    'She poured her heart out to her friend',
    'The crowd poured out of the hall',
    'Visitors streamed into the fair',
    'She overflowed with joy at the news',
    'He oozed charm at the market',
    'Her voice dripped with sarcasm',
    'They streamed the match in the hall',
    'The dripping tap wet the floor',
    'A leak in the roof wet the floor',
    'She did not spill the milk',
    'Tomorrow the roof will leak',
    'She hoped the rain would pour']) {
    assert.equal(peak(xs(c)), 0, c);
    assert.equal(peak(ys(c)), 0, c);
  }
  // Same line rebuilt: identical flow.
  const rain = 'Rain poured from the roof';
  assert.deepEqual(plan(rain).subject.motionTracks,
    plan(rain).subject.motionTracks);
});

test('owner verdict: gathering converges and scattering spreads, idioms rest', () => {
  // Probe 2026-12-25: gathered/flocked/assembled/
  // dispersed/scattered cast nothing at x/y 0 on a nature
  // fallback slide, so coming together / spreading apart
  // never happened. Each kind now moves in its own shape.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Gathering converges: starts offset and wide, ends at
  // centre at rest scale, fades in and out gathered.
  for (const c of ['The children gathered around the teacher',
    'Clouds gathered over the hills',
    'People assembled in the square',
    'She gathered the flowers into a basket']) {
    assert.ok(xs(c)[0] < -0.7 && xs(c).at(-1) === 0, `${c} converges`);
    assert.ok(ss(c)[0] > 1.02 && ss(c).at(-1) === 1, `${c} narrows as it gathers`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // A flock travels in and settles gathered.
  const flock = 'Birds flocked to the lake';
  assert.ok(xs(flock).at(-1)! > 0.8, 'flock travels in');
  assert.equal(plan(flock).subject.animation, 'slide-right');
  assert.equal(plan(flock).subject.exitAnimation, 'fade-out');
  // Scattering spreads outward, widens and stays spread;
  // dispersing leaves outward.
  for (const c of ['Leaves scattered across the yard',
    'The birds scattered from the tree',
    'He scattered the seeds across the soil']) {
    assert.ok(xs(c)[0] === 0 && xs(c).at(-1)! > 0.9, `${c} spreads`);
    assert.ok(ss(c).at(-1)! > 1.03, `${c} widens as it scatters`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const crowd = 'The crowd dispersed after the match';
  assert.ok(xs(crowd).at(-1)! > xs('Leaves scattered across the yard').at(-1)!,
    'dispersing leaves further than scattering spreads');
  assert.equal(plan(crowd).subject.exitAnimation, 'slide-right-out');
  // Stillness rests it; idiom/noun/adjective spellings
  // and denied/future gathering cast no gather move.
  for (const c of ['She gathered her thoughts before speaking',
    'He scattered rumours in the village',
    'The gathering clouds covered the sky',
    'She did not gather with them, she stayed home',
    'Tomorrow the children will gather at school',
    'Nothing moved, the children gathered']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
  }
  // A flock of sheep is a noun group travelling, not a
  // flocking move: it keeps its journey.
  assert.ok(Math.max(...xs('A flock of sheep crossed the field')) > 1.5,
    'flock of sheep still travels');
  // Same line rebuilt: identical gathering.
  assert.deepEqual(plan(flock).subject.motionTracks,
    plan(flock).subject.motionTracks);
});

test('owner verdict: size change moves in place and ends changed, idioms rest', () => {
  // Probe 2026-12-25: widened/narrowed/melted/expanded/
  // lengthened/evaporated/swelled/deepened cast nothing
  // at x/y 0 with no scale track. Each kind now changes
  // in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Widening spreads and stays wide; narrowing draws in.
  for (const c of ['The river widened after the rain',
    'Workers widened the road']) {
    assert.ok(xs(c).at(-1)! > 0.8 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.03, `${c} widens`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const narrow = 'The road narrowed at the bridge';
  assert.ok(xs(narrow).at(-1)! < -0.25 && ss(narrow)[0] > 1.02
    && ss(narrow).at(-1)! < 0.97, 'narrowing draws in');
  // Melting sinks and spreads low; deepening sinks in.
  for (const c of ['The ice melted in the sun',
    'She melted the butter in the pan']) {
    assert.ok(ys(c).at(-1)! > 0.9 && ss(c).at(-1)! > 1.03,
      `${c} melts down and spreads`);
  }
  assert.ok(ys('The crack deepened in the wall').at(-1)! > 1,
    'deepening sinks');
  // Expanding/swelling grows and holds; lengthening
  // stretches along the ground; evaporating thins up.
  for (const c of ['The balloon expanded in the heat',
    'The dough swelled in the bowl']) {
    assert.ok(ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.03
      && ys(c).at(-1)! < -0.4, `${c} expands`);
  }
  assert.ok(xs('The shadow lengthened across the yard').at(-1)! > 1.3,
    'lengthening stretches out');
  const evap = 'The puddle evaporated by noon';
  assert.ok(ys(evap).at(-1)! < -1.1 && ss(evap).at(-1)! < 0.97,
    'evaporating rises and thins');
  // Idiom/abstract/adjective spellings and denied/future/
  // still resizing cast no resize move.
  for (const c of ['Her heart melted at the song',
    'Prices expanded across the market',
    'His eyes narrowed at the stranger',
    'She narrowed down the choices',
    'Their hopes evaporated by winter',
    'The melting ice covered the path',
    'She did not melt the butter',
    'Tomorrow the ice will melt',
    'Nothing moved, the ice melted']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Same line rebuilt: identical resizing.
  assert.deepEqual(plan(evap).subject.motionTracks,
    plan(evap).subject.motionTracks);
});

test('owner verdict: companion cast follows its own verb, not only its nature', () => {
  // Probe 2026-12-25: a candle flickered and a candle
  // burned steadily beside the subject both popped/
  // shimmered/slid-up-out, a boat rocked and a boat sank
  // both slid-up/floated/slid-down-out, leaves scattered
  // and a forest stood both slid-up/swayed/faded — the
  // companion heard intensity from its own clause but
  // never its own verb. Its asserted shape class now
  // casts entrance/loop/exit as the subject's does.
  const cast = (kind: string, caption: string,
    ownText: string, extra: object = {}) =>
    companionMotionFor({ kind: kind as never, caption,
      ownText, ...extra });
  const flicker = cast('candle',
    'The boat crossed the river while the candle flickered in the window',
    'candle');
  assert.deepEqual([flicker.animation, flicker.loopAnimation,
    flicker.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const steady = cast('candle',
    'The boat crossed the river while the candle burned steadily',
    'candle');
  assert.deepEqual([steady.animation, steady.loopAnimation,
    steady.exitAnimation], ['pop', 'shimmer', 'slide-up-out'],
    'no asserted shape verb keeps the nature cast');
  const rocked = cast('boat',
    'She watched from the bank while the boat rocked on the waves',
    'boat');
  assert.deepEqual([rocked.animation, rocked.loopAnimation,
    rocked.exitAnimation], ['rotate-in', 'sway', 'fade-out']);
  const sank = cast('boat',
    'The children waved from the bank while the boat sank below the bridge',
    'boat');
  assert.deepEqual([sank.animation, sank.loopAnimation,
    sank.exitAnimation],
    ['slide-down', 'float', 'slide-down-out']);
  const scattered = cast('forest',
    'The boat crossed the river while the leaves scattered across the yard',
    'leaves');
  assert.deepEqual([scattered.animation,
    scattered.exitAnimation], ['fade', 'fade-out']);
  const dripped = cast('sea',
    'The children played on the bank while water dripped from the tap',
    'water');
  assert.deepEqual([dripped.animation, dripped.exitAnimation],
    ['slide-down', 'slide-down-out']);
  // The subject's verb never casts the companion: a
  // forest standing beside a sinking boat keeps its
  // nature cast, and a denied own verb casts nothing.
  const stood = cast('forest',
    'The boat sank below the bridge while the forest stood beside the bank',
    'forest');
  assert.deepEqual([stood.animation, stood.loopAnimation,
    stood.exitAnimation], ['slide-up', 'sway', 'fade-out'],
    'neighbour sinking does not cast the forest');
  const denied = cast('candle',
    'The boat crossed the river while the candle did not flicker',
    'candle');
  assert.equal(denied.animation, 'pop',
    'denied flicker keeps the nature cast');
  // A channel another layer took still falls back to
  // nature preference; no own text keeps nature cast.
  const avoided = cast('boat',
    'She watched from the bank while the boat rocked on the waves',
    'boat', { avoidEntrance: ['rotate-in'] });
  assert.notEqual(avoided.animation, 'rotate-in');
  assert.equal(companionMotionFor({ kind: 'candle' as never,
    caption: 'The candle flickered' }).animation, 'pop',
    'no own text, no verb cast');
  // Same line rebuilt: identical companion cast.
  assert.deepEqual(cast('boat',
    'She watched from the bank while the boat rocked on the waves',
    'boat'), rocked);
});

test('owner verdict: opening, blooming, closing and healing move in place and end changed, idioms rest', () => {
  // Probe 2026-12-25: the hinge class had an entrance
  // and nothing else — gate opened / flower bloomed /
  // unfolded map rotated in on an x/y 0 track and
  // rotated back out as if closing again; blossomed /
  // sprouted / hatched / shut / folded / healed cast
  // no verb on a nature slide; rolled up the mat
  // travelled sideways like a journey.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  // Opening swings/spreads outward and stays open:
  // narrower and tilted at the start, wider and
  // upright at the end, fading out open — never
  // rotating back shut.
  for (const c of ['The gate opened slowly',
    'She opened the gate', 'The door swung open',
    'He unfolded the map on the table',
    'She unrolled the mat',
    'The village market opens beside the river']) {
    assert.ok(xs(c).at(-1)! > 0.6 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.025 && rs(c)[0] < -0.9
      && Math.abs(rs(c).at(-1)!) < 0.05, `${c} opens`);
    assert.equal(plan(c).subject.animation, 'rotate-in', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Blooming/sprouting/hatching opens upward.
  for (const c of ['The flower bloomed in the morning',
    'The buds blossomed on the branch',
    'The seed sprouted in the soil',
    'The egg hatched in the nest']) {
    assert.ok(ys(c).at(-1)! < -0.65 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.03, `${c} blooms upward`);
    assert.equal(plan(c).subject.animation, 'rotate-in', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Closing/folding draws inward and stays shut,
  // rolled-up mat included — no sideways journey.
  for (const c of ['The gate closed behind her',
    'She closed the door', 'The door shut with a click',
    'He folded the letter', 'He rolled up the mat',
    'The mat rolled up after the prayer']) {
    assert.ok(xs(c)[0] > 0.35 && Math.abs(xs(c).at(-1)!) < 0.05
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.98
      && rs(c).at(-1)! > 1.5, `${c} closes`);
    assert.equal(plan(c).subject.animation, 'rotate-in', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Healing draws together and settles mended.
  for (const c of ['The wound healed over the winter',
    'Time healed the wound',
    'The wound closed over the winter']) {
    assert.ok(xs(c)[0] > 0.4 && Math.abs(xs(c).at(-1)!) < 0.05
      && Math.abs(rs(c).at(-1)!) < 0.05, `${c} heals`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/noun/adjective spellings and denied/future/
  // hoped/still hinge cast no hinge move.
  for (const c of ['She opened her heart to him',
    'His heart opened to her',
    'He opened the meeting at dawn',
    'She closed the deal at noon',
    'She folded her arms and waited',
    'Their love blossomed in the spring',
    'He hatched a plan in secret',
    'The open gate stood by the road',
    'An opening appeared in the wall',
    'Blooming flowers lined the garden',
    'She did not open the gate',
    'Tomorrow the flower will bloom',
    'She hoped the wound would heal',
    'Nothing moved, the gate opened']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject hinges by its own
  // clause too, ending open/shut, not rotating back.
  const gate = companionMotionFor({ kind: 'gate' as never,
    caption: 'The children waited while the gate opened slowly',
    ownText: 'gate' });
  assert.deepEqual([gate.animation, gate.exitAnimation],
    ['rotate-in', 'fade-out']);
  const door = companionMotionFor({ kind: 'door' as never,
    caption: 'The children waited while the door shut behind them',
    ownText: 'door' });
  assert.deepEqual([door.animation, door.exitAnimation],
    ['rotate-in', 'fade-out']);
  // Same line rebuilt: identical hinge.
  const c = 'The flower bloomed in the morning';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: breaking fractures in place and ends broken, idioms rest', () => {
  // Probe 2026-12-25: cracked/split/snapped/tore/
  // shattered/broke/burst/popped cast nothing at x/y 0
  // on nature slides, wall/ice sliding down and out
  // whole. Each kind now fractures in its own shape.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const rs = (c: string) =>
    (plan(c).subject.motionTracks.rotation ?? []).map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // A crack shifts/tilts a little and stays cracked; a
  // split separates sideways, widening, and stays apart.
  for (const c of ['The wall cracked in the heat',
    'The ice cracked under the cart']) {
    assert.ok(xs(c).at(-1)! > 0.3 && xs(c).at(-1)! < 0.55
      && rs(c).at(-1)! > 1.4, `${c} cracks in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const split = 'The ice split across the pond';
  assert.ok(xs(split).at(-1)! > 0.8 && ss(split)[0] < 0.99
    && ss(split).at(-1)! > 1.03, 'splitting separates and stays apart');
  // A snap/break recoils then settles offset; a tear
  // pulls apart downward.
  for (const c of ['The branch snapped in the wind',
    'The thread snapped between her fingers',
    'The rope broke under the load',
    'He broke the stick over his knee']) {
    assert.ok(Math.min(...xs(c)) < -0.1 && xs(c).at(-1)! > 0.5
      && rs(c).at(-1)! > 2.7, `${c} recoils and settles broken`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const tear = 'She tore the paper in half';
  assert.ok(xs(tear).at(-1)! > 0.8 && ys(tear).at(-1)! > 0.6
    && ss(tear).at(-1)! > 1.03, 'tearing pulls apart downward');
  // Shattering falls outward/down; bursting swells then
  // collapses smaller, arriving whole in place.
  const shatter = 'The glass shattered on the floor';
  assert.ok(xs(shatter).at(-1)! > 0.7 && ys(shatter).at(-1)! > 0.9
    && ss(shatter).at(-1)! < 0.98, 'shattering falls outward');
  for (const c of ['The balloon popped in her hand',
    'The tyre burst on the road']) {
    assert.ok(Math.max(...ss(c)) > 1.015 && ss(c).at(-1)! < 0.995
      && ys(c).at(-1)! > 0.25, `${c} bursts then collapses`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/noun/adjective spellings and denied/future/
  // still breaking cast no fracture move.
  for (const c of ['She broke the silence',
    'He broke the record',
    'The news broke at dawn',
    'His heart broke at the letter',
    'She cracked a joke at dinner',
    'He split the bill with his brother',
    'She snapped at the children',
    'Their dreams shattered by winter',
    'She burst into tears at the news',
    'She popped in for tea',
    'A breaking wave covered the boat',
    'A crack spread across the wall',
    'She did not break the stick',
    'Tomorrow the ice will crack',
    'Nothing moved, the wall cracked']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject breaks by its own
  // clause too, ending broken, not sliding away whole.
  const wall = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the wall cracked in the heat',
    ownText: 'wall' });
  assert.deepEqual([wall.animation, wall.loopAnimation,
    wall.exitAnimation], ['fade', 'none', 'fade-out']);
  // Same line rebuilt: identical fracture.
  assert.deepEqual(plan(split).subject.motionTracks,
    plan(split).subject.motionTracks);
});

test('owner verdict: filling rises and emptying sinks in place, idioms rest', () => {
  // Probe 2026-12-25: filled/emptied/drained/refilled/
  // topped up cast nothing at x/y 0 on nature slides, the
  // tank sliding down and out as if sinking. Each kind
  // now changes level in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Filling rises and grows to the cap, staying full.
  for (const c of ['The tank filled with water',
    'She filled the bucket at the well',
    'The basket filled with mangoes',
    'She refilled the lamp with oil',
    'She topped up the kettle']) {
    assert.ok(ys(c).at(-1)! < -0.45 && ss(c)[0] < 0.99
      && ss(c).at(-1)! > 1.03, `${c} fills in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Emptying sinks and shrinks, staying empty; draining
  // sinks further and thins.
  for (const c of ['The bucket emptied into the drain',
    'She emptied the basket onto the cloth',
    'The streets emptied at dusk']) {
    assert.ok(ys(c).at(-1)! > 0.6 && ss(c)[0] > 1.02
      && ss(c).at(-1)! < 0.98, `${c} empties in place`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The tank drained into the channel',
    'The water drained from the tank']) {
    assert.ok(ys(c).at(-1)! > 1 && ss(c).at(-1)! < 0.98,
      `${c} drains in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
  }
  // Idiom/noun/adjective spellings and denied/future/
  // still level change cast no level move.
  for (const c of ['Grief filled the silent room after she died',
    'Her eyes filled with tears',
    'She filled the form at the office',
    'The hall filled with people',
    'His heart emptied of hope',
    'She felt drained after the long day',
    'The work drained her energy',
    'Her savings drained away',
    'The empty bucket stood by the well',
    'A drain lay beside the yard',
    'She did not fill the bucket',
    'Tomorrow the tank will fill',
    'Nothing moved, the tank filled']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject fills by its own
  // clause too, ending full, not sliding away.
  const tank = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the tank filled with water',
    ownText: 'tank' });
  assert.deepEqual([tank.animation, tank.loopAnimation,
    tank.exitAnimation], ['fade', 'pulse', 'fade-out']);
  // Same line rebuilt: identical level change.
  const fill = 'The tank filled with water';
  assert.deepEqual(plan(fill).subject.motionTracks,
    plan(fill).subject.motionTracks);
});

test('owner verdict: settling sinks to rest and clearing opens up in place, idioms rest', () => {
  // Probe 2026-12-25: dust/water settled and fog/smoke/
  // sky cleared cast nothing at x/y 0 on nature slides,
  // fog even sliding up and down-out. Each kind now
  // changes in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Settling sinks gently, compacts and stays at rest.
  for (const c of ['The dust settled on the road',
    'The water settled in the jar',
    'The sediment settled at the bottom',
    'Snow settled on the roof']) {
    assert.ok(ys(c).at(-1)! > 0.8 && xs(c).at(-1)! < 0.25
      && ss(c)[0] > 1.01 && ss(c).at(-1)! < 0.995,
      `${c} settles down to rest`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Clearing drifts sideways, lifts, thins, stays open.
  for (const c of ['The fog cleared over the river',
    'The smoke cleared from the kitchen',
    'The sky cleared after the rain',
    'The mist dissipated at dawn',
    'The wind cleared the fog']) {
    assert.ok(xs(c).at(-1)! > 0.8 && ys(c).at(-1)! < -0.6
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975,
      `${c} clears and stays open`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/noun/adjective spellings and denied/future/
  // hoped/still settling cast no settle move.
  for (const c of ['The family settled in the village',
    'She settled the dispute',
    'He settled the bill at noon',
    'The baby settled in her arms',
    'She settled down in the chair',
    'She cleared the table after dinner',
    'He cleared his throat and spoke',
    'She cleared her name at last',
    'The room cleared after the show',
    'His anger dissipated slowly',
    'A clearing appeared in the forest',
    'Settled weather covered the valley',
    'The clear sky stretched overhead',
    'The dust did not settle',
    'Tomorrow the fog will clear',
    'She hoped the smoke would clear',
    'Nothing moved, the dust settled']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject settles/clears by
  // its own clause too, ending changed in place.
  const fog = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the fog cleared over the river',
    ownText: 'fog' });
  assert.deepEqual([fog.animation, fog.loopAnimation,
    fog.exitAnimation], ['fade', 'float', 'fade-out']);
  const dust = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the dust settled on the road',
    ownText: 'dust' });
  assert.deepEqual([dust.animation, dust.loopAnimation,
    dust.exitAnimation], ['fade', 'none', 'fade-out']);
  // Same line rebuilt: identical settling.
  const c = 'The fog cleared over the river';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: stretching elongates, tightening draws in and loosening sags in place, idioms rest', () => {
  // Probe 2026-12-25: stretched/tightened/loosened/
  // slackened cast nothing at x/y 0 on nature slides,
  // the stretched rope even sliding down and out. Each
  // kind now changes tension in its own shape and ends
  // changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Stretching elongates sideways, grows, stays stretched.
  for (const c of ['The rope stretched across the river',
    'She stretched the cloth over the frame',
    'The net stretched between the posts']) {
    assert.ok(xs(c).at(-1)! > 1.2 && ss(c)[0] < 0.99
      && ss(c).at(-1)! > 1.03, `${c} stretches in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Tightening draws in toward its anchor, shrinks,
  // stays tight.
  for (const c of ['The knot tightened around the post',
    'He tightened the rope',
    'Her grip tightened on the handle',
    'The rope tautened in the wind']) {
    assert.ok(xs(c)[0] > 0.4 && xs(c).at(-1)! === 0
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.98,
      `${c} tightens in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Loosening releases outward, sags, stays slack.
  for (const c of ['The grip loosened on the handle',
    'She loosened the knot',
    'The rope slackened in her hands']) {
    assert.ok(xs(c).at(-1)! > 0.5 && ys(c).at(-1)! > 0.55
      && ss(c).at(-1)! > 1.02, `${c} loosens in place`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/noun/adjective spellings and denied/future/
  // hoped/still tension cast no tension move.
  for (const c of ['She stretched the truth a little',
    'He stretched his patience',
    'She stretched her legs',
    'A stretch of road lay ahead',
    'The stretched cloth lay on the table',
    'They tightened security at the gate',
    'She tightened her belt',
    'The budget tightened this year',
    'Drink loosened his tongue',
    'They loosened the rules',
    'The pace slackened near the end',
    'The rope did not stretch',
    'Tomorrow he will tighten the knot',
    'She hoped the knot would loosen',
    'Nothing moved, the rope stretched']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject tenses by its own
  // clause too, ending changed in place.
  const rope = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the rope stretched across the river',
    ownText: 'rope' });
  assert.deepEqual([rope.animation, rope.loopAnimation,
    rope.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const knot = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the knot tightened around the post',
    ownText: 'knot' });
  assert.deepEqual([knot.animation, knot.loopAnimation,
    knot.exitAnimation], ['fade', 'none', 'fade-out']);
  const grip = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the grip loosened on the handle',
    ownText: 'grip' });
  assert.deepEqual([grip.animation, grip.loopAnimation,
    grip.exitAnimation], ['fade', 'sway', 'fade-out']);
  // Same line rebuilt: identical tension change.
  const c = 'The rope stretched across the river';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: hardening sets firm and softening sags in place, idioms rest', () => {
  // Probe 2026-12-25: clay hardened, butter softened,
  // soup thickened and paint thinned cast nothing at
  // x/y 0 on nature slides, the clay even popping and
  // sliding up-out. Each kind now changes consistency
  // in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Hardening settles upright, compacts, stays firm.
  for (const c of ['The clay hardened in the sun',
    'The mud hardened on the path',
    'She hardened the clay in the kiln']) {
    assert.ok(xs(c)[0] > 0.25 && xs(c).at(-1) === 0
      && ys(c).at(-1)! > 0.3 && ss(c)[0] > 1.015
      && ss(c).at(-1)! < 0.99, `${c} sets firm in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Softening sags and spreads, staying soft.
  for (const c of ['The butter softened near the stove',
    'The wax softened in the heat',
    'He softened the leather with oil']) {
    assert.ok(ys(c).at(-1)! > 0.5 && xs(c).at(-1)! > 0.35
      && ss(c)[0] < 0.99 && ss(c).at(-1)! > 1.02,
      `${c} goes soft in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Thickening rises and grows dense; thinning spreads
  // sideways, sinks and stays thin.
  for (const c of ['The soup thickened on the stove',
    'She thickened the sauce with flour']) {
    assert.ok(ys(c).at(-1)! < -0.4 && ss(c)[0] < 0.975
      && ss(c).at(-1)! > 1.03, `${c} grows dense in place`);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The sauce thinned in the pan',
    'He thinned the paint with water']) {
    assert.ok(xs(c).at(-1)! > 0.6 && ys(c).at(-1)! > 0.45
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975,
      `${c} runs thin in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
  }
  // Idiom/adjective spellings and denied/future/hoped/
  // still consistency cast no texture move.
  for (const c of ['Her heart softened at the sight',
    'His voice softened as he spoke',
    'She softened the blow with kind words',
    'Attitudes hardened after the vote',
    'The plot thickened at midnight',
    'The crowd thinned after the show',
    'A hardened clay pot stood there',
    'The softened butter spread easily',
    'Thin soup stood on the stove',
    'She did not soften the butter',
    'Tomorrow the clay will harden',
    'She hoped the soup would thicken',
    'Nothing moved, the clay hardened']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject changes consistency
  // by its own clause too, ending changed in place.
  const clay = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the clay hardened in the sun',
    ownText: 'clay' });
  assert.deepEqual([clay.animation, clay.loopAnimation,
    clay.exitAnimation], ['fade', 'none', 'fade-out']);
  const soup = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the soup thickened on the stove',
    ownText: 'soup' });
  assert.deepEqual([soup.animation, soup.loopAnimation,
    soup.exitAnimation], ['fade', 'pulse', 'fade-out']);
  // Same line rebuilt: identical consistency change.
  const c = 'The butter softened near the stove';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: darkening sinks, brightening lifts and dimming settles in place, idioms rest', () => {
  // Probe 2026-12-25: sky darkened, lamp brightened and
  // lantern dimmed cast nothing at x/y 0 on nature casts,
  // the lamp even popping and sliding up-out. Each kind
  // now changes light in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Darkening sinks and compacts, staying dark.
  for (const c of ['The sky darkened over the village',
    'The room darkened at dusk',
    'Clouds darkened the valley']) {
    assert.ok(ys(c).at(-1)! > 0.5 && xs(c).at(-1)! > 0.3
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975,
      `${c} grows dark in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Brightening lifts and grows, staying bright.
  for (const c of ['The lamp brightened in the window',
    'The morning brightened over the fields',
    'He brightened the room with a lantern']) {
    assert.ok(ys(c).at(-1)! < -0.4
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03,
      `${c} grows bright in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Dimming settles lower and shrinks, staying dim.
  for (const c of ['The lantern dimmed in the wind',
    'She dimmed the lamp',
    'The candle dimmed beside the bed']) {
    assert.ok(ys(c).at(-1)! > 0.35
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.975,
      `${c} turns down in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/adjective spellings and denied/future/hoped/
  // still light cast no light move.
  for (const c of ['Her face brightened at the news',
    'His mood darkened after the letter',
    'The light dimmed in her eyes',
    'Her eyes darkened with anger',
    'Prospects dimmed after the flood',
    'A darkened room stood empty',
    'The brightened lamp glowed',
    'Dim light stood in the window',
    'She did not dim the lamp',
    'Tomorrow the sky will darken',
    'She hoped the lamp would brighten',
    'Nothing moved, the sky darkened']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject changes light by
  // its own clause too, ending changed in place.
  const lamp = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the lamp dimmed in the wind',
    ownText: 'lamp' });
  assert.deepEqual([lamp.animation, lamp.loopAnimation,
    lamp.exitAnimation], ['fade', 'none', 'fade-out']);
  const lantern = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the lantern brightened in the window',
    ownText: 'lantern' });
  assert.deepEqual([lantern.animation, lantern.loopAnimation,
    lantern.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  // Same line rebuilt: identical light change.
  const c = 'The sky darkened over the village';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: warming lifts, boiling bubbles and chilling settles in place, idioms rest', () => {
  // Probe 2026-12-25: tea warmed, soup heated, water
  // boiled, tea cooled and bottles chilled cast nothing
  // at x/y 0 on nature casts, the heated soup even
  // popping and sliding up-out. Each kind now changes
  // temperature in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Warming lifts gently, staying warm; heating lifts
  // further and grows to the cap, staying hot.
  for (const c of ['The tea warmed on the stove',
    'She warmed the milk in the pan',
    'She warmed up the soup on the stove']) {
    assert.ok(ys(c).at(-1)! < -0.28 && ys(c).at(-1)! > -0.45
      && ss(c)[0] < 0.99 && ss(c).at(-1)! > 1.02,
      `${c} grows warm in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The soup heated on the fire',
    'He heated the iron on the coals',
    'He heated up the room with a fire']) {
    assert.ok(ys(c).at(-1)! < -0.5
      && ss(c)[0] < 0.97 && ss(c).at(-1)! > 1.03,
      `${c} grows hot in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Boiling lifts most, staying at the boil.
  for (const c of ['The water boiled in the kettle',
    'She boiled the eggs in the pot',
    'She boiled down the sauce in the pan']) {
    assert.ok(ys(c).at(-1)! < -0.6
      && ss(c)[0] < 0.97 && ss(c).at(-1)! > 1.03,
      `${c} comes to the boil in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Cooling sinks and compacts, staying cool; chilling
  // settles lower and shrinks, staying chilled.
  for (const c of ['The tea cooled on the table',
    'She cooled the milk in the shade',
    'She cooled down the milk in the shade']) {
    assert.ok(ys(c).at(-1)! > 0.42
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.98,
      `${c} grows cool in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The soup chilled in the cold room',
    'He chilled the bottles in the well']) {
    assert.ok(ys(c).at(-1)! > 0.55
      && ss(c)[0] > 1.025 && ss(c).at(-1)! < 0.97,
      `${c} is chilled in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/adjective/noun spellings and denied/future/
  // hoped/still temperature cast no temperature move.
  for (const c of ['Her heart warmed at the sight',
    'She warmed to the idea slowly',
    'She warmed up before the race',
    'Relations cooled between the villages',
    'The argument heated up at noon',
    'His blood boiled at the insult',
    'She boiled with anger at the news',
    'It boils down to the cost',
    'They chilled out by the river',
    'She was chilled to the bone',
    'Warm tea stood on the table',
    'The boiled eggs stood on the plate',
    'Boiling water stood in the kettle',
    'Warmed up soup stood on the table',
    'A chill hung in the air',
    'Cool breeze blew across the field',
    'The tea is warm on the table',
    'She did not warm the milk',
    'Tomorrow the tea will warm on the stove',
    'She hoped the water would boil',
    'Nothing moved, the tea warmed']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject changes temperature
  // by its own clause too, ending changed in place.
  const tea = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the tea warmed on the stove',
    ownText: 'tea' });
  assert.deepEqual([tea.animation, tea.loopAnimation,
    tea.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const bottles = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the bottles chilled in the well',
    ownText: 'bottles' });
  assert.deepEqual([bottles.animation, bottles.loopAnimation,
    bottles.exitAnimation], ['fade', 'none', 'fade-out']);
  // Same line rebuilt: identical temperature change.
  const c = 'The water boiled in the kettle';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: drying lightens, wetting sinks and soaking spreads in place, idioms rest', () => {
  // Probe 2026-12-25: clothes dried, pond dried up, rain
  // wetted the roof, dew dampened the grass, soil
  // moistened and sponge soaked cast nothing at x/y 0 on
  // nature casts, the dried clothes even popping and
  // sliding up-out. Each kind now changes moisture in
  // its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  // Drying lifts as it lightens and shrinks, staying
  // dry — including a well running dry in place, never
  // travelling on the ran journey cast.
  for (const c of ['The clothes dried on the line',
    'She dried the clothes in the sun',
    'The pond dried up in the summer',
    'The paint dried on the wall',
    'The well ran dry in summer']) {
    assert.ok(ys(c).at(-1)! < -0.36
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975,
      `${c} dries in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Wetting sinks, spreads and grows, staying wet.
  for (const c of ['The rain wetted the roof',
    'She wet the cloth under the tap']) {
    assert.ok(ys(c).at(-1)! > 0.45
      && ss(c)[0] < 0.978 && ss(c).at(-1)! > 1.028,
      `${c} gets wet in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Dampening and moistening sink less, staying
  // damp/moist — moistening gentlest of the class.
  for (const c of ['The dew dampened the grass',
    'She dampened the cloth with water']) {
    assert.ok(ys(c).at(-1)! > 0.28 && ys(c).at(-1)! < 0.45
      && ss(c).at(-1)! > 1.018,
      `${c} grows damp in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He moistened the soil around the seedlings',
    'The soil moistened after the rain']) {
    assert.ok(ys(c).at(-1)! > 0.19 && ys(c).at(-1)! < 0.34
      && ss(c).at(-1)! > 1.012,
      `${c} grows moist in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Soaking sinks most, spreads widest and grows to
  // the cap, staying soaked.
  for (const c of ['The sponge soaked up the water',
    'She soaked the rice in the bowl',
    'The ground soaked after the rain']) {
    assert.ok(ys(c).at(-1)! > 0.58 && xs(c).at(-1)! > 0.42
      && ss(c)[0] < 0.968 && ss(c).at(-1)! > 1.033,
      `${c} soaks in place`);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/adjective spellings, flow's established
  // source-wetting controls and denied/future/hoped/
  // still moisture cast no moisture move.
  for (const c of ['Dry leaves covered the path',
    'The dried fish hung in the market',
    'She dried her tears with her sleeve',
    'His throat dried with fear',
    'The funds dried up after the flood',
    'Wet clothes hung on the line',
    'The wet season brought the floods',
    'The dripping tap wet the floor',
    'A leak in the roof wet the floor',
    'Her eyes dampened with tears',
    'Nothing dampened her spirits',
    'The damp wall stood in the shade',
    'She soaked up the sun on the terrace',
    'She did not dry the clothes',
    'Tomorrow the clothes will dry',
    'She hoped the paint would dry',
    'Nothing moved, the clothes dried']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // The companion beside the subject changes moisture
  // by its own clause too, ending changed in place.
  const clothes = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the clothes dried on the line',
    ownText: 'clothes' });
  assert.deepEqual([clothes.animation, clothes.loopAnimation,
    clothes.exitAnimation], ['fade', 'sway', 'fade-out']);
  const grass = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the grass dampened in the dew',
    ownText: 'grass' });
  assert.deepEqual([grass.animation, grass.loopAnimation,
    grass.exitAnimation], ['fade', 'none', 'fade-out']);
  const sponge = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the sponge soaked in the bucket',
    ownText: 'sponge' });
  assert.deepEqual([sponge.animation, sponge.loopAnimation,
    sponge.exitAnimation], ['fade', 'pulse', 'fade-out']);
  // Same line rebuilt: identical moisture change.
  const c = 'The clothes dried on the line';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: ripening lifts, wilting droops and decaying sinks in place, idioms rest', () => {
  // Probe 2026-12-25: mangoes ripened, flowers
  // wilted, fruit rotted, gate rusted, cloth
  // yellowed, cheeks reddened, face paled and hair
  // greyed cast nothing at x/y 0 on nature casts, the
  // tarnished lamp even popping and sliding up-out.
  // Each kind now ages in its own shape and ends
  // changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['The mangoes ripened on the tree',
    'The bananas ripened in the basket']) {
    assert.ok(ys(c).at(-1)! < -0.34
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The flowers wilted in the heat',
    'The seedlings withered in the drought']) {
    assert.ok(ys(c).at(-1)! > 0.55
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The fallen fruit rotted under the tree',
    'The wooden posts decayed in the damp',
    'The iron gate rusted in the rain',
    'The brass lamp tarnished on the shelf']) {
    assert.ok(ys(c).at(-1)! > 0.6
      && ss(c)[0] > 1.025 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The cloth yellowed with age',
    'The old man aged in the village',
    'Her hair greyed over the years']) {
    assert.ok(ys(c).at(-1)! > 0.4
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.98, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  assert.ok(ys('Her cheeks reddened in the cold').at(-1)! < -0.24);
  assert.ok(ys('His face paled at the news').at(-1)! > 0.34);
  // Idiom/adjective/noun spellings and denied/future/
  // still ageing cast no ageing move.
  for (const c of ['Ripe mangoes hung on the tree',
    'The wilted flowers stood in the vase',
    'His hopes withered in the drought',
    'She reddened with embarrassment',
    'His hopes paled beside the harvest',
    'Yellow flowers stood by the path',
    'Rust covered the old gate',
    'Pale light stood over the field',
    'She did not let the fruit ripen',
    'Tomorrow the mangoes will ripen',
    'Nothing moved, the mangoes ripened']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  const mangoes = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the mangoes ripened on the tree',
    ownText: 'mangoes' });
  assert.deepEqual([mangoes.animation, mangoes.loopAnimation,
    mangoes.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const flowers = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the flowers wilted in the heat',
    ownText: 'flowers' });
  assert.deepEqual([flowers.animation, flowers.loopAnimation,
    flowers.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'The mangoes ripened on the tree';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: igniting lifts, extinguishing bends out and dying sinks in place, idioms rest', () => {
  // Probe 2026-12-25: she lit the lamp, the fire
  // caught, she blew out the candle, he extinguished
  // the flame and she kindled the hearth fire cast
  // nothing at x/y 0 on nature casts, the lit lamp
  // popping and sliding up-out; the candle going out
  // travelled right as if it journeyed. Each kind now
  // changes flame in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['She lit the lamp at dusk',
    'The fire caught in the dry grass',
    'She kindled the hearth fire',
    'The stove ignited with a whoosh',
    'They set fire to the dry leaves',
    'The old house caught fire at midnight']) {
    assert.ok(ys(c).at(-1)! < -0.44
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The candle went out in the wind',
    'She blew out the candle',
    'He extinguished the flame',
    'She put out the lamp before sleeping',
    'They doused the flames with water']) {
    assert.ok(ys(c).at(-1)! > 0.44
      && Math.abs(xs(c).at(-1)!) < 0.6
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The fire died down by morning',
    'The embers died in the hearth',
    'The candle burned out by dawn']) {
    assert.ok(ys(c).at(-1)! > 0.52
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Idiom/adjective/noun spellings and denied/future/
  // still flame cast no flame move; a person or the
  // tide going out still travels.
  for (const c of ['Her eyes lit up at the news',
    'The lit lamp stood on the shelf',
    'The light in the window stayed bright',
    'She kindled hope in the village',
    'The speech ignited debate in the hall',
    'He extinguished hope with one word',
    'She put out her hand to the child',
    'The tyre blew out on the road',
    'The old man died in the village',
    'She did not light the lamp',
    'Tomorrow she will light the lamp',
    'Nothing moved, the candle went out']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  assert.ok(xs('The tide went out from the shore').at(-1)! > 1,
    'tide going out still travels');
  const lamp = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she lit the lamp at dusk',
    ownText: 'lamp' });
  assert.deepEqual([lamp.animation, lamp.loopAnimation,
    lamp.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const candle = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the candle went out in the wind',
    ownText: 'candle' });
  assert.deepEqual([candle.animation, candle.loopAnimation,
    candle.exitAnimation], ['fade', 'none', 'fade-out']);
  const c = 'She lit the lamp at dusk';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: strengthening lifts, fortifying spreads and weakening sags in place, idioms rest', () => {
  // Probe 2026-12-25: workers strengthened the bridge,
  // the embankment weakened, villagers fortified the
  // bank, engineers reinforced the roof and the rope
  // weakened cast nothing at x/y 0 on nature casts, the
  // strengthened bridge even sliding left and the
  // reinforced roof rotating in and out. Each kind now
  // changes strength in its own shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['Workers strengthened the bridge with steel cables',
    'She strengthened the fence',
    'The wall strengthened over the winter']) {
    assert.ok(ys(c).at(-1)! < -0.34
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const fortified = 'Villagers fortified the river bank';
  assert.ok(xs(fortified).at(-1)! > 0.42
    && ys(fortified).at(-1)! > 0.18
    && ss(fortified).at(-1)! > 1.035, fortified);
  assert.equal(plan(fortified).subject.animation, 'fade');
  assert.equal(plan(fortified).subject.exitAnimation, 'fade-out');
  const reinforced = 'Engineers reinforced the school roof';
  assert.ok(xs(reinforced)[0] > 0.18
    && xs(reinforced).at(-1)! === 0
    && ys(reinforced).at(-1)! < -0.22
    && ss(reinforced).at(-1)! > 1.02, reinforced);
  assert.equal(plan(reinforced).subject.animation, 'fade');
  assert.equal(plan(reinforced).subject.exitAnimation, 'fade-out');
  for (const c of ['The rope weakened under the load',
    'The storm weakened the old roof']) {
    assert.ok(ys(c).at(-1)! > 0.55
      && ss(c)[0] > 1.025 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Fear halves the weakening, it does not erase it.
  assert.ok(ys('The embankment weakened in the flood').at(-1)! > 0.26);
  // Idiom/adjective spellings and denied/future/still
  // strength cast no strength move.
  for (const c of ['His resolve strengthened',
    'The argument weakened',
    'The message reinforced the warning',
    'Fortified wine stood on the shelf',
    'Weakened ropes hung by the well',
    'Reinforced concrete covered the yard',
    'She did not strengthen the fence',
    'Tomorrow workers will strengthen the bridge',
    'Nothing moved, the bridge strengthened']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  const bridge = companionMotionFor({ kind: null,
    caption: 'The boat crossed while workers strengthened the bridge',
    ownText: 'bridge' });
  assert.deepEqual([bridge.animation, bridge.loopAnimation,
    bridge.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const rope = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the rope weakened under the load',
    ownText: 'rope' });
  assert.deepEqual([rope.animation, rope.loopAnimation,
    rope.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'Workers strengthened the bridge with steel cables';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: cleaning sweeps, washing rocks, polishing shines and staining spreads in place, idioms rest', () => {
  // Probe 2026-12-25: she cleaned the courtyard,
  // workers cleaned the canal, she polished the brass
  // lamp, mud dirtied the floor and the cloth stained
  // in the dye cast nothing at x/y 0 on nature casts,
  // the polished lamp even popping and sliding up
  // out. Each kind now changes cleanliness in its own
  // shape and ends changed.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['She cleaned the courtyard',
    'Workers clean the canal',
    'She cleaned up the room']) {
    assert.ok(xs(c)[0] < -0.24 && xs(c).at(-1)! === 0
      && ys(c).at(-1)! < -0.36
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.028, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She washed the clothes',
    'Children wash their hands with soap',
    'He scrubbed the collar']) {
    assert.ok(Math.max(...xs(c)) > 0.36
      && Math.min(...xs(c)) < -0.28
      && ys(c).at(-1)! < -0.26
      && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  const polished = 'She polished the brass lamp';
  assert.ok(ys(polished).at(-1)! < -0.42
    && ss(polished)[0] < 0.97
    && ss(polished).at(-1)! > 1.036, polished);
  assert.equal(plan(polished).subject.animation, 'fade');
  assert.equal(plan(polished).subject.exitAnimation, 'fade-out');
  const dirtied = 'Mud dirtied the floor';
  assert.ok(xs(dirtied).at(-1)! > 0.34
    && ys(dirtied).at(-1)! > 0.47
    && ss(dirtied).at(-1)! > 1.028, dirtied);
  assert.equal(plan(dirtied).subject.animation, 'fade');
  assert.equal(plan(dirtied).subject.exitAnimation, 'fade-out');
  const stained = 'The cloth stained in the dye';
  assert.ok(xs(stained).at(-1)! > 0.5
    && ys(stained).at(-1)! > 0.33
    && ss(stained).at(-1)! > 1.036, stained);
  assert.equal(plan(stained).subject.animation, 'fade');
  assert.equal(plan(stained).subject.exitAnimation, 'fade-out');
  // Idiom/adjective/noun spellings and denied/future/
  // still cleanliness cast no cleanliness move.
  for (const c of ['He cleaned up his act',
    'She washed her hands of the matter',
    'A polished performance ended the evening',
    'Clean water stood in the tank',
    'The cleaned room waited',
    'Washed clothes hung on the line',
    'A polished lamp stood by the door',
    'Stained cloth covered the table',
    'Dirty money changed hands',
    'The wash hung on the line',
    'A stain spread on the cloth',
    'Cleaning supplies stood by the door',
    'The washing machine hummed',
    'They scrubbed the plan',
    'Rain washed away the bridge',
    'She did not clean the courtyard',
    'Tomorrow workers will clean the canal',
    'Nothing moved, she cleaned the courtyard']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  const lamp = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she polished the lamp',
    ownText: 'lamp' });
  assert.deepEqual([lamp.animation, lamp.loopAnimation,
    lamp.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const floor = companionMotionFor({ kind: null,
    caption: 'The boat crossed while mud dirtied the floor',
    ownText: 'floor' });
  assert.deepEqual([floor.animation, floor.loopAnimation,
    floor.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'She cleaned the courtyard';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: charging lifts, recharging recovers and discharging sinks in place, other charges rest', () => {
  // Probe 2026-12-25: the battery charged overnight,
  // she charged the phone, she charged the battery with
  // solar power and the battery discharged by morning
  // cast nothing at x/y 0 on nature casts, the
  // solar-charged battery even popping and sliding up
  // out. Each kind now changes charge in its own shape
  // and ends changed; only an electrical telling counts.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['The battery charged overnight',
    'She charged the phone',
    'She charged the battery with solar power',
    'Solar panels charged the batteries',
    'Workers charge the lanterns',
    'She charged up the battery']) {
    assert.ok(ys(c).at(-1)! < -0.42
      && ss(c)[0] < 0.972 && ss(c).at(-1)! > 1.032, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The batteries recharged in the sunlight',
    'He recharged the lantern',
    'Families recharge their lamps each day']) {
    assert.ok(ys(c)[0] > 0.28 && ys(c).at(-1)! < -0.24
      && ss(c)[0] < 0.965 && ss(c).at(-1)! > 1.026, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The battery discharged by morning',
    'The phone discharged overnight']) {
    assert.ok(ys(c).at(-1)! > 0.56
      && ss(c)[0] > 1.028 && ss(c).at(-1)! < 0.965, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // The other charges, adjective/noun spellings and
  // denied/future/still charge cast no charge move.
  for (const c of ['The soldiers charged at the gate',
    'She charged a fee for the repair',
    'He was charged with theft',
    'She is in charge of the clinic',
    'He was discharged from hospital',
    'The factory discharged water into the river',
    'The charged battery waited by the door',
    'A charging cable hung by the wall',
    'The charging station stood by the road',
    'The charge was heavy',
    'She did not charge the phone',
    'Tomorrow workers will charge the batteries',
    'Nothing moved, the battery charged']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  const battery = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she charged the battery',
    ownText: 'battery' });
  assert.deepEqual([battery.animation, battery.loopAnimation,
    battery.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const phone = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the phone discharged',
    ownText: 'phone' });
  assert.deepEqual([phone.animation, phone.loopAnimation,
    phone.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'She charged the battery with solar power';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: inflating lifts, deflating sinks and going flat stays flat in place, idioms rest', () => {
  // Probe 2026-12-25: she inflated the balloon, he
  // pumped up the tyre, she blew up the balloon, the
  // tyre deflated overnight and he deflated the
  // balloon cast nothing at x/y 0 on nature casts,
  // and the ball going flat even travelled sideways
  // as if journeying. Each kind now changes
  // inflation in its own shape and ends changed;
  // prices/ego inflating, blowing up a bridge,
  // adjective spellings and denied/future/still
  // inflation cast no inflation move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['She inflated the balloon',
    'The balloon inflated slowly',
    'He pumped up the tyre',
    'She pumped the tyre up',
    'She blew up the balloon',
    'Workers inflate the raft']) {
    assert.ok(ys(c).at(-1)! < -0.38
      && ss(c)[0] < 0.972 && ss(c).at(-1)! > 1.028, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The tyre deflated overnight',
    'He deflated the balloon',
    'She let the air out of the tyre']) {
    assert.ok(ys(c).at(-1)! > 0.48
      && ss(c)[0] > 1.028 && ss(c).at(-1)! < 0.972, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The ball went flat',
    'The tyre went flat on the road']) {
    assert.ok(ys(c).at(-1)! > 0.64
      && ss(c)[0] > 1.024 && ss(c).at(-1)! <= 0.962
      && Math.max(...xs(c).map(Math.abs)) < 0.6, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Prices inflated rapidly',
    'His ego inflated',
    'She inflated the figures',
    'His mood deflated',
    'They blew up the bridge',
    'He pumped up the crowd',
    'The inflated balloon waited',
    'A deflated tyre leaned by the wall',
    'A flat tyre leaned by the wall',
    'She did not inflate the balloon',
    'Tomorrow workers will inflate the raft',
    'Nothing moved, the balloon inflated']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // A voice/party going flat is telling, not
  // inflation: no inflation scale track is cast
  // (the bare went journey reading is established).
  for (const c of ['Her voice went flat',
    'The party went flat']) {
    assert.equal(plan(c).subject.motionTracks.scale,
      undefined, c);
  }
  const balloon = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she inflated the balloon',
    ownText: 'balloon' });
  assert.deepEqual([balloon.animation, balloon.loopAnimation,
    balloon.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const tyre = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the tyre deflated',
    ownText: 'tyre' });
  assert.deepEqual([tyre.animation, tyre.loopAnimation,
    tyre.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'She inflated the balloon';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: sharpening draws keen, honing fines, dulling and blunting sink in place, idioms rest', () => {
  // Probe 2026-12-25: she sharpened the knife, he
  // sharpened the pencil, the blade sharpened on the
  // stone, she honed the sickle, the knife dulled
  // with use and he blunted the axe cast nothing at
  // x/y 0 on nature slide casts. Each kind now
  // changes the edge in its own shape and ends
  // changed; idioms and adjective spellings rest.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['She sharpened the knife',
    'He sharpened the pencil',
    'The blade sharpened on the stone',
    'Workers sharpen the sickles']) {
    assert.ok(xs(c)[0] < -0.28 && Math.max(...xs(c)) > 0.28
      && ys(c).at(-1)! < -0.4
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She honed the sickle',
    'He honed the razor']) {
    assert.ok(xs(c)[0] < -0.15 && Math.max(...xs(c)) > 0.15
      && ys(c).at(-1)! < -0.26 && ys(c).at(-1)! > -0.4
      && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The knife dulled with use',
    'The pencil point dulled',
    'She dulled the blade']) {
    assert.ok(ys(c).at(-1)! > 0.42
      && ss(c)[0] > 1.024 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He blunted the axe',
    'The axe blunted on the stone']) {
    assert.ok(ys(c).at(-1)! > 0.58
      && ss(c)[0] > 1.026 && ss(c).at(-1)! <= 0.968, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She sharpened her wits',
    'His voice sharpened',
    'The pain sharpened',
    'She honed her craft',
    'His senses dulled',
    'She blunted the criticism',
    'A sharpened knife lay there',
    'The dull knife lay there',
    'A blunt axe leaned by the wall',
    'She did not sharpen the knife',
    'Tomorrow she will sharpen the knife',
    'Nothing moved, she sharpened the knife']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // A sharpening stone is a compound label, not the
  // event: no edge scale track is cast (the sat
  // posture reading is established).
  assert.equal(plan('A sharpening stone sat by the door')
    .subject.motionTracks.scale, undefined);
  const knife = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she sharpened the knife',
    ownText: 'knife' });
  assert.deepEqual([knife.animation, knife.loopAnimation,
    knife.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const blade = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the blade dulled',
    ownText: 'blade' });
  assert.deepEqual([blade.animation, blade.loopAnimation,
    blade.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'She sharpened the knife';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: dissolving spreads, crystallising lifts and precipitating sinks in place, idioms rest', () => {
  // Probe 2026-12-25: the sugar dissolved in the
  // tea, she dissolved the salt in water, the
  // powder dissolved slowly and the tablet
  // dissolved in the glass cast nothing at x/y 0
  // on nature slide casts. Each kind now changes
  // solution in its own shape and ends changed;
  // a committee/anger/idea dissolving, adjective
  // spellings and denied/future/still solution
  // cast no solution move. Crystallising also
  // exposed a director bug: the sad-emotion scan
  // read the "cry" inside "crystallized" as
  // crying and halved the move as grief.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['The sugar dissolved in the tea',
    'She dissolved the salt in water',
    'Workers dissolve the dye in warm water',
    'The tablet dissolved in the glass']) {
    assert.ok(xs(c).at(-1)! > 0.48 && ys(c).at(-1)! > 0.5
      && ss(c)[0] > 1.026 && ss(c).at(-1)! < 0.968, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Salt crystallized on the pan',
    'The honey crystallised in the jar',
    'Crystals crystallized in the solution',
    'Workers crystallize the sugar in shallow pans']) {
    assert.ok(ys(c)[0] > 0.16 && ys(c).at(-1)! < -0.38
      && ss(c)[0] < 0.972 && ss(c).at(-1)! > 1.032, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
    // Not grief: the "cry" in crystallized is not
    // crying, so the move is not halved as sad.
    assert.notEqual(extractMeaning(c).emotion, 'sad', c);
  }
  assert.equal(extractMeaning('She cried by the river').emotion,
    'sad');
  for (const c of ['Minerals precipitated from the water',
    'The salt precipitated in the tank',
    'Workers precipitate the minerals from the brine']) {
    assert.ok(ys(c).at(-1)! > 0.64
      && ss(c)[0] < 0.978 && ss(c).at(-1)! > 1.024, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The committee dissolved after the vote',
    'She dissolved the partnership',
    'His anger dissolved',
    'She dissolved into tears',
    'The idea crystallized overnight',
    'The news precipitated a crisis',
    'Precipitate action was taken',
    'The dissolved sugar sweetened the tea',
    'Dissolved sugar sweetened the tea',
    'A dissolving tablet fizzed',
    'Crystallised honey waited in the jar',
    'She did not dissolve the salt',
    'Tomorrow workers will dissolve the dye',
    'Nothing moved, the sugar dissolved']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  const salt = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she dissolved the salt',
    ownText: 'salt' });
  assert.deepEqual([salt.animation, salt.loopAnimation,
    salt.exitAnimation], ['fade', 'sway', 'fade-out']);
  const crystals = companionMotionFor({ kind: null,
    caption: 'The boat crossed while salt crystallized on the pan',
    ownText: 'salt' });
  assert.deepEqual([crystals.animation, crystals.loopAnimation,
    crystals.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'The sugar dissolved in the tea';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: painting sweeps, dyeing sinks, coating covers and turning colour blooms in place, idioms rest', () => {
  // Probe 2026-12-25: workers painted the wall,
  // she painted the boat blue, women dyed the cloth
  // indigo, he whitewashed the courtyard wall and
  // she varnished the table cast nothing at x/y 0
  // on nature slide casts, while the leaves turning
  // red only rotated as generic turning. Each kind
  // now changes colour in its own shape and ends
  // changed; idioms, adjective/noun spellings and
  // denied/future/still colour cast no colour move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['Workers painted the wall',
    'She painted the boat blue',
    'The wall was painted white',
    'Workers paint walls']) {
    assert.ok(xs(c)[0] < -0.36 && Math.max(...xs(c)) > 0.36
      && ys(c).at(-1)! < -0.34
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Women dyed the cloth indigo',
    'She dyed her hair black',
    'The cloth dyed in the vat',
    'Women dye cloth']) {
    assert.ok(xs(c).at(-1)! > 0.44
      && Math.max(...ys(c)) > 0.34 && ys(c).at(-1)! > 0.24
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He whitewashed the courtyard wall',
    'She varnished the table',
    'Workers lacquered the box',
    'She enamelled the pot']) {
    assert.ok(xs(c)[0] < -0.27 && Math.max(...xs(c)) > 0.27
      && ys(c).at(-1)! < -0.28
      && ss(c)[0] < 0.977 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The leaves turned red',
    'The sky turned orange',
    'Her cheeks turned pink',
    'Children colour the drawing',
    'She coloured the eggs',
    'He tinted the glass blue',
    'The leaves changed colour',
    'The sky became orange']) {
    assert.ok(ys(c).at(-1)! < -0.36
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She painted a rosy picture',
    'He painted himself into a corner',
    'They painted the town red',
    'He whitewashed the scandal',
    'She varnished the truth',
    'It coloured her judgement',
    'A dyed-in-the-wool supporter waited',
    'The painted wall stood there',
    'A dyed cloth hung there',
    'Tinted glass covered the window',
    'Fresh paint covered the wall',
    'The wall paint peeled in the sun',
    'Painting supplies waited by the door',
    'A painting hung by the door',
    'His heart turned black',
    'She turned green with envy',
    'She did not paint the wall',
    'Tomorrow workers will paint the wall',
    'She did not dye the cloth',
    'Tomorrow women will dye the cloth',
    'Nothing moved, she painted the wall',
    'Nothing moved, the leaves turned red']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Stillness rests the secondary preset pulse too:
  // turned leaves under "nothing moved" do not swell.
  assert.equal(plan('Nothing moved, the leaves turned red')
    .subject.motionTracks.scale, undefined);
  const wall = companionMotionFor({ kind: null,
    caption: 'The boat crossed while workers painted the wall',
    ownText: 'wall' });
  assert.deepEqual([wall.animation, wall.loopAnimation,
    wall.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const cloth = companionMotionFor({ kind: null,
    caption: 'The boat crossed while women dyed the cloth',
    ownText: 'cloth' });
  assert.deepEqual([cloth.animation, cloth.loopAnimation,
    cloth.exitAnimation], ['fade', 'sway', 'fade-out']);
  const coated = companionMotionFor({ kind: null,
    caption: 'The boat crossed while he whitewashed the wall',
    ownText: 'wall' });
  assert.deepEqual([coated.animation, coated.loopAnimation,
    coated.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const leaves = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the leaves turned red',
    ownText: 'leaves' });
  assert.deepEqual([leaves.animation, leaves.loopAnimation,
    leaves.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const c = 'Workers painted the wall';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: waking lifts, dozing sinks a little and sleeping sinks deep in place, idioms rest', () => {
  // Probe 2026-12-25: the children woke at dawn,
  // she woke the baby, the children slept through
  // the night, she put the baby to sleep and the
  // dog dozed in the shade cast nothing at x/y 0
  // on nature slide casts, while he fell asleep
  // descended 2.61 as a falling journey. Each kind
  // now changes wakefulness in its own shape and
  // ends changed; idioms, noun/state spellings and
  // denied/future/still wake/sleep cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The children woke at dawn',
    'She woke the baby',
    'He awoke before sunrise',
    'Children wake early',
    'She awakened the children',
    'He roused the workers']) {
    assert.ok(ys(c)[0] > 0.34 && ys(c).at(-1)! < -0.28
      && rs(c)[0] > 1.4 && rs(c).at(-1) === 0
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Slowly shades the wake smaller, never to zero.
  assert.ok(ys('The village woke slowly').at(-1)! < -0.28);
  for (const c of ['The dog dozed in the shade',
    'She napped after lunch',
    'The cat dozes by the fire']) {
    assert.ok(ys(c).at(-1)! > 0.34 && ys(c).at(-1)! < 0.48
      && rs(c).at(-1)! > 1.3
      && ss(c).at(-1)! < 0.978 && ss(c).at(-1)! > 0.96, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He fell asleep',
    'The children slept through the night',
    'She put the baby to sleep',
    'She rocked the baby to sleep',
    'He went to sleep early',
    'Children sleep in the dormitory',
    'The baby slept soundly']) {
    assert.ok(ys(c).at(-1)! > 0.55
      && rs(c).at(-1)! > 2.2
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.968, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Drifting off is gentler than falling asleep.
  assert.ok(ys('She drifted off to sleep').at(-1)! > 0.48);
  for (const c of ['She slept on the decision',
    'He woke up to the truth',
    'It awakened her curiosity',
    'His conscience woke',
    'She put her fears to sleep',
    'In the wake of the boat, waves spread',
    'Her sleep was deep',
    'The baby was asleep',
    'A sleeping child lay there',
    'The sleeping giant waited',
    'She did not wake the baby',
    'Tomorrow the children will wake early',
    'She did not sleep',
    'Tomorrow she sleeps late',
    'She wanted to sleep',
    'He hoped to wake early',
    'Nothing moved, the children woke',
    'Nothing moved, he fell asleep']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // A wake-up call is a message arriving, not a
  // sleeper rising: no wake shape, no fade cast.
  const call = plan('A wake-up call came at dawn').subject;
  assert.notEqual(call.animation, 'fade');
  assert.equal(call.motionTracks.scale, undefined);
  const children = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the children woke',
    ownText: 'children' });
  assert.deepEqual([children.animation, children.loopAnimation,
    children.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const dog = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the dog dozed',
    ownText: 'dog' });
  assert.deepEqual([dog.animation, dog.loopAnimation,
    dog.exitAnimation], ['fade', 'sway', 'fade-out']);
  const baby = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the baby slept',
    ownText: 'baby' });
  assert.deepEqual([baby.animation, baby.loopAnimation,
    baby.exitAnimation], ['fade', 'none', 'fade-out']);
  const c = 'The children woke at dawn';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: repairing straightens whole, installing seats and paving levels in place, idioms rest', () => {
  // Probe 2026-12-25: workers repaired the bridge,
  // she fixed the pump, workers installed the solar
  // panels, she fitted the new door and workers
  // paved the road cast nothing at x/y 0 with no
  // scale track on nature slide casts. Each kind
  // now changes in its own shape and ends changed;
  // idioms, noun/label spellings and denied/future/
  // still works cast no works move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers repaired the bridge',
    'She fixed the pump',
    'They restored the old temple',
    'She renovated the school',
    'The bridge was repaired',
    'Workers repair bridges',
    'He fixed up the house']) {
    assert.ok(ys(c)[0] > 0.34 && ys(c).at(-1)! < -0.3
      && rs(c)[0] > 1.9 && rs(c).at(-1) === 0
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers installed the solar panels',
    'She fitted the new door',
    'He mounted the fan on the wall',
    'Workers install panels',
    'The panels were installed']) {
    assert.ok(ys(c)[0] < -0.54 && ys(c).at(-1)! > 0
      && ys(c).at(-1)! < 0.08
      && rs(c)[0] < -1.1 && rs(c).at(-1) === 0
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.01, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers paved the road',
    'They surfaced the lane',
    'She tiled the floor',
    'Workers pave roads',
    'They paved over the garden']) {
    assert.ok(xs(c)[0] < -0.38 && xs(c).at(-1)! > 0.4
      && ys(c)[0] < -0.14 && ys(c).at(-1)! > 0.08
      && Math.abs(rs(c).at(-1)!) < 0.2
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She fixed the price',
    'He fixed the match',
    'She fixed her eyes on the boat',
    'They restored order',
    'It restored her confidence',
    'The new road paved the way for trade',
    'The submarine surfaced',
    'The truth surfaced slowly',
    'A paved road led home',
    'Newly installed panels gleamed',
    'The repair began at dawn',
    'She was in a fix',
    'The dress fitted her well',
    'He mounted the horse',
    'She did not repair the bridge',
    'Tomorrow workers will pave the road',
    'She wanted to install the panels',
    'Nothing moved, workers repaired the bridge',
    'Nothing moved, workers paved the road',
    'Paving stones waited by the gate']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Costs mounting and a repaired bridge carrying
  // carts keep their own readings, never a works
  // fade cast.
  assert.notEqual(plan('Costs mounted quickly')
    .subject.animation, 'fade');
  assert.notEqual(plan('The repaired bridge carried carts')
    .subject.animation, 'fade');
  const bridge = companionMotionFor({ kind: null,
    caption: 'The boat crossed while workers repaired the bridge',
    ownText: 'bridge' });
  assert.deepEqual([bridge.animation, bridge.loopAnimation,
    bridge.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const panels = companionMotionFor({ kind: null,
    caption: 'The boat crossed while workers installed the panels',
    ownText: 'panels' });
  assert.deepEqual([panels.animation, panels.loopAnimation,
    panels.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const road = companionMotionFor({ kind: null,
    caption: 'The boat crossed while workers paved the road',
    ownText: 'road' });
  assert.deepEqual([road.animation, road.loopAnimation,
    road.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'Workers repaired the bridge';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: straightening draws out, bending sinks, curling coils, tangling crosses, untangling loosens and twisting turns in place, idioms rest', () => {
  // Probe 2026-12-25: she straightened the wire,
  // she bent the wire, she curled the ribbon, the
  // rope tangled around the post, he untangled
  // the net and she twisted the rope cast nothing
  // at x/y 0 with no scale track on nature slide/
  // rotate casts. Each kind now changes shape in
  // its own shape and ends changed; idioms, noun/
  // label spellings and denied/future/still shape
  // cast no shape move, and a person bending down
  // or curling up keeps its posture/arc cast.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She straightened the wire',
    'He straightened the picture',
    'The road straightened after the bend',
    'She straightened her back',
    'Workers straighten wires']) {
    assert.ok(ys(c)[0] > 0.28 && ys(c).at(-1)! < -0.3
      && rs(c)[0] > 2.2 && rs(c).at(-1) === 0
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She bent the wire',
    'He bent the nail',
    'Workers bend rods']) {
    assert.ok(xs(c).at(-1)! > 0.36 && ys(c).at(-1)! > 0.48
      && rs(c).at(-1)! > 2.8
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.972, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She curled the ribbon',
    'The smoke curled upward',
    'Her hair curled in the rain']) {
    assert.ok(xs(c)[0] > 0.24 && xs(c).at(-1)! < -0.26
      && ys(c).at(-1)! < -0.28 && rs(c).at(-1)! > 3.2
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.972, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The rope tangled around the post',
    'She tangled the thread']) {
    assert.ok(xs(c)[0] < -0.32 && xs(c).at(-1)! > 0.29
      && ys(c).at(-1)! > 0.4 && rs(c).at(-1)! > 2.7
      && ss(c).at(-1)! < 0.972, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He untangled the net',
    'She untangled the thread']) {
    assert.ok(ys(c)[0] > 0.38 && ys(c).at(-1)! < -0.28
      && rs(c)[0] > 2.6 && rs(c).at(-1) === 0
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She twisted the rope',
    'The wire twisted around the fence']) {
    assert.ok(xs(c)[0] < -0.23 && xs(c).at(-1)! > 0.25
      && rs(c).at(-1)! > 4.3
      && ss(c).at(-1)! < 0.98, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She bent the rules',
    'The story twisted at the end',
    'She straightened out the mess',
    'He twisted his ankle',
    'A tangled rope lay there',
    'The straightened wire gleamed',
    'She did not straighten the wire',
    'Tomorrow she will bend the wire',
    'She wanted to untangle the net',
    'Nothing moved, she straightened the wire',
    'Nothing moved, the rope tangled']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Bending down and curling up keep their own
  // posture/arc readings, never a shape fade cast.
  assert.notEqual(plan('He bent down to pick it up')
    .subject.animation, 'fade');
  assert.notEqual(plan('She curled up in bed')
    .subject.animation, 'fade');
  const wire = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the wire straightened',
    ownText: 'wire' });
  assert.deepEqual([wire.animation, wire.loopAnimation,
    wire.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const rope = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the rope tangled',
    ownText: 'rope' });
  assert.deepEqual([rope.animation, rope.loopAnimation,
    rope.exitAnimation], ['fade', 'sway', 'fade-out']);
  const ribbon = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the ribbon curled',
    ownText: 'ribbon' });
  assert.deepEqual([ribbon.animation, ribbon.loopAnimation,
    ribbon.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'She straightened the wire';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: fermenting rises, curdling sinks and souring settles in place, idioms rest', () => {
  // Probe 2026-12-25: the batter fermented, she
  // fermented the cabbage, the milk curdled, the
  // milk soured and the dough proofed cast
  // nothing at x/y 0 with no scale track on
  // nature slide casts, and the juice turned
  // sour only rotated as a generic turn. Each
  // kind now changes in its own shape and ends
  // changed; idioms, noun/label spellings and
  // denied/future/still ferment cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The batter fermented overnight',
    'She fermented the cabbage',
    'The cabbage was fermented',
    'The dough proofed in the warm kitchen',
    'She proofed the dough']) {
    assert.ok(ys(c)[0] > 0.24 && ys(c).at(-1)! < -0.3
      && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The milk curdled in the heat',
    'Heat curdled the milk',
    'The milk was curdled']) {
    assert.ok(ys(c)[0] === 0 && ys(c).at(-1)! > 0.5
      && rs(c).at(-1)! > 2.2
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The milk soured by morning',
    'The juice turned sour',
    'The cream went sour']) {
    assert.ok(ys(c)[0] === 0 && ys(c).at(-1)! > 0.34
      && ys(c).at(-1)! < 0.48
      && rs(c).at(-1)! > 1.3
      && ss(c)[0] > 1.01 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Unrest fermented in the village',
    'Her blood curdled at the scream',
    'Relations soured between the villages',
    'Sour grapes hung on the vine',
    'The fermented batter waited',
    'She did not ferment the cabbage',
    'Tomorrow the batter will ferment',
    'She wanted to ferment the cabbage',
    'Nothing moved, the batter fermented',
    'Nothing moved, the milk curdled',
    'A fermenting vat stood by the door']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // A curdled-milk label and a proof noun keep
  // their own readings, never a ferment fade.
  assert.notEqual(plan('Curdled milk sat in the bowl')
    .subject.animation, 'fade');
  assert.notEqual(plan('The proof waited on the desk')
    .subject.animation, 'fade');
  const batter = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the batter fermented',
    ownText: 'batter' });
  assert.deepEqual([batter.animation, batter.loopAnimation,
    batter.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const milk = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the milk curdled',
    ownText: 'milk' });
  assert.deepEqual([milk.animation, milk.loopAnimation,
    milk.exitAnimation], ['fade', 'sway', 'fade-out']);
  const juice = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the juice turned sour',
    ownText: 'juice' });
  assert.deepEqual([juice.animation, juice.loopAnimation,
    juice.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'The batter fermented overnight';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: tidying draws in, decluttering clears and cluttering spreads in place, idioms rest', () => {
  // Probe 2026-12-25: she tidied the room, he
  // decluttered the desk, she organised the
  // shelf, she neatened the bed and books
  // cluttered the desk cast nothing at x/y 0
  // with no scale track on nature slide casts.
  // Each kind now changes in its own shape and
  // ends changed; idioms, noun/label spellings
  // and denied/future/still order cast no move,
  // and clutter filling a room keeps level's cast.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She tidied the room',
    'She organised the shelf',
    'She organized the shelf',
    'She neatened the bed',
    'He straightened up the room',
    'She tidied up the kitchen',
    'The room was tidied']) {
    assert.ok(xs(c)[0] > 0.28 && xs(c).at(-1) === 0
      && ys(c)[0] > 0.22 && ys(c).at(-1)! < -0.15
      && rs(c)[0] > 2.2 && rs(c).at(-1) === 0
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.995, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He decluttered the desk',
    'She decluttered the cupboard']) {
    assert.ok(xs(c)[0] > 0.4 && xs(c).at(-1) === 0
      && ys(c).at(-1)! < -0.22
      && rs(c)[0] > 2.7 && rs(c).at(-1) === 0
      && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Books cluttered the desk',
    'Papers littered the floor',
    'She messed up the desk',
    'The desk was cluttered']) {
    assert.ok(xs(c)[0] === 0 && xs(c).at(-1)! > 0.44
      && ys(c).at(-1)! > 0.42
      && rs(c).at(-1)! > 2.6
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.01, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She tidied her thoughts',
    'She organised the meeting',
    'He messed up the plan',
    'A tidy room waited',
    'The cluttered desk stood there',
    'She did not tidy the room',
    'Tomorrow she will declutter the desk',
    'She wanted to tidy the room',
    'Nothing moved, she tidied the room',
    'Nothing moved, books cluttered the desk',
    'Tidying supplies waited by the door']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Clutter filling a room keeps the level cast,
  // and straightening a wire keeps the shape cast.
  assert.ok(ys('Clutter filled the room').at(-1)! < -0.5);
  assert.ok(ys('She straightened the wire').at(-1)! < -0.3);
  const room = companionMotionFor({ kind: null,
    caption: 'The boat crossed while the room tidied itself',
    ownText: 'room' });
  assert.deepEqual([room.animation, room.loopAnimation,
    room.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const desk = companionMotionFor({ kind: null,
    caption: 'The boat crossed while books cluttered the desk',
    ownText: 'desk' });
  assert.deepEqual([desk.animation, desk.loopAnimation,
    desk.exitAnimation], ['fade', 'sway', 'fade-out']);
  const shelf = companionMotionFor({ kind: null,
    caption: 'The boat crossed while she decluttered the shelf',
    ownText: 'shelf' });
  assert.deepEqual([shelf.animation, shelf.loopAnimation,
    shelf.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'She tidied the room';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: appearing blooms, emerging rises and materializing gathers in place, seeming rests', () => {
  // Probe 2026-12-25: the boat appeared through
  // the mist, a lamp appeared in the window, the
  // moon emerged from the clouds, she
  // materialized beside the gate and stars
  // appeared overhead cast nothing at x/y 0
  // with no scale track on nature slide/pop
  // casts. Each kind now comes into view in its
  // own shape and ends present; seeming,
  // performance/legal roles, abstract subjects,
  // label spellings and denied/future/still
  // appearance cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The boat appeared through the mist',
    'A lamp appeared in the window',
    'Stars appeared overhead',
    'The ferry appeared before the gate']) {
    assert.ok(ys(c)[0] > 0.22 && ys(c).at(-1)! < -0.14
      && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.97 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The moon emerged from the clouds',
    'The diver emerged from the water',
    'A figure emerged from the forest']) {
    assert.ok(ys(c)[0] > 0.5 && ys(c).at(-1)! < -0.08
      && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She materialized beside the gate',
    'A shape materialised in the doorway']) {
    assert.ok(xs(c)[0] < -0.12 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] > 0.14 && ys(c).at(-1)! < -0.18
      && ss(c)[0] < 0.97 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She appeared happy',
    'It appeared to be empty',
    'The truth emerged slowly',
    'A pattern appeared in the data',
    'She emerged victorious',
    'He emerged as the leader',
    'The boat did not appear',
    'Tomorrow the moon will emerge',
    'She wanted to appear beside the gate',
    'Nothing moved, the boat appeared',
    'Nothing moved, the moon emerged']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Seeming keeps its own reading, never an
  // appearance fade.
  assert.notEqual(plan('She appeared happy')
    .subject.animation, 'fade');
  // A performance/legal role keeps its own
  // reading, never an appearance fade.
  assert.notEqual(plan('She appeared in the film')
    .subject.animation, 'fade');
  assert.notEqual(plan('He appeared before the judge')
    .subject.animation, 'fade');
  assert.notEqual(plan('Emerging markets grew quickly')
    .subject.animation, 'fade');
  const boat = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while a boat appeared through the mist',
    ownText: 'boat' });
  assert.deepEqual([boat.animation, boat.loopAnimation,
    boat.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const moon = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the moon emerged from the clouds',
    ownText: 'moon' });
  assert.deepEqual([moon.animation, moon.loopAnimation,
    moon.exitAnimation], ['fade', 'sway', 'fade-out']);
  const shape = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while a shape materialized beside the gate',
    ownText: 'shape' });
  assert.deepEqual([shape.animation, shape.loopAnimation,
    shape.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'The boat appeared through the mist';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: disappearing sinks, fading thins and dematerializing scatters in place, abstract rests', () => {
  // Probe 2026-12-25: the boat disappeared into
  // the mist, the lamp vanished from the window
  // and she vanished beside the gate travelled
  // right x to 2.24-2.42 on the leave cast, as
  // if the thing departed whole, and the moon
  // faded behind the clouds sat at x/y 0 with
  // only a magnitude dip. Each kind now goes
  // out of view in its own shape and ends gone;
  // abstract subjects, label spellings and
  // denied/future/still vanishing cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The boat disappeared into the mist',
    'The lamp vanished from the window',
    'She vanished beside the gate',
    'The ferry disappeared behind the island']) {
    assert.ok(Math.max(...xs(c).map(Math.abs)) < 0.2
      && ys(c)[0] < -0.1 && ys(c).at(-1)! > 0.26
      && rs(c).at(-1)! > 1.6
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The moon faded behind the clouds',
    'The stars faded overhead',
    'The light faded in the window']) {
    assert.ok(Math.max(...xs(c).map(Math.abs)) < 0.1
      && ys(c)[0] < -0.06 && ys(c).at(-1)! > 0.18
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.985, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She dematerialized beside the gate',
    'A shape dematerialised in the doorway']) {
    assert.ok(xs(c)[0] > 0.1 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] < -0.14 && ys(c).at(-1)! > 0.22
      && rs(c).at(-1)! > 2.2
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The boat did not disappear',
    'Tomorrow the moon will vanish',
    'She wanted to disappear beside the gate',
    'Nothing moved, the boat disappeared',
    'Nothing moved, the moon faded']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract vanishing keeps its own reading,
  // never a vanish fade.
  for (const c of ['The truth vanished',
    'Her fears disappeared',
    'The pain faded slowly',
    'His anger vanished',
    'The hope faded',
    'A faded saree waited',
    'The fading light lingered',
    'The vanishing point drew the eye']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  const boat = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while a boat disappeared into the mist',
    ownText: 'boat' });
  assert.deepEqual([boat.animation, boat.loopAnimation,
    boat.exitAnimation], ['fade', 'sway', 'fade-out']);
  const moon = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the moon faded behind the clouds',
    ownText: 'moon' });
  assert.deepEqual([moon.animation, moon.loopAnimation,
    moon.exitAnimation], ['fade', 'none', 'fade-out']);
  const shape = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while a shape dematerialized beside the gate',
    ownText: 'shape' });
  assert.deepEqual([shape.animation, shape.loopAnimation,
    shape.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'The boat disappeared into the mist';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: bolstering lifts, propping rises from its lean, bracing settles and supporting holds in place, abstract rests', () => {
  // Probe 2026-12-25: workers bolstered the
  // embankment, they shored up the old wall,
  // she propped up the leaning fence, the
  // pillars supported the roof and workers
  // braced the bridge cast nothing at x/y 0
  // with no scale track on nature slide casts
  // (only reinforced moved, as strength). Each
  // kind now is held up in its own shape and
  // ends held; abstract support, noun/label
  // spellings and denied/future/still support
  // cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers bolstered the embankment',
    'Workers bolster the embankment']) {
    assert.ok(xs(c)[0] > 0.18 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] > 0.24 && ys(c).at(-1)! < -0.26
      && rs(c)[0] > 1.8 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['They shored up the old wall',
    'She propped up the leaning fence',
    'She shored the wall up',
    'The wall was shored up']) {
    assert.ok(xs(c)[0] > 0.32 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] > 0.4 && ys(c).at(-1)! < -0.24
      && rs(c)[0] > 2.8 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers braced the bridge']) {
    assert.ok(xs(c)[0] < -0.24 && xs(c).at(-1)! > 0.08
      && ys(c)[0] < -0.08 && ys(c).at(-1)! > 0.08
      && rs(c)[0] < -1.6 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The pillars supported the roof']) {
    assert.ok(xs(c)[0] > 0.12 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] > 0.16 && ys(c).at(-1)! < -0.16
      && rs(c)[0] > 1.3 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.985 && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: bolstered
  // slowly lifts less than bolstered plainly.
  assert.ok(Math.abs(ys('Workers bolster the embankment slowly').at(-1)!)
    < Math.abs(ys('Workers bolstered the embankment').at(-1)!));
  for (const c of ['Workers did not bolster the embankment',
    'Tomorrow they will shore up the wall',
    'She wanted to prop up the fence',
    'Nothing moved, workers bolstered the embankment',
    'Nothing moved, she propped up the fence']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract support and label spellings keep
  // their own reading, never a support fade.
  for (const c of ['She bolstered his confidence',
    'They shored up the economy',
    'He propped up the regime',
    'She supported the plan',
    'She braced herself',
    'He braced for the storm',
    'The supporting wall stood',
    'A bolstered embankment waited',
    'Props waited by the stage',
    'The braced bridge stood']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Reinforcing keeps the strength cast.
  assert.ok(ys('They reinforced the dam').at(-1)! < -0.2);
  const embankment = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers bolstered the embankment',
    ownText: 'embankment' });
  assert.deepEqual([embankment.animation, embankment.loopAnimation,
    embankment.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const fence = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the fence was propped up',
    ownText: 'fence' });
  assert.deepEqual([fence.animation, fence.loopAnimation,
    fence.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const bridge = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers braced the bridge',
    ownText: 'bridge' });
  assert.deepEqual([bridge.animation, bridge.loopAnimation,
    bridge.exitAnimation], ['fade', 'none', 'fade-out']);
  const roof = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while pillars supported the roof',
    ownText: 'roof' });
  assert.deepEqual([roof.animation, roof.loopAnimation,
    roof.exitAnimation], ['fade', 'none', 'fade-out']);
  const c = 'They shored up the old wall';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: raising lifts, hoisting rises furthest and lowering sinks in place, abstract rests', () => {
  // Probe 2026-12-25: they raised the flag
  // over the school, workers hoisted the
  // sail, she raised the lantern, she lowered
  // the bucket into the well and workers
  // lowered the beam to the ground cast
  // nothing at x/y 0 with no scale track on
  // nature slide/pop casts (only lifted
  // already moved, as a journey). Each kind
  // now is taken up or let down in its own
  // shape and ends raised or lowered;
  // abstract raising, noun/label spellings
  // and denied/future/still lift cast no
  // move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['They raised the flag over the school',
    'The flag was raised over the school',
    'She raised up the lantern',
    'She raised the lantern up',
    'Workers raise the flag']) {
    assert.ok(Math.max(...xs(c).map(Math.abs)) < 0.12
      && ys(c)[0] > 0.3 && ys(c).at(-1)! < -0.3
      && rs(c)[0] > 1 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers hoisted the sail',
    'Workers hoisted up the sail',
    'He hoisted the flag']) {
    assert.ok(xs(c)[0] > 0.12 && Math.abs(xs(c).at(-1)!) < 0.05
      && ys(c)[0] > 0.46 && ys(c).at(-1)! < -0.32
      && rs(c)[0] > 2.1 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She lowered the bucket into the well',
    'Workers lowered the beam to the ground',
    'She lowered the bucket down',
    'Workers lower the beam']) {
    assert.ok(Math.max(...xs(c).map(Math.abs)) < 0.1
      && ys(c)[0] < -0.3 && ys(c).at(-1)! > 0.28
      && rs(c)[0] < -1.2 && Math.abs(rs(c).at(-1)!) < 0.1
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.98, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: raised
  // slowly lifts less than raised plainly.
  assert.ok(Math.abs(ys('They raised the flag slowly').at(-1)!)
    < Math.abs(ys('They raised the flag over the school').at(-1)!));
  for (const c of ['They did not raise the flag',
    'Tomorrow they will hoist the sail',
    'She wanted to lower the bucket',
    'Nothing moved, they raised the flag',
    'Nothing moved, she lowered the bucket']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract raising and label spellings
  // keep their own reading, never a lift
  // fade.
  for (const c of ['They raised the price of rice',
    'She raised her voice',
    'She raised her children in the village',
    'He raised money for the school',
    'They raised concerns about the bridge',
    'He raised his hand',
    'She raised the alarm',
    'The shop lowered its prices',
    'She lowered her head',
    'He lowered his voice',
    'A raised platform stood',
    'The lowered gate blocked the road',
    'Raising prices hurt the village',
    'Lower prices helped families']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  const flag = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers raised the flag',
    ownText: 'flag' });
  assert.deepEqual([flag.animation, flag.loopAnimation,
    flag.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const sail = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers hoisted the sail',
    ownText: 'sail' });
  assert.deepEqual([sail.animation, sail.loopAnimation,
    sail.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const bucket = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she lowered the bucket',
    ownText: 'bucket' });
  assert.deepEqual([bucket.animation, bucket.loopAnimation,
    bucket.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'Workers hoisted the sail';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: sagging sinks in the middle and drooping bends down in place, abstract rests', () => {
  // Probe 2026-12-25: the tent sagged under
  // the rain, the branches drooped over the
  // path, the wire sagged between the poles,
  // her head drooped over the book and the
  // old roof sagged in the middle cast
  // nothing at x/y 0 with no scale track on
  // nature slide casts. Each kind now sinks
  // in its own shape and ends changed;
  // abstract sagging, noun/label spellings
  // and denied/future/hoped/still sag cast
  // no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The tent sagged under the rain',
    'The wire sagged between the poles',
    'Wires sag between the poles']) {
    assert.ok(xs(c)[0] < -0.24 && xs(c).at(-1)! > 0.06
      && ys(c)[0] < -0.24 && ys(c).at(-1)! > 0.34
      && rs(c)[0] > 1.1 && Math.abs(rs(c).at(-1)!) < 0.15
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.98, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The branches drooped over the path',
    'Her head drooped over the book',
    'Branches droop over the path']) {
    assert.ok(xs(c)[0] < -0.12 && xs(c).at(-1)! > 0.28
      && ys(c)[0] < -0.2 && ys(c).at(-1)! > 0.44
      && Math.abs(rs(c)[0]) < 0.1 && rs(c).at(-1)! > 3.1
      && ss(c)[0] > 1.018 && ss(c).at(-1)! < 0.975, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: sagged
  // slowly sinks less than sagged plainly.
  assert.ok(Math.abs(ys('The tent sagged slowly').at(-1)!)
    < Math.abs(ys('The tent sagged under the rain').at(-1)!));
  for (const c of ['The tent did not sag',
    'Tomorrow the branches will droop',
    'She wanted the flag to droop',
    'Nothing moved, the tent sagged']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract sagging and label spellings
  // keep their own reading, never a sag fade.
  for (const c of ['Prices sagged in the market',
    'Her spirits drooped',
    'Demand sagged after the fair',
    'A sagging roof waited',
    'The drooping branches hung low',
    'A sag in the wire showed']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Wilting keeps the ageing cast and
  // slumping keeps the posture cast.
  assert.ok(ys('The flowers wilted in the heat').at(-1)! > 0.55);
  assert.ok(ys('She slumped in the chair').at(-1)! > 1.0);
  const tent = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the tent sagged',
    ownText: 'tent' });
  assert.deepEqual([tent.animation, tent.loopAnimation,
    tent.exitAnimation], ['fade', 'none', 'fade-out']);
  const branches = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while branches drooped',
    ownText: 'branches' });
  assert.deepEqual([branches.animation, branches.loopAnimation,
    branches.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'The branches drooped over the path';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: shortening draws back and stays short, abstract rests', () => {
  // Probe 2026-12-25: shortened rope/days/shadows/
  // ladder cast nothing at x/y 0 with no scale track
  // (lengthening already stretched), and "the rope
  // grew shorter" even GREW (+3.6% scale, rising
  // out) on the magnitude preset. Shortening now
  // draws back along the ground and ends short;
  // abstract/label/denied/future/still shortening
  // casts no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['She shortened the rope',
    'The days shortened in winter',
    'The shadows shortened at noon',
    'Workers shortened the ladder',
    'The rope grew shorter',
    'The days became shorter']) {
    assert.ok(xs(c).at(-1)! < -1.2 && ss(c)[0] > 1.025
      && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: shortened slowly
  // draws back less than shortened plainly.
  assert.ok(Math.abs(xs('She shortened the rope slowly').at(-1)!)
    < Math.abs(xs('She shortened the rope').at(-1)!));
  for (const c of ['She did not shorten the rope',
    'Tomorrow she will shorten the rope',
    'She wanted to shorten the rope',
    'Nothing moved, she shortened the rope']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract shortening and label spellings keep
  // their own reading, never a shorten fade.
  for (const c of ['She shortened the story',
    'He shortened his visit',
    'A shortened rope lay there',
    'The shortening days came',
    'A shorter rope lay there',
    'The rope is shorter now']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Lengthening keeps its own stretch.
  assert.ok(xs('She lengthened the rope').at(-1)! > 1.3);
  const rope = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the rope shortened',
    ownText: 'rope' });
  assert.deepEqual([rope.animation, rope.loopAnimation,
    rope.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'She shortened the rope';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: crumpling balls up, wrinkling lines and creasing folds in place, face and abstract rest', () => {
  // Probe 2026-12-25: she crumpled the
  // letter and the paper crumpled in her
  // hand arrived rotate-in on a generic
  // turning cast, while the cloth wrinkled
  // in the wash, she creased the page and
  // the sari creased at the fold sat at
  // x/y 0 with no scale track on nature
  // slide casts. Each kind now changes in
  // its own shape and ends changed; face,
  // collapse, abstract, noun/label and
  // denied/future/hoped/still crumple cast
  // no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She crumpled the letter',
    'The paper crumpled in her hand',
    'She crumpled up the letter',
    'The letter was crumpled']) {
    assert.ok(xs(c)[0] > 0.27 && xs(c).at(-1)! < -0.05
      && ys(c)[0] < -0.22 && ys(c).at(-1)! > 0.3
      && rs(c)[0] < -1.3 && rs(c).at(-1)! > 2.5
      && ss(c)[0] > 1.028 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The cloth wrinkled in the wash',
    'Cloth wrinkles in the wash']) {
    assert.ok(xs(c)[0] < -0.17 && xs(c).at(-1)! > 0.12
      && ys(c)[0] < -0.12 && ys(c).at(-1)! > 0.19
      && rs(c)[0] > 1.65 && rs(c).at(-1)! < -1.85
      && ss(c)[0] > 1.016 && ss(c).at(-1)! < 0.984, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She creased the page',
    'The sari creased at the fold']) {
    assert.ok(xs(c)[0] > 0.18 && xs(c).at(-1)! < -0.12
      && ys(c)[0] < -0.25 && ys(c).at(-1)! > 0.15
      && Math.abs(rs(c)[0]) < 0.45 && rs(c).at(-1)! < -2.6
      && ss(c)[0] > 1.022 && ss(c).at(-1)! < 0.978, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: crumpled
  // slowly balls up less than plainly.
  assert.ok(Math.abs(ys('She crumpled the letter slowly').at(-1)!)
    < Math.abs(ys('She crumpled the letter').at(-1)!));
  for (const c of ['The paper did not crumple',
    'Tomorrow the cloth will wrinkle',
    'She wanted the page to crease',
    'Nothing moved, the paper crumpled']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Face, collapse, abstract and label
  // spellings keep their own reading,
  // never a crumple fade.
  for (const c of ['Her forehead wrinkled',
    'He wrinkled his nose',
    'Her face creased into a smile',
    'She crumpled under pressure',
    'He crumpled to the floor',
    'Her hopes crumpled',
    'A crumpled letter waited',
    'The wrinkled cloth hung low',
    'A crease in the page showed']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Wilting keeps the ageing cast,
  // slumping keeps the posture cast and
  // sagging keeps the sag cast.
  assert.ok(ys('The flowers wilted in the heat').at(-1)! > 0.55);
  assert.ok(ys('She slumped in the chair').at(-1)! > 1.0);
  assert.ok(ys('The tent sagged under the rain').at(-1)! > 0.34);
  const paper = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the paper crumpled',
    ownText: 'paper' });
  assert.deepEqual([paper.animation, paper.loopAnimation,
    paper.exitAnimation], ['fade', 'sway', 'fade-out']);
  const cloth = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while cloth wrinkled',
    ownText: 'cloth' });
  assert.deepEqual([cloth.animation, cloth.loopAnimation,
    cloth.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const page = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the page creased',
    ownText: 'page' });
  assert.deepEqual([page.animation, page.loopAnimation,
    page.exitAnimation], ['fade', 'none', 'fade-out']);
  const c = 'She crumpled the letter';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: condensing gathers in, germinating opens up and shallowing spreads low in place, abstract rests', () => {
  // Probe 2026-12-25: steam/vapour/mist condensed,
  // she condensed the milk, the seed germinated,
  // seeds germinated after the rain, she germinated
  // the beans, the river/pond shallowed and workers
  // shallowed the channel all sat at x/y 0 with no
  // scale track on nature slides. Condensing now
  // gathers in and sinks as droplets, germinating
  // opens upward with the bloom cast, shallowing
  // spreads low and thins; abstract, label and
  // denied/future/hoped/still forms cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['Steam condensed on the window',
    'The vapour condensed into droplets',
    'She condensed the milk in the pan',
    'The mist condensed on the glass']) {
    assert.ok(xs(c)[0] > 0.38 && Math.abs(xs(c).at(-1)!) < 0.04
      && ys(c)[0] < -0.3 && ys(c).at(-1)! > 0.36
      && ss(c)[0] > 1.028 && ss(c).at(-1)! < 0.972, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The seed germinated in the soil',
    'Seeds germinated after the rain',
    'She germinated the beans in a jar']) {
    assert.ok(ys(c).at(-1)! < -0.72 && ss(c)[0] < 0.97
      && ss(c).at(-1)! > 1.032, c);
    assert.equal(plan(c).subject.animation, 'rotate-in', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The river shallowed near the bank',
    'The pond shallowed in summer',
    'Workers shallowed the channel',
    'The pond grew shallower']) {
    assert.ok(xs(c)[0] < -0.08 && xs(c).at(-1)! > 0.74
      && ys(c)[0] < -0.25 && ys(c).at(-1)! > 0.48
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.978, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: condensed slowly
  // gathers in less than condensed plainly.
  assert.ok(Math.abs(ys('Steam condensed on the window slowly').at(-1)!)
    < Math.abs(ys('Steam condensed on the window').at(-1)!));
  for (const c of ['The steam did not condense',
    'Tomorrow the seed will germinate',
    'She wanted the pond to shallow',
    'Nothing moved, steam condensed on the glass']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract and label spellings keep their own
  // reading, never a condense/shallow fade or a
  // germinate swing.
  for (const c of ['She condensed the story into a page',
    'A condensed milk tin waited',
    'A shallow pond lay there',
    'The pond is shallow now',
    'A shallower pond lay there']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  for (const c of ['The germinating seed rested',
    'A germinated seed waited',
    'The idea germinated in her mind']) {
    assert.notEqual(plan(c).subject.animation, 'rotate-in', c);
  }
  // Evaporating, deepening and sprouting keep
  // their own casts.
  assert.ok(ys('The puddle evaporated in the sun').at(-1)! < -1.2);
  assert.ok(ys('The crack deepened in the wall').at(-1)! > 1.0);
  assert.ok(ys('The seed sprouted in the soil').at(-1)! < -0.72);
  const steam = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while steam condensed',
    ownText: 'steam' });
  assert.deepEqual([steam.animation, steam.loopAnimation,
    steam.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const pond = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the pond shallowed',
    ownText: 'pond' });
  assert.deepEqual([pond.animation, pond.loopAnimation,
    pond.exitAnimation], ['fade', 'sway', 'fade-out']);
  const seed = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the seed germinated',
    ownText: 'seed' });
  assert.deepEqual([seed.animation, seed.loopAnimation,
    seed.exitAnimation], ['rotate-in', 'sway', 'fade-out']);
  const c = 'Steam condensed on the window';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: coiling loops in, winding wraps round and unwinding loosens in place, weather and idiom rest', () => {
  // Probe 2026-12-25: she coiled the rope,
  // the snake coiled beside the stone, she
  // wound the thread around the spool and
  // she unwound the yarn all sat at x/y 0
  // with no scale track on nature slide
  // casts. Each kind now turns in its own
  // shape and ends changed; weather,
  // injury, wound-up idiom, person-rest,
  // route, noun/label and denied/future/
  // hoped/still coil cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She coiled the rope',
    'The snake coiled beside the stone',
    'She coiled the rope up']) {
    assert.ok(xs(c)[0] > 0.3 && xs(c).at(-1)! < -0.11
      && ys(c)[0] < -0.24 && ys(c).at(-1)! > 0.25
      && rs(c)[0] < -2.2 && rs(c).at(-1)! > 2.6
      && ss(c)[0] > 1.03 && ss(c).at(-1)! < 0.97, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She wound the thread around the spool',
    'Workers wound the cable onto the drum',
    'He wound up the rope',
    'She wound the rope up',
    'The thread was wound']) {
    assert.ok(xs(c)[0] < -0.26 && xs(c).at(-1)! > 0.3
      && ys(c)[0] > 0.2 && ys(c).at(-1)! < -0.16
      && rs(c)[0] < -3.0 && rs(c).at(-1)! > 3.0
      && ss(c)[0] > 1.024 && ss(c).at(-1)! < 0.982, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She unwound the yarn',
    'The rope unwound across the deck',
    'The yarn was unwound']) {
    assert.ok(xs(c)[0] < -0.08 && xs(c).at(-1)! > 0.34
      && ys(c)[0] > 0.17 && ys(c).at(-1)! < -0.14
      && rs(c)[0] > 2.7 && rs(c).at(-1)! < -2.2
      && ss(c)[0] < 0.972 && ss(c).at(-1)! > 1.024, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: coiled
  // slowly loops in less than plainly.
  assert.ok(Math.abs(ys('She coiled the rope slowly').at(-1)!)
    < Math.abs(ys('She coiled the rope').at(-1)!));
  for (const c of ['She did not coil the rope',
    'Tomorrow she will wind the thread',
    'She wanted the yarn to unwind',
    'Nothing moved, the rope coiled']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Weather, injury, idiom, person-rest,
  // route and label spellings keep their
  // own reading, never a coil fade. The
  // wound that healed keeps its heal cast.
  for (const c of ['The wind blew across the field',
    'She wound up in hospital',
    'He wound up doing the work',
    'She unwound after work',
    'Tension unwound slowly',
    'The road wound up the hill',
    'A coiled rope waited',
    'A coil of rope waited']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  assert.ok(ys('The wound healed slowly').at(-1)! < 0.05
    && ss('The wound healed slowly')[0] > 1.01);
  // Sagging keeps the sag cast and
  // crumpling keeps the crumple cast.
  assert.ok(ys('The tent sagged under the rain').at(-1)! > 0.34);
  assert.ok(ys('She crumpled the letter').at(-1)! > 0.3);
  const rope = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the rope coiled',
    ownText: 'rope' });
  assert.deepEqual([rope.animation, rope.loopAnimation,
    rope.exitAnimation], ['fade', 'sway', 'fade-out']);
  const thread = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while thread wound around the spool',
    ownText: 'thread' });
  assert.deepEqual([thread.animation, thread.loopAnimation,
    thread.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const yarn = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the yarn unwound',
    ownText: 'yarn' });
  assert.deepEqual([yarn.animation, yarn.loopAnimation,
    yarn.exitAnimation], ['fade', 'float', 'fade-out']);
  const c = 'She coiled the rope';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: merging draws into one, separating parts and diverging forks in place, abstract and label rest', () => {
  // Probe 2026-12-25: the two streams merged
  // below the bridge travelled down and out,
  // workers merged the two paths, the paths
  // separated, she separated the grain and
  // the roads diverged all sat at x/y 0 with
  // no scale track on nature slide casts.
  // Each kind now joins or parts in its own
  // shape and ends changed; abstract, couple,
  // fork-noun/tool, label and denied/future/
  // hoped/still merge cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['The two streams merged below the bridge',
    'Workers merged the two paths into one',
    'The paths were merged into one road']) {
    assert.ok(xs(c)[0] > 0.38 && xs(c).at(-1)! < -0.02
      && ys(c)[0] < -0.19 && ys(c).at(-1)! > 0.14
      && rs(c)[0] > 2.3 && rs(c).at(-1)! < 0.25
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.026, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The paths separated at the banyan tree',
    'She separated the grain from the husk',
    'Children separated into two groups']) {
    assert.ok(xs(c)[0] > -0.06 && xs(c).at(-1)! > 0.42
      && ys(c)[0] > 0.09 && ys(c).at(-1)! < -0.1
      && rs(c)[0] > -0.45 && rs(c).at(-1)! < -2.4
      && ss(c)[0] > 1.026 && ss(c).at(-1)! < 0.976, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The roads diverged beyond the village',
    'The trail forked at the pine tree']) {
    assert.ok(xs(c)[0] > 0.01 && xs(c).at(-1)! < -0.4
      && ys(c)[0] > 0.14 && ys(c).at(-1)! < -0.21
      && rs(c)[0] > 0.5 && rs(c).at(-1)! > 2.9
      && ss(c)[0] > 1.017 && ss(c).at(-1)! < 0.981, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: merged slowly
  // draws in less than plainly.
  assert.ok(Math.abs(xs('The two streams merged slowly below the bridge')[0])
    < Math.abs(xs('The two streams merged below the bridge')[0]));
  for (const c of ['She did not merge the paths',
    'Tomorrow the streams will merge',
    'She wanted the paths to separate',
    'Nothing moved, the streams merged']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract, couple, fork-noun/tool and label
  // spellings keep their own reading, never a
  // merge fade.
  for (const c of ['Their opinions diverged sharply',
    'The two companies merged last year',
    'She separated from her husband',
    'The twins were separated at birth',
    'A separate room waited upstairs',
    'The merged streams flowed on',
    'A fork in the road waited',
    'She forked the hay into the cart',
    'She merged the accounts into one list']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Converging keeps the gather cast, splitting
  // keeps the fracture cast, coiling keeps the
  // coil cast.
  assert.ok(xs('The two lanes converged near the market')[0] < -0.8);
  assert.ok(xs('The ice split across the pond').at(-1)! > 0.9);
  assert.ok(ys('She coiled the rope').at(-1)! > 0.28);
  const streams = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the streams merged',
    ownText: 'streams' });
  assert.deepEqual([streams.animation, streams.loopAnimation,
    streams.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const grain = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the grain separated',
    ownText: 'grain' });
  assert.deepEqual([grain.animation, grain.loopAnimation,
    grain.exitAnimation], ['fade', 'float', 'fade-out']);
  const roads = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the roads diverged',
    ownText: 'roads' });
  assert.deepEqual([roads.animation, roads.loopAnimation,
    roads.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'The two streams merged below the bridge';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: combining sweeps into one, uniting draws into line, dividing steps apart and parting sweeps open, abstract and label rest', () => {
  // Probe 2026-12-25: workers combined the
  // two channels, the streams combined,
  // workers united the two pipes, the road
  // divided, workers divided the field and
  // the paths parted all sat at x/y 0 with
  // no scale track on nature slide casts.
  // Each kind now joins or parts in its own
  // shape and ends changed; abstract,
  // people-joining/parting, noun/label and
  // denied/future/hoped/still merge cast no
  // move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers combined the two channels below the village',
    'The streams combined below the village',
    'The channels were combined into one',
    'Workers combine channels in the district',
    'She combined the flour and water in the bowl']) {
    assert.ok(xs(c)[0] < -0.34 && xs(c).at(-1)! > 0.19
      && ys(c)[0] < -0.23 && ys(c).at(-1)! > 0.17
      && rs(c)[0] < -2.55 && rs(c).at(-1)! > 0.13
      && ss(c)[0] < 0.973 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers united the two pipes at the pump',
    'The two paths united beyond the market',
    'The pipes were united at the pump',
    'Workers unite pipes in the district']) {
    assert.ok(xs(c)[0] > 0.31 && xs(c).at(-1)! < -0.1
      && ys(c)[0] > 0.22 && ys(c).at(-1)! < -0.145
      && rs(c)[0] > 2.8 && rs(c).at(-1)! < 0
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.029, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The road divided at the market',
    'Workers divided the field with a fence',
    'The field was divided by a fence',
    'Workers divide fields with fences']) {
    assert.ok(xs(c)[0] < -0.21 && xs(c).at(-1)! > 0.35
      && ys(c)[0] > 0.18 && ys(c).at(-1)! < -0.155
      && rs(c)[0] > 0.45 && rs(c).at(-1)! > 2.45
      && ss(c)[0] > 1.028 && ss(c).at(-1)! < 0.973, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The paths parted at the banyan tree',
    'She parted the curtains at the window',
    'The curtains parted at the window',
    'Workers parted the reeds at the bank']) {
    assert.ok(xs(c)[0] > 0.27 && xs(c).at(-1)! < -0.27
      && ys(c)[0] < -0.16 && ys(c).at(-1)! > 0.19
      && rs(c)[0] < -0.54 && rs(c).at(-1)! < -2.7
      && ss(c)[0] > 1.025 && ss(c).at(-1)! < 0.98, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity widens the move: combined
  // quickly sweeps further than slowly.
  assert.ok(Math.abs(xs('Workers combined the two channels quickly below the village').at(-1)!)
    > Math.abs(xs('Workers combined the two channels slowly below the village').at(-1)!));
  for (const c of ['She did not combine the channels',
    'Tomorrow the streams will combine',
    'She wanted to unite the pipes',
    'Nothing moved, the road divided']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract, people-joining/parting and
  // noun/label spellings keep their own
  // reading, never a merge fade.
  for (const c of ['They combined their efforts for the harvest',
    'The workers united for higher wages',
    'The United Nations met in the city',
    'A united front faced the council',
    'Their opinions divided sharply',
    'She divided the money among the workers',
    'The family divided over the land',
    'They parted ways at the station',
    'She parted with her savings',
    'She parted her hair in the middle',
    'A spare part waited on the table',
    'The combine harvester waited in the field',
    'The divided field lay beyond the road',
    'Combining channels took all morning',
    'Dividing fields took all morning']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // The digital divide widening keeps the
  // resize cast, converging keeps the
  // gather cast, splitting keeps the
  // fracture cast.
  assert.ok(xs('The digital divide widened in the district').at(-1)! > 0.9);
  assert.ok(xs('The two lanes converged near the market')[0] < -0.8);
  assert.ok(xs('The ice split across the pond').at(-1)! > 0.9);
  const channels = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers combined the channels',
    ownText: 'channels' });
  assert.deepEqual([channels.animation, channels.loopAnimation,
    channels.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const paths = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the paths united',
    ownText: 'paths' });
  assert.deepEqual([paths.animation, paths.loopAnimation,
    paths.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const field = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers divided the field',
    ownText: 'field' });
  assert.deepEqual([field.animation, field.loopAnimation,
    field.exitAnimation], ['fade', 'float', 'fade-out']);
  const parted = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the paths parted',
    ownText: 'paths' });
  assert.deepEqual([parted.animation, parted.loopAnimation,
    parted.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'Workers combined the two channels below the village';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: accumulating builds up, eroding wears away and maturing comes to fullness in place, abstract and label rest', () => {
  // Probe 2026-12-25: dust accumulated on
  // the shelves, snow accumulated on the
  // roof, the riverbank eroded after the
  // flood, waves eroded the cliff, the
  // mangoes matured on the tree and the
  // cheese matured in the cellar all sat
  // at x/y 0 with no scale track on nature
  // slide casts. Each kind now changes in
  // its own shape and ends changed;
  // abstract, person-maturing, noun/label
  // and denied/future/hoped/still gradual
  // cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Dust accumulated on the shelves',
    'Snow accumulated on the roof',
    'She accumulated the coins in a jar',
    'The coins were accumulated in a jar']) {
    assert.ok(xs(c)[0] < -0.27 && xs(c).at(-1)! > 0.08
      && ys(c)[0] > 0.27 && ys(c).at(-1)! < -0.14
      && rs(c)[0] < -1.55 && rs(c).at(-1)! > 0.31
      && ss(c)[0] < 0.972 && ss(c).at(-1)! > 1.026, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Waves eroded the cliff',
    'The soil eroded from the slope',
    'The cliff was eroded by waves']) {
    assert.ok(xs(c)[0] < -0.07 && xs(c).at(-1)! > 0.4
      && ys(c)[0] < -0.25 && ys(c).at(-1)! > 0.34
      && rs(c)[0] > 0.48 && rs(c).at(-1)! > 2.7
      && ss(c)[0] > 1.03 && ss(c).at(-1)! < 0.973, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // The flood line is fear-halved, but the
  // bank still wears away in place.
  const bank = 'The riverbank eroded after the flood';
  assert.ok(xs(bank).at(-1)! > 0.21 && ys(bank)[0] < -0.13
    && ys(bank).at(-1)! > 0.18 && ss(bank)[0] > 1.015
    && ss(bank).at(-1)! < 0.986, bank);
  assert.equal(plan(bank).subject.animation, 'fade', bank);
  assert.equal(plan(bank).subject.exitAnimation, 'fade-out', bank);
  for (const c of ['The mangoes matured on the tree',
    'The cheese matured in the cellar',
    'She matured the wine in barrels',
    'The wine was matured in barrels']) {
    assert.ok(xs(c)[0] > 0.24 && xs(c).at(-1)! < -0.045
      && ys(c)[0] > 0.24 && ys(c).at(-1)! < -0.28
      && rs(c)[0] < -1.95 && rs(c).at(-1)! > 0.23
      && ss(c)[0] < 0.973 && ss(c).at(-1)! > 1.027, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: accumulated
  // slowly builds up less than plainly.
  assert.ok(Math.abs(ys('Dust accumulated slowly on the shelves').at(-1)!)
    < Math.abs(ys('Dust accumulated on the shelves').at(-1)!));
  for (const c of ['The dust did not accumulate',
    'Tomorrow snow will accumulate',
    'She wanted the cheese to mature',
    'Nothing moved, dust accumulated']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract, person-maturing and noun/label
  // spellings keep their own reading, never
  // a gradual fade.
  for (const c of ['Interest accumulated in the account',
    'She accumulated evidence',
    'Trust eroded over time',
    'Waves eroded her confidence',
    'The plan matured slowly',
    'She matured quickly',
    'Children matured quickly',
    'Accumulated dust covered the shelf',
    'An eroded bank waited',
    'A mature tree stood there',
    'Maturing cheese waited',
    'Accumulating dust covered the shelf',
    'The erosion spread',
    'Her maturity showed']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Ripening keeps the ageing cast, filling
  // keeps the level cast, merging keeps the
  // merge cast.
  assert.ok(ys('The fruit ripened on the tree').at(-1)! < -0.38);
  assert.ok(ys('The tank filled with water').at(-1)! < -0.55);
  assert.ok(xs('The two streams merged below the bridge')[0] > 0.42);
  const dust = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while dust accumulated',
    ownText: 'dust' });
  assert.deepEqual([dust.animation, dust.loopAnimation,
    dust.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const erodingBank = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the bank eroded',
    ownText: 'bank' });
  assert.deepEqual([erodingBank.animation, erodingBank.loopAnimation,
    erodingBank.exitAnimation], ['fade', 'sway', 'fade-out']);
  const mangoes = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the mangoes matured',
    ownText: 'mangoes' });
  assert.deepEqual([mangoes.animation, mangoes.loopAnimation,
    mangoes.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'Dust accumulated on the shelves';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: brewing comes together, steeping sinks in and simmering barely bubbles in place, abstract and label rest', () => {
  // Probe 2026-12-25: she brewed the tea, the
  // tea brewed in the pot, the soup simmered
  // on the stove and she simmered the dal all
  // sat at x/y 0 with no scale track on nature
  // slide/pop casts, and she steeped the
  // leaves / the leaves steeped in the cup
  // travelled sideways out (x to 2.38) on the
  // noun "leaves" read as the leave verb.
  // Each kind now changes in its own shape and
  // ends changed; abstract, adjective-steep,
  // noun/label and denied/future/hoped/still
  // kitchen cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She brewed the tea in the kitchen',
    'The tea brewed in the pot',
    'The tea was brewed in the pot']) {
    assert.ok(xs(c)[0] > 0.27 && xs(c).at(-1)! < -0.03
      && ys(c)[0] > 0.21 && ys(c).at(-1)! < -0.3
      && rs(c)[0] < -1.6 && rs(c).at(-1)! > 0.24
      && ss(c)[0] < 0.973 && ss(c).at(-1)! > 1.027, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She steeped the leaves in hot water',
    'The leaves steeped in the cup',
    'The leaves were steeped in hot water',
    'The leaves steep in the cup']) {
    assert.ok(xs(c)[0] < -0.23 && xs(c).at(-1)! > 0.24
      && ys(c)[0] < -0.25 && ys(c).at(-1)! > 0.27
      && rs(c)[0] > 1.35 && rs(c).at(-1)! < -1.8
      && ss(c)[0] < 0.991 && ss(c).at(-1)! > 1.015, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The soup simmered on the stove',
    'She simmered the dal on a low flame',
    'The dal was simmered on a low flame']) {
    assert.ok(xs(c)[0] < -0.09 && xs(c).at(-1)! > 0.11
      && ys(c)[0] > 0.13 && ys(c).at(-1)! < -0.22
      && rs(c)[0] < -1.05 && rs(c)[2] > 0.8
      && ss(c)[0] < 0.983 && ss(c).at(-1)! > 1.018, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity narrows the move: brewed slowly
  // comes together less than plainly.
  assert.ok(Math.abs(ys('The tea brewed slowly in the pot').at(-1)!)
    < Math.abs(ys('The tea brewed in the pot').at(-1)!));
  for (const c of ['She did not brew the tea',
    'Tomorrow the tea will brew',
    'She wanted the leaves to steep',
    'Nothing moved, the soup simmered']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Abstract, adjective-steep and noun/label
  // spellings keep their own reading, never a
  // kitchen fade.
  for (const c of ['A storm brewed over the sea',
    'Trouble brewed in the village',
    'She steeped herself in history',
    'Anger simmered in the room',
    'He simmered with resentment',
    'The hill was steep',
    'A steep hill rose beside the village',
    'The brewed tea waited',
    'The simmering soup waited',
    'The brew waited on the table']) {
    assert.notEqual(plan(c).subject.animation, 'fade', c);
  }
  // Fermenting keeps the ferment cast, boiling
  // keeps the temperature cast, accumulating
  // keeps the gradual cast.
  assert.ok(ys('The dough fermented in the bowl').at(-1)! < -0.34);
  assert.ok(ys('The water boiled in the kettle').at(-1)! < -0.65);
  assert.ok(ys('Dust accumulated on the shelves').at(-1)! < -0.14);
  const tea = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the tea brewed',
    ownText: 'tea' });
  assert.deepEqual([tea.animation, tea.loopAnimation,
    tea.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const leaves = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the leaves steeped',
    ownText: 'leaves' });
  assert.deepEqual([leaves.animation, leaves.loopAnimation,
    leaves.exitAnimation], ['fade', 'sway', 'fade-out']);
  const soup = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the soup simmered',
    ownText: 'soup' });
  assert.deepEqual([soup.animation, soup.loopAnimation,
    soup.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const c = 'The tea brewed in the pot';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: exploding swells and collapses, erupting rises and detonating kicks in place, abstract and label rest', () => {
  // Probe 2026-12-25: the volcano erupted
  // above the village, the boiler exploded
  // in the shed, workers exploded the rock
  // face and lava erupted from the crater
  // all sat at x/y 0 with no scale track on
  // nature slide/fade casts. Each kind now
  // changes in its own shape and ends
  // changed; abstract, person/crowd feeling,
  // noun/label and denied/future/hoped/still
  // blast cast no move. Blowing up a
  // non-inflatable explodes it; blowing up
  // a balloon keeps the inflation cast.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  // Fear halves the explode move, but the
  // swell-then-collapse shape still reads.
  for (const c of ['The boiler exploded in the shed',
    'Workers exploded the rock face',
    'The rock was exploded',
    'Workers blew up the bridge',
    'Workers blew the bridge up',
    'The bridge was blown up',
    'The boiler blew up']) {
    assert.ok(xs(c)[2] > 0.12 && xs(c).at(-1)! > 0.15
      && ys(c)[2] < -0.19 && ys(c).at(-1)! > 0.16
      && rs(c)[2] < -1.15 && rs(c).at(-1)! > 1.25
      && ss(c)[2] > 1.016 && ss(c).at(-1)! < 0.985, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The volcano erupted above the village',
    'Lava erupted from the crater',
    'The volcano was erupting above the village']) {
    assert.ok(xs(c)[0] < -0.24 && xs(c).at(-1)! > 0.39
      && ys(c)[0] > 0.42 && ys(c).at(-1)! < -0.79
      && rs(c)[0] < -1.7 && rs(c).at(-1)! > 2.4
      && ss(c)[0] < 0.968 && ss(c).at(-1)! > 1.035, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers detonated the charge under the bridge',
    'The charge was detonated under the bridge']) {
    assert.ok(xs(c)[2] < -0.32 && xs(c).at(-1)! > 0.22
      && ys(c)[2] < -0.47 && ys(c).at(-1)! > 0.32
      && rs(c)[2] > 2.8 && rs(c).at(-1)! < -2.25
      && ss(c)[2] > 1.035 && ss(c).at(-1)! < 0.966, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity widens the move: exploded
  // violently collapses further than slowly.
  assert.ok(Math.abs(ys('The boiler exploded violently in the shed').at(-1)!)
    > Math.abs(ys('The boiler exploded slowly in the shed').at(-1)!));
  for (const c of ['She did not explode the charge',
    'Tomorrow the volcano will erupt',
    'She wanted the charge to detonate',
    'Nothing moved, the boiler exploded',
    'Anger exploded in the room',
    'The crowd erupted in cheers',
    'He exploded with laughter',
    'Prices exploded last year',
    'An exploded boiler waited',
    'An erupting volcano waited',
    'The eruption shook the village',
    'He blew up at her']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Bursting keeps the fracture cast, brewing
  // keeps the kitchen cast, blowing up a
  // balloon keeps the inflation cast.
  assert.ok(ys('The balloon burst over the fair').at(-1)! > 0.32);
  assert.ok(ys('The tea brewed in the pot').at(-1)! < -0.3);
  assert.ok(ss('She blew up the balloon').at(-1)! > 1.035);
  const boiler = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the boiler exploded',
    ownText: 'boiler' });
  assert.deepEqual([boiler.animation, boiler.loopAnimation,
    boiler.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const volcano = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the volcano erupted',
    ownText: 'volcano' });
  assert.deepEqual([volcano.animation, volcano.loopAnimation,
    volcano.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const charge = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the charge detonated',
    ownText: 'charge' });
  assert.deepEqual([charge.animation, charge.loopAnimation,
    charge.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'The volcano erupted above the village';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: sorting sifts and settles, arranging sweeps into place, abstract and label rest', () => {
  // Probe 2026-12-25: workers sorted the
  // grain, she sorted the letters, she
  // arranged the chairs and workers arranged
  // the flowers all sat at x/y 0 with no
  // scale track on nature slide/rotate
  // casts. Each kind now changes in its own
  // shape and ends changed; abstract,
  // reflexive, noun/label and denied/future/
  // hoped/still sorting cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers sorted the grain in the yard',
    'She sorted the letters on the table',
    'Workers sorted out the grain in the yard',
    'She sorted through the letters on the table',
    'The grain was sorted in the yard',
    'Workers sort grain in the yard']) {
    assert.ok(xs(c)[0] < -0.3 && xs(c)[2] > 0.19
      && xs(c).at(-1)! === 0
      && ys(c)[0] < -0.16 && ys(c).at(-1)! > 0.18
      && rs(c)[0] > 1.6 && rs(c)[2] < -1.25
      && ss(c)[0] > 1.015 && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She arranged the chairs in the hall',
    'The chairs were arranged in the hall',
    'Workers arranged the flowers in the vase',
    'She arranged the children in a line']) {
    assert.ok(xs(c)[0] < -0.38 && xs(c).at(-1)! > 0.33
      && ys(c)[0] > 0.2 && ys(c).at(-1)! < -0.19
      && rs(c)[0] < -2.25 && rs(c).at(-1)! > 0.3
      && ss(c)[0] < 0.982 && ss(c).at(-1)! > 1.018, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Intensity widens the move: sorted
  // quickly settles further than slowly.
  assert.ok(Math.abs(ys('Workers sorted the grain quickly in the yard').at(-1)!)
    > Math.abs(ys('Workers sorted the grain slowly in the yard').at(-1)!));
  for (const c of ['She did not sort the grain',
    'Tomorrow she will arrange the chairs',
    'She wanted to sort the grain',
    'Nothing moved, she sorted the grain',
    'She sorted out the problem',
    'He arranged a meeting with the farmers',
    'They arranged the marriage in the village',
    'She sorted herself out',
    'He arranged for transport to the town',
    'A sort of boat waited at the jetty',
    'The sorted grain waited',
    'The arranged chairs waited']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // A sorting office is a place opening,
  // not a sifting: it keeps the hinge cast.
  assert.notEqual(plan('The sorting office opened early')
    .subject.animation, 'fade');
  // Tidying keeps the tidy cast, gathering
  // keeps the gather cast, exploding keeps
  // the blast cast.
  assert.ok(xs('She tidied the room in the house')[0] > 0.3);
  assert.ok(xs('Workers gathered the grain in the yard')[0] < -0.9);
  assert.ok(ys('The boiler exploded in the shed')[2] < -0.2);
  const grain = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers sorted the grain',
    ownText: 'grain' });
  assert.deepEqual([grain.animation, grain.loopAnimation,
    grain.exitAnimation], ['fade', 'sway', 'fade-out']);
  const chairs = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she arranged the chairs',
    ownText: 'chairs' });
  assert.deepEqual([chairs.animation, chairs.loopAnimation,
    chairs.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const c = 'She arranged the chairs in the hall';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: rebuilding rises whole, overhauling settles put right, remodelling takes its new shape, abstract and label rest', () => {
  // Probe 2026-12-25: workers rebuilt the
  // bridge, mechanics overhauled the engine,
  // workers reconstructed the jetty and she
  // remodelled the kitchen all sat at x/y 0
  // with no scale track on nature slide
  // casts. Each kind now changes in its own
  // shape and ends changed; abstract,
  // noun/label and denied/future/hoped/still
  // rebuilding cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers rebuilt the bridge over the river',
    'The bridge was rebuilt over the river',
    'Workers rebuild bridges in the district']) {
    assert.ok(xs(c)[0] < -0.4 && xs(c).at(-1)! > 0.09
      && ys(c)[0] > 0.31 && ys(c).at(-1)! < -0.33
      && rs(c)[0] > 2.85 && Math.abs(rs(c).at(-1)!) < 0.2
      && ss(c)[0] < 0.966 && ss(c).at(-1)! > 1.028, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers reconstructed the jetty on the river']) {
    assert.ok(xs(c)[0] > 0.36 && xs(c).at(-1)! < -0.06
      && ys(c)[0] > 0.28 && ys(c).at(-1)! < -0.3
      && rs(c)[0] < -2.9 && ss(c)[0] < 0.968
      && ss(c).at(-1)! > 1.028, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Mechanics overhauled the engine in the shed',
    'The engine was overhauled in the shed']) {
    assert.ok(xs(c)[0] > 0.42 && xs(c).at(-1)! < -0.09
      && ys(c)[0] < -0.13 && ys(c).at(-1)! > 0.2
      && rs(c)[0] > 2.8 && ss(c)[0] > 1.03
      && ss(c).at(-1)! < 0.986, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She remodelled the kitchen in the house',
    'Workers remodeled the kitchen in the house',
    'The kitchen was remodelled in the house']) {
    assert.ok(xs(c)[0] < -0.18 && xs(c).at(-1)! > 0.38
      && ys(c)[0] > 0.25 && ys(c).at(-1)! < -0.22
      && rs(c)[0] > 2.1 && rs(c).at(-1)! < -1.35
      && ss(c)[0] < 0.981 && ss(c).at(-1)! > 1.023, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: rebuilding
  // after the flood rises less than plain
  // rebuilding.
  assert.ok(Math.abs(ys('She rebuilt the house after the flood').at(-1)!)
    < Math.abs(ys('Workers rebuilt the bridge over the river').at(-1)!));
  // Intensity widens the move: rebuilt
  // quickly rises further than slowly.
  assert.ok(Math.abs(ys('Workers rebuilt the bridge quickly over the river').at(-1)!)
    > Math.abs(ys('Workers rebuilt the bridge slowly over the river').at(-1)!));
  for (const c of ['She did not rebuild the bridge',
    'Tomorrow she will overhaul the engine',
    'She wanted to reconstruct the jetty',
    'Nothing moved, workers rebuilt the bridge',
    'She rebuilt her life after the loss',
    'They rebuilt their confidence after the defeat',
    'He overhauled the system in the office',
    'She remodelled her image for the stage',
    'Workers reconstructed the events of that night',
    'The rebuilt bridge waited',
    'The overhauled engine waited',
    'A rebuilding bridge waited']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Repairing keeps the works cast, sorting
  // keeps the sorting cast.
  assert.ok(xs('Workers repaired the bridge over the river')[0] > 0.27);
  assert.ok(xs('Workers sorted the grain in the yard')[0] < -0.3);
  const bridge = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers rebuilt the bridge',
    ownText: 'bridge' });
  assert.deepEqual([bridge.animation, bridge.loopAnimation,
    bridge.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const engine = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while mechanics overhauled the engine',
    ownText: 'engine' });
  assert.deepEqual([engine.animation, engine.loopAnimation,
    engine.exitAnimation], ['fade', 'sway', 'fade-out']);
  const kitchen = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she remodelled the kitchen',
    ownText: 'kitchen' });
  assert.deepEqual([kitchen.animation, kitchen.loopAnimation,
    kitchen.exitAnimation], ['fade', 'float', 'fade-out']);
  const c = 'Workers rebuilt the bridge over the river';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: trimming levels down, pruning rises lightened and clipping snips into shape in place, abstract and label rest', () => {
  // Probe 2026-12-25: she trimmed the
  // hedge, workers pruned the mango trees,
  // she clipped the hedge and the hedge was
  // trimmed all sat at x/y 0 with no scale
  // track on nature slide casts. Each kind
  // now changes in its own shape and ends
  // changed; abstract, noun/label and
  // denied/future/hoped/still trimming cast
  // no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She trimmed the hedge in the garden',
    'The hedge was trimmed in the garden',
    'Workers trim hedges in the district']) {
    assert.ok(xs(c)[0] < -0.27 && xs(c).at(-1)! > 0.12
      && ys(c)[0] < -0.14 && ys(c).at(-1)! > 0.11
      && rs(c)[0] > 1.95 && Math.abs(rs(c).at(-1)!) < 0.2
      && ss(c)[0] > 1.02 && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers pruned the mango trees in the orchard',
    'The trees were pruned in the orchard']) {
    assert.ok(xs(c)[0] > 0.33 && xs(c).at(-1)! < -0.05
      && ys(c)[0] > 0.09 && ys(c).at(-1)! < -0.13
      && rs(c)[0] < -2.6 && ss(c)[0] > 1.028
      && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She clipped the hedge by the gate']) {
    assert.ok(xs(c)[0] < -0.14 && xs(c).at(-1)! > 0.19
      && ys(c)[0] < -0.2 && ys(c).at(-1)! > 0.14
      && rs(c)[0] < -2.2 && rs(c).at(-1)! > 0.8
      && ss(c)[0] > 1.017 && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: trimming
  // after the flood levels less than plain
  // trimming.
  assert.ok(Math.abs(ys('She trimmed the hedge after the flood').at(-1)!)
    < Math.abs(ys('She trimmed the hedge in the garden').at(-1)!));
  // Intensity widens the move: trimmed
  // quickly levels further than slowly.
  assert.ok(Math.abs(ys('Workers trimmed the hedge quickly in the garden').at(-1)!)
    > Math.abs(ys('Workers trimmed the hedge slowly in the garden').at(-1)!));
  for (const c of ['She did not trim the hedge',
    'Tomorrow she will prune the trees',
    'She wanted to clip the hedge',
    'Nothing moved, workers trimmed the hedge',
    'She trimmed the budget for the school',
    'Workers pruned the spending in the office',
    'They clipped her wings at the meeting',
    'She clipped her speech at the meeting',
    'The trimmed hedge waited',
    'The pruned trees waited',
    'Pruning shears waited on the bench',
    'A trim figure waited by the gate',
    'The clip waited on the table']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Shortening keeps the resize cast,
  // rebuilding keeps the rebuild cast.
  assert.ok(Math.max(...xs('Workers shortened the ladder in the yard')
    .map(Math.abs)) > 1);
  assert.ok(ys('Workers rebuilt the bridge over the river').at(-1)! < -0.3);
  const hedge = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she trimmed the hedge',
    ownText: 'hedge' });
  assert.deepEqual([hedge.animation, hedge.loopAnimation,
    hedge.exitAnimation], ['fade', 'sway', 'fade-out']);
  const trees = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers pruned the trees',
    ownText: 'trees' });
  assert.deepEqual([trees.animation, trees.loopAnimation,
    trees.exitAnimation], ['fade', 'float', 'fade-out']);
  const clipped = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she clipped the hedge',
    ownText: 'hedge' });
  assert.deepEqual([clipped.animation, clipped.loopAnimation,
    clipped.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const c = 'She trimmed the hedge in the garden';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: stirring sweeps round, whisking rises airy, churning rolls compact and kneading presses out in place, abstract and label rest', () => {
  // Probe 2026-12-25: she stirred the soup,
  // she whisked the eggs, workers churned
  // the curd and she kneaded the dough all
  // sat at x/y 0 with no scale track on
  // nature slide/rotate casts. Each kind now
  // changes in its own shape and ends
  // changed; abstract, noun/label and
  // denied/future/hoped/still mixing cast
  // no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['She stirred the soup in the pot',
    'The soup was stirred in the pot',
    'Workers stir soup in the kitchen',
    'She stirred in the salt',
    'She stirred the salt in']) {
    assert.ok(xs(c)[0] < -0.33 && xs(c)[2] > 0.18
      && xs(c).at(-1)! > 0.12 && ys(c)[0] > 0.16
      && ys(c).at(-1)! < -0.08 && rs(c)[0] < -2.4
      && ss(c)[0] < 0.99 && ss(c).at(-1)! > 1.017, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She whisked the eggs in the bowl',
    'The eggs were whisked in the bowl',
    'She whisked up the eggs in the bowl']) {
    assert.ok(xs(c)[0] > 0.26 && xs(c)[2] < -0.19
      && ys(c)[0] < -0.21 && rs(c)[0] > 2.7
      && ss(c)[0] < 0.975 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers churned the curd in the vessel',
    'The curd was churned in the vessel']) {
    assert.ok(xs(c)[0] < -0.16 && xs(c)[2] > 0.25
      && xs(c).at(-1)! > 0.16 && ys(c)[0] > 0.27
      && ys(c).at(-1)! < -0.12 && rs(c)[0] < -3
      && ss(c)[0] > 1.027 && ss(c).at(-1)! < 0.99, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She kneaded the dough on the board',
    'The dough was kneaded on the board']) {
    assert.ok(xs(c)[0] < -0.27 && xs(c)[2] > 0.29
      && xs(c).at(-1)! > 0.25 && ys(c)[0] < -0.27
      && ys(c).at(-1)! > 0.17 && rs(c)[0] > 2.4
      && ss(c)[0] < 0.98 && ss(c).at(-1)! > 1.025, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: stirring
  // after the flood sweeps less than plain
  // stirring.
  assert.ok(Math.abs(xs('She stirred the soup after the flood')[0])
    < Math.abs(xs('She stirred the soup in the pot')[0]));
  // Intensity widens the move: stirred
  // quickly sweeps further than slowly.
  assert.ok(Math.abs(xs('She stirred the soup quickly in the pot')[0])
    > Math.abs(xs('She stirred the soup slowly in the pot')[0]));
  for (const c of ['She did not stir the soup',
    'Tomorrow she will whisk the eggs',
    'She wanted to churn the curd',
    'Nothing moved, she stirred the soup',
    'She stirred up trouble in the village',
    'Anger stirred in her heart',
    'Workers churned out reports in the office',
    'She whisked the children away',
    'Her stomach churned',
    'She kneaded her shoulders',
    'The stirred soup waited',
    'A stirring spoon waited',
    'The whisk waited on the table',
    'The kneaded dough waited']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Brewing keeps the kitchen cast, sorting
  // keeps the sorting cast.
  assert.ok(ys('She brewed the tea in the pot').at(-1)! < -0.3);
  assert.ok(xs('Workers sorted the grain in the yard')[0] < -0.3);
  const soup = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she stirred the soup',
    ownText: 'soup' });
  assert.deepEqual([soup.animation, soup.loopAnimation,
    soup.exitAnimation], ['fade', 'sway', 'fade-out']);
  const eggs = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she whisked the eggs',
    ownText: 'eggs' });
  assert.deepEqual([eggs.animation, eggs.loopAnimation,
    eggs.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const curd = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers churned the curd',
    ownText: 'curd' });
  assert.deepEqual([curd.animation, curd.loopAnimation,
    curd.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const dough = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she kneaded the dough',
    ownText: 'dough' });
  assert.deepEqual([dough.animation, dough.loopAnimation,
    dough.exitAnimation], ['fade', 'float', 'fade-out']);
  const c = 'She stirred the soup in the pot';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: rumpling, whetting, snoozing, showing up and buttressing take their family cast in place, idiom and label rest', () => {
  // Probe 2026-12-25: rumple/scrunch,
  // whet/strop, snooze/catnap, show/turn/pop
  // up and underpin/buttress all sat at x/y 0
  // with no scale track on nature casts, while
  // their family verbs (crumple, sharpen,
  // doze, appear, support) already changed in
  // place. Each now takes that family cast and
  // ends changed; idiom, noun/label and
  // denied/future/hoped/still forms rest.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  // Rumple crosses its tilt like wrinkling;
  // scrunch balls up like crumpling.
  for (const c of ['She rumpled the letter in her hand',
    'The cloth rumpled in the wash']) {
    assert.ok(xs(c)[0] < -0.18 && xs(c).at(-1)! > 0.13
      && ys(c)[0] < -0.13 && ys(c).at(-1)! > 0.2
      && rs(c)[0] > 1.7 && rs(c).at(-1)! < -1.9
      && ss(c)[0] > 1.018 && ss(c).at(-1)! < 0.982, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She scrunched the paper into a ball',
    'She scrunched up the letter']) {
    assert.ok(xs(c)[0] > 0.3 && xs(c).at(-1)! < -0.07
      && ys(c)[0] < -0.24 && ys(c).at(-1)! > 0.33
      && ss(c)[0] > 1.032 && ss(c).at(-1)! < 0.967, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Whetting draws along the edge like
  // sharpening; stropping is the gentler hone.
  for (const c of ['She whetted the knife on the stone',
    'The knife was whetted']) {
    assert.ok(xs(c)[0] < -0.31 && xs(c)[3] > 0.31
      && ys(c).at(-1)! < -0.44 && ss(c).at(-1)! > 1.035, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  assert.ok(xs('He stropped the razor on the leather')[0] < -0.18
    && xs('He stropped the razor on the leather')[3] > 0.18
    && Math.abs(xs('He stropped the razor on the leather')[0])
      < Math.abs(xs('She whetted the knife on the stone')[0]));
  // Snoozing/catnapping sinks like dozing.
  for (const c of ['The baby snoozed in the cradle',
    'She catnapped on the bench',
    'Workers snoozed under the tree']) {
    assert.ok(ys(c).at(-1)! > 0.36 && xs(c).at(-1)! > 0.12
      && ss(c).at(-1)! < 0.977, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Showing/turning up lifts into view like
  // appearing; popping up rises further.
  for (const c of ['The ferry showed up at the jetty',
    'She turned up at the gate', 'She turned up late']) {
    assert.ok(ys(c)[0] > 0.26 && ys(c).at(-1)! < -0.17
      && ss(c)[0] < 0.965 && ss(c).at(-1)! > 1.033, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['A sign popped up beside the road',
    'The boat popped up from the mist',
    'Signs pop up beside the road']) {
    assert.ok(ys(c)[0] > 0.59 && ys(c).at(-1)! < -0.11
      && ss(c).at(-1)! > 1.029, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Underpinning straightens like supporting;
  // buttressing settles at its base like
  // bracing.
  assert.ok(xs('Pillars underpinned the roof')[0] > 0.15
    && ys('Pillars underpinned the roof')[0] > 0.19
    && ys('Pillars underpinned the roof').at(-1)! < -0.19
    && ss('Pillars underpinned the roof').at(-1)! > 1.024);
  for (const c of ['Workers buttressed the old wall',
    'The wall was buttressed', 'Workers buttress the wall',
    'She buttresses walls']) {
    assert.ok(xs(c)[0] < -0.27 && xs(c).at(-1)! > 0.1
      && ss(c)[0] < 0.976 && ss(c).at(-1)! > 1.029, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She did not rumple the letter',
    'Tomorrow she will whet the knife',
    'She wanted to snooze',
    'Nothing moved, the ferry showed up',
    'She whetted her appetite',
    'She whetted her curiosity',
    'A rumpled letter waited',
    'Her face scrunched in pain',
    'She scrunched her nose',
    'She scrunched down in the corner',
    'A whetted knife waited',
    'The stropped razor waited',
    'The snooze button glowed',
    'She took a snooze',
    'She turned up the volume',
    'A pop-up shop waited',
    'Problems showed up at the office',
    'She showed the boat to the children',
    'Workers underpinned the argument',
    'Workers buttressed the claim',
    'The flying buttress stood',
    'The buttresses waited']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Family verbs keep their own cast.
  assert.ok(xs('She crumpled the letter')[0] > 0.3);
  assert.ok(xs('She sharpened the knife')[0] < -0.35);
  assert.ok(ys('The baby dozed in the cradle').at(-1)! > 0.36);
  assert.ok(ys('The ferry appeared at the jetty')[0] > 0.27);
  assert.ok(xs('Pillars supported the roof')[0] > 0.16);
  const letter = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she rumpled the letter',
    ownText: 'letter' });
  assert.deepEqual([letter.animation, letter.loopAnimation,
    letter.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const knife = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she whetted the knife',
    ownText: 'knife' });
  assert.deepEqual([knife.animation, knife.loopAnimation,
    knife.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const baby = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the baby snoozed',
    ownText: 'baby' });
  assert.deepEqual([baby.animation, baby.loopAnimation,
    baby.exitAnimation], ['fade', 'sway', 'fade-out']);
  const sign = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while a sign popped up',
    ownText: 'sign' });
  assert.deepEqual([sign.animation, sign.loopAnimation,
    sign.exitAnimation], ['fade', 'sway', 'fade-out']);
  const wall = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers buttressed the wall',
    ownText: 'wall' });
  assert.deepEqual([wall.animation, wall.loopAnimation,
    wall.exitAnimation], ['fade', 'none', 'fade-out']);
  const c = 'She rumpled the letter in her hand';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: stacking rises, piling settles, aligning straightens, ordering sequences and lining up spreads in place, abstract and label rest', () => {
  // Probe 2026-12-25: workers stacked the
  // bricks rose on a nature slide (y to
  // -2.59), while she aligned the chairs,
  // she ordered the books on the shelf,
  // workers piled the sacks and she lined
  // up the bottles all sat at x/y 0 with no
  // scale track. Each kind now changes in
  // its own shape and ends set in place;
  // abstract, purchase/command, noun/label
  // and denied/future/hoped/still ordering
  // cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Workers stacked the bricks beside the wall',
    'The bricks were stacked beside the wall',
    'Workers stack bricks beside the wall',
    'Workers stacked up the bricks beside the wall',
    'Workers stacked the bricks up beside the wall']) {
    assert.ok(xs(c)[0] < -0.2 && xs(c).at(-1)! > 0.05
      && ys(c)[0] > 0.19 && ys(c).at(-1)! < -0.2
      && rs(c)[0] > 2.1 && ss(c)[0] < 0.986
      && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers piled the sacks in the store',
    'The sacks were piled in the store',
    'Workers piled up the sacks in the store',
    'Snow piled against the wall']) {
    assert.ok(xs(c)[0] > 0.31 && xs(c).at(-1)! < -0.12
      && ys(c)[0] < -0.16 && ys(c).at(-1)! > 0.19
      && rs(c)[0] < -2.4 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.027, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She aligned the chairs in the hall',
    'The chairs were aligned in the hall',
    'The chairs aligned with the wall']) {
    assert.ok(xs(c)[0] < -0.37 && xs(c).at(-1)! > 0.26
      && ys(c)[0] > 0.17 && ys(c).at(-1)! < -0.05
      && rs(c)[0] < -2.7 && rs(c).at(-1)! === 0
      && ss(c)[0] < 0.991 && ss(c).at(-1)! > 1.015, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She ordered the books on the shelf',
    'The books were ordered on the shelf',
    'She ordered the books by size',
    'She ordered the chairs in a row',
    'She ordered the papers alphabetically']) {
    assert.ok(xs(c)[0] > 0.34 && xs(c).at(-1)! < -0.2
      && ys(c)[0] < -0.12 && ys(c).at(-1)! > 0.11
      && rs(c)[0] > 2.5 && ss(c)[0] > 1.016
      && ss(c).at(-1)! < 0.993, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She lined up the bottles on the table',
    'She lined the bottles up on the table',
    'The bottles lined up on the table',
    'She lined the chairs along the wall',
    'Children lined up at the gate']) {
    assert.ok(xs(c)[0] < -0.16 && xs(c).at(-1)! > 0.42
      && ys(c)[0] > 0.14 && ys(c).at(-1)! < -0.06
      && rs(c)[0] > 2 && rs(c).at(-1)! === 0
      && ss(c)[0] < 0.988 && ss(c).at(-1)! > 1.02, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: stacking
  // after the flood rises less than plain
  // stacking.
  assert.ok(Math.abs(ys('She stacked the bricks after the flood').at(-1)!)
    < Math.abs(ys('Workers stacked the bricks beside the wall').at(-1)!));
  // Intensity widens the move: stacked
  // quickly rises further than slowly.
  assert.ok(Math.abs(ys('Workers stacked the bricks quickly beside the wall').at(-1)!)
    > Math.abs(ys('Workers stacked the bricks slowly beside the wall').at(-1)!));
  for (const c of ['She did not stack the bricks',
    'Tomorrow she will align the chairs',
    'She wanted to pile the sacks',
    'Nothing moved, she lined up the bottles',
    'The odds were stacked against her',
    'Work piled up in the office',
    'She piled on the pressure',
    'Their interests aligned',
    'She aligned her values with the party',
    'Support lined up behind the leader',
    'She ordered food on the table',
    'She ordered the books from the supplier',
    'She ordered the workers to leave',
    'The court ordered payment on Friday',
    'The stack waited beside the wall',
    'Stacked bricks waited beside the wall',
    'The aligned chairs waited',
    'A line of bottles waited',
    'The lined paper waited',
    'She lined her pockets with coins']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Sorting, arranging, gathering, tidying
  // and mixing keep their own casts.
  assert.ok(xs('She sorted the grain in the yard')[0] < -0.3);
  assert.ok(xs('She arranged the chairs in the hall')[0] < -0.4);
  assert.ok(xs('Workers gathered the bricks beside the wall')[0] < -0.9);
  assert.ok(xs('She tidied the books on the shelf')[0] > 0.3);
  assert.ok(xs('She stirred the soup in the pot')[0] < -0.3);
  const bricks = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers stacked the bricks',
    ownText: 'bricks' });
  assert.deepEqual([bricks.animation, bricks.loopAnimation,
    bricks.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const sacks = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers piled the sacks',
    ownText: 'sacks' });
  assert.deepEqual([sacks.animation, sacks.loopAnimation,
    sacks.exitAnimation], ['fade', 'sway', 'fade-out']);
  const chairs = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she aligned the chairs',
    ownText: 'chairs' });
  assert.deepEqual([chairs.animation, chairs.loopAnimation,
    chairs.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const books = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she ordered the books on the shelf',
    ownText: 'books' });
  assert.deepEqual([books.animation, books.loopAnimation,
    books.exitAnimation], ['fade', 'float', 'fade-out']);
  const bottles = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she lined up the bottles',
    ownText: 'bottles' });
  assert.deepEqual([bottles.animation, bottles.loopAnimation,
    bottles.exitAnimation], ['fade', 'bob', 'fade-out']);
  const c = 'Workers stacked the bricks beside the wall';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: doubling steps up, tripling rises further, multiplying spreads, halving sinks and dwindling settles in place, idiom and label rest', () => {
  // Probe 2026-12-25: prices doubled, the
  // population tripled, the harvest halved,
  // workers multiplied the seedlings, sales
  // quadrupled and the crowd dwindled all
  // sat at x/y 0 with no scale track, while
  // income grew and the river shrank already
  // changed in place. Each magnitude now
  // changes in place and ends changed;
  // doubled back/over, emotion and
  // noun/label forms rest.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  for (const c of ['Prices doubled in five years',
    'She doubled the recipe', 'Prices double every year']) {
    assert.ok(xs(c)[0] < -0.29 && xs(c).at(-1)! > 0.2
      && ys(c)[0] > 0.24 && ys(c).at(-1)! < -0.26
      && ss(c)[0] < 0.974 && ss(c).at(-1)! > 1.032, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The population tripled in the town',
    'Sales quadrupled in a year']) {
    assert.ok(xs(c)[0] > 0.32 && xs(c).at(-1)! < -0.24
      && ys(c)[0] > 0.32 && ys(c).at(-1)! < -0.4
      && ss(c).at(-1)! > 1.036, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Tripling rises further than doubling.
  assert.ok(Math.abs(ys('The population tripled in the town').at(-1)!)
    > Math.abs(ys('Prices doubled in five years').at(-1)!));
  for (const c of ['Workers multiplied the seedlings in the nursery',
    'The rabbits multiplied in the field',
    'Numbers multiplied on the chart']) {
    assert.ok(xs(c)[0] < -0.35 && xs(c).at(-1)! > 0.39
      && ss(c)[0] < 0.973 && ss(c).at(-1)! > 1.03, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The harvest halved after the drought',
    'She halved the cake', 'Workers halved the log']) {
    assert.ok(xs(c)[0] > 0.26 && xs(c).at(-1)! < -0.17
      && ys(c)[0] < -0.2 && ys(c).at(-1)! > 0.26
      && ss(c)[0] > 1.026 && ss(c).at(-1)! < 0.973, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['The crowd dwindled by evening',
    'Her savings dwindled']) {
    assert.ok(xs(c)[0] < -0.19 && xs(c).at(-1)! > 0.14
      && ys(c).at(-1)! > 0.23 && ss(c).at(-1)! < 0.976, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Prices did not double',
    'Tomorrow prices will double',
    'She wanted to double the recipe',
    'Nothing moved, prices doubled',
    'He doubled back to the house',
    'The road doubled back',
    'She doubled over in pain',
    'Her joy doubled',
    'His grief multiplied',
    'Her hope dwindled',
    'The doubled prices waited',
    'A tripled harvest waited',
    'A double bed waited',
    'The double doors waited']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Growing and shrinking keep their own cast.
  assert.ok(ys('Income grew in five years').at(-1)! < -2);
  assert.ok(ss('The river shrank in summer').at(-1)! < 0.97);
  const prices = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while prices doubled',
    ownText: 'prices' });
  assert.deepEqual([prices.animation, prices.loopAnimation,
    prices.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const harvest = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while the harvest halved',
    ownText: 'harvest' });
  assert.deepEqual([harvest.animation, harvest.loopAnimation,
    harvest.exitAnimation], ['fade', 'sway', 'fade-out']);
  const rabbits = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while rabbits multiplied',
    ownText: 'rabbits' });
  assert.deepEqual([rabbits.animation, rabbits.loopAnimation,
    rabbits.exitAnimation], ['fade', 'bob', 'fade-out']);
  const c = 'Prices doubled in five years';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: planting settles into soil, sowing spreads, transplanting resettles, harvesting gathers, threshing beats loose and winnowing tosses light in place, abstract and label rest', () => {
  // Probe 2026-12-25: farmers planted the
  // rice, farmers sowed the seeds, she
  // transplanted the seedlings, farmers
  // harvested the paddy, workers threshed
  // the grain and women winnowed the chaff
  // all sat at x/y 0 with no scale track on
  // a nature slide, while growing, ripening
  // and doubling already changed in place.
  // Each farm kind now changes in its own
  // shape and ends worked; abstract,
  // noun/label and denied/future/hoped/
  // still farm telling cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Farmers planted the rice',
    'The rice was planted in the field',
    'Farmers plant rice']) {
    assert.ok(xs(c)[0] < -0.24 && xs(c).at(-1)! > 0.07
      && ys(c)[0] < -0.26 && ys(c).at(-1)! > 0.18
      && rs(c)[0] < -2.1 && ss(c)[0] < 0.982
      && ss(c).at(-1)! > 1.016, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Farmers sowed the seeds',
    'The seeds were sown in the field',
    'Farmers sow seeds']) {
    assert.ok(xs(c)[0] < -0.37 && xs(c).at(-1)! > 0.39
      && ys(c)[0] < -0.12 && ys(c).at(-1)! > 0.12
      && rs(c)[0] > 2.4 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.022, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She transplanted the seedlings',
    'The seedlings were transplanted']) {
    // Lifts clear of the old bed mid-move,
    // then resettles low in the new one.
    assert.ok(xs(c)[0] < -0.32 && xs(c).at(-1)! > 0.28
      && ys(c)[0] > 0.18 && Math.min(...ys(c)) < -0.26
      && ys(c).at(-1)! > 0.14
      && ss(c)[0] < 0.987 && ss(c).at(-1)! > 1.016, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Farmers harvested the paddy',
    'The paddy was harvested']) {
    assert.ok(xs(c)[0] > 0.38 && xs(c).at(-1)! < -0.15
      && ys(c)[0] < -0.1 && ys(c).at(-1)! > 0.18
      && rs(c)[0] < -2.6 && ss(c)[0] > 1.017
      && ss(c).at(-1)! < 0.994, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Workers threshed the grain',
    'The grain was threshed']) {
    assert.ok(xs(c)[0] > 0.27 && xs(c).at(-1)! < -0.15
      && ys(c)[0] < -0.2 && ys(c).at(-1)! > 0.21
      && rs(c)[0] > 2.8 && rs(c).at(-1)! < -1.4
      && ss(c)[0] > 1.021 && ss(c).at(-1)! < 0.991, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['Women winnowed the chaff',
    'The chaff was winnowed']) {
    assert.ok(xs(c)[0] < -0.31 && xs(c).at(-1)! > 0.31
      && ys(c)[0] > 0.25 && ys(c).at(-1)! < -0.29
      && rs(c)[0] < -2.3 && ss(c)[0] > 1.016
      && ss(c).at(-1)! < 0.992, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: planting
  // after the flood settles less than plain
  // planting.
  assert.ok(Math.abs(ys('Farmers planted the rice after the flood').at(-1)!)
    < Math.abs(ys('Farmers planted the rice').at(-1)!));
  // Intensity widens the move: planted
  // quickly settles further than slowly.
  assert.ok(Math.abs(ys('Farmers planted the rice quickly').at(-1)!)
    > Math.abs(ys('Farmers planted the rice slowly').at(-1)!));
  for (const c of ['Farmers did not plant the rice',
    'Tomorrow farmers will sow the seeds',
    'She wanted to harvest the paddy',
    'Nothing moved, farmers planted the rice',
    'She planted an idea',
    'He sowed discord',
    'She sowed the seeds of doubt',
    'They harvested praise',
    'She winnowed the candidates',
    'She planted herself in the chair',
    'The plant waited',
    'The harvest was good',
    'Planted rice waited',
    'The harvested paddy waited',
    'Planting rice',
    'Harvesting paddy']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Growing, doubling and sorting keep
  // their own casts.
  assert.ok(ys('Income grew in five years').at(-1)! < -2);
  assert.ok(xs('Prices doubled in five years')[0] < -0.29);
  assert.ok(xs('She sorted the grain in the yard')[0] < -0.3);
  const rice = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while farmers planted the rice',
    ownText: 'rice' });
  assert.deepEqual([rice.animation, rice.loopAnimation,
    rice.exitAnimation], ['fade', 'sway', 'fade-out']);
  const seeds = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while farmers sowed the seeds',
    ownText: 'seeds' });
  assert.deepEqual([seeds.animation, seeds.loopAnimation,
    seeds.exitAnimation], ['fade', 'bob', 'fade-out']);
  const seedlings = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she transplanted the seedlings',
    ownText: 'seedlings' });
  assert.deepEqual([seedlings.animation, seedlings.loopAnimation,
    seedlings.exitAnimation], ['fade', 'float', 'fade-out']);
  const paddy = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while farmers harvested the paddy',
    ownText: 'paddy' });
  assert.deepEqual([paddy.animation, paddy.loopAnimation,
    paddy.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const grain = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while workers threshed the grain',
    ownText: 'grain' });
  assert.deepEqual([grain.animation, grain.loopAnimation,
    grain.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const chaff = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while women winnowed the chaff',
    ownText: 'chaff' });
  assert.deepEqual([chaff.animation, chaff.loopAnimation,
    chaff.exitAnimation], ['fade', 'sway', 'fade-out']);
  const c = 'Farmers planted the rice';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});

test('owner verdict: weaving crosses, knitting loops, sewing steps, stitching tightens, embroidering works fine, carving cuts down, sculpting forms up and moulding presses out in place, abstract and label rest', () => {
  // Probe 2026-12-25: women wove the sari,
  // she knitted the sweater, sewed the
  // shirt, stitched the quilt, embroidered
  // the cloth, he carved the boat,
  // sculpted the figure and she moulded
  // the pot all sat at x/y 0 with no scale
  // track, while painting, planting and
  // sorting already changed in place. Each
  // craft kind now changes in its own
  // shape and ends worked; abstract,
  // noun/label and denied/future/hoped/
  // still craft telling cast no move.
  const plan = (caption: string) => planSceneMotion({
    caption, meaning: extractMeaning(caption), subjectKind: null,
    duration: 4, index: 1, seed: 7, accent: '#fff', hero: '',
    cueSec: 1, hasRelation: false, total: 6 });
  const xs = (c: string) => plan(c).subject.motionTracks.x!.map(k => k.value);
  const ys = (c: string) => plan(c).subject.motionTracks.y!.map(k => k.value);
  const ss = (c: string) => plan(c).subject.motionTracks.scale!.map(k => k.value);
  const rs = (c: string) => plan(c).subject.motionTracks.rotation!.map(k => k.value);
  for (const c of ['Women wove the sari on the loom',
    'The sari was woven', 'Women weave saris']) {
    assert.ok(xs(c)[0] < -0.33 && xs(c).at(-1)! > 0.31
      && ys(c)[0] > 0.14 && ys(c).at(-1)! < -0.1
      && rs(c)[0] > 2.6 && ss(c)[0] < 0.98
      && ss(c).at(-1)! > 1.023, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She knitted the sweater',
    'The sweater was knitted']) {
    assert.ok(xs(c)[0] > 0.23 && xs(c).at(-1)! < -0.19
      && ys(c)[0] < -0.15 && ys(c).at(-1)! > 0.12
      && rs(c)[0] < -2 && ss(c).at(-1)! > 1.018, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She sewed the shirt',
    'The shirt was sewn']) {
    // Steps along the seam: y alternates
    // while x advances.
    assert.ok(xs(c)[0] < -0.28 && xs(c).at(-1)! > 0.26
      && ys(c)[2] > 0.06 && ys(c)[3] < -0.06
      && ss(c).at(-1)! > 1.016, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She stitched the quilt',
    'The quilt was stitched']) {
    assert.ok(xs(c)[0] > 0.28 && xs(c).at(-1)! < -0.2
      && ys(c)[2] < -0.06 && ys(c)[3] > 0.05
      && ss(c).at(-1)! > 1.018, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She embroidered the cloth',
    'She embroidered the cloth with gold thread']) {
    assert.ok(xs(c)[0] < -0.2 && xs(c).at(-1)! > 0.13
      && ys(c)[0] > 0.16 && ys(c).at(-1)! < -0.07
      && rs(c)[0] < -2.2 && ss(c).at(-1)! > 1.013, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He carved the wooden boat',
    'The boat was carved']) {
    // Material comes off: ends smaller.
    assert.ok(xs(c)[0] > 0.31 && xs(c).at(-1)! < -0.15
      && ys(c)[0] < -0.23 && ys(c).at(-1)! > 0.18
      && rs(c)[0] < -2.7 && ss(c)[0] > 1.023
      && ss(c).at(-1)! < 0.992, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['He sculpted the clay figure',
    'The figure was sculpted']) {
    assert.ok(xs(c)[0] < -0.25 && xs(c).at(-1)! > 0.17
      && ys(c)[0] > 0.25 && ys(c).at(-1)! < -0.21
      && ss(c)[0] < 0.977 && ss(c).at(-1)! > 1.026, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  for (const c of ['She moulded the clay pot',
    'She molded the clay pot',
    'The pot was moulded']) {
    assert.ok(xs(c)[0] < -0.33 && xs(c).at(-1)! > 0.31
      && ys(c)[0] < -0.18 && ys(c).at(-1)! > 0.15
      && ss(c)[0] < 0.977 && ss(c).at(-1)! > 1.026, c);
    assert.equal(plan(c).subject.animation, 'fade', c);
    assert.equal(plan(c).subject.exitAnimation, 'fade-out', c);
  }
  // Grief/fear halve the move: weaving
  // after the flood crosses less than
  // plain weaving.
  assert.ok(Math.abs(xs('Women wove the sari after the flood').at(-1)!)
    < Math.abs(xs('Women wove the sari on the loom').at(-1)!));
  // Intensity widens the move: woven
  // quickly crosses further than slowly.
  assert.ok(Math.abs(xs('Women wove the sari quickly').at(-1)!)
    > Math.abs(xs('Women wove the sari slowly').at(-1)!));
  for (const c of ['Women did not weave the sari',
    'Tomorrow women will weave the sari',
    'She wanted to knit the sweater',
    'Nothing moved, women wove the sari',
    'She wove a story for children',
    'He carved out a career',
    'She knitted her brows',
    'She sewed up the victory',
    'He stitched up a deal',
    'She moulded her character',
    'The woven sari waited',
    'The knitted sweater waited',
    'Weaving saris',
    'Carving wood']) {
    assert.equal(Math.max(...xs(c).map(Math.abs)), 0, c);
    assert.equal(Math.max(...ys(c).map(Math.abs)), 0, c);
  }
  // Painting, planting and sorting keep
  // their own casts.
  assert.ok(xs('She painted the wall')[0] < -0.4);
  assert.ok(ys('Farmers planted the rice').at(-1)! > 0.17);
  assert.ok(xs('She sorted the grain in the yard')[0] < -0.3);
  const sari = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while women wove the sari',
    ownText: 'sari' });
  assert.deepEqual([sari.animation, sari.loopAnimation,
    sari.exitAnimation], ['fade', 'sway', 'fade-out']);
  const sweater = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she knitted the sweater',
    ownText: 'sweater' });
  assert.deepEqual([sweater.animation, sweater.loopAnimation,
    sweater.exitAnimation], ['fade', 'bob', 'fade-out']);
  const shirt = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she sewed the shirt',
    ownText: 'shirt' });
  assert.deepEqual([shirt.animation, shirt.loopAnimation,
    shirt.exitAnimation], ['fade', 'float', 'fade-out']);
  const quilt = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she stitched the quilt',
    ownText: 'quilt' });
  assert.deepEqual([quilt.animation, quilt.loopAnimation,
    quilt.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const cloth = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she embroidered the cloth',
    ownText: 'cloth' });
  assert.deepEqual([cloth.animation, cloth.loopAnimation,
    cloth.exitAnimation], ['fade', 'shimmer', 'fade-out']);
  const boat = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while he carved the boat',
    ownText: 'boat' });
  assert.deepEqual([boat.animation, boat.loopAnimation,
    boat.exitAnimation], ['fade', 'sway', 'fade-out']);
  const figure = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while he sculpted the figure',
    ownText: 'figure' });
  assert.deepEqual([figure.animation, figure.loopAnimation,
    figure.exitAnimation], ['fade', 'float', 'fade-out']);
  const pot = companionMotionFor({ kind: null,
    caption: 'The ferry crossed while she moulded the pot',
    ownText: 'pot' });
  assert.deepEqual([pot.animation, pot.loopAnimation,
    pot.exitAnimation], ['fade', 'pulse', 'fade-out']);
  const c = 'Women wove the sari on the loom';
  assert.deepEqual(plan(c).subject.motionTracks,
    plan(c).subject.motionTracks);
});
