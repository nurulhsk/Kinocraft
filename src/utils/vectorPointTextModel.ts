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

export function createVectorPointText(partial: Partial<VectorPointText> = {}): VectorPointText {
  const text = [...(partial.text ?? 'Text')].slice(0, 500).join('');
  const fontSize = Math.min(400, Math.max(6, partial.fontSize ?? 64));
  return {
    id: partial.id ?? 'text-' + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''),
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid point text.');
  const t = value as VectorPointText;
  const keys = ['id','text','x','y','fontSize','fontWeight','fill','align','letterSpacing','lineHeight'];
  if (Object.keys(t).length !== keys.length || Object.keys(t).some(k => !keys.includes(k))) throw Error('Invalid point text attributes.');
  if(typeof t.id!=='string'||! /^[A-Za-z0-9_-]{1,96}$/.test(t.id))throw Error('Invalid text identity.');
  if(typeof t.text!=='string'||!t.text.trim()||[...t.text].length>500||[...t.text].some(c=>{
    const n=c.codePointAt(0)!;
    return !(n===9||n===10||n===13||(n>=32&&n<=0xd7ff)||(n>=0xe000&&n<=0xfffd)||(n>=0x10000&&n<=0x10ffff));
  }))throw Error('Invalid point text content.');
  const limits=(n:number,min:number,max:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
  if(!limits(t.x,0,1000)||!limits(t.y,0,1000)||!limits(t.fontSize,6,400)||!limits(t.letterSpacing,-10,40)||!limits(t.lineHeight,0.8,2.5))throw Error('Invalid point text dimensions.');
  if (![400,500,600,700,800,900].includes(t.fontWeight)||!['left','center','right'].includes(t.align)||typeof t.fill!=='string'||!hex.test(t.fill))throw Error('Invalid point text style.');
  return {id:t.id,text:t.text,x:t.x,y:t.y,fontSize:t.fontSize,fontWeight:t.fontWeight,fill:t.fill.toLowerCase(),align:t.align,letterSpacing:t.letterSpacing,lineHeight:t.lineHeight};
}

/** Estimated bounds (script-aware average advance; exact metrics depend on
 * the viewer's font). Bengali/Devanagari glyphs run wider than Latin. */
export function vectorPointTextBounds(t: VectorPointText): { x: number; y: number; width: number; height: number } {
  const lines = t.text.split(/\r\n|\r|\n/);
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
export function vectorPointTextSvg(value: VectorPointText): string {
  const t=validateVectorPointText(value);
  const anchor = t.align === 'left' ? 'start' : t.align === 'right' ? 'end' : 'middle';
  const lines = t.text.split(/\r\n|\r|\n/);
  const tspans = lines.map((line, i) =>
    `<tspan x="${t.x}" dy="${i === 0 ? 0 : t.fontSize * t.lineHeight}">${esc(line)}</tspan>`).join('');
  return `<text x="${t.x}" y="${t.y}" font-family="${esc(VECTOR_TEXT_FONT_STACK)}" font-size="${t.fontSize}"`
    + ` font-weight="${t.fontWeight}" fill="${t.fill}" text-anchor="${anchor}"`
    + (t.letterSpacing ? ` letter-spacing="${t.letterSpacing}"` : '')
    + ` xml:space="preserve" data-vector-text="${esc(t.id)}" data-kinocraft-point-text="${encodeURIComponent(JSON.stringify(t))}">${tspans}</text>`;
}

export function validateVectorPointTexts(value:unknown):VectorPointText[]{
  if(!Array.isArray(value)||value.length>64)throw Error('Maximum 64 point text objects.');
  const result=value.map(validateVectorPointText);
  if(new Set(result.map(t=>t.id)).size!==result.length)throw Error('Duplicate point text identity.');
  return result;
}

/** Recover only exact native full-artboard text markup, never arbitrary SVG script or attributes. */
export function extractNativePointText(svg:string):{svg:string;texts:VectorPointText[]}{
  if(!svg.includes('data-kinocraft-point-text'))return {svg,texts:[]};
  const root=/<svg\b([^>]*)>/.exec(svg)?.[1]??'';
  if(!/\bviewBox="0 0 1000 1000"/.test(root))throw Error('Editable point text import requires the full original drawing.');
  const width=/\bwidth="([0-9]+)"/.exec(root)?.[1],height=/\bheight="([0-9]+)"/.exec(root)?.[1];
  if(!width||width!==height||/\s(?:transform|style|opacity|fill|stroke|preserveAspectRatio)=/.test(root))throw Error('Modified point text viewport cannot be represented safely.');
  const end=svg.lastIndexOf('</svg>');
  if(end<0||svg.slice(end+6).trim())throw Error('Invalid native text artwork.');
  let cursor=end;
  const result:VectorPointText[]=[];
  while(result.length<64){
    const start=svg.lastIndexOf('<text ',cursor-1);
    if(start<0)break;
    const piece=svg.slice(start,cursor);
    const descriptor=/^<text [^>]*data-kinocraft-point-text="([^"]+)"/.exec(piece)?.[1];
    if(!descriptor)break;
    const t=validateVectorPointText(JSON.parse(decodeURIComponent(descriptor)));
    if(vectorPointTextSvg(t)!==piece)throw Error('Unsupported modified native text markup.');
    result.unshift(t);cursor=start;
  }
  const stripped=svg.slice(0,cursor)+svg.slice(end);
  if(!result.length||stripped.includes('data-kinocraft-point-text'))throw Error('Unsupported native point text placement.');
  return {svg:stripped,texts:validateVectorPointTexts(result)};
}
