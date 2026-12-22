import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSpring,
  classifyDampingRatio,
  designSpring,
  followThroughChain,
  impactSquash,
  sampleGravityDrop,
  samplePendulum,
  sampleSpring,
  separateItems,
  springAt,
  squashAndStretch,
} from './motionDynamics';

const peakOvershoot = (overshoot: number): number => {
  const spring = designSpring({ settleTimeSec: 0.8, overshoot });
  const samples = sampleSpring(spring, { from: 0, to: 100, durationSec: 0.8, sampleRateHz: 480 });
  return Math.max(...samples.map((s) => s.value)) - 100;
};

test('spring design: overshoot ordering and target accuracy', () => {
  const none = designSpring({ settleTimeSec: 0.8, overshoot: 0 });
  const small = designSpring({ settleTimeSec: 0.8, overshoot: 0.05 });
  const large = designSpring({ settleTimeSec: 0.8, overshoot: 0.3 });
  assert.equal(none.regime, 'critically-damped');
  assert.equal(small.regime, 'underdamped');
  assert.ok(large.dampingRatio < small.dampingRatio);
  assert.ok(small.dampingRatio < none.dampingRatio);
  // Measured peak overshoot grows with the target and lands near it.
  assert.ok(peakOvershoot(0) <= 1e-6);
  assert.ok(Math.abs(peakOvershoot(0.05) - 5) < 1);
  assert.ok(Math.abs(peakOvershoot(0.3) - 30) < 3);
  assert.ok(peakOvershoot(0.3) > peakOvershoot(0.05));
});

test('spring classification covers under / critical / over', () => {
  assert.equal(classifyDampingRatio(0.4), 'underdamped');
  assert.equal(classifyDampingRatio(1), 'critically-damped');
  assert.equal(classifyDampingRatio(2.5), 'overdamped');
  assert.equal(analyzeSpring({ stiffness: 100, damping: 2, mass: 1 }).regime, 'underdamped');
  assert.equal(analyzeSpring({ stiffness: 100, damping: 20, mass: 1 }).regime, 'critically-damped');
  assert.equal(analyzeSpring({ stiffness: 100, damping: 60, mass: 1 }).regime, 'overdamped');
  const over = designSpring({ settleTimeSec: 1, dampingRatio: 2 });
  assert.equal(over.regime, 'overdamped');
  assert.equal(over.overshoot, 0);
});

test('designed springs settle within tolerance by the settle time', () => {
  for (const overshoot of [0, 0.1, 0.4]) {
    const spring = designSpring({ settleTimeSec: 0.6, overshoot, settleTolerance: 0.02 });
    const atSettle = springAt(spring, { from: 0, to: 100 }, 0.6);
    assert.ok(Math.abs(atSettle.value - 100) <= 2.01, `overshoot ${overshoot}: ${atSettle.value}`);
    const later = sampleSpring(spring, { from: 0, to: 100, durationSec: 1.8, sampleRateHz: 240 })
      .filter((s) => s.t >= 0.6);
    assert.ok(later.every((s) => Math.abs(s.value - 100) <= 2.01));
  }
  const overdamped = designSpring({ settleTimeSec: 1, dampingRatio: 2, settleTolerance: 0.02 });
  assert.ok(Math.abs(springAt(overdamped, { from: 0, to: 100 }, 1).value - 100) <= 2.01);
  // Heavier mass needs proportionally more stiffness for the same motion.
  const light = designSpring({ settleTimeSec: 0.5, overshoot: 0.1, mass: 1 });
  const heavy = designSpring({ settleTimeSec: 0.5, overshoot: 0.1, mass: 4 });
  assert.ok(Math.abs(heavy.stiffness / light.stiffness - 4) < 1e-9);
  assert.ok(Math.abs(heavy.damping / light.damping - 4) < 1e-9);
});

test('spring trajectory endpoints, initial velocity and determinism', () => {
  const spring = designSpring({ settleTimeSec: 0.5, overshoot: 0.15 });
  const samples = sampleSpring(spring, { from: 10, to: 90, durationSec: 1, sampleRateHz: 60 });
  assert.equal(samples[0].value, 10);
  assert.equal(samples[0].t, 0);
  assert.equal(samples[samples.length - 1].t, 1);
  assert.ok(Math.abs(samples[samples.length - 1].value - 90) < 0.5);
  assert.deepEqual(samples, sampleSpring(spring, { from: 10, to: 90, durationSec: 1, sampleRateHz: 60 }));
  const kicked = springAt(spring, { from: 0, to: 0, initialVelocity: 100 }, 0.05);
  assert.ok(kicked.value > 0);
});

