import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {inspectOfflineSceneSet,offlineElementRole} from './offlineIntelligence';
import {OFFLINE_OPERATION_IDS} from './offlineEngineReview';
import type {Scene,LibraryAsset} from '../types/studio';
const fixture=(caption:string,i:number):Scene=>({id:'s'+i,title:'fixture',caption,duration:5,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]});
const asset=(id:string,kind?:NonNullable<LibraryAsset['elementTemplate']['graphicKind']>):LibraryAsset=>({id,name:id,category:'Visuals',industry:'Education',tags:[id],description:'',elementTemplate:{type:kind?'animated-graphic':'pattern-visual',graphicKind:kind,patternKind:kind?undefined:'wave-mesh',label:id,width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}});
const catalog=[asset('Abstract'),asset('dm-compare','dm-compare'),asset('gm-highlight','gm-highlight'),asset('vm-blood-circulation','vm-blood-circulation')];
test('actual engine pipeline executes shared review at native stage boundaries and preserves exact factual route',()=>{
 const source=['Why is hope important?','Solar: 40% versus Wind: 60%','Map of India and Japan','How blood circulates','A farmer in a village landscape beside a river, house, land and tree','The scientist said: "Knowledge matters."','A moment of silence'].map(fixture);
 const raw=JSON.stringify(source),saved=globalThis.fetch;globalThis.fetch=()=>{throw Error('offline source generation called network');};
 try{
  const r=executePulsePlan([source,catalog,[],[],'16:9'],false,undefined,true);
  assert.equal(JSON.stringify(source),raw);assert.equal(r.scenes.length,source.length);
  for(let i=0;i<source.length;i++){assert.equal(r.scenes[i].caption,source[i].caption);assert.equal(r.scenes[i].duration,source[i].duration);assert.deepEqual(r.scenes[i].captionWindow,source[i].captionWindow);assert.ok(r.scenes[i].elements.every(e=>!e.soundFx));}
  assert.equal(r.scenes[1].elements.find(e=>!e.hidden&&e.dataMotion)?.dataMotion?.csv,'label,value\nSolar,40\nWind,60');
  assert.equal(r.scenes[2].elements.find(e=>!e.hidden&&e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
  assert.ok(r.scenes[3].elements.some(e=>!e.hidden&&e.graphicKind==='vm-blood-circulation'));
  const env=r.scenes[4], roles=new Set(env.elements.filter(e=>!e.hidden).map(offlineElementRole));
  for(const role of ['sky','ground','river','house','tree'])assert.ok(roles.has(role),role+' is an independent actual scene layer');
  assert.ok(env.elements.every(e=>e.hidden||!e.fullBleed));
  for(const part of ['Head','Torso','Arm','Leg','Basket'])assert.ok(env.elements.some(e=>!e.hidden&&e.label===`Vector Forge / ${part}`&&(e.vectorGraphic||e.vectorForge)),'Actual farmer part '+part+' survives independent environment production');
  const tree=env.elements.find(e=>offlineElementRole(e)==='tree')!;const clone=structuredClone(env);clone.elements.find(e=>e.id===tree.id)!.width+=4;
  assert.deepEqual(clone.elements.filter(e=>e.id!==tree.id),env.elements.filter(e=>e.id!==tree.id));
  const versions=new Set(r.offlineEngineReviews.map(x=>x.modelVersion));assert.equal(versions.size,1);assert.ok(!versions.has('unavailable'));
  const ids=new Set(r.offlineEngineReviews.map(x=>x.operation));for(const e of OFFLINE_OPERATION_IDS)assert.ok(ids.has(e),e+' has real draft-stage reviewer invocation');
  assert.ok(r.offlineEngineReviews.every(x=>!x.modelUsedForMutation));
  assert.ok(inspectOfflineSceneSet([env]).ok);
 }finally{globalThis.fetch=saved;}
});
