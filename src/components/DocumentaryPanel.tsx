import { isEditorial, editorialUsesEntries } from '../utils/editorialStudio';
import type {CanvasElement} from '../types/studio';
import {defaultDocumentary,type DocumentaryData} from '../utils/documentaryStudio';
export function DocumentaryPanel({element,onChange}:{element:CanvasElement;onChange:(data:DocumentaryData)=>void}){
 const kind=element.graphicKind,d={...defaultDocumentary(kind),...element.documentary};const update=(patch:Partial<DocumentaryData>)=>onChange({...d,...patch});const field='block w-full rounded bg-[#0F1115] border border-[#394353] p-2 text-xs text-white';
 return <section className="space-y-3 border-t border-[#252A36] pt-3 text-xs text-[#CBD5E1]">
 <h3 className="font-semibold text-white">Documentary Studio · Editorial controls</h3>
 <label className="block">Title / headline<input className={field} value={d.title} maxLength={160} onChange={e=>update({title:e.target.value})}/></label>
 {kind!=='ds-evidence'&&kind!=='ds-timeline'&&!editorialUsesEntries(kind)&&<label className="block">{kind==='ds-excerpt'?'Exact evidence excerpt':kind==='ds-quote'?'Exact quotation':kind==='ds-source'?'Reference / URL':'Excerpt / body'}<textarea className={field} rows={5} value={d.body} maxLength={1600} onChange={e=>update({body:e.target.value})}/></label>}
 <label className="block">Source / attribution<input className={field} value={d.source} maxLength={240} onChange={e=>update({source:e.target.value})}/></label>
 {(kind==='ds-headline'||kind==='ds-source'||isEditorial(kind))&&<label className="block">Date<input className={field} value={d.date} maxLength={80} onChange={e=>update({date:e.target.value})}/></label>}
 {(kind==='ds-evidence'||kind==='ds-timeline'||editorialUsesEntries(kind))&&<label className="block">{kind==='ds-timeline'?'Milestones in chronological order':'Evidence cards'} ({isEditorial(kind)?'2–3 entries depending on layout':'up to 4'}, one per line: label | detail)<textarea className={field} rows={6} value={d.entries} maxLength={1200} onChange={e=>update({entries:e.target.value})}/></label>}
 {kind==='ds-document'&&<label className="block">Highlight line (1–8)<input type="number" min={1} max={8} className={field} value={d.highlightLine} onChange={e=>update({highlightLine:Math.max(1,Math.min(8,Number(e.target.value)||1))})}/></label>}
 <label className="block">Reveal duration: {d.duration}s<input className="block w-full" type="range" min={.25} max={30} step={.25} value={d.duration} onChange={e=>update({duration:Number(e.target.value)})}/></label>
 {['ds-headline','ds-evidence','ds-document'].includes(kind??'')&&<><label className="flex justify-between">Paper color<input type="color" value={d.paperColor} onChange={e=>update({paperColor:e.target.value})}/></label><label className="flex justify-between">Ink color<input type="color" value={d.inkColor} onChange={e=>update({inkColor:e.target.value})}/></label></>}
 <button className="border rounded px-2 py-1" onClick={()=>onChange(defaultDocumentary(kind))}>Restore sample</button>
 <p className="text-[#9AA3B2]">Sample text is a placeholder, not verified evidence. Enter your own source and check text fits before export. Long text is abbreviated in the graphic; the original remains editable.</p>
 </section>;
}
