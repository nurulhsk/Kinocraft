import {workerBudget} from './hardwareCapabilities.mjs';
// Conservative estimates, not measured Chromium RSS. Preserve one worker for compatibility.
export function renderWorkerLimit({cores,freeBytes,width,height,payloadBytes=0}){
 if(![cores,freeBytes,width,height,payloadBytes].every(Number.isFinite)||width<=0||height<=0||payloadBytes<0)return 1;
 const perWorker=Math.max(768*1024**2, 512*1024**2+width*height*4*8+payloadBytes*3);
 return Math.max(1,Math.min(workerBudget(cores,freeBytes),Math.floor((freeBytes-1024**3)/perWorker)));
}
// Hold admission until asynchronous disposal finishes, including concurrent callers.
export function createDisposalGate(){
 let active=0;
 return {get busy(){return active>0;},async run(work){active++;try{return await work();}finally{active--;}}};
}
