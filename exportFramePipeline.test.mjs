import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runExportFramePipeline} from './src/utils/exportFramePipeline.ts';
test('overlaps next frame preparation with ordered upload, max one active per stage', async()=>{
 let uploading=0, preparing=0, overlapped=false;const sent=[];
 await runExportFramePipeline(8,async i=>{assert.equal(++preparing,1);if(uploading)overlapped=true;await new Promise(r=>setTimeout(r,2));preparing--;return `frame-${i}`;},async(i,v)=>{assert.equal(++uploading,1);assert.equal(v,`frame-${i}`);await new Promise(r=>setTimeout(r,4));sent.push(i);uploading--;});
 assert.deepEqual(sent,[0,1,2,3,4,5,6,7]);assert.ok(overlapped);
});
test('failed upload settles preparation and stops further uploads',async()=>{
 const prepared=[],sent=[];await assert.rejects(runExportFramePipeline(5,async i=>{await new Promise(r=>setTimeout(r,3));prepared.push(i);return i;},async i=>{sent.push(i);throw Error('upload failed');}),/upload failed/);assert.deepEqual(prepared,[0,1]);assert.deepEqual(sent,[0]);
});
test('failed preparation settles outstanding upload',async()=>{
 let finished=false;await assert.rejects(runExportFramePipeline(3,async i=>{if(i)throw Error('render failed');return i;},async()=>{await new Promise(r=>setTimeout(r,3));finished=true;}),/render failed/);assert.ok(finished);
});
test('abort prevents additional uploads',async()=>{const c=new AbortController();let calls=0;await assert.rejects(runExportFramePipeline(4,async i=>i,async()=>{calls++;c.abort();},c.signal),{name:'AbortError'});assert.equal(calls,1);});
test('single frame and empty sequence',async()=>{let prepared=0,sent=0;const p=async()=>++prepared,u=async(i,v)=>{assert.equal(i,0);assert.equal(v,1);sent++;};await runExportFramePipeline(0,p,u);await runExportFramePipeline(1,p,u);assert.equal(prepared,1);assert.equal(sent,1);});
import {execFileSync} from 'node:child_process';
import {OfflineEncoder} from './offlineEncoder.mjs';
test('pipelined PNG frames retain chronological order through real MP4 encoder',async()=>{
 const frame=color=>execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=${color}:s=720x720`,'-frames:v','1','-threads','1','-f','image2pipe','-c:v','png','pipe:1']);
 const red=frame('red'),blue=frame('blue');
 const job=await OfflineEncoder.create({width:720,height:720,fps:24,frames:8,format:'mp4',audio:false});
 try{
  await runExportFramePipeline(8,async i=>i<4?red:blue,(i,bytes)=>job.addFrame(i,bytes));
  const path=await job.finish();
  const pixels=execFileSync('ffmpeg',['-v','error','-i',path,'-vf','scale=2:2','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  assert.equal(pixels.length,8*12);
  for(let i=0;i<8;i++){const offset=i*12;assert.ok(i<4?pixels[offset]>200&&pixels[offset+2]<30:pixels[offset+2]>200&&pixels[offset]<30,`Frame ${i} color`);}
 }finally{await job.dispose();}
});
