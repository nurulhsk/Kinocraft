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
    assert.ok(['tilt-down', 'track-down'].includes(d.camera.move), `scene ${i} camera follows down`);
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
    assert.ok(tracks.y && tracks.y.at(-1)!.value > tracks.y[0].value, 'foreground y sinks');
    assert.ok(tracks.opacity && tracks.opacity.at(-1)!.value < tracks.opacity[0].value, 'foreground dims');
    assert.ok(tracks.scale?.every((k) => k.value >= 1.02), 'full-bleed scale keeps edges covered');
  }
  const cam = cameraMotionFor(story.scenes[3]);
  assert.ok(cam && cam.to.y > cam.from.y && cam.to.zoom > 1, 'camera tracks/tilts down on a safe zoom');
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
  assert.equal(shaking[0].loop, 'heartbeat');
  const shakeTracks = motionTracksForLayer(shaking[0], 1, 'subject', { x: 20, y: 30 });
  assert.ok(shakeTracks.x!.some((k) => k.value > 20) && shakeTracks.x!.some((k) => k.value < 20),
    'subject x oscillates around its base');
  assert.equal(Math.max(...story.tensionCurve), story.tensionCurve[1], 'tension peaks at the warning');

  const q = story.scenes[2];
  assert.equal(q.intention, 'question');
  assert.equal(q.camera.move, 'hold');
  assert.equal(q.camera.amount, 0);
  assert.ok(q.camera.tiltDeg > 0, 'slight tilt while holding');
  assert.equal(q.subject.motion, 'still');
  assert.equal(q.subject.dx, 0);
  assert.equal(q.subject.dy, 0);
  assert.equal(q.loop, 'none');
  assert.ok(q.parallax.foreground < 0.1, 'parallax near-locked in stillness');
  const qcam = cameraMotionFor(q)!; assert.ok(qcam.to.zoom - qcam.from.zoom >= 0.05, 'question slow whole-screen zoom-in');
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

test('meaning rules: contrast pans, cause follows arrow, reveal holds then pushes', () => {
  const [contrast] = analyzeStoryMotion(['The city grows richer, but the village grows poorer.']).scenes;
  assert.equal(contrast.intention, 'contrast');
  assert.ok(['pan-left', 'pan-right'].includes(contrast.camera.move));
  assert.ok(Math.abs(contrast.subject.dx) > 0);

  const [cause] = analyzeStoryMotion(['The reef dies because the trawlers crush the coral.']).scenes;
  assert.equal(cause.intention, 'cause');
  assert.equal(cause.subject.motion, 'follow-arrow');
  assert.ok(cause.subject.dx > 0, 'cause -> effect travels right');
  assert.equal(cause.particles.direction, 'right');

  const [reveal] = analyzeStoryMotion(['Then the divers discovered a forest under the sea.']).scenes;
  assert.equal(reveal.intention, 'reveal');
  assert.equal(reveal.camera.move, 'push-in');
  assert.ok(reveal.camera.holdBefore >= 0.3, 'held beat before the push-in');
  const cam = cameraMotionFor(reveal)!;
  assert.ok(cam.start >= 30 && cam.to.zoom > cam.from.zoom);
  const tracks = motionTracksForLayer(reveal, 1, 'subject', { x: 0, y: 0 });
  assert.equal(tracks.scale?.[0].easing, 'hold', 'scale holds during the beat');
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
  assert.ok(['track-up', 'pull-back'].includes(end.camera.move));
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

test('whole-screen camera: visible zoom/slide every scene, by meaning', () => {
  const story = analyzeStoryMotion([
    'The net slips beneath the waves.',
    'It sinks deeper into the dark sea.',
    'Then the divers discovered a forest under the sea.',
    'The city grows richer, but the village grows poorer.',
    'In the end, hope returns and the reef rises.',
  ]);
  const cams = story.scenes.map((d) => cameraMotionFor(d)!);
  assert.ok(cams.every((c) => c?.enabled), 'every scene whole-screen camera');
  assert.ok(cams[1].to.y - cams[1].from.y >= 8 && cams[1].to.zoom > cams[1].from.zoom, 'descent slide down + zoom in');
  assert.ok(cams[2].to.zoom - cams[2].from.zoom >= 0.10, 'reveal zoom in');
  assert.ok(Math.abs(cams[3].to.x - cams[3].from.x) >= 8, 'contrast slide side');
  assert.ok(cams[4].to.y < cams[4].from.y || cams[4].to.zoom < cams[4].from.zoom, 'conclusion slide up / zoom out');
  for (const c of cams) {
    assert.ok(Math.min(c.from.zoom, c.to.zoom) >= 1, 'overscan, no empty edges');
    assert.ok(Math.abs(c.to.zoom - c.from.zoom) >= 0.05 || Math.abs(c.to.x - c.from.x) >= 8 || Math.abs(c.to.y - c.from.y) >= 8, 'move is visible, not tiny');
  }
});
