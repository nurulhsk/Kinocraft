import type {SubtitleCue,SubtitleWord} from './subtitles';
self.onmessage=async ({data})=>{
 try {
  self.postMessage({progress:'Downloading multilingual Whisper model (first use may take several minutes)…'});
  const url='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
  const {pipeline,env}=await import(/* @vite-ignore */ url);
  env.allowLocalModels=false;
  env.backends.onnx.wasm.numThreads=1;
  const recognize=await pipeline('automatic-speech-recognition','onnx-community/whisper-base',{device:'wasm',dtype:'q8'});
  self.postMessage({progress:'Recognizing speech on your device…'});
  const result=await recognize(data.audio,{chunk_length_s:30,stride_length_s:5,return_timestamps:'word',task:'transcribe',...(data.language==='auto'?{}:{language:data.language})});
  const cues:SubtitleCue[]=[];let group:SubtitleWord[]=[];
  const flush=()=>{if(!group.length)return;const text=group.map(w=>w.text).join('').trim();if(text)cues.push({startSec:group[0].startSec,endSec:group[group.length-1].endSec,text,wordTimes:group});group=[];};
  let end=0;
  for(const chunk of result.chunks??[]){
   const [a,b]=chunk.timestamp??[];if(typeof a!=='number'||typeof b!=='number'||!Number.isFinite(a)||!Number.isFinite(b)||!chunk.text?.trim())continue;
   const startSec=Math.max(end,Math.round(a*1000)/1000),endSec=Math.min(Math.floor(data.duration*1000)/1000,Math.round(b*1000)/1000);
   if(endSec<=startSec)continue;
   group.push({startSec,endSec,text:chunk.text});end=endSec;
   if(group.length>=data.words||endSec-group[0].startSec>=5||/[.!?।॥]$/.test(chunk.text.trim()))flush();
  }
  flush();if(!cues.length)throw Error('No timestamped speech recognized. Try another language or clearer audio.');
  self.postMessage({cues});
 }catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
