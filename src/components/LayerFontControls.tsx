import { useEffect, useState } from 'react';
import type { CanvasElement, CaptionFontFamily } from '../types/studio';
import { isCustomCaptionFont, listCaptionFonts, requireCaptionFont, type CustomCaptionFont } from '../utils/captionFonts';

const options = [
  ['display', 'Plus Jakarta Sans — Display'], ['sans', 'DM Sans — Sans'],
  ['mono', 'JetBrains Mono — Monospace'], ['serif', 'Georgia — Serif'],
] as const;
export function LayerFontControls({ element, onChange }: { element: CanvasElement; onChange: (font?: CaptionFontFamily) => void }) {
  const [fonts, setFonts] = useState<CustomCaptionFont[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    try { setFonts(await listCaptionFonts()); }
    catch { setError('Custom font storage is unavailable.'); }
  };
  useEffect(() => { void refresh(); }, []);
  const current = element.fontFamily;
  const available = fonts.filter(f => !f.archived || f.id === current);
  return <fieldset disabled={element.locked || busy} className="space-y-2 min-w-0 pt-2 border-t border-[#232834]">
    <label className="block text-xs text-[#9AA3B2]" htmlFor="layer-font-family">Font Family</label>
    <select id="layer-font-family" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={current ?? ''} onFocus={() => void refresh()} onChange={async e => {
      const value = e.target.value as CaptionFontFamily | '';
      setError(''); setBusy(true);
      try { if (isCustomCaptionFont(value)) await requireCaptionFont(value); onChange(value || undefined); }
      catch (err) { setError(String(err)); }
      finally { setBusy(false); }
    }}>
      <option value="">Original layer font</option>
      {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      {available.map(f => <option key={f.id} value={f.id}>{f.name}{f.archived ? ' (removed)' : ''}</option>)}
      {isCustomCaptionFont(current) && !available.some(f => f.id === current) && <option value={current}>Saved custom font</option>}
    </select>
    {error && <p role="alert" className="text-xs text-[#FF987D]">{error}</p>}
  </fieldset>;
}
