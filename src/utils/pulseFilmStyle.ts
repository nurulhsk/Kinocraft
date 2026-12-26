import {buildPulseSourceGraph} from './pulseSourceGraph';
import type { CanvasElement, Scene, EntranceAnimation, MotionEasing } from '../types/studio';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import { vectorUrl } from './vectorDocument';
import { pulseNormalizedVectorDataUrl } from './pulseNormalizedSvg';
import type { VectorGradient } from './vectorGradient';
import { contrastRatio } from './designSense';
import {typeMotionSettledTime,normalizeTypeMotion,type TypeEffect} from './typeMotion';
import { promoteVectorPaintStack } from './vectorPaintStack';
import {editorialWords,editorialClauses,editorialIsNegated} from './editorialLanguage';
import { PULSE_FILM_CATALOG, filmReference, type FilmFamily, type FilmRecipe, type FilmReferenceId } from './pulseFilmCatalog';

// Independent native style implementation. Reference for code-based production
// technique: https://github.com/lemomo-ai/lemo-opuscar (MIT-covered source).
// No imported prompts, demo media, remote models, executable scripts or audio.
// Paint changes only; editing, source identity and time remain owned by PulseCut.
const BASE_FILM_STYLES = [
 {id:'classic',label:'Original PulseCut',description:'Unchanged engine output'},
 {id:'auto',label:'Auto · story-aware film look',description:'Choose one coherent treatment from the narration'},
 {id:'field-journal',label:'Field journal',description:'Earthy, subdued natural-history illustration'},
 {id:'technical-sheet',label:'Technical sheet',description:'Precision cool-toned drawing and restrained edges'},
 {id:'archival-print',label:'Archival print',description:'Warm, aged print tones and gentle contrast'},
 {id:'ink-outline',label:'Ink outline',description:'Bold contrast and fine ink contours'},
 {id:'cut-paper',label:'Cut paper',description:'Layered craft colors and crisp paper edges'},
 {id:'graphic-pop',label:'Graphic pop',description:'Vivid flat graphic contrast'},
 {id:'silver-screen',label:'Silver screen',description:'Monochrome tonal treatment'},
] as const;
export const PULSE_FILM_STYLES = [...BASE_FILM_STYLES,...PULSE_FILM_CATALOG];
export type PulseFilmStyle = typeof BASE_FILM_STYLES[number]['id']|FilmReferenceId;
export type PulseFilmLook = FilmFamily|FilmReferenceId;
export function normalizePulseFilmStyle(value:unknown):PulseFilmStyle {
 return PULSE_FILM_STYLES.some(s=>s.id===value)?value as PulseFilmStyle:'classic';
}
const looks:Record<FilmFamily,FilmRecipe> = {
 'field-journal':{saturation:.8,contrast:.94,tint:[8,4,-5]},
 'technical-sheet':{saturation:.73,contrast:1.08,tint:[-9,2,12],edge:.75},
 'archival-print':{saturation:.45,contrast:.84,tint:[14,7,-17]},
 'ink-outline':{saturation:.56,contrast:1.18,tint:[0,0,-2],edge:1.4},
 'cut-paper':{saturation:1.12,contrast:1.01,tint:[7,3,-5],edge:.65},
 'graphic-pop':{saturation:1.37,contrast:1.13,tint:[0,0,0]},
 'silver-screen':{saturation:0,contrast:1.12,tint:[0,0,0]},
};
const recipeFor=(look:PulseFilmLook):FilmRecipe=>filmReference(look)?.recipe??looks[look as FilmFamily];
// One source/native semantic authority for automatic visual treatment.
// A literal subject can be represented without ever saying "documentary",
// "technical" or "illustration". Count distinct evidence, not repetitions.
const signals:readonly {id:FilmFamily;pattern:RegExp;reason:string}[]=[
 {id:'technical-sheet',pattern:/\b(?:engineering|circuits?|mechanisms?|motor|turbine|laboratory|experiments?|physics|gravity|orbits?|formula|algorithm|processor|molecules?|atoms?|depth|meters?|metres?|kilometers?|kilometres?|electrical|electricity|energy|light speed|pressure|temperature|cart|train|railway|bicycle|wheels?|machines?|planets?|earth|sun|moon|stars?|solar system|battery|percent|percentage|measurement|voltage)\b|যন্ত্র|বিদ্যুৎ|পরীক্ষা|পরমাণু|কক্ষপথ|বিজ্ঞান|গভীরতা|মিটার|কিলোমিটার|মাধ্যাকর্ষণ|চাপ|তাপমাত্রা|গ্রহ|পৃথিবী|সূর্য|চাঁদ|সাইকেল|রেলগাড়ি|ট্রেন|ঠেলাগাড়ি|শতাংশ|प्रयोग|विद्युत|यंत्र|परमाणु|कक्षा|गहराई|मीटर|किलोमीटर|गुरुत्व|दबाव|तापमान|ग्रह|पृथ्वी|सूर्य|चाँद|चांद|चंद्रमा|साइकिल|ट्रेन|ठेला|प्रतिशत/giu,reason:'scientific, mechanical or explanatory subject'},
 {id:'field-journal',pattern:/\b(?:forests?|rivers?|oceans?|wildlife|nature|ecosystems?|mountains?|soil|rainfall|rain|animals?|birds?|wetlands?|villages?|trees?|flowers?|fish|snailfish|bees?|seas?|lake|sunlight|underwater|seabed|abyss|bioluminescen\w*|own light|glow\w*|waterfall|riverbank|garden|farm|roots?|seedlings?|plants?)\b|বন|নদী|সমুদ্র|প্রকৃতি|পাহাড়|পাখি|গ্রাম|গাছ|ফুল|মাছ|মৌমাছি|নিজের আলো|জৈব আলো|জোনাকি|বৃষ্টি|জল|মাটি|বাগান|কৃষি|শিকড়|जंगल|नदी|समुद्र|प्रकृति|पहाड़|पक्षी|गाँव|गांव|पेड़|फूल|मछली|मधुमक्खी|अपनी रोशनी|जुगनू|बारिश|पानी|मिट्टी|बगीचा|खेती|जड़/giu,reason:'natural environment or living subject'},
 {id:'archival-print',pattern:/\b(?:archive|archival|history|historic|ancient|century|medieval|historical|empire|archaeology|manuscript|decades ago|years ago|ruins|heritage)\b|ইতিহাস|প্রাচীন|শতাব্দী|সাম্রাজ্য|ধ্বংসাবশেষ|इतिहास|प्राचीन|शताब्दी|साम्राज्य|खंडहर/giu,reason:'historical subject'},
 {id:'cut-paper',pattern:/\b(?:paper|folding|craft|origami|handmade|paper-cut|cardboard|weaving|knitting)\b|কাগজ|কারুশিল্প|বুনন|कागज़|कागज|शिल्प|बुनाई/giu,reason:'craft material'},
 {id:'graphic-pop',pattern:/\b(?:celebrate|celebration|festival|playful|party|comic|cartoon|toy)\b|উৎসব|খেলনা|त्योहार|खिलौना/giu,reason:'playful subject'},
 {id:'ink-outline',pattern:/\b(?:sketch|draw|drawing|ink|sketchbook|illustration|pen-and-ink|people|person|woman|man|child|children|family|friend|community|working|conversation|personality|choice|decisions?)\b|রেখাচিত্র|আঁকা|মানুষ|পরিবার|বন্ধু|শিশু|কথা|रेखाचित्र|चित्रकारी|लोग|परिवार|दोस्त|बच्चे|बातचीत/giu,reason:'human story or drawn explanation'},
 {id:'silver-screen',pattern:/\b(?:grief|mourning|loneliness|memory of loss|bereavement)\b|শোক|একাকীত্ব|वियोग|अकेलापन|शोक/giu,reason:'restrained reflective subject'},
];
type FilmSceneInput=Pick<Scene,'caption'>&Partial<Pick<Scene,'id'|'elements'>>;
export interface PulseSceneFilmDecision {look:PulseFilmLook;reason:string;matched:number}
export interface PulseFilmDecision {look:PulseFilmLook|'classic';reason:string;matched:number;sceneLooks?:readonly PulseSceneFilmDecision[]}
const baselineLook:FilmFamily='ink-outline';
const phraseIn=(source:string,phrase:string)=>{
 const a=editorialWords(source),b=editorialWords(phrase);return !!b.length&&a.some((_,i)=>b.every((w,j)=>a[i+j]===w));
};
const distinctMatches=(text:string,pattern:RegExp)=>new Set([...text.matchAll(pattern)].map(m=>m[0].normalize('NFC').toLocaleLowerCase())).size;
function groundedNativeTerms(scene:FilmSceneInput):string[]{
 const terms=new Set<string>();
 for(const e of scene.elements??[]){
  // Source-gated actual output, not an old draft's generic title, hidden
  // placeholder, or decorative stock part. One object counts once even
  // when it has many separately editable components.
  if(e.hidden||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||!e.vectorGraphic&&!e.vectorForge||
    e.semanticVisualObject?.role==='component')continue;
  const anchor=e.semanticVisualObject??e.semanticVisualAnchor;
  if(!anchor?.sourceText?.trim()||!phraseIn(scene.caption,anchor.sourceText))continue;
  terms.add((e.semanticVisualObject?.subject??anchor.sourceText).normalize('NFC').toLocaleLowerCase());
 }
 return [...terms];
}
type FilmSignal={id:FilmFamily;reason:string;source:number;native:number;score:number};
/** Physical operation style only when its actor, patient and instrument
 * are all actual source-owned editable outputs. A missing role, generic
 * visual or unsupported medium cannot earn a technical look. */
