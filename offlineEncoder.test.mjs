import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { OfflineEncoder, validateSettings } from './offlineEncoder.mjs';

const probe = path => JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
function png(color){return execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=${color}:s=720x720`,'-frames:v','1','-threads','1','-f','image2pipe','-c:v','png','pipe:1']);}
function wav(duration){const n=Math.round(duration*48000), b=Buffer.alloc(44+n*4);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(192000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){const v=Math.round(10000*Math.sin(i*2*Math.PI*440/48000));b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);}return b;}
for(const format of ['mp4','webm']) test(`${format}: 24 frames with synchronized audio`,async()=>{
 const job=await OfflineEncoder.create({width:720,height:720,fps:24,frames:24,format,audio:true});
 try {await job.setAudio(wav(1));const a=png('red'),b=png('blue');await assert.rejects(job.addFrame(1,a),/sequence/);for(let i=0;i<24;i++)await job.addFrame(i,i<12?a:b);const file=await job.finish();const p=probe(file);const v=p.streams.find(s=>s.codec_type==='video'),audio=p.streams.find(s=>s.codec_type==='audio');assert.equal(Number(v.nb_read_frames),24);assert.equal(v.avg_frame_rate,'24/1');assert.equal(v.width,720);assert.equal(v.height,720);assert.ok(audio);assert.equal(audio.codec_name,format==='mp4'?'aac':'opus');assert.ok(Math.abs(Number(p.format.duration)-1)<0.05); console.log(format, v.nb_read_frames,v.avg_frame_rate,p.format.duration,audio.codec_name);}
 finally{await job.dispose();}
});
test('incomplete export and cancellation',async()=>{const j=await OfflineEncoder.create({width:720,height:720,fps:30,frames:30,format:'mp4',audio:false});try{await assert.rejects(j.finish(),/Incomplete/);await j.addFrame(0,png('red'));}finally{await j.dispose();}await assert.rejects(j.addFrame(1,png('red')),/sequence/);});
test('reject invalid settings',()=>{assert.throws(()=>validateSettings({fps:12}));assert.throws(()=>validateSettings({fps:60,frames:108001,format:'mp4',width:720,height:720}));});
test('PCM chunks enforce sequence and exact total sample count',async()=>{
 const j=await OfflineEncoder.create({width:720,height:720,fps:24,frames:24,format:'mp4',audio:true});
 try{const pcm=wav(1).subarray(44);await assert.rejects(j.appendAudio(1,pcm),/Unexpected/);await j.appendAudio(0,pcm.subarray(0,96000));assert.equal(j.audioReady,false);await assert.rejects(j.addFrame(0,png('red')),/not ready/);await assert.rejects(j.appendAudio(0,pcm),/Unexpected/);await j.appendAudio(24000,pcm.subarray(96000));assert.equal(j.audioReady,true);await assert.rejects(j.appendAudio(48000,pcm),/Unexpected/);const frame=png('red');for(let i=0;i<24;i++)await j.addFrame(i,frame);const result=probe(await j.finish());assert.equal(result.streams.find(s=>s.codec_type==='audio').codec_name,'aac');assert.equal(Number(result.streams.find(s=>s.codec_type==='video').nb_read_frames),24);assert.equal(Number(result.format.duration),1);}
 finally{await j.dispose();}
});

import {selectMp4Encoder} from './offlineEncoder.mjs';
test('hardware selection is opt-in and MP4 only',async()=>{
 const s={format:'mp4',width:720,height:720,fps:30};const fail=()=>{throw Error('unexpected probe');};
 assert.equal((await selectMp4Encoder(s,false,fail))[1],'libx264');
 assert.equal((await selectMp4Encoder({...s,format:'webm'},true,fail))[1],'libx264');
});
test('hardware probe selects usable encoder at actual resolution',async()=>{
 const seen=[];const args=await selectMp4Encoder({format:'mp4',width:1080,height:1920,fps:60},true,async(_,a)=>{seen.push(a);if(a.includes('h264_nvenc'))throw Error('no device');});
 assert.equal(args[1],'h264_qsv');assert.equal(seen.length,2);assert.ok(seen[1].includes('testsrc2=size=1080x1920:rate=60'));
});
test('all failed hardware probes fall back to software',async()=>{
 let n=0;const args=await selectMp4Encoder({format:'mp4',width:720,height:720,fps:30},true,async()=>{n++;throw Error('unavailable');});assert.equal(n,3);assert.equal(args[1],'libx264');
});

test('concurrent cancellation shares cleanup completion and removes temporary files',async()=>{
 const {stat}=await import('node:fs/promises');
 const j=await OfflineEncoder.create({width:720,height:720,fps:30,frames:30,format:'mp4',audio:false});
 try{await j.addFrame(0,png('blue'));const a=j.dispose(),b=j.dispose();assert.equal(a,b);await Promise.all([a,b]);await assert.rejects(stat(j.dir),{code:'ENOENT'});await assert.rejects(j.addFrame(1,png('blue')),/sequence/);}finally{await j.dispose();}
});

test('queued frames stay bounded and finish drains them in order',async()=>{
 const job=await OfflineEncoder.create({width:720,height:720,fps:30,frames:24,format:'mp4',audio:false});
 try{const a=png('red'),b=png('blue');
  for(let i=0;i<24;i++){await job.addFrame(i,i<12?a:b);assert.ok(job.queue.length<=8,'queue bound');assert.equal(job.count,i+1);}
  const p=probe(await job.finish());assert.equal(Number(p.streams.find(s=>s.codec_type==='video').nb_read_frames),24);
 }finally{await job.dispose();}
});

test('JPEG frames encode and mixed formats are rejected',async()=>{
 const jpeg=color=>execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=${color}:s=720x720`,'-frames:v','1','-threads','1','-f','image2pipe','-c:v','mjpeg','-q:v','2','pipe:1']);
 const job=await OfflineEncoder.create({width:720,height:720,fps:30,frames:24,format:'mp4',audio:false});
 try{const a=jpeg('red'),b=jpeg('blue');
  await job.addFrame(0,a);assert.equal(job.frameFormat,'jpeg');
  await assert.rejects(job.addFrame(1,png('red')),/Mixed frame formats/);
  for(let i=1;i<24;i++)await job.addFrame(i,i<12?a:b);
  const p=probe(await job.finish());assert.equal(Number(p.streams.find(s=>s.codec_type==='video').nb_read_frames),24);
 }finally{await job.dispose();}
});
