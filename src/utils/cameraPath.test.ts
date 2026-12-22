import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHandheld,
  auditMotionComfort,
  cameraPathEndPose,
  cameraPathStartPose,
  cameraPathVelocity,
  framingDistance,
  generateCameraMove,
  matchCutStartPose,
  parallaxLayerOffset,
  parallaxLayerOffsets,
  planMatchCut,
  repairMotionComfort,
  sampleCameraPath,
  HANDHELD_MAX_AMPLITUDE_PCT,
  HANDHELD_MAX_ZOOM_AMPLITUDE,
  type CameraPath,
} from './cameraPath';

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

const threeKey: CameraPath = {
  keyframes: [
    { timeSec: 0, pose: { x: 45, y: 50, zoom: 1.2 } },
    { timeSec: 2, pose: { x: 55, y: 42, zoom: 1.5 } },
    { timeSec: 5, pose: { x: 62, y: 48, zoom: 1.35 } },
  ],
};

test('path holds exact endpoints and passes through interior keyframes', () => {
  assert.deepEqual(sampleCameraPath(threeKey, -3), { x: 45, y: 50, zoom: 1.2 });
  assert.deepEqual(sampleCameraPath(threeKey, 99), cameraPathEndPose(threeKey));
  const mid = sampleCameraPath(threeKey, 2);
  assert.ok(near(mid.x, 55) && near(mid.y, 42) && near(mid.zoom, 1.5));
  assert.deepEqual(cameraPathStartPose(threeKey), { x: 45, y: 50, zoom: 1.2 });
});

test('catmull-rom velocity is continuous across an interior keyframe', () => {
  const eps = 1e-4;
  const before = cameraPathVelocity(threeKey, 2 - eps);
  const at = cameraPathVelocity(threeKey, 2);
  const after = cameraPathVelocity(threeKey, 2 + eps);
  assert.ok(near(before.xPctPerSec, after.xPctPerSec, 0.01), `${before.xPctPerSec} vs ${after.xPctPerSec}`);
  assert.ok(near(before.yPctPerSec, after.yPctPerSec, 0.01));
  assert.ok(near(before.zoomRatePerSec, after.zoomRatePerSec, 0.001));
  // Finite-difference tangent: (62-45)/5 = 3.4 pct/s in x at the middle key.
  assert.ok(near(at.xPctPerSec, 3.4, 1e-9));
  // Pose itself has no jump either.
  const pBefore = sampleCameraPath(threeKey, 2 - eps);
  const pAfter = sampleCameraPath(threeKey, 2 + eps);
  assert.ok(Math.abs(pBefore.x - pAfter.x) < 0.01);
});

test('eased segments settle to zero velocity at keyframes', () => {
  const eased: CameraPath = { ...threeKey, interpolation: 'eased' };
  const v = cameraPathVelocity(eased, 2);
  assert.ok(near(v.panSpeedPctPerSec, 0, 1e-9) && near(v.zoomRatePerSec, 0, 1e-9));
  assert.ok(cameraPathVelocity(eased, 1).panSpeedPctPerSec > 0);
});

test('sampling is deterministic and invalid input stays finite', () => {
  assert.deepEqual(sampleCameraPath(threeKey, 1.37), sampleCameraPath(threeKey, 1.37));
  const messy: CameraPath = {
    keyframes: [
      { timeSec: NaN, pose: { x: NaN, y: Infinity, zoom: NaN } },
      { timeSec: 2, pose: { x: 500, y: -50, zoom: 99 } },
    ],
  };
  for (const t of [0, 1, 2, 10]) {
    assert.ok(Object.values(sampleCameraPath(messy, t)).every(Number.isFinite));
  }
  assert.deepEqual(sampleCameraPath({ keyframes: [] }, 3), { x: 50, y: 50, zoom: 1 });
});

