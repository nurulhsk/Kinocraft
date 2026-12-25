import { useRef, useState } from 'react';
import { Bot, Undo2 } from 'lucide-react';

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
  const inputRef = useRef<HTMLInputElement>(null);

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
      inputRef.current?.focus();
    }
  };

  return (
    <div className="shrink-0 border-b border-[#252A36] bg-[#141822] px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-1.5">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#FF946E] shrink-0"><Bot className="w-4 h-4" aria-hidden="true" />Local editing agent</span>
        <div className="flex items-center gap-2 text-xs">
          <span role="status" className={directionMode==='offline'?'text-emerald-300':'text-amber-300'}>{directionMode==='offline'?'Own offline mode':'Optional local Qwen selected'}</span>
          {onOpenDirectionSettings&&<button type="button" onClick={onOpenDirectionSettings} disabled={busy} className="rounded-md border border-[#303746] px-2 py-1 text-[#CBD5E1] disabled:opacity-40" title="Open the shared editorial direction setting in PulseCut">Direction settings</button>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void run(); }}
          disabled={busy}
          aria-label="Tell the local agent what to edit"
          placeholder='Tell it what to edit — e.g. "scene 2: move the boat left", "add a lighthouse"'
          className="flex-1 min-w-0 rounded-lg bg-[#0F1219] border border-[#303746] px-3 py-1.5 text-sm text-white placeholder:text-[#8A93A6] focus:outline-none focus:border-[#FF5722] disabled:opacity-60"
        />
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
        <p role="status" aria-live="polite" className="mt-1.5 text-xs leading-snug text-[#CBD5E1]">
          {status}
        </p>
      )}
    </div>
  );
}
