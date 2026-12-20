import { VectorForgePngExportButton } from './VectorForgePngExportButton';
import {useMemo,useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {createVectorSvgFile,type VectorExportFrame,type VectorExportOptions} from '../utils/vectorForgeSvgExport';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const transparentChecker={
 backgroundColor:'#334155',backgroundImage:'conic-gradient(#202c3f 25%, #334155 0 50%, #202c3f 0 75%, #334155 0)',backgroundSize:'18px 18px',
};
export function VectorForgeSvgExportPanel({graphic,artboard,disabled=false}:{
 graphic?:VectorGraphic;
 artboard?:VectorExportFrame;
 disabled?:boolean;
}){
 const [shown,setShown]=useState(false);
 const [frame,setFrame]=useState<VectorExportOptions['mode']>('drawing');
 const [size,setSize]=useState('1000');
 const [padding,setPadding]=useState('12');
 const [transparent,setTransparent]=useState(true);
 const [matte,setMatte]=useState('#10141b');
 const mode=frame==='artboard'&&!artboard?'drawing':frame;
 const result=useMemo(()=>{
  if(!graphic||!shown||disabled)return {};
  try{
   const file=createVectorSvgFile(graphic,{mode,artboard,longEdge:Number(size),padding:padding===''?NaN:Number(padding),background:transparent?'transparent':matte});
   return {file,url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(file.svg)};
  }catch(error){return {problem:error instanceof Error?error.message:'Unable to export this SVG.'};}
 },[artboard,disabled,graphic,matte,mode,padding,shown,size,transparent]);
 return <section aria-label="Advanced SVG export" className="space-y-2 border-t border-white/15 pt-3">
  <button type="button" className={button} aria-expanded={shown} disabled={!graphic||disabled} onClick={()=>setShown(!shown)}>SVG export options</button>
  {shown&&<fieldset className="space-y-2" disabled={disabled}>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs">SVG framing <select className={field} value={mode} onChange={event=>setFrame(event.target.value as VectorExportOptions['mode'])}>
     <option value="drawing">Full drawing</option><option value="tight">Tight crop</option>
     <option value="artboard" disabled={!artboard}>Active artboard</option>
    </select></label>
    <label className="text-xs">Long edge px <input className={field+' w-20'} type="number" min={64} max={8192} step={1} value={size} onChange={event=>setSize(event.target.value)}/></label>
    {mode==='tight'&&<label className="text-xs">Crop padding <input className={field+' w-20'} type="number" min={0} max={250} value={padding} onChange={event=>setPadding(event.target.value)}/></label>}
   </div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs"><input type="checkbox" checked={transparent} onChange={event=>setTransparent(event.target.checked)}/> Transparent background</label>
    {!transparent&&<label className="text-xs">SVG background color <input type="color" value={matte} onChange={event=>setMatte(event.target.value)}/></label>}
   </div>
   <p className="text-xs text-white/65">Output sizing keeps vectors sharp. Tight crop includes stroke joins, outer glows, and drop shadows; large effects may leave extra space. Only the download changes.</p>
   {result.problem&&<p role="alert" className="text-xs text-red-300">{result.problem}</p>}
   {result.file&&result.url&&<>
    <div className="flex items-center justify-center overflow-hidden rounded border border-white/10 p-2" style={transparentChecker}>
      <img src={result.url} alt="Exported SVG preview" className="max-h-40 max-w-full object-contain"/>
    </div>
    <output className="block text-xs text-white/80" aria-label="SVG output size">{result.file.width} × {result.file.height} px</output>
    <a className={button+' inline-block'} href={result.url} download={result.file.filename}>Download configured SVG</a>
    {graphic&&<VectorForgePngExportButton graphic={graphic}
      options={{mode,artboard,longEdge:Number(size),padding:padding===''?NaN:Number(padding),background:transparent?'transparent':matte}}
      disabled={disabled}/>}
   </>}
  </fieldset>}
 </section>;
}
