import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasElement,Scene } from '../types/studio';
import { directOfflineEditorialScenes,inspectOfflineSceneSet,editorialContext,literalQuantities } from './offlineIntelligence';

const elem=(over:Partial<CanvasElement>={}):CanvasElement=>({id:'art',type:'image',label:'PulseCut editable visual',x:10,y:10,width:70,height:60,color:'#223344',fontSize:30,opacity:1,animation:'none',delay:0,zIndex:2,
 vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 10 5 L 90 10 L 40 80 Z',fill:'#227755',stroke:'none',strokeWidth:0,opacity:1}]},...over});
const scene=(caption:string,elements:CanvasElement[]=[elem()]):Scene=>({id:'s-'+caption,title:'Test scene',duration:4,backgroundType:'solid',backgroundColor:'#222222',transition:'cut',caption,elements,captionWindow:{startSec:0,endSec:4}});
test('Unicode source quantities and explicit negation preserve clause text',()=>{
 assert.deepEqual(literalQuantities('সৌর ৪০%, पवन ६० प्रतिशत, wind 25%'),['40%','60 प्रतिशत','25%']);
 const x=editorialContext('নৌকা আসেনি। কিন্তু কৃষক হাঁটল।');
 assert.equal(x.language,'bn');
 // supported Bengali negation phrase uses হয়নি/নেই/না/নয়; arbitrary
 // inflection support must not be claimed.
 assert.deepEqual(editorialContext('নৌকা নেই। কিন্তু কৃষক হাঁটল।').positiveClauses,[' কৃষক হাঁটল']);
 assert.equal(editorialContext('The bell did not ring, but the bucket fell.').explicitNegation,true);
 assert.equal(editorialContext('कोई आवाज़ नहीं।').silence,true);
});
test('real ranker runtime produces deterministic decisions, leaves exact source immutable',()=>{
 const s=scene('The farmer carries the basket.');
 const raw=JSON.stringify(s);
 const a=directOfflineEditorialScenes([s],'16:9'),b=directOfflineEditorialScenes([s],'16:9');
 assert.deepEqual(a,b);assert.equal(JSON.stringify(s),raw);
 assert.equal(a.quality.ok,true);assert.equal(a.scenes[0].caption,s.caption);
 assert.equal(a.scenes[0].duration,4);assert.equal(a.decisions[0].targetLayerId,'art');
 assert.equal(a.decisions[0].route,'illustration');
 assert.notEqual(a.decisions[0].modelVersion,'unavailable','actual fitted ranker must load');
 assert.ok(['first-party-trained','deterministic-fallback'].includes(a.decisions[0].provenance));
});
test('manual locked or custom layers are never mutated',()=>{
 for(const patch of [{locked:true},{manualEdit:true},{manualAdded:true},{manualFields:['animation']},{label:'Imported by user'}]){
  const e=elem(patch);const s=scene('किसान टोकरी लेकर चलता है।',[e]);
  const a=directOfflineEditorialScenes([s],'9:16');
  assert.deepEqual(a.scenes[0].elements[0],e);
  assert.equal(a.decisions[0].appliedTreatment,false);
 }
});
test('caption-only, invisible, late, zero-size, degenerate-vector and nonfinite scene fail',()=>{
 const cases=[
  scene('caption only',[elem({vectorForge:undefined,type:'heading',text:'caption'})]),
  scene('invisible',[elem({opacity:0})]),
  scene('late',[elem({clipWindow:{start:2,end:3},delay:1})]),
  scene('zero width',[elem({width:0})]),
  scene('bad vector',[elem({vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 1 2 L 1 2',fill:'#ff0000',stroke:'#ff0000',strokeWidth:5,opacity:1}]}})])
 ];
 for(const s of cases)assert.equal(inspectOfflineSceneSet([s]).ok,false,s.caption);
 const bad=scene('bad caption time');bad.captionWindow={startSec:NaN,endSec:4};
 assert.equal(inspectOfflineSceneSet([bad]).ok,false);
});
test('numeric source guard and protected data route survive final adapter',()=>{
 const data=elem({id:'chart',type:'animated-graphic',label:'PulseCut evidence visual',vectorForge:undefined,graphicKind:'dm-compare',
 dataMotion:{title:'Narrated comparison',unit:'%',csv:'label,value\nSolar,40\nWind,60',duration:2,labels:true,textColor:'#ffffff'}});
 const s=scene('Solar: 40% versus Wind: 60%',[elem(),data]);
 const a=directOfflineEditorialScenes([s],'16:9');
 assert.equal(a.quality.ok,true);assert.equal(a.decisions[0].route,'comparison');
 assert.deepEqual(a.scenes[0].elements.find(e=>e.id==='chart'),data);
 const bad=scene('Solar: 40% versus Wind: 60%',[{...data,dataMotion:{...data.dataMotion!,csv:'label,value\nSolar,45\nWind,55'}}]);
 assert.equal(inspectOfflineSceneSet([bad]).ok,false);
});
test('source-specific Bengali and Hindi numbers are accepted without transcription change',()=>{
 const data=elem({id:'chart',type:'animated-graphic',label:'PulseCut evidence visual',vectorForge:undefined,graphicKind:'dm-compare',
 dataMotion:{title:'Narrated comparison',unit:'%',csv:'label,value\nSolar,40\nWind,60',duration:2,labels:true,textColor:'#ffffff'}});
 const originals=['সৌর: ৪০% বনাম বায়ু: ৬০%','सौर: ४० प्रतिशत और पवन: ६० प्रतिशत'];
 for(const caption of originals){const s=scene(caption,[data]);const a=directOfflineEditorialScenes([s],'16:9'); assert.equal(a.quality.ok,true);assert.equal(a.scenes[0].caption,caption);}
});
test('silent metadata does not create audio and no network is used',()=>{
 const saved=globalThis.fetch;globalThis.fetch=(()=>{throw Error('no network allowed')}) as typeof fetch;
 try{const a=directOfflineEditorialScenes([scene('A moment of silence.')],'16:9');assert.equal(a.quality.ok,true);assert.equal(a.decisions[0].motion,'still');assert.equal(a.scenes[0].elements[0].soundFx,undefined);}
 finally{globalThis.fetch=saved;}
});

test('environment role coverage cannot be satisfied by one boxed illustration',()=>{
 const caption='A tree stands beside a house overlooking a river.';
 const one=scene(caption,[elem({label:'PulseCut object · tree, house and river'})]);
 const q=inspectOfflineSceneSet([one]);assert.equal(q.ok,false);
 assert.ok(q.issues.some(i=>i.includes('house')&&i.includes('river')));
});
test('separate editable environment layers and background remain distinct',()=>{
 const shapes=[
  elem({id:'tree',label:'PulseCut object · tree',x:12,width:20,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 40 5 L 75 50 L 55 50 L 55 95 L 45 95 L 45 50 L 15 50 Z',fill:'#38884c',stroke:'none',strokeWidth:0,opacity:1}]}}),
  elem({id:'house',label:'PulseCut object · house',x:42,width:26,locked:true,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 10 48 L 50 7 L 90 48 L 80 48 L 80 95 L 20 95 L 20 48 Z',fill:'#b28250',stroke:'none',strokeWidth:0,opacity:1}]}}),
  elem({id:'river',label:'PulseCut object · river',x:10,y:70,width:85,height:25,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 1 20 Q 40 2 60 20 T 99 20 L 99 80 Q 70 50 30 80 L 1 70 Z',fill:'#2388b9',stroke:'none',strokeWidth:0,opacity:1}]}})
 ];
 const caption='একটি গাছ, একটি বাড়ি এবং নদী।';
 const s=scene(caption,shapes); const a=directOfflineEditorialScenes([s],'16:9');
 assert.equal(a.quality.ok,true,a.quality.issues.join('; '));
 assert.deepEqual(a.scenes[0].elements.map(e=>e.id),['tree','house','river']);
 assert.deepEqual(a.decisions[0].semanticRoles.map(r=>r.role),['tree','house','river']);
 assert.deepEqual(a.scenes[0].elements[1],shapes[1]);
 assert.equal(a.scenes[0].backgroundColor,s.backgroundColor);assert.equal(a.scenes[0].backgroundType,s.backgroundType);
});

test('actual producer label contract preserves environment and separate sky payload',()=>{
 const land=elem({id:'land',label:'Vector Forge / Environment / land / 1'});
 const house=elem({id:'house',label:'Vector Forge / Environment / house / 1'});
 const canal=elem({id:'canal',label:'Vector Forge / Environment / canal / 1'});
 const sky=elem({id:'sky',label:'Vector Forge / Background / Sky'});
 const s=scene('The ground, house, canal and sky make a quiet landscape.',[land,house,canal,sky]);
 const a=directOfflineEditorialScenes([s],'16:9');
 assert.equal(a.quality.ok,true,a.quality.issues.join('; '));
 assert.deepEqual(a.scenes[0].elements,s.elements);
 assert.deepEqual(a.decisions[0].semanticRoles.map(r=>r.role),['ground','house','canal','sky']);
});

test('transparent native VectorForge object is illustration, not mechanism evidence; hidden paths cannot use stale PNG/SVG preview as proof',()=>{
 const shape={title:'Object',paths:[{name:'shape',nodes:[{x:0,y:0},{x:50,y:100},{x:100,y:0}],closed:true,fill:'#228844',stroke:'none',width:0}]};
 const transparent=elem({vectorForge:undefined,vectorGraphic:shape,diagram:true,imageUrl:'data:image/svg+xml,preview'});
 const s=scene('A tree stands.',[transparent]);assert.equal(directOfflineEditorialScenes([s],'16:9').decisions[0].route,'illustration');
 const hidden={...transparent,vectorGraphic:{...shape,paths:[{...shape.paths[0],hidden:true}]}};assert.equal(inspectOfflineSceneSet([scene('A tree stands.',[hidden])]).ok,false);
});
