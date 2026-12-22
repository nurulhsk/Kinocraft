import {MotionGraphPanel} from './MotionGraphPanel';
import { useState } from 'react';
import type { CanvasElement } from '../types/studio';
import {clipWindow} from '../utils/layerClips';
import {MOTION_PROPERTIES,MOTION_LIMITS,KEY_EASINGS,normalizeTracks,motionPose,putKey,removeKey,emphasisTracks,type MotionTracks,type MotionProperty,type KeyEasing} from '../utils/motionComposer';
const input='w-full min-w-0 rounded bg-[#141922] border border-[#394353] px-1 py-1 text-xs text-[#F4F6F8]';
const button='rounded border border-[#394353] px-2 py-1 text-xs text-[#CBD5E1] hover:border-[#FF784B] disabled:opacity-40';
const labels:Record<MotionProperty,string>={x:'Position X (%)',y:'Position Y (%)',scale:'Scale (×)',rotation:'Rotation (°)',opacity:'Opacity (0–1)'};
export function MotionComposerPanel({element,duration,time,onChange,onSeek}:{element:CanvasElement;duration:number;time:number;onChange:(tracks:MotionTracks)=>void;onSeek:(time:number)=>void}){
 const [property,setProperty]=useState<MotionProperty>('x');const [preset,setPreset]=useState('');const [message,setMessage]=useState('');
 const tracks=normalizeTracks(element.motionTracks),keys=tracks[property]??[],window=clipWindow(element,duration),length=window.end-window.start;
 const progress=length>0?Math.max(0,Math.min(1,(time-window.start)/length)):0;
 const pose=motionPose({...element,physicsMotion:undefined},progress*length,length);const disabled=!!element.locked||length<=0;
 const add=()=>onChange(putKey(tracks,property,{at:progress,value:pose[property],easing:'smooth'}));
 return <section className="space-y-2 rounded-lg border border-[#394353] bg-[#1B222D] p-3">
 <h3 className="text-sm font-semibold text-[#80D4C7]">Motion Composer™</h3>
 <p className="text-[10px] text-[#9AA3B2]">Keys use clip-relative time (0–100%). Trimming scales their timing. Values hold outside the keyed interval. Easing applies to the next key.</p>
 <fieldset disabled={disabled} className="space-y-2 min-w-0">
 <select aria-label="Animated property" className={input} value={property} onChange={e=>setProperty(e.target.value as MotionProperty)}>{MOTION_PROPERTIES.map(p=><option key={p} value={p}>{labels[p]}{tracks[p]?.length?` (${tracks[p]?.length})`:''}</option>)}</select>
 <div className="relative h-8 rounded bg-[#10151D] border border-[#394353]" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();onSeek(window.start+Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*length);}}>
 <span className="absolute inset-y-0 w-px bg-[#FF784B] pointer-events-none" style={{left:`${progress*100}%`}}/>
 {keys.map(k=><button type="button" aria-label={`Seek to key ${k.at*100}%`} title={`${(k.at*100).toFixed(2)}%`} key={k.at} className="absolute top-2 text-[#80D4C7] -translate-x-1/2" style={{left:`${k.at*100}%`}} onClick={e=>{e.stopPropagation();onSeek(window.start+k.at*length);}}>◆</button>)}
 </div>
 <div className="flex flex-wrap gap-1"><button type="button" className={button} onClick={add}>+ Key at {(progress*100).toFixed(1)}%</button><button type="button" className={button} onClick={()=>onChange({...tracks,[property]:[]})}>Clear track</button></div>
 <div className="grid grid-cols-[1fr_1fr] gap-1 text-[10px] text-[#9AA3B2]"><span>Time (%)</span><span>Value</span></div>
 {keys.map(k=><div key={k.at} className="grid grid-cols-[1fr_1fr] gap-1 items-center rounded bg-[#222B38] p-1">
 <input aria-label="Key time percent" key={`${k.at}-time`} className={input} type="number" min={0} max={100} step={0.1} defaultValue={Number((k.at*100).toFixed(2))} onBlur={e=>{const v=e.target.valueAsNumber;if(Number.isFinite(v)&&v/100!==k.at)onChange(putKey(removeKey(tracks,property,k.at),property,{...k,at:v/100}));}}/>
 <input aria-label="Key value" className={input} type="number" min={MOTION_LIMITS[property][0]} max={MOTION_LIMITS[property][1]} step={property==='opacity'||property==='scale'?0.05:1} value={k.value} onChange={e=>{if(Number.isFinite(e.target.valueAsNumber))onChange(putKey(tracks,property,{...k,value:e.target.valueAsNumber}));}}/>
 <select aria-label="Segment easing" className={input} value={k.easing} onChange={e=>onChange(putKey(tracks,property,{...k,easing:e.target.value as KeyEasing}))}>{KEY_EASINGS.map(v=><option key={v}>{v}</option>)}</select><button type="button" className={button} onClick={()=>onChange(removeKey(tracks,property,k.at))}>Delete</button>
 </div>)}
 <div className="rounded border border-[#394353] p-2 space-y-1"><p className="text-xs font-medium text-[#80D4C7]">Narration emphasis</p><p className="text-[10px] text-[#9AA3B2]">Seek to a spoken accent, then add an editable scale pulse. Existing scale keys are protected.</p><button type="button" className={button} disabled={!!tracks.scale?.length||progress*length<.12||progress*length+.25>length} onClick={()=>{onChange(emphasisTracks(tracks,progress*length,length,.045));setProperty('scale');}}>Add emphasis at playhead</button></div>
 <MotionGraphPanel key={property} tracks={tracks} property={property} length={length} onChange={onChange} onSeek={p=>onSeek(window.start+p*length)}/>
 <p className="text-[10px] text-[#9AA3B2]">Sampled value: {pose[property].toFixed(3)} · Legacy entrance/loop/exit effects combine with these tracks.</p>
 <div className="flex flex-wrap gap-1"><button type="button" className={button} onClick={()=>{setPreset(JSON.stringify(tracks,null,2));setMessage('Copy the JSON to reuse this motion.');}}>Export preset JSON</button><button type="button" className={button} onClick={()=>{try{const parsed=JSON.parse(preset);const normalized=normalizeTracks(parsed);if(!Object.keys(normalized).length)throw Error('No valid keyframes');onChange(normalized);setMessage('Preset applied (replaced tracks).');}catch{setMessage('Invalid preset: provide valid motion track JSON.');}}}>Import preset</button></div>
 <textarea aria-label="Motion preset JSON" className={input} rows={3} value={preset} onChange={e=>setPreset(e.target.value)} placeholder="Paste or copy reusable motion JSON"/>
 {message&&<p role="status" className="text-[10px] text-[#CBD5E1]">{message}</p>}
 </fieldset>{disabled&&<p className="text-xs text-[#9AA3B2]">Unlock the layer and give it a nonzero clip duration to edit.</p>}
 </section>;
}
