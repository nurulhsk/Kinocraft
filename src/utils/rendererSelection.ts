import type { LocalSceneDirection } from './localDirector';
import { selectDiagram, type DiagramKind } from './diagramComponents';

/**
 * Renderer selection (owner 2026-12-23): not everything needs
 * VectorForge vector graphics. PulseCut, helped by the fine-tuned
 * per-engine Qwen decision, selects the renderer this scene needs:
 *   - vector      flat illustration (VectorForge, clean composition)
 *   - three3d     Three.js perspective/depth scene (MIT)
 *   - d3-data     D3 data visualisation (ISC-style licence)
 *   - typographic Type Motion / Scene Template layout
 * GSAP easing (motionComposer) and Remotion-style programmatic
 * interpolation already drive motion; HyperFrames export exists in
 * engines/hyperframesExport.mjs. Remotion itself is NOT free for
 * larger for-profit orgs (free for individuals / <=3 employees), so
 * the programmatic-video core stays in-house; see THIRD-PARTY-NOTICES.
 * Model choice wins when valid; rule fallback is strict so ordinary
 * illustration scripts are never hijacked into 3D/data.
 */
export type RendererKind = 'vector' | 'three3d' | 'd3-data' | 'typographic';

export interface RendererChoice {
  kind: RendererKind; reason: string; source: 'qwen' | 'rules';
  /** Explainer diagram this sentence needs, when one carries it. */
  diagram?: DiagramKind;
  /** Three.js/D3 are full-frame or not used at all — never an inset
   * box overlapping the scene (owner verdict 2026-12-23). Consumers
   * must honour this instead of shrinking the renderer into a panel. */
  placement: 'full-frame' | 'none';
}

/** Placement contract: a chosen Three.js/D3 renderer takes the whole
 * frame (replacing the generated illustration); if it cannot, it is
 * not used. There is no inset-panel placement. */
export function rendererPlacement(kind: RendererKind): 'full-frame' | 'none' {
  return kind === 'three3d' || kind === 'd3-data' ? 'full-frame' : 'none';
}

const DATA_STRONG = /\b(chart|graph|benchmark|percent|percentage|statistics|data|growth|grew|rose|fell|increased|decreased|compared|comparison|versus|vs\.?|revenue|sales|profit|market share|price|prices|costs?|taka|dollars?|rupees?)\b|বিক্রি|বেড়েছে|কমেছে|বৃদ্ধি|बिक्री|बढ़ा|बढ़ी|घटा|वृद्धि/iu;
// Geometric/planetary subjects a real 3D object states better than a
// flat drawing (owner 2026-12-23: Three.js/D3 assets must actually
// be used visibly, not only exist in code). Ordinary story subjects
// (rocket launch, village, fish) stay illustration.
// A space noun alone (satellite passes the moon, spacecraft toward
// Mars) is a concrete illustration subject — the drawing already
// shows it, and a 3D inset box over it was rejected. Three.js wins
// only when rotation/orbit/depth itself is the meaning.
const THREE_STRONG = /\b(3d|three-dimensional|spins|spinning|orbit\w*|fly ?through|inside the (cave|tunnel|machine|engine))\b|\b(rotate|rotates|rotating|rotation)\b[^.]*\b(planet|moon|earth|globe|atom|molecule)\b|\b(planet|moon|earth|globe)\b[^.]*\b(rotate|rotates|rotating|rotation|orbit\w*)\b/i;
// Depth is the meaning (descent, perspective, stacked layers), not a
// passing preposition: "beneath a tree" stays illustration, "sank
// deeper beneath the surface toward the trench" needs real depth.
const THREE_DEPTH: [RegExp, number][] = [
  [/\b(sank|sinking|descend\w*|dive[sd]?|diving|plung\w*)\b[^.]*\b(deeper|deep|beneath|below|trench|abyss|surface|ocean floor|sea floor)\b/i, 5],
  [/\b(depth|deeper|deepest|trench|abyss|underwater|ocean floor|sea floor|beneath the surface|below the surface)\b/i, 4],
  [/\b(inside|through|into) the (cave|tunnel|corridor|machine|engine|volcano|crater)\b/i, 4],
  [/\b(perspective|vanishing point|layers? of (rock|earth|ice|cloud)|stacked layers?|cross[- ]section)\b/i, 4],
  [/\b(above|below) the (clouds|surface|waterline)\b[^.]*\b(below|above|beneath|deeper)\b/i, 3],
];

