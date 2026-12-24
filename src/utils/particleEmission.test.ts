import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_TIER_CAPS,
  decidePerformanceBudget,
  decidePreset,
  evaluateLifeCurve,
  fadeEnvelope,
  makeLifeCurve,
  planEmission,
  sampleParticles,
  type DeviceTier,
} from './particleEmission';

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

test('sampling is deterministic per seed and changes with the seed', () => {
  const plan = planEmission({ kind: 'dust', seed: 42, maxParticles: 80 });
  assert.deepEqual(plan, planEmission({ kind: 'dust', seed: 42, maxParticles: 80 }));
  assert.deepEqual(sampleParticles(plan, 3.25), sampleParticles(plan, 3.25));
  const other = planEmission({ kind: 'dust', seed: 43, maxParticles: 80 });
  assert.notDeepEqual(sampleParticles(plan, 3.25), sampleParticles(other, 3.25));
  // Scrubbing away and back reproduces the frame exactly.
  sampleParticles(plan, 9);
  assert.deepEqual(sampleParticles(plan, 3.25), sampleParticles(plan, 3.25));
});

test('budget orders low < medium < high and respects tier caps', () => {
  const tiers: DeviceTier[] = ['low', 'medium', 'high'];
  for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
    const counts = tiers.map(
      (deviceTier) => decidePerformanceBudget({ canvasWidth: w, canvasHeight: h, deviceTier }).recommendedCount,
    );
    assert.ok(counts[0]! < counts[1]! && counts[1]! < counts[2]!, `${w}x${h}: ${counts}`);
    counts.forEach((count, i) => assert.ok(count <= DEVICE_TIER_CAPS[tiers[i]!]));
  }
  // However large the canvas, a low-end device stays at its smooth cap.
  const huge = decidePerformanceBudget({ canvasWidth: 7680, canvasHeight: 4320, deviceTier: 'low' });
  assert.equal(huge.recommendedCount, DEVICE_TIER_CAPS.low);
  assert.equal(huge.cappedBy, 'tier-cap');
  // Bigger canvas, more particles (until the cap).
  const small = decidePerformanceBudget({ canvasWidth: 640, canvasHeight: 360, deviceTier: 'high' });
  const large = decidePerformanceBudget({ canvasWidth: 1920, canvasHeight: 1080, deviceTier: 'high' });
  assert.ok(large.recommendedCount > small.recommendedCount);
  // A caller request caps the budget; expensive kinds get fewer particles.
  const requested = decidePerformanceBudget({ canvasWidth: 1920, canvasHeight: 1080, deviceTier: 'high', requestedCount: 25 });
  assert.equal(requested.recommendedCount, 25);
  assert.equal(requested.cappedBy, 'request');
  const dust = decidePerformanceBudget({ canvasWidth: 1280, canvasHeight: 720, deviceTier: 'medium', kind: 'dust' });
  const network = decidePerformanceBudget({ canvasWidth: 1280, canvasHeight: 720, deviceTier: 'medium', kind: 'network' });
  assert.ok(network.recommendedCount < dust.recommendedCount);
  // Invalid dimensions still yield a finite, usable budget.
  const invalid = decidePerformanceBudget({ canvasWidth: NaN, canvasHeight: -5, deviceTier: 'low' });
  assert.ok(Number.isFinite(invalid.recommendedCount) && invalid.recommendedCount > 0);
});

test('life curves hit their endpoints and peak', () => {
  const curve = makeLifeCurve(0.3, 1.2, 0.5, 0.4);
  assert.equal(evaluateLifeCurve(curve, 0), 0.3);
  assert.equal(evaluateLifeCurve(curve, 1), 0.5);
  assert.equal(evaluateLifeCurve(curve, 0.4), 1.2);
  assert.equal(evaluateLifeCurve(curve, -1), 0.3);
  assert.equal(evaluateLifeCurve(curve, 2), 0.5);
  const rising = evaluateLifeCurve(curve, 0.2);
  assert.ok(rising > 0.3 && rising < 1.2);
  // Plan curves are sampled into size/opacity within sane bounds.
  const plan = planEmission({ kind: 'smoke', seed: 7, maxParticles: 60 });
  for (const p of sampleParticles(plan, 5)) {
    assert.ok(p.size > 0 && p.opacity >= 0 && p.opacity <= 1);
    assert.ok(p.lifeFraction >= 0 && p.lifeFraction < 1);
  }
});

