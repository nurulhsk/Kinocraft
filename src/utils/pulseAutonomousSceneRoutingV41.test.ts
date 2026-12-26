import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseContextActionMotion} from './pulseContextActionMotion';
import {applySemanticMotion} from './semanticObjectMotion';
import {applyPulseFilmStyle} from './pulseFilmStyle';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {applyPulseSourceShotFraming} from './pulseSourceShotFraming';
import {planOceanDocumentaryShot} from './oceanDocumentaryShots';
import {directOceanDepthScene} from './oceanDepthDirector';
import {planSourceBoundContext} from './sourceBoundContextComposition';
const catalog=getBuiltInAssetCatalog();
const scene=(caption:string,i=0):Scene=>({id:'v41-'+i,title:caption,caption,duration:5,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]});
const live=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.opacity>.01);
const source=[
 'A train reaches the station.',
 'A bicycle waits beside the road.',
 'A boat floats by a dock.',
 'শহরের রাস্তায় একটি সাইকেল চলছে।',
 'नदी में नाव तैरती है।',
 'The water treatment plant filters dirty water.',
 'Solar: 40 percent versus Wind: 60 percent',
 'Map of India and Japan',
 'According to Example Report, rainfall increased.',
 'A tiny red bicycle stands alone.',
];
const cues=source.map((text,i)=>({text,startSec:i*5,endSec:(i+1)*5}));
for(const ratio of ['16:9','9:16'] as const)test('source-grounded routing, editable context and motion on actual final voiceover path '+ratio,()=>{
 const r=executePulsePlan([source.map(scene),catalog,[],[],ratio,cues],false,undefined,true);
 const edited=directOfflineEditorialScenes(r.scenes,ratio);
 assert.equal(edited.quality.ok,true,edited.quality.issues.join(';'));
 const timed=finalizeSemanticVoiceover(edited.scenes,cues);
 const action=applyPulseContextActionMotion(timed);
 const final=applyPulseFilmStyle(applySemanticMotion(action.scenes),'auto').scenes;
 assertGeneratedScenes(final,source.length*5,cues);
 assert.deepEqual(final.map(s=>s.caption),source);
 const labels=(i:number)=>live(final[i]).map(e=>e.label);
 assert.ok(labels(0).includes('PulseCut context · railway station buildings'));
 assert.ok(labels(0).includes('PulseCut context · railway ballast and track'));
 assert.ok(labels(1).includes('PulseCut context · street road surface'));
 assert.ok(labels(2).includes('PulseCut context · dock structure'));
 assert.ok(labels(2).includes('PulseCut context · dock water surface'));
 const actor=(i:number,n:string)=>live(final[i]).find(e=>e.label==='PulseCut context · '+n)!;
 assert.ok(actor(0,'train').motionTracks?.x?.length);
 assert.ok(!actor(1,'bicycle').motionTracks?.x,'waits remains static');
 assert.ok(actor(2,'boat').motionTracks?.y?.length);
 assert.ok(actor(3,'bicycle').motionTracks?.x?.length);
 assert.ok(actor(4,'boat').motionTracks?.y?.length);
 for(let i=0;i<5;i++)assert.ok(live(final[i]).filter(e=>e.semanticVisualAnchor?.role==='context').every(e=>!e.motionTracks?.x&&!e.motionTracks?.y));
 assert.deepEqual(r.enginePlan.instructions.filter(i=>i.role==='primary').slice(5,9).map(i=>i.operation),['scene-composition','evidence','evidence','documentary']);
 for(const [i,k] of [[5,'vm-water-treatment'],[6,'dm-compare'],[7,'gm-highlight'],[8,'ds-excerpt']] as const){
  assert.ok(live(final[i]).some(e=>e.graphicKind===k));
  assert.ok(!live(final[i]).some(e=>e.label==='PulseCut documentary card'&&e.graphicKind==='ds-document'));
 }
 assert.ok(!r.offlineEngineReviews.some(report=>report .operation==='vector-illustration'&&report.corrections.some(c=>c.includes('not enough'))));
});
test('explicit source detail frames a complete native object, not its background; relations remain untouched',()=>{
 const r=executePulsePlan([[scene('A bicycle stands alone.')],catalog,[],[],'16:9'],false,undefined,true);
 const plain=r.scenes[0],detail={...plain,caption:'A tiny bicycle stands alone.'};
 const framed=applyPulseSourceShotFraming(detail);
 assert.notEqual(framed,detail);
 const visible=live(detail).filter(e=>e.semanticVisualObject),changed=live(framed).filter(e=>e.semanticVisualObject);
 assert.equal(visible.length,changed.length);
 const scale=changed[0].width/visible[0].width;assert.ok(scale>1.12);
 for(let i=0;i<visible.length;i++){
  assert.ok(Math.abs(changed[i].width/visible[i].width-scale)<1e-8);
  assert.deepEqual(changed[i].vectorGraphic,visible[i].vectorGraphic);
  assert.deepEqual(changed[i].clipWindow,visible[i].clipWindow);
 }
 assert.deepEqual(framed.elements.filter(e=>!e.semanticVisualObject),detail.elements.filter(e=>!e.semanticVisualObject));
 const relation={...detail,caption:'A tiny bicycle stands beside a road.'};
 assert.equal(applyPulseSourceShotFraming(relation),relation);
 const hand={...detail,elements:detail.elements.map((e,i)=>e.semanticVisualObject&&i===detail.elements.findIndex(x=>x.semanticVisualObject)?{...e,locked:true}:e)};
 assert.equal(applyPulseSourceShotFraming(hand),hand);
 assert.ok(r.offlineEngineReviews.filter(e=>e .operation==='vector-illustration').length<=1,'complete native object does not trigger a second guarantee');
});
test('source-grounded depth scene does not override independently approved non-ocean native engine',()=>{
 const text=['How deep does the ocean go?','At 30 meters, red light fades.','At 300 meters, a diver holds a tank.','How blood circulates','At 1,000 meters, sunlight is gone.','The abyss is deep.','A bicycle waits beside the road.'];
 const r=executePulsePlan([text.map(scene),catalog,[],[],'16:9'],false,undefined,true);
 assert.ok(live(r.scenes[3]).some(e=>e.graphicKind==='vm-blood-circulation'));
 assert.ok(!live(r.scenes[3]).some(e=>e.label.startsWith('PulseCut ocean')));
 assert.ok(live(r.scenes[6]).some(e=>e.label==='PulseCut context · street road surface'));
 assert.ok(!live(r.scenes[6]).some(e=>e.label.startsWith('PulseCut ocean')));
});
test('different documentary facts produce different native shot geometry, not a grain filter',()=>{
 const examples=[
 ['So how deep does it go?',{kind:'depth',depthM:0,continued:false},'overview'],
 ['Let us sink!',{kind:'depth',depthM:0,continued:false},'descent'],
 ['At 30 meters, red light disappears.',{kind:'red-light',depthM:30,continued:false},'red-attenuation'],
 ['At 1000 meters, sunlight is gone.',{kind:'darkness',depthM:1000,continued:false},'light-loss'],
 ['The abyss.',{kind:'abyss',depthM:6000,continued:false},'open-abyss'],
 ['You touch the bottom.',{kind:'trench',depthM:10000,continued:false},'bottom-arrival'],
 ['The Challenger Deep.',{kind:'trench',depthM:11000,continued:false},'basin-profile'],
 ] as const;
 const shapes=[];for(const [caption,b,kind] of examples){
  const plan=planOceanDocumentaryShot(caption,b);assert.equal(plan?.kind,kind);
  const r=directOceanDepthScene(scene(caption),b,'16:9',0);
  const parts=live(r).filter(e=>e.label.startsWith('PulseCut documentary ·'));
  assert.ok(parts.length>=2&&parts.every(e=>e.vectorGraphic?.paths.length));
  assert.ok(parts.some(e=>e.semanticVisualAnchor?.sourceText&&caption.includes(e.semanticVisualAnchor.sourceText)));
  assert.ok(!r.cameraMotion);
  shapes.push(JSON.stringify(parts.map(e=>e.vectorGraphic?.paths.map(p=>p.nodes))));
 }
 assert.equal(new Set(shapes).size,examples.length);
 assert.equal(planSourceBoundContext('The train never reaches the station.'),null);
 assert.equal(planSourceBoundContext('A bicycle.'),null);
});