export function chooseRenderer(
  caption: string,
  direction?: LocalSceneDirection,
): RendererChoice {
  const model = direction?.engines?.renderer;
  const rows = literalDataRows(caption);
  if (model && (model.kind !== 'd3-data' || rows.length > 0)) return { kind: model.kind, reason: model.reason || 'Qwen renderer decision', source: 'qwen', diagram: selectDiagram(caption)?.kind, placement: rendererPlacement(model.kind) };
  // Equal engines, nothing default (owner rule 2026-12-23): every
  // renderer is scored on what THIS scene needs; VectorForge has no
  // default/fallback privilege. Highest need score wins; ties go to
  // the more specific treatment (data > 3D > type > illustration)
  // because a tie means that signal was actually present.
  const scores: Record<RendererKind, number> = { vector: 0, three3d: 0, 'd3-data': 0, typographic: 0 };
  const why: Record<RendererKind, string> = {
    vector: 'concrete subject/place illustration carries the meaning',
    three3d: 'depth/rotation meaning — Three.js 3D',
    'd3-data': 'literal figures compared — D3 data viz',
    typographic: 'headline/number treatment carries the scene',
  };
  if (/\b(better maps?|maps? of .+ than|compared (to|with)|versus|vs\.?)\b/i.test(caption)
      && !DATA_STRONG.test(caption.replace(/compared|versus|vs\.?/gi, ''))) {
    scores.vector += 4; // illustrated comparison keeps both sides visible
  }
  if (rows.length >= 2 && DATA_STRONG.test(caption)) scores['d3-data'] += 5;
  if (/\b(chart|graph|benchmark|statistics)\b/i.test(caption) && rows.length >= 1) scores['d3-data'] += 5;
  // A pricing/tier or efficiency-growth sentence already carries its
  // figures as a typographic scale-ladder diagram; adding D3 on top
  // duplicated the bars (white blob over the chart, 2026-12-23).
  // D3 keeps explicit chart/graph/benchmark/data sentences.
  if (rows.length >= 2 && /\b(pricing|price|plans?|basic|pro|premium|dollars?|rupees?|efficiency)\b/i.test(caption)
      && !/\b(chart|graph|benchmark|statistics)\b/i.test(caption)) {
    scores.typographic += 6; scores['d3-data'] -= 3;
  }
  // Rotating a product/model to see every side is a zoom-map diagram
  // (nested frames + orbit ring), not a 3D inset over the headline.
  if (/\b(rotate|rotating|rotation)\b/i.test(caption)
      && /\b(product|model|editor|device|phone|object)\b/i.test(caption)) {
    scores.typographic += 6;
  }
  if (selectDiagram(caption)) scores.typographic += 1;
  if (THREE_STRONG.test(caption)) scores.three3d += 4;
  for (const [pattern, weight] of THREE_DEPTH) if (pattern.test(caption)) scores.three3d += weight;
  if (/\b(launch|introducing|announcing|pricing|offer|sale|discount|headline|title)\b/i.test(caption)
      || direction?.engines?.template?.layout === 'typographic') scores.typographic += 3;
  // Illustration need: a concrete drawable subject/place/action.
  const concrete = new Set((caption.toLowerCase().match(/\b(walk|walks|run|runs|swim|swims|sink|sinks|fly|flies|eat|eats|cook|cooks|play|plays|sit|sits|stand|stands|fall|falls|rise|rises|grow|grows|rain|river|ocean|sea|village|field|forest|mountain|fish|bird|goat|farmer|child|children|mother|family|boat|ship|diver|whale|tree|house|home|market|school|water|turtle|drift|drifts|animal|elephant|lion|tiger|snake|frog|monkey|horse|cow|dog|cat|duck|hen|moon|stones?|ring|turbine|rocket|satellite|spacecraft|astronaut|mars|earth|planet|station|sun)\b/g) ?? []));
  scores.vector += Math.min(6, concrete.size * 2);
  if (direction?.subject) scores.vector += 1;
  const order: RendererKind[] = ['d3-data', 'three3d', 'typographic', 'vector'];
  const best = order.reduce((a, b) => (scores[b] > scores[a] ? b : a), order[0]);
  if (scores[best] === 0) {
    // No engine signal at all: type treatment of the sentence itself
    // is the honest carrier — never a default illustration.
    return { kind: 'typographic', reason: 'no drawable/data/3D signal — type carries the sentence', source: 'rules', diagram: selectDiagram(caption)?.kind, placement: 'none' };
  }
  return { kind: best, reason: `${why[best]} (scores v${scores.vector}/3d${scores.three3d}/d3${scores['d3-data']}/t${scores.typographic})`, source: 'rules', diagram: selectDiagram(caption)?.kind, placement: rendererPlacement(best) };
}

