import {useState} from 'react';
import type {CanvasElement} from '../types/studio';
import {defaultGeo,readGeo,type GeoKind,type GeoMotionData} from '../utils/geoMotion';
import {GEO_BOUNDARIES} from '../data/geoBoundaries';
export function GeoMotionPanel({element,onChange}:{element:CanvasElement;onChange:(data:GeoMotionData)=>void}){
 const kind=element.graphicKind as GeoKind,d=element.geoMotion??defaultGeo(kind);const [draft,setDraft]=useState(d.csv),[error,setError]=useState('');const update=(patch:Partial<GeoMotionData>)=>onChange({...d,...patch});const apply=(csv:string)=>{try{readGeo(kind,csv);setDraft(csv);update({csv});setError('');}catch(e){setError(String(e));}};const field='block w-full rounded bg-[#0F1115] border border-[#394353] p-2 text-xs text-white';
 return <section className="space-y-3 border-t border-[#252A36] pt-3 text-xs text-[#CBD5E1]">
 <h3 className="font-semibold text-white">GeoMotion · Map controls</h3>
 <label>Title<input className={field} value={d.title} maxLength={100} onChange={e=>update({title:e.target.value})}/></label>
 {([['duration','Reveal duration (s)',.25,30,.25],['zoom','Map zoom',1,6,.1],['centerLon','Center longitude',-180,180,1],['centerLat','Center latitude',-90,90,1]] as const).map(([key,label,min,max,step])=><label key={key} className="block">{label}: {d[key]}<input className="block w-full" type="range" min={min} max={max} step={step} value={d[key]} onChange={e=>update({[key]:Number(e.target.value)})}/></label>)}
 <label className="flex justify-between">Land color<input type="color" value={d.landColor} onChange={e=>update({landColor:e.target.value})}/></label>
 <label className="flex gap-2"><input type="checkbox" checked={d.labels} onChange={e=>update({labels:e.target.checked})}/>Show labels</label>
 <div className="grid grid-cols-2 gap-2"><label>Ocean <input type="color" value={d.oceanColor??'#13232f'} onChange={e=>update({oceanColor:e.target.value})}/></label><label>Borders <input type="color" value={d.borderColor??'#283c49'} onChange={e=>update({borderColor:e.target.value})}/></label></div>
 <label className="flex gap-2"><input type="checkbox" checked={d.simultaneous??false} onChange={e=>update({simultaneous:e.target.checked})}/>Reveal simultaneously</label>
 {(kind==='gm-flow'||kind==='gm-route')&&<label className="block">Route width<input className="block w-full" type="range" min="0.5" max="5" step="0.1" value={d.routeWidth??1.4} onChange={e=>update({routeWidth:Number(e.target.value)})}/></label>}
 {(kind==='gm-flow'||kind==='gm-route'||kind==='gm-markers')&&<label className="block">Marker size<input className="block w-full" type="range" min="1" max="7" step="0.1" value={d.markerSize??2.8} onChange={e=>update({markerSize:Number(e.target.value)})}/></label>}
 {(kind==='gm-choropleth'||kind==='gm-flow')&&<label>Data unit<input className={field} maxLength={30} value={d.unit??''} onChange={e=>update({unit:e.target.value})}/></label>}
 <p>{kind==='gm-choropleth'?'CSV: country,value':kind==='gm-flow'?'CSV: label,fromLon,fromLat,toLon,toLat,value':kind==='gm-highlight'?'CSV: country (name or ISO alpha-3)':kind==='gm-route'?'CSV: label,fromLon,fromLat,toLon,toLat':'CSV: label,longitude,latitude'}. Coordinates in decimal degrees.</p>
 {kind==='gm-highlight'&&<label>Append country<select className={field} value="" onChange={e=>{if(e.target.value)setDraft(v=>v.trimEnd()+'\n'+e.target.value);}}><option value="">Choose…</option>{GEO_BOUNDARIES.map(([name])=>name).sort().map(n=><option key={n}>{n}</option>)}</select></label>}
 <textarea aria-label="Geographic CSV" className={field+' font-mono'} rows={7} value={draft} onChange={e=>setDraft(e.target.value)}/>
 <label>Import CSV<input type="file" accept=".csv,text/csv" className="block w-full" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>200000)throw Error('CSV exceeds 200 KB');apply(await f.text());}catch(err){setError(String(err));}}}/></label>
 <div className="flex gap-2"><button className="border rounded px-2 py-1" onClick={()=>apply(draft)}>Apply map data</button><button className="border rounded px-2 py-1" onClick={()=>apply(defaultGeo(kind).csv)}>Restore sample</button></div>
 {error&&<p role="alert" className="text-red-400">{error}</p>}<p className="text-[#9AA3B2]">Natural Earth generalized historical boundaries. Routes are illustrative straight connections, not navigational paths.</p>
 </section>;
}
