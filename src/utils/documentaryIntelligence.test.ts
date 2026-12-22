import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousDocumentary } from './documentaryIntelligence';

test('documentary treatments from literal cues only', () => {
  const d = directPulseScript(['The farmer said "we need rain this year".', 'A quiet field.']);
  const plan = planAutonomousDocumentary(d, analyzePulseScript(d).segments);
  assert.equal(plan.segments[0].treatment, 'quote-card');
  for (const s of plan.segments) assert.ok(s.revealPacingSec >= 1.2 && s.revealPacingSec <= 4);
});
