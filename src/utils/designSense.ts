import type { CanvasElement, Scene, VideoProject } from '../types/studio';
import { markManualFields, markManualSceneFields } from './manualEdit';
export type LayoutIssue = {id:string; sceneId:string; layerId?:string; title:string; detail:string; fix?:Partial<CanvasElement>};
const textLayer=(e:CanvasElement)=>e.type==='heading'||e.type==='body';
const visible=(e:CanvasElement)=>!e.hidden&&e.opacity>0;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const rect=(e:CanvasElement)=>({x:e.x,y:e.y,w:e.width,h:e.height});
const overlap=(a:ReturnType<typeof rect>,b:ReturnType<typeof rect>)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const safeMove=(e:CanvasElement,s:Scene)=>!e.locked&&!e.rotation&&!e.motionTracks&&!e.physicsMotion&&(!e.loopAnimation||e.loopAnimation==='none')&&!s.cameraMotion;
const rgb=(c?:string)=>{if(!c||!/^#[0-9a-f]{6}$/i.test(c))return null;return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)};
export function contrastRatio(a?:string,b?:string){const x=rgb(a),y=rgb(b);if(!x||!y)return null;const lum=(v:number[])=>v[0]*.2126+v[1]*.7152+v[2]*.0722;return (Math.max(lum(x),lum(y))+.05)/(Math.min(lum(x),lum(y))+.05);}
export function reviewScene(s:Scene,p:VideoProject):LayoutIssue[]{
 const issues:LayoutIssue[]=[];const layers=s.elements.filter(visible);const add=(key:string,title:string,detail:string,e?:CanvasElement,fix?:Partial<CanvasElement>)=>issues.push({id:`${s.id}:${e?.id??'scene'}:${key}`,sceneId:s.id,layerId:e?.id,title,detail,fix});
 for(const e of layers){const name=e.label||e.type;const r=rect(e);if(![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.w<=0||r.h<=0)continue;
  if(r.x<0||r.y<0||r.x+r.w>100.001||r.y+r.h>100.001){const candidate={...r,x:clamp(r.x,0,100-r.w),y:clamp(r.y,0,100-r.h)};const can=safeMove(e,s)&&r.w<=100&&r.h<=100&&layers.every(other=>other.id===e.id||overlap(candidate,rect(other))<=overlap(r,rect(other))+.01);add('bounds','Outside canvas',`${name}: base rectangle extends beyond the stage. Intentional cropping may be valid.`,e,can?{x:candidate.x,y:candidate.y}:undefined);}
  if(!textLayer(e))continue;
  if(r.x<4||r.y<4||r.x+r.w>96||r.y+r.h>96)add('margin','Text near edge',`${name}: within 4% of the frame edge. Review platform safe areas.`,e);
  if(e.fontSize<18)add('small','Small text',`${name}: font size ${e.fontSize}px in reference units; check at final output size.`,e);
  if(s.backgroundType==='solid'&&!e.bgColor){const ratio=contrastRatio(e.color,s.backgroundColor);if(ratio!==null&&ratio<4.5)add('contrast','Potential low contrast',`${name}: ${ratio.toFixed(2)}:1 against scene background. Actual contrast depends on layers and styling.`,e);}
  if(p.showCaptions&&s.caption.trim()&&r.y+r.h> (p.captionStyle?.verticalOffsetPct??85)-8&&r.y<(p.captionStyle?.verticalOffsetPct??85)+8)add('caption','Possible caption collision',`${name}: intersects estimated caption band. Review actual caption rendering.`,e);
 }
 const texts=layers.filter(textLayer);for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];const start=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);const end=(e:CanvasElement)=>e.clipWindow?.end??s.duration;if(Math.max(start(a),start(b))>=Math.min(end(a),end(b)))continue;const ar=rect(a),br=rect(b);if(overlap(ar,br)>Math.min(ar.w*ar.h,br.w*br.h)*.12)add(`overlap-${b.id}`,'Possible text overlap',`${a.label||a.type} and ${b.label||b.type} share space and time. Check intended layering.`,a);}
 if(layers.length>9)add('density','Dense composition',`${layers.length} visible layers. Review visual hierarchy.`);
 if(texts.length>=3){const xs=texts.map(e=>e.x).sort((a,b)=>a-b);if(xs.some((x,i)=>i>0&&x-xs[i-1]>.5&&x-xs[i-1]<3))add('alignment','Near-aligned text edges','Some text left edges differ by less than 3% of the frame. Check alignment.');}
 return issues;
}
export const reviewProject=(p:VideoProject)=>p.scenes.flatMap(s=>reviewScene(s,p));
/** Selected fixes are her explicit choice: mark the fixed fields
 * manual so Build Scenes regeneration does not move the layer back
 * out of bounds, while the rest of the layer still refreshes. */
