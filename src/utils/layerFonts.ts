import type { CanvasElement, CaptionFontFamily, VideoProject } from '../types/studio';
import { getCaptionFontCss } from './captionEngine';
import { requireCaptionFont, isCustomCaptionFont } from './captionFonts';

// The Inspector exposes font selection only for dedicated text layers.
export function showsLayerFontControl(type: CanvasElement['type']): boolean {
  return type === 'heading' || type === 'body';
}

// Retain existing rendering support for saved font overrides on older projects.
export function supportsLayerFont(type: CanvasElement['type']): boolean {
  return !['image', 'shape', 'graphic-shape', 'pattern-visual', 'animated-graphic'].includes(type);
}
export function layerFontCss(el: Pick<CanvasElement, 'type' | 'fontFamily'>): string | undefined {
  return supportsLayerFont(el.type) && el.fontFamily ? getCaptionFontCss(el.fontFamily) : undefined;
}
export const FONT_WEIGHTS = [300, 400, 500, 600, 700, 800, 900] as const;
export function layerFontWeight(el: Pick<CanvasElement, 'type' | 'fontWeight'>): number | undefined {
  return supportsLayerFont(el.type) && el.fontWeight !== undefined &&
    (FONT_WEIGHTS as readonly number[]).includes(el.fontWeight)
    ? el.fontWeight : undefined;
}
export const TEXT_CASES = ['uppercase', 'lowercase', 'title'] as const;
export type LayerTextCase = typeof TEXT_CASES[number];
export function layerTextCase(el: Pick<CanvasElement, 'type' | 'textCase'>): LayerTextCase | undefined {
  return supportsLayerFont(el.type) && el.textCase !== undefined &&
    (TEXT_CASES as readonly string[]).includes(el.textCase)
    ? el.textCase : undefined;
}
/** Case is dress, not content: the stored words never change,
 * only how they paint (preview, type-motion and export alike).
 * Title capitalises each word's first letter and lowers the
 * rest; scripts without case (Bengali/Hindi) pass through. */
export function applyLayerTextCase(el: Pick<CanvasElement, 'type' | 'textCase'>, text: string): string {
  const c = layerTextCase(el);
  if (c === 'uppercase') return text.toUpperCase();
  if (c === 'lowercase') return text.toLowerCase();
  if (c === 'title')
    return text.toLowerCase().replace(/(^|[^\p{L}\p{M}])(\p{L})/gu,
      (_m, pre: string, ch: string) => pre + ch.toUpperCase());
  return text;
}
export const LETTER_SPACING_MIN = -0.05;
export const LETTER_SPACING_MAX = 0.30;
export function layerLetterSpacing(el: Pick<CanvasElement, 'type' | 'letterSpacing'>): number | undefined {
  return supportsLayerFont(el.type) && el.letterSpacing !== undefined &&
    Number.isFinite(el.letterSpacing) &&
    el.letterSpacing >= LETTER_SPACING_MIN &&
    el.letterSpacing <= LETTER_SPACING_MAX
    ? el.letterSpacing : undefined;
}
/** Tracking actually painted: an override wins; absent keeps
 * the design judgement (headings tight, body normal), the
 * same in preview, type-motion and export. */
export function resolvedLayerLetterSpacing(el: Pick<CanvasElement, 'type' | 'letterSpacing'>): number {
  return layerLetterSpacing(el) ?? (el.type === 'heading' ? -0.025 : 0);
}
export function setCanvasLetterSpacing(
  ctx: CanvasRenderingContext2D,
  el: Pick<CanvasElement, 'type' | 'letterSpacing'>,
  fontSizePx: number,
): void {
  ctx.letterSpacing = `${resolvedLayerLetterSpacing(el) * fontSizePx}px`;
}
export const LINE_HEIGHT_MIN = 0.9;
export const LINE_HEIGHT_MAX = 2.0;
export function layerLineHeight(el: Pick<CanvasElement, 'type' | 'lineHeight'>): number | undefined {
  return supportsLayerFont(el.type) && el.lineHeight !== undefined &&
    Number.isFinite(el.lineHeight) &&
    el.lineHeight >= LINE_HEIGHT_MIN &&
    el.lineHeight <= LINE_HEIGHT_MAX
    ? el.lineHeight : undefined;
}
/** Line height actually painted: an override wins; absent
 * keeps the design judgement (heading 1.15, body 1.4), the
 * same in preview, type-motion and export — export used to
 * paint 1.18/1.38, so multi-line type reflowed on export. */
