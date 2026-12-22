import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousAssets } from './assetVaultIntelligence';

test('approved-only asset plans with preserve fallback', () => {
  const d = directPulseScript(['A quiet abstract feeling remains.']);
  const plan = planAutonomousAssets(d, analyzePulseScript(d).segments);
  assert.equal(plan.segments[0].requireApproved, true);
  assert.equal(plan.segments[0].fallback, 'preserve-existing');
});
