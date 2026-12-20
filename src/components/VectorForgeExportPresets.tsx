import {useRef,useState} from 'react';
import {addExportPreset,EXPORT_PRESET_BYTES,EXPORT_PRESET_STORE,makeExportPreset,readExportPreset,
 readExportPresetLibrary,writeExportPreset,type ExportPreset} from '../utils/vectorExportPresets';
import type {VectorExportOptions} from '../utils/vectorForgeSvgExport';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';

function openLibrary():{items:ExportPreset[];message:string}{
 try{return {items:readExportPresetLibrary(localStorage.getItem(EXPORT_PRESET_STORE)),message:''};}
 catch{return {items:[],message:'Could not open the saved export presets in this browser.'};}
}

export function VectorForgeExportPresets({options,onApply}:{options:VectorExportOptions;onApply:(value:VectorExportOptions)=>void}){
 const [library,setLibrary]=useState(openLibrary);
 const [name,setName]=useState('');
 const [chosen,setChosen]=useState('');
 const file=useRef<HTMLInputElement>(null);
 const selected=library.items.find(item=>item.name===chosen);
 const report=(error:unknown)=>setLibrary(current=>({...current,message:error instanceof Error?error.message:'Unable to read export preset.'}));
 const save=(change:(current:ExportPreset[])=>ExportPreset[])=>{
  const current=readExportPresetLibrary(localStorage.getItem(EXPORT_PRESET_STORE));
  const items=change(current);
  localStorage.setItem(EXPORT_PRESET_STORE,JSON.stringify(items));
  setLibrary({items,message:''});
 };
 return <details className="rounded border border-white/10 px-2 py-1">
  <summary className="cursor-pointer text-xs font-semibold">Export presets</summary>
  <div className="mt-2 space-y-2">
   <p className="text-xs text-white/65">Save, reuse or share output settings. Presets never contain a drawing or change which paths you export.</p>
   <div className="flex flex-wrap items-end gap-2">
    <label className="text-xs">Preset name <input className={field} maxLength={48} value={name} onChange={event=>setName(event.target.value)}/></label>
    <button type="button" className={button} disabled={!name.trim()} onClick={()=>{
     try{const preset=makeExportPreset(name,options);save(current=>addExportPreset(current,preset));setChosen(preset.name);setName('');}catch(error){report(error);}
    }}>Save export preset</button>
   </div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs">Saved export preset <select className={field} value={chosen} onChange={event=>setChosen(event.target.value)}>
     <option value="">Choose a preset</option>{library.items.map(item=><option key={item.name}>{item.name}</option>)}
    </select></label>
    <button type="button" className={button} disabled={!selected} onClick={()=>{if(selected)onApply(selected.options);}}>Apply preset</button>
    {selected&&<a className={button} download="vector-export-preset.json"
     href={'data:application/json;charset=utf-8,'+encodeURIComponent(writeExportPreset(selected))}>Download preset file</a>}
    <button type="button" className={button} disabled={!selected} onClick={()=>{
     try{save(current=>current.filter(item=>item.name!==chosen));setChosen('');}catch(error){report(error);}
    }}>Remove preset</button>
    <button type="button" className={button} onClick={()=>file.current?.click()}>Import preset file</button>
    <input hidden ref={file} type="file" accept=".json,application/json" aria-label="Import Vector Forge export preset" onChange={async event=>{
     const imported=event.target.files?.[0];event.target.value='';
     if(!imported)return;
     try{
      if(imported.size>EXPORT_PRESET_BYTES)throw Error('This export preset file is too large.');
      const preset=readExportPreset(await imported.text());save(current=>addExportPreset(current,preset));setChosen(preset.name);
     }catch(error){report(error);}
    }}/>
   </div>
   {library.message&&<p role="status" className="text-xs text-red-300">{library.message}</p>}
  </div>
 </details>;
}