test('follow-through chain lags the leader then catches up', () => {
  const leader = [
    ...Array.from({ length: 30 }, (_, i) => ({ x: i * 4, y: 0 })),
    ...Array.from({ length: 240 }, () => ({ x: 116, y: 0 })),
  ];
  const result = followThroughChain({ leaderPositions: leader, linkCount: 4 });
  assert.equal(result.frames.length, leader.length);
  assert.equal(result.frames[0].length, 4);
  // Mid-motion the tail trails well behind the leader; links order by lag.
  const mid = result.frames[20];
  assert.ok(mid[3].x < mid[0].x);
  assert.ok(mid[0].x < leader[20].x);
  assert.ok(result.maxLag > 10);
  // Once the leader holds still the whole chain settles onto it.
  assert.ok(result.finalLag < 0.5);
  assert.deepEqual(result, followThroughChain({ leaderPositions: leader, linkCount: 4 }));
});

test('pendulum period, swing bounds and settle detection', () => {
  const undamped = samplePendulum({ length: 1, initialAngleRad: 0.4, durationSec: 4, sampleRateHz: 240 });
  assert.ok(Math.abs(undamped.periodSec - 2 * Math.PI * Math.sqrt(1 / 9.81)) < 1e-9);
  assert.ok(Math.max(...undamped.samples.map((s) => Math.abs(s.angleRad))) <= 0.4001);
  assert.equal(undamped.settled, false);
  assert.equal(undamped.settleTimeSec, null);
  // Bob crosses straight-down roughly every half period.
  const firstCrossing = undamped.samples.find((s) => s.t > 0.1 && Math.abs(s.angleRad) < 0.01);
  assert.ok(firstCrossing && Math.abs(firstCrossing.t - undamped.periodSec / 4) < 0.05);

  const damped = samplePendulum({
    length: 1, initialAngleRad: 0.6, damping: 1.2, durationSec: 16, sampleRateHz: 120,
  });
  assert.equal(damped.settled, true);
  assert.ok(damped.settleTimeSec !== null && damped.settleTimeSec < 16);
  const after = damped.samples.filter((s) => s.t >= (damped.settleTimeSec ?? 0));
  assert.ok(after.every((s) => Math.abs(s.angleRad) <= 0.001 && Math.abs(s.angularVelocity) <= 0.001));
});

test('gravity drop bounces with restitution and settles on the floor', () => {
  const drop = sampleGravityDrop({ height: 5, restitution: 0.5, durationSec: 10, sampleRateHz: 240 });
  assert.ok(drop.bounceCount >= 3);
  assert.equal(drop.settled, true);
  assert.ok(drop.settleTimeSec !== null && drop.settleTimeSec < 10);
  // Apex heights shrink by restitution^2 each bounce.
  for (let i = 1; i < drop.bounceApexHeights.length; i++) {
    assert.ok(drop.bounceApexHeights[i] < drop.bounceApexHeights[i - 1]);
    assert.ok(Math.abs(drop.bounceApexHeights[i] / drop.bounceApexHeights[i - 1] - 0.25) < 1e-9);
  }
  assert.ok(Math.abs(drop.bounceApexHeights[0] - 1.25) < 1e-9);
  // Never below the floor; resting at height 0 after settling.
  assert.ok(drop.samples.every((s) => s.height >= 0));
  const resting = drop.samples.filter((s) => s.t >= (drop.settleTimeSec ?? 0));
  assert.ok(resting.every((s) => s.resting && s.height === 0 && s.velocity === 0));
  // First impact matches free-fall time sqrt(2h/g).
  assert.ok(Math.abs(drop.bounceTimesSec[0] - Math.sqrt((2 * 5) / 9.81)) < 1e-9);

  const dead = sampleGravityDrop({ height: 2, restitution: 0, durationSec: 3 });
  assert.equal(dead.bounceCount, 1);
  assert.equal(dead.settled, true);
  const bouncy = sampleGravityDrop({ height: 1, restitution: 0.95, durationSec: 1 });
  assert.equal(bouncy.settled, false);
});

test('squash-and-stretch preserves volume and grows with speed', () => {
  const rest = squashAndStretch({ velocity: { x: 0, y: 0 } });
  assert.equal(rest.alongMotion, 1);
  assert.equal(rest.perpendicular, 1);
  const slow = squashAndStretch({ velocity: { x: 100, y: 0 } });
  const fast = squashAndStretch({ velocity: { x: 300, y: 400 } });
  assert.ok(fast.amount > slow.amount && slow.amount > 0);
  assert.ok(fast.alongMotion > 1 && fast.perpendicular < 1);
  assert.ok(Math.abs(fast.alongMotion * fast.perpendicular - 1) < 1e-12);
  assert.ok(Math.abs(fast.speed - 500) < 1e-9);
  assert.ok(Math.abs(fast.angleRad - Math.atan2(400, 300)) < 1e-12);
  // Amount is bounded by maxStretch however fast the item moves.
  const extreme = squashAndStretch({ velocity: 1e9, maxStretch: 0.4 });
  assert.ok(extreme.amount <= 0.4);
  assert.ok(Math.abs(extreme.alongMotion * extreme.perpendicular - 1) < 1e-12);
  // Impact squash compresses along the axis and bulges across it.
  const impact = impactSquash({ velocity: { x: 0, y: -600 } });
  assert.ok(impact.alongMotion < 1 && impact.perpendicular > 1);
  assert.ok(Math.abs(impact.alongMotion * impact.perpendicular - 1) < 1e-12);
});

