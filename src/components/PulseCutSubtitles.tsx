import { transcribeInBrowser } from '../utils/browserTranscription';
import { busyElapsedLabel } from '../utils/genProgress';
import { useEffect, useRef, useState } from 'react';
import type { AcousticProfile } from '../utils/voiceoverEngine';
import { estimateScriptCues, parseSrt, serializeSrt, validateCues, formatSrtTime, trimCueBoundary, type SubtitleCue } from '../utils/subtitles';

interface Props {
  profile: AcousticProfile; audioUrl: string; audioName: string; audioBlob?: Blob; script: string;
  cues: SubtitleCue[]; onChange: (cues: SubtitleCue[]) => void;
  onScriptChange: (script: string) => void; onSeek: (time: number) => void;
  auditionTime: number; disabled: boolean; onBusyChange: (busy: boolean) => void;
}
const btn = 'rounded-md border border-[#364054] bg-[#202735] px-3 py-2 text-xs text-slate-100 hover:bg-[#30394a] disabled:opacity-40';
const field = 'rounded-md border border-[#364054] bg-[#10151e] px-2 py-1.5 text-xs text-slate-100';
export function PulseCutSubtitles({profile, audioUrl, audioName, audioBlob, script, cues, onChange, onScriptChange, onSeek, auditionTime, disabled, onBusyChange}: Props) {
  const browserMode = import.meta.env.VITE_KINOCRAFT_BROWSER_ONLY === 'true';
  const [message, setMessage] = useState('');
  const [language, setLanguage] = useState('auto');
  const [words, setWords] = useState(8);
  const [busy, setBusy] = useState(false);
  // Transcription (model download + CPU recognition) can run
  // minutes with only a static sentence on screen — tick an
  // elapsed clock beside it so it never reads as dead.
  const [busySince, setBusySince] = useState<number | null>(null);
  const [busyNow, setBusyNow] = useState(() => Date.now());
  useEffect(() => {
    if (busySince === null) return;
    setBusyNow(Date.now());
    const t = window.setInterval(() => setBusyNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [busySince]);
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const importing = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{index:number; edge:'start'|'end'; pointer:number; offset:number; source:SubtitleCue[]} | null>(null);
  const [draft, setDraft] = useState<SubtitleCue[] | null>(null);
  const duration = profile.durationSec;
  const validation = cues.length ? validateCues(cues, duration) : null;
  const active = cues.findIndex(c => auditionTime >= c.startSec && auditionTime < c.endSec);
  const selectedCue = cues[selected];
  useEffect(() => {
    generation.current++; abort.current=null; importing.current=false; drag.current = null; setDraft(null);
    setSelected(0); setMessage(''); setBusy(false); setBusySince(null); onBusyChange(false);
    return () => { generation.current++; abort.current?.abort(); onBusyChange(false); };
  // Audio change cancels jobs; avoid dependencies on parent callback identity.
  }, [audioUrl]);
  const commit = (next: SubtitleCue[], description: string, populateScript = false) => {
    const error = validateCues(next, duration);
    if (error) throw new Error(error);
    if (populateScript) onScriptChange(next.map(c => c.text.trim()).filter(Boolean).join(" "));
    onChange(next); setSelected(0); setMessage(description);
  };
  const report = (error: unknown) => setMessage(error instanceof Error ? error.message : String(error));
  const generate = () => { try { commit(estimateScriptCues(script, profile, words), 'Estimated captions created from script and speech-energy timing (not recognized words). Listen and correct them, or use Whisper/imported SRT for spoken timestamps.'); } catch (error) { report(error); } };
  const load = async (file?: File) => {
    if (!file || disabled || abort.current || importing.current) return;
    if (file.size > 5*1024*1024) { report('SRT file exceeds the 5 MB import limit.'); return; }
    importing.current=true; const token=++generation.current;
    setBusy(true); onBusyChange(true);
    try { const next=parseSrt(await file.text()); if(generation.current===token)commit(next,'Imported SRT timestamps preserved.',true); }
    catch(error){if(generation.current===token)report(error);}
    finally {if(generation.current===token){importing.current=false;setBusy(false);onBusyChange(false);}}
  };
  const download = () => { try { if (validation) throw new Error(validation); const url = URL.createObjectURL(new Blob([serializeSrt(cues)], {type: 'application/x-subrip;charset=utf-8'})); const a = document.createElement('a'); a.href = url; a.download = `${audioName || 'voiceover'}.srt`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); } catch (error) { report(error); } };
  const transcribe = async () => {
    if (disabled || abort.current || importing.current) return;
    const controller = new AbortController(); abort.current = controller; const token = ++generation.current;
    setBusy(true); onBusyChange(true); setBusySince(Date.now()); setMessage(browserMode?'Preparing audio for browser Whisper…':'Local CPU transcription running. No audio is sent to a cloud API.');
    try {
      const source = audioBlob ?? await (async () => { const r = await fetch(audioUrl, {signal: controller.signal}); if (!r.ok) throw new Error('Cannot read voiceover.'); return r.blob(); })();
      if(browserMode){
        const next=await transcribeInBrowser(source,language,duration,words,controller.signal,msg=>{if(generation.current===token&&!controller.signal.aborted)setMessage(msg);});
        if(generation.current===token&&!controller.signal.aborted)commit(next,'Browser Whisper completed with segment timestamps. Review captions before building scenes. Word-level timing is not available in this browser model; use Split selected to shorten captions.',true);
        return;
      }
      const response = await fetch(`/api/pulsecut/transcribe-local?language=${encodeURIComponent(language)}`, {method:'POST', headers:{'Content-Type':'application/octet-stream','X-PulseCut-Local':'1'}, body:source, signal:controller.signal});
      const payload = await response.json().catch(()=>{throw Error('Local transcription server returned an invalid response. Check that Kinocraft Python transcription is running.');});
      if (!response.ok) throw new Error(payload.error || 'Local transcription failed.');
      if (generation.current !== token || controller.signal.aborted) return;
      if(!Array.isArray(payload?.cues))throw Error('Local transcription returned no caption list.');
      const next: SubtitleCue[] = (payload.cues as SubtitleCue[]).map(c => ({...c, endSec: Math.min(duration, c.endSec)})).filter(c => c.startSec < c.endSec);
      commit(next, 'Local transcription completed. Word timing retained for PulseCut. Review text and timings before building scenes.', true);
    } catch (error) { if (generation.current === token) setMessage(controller.signal.aborted ? 'Local transcription cancelled.' : error instanceof Error ? error.message : String(error)); }
    finally { if (abort.current===controller)abort.current=null; if (generation.current === token) { setBusy(false); onBusyChange(false); setBusySince(null); } }
  };
  const change = (i: number, patch: Partial<SubtitleCue>) => onChange(cues.map((c, j) => i === j ? {...c, ...patch, wordTimes: undefined} : c));
  const add = () => {
    const last = cues[cues.length - 1]?.endSec ?? 0;
    if (last >= duration) { setMessage('No space after the last caption. Shorten it first or split a caption.'); return; }
    onChange([...cues, {startSec: last, endSec: Math.min(duration, last + 2), text: 'New caption'}]); setSelected(cues.length);
  };
  const split = () => {
    if (!selectedCue) return;
    const tokens = selectedCue.text.trim().split(/\s+/);
    if (tokens.length < 2 || selectedCue.endSec - selectedCue.startSec < .002) { setMessage('Select a caption with at least two words and a positive duration.'); return; }
    const mid = Math.floor(tokens.length / 2), t = Math.round((selectedCue.startSec + (selectedCue.endSec - selectedCue.startSec) * mid / tokens.length) * 1000) / 1000;
    if (t <= selectedCue.startSec || t >= selectedCue.endSec) return;
    onChange([...cues.slice(0, selected), {...selectedCue, wordTimes: undefined, endSec: t, text: tokens.slice(0,mid).join(' ')}, {...selectedCue, wordTimes: undefined, startSec: t, text: tokens.slice(mid).join(' ')}, ...cues.slice(selected+1)]);
  };
  const merge = () => { const next = cues[selected+1]; if (!selectedCue || !next) return; onChange([...cues.slice(0,selected), {...selectedCue,wordTimes:undefined,endSec:next.endSec,text:`${selectedCue.text} ${next.text}`},...cues.slice(selected+2)]); };
  const locked = busy || disabled;
  const visibleCues = draft ?? cues;
  const pointerTime = (x:number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    return rect && rect.width > 0 ? (x - rect.left) / rect.width * duration : 0;
  };
  const beginTrim = (e: React.PointerEvent<HTMLButtonElement>, index:number, edge:'start'|'end') => {
    if (locked || validation || e.button !== 0 || !e.isPrimary || drag.current) return;
    e.preventDefault(); e.stopPropagation();
    const cue = cues[index];
    drag.current = {index, edge, pointer:e.pointerId, offset:pointerTime(e.clientX) - (edge === 'start' ? cue.startSec : cue.endSec), source:cues};
    setSelected(index); e.currentTarget.setPointerCapture(e.pointerId);
  };
  const updateTrim = (e: React.PointerEvent<HTMLButtonElement>, finish=false) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const next = trimCueBoundary(d.source,d.index,d.edge,pointerTime(e.clientX)-d.offset,duration);
    if (finish) { drag.current=null; setDraft(null); if (!locked && d.source === cues) onChange(next); }
    else setDraft(next);
  };
  const cancelTrim = (e:React.PointerEvent<HTMLButtonElement>) => {if(drag.current?.pointer===e.pointerId){drag.current=null;setDraft(null);}};
  return <section className="rounded-xl border border-[#30394a] bg-[#10141d] p-4 space-y-3" aria-label="PulseCut subtitle studio">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold text-sm text-white">Subtitle Studio · SRT</h3><p className="text-[11px] text-slate-400">Caption times stay exact. Visual scenes follow narration meaning and vocal pauses. No paid API required.</p></div><span className="text-xs text-slate-400">{cues.length} captions · {formatSrtTime(duration)}</span></div>
    <label className="block text-xs text-slate-300">Spoken script<textarea rows={3} className={`${field} mt-1 w-full resize-y`} value={script} disabled={locked} onChange={e=>onScriptChange(e.target.value)} placeholder="Paste the exact narration here…"/></label>
    <div className="flex flex-wrap items-center gap-2"><label className="text-xs text-slate-300">Words / cue <input type="number" min={1} max={30} value={words} disabled={locked} className={`${field} w-16`} onChange={e=>setWords(Math.max(1,Math.min(30,Number(e.target.value)||1)))}/></label><button className={btn} disabled={locked || !script.trim()} onClick={generate}>Estimate SRT from script · No AI</button><button className={btn} disabled={locked} onClick={()=>input.current?.click()}>Import SRT</button><input ref={input} hidden type="file" accept=".srt,application/x-subrip,text/plain" onChange={e=>{void load(e.target.files?.[0]); e.target.value='';}}/><button className={btn} disabled={locked || !cues.length || !!validation} onClick={download}>Export SRT</button></div>
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3"><select aria-label="Transcription language" className={field} value={language} disabled={locked} onChange={e=>setLanguage(e.target.value)}><option value="auto">Auto language</option><option value="en">English</option><option value="hi">Hindi</option><option value="bn">Bengali</option><option value="es">Spanish</option><option value="fr">French</option><option value="de">German</option><option value="ur">Urdu</option><option value="ar">Arabic</option></select><button className={btn} disabled={locked} onClick={()=>void transcribe()}>{browserMode?'Transcribe audio · Browser Whisper':'Transcribe locally · Whisper'}</button>{busy && !importing.current && <button className={btn} onClick={()=>abort.current?.abort()}>Cancel</button>}<span className="text-[11px] text-slate-400">{browserMode?'First use downloads a speech model. Audio stays on your device. Browser Whisper uses segment timestamps; Words / cue applies to script-based captions.':'Optional Python + downloaded model setup required.'}</span></div>
    {message && <p role="status" className="text-xs text-slate-200 whitespace-pre-wrap break-words">{message}{busySince !== null && <span aria-hidden="true" className="text-slate-400"> · {busyElapsedLabel(busySince, busyNow)}</span>}</p>}
    {validation && <p role="alert" className="text-xs text-red-300">{validation} Fix the timing before exporting or building scenes.</p>}
    {!!cues.length && <><div ref={scrollRef} className="overflow-x-auto rounded-md border border-slate-700"><div ref={trackRef} className="relative h-24 bg-[#0a0e15]" style={{width:`${Math.max(650,Math.min(30000,duration*55))}px`}}>
      <svg className="absolute inset-0 h-full w-full pointer-events-none" viewBox="0 0 1200 96" preserveAspectRatio="none">{profile.waveform.map((v,i)=><line key={i} x1={(i+.5)*1200/profile.waveform.length} x2={(i+.5)*1200/profile.waveform.length} y1={26-v*20} y2={26+v*20} stroke="#536780" strokeWidth="3"/> )}</svg>
      <div className="absolute inset-x-0 top-0 h-12 cursor-crosshair" onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();onSeek((e.clientX-rect.left)/rect.width*duration);}} title="Click waveform to audition"/>
      {visibleCues.map((c,i)=><div key={i} className={`absolute top-12 h-9 rounded border ${i===selected?'border-orange-400 bg-orange-950':i===active?'border-emerald-400 bg-emerald-950':'border-slate-600 bg-slate-800'}`} style={{left:`${Math.max(0,c.startSec/duration*100)}%`,width:`${Math.max(.1,(c.endSec-c.startSec)/duration*100)}%`}}>
        <button disabled={locked} onClick={()=>{setSelected(i);onSeek(c.startSec);}} className="h-full w-full overflow-hidden px-2 text-left text-[10px]" title={`${formatSrtTime(c.startSec)} — ${c.text}`}>{i+1} {c.text}</button>
        {i===selected && (['start','end'] as const).map(edge=><button key={edge} disabled={locked || !!validation} aria-label={`Drag caption ${i+1} ${edge}`} title={`Drag ${edge} boundary`} className={`absolute top-0 bottom-0 w-2 touch-none cursor-ew-resize bg-orange-400/80 ${edge==='start'?'left-0':'right-0'}`} onPointerDown={e=>beginTrim(e,i,edge)} onPointerMove={e=>updateTrim(e)} onPointerUp={e=>updateTrim(e,true)} onPointerCancel={cancelTrim} onLostPointerCapture={cancelTrim}/>)}
      </div>)}
      <div className="absolute inset-y-0 w-px bg-orange-400 pointer-events-none" style={{left:`${Math.min(100,Math.max(0,auditionTime/duration*100))}%`}}/>
    </div></div><div className="flex flex-wrap gap-2"><button className={btn} disabled={locked} onClick={add}>Add cue</button><button className={btn} disabled={locked || !selectedCue} onClick={split}>Split selected</button><button className={btn} disabled={locked || !cues[selected+1]} onClick={merge}>Merge next</button><button className={btn} disabled={locked || !selectedCue} onClick={()=>{onChange(cues.filter((_,i)=>i!==selected));setSelected(Math.max(0,selected-1));}}>Delete selected</button><button className={btn} disabled={locked} onClick={()=>{onChange([]);setMessage('Caption timing cleared; acoustic scene cuts restored.');}}>Clear timing</button></div>
    <div className="min-w-0 md:max-h-80 md:overflow-y-auto space-y-1">{cues.map((c,i)=><div key={i} className={`grid gap-1 items-center rounded-md p-1.5 ${selected===i?'bg-[#2b3546]':'bg-[#181e29]'}`} style={{gridTemplateColumns:'32px minmax(0,1fr) minmax(0,1fr)'}}><button className="text-xs text-orange-300" disabled={locked} onClick={()=>{setSelected(i);onSeek(c.startSec);}} title="Audition caption">▶ {i+1}</button><input aria-label={`Caption ${i+1} start seconds`} type="number" min="0" max={duration} step="0.001" value={Number.isFinite(c.startSec)?c.startSec:''} disabled={locked} className={`${field} w-full`} onChange={e=>change(i,{startSec:e.target.valueAsNumber})}/><input aria-label={`Caption ${i+1} end seconds`} type="number" min="0" max={duration} step="0.001" value={Number.isFinite(c.endSec)?c.endSec:''} disabled={locked} className={`${field} w-full`} onChange={e=>change(i,{endSec:e.target.valueAsNumber})}/><textarea aria-label={`Caption ${i+1} text`} rows={2} value={c.text} disabled={locked} className={`${field} col-span-3 w-full resize-y`} onChange={e=>change(i,{text:e.target.value})}/></div>)}</div><p className="text-[11px] text-slate-400">Select a cue and drag its orange edges to trim without overlapping adjacent captions. Numeric fields remain available for millisecond precision. Click a cue to audition. Gaps remain caption-free. A visual scene may contain several captions; original timestamps are retained.</p></>}
  </section>;
}
