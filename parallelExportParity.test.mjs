import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {OfflineEncoder} from './offlineEncoder.mjs';
import {renderLayoutBatch} from './layoutFrameBatch.mjs';
test('serial and parallel scheduling preserve decoded MP4 pixels across partial batches',async()=>{
 const frames=['red','blue','green'].map(c=>execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=${c}:s=720x720`,'-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']));
 async function encode(concurrency){
 const encoder=await OfflineEncoder.create({width:720,height:720,fps:30,frames:11,format:'mp4',audio:false});
 try{const renderer={concurrency,async frame(t,w){await new Promise(r=>setTimeout(r,(concurrency-w)*2));return frames[Math.round(t*30)%3];}};
 for(const [start,count] of [[0,8],[8,3]])await renderLayoutBatch({start,count,encoder,renderer,check(){}});
 return execFileSync('ffmpeg',['-v','error','-i',await encoder.finish(),'-f','framemd5','pipe:1'],{encoding:'utf8'});
 }finally{await encoder.dispose();}}
 assert.equal(await encode(1),await encode(4));
});
