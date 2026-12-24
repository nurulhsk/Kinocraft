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
}: {
  onCommand: (command: string, onProgress: (msg: string) => void) => Promise<string>;
  canUndo: boolean;
  onUndo: () => void;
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
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#FF946E] shrink-0">
          <Bot className="w-4 h-4" aria-hidden="true" />
          Agent
        </span>
        <input
          ref={inputRef}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') void run(); }}
          disabled={busy}
          aria-label="Tell the local agent what to edit"
          placeholder='Tell it what to edit — e.g. "scene 2: move the boat left", "add a lighthouse", "calm music"'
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