/** Canonical nonnegative magnitude plus the original literal display.
 * Scaling values without preserving their stated units can invert a chart
 * (10 million -> 2 billion). Never compare different dimensions/currencies. */
export interface LiteralDataRow { label: string; value: number; displayValue?: string; }
const NUMBER = '(?:[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)';
const MAGNITUDE = '(?:thousand|million|billion|trillion)';
const MEASURE = '(?:%|percent(?:age)?|taka|dollars?|rupees?|euros?|kg|kilograms?|grams?|tonnes?|km|kilomet(?:er|re)s?|met(?:er|re)s?|lit(?:er|re)s?)';
const UNIT = '(?:' + MAGNITUDE + '(?:\\s+' + MEASURE + ')?|' + MEASURE + ')(?![A-Za-z])';
type ParsedFigure = { value:number; dimension:string; unit:string; displayValue:string };
function parseFigure(raw:string, unit=''):ParsedFigure|null {
  const normalized=unit.trim().toLowerCase().replace(/\s+/g,' ');
  const value=Number(raw.replace(/,/g,''));
  if(!Number.isFinite(value)||value<0)return null; // existing D3 bar cannot represent negative values
  let factor=1,dimension='number';
  const magnitude=normalized.match(/^(thousand|million|billion|trillion)(?:\s+|$)/);
  const measure=magnitude?normalized.slice(magnitude[0].length):normalized;
  if(magnitude)factor=({thousand:1e3,million:1e6,billion:1e9,trillion:1e12} as const)[magnitude[1] as 'thousand'|'million'|'billion'|'trillion'];
  if(/^(?:%|percent(?:age)?)$/.test(measure))dimension='percent';
  else if(/^(?:dollars?)$/.test(measure))dimension='dollar';
  else if(/^(?:rupees?)$/.test(measure))dimension='rupee';
  else if(/^(?:euros?)$/.test(measure))dimension='euro';
  else if(measure==='taka')dimension='taka';
  else if(/^(?:kg|kilograms?)$/.test(measure))dimension='mass';
  else if(/^grams?$/.test(measure)){dimension='mass';factor*=.001;}
  else if(/^tonnes?$/.test(measure)){dimension='mass';factor*=1000;}
  else if(/^(?:km|kilomet(?:er|re)s?)$/.test(measure)){dimension='distance';factor*=1000;}
  else if(/^met(?:er|re)s?$/.test(measure))dimension='distance';
  else if(/^lit(?:er|re)s?$/.test(measure))dimension='volume';
  else if(measure)return null;
  const canonical=value*factor;
  if(!Number.isFinite(canonical)||canonical>1e15||(dimension==='percent'&&(factor!==1||canonical>100)))return null;
  return {value:canonical,dimension,unit:normalized,displayValue:raw+(normalized?(normalized==='%'?'%':' '+unit.trim()):'')};
}
function compatible(rows:readonly {label:string;figure:ParsedFigure}[]):LiteralDataRow[] {
  if(!rows.length||rows.some(r=>r.figure.dimension!==rows[0].figure.dimension))return [];
  // Don't turn a bare number into a currency/percentage or vice versa.
  return rows.map(({label,figure})=>({label,value:figure.value,...(figure.unit?{displayValue:figure.displayValue}:{})}));
}
// Bounded literal Bengali/Hindi grammar; no translations or factual guesses.
// Preserve the exact display strings and normalize numeric magnitude only.
const indicDigits=(s:string)=>s.replace(/[০-৯०-९]/gu,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x09e6?0x09e6:0x0966)));
const indicNum='([0-9০-৯०-९]+(?:[.][0-9০-৯०-९]+)?)';
const indicUnit='(শতাংশ|লক্ষ|লাখ|কোটি|হাজার|प्रतिशत|लाख|करोड़|हजार|हज़ार|%)';
function indicLiteralRows(caption:string):LiteralDataRow[]|null{
  if(!/[\u0980-\u09ff\u0900-\u097f]/u.test(caption))return null;
  const text=caption.trim();
  const read=(raw:string,unit:string)=>{
    const value=Number(indicDigits(raw));
    const factors:Record<string,number>={'শতাংশ':1,'प्रतिशत':1,'%':1,'লক্ষ':1e5,'লাখ':1e5,'लाख':1e5,'কোটি':1e7,'करोड़':1e7,'হাজার':1e3,'हजार':1e3,'हज़ार':1e3};
    const percent=['শতাংশ','प्रतिशत','%'].includes(unit),scaled=value*factors[unit];
    return Number.isFinite(scaled)&&scaled>=0&&scaled<=1e15&&(!percent||scaled<=100)?{value:scaled,percent,displayValue:raw+(unit==='%'?'':' ')+unit}:null;
  };
  // "বিক্রি ১০ লক্ষ থেকে ২০ লক্ষ বেড়েছে" and Hindi equivalents.
  const fromTo=text.match(new RegExp('^([\\p{L}\\p{M} ]{1,30}?)\\s+'+indicNum+'\\s*'+indicUnit+'\\s+(?:থেকে|से)\\s+'+indicNum+'\\s*'+indicUnit+'\\s+(?:বেড়েছে|বৃদ্ধি পেয়েছে|কমেছে|হয়েছে|बढ़ा|बढ़ी|बढ़ गया|घटा|घटी|हो गया)[।.!]?$', 'u'));
  if(fromTo){
    const a=read(fromTo[2],fromTo[3]),b=read(fromTo[4],fromTo[5]);
    if(!a||!b||a.percent!==b.percent)return [];
    const bengali=/[\u0980-\u09ff]/u.test(text);
    return [{label:bengali?'আগে':'पहले',value:a.value,displayValue:a.displayValue},{label:bengali?'পরে':'बाद में',value:b.value,displayValue:b.displayValue}];
  }
  const comparison=text.match(new RegExp('^([\\p{L}\\p{M} ]{1,30}?)[:=]?\\s+'+indicNum+'\\s*'+indicUnit+'\\s+(?:বনাম|बनाम)\\s+([\\p{L}\\p{M} ]{1,30}?)[:=]?\\s+'+indicNum+'\\s*'+indicUnit+'[।.!]?$', 'u'));
  if(comparison){
    const a=read(comparison[2],comparison[3]),b=read(comparison[5],comparison[6]);
    if(!a||!b||a.percent!==b.percent||comparison[1].trim()===comparison[4].trim())return [];
    return [{label:comparison[1].trim(),value:a.value,displayValue:a.displayValue},{label:comparison[4].trim(),value:b.value,displayValue:b.displayValue}];
  }
  return null;
}
export function literalDataRows(caption: string): LiteralDataRow[] {
  const indic=indicLiteralRows(caption);
  if(indic!==null)return indic;
  if (/\b(metres?|meters?|km|feet|seconds?|minutes?|hours?|years? old)\b/i.test(caption)
    && !/%|percent|billion|million|sales|revenue|price|cost|chart|graph|comparison|compared/i.test(caption)) return [];
  const fromTo = caption.match(new RegExp('\\bfrom\\s+('+NUMBER+')\\s*('+UNIT+')?\\s+to\\s+('+NUMBER+')\\s*('+UNIT+')?(?!\\d|[.,]\\d)','iu'));
  if (fromTo) {
    // "from 10 to 20 million" has an explicit shared trailing unit;
    // independent leading units cannot be guessed for the last figure.
    const beforeUnit=fromTo[2]||fromTo[4]||'';
    if(fromTo[2]&&!fromTo[4])return [];
    const a=parseFigure(fromTo[1],beforeUnit),b=parseFigure(fromTo[3],fromTo[4]);
    return a&&b?compatible([{label:'before',figure:a},{label:'after',figure:b}]):[];
  }
  const rows:{label:string;figure:ParsedFigure}[]=[];
  const seen=new Set<string>();
  const re=new RegExp('([A-Za-z][A-Za-z ]{1,24}?)\\s*[:=]?\\s+('+NUMBER+')\\s*('+UNIT+')?(?!\\d|[.,]\\d)','gi');
  let m:RegExpExecArray|null;
  while((m=re.exec(caption))&&rows.length<6) {
    const words=m[1].trim().split(/\s+/)
      .filter(w=>!/^(the|a|an|and|or|to|of|in|on|by|with|from|grew|rose|fell|increased|decreased|reached|costs|cost|price|was|were|is|are|than|then|now|over|under)$/i.test(w));
    const label=words.slice(-2).join(' ');
    if(label.length<3||seen.has(label.toLowerCase()))continue;
    const figure=parseFigure(m[2],m[3]);
    if(!figure)return [];
    seen.add(label.toLowerCase());rows.push({label,figure});
  }
  return compatible(rows);
}
