import {useEffect,useMemo,useState} from 'react';
import type {VectorGraphic,VectorPath} from '../utils/vectorForge';
import {
 addArtboardPreset,addPalettePreset,applyPaletteSwatch,artboardGuide,drawingSwatches,loadVectorForgePresets,
 MAX_PALETTE_COLORS,paletteTargets,removeForgePreset,swatchContrast,VECTOR_FORGE_PRESETS_KEY,
 type ArtboardPreset,type ArtboardSpec,type PalettePreset,type PaletteTarget,
} from '../utils/vectorForgePresets';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const draftArtboard={name:'',width:1080,height:1920,margin:10};
type DeleteChoice={kind:'palettes'|'artboards';id:string;name:string};

export function VectorForgePresetsPanel({graphic,path,onChangePath,onGuide,disabled=false}:{
 graphic?:VectorGraphic;
 path?:VectorPath;
 onChangePath:(path:VectorPath)=>void;
 onGuide:(spec:ArtboardSpec|null)=>void;
 disabled?:boolean;
}){
 const [open,setOpen]=useState(false);
 const [tab,setTab]=useState<'palettes'|'artboards'>('palettes');
 const [palettes,setPalettes]=useState<PalettePreset[]>([]);
 const [boards,setBoards]=useState<ArtboardPreset[]>([]);
 const [colors,setColors]=useState<string[]>([]);
 const [paletteName,setPaletteName]=useState('');
 const [custom,setCustom]=useState('#65e1c5');
 const [foreground,setForeground]=useState('#ffffff');
 const [background,setBackground]=useState('#10141b');
 const [target,setTarget]=useState<PaletteTarget>('fill');
 const [board,setBoard]=useState<ArtboardSpec>(draftArtboard);
 const [guideName,setGuideName]=useState('');
 const [pending,setPending]=useState<DeleteChoice>();
 const [status,setStatus]=useState('');
 const [error,setError]=useState('');
 const [locked,setLocked]=useState(false);

 const source=useMemo(()=>drawingSwatches(graphic),[graphic]);
 const targets=useMemo(()=>paletteTargets(path),[path]);
 const activeTarget=targets.some(candidate=>candidate.value===target)?target:targets[0]?.value;
 const contrast=swatchContrast(foreground,background);
 const refresh=()=>{
  try{
   const stored=loadVectorForgePresets(window.localStorage);
   setPalettes(stored.palettes);setBoards(stored.artboards);setLocked(false);
  }catch(problem){setLocked(true);setPalettes([]);setBoards([]);setError(problem instanceof Error?problem.message:'Could not read presets.');}
 };
 useEffect(()=>{
  if(!open)return;
  refresh();
  const storage=(event:StorageEvent)=>{
   if(event.key===null||event.key===VECTOR_FORGE_PRESETS_KEY){setPending(undefined);refresh();}
  };
  window.addEventListener('storage',storage);
  return()=>window.removeEventListener('storage',storage);
 },[open]);
 const action=(fn:()=>void,message:string)=>{
  setStatus('');setError('');
  try{fn();setStatus(message);}
  catch(problem){setError(problem instanceof Error?problem.message:'Could not apply the preset.');}
 };
 const chooseColor=(value:string)=>{
  setForeground(value);
  if(colors.includes(value))setColors(prev=>prev.filter(existing=>existing!==value));
  else if(colors.length<MAX_PALETTE_COLORS)setColors(prev=>[...prev,value]);
  else setError(`Choose up to ${MAX_PALETTE_COLORS} colors for a named palette.`);
 };
 const useGuide=(value:ArtboardSpec)=>{
  artboardGuide(value);onGuide(value);setGuideName(value.name);
 };
 return <section aria-label="Vector Forge presets" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={open} onClick={()=>{setOpen(!open);setPending(undefined);setError('');setStatus('');}}>Palettes and artboards</button>
  {open&&<>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} aria-pressed={tab==='palettes'} onClick={()=>{setTab('palettes');setPending(undefined);}}>Palettes</button>
    <button type="button" className={button} aria-pressed={tab==='artboards'} onClick={()=>{setTab('artboards');setPending(undefined);}}>Artboards</button>
   </div>
   {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
   {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
   <fieldset disabled={disabled} className="min-w-0 space-y-3">
    {tab==='palettes'?<>
     <div>
      <p className="text-xs text-white/70">Select colors from this drawing's visible paints and gradient stops. Save a named set of up to {MAX_PALETTE_COLORS}.</p>
      <div className="flex max-h-32 flex-wrap gap-1 overflow-auto p-1">
       {source.slice(0,96).map(swatch=><button key={swatch} type="button" aria-label={`Select drawing color ${swatch}`} aria-pressed={colors.includes(swatch)}
        className={`size-7 rounded border ${colors.includes(swatch)?'outline outline-2 outline-offset-1 outline-white':'border-white/30'}`} style={{backgroundColor:swatch}} onClick={()=>chooseColor(swatch)}/>)}
       {!source.length&&<span className="text-xs text-white/60">No visible paint in this drawing yet.</span>}
      </div>
      {source.length>96&&<p className="text-xs text-white/60">Showing the first 96 unique visible colors. Add another hex color below.</p>}
      <div className="flex flex-wrap items-center gap-2">
       <label className="text-xs">Custom color <input type="color" value={custom} onChange={e=>setCustom(e.target.value)}/></label>
       <button type="button" className={button} disabled={colors.includes(custom)||colors.length>=MAX_PALETTE_COLORS} onClick={()=>chooseColor(custom)}>Add color</button>
      </div>
      <div className="flex flex-wrap gap-1 py-2">
       {colors.map(swatch=><button key={swatch} type="button" className={button} aria-label={`Remove selected color ${swatch}`} onClick={()=>chooseColor(swatch)}>{swatch} ×</button>)}
      </div>
      <div className="flex flex-wrap items-end gap-2">
       <label className="text-xs">Palette name <input className={field} value={paletteName} maxLength={60} onChange={e=>setPaletteName(e.target.value)}/></label>
       <button type="button" className={button} disabled={locked||!paletteName.trim()||!colors.length} onClick={()=>action(()=>{
         addPalettePreset(window.localStorage,paletteName,colors);refresh();setPaletteName('');
        },'Palette saved in this browser.')}>Save palette</button>
      </div>
     </div>
     <div className="space-y-2 rounded-md border border-white/10 p-2">
      <div className="flex flex-wrap items-center gap-2">
       <label className="text-xs">Compare color <input type="color" value={foreground} onChange={e=>setForeground(e.target.value)}/></label>
       <label className="text-xs">Against <input type="color" value={background} onChange={e=>setBackground(e.target.value)}/></label>
       <output aria-label="Opaque swatch contrast" className="rounded px-2 py-1 text-xs" style={{color:foreground,backgroundColor:background}}>{contrast.toFixed(2)}:1</output>
      </div>
      <p className="text-xs text-white/65">Opaque sRGB swatches only. Gradients, opacity and actual background can change contrast. For text, common WCAG AA targets are 4.5:1 for regular text and 3:1 for large text.</p>
      {activeTarget?<label className="text-xs">Apply to <select className={field} value={activeTarget} onChange={e=>setTarget(e.target.value as PaletteTarget)}>
        {targets.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>
        :<p className="text-xs text-white/65">Select a path to apply a swatch.</p>}
      <button type="button" className={button} disabled={!path||!activeTarget} onClick={()=>action(()=>{
       if(path&&activeTarget)onChangePath(applyPaletteSwatch(path,activeTarget,foreground));
      },'Color applied to the selected paint only.')}>Apply compare color</button>
     </div>
     {!locked&&!palettes.length&&<p className="text-xs text-white/60">No saved palettes yet.</p>}
     <ul className="space-y-2">
      {palettes.map(preset=><li key={preset.id} className="space-y-1 rounded-md border border-white/10 p-2">
       <div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs">{preset.name}</span>
        <button type="button" className={button} onClick={()=>setPending({kind:'palettes',id:preset.id,name:preset.name})}>Remove palette</button></div>
       <div className="flex flex-wrap gap-1">{preset.colors.map(c=><button type="button" key={c} className="size-7 rounded border border-white/30"
        aria-label={`Compare ${c} from ${preset.name}`} style={{backgroundColor:c}} onClick={()=>setForeground(c)}/>)}</div>
      </li>)}
     </ul>
    </>:<>
     <p className="text-xs text-white/70">Artboards show a framing and safe-margin guide while drawing. They do not change the project size or exported SVG.</p>
     <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs">Artboard name <input className={field} value={board.name} maxLength={60} onChange={e=>setBoard({...board,name:e.target.value})}/></label>
      <label className="text-xs">Artboard width <input className={field+' w-20'} type="number" min={64} max={8192} value={board.width||''} onChange={e=>setBoard({...board,width:Number(e.target.value)})}/></label>
      <label className="text-xs">Artboard height <input className={field+' w-20'} type="number" min={64} max={8192} value={board.height||''} onChange={e=>setBoard({...board,height:Number(e.target.value)})}/></label>
      <label className="text-xs">Safe margin % <input className={field+' w-16'} type="number" min={0} max={25} value={board.margin} onChange={e=>setBoard({...board,margin:Number(e.target.value)})}/></label>
      <button type="button" className={button} disabled={locked||!board.name.trim()} onClick={()=>action(()=>{
       addArtboardPreset(window.localStorage,board);refresh();setBoard({...board,name:''});
      },'Artboard saved in this browser.')}>Save artboard</button>
      {guideName&&<button type="button" className={button} onClick={()=>{onGuide(null);setGuideName('');}}>Hide artboard guide</button>}
     </div>
     {guideName&&<p className="text-xs" aria-label="Active artboard guide">Guide: {guideName}</p>}
     {!locked&&!boards.length&&<p className="text-xs text-white/60">No saved artboards yet.</p>}
     <ul className="space-y-2">
      {boards.map(preset=><li key={preset.id} className="flex flex-wrap items-center gap-2 rounded-md border border-white/10 p-2">
       <span className="text-xs">{preset.name} · {preset.width} × {preset.height} · {preset.margin}% safe margin</span>
       <button type="button" className={button} onClick={()=>action(()=>useGuide(preset),'Artboard guide shown in the preview.')}>Show guide</button>
       <button type="button" className={button} onClick={()=>setPending({kind:'artboards',id:preset.id,name:preset.name})}>Remove artboard</button>
      </li>)}
     </ul>
    </>}
    {pending&&<div className="flex flex-wrap items-center gap-2 text-xs">
     <span>Remove saved preset “{pending.name}”?</span>
     <button type="button" className={button} onClick={()=>action(()=>{
      removeForgePreset(window.localStorage,pending.kind,pending.id);setPending(undefined);refresh();
     },'Preset removed. Current artwork and preview were not changed.')}>Confirm remove preset</button>
     <button type="button" className={button} onClick={()=>setPending(undefined)}>Cancel removal</button>
    </div>}
   </fieldset>
  </>}
 </section>;
}
