import {whisperSegmentsToCues} from './whisperCues';
import {whisperRunOptions,cleanWhisperCues,splitWhisperCuesForSrt} from './whisperLanguage';
self.onmessage=async ({data})=>{
 try {
  self.postMessage({progress:{stage:'download'}});
  const url='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
  const {pipeline,env}=await import(/* @vite-ignore */ url);
  env.allowLocalModels=false;
  env.backends.onnx.wasm.numThreads=1;
  // Forward actual byte progress for the currently downloading resource.
  // Model files have separate totals, so don't present these as an overall ETA.
  let lastFile='', lastPct=-1;
  const recognize=await pipeline('automatic-speech-recognition','onnx-community/whisper-base',{device:'wasm',dtype:'q8',progress_callback:(p:any)=>{
    if(p?.status==='progress'&&Number.isFinite(p.loaded)&&Number.isFinite(p.total)&&p.total>0){
      const file=String(p.file??'');const done=Math.max(0,Math.min(p.total,p.loaded));const pct=Math.floor(done/p.total*100);
      if(file!==lastFile||pct!==lastPct){lastFile=file;lastPct=pct;self.postMessage({progress:{stage:'download',done,total:p.total}});}
    }else if(p?.status==='initiate'||p?.status==='ready'){self.postMessage({progress:{stage:p.status==='ready'?'prepare':'download'}});}
  }});
  const options=whisperRunOptions(data.language);
  // Transformers.js 3.7.2 Whisper runs one model.generate per overlapping
  // audio window. Observe those completed calls without splitting audio,
  // changing generation options, or replacing the pipeline's own merge.
  // If the method is unavailable or cannot be observed, stay indeterminate.
  self.postMessage({progress:{stage:'recognize'}});
  const model=recognize.model;
  if(model&&typeof model.generate==='function'){
    const original=model.generate;
    const window=16000*options.chunk_length_s, jump=window-2*16000*options.stride_length_s;
    const total=Math.max(1,Math.ceil((data.audio.length-window)/jump)+1);
    let done=0;
    try{
      model.generate=async function(...args:any[]){
        const result=await original.apply(this,args);
        done++;
        // The pipeline still merges/normalizes timestamps after the final chunk.
        self.postMessage({progress:done>=total?{stage:'finalize'}:{stage:'recognize',done,total}});
        return result;
      };
    }catch{/* Keep the original recognition path indeterminate. */}
  }
  const result=await recognize(data.audio,options);
  self.postMessage({progress:{stage:'finalize'}});
  // The standard multilingual ONNX model has no cross-attention outputs.
  // Segment timestamps use Whisper timestamp tokens and do not require those outputs.
  const cues=splitWhisperCuesForSrt(cleanWhisperCues(whisperSegmentsToCues(result.chunks??[],data.duration),data.language));
  if(!cues.length)throw Error('No timestamped speech recognized. Try another language or clearer audio.');
  self.postMessage({cues});
 }catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
