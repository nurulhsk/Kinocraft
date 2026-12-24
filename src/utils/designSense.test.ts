import {test} from 'node:test';import assert from 'node:assert/strict';import {reviewProject,applyLayoutFixes,contrastRatio} from './designSense';import type {CanvasElement,VideoProject} from '../types/studio';
const layer=(o:Partial<CanvasElement>={}):CanvasElement=>({id:'a',type:'heading',label:'Title',x:95,y:20,width:20,height:10,color:'#ffffff',fontSize:32,opacity:1,animation:'none',delay:0,zIndex:1,...o});
const project=(elements:CanvasElement[]):VideoProject=>({id:'p',name:'Test',category:'Test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[{id:'s',title:'Scene',duration:5,backgroundType:'solid',backgroundColor:'#000000',transition:'none' as VideoProject['scenes'][number]['transition'],caption:'',elements}]});
test('contrast math',()=>assert.equal(contrastRatio('#ffffff','#000000'),21));
test('selected bounds correction is immutable',()=>{const p=project([layer()]);const i=reviewProject(p).find(i=>i.fix)!;assert.equal(applyLayoutFixes(p,[i.id]).scenes[0].elements[0].x,80);assert.equal(p.scenes[0].elements[0].x,95);});
test('locked and animated layers protected',()=>{for(const o of [{locked:true},{rotation:20},{loopAnimation:'float' as const}])assert.ok(!reviewProject(project([layer(o)])).some(i=>i.fix));});
test('hidden layers ignored',()=>assert.equal(reviewProject(project([layer({hidden:true})])).length,0));
test('no fix if collision increases',()=>assert.ok(!reviewProject(project([layer(),layer({id:'b',x:75,width:15})])).some(i=>i.fix))); 
test('text overlap is advisory',()=>assert.ok(reviewProject(project([layer({x:20}),layer({id:'b',x:21})])).some(i=>i.title==='Possible text overlap'&&!i.fix))); 
test('nonoverlapping clip times ignored',()=>assert.ok(!reviewProject(project([layer({x:20,clipWindow:{start:0,end:1}}),layer({id:'b',x:21,clipWindow:{start:2,end:3}})])).some(i=>i.title==='Possible text overlap')));
test('unselected findings do not modify layers',()=>{const p=project([layer()]);assert.equal(applyLayoutFixes(p,[]).scenes[0],p.scenes[0]);});
test('owner verdict: review sees caption-hidden and full-screen objects, not intentional overscan or many layers',()=>{
 const obj=(o:Partial<CanvasElement>):CanvasElement=>layer({type:'image',animation:'slide-up',...o});
 const scene=(elements:CanvasElement[])=>({...project(elements),showCaptions:true,captionStyle:{verticalOffsetPct:85} as VideoProject['captionStyle'],scenes:[{...project(elements).scenes[0],caption:'The boat crossed the river',backgroundType:'gradient' as const,elements}]});
 const composed=Array.from({length:14},(_,i)=>obj({id:'o'+i,label:'Director subject visual: Thing'+i,x:5+(i%4)*22,y:8+Math.floor(i/4)*18,width:18,height:15,loopAnimation:'float'}));
 const p=scene([
  obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',fullBleed:true,zIndex:9}),
  obj({id:'fx',label:'Director background effect v11',type:'pattern-visual',x:-1.5,y:-1.5,width:103,height:103,opacity:.04,loopAnimation:'float',zIndex:9}),
  obj({id:'ground',label:'Scene Template / colour-block ground',x:0,y:0,width:100,height:100,animation:'fade',fullBleed:true}),
  ...composed,
  obj({id:'boat',label:'Director subject visual: Boat',x:30,y:78,width:40,height:20,loopAnimation:'bob'}),
  obj({id:'whale',label:'Director subject visual: Whale',x:1,y:1,width:98,height:98,loopAnimation:'float'}),
  obj({id:'side',label:'Director subject visual: Post',x:88,y:78,width:10,height:20}),
 ]);
 const titles=reviewProject(p).map(i=>i.title);
 assert.ok(titles.includes('Object under caption'));
 assert.ok(titles.includes('Object fills the frame'));
 assert.ok(!titles.includes('Outside canvas'),'intentional effect overscan is not a finding');
 assert.ok(!titles.includes('Dense composition'),'many separate layers are the design');
 assert.ok(!reviewProject(p).some(i=>i.layerId==='side'),'object beside the caption pill is not hidden by it');
 assert.ok(!reviewProject(p).some(i=>i.layerId==='ground'),'full-frame ground is background, not a full-screen object');
 // Background carrying motion is a finding; wild overscan still is too.
 const moving=scene([obj({id:'bg',label:'Director backdrop: river',x:0,y:0,width:100,height:100,animation:'fade',loopAnimation:'float',fullBleed:true})]);
 assert.ok(reviewProject(moving).some(i=>i.title==='Background moves'));
 const wild=scene([obj({id:'fx',label:'Director background effect v11',type:'pattern-visual',x:-20,y:-20,width:140,height:140,opacity:.04})]);
 assert.ok(reviewProject(wild).some(i=>i.title==='Outside canvas'));
});
