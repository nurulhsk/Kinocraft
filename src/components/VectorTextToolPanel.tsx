import { useMemo, useState } from 'react';
import type { VectorGraphic } from '../utils/vectorForge';
import {
  createVectorPointText, vectorSvgWithText, type VectorPointText, type VectorTextAlign,
} from '../utils/vectorTextTool';

const field = 'rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const button = 'rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';

/** Type tool: point text (Bengali/Hindi/English) composited over the
 * artwork and carried into SVG export as real editable <text>. The path
 * document itself stores paths only, so text lives with this export. */
export function VectorTextToolPanel({ graphic, disabled = false }:
  { graphic?: VectorGraphic; disabled?: boolean }) {
  const [texts, setTexts] = useState<VectorPointText[]>([]);
  const [draft, setDraft] = useState('');
  const [fontSize, setFontSize] = useState('72');
  const [fontWeight, setFontWeight] = useState<VectorPointText['fontWeight']>(800);
  const [align, setAlign] = useState<VectorTextAlign>('center');
  const [fill, setFill] = useState('#1d3557');
  const [letterSpacing, setLetterSpacing] = useState('0');
  const preview = useMemo(
    () => graphic ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(vectorSvgWithText(graphic, texts)) : '',
    [graphic, texts]);
  return <details className="text-sm border border-white/15 rounded-md p-2">
    <summary className="cursor-pointer">Type tool: point text</summary>
    <p className="text-xs text-white/65 mt-2">
      Add point text in Bengali, Hindi or English. It exports as real editable text in SVG;
      the path document itself is unchanged.
    </p>
    <label className="block mt-2 text-xs">Text
      <input className={field + ' w-full'} value={draft} disabled={disabled}
        onChange={e => setDraft(e.target.value)} placeholder="কৃষক / किसान / Farmer" />
    </label>
    <div className="flex flex-wrap items-center gap-2 mt-2">
      <label className="text-xs">Size <input className={field + ' w-16'} type="number" min={6} max={400}
        value={fontSize} onChange={e => setFontSize(e.target.value)} /></label>
      <label className="text-xs">Weight <select className={field} value={fontWeight}
        onChange={e => setFontWeight(Number(e.target.value) as VectorPointText['fontWeight'])}>
        {[400, 500, 600, 700, 800, 900].map(w => <option key={w} value={w}>{w}</option>)}
      </select></label>
      <label className="text-xs">Align <select className={field} value={align}
        onChange={e => setAlign(e.target.value as VectorTextAlign)}>
        <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
      </select></label>
      <label className="text-xs">Tracking <input className={field + ' w-16'} type="number" min={-10} max={40}
        value={letterSpacing} onChange={e => setLetterSpacing(e.target.value)} /></label>
      <label className="text-xs">Colour <input type="color" value={fill}
        onChange={e => setFill(e.target.value)} /></label>
      <button type="button" className={button} disabled={disabled || !draft.trim()} onClick={() => {
        setTexts([...texts, createVectorPointText({
          text: draft, fontSize: Number(fontSize) || 72, fontWeight, align, fill,
          letterSpacing: Number(letterSpacing) || 0,
          x: align === 'left' ? 80 : align === 'right' ? 920 : 500,
          y: 160 + texts.length * 110,
        })]);
        setDraft('');
      }}>Add text</button>
    </div>
    {texts.length > 0 && <>
      <ul className="mt-2 space-y-1">
        {texts.map(t => <li key={t.id} className="flex items-center gap-2 text-xs">
          <span className="flex-1 truncate">{t.text} · {t.fontSize}px · {t.fontWeight}</span>
          <button type="button" className={button}
            onClick={() => setTexts(texts.filter(other => other.id !== t.id))}>Remove</button>
        </li>)}
      </ul>
      <img src={preview} alt="Artwork with point text preview"
        className="mt-2 max-h-48 w-full rounded border border-white/10 object-contain bg-white" />
      <a className={button + ' inline-block mt-2'} href={preview} download="vector-forge-text.svg">
        Download SVG with text
      </a>
    </>}
  </details>;
}
