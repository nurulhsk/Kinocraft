import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {directPulseVectorScene,pulseVectorSceneElements} from './pulseVectorForgeProducer';
import {composeSourceBoundContext} from './sourceBoundContextComposition';
import {vectorDataUrl,vectorSvg} from './vectorForge';
import type {CanvasElement,Scene} from '../types/studio';
const decode=(url:string)=>decodeURIComponent(url.slice(url.indexOf(',')+1));
function actualDeck(){
 const p=directPulseVectorScene({caption:'The next day, people gather by a bridge.',durationSec:2.915,staging:'balanced'})!;
 assert.ok(p.quality.ok);
 const es=pulseVectorSceneElements(p,{x:0,y:0,width:100,height:100},'bridge',0);
 const e=es.find(e=>e.label==='Vector Forge / Bridge deck'&&e.semanticVisualObject?.subject==='bridge')!;
 assert.ok(e?.vectorGraphic);return {e,es};
}
type Ink={width:number;height:number;pixels:number};
function ink(data:Buffer,w:number,h:number):Ink{
 let minX=w,minY=h,maxX=-1,maxY=-1,pixels=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>80){
  minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);pixels++;
 }
 return {width:maxX<0?0:maxX-minX+1,height:maxY<0?0:maxY-minY+1,pixels};
}
async function directViewport(svg:string,w:number,h:number){
 // Actual SVG viewport rasterization, rather than square-then-stretch:
 // root intrinsic size is replaced with the non-square display viewport.
 const resized=svg.replace(/\bwidth="1000" height="1000"/u,`width="${w}" height="${h}"`);
 return ink(await sharp(Buffer.from(resized)).ensureAlpha().raw().toBuffer(),w,h);
}
async function cpuSquareThenFill(svg:string,w:number,h:number){
 return ink(await sharp(Buffer.from(svg)).resize(w,h,{fit:'fill'}).ensureAlpha().raw().toBuffer(),w,h);
}
test('real broad bridge deck keeps native geometry and explicit normalized fill SVG; ordinary exports/scene art unchanged',()=>{
 const {e,es}=actualDeck(),svg=decode(e.imageUrl!),original=vectorSvg(e.vectorGraphic!);
 assert.equal(e.diagramFit,'fill');assert.match(svg,/^<svg preserveAspectRatio="none" /);
 assert.equal(svg.replace(' preserveAspectRatio="none"',''),original);
 assert.doesNotMatch(decode(vectorDataUrl(e.vectorGraphic!)),/preserveAspectRatio="none"/);
 for(const p of es.filter(e=>e.diagramFit==='fill'&&e.vectorGraphic))assert.match(decode(p.imageUrl!),/^<svg preserveAspectRatio="none" /,p.label);
 for(const p of es.filter(e=>e.diagramFit!=='fill'&&e.vectorGraphic))assert.doesNotMatch(decode(p.imageUrl!),/^<svg preserveAspectRatio="none" /,p.label);
});
test('non-square viewport raster broad deck matches CPU full-width footprint instead of default SVG meet',async()=>{
 const {e}=actualDeck();const original=vectorSvg(e.vectorGraphic!),fixed=decode(e.imageUrl!);
 for(const [w,h] of [[177,17],[90,28]]){
  const old=await directViewport(original,w,h),actual=await directViewport(fixed,w,h),expected=await cpuSquareThenFill(original,w,h);
  assert.ok(old.width<w*.45,`baseline should be squeezed: ${JSON.stringify(old)}`);
  assert.ok(actual.width>w*.85,`fixed should use designed deck width: ${JSON.stringify(actual)}`);
  assert.ok(Math.abs(actual.width-expected.width)<=2,`viewport/CPU width mismatch: ${JSON.stringify({actual,expected})}`);
  assert.ok(Math.abs(actual.height-expected.height)<=2,`viewport/CPU height mismatch: ${JSON.stringify({actual,expected})}`);
 }
});
test('source-bound context path layers fill their actual non-square viewport without altering authored SVG',async()=>{
 const s:Scene={id:'gravity',title:'gravity',caption:'Gravity pulls a stone toward the ground',duration:4,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]};
 const out=composeSourceBoundContext(s,'16:9',0)!;assert.ok(out);
 const ground=out.elements.find(e=>e.label==='PulseCut context · ground plane')!;
 assert.ok(ground.vectorGraphic&&ground.imageUrl&&ground.diagramFit==='fill');
 assert.match(decode(ground.imageUrl),/^<svg preserveAspectRatio="none" /);
 const w=200,h=28,fixed=await directViewport(decode(ground.imageUrl),w,h),normal=await cpuSquareThenFill(vectorSvg(ground.vectorGraphic),w,h);
 assert.ok(fixed.width>190&&Math.abs(fixed.width-normal.width)<=2);
});

test('generated full-stage sky covers the actual frame edges with no square pillarbox or extra motion',async()=>{
 const {es}=actualDeck();const sky=es.find(e=>e.label==='Vector Forge / Background sky')!;
 assert.ok(sky?.vectorGraphic&&sky.diagramFit==='fill');
 assert.equal(sky.x,0);assert.equal(sky.y,0);assert.equal(sky.width,100);assert.equal(sky.height,100);
 assert.ok(!sky.loopAnimation||sky.loopAnimation==='none');
 assert.equal(sky.animation,'fade');
 const original=vectorSvg(sky.vectorGraphic!),fixed=decode(sky.imageUrl!);
 for(const [w,h] of [[320,180],[180,320]]){
  const old=await directViewport(original,w,h),after=await directViewport(fixed,w,h);
  assert.ok(after.width>w*.97&&after.height>h*.97);
  if(w>h)assert.ok(old.width<w*.75);else assert.ok(old.height<h*.75);
 }
 assert.doesNotMatch(decode(vectorDataUrl(sky.vectorGraphic!)),/preserveAspectRatio="none"/);
});