export function resolvedLayerLineHeight(el: Pick<CanvasElement, 'type' | 'lineHeight'>): number {
  return layerLineHeight(el) ?? (el.type === 'heading' ? 1.15 : 1.4);
}
export function layerCanvasFont(el: Pick<CanvasElement, 'type' | 'fontFamily' | 'fontWeight'>, original: string): string {
  const family = layerFontCss(el);
  const weight = layerFontWeight(el);
  let out = family ? original.replace(/^(.*?\b\d+(?:\.\d+)?px)\s+.*$/, `$1 ${family}`) : original;
  if (weight !== undefined)
    out = out.replace(/^(?:\d{3}\s+)?(\d+(?:\.\d+)?px\s+.*)$/, `${weight} $1`);
  return out;
}
export async function requireLayerFonts(project: Pick<VideoProject, 'scenes'>): Promise<void> {
  const ids = new Set<CaptionFontFamily>();
  for (const scene of project.scenes) for (const el of scene.elements) {
    if (!el.hidden && supportsLayerFont(el.type) && isCustomCaptionFont(el.fontFamily)) ids.add(el.fontFamily);
  }
  await Promise.all([...ids].map(requireCaptionFont));
}

/** Python's value/unit pair uses a measured, single-line box. In each
 * renderer respect the same design scale and the actual loaded font.
 * Never clip a glyph or enlarge a font just to fill its layer. */
export function isNarratedMetricText(el: Pick<CanvasElement,'type'|'label'>): boolean {
  return el.type === 'heading' && (el.label === 'Narrated numeral' || el.label === 'Narrated unit' || el.label === 'Literal narrated figure');
}
export function nativeLayerFontPx(fontSize: number, stageWidth: number, stageHeight: number): number {
  return Math.max(0.1, fontSize * 1.15 * Math.min(stageWidth,stageHeight) / 1080);
}
export function fitNarratedMetricFontPx(ctx: CanvasRenderingContext2D, el: Pick<CanvasElement,'type'|'label'|'textCase'|'fontFamily'|'fontWeight'|'letterSpacing'>, text:string, nominal:number, boxWidth:number): number {
  if (!isNarratedMetricText(el) || !text || !Number.isFinite(boxWidth) || boxWidth <= 0) return nominal;
  const cased=applyLayerTextCase(el,text), max=Math.max(1,Math.round(nominal));
  const usable=Math.max(1,boxWidth-Math.min(1,boxWidth*.025));
  ctx.save();
  try {
    const fits=(size:number)=>{
      ctx.font=layerCanvasFont(el,`700 ${size}px "Plus Jakarta Sans", sans-serif`);
      setCanvasLetterSpacing(ctx,el,size);
      const m=ctx.measureText(cased);
      const ink=(m.actualBoundingBoxLeft||0)+(m.actualBoundingBoxRight||0);
      return Math.max(ink,m.width)<=usable;
    };
    if(fits(max))return max;
    let low=1,high=max;
    while(low<high){
      const mid=Math.ceil((low+high)/2);
      if(fits(mid))low=mid;else high=mid-1;
    }
    return low;
  } finally {ctx.restore();}
}

/** Fit in the stable 1080-reference design space, then apply the preview
 * or export zoom. Integer font fitting must never depend on panel size. */
export function metricFontAtScale(ctx: CanvasRenderingContext2D, el: Pick<CanvasElement,'type'|'label'|'textCase'|'fontFamily'|'fontWeight'|'letterSpacing'|'fontSize'>, text:string, unit:number, boxWidth:number): number {
  const nominal=el.fontSize*1.15;
  if(!isNarratedMetricText(el)||!Number.isFinite(unit)||unit<=0)return Math.round(nominal*unit);
  const reference=fitNarratedMetricFontPx(ctx,el,text,Math.round(nominal),boxWidth/unit);
  return reference*unit;
}
