import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import os from 'node:os';
import {OfflineEncoder} from '../offlineEncoder.mjs';
import {renderLayoutBatch} from '../layoutFrameBatch.mjs';
const frames=60,fps=30,width=720,height=720;
const png=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=720x720:rate=30','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']);
console.log(JSON.stringify({platform:process.platform,cores:os.availableParallelism(),freeBytes:os.freemem(),fixture:{frames,fps,width,height},note:'Repeated PNG fixture; no browser rendering. RSS is Node only.'}));
for(const format of ['mp4','webm']){
 const start=performance.now(); const job=await OfflineEncoder.create({width,height,fps,frames,format,audio:false});
 try{for(let i=0;i<frames;i++)await job.addFrame(i,png);const file=await job.finish();const elapsed=(performance.now()-start)/1000;const p=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file],{encoding:'utf8'}));const v=p.streams.find(s=>s.codec_type==='video');assert.equal(+v.nb_read_frames,frames);assert.equal(v.width,width);assert.equal(v.height,height);assert.equal(v.avg_frame_rate,'30/1');assert.ok(Math.abs(+p.format.duration-2)<.05);console.log(JSON.stringify({format,codec:v.codec_name,seconds:elapsed,framesPerSecond:frames/elapsed,nodeRssBytes:process.memoryUsage().rss,verified:true}));}finally{await job.dispose();}
}
for(const concurrency of [1,2,4]){const seen=[];const encoder={count:0,settings:{frames:80,fps},async addFrame(i,b){assert.equal(i,b);seen.push(i);this.count++;}};const renderer={concurrency,async frame(t){await new Promise(r=>setTimeout(r,10));return Math.round(t*fps);}};const start=performance.now();for(let i=0;i<80;i+=8)await renderLayoutBatch({start:i,count:8,encoder,renderer,check(){}});assert.deepEqual(seen,Array.from({length:80},(_,i)=>i));console.log(JSON.stringify({syntheticSchedulerWorkers:concurrency,seconds:(performance.now()-start)/1000,verified:true,note:'Simulated 10ms asynchronous capture, not Chromium'}));}