test('Auto legibility keeps broad source context unhatched and portrait main subjects readable',()=>{
 for(const ratio of ['16:9','9:16'] as const){
  const sources=['A bicycle waits beside the road.','A boat floats by a dock.'];
  const r=executePulsePlan([sources.map(scene),catalog,[],[],ratio],false,undefined,true);
  const auto=applyPulseFilmStyle(r.scenes,'auto').scenes;
  const pattern=(e:Scene['elements'][number])=>e.vectorGraphic?.paths.some(p=>p.paintStack?.some(x=>x.kind==='pattern'))??false;
  for(let i=0;i<sources.length;i++){
   const subject=live(auto[i]).find(e=>e.semanticVisualAnchor?.role==='subject')!;
   const original=live(r.scenes[i]).find(e=>e.id===subject.id)!;
   assert.ok(subject&&subject.width>0);assert.equal(subject.x,original.x);assert.equal(subject.y,original.y);
   assert.equal(subject.width,original.width);assert.equal(subject.height,original.height);
   if(ratio==='9:16')assert.ok(subject.width>=54,'portrait subject occupies readable stage width');
   assert.ok(subject.y>=2&&subject.y+subject.height<=78,'physical contact, caption safe');
   const broad=live(auto[i]).filter(e=>e.semanticVisualAnchor?.role==='context'&&(e.width>=45||e.height>=40));
   assert.ok(broad.length>0&&broad.every(e=>!pattern(e)),'no arbitrary stage-wide hatching over source context');
   const explicit=applyPulseFilmStyle([r.scenes[i]],auto[i].filmStyle!).scenes[0];
   assert.ok(live(explicit).some(e=>e.semanticVisualAnchor?.role==='context'&&pattern(e)),'explicit style recipe remains available');
   if(i===1){const dock=live(auto[i]).find(e=>e.label==='PulseCut context · dock structure')!;
    assert.ok(subject.x+subject.width<=dock.x,'boat does not overlap explicit dock');}
  }
 }
});