function hasGroundedOperation(scene:FilmSceneInput){
 const graph=buildPulseSourceGraph(scene.caption);if(!graph.asserted)return false;
 const native=(scene.elements??[]).filter(e=>!e.hidden&&e.semanticVisualObject?.role==='primary'&&!!e.vectorGraphic?.paths.length);
 const actual=(role:'actor'|'patient'|'instrument')=>graph.nodes.some(n=>n.role===role&&n.confidence==='syntax'&&native.some(e=>{const o=e.semanticVisualObject!;return o.sourceIndex>=n.start&&o.sourceIndex+o.sourceText.length<=n.end;}));
 return graph.actions.some(a=>a.asserted&&a.actorId&&a.patientId)&&actual('actor')&&actual('patient')&&actual('instrument');
}
function sceneFilmEvidence(scene:FilmSceneInput):FilmSignal[]{
 const source=editorialClauses(scene.caption).filter(c=>!editorialIsNegated(c)).join(' ');
 const native=groundedNativeTerms(scene).join(' ');const operation=hasGroundedOperation(scene);
 return signals.map(s=>{
  const graphCue=s.id==='technical-sheet'&&operation;
  const literal=Math.min(3,distinctMatches(source,s.pattern)+(graphCue?1:0));
  const actual=Math.min(2,distinctMatches(native,s.pattern)+(graphCue?2:0));
  return{id:s.id,reason:graphCue?'source-grounded actor, patient and instrument operation':s.reason,source:literal,native:actual,score:literal*2+actual*3};
 }).sort((a,b)=>b.score-a.score);
}
const evidenceReason=(s:FilmSignal)=>s.reason+' ('+s.source+' narration, '+s.native+' grounded visual cue'+(s.native===1?'':'s')+')';
/** Only native-capable catalog recipes may be selected from actual final
 * source-grounded subjects. They render native paint, contours and texture,
 * not nonexistent footage, geometry or an external reference film. */
