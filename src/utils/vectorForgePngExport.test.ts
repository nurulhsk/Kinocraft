import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertVectorPngDimensions,rasterizeVectorPng,VECTOR_PNG_MAX_PIXELS} from './vectorForgePngExport';
import type {VectorGraphic} from './vectorForge';
const graphic:VectorGraphic={title:'River Gate',paths:[{
 name:'Outline',closed:true,fill:'#005577',stroke:'#99aaff',width:3,
 nodes:[{x:200,y:200},{x:300,y:700},{x:700,y:500}],
}]};
const options={mode:'drawing',longEdge:512,background:'transparent'} as const;
type Mode='normal'|'decode-error'|'never'|'canvas-error'|'encode-error';
function fake(mode:Mode='normal'){
 const used={urls:0,revokes:0,draws:0,allocations:0,removed:0};
 const canvas={
  width:0,height:0,
  getContext:()=>mode==='canvas-error'?null:{clearRect:()=>{},drawImage:()=>used.draws++},
  toBlob:(cb:(blob:Blob|null)=>void,type:string)=>queueMicrotask(()=>cb(mode==='encode-error'?null:new Blob(['fake PNG for lifecycle test only'],{type}))),
 };
 const image={
  onload:null as null|(()=>void),onerror:null as null|(()=>void),naturalWidth:512,naturalHeight:512,
  removeAttribute:()=>used.removed++,
  set src(_url:string){if(mode!=='never')queueMicrotask(()=>{if(mode==='decode-error')image.onerror?.();else image.onload?.();});},
 };
 const api={
  createObjectURL:()=>{used.urls++;return 'blob:local-sanitized-svg';},
  revokeObjectURL:(url:string)=>{assert.equal(url,'blob:local-sanitized-svg');used.revokes++;},
  createCanvas:()=>{used.allocations++;return canvas as unknown as HTMLCanvasElement;},
  createImage:()=>image as unknown as HTMLImageElement,
 };
 return {api,used,canvas,image};
}
test('pixel budget is checked before any URL, image or canvas is allocated',async()=>{
 const {api,used}=fake();
 assert.doesNotThrow(()=>assertVectorPngDimensions(4096,4096));
 assert.throws(()=>assertVectorPngDimensions(4097,4096),/megapixel/);
 assert.throws(()=>assertVectorPngDimensions(0,512),/size/);
 assert.throws(()=>assertVectorPngDimensions(32.5,512),/size/);
 assert.equal(VECTOR_PNG_MAX_PIXELS,4096**2);
 await assert.rejects(rasterizeVectorPng(graphic,{...options,longEdge:8192},undefined,api),/megapixel/);
 assert.equal(used.urls,0);assert.equal(used.allocations,0);
});
test('safe canonical SVG input creates a PNG name and cleans temporary resources',async()=>{
 const {api,used,canvas}=fake();
 const png=await rasterizeVectorPng(graphic,options,undefined,api);
 assert.deepEqual([png.width,png.height,png.filename,png.blob.type],[512,512,'river-gate.png','image/png']);
 assert.deepEqual(used,{urls:1,revokes:1,draws:1,allocations:1,removed:1});
 assert.deepEqual([canvas.width,canvas.height],[0,0]);
});
test('failure and cancellation clean resources and return a specific error',async()=>{
 for(const [mode,why] of [['decode-error',/decode/],['canvas-error',/allocate/],['encode-error',/encode/]] as const){
  const {api,used,canvas}=fake(mode);
  await assert.rejects(rasterizeVectorPng(graphic,options,undefined,api),why);
  assert.equal(used.revokes,1);assert.equal(used.removed,1);
  assert.deepEqual([canvas.width,canvas.height],[0,0]);
 }
 const {api,used,image}=fake('never'),controller=new AbortController();
 const work=rasterizeVectorPng(graphic,options,controller.signal,api);
 controller.abort();
 await assert.rejects(work,{name:'AbortError'});
 assert.equal(used.revokes,1);assert.equal(used.allocations,0);
 assert.equal(image.onload,null);assert.equal(image.onerror,null);
});
