import type {SubtitleCue} from './subtitles';

export interface TranscriptionProgress { stage: 'prepare' | 'download' | 'recognize' | 'finalize'; done?: number; total?: number }

export async function transcribeInBrowser(source:Blob, language:string, duration:number, words:number, signal:AbortSignal, progress:(update:TranscriptionProgress)=>void):Promise<SubtitleCue[]> {
  signal.throwIfAborted();
  if (!Number.isFinite(duration)||duration<=0||duration>1800) throw Error('Browser transcription supports audio up to 30 minutes.');
  if(!source.size)throw Error('Voiceover is empty.');
  if(source.size>100*1024*1024)throw Error('Browser transcription supports audio files up to 100 MB. Use shorter audio or import SRT.');
  const context=new AudioContext();
  let decoded:AudioBuffer;
  try { decoded=await context.decodeAudioData(await source.arrayBuffer()); } finally { await context.close(); }
  signal.throwIfAborted();
  if(!Number.isFinite(decoded.duration)||decoded.duration<=0||decoded.duration>1800)throw Error('Decoded audio exceeds the supported 30-minute duration or is empty.');
  const offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*16000),16000);
  const node=offline.createBufferSource();node.buffer=decoded;node.connect(offline.destination);node.start();
  const audio=(await offline.startRendering()).getChannelData(0);
  signal.throwIfAborted();
  const worker=new Worker(new URL('./browserTranscription.worker.ts',import.meta.url),{type:'module'});
  return new Promise((resolve,reject)=>{
    let settled=false;
    let timeout:ReturnType<typeof setTimeout>;
    const finish=(error?:Error,cues?:SubtitleCue[])=>{if(settled)return;settled=true;clearTimeout(timeout);worker.terminate();signal.removeEventListener('abort',cancel);error?reject(error):resolve(cues??[]);};
    const cancel=()=>finish(new DOMException('Cancelled','AbortError'));
    const resetTimeout=()=>{clearTimeout(timeout);timeout=setTimeout(()=>finish(Error('Browser Whisper stopped responding. Try a shorter audio file or import SRT.')),15*60*1000);};
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=()=>finish(Error('Browser Whisper could not start. Check your connection and browser compatibility.'));
    worker.onmessageerror=()=>finish(Error('Browser Whisper returned unreadable data.'));
    worker.onmessage=({data})=>{if(settled)return;if(data?.error)finish(Error(data.error));else if(Array.isArray(data?.cues))finish(undefined,data.cues);else if(data?.progress && ['prepare','download','recognize','finalize'].includes(data.progress.stage)){resetTimeout();progress(data.progress);}};
    if(signal.aborted){cancel();return;}
    resetTimeout();
    try{worker.postMessage({audio,language,duration,words},[audio.buffer]);}catch(error){finish(error instanceof Error?error:Error(String(error)));}
  });
}