function nativeTreatment(family:FilmFamily,scenes:readonly FilmSceneInput[],specific=false):PulseFilmLook {
 const grounded=scenes.filter(s=>groundedNativeTerms(s).length>0);
 if(!grounded.length)return family;
 const text=grounded.flatMap(s=>[...editorialClauses(s.caption).filter(c=>!editorialIsNegated(c)),...groundedNativeTerms(s)]).join(' ');
 const native:FilmReferenceId=family==='field-journal'
   ? specific&&/\b(?:bioluminescen\w*|own light|glow\w*|firefl(?:y|ies))\b|নিজের আলো|জৈব আলো|জোনাকি|अपनी रोशनी|जुगनू/iu.test(text)
      ?'reference-firefly-pointillism':'reference-watercolor-brush'
   : family==='technical-sheet'
   ? specific&&(grounded.some(hasGroundedOperation)||/\b(?:mechanism|motor|turbine|engine|circuits?|cart|train|railway|bicycle|wheels?|machines?)\b|যন্ত্র|চাকা|সাইকেল|ট্রেন|ঠেলাগাড়ি|यंत्र|पहिया|साइकिल|ट्रेन|ठेला/iu.test(text))
      ?'reference-engineering-briefing-board':'reference-colored-pencil-science-illustration'
   : family==='archival-print'?'reference-vintage-engraving-collage'
   : family==='cut-paper'?'reference-paper-cut-lightbox'
   : family==='graphic-pop'?'reference-crayon-picture-book'
   : family==='silver-screen'?'reference-chinese-ink-wash'
   : specific&&/\b(?:city|buildings?|bridge|street|architecture)\b|শহর|সেতু|রাস্তা|शहर|पुल|सड़क/iu.test(text)
     ?'reference-urban-sketch-pen-wash':'reference-sketchnote';
 return filmReference(native)?.requirement==='native'?native:family;
}
const nativeReason=(look:PulseFilmLook)=>filmReference(look)?'; native '+filmReference(look)!.label+' treatment':'';

