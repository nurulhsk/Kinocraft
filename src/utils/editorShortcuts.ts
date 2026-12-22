/** Preserve native controls and IME input before dispatching editor shortcuts. */
export function shouldIgnoreEditorShortcut(event: Pick<KeyboardEvent,'defaultPrevented'|'isComposing'|'keyCode'|'target'|'code'|'key'|'ctrlKey'|'metaKey'|'altKey'|'repeat'>): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return true;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable || target?.closest?.('input,textarea,select,[role="textbox"],[role="combobox"],[role="slider"],[role="dialog"],[contenteditable="true"]')) return true;
  const modified = event.ctrlKey || event.metaKey;
  if (event.code === 'Space' && (modified || event.repeat || target?.closest?.('button,a[href],summary'))) return true;
  if (event.key.startsWith('Arrow') && (modified || target?.closest?.('button,a[href],summary'))) return true;
  return false;
}
