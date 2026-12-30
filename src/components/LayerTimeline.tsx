import { useState, useRef, useMemo, useEffect } from 'react';
import type { CanvasElement, Scene } from '../types/studio';
import {clipWindow,editClip,snapClipDelta,type ClipWindow} from '../utils/layerClips';
import {panelOrder} from '../utils/layerOrder';
import {formatTimecode} from '../utils/timeline';
import {deleteKineticKeyframe,moveKineticKeyframe,setKineticEasing,type EasingName} from '../utils/kineticType';
type Props={open?:boolean;onOpenChange?:(open:boolean)=>void;scene:Scene; time:number; selected:string|null; onSeek:(t:number)=>void; onSelect:(id:string)=>void; onUpdate:(id:string,patch:Partial<CanvasElement>)=>void; onDuplicate:(id:string)=>void; onDelete:(id:string)=>void; onAddKinetic?:()=>void};
export function LayerTimeline({open:controlledOpen,onOpenChange,scene,time,selected,onSeek,onSelect,onUpdate,onDuplicate,onDelete,onAddKinetic}:Props){
 const [internalOpen,setInternalOpen]=useState(false),[zoom,setZoom]=useState(100),[snap,setSnap]=useState(true);
 const open=controlledOpen??internalOpen;
 const setOpen=onOpenChange??setInternalOpen;
 const [draft,setDraft]=useState<{id:string;window:ClipWindow}|null>(null);
 const [selKf,setSelKf]=useState<{letter:number;time:number}|null>(null);
 const [kfDraft,setKfDraft]=useState<{letter:number;from:number;to:number}|null>(null);
 const kfDrag=useRef<{letter:number;from:number;pointerId:number;x:number;to:number}|null>(null);
 const drag=useRef<{id:string;pointerId:number;x:number;w:ClipWindow;mode:'move'|'start'|'end';next:ClipWindow;sceneId:string}|null>(null);
 const rulerPointer=useRef<number|null>(null);
 useEffect(()=>{drag.current=null;rulerPointer.current=null;setDraft(null)},[scene.id,open]);
 const duration=Math.max(.001,scene.duration), width=Math.max(360,duration*zoom);
 const elements=useMemo(()=>panelOrder(scene.elements),[scene.elements]);
 const snapEdges=useMemo(()=>elements.flatMap(el=>{const w=clipWindow(el,duration);return [{id:el.id,time:w.start},{id:el.id,time:w.end}]}),[elements,duration]);
 const active=elements.find(e=>e.id===selected);
 const kineticExpanded=!!(active?.kinetic);
 const button='px-2 py-1 rounded bg-[#252b37] hover:bg-[#394253] disabled:opacity-40';
 return <section className="shrink-0 border-t border-[#303744] bg-[#151820] text-xs">
 <div className={`${open?'flex':'hidden lg:flex'} flex-wrap gap-2 items-center px-3 py-2`}><button className={button} onClick={()=>setOpen(!open)}>{open?'Hide':'Show'} layer timeline</button>{open&&<><span className="text-[#aab2bf] truncate">{scene.title} · {formatTimecode(time)}</span><label>Zoom <input type="range" min="30" max="300" value={zoom} onChange={e=>setZoom(+e.target.value)}/></label><label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Snap</label>{active&&(['start','end'] as const).map(edge=><label key={active.id+edge+JSON.stringify(active.clipWindow)}>{edge} <input aria-label={`Clip ${edge} seconds`} type="number" step="0.001" min="0" max={duration} disabled={active.locked} defaultValue={clipWindow(active,duration)[edge]} className="w-20 bg-[#202632] px-1" onBlur={e=>{const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value)){const w=clipWindow(active,duration);const next=editClip(w,edge,value-w[edge],duration);if(next.start!==w.start||next.end!==w.end)onUpdate(active.id,{clipWindow:next});}else e.currentTarget.value=String(clipWindow(active,duration)[edge]);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}<button className={button} disabled={!active||active.locked} onClick={()=>active&&onUpdate(active.id,{clipWindow:undefined})}>Full scene</button><button className={button} disabled={!active||active.locked} onClick={()=>active&&onDuplicate(active.id)}>Duplicate</button><button className={button} disabled={!active||active.locked} onClick={()=>active&&onDelete(active.id)}>Delete</button></>}</div>
 {open&&<div className={`${kineticExpanded?'max-h-[48vh]':'max-h-[26vh]'} overflow-auto`}><div style={{width:width+170}} className="relative">
 <div className="flex sticky top-0 z-20 bg-[#202632]"><div className="w-[170px] shrink-0 px-2 py-1">Layer / visibility / lock</div><div className="relative h-7 cursor-crosshair touch-none" style={{width}} onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;rulerPointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);const r=e.currentTarget.getBoundingClientRect();onSeek(Math.max(0,Math.min(Math.max(0,duration-0.000001),(e.clientX-r.left)/width*duration)))}} onPointerMove={e=>{if(rulerPointer.current!==e.pointerId)return;const r=e.currentTarget.getBoundingClientRect();onSeek(Math.max(0,Math.min(Math.max(0,duration-0.000001),(e.clientX-r.left)/width*duration)))}} onPointerUp={e=>{if(rulerPointer.current!==e.pointerId)return;rulerPointer.current=null;const r=e.currentTarget.getBoundingClientRect();onSeek(Math.max(0,Math.min(Math.max(0,duration-0.000001),(e.clientX-r.left)/width*duration)))}} onPointerCancel={()=>{rulerPointer.current=null}} onLostPointerCapture={()=>{rulerPointer.current=null}}>{Array.from({length:Math.min(101,Math.ceil(duration)+1)},(_,i)=>{const t=i*Math.max(1,Math.ceil(duration/100));return t<=duration?<span key={i} className="absolute border-l border-[#657080] pl-1 h-full text-[#b8c1ce]" style={{left:t/duration*width}}>{t}s</span>:null})}</div></div>
 {elements.map(el=>{const w=draft?.id===el.id?draft.window:clipWindow(el,duration);return <div key={el.id}><div className={`flex ${kineticExpanded?'h-7':'h-9'} border-b border-[#29313c]`}>
 <div className="w-[170px] shrink-0 flex items-center gap-1 px-2 bg-[#202632]"><button className="truncate flex-1 text-left" onClick={()=>onSelect(el.id)}>{el.label}</button><button title="Visibility" className={button} onClick={()=>onUpdate(el.id,{hidden:!el.hidden})}>{el.hidden?'Off':'On'}</button><button title="Lock" className={button} onClick={()=>onUpdate(el.id,{locked:!el.locked})}>{el.locked?'L':'U'}</button></div>
 <div className="relative" style={{width,backgroundImage:'linear-gradient(to right,#303744 1px,transparent 1px)',backgroundSize:`${width/duration}px 100%`}}>
 <div className={`absolute top-1 ${kineticExpanded?'h-5':'h-7'} rounded border flex items-center overflow-hidden touch-none ${selected===el.id?'border-[#ff784b] bg-[#61402d]':'border-[#536b80] bg-[#30475b]'} ${el.hidden?'opacity-40':''}`} style={{left:w.start/duration*width,width:Math.max(1,(w.end-w.start)/duration*width)}}
 onPointerDown={e=>{if(!e.isPrimary||e.button!==0||drag.current)return;onSelect(el.id); if(el.locked)return; e.preventDefault(); const mode=(e.target as HTMLElement).dataset.edge as 'start'|'end'|undefined;drag.current={id:el.id,pointerId:e.pointerId,x:e.clientX,w,mode:mode||'move',next:w,sceneId:scene.id};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const d=drag.current;if(!d||d.pointerId!==e.pointerId||d.id!==el.id||d.sceneId!==scene.id)return;let delta=(e.clientX-d.x)/width*duration;if(snap)delta=snapClipDelta(d.w,d.mode,delta,[0,duration,time,...snapEdges.filter(x=>x.id!==el.id).map(x=>x.time)],8/width*duration);d.next=editClip(d.w,d.mode,delta,duration);setDraft({id:el.id,window:d.next});}}
 onPointerUp={e=>{const d=drag.current;if(!d||d.pointerId!==e.pointerId)return;drag.current=null;setDraft(null);if(d.id===el.id&&d.sceneId===scene.id&&!el.locked&&(d.next.start!==d.w.start||d.next.end!==d.w.end))onUpdate(el.id,{clipWindow:d.next});}} onPointerCancel={e=>{if(drag.current?.pointerId===e.pointerId){drag.current=null;setDraft(null)}}} onLostPointerCapture={e=>{if(drag.current?.pointerId===e.pointerId){drag.current=null;setDraft(null)}}}>
 <span data-edge="start" className="w-3 lg:w-2 h-full shrink-0 bg-white/20 cursor-ew-resize"/><span className="flex-1 truncate px-1 cursor-grab">{el.label}</span><span data-edge="end" className="w-3 lg:w-2 h-full shrink-0 bg-white/20 cursor-ew-resize"/></div></div></div>
{selected===el.id&&el.kinetic&&<div data-testid="kinetic-keyframe-track" className="bg-[#1a1f2b] border-b border-[#29313c]">
<div className="flex items-center gap-2 px-2 py-1"><span className="w-[162px] shrink-0 text-[#ffd479]">Kinetic keyframes</span>
{selKf&&<><label>Easing <select aria-label="Keyframe easing" className="bg-[#202632] px-1" value={(el.kinetic.keyframes[selKf.letter]??[]).find(k=>Math.abs(k.time-selKf.time)<0.001)?.easing??'easeInOut'} onChange={e=>onUpdate(el.id,{kinetic:setKineticEasing(el.kinetic!,selKf.letter,selKf.time,e.target.value as EasingName)})}><option value="linear">Linear</option><option value="easeInOut">Ease in-out</option><option value="bounce">Bounce</option><option value="elastic">Elastic</option></select></label>
<button className={button} onClick={()=>{onUpdate(el.id,{kinetic:deleteKineticKeyframe(el.kinetic!,selKf.letter,selKf.time)});setSelKf(null);}}>Delete keyframe</button></>}
<span className="text-[#8b95a5]">Drag a diamond to move it · drag red dots on canvas to warp</span></div>
{el.kinetic.letters.map((letter,li)=><div key={li} className="flex h-6 border-t border-[#232a36]">
<div className="w-[170px] shrink-0 px-2 flex items-center bg-[#202632] font-bold">{letter.char===' '?'␣':letter.char}</div>
<div className="relative" style={{width,backgroundImage:'linear-gradient(to right,#303744 1px,transparent 1px)',backgroundSize:`${width/duration}px 100%`}}>
{(el.kinetic!.keyframes[li]??[]).map(kf=>{const t=kfDraft&&kfDraft.letter===li&&Math.abs(kfDraft.from-kf.time)<0.001?kfDraft.to:kf.time;const isSel=selKf?.letter===li&&Math.abs(selKf.time-kf.time)<0.001;return <button key={kf.time} aria-label={`Keyframe ${letter.char} at ${kf.time.toFixed(2)} seconds`} data-kinetic-keyframe={`${li}-${kf.time}`}
className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 border border-white touch-none cursor-ew-resize"
style={{left:t/duration*width,background:isSel?'#ffd479':'#ff5040'}}
onPointerDown={e=>{if(!e.isPrimary||e.button!==0||el.locked)return;e.preventDefault();setSelKf({letter:li,time:kf.time});onSeek(kf.time);kfDrag.current={letter:li,from:kf.time,pointerId:e.pointerId,x:e.clientX,to:kf.time};e.currentTarget.setPointerCapture(e.pointerId);}}
onPointerMove={e=>{const d=kfDrag.current;if(!d||d.pointerId!==e.pointerId)return;d.to=Math.max(0,Math.min(duration,d.from+(e.clientX-d.x)/width*duration));setKfDraft({letter:li,from:d.from,to:d.to});}}
onPointerUp={e=>{const d=kfDrag.current;if(!d||d.pointerId!==e.pointerId)return;kfDrag.current=null;setKfDraft(null);if(Math.abs(d.to-d.from)>0.001){onUpdate(el.id,{kinetic:moveKineticKeyframe(el.kinetic!,li,d.from,d.to)});setSelKf({letter:li,time:d.to});onSeek(d.to);}}}
onPointerCancel={()=>{kfDrag.current=null;setKfDraft(null);}}/>})}
</div></div>)}
</div>}
</div>})}
 <div className="absolute top-7 bottom-0 w-px bg-[#ff784b] pointer-events-none z-10" style={{left:170+Math.max(0,Math.min(duration,time))/duration*width}}/>
 </div></div>}
 </section>
}