export function applyLayoutFixes(p:VideoProject,ids:string[]):VideoProject{const selected=new Set(ids);return {...p,scenes:p.scenes.map(original=>{let s=original;for(const id of selected){const issue=reviewScene(s,p).find(i=>i.id===id&&i.fix);if(!issue)continue;s={...s,elements:s.elements.map(e=>{if(e.id!==issue.layerId)return e;const patch=Object.fromEntries(Object.entries(issue.fix!).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(e[k as keyof CanvasElement]))) as Partial<CanvasElement>;return markManualFields(e,patch);})};}return s;})};}

import type {VisualStyle} from './chromaCraft';
export interface StyleOptions { colors:boolean; typography:boolean; backgrounds:boolean; captions:boolean; sceneId?:string }
/** Explicit opt-in styling; never modifies geometry, media, animation, or locked layers.
 * Applied style fields are marked manual (field-level) so Build
 * Scenes regeneration keeps her colours/fonts/background while the
 * rest of each layer refreshes. */
export function applyVisualStyle(p:VideoProject,style:VisualStyle,o:StyleOptions):VideoProject {
 const selected=(s:Scene)=>!o.sceneId||s.id===o.sceneId;
 const scenes=p.scenes.map(s=>{if(!selected(s))return s;
  const bgChosen=o.backgrounds&&s.backgroundType==='solid'&&!s.elements.some(e=>e.locked&&!e.hidden);
  const bg=bgChosen?style.background:s.backgroundColor;
  const styled=bgChosen?markManualSceneFields(s,{backgroundColor:bg}):s;
  return {...styled,elements:s.elements.map(e=>{
   if(e.locked||e.hidden||e.type==='image'||e.vectorForge)return e;
   const text=textLayer(e); const patch:Partial<CanvasElement>={};
   if(o.typography&&text&&!e.fontFamily?.startsWith('custom-'))patch.fontFamily=e.type==='heading'?style.headingFont:style.bodyFont;
   if(o.colors){
    if(text){const surface=e.bgColor|| (s.backgroundType==='solid'?bg:undefined); const ratio=contrastRatio(style.foreground,surface);if(ratio!==null&&ratio>=4.5)patch.color=style.foreground;else if(surface){const a=contrastRatio('#FFFFFF',surface),b=contrastRatio('#111111',surface);if(a!==null&&b!==null)patch.color=a>=b?'#FFFFFF':'#111111';}}
    else if(['shape','graphic-shape','vector-icon','pattern-visual'].includes(e.type))patch.color=style.accent;
    else if(['chart','donut-chart','line-chart','funnel-chart','progress-bar','animated-graphic'].includes(e.type)){patch.color=style.accent;patch.secondaryColor=style.secondary;}
   }
   return Object.keys(patch).length?markManualFields(e,patch):e;
  })};});
 const captionStyle=o.captions&&!o.sceneId&&p.captionStyle?{...p.captionStyle,textColor:style.foreground,activeWordColor:style.background,activePillColor:style.accent,keywordColor:style.accent,bgColor:style.background,fontFamily:p.captionStyle.fontFamily.startsWith('custom-')?p.captionStyle.fontFamily:style.bodyFont}:p.captionStyle;
 return {...p,scenes,captionStyle};
}
