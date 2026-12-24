import type { CanvasElement, Scene, VideoProject } from '../types/studio';
import { markManualFields, markManualSceneFields } from './manualEdit';
import { isBackgroundLayer, type AgentElement } from './kinoAgent';
export type LayoutIssue = {id:string; sceneId:string; layerId?:string; title:string; detail:string; fix?:Partial<CanvasElement>};
const textLayer=(e:CanvasElement)=>e.type==='heading'||e.type==='body';
const visible=(e:CanvasElement)=>!e.hidden&&e.opacity>0;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const rect=(e:CanvasElement)=>({x:e.x,y:e.y,w:e.width,h:e.height});
const overlap=(a:ReturnType<typeof rect>,b:ReturnType<typeof rect>)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const safeMove=(e:CanvasElement,s:Scene)=>!e.locked&&!e.rotation&&!e.motionTracks&&!e.physicsMotion&&(!e.loopAnimation||e.loopAnimation==='none')&&!s.cameraMotion;
const rgb=(c?:string)=>{if(!c||!/^#[0-9a-f]{6}$/i.test(c))return null;return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)};
export function contrastRatio(a?:string,b?:string){const x=rgb(a),y=rgb(b);if(!x||!y)return null;const lum=(v:number[])=>v[0]*.2126+v[1]*.7152+v[2]*.0722;return (Math.max(lum(x),lum(y))+.05)/(Math.min(lum(x),lum(y))+.05);}
// Near-white and washed out: bright with almost no colour. The
// spread allowance covers warm paper cream (#F7F1E4), the faded
// wash she rejected, not only neutral white.
const fadedHex=(hex?:string)=>{const m=(hex??'').match(/^#([0-9a-f]{6})$/i);if(!m)return false;const n=parseInt(m[1],16);const ch=[(n>>16)&255,(n>>8)&255,n&255];return Math.max(...ch)>=235&&Math.max(...ch)-Math.min(...ch)<=24;};
const normWords=(s?:string)=>(s??'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean);
export function reviewScene(s:Scene,p:VideoProject):LayoutIssue[]{
 const issues:LayoutIssue[]=[];const layers=s.elements.filter(visible);const add=(key:string,title:string,detail:string,e?:CanvasElement,fix?:Partial<CanvasElement>)=>issues.push({id:`${s.id}:${e?.id??'scene'}:${key}`,sceneId:s.id,layerId:e?.id,title,detail,fix});
 for(const e of layers){const name=e.label||e.type;const r=rect(e);if(![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.w<=0||r.h<=0)continue;
  // Generated architecture (owner verdict 2026-12-24): the background
  // is its own full-bleed still layer and the effect layer over it is
  // deliberately overscanned (103% at -1.5%) so its drift never opens
  // the frame edge. Flagging that overscan in every scene buried the
  // real findings under noise; only wild overscan is a finding.
  const background=isBackgroundLayer(e as unknown as AgentElement);
  const effect=/background effect/i.test(e.label||'');
  const intentionalOverscan=(background||effect)&&r.x>=-5&&r.y>=-5&&r.x+r.w<=105&&r.y+r.h<=105;
  if(!intentionalOverscan&&(r.x<0||r.y<0||r.x+r.w>100.001||r.y+r.h>100.001)){const candidate={...r,x:clamp(r.x,0,100-r.w),y:clamp(r.y,0,100-r.h)};const can=safeMove(e,s)&&r.w<=100&&r.h<=100&&layers.every(other=>other.id===e.id||overlap(candidate,rect(other))<=overlap(r,rect(other))+.01);add('bounds','Outside canvas',`${name}: base rectangle extends beyond the stage. Intentional cropping may be valid.`,e,can?{x:candidate.x,y:candidate.y}:undefined);}
  // A layer whose entrance/clip window starts at or after the scene
  // ends never appears at all — the object she is waiting for is
  // simply not in the video. Her own hand-set timing is her choice.
  const startAt=Math.max(e.delay||0,e.clipWindow?.start??0);const endAt=e.clipWindow?.end??s.duration;
  if(!e.manualAdded&&!e.manualFields?.some(f=>f==='delay'||f==='clipWindow')&&(startAt>=s.duration||endAt<=0||(e.clipWindow&&endAt<=startAt)))add('never-appears','Layer never appears',`${name}: lands at ${startAt.toFixed(1)}s in a ${s.duration}s scene, so it is never on screen.`,e);
  // Landing in the last blink of the scene is barely appearing: the
  // entrance is still running when the cut takes it away.
  else if(!background&&!e.manualAdded&&!e.manualFields?.some(f=>f==='delay'||f==='clipWindow')&&startAt<s.duration&&Math.min(endAt,s.duration)-startAt<.35)add('barely-appears','Layer barely appears',`${name}: lands at ${startAt.toFixed(1)}s in a ${s.duration}s scene, so it flashes and is cut before it can be seen.`,e);
  // Background itself never moves; only the effect layer over it may.
  if(background&&((e.loopAnimation&&e.loopAnimation!=='none')||e.motionTracks||(e.animation&&e.animation!=='fade'&&e.animation!=='none')))add('background-motion','Background moves',`${name}: background layer carries motion. The background stays still; only an effect layer over it may move.`,e);
  // Nor does it leave: a background exit ends on a bare frame at the
  // cut. It holds, still, until the scene changes.
  if(background&&e.exitAnimation&&e.exitAnimation!=='none'&&!e.manualAdded&&!e.manualFields?.includes('exitAnimation'))add('background-exit','Background leaves the frame',`${name}: background carries a ${e.exitAnimation} exit, so the scene ends on a bare frame. The background holds still to the cut.`,e);
  if(!background&&!effect&&!textLayer(e)){
   // Whole frame does not mean the object is full-screen: it needs
   // margin/breathing room inside the frame.
   if(r.w>=92&&r.h>=92)add('object-fullscreen','Object fills the frame',`${name}: object box is ${Math.round(r.w)}x${Math.round(r.h)}% of the frame with no margin. Objects sit inside the frame, not as the frame.`,e);
   // An object under the caption pill is hidden by it while its line
   // is spoken; text already had this check, objects did not.
   const band=p.captionStyle?.verticalOffsetPct??85;
   if(p.showCaptions&&s.caption.trim()&&e.opacity>=.35&&r.y<band+6&&r.y+r.h>band-4&&r.x<85&&r.x+r.w>15)add('caption-object','Object under caption',`${name}: object crosses the caption band and will sit behind the caption pill. Review actual caption rendering.`,e);
  }
  if(!textLayer(e))continue;
  if(r.x<4||r.y<4||r.x+r.w>96||r.y+r.h>96)add('margin','Text near edge',`${name}: within 4% of the frame edge. Review platform safe areas.`,e);
  if(e.fontSize<18)add('small','Small text',`${name}: font size ${e.fontSize}px in reference units; check at final output size.`,e);
  // The stage clips text to its box (overflow hidden, no shrink-to-
  // fit): a long word in a narrow box, or more wrapped lines than
  // the box is tall, is cut off on screen while the line is spoken.
  // Estimate with the renderer's reference frame and average glyph
  // widths, with tolerance so only clear clipping flags. Her own
  // hand-set text, size or box is her choice.
  if(e.text?.trim()&&!e.manualAdded&&!e.manualFields?.some(f=>f==='text'||f==='fontSize'||f==='width'||f==='height')){
   const ref=p.aspectRatio==='9:16'?[680,1209]:p.aspectRatio==='4:5'?[760,950]:p.aspectRatio==='1:1'?[760,760]:[1040,585];
   const boxW=r.w/100*ref[0],boxH=r.h/100*ref[1];
   const charW=e.fontSize*(e.type==='heading'?.55:.5);
   const words=e.text.trim().split(/\s+/);
   const widest=Math.max(...words.map(w=>[...w].length*charW));
   let lines=1,lineW=0;
   for(const w of words){const ww=[...w].length*charW;if(lineW>0&&lineW+charW+ww>boxW){lines++;lineW=ww;}else lineW=lineW?lineW+charW+ww:ww;}
   const needH=lines*e.fontSize*(e.type==='heading'?1.15:1.4);
   if(widest>boxW*1.1||needH>boxH*1.15)add('text-clipped','Typography clipped by its box',`${name}: "${e.text}" needs about ${lines} line${lines>1?'s':''} at this size but its box holds less, so words are cut off on screen. Typography fits its box, or the box grows.`,e);
  }
  // Contrast against the scene ground — a gradient's worst stop is
  // where the words sit unreadable, not only a solid colour. A
  // covering backdrop is the real ground, so the scene colour
  // behind it is not judged.
  if(!e.bgColor&&!layers.some(o=>isBackgroundLayer(o as unknown as AgentElement)&&o.width>=98&&o.height>=98&&o.opacity>=.9)){const grounds=s.backgroundType==='solid'?[s.backgroundColor]:s.backgroundType==='gradient'?(s.backgroundGradient??'').match(/#[0-9a-f]{6}/gi)??[]:[];const ratios=grounds.map(g=>contrastRatio(e.color,g)).filter((v):v is number=>v!==null);const ratio=ratios.length?Math.min(...ratios):null;if(ratio!==null&&ratio<4.5)add('contrast','Potential low contrast',`${name}: ${ratio.toFixed(2)}:1 against scene background. Actual contrast depends on layers and styling.`,e);}
  if(p.showCaptions&&s.caption.trim()&&r.y+r.h> (p.captionStyle?.verticalOffsetPct??85)-8&&r.y<(p.captionStyle?.verticalOffsetPct??85)+8)add('caption','Possible caption collision',`${name}: intersects estimated caption band. Review actual caption rendering.`,e);
  // Typography is a few needed words, never the whole caption put
  // on screen again. Her own hand-written text is her choice.
  const captionWords=normWords(s.caption);const textWords=normWords(e.text);
  if(!e.manualAdded&&!e.manualFields?.includes('text')&&captionWords.length>=4&&textWords.length>=4&&textWords.length>=captionWords.length*.8&&captionWords.join(' ').startsWith(textWords.join(' ')))add('caption-typography','Typography repeats the caption',`${name}: headline carries the whole spoken line. Typography is the few words the line needs, not the caption again.`,e);
  // Even when it is not the caption verbatim, a headline running to
  // a full sentence is not typography — the few needed words are.
  else if(e.type==='heading'&&!e.manualAdded&&!e.manualFields?.includes('text')&&textWords.length>=8)add('long-headline','Headline is a sentence',`${name}: headline runs to ${textWords.length} words. Typography is the few words the line needs, not a sentence on screen.`,e);
 }
 const texts=layers.filter(textLayer);const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;const sameTime=(a:CanvasElement,b:CanvasElement)=>Math.max(startOf(a),startOf(b))<Math.min(endOf(a),endOf(b));
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];if(!sameTime(a,b))continue;const ar=rect(a),br=rect(b);if(overlap(ar,br)>Math.min(ar.w*ar.h,br.w*br.h)*.12)add(`overlap-${b.id}`,'Possible text overlap',`${a.label||a.type} and ${b.label||b.type} share space and time. Check intended layering.`,a);}
 // Eyebrow and headline saying the same words twice ("THE POST
 // OFFICE" over "Post Office") is typography repeating itself, not
 // hierarchy. Her own hand-written text is her choice.
 const bareText=(e:CanvasElement)=>{const w=normWords(e.text);return (w[0]==='the'?w.slice(1):w).join(' ');};
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];const hand=(e:CanvasElement)=>e.manualAdded||e.manualFields?.includes('text');if(hand(a)||hand(b)||!sameTime(a,b))continue;const t=bareText(a);if(t&&t===bareText(b))add(`duplicate-text-${b.id}`,'Typography repeats itself',`${a.label||a.type} and ${b.label||b.type} both say "${a.text}". Eyebrow and headline carry different words, or one of them goes.`,b);}
 // An opaque object sitting on top of the headline hides the words
 // while they are spoken. An object behind the text is design, and
 // a small badge touching a corner is not covering it.
 for(const t of texts){const tr=rect(t);for(const e of layers){if(textLayer(e)||isBackgroundLayer(e as unknown as AgentElement)||/background effect/i.test(e.label||''))continue;if(e.opacity<.85||(e.zIndex??0)<(t.zIndex??0)||!sameTime(e,t))continue;if(e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'))continue;if(overlap(rect(e),tr)>tr.w*tr.h*.35)add(`covers-text-${t.id}`,'Object covers typography',`${e.label||e.type} sits over ${t.label||t.type} and hides its words. Objects and typography share the frame, neither burying the other.`,e);}}
 // Two opaque objects stacked in the same box: the lower one is
 // completely hidden while its line is spoken — a composed scene
 // that reads as one object. A larger scene container behind a
 // smaller object, a translucent overlay, and her own hand-placed
 // stacking are design, not hiding.
 const objects=layers.filter(e=>!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
 for(const lower of objects){const lr=rect(lower);const hand=(e:CanvasElement)=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='zIndex');if(hand(lower))continue;const upper=objects.find(e=>e.id!==lower.id&&!hand(e)&&e.opacity>=.85&&(e.zIndex??0)>(lower.zIndex??0)&&sameTime(e,lower)&&overlap(rect(e),lr)>lr.w*lr.h*.9&&rect(e).w*rect(e).h<=lr.w*lr.h*1.3);if(upper)add(`stacked-${upper.id}`,'Object hidden under another',`${lower.label||lower.type} sits under ${upper.label||upper.type} in the same place, so it is never seen. Composed objects each get their own place in the frame.`,lower);}
 // The background belongs behind everything. An opaque backdrop,
 // scrim or grade sitting above the content hides the scene it was
 // meant to carry — the frame reads blank while the line is spoken.
 // A translucent scrim tinting over the scene is design, and her own
 // hand-stacked layer is her choice.
 for(const e of layers){if(!isBackgroundLayer(e as unknown as AgentElement)||e.opacity<.85)continue;if(e.manualAdded||e.manualFields?.includes('zIndex'))continue;const buried=layers.filter(o=>o.id!==e.id&&!isBackgroundLayer(o as unknown as AgentElement)&&!/background effect/i.test(o.label||'')&&(e.zIndex??0)>(o.zIndex??0)&&sameTime(e,o)&&overlap(rect(e),rect(o))>rect(o).w*rect(o).h*.8);if(buried.length)add('background-covers','Background covers the scene',`${e.label||e.type} sits above ${buried.map(o=>o.label||o.type).join(', ')} and hides it. The background stays behind the objects and typography.`,e);}
 // A spoken line over a bare backdrop is an empty scene: nothing
 // on screen carries the line. Honest typography alone still counts
 // as content; her own hand-added scene is her choice.
 const contentNow=layers.filter(e=>!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
 if(s.caption.trim()&&!s.manualAdded&&contentNow.length===0)add('empty-scene','Empty scene','The line is spoken over a bare background with no object or typography carrying it.');
 // Faded near-white background she rejected on the live build —
 // unless a full-frame backdrop layer covers the scene colour (then
 // it is not what she sees) or the colour is her own hand choice.
 const coveringBackdrop=layers.find(e=>isBackgroundLayer(e as unknown as AgentElement)&&e.width>=98&&e.height>=98&&e.opacity>=.9);
 const backdropCovers=!!coveringBackdrop;
 // A covering backdrop hides the scene colour, but the backdrop
 // itself can be the faded wash: when every fill in its SVG is
 // washed-out cream/near-white, that is what she sees. A backdrop with any
 // designed deep fill, or a photo, is not flagged.
 const washedHex=(hex:string)=>{const n=parseInt(hex.slice(1),16);const ch=[(n>>16)&255,(n>>8)&255,n&255];return Math.max(...ch)>=228&&Math.min(...ch)>=195&&Math.max(...ch)-Math.min(...ch)<=34;};
 const backdropFaded=(()=>{const e=coveringBackdrop;if(!e||e.manualAdded)return false;const url=e.imageUrl??'';if(!url.startsWith('data:image/svg'))return fadedHex(e.bgColor);let svg=url;try{svg=decodeURIComponent(url.slice(url.indexOf(',')+1));}catch{/* keep raw */}const fills=svg.match(/#[0-9a-f]{6}/gi)??[];return fills.length>0&&fills.every(washedHex);})();
 if(!s.manualAdded&&!s.manualFields?.some(f=>f==='backgroundColor'||f==='backgroundGradient')){
  const stops=(s.backgroundGradient??'').match(/#[0-9a-f]{6}/gi)??[];
  const faded=backdropFaded||(!backdropCovers&&(s.backgroundType==='image'?false:s.backgroundType==='gradient'&&stops.length?stops.every(fadedHex):fadedHex(s.backgroundColor)));
  if(faded)add('faded-background','Faded background','Scene background is faded near-white. The background is a designed colour matched to the line, and it stays still.');
 }
 // Many separate object layers are the design now (a composed scene
 // legitimately runs 14-19 elements), so density only flags a runaway
 // count, and background/effect planes never count as clutter.
 const contentLayers=layers.filter(e=>!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
 if(contentLayers.length>24)add('density','Dense composition',`${contentLayers.length} visible content layers. Review visual hierarchy.`);
 if(texts.length>=3){const xs=texts.map(e=>e.x).sort((a,b)=>a-b);if(xs.some((x,i)=>i>0&&x-xs[i-1]>.5&&x-xs[i-1]<3))add('alignment','Near-aligned text edges','Some text left edges differ by less than 3% of the frame. Check alignment.');}
 return issues;
}
export function reviewProject(p:VideoProject):LayoutIssue[]{
 const issues=p.scenes.flatMap(s=>reviewScene(s,p));
 // Repetition across scenes is invisible to a per-scene review, and
 // it is her standing verdict: motion the same in every scene, one
 // transition for the whole video, the same background frame after
 // frame. Each finding attaches to the first affected scene and
 // counts the rest. Her own hand-set motion, transition or
 // background is her choice, and a quiet fade with no loop is
 // stillness a heavy line may need, not a repeated animation.
 const repeat=(key:string,title:string,detail:string,sceneId:string)=>issues.push({id:`${sceneId}:scene:${key}`,sceneId,title,detail});
 const primaries=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const main=objects.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  if(!main||main.manualAdded||main.manualFields?.some(f=>f==='animation'||f==='loopAnimation'||f==='exitAnimation'))return null;
  const sig=`${main.animation||'none'}|${main.loopAnimation||'none'}|${main.exitAnimation||'none'}`;
  return sig==='fade|none|fade-out'||sig==='none|none|none'?null:{sceneId:s.id,sig};
 }).filter((v):v is {sceneId:string;sig:string}=>!!v);
 const motionCounts=new Map<string,{sceneId:string;count:number}>();
 for(const v of primaries){const c=motionCounts.get(v.sig);if(c)c.count++;else motionCounts.set(v.sig,{sceneId:v.sceneId,count:1});}
 for(const [sig,c] of motionCounts)if(c.count>=3&&c.count>=primaries.length*.6)repeat('same-motion','Same motion every scene',`The main object moves the same way (${sig.split('|')[0]} entrance, ${sig.split('|')[1]} loop, ${sig.split('|')[2]} exit) in ${c.count} of ${primaries.length} scenes. Motion changes with the object, the verb and the line, not one animation for the whole video.`,c.sceneId);
 // One varied channel does not hide a frozen one: if the main
 // object enters the same way, floats the same way for the whole
 // scene, or leaves the same way in nearly every scene, that part
 // of the motion she watches is the same motion, whatever the other
 // channels did. Quiet fade in/out and stillness are not a repeated
 // animation, her hand-set channel is her choice, and the
 // full-signature finding above already covers the case where
 // everything repeats together.
 if(!issues.some(i=>i.title==='Same motion every scene')){
  const mains=p.scenes.map(s=>{
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
   const main=objects.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
   return main&&!main.manualAdded?{sceneId:s.id,main}:null;
  }).filter((v):v is {sceneId:string;main:CanvasElement}=>!!v);
  const channels=[
   {key:'same-entrance',title:'Same entrance every scene',field:'animation',quiet:['fade','none'],get:(e:CanvasElement)=>e.animation as string|undefined,detail:(v:string,c:number,n:number)=>`The main object enters with the same ${v} entrance in ${c} of ${n} scenes, even where its living motion differs. An entrance follows the object, the verb and the line, not one arrival for the whole video.`},
   {key:'same-loop',title:'Same living motion every scene',field:'loopAnimation',quiet:['none'],get:(e:CanvasElement)=>e.loopAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`The main object ${v}s the same way for the whole scene in ${c} of ${n} scenes, even where entrances differ. Living motion changes with the object and the line, not one loop for the whole video.`},
   {key:'same-exit',title:'Same exit every scene',field:'exitAnimation',quiet:['fade-out','none'],get:(e:CanvasElement)=>e.exitAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`The main object leaves with the same ${v} exit in ${c} of ${n} scenes, even where its entrance and living motion differ. An exit follows how the line lets the object go, not one departure for the whole video.`},
  ];
  for(const ch of channels){
   const cast=mains.filter(v=>!v.main.manualFields?.includes(ch.field)).map(v=>({sceneId:v.sceneId,value:ch.get(v.main)})).filter((v):v is {sceneId:string;value:string}=>!!v.value&&!ch.quiet.includes(v.value));
   const counts=new Map<string,{sceneId:string;count:number}>();
   for(const v of cast){const c=counts.get(v.value);if(c)c.count++;else counts.set(v.value,{sceneId:v.sceneId,count:1});}
   for(const [value,c] of counts)if(c.count>=4&&c.count>=cast.length*.8)repeat(ch.key,ch.title,ch.detail(value,c.count,cast.length),c.sceneId);
  }
 }
 // One object repeating as the main subject scene after scene,
 // while the lines talk about other things, is her central verdict
 // ("only one illustration in the entire video, repeating every
 // scene"). A hero the line itself keeps naming is story continuity,
 // and her own added object is her choice.
 const subjects=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const main=objects.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  if(!main||main.manualAdded)return null;
  const name=(main.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
  if(!name)return null;
  const head=name.split(/\s+/).pop()??name;
  return {sceneId:s.id,name,named:normWords(s.caption).some(w=>w===head||w===head+'s')};
 }).filter((v):v is {sceneId:string;name:string;named:boolean}=>!!v);
 const subjectCounts=new Map<string,{sceneId:string;count:number;unnamed:number}>();
 for(const v of subjects){const c=subjectCounts.get(v.name);if(c){c.count++;if(!v.named)c.unnamed++;}else subjectCounts.set(v.name,{sceneId:v.sceneId,count:1,unnamed:v.named?0:1});}
 for(const [name,c] of subjectCounts)if(c.count>=3&&c.count>=subjects.length*.6&&c.unnamed>=Math.ceil(c.count/2))repeat('same-object','Same object every scene',`"${name}" is the main object in ${c.count} of ${subjects.length} scenes, and most of those lines never mention it. Each scene shows what its own line is about, composed from that line's things.`,c.sceneId);
 // The same headline word over line after line that never says it
 // is typography picked once and repeated, not the few words each
 // line needs. A word the lines themselves keep naming is the
 // subject returning, and her own hand-written text is her choice.
 const worded=p.scenes.map(s=>{
  const captionWords=normWords(s.caption);
  const seen=new Map<string,{display:string;named:boolean}>();
  for(const e of s.elements){
   if(!visible(e)||e.opacity<.35||!textLayer(e)||e.manualAdded||e.manualFields?.includes('text'))continue;
   const words=normWords(e.text);const bare=(words[0]==='the'?words.slice(1):words);
   if(!bare.length)continue;
   const key=bare.join(' ');
   if(!seen.has(key))seen.set(key,{display:(e.text??'').trim(),named:bare.every(w=>captionWords.some(c=>c===w||c===w+'s'))});
  }
  return {sceneId:s.id,texts:seen};
 }).filter(v=>v.texts.size>0);
 const textCounts=new Map<string,{sceneId:string;display:string;count:number;unnamed:number}>();
 for(const v of worded)for(const [key,t] of v.texts){const c=textCounts.get(key);if(c){c.count++;if(!t.named)c.unnamed++;}else textCounts.set(key,{sceneId:v.sceneId,display:t.display,count:1,unnamed:t.named?0:1});}
 for(const [,c] of textCounts)if(c.count>=3&&c.count>=worded.length*.6&&c.unnamed>=Math.ceil(c.count/2))repeat('same-typography','Same typography every scene',`"${c.display}" is the on-screen typography in ${c.count} of ${worded.length} scenes, and most of those lines never say it. Typography is the few words each line needs, chosen from that line, not one word carried through the video.`,c.sceneId);
 // Varied objects, motion and backgrounds do not hide the same
 // frame: the main object sitting in the identical box, scene after
 // scene, is the repeated shot she rejects even when everything
 // inside the box changed. Near-identical counts — a percent of
 // jitter is not a new framing. Her own hand-placed object is her
 // choice.
 const framed=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const main=objects.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
  if(!main||main.manualAdded||main.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'))return null;
  return {sceneId:s.id,x:main.x,y:main.y,w:main.width,h:main.height};
 }).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number}=>!!v);
 let bestFrame:{sceneId:string;count:number}|null=null;
 for(const seed of framed){const count=framed.filter(v=>Math.abs(v.x-seed.x)<=2&&Math.abs(v.y-seed.y)<=2&&Math.abs(v.w-seed.w)<=4&&Math.abs(v.h-seed.h)<=4).length;if(!bestFrame||count>bestFrame.count)bestFrame={sceneId:seed.sceneId,count};}
 if(bestFrame&&bestFrame.count>=4&&bestFrame.count>=framed.length*.8)repeat('same-framing','Same framing every scene',`The main object sits in the same place at the same size in ${bestFrame.count} of ${framed.length} scenes. Framing and composition change as the meaning develops, not one shot repeated with a different object inside it.`,bestFrame.sceneId);
 const transitions=p.scenes.filter(s=>s.transition&&s.transition!=='cut'&&s.transitionSource!=='manual'&&!s.manualFields?.includes('transition'));
 const transitionCounts=new Map<string,{sceneId:string;count:number}>();
 for(const s of transitions){const c=transitionCounts.get(s.transition);if(c)c.count++;else transitionCounts.set(s.transition,{sceneId:s.id,count:1});}
 for(const [t,c] of transitionCounts)if(c.count>=4&&c.count>=transitions.length*.8)repeat('same-transition','Same transition every scene',`${c.count} of ${transitions.length} scenes change with the same ${t} transition. A transition is chosen for the moment it joins, not applied to every cut.`,c.sceneId);
 const grounds=p.scenes.filter(s=>!s.manualAdded&&!s.manualFields?.some(f=>f==='backgroundColor'||f==='backgroundGradient')).map(s=>({sceneId:s.id,ground:s.backgroundType==='gradient'?(s.backgroundGradient??'').toLowerCase():s.backgroundType==='solid'?s.backgroundColor.toLowerCase():''})).filter(v=>v.ground);
 const groundCounts=new Map<string,{sceneId:string;count:number}>();
 for(const v of grounds){const c=groundCounts.get(v.ground);if(c)c.count++;else groundCounts.set(v.ground,{sceneId:v.sceneId,count:1});}
 for(const [,c] of groundCounts)if(c.count>=5&&c.count>=grounds.length*.8)repeat('same-background','Same background every scene',`${c.count} of ${grounds.length} scenes sit on the identical background. The world stays in family, but the frame changes as the meaning develops.`,c.sceneId);
 return issues;
}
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
