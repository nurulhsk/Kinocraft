import { vectorSvg, type VectorGraphic } from './vectorForge';

/**
 * Phase 9 Illustrator-class type tool basics: point text objects with
 * font size/weight, alignment, letter spacing and line height, for
 * Bengali / Hindi / English. Text is its own editable object (not paths);
 * it renders into SVG export as real <text>. Honest limits: no area-type
 * text box flow, no text-on-path, no outline conversion yet, and the
 * VectorGraphic document model stores paths only — point text travels
 * with export/scene typography, not inside the path document.
 */
export type VectorTextAlign = 'left' | 'center' | 'right';
export interface VectorPointText {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontWeight: 400 | 500 | 600 | 700 | 800 | 900;
  fill: string;
  align: VectorTextAlign;
  letterSpacing: number;
  lineHeight: number;
}

export const VECTOR_TEXT_FONT_STACK =
  'Arial, "Noto Sans Bengali", "Noto Sans Devanagari", sans-serif';

export type VectorTextScript = 'latin' | 'devanagari' | 'bengali' | 'mixed';
export function vectorTextScript(text: string): VectorTextScript {
  const devanagari = /[\u0900-\u097f]/.test(text);
  const bengali = /[\u0980-\u09ff]/.test(text);
  const latin = /[A-Za-z]/.test(text);
  const count = Number(devanagari) + Number(bengali) + Number(latin);
  if (count > 1) return 'mixed';
  return devanagari ? 'devanagari' : bengali ? 'bengali' : 'latin';
}

const hex = /^#[\da-f]{6}$/i;
let textCounter = 0;
export function createVectorPointText(partial: Partial<VectorPointText> = {}): VectorPointText {
  const text = (partial.text ?? 'Text').slice(0, 500);
  const fontSize = Math.min(400, Math.max(6, partial.fontSize ?? 64));
  return {
    id: partial.id ?? 'text-' + (++textCounter),
    text,
    x: Math.min(1000, Math.max(0, partial.x ?? 500)),
    y: Math.min(1000, Math.max(0, partial.y ?? 500)),
    fontSize,
    fontWeight: partial.fontWeight ?? 700,
    fill: partial.fill && hex.test(partial.fill) ? partial.fill.toLowerCase() : '#1d3557',
    align: partial.align ?? 'center',
    letterSpacing: Math.min(40, Math.max(-10, partial.letterSpacing ?? 0)),
    lineHeight: Math.min(2.5, Math.max(0.8, partial.lineHeight ?? 1.25)),
  };
}

export function validateVectorPointText(value: unknown): VectorPointText {
  if (!value || typeof value !== 'object') throw new Error('Invalid point text.');
  const t = value as Partial<VectorPointText>;
  if (typeof t.text !== 'string' || !t.text.trim()) throw new Error('Point text needs words.');
  if (![400, 500, 600, 700, 800, 900].includes(t.fontWeight ?? 700)) throw new Error('Invalid font weight.');
  if (!['left', 'center', 'right'].includes(t.align ?? 'center')) throw new Error('Invalid text alignment.');
  return createVectorPointText(t);
}

/** Estimated bounds (script-aware average advance; exact metrics depend on
 * the viewer's font). Bengali/Devanagari glyphs run wider than Latin. */
export function vectorPointTextBounds(t: VectorPointText): { x: number; y: number; width: number; height: number } {
  const lines = t.text.split('\n');
  const advance = vectorTextScript(t.text) === 'latin' ? 0.56 : 0.66;
  const width = Math.max(...lines.map(line =>
    [...line].length * (t.fontSize * advance + t.letterSpacing)));
  const height = lines.length * t.fontSize * t.lineHeight;
  const x = t.align === 'left' ? t.x : t.align === 'right' ? t.x - width : t.x - width / 2;
  return { x, y: t.y - t.fontSize, width, height };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** One point-text object as SVG <text> with tspans per line. */
export function vectorPointTextSvg(t: VectorPointText): string {
  const anchor = t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle';
  const lines = t.text.split('\n');
  const tspans = lines.map((line, i) =>
    `<tspan x="${t.x}" dy="${i === 0 ? 0 : t.fontSize * t.lineHeight}">${esc(line)}</tspan>`).join('');
  return `<text x="${t.x}" y="${t.y}" font-family="${esc(VECTOR_TEXT_FONT_STACK)}" font-size="${t.fontSize}"`
    + ` font-weight="${t.fontWeight}" fill="${t.fill}" text-anchor="${anchor}"`
    + (t.letterSpacing ? ` letter-spacing="${t.letterSpacing}"` : '')
    + ` data-vector-text="${esc(t.id)}">${tspans}</text>`;
}

/** Artwork SVG with point text composited over the vector paths. */
export function vectorSvgWithText(graphic: VectorGraphic, texts: readonly VectorPointText[]): string {
  const svg = vectorSvg(graphic);
  if (!texts.length) return svg;
  return svg.replace(/<\/svg>\s*$/, texts.map(vectorPointTextSvg).join('') + '</svg>');
}
