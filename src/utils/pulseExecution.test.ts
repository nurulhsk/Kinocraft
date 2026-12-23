import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {defaultPulseEngineExecutors} from './pulseEngineContract';
import {inspectFinalPulseQuality} from './pulseQuality';
import {inspectPulseDesign} from './pulseDesignValidation';
import {inspectPulseAudio} from './pulseAudioValidation';
import type {Scene,LibraryAsset} from '../types/studio';
const scene=(id:string,caption:string):Scene=>({id,title:id,caption,duration:5,captionWindow:{startSec:.1,endSec:4.9},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const asset=(id:string,kind?:NonNullable<LibraryAsset['elementTemplate']['graphicKind']>):LibraryAsset=>({id,name:id,category:'Visuals',industry:'Education',tags:[id],description:'',elementTemplate:{type:kind?'animated-graphic':'pattern-visual',graphicKind:kind,patternKind:kind?undefined:'wave-mesh',label:id,width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}});
const catalog=[asset('Abstract'),asset('dm-compare','dm-compare'),asset('gm-highlight','gm-highlight'),asset('vm-blood-circulation','vm-blood-circulation')];
const input=[scene('a','Solar: 40% versus Wind: 60%'),scene('b','Map of India and Japan'),scene('c','How blood circulates'),scene('d','A moment of silence')];
test('integrated visual routing preserves data and timing through quality, conflicts and Foley',()=>{const before=JSON.stringify(input);const r=executePulsePlan([input,catalog,[],[],'16:9'],true);assert.equal(JSON.stringify(input),before);assert.equal(r.scenes.length,4);assert.equal(r.scenes[0].elements[0].dataMotion?.csv,'label,value\nSolar,40\nWind,60');assert.equal(r.scenes[1].elements[0].geoMotion?.csv,'country\nIndia\nJapan');assert.equal(r.scenes[2].elements[0].graphicKind,'vm-blood-circulation');assert.ok(r.scenes[3].elements.every(e=>!e.soundFx));for(let i=0;i<input.length;i++){assert.equal(r.scenes[i].duration,input[i].duration);assert.deepEqual(r.scenes[i].captionWindow,input[i].captionWindow);assert.equal(r.scenes[i].caption,input[i].caption);}});
test('Foley opt-out and deterministic execution',()=>{const args:Parameters<typeof executePulsePlan>[0]=[input,catalog,[],[],'9:16'];const a=executePulsePlan(args,false);assert.deepEqual(a,executePulsePlan(args,false));assert.ok(a.scenes.every(s=>s.elements.every(e=>!e.soundFx)));});
test('missing approved template falls back without fabricated data',()=>{const r=executePulsePlan([[input[0]],[catalog[0]],[],[],'4:5'],false);assert.ok(r.scenes[0].elements.length);assert.ok(r.scenes[0].elements.every(e=>!e.dataMotion));});
test('emotional direction is available even with Foley disabled and does not change timing',()=>{const s=scene('emotion','A peaceful morning');const r=executePulsePlan([[s],catalog,[],[],'16:9'],false);assert.equal(r.audioEmotion[0].emotion,'calm');assert.equal(r.scenes[0].duration,s.duration);assert.deepEqual(r.scenes[0].captionWindow,s.captionWindow);assert.ok(r.scenes[0].elements.every(e=>!e.soundFx));});
test('ambiguous approved template identity falls back without injecting chart data',()=>{
 const duplicate={...catalog[1],elementTemplate:{...catalog[1].elementTemplate,hidden:true}};
 const r=executePulsePlan([[input[0]],[...catalog,duplicate],[],[],'16:9'],false);
 assert.ok(r.scenes[0].elements.length);
 assert.ok(r.scenes[0].elements.every(e=>!e.dataMotion));
});
test('active pipeline reports dependency order and respects Foley opt-out',()=>{const args:Parameters<typeof executePulsePlan>[0]=[input,catalog,[],[],'16:9'];assert.deepEqual(executePulsePlan(args,false).completedStages,['layer-direction','visual-quality','design-revision','camera-arbitration','final-diagnostics']);assert.deepEqual(executePulsePlan(args,true).completedStages,['layer-direction','visual-quality','design-revision','camera-arbitration','foley','final-diagnostics']);});

test('real pipeline stops before mutation when a prepared engine fails',()=>{
 const initial=JSON.stringify(input);
 assert.throws(()=>executePulsePlan([input,catalog,[],[],'16:9'],true,undefined,
  {...defaultPulseEngineExecutors,'vector-forge':()=>{throw Error('synthetic readiness failure');}}),/could not prepare/);
 assert.equal(JSON.stringify(input),initial);
});
test('actual scene durations drive plan and final diagnostics use final scenes',()=>{
 const scenes=[{...input[0],duration:2.317},{...input[1],duration:4.269}];
 const r=executePulsePlan([scenes,catalog,[],[],'16:9'],true);
 assert.equal(r.enginePlan.decisions[0].timing.durationSec,2.317);
 assert.equal(r.enginePlan.decisions[1].timing.startSec,2.317);
 assert.ok(Math.abs(r.enginePlan.decisions[1].timing.endSec-6.586)<1e-9);
 assert.deepEqual(r.issues.filter(i=>!i.corrected),[
   ...inspectFinalPulseQuality(r.scenes),...inspectPulseDesign(r.scenes),...inspectPulseAudio(r.scenes)
 ]);
});
