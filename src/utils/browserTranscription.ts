import type {SubtitleCue} from './subtitles';

export async function transcribeInBrowser(source:Blob, language:string, duration:number, words:number, signal:AbortSignal, progress:(message:string)=>void):Promise<SubtitleCue[]> {
  signal.throwIfAborted();
  if (!Number.isFinite(duration)||duration<=0||duration>1800) throw Error('Browser transcription supports audio up to 30 minutes.');
  const context=new AudioContext();
  let decoded:AudioBuffer;
  try { decoded=await context.decodeAudioData(await source.arrayBuffer()); } finally { await context.close(); }
  signal.throwIfAborted();
  const offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*16000),16000);
  const node=offline.createBufferSource();node.buffer=decoded;node.connect(offline.destination);node.start();
  const audio=(await offline.startRendering()).getChannelData(0);
  signal.throwIfAborted();
  const worker=new Worker(new URL('./browserTranscription.worker.ts',import.meta.url),{type:'module'});
  return new Promise((resolve,reject)=>{
    const finish=(error?:Error,cues?:SubtitleCue[])=>{worker.terminate();signal.removeEventListener('abort',cancel);error?reject(error):resolve(cues??[]);};
    const cancel=()=>finish(new DOMException('Cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=()=>finish(Error('Browser Whisper could not start. Check your connection and browser compatibility.'));
    worker.onmessage=({data})=>{if(data.error)finish(Error(data.error));else if(data.cues)finish(undefined,data.cues);else if(data.progress)progress(data.progress);};
    if(signal.aborted){cancel();return;}
    worker.postMessage({audio,language,duration,words},[audio.buffer]);
  });
}
