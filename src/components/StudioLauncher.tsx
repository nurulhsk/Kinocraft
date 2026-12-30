import {ProductionTools} from './ProductionTools';
import type { Scene } from '../types/studio';
import { PREVIEW_PROFILES, parsePreviewProfile, type PreviewProfile } from '../utils/previewPerformance';
import { memo } from 'react';
import { useRef, useState } from 'react';
import { Boxes, CheckCircle2, ChevronDown, ChevronLeft, PenSquare, Share2, Sparkles, TriangleAlert, Type } from 'lucide-react';
import { findStudioTools, STUDIO_GROUPS, type StudioToolId } from '../utils/studioLauncher';

interface StudioLauncherProps {
  onLaunch: (id: StudioToolId) => void;
  onEditVector?: () => void;
  projectName: string;
  onBackToProjects?:()=>void;
  onRenameProject?:(name:string)=>void;
  onExport?:()=>void;
  onAddKineticText?:(text:string)=>void;
  onOpenAgent?:()=>void;
  saveStatus: string;
  onRetrySave?: () => void;
  previewProfile: PreviewProfile;
  scenes?: Scene[];
  onApplyScenes?: (scenes: Scene[], meta?: { aspectRatio: '16:9' | '9:16' | '1:1'; audioTrackId: string; title: string }) => void;
  onPreviewProfileChange: (profile: PreviewProfile) => void;
}

