import { useState } from 'react';
import type { CanvasElement } from '../types/studio';
import { PARTS, defaultParts, newPart, type ScenePart, type ScenePartKind } from '../utils/sceneBuilder';
export function SceneBuilderPanel({element,onChange}:{element:CanvasElement;onChange:(parts:ScenePart[])=>void}){
 const parts=element.sceneParts??defaultParts(element.graphicKind);
 const [selected,setSelected]=useState(''); const [kind,setKind]=useState<ScenePartKind>('tree');
 const part=parts.find(p=>p.id===selected)??parts[parts.length-1];
 const edit=(patch:Partial<ScenePart>)=>{if(part)onChange(parts.map(p=>p.id===part.id?{...p,...patch}:p));};
 const add=()=>{const p=newPart(kind,crypto.randomUUID());onChange([...parts,p]);setSelected(p.id);};
 const reorder=(delta:number)=>{if(!part)return;const i=parts.indexOf(part),j=i+delta;if(j<0||j>=parts.length)return;const next=[...parts];[next[i],next[j]]=[next[j],next[i]];onChange(next);};
 const button='rounded border border-[#394353] px-2 py-1 text-xs disabled:opacity-40';
 return <section className="space-y-3 border-t border-[#252A36] pt-3 text-[#CBD5E1]">
 <h3 className="text-xs font-semibold text-white">SceneBuilder · Component layers</h3>
 <div className="flex gap-2"><select aria-label="Component type" className="min-w-0 flex-1 bg-[#202632] text-xs rounded p-1" value={kind} onChange={e=>setKind(e.target.value as ScenePartKind)}>{PARTS.map(p=><option key={p.kind} value={p.kind}>{p.label}</option>)}</select><button className={button} onClick={add}>Add</button></div>
 <div className="max-h-40 overflow-y-auto space-y-1">{[...parts].reverse().map(p=><button key={p.id} className={`block w-full text-left rounded px-2 py-1 text-xs ${part?.id===p.id?'bg-[#394353]':'bg-[#202632]'}`} onClick={()=>setSelected(p.id)}>{p.visible?'●':'○'} {PARTS.find(k=>k.kind===p.kind)?.label} · {p.id.slice(-4)}</button>)}</div>
 {part&&<><div className="flex flex-wrap gap-1"><button className={button} onClick={()=>edit({visible:!part.visible})}>{part.visible?'Hide':'Show'}</button><button className={button} onClick={()=>reorder(1)} disabled={parts.indexOf(part)===parts.length-1}>Forward</button><button className={button} onClick={()=>reorder(-1)} disabled={parts.indexOf(part)===0}>Back</button><button className={button} onClick={()=>{const copy={...part,id:crypto.randomUUID(),x:Math.min(100,part.x+5)};onChange([...parts,copy]);setSelected(copy.id);}}>Duplicate</button><button className={button} onClick={()=>onChange(parts.filter(p=>p.id!==part.id))}>Delete</button></div>
 {([{key:'x',label:'Horizontal position',min:0,max:100,step:1},{key:'y',label:'Vertical position',min:0,max:100,step:1},{key:'size',label:'Size',min:5,max:120,step:1},{key:'rotation',label:'Rotation',min:-180,max:180,step:1},{key:'opacity',label:'Opacity',min:0,max:1,step:.05},{key:'speed',label:'Motion speed',min:0,max:4,step:.05}] as const).map(c=><label key={c.key} className="block text-xs">{c.label}: {part[c.key]}<input type="range" className="block w-full" min={c.min} max={c.max} step={c.step} value={part[c.key]} onChange={e=>edit({[c.key]:Number(e.target.value)})}/></label>)}
 <label className="flex justify-between text-xs">Component color<input type="color" value={part.color} onChange={e=>edit({color:e.target.value})}/></label></>}
 <button className={button} onClick={()=>{onChange(defaultParts(element.graphicKind));setSelected('');}}>Restore starter layout</button>
 </section>;
}
