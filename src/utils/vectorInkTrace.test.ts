import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic} from './vectorForge';
import {readStaticTracePng,traceVectorInk,type InkTraceOptions} from './vectorInkTrace';

const defaults:InkTraceOptions={thresholdMode:'dark',alphaThreshold:128,luminanceThreshold:120,minimumArea:1,simplification:0,output:'silhouette'};
function raster(pattern:string[],mapping:Record<string,number[]>={'#':[24,24,24,255],'.':[255,255,255,255]}){
 const width=pattern[0].length,height=pattern.length;
 return {width,height,data:Uint8ClampedArray.from(pattern.flatMap(row=>Array.from(row).flatMap(ch=>mapping[ch])))};
}
test('thresholds alpha independently from dark/light luminance and ignores fully transparent ink',()=>{
 const input=raster(['ABCD'],{A:[0,0,0,0],B:[40,40,40,220],C:[250,250,250,180],D:[210,210,210,10]});
 const dark=traceVectorInk(input,{...defaults,luminanceThreshold:100});
 const light=traceVectorInk(input,{...defaults,thresholdMode:'light',luminanceThreshold:190});
 const alpha=traceVectorInk(input,{...defaults,thresholdMode:'alpha'});
 assert.deepEqual(dark.graphic.paths[0].nodes.map(n=>n.x),[275,500,500,275]);
 assert.deepEqual(light.graphic.paths[0].nodes.map(n=>n.x),[500,725,725,500]);
 assert.deepEqual(alpha.graphic.paths[0].nodes.map(n=>n.x),[275,725,725,275]);
});
test('separates corner-touching shapes and offers true hole boundaries only in outline mode',()=>{
 const diagonal=traceVectorInk(raster(['#.','.#']),defaults);
 assert.equal(diagonal.kept,2);
 const ring=raster(['#####','#...#','#...#','#...#','#####']);
 const solid=traceVectorInk(ring,defaults),details=traceVectorInk(ring,{...defaults,output:'outlines'});
 assert.deepEqual([solid.kept,solid.holes,solid.skipped],[1,0,1]);
 assert.deepEqual([details.kept,details.holes,details.skipped],[2,1,0]);
 assert.equal(solid.graphic.paths[0].stroke,'none');
 assert.ok(details.graphic.paths.every(p=>p.fill==='none'));
 assert.deepEqual(validateVectorGraphic(details.graphic).paths.map(p=>p.nodes.length),[4,4]);
});
test('simplifies noisy boundaries, filters specks, and fails explicitly rather than truncating a complex image',()=>{
 const input=raster(['#......','.......','..###..','..####.','..###..','..####.','..###..']);
 const exact=traceVectorInk(input,{...defaults,minimumArea:3});
 const smooth=traceVectorInk(input,{...defaults,minimumArea:3,simplification:1.1});
 assert.equal(smooth.skipped,1);
 assert.ok(smooth.graphic.paths[0].nodes.length<exact.graphic.paths[0].nodes.length);
 assert.throws(()=>traceVectorInk(raster(Array.from({length:20},(_,i)=>Array.from({length:20},(_,j)=>(i+j)%2?'#':'.').join(''))),defaults),/40 contours/);
 assert.throws(()=>traceVectorInk(raster(['...']),defaults),/No shapes/);
 const wide=raster(['#'.repeat(80),Array.from({length:80},(_,i)=>i%2?'#':'.').join('')]);
 assert.throws(()=>traceVectorInk(wide,defaults),/48 points/);
 assert.ok(traceVectorInk(wide,{...defaults,simplification:1.1}).graphic.paths[0].nodes.length<=48);
});
function makePng(width:number,height:number,extra?:string){
 const block=(name:string,data:number[])=>{
  const n=data.length;return [n>>>24,n>>>16&255,n>>>8&255,n&255,...Array.from(name).map(c=>c.charCodeAt(0)),...data,0,0,0,0];
 };
 const u32=(n:number)=>[n>>>24,n>>>16&255,n>>>8&255,n&255];
 return Uint8Array.from([137,80,78,71,13,10,26,10,...block('IHDR',[...u32(width),...u32(height),8,6,0,0,0]),
   ...(extra?block(extra,[]):[]),...block('IDAT',[1]),...block('IEND',[])]);
}
test('preflights static PNG size and rejects truncated, animated and non-PNG payloads before decoding',()=>{
 const small=makePng(32,64);
 assert.deepEqual(readStaticTracePng(small),{width:32,height:64});
 assert.throws(()=>readStaticTracePng(makePng(8192,1)),/PNG width/);
 assert.throws(()=>readStaticTracePng(makePng(32,64,'acTL')),/Animated PNG/);
 assert.throws(()=>readStaticTracePng(small.subarray(0,small.length-3)));
 assert.throws(()=>readStaticTracePng(new TextEncoder().encode('<svg/>')),/valid static PNG/);
});
