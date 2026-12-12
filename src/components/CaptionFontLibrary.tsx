import React,{useEffect,useState,useRef} from 'react';
import {archiveCaptionFont,customFontCss,importCaptionFont,listCaptionFonts,requireCaptionFont,type CustomCaptionFont} from '../utils/captionFonts';
import type {CaptionFontFamily} from '../types/studio';
export function CaptionFontLibrary({selected,onSelect,sample}:{selected:CaptionFontFamily;onSelect:(id:CaptionFontFamily)=>void;sample:string}){
 const [fonts,setFonts]=useState<CustomCaptionFont[]>([]);const [open,setOpen]=useState(false);const [archived,setArchived]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const input=useRef<HTMLInputElement>(null);
 const refresh=async()=>{setFonts(await listCaptionFonts());};
 useEffect(()=>{if(open)refresh().catch(e=>setMessage(String(e)));},[open]);
 const act=async(fn:()=>Promise<void>)=>{setBusy(true);setMessage('');try{await fn();await refresh();}catch(e){setMessage(String(e));}finally{setBusy(false);}};
 return <div className="rounded-lg border border-[#303746] p-3 space-y-2">
 <button type="button" className="w-full flex justify-between text-xs font-semibold text-[#CBD5E1]" onClick={()=>setOpen(v=>!v)} aria-expanded={open}><span>My Fonts</span><span>{open?'−':'+'}</span></button>
 {open&&<><p className="text-[11px] text-[#9AA3B2]">Add fonts from your computer. Saved locally for future projects.</p>
 <input ref={input} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value='';void act(async()=>{let last:CustomCaptionFont|undefined;const errors:string[]=[];for(const file of files){try{last=await importCaptionFont(file);}catch(err){errors.push(`${file.name}: ${String(err)}`);}}if(last)onSelect(last.id);if(errors.length)setMessage(errors.join('\n'));});}}/>
 <div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>input.current?.click()} className="rounded bg-[#FF5722]/15 border border-[#FF5722] px-3 py-2 text-xs text-white">+ Add fonts</button><button type="button" onClick={()=>setArchived(v=>!v)} className="text-xs text-[#9AA3B2]">{archived?'Hide removed':'Show removed'}</button></div>
 {fonts.filter(f=>!f.archived||archived).map(f=><div key={f.id} className={`rounded border p-2 flex gap-2 items-center ${selected===f.id?'border-[#FF5722]':'border-[#303746]'}`}><button type="button" disabled={busy||f.archived} aria-pressed={selected===f.id} onClick={()=>void act(async()=>{await requireCaptionFont(f.id);onSelect(f.id);})} className="flex-1 min-w-0 text-left"><div className="text-xs text-white truncate">{f.name}{f.archived?' (removed)':''}</div><div className="text-sm text-[#CBD5E1] truncate" style={{fontFamily:customFontCss(f.id)}}>{sample||'Aa বাংলা हिन्दी'}</div></button><button type="button" disabled={busy} className="text-xs text-[#FF987D]" onClick={()=>void act(async()=>{if(!f.archived&&!window.confirm('Remove this font from My Fonts? Existing projects will keep using it.'))return;await archiveCaptionFont(f.id,!f.archived);})}>{f.archived?'Restore':'Delete'}</button></div>)}
 {!fonts.some(f=>!f.archived)&&<p className="text-xs text-[#9AA3B2]">No custom fonts added yet.</p>}
 {busy&&<p role="status" className="text-xs">Processing fonts…</p>}{message&&<p role="alert" className="text-xs text-[#FF987D] whitespace-pre-wrap">{message}</p>}
 <p className="text-[10px] text-[#9AA3B2]">Deleted fonts are hidden from the list but retained for older projects. Restore them using Show removed.</p></>}
 </div>;
}