import {applyPulseFinalPhysics} from './offlineMotionEngine';
import {motionPose} from './motionComposer';
import {choosePulseFilmLook} from './pulseFilmStyle';
import {PULSE_FILM_CATALOG} from './pulseFilmCatalog';
test('actual native template report uses source clock and distinguishes plan preflight from application',()=>{
 const captions=['How blood circulates','A ball bounces on the floor.','A train reaches the station.','Rain falls gently.'];
 const initial=captions.map(scene),sourceCues=captions.map((text,i)=>({text,startSec:i*5,endSec:(i+1)*5}));
 const beats=[{timeSec:.60,strength:.9,isPrimary:true},{timeSec:3,strength:.7,isPrimary:true}];
 const r=executePulsePlan([initial,catalog,beats,[],'16:9',sourceCues],false,undefined,true);
 const native=r.engineReport.find(x=>x.segmentIndex===0&&x.subModule==='vector-motion')!;
 assert.equal(native.planningStatus,'done');assert.equal(native.status,'done');assert.equal(native.stage,'scene-assembly');
 const ins=r.enginePlan.instructions.find(x=>x.segmentIndex===0&&x .operation==='scene-composition')!;
 assert.deepEqual(ins.subTasks[0].payload.beatsSec,ins.timing.beatsSec);
 assert.ok(live(r.scenes[0]).some(e=>e.graphicKind==='vm-blood-circulation'));
 assert.equal(r.engineReport.find(x=>x.segmentIndex===1&&x.subModule==='physics-motion')?.status,'skipped','pre-clock assembly may not claim actual physics from preflight samples');
 assert.equal(r.engineReport.find(x=>x.segmentIndex===0&&x .operation==='camera-framing')?.status,'skipped','fixed background is intentional');
 assert.ok(r.engineReport.some(x=>x .operation==='color-grade'&&x.status==='done'));
 const edited=directOfflineEditorialScenes(r.scenes,'16:9');
 const final=applyPulseFinalPhysics(finalizeSemanticVoiceover(edited.scenes,sourceCues));
 assert.ok(final.animated>=1);
 const ball=live(final.scenes[1]).find(e=>e.label==='PulseCut context · ball')!;
 const floor=live(final.scenes[1]).find(e=>e.label==='PulseCut context · ground plane')!;
 assert.ok(ball.vectorGraphic?.paths.length&&ball.motionTracks?.y&&ball.motionTracks.y.length>20);
 assert.ok(!floor.motionTracks?.y);
 const poses=Array.from({length:61},(_,i)=>motionPose(ball,final.scenes[1].duration*i/60,final.scenes[1].duration));
 assert.ok(poses.some(p=>p.y>ball.y+4));assert.ok(poses.every(p=>p.y+ball.height<=75.1),'ball stays above its explicit floor');
 assert.ok(!final.scenes[1].cameraMotion);
 assertGeneratedScenes(final.scenes,20,sourceCues);
});