test('generated moves go the intended direction from the start pose', () => {
  const start = { x: 50, y: 50, zoom: 1.4 };
  const push = generateCameraMove(start, 'push-in', 4);
  assert.deepEqual(cameraPathStartPose(push), start);
  assert.ok(cameraPathEndPose(push).zoom > start.zoom);
  assert.ok(cameraPathEndPose(generateCameraMove(start, 'pull-back', 4)).zoom < start.zoom);
  assert.ok(cameraPathEndPose(generateCameraMove(start, 'pan-right', 4)).x > 50);
  assert.ok(cameraPathEndPose(generateCameraMove(start, 'pan-left', 4)).x < 50);
  assert.ok(cameraPathEndPose(generateCameraMove(start, 'tilt-up', 4)).y < 50);
  assert.ok(cameraPathEndPose(generateCameraMove(start, 'tilt-down', 4)).y > 50);
  assert.deepEqual(cameraPathEndPose(generateCameraMove(start, 'static', 4)), start);
  const driftEnd = cameraPathEndPose(generateCameraMove(start, 'drift', 6));
  assert.ok(driftEnd.x > 50 && driftEnd.zoom > start.zoom);
});

test('arc move curves away from its chord', () => {
  const arc = generateCameraMove({ x: 45, y: 55, zoom: 1.3 }, 'arc', 5, { directionDeg: 0 });
  const start = cameraPathStartPose(arc);
  const end = cameraPathEndPose(arc);
  const mid = sampleCameraPath(arc, 2.5);
  const chordMidY = (start.y + end.y) / 2;
  assert.ok(end.x > start.x);
  assert.ok(Math.abs(mid.y - chordMidY) > 1, `mid y ${mid.y} vs chord ${chordMidY}`);
  assert.ok(mid.zoom > start.zoom);
});

test('generated moves respect comfort caps even at short durations', () => {
  const start = { x: 50, y: 50, zoom: 1.2 };
  for (const intent of ['push-in', 'pull-back', 'pan-right', 'tilt-down', 'drift', 'arc'] as const) {
    for (const duration of [0.5, 2, 6]) {
      const audit = auditMotionComfort(generateCameraMove(start, intent, duration, { intensity: 1 }));
      assert.ok(audit.ok, `${intent} ${duration}s pan ${audit.peakPanSpeedPctPerSec} zoom ${audit.peakZoomRatePerSec}`);
    }
  }
});

test('handheld is seeded, capped, and off for calm/documentary', () => {
  const pose = { x: 50, y: 50, zoom: 1.5 };
  assert.deepEqual(applyHandheld(pose, 1.23, { seed: 'shot-7' }), applyHandheld(pose, 1.23, { seed: 'shot-7' }));
  assert.notDeepEqual(applyHandheld(pose, 1.23, { seed: 'a' }), applyHandheld(pose, 1.23, { seed: 'b' }));
  for (const mood of ['calm', 'documentary'] as const) {
    assert.deepEqual(applyHandheld(pose, 1.23, { seed: 9, mood }), pose);
  }
  assert.deepEqual(applyHandheld(pose, 1.23, { enabled: false }), pose);
  for (let t = 0; t < 10; t += 0.07) {
    const wobbled = applyHandheld(pose, t, { seed: 3, mood: 'energetic', amplitudePct: 50, zoomAmplitude: 5 });
    assert.ok(Math.abs(wobbled.x - pose.x) <= HANDHELD_MAX_AMPLITUDE_PCT + 1e-9);
    assert.ok(Math.abs(wobbled.y - pose.y) <= HANDHELD_MAX_AMPLITUDE_PCT + 1e-9);
    assert.ok(Math.abs(Math.log(wobbled.zoom / pose.zoom)) <= HANDHELD_MAX_ZOOM_AMPLITUDE + 1e-9);
  }
  // With a shot duration the wobble tapers out at both ends.
  assert.deepEqual(applyHandheld(pose, 0, { seed: 3, shotDurationSec: 4 }), pose);
  assert.deepEqual(applyHandheld(pose, 4, { seed: 3, shotDurationSec: 4 }), pose);
  assert.notDeepEqual(applyHandheld(pose, 2, { seed: 3, shotDurationSec: 4 }), pose);
});

