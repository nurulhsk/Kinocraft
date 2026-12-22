import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousMotion } from './motionForgeIntelligence';

const planFor = (c: string[]) => {
  const d = directPulseScript(c);
  return planAutonomousMotion(d, analyzePulseScript(d).segments);
};

test('bounded professional motion decisions per segment', () => {
  const plan = planFor([
    'A farmer walks through the green field at dawn.',
    'Then danger came and the river rose over the village!',
    'But hope returned with the morning light.',
  ]);
  assert.equal(plan.segments.length, 3);
  for (const s of plan.segments) {
    assert.ok(s.entranceMs >= 300 && s.entranceMs <= 800);
    assert.ok(s.overshoot >= 0 && s.overshoot <= 0.18);
    assert.ok(s.staggerMs >= 45 && s.staggerMs <= 120);
    assert.ok(s.physicsAmplitude <= 20);
    assert.equal(s.reducedMotionSafe, true);
  }
});

test('entrances vary across consecutive segments', () => {
  const plan = planFor(Array.from({ length: 6 }, (_, i) => `The village field scene number ${i} continues calmly.`));
  for (let i = 2; i < plan.segments.length; i++) {
    const trio = [plan.segments[i - 2].entrance, plan.segments[i - 1].entrance, plan.segments[i].entrance];
    assert.ok(!(trio[0] === trio[1] && trio[1] === trio[2]), `same entrance 3x at ${i}`);
  }
});

test('particle hint carries bounded intensity', () => {
  const d = directPulseScript(['Rain falls over the field.']);
  const plan = planAutonomousMotion(d, analyzePulseScript(d).segments, ['rain']);
  assert.equal(plan.segments[0].particles, 'rain');
  assert.ok(plan.segments[0].particleIntensity > 0 && plan.segments[0].particleIntensity <= 0.9);
});
