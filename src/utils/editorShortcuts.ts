/** Preserve native controls and IME input before dispatching editor shortcuts. */
export function shouldIgnoreEditorShortcut(event: Pick<KeyboardEvent,'defaultPrevented'|'isComposing'|'keyCode'|'target'|'code'|'key'|'ctrlKey'|'metaKey'|'altKey'|'repeat'>): boolean {
  // Alt alone still belongs to the browser/OS, except Alt+Arrow,
  // which is the fine (0.1%) layer nudge below.
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return true;
  if (event.altKey && !event.key.startsWith('Arrow')) return true;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable || target?.closest?.('input,textarea,select,[role="textbox"],[role="combobox"],[role="slider"],[role="dialog"],[contenteditable="true"]')) return true;
  const modified = event.ctrlKey || event.metaKey;
  if (event.code === 'Space' && (modified || event.repeat || target?.closest?.('button,a[href],summary'))) return true;
  if (event.key.startsWith('Arrow') && (modified || target?.closest?.('button,a[href],summary'))) return true;
  return false;
}

export type LayerShortcutAction =
  | { kind: 'delete' }
  | { kind: 'bring-forward' }
  | { kind: 'send-back' }
  | { kind: 'deselect' }
  | { kind: 'nudge'; dx: number; dy: number };

/**
 * Keyboard layer editing for the selected separate layer. Before
 * this, deleting or restacking a layer meant hunting the panel
 * buttons, and the arrow nudge had only 1%/3% steps — no fine
 * placement. Plain keys only (Ctrl/Cmd combos stay with the
 * browser and the existing undo/duplicate handling): Delete or
 * Backspace removes, ] / [ step one place in paint order,
 * Escape clears the selection, arrows nudge 1%, Shift+arrow 3%,
 * Alt+arrow 0.1%. Locked layers still deselect; the caller
 * guards delete/restack/nudge for locked layers.
 */
export function layerShortcutAction(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
): LayerShortcutAction | null {
  if (event.ctrlKey || event.metaKey) return null;
  if (event.key === 'Delete' || event.key === 'Backspace') return { kind: 'delete' };
  if (event.code === 'BracketRight') return { kind: 'bring-forward' };
  if (event.code === 'BracketLeft') return { kind: 'send-back' };
  if (event.key === 'Escape') return { kind: 'deselect' };
  const step = event.altKey ? 0.1 : event.shiftKey ? 3 : 1;
  switch (event.key) {
    case 'ArrowLeft': return { kind: 'nudge', dx: -step, dy: 0 };
    case 'ArrowRight': return { kind: 'nudge', dx: step, dy: 0 };
    case 'ArrowUp': return { kind: 'nudge', dx: 0, dy: -step };
    case 'ArrowDown': return { kind: 'nudge', dx: 0, dy: step };
    default: return null;
  }
}
