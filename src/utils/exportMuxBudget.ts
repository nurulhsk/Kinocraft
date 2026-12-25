/** Bounded browser-side muxer submission and memory output fallback.
 * The decoded source AudioBuffers are a separate concern. */
export const MAX_MEMORY_EXPORT_BYTES=256*1024*1024;
export const MUX_AUDIO_LEAD_SECONDS=2;

export function assertMemoryExportFits(estimatedBytes:number,limit=MAX_MEMORY_EXPORT_BYTES):void{
 if(!Number.isSafeInteger(estimatedBytes)||estimatedBytes<=0||!Number.isSafeInteger(limit)||limit<=0||estimatedBytes>limit)
  throw new Error('Large frame-exact export needs disk-backed browser storage. Free storage or export shorter sections; in-memory fallback is limited to 256 MiB.');
}

/** Random-position writes support regular MP4 header updates. Pages are
 * allocated lazily, and a write exceeding the actual cap fails before
 * allocation. No growing/doubling single ArrayBuffer or fast-start copy. */
export class BoundedExportBuffer{
 private pages=new Map<number,Uint8Array<ArrayBuffer>>();
 private length=0;
 private closed=false;
 constructor(readonly limit=MAX_MEMORY_EXPORT_BYTES,readonly pageBytes=4*1024*1024){
  if(!Number.isSafeInteger(limit)||limit<=0||!Number.isSafeInteger(pageBytes)||pageBytes<=0)throw new Error('Invalid export memory budget');
 }
 get size(){return this.length;}
 get allocatedBytes(){return [...this.pages.values()].reduce((sum,p)=>sum+p.byteLength,0);}
 write(data:Uint8Array,position:number){
  if(this.closed)throw new Error('Export buffer closed');
  if(!Number.isSafeInteger(position)||position<0||!Number.isSafeInteger(position+data.byteLength)||position+data.byteLength>this.limit)
   throw new Error('Frame-exact export exceeded its memory budget. Use disk-backed browser storage or shorter sections.');
  let at=0;
  while(at<data.byteLength){
   const destination=position+at,index=Math.floor(destination/this.pageBytes),within=destination%this.pageBytes;
   let page=this.pages.get(index);
   if(!page){page=new Uint8Array(Math.min(this.pageBytes,this.limit-index*this.pageBytes));this.pages.set(index,page);}
   const count=Math.min(page.byteLength-within,data.byteLength-at);
   page.set(data.subarray(at,at+count),within);at+=count;
  }
  this.length=Math.max(this.length,position+data.byteLength);
 }
 finish(mimeType:string):Blob{
  if(this.closed||this.length<=0)throw new Error('Frame-exact export produced no data');
  const chunks:Uint8Array<ArrayBuffer>[]=[];
  for(let position=0;position<this.length;position+=this.pageBytes){
   const index=Math.floor(position/this.pageBytes),size=Math.min(this.pageBytes,this.length-position);
   chunks.push(this.pages.get(index)?.subarray(0,size)??new Uint8Array(size));
  }
  const blob=new Blob(chunks,{type:mimeType});
  this.discard();
  return blob;
 }
 discard(){this.pages.clear();this.closed=true;this.length=0;}
}

type PcmWriter=(offset:number,bytes:Uint8Array)=>Promise<void>;
/** Feed PCM and video in chronological blocks, no more than 2 seconds
 * of audio ahead of matching video frames, with backpressure and exact
 * sample/frame counts. A 10s render chunk is sliced without copying. */
export async function submitInterleavedExport(options:{
 frames:number;fps:number;sampleRate:number;signal?:AbortSignal;
 streamPcm?:(write:PcmWriter)=>Promise<void>;writeAudio?:PcmWriter;
 writeFrame:(index:number)=>Promise<void>;
}):Promise<{frames:number;samples:number}>{
 const {frames,fps,sampleRate,signal,streamPcm,writeAudio,writeFrame}=options;
 const expectedSamples=frames*sampleRate/fps;
 if(!Number.isSafeInteger(frames)||frames<=0||!Number.isFinite(fps)||fps<=0||!Number.isSafeInteger(sampleRate)||sampleRate<=0||!Number.isSafeInteger(expectedSamples)||expectedSamples<0)
  throw new Error('Invalid frame-exact audio/video clock');
 let submittedFrames=0,submittedSamples=0;
 const videoTo=async(target:number)=>{
  while(submittedFrames<Math.min(frames,target)){
   signal?.throwIfAborted();await writeFrame(submittedFrames);submittedFrames++;
  }
 };
 if(streamPcm){
  if(!writeAudio)throw new Error('Missing PCM output');
  await streamPcm(async(offset,bytes)=>{
   signal?.throwIfAborted();
   if(!Number.isSafeInteger(offset)||offset!==submittedSamples||!bytes.byteLength||bytes.byteLength%4!==0||offset+bytes.byteLength/4>expectedSamples)
    throw new Error('Non-contiguous or invalid frame-exact PCM chunk');
   const maxSamples=sampleRate*MUX_AUDIO_LEAD_SECONDS;
   for(let at=0;at<bytes.byteLength;at+=maxSamples*4){
    signal?.throwIfAborted();
    const block=bytes.subarray(at,at+maxSamples*4);
    await writeAudio(submittedSamples,block);
    submittedSamples+=block.byteLength/4;
    await videoTo(Math.floor(submittedSamples*fps/sampleRate));
   }
  });
  if(submittedSamples!==expectedSamples)throw new Error('Incomplete frame-exact PCM stream');
 }
 await videoTo(frames);
 signal?.throwIfAborted();
 return {frames:submittedFrames,samples:submittedSamples};
}