function StudioLauncherImpl({ onLaunch, onEditVector, projectName, onBackToProjects, onRenameProject, onExport, onAddKineticText, onOpenAgent, saveStatus, onRetrySave, previewProfile, onPreviewProfileChange, scenes, onApplyScenes }: StudioLauncherProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const mobileTrigger=useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [kineticOpen, setKineticOpen] = useState(false);
  const [kineticText, setKineticText] = useState('HUNGRY');
  const results = findStudioTools(query);

  const hasSaveError = saveStatus.startsWith('NOT SAVED') || saveStatus.startsWith('Storage unavailable');
  const hasSaveWarning = !hasSaveError && saveStatus.includes('missing media');
  const statusTone = hasSaveError
    ? 'text-[#FCA5A5] bg-[#51212A] border-[#7F1D1D]'
    : hasSaveWarning
      ? 'text-[#FCD34D] bg-[#4A3416] border-[#6B4F1D]'
      : 'text-[#9FE3BE] bg-[#143126] border-[#245440]';
  const statusIcon = hasSaveError || hasSaveWarning ? TriangleAlert : CheckCircle2;
  const StatusIcon = statusIcon;
  const statusTitle = saveStatus==='Saving…'?'Saving…':hasSaveError
    ? 'Save issue'
    : hasSaveWarning
      ? 'Saved with warnings'
      : saveStatus==='Saved locally'?'Saved locally':saveStatus;
  const statusDetail = saveStatus === 'Saved locally'
    ? 'Auto-save is active on this device.'
    : saveStatus;

  function open() {
    setQuery('');
    dialog.current?.showModal();
    search.current?.focus();
  }
  function close() {
    dialog.current?.close();
    (window.matchMedia('(max-width:1023px)').matches?mobileTrigger:trigger).current?.focus();
  }
  function launch(id: StudioToolId) {
    close();
    onLaunch(id);
  }

  return (
    <>
      <header className="lg:hidden shrink-0 flex items-center gap-2 h-16 px-2 bg-[#101216] border-b border-white/10">
        <button type="button" onClick={onBackToProjects} aria-label="Back to projects" className="h-11 w-10 shrink-0 grid place-items-center rounded-lg text-[#E4E7ED] active:bg-white/10"><ChevronLeft className="w-6 h-6"/></button>
        <div className="flex-1 min-w-0">
          <input aria-label="Project name" value={projectName} onChange={e=>onRenameProject?.(e.target.value)} className="block w-full min-w-0 truncate bg-transparent border-0 text-[14px] font-semibold text-white outline-none focus:ring-1 focus:ring-[#FF784B] rounded" />
          <div role="status" className={`truncate text-[10px] mt-0.5 ${hasSaveError?'text-[#FDA4AF]':hasSaveWarning?'text-[#FCD34D]':'text-[#9AA3B2]'}`} title={statusDetail}>{statusTitle}</div>
        </div>
        <button ref={mobileTrigger} type="button" onClick={open} aria-label="Open Studio" className="h-11 w-11 shrink-0 grid place-items-center rounded-xl border border-white/10 text-[#E4E7ED] active:bg-white/10"><Sparkles className="w-5 h-5"/></button>
        {onOpenAgent && <button type="button" aria-haspopup="dialog" onClick={onOpenAgent} className="h-10 shrink-0 px-2 rounded-lg border border-white/10 text-xs font-semibold text-[#E4E7ED]">Agent</button>}
        {onAddKineticText && <button type="button" data-testid="kinetic-text-button" onClick={()=>setKineticOpen(true)} className="h-10 shrink-0 px-2 rounded-lg border border-[#FF784B]/50 text-xs font-bold text-[#FFB59D]">Kinetic Text</button>}
        <button type="button" onClick={onExport} className="h-10 shrink-0 px-3 rounded-lg bg-[#FF5722] text-white text-xs font-bold flex items-center gap-1.5"><Share2 className="w-4 h-4"/>Export</button>
      </header>
      <section className="hidden lg:block border-b border-[#252A36] bg-[#131821] shrink-0">
        <div className="px-2 lg:px-6 py-1 lg:py-1.5 flex items-center justify-between gap-2 lg:flex-wrap xl:flex-nowrap">
          <div className="min-w-0 shrink-0 flex items-center gap-2">
            <div className="hidden lg:flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-[#1E2430] to-[#141922] text-[#FF784B] shadow-[0_10px_30px_rgba(0,0,0,0.18)]">
              <Boxes className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="hidden lg:inline rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#AAB4C4]">
                  Editor workspace
                </span>
                <div className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusTone}`} role="status" aria-live="polite">
                  <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{statusTitle}</span>
                </div>
              </div>
              {(hasSaveError || hasSaveWarning) && <p className="truncate text-xs text-[#FCD34D] max-w-3xl" title={statusDetail}>{statusDetail}</p>}
            </div>
          </div>

          <div className="min-w-0 flex items-center gap-2 overflow-x-auto lg:flex-wrap lg:justify-end xl:shrink-0">
            <label className="inline-flex items-center gap-2 rounded-lg border border-[#303746] bg-[#1A202A] px-2.5 py-1.5 text-xs text-[#AAB4C4]" title="Changes playback sampling only. Editing and export quality are unchanged.">
              <span>Preview</span>
              <select aria-label="Preview performance profile" value={previewProfile} onChange={e=>onPreviewProfileChange(parsePreviewProfile(e.target.value))} className="bg-[#1A202A] text-[#F4F6F8] text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#FF784B] rounded">
                {Object.entries(PREVIEW_PROFILES).map(([id,label])=><option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            {hasSaveError && onRetrySave && (
              <button
                type="button"
                onClick={onRetrySave}
                className="inline-flex items-center gap-2 rounded-xl border border-[#4A2230] bg-[#2A1820] px-3.5 py-2 text-xs font-semibold text-[#FFD5DB] hover:bg-[#321B24] focus-visible:outline-2 focus-visible:outline-[#FF784B]"
              >
                Retry save
              </button>
            )}
            {onEditVector && (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl border border-[#303746] bg-[#1A202A] px-3.5 py-2 text-xs font-semibold text-[#D9DFE8] hover:border-[#485365] hover:bg-[#212834] focus-visible:outline-2 focus-visible:outline-[#FF784B]"
                onClick={onEditVector}
              >
                <PenSquare className="h-4 w-4 text-[#9FB1C8]" aria-hidden="true" />
                <span>Edit vector</span>
              </button>
            )}
            <div className="shrink-0"><ProductionTools scenes={scenes} onApplyScenes={onApplyScenes}/></div>
            {onAddKineticText && (
              <button type="button" data-testid="kinetic-text-button" onClick={()=>setKineticOpen(true)}
                className="shrink-0 min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#FF784B]/60 bg-[#2A1D16] px-4 py-2 text-xs font-bold text-[#FFB59D] hover:bg-[#38241A] focus-visible:outline-2 focus-visible:outline-[#FF784B]">
                <Type className="h-4 w-4" aria-hidden="true" /><span>Kinetic Text</span>
              </button>
            )}
            <button
              ref={trigger}
              type="button"
              aria-haspopup="dialog"
              onClick={open}
              className="order-first lg:order-none shrink-0 min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#FF784B]/35 bg-gradient-to-r from-[#1E2430] to-[#171C25] px-4 py-2 text-xs font-semibold text-[#F4F6F8] shadow-[0_8px_24px_rgba(0,0,0,0.24)] hover:border-[#FF784B]/55 hover:from-[#232A37] hover:to-[#1B212C] focus-visible:outline-2 focus-visible:outline-[#FF784B]"
            >
              <Sparkles className="h-4 w-4 text-[#FF784B]" aria-hidden="true" />
              <span>Open Studio</span>
              <ChevronDown className="h-4 w-4 text-[#AAB4C4]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <dialog ref={dialog} data-studio-launcher aria-labelledby="studio-launcher-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}}} className="m-auto w-[min(720px,calc(100%_-_24px))] max-h-[88dvh] overflow-y-auto rounded-2xl border border-[#3A4352] bg-[#171B23] text-[#F4F6F8] p-0 shadow-2xl backdrop:bg-black/70">
        <div className="sticky top-0 z-10 border-b border-[#303746] bg-[#171B23] p-5 space-y-4">
          <div className="flex justify-between items-start gap-3">
            <div>
              <h2 id="studio-launcher-title" className="text-lg font-semibold">PulseCut tools & independent engines</h2>
              <p className="mt-1 text-xs text-[#9AA3B2]">PulseCut owns the scene and editing tools. VectorForge, VoxScore and KinetiFoley remain independent producers.</p>
            </div>
            <button type="button" aria-label="Close studios" onClick={close} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm hover:bg-white/10">×</button>
          </div>
          <input ref={search} aria-label="Search studios" placeholder="Search tools, features or tasks…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&results.length===1){e.preventDefault();launch(results[0].id);}}} className="w-full rounded-xl border border-[#485365] bg-[#10151D] px-4 py-3 text-sm outline-none focus:border-[#FF784B]" />
          <p role="status" className="text-[11px] text-[#9AA3B2]">{results.length} tools available</p>
        </div>
        <div className="lg:hidden px-4 py-3 border-b border-white/10 flex flex-wrap gap-2 items-center">
          <label className="text-xs flex items-center gap-2 px-3 py-2 rounded-lg bg-[#202631]">Preview <select aria-label="Mobile preview performance profile" value={previewProfile} onChange={e=>onPreviewProfileChange(parsePreviewProfile(e.target.value))} className="bg-[#202631]">{Object.entries(PREVIEW_PROFILES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          {hasSaveError&&onRetrySave&&<button type="button" onClick={onRetrySave} className="text-xs px-3 py-3 rounded-lg bg-[#51212A]">Retry save</button>}
          {onEditVector&&<button type="button" onClick={()=>{close();onEditVector();}} className="text-xs px-3 py-3 rounded-lg bg-[#202631]">Edit vector</button>}
          <ProductionTools scenes={scenes} onApplyScenes={onApplyScenes}/>
          <p className="w-full text-xs text-[#AAB4C4]">{statusDetail}</p>
        </div>
        <div className="p-5 space-y-5">
          {STUDIO_GROUPS.map(group=>{const items=results.filter(t=>t.group===group);return items.length>0&&<section key={group} aria-label={group}><h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#AAB4C4]">{group}</h3><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{items.map(t=><button type="button" key={t.id} onClick={()=>launch(t.id)} className="min-w-0 text-left rounded-xl border border-[#303746] bg-[#202631] hover:border-[#FF784B] focus-visible:outline-2 focus-visible:outline-[#FF784B] p-4"><span className="block text-sm font-semibold">{t.name}</span><span className="block mt-1.5 text-xs leading-relaxed text-[#AAB4C4]">{t.description}</span></button>)}</div></section>;})}
          {!results.length&&<p className="py-8 text-center text-sm text-[#AAB4C4]">No matching studios. Try a different search.</p>}
        </div>
        <div className="border-t border-[#303746] px-5 py-3 text-[11px] text-[#9AA3B2]">Esc to close · Layer-specific engines remain available in the Inspector.</div>
      </dialog>

      {kineticOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-label="Add kinetic text">
          <div className="w-[min(420px,100%)] rounded-2xl border border-[#3A4352] bg-[#171B23] p-5 text-[#F4F6F8]">
            <h2 className="text-base font-semibold">Kinetic Text</h2>
            <p className="mt-1 text-xs text-[#9AA3B2]">Type a word. It becomes a layer in the current scene; drag the red letter dots and edit keyframes in the layer timeline.</p>
            <input autoFocus aria-label="Kinetic text" value={kineticText} maxLength={24}
              onChange={e=>setKineticText(e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter'&&kineticText.trim()){setKineticOpen(false);onAddKineticText?.(kineticText.trim());}}}
              className="mt-4 w-full rounded-xl border border-[#485365] bg-[#10151D] px-4 py-3 text-lg font-bold outline-none focus:border-[#FF784B]" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={()=>setKineticOpen(false)} className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="button" data-testid="kinetic-text-add" disabled={!kineticText.trim()}
                onClick={()=>{setKineticOpen(false);onAddKineticText?.(kineticText.trim());}}
                className="rounded-xl bg-[#FF5722] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">Add to scene</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export const StudioLauncher = memo(StudioLauncherImpl);
