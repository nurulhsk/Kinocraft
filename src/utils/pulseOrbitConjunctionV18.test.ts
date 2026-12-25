import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {planSourceBoundContext} from './sourceBoundContextComposition';
import type {Scene} from '../types/studio';
const captions=[
 'The sun is a star, and the Earth orbits the sun.',
 'The sun is a star. The Earth orbits the sun.',
 'সূর্য একটি নক্ষত্র, এবং পৃথিবী সূর্যের চারদিকে ঘোরে।',
 'सूर्य एक तारा है, और पृथ्वी सूर्य के चारों ओर घूमती है।'
];
const fixture=(caption:string,i:number):Scene=>({id:'orb'+i,title:'orbit',caption,duration:5.63,captionRows:[{text:caption,startSec:.13,endSec:5.42}],captionWindow:{startSec:.13,endSec:5.42},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
test('same celestial subject classification + orbit is one literal route across all three languages',()=>{
 for(const c of captions){
  const p=planSourceBoundContext(c);assert.ok(p&&p.kind==='physical'&&p.subject==='earth-sun',c);
  assert.ok(c.includes(p.relation!));assert.ok(c.includes(p.sunLiteral!));assert.ok(c.includes(p.literal));
 }
});
test('actual director output on grouped star precursor uses native Sun/Earth with no stand or unrelated actors and exact caption clock',()=>{
 const input=captions.map(fixture),r=executePulsePlan([input,getBuiltInAssetCatalog(),[],[],'16:9'],false,undefined,true);
 const result=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(result.quality.ok,true,result.quality.issues.join(';'));
 for(let i=0;i<input.length;i++){
  const s=result.scenes[i],active=s.elements.filter(e=>!e.hidden);
  assert.equal(active.filter(e=>e.label==='PulseCut context · Earth').length,1);
  assert.equal(active.filter(e=>e.label==='PulseCut context · Sun').length,1);
  const paths=active.flatMap(e=>e.vectorGraphic?.paths.map(p=>p.name)??[]);
  assert.ok(paths.includes('Globe'));assert.ok(paths.includes('Sun disc / disc'));
  assert.ok(!paths.some(n=>/Stand|axis rod|axis knob|Meridian ring|Ground shadow|Cloud \/|Sun ray/.test(n)));
  assert.equal(s.caption,input[i].caption);assert.equal(s.duration,input[i].duration);
  assert.deepEqual(s.captionWindow,input[i].captionWindow);assert.deepEqual(s.captionRows,input[i].captionRows);
 }
});
test('additional actors, negation and unsupported conjunctions remain unresolved',()=>{
 for(const c of ['Mars is a planet, and the Earth orbits the sun.','The sun is not a star, and the Earth orbits the sun.','The sun is a star, and the Earth does not orbit the sun.','The sun is a star, and the Earth orbits the sun and Mars.','A man looks up, and the Earth orbits the sun.','The sun is a star, but the Moon orbits Earth.']){
  const p=planSourceBoundContext(c);assert.ok(!(p?.kind==='physical'&&p.subject==='earth-sun'),c);
 }
});