/** Explain when a reference needs real source material. This does not invent
 * satellite measurements, footage, maps or 3D geometry to satisfy a look. */
export function filmStyleSourceStatus(scenes:readonly Scene[],look:PulseFilmLook|'classic'):{
 requirement:string;ready:boolean;reason:string
}{
 const ref=filmReference(look);
 const all=scenes.flatMap(scene=>scene.elements.filter(e=>!e.hidden));
 if(!ref||ref.requirement==='native')return{requirement:'native',ready:true,reason:'Native treatment'};
 if(ref.requirement==='data')return{requirement:'data',ready:all.some(e=>!!e.dataMotion),reason:'Literal source data is required for a data visualization'};
 if(ref.requirement==='map')return{requirement:'map',ready:all.some(e=>!!e.geoMotion),reason:'Geographic source data is required'};
 if(ref.requirement==='footage'||ref.requirement==='image-art')return{requirement:ref.requirement,ready:all.some(e=>e.type==='image'&&!e.vectorGraphic&&!e.vectorForge&&!!e.imageUrl),reason:'Suitable original source media is required'};
 // Inbuilt isometric vector templates do not prove actual 3D or measurement data.
 return{requirement:ref.requirement,ready:false,reason:ref.requirement==='geometry-3d'?'Full reference needs actual 3D geometry':'Full reference needs measurement data'};
}

