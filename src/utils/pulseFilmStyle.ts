import type { CanvasElement, Scene, EntranceAnimation, MotionEasing } from '../types/studio';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import { vectorUrl } from './vectorDocument';
import { pulseNormalizedVectorDataUrl } from './pulseNormalizedSvg';
import type { VectorGradient } from './vectorGradient';
import { contrastRatio } from './designSense';
import {typeMotionSettledTime,normalizeTypeMotion,type TypeEffect} from './typeMotion';
import { promoteVectorPaintStack } from './vectorPaintStack';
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
const signals:readonly {id:FilmFamily;pattern:RegExp;reason:string}[]=[
 {id:'technical-sheet',pattern:/\b(?:engineering|circuit|mechanism|motor|turbine|laboratory|experiment|physics|orbit|formula|algorithm|processor|molecule|atom|electrical)\b|যন্ত্র|বিদ্যুৎ|পরীক্ষা|পরমাণু|কক্ষপথ|বিজ্ঞান|प्रयोग|विद्युत|यंत्र|परमाणु|कक्षा/giu,reason:'technical explanation'},
 {id:'field-journal',pattern:/\b(?:forest|river|ocean|wildlife|nature|ecosystem|mountain|soil|rainfall|animal|bird|wetland|village)\b|বন|নদী|সমুদ্র|প্রকৃতি|পাহাড়|পাখি|গ্রাম|जंगल|नदी|समुद्र|प्रकृति|पहाड़|पक्षी|गाँव/giu,reason:'natural environment'},
 {id:'archival-print',pattern:/\b(?:archive|archival|history|historic|ancient|century|medieval|historical|empire|archaeology|manuscript)\b|ইতিহাস|প্রাচীন|শতাব্দী|সাম্রাজ্য|इतिहास|प्राचीन|शताब्दी|साम्राज्य/giu,reason:'historical subject'},
 {id:'cut-paper',pattern:/\b(?:paper|folding|craft|origami|handmade|paper-cut|cardboard)\b|কাগজ|কারুশিল্প|कागज़|कागज|शिल्प/giu,reason:'craft material'},
 {id:'graphic-pop',pattern:/\b(?:celebrate|celebration|festival|playful|party|comic|cartoon|toy)\b|উৎসব|খেলনা|त्योहार|खिलौना/giu,reason:'playful subject'},
 {id:'ink-outline',pattern:/\b(?:sketch|draw|drawing|ink|sketchbook|illustration|pen-and-ink)\b|রেখাচিত্র|আঁকা|रेखाचित्र|चित्रकारी/giu,reason:'illustration subject'},
];
export interface PulseFilmDecision {look:PulseFilmLook|'classic';reason:string;matched:number}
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

