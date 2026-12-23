import { useState,useEffect,useRef } from 'react';
import {executePulsePlan} from '../utils/pulseExecution';
import {buildScriptPulseInput,retainValidatedGeneration} from '../utils/pulseUiCommit';
import {assertGeneratedScenes} from '../utils/pulseGenerationSafety';
import {assertPulseVisualIntent} from '../utils/pulseVisualIntent';
import {openLocalDirectorSession,type LocalDirectorSession} from '../utils/localDirectorClient';
import {reviewExecutedPulseScenes} from '../utils/reviewExecutedPulseScenes';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {readPulsePreferences} from '../utils/pulsePreferences';
import type { AspectRatio, Scene, VoiceoverVisualStyle,LibraryAsset,VoiceoverTrackMeta } from '../types/studio';
import { splitScript, type ScriptBeat, type ScriptLayout } from '../utils/scriptToScene';
const field='w-full rounded-md border border-[#394353] bg-[#10151D] px-3 py-2 text-sm';
export function ScriptToSceneModal({ratio,onClose,onApply,hasVoiceover,useLocalDirector=false,assets=[]}:{ratio:AspectRatio;onClose:()=>void;onApply:(scenes:Scene[],replace:boolean)=>void;hasVoiceover:boolean;useLocalDirector?:boolean;assets?:LibraryAsset[]}){
 const [script,setScript]=useState(''),[wpm,setWpm]=useState(145),[lang,setLang]=useState('en'),[style,setStyle]=useState<VoiceoverVisualStyle>('documentary'),[beats,setBeats]=useState<ScriptBeat[]>([]),[error,setError]=useState(''),[replace,setReplace]=useState(false),[animatedExplainer,setAnimatedExplainer]=useState(true);
 const generation=useRef<AbortController|null>(null);const [generating,setGenerating]=useState(false),[status,setStatus]=useState('');
 useEffect(()=>()=>{generation.current?.abort();generation.current=null;},[]);
 const close=()=>{generation.current?.abort();onClose();};
 const publish=async()=>{
  if(generation.current||!beats.length||hasVoiceover)return;
  if(replace&&!window.confirm('Replace existing scenes? You can undo this change.'))return;
  const controller=new AbortController();generation.current=controller;setGenerating(true);setError('');let session:LocalDirectorSession|undefined;
  const check=()=>{controller.signal.throwIfAborted();if(generation.current!==controller)throw new DOMException('Cancelled','AbortError');};
  const progress=(s:string)=>{if(!controller.signal.aborted&&generation.current===controller)setStatus(s);};
  try{
   const original=buildScriptPulseInput(beats,style,ratio,animatedExplainer);const duration=original.reduce((a,s)=>a+s.duration,0);const catalog=[...assets,...getBuiltInAssetCatalog()];let direction=null;
   if(useLocalDirector){session=openLocalDirectorSession(original.map(s=>s.caption),progress,undefined,controller.signal);direction=(await session.direction).direction;check();}
   progress('Building real editable visuals…');
   const execution=executePulsePlan([original,catalog,[],[],ratio,undefined,readPulsePreferences()],false,direction);
   const validate=(scenes:Scene[])=>{assertGeneratedScenes(scenes,duration);assertPulseVisualIntent(scenes,execution.visualRequirements);};
   const voice:VoiceoverTrackMeta={name:'Script only',audioUrl:'',durationSec:duration,waveform:[],beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:style};
   const scenes=await retainValidatedGeneration(execution.scenes,validate,session&&direction?async candidate=>(await reviewExecutedPulseScenes({scenes:candidate,original,execution,assets:catalog,aspectRatio:ratio,voice,manualAudioMaster:true,enableAutoFoley:false,session:session!,signal:controller.signal,progress})).scenes:undefined,controller.signal,()=>progress('Local review unavailable; validated visuals retained.'));
   check();onApply(scenes,replace);
  }catch(error){if(!controller.signal.aborted&&generation.current===controller)setError(error instanceof Error?error.message:String(error));}
  finally{session?.close();if(generation.current===controller){generation.current=null;setGenerating(false);}}
 };

 const reset=()=>{setBeats([]);setError('');}; const change=(i:number,p:Partial<ScriptBeat>)=>setBeats(old=>old.map((b,j)=>j===i?{...b,...p}:b));
 return <div role="dialog" aria-modal="true" aria-label="Script to Scene" onKeyDown={e=>{if(e.key==='Escape')close();}} className="kc-pulse-overlay fixed inset-0 z-[100] bg-black/75 flex items-center justify-center md:p-6"><div className="kc-pulse-dialog kc-pulse-scroll w-full max-w-5xl min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain md:rounded-xl border border-[#394353] bg-[#171B23] text-white p-3 md:p-5 space-y-4 studio-scroll"><header className="flex items-center justify-between"><div><h2 className="text-xl font-semibold">PulseCut · Local script storyboard</h2><p className="text-xs text-[#9AA3B2]">Narration → editable visual storyboard</p></div><button type="button" onClick={close} className="px-3 py-2 rounded bg-white/10">Back to PulseCut</button></header>
 <fieldset disabled={generating} className="space-y-4"><label className="block text-xs">Narration script<textarea autoFocus className={field+' mt-1'} rows={7} maxLength={60000} value={script} onChange={e=>{setScript(e.target.value);reset();}} placeholder="Paste your narration here…"/></label>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3"><label className="text-xs">Language<select className={field} value={lang} onChange={e=>{setLang(e.target.value);reset();}}><option value="en">English</option><option value="hi">Hindi</option><option value="bn">Bengali</option></select></label><label className="text-xs">Estimated words/minute<input className={field} type="number" min={60} max={240} value={wpm} onChange={e=>{setWpm(Number(e.target.value));reset();}}/></label><label className="text-xs">Visual style<select className={field} value={style} onChange={e=>setStyle(e.target.value as VoiceoverVisualStyle)}>{['documentary','editorial','kinetic','data'].map(s=><option key={s}>{s}</option>)}</select></label></div>
 <button type="button" disabled={!script.trim()} className="px-4 py-2 rounded bg-[#FF5722] font-semibold disabled:opacity-40" onClick={()=>{try{setBeats(splitScript(script,wpm,lang));setError('');}catch(e){setError(String(e));}}}>Build storyboard</button>
 {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
 {beats.length>0&&<section className="space-y-2"><div className="flex justify-between text-sm"><strong>{beats.length} scenes</strong><span>{beats.reduce((s,b)=>s+b.duration,0).toFixed(1)}s estimated</span></div>{beats.map((b,i)=><div key={i} className="grid grid-cols-1 md:grid-cols-[40px_1fr_140px_90px_70px] gap-2 items-center border border-white/10 rounded-lg p-2"><span className="text-xs text-[#9AA3B2]">{i+1}</span><textarea aria-label={`Scene ${i+1} narration`} className={field} rows={2} value={b.text} onChange={e=>change(i,{text:e.target.value})}/><select aria-label={`Scene ${i+1} layout`} className={field} value={b.layout} onChange={e=>change(i,{layout:e.target.value as ScriptLayout})}>{['editorial','figure','comparison','topic'].map(l=><option key={l}>{l}</option>)}</select><input aria-label={`Scene ${i+1} seconds`} className={field} type="number" min={1} max={12} step={.1} value={b.duration} onChange={e=>change(i,{duration:Number(e.target.value)})}/><button type="button" className="text-xs text-[#FCA5A5]" onClick={()=>setBeats(old=>old.filter((_,j)=>i!==j))}>Remove</button></div>)}</section>}
 <label className="flex items-center gap-2 text-sm text-[#B6DCA0]"><input type="checkbox" checked={animatedExplainer} onChange={e=>setAnimatedExplainer(e.target.checked)}/> Auto-build layered animated explainer (offline; editable layers)</label>
 <p className="text-xs text-[#B6DCA0]">Need-based scene construction · actual editable illustrations and appropriate alternative engines. Captions remain separate.</p>
 <p className="text-xs text-[#AAB4C4]">Local production engines. Only figures explicitly present in the script are used. Timing is estimated, not synchronized to recorded narration.</p>
 {hasVoiceover&&<p className="text-xs text-[#FCD34D]">This project contains recorded narration. Use a project without voiceover to avoid changing its synchronization.</p>}
 <footer className="flex flex-wrap items-center justify-between gap-3"><label className="text-xs flex gap-2 items-center"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>Replace existing scenes (otherwise append)</label><button type="button" disabled={!beats.length||hasVoiceover||generating} className="bg-[#FF5722] rounded px-4 py-2 font-semibold disabled:opacity-40" onClick={()=>void publish()}>{generating?'Building visuals…':'Add to project'}</button></footer></fieldset>{status&&<p role="status" className="text-xs text-[#B6DCA0]">{status}</p>}{generating&&<button type="button" onClick={()=>{generation.current?.abort();setStatus('Cancelling…');}} className="px-3 py-2 rounded bg-white/10">Cancel build</button>}</div></div>;
}