export function choosePulseFilmLook(scenes:readonly FilmSceneInput[],requested:PulseFilmStyle):PulseFilmDecision {
 const style=normalizePulseFilmStyle(requested);
 if(style==='classic')return{look:'classic',reason:'Original PulseCut selected',matched:0};
 if(style!=='auto')return{look:style,reason:'Explicit film style',matched:0};
 // A named, unambiguous technique is still an actual source direction.
 const explicit= [
  ['reference-blueprint',/\b(?:blueprint|engineering drawing)\b/iu],
  ['reference-watercolor-brush',/\b(?:watercolou?r|paint wash)\b/iu],
  ['reference-chalkboard',/\b(?:chalkboard|blackboard)\b/iu],
  ['reference-neon-tubes',/\b(?:neon tubes?|neon lighting)\b/iu],
  ['reference-woodcut-print',/\b(?:woodcut|woodblock print)\b/iu],
  ['reference-crayon-picture-book',/\b(?:crayon|picture book)\b/iu],
  ['reference-pop-art',/\bpop art\b/iu],
  ['reference-transit-map',/\b(?:transit map|subway map)\b/iu],
 ] as const;
 const namedIn=(scene:FilmSceneInput):FilmReferenceId[]=>{
  const positive=editorialClauses(scene.caption).filter(c=>!editorialIsNegated(c));
  const terms=positive.map(editorialWords);
  // The catalogue is the authority for exact technique labels. Compare
  // token runs so that case, hyphens, dots, and middle dots don't force
  // manual selection. Never choose media-dependent recipes by name alone.
  const named=PULSE_FILM_CATALOG.filter(ref=>ref.requirement==='native').filter(ref=>{
   const words=editorialWords(ref.label);return words.length>0&&terms.some(t=>t.some((_,i)=>words.every((w,j)=>t[i+j]===w)));
  }).map(ref=>ref.id);
  const aliases=explicit.filter(([id,pattern])=>filmReference(id)?.requirement==='native'&&positive.some(c=>pattern.test(c))).map(([id])=>id as FilmReferenceId);
  // An exact full catalogue label outranks a shorter legacy alias.
  return [...new Set(named.length?named:aliases)];
 };
 const namedRows=scenes.map(namedIn);
 const exact=[...new Set(namedRows.flat())];
 if(exact.length===1)return{look:exact[0],reason:'Auto: explicit native catalogue technique mentioned in source',matched:1};
 const evidence=scenes.map(sceneFilmEvidence);
 const ranked=signals.map(s=>{
  const rows=evidence.flatMap(row=>row.filter(e=>e.id===s.id));
  const source=rows.reduce((n,e)=>n+e.source,0),native=rows.reduce((n,e)=>n+e.native,0);
  return {id:s.id,reason:s.reason,source,native,score:rows.reduce((n,e)=>n+e.score,0)};
 }).sort((a,b)=>b.score-a.score);
 const first=ranked[0],second=ranked[1];
 const dominant=first.score>second.score?first:undefined;
 // Unknown/mixed narration is not a license to do nothing. Keep a single
 // deterministic, restrained ink treatment, with native contour emphasis.
 const family=dominant?.id??baselineLook;
 const relevant=dominant?scenes.filter((_,i)=>evidence[i].some(e=>e.id===family&&e.score>0)):[];
 const look=nativeTreatment(family,relevant);
 const reason=dominant?'Auto: '+evidenceReason(dominant)+nativeReason(look)
  : 'Auto: restrained editorial contours; no single dominant source domain';
 // Film-wide treatment carries through weak/ambiguous scenes. A distinct
 // subject earns a different native treatment only on strong evidence:
 // two literal cues, or a literal cue backed by the actual final visual.
 const sceneLooks=evidence.map((row,index)=>{
  if(namedRows[index].length===1)return {look:namedRows[index][0],reason:'Auto scene: explicit native catalogue technique',matched:1};
  const a=row[0],b=row[1];
  const strong=a.score>=4&&a.score-b.score>=2&&(a.source>=2||a.native>=2||a.source>=1&&a.native>=1);
  if(strong){const sceneLook=nativeTreatment(a.id,[scenes[index]],true);return{look:sceneLook,reason:'Auto scene: '+evidenceReason(a)+nativeReason(sceneLook),matched:a.source+a.native};}
  return{look,reason:'Auto scene: coherent '+look+' film treatment; no strong separate subject direction',matched:a.source+a.native};
 });
 return {look,reason,matched:dominant?dominant.source+dominant.native:0,sceneLooks};
}
function paint(value:string,look:PulseFilmLook):string {
 if(!/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value))return value;
 const s=value.length===4?value.slice(1).split('').map(x=>x+x).join(''):value.slice(1);
 const rgb=[0,2,4].map(i=>parseInt(s.slice(i,i+2),16));
 const y=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
 const p=recipeFor(look);
 const levels=p.levels;
 return '#'+rgb.map((c,i)=>{let v=Math.max(0,Math.min(255,Math.round((y+(c-y)*p.saturation-128)*p.contrast+128+p.tint[i])));if(levels)v=Math.round(Math.round(v*(levels-1)/255)*255/(levels-1));return v.toString(16).padStart(2,'0');}).join('');
}
const gradient=(g:VectorGradient,look:PulseFilmLook):VectorGradient=>g.kind?{...g,stops:g.stops.map(s=>({...s,color:paint(s.color,look)}))}:{...g,from:paint(g.from,look),to:paint(g.to,look)};
const rgbOf=(color:string):number[]|undefined=>{
 if(!/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color))return;
 const v=color.length===4?color.slice(1).split('').map(c=>c+c).join(''):color.slice(1);
 return [0,2,4].map(i=>parseInt(v.slice(i,i+2),16));
};
const faceColors=(p:VectorPath):string[]=>p.gradient?(p.gradient.kind?p.gradient.stops.map(s=>s.color):[p.gradient.from,p.gradient.to]):[p.fill];
function faceLuma(p:VectorPath):number{
 const colors=faceColors(p).map(rgbOf).filter((x):x is number[]=>!!x);
 return colors.length?colors.reduce((sum,c)=>sum+.2126*c[0]+.7152*c[1]+.0722*c[2],0)/colors.length:128;
}
function mixPaint(a:string,b:string,alpha:number):string{
 const x=rgbOf(a),y=rgbOf(b);if(!x||!y)return a;
 return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*alpha).toString(16).padStart(2,'0')).join('');
}
function readableTextureAlpha(p:VectorPath,ink:string,opacity:number,textColors:readonly string[]):number{
 // Only protect contrast that already existed; do not claim to repair
 // user-authored typography. Pattern paint never changes the base fill.
 for(const c of faceColors(p))for(const t of textColors){
  if((contrastRatio(t,c)??0)<4.5)continue;
  while(opacity>.04&&(contrastRatio(t,mixPaint(c,ink,opacity))??0)<4.5)opacity-=.015;
 }
 return Math.max(.03,opacity);
}
function pathStyle(path:VectorPath,look:PulseFilmLook,edge:boolean,texture:boolean,
 adaptive=false,textColors:readonly string[]=[]):VectorPath {
 // Preserve stored effects/paint stack/clip identities and outline semantics.
 if(path.paintStack||path.liveCompound)return path;
 const params=recipeFor(look);
 const p={...path,fill:paint(path.fill,look),stroke:paint(path.stroke,look),...(path.gradient?{gradient:gradient(path.gradient,look)}:{})};
 if(edge&&(params.edge||adaptive)&&path.closed&&path.fill!=='none'&&path.stroke==='none'&&!path.gradient&&path.nodes.length>=3){
   const n=path.nodes, span=Math.min(Math.max(...n.map(x=>x.x))-Math.min(...n.map(x=>x.x)),Math.max(...n.map(x=>x.y))-Math.min(...n.map(x=>x.y)));
   if(span>=35){p.stroke=adaptive?(faceLuma(p)<105?'#8299a9':'#39414a'):(filmReference(look)?.family??look)==='technical-sheet'?'#264458':'#272522';p.width=adaptive?Math.max(1.25,params.edge??.8):params.edge!;}
 }
 // True native paint-stack textures, not raster filters; original path stays
 // editable. Limit to large closed fills and at most a few per layer.
 if(texture&&params.texture&&params.texture!=='none'&&p.closed&&(p.fill!=='none'||adaptive&&!!p.gradient)&&(!p.gradient||adaptive)&&p.nodes.length>=3&&p.appearance?.opacity!==0){
  const n=p.nodes;
  const span=Math.min(Math.max(...n.map(x=>x.x))-Math.min(...n.map(x=>x.x)),Math.max(...n.map(x=>x.y))-Math.min(...n.map(x=>x.y)));
  // Auto native recipes need contrast against the actual painted face,
  // not dark ink on dark water. A sparse local pattern reveals texture
  // while the original fill/gradient, nodes and source clock stay intact.
  // Explicit recipes retain their established paint grammar verbatim.
  if(span>=(p.gradient?250:130)){
   const promoted=promoteVectorPaintStack(p);
   const [fill,...other]=promoted.paintStack;
   const foreground=adaptive?(faceLuma(p)<112?'#d5e0e6':'#26323a'):'#292b36';
   const opacity=adaptive?readableTextureAlpha(p,foreground,.28,textColors):params.textureOpacity??.12;
   const weight=adaptive?(params.texture==='dots'?40:params.texture==='stripes'?28:24):16;
   return {...p,...promoted,paintStack:[fill,{kind:'pattern',pattern:{type:params.texture,size:params.textureSize??42,angle:params.textureAngle??35,weight,foreground,background:'none'},opacity},...other]};
  }
 }
 return p;
}
function ownedLayer(scene:Scene,e:CanvasElement):boolean {
 return e.id.startsWith(scene.id+'-')&&!e.hidden&&!e.locked&&!e.manualAdded&&!e.manualEdit&&!e.agentEdited&&!e.manualFields?.length&&!!(e.vectorGraphic||e.vectorForge)&&!(/\b(?:chart|legend|axis|metric|caption|word|label|text)\b/i.test(e.label));
}
const titleMotion:Readonly<Record<string,TypeEffect>>={
 'reference-caption-news':'fade','reference-live-countdown-split-screen':'wipe',
 'reference-broadcast-news-package':'slide','reference-constructivist-montage':'scale',
 'reference-swiss-motion-graphics':'slide','reference-60s-spy-title-sequence':'wipe',
 'reference-art-deco':'rise','reference-text-flash-cuts':'type',
 'reference-silhouette-rhythm':'fade','reference-dark-tech-keynote':'rise',
 'reference-crt-ascii-terminal':'type','reference-tablet-sketch-explainer':'wipe',
 'reference-sketch-note':'type','reference-chalkboard':'type',
};
function styleTitle(scene:Scene,e:CanvasElement,look:PulseFilmLook):CanvasElement {
 const effect=titleMotion[look];
 if(!effect||!e.id.startsWith(scene.id+'-')||e.hidden||e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||
  (e.type!=='heading'&&e.type!=='body')||!e.text?.trim()||e.semanticVisualAnchor||e.semanticVisualTiming||e.semanticVisualObject||
  /caption|metric|literal|comparison|axis|label/i.test(e.label)||e.motionTracks||e.layerLink||e.typeMotion)return e;
 const available=Math.min(scene.duration,e.clipWindow?.end??scene.duration)-Math.max(e.clipWindow?.start??0,e.delay??0);
 if(available<.7)return e;
 const duration=Math.min(.55,available*.35);
 const type=normalizeTypeMotion({effect,split:'word',duration,stagger:Math.min(.07,available*.25/Math.max(1,e.text.trim().split(/\s+/).length)),distance:18});
 if(!type||typeMotionSettledTime(e.text,type)>available*.65)return e;
 // Existing timing/geometry remains authoritative; the native TypeMotion
 // engine now executes the selected film's typography grammar.
 return {...e,typeMotion:type};
}
// Shared director profile feeds existing native entrance motion only for
// standalone visual layers already using a generic entrance. Linked rigs,
// literal physics, source-gated subjects, background planes and timing
// are never changed by an aesthetic instruction.
const entranceProfiles:Readonly<Record<FilmFamily,{animation:EntranceAnimation;easing:MotionEasing;factor:number}>>={
 'field-journal':{animation:'fade',easing:'ease-in-out',factor:1.15},
 'technical-sheet':{animation:'fade',easing:'linear',factor:.95},
 'archival-print':{animation:'fade',easing:'ease-in-out',factor:1.3},
 'ink-outline':{animation:'fade',easing:'linear',factor:1.05},
 'cut-paper':{animation:'slide-up',easing:'ease-out',factor:1.08},
 'graphic-pop':{animation:'pop',easing:'ease-out',factor:.8},
 'silver-screen':{animation:'fade',easing:'ease-in-out',factor:.87},
};
function directStyleEntrance(scene:Scene,e:CanvasElement,look:PulseFilmLook):CanvasElement{
 if(!ownedLayer(scene,e)||e.fullBleed||e.width>=90&&e.height>=90||e.layerLink||e.semanticVisualObject||e.semanticVisualAnchor||e.semanticVisualTiming||
  e.motionTracks||e.physicsMotion||e.depthMotion||e.particleForge||e.loopAnimation&&e.loopAnimation!=='none'||
  e.animation==='none'||!/(?:fade|pop|slide-up|slide-down|slide-left|slide-right|zoom-in)/.test(e.animation)||
  /background|sky|landscape|terrain|ground|plane/i.test(e.label)||scene.elements.some(child=>child.layerLink?.parentId===e.id))return e;
 const family=filmReference(look)?.family??look as FilmFamily,p=entranceProfiles[family];
 const start=Math.max(e.clipWindow?.start??0,e.delay??0),end=Math.min(scene.duration,e.clipWindow?.end??scene.duration);
 const available=end-start;if(available<.45)return e;
 const animDuration=Math.min(.8,available*.38,Math.max(.13,(e.animDuration??.35)*p.factor));
 return e.animation===p.animation&&e.easing===p.easing&&e.animDuration===animDuration?e:{...e,animation:p.animation,easing:p.easing,animDuration};
}
function restyleLayer(scene:Scene,e:CanvasElement,look:PulseFilmLook,automatic=false):CanvasElement {
 if(!ownedLayer(scene,e))return styleTitle(scene,e,look);
 if(e.vectorGraphic){
  const edge=!(e.fullBleed||e.width>=95&&e.height>=95||/background|sky|ground|terrain|plane/i.test(e.label));
  const adaptive=automatic&&filmReference(look)?.requirement==='native';
  const textColors=edge?[]:scene.elements.filter(x=>!x.hidden&&x.text?.trim()).map(x=>x.color);
  const literal=e.semanticVisualAnchor?.role==='evidence'||/literal .*colou?r|spectrum|legend/i.test(e.label);
  // In Auto, broad context planes must not fight a small focal object.
  // Native normalized sky/road/water can turn a local hatch recipe into
  // dense full-stage overdraw; retain paint, contours, and explicit looks.
  const broadContext=adaptive&&(e.fullBleed||/^Vector Forge \/ Background\b/i.test(e.label)
    ||e.semanticVisualAnchor?.role==='context'&&(e.width>=45||e.height>=40));
  const graphic:VectorGraphic={...e.vectorGraphic,paths:e.vectorGraphic.paths.map((p,i)=>automatic&&p.pathId&&e.semanticVisualObject?.sourceColor?.pathIds.includes(p.pathId)?p:pathStyle(p,look,edge,i<12&&(!adaptive||!literal)&&!broadContext,adaptive,textColors))};
  const imageUrl=e.diagramFit==='fill'?pulseNormalizedVectorDataUrl(graphic):vectorDataUrl(graphic);
  const styled=imageUrl===e.imageUrl?e:{...e,vectorGraphic:graphic,imageUrl};
  return directStyleEntrance(scene,styled,look);
 }
 if(e.vectorForge){
  const doc={...e.vectorForge,paths:e.vectorForge.paths.map(p=>({...p,fill:paint(p.fill,look),stroke:paint(p.stroke,look)}))};
  const imageUrl=vectorUrl(doc);return directStyleEntrance(scene,imageUrl===e.imageUrl?e:{...e,vectorForge:doc,imageUrl},look);
 }
 return e;
}
/** Apply only to the final, source-grounded native scene layers before commit.
 * No added objects/graphics, no scene/caption/timestamp/keyframe changes, no
 * original engine modifications. Manual and external assets are never restyled.
 */
