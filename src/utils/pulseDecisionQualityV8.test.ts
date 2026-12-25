import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,LibraryAsset} from '../types/studio';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {directPulseLayers} from './pulseLayerDirector';
import {planPulseNarrative} from './pulseNarrative';
const scene=(id:string,caption:string):Scene=>({id,title:id,caption,duration:5,captionWindow:{startSec:.2,endSec:4.8},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const asset=(name:string):LibraryAsset=>({id:name,name,category:'Visuals',industry:'Education',tags:[name],description:'',elementTemplate:{type:'vector-icon',lucideIconName:name,label:name,width:30,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}});
const corpus=['A train approaches the railway station on the tracks.','শহরের রাস্তায় একটি সাইকেল চলছে।','नदी में नाव तैरती है।','বাগানে মৌমাছি ফুলের কাছে উড়ে যায়।'];
for (const [i,caption] of corpus.entries()) test('actual production selects narrated subject, not scenery: '+caption,()=>{
  const original=scene('s'+i,caption);
  const p=executePulsePlan([[original],[],[],[],'16:9'],false,undefined,true).scenes[0];
  const r=directOfflineEditorialScenes([p],'16:9');
  const selected=p.elements.find(e=>e.id===r.decisions[0].targetLayerId);
  assert.equal(selected?.semanticVisualAnchor?.role,'subject');
  if(i===3) assert.equal(selected?.semanticVisualAnchor?.sourceText,'মৌমাছি');
  for(const e of p.elements.filter(e=>e.semanticVisualAnchor?.role==='context'))assert.deepEqual(r.scenes[0].elements.find(n=>n.id===e.id),e);
  assert.deepEqual(r.scenes[0].captionWindow,original.captionWindow);
});
test('ambiguous bank cannot hijack an explicitly named boat',()=>{
 const catalog=[asset('bank'),asset('boat')];
 const s=directPulseLayers([scene('s','A bank and a boat.')],catalog,[],[],'16:9')[0];
 assert.ok(s.elements.some(e=>e.label==='AssetVault · boat'));
 assert.ok(!s.elements.some(e=>e.label==='AssetVault · bank'));
});
test('common connective and auxiliary words do not manufacture continuity',()=>{
 assert.equal(planPulseNarrative(['Water can freeze.','Birds can fly.'])[1].relation,'statement');
 assert.equal(planPulseNarrative(['The river flows.','The river floods.'])[1].relation,'continuation');
});
test('multilingual explicit discourse contrast and causality are recognized at exact token boundaries',()=>{
 const cases=[['নদী শুকিয়ে গেল কিন্তু গাছ বাঁচল','contrast',4],['नदी सूख गई लेकिन पेड़ बच गया','contrast',4],['জমি শুকিয়ে গেল তাই কৃষক চলে গেল','cause',4],['मिट्टी सूख गई इसलिए किसान चला गया','cause',4]] as const;
 for(const [c,k,at] of cases){const p=planPulseNarrative([c])[0];assert.equal(p.relation,k,c);assert.equal(p.focusFrom,at,c);}
});