test('all native catalogue labels are reachable by exact positive source wording, never fabricate source-dependent styles',()=>{
 const native=PULSE_FILM_CATALOG.filter(r=>r.requirement==='native');
 for(const ref of native){
  const decision=choosePulseFilmLook([{caption:'Visual treatment: '+ref.label+'.'}],'auto');
  assert.equal(decision.look,ref.id,ref.label);
 }
 for(const ref of PULSE_FILM_CATALOG.filter(r=>r.requirement!=='native')){
  assert.notEqual(choosePulseFilmLook([{caption:'Visual treatment: '+ref.label+'.'}],'auto').look,ref.id,ref.label);
 }
 assert.notEqual(choosePulseFilmLook([{caption:'Do not use Stained Glass.'}],'auto').look,'reference-stained-glass');
});

test('measured underwater pressure does not invent analogy props or leak into political pressure',()=>{
 const script=['How deep is the ocean?','At 20 meters, red light fades.','At 300 meters, a diver descends.','At 1000 meters, sunlight is gone.','At 5000 meters, water pressure increases.','Political pressure forced the mayor to resign.','A bicycle waits beside the road.'];
 const r=executePulsePlan([script.map(scene),catalog,[],[],'16:9'],false,undefined,true);
 const pressure=live(r.scenes[4]);
 assert.ok(pressure.some(e=>e.label==='PulseCut ocean · pressure direction'));
 assert.ok(!pressure.some(e=>/car weight|thumbnail|comparison visual ground/.test(e.label)));
 assert.ok(!live(r.scenes[5]).some(e=>e.label.startsWith('PulseCut ocean')));
 assert.ok(live(r.scenes[6]).some(e=>e.label==='PulseCut context · street road surface'));
 const actualAnalogy=directOceanDepthScene(scene('Down here, the water pushes on you with the weight of a car on every thumbnail.'),{kind:'pressure',depthM:11000,continued:false},'16:9',0);
 assert.ok(live(actualAnalogy).some(e=>/car weight analogy/.test(e.label)));
 assert.ok(live(actualAnalogy).some(e=>/thumbnail symbolic/.test(e.label)));
});
