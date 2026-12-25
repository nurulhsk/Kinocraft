import test from 'node:test';
import assert from 'node:assert/strict';
import {assertMemoryExportFits,BoundedExportBuffer,submitInterleavedExport,MAX_MEMORY_EXPORT_BYTES,MUX_AUDIO_LEAD_SECONDS} from './exportMuxBudget';
import {estimateExportBytes} from './frameExactExporter';
test('actual export estimate cannot silently fall back to memory for a large 20-minute job',()=>{
 const estimated=estimateExportBytes(1200,16_000_000);
 assert.ok(estimated>2_000_000_000);
 assert.throws(()=>assertMemoryExportFits(estimated),/disk-backed/);
 assert.doesNotThrow(()=>assertMemoryExportFits(estimateExportBytes(15,6_000_000)));
 assert.throws(()=>assertMemoryExportFits(MAX_MEMORY_EXPORT_BYTES+1));
});
test('hard paged memory limit preserves out-of-order header writes without allocating on overflow',async()=>{
 const memory=new BoundedExportBuffer(16,4);
 memory.write(Uint8Array.of(8,9),9);
 memory.write(Uint8Array.of(1,2,3),0);
 memory.write(Uint8Array.of(7,6),2);
 const allocated=memory.allocatedBytes;
 assert.throws(()=>memory.write(Uint8Array.of(1,2),15),/memory budget/);
 assert.equal(memory.allocatedBytes,allocated);
 const blob=memory.finish('video/mp4');
 assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[1,2,7,6,0,0,0,0,0,8,9]);
 assert.equal(memory.allocatedBytes,0);
});
test('30-minute exact silent sample plan interleaves in at most two seconds, with no full PCM allocation',async()=>{
 const fps=60,rate=48000,frames=30*60*fps,chunkSamples=10*rate;
 const reusableSilence=new Uint8Array(chunkSamples*4);
 let written=0,video=0,peakLead=0,writes=0;
 const result=await submitInterleavedExport({frames,fps,sampleRate:rate,
  streamPcm:async emit=>{for(let n=0;n<frames*rate/fps;n+=chunkSamples)await emit(n,reusableSilence);},
  writeAudio:async(offset,bytes)=>{assert.equal(offset,written);assert.ok(bytes.byteLength<=rate*MUX_AUDIO_LEAD_SECONDS*4);written+=bytes.byteLength/4;writes++;peakLead=Math.max(peakLead,written-video*rate/fps);},
  writeFrame:async i=>{assert.equal(i,video++);}
 });
 assert.deepEqual(result,{frames,samples:86_400_000});
 assert.equal(video,108_000);assert.equal(writes,900);
 assert.ok(peakLead<=rate*MUX_AUDIO_LEAD_SECONDS);
});
test('invalid, incomplete and aborted PCM fail closed; exact no-audio frame sequence remains available',async()=>{
 const run=(streamPcm:(write:(offset:number,bytes:Uint8Array)=>Promise<void>)=>Promise<void>)=>submitInterleavedExport({frames:2,fps:60,sampleRate:48000,streamPcm,writeAudio:async()=>{},writeFrame:async()=>{}});
 await assert.rejects(run(async emit=>emit(1,new Uint8Array(4))),/Non-contiguous/);
 await assert.rejects(run(async emit=>emit(0,new Uint8Array(3))),/invalid/);
 await assert.rejects(run(async emit=>emit(0,new Uint8Array(4))),/Incomplete/);
 const seen:number[]=[];assert.deepEqual(await submitInterleavedExport({frames:3,fps:60,sampleRate:48000,writeFrame:async i=>{seen.push(i);}}),{frames:3,samples:0});assert.deepEqual(seen,[0,1,2]);
 const abort=new AbortController();
 await assert.rejects(submitInterleavedExport({frames:3,fps:60,sampleRate:48000,signal:abort.signal,writeFrame:async()=>{abort.abort();}}),/abort/i);
});
