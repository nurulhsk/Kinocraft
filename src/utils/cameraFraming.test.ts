import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEAD_ZONE,
  auditFraming,
  balanceTwoSubjects,
  compositionTarget,
  decideShotScale,
  frameSubjects,
  projectBox,
  reframeForMovement,
  safeArea,
  sanitizePose,
  subjectFitZoom,
  unionBox,
  type SubjectBox,
} from './cameraFraming';

const near = (actual: number, expected: number, eps = 1e-6): void =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} !~= ${expected}`);

const subject = (partial: Partial<SubjectBox>): SubjectBox => ({
  x: 40,
  y: 30,
  width: 20,
  height: 40,
  importance: 0.5,
  ...partial,
});

// --- Safe area / geometry ---------------------------------------------------

test('safe area ends above the caption band', () => {
  const area = safeArea();
  assert.equal(area.left, 5);
  assert.equal(area.right, 95);
  assert.equal(area.top, 5);
  assert.equal(area.captionTop, 82);
  assert.equal(area.bottom, 80); // caption top minus 2pt gap
  assert.equal(area.width, 90);
  assert.equal(area.height, 75);
});

test('no captions reclaims the caption band', () => {
  const area = safeArea({ captions: false });
  assert.equal(area.captionTop, 100);
  assert.equal(area.bottom, 95);
});

test('unionBox covers all subjects and is null for none', () => {
  assert.equal(unionBox([]), null);
  assert.deepEqual(
    unionBox([subject({ x: 10, y: 20, width: 10, height: 10 }), subject({ x: 50, y: 5, width: 20, height: 30 })]),
    { x: 10, y: 5, width: 60, height: 30 },
  );
});

test('projectBox maps scene percent to screen percent', () => {
  assert.deepEqual(
    projectBox({ x: 40, y: 30, width: 20, height: 40 }, { x: 60, y: 50, zoom: 2 }),
    { x: 10, y: 10, width: 40, height: 80 },
  );
  // Identity pose leaves the box untouched.
  assert.deepEqual(
    projectBox({ x: 40, y: 30, width: 20, height: 40 }, { x: 50, y: 50, zoom: 1 }),
    { x: 40, y: 30, width: 20, height: 40 },
  );
});

test('sanitizePose bounds zoom and focus, rejects non-finite values', () => {
  assert.deepEqual(sanitizePose({ x: Number.NaN, y: Infinity, zoom: 99 }), { x: 50, y: 50, zoom: 4 });
  assert.deepEqual(sanitizePose({ x: 0, y: 100, zoom: 2 }), { x: 25, y: 75, zoom: 2 });
  assert.deepEqual(sanitizePose(undefined), { x: 50, y: 50, zoom: 1 });
  assert.equal(sanitizePose({ x: 50, y: 50, zoom: 0.1 }).zoom, 1);
});

// --- Shot-scale decision ----------------------------------------------------

test('shot scale: no subjects is a wide establishing frame', () => {
  assert.equal(decideShotScale({ subjectCount: 0 }).scale, 'wide');
  assert.equal(decideShotScale({}).scale, 'wide');
});

test('shot scale: count, importance and arc drive closeness', () => {
  assert.equal(decideShotScale({ subjectCount: 1, importance: 0.5, arc: 'setup' }).scale, 'medium');
  assert.equal(decideShotScale({ subjectCount: 1, importance: 0.7, arc: 'turn' }).scale, 'close');
  assert.equal(decideShotScale({ subjectCount: 1, importance: 0.9, arc: 'payoff' }).scale, 'extreme-close');
  assert.equal(decideShotScale({ subjectCount: 4, importance: 0.2, arc: 'establishing' }).scale, 'wide');
  assert.equal(decideShotScale({ subjectCount: 2, importance: 0.9, arc: 'payoff' }).scale, 'close');
  assert.equal(decideShotScale({ subjectCount: 1, importance: 0.5, arc: 'resolution' }).scale, 'medium');
});

test('shot scale: groups are capped so everyone stays in frame', () => {
  // Score alone would be a close-up; three subjects cap at medium.
  const decision = decideShotScale({ subjectCount: 3, importance: 1, arc: 'payoff', energy: 1 });
  assert.equal(decision.scale, 'medium');
  assert.ok(decision.reasons.some((r) => r.includes('capped')));
  // Two subjects never reach extreme-close.
  assert.notEqual(
    decideShotScale({ subjectCount: 2, importance: 1, arc: 'payoff', energy: 1 }).scale,
    'extreme-close',
  );
});

test('shot scale: importance and energy move the score monotonically', () => {
  const scores = [0, 0.25, 0.5, 0.75, 1].map(
    (importance) => decideShotScale({ subjectCount: 1, importance, arc: 'build' }).score,
  );
  for (let i = 1; i < scores.length; i += 1) assert.ok(scores[i] > scores[i - 1]);
  const calm = decideShotScale({ subjectCount: 1, importance: 0.5, arc: 'build', energy: 0 });
  const punchy = decideShotScale({ subjectCount: 1, importance: 0.5, arc: 'build', energy: 1 });
  assert.ok(punchy.score > calm.score);
});

test('shot scale: subjects supply count and importance when omitted', () => {
  const decision = decideShotScale({
    subjects: [subject({ importance: 0.9 })],
    arc: 'payoff',
  });
  assert.equal(decision.subjectCount, 1);
  assert.equal(decision.importance, 0.9);
  assert.equal(decision.scale, 'extreme-close');
});

// --- Subject-fit zoom -------------------------------------------------------

test('fit zoom: exact fit against the margin-inset safe area', () => {
  // Effective area is 84 x 69 (safe 90x75 minus 3pt margin each side).
  const fit = subjectFitZoom({ x: 0, y: 0, width: 42, height: 34.5 });
  near(fit.fitZoom, 2);
  near(fit.zoom, 2);
  assert.equal(fit.fits, true);
  near(fit.screenWidthPct, 84);
  near(fit.screenHeightPct, 69);
});

test('fit zoom: limiting dimension is reported', () => {
  assert.equal(subjectFitZoom({ x: 0, y: 0, width: 10, height: 69 }).limiting, 'height');
  assert.equal(subjectFitZoom({ x: 0, y: 0, width: 84, height: 10 }).limiting, 'width');
  near(subjectFitZoom({ x: 0, y: 0, width: 10, height: 69 }).zoom, 1);
});

test('fit zoom: oversized subject cannot fit and stays at minimum zoom', () => {
  const fit = subjectFitZoom({ x: 0, y: 0, width: 200, height: 200 });
  assert.equal(fit.fits, false);
  assert.equal(fit.limiting, 'min-zoom');
  assert.equal(fit.zoom, 1);
  assert.ok(fit.fitZoom < 1);
});

test('fit zoom: tiny subject is capped at maximum zoom', () => {
  const fit = subjectFitZoom({ x: 0, y: 0, width: 1, height: 1 });
  assert.equal(fit.fits, true);
  assert.equal(fit.limiting, 'max-zoom');
  assert.equal(fit.zoom, 4);
});

test('fit zoom: fitted box always fits inside the effective area', () => {
  for (const [width, height] of [[5, 60], [60, 5], [30, 30], [80, 65], [12, 44]] as const) {
    const fit = subjectFitZoom({ x: 0, y: 0, width, height });
    if (fit.fits) {
      assert.ok(fit.screenWidthPct <= fit.area.width + 1e-9, `${width}x${height} width`);
      assert.ok(fit.screenHeightPct <= fit.area.height + 1e-9, `${width}x${height} height`);
    }
  }
});

test('fit zoom: accepts a subject list and honours custom bounds', () => {
  const fit = subjectFitZoom(
    [subject({ x: 20, width: 20 }), subject({ x: 60, width: 20 })],
    { maxZoom: 1.2 },
  );
  // Union is 60 wide, 40 tall: fitZoom = min(84/60, 69/40) = 1.4, capped.
  near(fit.fitZoom, 1.4);
  near(fit.zoom, 1.2);
});

// --- Composition target -----------------------------------------------------

test('composition: gaze right puts subject on left third with look-room', () => {
  const target = compositionTarget({
    scale: 'medium', screenWidthPct: 30, screenHeightPct: 40, gaze: 'right',
  });
  near(target.x, 100 / 3, 1e-3);
  assert.ok(target.lookRoomPct > 50);
  assert.ok(target.lookRoomPct > target.x - 15); // more room ahead than behind
});

test('composition: gaze left mirrors to the right third', () => {
  const target = compositionTarget({
    scale: 'medium', screenWidthPct: 30, screenHeightPct: 40, gaze: 'left',
  });
  near(target.x, 200 / 3, 1e-3);
  assert.ok(target.lookRoomPct > 50);
});

test('composition: balanced pair and extreme close-up anchor at centre', () => {
  near(compositionTarget({
    scale: 'medium', screenWidthPct: 60, screenHeightPct: 30, balancedPair: true,
  }).x, 50);
  near(compositionTarget({
    scale: 'extreme-close', screenWidthPct: 30, screenHeightPct: 60, gaze: 'camera',
  }).x, 50);
});

test('composition: eye line sits on the upper third with real headroom', () => {
  const target = compositionTarget({
    scale: 'medium', screenWidthPct: 30, screenHeightPct: 40, gaze: 'camera', subjectCentreX: 30,
  });
  near(target.eyeLineY, 100 / 3, 1e-3);
  assert.ok(target.headroomPct >= 7); // medium minimum headroom
  near(target.headroomPct + 40 / 2, target.y, 1e-3);
});

test('composition: tall subject is lifted so its bottom clears captions', () => {
  const target = compositionTarget({
    scale: 'close', screenWidthPct: 30, screenHeightPct: 69, gaze: 'right',
  });
  // Effective safe bottom is 77; subject bottom must not pass it.
  assert.ok(target.y + 69 / 2 <= 77 + 1e-9);
  near(target.y + 69 / 2, 77, 1e-3);
});

test('composition: wide subject is clamped inside the safe edges', () => {
  const target = compositionTarget({
    scale: 'wide', screenWidthPct: 80, screenHeightPct: 30, gaze: 'right',
  });
  assert.ok(target.x - 40 >= 8 - 1e-9);
  assert.ok(target.x + 40 <= 92 + 1e-9);
});

// --- Two-subject balance ----------------------------------------------------

test('balance: importance pulls the anchor toward the dominant subject', () => {
  const balance = balanceTwoSubjects(
    subject({ id: 'a', x: 15, width: 10, importance: 0 }),
    subject({ id: 'b', x: 75, width: 10, importance: 1 }),
  );
  near(balance.midpoint.x, 50);
  near(balance.anchor.x, 70);
  near(balance.balanceOffset.x, 20);
  near(balance.weights[0] + balance.weights[1], 1, 1e-3);
  assert.ok(balance.weights[1] > balance.weights[0]);
  assert.equal(balance.dominantId, 'b');
  near(balance.separationPct, 60);
  near(balance.idealScreenX[0], 100 / 3, 1e-3);
  near(balance.idealScreenX[1], 200 / 3, 1e-3);
});

test('balance: equal importance anchors at the midpoint, no dominant', () => {
  const balance = balanceTwoSubjects(
    subject({ id: 'a', x: 15, width: 10, importance: 0.6 }),
    subject({ id: 'b', x: 75, width: 10, importance: 0.6 }),
  );
  near(balance.anchor.x, balance.midpoint.x);
  assert.equal(balance.dominantId, null);
  near(balance.weights[0], 0.5, 1e-3);
});

// --- Full framing -----------------------------------------------------------

test('frame: single subject lands on a third, clear of captions', () => {
  const result = frameSubjects([subject({ gaze: 'right' })], { arc: 'build' });
  assert.equal(result.scale, 'close');
  assert.equal(result.captionClear, true);
  assert.equal(result.withinSafeArea, true);
  assert.ok(result.screenBox.y + result.screenBox.height <= 77 + 1e-6);
  near(result.anchorScreen.x, 100 / 3, 1);
  assert.ok(result.lookRoom.right > result.lookRoom.left);
  assert.ok(result.headroomPct > 0);
});

test('frame: tighter shot scales zoom in further on the same subject', () => {
  const small = subject({ x: 45, y: 40, width: 10, height: 20 });
  const zooms = (['wide', 'medium', 'close', 'extreme-close'] as const).map(
    (shotScale) => frameSubjects([small], { shotScale }).pose.zoom,
  );
  for (let i = 1; i < zooms.length; i += 1) {
    assert.ok(zooms[i] > zooms[i - 1], `${zooms[i]} !> ${zooms[i - 1]}`);
  }
});

test('frame: low subject is lifted above the caption band', () => {
  // Subject bottom at 92% of the stage: a naive centred frame buries it
  // under captions; framing must zoom/pan until it clears.
  const result = frameSubjects(
    [subject({ x: 45, y: 68, width: 10, height: 24, importance: 0.9 })],
    { arc: 'payoff' },
  );
  assert.equal(result.captionClear, true);
  assert.ok(result.screenBox.y + result.screenBox.height <= 77 + 1e-6);
});

test('frame: impossible caption clearance is reported, pose stays legal', () => {
  const result = frameSubjects([subject({ x: 0, y: 0, width: 100, height: 100 })]);
  assert.equal(result.captionClear, false);
  assert.ok(result.reasons.some((r) => r.includes('cannot be cleared')));
  assert.ok(result.pose.zoom >= 1 && result.pose.zoom <= 4);
  const margin = 50 / result.pose.zoom;
  assert.ok(result.pose.x >= margin - 1e-9 && result.pose.x <= 100 - margin + 1e-9);
  assert.ok(result.pose.y >= margin - 1e-9 && result.pose.y <= 100 - margin + 1e-9);
});

test('frame: two subjects balance around frame centre', () => {
  const result = frameSubjects(
    [
      subject({ id: 'a', x: 20, y: 35, width: 15, height: 30, importance: 0.8 }),
      subject({ id: 'b', x: 65, y: 35, width: 15, height: 30, importance: 0.8 }),
    ],
    { arc: 'build' },
  );
  assert.ok(result.balance);
  near(result.anchorScreen.x, 50, 1);
  assert.equal(result.captionClear, true);
  assert.equal(result.withinSafeArea, true);
  assert.ok(result.screenBox.x >= 8 - 1e-6);
  assert.ok(result.screenBox.x + result.screenBox.width <= 92 + 1e-6);
});

test('frame: pose is always bounded and finite across subject placements', () => {
  // Deterministic sweep, including edge-hugging subjects.
  let seed = 42;
  const rand = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 200; i += 1) {
    const width = 4 + rand() * 50;
    const height = 4 + rand() * 50;
    const x = rand() * (100 - width);
    const y = rand() * Math.max(1, 93 - height); // bottom <= 93: caption-clearable
    const result = frameSubjects(
      [subject({ x, y, width, height, importance: rand(), gaze: rand() > 0.5 ? 'right' : 'left' })],
      { arc: 'build', energy: rand() },
    );
    const { pose } = result;
    assert.ok([pose.x, pose.y, pose.zoom].every(Number.isFinite), `finite at ${i}`);
    assert.ok(pose.zoom >= 1 && pose.zoom <= 4, `zoom bounds at ${i}: ${pose.zoom}`);
    const margin = 50 / pose.zoom;
    assert.ok(pose.x >= margin - 1e-6 && pose.x <= 100 - margin + 1e-6, `focus x at ${i}`);
    assert.ok(pose.y >= margin - 1e-6 && pose.y <= 100 - margin + 1e-6, `focus y at ${i}`);
    assert.equal(result.captionClear, true, `caption clear at ${i} (y=${y} h=${height})`);
    assert.ok(result.screenBox.y + result.screenBox.height <= 77 + 1e-6, `bottom at ${i}`);
  }
});

test('frame: empty and invalid subjects give a safe wide frame', () => {
  const empty = frameSubjects([]);
  assert.equal(empty.scale, 'wide');
  assert.deepEqual(empty.pose, { x: 50, y: 50, zoom: 1 });
  assert.equal(empty.captionClear, true);
  const invalid = frameSubjects([subject({ x: Number.NaN, y: Number.NaN })]);
  assert.ok([invalid.pose.x, invalid.pose.y, invalid.pose.zoom].every(Number.isFinite));
});

test('frame: deterministic and does not mutate its input', () => {
  const subjects = Object.freeze([
    Object.freeze(subject({ gaze: 'right' })),
    Object.freeze(subject({ id: 'b', x: 65, width: 15 })),
  ]);
  const first = frameSubjects(subjects, { arc: 'turn' });
  const second = frameSubjects(subjects, { arc: 'turn' });
  assert.deepEqual(first, second);
});

test('frame: shot-scale override is honoured', () => {
  const result = frameSubjects([subject({ importance: 0.9 })], {
    arc: 'payoff',
    shotScale: 'wide',
  });
  assert.equal(result.scale, 'wide');
  assert.ok(result.reasons.some((r) => r.includes('overridden')));
});

// --- Dead-zone follow -------------------------------------------------------

const followPose = { x: 50, y: 50, zoom: 1.5 };

test('dead zone: subject inside the zone holds the camera perfectly still', () => {
  const result = reframeForMovement(followPose, [
    subject({ x: 45, y: 40, width: 10, height: 20 }),
  ]);
  assert.equal(result.moved, false);
  assert.equal(result.reason, 'inside-dead-zone');
  assert.deepEqual(result.pose, followPose);
  assert.deepEqual(result.deadZone, { ...DEFAULT_DEAD_ZONE });
});

test('dead zone: small movement inside the zone does not reframe', () => {
  const result = reframeForMovement(followPose, [
    subject({ x: 47, y: 42, width: 10, height: 20 }),
  ]);
  assert.equal(result.moved, false);
  assert.deepEqual(result.pose, followPose);
});

test('dead zone: exit moves the minimum amount, to the zone edge', () => {
  const result = reframeForMovement(followPose, [
    subject({ x: 65, y: 40, width: 10, height: 20 }),
  ]);
  assert.equal(result.moved, true);
  assert.equal(result.reason, 'dead-zone-exit');
  // Anchor lands exactly on the right dead-zone edge, not at centre.
  near(result.anchorScreen.x, DEFAULT_DEAD_ZONE.right, 1e-3);
  assert.equal(result.pose.zoom, followPose.zoom);
  assert.ok(result.pose.x > followPose.x);
});

test('dead zone: vertical exit lands on the top edge', () => {
  const result = reframeForMovement(followPose, [
    subject({ x: 45, y: 25, width: 10, height: 20 }),
  ]);
  assert.equal(result.moved, true);
  near(result.anchorScreen.y, DEFAULT_DEAD_ZONE.top, 1e-3);
});

test('dead zone: responsiveness applies a fraction of the correction', () => {
  const moved = subject({ x: 65, y: 40, width: 10, height: 20 });
  const full = reframeForMovement(followPose, [moved]);
  const half = reframeForMovement(followPose, [moved], { responsiveness: 0.5 });
  assert.ok(half.pose.x > followPose.x && half.pose.x < full.pose.x);
  near(half.anchorScreen.x, 71, 1e-3); // halfway from 80 toward edge 62
});

test('dead zone: caption violation overrides the zone and reframes fully', () => {
  const result = reframeForMovement({ x: 50, y: 50, zoom: 1 }, [
    subject({ x: 45, y: 70, width: 10, height: 20 }),
  ]);
  assert.equal(result.moved, true);
  assert.equal(result.reason, 'caption-or-safe-violation');
  assert.equal(result.captionClear, true);
  assert.ok(result.screenBox.y + result.screenBox.height <= 77 + 1e-6);
});

test('dead zone: safe-edge violation reframes even with anchor in zone', () => {
  const result = reframeForMovement(followPose, [
    subject({ x: 10, y: 40, width: 80, height: 20 }),
  ]);
  assert.equal(result.moved, true);
  assert.equal(result.reason, 'caption-or-safe-violation');
  assert.equal(result.captionClear, true);
});

test('dead zone: no subjects holds the pose', () => {
  const result = reframeForMovement(followPose, []);
  assert.equal(result.moved, false);
  assert.equal(result.reason, 'no-subjects');
  assert.deepEqual(result.pose, followPose);
});

test('dead zone: custom zone is honoured and sanitised', () => {
  const result = reframeForMovement(
    followPose,
    [subject({ x: 47, y: 40, width: 10, height: 20 })],
    { deadZone: { left: 49, right: 51, top: 49, bottom: 51 } },
  );
  // Anchor screen x is 53, outside the tight custom zone.
  assert.equal(result.moved, true);
  near(result.anchorScreen.x, 51, 1e-3);
});

// --- Audit ------------------------------------------------------------------

test('audit: clean framing passes, caption burial is flagged', () => {
  const clean = auditFraming({ x: 50, y: 50, zoom: 1 }, [
    subject({ x: 40, y: 30, width: 20, height: 30 }),
  ]);
  assert.equal(clean.ok, true);
  assert.equal(clean.captionClear, true);
  assert.deepEqual(clean.violations, []);

  const buried = auditFraming({ x: 50, y: 50, zoom: 1 }, [
    subject({ x: 40, y: 70, width: 20, height: 20 }),
  ]);
  assert.equal(buried.ok, false);
  assert.equal(buried.captionClear, false);
  assert.ok(buried.violations.some((v) => v.includes('caption')));
});

test('audit: framed subjects pass their own audit', () => {
  const subjects = [subject({ gaze: 'left' })];
  const framed = frameSubjects(subjects, { arc: 'build' });
  const audit = auditFraming(framed.pose, subjects);
  assert.equal(audit.captionClear, true);
  assert.equal(audit.ok, framed.withinSafeArea);
});
