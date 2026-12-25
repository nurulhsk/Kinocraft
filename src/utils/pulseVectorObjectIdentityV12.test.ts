import test from 'node:test';
import assert from 'node:assert/strict';
import {directPulseVectorGraphic,directPulseVectorScene,pulseVectorForgeElements,pulseVectorSceneElements} from './pulseVectorForgeProducer';
import type {CanvasElement} from '../types/studio';
const box={x:0,y:0,width:100,height:100};
const group=(layers:CanvasElement[],subject:string)=>layers.filter(e=>e.semanticVisualObject?.subject===subject);
test('native boat and lighthouse have one named representative each; sail/mast/beam are components, not subject claims',()=>{
 const scene=directPulseVectorScene({caption:'A small boat passes by the lighthouse.',durationSec:4,template:'scene',presentation:'scene',flatStyle:true});
 assert.ok(scene);const layers=pulseVectorSceneElements(scene,box,'single',0);
 const boat=group(layers,'boat'),tower=group(layers,'lighthouse');
 assert.ok(boat.length>2&&tower.length>2);
 for(const [object,primary,source] of [[boat,'Hull','boat'],[tower,'Lighthouse','lighthouse']] as const){
  assert.equal(new Set(object.map(e=>e.semanticVisualObject?.groupId)).size,1);
  const heroes=object.filter(e=>e.semanticVisualObject?.role==='primary');assert.equal(heroes.length,1);
  assert.equal(heroes[0].label,'Vector Forge / '+primary);
  assert.equal(heroes[0].semanticVisualAnchor?.sourceText.toLowerCase(),source);
  assert.equal(heroes[0].semanticVisualAnchor?.role,source==='lighthouse'?'context':'subject');
  assert.ok(object.filter(e=>e.semanticVisualObject?.role==='component').every(e=>!e.semanticVisualAnchor));
  assert.equal(new Set(object.map(e=>e.id)).size,object.length);
  assert.ok(object.every(e=>!e.layerLink));
 }
 assert.ok(tower.every(e=>e.label!=='Vector Forge / Boat'),'template collateral boat must not duplicate independent named boat');
});
test('two counted bicycles have two unique object instances, not four body/detail subject layers',()=>{
 const scene=directPulseVectorScene({caption:'Two yellow bicycles are parked near a tree.',durationSec:4,template:'scene',presentation:'scene',flatStyle:true});
 assert.ok(scene);const layers=pulseVectorSceneElements(scene,box,'count',0),bicycles=group(layers,'bicycle');
 assert.ok(bicycles.length>=6);
 const ids=new Set(bicycles.map(e=>e.semanticVisualObject?.groupId));assert.equal(ids.size,2);
 for(const id of ids){
  const parts=bicycles.filter(e=>e.semanticVisualObject?.groupId===id);
  assert.equal(parts.filter(e=>e.semanticVisualObject?.role==='primary').length,1);
  assert.equal(parts.filter(e=>e.semanticVisualAnchor).length,1);
 }
 assert.ok(bicycles.every(e=>e.semanticVisualObject?.sourceText==='bicycles'));
});
test('actual multilingual literals survive canonical English subject resolution without fabricated source words',()=>{
 for(const fixture of [
  {caption:'একটি কুকুর গাছের পাশে দাঁড়িয়ে আছে।',subject:'dog',literal:'কুকুর'},
  {caption:'नाव नदी में तैरती है।',subject:'boat',literal:'नाव'},
 ]){
  const s=directPulseVectorScene({caption:fixture.caption,durationSec:4,template:'scene',presentation:'scene',flatStyle:true});assert.ok(s);
  const actual=group(pulseVectorSceneElements(s,box,'locale',0),fixture.subject);
  assert.ok(actual.length>1);const primary=actual.find(e=>e.semanticVisualObject?.role==='primary')!;
  assert.equal(primary.semanticVisualAnchor?.sourceText,fixture.literal);
  assert.equal(fixture.caption.slice(primary.semanticVisualObject!.sourceIndex,primary.semanticVisualObject!.sourceIndex+fixture.literal.length),fixture.literal);
 }
});
test('single graphic bridge adapter chooses actual body, not largest decorative component',()=>{
 const graphic=directPulseVectorGraphic({caption:'A bicycle stays still.',durationSec:4,flatStyle:true});assert.ok(graphic);
 const e=pulseVectorForgeElements(graphic,box,'bicycle',0);
 assert.equal(e.filter(q=>q.semanticVisualObject?.role==='primary').length,1);
 assert.equal(e.find(q=>q.semanticVisualObject?.role==='primary')?.label,'Vector Forge / Body');
 assert.equal(e.filter(q=>q.semanticVisualAnchor).length,1);
});

