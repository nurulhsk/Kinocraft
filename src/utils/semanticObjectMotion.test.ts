import test from 'node:test';
import assert from 'node:assert/strict';
import {applySemanticMotion} from './semanticObjectMotion';
import {motionPose} from './motionComposer';
import {computeElementAnimationState} from './timeline';
import {clipMotionClock} from './bridgeMotionClock';
import {computeBridgeTransitionFrames} from './transitions';
import type {CanvasElement,Scene} from '../types/studio';
type E=CanvasElement&{semanticVisualAnchor?:{sourceText:string;role:'subject'|'context'|'evidence'|'action'|'continuation'};semanticVisualTiming?:{basis:'word'|'cue-estimated'|'scene-context'|'continuation';sourceStartSec:number;sourceEndSec:number}};
const layer=(id:string,label:string,sourceText:string,role:NonNullable<E['semanticVisualAnchor']>['role'],begin:number,end:number,over:Partial<E>={}):E=>({id,type:'shape',shapeKind:'rect',label:'PulseCut object · '+label,x:12,y:22,width:20,height:20,color:'#ff2200',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1,clipWindow:{start:begin,end:5},semanticVisualAnchor:{sourceText,role},semanticVisualTiming:{basis:'word',sourceStartSec:begin,sourceEndSec:end},...over});
const scene=(text:string,elements:E[],over:Partial<Scene>={}):Scene=>({id:'s',title:'s',caption:text,captionRows:[{text,startSec:0,endSec:4.6}],duration:5,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',transitionSource:'smart',elements,...over});
const pose=(e:CanvasElement,sceneTime:number)=>{const c=clipMotionClock(e.clipWindow!,sceneTime);const p=motionPose(e,c.time,c.duration);return {...p,opacity:computeElementAnimationState({...e,opacity:p.opacity},c.time,c.duration).opacity}};
test('two distinct subject cues independently use native editable reveal tracks; exact timing windows and source rows unchanged',()=>{
 const text='A boat appears. A bird appears later.';
 const a=layer('a','boat','A boat','subject',.4,1.2);
 const b=layer('b','bird','A bird','subject',2.1,3,{x:60});
 const original=scene(text,[a,b]);const output=applySemanticMotion([original])[0];
 const [aa,bb]=output.elements;
 assert.notEqual(aa,a);assert.notEqual(bb,b);assert.equal(output.duration,5);assert.equal(output.captionRows,original.captionRows);
 assert.equal(aa.clipWindow,a.clipWindow);assert.equal(bb.clipWindow,b.clipWindow);
 assert.equal(pose(aa,.4).opacity,0);assert.equal(pose(bb,2.1).opacity,0);
 assert.equal(pose(aa,1.4).opacity,1);assert.equal(pose(bb,3.2).opacity,1);
 assert.equal(pose(aa,.4).scale,.87);assert.equal(pose(aa,1.4).scale,1);
 assert.equal(pose(bb,2.1).scale,.87);assert.equal(pose(bb,3.2).scale,1);
 assert.ok(aa.motionTracks?.scale&&bb.motionTracks?.scale);
});
test('action moves only named object, bounded and held; other layers stay stationary',()=>{
 const a=layer('a','ball','ball moves right','action',.4,3.3);
 const context=layer('c','sky','sky','context',0,5,{fullBleed:true,x:0,y:0,width:100,height:100,semanticVisualTiming:{basis:'scene-context',sourceStartSec:0,sourceEndSec:5}});
 const out=applySemanticMotion([scene('The ball moves right against the sky.',[context,a])])[0];
 assert.equal(out.elements[0],context);const e=out.elements[1];
 assert.ok(e.motionTracks?.x?.length);assert.equal(pose(e,.5).x,a.x);assert.ok(pose(e,3).x>a.x);assert.ok(pose(e,4.8).x<=a.x+8);assert.equal(pose(e,3.5).x,pose(e,4.8).x);
 assert.equal(pose(e,4.8).y,a.y);
});
test('no invented direction from unqualified swim, negation, duplicated action referent or repeated ambiguous words',()=>{
 for(const text of ['fish swims','fish does not move right','fish remains still']){
  const a=layer('a','fish',text,'action',0,3);
  const e=applySemanticMotion([scene(text,[a])])[0].elements[0];
  assert.equal(e.motionTracks?.x,undefined);assert.equal(e.motionTracks?.y,undefined);
 }
 const a=layer('a','fish','fish moves right','action',0,3);
 const b=layer('b','fish','fish moves right','action',0,3,{x:60});
 assert.ok(applySemanticMotion([scene('fish moves right',[a,b])])[0].elements.every(e=>!e.motionTracks?.x));
 assert.equal(applySemanticMotion([scene('fish moves right; fish moves right',[a])])[0].elements[0],a);
});
test('word-specific explicit falling action translates down and holds; clip remains immutable',()=>{
 const a=layer('a','box','box falls downward','action',.3,3.4);
 const e=applySemanticMotion([scene('A box falls downward.',[a])])[0].elements[0];
 assert.ok(pose(e,3.5).y>a.y);assert.equal(pose(e,3.5).y,pose(e,5).y);assert.equal(pose(e,4).x,a.x);assert.equal(e.clipWindow,a.clipWindow);
});
test('preserve manual, locked, already animated, native and non-generated layers',()=>{
 const source='boat';const masks:Partial<E>[]=[{locked:true},{manualAdded:true},{manualEdit:true},{manualFields:['x']},{agentEdited:true},{motionTracks:{scale:[{at:0,value:1,easing:'hold'}]}},{animation:'slide-left'},{label:'Imported image'},{fullBleed:true},{graphicKind:'vm-engine' as never},{semanticVisualTiming:{basis:'continuation',sourceStartSec:0,sourceEndSec:5}}];
 const els=masks.map((m,i)=>layer('e'+i,'boat',source,'subject',0,2,m));const out=applySemanticMotion([scene(source,els)])[0];
 assert.ok(out.elements.every((e,i)=>e===els[i]));
});
test('cue-estimated matching can reveal but measured-only emphasis requires actual word timing',()=>{
 const source='The measured pressure';const base=layer('a','pressure',source,'evidence',0,4);
 const cue={...base,semanticVisualTiming:{basis:'cue-estimated' as const,sourceStartSec:0,sourceEndSec:4}};
 const beats=[{timeSec:2.1,strength:.8,isPrimary:true}];
 const e=applySemanticMotion([scene(source,[cue])],{beats})[0].elements[0];
 assert.ok(e.motionTracks?.opacity);assert.equal(e.motionTracks?.scale,undefined);
 const word=applySemanticMotion([scene(source,[base])],{beats})[0].elements[0];assert.equal(pose(word,2.1).scale,1.045);assert.equal(pose(word,3).scale,1);
});
test('native reveal no clip timing extension; very short/invalid or unsupported anchor abstain',()=>{
 const a=layer('a','box','box','subject',4.8,4.9);
 assert.equal(applySemanticMotion([scene('box',[a])])[0].elements[0],a);
 const b=layer('b','unknown','unspoken object','subject',0,3);
 assert.equal(applySemanticMotion([scene('box',[b])])[0].elements[0],b);
});
test('explicit disappearance has bounded source-aligned exit; neutral subject remains on screen',()=>{
 const a=layer('a','ball','ball disappears','action',0,3);
 const e=applySemanticMotion([scene('The ball disappears.',[a])])[0].elements[0];
 assert.equal(pose(e,1).opacity,1);assert.equal(pose(e,3.1).opacity,0);
 const b=layer('b','ball','ball','subject',0,3);const normal=applySemanticMotion([scene('The ball.',[b])])[0].elements[0];
 assert.equal(pose(normal,4.9).opacity,1);
});
test('transition on actual source temporal jump+measured acoustic gap, no repeated transition and no effect on total scene length',()=>{
 const a=scene('Before this.',[],{id:'a',captionRows:[{text:'Before this.',startSec:0,endSec:4.65}]});
 const b=scene('Years later, the town changed.',[],{id:'b',captionRows:[{text:'Years later, the town changed.',startSec:.5,endSec:4.7}]});
 const c=scene('Elsewhere, people gathered.',[],{id:'c',captionRows:[{text:'Elsewhere, people gathered.',startSec:.5,endSec:4.6}]});
 const out=applySemanticMotion([a,b,c],{pauses:[{startSec:4.65,endSec:5.5,midSec:5.075,durationMs:850,depth:.9}]});assert.equal(out[0].transition,'cut');assert.equal(out[1].transition,'dip-black');assert.equal(out[2].transition,'cut');assert.equal(out.reduce((n,s)=>n+s.duration,0),15);assert.ok(out[1].transitionDuration!<.5);
 const mid=computeBridgeTransitionFrames(out[1].transition,.5);assert.equal(mid.incoming.opacity,0);assert.equal(mid.outgoing.opacity,0);
});
test('continuous speech and ordinary scene cut by default; manual transition retained',()=>{
 const a=scene('One thing.',[]);
 const b=scene('Years later, a new thing.',[],{id:'b',captionRows:[{text:'Years later, a new thing.',startSec:0,endSec:4.8}]});
 const normal=scene('And something else.',[],{id:'c',captionRows:[{text:'And something else.',startSec:.6,endSec:4.8}]});
 const manual={...normal,id:'d',transition:'slide' as const,transitionSource:'manual' as const,transitionDuration:.6};
 const out=applySemanticMotion([a,b,normal,manual]);assert.equal(out[1].transition,'cut');assert.equal(out[2].transition,'cut');assert.equal(out[3],manual);
});
test('Bengali and Hindi explicit action timing preserves original SRT row text',()=>{
 for(const text of ['নৌকা নিচে নামে','नाव नीचे उतरती है']){
  const a=layer('a','boat',text,'action',.4,3.5);const s=scene(text,[a]);
  const out=applySemanticMotion([s])[0];assert.equal(out.captionRows,s.captionRows);assert.equal(out.caption,text);assert.ok(pose(out.elements[0],3.4).y>a.y);
 }
});

test('actual AssetVault and unflattened Sentence illustration producer labels are eligible only when anchored, authored keys remain intact',()=>{
 const a=layer('a','boat','boat','subject',0,2,{label:'AssetVault · Boat',type:'image'});
 const b=layer('b','lantern','lantern','subject',2,4,{label:'Sentence illustration / Lantern',type:'image',x:60});
 const c={...a,id:'c',motionTracks:{scale:[{at:0,value:1,easing:'hold' as const}]}};
 const full={...b,id:'full',fullBleed:true};
 const missing={...b,id:'missing',semanticVisualAnchor:undefined};
 const out=applySemanticMotion([scene('boat and lantern',[a,b,c,full,missing])])[0];
 assert.ok(out.elements[0].motionTracks?.opacity);assert.ok(out.elements[1].motionTracks?.scale);
 assert.equal(out.elements[2],c);assert.equal(out.elements[3],full);assert.equal(out.elements[4],missing);
});
