import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement, Scene } from '../types/studio';
import {OFFLINE_OPERATION_IDS,reviewOfflineEngineDraft} from './offlineEngineReview';
const layer=(over:Partial<CanvasElement>={}):CanvasElement=>({id:'visual',label:'PulseCut editable visual',type:'image',x:10,y:10,width:50,height:60,color:'#227755',fontSize:30,opacity:1,animation:'none',delay:0,zIndex:2, vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 1 2 L 40 8 L 5 90 Z',fill:'#227755',stroke:'none',strokeWidth:0,opacity:1}]},...over});
const scene=(caption='A farmer carries a basket.',elements=[layer()]):Scene=>({id:'a',title:'test',caption,duration:4,captionWindow:{startSec:0,endSec:4},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements});
test('all eleven actual capability IDs share one fitted local model, no network; unsupported learned axes never mutate engine content',()=>{
 const old=globalThis.fetch;globalThis.fetch=()=>{throw Error('no external request')};
 try{
  const s=scene();const versions=new Set<string>();
  for(const engine of OFFLINE_OPERATION_IDS){const r=reviewOfflineEngineDraft(engine,s,s);versions.add(r.report.modelVersion);assert.equal(r.report.operation,engine);assert.equal(r.report.engine,engine==='vector-illustration'?'vector-forge':'pulsecut');assert.equal(r.report.modelUsedForMutation,false);assert.deepEqual(r.scene,s);}
  assert.equal(versions.size,1);assert.ok(!versions.has('unavailable'));assert.equal(OFFLINE_OPERATION_IDS.length,11);
 }finally{globalThis.fetch=old;}
});
test('draft cannot move, hide, remove or override locked/manual layer or scene field',()=>{
 const s=scene('The farmer walks.',[layer({locked:true,manualEdit:true})]);s.manualFields=['backgroundColor'];
 const draft=structuredClone(s);draft.backgroundColor='#ff1111';draft.elements=[];
 const r=reviewOfflineEngineDraft('vector-forge',s,draft);assert.equal(r.report.status,'corrected');assert.deepEqual(r.scene,s);
 assert.deepEqual(draft.elements,[]);
});
test('immutable narration time or caption rejects entire engine draft',()=>{
 const s=scene();const result=reviewOfflineEngineDraft('caption-studio',s,{...s,duration:5,caption:'wrong'});
 assert.equal(result.report.status,'abstained');assert.equal(result.scene,s);
});
test('evidence mismatch cannot introduce invented data; original literal data can remain',()=>{
 const c=scene('Solar 40% and wind 60%.');
 const d=layer({id:'chart',label:'PulseCut evidence',type:'animated-graphic',vectorForge:undefined,graphicKind:'dm-compare',dataMotion:{title:'Solar',unit:'%',csv:'label,value\nSolar,40\nWind,60',duration:2,labels:true,textColor:'#ffffff'}});
 const r=reviewOfflineEngineDraft('evidence',c,{...c,elements:[...c.elements,d]});assert.ok(r.scene.elements.some(e=>e.id==='chart'));
 const bad={...d,dataMotion:{...d.dataMotion!,csv:'label,value\nSolar,999\nWind,60'}};
 const r2=reviewOfflineEngineDraft('evidence',c,{...c,elements:[...c.elements,bad]});assert.ok(!r2.scene.elements.some(e=>e.id==='chart'));assert.match(r2.report.issues.join(' '),/Literal evidence mismatch/);
});
test('reject flattened environment draft and invalid geometry; independent objects remain editable',()=>{
 const c=scene('A tree stands beside a house overlooking a river.');
 const boxed=layer({id:'box',label:'PulseCut object · tree, house and river',fullBleed:true});
 const good=['tree','house','river'].map((role,i)=>layer({id:role,label:`Vector Forge / Environment / ${role} / 1`,x:10+i*15,width:30}));
 const bad=layer({id:'zero',width:0});
 const r=reviewOfflineEngineDraft('vector-forge',c,{...c,elements:[...c.elements,boxed,bad,...good]});
 assert.ok(!r.scene.elements.some(e=>e.id==='box'||e.id==='zero'));for(const e of good)assert.deepEqual(r.scene.elements.find(x=>x.id===e.id),e);
});
test('bounded native motion starts within layer clip, does not invent motion/pace or move other elements',()=>{
 const a=layer({id:'one',clipWindow:{start:1,end:3},delay:0});const b=layer({id:'other',locked:true});const c=scene('Walk.',[a,b]);
 const d={...c,elements:[{...a,animation:'fade',animDuration:9},b]} as Scene;
 const r=reviewOfflineEngineDraft('motion-forge',c,d);assert.equal(r.scene.elements[0].animDuration,2);assert.deepEqual(r.scene.elements[1],b);
});
test('default audio review does not add new cues or mix metadata',()=>{
 const s=scene();const draft={...s,bgmSectionGain:.8,elements:[{...s.elements[0],soundFx:{kind:'test-only-metadata'}}]} as unknown as Scene;
 const r=reviewOfflineEngineDraft('audio-engine',s,draft);assert.equal(r.scene.bgmSectionGain,undefined);assert.equal(r.scene.elements[0].soundFx,undefined);
});
test('review leaves manual entire scene unchanged',()=>{const s=scene();s.manualAdded=true;const r=reviewOfflineEngineDraft('chroma-craft',s,{...s,backgroundColor:'#ffffff'});assert.equal(r.scene,s);assert.equal(r.report.status,'abstained');});

test('vector layer stage never hides real existing literal evidence with a full-bleed poster',()=>{
 const d=layer({id:'chart',label:'PulseCut evidence',type:'animated-graphic',vectorForge:undefined,graphicKind:'dm-compare',dataMotion:{title:'Solar',unit:'%',csv:'label,value\nSolar,40\nWind,60',duration:2,labels:true,textColor:'#ffffff'}});
 const s=scene('Solar 40% and Wind 60%.',[d]);const r=reviewOfflineEngineDraft('vector-forge',s,{...s,elements:[{...d,hidden:true},layer({id:'poster',fullBleed:true})]});
 assert.deepEqual(r.scene,s);assert.equal(r.report.status,'corrected');
});