import {isDuplicatePulseScenicProp,synchronizePulseVisualObjectTiming} from './pulseVisualObjectIdentity';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {layerRenderability} from './layerRenderability';
import type {Scene} from '../types/studio';
const freshBicycle=(caption='Now observe the bicycle.')=>{
 const p=directPulseVectorGraphic({caption,durationSec:5,flatStyle:true});assert.ok(p);
 return pulseVectorForgeElements(p,box,'timed',0);
};
test('actual renderer emits zero native component draw commands before verified subject, then every editable component',async()=>{
 const {drawSceneToCanvas}=await import('./videoExporter');
 const {default:sharp}=await import('sharp');
 const caption='Now observe the bicycle.',elements=freshBicycle(caption);
 const cue={text:caption,startSec:0,endSec:5,wordTimes:[
  {text:'Now',startSec:.1,endSec:.4},{text:'observe',startSec:.5,endSec:1.3},
  {text:'the',startSec:1.4,endSec:1.6},{text:'bicycle',startSec:2.4,endSec:3.4},
 ]};
 const scene:Scene={id:'demo',title:caption,caption,duration:5,captionWindow:{startSec:0,endSec:5},transition:'cut',backgroundColor:'#000000',backgroundType:'solid',elements};
 // Standalone integration seam; root calls helper after actual primary clock.
 const timed=finalizeSemanticVoiceover([scene],[cue])[0];
 const clean={...timed,elements:synchronizePulseVisualObjectTiming(timed.elements,5)};
 const imageCache=new Map<string,HTMLImageElement>();
 for(const el of clean.elements){
  assert.equal(el.clipWindow?.start,2.4,el.label);
  assert.equal(el.semanticVisualTiming?.sourceStartSec,2.4,el.label);
  assert.ok(layerRenderability(el,5).possible,el.label);
  assert.ok(el.imageUrl);
  const uri=el.imageUrl!,comma=uri.indexOf(',');
  const raw=uri.slice(0,comma).includes(';base64')?Buffer.from(uri.slice(comma+1),'base64'):Buffer.from(decodeURIComponent(uri.slice(comma+1)));
  // Decode the actual authored native SVG, not a synthetic rectangle.
  const png=await sharp(raw).resize(128,128,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  let opaque=0;for(let i=3;i<png.length;i+=4)opaque+=Number(png[i]!==0);
  assert.ok(opaque>0,el.label);
  imageCache.set(uri,{width:128,height:128,naturalWidth:128,naturalHeight:128,sourceId:el.id} as unknown as HTMLImageElement);
 }
 function emitted(time:number){
  let alpha=1;const stack:number[]=[];const calls:string[]=[];
  const ctx={
   get globalAlpha(){return alpha;},set globalAlpha(v:number){alpha=v;},
   save(){stack.push(alpha);},restore(){alpha=stack.pop()!;},fillRect(){},
   translate(){},scale(){},rotate(){},beginPath(){},rect(){},clip(){},
   drawImage(img:HTMLImageElement){if(alpha>.01)calls.push((img as unknown as {sourceId:string}).sourceId);}
  };
  drawSceneToCanvas(ctx as unknown as CanvasRenderingContext2D,clean,time,640,360,false,imageCache);
  assert.equal(stack.length,0);return calls;
 }
 assert.deepEqual(emitted(2.3),[],'no wheel/body/detail/shadow leaks before the spoken word');
 assert.deepEqual(new Set(emitted(4.5)),new Set(clean.elements.map(e=>e.id)));
 assert.equal(clean.elements.filter(e=>e.semanticVisualAnchor).length,1);
 assert.deepEqual(clean.elements.map(e=>e.vectorGraphic),elements.map(e=>e.vectorGraphic));
});
test('component continuation retains group clock without separate entrance, authored edits protected',()=>{
 const parts=freshBicycle('A bicycle.');const p=parts.find(e=>e.semanticVisualObject?.role==='primary')!;
 const continued=parts.map(e=>e===p?{...e,semanticVisualAnchor:{sourceText:'bicycle',role:'continuation' as const},semanticVisualTiming:{basis:'continuation' as const,sourceStartSec:.5,sourceEndSec:4},clipWindow:{start:.5,end:4},animation:'none' as const,delay:0}:e);
 const aligned=synchronizePulseVisualObjectTiming(continued,5);
 for(const e of aligned){
  assert.deepEqual(e.clipWindow,{start:.5,end:4});
  assert.equal(e.animation,'none');
  assert.equal(e.delay,0);
  if(e.semanticVisualObject?.role==='component')assert.equal(e.semanticVisualAnchor,undefined);
 }
 const locked=continued.map((e,i)=>i===0?{...e,locked:true}:e);
 assert.deepEqual(synchronizePulseVisualObjectTiming(locked,5),locked,'one hand-authored component protects the group');
});

test('only duplicate scenic extras are suppressible, not named structural parts',()=>{
 const siblings=new Set(['boat','wheel','body','house','tree']);
 assert.equal(isDuplicatePulseScenicProp('lighthouse',{name:'Boat',role:'detail'},siblings),true);
 for(const name of ['wheel','body'])assert.equal(isDuplicatePulseScenicProp('bicycle',{name,role:'detail'},siblings),false);
 assert.equal(isDuplicatePulseScenicProp('tree',{name:'Tree',role:'detail'},siblings),false);
 assert.equal(isDuplicatePulseScenicProp('house',{name:'House',role:'subject'},siblings),false);
 assert.equal(isDuplicatePulseScenicProp('garden',{name:'Tree',role:'subject'},siblings),false);
});

test('late spoken object has a bounded stagger so its complete shape can be seen before the cut',()=>{
 const parts=freshBicycle('A bicycle.');const primary=parts.find(e=>e.semanticVisualObject?.role==='primary')!;
 const late=parts.map(e=>e===primary?{...e,semanticVisualTiming:{basis:'cue-estimated' as const,sourceStartSec:4.55,sourceEndSec:5},clipWindow:{start:4.55,end:5},animation:'fade' as const,animDuration:.2,delay:0}:e);
 const aligned=synchronizePulseVisualObjectTiming(late,5);
 for(const e of aligned){
  assert.deepEqual(e.clipWindow,{start:4.55,end:5});
  assert.ok(e.delay+(e.animDuration??0)<=.45*.62+1e-6,e.label);
 }
});
