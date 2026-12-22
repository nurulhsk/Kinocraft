import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousType } from './typeIntelligence';

test('bounded kinetic type decisions, numbers count', () => {
  const d = directPulseScript(['500 tonnes of rice harvested.', 'Hope returns home.']);
  const plan = planAutonomousType(d, analyzePulseScript(d).segments);
  assert.equal(plan.segments[0].effect, 'counter');
  for (const s of plan.segments) {
    assert.ok(s.durationMs >= 350 && s.durationMs <= 900);
    assert.ok(s.emphasisScale <= 1.22);
    assert.ok(s.staggerMs >= 35 && s.staggerMs <= 95);
  }
});
