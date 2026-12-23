import { VectorForgeSpriteExport } from './VectorForgeSpriteExport';
import { VectorForgeExportPresets } from './VectorForgeExportPresets';
import { VectorForgePngExportButton } from './VectorForgePngExportButton';
import {useMemo,useState} from 'react';
import {compositeVectorExportGraphic,MAX_COMPOSITE_EXPORT_PATHS,selectedVectorExportGraphic} from '../utils/vectorSelectedExport';
import type {VectorGraphic} from '../utils/vectorForge';
import {createVectorSvgFile,createNamedArtboardSvgFile,type VectorExportFrame,type VectorExportOptions} from '../utils/vectorForgeSvgExport';
import {createVectorPdf} from '../utils/vectorPdfExport';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const transparentChecker={
 backgroundColor:'#334155',backgroundImage:'conic-gradient(#202c3f 25%, #334155 0 50%, #202c3f 0 75%, #334155 0)',backgroundSize:'18px 18px',
};
export function VectorForgeSvgExportPanel({graphic,artboard,namedArtboardId,selectedPathIndex,disabled=false}:{
 graphic?:VectorGraphic;
 selectedPathIndex?:number;
 artboard?:VectorExportFrame;
 namedArtboardId?:string;
 disabled?:boolean;
}){
 const [shown,setShown]=useState(false);
 const [scope,setScope]=useState<'whole'|'selected'|'composite'>('whole');
 const [choice,setChoice]=useState<{graphic:VectorGraphic;indices:number[]}>();
 // Choices bind to one drawing snapshot, never to newly reordered paths.
 const chosen=useMemo(()=>choice&&choice.graphic===graphic?choice.indices:[],[choice,graphic]);
 const [frame,setFrame]=useState<VectorExportOptions['mode']>('drawing');
 const [size,setSize]=useState('1000');
 const [padding,setPadding]=useState('12');
 const [transparent,setTransparent]=useState(true);
 const [matte,setMatte]=useState('#10141b');
 const [presetArtboard,setPresetArtboard]=useState<VectorExportFrame>();
 const namedArtboard=graphic?.artboards?.find(b=>b.id===namedArtboardId);
 const effectiveArtboard=presetArtboard??artboard;
 const mode=frame==='artboard'&&!effectiveArtboard?'drawing':frame;
 const settings=useMemo<VectorExportOptions>(()=>({
  mode,longEdge:Number(size),background:transparent?'transparent':matte,
  ...(mode==='tight'?{padding:padding===''?NaN:Number(padding)}:{}),
  ...(mode==='artboard'?{artboard:effectiveArtboard}:{}),
 }),[effectiveArtboard,matte,mode,padding,size,transparent]);
 const result=useMemo(()=>{
  if(!graphic||!shown||disabled)return {};
  try{
   const artwork=scope==='selected'?selectedVectorExportGraphic(graphic,selectedPathIndex):scope==='composite'?compositeVectorExportGraphic(graphic,chosen):graphic;
   const file=scope==='whole'&&settings.mode==='artboard'&&!presetArtboard&&namedArtboardId
    ?createNamedArtboardSvgFile(artwork,namedArtboardId,settings)
    :createVectorSvgFile(artwork,settings);
   return {file,artwork,url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(file.svg)};
  }catch(error){return {problem:error instanceof Error?error.message:'Unable to export this SVG.'};}
 },[chosen,disabled,graphic,namedArtboardId,presetArtboard,scope,selectedPathIndex,settings,shown]);
 return <section aria-label="Advanced SVG export" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={shown} disabled={!graphic||disabled} onClick={()=>setShown(!shown)}>SVG export options</button>
  {shown&&<fieldset className="space-y-2" disabled={disabled}>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs">Export scope <select className={field} value={scope} onChange={e=>setScope(e.target.value as typeof scope)}>
     <option value="whole">Whole drawing</option><option value="selected">Selected path only</option><option value="composite">Chosen paths together</option>
    </select></label>
    <label className="text-xs">SVG framing <select className={field} value={mode} onChange={event=>{setPresetArtboard(undefined);setFrame(event.target.value as VectorExportOptions['mode']);}}>
     <option value="drawing">Full drawing</option><option value="tight">Tight crop</option>
     <option value="artboard" disabled={!effectiveArtboard}>{presetArtboard?'Saved artboard frame':namedArtboard?'Artboard · '+namedArtboard.name:'Active artboard'}</option>
    </select></label>
    <label className="text-xs">Long edge px <input className={field+' w-20'} type="number" min={64} max={8192} step={1} value={size} onChange={event=>setSize(event.target.value)}/></label>
    {mode==='tight'&&<label className="text-xs">Crop padding <input className={field+' w-20'} type="number" min={0} max={250} value={padding} onChange={event=>setPadding(event.target.value)}/></label>}
   </div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs"><input type="checkbox" checked={transparent} onChange={event=>setTransparent(event.target.checked)}/> Transparent background</label>
    {!transparent&&<label className="text-xs">SVG background color <input type="color" value={matte} onChange={event=>setMatte(event.target.value)}/></label>}
   </div>
   {scope==='composite'&&graphic&&<fieldset className="space-y-2" aria-label="Composite paths">
     <legend className="text-xs font-semibold">Paths to export together</legend>
     <p className="text-xs text-white/65">One file in drawing order. Hidden paths stay out of the export. Clip masks are kept for selected artwork. Editing the drawing clears these choices.</p>
     <div className="grid max-h-36 gap-1 overflow-auto">
      {graphic.paths.map((path,index)=><label key={index} className="text-xs">
       <input type="checkbox" checked={chosen.includes(index)} disabled={path.hidden||!chosen.includes(index)&&chosen.length>=MAX_COMPOSITE_EXPORT_PATHS}
        onChange={event=>setChoice({graphic,indices:event.target.checked?[...chosen,index]:chosen.filter(i=>i!==index)})}/> {index+1}. {path.name}{path.hidden?' · Hidden':''}
      </label>)}
     </div>
     <div className="flex items-center gap-2"><output aria-live="polite" className="text-xs">{chosen.length} of {MAX_COMPOSITE_EXPORT_PATHS} paths chosen</output>
      <button type="button" className={button} disabled={!chosen.length} onClick={()=>setChoice({graphic,indices:[]})}>Clear choices</button></div>
    </fieldset>}
   {scope==='selected'&&<p className="text-xs text-white/65">
    Exports the selected path with every compound contour. A linked clip is kept without painting the clip source. Blend effects can look different without other paths.
   </p>}
   {presetArtboard&&mode==='artboard'&&<button type="button" className={button} onClick={()=>{setPresetArtboard(undefined);setFrame(artboard?'artboard':'drawing');}}>Stop using saved artboard frame</button>}
   {scope==='composite'&&graphic&&<VectorForgeSpriteExport graphic={graphic} selected={chosen} options={settings}/>}
   <VectorForgeExportPresets options={settings} onApply={next=>{
    setPresetArtboard(next.artboard);setFrame(next.mode);setSize(String(next.longEdge));
    if(next.padding!==undefined)setPadding(String(next.padding));
    setTransparent(next.background==='transparent');
    if(next.background!=='transparent')setMatte(next.background);
   }}/>
   <p className="text-xs text-white/65">Output sizing keeps vectors sharp. Tight crop includes stroke joins, outer glows, and drop shadows; large effects may leave extra space. Only the download changes.</p>
   {result.problem&&<p role="alert" className="text-xs text-red-300">{result.problem}</p>}
   {result.file&&result.url&&<>
    <div className="flex items-center justify-center overflow-hidden rounded border border-white/10 p-2" style={transparentChecker}>
      <img src={result.url} alt="Exported SVG preview" className="max-h-40 max-w-full object-contain"/>
    </div>
    <output className="block text-xs text-white/80" aria-label="SVG output size">{result.file.width} × {result.file.height} px</output>
    <a className={button+' inline-block'} href={result.url} download={result.file.filename}>Download configured SVG</a>
    {result.artwork&&<button type="button" className={button} onClick={()=>{
      const pdf=createVectorPdf(result.artwork!);
      const url=URL.createObjectURL(new Blob([pdf.bytes as BlobPart],{type:'application/pdf'}));
      const link=document.createElement('a');link.href=url;link.download='vector-forge.pdf';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
    }}>Download PDF</button>}
    {result.artwork&&<VectorForgePngExportButton key={scope==='selected'?`selected-${selectedPathIndex}`:scope==='composite'?`composite-${chosen.join(',')}`:'whole'} graphic={result.artwork}
      options={settings}
      disabled={disabled}/>}
   </>}
  </fieldset>}
 </section>;
}
