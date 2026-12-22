import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planPulseEngineInstructions, validatePulseEnginePlan,
  executePulseEnginePlan, PULSE_ENGINE_IDS,
} from './pulseEngineContract';

const script = [
  'Imagine a farmer watching the river rise after heavy rain.',
  'But the flood destroyed 40 percent of the rice paddy in one night.',
  'फिर भी किसान ने हार नहीं मानी और नई फसल बोई।',
  'Finally hope returned, and the village celebrated the harvest.',
];

test('PulseCut instructs engines from the whole script, one primary per segment', () => {
  const plan = planPulseEngineInstructions(script);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  for (const d of plan.decisions) {
    const primary = plan.instructions.filter(i => i.segmentIndex === d.index && i.role === 'primary');
    assert.equal(primary.length, 1, `segment ${d.index}`);
    // always-on tracks are instructed every segment
    for (const engine of ['caption-studio', 'vox-score', 'kineti-foley', 'audio-master', 'chroma-craft', 'camera-motion', 'motion-composer'] as const) {
      assert.ok(plan.instructions.some(i => i.segmentIndex === d.index && i.engine === engine), `${engine} seg ${d.index}`);
    }
  }
  // statistic line is evidence-led, not a staged scene
  const statPrimary = plan.instructions.find(i => i.segmentIndex === 1 && i.role === 'primary');
  assert.ok(['data-motion', 'geo-motion', 'vector-forge'].includes(statPrimary!.engine));
});

test('every instruction is typed, timed, reasoned and falls back safely', () => {
  const plan = planPulseEngineInstructions(script);
  for (const ins of plan.instructions) {
    assert.ok(PULSE_ENGINE_IDS.includes(ins.engine));
    assert.ok(ins.timing.endSec > ins.timing.startSec, ins.id);
    assert.ok(ins.reason.length > 3, ins.id);
    assert.equal(ins.fallback, 'preserve-existing');
    for (const dep of ins.dependsOn) assert.ok(plan.instructions.some(i => i.id === dep), dep);
  }
  const forge = plan.instructions.filter(i => i.engine === 'vector-forge');
  for (const ins of forge) {
    assert.match(ins.constraints.join(' '), /no speech bubbles/);
    assert.match(ins.constraints.join(' '), /flat Illustrator-style/);
    assert.notEqual(ins.payload.presentation, 'speech-bubble');
  }
});

test('engines execute independently and report back; failures are contained', () => {
  const plan = planPulseEngineInstructions(script);
  const report = executePulseEnginePlan(plan);
  assert.equal(report.length, plan.instructions.length);
  assert.ok(report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  assert.ok(report.every(r => r.detail.length > 3));
  // dependency order: audio-master runs after vox-score and kineti-foley
  const order = report.map(r => r.instructionId);
  assert.ok(order.indexOf('seg0:audio-master') > order.indexOf('seg0:vox-score'));
  assert.ok(order.indexOf('seg0:audio-master') > order.indexOf('seg0:kineti-foley'));
});

test('a broken engine never breaks the plan', async () => {
  const { defaultPulseEngineExecutors } = await import('./pulseEngineContract');
  const plan = planPulseEngineInstructions(script);
  const report = executePulseEnginePlan(plan, { scenes: [] }, {
    ...defaultPulseEngineExecutors,
    'chroma-craft': () => { throw new Error('grade exploded'); },
  });
  const failed = report.filter(r => r.status === 'failed');
  assert.ok(failed.length > 0 && failed.every(r => r.engine === 'chroma-craft'));
  assert.ok(report.some(r => r.status === 'done'));
});

test('deterministic: same script, same plan', () => {
  assert.deepEqual(planPulseEngineInstructions(script), planPulseEngineInstructions(script));
});