test('separation increases minimum distance and resolves overlaps', () => {
  const items = [
    { id: 'a', position: { x: 0, y: 0 }, radius: 10 },
    { id: 'b', position: { x: 6, y: 0 }, radius: 10 },
    { id: 'c', position: { x: 3, y: 5 }, radius: 10 },
    { id: 'd', position: { x: 100, y: 100 }, radius: 5 },
  ];
  const before = separateItems(items, { iterations: 1 });
  const result = separateItems(items);
  assert.equal(result.resolved, true);
  assert.ok(result.maxOverlap <= 1e-6);
  assert.ok((result.minPairDistance ?? 0) >= 15); // smallest pair is 10+5 radii
  assert.ok((result.minPairDistance ?? 0) > 6); // up from the initial 6
  assert.ok(before.iterationsUsed <= result.iterationsUsed);
  // Input is not mutated and ids survive.
  assert.deepEqual(items[0].position, { x: 0, y: 0 });
  assert.deepEqual(result.items.map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(result, separateItems(items));
});

test('separation handles coincident items, motion, gap and bounds', () => {
  const coincident = separateItems([
    { position: { x: 50, y: 50 }, radius: 8 },
    { position: { x: 50, y: 50 }, radius: 8 },
    { position: { x: 50, y: 50 }, radius: 8 },
  ]);
  assert.equal(coincident.resolved, true);
  assert.ok((coincident.minPairDistance ?? 0) >= 16 - 1e-6);

  const moving = separateItems(
    [
      { position: { x: 0, y: 0 }, velocity: { x: 10, y: 0 }, radius: 5 },
      { position: { x: 100, y: 0 }, radius: 5 },
    ],
    { dtSec: 1, minGap: 4 },
  );
  assert.ok(moving.items[0].position.x >= 10);

  const bounded = separateItems(
    [
      { position: { x: 2, y: 2 }, radius: 10 },
      { position: { x: 6, y: 6 }, radius: 10 },
      { position: { x: 98, y: 98 }, radius: 10 },
    ],
    { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } },
  );
  for (const item of bounded.items) {
    assert.ok(item.position.x >= 10 && item.position.x <= 90);
    assert.ok(item.position.y >= 10 && item.position.y <= 90);
  }
  assert.equal(separateItems([]).minPairDistance, null);
  assert.equal(separateItems([{ position: { x: 0, y: 0 }, radius: 1 }]).resolved, true);
});

test('bounds and NaN safety across the whole API', () => {
  const spring = designSpring({ settleTimeSec: NaN, overshoot: Infinity, mass: NaN });
  assert.ok([spring.stiffness, spring.damping, spring.mass, spring.dampingRatio].every(Number.isFinite));
  const samples = sampleSpring(
    { stiffness: NaN, damping: Infinity, mass: -5 },
    { from: NaN, to: Infinity, durationSec: NaN, sampleRateHz: NaN },
  );
  assert.ok(samples.length >= 2 && samples.length <= 10000);
  assert.ok(samples.every((s) => Number.isFinite(s.value) && Number.isFinite(s.velocity)));

  const chain = followThroughChain({
    leaderPositions: [{ x: NaN, y: Infinity }, { x: 10, y: 10 }],
    linkCount: 1e9,
    stiffness: NaN,
    dtSec: NaN,
  });
  assert.ok(chain.frames.every((f) => f.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))));
  assert.ok(chain.frames[0].length <= 64);

  const pendulum = samplePendulum({ length: NaN, initialAngleRad: NaN, durationSec: Infinity });
  assert.ok(pendulum.samples.every((s) => Number.isFinite(s.angleRad)));
  const drop = sampleGravityDrop({ height: NaN, restitution: 5, durationSec: NaN });
  assert.ok(drop.samples.every((s) => Number.isFinite(s.height) && s.height >= 0));

  const squash = squashAndStretch({ velocity: { x: NaN, y: Infinity }, referenceSpeed: 0 });
  assert.ok(Number.isFinite(squash.alongMotion) && Number.isFinite(squash.perpendicular));

  const separated = separateItems(
    [
      { position: { x: NaN, y: 0 }, radius: NaN },
      { position: { x: Infinity, y: NaN }, radius: -3 },
    ],
    { iterations: 1e9 },
  );
  assert.ok(separated.iterationsUsed <= 200);
  assert.ok(separated.items.every((i) => Number.isFinite(i.position.x) && Number.isFinite(i.position.y)));
});
