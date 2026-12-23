import test from 'node:test';
import assert from 'node:assert/strict';
import {readyPulseInstructions,defaultPulseEngineExecutors} from './pulseEngineContract';
import {
  planPulseEngineInstructions, validatePulseEnginePlan,
  executePulseEnginePlan, PULSE_ENGINE_IDS, resolvePulseEngineId,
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
    for (const engine of ['caption-studio', 'audio-engine', 'chroma-craft', 'camera-motion', 'motion-forge'] as const) {
      assert.ok(plan.instructions.some(i => i.segmentIndex === d.index && i.engine === engine), `${engine} seg ${d.index}`);
    }
  }
  // statistic line is evidence-led, not a staged scene
  const statPrimary = plan.instructions.find(i => i.segmentIndex === 1 && i.role === 'primary');
  assert.ok(['evidence', 'vector-forge'].includes(statPrimary!.engine));
  assert.equal(PULSE_ENGINE_IDS.length, 11);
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
  // one report entry per sub-module, not per instruction
  assert.equal(report.length, plan.instructions.reduce((n, i) => n + i.subTasks.length, 0));
  assert.ok(report.every(r => r.subModule.length > 0));
  assert.ok(report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  assert.ok(report.every(r => r.detail.length > 3));
  // audio sub-module order: master runs after music and foley
  const seg0Audio = report.filter(r => r.instructionId === 'seg0:audio-engine').map(r => r.subModule);
  assert.deepEqual(seg0Audio, ['vox-score', 'kineti-foley', 'audio-master']);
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
test('merge stage 1: merged engines carry sub-tasks, old ids are aliases', () => {
  const plan = planPulseEngineInstructions([
    'Imagine a farmer watching the river rise after heavy rain.',
    'But the flood destroyed 40 percent of the rice paddy in one night.',
    'The map of the country shows the border region flooded.',
  ]);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  const engines = new Set(plan.instructions.map(i => i.engine));
  for (const gone of ['vector-motion', 'scene-builder', 'data-motion', 'geo-motion', 'depth-motion', 'editorial-studio', 'motion-composer', 'physics-motion', 'particle-forge', 'vox-score', 'kineti-foley', 'audio-master']) {
    assert.ok(!engines.has(gone as never), gone);
  }
  const scene = plan.instructions.find(i => i.engine === 'scene-template');
  assert.deepEqual(scene!.subTasks.map(t => t.id), ['scene-builder', 'vector-motion']);
  const camera = plan.instructions.find(i => i.engine === 'camera-motion');
  assert.deepEqual(camera!.subTasks.map(t => t.id), ['camera-motion', 'depth-motion']);
  const evidence = plan.instructions.filter(i => i.engine === 'evidence');
  assert.ok(evidence.length > 0);
  for (const ins of evidence) {
    assert.equal(ins.subTasks.length, 1);
    assert.ok(['data-motion', 'geo-motion'].includes(ins.subTasks[0].id));
    assert.match(ins.subTasks[0].constraints.join(' '), /no invented data/);
  }
  const documentary = plan.instructions.filter(i => i.engine === 'documentary-studio');
  assert.ok(documentary.some(i => i.subTasks.some(t => t.id === 'editorial-studio')));
  assert.deepEqual(resolvePulseEngineId('editorial-studio'),
    { engine: 'documentary-studio', subModule: 'editorial-studio' });
  assert.deepEqual(resolvePulseEngineId('depth-motion'),
    { engine: 'camera-motion', subModule: 'depth-motion' });
  const report = executePulseEnginePlan(plan);
  assert.ok(report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  assert.ok(report.some(r => r.engine === 'scene-template' && r.subModule === 'vector-motion'));
  assert.ok(report.some(r => r.engine === 'camera-motion' && r.subModule === 'depth-motion'));
});
test('merge stage 2: MotionForge and audio engine, 11 engines total', () => {
  const plan = planPulseEngineInstructions(script);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  assert.equal(PULSE_ENGINE_IDS.length, 11);
  for (const d of plan.decisions) {
    const audio = plan.instructions.find(i => i.segmentIndex === d.index && i.engine === 'audio-engine');
    assert.deepEqual(audio!.subTasks.map(t => t.id), ['vox-score', 'kineti-foley', 'audio-master']);
    const motion = plan.instructions.find(i => i.segmentIndex === d.index && i.engine === 'motion-forge');
    assert.equal(motion!.subTasks[0].id, 'motion-composer');
  }
  // rain cue adds the particle sub-task; conflict/comparison adds physics
  const rain = plan.instructions.find(i => i.segmentIndex === 0 && i.engine === 'motion-forge');
  assert.ok(rain!.subTasks.some(t => t.id === 'particle-forge'));
  assert.deepEqual(resolvePulseEngineId('particle-forge'),
    { engine: 'motion-forge', subModule: 'particle-forge' });
  assert.deepEqual(resolvePulseEngineId('audio-master'),
    { engine: 'audio-engine', subModule: 'audio-master' });
  const report = executePulseEnginePlan(plan);
  assert.ok(report.every(r => r.status === 'done'), JSON.stringify(report.filter(r => r.status !== 'done')));
  assert.ok(report.some(r => r.engine === 'motion-forge' && r.subModule === 'particle-forge'));
  assert.ok(report.some(r => r.engine === 'audio-engine' && r.subModule === 'audio-master'));
  // master not last is rejected
  const broken = structuredClone(plan);
  const audio = broken.instructions.find(i => i.engine === 'audio-engine')!;
  audio.subTasks.reverse();
  assert.ok(validatePulseEnginePlan(broken).some(p => /audio-master/.test(p)));
});

test('a skipped dependent transitively blocks later instructions and readiness refuses the plan',()=>{
 const plan=planPulseEngineInstructions(['There is a quiet moment.']);
 assert.ok(plan.instructions.length>=3);
 const [first,second,third]=plan.instructions;
 first.dependsOn=[];second.dependsOn=[first.id];third.dependsOn=[second.id];
 const report=executePulseEnginePlan(plan,{scenes:[]},{
   ...defaultPulseEngineExecutors,[first.engine]:()=>{throw Error('native preflight failed');}
 });
 assert.ok(report.some(r=>r.instructionId===first.id&&r.status==='failed'));
 assert.ok(report.some(r=>r.instructionId===second.id));
 assert.ok(report.filter(r=>r.instructionId===second.id).every(r=>r.status==='skipped'));
 assert.ok(report.some(r=>r.instructionId===third.id));
 assert.ok(report.filter(r=>r.instructionId===third.id).every(r=>r.status==='skipped'));
 assert.throws(()=>readyPulseInstructions(plan,report),/could not prepare/);
});

test('Qwen planning drives engine selection when model ran', () => {
  const caps = ['Our new app launches today with a bold promise.',
    'A diver sinks toward the trench floor in darkness.'];
  const qwen = [
    { index: 0, meaning: 'launch', emotion: 'energy', intention: 'reveal',
      subject: 'app launch headline', action: 'appears', secondary: '', relation: '',
      setting: 'typographic stage', style: 'bold type', camera: 'locked' as const,
      engines: { vector: null, type: { headline: 'new app launches', effect: 'rise' },
        template: { layout: 'typographic' as const },
        renderer: { kind: 'typographic' as const, reason: 'launch' },
        camera: { move: 'locked' as const, reason: 'type moves' } } },
    { index: 1, meaning: 'descent', emotion: 'wonder', intention: 'statement',
      subject: 'diver with torch', action: 'sinks', secondary: 'the trench floor',
      relation: 'toward', setting: 'deep ocean', style: 'dark blue', camera: 'slide-down' as const,
      engines: { vector: { draw: 'diver sinking to trench floor', avoid: 'chart', background: 'place' as const },
        renderer: { kind: 'vector' as const, reason: 'place scene' },
        camera: { move: 'slide-down' as const, reason: 'descent' } } },
  ];
  const plan = planPulseEngineInstructions(caps, [4, 4], qwen);
  assert.deepEqual(validatePulseEnginePlan(plan), []);
  const primaries = [0, 1].map(i =>
    plan.instructions.find(x => x.segmentIndex === i && x.role === 'primary'));
  assert.equal(primaries[0]?.engine, 'type-motion');
  assert.equal(primaries[1]?.engine, 'vector-forge');
  assert.match(primaries[1]!.reason, /Qwen planned: diver with torch sinks toward the trench floor/);
  const cam0 = plan.instructions.find(x => x.segmentIndex === 0 && x.engine === 'camera-motion');
  assert.equal((cam0!.payload.camera as { move: string }).move, 'static-hold');
});
