import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {continuesCaptionClause,finalizeSemanticVoiceover} from './semanticVisualBeats';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {captionAtSceneTime} from './captionEngine';
import {layerRenderability} from './layerRenderability';
const cue=(text:string,startSec=0,endSec=2)=>({text,startSec,endSec});
const layer=(id:string,sourceText:string,role:'subject'|'context'|'continuation'='subject',patch:Partial<CanvasElement>={}):CanvasElement=>({id,type:'image',label:'PulseCut context · '+sourceText,x:20,y:20,width:20,height:30,color:'#cccccc',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 Z',fill:'#fff',stroke:'none',strokeWidth:0,opacity:1}]},semanticVisualAnchor:{sourceText,role},...patch});
const scene=(id:string,caption:string,elements:CanvasElement[]):Scene=>({id,title:id,caption,duration:2,captionWindow:{startSec:0,endSec:2},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements});
test('a trailing comma alone does not justify merging two complete different visual beats',()=>{
 for(const [a,b] of [['The clouds drift slowly,','a bicycle rolls down the road.'],['The sun rose,','the train departed.'],['নদী শুকিয়ে গেল,','গাছ বড় হল।'],['नदी सूख गई,','पेड़ हरा रहा।']])assert.equal(continuesCaptionClause(cue(a),cue(b,2,4)),false,a);
});
test('split auxiliary, preposition and proper-name object preserve the sentence across artificial SRT boundary',()=>{
 for(const [a,b] of [['The capital city is','New Delhi.'],['The bicycle rolls towards','Kolkata.'],['The ship approaches the bridge near','London.'],['The sailor cannot','see the lighthouse.'],['নদীর দিকে','একটি নৌকা যাচ্ছে।'],['नदी के','किनारे नाव है।']])assert.equal(continuesCaptionClause(cue(a),cue(b,2,4)),true,a);
});
test('continuing static grounded subject does not disappear at arbitrary subtitle split; future object remains absent until its cue',()=>{
 const a=cue('The boat passes by'),b=cue('the lighthouse.',2,4);
 const boat=layer('boat','boat'),light=layer('light','lighthouse');
 const original=[scene('a',a.text,[boat]),scene('b',b.text,[light])];
 const out=finalizeSemanticVoiceover(original,[a,b]);assert.equal(out.length,1);
 assertGeneratedScenes(out,4,[a,b]);
 const f=out[0].elements.find(e=>e.id==='boat')!,l=out[0].elements.find(e=>e.id==='light')!;
 assert.equal(f.clipWindow?.end,4);assert.ok(l.clipWindow!.start>=2);
 assert.equal(captionAtSceneTime(out[0],2.1)?.text,b.text);assert.ok(out[0].elements.every(e=>layerRenderability(e,4).possible));
});
test('do not extend authored, native-moving, linked, or explicit exit clips while merging',()=>{
 const a=cue('The boat passes by'),b=cue('the lighthouse.',2,4);
 const cases=[layer('boat','boat','subject',{motionTracks:{x:[{at:0,value:20,easing:'linear'},{at:1,value:30,easing:'linear'}]}}),layer('boat','boat','subject',{exitAnimation:'fade-out'}),layer('boat','boat','subject',{layerLink:{parentId:'parent',anchorX:0,anchorY:0,anchorRotation:0}})];
 for(const boat of cases){
  const p=layer('parent','boat','context');
  const out=finalizeSemanticVoiceover([scene('a',a.text,[p,boat]),scene('b',b.text,[layer('light','lighthouse')])],[a,b]);assert.equal(out.length,1);assert.equal(out[0].elements.find(e=>e.id==='boat')?.clipWindow?.end,2);
 }
});
