import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStoryMotion, anticipationKeys, applyStoryMotion, cameraMotionFor,
  loopAnimationFor, motionTracksForLayer,
} from './storyMotion';
import type { CanvasElement } from '../types/studio';

const SEA_DESCENT = [
  'The net slips beneath the waves.',
  'It sinks past coral and silver fish.',
  'Deeper still, the water turns cold and dark.',
  'At the bottom of the sea, the trawl drags on.',
];

test('sea descent: monotonic sink, light fade, camera down, particles up', () => {
  const story = analyzeStoryMotion(SEA_DESCENT);
  assert.equal(story.arc, 'descent');
  assert.equal(story.scenes.length, 4);
  for (let i = 0; i < story.scenes.length; i++) {
    const d = story.scenes[i];
    assert.equal(d.subject.motion, 'sink', `scene ${i} sinks`);
    assert.ok(d.subject.dy > 0, `scene ${i} travels down`);
    assert.ok(d.camera.move === 'hold' || ['tilt-down', 'track-down'].includes(d.camera.move), `scene ${i} camera down or locked`);
    assert.equal(d.particles.direction, 'up', `scene ${i} particles drift up past subject`);
    assert.equal(d.particles.kindHint, 'bubbles');
    assert.ok(d.light.to < d.light.from, `scene ${i} light fades within scene`);
    assert.ok(d.tempo < 1, `scene ${i} tempo is slow/heavy`);
    assert.notEqual(d.loop, 'sway');
    if (i > 0) {
      assert.ok(d.depthEnd > story.scenes[i - 1].depthEnd, 'depth monotonic');
      assert.ok(d.light.to < story.scenes[i - 1].light.to, 'light monotonic decreasing');
      assert.equal(d.light.from, story.scenes[i - 1].light.to, 'light continuous across scenes');
    }
    // Layer tracks realise the direction: foreground sinks, dims, never
    // reveals a frame edge.
    const tracks = motionTracksForLayer(d, 1, 'foreground', { x: 0, y: 0, opacity: 1 });
    const subjectTracks = motionTracksForLayer(d, 1, 'subject', { x: 0, y: 0, opacity: 1 });
    assert.ok(subjectTracks.y && subjectTracks.y.at(-1)!.value > subjectTracks.y[0].value, 'subject sinks');
    if (!d.camera.wholeFrame) assert.equal(tracks.y, undefined, 'locked camera: plane stays still, no drift repaint');
    assert.ok(tracks.opacity && tracks.opacity.at(-1)!.value < tracks.opacity[0].value, 'foreground dims');
    // Still plane at exact composition scale: no constant 1.03+ zoom
    // holding the setting cropped/shifted (owner: background/setting
    // never moves; a plane that does not travel needs no edge cover).
    assert.equal(tracks.scale, undefined, 'still foreground plane has no zoom track');
  }
  // Background never moves (owner 2026-12-24): even a descent
  // earns no whole-frame camera; the subject sinks, planes still.
  assert.equal(story.scenes.filter((d) => d.camera.wholeFrame).length, 0, 'no scene moves whole-frame');
  assert.ok(story.scenes.every((d) => cameraMotionFor(d) === undefined), 'no automatic cameraMotion anywhere');
});

