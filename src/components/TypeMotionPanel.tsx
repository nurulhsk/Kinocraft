import type { CanvasElement } from '../types/studio';
import { DEFAULT_TYPE_MOTION, normalizeTypeMotion, TYPE_EFFECTS, type TypeMotionSettings } from '../utils/typeMotion';
const labels=['Soft fade','Staggered rise','Descending reveal','Horizontal slide','Scale reveal','Horizontal flip','Mask wipe','Stepped typing','Focus reveal','Accent gradient','Number counter','Arc entrance'];
export function TypeMotionPanel({element,onChange,onPreview}:{element:CanvasElement;onChange:(v:TypeMotionSettings|undefined)=>void;onPreview:()=>void}){
 const active=normalizeTypeMotion(element.typeMotion),s=active??DEFAULT_TYPE_MOTION;
 const update=(patch:Partial<TypeMotionSettings>)=>onChange({...s,...patch});
 const cls='w-full rounded-md bg-[#0F1115] border border-[#303846] px-2 py-2 text-xs text-[#F4F6F8]';
 return <div className="space-y-3 text-xs text-[#CBD5E1]">
 <label className="flex items-center gap-2"><input type="checkbox" checked={!!active} onChange={e=>onChange(e.target.checked?{...DEFAULT_TYPE_MOTION}:undefined)}/> Enable TypeMotion</label>
 {active&&<><label className="block space-y-1">Animation<select className={cls} value={s.effect} onChange={e=>update({effect:e.target.value as TypeMotionSettings['effect']})}>{TYPE_EFFECTS.map((v,i)=><option key={v} value={v}>{labels[i]}</option>)}</select></label>
 {s.effect!=='counter'&&<label className="block space-y-1">Animate by<select className={cls} value={s.split} onChange={e=>update({split:e.target.value as TypeMotionSettings['split']})}><option value="word">Word</option><option value="character">Character (Latin text)</option><option value="line">Line</option></select></label>}
 {([{key:'duration',label:'Duration per unit (s)',min:.1,max:5,step:.05},{key:'stagger',label:'Stagger (s)',min:0,max:.5,step:.005},{key:'distance',label:'Travel distance',min:0,max:150,step:1}] as const).filter(f=>s.effect!=='counter'||f.key==='duration').map(f=><label key={f.key} className="block space-y-1"><span className="flex justify-between">{f.label}<span>{s[f.key]}</span></span><input className="w-full accent-[#FF5722]" type="range" min={f.min} max={f.max} step={f.step} value={s[f.key]} onChange={e=>update({[f.key]:Number(e.target.value)})}/></label>)}
 {s.effect!=='counter'&&<label className="flex gap-2"><input type="checkbox" checked={s.reverse} onChange={e=>update({reverse:e.target.checked})}/> Reverse reveal order</label>}
 {s.effect==='gradient'&&<label className="flex justify-between items-center">Accent color<input type="color" value={s.accent} onChange={e=>update({accent:e.target.value})}/></label>}
 {s.effect==='counter'&&<label className="block space-y-1">Starting number<input className={cls} type="number" value={s.startValue} onChange={e=>update({startValue:Number(e.target.value)})}/><span className="block text-[#9AA3B2]">Use a single number with optional prefix/suffix, e.g. 42.5%.</span></label>}
 <button type="button" className="w-full bg-[#252B39] hover:bg-[#FF5722] rounded-md py-2" onClick={onPreview}>Preview scene motion</button>
 <p className="text-[#9AA3B2] leading-relaxed">Starts at the layer delay; existing layer motion still applies. Long stagger sequences may exceed the clip. Complex scripts use word shaping automatically.</p></>}
 </div>;
}
