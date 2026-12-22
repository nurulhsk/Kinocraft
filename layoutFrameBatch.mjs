// Bounded batches: render every timestamp, keep at most four frames in flight.
export const LAYOUT_BATCH_SIZE = 8;
export function validateLayoutBatch(start,count,next,total){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(count)||start!==next||count<1||count>LAYOUT_BATCH_SIZE||start+count>total) throw Error('Unexpected shared layout frame sequence');
}
export async function renderLayoutBatch({start,count,encoder,renderer,check,inspect,persist=/** @type {((index:number,frame:Buffer)=>Promise<void>)|undefined} */ (undefined)}){
 validateLayoutBatch(start,count,encoder.count,encoder.settings.frames);
 const workers=Number.isInteger(renderer.concurrency)?Math.max(1,Math.min(4,renderer.concurrency)):1;
 for(let base=start;base<start+count;base+=workers){
  check();
  const length=Math.min(workers,start+count-base);
  const results=await Promise.allSettled(Array.from({length},(_,worker)=>Promise.resolve().then(()=>renderer.frame((base+worker)/encoder.settings.fps,worker))));
  check();
  for(const result of results)if(result.status==='rejected')throw result.reason;
  for(let worker=0;worker<length;worker++){
   check();
   const index=base+worker,frame=results[worker].value;
   if(persist)await persist(index,frame);
   await encoder.addFrame(index,frame);
   if(inspect)await inspect(index,frame);
   check();
  }
 }
 return encoder.count;
}
