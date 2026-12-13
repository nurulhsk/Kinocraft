import {whisperSegmentsToCues} from './whisperCues';
self.onmessage=async ({data})=>{
 try {
  self.postMessage({progress:'Downloading multilingual Whisper model (first use may take several minutes)…'});
  const url='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
  const {pipeline,env}=await import(/* @vite-ignore */ url);
  env.allowLocalModels=false;
  env.backends.onnx.wasm.numThreads=1;
  const recognize=await pipeline('automatic-speech-recognition','onnx-community/whisper-base',{device:'wasm',dtype:'q8'});
  self.postMessage({progress:'Recognizing speech on your device…'});
  const result=await recognize(data.audio,{chunk_length_s:30,stride_length_s:5,return_timestamps:true,task:'transcribe',...(data.language==='auto'?{}:{language:data.language})});
  // The standard multilingual ONNX model has no cross-attention outputs.
  // Segment timestamps use Whisper timestamp tokens and do not require those outputs.
  const cues=whisperSegmentsToCues(result.chunks??[],data.duration);
  if(!cues.length)throw Error('No timestamped speech recognized. Try another language or clearer audio.');
  self.postMessage({cues});
 }catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
