import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousSceneTemplate } from './sceneTemplateIntelligence';

test('bounded template setting decisions', () => {
  const d = directPulseScript(['A farmer in the village field.', 'Rain over the river and trees.']);
  const plan = planAutonomousSceneTemplate(d, analyzePulseScript(d).segments);
  for (const s of plan.segments) {
    assert.ok(s.partBudget >= 3 && s.partBudget <= 12);
    assert.ok(s.density >= 0.2 && s.density <= 0.85);
    assert.equal(s.layers.length, 3);
  }
});
