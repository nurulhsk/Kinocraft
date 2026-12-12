import { useState } from 'react';
import type { CanvasElement } from '../types/studio';
import { defaultData, readData, isComparison, type DataKind, type DataMotionData } from '../utils/dataMotion';
export function DataMotionPanel({element,onChange}:{element:CanvasElement;onChange:(data:DataMotionData)=>void}){
 const kind=element.graphicKind as DataKind, data=element.dataMotion??defaultData(kind);
 const [draft,setDraft]=useState(data.csv),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const update=(patch:Partial<DataMotionData>)=>onChange({...data,...patch});
 const apply=(csv:string)=>{try{readData(kind,csv);update({csv});setDraft(csv);setError('');setNotice('Dataset applied');}catch(e){setError(e instanceof Error?e.message:String(e));setNotice('');}};
 const field='block w-full rounded bg-[#0F1115] border border-[#394353] p-2 text-xs text-white';const button='rounded border border-[#394353] px-2 py-1 text-xs';
 return <section className="space-y-3 border-t border-[#252A36] pt-3 text-[#CBD5E1]">
 <h3 className="text-xs font-semibold text-white">DataMotion · Dataset & styling</h3>
 <label className="block text-xs">Title<input className={field} value={data.title} maxLength={120} onChange={e=>update({title:e.target.value})}/></label>
 <label className="block text-xs">Unit<input className={field} value={data.unit} maxLength={20} onChange={e=>update({unit:e.target.value})}/></label>
 <label className="block text-xs">Reveal duration: {data.duration}s<input className="block w-full" type="range" min={.5} max={30} step={.5} value={data.duration} onChange={e=>update({duration:Number(e.target.value)})}/></label>
 <label className="flex justify-between text-xs">Label color<input type="color" value={data.textColor} onChange={e=>update({textColor:e.target.value})}/></label>
 <label className="flex gap-2 text-xs"><input type="checkbox" checked={data.labels} onChange={e=>update({labels:e.target.checked})}/> Show labels</label>
 <p className="text-xs">{kind==='dm-flow'?'Columns: source,target,value (positive flows)':isComparison(kind)?`Columns: label,value (nonnegative values; max ${kind==='dm-circles'?4:6} items). ${kind==='dm-ratio'?'First row is the positive reference.':'Use one consistent measurement unit.'}`:kind==='dm-tree'?'Columns: label,value (positive values)':'Columns: time,Series A,Series B,… (rows in playback order)'}. Sample values are illustrative, not researched facts.</p>
 <label className="block text-xs">Import CSV<input type="file" accept=".csv,text/csv" className="block w-full text-xs" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{if(file.size>200000)throw Error('Maximum CSV file size is 200 KB');const csv=await file.text();setDraft(csv);apply(csv);}catch(err){setError(String(err));setNotice('');}}}/></label>
 <label className="block text-xs">Edit dataset<textarea className={field+' font-mono resize-y'} rows={8} value={draft} onChange={e=>{setDraft(e.target.value);setNotice('');}}/></label>
 <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>apply(draft)}>Apply dataset</button><button className={button} onClick={()=>apply(defaultData(kind).csv)}>Restore sample</button><button className={button} onClick={()=>{const url=URL.createObjectURL(new Blob([data.csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='kinocraft-dataset.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Export CSV</button></div>
 {error&&<p role="alert" className="text-xs text-red-400">{error}</p>}{notice&&<p role="status" className="text-xs text-green-300">{notice}</p>}
 </section>;
}
