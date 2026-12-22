import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousEvidence } from './evidenceIntelligence';

test('evidence only from literal numbers/places, nothing invented', () => {
  const d = directPulseScript([
    'The village harvested 500 tonnes in 2026.',
    'A quiet morning with no figures at all.',
  ]);
  const plan = planAutonomousEvidence(d, analyzePulseScript(d).segments);
  assert.notEqual(plan.segments[0].kind, 'none');
  assert.ok(plan.segments[0].literalNumbers.length >= 1);
  assert.equal(plan.segments[1].kind, 'none');
  assert.deepEqual(plan.segments[1].literalNumbers, []);
});