test('warning shake only on the warning; question holds still', () => {
  const story = analyzeStoryMotion([
    'The village wakes to a quiet morning.',
    'If we keep cutting the mangroves, the flood will take our homes.',
    'Why did nobody listen to the old fisherman?',
    'The children laugh and dance at the festival.',
  ]);
  const shaking = story.scenes.filter((d) => d.subject.shake > 0);
  assert.equal(shaking.length, 1, 'exactly one scene shakes');
  assert.equal(shaking[0].intention, 'warning');
  assert.ok(shaking[0].subject.shake <= 0.5, 'shake is restrained');
  assert.equal(shaking[0].loop, 'none', 'no forced heartbeat loop on a warning');
  assert.equal(shaking[0].camera.move, 'hold', 'shake carries alone, no push-in stacked');
  const shakeTracks = motionTracksForLayer(shaking[0], 1, 'subject', { x: 20, y: 30 });
  assert.ok(shakeTracks.x!.some((k) => k.value > 20) && shakeTracks.x!.some((k) => k.value < 20),
    'subject x oscillates around its base');
  assert.equal(Math.max(...story.tensionCurve), story.tensionCurve[1], 'tension peaks at the warning');

  const q = story.scenes[2];
  assert.equal(q.intention, 'question');
  assert.equal(q.camera.move, 'hold');
  assert.equal(q.camera.amount, 0);
  assert.equal(q.camera.tiltDeg, 0, 'no forced tilt on a held question');
  assert.equal(q.subject.motion, 'still');
  assert.equal(q.subject.dx, 0);
  assert.equal(q.subject.dy, 0);
  assert.equal(q.loop, 'none');
  assert.ok(q.parallax.foreground < 0.1, 'parallax near-locked in stillness');
  assert.equal(cameraMotionFor(q), undefined, 'question: locked camera, no whole-frame zoom');
});

test('no pulse loop, pop or bounce by default anywhere', () => {
  const story = analyzeStoryMotion([
    ...SEA_DESCENT,
    'The city grows richer, but the village grows poorer.',
    'The reef dies because the trawlers crush the coral.',
    'Then the divers discovered a forest under the sea.',
    'She sits alone with the memory of what is gone.',
    'In the end, the reef rises toward the light and hope returns.',
  ]);
  for (const d of story.scenes) {
    assert.ok(['none', 'drift', 'sway', 'heartbeat'].includes(d.loop));
    assert.ok(!['pop', 'bounce-in'].includes(d.entrance), `${d.caption} entrance is not generic`);
    for (const role of ['background', 'foreground', 'subject', 'text'] as const) {
      assert.notEqual(loopAnimationFor(d, role), 'pulse');
    }
  }
  // Applying direction strips a pre-existing generic pulse.
  const el = (patch: Partial<CanvasElement>): CanvasElement => ({
    id: 'a', type: 'image', label: 'layer', x: 0, y: 0, width: 100, height: 100,
    color: '#000', fontSize: 30, opacity: 1, animation: 'pop', delay: 0,
    loopAnimation: 'pulse', zIndex: 0, fullBleed: true, diagram: true, ...patch,
  });
  const input = [el({ id: 'bg', zIndex: 0 }), el({ id: 'fg', zIndex: 10 }),
    el({ id: 'word', type: 'heading', label: 'word', x: 10, y: 80, fullBleed: false, diagram: false, zIndex: 100 })];
  const out = applyStoryMotion(input, story.scenes[1]);
  assert.ok(out.every((e) => e.loopAnimation !== 'pulse'));
  assert.equal(input[0].loopAnimation, 'pulse', 'input not mutated');
  const word = out[2];
  assert.equal(word.motionTracks?.opacity, undefined, 'text never dims');
  assert.equal(word.animation, story.scenes[1].entrance, 'directed entrance on text');
});

test('meaning rules: contrast object carries, cause follows arrow, reveal holds (background never moves)', () => {
  const [contrast] = analyzeStoryMotion(['The city grows richer, but the village grows poorer.']).scenes;
  assert.equal(contrast.intention, 'contrast');
  assert.equal(contrast.camera.move, 'hold', 'background never moves: no contrast pan');
  assert.equal(contrast.camera.wholeFrame, false);
  assert.ok(Math.abs(contrast.subject.dx) > 0 && Math.abs(contrast.subject.dx) <= 0.7,
    'separate object layer breathes instead of the frame panning');

  const [cause] = analyzeStoryMotion(['The reef dies because the trawlers crush the coral.']).scenes;
  assert.equal(cause.intention, 'cause');
  assert.equal(cause.subject.motion, 'follow-arrow');
  assert.ok(cause.subject.dx > 0, 'cause -> effect travels right');
  assert.equal(cause.particles.direction, 'right');

  const [reveal] = analyzeStoryMotion(['Then the divers discovered a forest under the sea.']).scenes;
  assert.equal(reveal.intention, 'reveal');
  assert.equal(reveal.camera.move, 'hold', 'background never moves: no reveal push-in');
  assert.equal(cameraMotionFor(reveal), undefined, 'no automatic cameraMotion');
  const tracks = motionTracksForLayer(reveal, 1, 'subject', { x: 0, y: 0 });
  assert.ok(tracks.x && Math.abs(tracks.x.at(-1)!.value - tracks.x[0].value) > 0,
    'separate object layer drifts; reveal carried by object, not frame zoom');
  assert.equal(tracks.scale, undefined, 'no zoom-shrink on the object either');
});

