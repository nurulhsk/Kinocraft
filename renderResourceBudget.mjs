import {workerBudget} from './hardwareCapabilities.mjs';
// Per-worker estimate from measured render-page RSS (~175-350MB at 1080p)
// plus raster/PNG buffers (32 bytes/pixel) and each page's own decoded copy
// of the payload assets. Always preserve one worker for compatibility.
export function renderWorkerLimit({cores,freeBytes,width,height,payloadBytes=0}){
 if(![cores,freeBytes,width,height,payloadBytes].every(Number.isFinite)||width<=0||height<=0||payloadBytes<0)return 1;
 const perWorker=Math.max(512*1024**2, 448*1024**2+width*height*4*8+payloadBytes*3);
 return Math.max(1,Math.min(workerBudget(cores,freeBytes),Math.floor((freeBytes-768*1024**2)/perWorker)));
}
// Hold admission until asynchronous disposal finishes, including concurrent callers.
export function createDisposalGate(){
 let active=0;
 return {get busy(){return active>0;},async run(work){active++;try{return await work();}finally{active--;}}};
}
