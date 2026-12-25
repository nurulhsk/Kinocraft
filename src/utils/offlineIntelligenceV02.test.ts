import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {predict,baselinePredict} from '../../model/editorialRanker.mjs';
const visual=(extra:Partial<CanvasElement>={}):CanvasElement=>({id:'object',type:'image',label:'PulseCut object · conductor',x:10,y:15,width:30,height:45,opacity:1,color:'#FFFFFF',fontSize:16,animation:'fade',delay:0,zIndex:1,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 10 10 L 80 20 L 70 90 Z',fill:'#228866',stroke:'none',strokeWidth:0,opacity:1}]},...extra});
const scene=(caption:string,elements=[visual()],duration=4):Scene=>({id:'s',title:'Scene',duration,caption,backgroundType:'gradient',backgroundColor:'#223344',transition:'cut',elements});
test('qualified learned pacing changes only generated entrance duration; source, scene geometry and motion gate preserved',()=>{
 const input=scene('The conductor waves a flag and the carriage starts moving.');
 const original=structuredClone(input);
 const result=directOfflineEditorialScenes([input],'16:9');
 const d=result.decisions[0];
 assert.equal(baselinePredict(input.caption,{availableRoutes:['illustration']},4).pace.label,'steady');
 assert.equal(d.pace,'energetic');assert.ok(d.modelAppliedAxes.includes('pace'));
 assert.equal(result.scenes[0].elements[0].animDuration,.3);
 assert.equal(result.scenes[0].elements[0].animation,'fade');
 assert.equal(d.motion,'reveal');assert.equal(predict(input.caption,{},4).motion.accepted,false);
 assert.equal(result.scenes[0].duration,input.duration);assert.equal(result.scenes[0].caption,input.caption);
 for(const key of ['x','y','width','height','vectorForge'] as const)assert.deepEqual(result.scenes[0].elements[0][key],input.elements[0][key]);
 assert.deepEqual(input,original);
});
test('locked or authored layer and actual native movement remain protected even when model pace differs',()=>{
 const text='The conductor waves a flag and the carriage starts moving.';
 for(const e of [visual({locked:true}),visual({manualEdit:true}),visual({motionTracks:{x:[{at:0,value:10,easing:'linear'},{at:1,value:20,easing:'linear'}]}})]){
  const input=scene(text,[e]);const r=directOfflineEditorialScenes([input],'16:9');
  assert.deepEqual(r.scenes[0].elements[0],e);
  assert.ok(!r.decisions[0].modelAppliedAxes.includes('pace'));
 }
});
test('actual qualified route chooses only available literal evidence, preserves native chart and independent mechanism layer',()=>{
 const caption='Out of 120 inspected roosts, 84 were occupied and 36 were empty.';
 const mechanism=visual({id:'mechanism',label:'PulseCut object · mechanism',graphicKind:'vm-water-treatment',vectorForge:undefined,type:'animated-graphic'});
 const data=visual({id:'data',label:'PulseCut object · census',graphicKind:'dm-tree',vectorForge:undefined,dataMotion:{title:'Survey',unit:'roosts',csv:'label,value\nOccupied,84\nEmpty,36',duration:6,labels:true,textColor:'#FFFFFF'}});
 const s=scene(caption,[mechanism,data],6);
 const r=directOfflineEditorialScenes([s],'16:9');
 assert.equal(r.decisions[0].route,'data');
 assert.equal(r.decisions[0].targetLayerId,'data');
 assert.deepEqual(r.scenes[0].elements[1].dataMotion,data.dataMotion);
 assert.deepEqual(r.scenes[0].elements[0],mechanism);
 assert.ok(r.quality.ok);
 const invalid={...data,dataMotion:{...data.dataMotion!,csv:'label,value\nOccupied,999'}};
 const bad=directOfflineEditorialScenes([scene(caption,[mechanism,invalid],6)],'16:9');
 assert.notEqual(bad.decisions[0].targetLayerId,'data');assert.equal(bad.quality.ok,false);
});
test('corrected Unicode negation does not enact a denied action; explicit static layer remains held',()=>{
 const s=scene('ঘড়িটি বাজেনি, টেবিলে স্থির পড়ে রইল।',[visual()],4);
 const r=directOfflineEditorialScenes([s],'16:9');
 assert.equal(r.decisions[0].motion,'still');assert.equal(r.scenes[0].elements[0].animation,'none');
 assert.equal(r.scenes[0].caption,s.caption);
});
