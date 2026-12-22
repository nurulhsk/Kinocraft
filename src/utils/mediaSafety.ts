/** Clamp the editor's Foley loop range before calculating a nonzero period. */
export function foleyPulsePeriod(speed?:number):number {
 const safe=typeof speed==='number'&&Number.isFinite(speed)?Math.max(.4,Math.min(2.5,speed)):1;
 return Number((1.1/safe).toFixed(3));
}
/** Bounded, finite SVG path even with corrupt waveform metadata. */
export function waveformPreviewPath(data:readonly number[]):string {
 if(!data.length)return '';
 const n=Math.min(480,data.length);
 return Array.from({length:n},(_,i)=>{
  const from=Math.floor(i*data.length/n),end=Math.max(from+1,Math.floor((i+1)*data.length/n));
  let peak=0;
  for(let j=from;j<end;j++)if(Number.isFinite(data[j]))peak=Math.max(peak,Math.min(1,Math.abs(data[j])));
  const x=(i+.5)*1000/n,h=Math.max(1,peak*14);
  return 'M'+x.toFixed(2)+' '+(16-h).toFixed(2)+'V'+(16+h).toFixed(2);
 }).join(' ');
}
/** Abort fetches and stop awaiting noninterruptible browser media operations. */
export async function boundedMediaTask<T>(task:(signal:AbortSignal)=>Promise<T>,parent:AbortSignal|undefined,timeoutMs:number,message:string):Promise<T>{
 parent?.throwIfAborted();
 const controller=new AbortController();
 const abort=()=>controller.abort(parent?.reason);
 parent?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(Error(message)),timeoutMs);
 let onAbort:()=>void=()=>{};
 try{
  const interrupted=new Promise<never>((_,reject)=>{
   onAbort=()=>reject(controller.signal.reason);
   controller.signal.addEventListener('abort',onAbort,{once:true});
   if(controller.signal.aborted)onAbort();
  });
  if(parent?.aborted)abort();
  const work=Promise.resolve().then(()=>{controller.signal.throwIfAborted();return task(controller.signal);});
  return await Promise.race([work,interrupted]);
 }finally{clearTimeout(timer);parent?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',onAbort);}
}