test('grief near-still, joy lively, conclusion rises and settles', () => {
  const [grief] = analyzeStoryMotion(['She sits alone with the memory of what is gone.']).scenes;
  assert.equal(grief.loop, 'drift');
  assert.ok(grief.tempo <= 0.6);
  assert.ok(Math.abs(grief.subject.dy) <= 0.6, 'near-still');
  assert.ok(grief.parallax.foreground < 0.1);

  const [joy] = analyzeStoryMotion(['The children laugh and dance at the festival.']).scenes;
  assert.equal(joy.loop, 'sway');
  assert.ok(joy.tempo > 1);
  assert.equal(loopAnimationFor(joy, 'subject'), 'sway');
  assert.equal(loopAnimationFor(joy, 'background'), 'none', 'only the subject sways');

  const story = analyzeStoryMotion([...SEA_DESCENT,
    'In the end, the reef rises toward the light and hope returns.']);
  const end = story.scenes.at(-1)!;
  assert.equal(end.intention, 'conclusion');
  assert.ok(end.subject.dy < 0, 'subject rises/settles up');
  assert.ok(end.light.to > end.light.from, 'light returns');
  assert.equal(end.camera.move, 'hold', 'background never moves: conclusion carried by subject rising');
});

test('anticipation keys: counter-move, overshoot, settle, smooth only', () => {
  const keys = anticipationKeys({ from: 10, to: 20, startAt: 0.1, settleAt: 0.85 });
  const values = keys.map((k) => k.value);
  assert.ok(Math.min(...values) < 10, 'anticipation moves against travel');
  assert.ok(Math.max(...values) > 20, 'overshoot past target');
  assert.equal(keys.find((k) => k.at === 0.85)?.value, 20, 'settles exactly on target');
  assert.equal(keys.at(-1)?.value, 20);
  assert.ok(keys.every((k) => ['bezier', 'smooth', 'hold'].includes(k.easing)), 'no bounce/spring easing');
  assert.deepEqual(anticipationKeys({ from: 5, to: 5 }).map((k) => k.value), [5, 5], 'zero travel holds');
});

test('whole-script arc, determinism, empty input', () => {
  assert.deepEqual(analyzeStoryMotion([]), { arc: 'flat', tensionCurve: [], depthCurve: [], scenes: [] });
  const a = analyzeStoryMotion(SEA_DESCENT);
  assert.deepEqual(a, analyzeStoryMotion(SEA_DESCENT), 'deterministic');
  assert.equal(a.tensionCurve.length, 4);
  assert.equal(a.depthCurve.length, 4);
  assert.ok(a.depthCurve.every((v, i) => i === 0 || v > a.depthCurve[i - 1]));
  const ascent = analyzeStoryMotion([
    'At the bottom of the deep sea, the diver waits.',
    'She rises past the coral toward the surface.',
    'Hope returns with the dawn light above the water.',
  ]);
  assert.ok(['ascent', 'descent-ascent'].includes(ascent.arc));
  assert.ok(ascent.scenes.at(-1)!.light.to >= ascent.scenes[0].light.to, 'light recovers on ascent');
});

