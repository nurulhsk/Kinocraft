import { useEffect, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { Undo2, X } from 'lucide-react';

// Local editing agent command bar (owner 2026-12-24: build the
// local agent, intelligent local model, result first). Directly
// usable — no ON/OFF toggle (owner rule for tools). Type a
// command, the agent edits the timeline through Kinocraft's own
// engines; deterministic commands run instantly with no model,
// open-ended ones ask the local model and unload it after. Undo is
// always visible beside the input; every agent edit is one
// undoable history step and manual layers are never touched.
export function KinoAgentBar({
  onCommand,
  canUndo,
  onUndo,
  directionMode = 'offline',
  onOpenDirectionSettings,
}: {
  onCommand: (command: string, onProgress: (msg: string) => void) => Promise<string>;
  canUndo: boolean;
  onUndo: () => void;
  directionMode?: 'offline' | 'legacy-qwen';
  onOpenDirectionSettings?: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const run = async () => {
    const command = text.trim();
    if (!command || busy) return;
    setBusy(true);
    setStatus('Working…');
    try {
      const summary = await onCommand(command, msg => setStatus(msg));
      setStatus(summary);
      setText('');
    } catch (error) {
      setStatus(`Agent could not run: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
      const input=inputRef.current;
      if(input?.closest('dialog')?.open) input.focus();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2 text-xs">
          <span role="status" className={directionMode==='offline'?'text-emerald-300':'text-amber-300'}>{directionMode==='offline'?'Own offline mode':'Optional local Qwen selected'}</span>
          {onOpenDirectionSettings&&<button type="button" onClick={onOpenDirectionSettings} disabled={busy} className="rounded-md border border-[#303746] px-2 py-1 text-[#CBD5E1] disabled:opacity-40" title="Open the shared editorial direction setting in PulseCut">Direction settings</button>}
        </div>
      </div>
      <div className="min-h-[64px] flex-1">
        <textarea
          ref={inputRef}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void run(); } }}
          disabled={busy}
          aria-label="Tell the local agent what to edit"
          placeholder='Tell it what to edit — e.g. "scene 2: move the boat left", "add a lighthouse"'
          className="h-full min-h-[64px] w-full min-w-0 resize-none rounded-lg bg-[#0F1219] border border-[#303746] px-3 py-1.5 text-sm text-white placeholder:text-[#8A93A6] focus:outline-none focus:border-[#FF5722] disabled:opacity-60"
        />
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !text.trim()}
          className="shrink-0 rounded-lg bg-[#FF5722] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? 'Working…' : 'Do it'}
        </button>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || busy}
          title="Undo the last edit (agent edits are one step)"
          className="shrink-0 flex items-center gap-1 rounded-lg border border-[#303746] px-2.5 py-1.5 text-sm font-semibold text-[#CBD5E1] disabled:opacity-40 hover:border-[#FF946E]"
        >
          <Undo2 className="w-4 h-4" aria-hidden="true" />
          Undo
        </button>
      </div>
      {status && (
        <p role="status" aria-live="polite" className="max-h-20 shrink-0 overflow-auto text-xs leading-snug text-[#CBD5E1]">
          {status}
        </p>
      )}
    </div>
  );
}

/** Keep the complete floating window inside the visible workspace. */
export function clampAgentWindow(left:number,top:number,width:number,height:number,viewportWidth:number,viewportHeight:number) {
  return {left:Math.max(0,Math.min(left,Math.max(0,viewportWidth-width))),top:Math.max(0,Math.min(top,Math.max(0,viewportHeight-height)))};
}

/** Size is constrained by the viewport area remaining to the bottom-right. */
export function clampAgentSize(width:number,height:number,left:number,top:number,viewportWidth:number,viewportHeight:number) {
  const maxWidth=Math.max(1,viewportWidth-Math.max(0,left)),maxHeight=Math.max(1,viewportHeight-Math.max(0,top));
  return {width:Math.max(Math.min(280,maxWidth),Math.min(width,maxWidth)),height:Math.max(Math.min(260,maxHeight),Math.min(height,maxHeight))};
}

export function KinoAgentWindow({dialogRef,onClose,...props}:ComponentProps<typeof KinoAgentBar>&{
  dialogRef:RefObject<HTMLDialogElement|null>; onClose:()=>void;
}) {
  const resize=useRef<{id:number;x:number;y:number;width:number;height:number;left:number;top:number}|null>(null);
  const drag=useRef<{id:number; x:number;y:number;left:number;top:number}|null>(null);
  const place=(left:number,top:number)=>{
    const dialog=dialogRef.current;
    if(!dialog?.open)return;
    const rect=dialog.getBoundingClientRect();
    const next=clampAgentWindow(left,top,rect.width,rect.height,window.innerWidth,window.innerHeight);
    dialog.style.left=next.left+'px';dialog.style.top=next.top+'px';dialog.style.right='auto';
  };
  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    const clamp=()=>{
      if(!dialog.open)return;
      const rect=dialog.getBoundingClientRect();
      const size=clampAgentSize(rect.width,rect.height,0,0,window.innerWidth,window.innerHeight);
      if(size.width<rect.width)dialog.style.width=size.width+'px';
      if(size.height<rect.height)dialog.style.height=size.height+'px';
      const next=clampAgentWindow(rect.left,rect.top,size.width,size.height,window.innerWidth,window.innerHeight);
      if(next.left!==rect.left||next.top!==rect.top){dialog.style.left=next.left+'px';dialog.style.top=next.top+'px';dialog.style.right='auto';}
    };
    window.addEventListener('resize',clamp);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(clamp);
    observer?.observe(dialog);
    return()=>{window.removeEventListener('resize',clamp);observer?.disconnect();};
  },[dialogRef]);
  return <dialog ref={dialogRef} aria-labelledby="kino-agent-title" aria-modal="false"
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();onClose();}}}
    className="fixed z-[95] top-16 right-4 left-auto bottom-auto m-0 w-[min(440px,calc(100%_-_32px))] h-[280px] max-h-[calc(100dvh_-_16px)] max-w-full overflow-auto open:flex open:flex-col rounded-xl border border-[#303746] bg-[#141822] p-4 text-[#F4F6F8] shadow-xl">
    <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
      <h2 id="kino-agent-title" className="flex-1 select-none touch-none cursor-move text-sm font-semibold"
        onPointerDown={e=>{if(e.button!==0)return;const rect=dialogRef.current?.getBoundingClientRect();if(!rect)return;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();}}
        onPointerMove={e=>{const start=drag.current;if(start?.id===e.pointerId)place(start.left+e.clientX-start.x,start.top+e.clientY-start.y);}}
        onPointerUp={e=>{if(drag.current?.id===e.pointerId)drag.current=null;}}
        onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>Agent</h2>
      <button type="button" aria-label="Close Agent" onClick={onClose} className="rounded-md p-1.5 text-[#CBD5E1] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#FF784B]"><X className="h-4 w-4" aria-hidden="true"/></button>
    </div>
    <KinoAgentBar {...props}/>
    <div aria-hidden="true" title="Resize Agent" className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize touch-none rounded-br-xl border-b-2 border-r-2 border-[#667184]"
      onPointerDown={e=>{if(e.button!==0)return;const rect=dialogRef.current?.getBoundingClientRect();if(!rect)return;resize.current={id:e.pointerId,x:e.clientX,y:e.clientY,width:rect.width,height:rect.height,left:rect.left,top:rect.top};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();}}
      onPointerMove={e=>{const start=resize.current,dialog=dialogRef.current;if(!dialog||start?.id!==e.pointerId)return;
        const size=clampAgentSize(start.width+e.clientX-start.x,start.height+e.clientY-start.y,start.left,start.top,window.innerWidth,window.innerHeight);
        dialog.style.left=start.left+'px';dialog.style.top=start.top+'px';dialog.style.right='auto';dialog.style.width=size.width+'px';dialog.style.height=size.height+'px';}}
      onPointerUp={e=>{if(resize.current?.id===e.pointerId)resize.current=null;}}
      onPointerCancel={()=>{resize.current=null;}} onLostPointerCapture={()=>{resize.current=null;}}/>
  </dialog>;
}