export function choosePulseFilmLook(scenes:readonly Pick<Scene,'caption'>[],requested:PulseFilmStyle):PulseFilmDecision {
 const style=normalizePulseFilmStyle(requested);
 if(style==='classic')return{look:'classic',reason:'Original PulseCut selected',matched:0};
 if(style!=='auto')return{look:style,reason:'Explicit film style',matched:0};
 // More specific techniques win only from an unambiguous literal cue.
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
 const exact=explicit.filter(([id,pattern])=>filmReference(id)&&scenes.some(scene=>pattern.test(scene.caption)));
 if(exact.length===1)return{look:exact[0][0],reason:'specific technique mentioned in source',matched:1};
 const ranked=signals.map(s=>({...s,count:scenes.reduce((n,scene)=>n+new Set([...scene.caption.matchAll(s.pattern)].map(m=>m[0].toLocaleLowerCase())).size,0)}))
 .sort((a,b)=>b.count-a.count);
 // No style is invented for unknown text or an equal, conflicting choice.
 const first=ranked[0];
 if(!first.count||first.count===ranked[1].count)return{look:'classic',reason:'No unambiguous style signal',matched:0};
 return{look:first.id,reason:first.reason,matched:first.count};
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
function pathStyle(path:VectorPath,look:PulseFilmLook,edge:boolean,texture:boolean):VectorPath {
 // Preserve stored effects/paint stack/clip identities and outline semantics.
 if(path.paintStack||path.liveCompound)return path;
 const params=recipeFor(look);
 const p={...path,fill:paint(path.fill,look),stroke:paint(path.stroke,look),...(path.gradient?{gradient:gradient(path.gradient,look)}:{})};
 if(edge&&params.edge&&path.closed&&path.fill!=='none'&&path.stroke==='none'&&!path.gradient&&path.nodes.length>=3){
   const n=path.nodes, span=Math.min(Math.max(...n.map(x=>x.x))-Math.min(...n.map(x=>x.x)),Math.max(...n.map(x=>x.y))-Math.min(...n.map(x=>x.y)));
   if(span>=35){p.stroke=(filmReference(look)?.family??look)==='technical-sheet'?'#264458':'#272522';p.width=params.edge!;}
 }
 // True native paint-stack textures, not raster filters; original path stays
 // editable. Limit to large closed fills and at most a few per layer.
 if(texture&&params.texture&&params.texture!=='none'&&p.closed&&p.fill!=='none'&&!p.gradient&&p.nodes.length>=3){
  const n=p.nodes;
  const span=Math.min(Math.max(...n.map(x=>x.x))-Math.min(...n.map(x=>x.x)),Math.max(...n.map(x=>x.y))-Math.min(...n.map(x=>x.y)));
  if(span>=130){
   const promoted=promoteVectorPaintStack(p);
   const [fill,...other]=promoted.paintStack;
   return {...p,...promoted,paintStack:[fill,{kind:'pattern',pattern:{type:params.texture,size:params.textureSize??42,angle:params.textureAngle??35,weight:16,foreground:'#292b36',background:'none'},opacity:params.textureOpacity??.12},...other]};
  }
 }
 return p;
}
function ownedLayer(scene:Scene,e:CanvasElement):boolean {
 return e.id.startsWith(scene.id+'-')&&!e.hidden&&!e.locked&&!e.manualAdded&&!e.manualEdit&&!e.manualFields?.length&&!!(e.vectorGraphic||e.vectorForge)&&!(/\b(?:chart|legend|axis|metric|caption|word|label|text)\b/i.test(e.label));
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
 if(!effect||!e.id.startsWith(scene.id+'-')||e.hidden||e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||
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
 return {...e,animation:p.animation,easing:p.easing,animDuration};
}
function restyleLayer(scene:Scene,e:CanvasElement,look:PulseFilmLook):CanvasElement {
 if(!ownedLayer(scene,e))return styleTitle(scene,e,look);
 if(e.vectorGraphic){
  const edge=!(e.fullBleed||e.width>=95&&e.height>=95||/background|sky|ground|terrain|plane/i.test(e.label));
  const graphic:VectorGraphic={...e.vectorGraphic,paths:e.vectorGraphic.paths.map((p,i)=>pathStyle(p,look,edge,i<12))};
  return directStyleEntrance(scene,{...e,vectorGraphic:graphic,imageUrl:e.diagramFit==='fill'?pulseNormalizedVectorDataUrl(graphic):vectorDataUrl(graphic)},look);
 }
 if(e.vectorForge){
  const doc={...e.vectorForge,paths:e.vectorForge.paths.map(p=>({...p,fill:paint(p.fill,look),stroke:paint(p.stroke,look)}))};
  return directStyleEntrance(scene,{...e,vectorForge:doc,imageUrl:vectorUrl(doc)},look);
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
 const look=decision.look;
 let styledLayers=0;
 return {scenes:scenes.map(scene=>{
  if(scene.manualAdded||scene.filmStyle||scene.manualFields?.includes('filmStyle'))return scene;
  // Preserve factual color encodings in quantitative charts and maps.
  if(scene.elements.some(e=>!e.hidden&&(e.type==='chart'||e.geoMotion||e.dataMotion||/(?:donut|line|funnel)-chart/.test(e.type)||/\b(?:chart|legend|axis|choropleth)\b/i.test(e.label))))return scene;
  const elements=scene.elements.map(e=>restyleLayer(scene,e,look));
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
