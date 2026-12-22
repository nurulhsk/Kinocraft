import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directPulseScript } from './pulseSceneDirector';
import { analyzePulseScript } from './pulseAdvancedDirector';
import { planAutonomousCamera } from './cameraIntelligence';

test('bounded caption-safe camera decisions', () => {
  const d = directPulseScript([
    'A farmer walks through the green field at dawn.',
    'Then danger came and the river rose over the village!',
    'But hope returned with the morning light.',
  ]);
  const plan = planAutonomousCamera(d, analyzePulseScript(d).segments);
  assert.equal(plan.segments.length, 3);
  for (const s of plan.segments) {
    assert.ok(s.fromZoom >= 1 && s.toZoom <= 2.4);
    assert.ok(Math.abs(s.toZoom - s.fromZoom) <= 0.45);
    assert.ok(s.targetY <= 62, 'subject above caption band');
    assert.ok(s.handheld <= 0.4);
    assert.ok(s.maxPanSpeedPctPerSec <= 14);
  }
});