test('owner verdict: background never moves, no scene earns a whole-frame camera', () => {
  const script = [
    'The net slips beneath the waves.',
    'It sinks deeper into the dark sea.',
    'The village wakes to a quiet morning.',
    'Then the divers discovered a forest under the sea.',
    'The city grows richer, but the village grows poorer.',
    'Why did nobody listen to the old fisherman?',
    'The children laugh and dance at the festival.',
    'She sits alone with the memory of what is gone.',
    'In the end, hope returns and the reef rises.',
  ];
  const story = analyzeStoryMotion(script);
  const moving = story.scenes.filter((d) => d.camera.wholeFrame);
  assert.equal(moving.length, 0, 'background never moves: zero whole-frame scenes');
  for (const d of story.scenes) {
    assert.ok(d.camera.cameraReason.length > 0, `scene ${d.index} camera reason`);
    if (!d.camera.wholeFrame) {
      assert.equal(d.camera.move, 'hold');
      assert.equal(cameraMotionFor(d), undefined, 'locked = no cameraMotion');
    } else {
      assert.fail(`scene ${d.index} must never move whole-frame`);
    }
  }
  for (let i = 1; i < story.scenes.length; i++) {
    const a = story.scenes[i - 1].camera, b = story.scenes[i].camera;
    assert.ok(!(a.wholeFrame && b.wholeFrame && a.move === b.move), 'never same move consecutively');
  }
  // Plain statements never earn a move.
  const plain = analyzeStoryMotion([
    'The market opens at dawn.', 'Prices were listed on the board.',
    'A man buys rice and oil.', 'The shopkeeper writes the total.',
    'People walk home in the evening.', 'The street lamps come on.',
  ]);
  assert.equal(plain.scenes.filter((d) => d.camera.wholeFrame).length, 0, 'no earned meaning, no camera move');
});

test('named curves are bounded-velocity: no cue-frame lurch', async () => {
  const { MOTION_CURVES } = await import('./storyMotion');
  const { easingProgress } = await import('./motionComposer');
  for (const [name, c] of Object.entries(MOTION_CURVES)) {
    const at = (t: number) => easingProgress(c.easing, t, c.curve);
    assert.equal(at(0), 0, `${name} starts at 0`);
    assert.equal(at(1), 1, `${name} lands exactly on 1`);
    // Peak velocity on the 60fps grid over a 10s segment.
    let peak = 0;
    let prev = 0;
    for (let i = 1; i <= 600; i++) {
      const v = at(i / 600);
      peak = Math.max(peak, (v - prev) * 600);
      prev = v;
      assert.ok(v >= -0.02 && v <= 1.02, `${name} stays in range at ${i / 600}`);
    }
    assert.ok(peak < 2.25, `${name} peak velocity ${peak.toFixed(2)}x < 2.25x`);
    assert.ok(at(0.25) < 0.5, `${name} first-quarter travel ${(at(0.25) * 100).toFixed(0)}% < 50%`);
  }
  // Characters survive: settle arrives early-but-gentle, hold truly holds.
  const settle = MOTION_CURVES.settle;
  const hold = MOTION_CURVES['hold-then-move'];
  assert.ok(easingProgress(settle.easing, 0.25, settle.curve) > 0.3, 'settle still commits early');
  assert.ok(easingProgress(hold.easing, 0.25, hold.curve) < 0.2, 'hold-then-move still holds first');
  // Departure from rest: these segments follow a hold (camera
  // glide, anticipation counter-move), so no curve may start at
  // its peak velocity — settle used to depart at 1.57x mean and
  // anticipate-settle at 1.95x, teleporting speed in one frame
  // and reversing the anticipation turnaround instantly.
  for (const [name, c] of Object.entries(MOTION_CURVES)) {
    const at = (t: number) => easingProgress(c.easing, t, c.curve);
    const firstFrame = at((1 / 60) / 0.55);
    assert.ok(firstFrame < 0.035, `${name} first 60fps frame ${(firstFrame * 100).toFixed(1)}% of travel < 3.5%`);
    // Landing velocity small, so segment joins do not kink.
    const landing = (at(1) - at(1 - 1 / 600)) * 600;
    assert.ok(Math.abs(landing) < 0.35, `${name} landing velocity ${landing.toFixed(2)}x is gentle`);
  }
  const anti = MOTION_CURVES['anticipate-settle'];
  assert.ok(
    easingProgress(anti.easing, 0.25, anti.curve) > easingProgress(settle.easing, 0.25, settle.curve),
    'anticipate-settle still commits earlier than settle',
  );
});