export function applyPulseFilmStyle(scenes:readonly Scene[],requested:PulseFilmStyle):{scenes:Scene[];decision:PulseFilmDecision;styledLayers:number} {
 const decision=choosePulseFilmLook(scenes,requested);
 if(decision.look==='classic')return{scenes:[...scenes],decision,styledLayers:0};
 const primaryLook=decision.look;
 let styledLayers=0;
 return {scenes:scenes.map((scene,index)=>{
  const look=decision.sceneLooks?.[index]?.look??primaryLook;
  if(scene.motionDraft||scene.manualAdded||scene.filmStyle||scene.manualFields?.includes('filmStyle'))return scene;
  // Preserve factual color encodings in quantitative charts and maps.
  if(scene.elements.some(e=>!e.hidden&&(e.type==='chart'||e.geoMotion||e.dataMotion||/(?:donut|line|funnel)-chart/.test(e.type)||/\b(?:chart|legend|axis|choropleth)\b/i.test(e.label))))return scene;
  const elements=scene.elements.map(e=>restyleLayer(scene,e,look,requested==='auto'));
  const changed=elements.filter((e,i)=>e!==scene.elements[i]).length;
  if(!changed)return scene;
  styledLayers+=changed;
  // Only update a native solid background when no external assets/hand edits
  // depend on its original color and all visible on-screen text stays readable.
  const bg=paint(scene.backgroundColor,look);
  const safeBackground=scene.backgroundType==='solid'&&!scene.manualFields?.some(f=>f.startsWith('background'))&&
   !scene.elements.some(e=>!e.hidden&&(e.manualAdded||e.manualEdit||e.locked||e.type==='image'&&!ownedLayer(scene,e)))&&
   !elements.some(e=>!e.hidden&&e.text&&(contrastRatio(e.color,bg)??0)<4.5);
  return {...scene,elements,backgroundColor:safeBackground?bg:scene.backgroundColor,filmStyle:look};
 }),decision,styledLayers};
}