test('parallax offsets order by depth and counter the camera', () => {
  const pose = { x: 65, y: 40, zoom: 1.6 };
  const offsets = parallaxLayerOffsets(pose, [
    { id: 'sky', depthFactor: 0 },
    { id: 'hills', depthFactor: 0.35 },
    { id: 'subject', depthFactor: 0.7 },
    { id: 'foreground', depthFactor: 1 },
  ]);
  assert.deepEqual(offsets.map((o) => o.id), ['sky', 'hills', 'subject', 'foreground']);
  assert.equal(offsets[0].offsetXPct, 0);
  assert.equal(offsets[0].scale, 1);
  for (let i = 1; i < offsets.length; i++) {
    assert.ok(Math.abs(offsets[i].offsetXPct) > Math.abs(offsets[i - 1].offsetXPct));
    assert.ok(Math.abs(offsets[i].offsetYPct) > Math.abs(offsets[i - 1].offsetYPct));
    assert.ok(offsets[i].scale > offsets[i - 1].scale);
  }
  // Camera focus moved right/up, so layers shift left/down.
  assert.ok(offsets[3].offsetXPct < 0 && offsets[3].offsetYPct > 0);
  assert.ok(near(offsets[3].scale, 1.6));
  assert.deepEqual(parallaxLayerOffset({ x: 50, y: 50, zoom: 1 }, 1), {
    depthFactor: 1, offsetXPct: 0, offsetYPct: 0, scale: 1,
  });
});

test('comfort audit flags fast pan and zoom, repair slows to legal', () => {
  const fast: CameraPath = {
    keyframes: [
      { timeSec: 0, pose: { x: 30, y: 50, zoom: 1 } },
      { timeSec: 1, pose: { x: 70, y: 50, zoom: 2.2 } },
    ],
  };
  const audit = auditMotionComfort(fast);
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.violations.map((v) => v.kind).sort(), ['pan-speed', 'zoom-rate']);

  const repair = repairMotionComfort(fast);
  assert.ok(repair.slowedBy > 1);
  assert.equal(repair.auditAfter.ok, true, JSON.stringify(repair.auditAfter));
  assert.ok(repair.auditAfter.durationSec > audit.durationSec);
  // Endpoints preserved exactly; only timing stretched.
  assert.deepEqual(cameraPathStartPose(repair.path), cameraPathStartPose(fast));
  assert.deepEqual(cameraPathEndPose(repair.path), cameraPathEndPose(fast));
  assert.deepEqual(
    sampleCameraPath(repair.path, repair.auditAfter.durationSec),
    cameraPathEndPose(fast),
  );

  const calm = generateCameraMove({ x: 50, y: 50, zoom: 1.2 }, 'drift', 6);
  const untouched = repairMotionComfort(calm);
  assert.equal(untouched.slowedBy, 1);
  assert.equal(untouched.auditAfter.ok, true);
});

test('match cut starts the next shot near the previous end framing', () => {
  const prevEnd = { x: 62, y: 44, zoom: 1.6 };
  const intended = { x: 35, y: 65, zoom: 1.05 };
  const matched = matchCutStartPose(prevEnd, intended);
  assert.ok(framingDistance(matched, prevEnd) < framingDistance(intended, prevEnd));
  assert.ok(Math.hypot(matched.x - prevEnd.x, matched.y - prevEnd.y) <= 6 + 1e-9);
  assert.ok(matched.zoom / prevEnd.zoom <= 1.15 + 1e-9 && prevEnd.zoom / matched.zoom <= 1.15 + 1e-9);
  assert.deepEqual(matchCutStartPose(prevEnd, intended, { strength: 1 }), prevEnd);

  const previous = generateCameraMove({ x: 50, y: 50, zoom: 1.3 }, 'pan-right', 4);
  const next: CameraPath = {
    keyframes: [
      { timeSec: 0, pose: intended },
      { timeSec: 2, pose: { x: 45, y: 55, zoom: 1.2 } },
      { timeSec: 4, pose: { x: 52, y: 50, zoom: 1.35 } },
    ],
  };
  const planned = planMatchCut(previous, next);
  const prevPose = cameraPathEndPose(previous);
  assert.ok(framingDistance(cameraPathStartPose(planned), prevPose)
    < framingDistance(cameraPathStartPose(next), prevPose));
  assert.deepEqual(cameraPathEndPose(planned), cameraPathEndPose(next));
  // Original path is not mutated.
  assert.deepEqual(next.keyframes[0].pose, intended);
});