test('owner restraint: zoom is a whisper, travel halved, no blur entrance', () => {
  const lines = [
    'Suddenly we discovered the hidden valley for the first time.',
    'Remember the quiet darkness of those years passed.',
    'It was better than before, compared with the old way.',
    'The river carries us toward the distant sea on this journey.',
    'Joy and celebration filled the festival with energy.',
  ];
  for (const d of analyzeStoryMotion(lines).scenes) {
    assert.notEqual(d.entrance, 'blur-in');
    if (d.camera.move === 'push-in' || d.camera.move === 'pull-back')
      assert.ok(d.camera.amount <= 0.045, `zoom ${d.camera.amount} <= 0.045`);
    else assert.ok(d.camera.amount <= 5, `travel ${d.camera.amount} <= 5`);
  }
});

test('owner verdict: background never moves, descent has no camera slide/zoom', () => {
  const scenes = analyzeStoryMotion(SEA_DESCENT).scenes;
  assert.equal(scenes.filter((d) => d.camera.wholeFrame).length, 0);
  for (const d of scenes) {
    assert.equal(d.camera.move, 'hold');
    assert.equal(cameraMotionFor(d), undefined, 'no automatic cameraMotion');
    const bg = motionTracksForLayer(d, 0, 'background', { x: 0, y: 0, opacity: 1 });
    assert.equal(bg.x, undefined, 'background plane has no x travel');
    assert.equal(bg.y, undefined, 'background plane has no y travel');
    assert.equal(bg.scale, undefined, 'background plane has no scale track at all');
  }
});

test('owner verdict: one carrying move per scene, no forced stacking', () => {
  const lines = [
    'The children laugh and dance at the festival.',
    'The city grows richer, but the village grows poorer.',
    'The reef dies because the trawlers crush the coral.',
    'The river carries us toward the distant sea on this journey.',
    'She sits alone with the memory of what is gone.',
    'Why did nobody listen to the old fisherman?',
  ];
  for (const d of analyzeStoryMotion(lines).scenes) {
    const camMoves = d.camera.move !== 'hold';
    const subjTravels = Math.abs(d.subject.dx) > 0.6 || Math.abs(d.subject.dy) > 0.6;
    assert.ok(!(camMoves && subjTravels), `${d.intention}: camera and subject do not both travel`);
    assert.ok(!['zoom-in', 'slide-left', 'slide-right', 'slide-up'].includes(d.entrance),
      `${d.intention}: entrance ${d.entrance} does not stack a second move`);
    if (camMoves) assert.equal(d.loop, 'none', `${d.intention}: no loop stacked on camera move`);
  }
  const [joy] = analyzeStoryMotion([lines[0]]).scenes;
  assert.equal(joy.camera.move, 'hold', 'joy: no push-in zoom stacked on sway');
  assert.equal(joy.entrance, 'fade');
});

test('owner verdict evening: locked frame still has object motion, no zoom', () => {
  const story = analyzeStoryMotion([
    'The village wakes to a quiet morning.',
    'Then the divers discovered a forest under the sea.',
    'The city grows richer, but the village grows poorer.',
    'The river carries us toward the distant sea on this journey.',
    'Why did nobody listen to the old fisherman?',
  ]);
  for (const d of story.scenes) {
    if (d.intention === 'question') continue; // held stillness is intentional
    const moves = d.camera.wholeFrame || Math.abs(d.subject.dx) > 0.05
      || Math.abs(d.subject.dy) > 0.05 || d.subject.shake > 0 || d.loop !== 'none';
    assert.ok(moves, `${d.intention}: object or frame moves, never frozen`);
    if (!d.camera.wholeFrame && Math.abs(Math.abs(d.subject.dx) - 0.7) < 0.01)
      assert.equal(d.subject.scaleTo, d.subject.scaleFrom, `${d.intention}: living drift is travel only, no zoom-shrink`);
  }
  const locked = story.scenes.filter((d) => !d.camera.wholeFrame && d.intention !== 'question');
  assert.ok(locked.length >= 2, 'budget locks some scenes in this script');
  const signs = new Set(locked.map((d) => Math.sign(d.subject.dx)));
  assert.ok(signs.size > 1 || locked.length < 2, 'drift direction varies, not the same move every scene');
});

