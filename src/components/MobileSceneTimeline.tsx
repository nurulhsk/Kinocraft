import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,ArrowLeftRight,ChevronLeft,ChevronRight,Copy,Minus,Pause,Play,Plus,Trash2,Volume2,VolumeX,AudioWaveform} from 'lucide-react';
import type {Scene,VoiceoverTrackMeta} from '../types/studio';
import {sceneDurationSec} from '../utils/subtitles';
import {formatTimecode} from '../utils/timeline';
import {visibleSceneRange} from '../utils/visibleSceneRange';
import {waveformPreviewPath} from '../utils/mediaSafety';

type Props={scenes:Scene[];activeSceneIndex:number;currentTime:number;isPlaying:boolean;compactPreview:boolean;voiceover?:VoiceoverTrackMeta|null;audioMuted:boolean;onTogglePlay:()=>void;onSeek:(t:number)=>void;onSelectScene:(i:number)=>void;onSelectBridge:(i:number)=>void;onAddScene:()=>void;onDuplicateScene:(i:number)=>void;onDeleteScene:(i:number)=>void;onReorderScenes:(from:number,to:number)=>void;onToggleMute:()=>void;onOpenPulseCut:()=>void};
const ZOOM=[12,24,48,96,192];
const control='w-9 h-11 shrink-0 grid place-items-center rounded-lg text-[#D4D8DF] disabled:opacity-25 active:bg-white/10';
export function MobileSceneTimeline(p:Props){
 const [zoom,setZoom]=useState(2);
 const scroll=useRef<HTMLDivElement>(null);
 const [viewport,setViewport]=useState({left:0,width:0});
 useEffect(()=>{const el=scroll.current;if(!el)return;const update=()=>{const left=el.scrollLeft,width=el.clientWidth;setViewport(old=>old.left===left&&old.width===width?old:{left,width});};update();el.addEventListener('scroll',update,{passive:true});const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);observer?.observe(el);window.addEventListener('resize',update);return()=>{el.removeEventListener('scroll',update);observer?.disconnect();window.removeEventListener('resize',update);};},[p.compactPreview]);
 const spans=useMemo(()=>{let t=0;return p.scenes.map((scene,i)=>{const duration=sceneDurationSec(scene);const item={scene,i,start:t,duration};t+=duration;return item;});},[p.scenes]);
 const total=spans.length?spans[spans.length-1].start+spans[spans.length-1].duration:0;
 const scale=Math.min(ZOOM[zoom],200000/Math.max(1,total));
 const width=Math.max(1,total*scale);
 const time=Math.max(0,Math.min(total,p.currentTime));
 const selected=spans[p.activeSceneIndex];
 const visible=useMemo(()=>visibleSceneRange(spans,scale,viewport.left,viewport.width),[spans,scale,viewport.left,viewport.width]);
 const tickStep=[1,2,5,10,15,30,60,120,300,600,1800,3600].find(x=>x*scale>=56&&total/x<=180)??Math.max(1,Math.ceil(total/180));
 const ticks=useMemo(()=>Array.from({length:Math.min(181,Math.floor(total/tickStep)+1)},(_,i)=>i*tickStep),[total,tickStep]);
 const wave=useMemo(()=>waveformPreviewPath(p.voiceover?.waveform??[]),[p.voiceover?.waveform]);
 // Scene strip + ruler are built once per scene set/zoom, not on
 // every 60fps playback commit (this timeline is CSS-hidden on
 // desktop but React still rendered it each frame). Only the
 // playhead and timecode move per frame.
 const strip=useMemo(()=><>
  <div role="presentation" className="relative h-6 cursor-crosshair text-[9px] font-mono text-[#929AA8]" onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();p.onSeek(Math.max(0,Math.min(total,(e.clientX-rect.left)/scale)));}}>
   {ticks.map(t=><span key={t} style={{left:t*scale}} className="absolute bottom-0 h-5 border-l border-white/20 pl-1 whitespace-nowrap">{formatTimecode(t).split('.')[0]}</span>)}
  </div>
  <div className="relative h-[54px]">
   {spans.slice(visible.start,visible.end).map(({scene,i,start,duration})=>{const active=i===p.activeSceneIndex;const image=scene.backgroundImage||scene.elements.find(e=>e.imageUrl)?.imageUrl;return <button type="button" key={scene.id} aria-label={'Select scene '+(i+1)+': '+scene.title} aria-pressed={active} onClick={()=>p.onSelectScene(i)} style={{left:start*scale,width:duration*scale,backgroundColor:scene.backgroundColor||'#334155',backgroundImage:scene.backgroundType==='gradient'?scene.backgroundGradient:undefined}} className={`absolute top-0 h-[54px] overflow-hidden text-left border rounded-md ${active?'border-[#FF784B] ring-1 ring-inset ring-[#FF784B]':'border-[#101216]'}`}>{image&&<img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover pointer-events-none"/>}<div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10"/><span className="absolute top-1 left-1 text-[9px] font-mono bg-black/50 rounded px-1">{i+1}</span><span className="absolute bottom-1 left-1 right-1 truncate text-[10px] font-semibold text-white">{scene.title}</span></button>})}
  </div>
 </>,[spans,scale,visible.start,visible.end,p.activeSceneIndex,ticks,total,p.onSeek,p.onSelectScene]);
 useEffect(()=>{const el=scroll.current;if(!el||!p.isPlaying||!el.clientWidth)return;const x=time*scale;if(x<el.scrollLeft||x>el.scrollLeft+el.clientWidth-20)el.scrollLeft=Math.max(0,x-el.clientWidth*.35);},[time,scale,p.isPlaying]);
 function changeZoom(next:number){const el=scroll.current;const safe=Math.max(0,Math.min(ZOOM.length-1,next));if(safe===zoom)return;setZoom(safe);if(el)requestAnimationFrame(()=>{el.scrollLeft=Math.max(0,time*Math.min(ZOOM[safe],200000/Math.max(1,total))-el.clientWidth*.45);});}
 function navigate(i:number){if(i<0||i>=spans.length)return;p.onSelectScene(i);const el=scroll.current;if(el){const x=spans[i].start*scale;el.scrollLeft=Math.max(0,x-el.clientWidth*.2);}}
 return <section aria-label="Mobile scene timeline" className="lg:hidden shrink-0 bg-[#14171C] border-t border-white/10 min-w-0">
   <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 px-3 h-12">
     <span className="font-mono text-[11px] tabular-nums text-white whitespace-nowrap">{formatTimecode(time)}<span className="text-[#818A99]"> / {formatTimecode(total)}</span></span>
     <button type="button" onClick={p.onTogglePlay} aria-label={p.isPlaying?'Pause mobile preview':'Play mobile preview'} className="w-11 h-11 grid place-items-center rounded-full bg-white/5 text-white active:bg-white/15">{p.isPlaying?<Pause className="w-6 h-6" fill="currentColor"/>:<Play className="w-6 h-6" fill="currentColor"/>}</button>
     <div className="flex justify-end items-center gap-0.5"><button type="button" aria-label={p.audioMuted?'Unmute mobile audio':'Mute mobile audio'} onClick={p.onToggleMute} className={control}>{p.audioMuted?<VolumeX className="w-4 h-4"/>:<Volume2 className="w-4 h-4"/>}</button><button type="button" aria-label="PulseCut voiceover" onClick={p.onOpenPulseCut} className={control}><AudioWaveform className="w-5 h-5 text-[#FF784B]"/></button></div>
   </div>
   <input aria-label="Mobile timeline scrubber" type="range" min={0} max={Math.max(.001,total)} step={.01} value={time} onChange={e=>p.onSeek(+e.target.value)} className="block w-[calc(100%_-_24px)] mx-3 h-5 accent-[#FF784B]"/>
   {!p.compactPreview&&<>
    <div className="flex items-center gap-1 px-2 border-t border-white/5">
     <span className="flex-1 min-w-0 truncate text-[10px] uppercase tracking-wider text-[#929AA8]">Scene {p.activeSceneIndex+1} / {p.scenes.length} · {selected?.duration.toFixed(1)}s</span>
     <button type="button" onClick={()=>changeZoom(zoom-1)} disabled={zoom===0} aria-label="Zoom timeline out" className={control}><Minus className="w-4 h-4"/></button>
     <button type="button" onClick={()=>changeZoom(zoom+1)} disabled={zoom===ZOOM.length-1} aria-label="Zoom timeline in" className={control}><Plus className="w-4 h-4"/></button>
     <button type="button" onClick={p.onAddScene} className="h-9 rounded-lg bg-[#292E36] px-2 flex gap-1 items-center text-xs font-medium"><Plus className="w-4 h-4"/>Scene</button>
    </div>
    <div ref={scroll} className="overflow-x-auto overscroll-x-contain studio-scroll px-2 pb-1">
     <div className="relative min-h-[84px]" style={{width}}>
      {strip}
      {wave&&<div className="relative mt-1 h-7 bg-[#16483F] rounded overflow-hidden" style={{width:Math.min(width,Math.max(0,p.voiceover!.durationSec*scale))}}><svg aria-hidden="true" viewBox="0 0 1000 32" preserveAspectRatio="none" className="w-full h-full"><path d={wave} stroke="#75D6B8" strokeWidth="1.2" fill="none" vectorEffect="non-scaling-stroke"/></svg></div>}
      <div aria-hidden="true" style={{left:time*scale}} className="absolute top-0 bottom-0 w-px bg-[#FF784B] pointer-events-none"><div className="w-2 h-2 bg-[#FF784B] -translate-x-[3px] rounded-b-sm"/></div>
     </div>
    </div>
    <div className="flex items-center gap-0.5 px-2 border-t border-white/5">
      <button type="button" aria-label="Previous scene" disabled={p.activeSceneIndex===0} onClick={()=>navigate(p.activeSceneIndex-1)} className={control}><ChevronLeft className="w-5 h-5"/></button>
      <button type="button" aria-label="Next scene" disabled={p.activeSceneIndex>=p.scenes.length-1} onClick={()=>navigate(p.activeSceneIndex+1)} className={control}><ChevronRight className="w-5 h-5"/></button>
      <div className="flex-1"/>
      <button type="button" aria-label="Move scene earlier" disabled={p.activeSceneIndex===0} onClick={()=>p.onReorderScenes(p.activeSceneIndex,p.activeSceneIndex-1)} className={control}><ArrowLeft className="w-4 h-4"/></button>
      <button type="button" aria-label="Move scene later" disabled={p.activeSceneIndex>=p.scenes.length-1} onClick={()=>p.onReorderScenes(p.activeSceneIndex,p.activeSceneIndex+1)} className={control}><ArrowRight className="w-4 h-4"/></button>
      <button type="button" aria-label="Edit transition into scene" disabled={p.activeSceneIndex===0} onClick={()=>p.onSelectBridge(p.activeSceneIndex)} className={control}><ArrowLeftRight className="w-4 h-4"/></button>
      <button type="button" aria-label="Duplicate selected scene" onClick={()=>p.onDuplicateScene(p.activeSceneIndex)} className={control}><Copy className="w-4 h-4"/></button>
      <button type="button" aria-label="Delete selected scene" disabled={p.scenes.length<=1} onClick={()=>{if(window.confirm('Delete this scene? You can undo this change.'))p.onDeleteScene(p.activeSceneIndex);}} className={control}><Trash2 className="w-4 h-4"/></button>
    </div>
   </>}
 </section>;
}
