import { useEffect, useState } from 'react';
import type { CanvasElement, CaptionFontFamily } from '../types/studio';
import { isCustomCaptionFont, listCaptionFonts, requireCaptionFont, type CustomCaptionFont } from '../utils/captionFonts';

const options = [
  ['display', 'Plus Jakarta Sans — Display'], ['sans', 'DM Sans — Sans'],
  ['mono', 'JetBrains Mono — Monospace'], ['serif', 'Georgia — Serif'],
] as const;
const weights = [[300,'Light 300'],[400,'Normal 400'],[500,'Medium 500'],[600,'Semibold 600'],[700,'Bold 700'],[800,'Extra bold 800'],[900,'Black 900']] as const;
const letterSpacings = [[-0.025,'Tight −0.025em'],[0,'Normal 0em'],[0.02,'Slight 0.02em'],[0.05,'Wide 0.05em'],[0.1,'Wider 0.10em'],[0.15,'Extra wide 0.15em'],[0.2,'Display 0.20em']] as const;
const lineHeights = [[1,'Tight 1.0'],[1.15,'Compact 1.15'],[1.3,'Normal 1.3'],[1.5,'Relaxed 1.5'],[1.75,'Loose 1.75'],[2,'Extra loose 2.0']] as const;
export function LayerFontControls({ element, onChange, onWeightChange, onCaseChange, onLetterSpacingChange, onLineHeightChange, onAlignChange }: { element: CanvasElement; onChange: (font?: CaptionFontFamily) => void; onWeightChange: (weight?: number) => void; onCaseChange: (textCase?: CanvasElement['textCase']) => void; onLetterSpacingChange: (letterSpacing?: number) => void; onLineHeightChange: (lineHeight?: number) => void; onAlignChange?: (value?: CanvasElement['textAlign'])=>void }) {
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
    <label className="block text-xs text-[#9AA3B2]" htmlFor="layer-font-weight">Font Weight</label>
    <select id="layer-font-weight" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={element.fontWeight ?? ''} onChange={e => onWeightChange(e.target.value ? Number(e.target.value) : undefined)}>
      <option value="">Original weight</option>
      {weights.map(([w, label]) => <option key={w} value={w}>{label}</option>)}
    </select>
    <label className="block text-xs text-[#9AA3B2]" htmlFor="layer-text-case">Text Case</label>
    <select id="layer-text-case" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={element.textCase ?? ''} onChange={e => onCaseChange((e.target.value || undefined) as CanvasElement['textCase'])}>
      <option value="">Original case</option>
      <option value="uppercase">UPPERCASE</option>
      <option value="lowercase">lowercase</option>
      <option value="title">Title Case</option>
    </select>
    {onAlignChange&&<><label className="block text-xs text-[#9AA3B2]" htmlFor="layer-text-align">Alignment</label>
    <select id="layer-text-align" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={element.textAlign??'left'} onChange={e=>onAlignChange(e.target.value as CanvasElement['textAlign'])}>
      <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
    </select></>}
    <label className="block text-xs text-[#9AA3B2]" htmlFor="layer-letter-spacing">Letter Spacing</label>
    <select id="layer-letter-spacing" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={element.letterSpacing ?? ''} onChange={e => onLetterSpacingChange(e.target.value ? Number(e.target.value) : undefined)}>
      <option value="">Original spacing</option>
      {letterSpacings.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      {element.letterSpacing !== undefined && !letterSpacings.some(([value]) => value === element.letterSpacing) && <option value={element.letterSpacing}>{element.letterSpacing}em</option>}
    </select>
    <label className="block text-xs text-[#9AA3B2]" htmlFor="layer-line-height">Line Height</label>
    <select id="layer-line-height" className="w-full rounded-md bg-[#0F1115] border border-[#303746] p-2 text-xs text-white" value={element.lineHeight ?? ''} onChange={e => onLineHeightChange(e.target.value ? Number(e.target.value) : undefined)}>
      <option value="">Original line height</option>
      {lineHeights.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      {element.lineHeight !== undefined && !lineHeights.some(([value]) => value === element.lineHeight) && <option value={element.lineHeight}>{element.lineHeight}</option>}
    </select>
    {error && <p role="alert" className="text-xs text-[#FF987D]">{error}</p>}
  </fieldset>;
}
