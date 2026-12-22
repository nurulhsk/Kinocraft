import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePulseScript, detectPulseLanguage } from './pulseAdvancedDirector';
import { directPulseScript } from './pulseSceneDirector';
import { planPulseEngineInstructions, validatePulseEnginePlan, executePulseEnginePlan } from './pulseEngineContract';

const heldOut = [
  'কেন নদীর পাড়ের গ্রামটা প্রতি বছর ডুবে যায়?',
  'কারণ বাঁধ ভেঙে ৬০ শতাংশ মাঠ পানিতে তলিয়ে গেছে।',
  'लेकिन किसान ने हार नहीं मानी, उसने फिर से फसल बोई।',
  'The farmer returned to the river village, and hope grew like a seed.',
  'Finally the village celebrated the harvest under a bright sun.',
];

test('language detection trilingual + mixed', () => {
  assert.equal(detectPulseLanguage('গ্রামে বৃষ্টি'), 'bengali');
  assert.equal(detectPulseLanguage('गाँव में बारिश'), 'hindi');
  assert.equal(detectPulseLanguage('rain in the village'), 'english');
  assert.equal(detectPulseLanguage('গ্রাম village'), 'mixed');
});

test('whole-video brain: journey, motifs, energy, retention, QC', () => {
  const brain = analyzePulseScript(directPulseScript(heldOut));
  assert.equal(brain.segments.length, heldOut.length);
  assert.equal(brain.wholeVideo.energyCurve.length, heldOut.length);
  assert.ok(brain.wholeVideo.hookStrength > 0.3);
  assert.ok(brain.segments[0].retentionBeat === 'hook');
  assert.ok(brain.segments.some(s => s.numbers.length > 0));
  assert.ok(brain.segments.every(s => s.confidence >= 0 && s.confidence <= 1));
  assert.ok(brain.segments.every(s => s.musicIntensity > 0));
  assert.equal(brain.wholeVideo.qc.checked, heldOut.length);
});

test('metaphor vs literal and emphasis are decided, not guessed by engines', () => {
  const brain = analyzePulseScript(directPulseScript([
    'Hope grew like a seed in the dark.',
    'The farmer harvested 40 percent more rice.',
  ]));
  assert.notEqual(brain.segments[0].literalness, 'literal');
  assert.equal(brain.segments[1].literalness, 'literal');
  assert.equal(brain.segments[1].captionEmphasis, 'number-pop');
});

test('ambiguous line: honest clarify, never invented subjects', () => {
  const plan = planPulseEngineInstructions(['It was that thing again.']);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  const brain = plan.brain.segments[0];
  if (brain.clarifyNeeded) {
    assert.ok(plan.instructions.every(i =>
      i.constraints.join(' ').includes('do not invent')));
  }
  assert.ok(brain.confidence < 0.8);
});

test('contract carries brain to every engine; execution still done', () => {
  const plan = planPulseEngineInstructions(heldOut);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  assert.ok(plan.instructions.every(i => (i.payload as any).brain));
  assert.ok(plan.instructions.every(i => (i.payload as any).brain.index === i.segmentIndex));
  const report = executePulseEnginePlan(plan);
  assert.ok(report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  // determinism + narration timing preserved
  assert.deepEqual(planPulseEngineInstructions(heldOut), plan);
  for (const d of plan.decisions) assert.ok(d.timing.endSec > d.timing.startSec);
});

test('edge cases: empty and single line do not crash', () => {
  assert.equal(analyzePulseScript([]).segments.length, 0);
  const one = planPulseEngineInstructions(['একটি গ্রাম।']);
  assert.deepEqual(validatePulseEnginePlan(one), []);
});
