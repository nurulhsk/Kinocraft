import test from 'node:test';
import assert from 'node:assert/strict';
import {planPulseEngineInstructions,validatePulseEnginePlan,validatePulseOperationSchedule,executePulseEnginePlan,PULSE_ENGINE_IDS,resolvePulseEngineId,translateLegacyPulseEnginePlan,type LegacyPulseEnginePlan} from './pulseEngineContract';
import {PULSE_OPERATIONS,ownerOf} from './pulseOperationOwnership';
const script=['Imagine a farmer watching the river rise after heavy rain.','But the flood destroyed 40 percent of the rice paddy in one night.','फिर भी किसान ने हार नहीं मानी और नई फसल बोई।','Finally hope returned, and the village celebrated the harvest.'];
test('unified PulseCut planner owns internal operations, exactly one primary and four canonical owners',()=>{
 const plan=planPulseEngineInstructions(script);
 assert.equal(plan.version,2);assert.deepEqual(validatePulseEnginePlan(plan),[]);
 assert.deepEqual(PULSE_ENGINE_IDS,['pulsecut','vector-forge','vox-score','kineti-foley']);
 for(const d of plan.decisions){
  const instructions=plan.instructions.filter(i=>i.segmentIndex===d.index);
  assert.equal(instructions.filter(i=>i.role==='primary').length,1);
  for(const op of ['captions','audio-mix','color-grade','camera-framing','layer-motion','music-source','foley-source'])assert.ok(instructions.some(i=>i.operation===op),op);
  assert.equal(new Set(instructions.map(i=>i.operation)).size,instructions.length);
 }
 assert.ok(['evidence','vector-illustration'].includes(plan.instructions.find(i=>i.segmentIndex===1&&i.role==='primary')!.operation));
});
test('every canonical instruction is owner-correct, timed, reasoned and falls back safely',()=>{
 const plan=planPulseEngineInstructions(script);
 for(const ins of plan.instructions){
  assert.equal(ins.engine,ownerOf(ins.operation));assert.ok(ins.timing.endSec>ins.timing.startSec,ins.id);
  assert.ok(ins.reason.length>3,ins.id);assert.equal(ins.fallback,'preserve-existing');
  for(const dep of ins.dependsOn)assert.ok(plan.instructions.some(i=>i.id===dep),dep);
 }
 for(const ins of plan.instructions.filter(i=>i.operation==='vector-illustration')){
  assert.match(ins.constraints.join(' '),/no speech bubbles/);assert.match(ins.constraints.join(' '),/flat Illustrator-style/);
  assert.notEqual(ins.payload.presentation,'speech-bubble');assert.equal(ins.engine,'vector-forge');
 }
});
test('schedule validation is explicitly preflight, with score and Foley before PulseCut master',()=>{
 const plan=planPulseEngineInstructions(script),report=validatePulseOperationSchedule(plan);
 assert.equal(report.length,plan.instructions.reduce((n,i)=>n+i.subTasks.length,0));
 assert.ok(report.every(r=>r.subModule.length>0&&r.status==='done'&&r.stage==='planning'&&r.detail.includes('actual output not yet applied')));
 assert.deepEqual(report.filter(r=>r.segmentIndex===0&&['music-source','foley-source','audio-mix'].includes(r.operation)).map(r=>[r.engine,r.subModule]),[
  ['vox-score','vox-score'],['kineti-foley','kineti-foley'],['pulsecut','audio-master']]);
});
test('a failed validation does not stop unrelated internal operations; dependency failure is contained',()=>{
 const plan=planPulseEngineInstructions(script),report=validatePulseOperationSchedule(plan,{scenes:[]},{'color-grade':()=>{throw Error('grade exploded');},'music-source':()=>{throw Error('score unavailable');}});
 assert.ok(report.some(r=>r.status==='failed'&&r.engine==='pulsecut'&&r.operation==='color-grade'));
 assert.ok(report.some(r=>r.status==='skipped'&&r.operation==='audio-mix'));
 assert.ok(report.some(r=>r.status==='done'&&r.operation==='captions'));
});
test('deterministic and complete capability groups with literal evidence, camera, motion and documentary guards',()=>{
 const plan=planPulseEngineInstructions([script[0],script[1],'The map of the country shows the border region flooded.']);
 assert.deepEqual(plan,planPulseEngineInstructions([script[0],script[1],'The map of the country shows the border region flooded.']));
 assert.deepEqual(validatePulseEnginePlan(plan),[]);
 const scene=plan.instructions.find(i=>i.operation==='scene-composition')!;
 assert.deepEqual(scene.subTasks.map(t=>t.id),['scene-builder','vector-motion']);assert.equal(scene.engine,'pulsecut');
 const camera=plan.instructions.find(i=>i.operation==='camera-framing')!;
 assert.deepEqual(camera.subTasks.map(t=>t.id),['camera-motion','depth-motion']);
 const evidence=plan.instructions.filter(i=>i.operation==='evidence');assert.ok(evidence.length>0);
 for(const ins of evidence){assert.equal(ins.engine,'pulsecut');assert.equal(ins.subTasks.length,1);assert.ok(['data-motion','geo-motion'].includes(ins.subTasks[0].id));assert.match(ins.subTasks[0].constraints.join(' '),/no invented data/);}
 assert.ok(plan.instructions.filter(i=>i.operation==='documentary').some(i=>i.subTasks.some(t=>t.id==='editorial-studio')));
 const report=executePulseEnginePlan(plan);assert.ok(report.every(r=>r.status==='done'));
 assert.ok(report.some(r=>r.operation==='scene-composition'&&r.subModule==='vector-motion'));
 assert.ok(report.some(r=>r.operation==='camera-framing'&&r.subModule==='depth-motion'));
});
test('affirmed atmosphere only, separate source ownership, mix last and wrong owners rejected',()=>{
 const plan=planPulseEngineInstructions(script);
 for(const d of plan.decisions){
  const mix=plan.instructions.find(i=>i.segmentIndex===d.index&&i.operation==='audio-mix')!;
  assert.deepEqual(mix.subTasks.map(t=>t.id),['audio-master']);
  assert.deepEqual(mix.dependsOn,[`seg${d.index}:music-source`,`seg${d.index}:foley-source`]);
  assert.equal(plan.instructions.find(i=>i.segmentIndex===d.index&&i.operation==='layer-motion')!.subTasks[0].id,'motion-composer');
 }
 assert.ok(!plan.instructions.find(i=>i.segmentIndex===0&&i.operation==='layer-motion')!.subTasks.some(t=>t.id==='particle-forge'));
 const active=planPulseEngineInstructions(['Rain is falling over the village.']);
 assert.deepEqual(validatePulseEnginePlan(active),[]);
 assert.ok(active.instructions.find(i=>i.operation==='layer-motion')!.subTasks.some(t=>t.id==='particle-forge'));
 assert.ok(executePulseEnginePlan(active).some(r=>r.operation==='layer-motion'&&r.subModule==='particle-forge'&&r.status==='done'));
 const bad=structuredClone(plan);bad.instructions.find(i=>i.operation==='audio-mix')!.dependsOn=[];
 assert.ok(validatePulseEnginePlan(bad).some(p=>/audio-master/.test(p)));
 const wrong=structuredClone(plan);wrong.instructions.find(i=>i.operation==='captions')!.engine='vector-forge';
 assert.ok(validatePulseEnginePlan(wrong).some(p=>/mismatched owner/.test(p)));
});
test('legacy v1 plan and aliases translate once at boundary, with same operations and intact audio order',()=>{
 const p=planPulseEngineInstructions(script.slice(0,1));
 const old=p.instructions.filter(i=>i.operation!=='music-source'&&i.operation!=='foley-source').map(i=>{
  const {operation,engine,...rest}=i;
  const legacy=PULSE_OPERATIONS[operation].legacy;
  const remap=(dep:string)=>{const match=p.instructions.find(t=>t.id===dep)!;return `seg${match.segmentIndex}:${PULSE_OPERATIONS[match.operation].legacy}`;};
  return {...rest,id:`seg${i.segmentIndex}:${legacy}`,engine:legacy,
   dependsOn:operation==='audio-mix'?[]:rest.dependsOn.map(remap),
   subTasks:operation==='audio-mix'?['music-source','foley-source','audio-mix'].flatMap(op=>p.instructions.find(t=>t.operation===op)!.subTasks):rest.subTasks};
 });
 const legacy:LegacyPulseEnginePlan={version:1,decisions:p.decisions,brain:p.brain,instructions:old};
 const translated=translateLegacyPulseEnginePlan(legacy)!;
 assert.deepEqual(validatePulseEnginePlan(legacy),[]);
 assert.deepEqual(translated.instructions.map(i=>[i.id,i.engine,i.operation,i.subTasks.map(s=>s.id)]),p.instructions.map(i=>[i.id,i.engine,i.operation,i.subTasks.map(s=>s.id)]));
 assert.deepEqual(validatePulseOperationSchedule(legacy).map(r=>[r.engine,r.operation,r.subModule]),validatePulseOperationSchedule(p).map(r=>[r.engine,r.operation,r.subModule]));
 assert.deepEqual(resolvePulseEngineId('editorial-studio'),{engine:'pulsecut',operation:'documentary',subModule:'editorial-studio'});
 assert.deepEqual(resolvePulseEngineId('depth-motion'),{engine:'pulsecut',operation:'camera-framing',subModule:'depth-motion'});
 assert.deepEqual(resolvePulseEngineId('particle-forge'),{engine:'pulsecut',operation:'layer-motion',subModule:'particle-forge'});
 assert.deepEqual(resolvePulseEngineId('audio-master'),{engine:'pulsecut',operation:'audio-mix',subModule:'audio-master'});
 assert.deepEqual(resolvePulseEngineId('VoxCore'),{engine:'vox-score',operation:'music-source',subModule:'vox-score'});
});