test('fade envelope is zero at both ends of life so particles never pop', () => {
  assert.equal(fadeEnvelope(0, 0.2, 0.3), 0);
  assert.equal(fadeEnvelope(1, 0.2, 0.3), 0);
  assert.equal(fadeEnvelope(0.5, 0.2, 0.3), 1);
  let previous = 0;
  for (let u = 0; u <= 0.2; u += 0.01) {
    const value = fadeEnvelope(u, 0.2, 0.3);
    assert.ok(value >= previous, 'fade-in is monotonic');
    previous = value;
  }
  // No opacity jump between neighbouring frames anywhere in a burst's life.
  const plan = planEmission({ kind: 'burst', seed: 3, maxParticles: 60, energy: 0.8 });
  let last = new Map<number, number>();
  for (let t = 0; t < plan.lifetimeSeconds; t += 1 / 60) {
    for (const p of sampleParticles(plan, t)) {
      const before = last.get(p.index);
      if (before !== undefined) assert.ok(Math.abs(p.opacity - before) < 0.2, `pop at t=${t}`);
      last.set(p.index, p.opacity);
    }
  }
  // A pre-warmed continuous effect fades in from fully transparent at t=0,
  // and fades out before a known scene end.
  const dust = planEmission({ kind: 'dust', seed: 5, maxParticles: 80 });
  assert.ok(sampleParticles(dust, 0).every((p) => p.opacity === 0));
  assert.ok(sampleParticles(dust, 4).some((p) => p.opacity > 0.1));
  assert.ok(sampleParticles(dust, 10, { sceneDurationSeconds: 10 }).every((p) => p.opacity === 0));
  // A burst still alive at a known scene end fades out too, instead of
  // cutting out at full opacity when the scene ends mid-burst.
  const burstPlan = planEmission({ kind: 'burst', seed: 3, maxParticles: 60, energy: 0.8 });
  assert.ok(sampleParticles(burstPlan, 0.5).some((p) => p.opacity > 0.5));
  assert.ok(
    sampleParticles(burstPlan, 0.5, { sceneDurationSeconds: 0.5 }).every((p) => p.opacity === 0),
  );
  // The fade is bounded by the scene length: mid-scene the burst is
  // still near full strength, not dimmed from the start.
  assert.ok(
    sampleParticles(burstPlan, 0.25, { sceneDurationSeconds: 0.5 }).some((p) => p.opacity > 0.5),
  );
  const lastFrame = sampleParticles(burstPlan, 0.5 - 1 / 60, { sceneDurationSeconds: 0.5 });
  assert.ok(lastFrame.every((p) => p.opacity < 0.02), 'no pop on the final frame');
  // Without a known scene end, burst opacity is untouched.
  assert.deepEqual(
    sampleParticles(burstPlan, 0.5, {}),
    sampleParticles(burstPlan, 0.5),
  );
});

test('reported velocity is the velocity of the reported position, turbulence included', () => {
  for (const kind of ['smoke', 'snow', 'dust', 'bubbles'] as const) {
    const plan = planEmission({ kind, seed: 7, maxParticles: 60 });
    const t = 3;
    const dt = 1 / 240;
    const before = new Map(sampleParticles(plan, t).map((p) => [p.index, p]));
    for (const after of sampleParticles(plan, t + dt)) {
      const p = before.get(after.index);
      if (!p || p.cycle !== after.cycle) continue;
      const fdVx = (after.x - p.x) / dt;
      const fdVy = (after.y - p.y) / dt;
      assert.ok(
        Math.hypot(fdVx - p.vx, fdVy - p.vy) < 0.005,
        `${kind} #${p.index}: v=(${p.vx},${p.vy}) fd=(${fdVx},${fdVy})`,
      );
    }
  }
});

test('emission plans are internally consistent for continuous and burst modes', () => {
  const continuous = planEmission({ kind: 'snow', seed: 1, maxParticles: 100, energy: 0.9 });
  assert.equal(continuous.mode, 'continuous');
  assert.ok(continuous.ratePerSecond * continuous.lifetimeSeconds <= continuous.maxParticles + 1e-9);
  assert.ok(continuous.slotCount <= continuous.maxParticles);
  assert.ok(sampleParticles(continuous, 6).length <= continuous.maxParticles);

  const burst = planEmission({ kind: 'burst', seed: 1, maxParticles: 100, energy: 0.9 });
  assert.equal(burst.mode, 'burst');
  assert.ok(burst.burstCount <= burst.maxParticles);
  assert.ok(burst.burstIntervalSeconds >= burst.lifetimeSeconds);
  assert.ok(sampleParticles(burst, 0.4).length <= burst.burstCount);
  // Between bursts the field is empty rather than holding stale particles.
  const gapTime = burst.lifetimeSeconds + (burst.burstIntervalSeconds - burst.lifetimeSeconds) / 2;
  if (gapTime < burst.burstIntervalSeconds) assert.equal(sampleParticles(burst, gapTime).length, 0);

  // Higher energy emits faster.
  const calm = planEmission({ kind: 'embers', seed: 1, maxParticles: 100, energy: 0.1 });
  const intense = planEmission({ kind: 'embers', seed: 1, maxParticles: 100, energy: 0.95 });
  assert.ok(intense.ratePerSecond > calm.ratePerSecond);
  assert.ok(intense.initialSpeed > calm.initialSpeed);
});

