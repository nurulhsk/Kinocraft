import { useState, useRef, useMemo, useEffect } from 'react';
import type { CanvasElement, Scene } from '../types/studio';
import {clipWindow,editClip,snapClipDelta,type ClipWindow} from '../utils/layerClips';
import {panelOrder} from '../utils/layerOrder';
import {formatTimecode} from '../utils/timeline';
import {
  deleteKineticKeyframe,moveKineticKeyframe,
  EASING_PRESETS,staggerKineticKeyframes,pasteKineticKeyframe,
  setKineticKeyframeProps,sampleLetter,animatedSvgExport,
  serializeKineticProject,parseKineticProject,
  type EasingName,type KineticKeyframe,type KineticShape,type KineticTextData,
} from '../utils/kineticType';
type Props={open?:boolean;onOpenChange?:(open:boolean)=>void;scene:Scene; time:number; selected:string|null; onSeek:(t:number)=>void; onSelect:(id:string)=>void; onUpdate:(id:string,patch:Partial<CanvasElement>)=>void; onDuplicate:(id:string)=>void; onDelete:(id:string)=>void; onAddKinetic?:()=>void; isPlaying?:boolean; onKineticAudio?:(name:string,dataUrl:string)=>void};

type Bezier=[number,number,number,number];
type LetterPropsDraft={fill:string;stroke:string;strokeWidth:number;opacity:number;x:number;y:number;scale:number;rotation:number};
const hexColor=(value:unknown,fallback:string)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
function download(name:string,content:string|Blob,type='application/json'){
  const blob=content instanceof Blob?content:new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),4000);
}
// Easing graph geometry: t 0..1 -> x 10..90, value 0..1 -> y 85..15
// (overshoot/anticipation values outside 0..1 stay visible).
const graphX=(t:number)=>10+80*t;
const graphY=(v:number)=>85-70*v;

