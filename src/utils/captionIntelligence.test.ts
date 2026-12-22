import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousCaptions } from './captionIntelligence';

test('caption decisions bounded, timing window respected', () => {
  const d = directPulseScript([
    'In 2026 the village harvested 500 tonnes of rice.',
    'বৃষ্টি পড়ছে গ্রামের মাঠে নদীর ধারে।',
    'But hope returned with the morning light.',
  ]);
  const plan = planAutonomousCaptions(d, analyzePulseScript(d).segments);
  assert.equal(plan.segments.length, 3);
  for (const s of plan.segments) {
    assert.ok(s.chunks >= 1 && s.maxLines === 2);
    assert.ok(s.fontScale >= 0.8 && s.fontScale <= 1.12);
    assert.ok(s.outlineStrength >= 0.3 && s.outlineStrength <= 0.85);
  }
  assert.equal(plan.segments[0].style, 'number-pop');
});