test('forces move particles in their direction; drag slows them', () => {
  const base = { kind: 'dust' as const, seed: 11, maxParticles: 60, energy: 0.5 };
  const still = { gravity: { x: 0, y: 0 }, wind: { x: 0, y: 0 }, drag: 0.4, turbulence: 0 };
  const at = (forces: typeof still) =>
    sampleParticles(planEmission({ ...base, forces }), 6);

  const neutral = at(still);
  const gravityDown = at({ ...still, gravity: { x: 0, y: 0.08 } });
  const gravityUp = at({ ...still, gravity: { x: 0, y: -0.08 } });
  assert.ok(mean(gravityDown.map((p) => p.y)) > mean(neutral.map((p) => p.y)));
  assert.ok(mean(gravityUp.map((p) => p.y)) < mean(neutral.map((p) => p.y)));
  assert.ok(mean(gravityDown.map((p) => p.vy)) > mean(gravityUp.map((p) => p.vy)));

  const windRight = at({ ...still, wind: { x: 0.08, y: 0 } });
  const windLeft = at({ ...still, wind: { x: -0.08, y: 0 } });
  assert.ok(mean(windRight.map((p) => p.x)) > mean(neutral.map((p) => p.x)));
  assert.ok(mean(windLeft.map((p) => p.x)) < mean(neutral.map((p) => p.x)));

  // Same burst, more drag: particles travel less far from the emitter.
  const burstBase = {
    kind: 'burst' as const, seed: 9, maxParticles: 80, energy: 0.8, lifetimeSeconds: 2,
    forces: { gravity: { x: 0, y: 0 }, wind: { x: 0, y: 0 }, turbulence: 0 },
  };
  const travel = (drag: number) =>
    mean(sampleParticles(planEmission({ ...burstBase, forces: { ...burstBase.forces, drag } }), 0.8)
      .map((p) => Math.hypot(p.x - 0.5, p.y - 0.55)));
  assert.ok(travel(0) > travel(2.5));

  // Turbulence perturbs positions but stays bounded and finite.
  const turbulent = at({ ...still, turbulence: 0.05 });
  assert.notDeepEqual(turbulent.map((p) => p.x), neutral.map((p) => p.x));
  assert.ok(turbulent.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('preset decision follows mood and energy within the device budget', () => {
  assert.equal(decidePreset({ mood: 'melancholy', energy: 0.9 }).kind, 'rain');
  assert.equal(decidePreset({ mood: 'melancholy', energy: 0.2 }).kind, 'snow');
  assert.equal(decidePreset({ mood: 'celebration', energy: 0.9 }).kind, 'burst');
  assert.equal(decidePreset({ mood: 'celebration', energy: 0.9 }).plan.mode, 'burst');
  assert.equal(decidePreset({ mood: 'tech', energy: 0.2 }).kind, 'network');
  assert.equal(decidePreset({ mood: 'calm', energy: 0.2 }).kind, 'dust');

  const lowTier = decidePreset({ mood: 'joyful', energy: 0.8, deviceTier: 'low' });
  const highTier = decidePreset({ mood: 'joyful', energy: 0.8, deviceTier: 'high' });
  assert.ok(lowTier.plan.slotCount < highTier.plan.slotCount);
  assert.ok(lowTier.plan.slotCount <= DEVICE_TIER_CAPS.low);
  // Settings stay compatible with particleForge's normalizeParticles caps.
  assert.ok(highTier.settings.count >= 1 && highTier.settings.count <= 300);
  assert.equal(highTier.settings.kind, highTier.kind);
  assert.ok(highTier.rationale.length > 0);

  // Energy scales the chosen preset up.
  const quiet = decidePreset({ mood: 'dramatic', energy: 0.6, deviceTier: 'high' });
  const loud = decidePreset({ mood: 'dramatic', energy: 1, deviceTier: 'high' });
  assert.equal(quiet.kind, loud.kind);
  assert.ok(loud.plan.ratePerSecond > quiet.plan.ratePerSecond);
  assert.ok(loud.settings.speed > quiet.settings.speed);
});