export function LayerTimeline({open:controlledOpen,onOpenChange,scene,time,selected,onSeek,onSelect,onUpdate,onDuplicate,onDelete,onAddKinetic,isPlaying,onKineticAudio}:Props){
 const [internalOpen,setInternalOpen]=useState(false),[zoom,setZoom]=useState(100),[snap,setSnap]=useState(true);
 const open=controlledOpen??internalOpen;
 const setOpen=onOpenChange??setInternalOpen;
 const [draft,setDraft]=useState<{id:string;window:ClipWindow}|null>(null);
 const [selKf,setSelKf]=useState<{letter:number;time:number}|null>(null);
 const [kfDraft,setKfDraft]=useState<{letter:number;from:number;to:number}|null>(null);
 const [copiedKf,setCopiedKf]=useState<KineticKeyframe|null>(null);
 const [easingOpen,setEasingOpen]=useState(false);
 const [bezierDraft,setBezierDraft]=useState<Bezier>([0.42,0,0.58,1]);
 const [audioSession,setAudioSession]=useState<{url:string;name:string}|null>(null);
 const [audioError,setAudioError]=useState('');
 const [selectedShapeId,setSelectedShapeId]=useState<string|null>(null);
 const [shapeParent,setShapeParent]=useState<number|null>(null);
 const [projectError,setProjectError]=useState('');
 const [propsDraft,setPropsDraft]=useState<LetterPropsDraft>({fill:'#f4f6f8',stroke:'#000000',strokeWidth:0,opacity:1,x:0,y:0,scale:1,rotation:0});
 const kfDrag=useRef<{letter:number;from:number;pointerId:number;x:number;to:number}|null>(null);
 const drag=useRef<{id:string;pointerId:number;x:number;w:ClipWindow;mode:'move'|'start'|'end';next:ClipWindow;sceneId:string}|null>(null);
 const rulerPointer=useRef<number|null>(null);
 const audioRef=useRef<HTMLAudioElement|null>(null);
 const audioScrub=useRef<number|null>(null);
 const bezierDrag=useRef<number|null>(null);
 useEffect(()=>{drag.current=null;rulerPointer.current=null;setDraft(null)},[scene.id,open]);
 const duration=Math.max(.001,scene.duration), width=Math.max(360,duration*zoom);
 const elements=useMemo(()=>panelOrder(scene.elements),[scene.elements]);
 const snapEdges=useMemo(()=>elements.flatMap(el=>{const w=clipWindow(el,duration);return [{id:el.id,time:w.start},{id:el.id,time:w.end}]}),[elements,duration]);
 const active=elements.find(e=>e.id===selected);
 const kineticExpanded=!!(active?.kinetic);
 const button='px-2 py-1 rounded bg-[#252b37] hover:bg-[#394253] disabled:opacity-40';
 const input='bg-[#202632] px-1 py-1 rounded';
 const panel='border border-[#29313c] rounded my-1 bg-[#171c26]';
 const summary='px-2 py-1.5 cursor-pointer font-bold text-[#ffd479] select-none';
 const panelBody='px-2 py-2 flex flex-wrap gap-2 items-center';

 const activeKinetic=active?.kinetic;
 const propLetter=selKf&&activeKinetic&&selKf.letter<activeKinetic.letters.length?selKf.letter:0;
 const sampledProps=useMemo(()=>{
   if(!activeKinetic||!activeKinetic.letters[propLetter])return null;
   const s=sampleLetter(activeKinetic.letters[propLetter].base,activeKinetic.fill,activeKinetic.keyframes[propLetter]??[],time) as
     {points:unknown;fill:string;props?:Partial<LetterPropsDraft>}&Partial<LetterPropsDraft>;
   const p={...(s.props??{}),...Object.fromEntries(Object.entries(s).filter(([k])=>['stroke','strokeWidth','opacity','x','y','scale','rotation'].includes(k)))};
   return {points:s.points,fill:s.fill,props:p as Partial<LetterPropsDraft>};
 },[activeKinetic,propLetter,time]);
 // Refresh the property inputs from the sampled letter whenever the
 // letter or (paused) playhead changes; typing never moves the
 // playhead, so edits are not clobbered.
 const pausedTimeKey=isPlaying?'playing':Math.round(time*20);
 useEffect(()=>{
   if(isPlaying||!sampledProps)return;
   const p=sampledProps.props;
   setPropsDraft({
     fill:hexColor(sampledProps.fill,'#f4f6f8'),stroke:hexColor(p.stroke,'#000000'),
     strokeWidth:p.strokeWidth??0,opacity:p.opacity??1,x:p.x??0,y:p.y??0,
     scale:p.scale??1,rotation:p.rotation??0,
   });
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[active?.id,propLetter,pausedTimeKey]);

 // Session audio element follows the scene playhead: play from the
 // scene time while Kinocraft plays, pause otherwise, scrub seeks it.
 useEffect(()=>{
   const audio=audioRef.current;if(!audio||!audioSession)return;
   if(isPlaying){
     if(Math.abs(audio.currentTime-time)>0.75)audio.currentTime=clamp(time,0,Number.isFinite(audio.duration)?audio.duration:time);
     void audio.play().catch(()=>{});
   }else audio.pause();
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[isPlaying,audioSession]);
 useEffect(()=>{
   const audio=audioRef.current;if(!audio||!audioSession)return;
   if(!isPlaying){if(Math.abs(audio.currentTime-time)>0.05)audio.currentTime=clamp(time,0,Number.isFinite(audio.duration)?audio.duration:time);}
   else if(Math.abs(audio.currentTime-time)>0.9)audio.currentTime=clamp(time,0,Number.isFinite(audio.duration)?audio.duration:time);
 },[time,isPlaying,audioSession]);
 useEffect(()=>()=>{if(audioSession)URL.revokeObjectURL(audioSession.url);},[audioSession]);

 const selectedKeyframe=(data:KineticTextData)=>selKf?(data.keyframes[selKf.letter]??[]).find(k=>Math.abs(k.time-selKf.time)<0.001):undefined;
 const applyEasing=(el:CanvasElement,easing:EasingName,bezier?:Bezier)=>{
   const data=el.kinetic!;if(!selKf)return;
   const list=(data.keyframes[selKf.letter]??[]).map(k=>Math.abs(k.time-selKf.time)<0.001?{...k,easing,bezier}:k);
   onUpdate(el.id,{kinetic:{...data,keyframes:{...data.keyframes,[selKf.letter]:list}}});
 };
 const openEasingGraph=(el:CanvasElement)=>{
   const kf=selectedKeyframe(el.kinetic!);if(!kf)return;
   const preset=EASING_PRESETS.find(p=>p.name===kf.easing);
   setBezierDraft((kf.bezier??preset?.bezier??[0.42,0,0.58,1]) as Bezier);
   setEasingOpen(true);
 };
 const handleAudioFile=async(el:CanvasElement,file:File)=>{
   setAudioError('');
   const url=URL.createObjectURL(file);
   setAudioSession({url,name:file.name});
   // Data URL goes to the project soundtrack so Kinocraft export muxes it.
   const reader=new FileReader();
   reader.onload=()=>{if(typeof reader.result==='string')onKineticAudio?.(file.name,reader.result);};
   reader.readAsDataURL(file);
   let peaks:number[]=[],audioDuration=0;
   try{
     const bytes=await file.arrayBuffer();
     const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;
     const ctx=new Ctx();
     const buffer=await ctx.decodeAudioData(bytes.slice(0));
     audioDuration=buffer.duration;
     const channel=buffer.getChannelData(0),buckets=240,per=Math.max(1,Math.floor(channel.length/buckets));
     for(let i=0;i<buckets;i++){
       let peak=0;const start=i*per;
       for(let j=start;j<Math.min(channel.length,start+per);j+=Math.max(1,Math.floor(per/64)))peak=Math.max(peak,Math.abs(channel[j]));
       peaks.push(Math.round(peak*1000)/1000);
     }
     void ctx.close().catch(()=>{});
   }catch{setAudioError('Could not decode waveform peaks — audio is still set as the soundtrack.');}
   const data=el.kinetic!;
   onUpdate(el.id,{kinetic:{...data,audio:{name:file.name,duration:audioDuration,peaks}}});
 };
 const addShape=(el:CanvasElement,kind:string)=>{
   const data=el.kinetic!,shapes=data.shapes??[];
   const offset=(shapes.length%5)*14;
   const x=30+offset,y=-85+offset;
   const squiggle=Array.from({length:9},(_,i)=>({x:x+i*11,y:y+30+Math.sin(i*1.4)*16}));
   const polygon=Array.from({length:5},(_,i)=>{const a=-Math.PI/2+i*2*Math.PI/5;return{x:x+35+Math.cos(a)*34,y:y+35+Math.sin(a)*34};});
   const shape:KineticShape={
     id:`shape-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`,
     kind:kind as KineticShape['kind'],parentLetter:shapeParent,x,y,
     w:kind==='oval'||kind==='rounded-rect'?95:70,h:kind==='oval'||kind==='rounded-rect'?50:70,
     fill:'#ffd479',stroke:'#ffffff',strokeWidth:2,opacity:1,
     ...(kind==='freehand'?{points:squiggle}:kind==='polygon'?{points:polygon}:{}),
   };
   onUpdate(el.id,{kinetic:{...data,shapes:[...shapes,shape]}});
   setSelectedShapeId(shape.id);
 };
 const updateShape=(el:CanvasElement,id:string,patch:Partial<KineticShape>)=>{
   const data=el.kinetic!;
   onUpdate(el.id,{kinetic:{...data,shapes:(data.shapes??[]).map(s=>s.id===id?{...s,...patch}:s)}});
 };

 // Everything below the per-letter diamond rows: waveform, shape
 // rows and the collapsible tool panels. Every change goes through
 // onUpdate, so undo/redo and autosave cover it all.
 const kineticExtras=(el:CanvasElement)=>{
   const data=el.kinetic!;
   const shapes=data.shapes??[];
   const selShape=shapes.find(s=>s.id===selectedShapeId)??shapes[shapes.length-1];
   const bgType=data.background?.type??'none';
   const bgColor1=hexColor(data.background?.color,'#10131a');
   const bgColor2=hexColor(data.background?.color2,'#ff784b');
   const setBackground=(type:string,color1:string,color2:string)=>{
     onUpdate(el.id,{kinetic:{...data,background:{type:type as NonNullable<KineticTextData['background']>['type'],color:color1,color2}}});
   };
   const audio=data.audio;
   const slug=(el.text||'kinetic').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'kinetic';
   const num=(label:string,value:number,step:number,onChange:(v:number)=>void)=>(
     <label className="flex items-center gap-1">{label}
       <input aria-label={label} type="number" step={step} value={value} className={`${input} w-[70px]`}
         onChange={e=>{const v=e.currentTarget.valueAsNumber;if(Number.isFinite(v))onChange(v);}}/></label>
   );
   return <>
   {audio&&<div className="flex h-12 border-t border-[#232a36]" data-testid="kinetic-audio-waveform">
     <div className="w-[170px] shrink-0 px-2 flex items-center bg-[#202632] truncate" title={audio.name}>♪ {audio.name}</div>
     <div className="relative cursor-crosshair touch-none" style={{width}}
       onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;audioScrub.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);const r=e.currentTarget.getBoundingClientRect();onSeek(clamp((e.clientX-r.left)/width*duration,0,Math.max(0,duration-0.000001)));}}
       onPointerMove={e=>{if(audioScrub.current!==e.pointerId)return;const r=e.currentTarget.getBoundingClientRect();onSeek(clamp((e.clientX-r.left)/width*duration,0,Math.max(0,duration-0.000001)));}}
       onPointerUp={()=>{audioScrub.current=null;}} onPointerCancel={()=>{audioScrub.current=null;}}>
       <div className="absolute inset-y-1 left-0 flex items-center gap-px" style={{width:width*clamp((audio.duration||duration)/duration,0.02,1)}}>
         {(audio.peaks?.length?audio.peaks:[0.2]).map((peak,i)=><span key={i} className="flex-1 bg-[#4cc2ff] rounded-sm" style={{height:`${Math.max(8,clamp(peak,0,1)*100)}%`}}/>)}
       </div>
     </div></div>}
   {shapes.map(shape=><div key={shape.id} className="flex h-6 border-t border-[#232a36]">
     <div className={`w-[170px] shrink-0 px-2 flex items-center gap-1 ${selShape?.id===shape.id?'bg-[#3a3220]':'bg-[#202632]'}`}>
       <button className="truncate flex-1 text-left" onClick={()=>setSelectedShapeId(shape.id)}>
         {shape.kind}{shape.parentLetter!=null&&data.letters[shape.parentLetter]?` → ${data.letters[shape.parentLetter].char}`:''}
       </button>
       <button className={button} aria-label={`Delete ${shape.kind} shape`}
         onClick={()=>{onUpdate(el.id,{kinetic:{...data,shapes:shapes.filter(s=>s.id!==shape.id)}});if(selectedShapeId===shape.id)setSelectedShapeId(null);}}>✕</button>
     </div>
     <div className="relative" style={{width}}>
       <button className={`absolute top-1 h-4 rounded px-2 truncate ${selShape?.id===shape.id?'bg-[#8a6d1f]':'bg-[#3d4a5c]'}`} style={{left:4,maxWidth:width-8}}
         onClick={()=>setSelectedShapeId(shape.id)}>{shape.kind} shape</button>
     </div></div>)}
   <div className="sticky left-0 w-[calc(100vw-1rem)] max-w-[980px] px-2 py-1 grid grid-cols-2 lg:grid-cols-3 gap-1 items-start">
     <details className={panel}><summary className={summary}>Audio</summary><div className={panelBody}>
       <label className={`${button} cursor-pointer`}>Upload Audio (.mp3/.wav)
         <input aria-label="Upload kinetic audio" type="file" accept=".mp3,.wav,audio/mpeg,audio/wav,audio/*" className="hidden"
           onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void handleAudioFile(el,f);}}/></label>
       {audio?<span className="text-[#aab2bf]">{audio.name}{audio.duration?` · ${audio.duration.toFixed(1)}s`:''} — waveform above, click/drag it to scrub. Also set as the project soundtrack for export.</span>
         :<span className="text-[#8b95a5]">No audio yet. Uploaded audio shows as a waveform row and becomes the project soundtrack, so Kinocraft export includes it.</span>}
       {audioError&&<span className="text-[#ffb199]">{audioError}</span>}
     </div></details>
     <details className={panel}><summary className={summary}>Shapes</summary><div className={panelBody}>
       {([['circle','Circle'],['oval','Oval'],['rounded-rect','Rounded rect'],['polygon','Polygon'],['freehand','Freehand']] as const).map(([kind,label])=>
         <button key={kind} className={button} onClick={()=>addShape(el,kind)}>+ {label}</button>)}
       <label>Parent letter <select aria-label="Shape parent letter" className={input}
         value={selShape?(selShape.parentLetter??'none'):(shapeParent??'none')}
         onChange={e=>{const v=e.target.value==='none'?null:Number(e.target.value);setShapeParent(v);
           if(selShape)updateShape(el,selShape.id,{parentLetter:v});}}>
         <option value="none">None</option>
         {data.letters.map((letter,li)=><option key={li} value={li}>{li}: {letter.char===' '?'␣':letter.char}</option>)}
       </select></label>
       {selShape&&<>
         <label className="flex items-center gap-1">Fill <input aria-label="Shape fill" type="color" value={hexColor(selShape.fill,'#ffd479')}
           onChange={e=>updateShape(el,selShape.id,{fill:e.target.value})}/></label>
         <label className="flex items-center gap-1">Opacity <input aria-label="Shape opacity" type="range" min="0" max="1" step="0.05" value={selShape.opacity??1}
           onChange={e=>updateShape(el,selShape.id,{opacity:Number(e.target.value)})}/></label>
         <span className="text-[#8b95a5]">{selShape.kind} selected — drag it on the canvas to move{selShape.kind==='freehand'?' its points':''}.</span>
       </>}
     </div></details>
     <details className={panel}><summary className={summary}>Letter properties — {data.letters[propLetter]?.char??''} at {time.toFixed(2)}s</summary><div className={panelBody}>
       <label className="flex items-center gap-1">Fill <input aria-label="Letter fill" type="color" value={propsDraft.fill}
         onChange={e=>setPropsDraft(d=>({...d,fill:e.target.value}))}/></label>
       <label className="flex items-center gap-1">Stroke <input aria-label="Letter stroke" type="color" value={propsDraft.stroke}
         onChange={e=>setPropsDraft(d=>({...d,stroke:e.target.value}))}/></label>
       {num('Stroke width',propsDraft.strokeWidth,0.5,v=>setPropsDraft(d=>({...d,strokeWidth:v})))}
       {num('Opacity',propsDraft.opacity,0.05,v=>setPropsDraft(d=>({...d,opacity:clamp(v,0,1)})))}
       {num('X',propsDraft.x,1,v=>setPropsDraft(d=>({...d,x:v})))}
       {num('Y',propsDraft.y,1,v=>setPropsDraft(d=>({...d,y:v})))}
       {num('Scale',propsDraft.scale,0.05,v=>setPropsDraft(d=>({...d,scale:v})))}
       {num('Rotation',propsDraft.rotation,1,v=>setPropsDraft(d=>({...d,rotation:v})))}
       <button className={`${button} font-bold`} disabled={!sampledProps}
         onClick={()=>{if(!sampledProps)return;
           onUpdate(el.id,{kinetic:setKineticKeyframeProps(data,propLetter,time,{...propsDraft},sampledProps.points as never,sampledProps.fill)});
           setSelKf({letter:propLetter,time});}}>◆ Key properties at playhead</button>
     </div></details>
     <details className={panel}><summary className={summary}>Background &amp; motion</summary><div className={panelBody}>
       <label>Background <select aria-label="Kinetic background" className={input} value={bgType}
         onChange={e=>setBackground(e.target.value,bgColor1,bgColor2)}>
         <option value="none">None</option><option value="solid">Solid</option>
         <option value="gradient">Gradient</option><option value="transparent">Transparent</option>
       </select></label>
       {(bgType==='solid'||bgType==='gradient')&&<label className="flex items-center gap-1">Colour <input aria-label="Background colour" type="color" value={bgColor1}
         onChange={e=>setBackground(bgType,e.target.value,bgColor2)}/></label>}
       {bgType==='gradient'&&<label className="flex items-center gap-1">Colour 2 <input aria-label="Background colour 2" type="color" value={bgColor2}
         onChange={e=>setBackground(bgType,bgColor1,e.target.value)}/></label>}
       <label className="flex items-center gap-1"><input type="checkbox" checked={!!data.motionBlur}
         onChange={e=>onUpdate(el.id,{kinetic:{...data,motionBlur:e.target.checked}})}/> Motion blur</label>
       <label className="flex items-center gap-1"><input type="checkbox" checked={!!data.onionSkin}
         onChange={e=>onUpdate(el.id,{kinetic:{...data,onionSkin:e.target.checked}})}/> Onion skin</label>
     </div></details>
     <details className={panel}><summary className={summary}>Project — save / load / export</summary><div className={panelBody}>
       <button className={button} onClick={()=>{
         const out=serializeKineticProject(data,el.text??data.letters.map(l=>l.char).join('')) as unknown;
         download(`${slug}-kinetic-project.json`,typeof out==='string'?out:JSON.stringify(out,null,2));
       }}>Save JSON</button>
       <label className={`${button} cursor-pointer`}>Load JSON
         <input aria-label="Load kinetic project JSON" type="file" accept=".json,application/json" className="hidden"
           onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(!f)return;
             void f.text().then(text=>{
               const parsed=parseKineticProject(text);
               if(!parsed){setProjectError('That file is not a kinetic project JSON.');return;}
               setProjectError('');setSelKf(null);setSelectedShapeId(null);
               onUpdate(el.id,{kinetic:parsed.data,text:parsed.text});
             }).catch(()=>setProjectError('Could not read that file.'));
           }}/></label>
       <button className={button} onClick={()=>{
         const out=animatedSvgExport(data,duration,1280,720) as unknown;
         download(`${slug}-kinetic.svg`,out instanceof Blob?out:String(out),'image/svg+xml');
       }}>Export animated SVG</button>
       <button className={button} onClick={()=>download(`${slug}-kinetic-data.json`,JSON.stringify(data,null,2))}>Export JSON data</button>
       {projectError&&<span className="text-[#ffb199]">{projectError}</span>}
       <span className="text-[#8b95a5]">Video export, resolution, fps and WebM are in the Kinocraft Export button — this layer renders inside your video.</span>
     </div></details>
   </div>
   </>;
 };

 const easingModal=(el:CanvasElement)=>{
   const kf=selectedKeyframe(el.kinetic!);if(!easingOpen||!kf||!selKf)return null;
   const [x1,y1,x2,y2]=bezierDraft;
   const toGraph=(e:React.PointerEvent)=>{
     const r=(e.currentTarget as Element).closest('svg')!.getBoundingClientRect();
     const gx=(e.clientX-r.left)/r.width*100,gy=(e.clientY-r.top)/r.height*100;
     return {t:clamp((gx-10)/80,0,1),v:clamp((85-gy)/70,-0.6,1.6)};
   };
   return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" role="dialog" aria-label="Easing graph editor"
     onPointerDown={e=>{if(e.target===e.currentTarget)setEasingOpen(false);}}>
     <div className="bg-[#1a1f2b] border border-[#394253] rounded-lg p-3 w-[min(94vw,380px)] max-h-[92vh] overflow-auto">
       <div className="flex items-center justify-between mb-2">
         <b className="text-[#ffd479]">Easing graph — {el.kinetic!.letters[selKf.letter]?.char} @ {selKf.time.toFixed(2)}s</b>
         <button className={button} onClick={()=>setEasingOpen(false)}>Close</button>
       </div>
       <svg viewBox="0 0 100 100" className="w-full touch-none bg-[#12151d] rounded" data-testid="kinetic-easing-graph"
         onPointerMove={e=>{const idx=bezierDrag.current;if(idx===null)return;const {t,v}=toGraph(e);
           setBezierDraft(d=>{const next=[...d] as Bezier;next[idx*2]=Math.round(t*1000)/1000;next[idx*2+1]=Math.round(v*1000)/1000;return next;});}}
         onPointerUp={()=>{if(bezierDrag.current!==null){bezierDrag.current=null;applyEasing(el,'custom',bezierDraft);}}}
         onPointerCancel={()=>{bezierDrag.current=null;}}>
         <line x1={graphX(0)} y1={graphY(0)} x2={graphX(1)} y2={graphY(0)} stroke="#394253"/>
         <line x1={graphX(0)} y1={graphY(1)} x2={graphX(1)} y2={graphY(1)} stroke="#394253"/>
         <line x1={graphX(0)} y1={graphY(0)} x2={graphX(0)} y2={graphY(1)} stroke="#394253"/>
         <line x1={graphX(1)} y1={graphY(0)} x2={graphX(1)} y2={graphY(1)} stroke="#394253"/>
         <line x1={graphX(0)} y1={graphY(0)} x2={graphX(x1)} y2={graphY(y1)} stroke="#4cc2ff" strokeWidth={0.7}/>
         <line x1={graphX(1)} y1={graphY(1)} x2={graphX(x2)} y2={graphY(y2)} stroke="#4cc2ff" strokeWidth={0.7}/>
         <path d={`M${graphX(0)} ${graphY(0)} C${graphX(x1)} ${graphY(y1)} ${graphX(x2)} ${graphY(y2)} ${graphX(1)} ${graphY(1)}`}
           fill="none" stroke="#ffd479" strokeWidth={1.6}/>
         {([[x1,y1],[x2,y2]] as const).map(([hx,hy],i)=>
           <circle key={i} cx={graphX(hx)} cy={graphY(hy)} r={3.4} fill="#ff5040" stroke="#fff" strokeWidth={0.8}
             className="cursor-move" data-easing-handle={i}
             onPointerDown={e=>{e.preventDefault();bezierDrag.current=i;(e.currentTarget as Element).setPointerCapture(e.pointerId);}}/>)}
       </svg>
       <div className="text-[#aab2bf] my-1">cubic-bezier({bezierDraft.map(v=>v.toFixed(2)).join(', ')}) — drag the red handles; releasing applies it.</div>
       <div className="flex flex-wrap gap-1">
         {EASING_PRESETS.map(preset=><button key={preset.name} className={`${button} ${kf.easing===preset.name?'outline outline-1 outline-[#ffd479]':''}`}
           onClick={()=>{if(preset.bezier)setBezierDraft(preset.bezier as Bezier);
             applyEasing(el,preset.name,preset.bezier as Bezier|undefined);}}>{preset.label}</button>)}
       </div>
       <button className={`${button} font-bold mt-2`} onClick={()=>applyEasing(el,'custom',bezierDraft)}>Apply custom curve</button>
     </div></div>;
 };

 return <section className="shrink-0 border-t border-[#303744] bg-[#151820] text-xs">
 <div className={`${open?'flex':'hidden lg:flex'} flex-wrap gap-2 items-center px-3 py-2`}><button className={button} onClick={()=>setOpen(!open)}>{open?'Hide':'Show'} layer timeline</button>{open&&<><span className="text-[#aab2bf] truncate">{scene.title} · {formatTimecode(time)}</span><label>Zoom <input type="range" min="30" max="300" value={zoom} onChange={e=>setZoom(+e.target.value)}/></label><label><input type="checkbox" checked={snap} onChange={e=>setSnap(e.target.checked)}/> Snap</label>{active&&(['start','end'] as const).map(edge=><label key={active.id+edge+JSON.stringify(active.clipWindow)}>{edge} <input aria-label={`Clip ${edge} seconds`} type="number" step="0.001" min="0" max={duration} disabled={active.locked} defaultValue={clipWindow(active,duration)[edge]} className="w-20 bg-[#202632] px-1" onBlur={e=>{const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value)){const w=clipWindow(active,duration);const next=editClip(w,edge,value-w[edge],duration);if(next.start!==w.start||next.end!==w.end)onUpdate(active.id,{clipWindow:next});}else e.currentTarget.value=String(clipWindow(active,duration)[edge]);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}<button className={button} disabled={!active||active.locked} onClick={()=>active&&onUpdate(active.id,{clipWindow:undefined})}>Full scene</button><button className={button} disabled={!active||active.locked} onClick={()=>active&&onDuplicate(active.id)}>Duplicate</button><button className={button} disabled={!active||active.locked} onClick={()=>active&&onDelete(active.id)}>Delete</button></>}</div>
 {open&&<div className={`${kineticExpanded?'max-h-[56vh]':'max-h-[26vh]'} overflow-auto`}><div style={{width:width+170}} className="relative">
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
<div className="flex flex-wrap items-center gap-2 px-2 py-1 sticky left-0 w-[calc(100vw-1rem)] max-w-[900px]"><span className="text-[#ffd479] font-bold">Kinetic keyframes</span>
{selKf&&<><label>Easing <select aria-label="Keyframe easing" className="bg-[#202632] px-1" value={selectedKeyframe(el.kinetic)?.easing??'easeInOut'} onChange={e=>{const name=e.target.value as EasingName;applyEasing(el,name,EASING_PRESETS.find(p=>p.name===name)?.bezier as Bezier|undefined);}}>
{EASING_PRESETS.map(p=><option key={p.name} value={p.name}>{p.label}</option>)}<option value="custom">Custom</option>
</select></label>
<button className={button} onClick={()=>openEasingGraph(el)}>Easing graph…</button>
<button className={button} onClick={()=>{const kf=selectedKeyframe(el.kinetic!);if(kf)setCopiedKf(JSON.parse(JSON.stringify(kf)) as KineticKeyframe);}}>Copy keyframe</button>
<button className={button} onClick={()=>{onUpdate(el.id,{kinetic:deleteKineticKeyframe(el.kinetic!,selKf.letter,selKf.time)});setSelKf(null);}}>Delete keyframe</button></>}
<button className={button} disabled={!copiedKf} onClick={()=>{if(!copiedKf)return;const letter=selKf?.letter??0;
  onUpdate(el.id,{kinetic:pasteKineticKeyframe(el.kinetic!,letter,copiedKf,time)});setSelKf({letter,time});}}>Paste keyframe at playhead</button>
<button className={button} onClick={()=>onUpdate(el.id,{kinetic:staggerKineticKeyframes(el.kinetic!,0.15,duration)})}>Stagger 0.15s</button>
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
{kineticExtras(el)}
{easingModal(el)}
</div>}
</div>})}
 <div className="absolute top-7 bottom-0 w-px bg-[#ff784b] pointer-events-none z-10" style={{left:170+Math.max(0,Math.min(duration,time))/duration*width}}/>
 </div></div>}
 {audioSession&&<audio ref={audioRef} src={audioSession.url} preload="auto" className="hidden"/>}
 </section>
}