test('owner verdict: still setting plane gets no constant zoom, band tracks stripped', () => {
  // Mid/foreground setting planes never travel, so a constant 1.03+
  // "safe" scale only held the ground permanently zoomed past its
  // composed position. And a frame-spanning setting band must not
  // keep composition drift/slide smuggled through the merge — only
  // the hero subject and effect overlays may move.
  const story = analyzeStoryMotion([
    'The village wakes to a quiet morning.',
    'Then the divers discovered a forest under the sea.',
    'The river carries us toward the distant sea on this journey.',
  ]);
  for (const d of story.scenes) {
    for (const role of ['background', 'midground', 'foreground'] as const) {
      const tracks = motionTracksForLayer(d, 0.6, role, { x: 0, y: 40, opacity: 1 });
      assert.equal(tracks.x, undefined, `${role} no x travel`);
      assert.equal(tracks.y, undefined, `${role} no y travel`);
      assert.equal(tracks.scale, undefined, `${role} no constant zoom track`);
    }
  }
  const el = (patch: Partial<CanvasElement>): CanvasElement => ({
    id: 'a', type: 'image', label: 'layer', x: 0, y: 0, width: 100, height: 100,
    color: '#000', fontSize: 30, opacity: 1, animation: 'fade', delay: 0,
    zIndex: 0, fullBleed: true, diagram: true, ...patch,
  });
  const drift = {
    x: [{ at: 0, value: 1, easing: 'smooth' as const }, { at: 1, value: -1, easing: 'smooth' as const }],
    y: [{ at: 0, value: 49, easing: 'smooth' as const }, { at: 1, value: 51, easing: 'smooth' as const }],
    scale: [{ at: 0, value: 1.04, easing: 'smooth' as const }, { at: 1, value: 1.04, easing: 'smooth' as const }],
  };
  const out = applyStoryMotion([
    el({ id: 'bg', label: 'Sentence illustration / ship-boat / Setting background', zIndex: 0 }),
    el({
      id: 'river', label: 'Sentence illustration / ship-boat / Setting midground / Riverbank river',
      y: 49, height: 51, animation: 'slide-up', loopAnimation: 'float', zIndex: 5,
      motionTracks: drift,
    }),
    el({
      id: 'hero', label: 'Sentence illustration / ocean-wave / Hero ocean-wave',
      x: 14, width: 72, y: 13, height: 70, zIndex: 9,
      motionTracks: {...drift,x:[{at:0,value:14,easing:'smooth'},{at:1,value:16,easing:'smooth'}]},
    }),
    el({id:'wide-hero',label:'Sentence illustration / ocean-wave / Hero wide wave',
      y:13,height:70,zIndex:10,motionTracks:drift,loopAnimation:'float'}),
  ], story.scenes[1]);
  const river = out.find((e) => e.id === 'river')!;
  assert.equal(river.animation, 'fade', 'setting band entrance is a still fade');
  assert.equal(river.motionTracks?.x, undefined, 'setting band x drift stripped');
  assert.equal(river.motionTracks?.y, undefined, 'setting band y drift stripped');
  assert.equal(river.motionTracks?.scale, undefined, 'setting band zoom stripped');
  assert.equal(river.loopAnimation, 'none', 'setting band loop stripped');
  const hero = out.find((e) => e.id === 'hero')!;
  assert.ok(hero.motionTracks?.x, 'independently boxed hero subject keeps its travel');
  const wide=out.find(e=>e.id==='wide-hero')!;
  assert.equal(wide.motionTracks?.x,undefined,'cropped full-width hero cannot travel horizontally');
  assert.ok(wide.motionTracks?.y,'free vertical axis keeps motion');
  assert.equal(wide.motionTracks?.scale,undefined);
  assert.equal(wide.loopAnimation,'none','float would reintroduce x motion');
});
