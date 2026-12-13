/** Limit concurrent work; cancel siblings and stop scheduling after the first failure. */
export async function boundedLoad<T>(items:readonly T[],limit:number,load:(item:T,signal:AbortSignal)=>Promise<void>,signal?:AbortSignal):Promise<void>{
 if(!Number.isInteger(limit)||limit<1)throw Error('Invalid concurrency limit');
 signal?.throwIfAborted();
 const controller=new AbortController();
 const abort=()=>controller.abort(signal?.reason);
 signal?.addEventListener('abort',abort,{once:true});
 let next=0;
 try{
  if(signal?.aborted)abort();
  const worker=async()=>{
   while(!controller.signal.aborted&&next<items.length){
    const item=items[next++];
    try{await load(item,controller.signal);}
    catch(error){if(!controller.signal.aborted)controller.abort(error);throw error;}
   }
  };
  await Promise.allSettled(Array.from({length:Math.min(limit,items.length)},()=>worker()));
  controller.signal.throwIfAborted();
 }finally{signal?.removeEventListener('abort',abort);}
}
