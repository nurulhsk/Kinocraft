import type { CanvasElement, Scene, VideoProject } from '../types/studio';
import { markManualFields, markManualSceneFields } from './manualEdit';
import { isBackgroundLayer, type AgentElement } from './kinoAgent';
import { normalizeTypeMotion } from './typeMotion';
import { getTransitionDuration, normalizeTransitionType } from './transitions';
export type LayoutIssue = {id:string; sceneId:string; layerId?:string; title:string; detail:string; fix?:Partial<CanvasElement>};
const textLayer=(e:CanvasElement)=>e.type==='heading'||e.type==='body';
const visible=(e:CanvasElement)=>!e.hidden&&e.opacity>0;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));
const rect=(e:CanvasElement)=>({x:e.x,y:e.y,w:e.width,h:e.height});
// The box she sees is the axis-aligned bounds around the rotated
// layer, in stage percent. Rotation happens in pixel space, where
// x-percent and y-percent are different lengths, so the width is
// computed in height-normalised units (x scaled by the stage
// aspect) and converted back — the same judgement the hand tools
// and the agent already make. Judging the unrotated box instead
// missed a bar turned upright and cropped by the frame, and
// flagged a bar whose raw box spilled right while every visible
// corner sat inside.
const aspectOf=(p:VideoProject)=>p.aspectRatio==='9:16'?9/16:p.aspectRatio==='4:5'?4/5:p.aspectRatio==='1:1'?1:16/9;
const visualRect=(e:CanvasElement,p:VideoProject)=>{
 const rot=e.rotation??0;if(!rot)return rect(e);
 const a=aspectOf(p),rad=rot*Math.PI/180,cos=Math.abs(Math.cos(rad)),sin=Math.abs(Math.sin(rad));
 const w=(e.width*a*cos+e.height*sin)/a,h=e.width*a*sin+e.height*cos;
 return {x:e.x+e.width/2-w/2,y:e.y+e.height/2-h/2,w,h};
};
// Size eligibility is the extent she sees: a long thin subject
// turned diagonal (a mast, a bridge, a branch) spans both axes on
// screen though its raw box is narrow on one, so judging the raw
// box alone read it as a small accent and skipped it. Either box
// reaching the floor counts, so no layer that counted before
// stops counting when it is turned upright instead.
const extentAtLeast=(e:CanvasElement,p:VideoProject,w:number,h:number)=>{const r=visualRect(e,p);return (e.width>=w&&e.height>=h)||(r.w>=w&&r.h>=h);};
// Cast rank and comparable size are the extent she sees too: a
// diagonal companion spanning both axes was ranked below a smaller
// plain extra and read as a small accent beside the main object,
// so its fixed slot and fixed scale went unreported while the same
// companion drawn plain earned both findings. Either box's area
// counts, so no layer drops in rank when it is turned.
const extentArea=(e:CanvasElement,p:VideoProject)=>{const r=visualRect(e,p);return Math.max(e.width*e.height,r.w*r.h);};
// Where the composition sits in the frame is where its visible
// boxes sit: two upright bars are a thin column in the centre on
// screen though their raw boxes form a wide band across the
// middle, and a subject turned upright reaches the upper frame
// though its raw box sits low. Judging raw bounds read the column
// as a band, flagged the reaching subject as sitting low, and
// missed content whose visible box sits low while its raw box
// starts in the upper half.
const contentBounds=(layers:CanvasElement[],p:VideoProject)=>{const rs=layers.map(e=>visualRect(e,p));const minX=Math.min(...rs.map(r=>r.x)),maxX=Math.max(...rs.map(r=>r.x+r.w)),minY=Math.min(...rs.map(r=>r.y)),maxY=Math.max(...rs.map(r=>r.y+r.h));return {minX,maxX,minY,maxY,spanX:maxX-minX,spanY:maxY-minY};};
// Covering exclusion stays the raw full-frame box (or a rotated
// rectangle truly containing every frame corner): a huge diagonal
// object's bounding box can span the frame while its corners leave
// the frame bare, and it is still cast, not background.
const coveringExtent=(e:CanvasElement,p:VideoProject)=>(e.width>=98&&e.height>=98)||coversFrame(e,p);
// Covering is the rotated rectangle itself containing every frame
// corner, not its bounding box spanning the frame: a diamond's
// box can span the frame while its corners leave the frame
// corners bare.
const coversFrame=(e:CanvasElement,p:VideoProject)=>{
 const a=aspectOf(p),rad=(e.rotation??0)*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
 const cx=(e.x+e.width/2)*a,cy=e.y+e.height/2,hx=e.width*a/2,hy=e.height/2;
 return [[0,0],[100*a,0],[0,100],[100*a,100]].every(([x,y])=>{const dx=x-cx,dy=y-cy;return Math.abs(dx*cos+dy*sin)<=hx+.001&&Math.abs(-dx*sin+dy*cos)<=hy+.001;});
};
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
 for(const e of layers){const name=e.label||e.type;const raw=rect(e);const r=visualRect(e,p);if(![raw.x,raw.y,raw.w,raw.h].every(Number.isFinite)||raw.w<=0||raw.h<=0)continue;
  // Generated architecture (owner verdict 2026-12-24): the background
  // is its own full-bleed still layer and the effect layer over it is
  // deliberately overscanned (103% at -1.5%) so its drift never opens
  // the frame edge. Flagging that overscan in every scene buried the
  // real findings under noise; only wild overscan is a finding.
  const background=isBackgroundLayer(e as unknown as AgentElement);
  const effect=/background effect/i.test(e.label||'');
  // A backdrop whose visible box covers the whole frame is
  // full-bleed by design, however far its overscan runs — a
  // rotated backdrop is scaled up precisely so its corners stay
  // covered. The effect layer keeps its small overscan allowance;
  // wild effect overscan is still a finding.
  const intentionalOverscan=(background&&coversFrame(e,p))||(effect&&r.x>=-5&&r.y>=-5&&r.x+r.w<=105&&r.y+r.h<=105);
  if(!intentionalOverscan&&(r.x<0||r.y<0||r.x+r.w>100.001||r.y+r.h>100.001)){const candidate={...r,x:clamp(r.x,0,100-r.w),y:clamp(r.y,0,100-r.h)};const can=safeMove(e,s)&&r.w<=100&&r.h<=100&&layers.every(other=>other.id===e.id||overlap(candidate,visualRect(other,p))<=overlap(r,visualRect(other,p))+.01);add('bounds','Outside canvas',`${name}: visible box extends beyond the stage. Intentional cropping may be valid.`,e,can?{x:candidate.x,y:candidate.y}:undefined);}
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
   const boxW=raw.w/100*ref[0],boxH=raw.h/100*ref[1];
   const charW=e.fontSize*(e.type==='heading'?.55:.5);
   const words=e.text.trim().split(/\s+/);
   const widest=Math.max(...words.map(w=>[...w].length*charW));
   let lines=1,lineW=0;
   for(const w of words){const ww=[...w].length*charW;if(lineW>0&&lineW+charW+ww>boxW){lines++;lineW=ww;}else lineW=lineW?lineW+charW+ww:ww;}
   const needH=lines*e.fontSize*(e.type==='heading'?1.15:1.4);
   if(widest>boxW*1.1||needH>boxH*1.15)add('text-clipped','Typography clipped by its box',`${name}: "${e.text}" needs about ${lines} line${lines>1?'s':''} at this size but its box holds less, so words are cut off on screen. Typography fits its box, or the box grows.`,e);
  }
  // Contrast against the real ground — a gradient's worst stop is
  // where the words sit unreadable, not only a solid colour. A
  // covering backdrop behind the words is the real ground, so its
  // own known fills are judged instead of the scene colour behind
  // it; a photo backdrop or a mixed-fill backdrop whose readable
  // region the words may sit on is not judged, because the region
  // is unknown. A heading/body bgColor is a surface channel, not a
  // pill the renderer draws behind the words, so it never exempts
  // them. Translucent words blend toward the ground, so the ratio
  // is the blended colour's, not the standing colour's.
  {
   const channels=(hex?:string)=>{const m=(hex??'').match(/^#([0-9a-f]{6})$/i);if(!m)return null;const n=parseInt(m[1],16);return [(n>>16)&255,(n>>8)&255,n&255];};
   const effective=(ground:string)=>{const fg=channels(e.color),bg=channels(ground);if(!fg||!bg)return null;const a=clamp(e.opacity,0,1);const blended='#'+fg.map((v,i)=>Math.round(v*a+bg[i]*(1-a)).toString(16).padStart(2,'0')).join('');return contrastRatio(blended,ground);};
   const backdrop=layers.find(o=>o.id!==e.id&&isBackgroundLayer(o as unknown as AgentElement)&&coversFrame(o,p)&&o.opacity>=.9&&Math.max(startAt,Math.max(o.delay||0,o.clipWindow?.start??0))<Math.min(endAt,o.clipWindow?.end??s.duration));
   // A backdrop stacked over the words already buries them; that
   // finding says it, contrast against a hidden ground does not.
   if(backdrop&&(backdrop.zIndex??0)>(e.zIndex??0)){/* buried, said above */}
   else if(backdrop){
    let grounds:string[]=[];
    const url=backdrop.imageUrl??'';
    if(url.startsWith('data:image/svg')){let svg=url;try{svg=decodeURIComponent(url.slice(url.indexOf(',')+1));}catch{/* keep raw */}grounds=svg.match(/#[0-9a-f]{6}/gi)??[];}
    else if(channels(backdrop.bgColor))grounds=[backdrop.bgColor!];
    const ratios=grounds.map(effective).filter((v):v is number=>v!==null);
    // Every known fill unreadable: wherever the words sit on this
    // backdrop they do not read. One readable fill may be the
    // region under them, so a mixed backdrop is not judged.
    if(ratios.length&&ratios.every(r=>r<4.5))add('contrast','Potential low contrast',`${name}: at best ${Math.max(...ratios).toFixed(2)}:1 against the backdrop ground behind it. Typography reads against the ground it actually sits on, not the scene colour hidden behind the backdrop.`,e);
   }else{
    const grounds=s.backgroundType==='solid'?[s.backgroundColor]:s.backgroundType==='gradient'?(s.backgroundGradient??'').match(/#[0-9a-f]{6}/gi)??[]:[];
    const ratios=grounds.map(effective).filter((v):v is number=>v!==null);
    const ratio=ratios.length?Math.min(...ratios):null;
    if(ratio!==null&&ratio<4.5)add('contrast','Potential low contrast',`${name}: ${ratio.toFixed(2)}:1 against scene background. Actual contrast depends on layers and styling.`,e);
   }
  }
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
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];if(!sameTime(a,b))continue;const ar=visualRect(a,p),br=visualRect(b,p);if(overlap(ar,br)>Math.min(ar.w*ar.h,br.w*br.h)*.12)add(`overlap-${b.id}`,'Possible text overlap',`${a.label||a.type} and ${b.label||b.type} share space and time. Check intended layering.`,a);}
 // Eyebrow and headline saying the same words twice ("THE POST
 // OFFICE" over "Post Office") is typography repeating itself, not
 // hierarchy. Her own hand-written text is her choice.
 const bareText=(e:CanvasElement)=>{const w=normWords(e.text);return (w[0]==='the'?w.slice(1):w).join(' ');};
 for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],b=texts[j];const hand=(e:CanvasElement)=>e.manualAdded||e.manualFields?.includes('text');if(hand(a)||hand(b)||!sameTime(a,b))continue;const t=bareText(a);if(t&&t===bareText(b))add(`duplicate-text-${b.id}`,'Typography repeats itself',`${a.label||a.type} and ${b.label||b.type} both say "${a.text}". Eyebrow and headline carry different words, or one of them goes.`,b);}
 // An opaque object sitting on top of the headline hides the words
 // while they are spoken. An object behind the text is design, and
 // a small badge touching a corner is not covering it.
 for(const t of texts){const tr=visualRect(t,p);for(const e of layers){if(textLayer(e)||isBackgroundLayer(e as unknown as AgentElement)||/background effect/i.test(e.label||''))continue;if(e.opacity<.85||(e.zIndex??0)<(t.zIndex??0)||!sameTime(e,t))continue;if(e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'))continue;if(overlap(visualRect(e,p),tr)>tr.w*tr.h*.35)add(`covers-text-${t.id}`,'Object covers typography',`${e.label||e.type} sits over ${t.label||t.type} and hides its words. Objects and typography share the frame, neither burying the other.`,e);}}
 // Two opaque objects stacked in the same box: the lower one is
 // completely hidden while its line is spoken — a composed scene
 // that reads as one object. A larger scene container behind a
 // smaller object, a translucent overlay, and her own hand-placed
 // stacking are design, not hiding.
 const objects=layers.filter(e=>!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
 for(const lower of objects){const lr=visualRect(lower,p);const hand=(e:CanvasElement)=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='zIndex');if(hand(lower))continue;const upper=objects.find(e=>e.id!==lower.id&&!hand(e)&&e.opacity>=.85&&(e.zIndex??0)>(lower.zIndex??0)&&sameTime(e,lower)&&overlap(visualRect(e,p),lr)>lr.w*lr.h*.9&&visualRect(e,p).w*visualRect(e,p).h<=lr.w*lr.h*1.3);if(upper)add(`stacked-${upper.id}`,'Object hidden under another',`${lower.label||lower.type} sits under ${upper.label||upper.type} in the same place, so it is never seen. Composed objects each get their own place in the frame.`,lower);}
 // The background belongs behind everything. An opaque backdrop,
 // scrim or grade sitting above the content hides the scene it was
 // meant to carry — the frame reads blank while the line is spoken.
 // A translucent scrim tinting over the scene is design, and her own
 // hand-stacked layer is her choice.
 for(const e of layers){if(!isBackgroundLayer(e as unknown as AgentElement)||e.opacity<.85)continue;if(e.manualAdded||e.manualFields?.includes('zIndex'))continue;const buried=layers.filter(o=>o.id!==e.id&&!isBackgroundLayer(o as unknown as AgentElement)&&!/background effect/i.test(o.label||'')&&(e.zIndex??0)>(o.zIndex??0)&&sameTime(e,o)&&overlap(visualRect(e,p),visualRect(o,p))>visualRect(o,p).w*visualRect(o,p).h*.8);if(buried.length)add('background-covers','Background covers the scene',`${e.label||e.type} sits above ${buried.map(o=>o.label||o.type).join(', ')} and hides it. The background stays behind the objects and typography.`,e);}
 // A spoken line over a bare backdrop is an empty scene: nothing
 // on screen carries the line. Honest typography alone still counts
 // as content; her own hand-added scene is her choice.
 const contentNow=layers.filter(e=>!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
 if(s.caption.trim()&&!s.manualAdded&&contentNow.length===0)add('empty-scene','Empty scene','The line is spoken over a bare background with no object or typography carrying it.');
 // Content can be present and still not be seen: a subject or
 // headline generated at a ghost opacity reads as a bare backdrop
 // while its line is spoken, and every other check treats it as
 // content because it exists. Effect, setting and grade planes are
 // faint by design, a named ghost/memory/reflection is a meaning,
 // a watermark or badge is meant to sit back, and her own hand-set
 // opacity is her choice.
 const faint=contentNow.filter(e=>e.opacity<.3&&!e.manualAdded&&!e.manualFields?.includes('opacity')&&!/setting|environment|paper grain|foreground frame|midground|grade|scrim|glow|ghost|memory|dream|reflection|shadow|watermark|badge/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
 if(s.caption.trim()&&!s.manualAdded&&faint.length)add('faint-content','Content too faint to see',`${faint.map(e=>`${e.label||e.type} at ${Math.round(e.opacity*100)}% opacity`).join(', ')}: too faint to carry the line, so the scene reads as a bare background while it is spoken. The subject and its typography are seen clearly; only effect and setting planes sit back.`,faint[0]);
 // A scene can be composed and still open or close on nothing:
 // the first object landing well after the line starts leaves a
 // bare backdrop while she is already speaking, and every layer
 // leaving long before the cut leaves a bare tail — the frame-0
 // and last-frame emptiness of the played proof. Earned
 // typography early carries the opening while an object arrives
 // on its word, one holding layer carries the ending, setting
 // planes are not content, a layer that never or barely appears
 // is already said above, and her own hand timing is her choice.
 if(s.caption.trim()&&!s.manualAdded&&s.duration>=2.5){
  const bookend=layers.filter(e=>e.opacity>=.35&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
  const handTimed=(e:CanvasElement)=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow');
  if(bookend.length){
   const first=bookend.reduce((a,e)=>startOf(e)<startOf(a)?e:a);
   const last=bookend.reduce((a,e)=>endOf(e)>endOf(a)?e:a);
   if(!handTimed(first)&&startOf(first)>Math.max(.9,s.duration*.2)&&startOf(first)<=s.duration-.35)add('starts-empty','Scene starts empty',`Nothing carries the line until ${startOf(first).toFixed(1)}s of this ${s.duration}s scene, so it opens on a bare background while the line is already being spoken. The subject establishes early, or earned typography carries the opening until its word.`);
   if(!handTimed(last)&&endOf(last)>0&&s.duration-endOf(last)>Math.max(.6,s.duration*.12))add('ends-empty','Scene ends empty',`Every object and typography layer has left by ${endOf(last).toFixed(1)}s of this ${s.duration}s scene, so it ends on a bare background before the cut. Content holds to the cut, or leaves as the line lets it go.`);
  }
 }
 // A composed scene dumped in one instant has no word-level life:
 // every object is already there before its word is spoken, and the
 // scene never evolves inside the line. Objects arrive on the words
 // that call them. A short fragment line, a brief scene, setting
 // planes and her own hand timing are not a dump.
 const arrivals=layers.filter(e=>!textLayer(e)&&e.opacity>=.35&&extentAtLeast(e,p,12,12)&&!extentAtLeast(e,p,98,98)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&!e.manualAdded&&!e.manualFields?.some(f=>f==='delay'||f==='clipWindow'));
 if(!s.manualAdded&&s.duration>=3&&normWords(s.caption).length>=7&&arrivals.length>=3){
  const starts=arrivals.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0)).sort((a,b)=>a-b);
  let cluster=0,clusterAt=0;
  for(const t of starts){const n=starts.filter(v=>v>=t&&v-t<=.2).length;if(n>cluster){cluster=n;clusterAt=t;}}
  if(cluster>=3&&cluster>=arrivals.length*.75)add('all-at-once','All layers arrive at once',`${cluster} of ${arrivals.length} objects land together at ${clusterAt.toFixed(1)}s while the line is still being spoken. Each object arrives on the word that calls it, so the scene evolves inside the line instead of appearing whole.`);
 }
 // Faded near-white background she rejected on the live build —
 // unless a full-frame backdrop layer covers the scene colour (then
 // it is not what she sees) or the colour is her own hand choice.
 const coveringBackdrop=layers.find(e=>isBackgroundLayer(e as unknown as AgentElement)&&coversFrame(e,p)&&e.opacity>=.9);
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
 if(texts.length>=3){const xs=texts.map(e=>visualRect(e,p).x).sort((a,b)=>a-b);if(xs.some((x,i)=>i>0&&x-xs[i-1]>.5&&x-xs[i-1]<3))add('alignment','Near-aligned text edges','Some text left edges differ by less than 3% of the frame. Check alignment.');}
 return issues;
}
// An alignment template does not need the whole cast on the line:
// three comparable objects strung centre-to-centre, or typography
// strung with two of them, is the same choreography when the rest of
// the cast sits off the line — judging only the whole cast lets one
// off-line object hide the line in every scene. The subset itself
// must share the screen; layers outside it neither make nor break
// the line. Callers pass only generated layers, so her hand-placed
// cast never forms the subset.
const lineSubset=(fixed:CanvasElement[],pool:CanvasElement[],need:number,duration:number)=>{
 const found={row:false,column:false,diagonal:false};
 const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
 const endOf=(e:CanvasElement)=>e.clipWindow?.end??duration;
 const judge=(layers:CanvasElement[])=>{
  if(Math.max(...layers.map(startOf))>=Math.min(...layers.map(endOf)))return;
  const cx=layers.map(e=>e.x+e.width/2),cy=layers.map(e=>e.y+e.height/2);
  const rangeX=Math.max(...cx)-Math.min(...cx),rangeY=Math.max(...cy)-Math.min(...cy);
  if(rangeY<=4&&rangeX>=40)found.row=true;
  if(rangeX<=4&&rangeY>=40)found.column=true;
  const order=cx.map((x,i)=>i).sort((a,b)=>cx[a]-cx[b]);
  const x0=cx[order[0]],x1=cx[order[order.length-1]],y0=cy[order[0]],y1=cy[order[order.length-1]];
  const slope=rangeX>0?(y1-y0)/rangeX:0;
  if(rangeX>=40&&rangeY>=35&&Math.abs(slope)>=.45&&Math.abs(slope)<=1.8&&cx.every((x,i)=>Math.abs(cy[i]-(y0+slope*(x-x0)))<=4))found.diagonal=true;
 };
 const walk=(from:number,picked:CanvasElement[])=>{
  if(found.row&&found.column&&found.diagonal)return;
  if(picked.length===need){judge([...fixed,...picked]);return;}
  for(let i=from;i<=pool.length-(need-picked.length);i++)walk(i+1,[...picked,pool[i]]);
 };
 walk(0,[]);
 return found;
};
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
  const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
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
   const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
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
 // Varied objects, entrances and backgrounds do not hide a video
 // where nothing lives: the main object arriving and then sitting
 // frozen for the whole scene, scene after scene, is her "no
 // animation at all, no motion at all" verdict. A quiet fade was
 // excluded above as stillness a heavy line may need, so a grief
 // or fear line is not counted, and her hand-set motion is her
 // choice. An object carried by motion tracks or physics is
 // moving even without a loop.
 const stillWords=new Set(['died','death','dead','grief','grieving','mourn','mourning','funeral','afraid','fear','feared','terrified','sorrow','wept','cried','tears','grave','widow','orphan']);
 const living=p.scenes.map(s=>{
  if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
  const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
  if(!main||main.manualAdded||main.manualFields?.some(f=>f==='loopAnimation'||f==='animation'||f==='motionTracks'))return null;
  return {sceneId:s.id,still:(!main.loopAnimation||main.loopAnimation==='none')&&!main.motionTracks&&!main.physicsMotion};
 }).filter((v):v is {sceneId:string;still:boolean}=>!!v);
 const frozen=living.filter(v=>v.still);
 if(frozen.length>=5&&frozen.length>=living.length*.8)repeat('no-living-motion','No living motion in any scene',`The main object sits frozen after it arrives in ${frozen.length} of ${living.length} scenes, even where objects and entrances vary. Objects live inside the scene — a gentle motion that belongs to what they are — not a still picture held until the cut.`,frozen[0].sceneId);
 // Varied entrance, loop and exit channels do not hide a
 // metronome: the main object arriving in the same duration,
 // living at the same speed and leaving in the same duration in
 // scene after scene moves at one tempo whatever it is — a heavy
 // thing and a light thing keeping identical time is the same
 // motion she watches, cast in different directions. Near-
 // identical counts, a frame or two of shade is not a new tempo.
 // Grief or fear lines may hold one quiet tempo, a frozen object
 // has no tempo to judge, her hand-set tempo is her choice, and
 // the full-signature finding above already covers motion that
 // repeats in channel and tempo together.
 if(!issues.some(i=>i.title==='Same motion every scene')){
  const tempos=p.scenes.map(s=>{
   if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
   if(!main||main.manualAdded||main.manualFields?.some(f=>f==='animDuration'||f==='loopSpeed'||f==='exitDuration'))return null;
   if((!main.loopAnimation||main.loopAnimation==='none')&&(!main.animation||main.animation==='fade'||main.animation==='none'))return null;
   return {sceneId:s.id,anim:main.animDuration??.55,speed:main.loopSpeed??1,exit:main.exitDuration??.45};
  }).filter((v):v is {sceneId:string;anim:number;speed:number;exit:number}=>!!v);
  let bestTempo:{sceneId:string;count:number;anim:number;speed:number;exit:number}|null=null;
  for(const seed of tempos){const count=tempos.filter(v=>Math.abs(v.anim-seed.anim)<=.03&&Math.abs(v.speed-seed.speed)<=.03&&Math.abs(v.exit-seed.exit)<=.03).length;if(!bestTempo||count>bestTempo.count)bestTempo={sceneId:seed.sceneId,count,anim:seed.anim,speed:seed.speed,exit:seed.exit};}
  if(bestTempo&&bestTempo.count>=5&&bestTempo.count>=tempos.length*.8)repeat('same-motion-tempo','Same motion tempo every scene',`The main object arrives in ${bestTempo.anim.toFixed(2)}s, lives at ${bestTempo.speed.toFixed(2)}x speed and leaves in ${bestTempo.exit.toFixed(2)}s in ${bestTempo.count} of ${tempos.length} scenes, even where the entrance, loop and exit differ. Motion tempo follows what the object is and what the line feels — heavy things settle slowly, light things move quickly — not one metronome for the whole video.`,bestTempo.sceneId);
 }
 // One object repeating as the main subject scene after scene,
 // while the lines talk about other things, is her central verdict
 // ("only one illustration in the entire video, repeating every
 // scene"). A hero the line itself keeps naming is story continuity,
 // and her own added object is her choice.
 const subjects=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
  if(!main||main.manualAdded)return null;
  const name=(main.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
  if(!name)return null;
  const head=name.split(/\s+/).pop()??name;
  return {sceneId:s.id,name,named:normWords(s.caption).some(w=>w===head||w===head+'s')};
 }).filter((v):v is {sceneId:string;name:string;named:boolean}=>!!v);
 const subjectCounts=new Map<string,{sceneId:string;count:number;unnamed:number}>();
 for(const v of subjects){const c=subjectCounts.get(v.name);if(c){c.count++;if(!v.named)c.unnamed++;}else subjectCounts.set(v.name,{sceneId:v.sceneId,count:1,unnamed:v.named?0:1});}
 for(const [name,c] of subjectCounts)if(c.count>=3&&c.count>=subjects.length*.6&&c.unnamed>=Math.ceil(c.count/2))repeat('same-object','Same object every scene',`"${name}" is the main object in ${c.count} of ${subjects.length} scenes, and most of those lines never mention it. Each scene shows what its own line is about, composed from that line's things.`,c.sceneId);
 // Varied subjects do not hide a one-object video: when nearly
 // every long line that joins several things is carried by a single
 // object (plus typography), the composed scene she asked for —
 // many separate layers arriving on their words — never happens,
 // whatever the one object is. A fragment line, a brief honest
 // single subject, composed multi-object scenes and her own added
 // object or scene are not this finding.
 const composed=p.scenes.map(s=>{
  if(s.manualAdded)return null;
  const words=normWords(s.caption);
  if(words.length<7)return null;
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
  if(!objects.length||objects.some(e=>e.manualAdded))return null;
  return {sceneId:s.id,count:objects.length,joined:/\band\b|,|\+/i.test(s.caption)||words.length>=11};
 }).filter((v):v is {sceneId:string;count:number;joined:boolean}=>!!v);
 const single=composed.filter(v=>v.count===1);
 if(single.length>=5&&single.length>=composed.length*.8&&single.filter(v=>v.joined).length>=Math.ceil(single.length/2))repeat('one-object-every-scene','Only one object every scene',`${single.length} of ${composed.length} long scenes are carried by a single object, even where the line joins several things. A scene composes the things its line names as separate layers arriving on their words — one object with typography is not the whole video.`,single[0].sceneId);
 // Varied objects do not hide a fixed cast size: exactly the same
 // number of objects in scene after scene, whether the line is a
 // three-word fragment or a long line joining many things, is a
 // template composition — how many objects a scene carries depends
 // on that scene's caption. Lines of similar length composing a
 // similar cast, a count that follows the line, and her own added
 // object or scene are not this finding. One object everywhere is
 // the finding above, not this one.
 {
  const sized=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   if(objects.length<2||objects.some(e=>e.manualAdded))return null;
   return {sceneId:s.id,count:objects.length,words:normWords(s.caption).length};
  }).filter((v):v is {sceneId:string;count:number;words:number}=>!!v);
  const counts=new Map<number,{sceneId:string;count:number;minWords:number;maxWords:number}>();
  for(const v of sized){const c=counts.get(v.count);if(c){c.count++;c.minWords=Math.min(c.minWords,v.words);c.maxWords=Math.max(c.maxWords,v.words);}else counts.set(v.count,{sceneId:v.sceneId,count:1,minWords:v.words,maxWords:v.words});}
  for(const [n,c] of counts)if(c.count>=5&&c.count>=sized.length*.8&&c.minWords<=6&&c.maxWords>=11)repeat('same-object-count','Same number of objects every scene',`${c.count} of ${sized.length} scenes carry exactly ${n} objects, from a ${c.minWords}-word fragment to a ${c.maxWords}-word line joining many things. How many objects a scene composes depends on its own caption — a fixed cast size is a template, not composition.`,c.sceneId);
 }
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
 // Varied headline words do not hide typography in every scene:
 // when nearly every scene that already composes its objects also
 // carries a headline, the type is a template layer, not the few
 // words a line needs — she said typography only when needed, and
 // objects must be used. Dropping the headline for an eyebrow or
 // kicker in every scene is the same template in smaller type, so
 // those count too; a reality marker eyebrow (IF, EXAMPLE, AS IF…)
 // is needed type that keeps a supposed thing from reading as
 // present fact, and comparison side labels are the diagram, not
 // typography over it. A scene with no object to carry the line,
 // a question or figure line whose type is the point, sparse
 // earned headlines and her own hand-written text are not this.
 const realityMarker=new Set(['if','as if','example','imagined','dreamed','hoped','supposed','planned','expected','promised','awaited','to come','tomorrow','never','in the story','on paper','maybe','pretended','former','wondered','asked','feared','wanted','claimed','sought','remembered','reported','believed','seemed','needed']);
 const typed=p.scenes.map(s=>{
  if(s.manualAdded||/[?0-9]/.test(s.caption))return null;
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
  if(!objects.length||objects.some(e=>e.manualAdded))return null;
  const heads=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&normWords(e.text).length>0&&(e.type==='heading'||(e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&!realityMarker.has(normWords(e.text).join(' ')))));
  if(heads.some(e=>e.manualAdded||e.manualFields?.includes('text')))return null;
  return {sceneId:s.id,head:heads.length>0};
 }).filter((v):v is {sceneId:string;head:boolean}=>!!v);
 const headed=typed.filter(v=>v.head);
 if(headed.length>=5&&headed.length>=typed.length*.8)repeat('typography-every-scene','Typography in every scene',`${headed.length} of ${typed.length} scenes that already show their objects also carry a headline or eyebrow. Typography is put only when a line needs it — a number, a question, a name — not as a layer in every scene over objects that already say it.`,headed[0].sceneId);
 // Varied objects, motion and backgrounds do not hide the same
 // frame: the main object sitting in the identical box, scene after
 // scene, is the repeated shot she rejects even when everything
 // inside the box changed. Near-identical counts — a percent of
 // jitter is not a new framing. Her own hand-placed object is her
 // choice.
 const framed=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
  if(!main||main.manualAdded||main.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'))return null;
  return {sceneId:s.id,...visualRect(main,p)};
 }).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number}=>!!v);
 let bestFrame:{sceneId:string;count:number}|null=null;
 for(const seed of framed){const count=framed.filter(v=>Math.abs(v.x-seed.x)<=2&&Math.abs(v.y-seed.y)<=2&&Math.abs(v.w-seed.w)<=4&&Math.abs(v.h-seed.h)<=4).length;if(!bestFrame||count>bestFrame.count)bestFrame={sceneId:seed.sceneId,count};}
 if(bestFrame&&bestFrame.count>=4&&bestFrame.count>=framed.length*.8)repeat('same-framing','Same framing every scene',`The main object sits in the same place at the same size in ${bestFrame.count} of ${framed.length} scenes. Framing and composition change as the meaning develops, not one shot repeated with a different object inside it.`,bestFrame.sceneId);
 // Varied placement does not hide a fixed subject scale either:
 // different main objects — a boat, a lighthouse, a market — all
 // drawn at the identical size, scene after scene, is one template
 // box moved around the frame, however the composition travels.
 // The same recurring subject keeping its scale is consistency, a
 // setting plane is the ground, a full-frame object is already
 // said per scene, the identical box is already said above, and
 // her own hand-sized object is her choice.
 if(!issues.some(i=>i.title==='Same framing every scene')){
  const scaled=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,12,10)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   const main=objects.sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
   if(!main||main.manualAdded||main.manualFields?.some(f=>f==='width'||f==='height'))return null;
   return {sceneId:s.id,...visualRect(main,p),name:(main.label||'').replace(/^director (subject|relation) visual:\s*/i,'').trim().toLowerCase()};
  }).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number;name:string}=>!!v);
  let bestScale:{sceneId:string;count:number;w:number;h:number}|null=null;
  for(const seed of scaled){
   const matching=scaled.filter(v=>Math.abs(v.w-seed.w)<=2&&Math.abs(v.h-seed.h)<=2);
   const names=new Set(matching.map(v=>v.name).filter(Boolean));
   const travels=Math.max(...matching.map(v=>v.x))-Math.min(...matching.map(v=>v.x))>6||Math.max(...matching.map(v=>v.y))-Math.min(...matching.map(v=>v.y))>6;
   if(names.size>=3&&travels&&(!bestScale||matching.length>bestScale.count))bestScale={sceneId:matching[0].sceneId,count:matching.length,w:seed.w,h:seed.h};
  }
  if(bestScale&&bestScale.count>=5&&bestScale.count>=scaled.length*.8)repeat('same-main-scale','Same main-object scale every scene',`Different main objects are drawn at the same ${Math.round(bestScale.w)} by ${Math.round(bestScale.h)} scale in ${bestScale.count} of ${scaled.length} scenes, wherever they sit in the frame. An object is sized as what it is and what its line earns — a lighthouse and a basket do not arrive in one template box.`,bestScale.sceneId);
 }
 // A varied main-object scale does not hide a fixed companion
 // scale either: different companion objects — a river, ships,
 // stalls — all drawn at the identical size, scene after scene, is
 // one template box for the supporting cast, however the subject
 // and the placement travel. The same recurring companion keeping
 // its scale is consistency, a setting plane is the ground, a
 // small accent beside a large subject is not the companion scale,
 // the identical companion box is already said by companion
 // framing below, and her own hand-sized companion is her choice.
 {
  const scaled=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];const companion=objects[1];
   if(!main||!companion||!extentAtLeast(companion,p,12,10)||extentArea(companion,p)<extentArea(main,p)*.25||companion.manualAdded||companion.manualFields?.some(f=>f==='width'||f==='height'))return null;
   return {sceneId:s.id,...visualRect(companion,p),name:(companion.label||'').replace(/^director (subject|relation) visual:\s*/i,'').trim().toLowerCase()};
  }).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number;name:string}=>!!v);
  let bestScale:{sceneId:string;count:number;w:number;h:number}|null=null;
  for(const seed of scaled){
   const matching=scaled.filter(v=>Math.abs(v.w-seed.w)<=2&&Math.abs(v.h-seed.h)<=2);
   const names=new Set(matching.map(v=>v.name).filter(Boolean));
   const travels=Math.max(...matching.map(v=>v.x))-Math.min(...matching.map(v=>v.x))>6||Math.max(...matching.map(v=>v.y))-Math.min(...matching.map(v=>v.y))>6;
   if(names.size>=3&&travels&&(!bestScale||matching.length>bestScale.count))bestScale={sceneId:matching[0].sceneId,count:matching.length,w:seed.w,h:seed.h};
  }
  if(bestScale&&bestScale.count>=5&&bestScale.count>=scaled.length*.8)repeat('same-companion-scale','Same companion scale every scene',`Different companion objects are drawn at the same ${Math.round(bestScale.w)} by ${Math.round(bestScale.h)} scale in ${bestScale.count} of ${scaled.length} scenes, wherever they sit in the frame. Every composed object is sized as what it is and what its line earns — the supporting cast does not arrive in one template box beside a varied subject.`,bestScale.sceneId);
 }
 // Varied headline words do not hide a fixed type template: the
 // headline sitting in the identical box at the identical size in
 // scene after scene is the same frame with different words poured
 // in, whatever the objects and motion did. A varied headline does
 // not hide it either when the eyebrow or kicker above it keeps
 // the identical box and size — the same template in smaller type.
 // Nor when the support line under a varied headline keeps the
 // identical box and size scene after scene: varied words in one
 // fixed support slot are still a template. Comparison side labels,
 // folios and narration context are the diagram or the caption, not
 // support typography, so only support-labelled body text counts.
 // Near-identical counts — a percent of jitter is not a new
 // placement. Her own hand-placed type is her choice, a reality
 // marker eyebrow is needed type in a steady place, and the same
 // words repeated everywhere are already said above.
 if(!issues.some(i=>i.title==='Same typography every scene')){
  const typeChannels=[
   {key:'same-typography-framing',title:'Same typography framing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-framing',title:'Same eyebrow framing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-framing',title:'Same support-text framing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of typeChannels){
   if(ch.noun!=='headline'&&issues.some(i=>i.title==='Same typography framing every scene'||i.title==='Same eyebrow framing every scene'))break;
   const typeFramed=p.scenes.map(s=>{
    const head=ch.pick(s);
    if(!head||head.manualAdded||head.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'||f==='fontSize'))return null;
    return {sceneId:s.id,...visualRect(head,p),size:head.fontSize};
   }).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number;size:number}=>!!v);
   let bestTypeFrame:{sceneId:string;count:number}|null=null;
   for(const seed of typeFramed){const count=typeFramed.filter(v=>Math.abs(v.x-seed.x)<=2&&Math.abs(v.y-seed.y)<=2&&Math.abs(v.w-seed.w)<=4&&Math.abs(v.h-seed.h)<=4&&Math.abs(v.size-seed.size)<=2).length;if(!bestTypeFrame||count>bestTypeFrame.count)bestTypeFrame={sceneId:seed.sceneId,count};}
   if(bestTypeFrame&&bestTypeFrame.count>=4&&bestTypeFrame.count>=typeFramed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits in the same place at the same size in ${bestTypeFrame.count} of ${typeFramed.length} scenes, even where its words change. Typography placement and scale follow the line and the composition, not one fixed box poured with different words.`,bestTypeFrame.sceneId);
  }
 }
 // Varied typography words and placement do not hide a fixed type
 // reveal: the headline entering with the identical type effect and
 // split in scene after scene is the same motion she watches, cast
 // in words instead of objects — generation casts type motion by
 // the line's emotion and nature, so a lockstep reveal is a
 // template, not a reading of the line. A varied headline does not
 // hide it either when the eyebrow above it, or the support line
 // under it, keeps the identical reveal. A quiet fade is not a
 // repeated animation, a counter on a figure is the number doing
 // its job, a reality marker eyebrow is needed type, and her own
 // hand-set or added type motion is her choice.
 {
  const typeMotionChannels=[
   {key:'same-typography-motion',title:'Same typography motion every scene',tempoKey:'same-typography-motion-tempo',tempoTitle:'Same typography motion tempo every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-motion',title:'Same eyebrow motion every scene',tempoKey:'same-eyebrow-motion-tempo',tempoTitle:'Same eyebrow motion tempo every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-motion',title:'Same support-text motion every scene',tempoKey:'same-support-text-motion-tempo',tempoTitle:'Same support-text motion tempo every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of typeMotionChannels){
   if(ch.noun!=='headline'&&issues.some(i=>i.title==='Same typography motion every scene'||i.title==='Same eyebrow motion every scene'))break;
   const cast=p.scenes.map(s=>{
    const head=ch.pick(s);
    if(!head||head.manualAdded||head.manualFields?.includes('typeMotion'))return null;
    const motion=normalizeTypeMotion(head.typeMotion);
    if(!motion||motion.effect==='fade')return null;
    if(motion.effect==='counter'&&/\d/.test(head.text??''))return null;
    return {sceneId:s.id,sig:`${motion.effect}|${motion.split}|${motion.reverse?'reverse':'forward'}`};
   }).filter((v):v is {sceneId:string;sig:string}=>!!v);
   const counts=new Map<string,{sceneId:string;count:number}>();
   for(const v of cast){const c=counts.get(v.sig);if(c)c.count++;else counts.set(v.sig,{sceneId:v.sceneId,count:1});}
   for(const [sig,c] of counts)if(c.count>=4&&c.count>=cast.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} reveals with the same ${sig.split('|')[0]} type motion (${sig.split('|')[1]} split) in ${c.count} of ${cast.length} scenes, even where its words and placement change. Typography motion follows what the line feels and means, not one reveal poured over every scene.`,c.sceneId);
  }
  // Varied type effects do not hide a metronome either: the
  // headline, eyebrow or support line revealing in the same
  // duration, with the same stagger and the same travel distance
  // in scene after scene keeps one clock whatever effect it
  // wears. Near-identical counts — a frame or two of shade is
  // not a new tempo. Grief or fear lines may hold one quiet
  // tempo, and a lockstep effect above is already said once.
  if(!issues.some(i=>typeMotionChannels.some(ch=>i.title===ch.title))){
   for(const ch of typeMotionChannels){
    if(ch.noun!=='headline'&&issues.some(i=>i.title==='Same typography motion tempo every scene'||i.title==='Same eyebrow motion tempo every scene'))break;
    const tempos=p.scenes.map(s=>{
     if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
     const head=ch.pick(s);
     if(!head||head.manualAdded||head.manualFields?.includes('typeMotion'))return null;
     const motion=normalizeTypeMotion(head.typeMotion);
     if(!motion||motion.effect==='fade')return null;
     if(motion.effect==='counter'&&/\d/.test(head.text??''))return null;
     return {sceneId:s.id,duration:motion.duration,stagger:motion.stagger,distance:motion.distance};
    }).filter((v):v is {sceneId:string;duration:number;stagger:number;distance:number}=>!!v);
    let bestTempo:{sceneId:string;count:number;duration:number;stagger:number;distance:number}|null=null;
    for(const seed of tempos){const count=tempos.filter(v=>Math.abs(v.duration-seed.duration)<=.03&&Math.abs(v.stagger-seed.stagger)<=.01&&Math.abs(v.distance-seed.distance)<=3).length;if(!bestTempo||count>bestTempo.count)bestTempo={sceneId:seed.sceneId,count,duration:seed.duration,stagger:seed.stagger,distance:seed.distance};}
    if(bestTempo&&bestTempo.count>=5&&bestTempo.count>=tempos.length*.8)repeat(ch.tempoKey,ch.tempoTitle,`The ${ch.noun} reveals in ${bestTempo.duration.toFixed(2)}s with ${bestTempo.stagger.toFixed(3)}s stagger over ${Math.round(bestTempo.distance)} distance in ${bestTempo.count} of ${tempos.length} scenes, even where its effect, words and placement change. Typography motion runs at the tempo of what the line feels and means, not one clock for every reveal.`,bestTempo.sceneId);
   }
  }
 }
 // Varied typography words, placement, effect and tempo do not
 // hide a fixed type schedule either: the headline landing at the
 // identical instant in scene after scene, across fragment and
 // long lines in scenes of very different durations, arrives on a
 // template clock, not on the spoken word that calls it — object
 // arrival timing above cannot see it because it only judged
 // objects. A word-timed headline does not hide it either when
 // the eyebrow above it, or the support line under it, keeps the
 // identical landing instant. Similar-length lines in
 // similar-duration scenes may establish type at a similar moment,
 // grief or fear lines may hold one quiet arrival, a reality
 // marker eyebrow is needed type, and her own hand-timed or added
 // typography is her choice.
 {
  const arrivalChannels=[
   {key:'same-typography-arrival-timing',title:'Same typography arrival timing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-arrival-timing',title:'Same eyebrow arrival timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-arrival-timing',title:'Same support-text arrival timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of arrivalChannels){
   if(ch.noun!=='headline'&&issues.some(i=>arrivalChannels.some(c=>i.title===c.title)))break;
   const arrivals=p.scenes.map(s=>{
    if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const head=ch.pick(s);
    if(!head||head.manualAdded||head.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    return {sceneId:s.id,at:Math.max(head.delay||0,head.clipWindow?.start??0),words:normWords(s.caption).length,duration:s.duration};
   }).filter((v):v is {sceneId:string;at:number;words:number;duration:number}=>!!v);
   let bestArrival:{sceneId:string;count:number;at:number;minWords:number;maxWords:number;minDuration:number;maxDuration:number}|null=null;
   for(const seed of arrivals){
    const matching=arrivals.filter(v=>Math.abs(v.at-seed.at)<=.06);
    if(!bestArrival||matching.length>bestArrival.count)bestArrival={sceneId:matching[0].sceneId,count:matching.length,at:seed.at,minWords:Math.min(...matching.map(v=>v.words)),maxWords:Math.max(...matching.map(v=>v.words)),minDuration:Math.min(...matching.map(v=>v.duration)),maxDuration:Math.max(...matching.map(v=>v.duration))};
   }
   if(bestArrival&&bestArrival.count>=5&&bestArrival.count>=arrivals.length*.8&&((bestArrival.minWords<=6&&bestArrival.maxWords>=11)||bestArrival.maxDuration-bestArrival.minDuration>=2))repeat(ch.key,ch.title,`The ${ch.noun} lands at ${bestArrival.at.toFixed(2)}s in ${bestArrival.count} of ${arrivals.length} scenes, across lines and scene durations that differ widely, even where its words, placement and reveal change. Typography lands on the spoken word that calls it, so the scene evolves with the line — a fixed arrival clock is a template, not word-level timing.`,bestArrival.sceneId);
  }
 }
 // Varied typography arrivals do not hide a fixed type departure
 // either: the headline leaving at the identical instant in scene
 // after scene, across fragment and long lines in scenes of very
 // different durations, goes on a template clock, not as the
 // spoken line lets it go — object departure timing cannot see it
 // because it only judged objects, and type arrival timing cannot
 // see it because the words landed on their cues. A headline
 // leaving with its line does not hide it either when the eyebrow
 // above it, or the support line under it, keeps the identical
 // leaving instant. Holding to the cut is the resting choice and
 // is not a departure, a barely-there flash has no departure to
 // judge, similar-length lines in similar-duration scenes may let
 // type go together, grief or fear lines may hold one quiet
 // departure, a reality marker eyebrow is needed type, and her
 // own hand-timed or added typography is her choice.
 {
  const departureChannels=[
   {key:'same-typography-departure-timing',title:'Same typography departure timing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-departure-timing',title:'Same eyebrow departure timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-departure-timing',title:'Same support-text departure timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of departureChannels){
   if(ch.noun!=='headline'&&issues.some(i=>departureChannels.some(c=>i.title===c.title)))break;
   const departures=p.scenes.map(s=>{
    if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const head=ch.pick(s);
    if(!head||head.manualAdded||head.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const end=Math.min(head.clipWindow?.end??s.duration,s.duration);
    const at=end<=s.duration-.35&&end>Math.max(head.delay||0,head.clipWindow?.start??0)+.35?end:null;
    return {sceneId:s.id,at,words:normWords(s.caption).length,duration:s.duration};
   }).filter((v):v is {sceneId:string;at:number|null;words:number;duration:number}=>!!v);
   let bestDeparture:{sceneId:string;count:number;at:number;minWords:number;maxWords:number;minDuration:number;maxDuration:number}|null=null;
   for(const seed of departures){
    const seedAt=seed.at;
    if(seedAt===null)continue;
    const matching=departures.filter(v=>v.at!==null&&Math.abs(v.at-seedAt)<=.06);
    if(!bestDeparture||matching.length>bestDeparture.count)bestDeparture={sceneId:matching[0].sceneId,count:matching.length,at:seedAt,minWords:Math.min(...matching.map(v=>v.words)),maxWords:Math.max(...matching.map(v=>v.words)),minDuration:Math.min(...matching.map(v=>v.duration)),maxDuration:Math.max(...matching.map(v=>v.duration))};
   }
   if(bestDeparture&&bestDeparture.count>=5&&bestDeparture.count>=departures.length*.8&&((bestDeparture.minWords<=6&&bestDeparture.maxWords>=11)||bestDeparture.maxDuration-bestDeparture.minDuration>=2))repeat(ch.key,ch.title,`The ${ch.noun} leaves at ${bestDeparture.at.toFixed(2)}s in ${bestDeparture.count} of ${departures.length} scenes, across lines and scene durations that differ widely, even where its words, placement, reveal and arrival change. Typography holds while its line still needs it and leaves as the line lets it go — a fixed departure clock is a template, not word-level timing.`,bestDeparture.sceneId);
  }
 }
 // Varied type arrivals and departures do not hide a fixed type
 // dwell either: the headline landing on its word and leaving at a
 // different instant in every scene, yet staying on screen for the
 // identical span each time across fragment and long lines, is
 // shown for a template duration, not for as long as its line
 // needs it — arrival timing cannot see it because the landing
 // moved, and departure timing cannot see it because the leaving
 // moved with it. A headline held as long as its line needs does
 // not hide it either when the eyebrow above it, or the support
 // line under it, keeps the identical screen time. Holding to the
 // cut is the resting choice and has no dwell to judge, a
 // barely-there flash neither, similar-length lines in
 // similar-duration scenes may show type for a similar span, grief
 // or fear lines may hold one quiet dwell, a reality marker
 // eyebrow is needed type, her own hand-timed or added typography
 // is her choice, and a fixed arrival or departure clock on the
 // same channel already says the schedule.
 {
  const dwellChannels=[
   {key:'same-typography-dwell',title:'Same typography screen time every scene',noun:'headline',said:['Same typography arrival timing every scene','Same typography departure timing every scene'],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-dwell',title:'Same eyebrow screen time every scene',noun:'eyebrow',said:['Same eyebrow arrival timing every scene','Same eyebrow departure timing every scene'],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-dwell',title:'Same support-text screen time every scene',noun:'support line',said:['Same support-text arrival timing every scene','Same support-text departure timing every scene'],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of dwellChannels){
   if(ch.noun!=='headline'&&issues.some(i=>dwellChannels.some(c=>i.title===c.title)))break;
   if(issues.some(i=>ch.said.includes(i.title)))continue;
   const dwells=p.scenes.map(s=>{
    if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const head=ch.pick(s);
    if(!head||head.manualAdded||head.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const start=Math.max(head.delay||0,head.clipWindow?.start??0);
    const end=Math.min(head.clipWindow?.end??s.duration,s.duration);
    const dwell=end<=s.duration-.35&&end-start>.35?end-start:null;
    return {sceneId:s.id,dwell,words:normWords(s.caption).length,duration:s.duration};
   }).filter((v):v is {sceneId:string;dwell:number|null;words:number;duration:number}=>!!v);
   let bestDwell:{sceneId:string;count:number;dwell:number;minWords:number;maxWords:number;minDuration:number;maxDuration:number}|null=null;
   for(const seed of dwells){
    const seedDwell=seed.dwell;
    if(seedDwell===null)continue;
    const matching=dwells.filter(v=>v.dwell!==null&&Math.abs(v.dwell-seedDwell)<=.06);
    if(!bestDwell||matching.length>bestDwell.count)bestDwell={sceneId:matching[0].sceneId,count:matching.length,dwell:seedDwell,minWords:Math.min(...matching.map(v=>v.words)),maxWords:Math.max(...matching.map(v=>v.words)),minDuration:Math.min(...matching.map(v=>v.duration)),maxDuration:Math.max(...matching.map(v=>v.duration))};
   }
   if(bestDwell&&bestDwell.count>=5&&bestDwell.count>=dwells.length*.8&&((bestDwell.minWords<=6&&bestDwell.maxWords>=11)||bestDwell.maxDuration-bestDwell.minDuration>=2))repeat(ch.key,ch.title,`The ${ch.noun} stays on screen for the same ${bestDwell.dwell.toFixed(2)}s in ${bestDwell.count} of ${dwells.length} scenes, across lines and scene durations that differ widely, even where its words, placement, reveal, arrival and departure change. Typography is shown for as long as its line needs it — one fixed screen time is a template, not word-level timing.`,bestDwell.sceneId);
  }
 }
 // A varied main object does not hide a lockstep cast behind it:
 // the companion object entering, living, leaving and sitting in
 // the identical box scene after scene is the same motion and the
 // same shot for half the frame, whatever the subject did. Quiet
 // stillness and setting planes are not a repeated animation, and
 // her hand-set companion is her choice.
 const companions=p.scenes.map(s=>{
  const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
  const companion=objects[1];
  return companion&&!companion.manualAdded?{sceneId:s.id,companion}:null;
 }).filter((v):v is {sceneId:string;companion:CanvasElement}=>!!v);
 if(companions.length>=4){
  const sigOf=(e:CanvasElement)=>`${e.animation||'none'}|${e.loopAnimation||'none'}|${e.exitAnimation||'none'}`;
  const sigCast=companions.filter(v=>!v.companion.manualFields?.some(f=>f==='animation'||f==='loopAnimation'||f==='exitAnimation')).map(v=>({sceneId:v.sceneId,sig:sigOf(v.companion)})).filter(v=>v.sig!=='fade|none|fade-out'&&v.sig!=='none|none|none');
  const sigCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of sigCast){const c=sigCounts.get(v.sig);if(c)c.count++;else sigCounts.set(v.sig,{sceneId:v.sceneId,count:1});}
  let companionMotion=false;
  for(const [sig,c] of sigCounts)if(c.count>=4&&c.count>=sigCast.length*.8){companionMotion=true;repeat('same-companion-motion','Same companion motion every scene',`The companion object moves the same way (${sig.split('|')[0]} entrance, ${sig.split('|')[1]} loop, ${sig.split('|')[2]} exit) in ${c.count} of ${sigCast.length} scenes, even where the main object differs. Every object in the composed scene moves as what it is, not one cast choreography behind a varied subject.`,c.sceneId);}
  if(!companionMotion){
   const channels=[
    {key:'same-companion-entrance',title:'Same companion entrance every scene',field:'animation',quiet:['fade','none'],get:(e:CanvasElement)=>e.animation as string|undefined,detail:(v:string,c:number,n:number)=>`The companion object enters with the same ${v} entrance in ${c} of ${n} scenes, even where the main object differs. Each composed object arrives as its own line calls it.`},
    {key:'same-companion-loop',title:'Same companion living motion every scene',field:'loopAnimation',quiet:['none'],get:(e:CanvasElement)=>e.loopAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`The companion object ${v}s the same way for the whole scene in ${c} of ${n} scenes, even where the main object differs. Living motion belongs to each object, not one loop for the supporting cast.`},
    {key:'same-companion-exit',title:'Same companion exit every scene',field:'exitAnimation',quiet:['fade-out','none'],get:(e:CanvasElement)=>e.exitAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`The companion object leaves with the same ${v} exit in ${c} of ${n} scenes, even where the main object differs. Each object leaves as its line lets it go.`},
   ];
   for(const ch of channels){
    const cast=companions.filter(v=>!v.companion.manualFields?.includes(ch.field)).map(v=>({sceneId:v.sceneId,value:ch.get(v.companion)})).filter((v):v is {sceneId:string;value:string}=>!!v.value&&!ch.quiet.includes(v.value));
    const counts=new Map<string,{sceneId:string;count:number}>();
    for(const v of cast){const c=counts.get(v.value);if(c)c.count++;else counts.set(v.value,{sceneId:v.sceneId,count:1});}
    for(const [value,c] of counts)if(c.count>=4&&c.count>=cast.length*.8)repeat(ch.key,ch.title,ch.detail(value,c.count,cast.length),c.sceneId);
   }
  }
  const placed=companions.filter(v=>!v.companion.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'));
  let bestCompanionFrame:{sceneId:string;count:number}|null=null;
  for(const seed of placed){const e=seed.companion;const count=placed.filter(v=>Math.abs(v.companion.x-e.x)<=2&&Math.abs(v.companion.y-e.y)<=2&&Math.abs(v.companion.width-e.width)<=4&&Math.abs(v.companion.height-e.height)<=4).length;if(!bestCompanionFrame||count>bestCompanionFrame.count)bestCompanionFrame={sceneId:seed.sceneId,count};}
  if(bestCompanionFrame&&bestCompanionFrame.count>=4&&bestCompanionFrame.count>=placed.length*.8)repeat('same-companion-framing','Same companion framing every scene',`The companion object sits in the same place at the same size in ${bestCompanionFrame.count} of ${placed.length} scenes, even where the main object is framed differently. The whole composition changes with the line, not only the subject inside a fixed arrangement.`,bestCompanionFrame.sceneId);
  // Varied companion channels do not hide a metronome either: the
  // companion arriving in the same duration, living at the same
  // speed and leaving in the same duration in scene after scene
  // keeps one tempo whatever it is, even where the main object's
  // tempo follows its line. Near-identical counts, a frame or two
  // of shade is not a new tempo. Grief or fear lines may hold one
  // quiet tempo, a frozen companion has no tempo to judge, her
  // hand-set tempo is her choice, and the companion-motion finding
  // above already covers channels repeating together.
  if(!issues.some(i=>i.title==='Same companion motion every scene')){
   const captionOf=new Map(p.scenes.map(s=>[s.id,s.caption]));
   const tempos=companions.filter(v=>!normWords(captionOf.get(v.sceneId)).some(w=>stillWords.has(w))&&!v.companion.manualFields?.some(f=>f==='animDuration'||f==='loopSpeed'||f==='exitDuration')&&!((!v.companion.loopAnimation||v.companion.loopAnimation==='none')&&(!v.companion.animation||v.companion.animation==='fade'||v.companion.animation==='none'))).map(v=>({sceneId:v.sceneId,anim:v.companion.animDuration??.55,speed:v.companion.loopSpeed??1,exit:v.companion.exitDuration??.45}));
   let bestTempo:{sceneId:string;count:number;anim:number;speed:number;exit:number}|null=null;
   for(const seed of tempos){const count=tempos.filter(v=>Math.abs(v.anim-seed.anim)<=.03&&Math.abs(v.speed-seed.speed)<=.03&&Math.abs(v.exit-seed.exit)<=.03).length;if(!bestTempo||count>bestTempo.count)bestTempo={sceneId:seed.sceneId,count,anim:seed.anim,speed:seed.speed,exit:seed.exit};}
   if(bestTempo&&bestTempo.count>=5&&bestTempo.count>=tempos.length*.8)repeat('same-companion-motion-tempo','Same companion motion tempo every scene',`The companion object arrives in ${bestTempo.anim.toFixed(2)}s, lives at ${bestTempo.speed.toFixed(2)}x speed and leaves in ${bestTempo.exit.toFixed(2)}s in ${bestTempo.count} of ${tempos.length} scenes, even where its entrance, loop and exit differ. Every object in the composed scene moves at the tempo of what it is and what the line feels, not one metronome for the supporting cast.`,bestTempo.sceneId);
  }
 }
 // A varied main object does not hide the same companion carried
 // through the whole video: one unnamed object beside every subject
 // is the repeating illustration in the supporting cast, whatever
 // the subject, motion and framing did. A companion the lines keep
 // naming is story continuity, and her own added companion is her
 // choice (already excluded from the cast above).
 {
  const captionOf=new Map(p.scenes.map(s=>[s.id,s.caption]));
  const cast=companions.map(v=>{
   const name=(v.companion.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
   if(!name)return null;
   const head=name.split(/\s+/).pop()??name;
   return {sceneId:v.sceneId,name,named:normWords(captionOf.get(v.sceneId)).some(w=>w===head||w===head+'s')};
  }).filter((v):v is {sceneId:string;name:string;named:boolean}=>!!v);
  const counts=new Map<string,{sceneId:string;count:number;unnamed:number}>();
  for(const v of cast){const c=counts.get(v.name);if(c){c.count++;if(!v.named)c.unnamed++;}else counts.set(v.name,{sceneId:v.sceneId,count:1,unnamed:v.named?0:1});}
  for(const [name,c] of counts)if(c.count>=3&&c.count>=cast.length*.6&&c.unnamed>=Math.ceil(c.count/2))repeat('same-companion-object','Same companion object every scene',`"${name}" is the companion object in ${c.count} of ${cast.length} scenes, and most of those lines never mention it. Each scene composes the things its own line names — a varied subject beside the same unnamed object is still one illustration repeating through the video.`,c.sceneId);
 }
 // Varied main and companion objects do not hide the same extra
 // object carried through the whole video either: one unnamed
 // object beyond the companion in scene after scene is still the
 // repeating illustration, whatever the first two objects did. An
 // extra object the lines keep naming is story continuity, and her
 // own added extra object is her choice.
 {
  const extraCast=p.scenes.map(s=>{
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const seen=new Map<string,boolean>();
   for(const e of objects.slice(2)){
    if(e.manualAdded)continue;
    const name=(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
    if(!name||seen.has(name))continue;
    const head=name.split(/\s+/).pop()??name;
    seen.set(name,normWords(s.caption).some(w=>w===head||w===head+'s'));
   }
   return seen.size?{sceneId:s.id,names:seen}:null;
  }).filter((v):v is {sceneId:string;names:Map<string,boolean>}=>!!v);
  const counts=new Map<string,{sceneId:string;count:number;unnamed:number}>();
  for(const v of extraCast)for(const [name,named] of v.names){const c=counts.get(name);if(c){c.count++;if(!named)c.unnamed++;}else counts.set(name,{sceneId:v.sceneId,count:1,unnamed:named?0:1});}
  for(const [name,c] of counts)if(c.count>=3&&c.count>=extraCast.length*.6&&c.unnamed>=Math.ceil(c.count/2))repeat('same-extra-object','Same extra object every scene',`"${name}" is an extra object in ${c.count} of ${extraCast.length} scenes with extra objects, and most of those lines never mention it. Each scene composes the things its own line names — a varied subject and companion beside the same unnamed extra object is still one illustration repeating through the video.`,c.sceneId);
 }
 // Rank does not hide the repeating illustration either: the same
 // unnamed object can sit as companion in half the scenes and as an
 // extra object in the rest, staying under both rank thresholds
 // while still appearing through the whole video. Count identity
 // across the whole cast, whatever size rank it held in a scene.
 // An object the lines keep naming is story continuity, her own
 // added object is her choice, and a rank finding that already
 // names the object says it once.
 {
  const cast=p.scenes.map(s=>{
   const seen=new Map<string,boolean>();
   for(const e of s.elements){
    if(!visible(e)||e.opacity<.35||!extentAtLeast(e,p,8,8)||coveringExtent(e,p)||textLayer(e)||isBackgroundLayer(e as unknown as AgentElement)||/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')||e.manualAdded)continue;
    const name=(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
    if(!name||seen.has(name))continue;
    const head=name.split(/\s+/).pop()??name;
    seen.set(name,normWords(s.caption).some(w=>w===head||w===head+'s'));
   }
   return seen.size?{sceneId:s.id,names:seen}:null;
  }).filter((v):v is {sceneId:string;names:Map<string,boolean>}=>!!v);
  const counts=new Map<string,{sceneId:string;count:number;unnamed:number}>();
  for(const v of cast)for(const [name,named] of v.names){const c=counts.get(name);if(c){c.count++;if(!named)c.unnamed++;}else counts.set(name,{sceneId:v.sceneId,count:1,unnamed:named?0:1});}
  for(const [name,c] of counts)if(c.count>=3&&c.count>=cast.length*.6&&c.unnamed>=Math.ceil(c.count/2)&&!issues.some(i=>i.detail.startsWith(`"${name}" is `)))repeat('same-unnamed-object','Same unnamed object through the video',`"${name}" appears as an object in ${c.count} of ${cast.length} scenes, changing cast rank between them, and most of those lines never mention it. Each scene composes the things its own line names — the same unnamed illustration carried through the video is still one object repeating, wherever it sits in the cast.`,c.sceneId);
 }
 // A living main object does not hide a frozen supporting cast:
 // the companion arriving with a varied entrance and then sitting
 // still for the whole scene, scene after scene, is half the
 // composed frame with no animation at all — the lockstep checks
 // above exclude quiet stillness, so varied entrances walked past
 // them. Grief or fear lines may hold stillness, her hand-set
 // companion is her choice, and when the main object is frozen
 // too the finding above already says it once.
 if(!issues.some(i=>i.title==='No living motion in any scene')){
  const captionOf=new Map(p.scenes.map(s=>[s.id,s.caption]));
  const cast=companions.filter(v=>!normWords(captionOf.get(v.sceneId)).some(w=>stillWords.has(w))&&!v.companion.manualFields?.some(f=>f==='loopAnimation'||f==='animation'||f==='motionTracks')).map(v=>({sceneId:v.sceneId,still:(!v.companion.loopAnimation||v.companion.loopAnimation==='none')&&!v.companion.motionTracks&&!v.companion.physicsMotion}));
  const frozenCast=cast.filter(v=>v.still);
  if(frozenCast.length>=5&&frozenCast.length>=cast.length*.8)repeat('no-companion-living-motion','No companion living motion in any scene',`The companion object sits frozen after it arrives in ${frozenCast.length} of ${cast.length} scenes, even where the main object lives and entrances vary. Every object in the composed scene lives inside it — a gentle motion that belongs to what it is — not a still picture beside a moving subject.`,frozenCast[0].sceneId);
 }
 // Living main and companion objects do not hide a frozen rest of
 // the cast: when every object beyond the companion arrives and
 // then sits still for the whole scene, scene after scene, the
 // composed frame still carries a still picture in every scene —
 // the checks above only judged the first two objects. One living
 // extra object carries its scene, grief or fear lines may hold
 // stillness, her hand-set or own added extra objects are her
 // choice, and a frozen main or companion is already said above.
 if(!issues.some(i=>i.title==='No living motion in any scene'||i.title==='No companion living motion in any scene')){
  const extraCast=p.scenes.map(s=>{
   if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const extras=objects.slice(2).filter(e=>!e.manualAdded&&!e.manualFields?.some(f=>f==='loopAnimation'||f==='animation'||f==='motionTracks'));
   if(!extras.length)return null;
   return {sceneId:s.id,still:extras.every(e=>(!e.loopAnimation||e.loopAnimation==='none')&&!e.motionTracks&&!e.physicsMotion)};
  }).filter((v):v is {sceneId:string;still:boolean}=>!!v);
  const frozenExtras=extraCast.filter(v=>v.still);
  if(frozenExtras.length>=5&&frozenExtras.length>=extraCast.length*.8)repeat('no-extra-living-motion','No extra-object living motion in any scene',`Every object beyond the companion sits frozen after it arrives in ${frozenExtras.length} of ${extraCast.length} scenes, even where the main and companion objects live. Every object in the composed scene lives inside it — a gentle motion that belongs to what it is — not a still picture carried through the video.`,frozenExtras[0].sceneId);
 }
 // Varied main and companion tempo do not hide a metronome in the
 // rest of the cast either: an extra object arriving in the same
 // duration, living at the same speed and leaving in the same
 // duration in scene after scene keeps one tempo whatever it is,
 // even where its entrance, loop and exit channels differ. Near-
 // identical counts, a frame or two of shade is not a new tempo.
 // Grief or fear lines may hold one quiet tempo, a frozen extra
 // object has no tempo to judge, and her hand-set or own added
 // extra object is her choice.
 {
  const extraTempos=p.scenes.map(s=>{
   if(normWords(s.caption).some(w=>stillWords.has(w)))return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const extras=objects.slice(2).filter(e=>!e.manualAdded&&!e.manualFields?.some(f=>f==='animDuration'||f==='loopSpeed'||f==='exitDuration')&&!((!e.loopAnimation||e.loopAnimation==='none')&&(!e.animation||e.animation==='fade'||e.animation==='none')));
   if(!extras.length)return null;
   return {sceneId:s.id,tempos:extras.map(e=>({anim:e.animDuration??.55,speed:e.loopSpeed??1,exit:e.exitDuration??.45}))};
  }).filter((v):v is {sceneId:string;tempos:{anim:number;speed:number;exit:number}[]}=>!!v);
  let bestTempo:{sceneId:string;count:number;anim:number;speed:number;exit:number}|null=null;
  for(const scene of extraTempos)for(const seed of scene.tempos){
   const matching=extraTempos.filter(v=>v.tempos.some(t=>Math.abs(t.anim-seed.anim)<=.03&&Math.abs(t.speed-seed.speed)<=.03&&Math.abs(t.exit-seed.exit)<=.03));
   if(!bestTempo||matching.length>bestTempo.count)bestTempo={sceneId:matching[0].sceneId,count:matching.length,anim:seed.anim,speed:seed.speed,exit:seed.exit};
  }
  if(bestTempo&&bestTempo.count>=5&&bestTempo.count>=extraTempos.length*.8)repeat('same-extra-motion-tempo','Same extra-object motion tempo every scene',`An extra object arrives in ${bestTempo.anim.toFixed(2)}s, lives at ${bestTempo.speed.toFixed(2)}x speed and leaves in ${bestTempo.exit.toFixed(2)}s in ${bestTempo.count} of ${extraTempos.length} scenes with extra objects, even where the main and companion tempo follow their lines. Every object in the composed scene moves at the tempo of what it is and what the line feels, not one metronome for the rest of the cast.`,bestTempo.sceneId);
 }
 // Varied main and companion framing do not hide a fixed slot in
 // the rest of the cast either: an extra object sitting in the
 // identical box at the identical size scene after scene is the
 // same shot for part of the frame, whatever the first two objects
 // did, and changing cast rank does not evade it. Near-identical
 // counts — a percent of jitter is not a new placement. Her own
 // hand-placed or added extra object is her choice, and a fixed
 // main or companion frame is already said above.
 if(!issues.some(i=>i.title==='Same framing every scene'||i.title==='Same companion framing every scene')){
  const extraFramed=p.scenes.map(s=>{
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const extras=objects.slice(2).filter(e=>!e.manualAdded&&!e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'));
   if(!extras.length)return null;
   return {sceneId:s.id,boxes:extras.map(e=>({...visualRect(e,p)}))};
  }).filter((v):v is {sceneId:string;boxes:{x:number;y:number;w:number;h:number}[]}=>!!v);
  let bestExtraFrame:{sceneId:string;count:number}|null=null;
  for(const scene of extraFramed)for(const seed of scene.boxes){
   const matching=extraFramed.filter(v=>v.boxes.some(b=>Math.abs(b.x-seed.x)<=2&&Math.abs(b.y-seed.y)<=2&&Math.abs(b.w-seed.w)<=4&&Math.abs(b.h-seed.h)<=4));
   if(!bestExtraFrame||matching.length>bestExtraFrame.count)bestExtraFrame={sceneId:matching[0].sceneId,count:matching.length};
  }
  if(bestExtraFrame&&bestExtraFrame.count>=4&&bestExtraFrame.count>=extraFramed.length*.8)repeat('same-extra-framing','Same extra-object framing every scene',`An extra object sits in the same place at the same size in ${bestExtraFrame.count} of ${extraFramed.length} scenes with extra objects, even where the main and companion objects are framed differently. The whole composition changes with the line, not only the first two objects inside a fixed arrangement.`,bestExtraFrame.sceneId);
 }
 // Varied main and companion scale do not hide a fixed scale in
 // the rest of the cast either: different extra objects — a basket,
 // a lantern, crates — all drawn at the identical size, scene after
 // scene, is one template box beyond the companion, however the
 // first two objects and the placement travel. The same recurring
 // extra object keeping its scale is consistency, a setting plane
 // is the ground, a small accent is not the extra-object scale, the
 // identical extra box is already said above, and her own
 // hand-sized or added extra object is her choice.
 if(!issues.some(i=>i.title==='Same extra-object framing every scene')){
  const scaled=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const extras=objects.slice(2).filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15&&!e.manualAdded&&!e.manualFields?.some(f=>f==='width'||f==='height')).map(e=>({...visualRect(e,p),name:(e.label||'').replace(/^director (subject|relation) visual:\s*/i,'').trim().toLowerCase()}));
   return extras.length?{sceneId:s.id,extras}:null;
  }).filter((v):v is {sceneId:string;extras:{x:number;y:number;w:number;h:number;name:string}[]}=>!!v);
  let bestScale:{sceneId:string;count:number;w:number;h:number}|null=null;
  for(const scene of scaled)for(const seed of scene.extras){
   const matching=scaled.map(v=>{const extra=v.extras.find(e=>Math.abs(e.w-seed.w)<=2&&Math.abs(e.h-seed.h)<=2);return extra?{sceneId:v.sceneId,...extra}:null;}).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number;name:string}=>!!v);
   const names=new Set(matching.map(v=>v.name).filter(Boolean));
   const travels=matching.length>0&&(Math.max(...matching.map(v=>v.x))-Math.min(...matching.map(v=>v.x))>6||Math.max(...matching.map(v=>v.y))-Math.min(...matching.map(v=>v.y))>6);
   if(names.size>=3&&travels&&(!bestScale||matching.length>bestScale.count))bestScale={sceneId:matching[0].sceneId,count:matching.length,w:seed.w,h:seed.h};
  }
  if(bestScale&&bestScale.count>=5&&bestScale.count>=scaled.length*.8)repeat('same-extra-scale','Same extra-object scale every scene',`Different extra objects are drawn at the same ${Math.round(bestScale.w)} by ${Math.round(bestScale.h)} scale in ${bestScale.count} of ${scaled.length} scenes with extra objects, wherever they sit in the frame. Every composed object is sized as what it is and what its line earns — the rest of the cast does not arrive in one template box beside a varied subject and companion.`,bestScale.sceneId);
 }
 // Varied absolute scale does not hide a fixed size hierarchy
 // either: different companions — and different extra objects
 // beyond them — always drawn at the identical fraction of the
 // main object, scene after scene, is one template hierarchy
 // scaled up and down together, however both boxes travel. The
 // same recurring cast keeping its hierarchy is consistency, a
 // setting plane is the ground, a small accent is not the cast
 // ratio, a fixed absolute scale is already said above, and her
 // own hand-sized main, companion or extra object is her choice.
 {
  const ratioChannels=[
   {key:'same-companion-size-ratio',title:'Same companion size ratio every scene',scaleTitle:'Same companion scale every scene',noun:'companion object',minArea:.25,pick:(objects:CanvasElement[])=>objects[1]?[objects[1]]:[]},
   {key:'same-extra-size-ratio',title:'Same extra-object size ratio every scene',scaleTitle:'Same extra-object scale every scene',noun:'extra object',minArea:.15,pick:(objects:CanvasElement[])=>objects.slice(2)},
  ];
  for(const ch of ratioChannels){
   if(issues.some(i=>i.title===ch.scaleTitle))continue;
   const ratios=p.scenes.map(s=>{
    if(s.manualAdded)return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main||main.manualAdded||main.manualFields?.some(f=>f==='width'||f==='height'))return null;
    const candidates=ch.pick(objects).filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*ch.minArea&&!e.manualAdded&&!e.manualFields?.some(f=>f==='width'||f==='height')).map(e=>({...visualRect(e,p),wr:visualRect(e,p).w/visualRect(main,p).w,hr:visualRect(e,p).h/visualRect(main,p).h,name:(e.label||'').replace(/^director (subject|relation) visual:\s*/i,'').trim().toLowerCase()}));
    return candidates.length?{sceneId:s.id,candidates}:null;
   }).filter((v):v is {sceneId:string;candidates:{x:number;y:number;w:number;h:number;wr:number;hr:number;name:string}[]}=>!!v);
   let bestRatio:{sceneId:string;count:number;wr:number;hr:number}|null=null;
   for(const scene of ratios)for(const seed of scene.candidates){
    const matching=ratios.map(v=>{const candidate=v.candidates.find(e=>Math.abs(e.wr-seed.wr)<=.04&&Math.abs(e.hr-seed.hr)<=.04);return candidate?{sceneId:v.sceneId,...candidate}:null;}).filter((v):v is {sceneId:string;x:number;y:number;w:number;h:number;wr:number;hr:number;name:string}=>!!v);
    const names=new Set(matching.map(v=>v.name).filter(Boolean));
    const travels=matching.length>0&&(Math.max(...matching.map(v=>v.x))-Math.min(...matching.map(v=>v.x))>6||Math.max(...matching.map(v=>v.y))-Math.min(...matching.map(v=>v.y))>6);
    const scalesTravel=matching.length>0&&(Math.max(...matching.map(v=>v.w))-Math.min(...matching.map(v=>v.w))>4||Math.max(...matching.map(v=>v.h))-Math.min(...matching.map(v=>v.h))>4);
    if(names.size>=3&&travels&&scalesTravel&&(!bestRatio||matching.length>bestRatio.count))bestRatio={sceneId:matching[0].sceneId,count:matching.length,wr:seed.wr,hr:seed.hr};
   }
   if(bestRatio&&bestRatio.count>=5&&bestRatio.count>=ratios.length*.8)repeat(ch.key,ch.title,`Different ${ch.noun}s are drawn at about ${Math.round(bestRatio.wr*100)}% of the main object's width and ${Math.round(bestRatio.hr*100)}% of its height in ${bestRatio.count} of ${ratios.length} scenes, even where both objects change absolute size and place together. Every composed object is sized as what it is and what its line earns — the cast hierarchy does not arrive as one fixed fraction of the subject.`,bestRatio.sceneId);
  }
 }
 // Varied main and companion motion do not hide a lockstep rest of
 // the cast either: an extra object entering, living and leaving
 // the identical way scene after scene is the same motion for part
 // of the frame, whatever the first two objects did, and one
 // lockstep extra among varied ones still counts. One varied
 // channel does not hide a
 // frozen one either, so entrance, living motion and exit are also
 // judged alone. Quiet stillness is not a repeated animation, and
 // her hand-set or own added extra object is her choice.
 {
  const extraMotion=p.scenes.map(s=>{
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const extras=objects.slice(2).filter(e=>!e.manualAdded);
   return extras.length?{sceneId:s.id,extras}:null;
  }).filter((v):v is {sceneId:string;extras:CanvasElement[]}=>!!v);
  if(extraMotion.length>=4){
   const sigOf=(e:CanvasElement)=>`${e.animation||'none'}|${e.loopAnimation||'none'}|${e.exitAnimation||'none'}`;
   const sigCast=extraMotion.map(v=>{
    const sigs=[...new Set(v.extras.filter(e=>!e.manualFields?.some(f=>f==='animation'||f==='loopAnimation'||f==='exitAnimation')).map(sigOf).filter(sig=>sig!=='fade|none|fade-out'&&sig!=='none|none|none'))];
    return sigs.length?{sceneId:v.sceneId,sigs}:null;
   }).filter((v):v is {sceneId:string;sigs:string[]}=>!!v);
   const sigCounts=new Map<string,{sceneId:string;count:number}>();
   for(const v of sigCast)for(const sig of v.sigs){const c=sigCounts.get(sig);if(c)c.count++;else sigCounts.set(sig,{sceneId:v.sceneId,count:1});}
   let extraMotionRepeated=false;
   for(const [sig,c] of sigCounts)if(c.count>=4&&c.count>=sigCast.length*.8){extraMotionRepeated=true;repeat('same-extra-motion','Same extra-object motion every scene',`An extra object moves the same way (${sig.split('|')[0]} entrance, ${sig.split('|')[1]} loop, ${sig.split('|')[2]} exit) in ${c.count} of ${sigCast.length} scenes with extra objects, even where the main and companion objects differ. Every object in the composed scene moves as what it is, not one cast choreography behind a varied subject and companion.`,c.sceneId);}
   if(!extraMotionRepeated){
    const channels=[
     {key:'same-extra-entrance',title:'Same extra-object entrance every scene',field:'animation',quiet:['fade','none'],get:(e:CanvasElement)=>e.animation as string|undefined,detail:(v:string,c:number,n:number)=>`An extra object enters with the same ${v} entrance in ${c} of ${n} scenes with extra objects, even where the main and companion objects differ. Each composed object arrives as its own line calls it.`},
     {key:'same-extra-loop',title:'Same extra-object living motion every scene',field:'loopAnimation',quiet:['none'],get:(e:CanvasElement)=>e.loopAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`An extra object ${v}s the same way for the whole scene in ${c} of ${n} scenes with extra objects, even where the main and companion objects differ. Living motion belongs to each object, not one loop for the rest of the cast.`},
     {key:'same-extra-exit',title:'Same extra-object exit every scene',field:'exitAnimation',quiet:['fade-out','none'],get:(e:CanvasElement)=>e.exitAnimation as string|undefined,detail:(v:string,c:number,n:number)=>`An extra object leaves with the same ${v} exit in ${c} of ${n} scenes with extra objects, even where the main and companion objects differ. Each object leaves as its line lets it go.`},
    ];
    for(const ch of channels){
     const cast=extraMotion.map(v=>{
      const values=[...new Set(v.extras.filter(e=>!e.manualFields?.includes(ch.field)).map(e=>ch.get(e)).filter((value):value is string=>!!value&&!ch.quiet.includes(value)))];
      return values.length?{sceneId:v.sceneId,values}:null;
     }).filter((v):v is {sceneId:string;values:string[]}=>!!v);
     const counts=new Map<string,{sceneId:string;count:number}>();
     for(const v of cast)for(const value of v.values){const c=counts.get(value);if(c)c.count++;else counts.set(value,{sceneId:v.sceneId,count:1});}
     for(const [value,c] of counts)if(c.count>=4&&c.count>=cast.length*.8)repeat(ch.key,ch.title,ch.detail(value,c.count,cast.length),c.sceneId);
    }
   }
  }
 }
 // Staggered is not the same as word-timed: objects landing on the
 // identical clock (first at 0.4s, next at 1.4s, next at 2.2s) in
 // scene after scene, whether the line is a fragment or a long
 // joined line and whatever the scene duration, arrive on a
 // template schedule, not on the words that call them — the
 // all-at-once check above cannot see it because the arrivals are
 // spread. Every sorted landing position is judged, so a fourth
 // or later object landing on one clock behind varied first three
 // — sixth and seventh behind an honest first five included — is
 // the same schedule hiding in the deep cast. One repeated first arrival can be the subject
 // establishing early; two or more positions on the same clock is
 // the schedule. Lines of similar length and duration composing a
 // similar stagger, her own hand timing, and a dump already said
 // per scene are not this finding.
 if(!issues.some(i=>i.title==='All layers arrive at once')){
  const timed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   if(objects.length<2||objects.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const starts=objects.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0)).sort((a,b)=>a-b);
   if(starts[starts.length-1]-starts[0]<=.2)return null;
   return {sceneId:s.id,starts,words:normWords(s.caption).length,duration:s.duration};
  }).filter((v):v is {sceneId:string;starts:number[];words:number;duration:number}=>!!v);
  if(timed.length>=5){
   const minWords=Math.min(...timed.map(v=>v.words)),maxWords=Math.max(...timed.map(v=>v.words));
   const minDur=Math.min(...timed.map(v=>v.duration)),maxDur=Math.max(...timed.map(v=>v.duration));
   if((minWords<=6&&maxWords>=11)||maxDur-minDur>=2){
    let templated=0,covered=0,firstScene=timed[0].sceneId;const clock:number[]=[];
    for(let pos=0;pos<Math.max(...timed.map(v=>v.starts.length));pos++){
     const vals=timed.filter(v=>v.starts.length>pos);
     if(vals.length<5)continue;
     let best={count:0,at:0,sceneId:vals[0].sceneId};
     for(const seed of vals){const near=vals.filter(v=>Math.abs(v.starts[pos]-seed.starts[pos])<=.06);if(near.length>best.count)best={count:near.length,at:seed.starts[pos],sceneId:near[0].sceneId};}
     if(best.count>=5&&best.count>=vals.length*.8){templated++;if(!clock.some(t=>Math.abs(t-best.at)<=.06))clock.push(best.at);covered=Math.max(covered,best.count);if(templated===1)firstScene=best.sceneId;}
    }
    if(templated>=2)repeat('same-arrival-timing','Same arrival timing every scene',`Objects land on the same clock (${clock.map(t=>t.toFixed(1)+'s').join(', ')}) in ${covered} of ${timed.length} scenes, from a ${minWords}-word line to a ${maxWords}-word line. Each object arrives on the word that calls it, so the scene evolves with the spoken line — a fixed stagger schedule is a template, not word-level timing.`,firstScene);
   }
  }
 }
 // A varied arrival clock does not hide a fixed arrival order
 // either: the main object landing first, the companion second and
 // the extra object last in scene after scene, while the spoken
 // line names them in a different order each time, is cast-rank
 // choreography — the objects arrive by their size in the cast,
 // not on the words that call them. Arrival timing cannot see it
 // because every landing instant changes. Cast order that is also
 // the spoken order is honest word timing, objects the line never
 // names have no spoken order to contradict, a small accent or
 // setting plane is layering, a pair has no composed cast order,
 // the same recurring cast keeping its order is continuity, a
 // fixed arrival clock or an all-at-once dump already says the
 // schedule, and her own hand timing is her choice.
 if(!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='All layers arrive at once')){
  const ordered=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15)).slice(0,3);
   if(cast.length<3||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const captionWords=normWords(s.caption);
   const mention=cast.map(e=>{
    const nameWords=normWords((e.label||'').split(':').slice(1).join(':')||e.label);
    if(!nameWords.length)return -1;
    for(let at=0;at+nameWords.length<=captionWords.length;at++)if(nameWords.every((w,k)=>captionWords[at+k]===w))return at;
    return -1;
   });
   if(mention.some(at=>at<0)||new Set(mention).size<3)return null;
   const starts=cast.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0));
   if(starts[1]-starts[0]<.15||starts[2]-starts[1]<.15)return null;
   const spokenOrder=[0,1,2].sort((a,b)=>mention[a]-mention[b]).join(',');
   return {sceneId:s.id,castKey:cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),spokenOrder,rankOrder:spokenOrder!=='0,1,2'};
  }).filter((v):v is {sceneId:string;castKey:string;spokenOrder:string;rankOrder:boolean}=>!!v);
  const rankOrdered=ordered.filter(v=>v.rankOrder);
  if(rankOrdered.length>=5&&rankOrdered.length>=ordered.length*.8&&new Set(rankOrdered.map(v=>v.castKey)).size>=3&&new Set(rankOrdered.map(v=>v.spokenOrder)).size>=3)repeat('same-arrival-order','Same arrival order every scene',`The main object arrives first, the companion second and the extra object last in ${rankOrdered.length} of ${ordered.length} scenes, even where the spoken line names them in a different order and every landing instant changes. Each object arrives on the word that calls it, so the scene evolves with the line — not in cast-size order for the whole video.`,rankOrdered[0].sceneId);
 }
 // The cast-order check above judges the first three objects, so
 // a fourth or later object named at the start of the line yet
 // arriving last, in rank order, in scene after scene hides behind
 // an honest first three — a sixth object named first and arriving
 // behind an honest first five included. Late-cast objects the line names last
 // arriving last is honest timing, a small accent or setting plane
 // is layering, objects the line never names have no spoken order
 // to contradict, the same recurring cast keeping its order is
 // continuity, a fixed arrival clock, an all-at-once dump or the
 // cast-order finding already says the schedule, and her own hand
 // timing is her choice.
 if(!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='All layers arrive at once'||i.title==='Same arrival order every scene')){
  const ordered=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
   if(cast.length<4||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const captionWords=normWords(s.caption);
   const mention=cast.map(e=>{
    const nameWords=normWords((e.label||'').split(':').slice(1).join(':')||e.label);
    if(!nameWords.length)return -1;
    for(let at=0;at+nameWords.length<=captionWords.length;at++)if(nameWords.every((w,k)=>captionWords[at+k]===w))return at;
    return -1;
   });
   if(mention.some(at=>at<0)||new Set(mention).size<cast.length)return null;
   const starts=cast.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0));
   const lateLast=starts.slice(3).every((start,k)=>start-starts[2+k]>=.15);
   const spokenEarly=mention.slice(3).some(at=>at<Math.min(mention[0],mention[1],mention[2]));
   return {sceneId:s.id,castKey:cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),lateLast:lateLast&&spokenEarly};
  }).filter((v):v is {sceneId:string;castKey:string;lateLast:boolean}=>!!v);
  const lateOrdered=ordered.filter(v=>v.lateLast);
  if(lateOrdered.length>=5&&lateOrdered.length>=ordered.length*.8&&new Set(lateOrdered.map(v=>v.castKey)).size>=3)repeat('same-late-cast-arrival-order','Same late-cast arrival order every scene',`The fourth and later objects arrive last, in cast order, in ${lateOrdered.length} of ${ordered.length} scenes with four or more objects, even where the spoken line names at least one of them before the main object and the first three objects follow the line. Each object arrives on the word that calls it, so the scene evolves with the line — not in cast-size order for the whole video.`,lateOrdered[0].sceneId);
 }
 // Object arrival order does not judge the typography either: a
 // headline landing before every object in scene after scene,
 // while its own words are spoken after at least one object
 // is named — between the objects counts, the later names do
 // not hide it — and every landing instant changes, is title-card
 // choreography — the poster arrives first and the line's things
 // follow it, not the scene evolving on the spoken words.
 // Typography arrival timing cannot see it because the headline
 // clock moves, and object arrival order cannot because the
 // objects landed on their words. Headline words spoken first
 // arriving first is honest timing, a small label is layering,
 // headline words the line never says have no spoken order to
 // contradict, grief or fear lines may hold one quiet opening,
 // the same recurring cast and headline keeping their order is
 // continuity, a fixed arrival or typography clock or an
 // all-at-once dump already says the schedule, and her own hand
 // timing is her choice.
 if(!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='All layers arrive at once'||i.title==='Same typography arrival timing every scene')){
  const ordered=p.scenes.map(s=>{
   if(s.manualAdded||normWords(s.caption).some(w=>stillWords.has(w)))return null;
   const head=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
   if(!head||head.manualAdded||head.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
   if(cast.length<2||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const captionWords=normWords(s.caption);
   const mentionOf=(words:string[])=>{
    if(!words.length)return -1;
    for(let at=0;at+words.length<=captionWords.length;at++)if(words.every((w,k)=>captionWords[at+k]===w))return at;
    return -1;
   };
   const headMention=mentionOf(normWords(head.text));
   const mention=cast.map(e=>mentionOf(normWords((e.label||'').split(':').slice(1).join(':')||e.label))).filter(at=>at>=0);
   if(headMention<0||mention.length<2)return null;
   const headStart=Math.max(head.delay||0,head.clipWindow?.start??0);
   const objectStart=Math.min(...cast.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0)));
   return {sceneId:s.id,castKey:normWords(head.text).join(' ')+'|'+cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),headFirst:headStart<=objectStart-.15&&headMention>Math.min(...mention)};
  }).filter((v):v is {sceneId:string;castKey:string;headFirst:boolean}=>!!v);
  const headFirst=ordered.filter(v=>v.headFirst);
  if(headFirst.length>=5&&headFirst.length>=ordered.length*.8&&new Set(headFirst.map(v=>v.castKey)).size>=3)repeat('same-headline-arrival-order','Same headline arrival order every scene',`The headline arrives before every object in ${headFirst.length} of ${ordered.length} scenes with headline and objects, even where its words are spoken after at least one object is named and every landing instant changes. Typography lands on the spoken word that calls it, so the scene evolves with the line — not a title card first and the line's things after it for the whole video.`,headFirst[0].sceneId);
 }
 // A word-timed headline does not hide the smaller type either:
 // an eyebrow or support line landing before every object in scene
 // after scene, while its own words are spoken after at least
 // one object is named — between the objects counts, the later
 // names do not hide it — and every landing instant changes, is the
 // same title-card choreography in smaller type. Typography
 // arrival timing cannot see it because the type clock moves, and
 // headline arrival order cannot because there may be no headline
 // or the headline landed on its words. Type words spoken first
 // arriving first is honest timing, small type is layering, type
 // words the line never says have no spoken order to contradict,
 // a reality marker eyebrow is needed type, grief or fear lines
 // may hold one quiet opening, the same recurring cast and type
 // keeping their order is continuity, a fixed object or type
 // arrival clock, an all-at-once dump or the headline order
 // finding already says the schedule, and her own hand timing is
 // her choice. One channel's finding covers the smaller type as a
 // whole, so the support line is judged only behind an eyebrow
 // that landed on its words.
 if(!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='All layers arrive at once'||i.title==='Same headline arrival order every scene')){
  const typeOrderChannels=[
   {key:'same-eyebrow-arrival-order',title:'Same eyebrow arrival order every scene',timingTitle:'Same eyebrow arrival timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&extentAtLeast(e,p,14,4)&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-arrival-order',title:'Same support-text arrival order every scene',timingTitle:'Same support-text arrival timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&extentAtLeast(e,p,18,5)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of typeOrderChannels){
   if(issues.some(i=>i.title==='Same eyebrow arrival order every scene'))break;
   if(issues.some(i=>i.title===ch.timingTitle))continue;
   const ordered=p.scenes.map(s=>{
    if(s.manualAdded||normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const type=ch.pick(s);
    if(!type||type.manualAdded||type.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main)return null;
    const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
    if(cast.length<2||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
    const captionWords=normWords(s.caption);
    const mentionOf=(words:string[])=>{
     if(!words.length)return -1;
     for(let at=0;at+words.length<=captionWords.length;at++)if(words.every((w,k)=>captionWords[at+k]===w))return at;
     return -1;
    };
    const typeMention=mentionOf(normWords(type.text));
    const mention=cast.map(e=>mentionOf(normWords((e.label||'').split(':').slice(1).join(':')||e.label))).filter(at=>at>=0);
    if(typeMention<0||mention.length<2)return null;
    const typeStart=Math.max(type.delay||0,type.clipWindow?.start??0);
    const objectStart=Math.min(...cast.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0)));
    return {sceneId:s.id,castKey:normWords(type.text).join(' ')+'|'+cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),typeFirst:typeStart<=objectStart-.15&&typeMention>Math.min(...mention)};
   }).filter((v):v is {sceneId:string;castKey:string;typeFirst:boolean}=>!!v);
   const typeFirst=ordered.filter(v=>v.typeFirst);
   if(typeFirst.length>=5&&typeFirst.length>=ordered.length*.8&&new Set(typeFirst.map(v=>v.castKey)).size>=3)repeat(ch.key,ch.title,`The ${ch.noun} arrives before every object in ${typeFirst.length} of ${ordered.length} scenes with ${ch.noun} and objects, even where its words are spoken after at least one object is named and every landing instant changes. Typography lands on the spoken word that calls it, so the scene evolves with the line — not smaller type first and the line's things after it for the whole video.`,typeFirst[0].sceneId);
  }
 }
 // Typography arriving first is only half the title-card
 // schedule: a headline, eyebrow or support line landing after
 // every object in scene after scene, while its own words are
 // spoken before at least one object is named — between the
 // objects counts, the earlier name does not hide it — and every
 // landing instant changes, is the same fixed order reversed — the line's things
 // arrive, then the type that called them, not the scene evolving
 // on the spoken words. Typography arrival timing cannot see it
 // because the type clock moves, and the type-first order check
 // cannot because the type never arrives first. Type words spoken
 // last arriving last is honest timing, small type is layering,
 // type words the line never says have no spoken order to
 // contradict, a reality marker eyebrow is needed type, grief or
 // fear lines may hold one quiet opening, the same recurring cast
 // and type keeping their order is continuity, a fixed object or
 // type arrival clock or an all-at-once dump already says the
 // schedule, and her own hand timing is her choice. One channel's
 // finding covers the type schedule as a whole, so a smaller
 // channel is judged only behind larger type that landed on its
 // words.
 if(!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='All layers arrive at once')){
  const lateTypeChannels=[
   {key:'same-headline-late-arrival-order',title:'Same headline late arrival order every scene',timingTitle:'Same typography arrival timing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-late-arrival-order',title:'Same eyebrow late arrival order every scene',timingTitle:'Same eyebrow arrival timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&extentAtLeast(e,p,14,4)&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-late-arrival-order',title:'Same support-text late arrival order every scene',timingTitle:'Same support-text arrival timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&extentAtLeast(e,p,18,5)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of lateTypeChannels){
   if(issues.some(i=>i.title.endsWith('late arrival order every scene')))break;
   if(issues.some(i=>i.title===ch.timingTitle))continue;
   const ordered=p.scenes.map(s=>{
    if(s.manualAdded||normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const type=ch.pick(s);
    if(!type||type.manualAdded||type.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main)return null;
    const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
    if(cast.length<2||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
    const captionWords=normWords(s.caption);
    const mentionOf=(words:string[])=>{
     if(!words.length)return -1;
     for(let at=0;at+words.length<=captionWords.length;at++)if(words.every((w,k)=>captionWords[at+k]===w))return at;
     return -1;
    };
    const typeMention=mentionOf(normWords(type.text));
    const mention=cast.map(e=>mentionOf(normWords((e.label||'').split(':').slice(1).join(':')||e.label))).filter(at=>at>=0);
    if(typeMention<0||mention.length<2)return null;
    const typeStart=Math.max(type.delay||0,type.clipWindow?.start??0);
    const objectStart=Math.max(...cast.map(e=>Math.max(e.delay||0,e.clipWindow?.start??0)));
    return {sceneId:s.id,castKey:normWords(type.text).join(' ')+'|'+cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),typeLast:typeStart>=objectStart+.15&&typeMention<Math.max(...mention)};
   }).filter((v):v is {sceneId:string;castKey:string;typeLast:boolean}=>!!v);
   const typeLast=ordered.filter(v=>v.typeLast);
   if(typeLast.length>=5&&typeLast.length>=ordered.length*.8&&new Set(typeLast.map(v=>v.castKey)).size>=3)repeat(ch.key,ch.title,`The ${ch.noun} arrives after every object in ${typeLast.length} of ${ordered.length} scenes with ${ch.noun} and objects, even where its words are spoken before at least one object is named and every landing instant changes. Typography lands on the spoken word that calls it, so the scene evolves with the line — not the line's things first and the type that called them after it for the whole video.`,typeLast[0].sceneId);
  }
 }
 // Varied arrivals do not hide a fixed departure schedule either:
 // comparable objects leaving on the identical clock (first gone at
 // 2.1s, next at 3.0s) in scene after scene, whether the line is a
 // fragment or a long joined line and whatever the scene duration,
 // leave on a template schedule, not as the spoken line lets them
 // go — the arrival check above cannot see it because the objects
 // landed on their words. Every sorted leaving position is
 // judged, so a fourth or later object leaving on one clock
 // behind varied first three — sixth and seventh behind an honest
 // first five included — is the same schedule in the deep cast. Holding to the cut is the resting choice
 // and is not a departure, one repeated leaving can be the subject
 // going on its word, a small accent or setting plane leaving is
 // layering, lines of similar length and duration may honestly
 // compose a similar leaving, her own hand timing is her choice,
 // and a bare tail already said per scene covers the case where
 // everything leaves early.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5){
  const timed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15);
   if(cast.length<3||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const ends=cast.map(e=>Math.min(e.clipWindow?.end??s.duration,s.duration)).filter((end,i)=>end<=s.duration-.35&&end>Math.max(cast[i].delay||0,cast[i].clipWindow?.start??0)+.35).sort((a,b)=>a-b);
   return {sceneId:s.id,ends,words:normWords(s.caption).length,duration:s.duration};
  }).filter((v):v is {sceneId:string;ends:number[];words:number;duration:number}=>!!v);
  if(timed.length>=5){
   const minWords=Math.min(...timed.map(v=>v.words)),maxWords=Math.max(...timed.map(v=>v.words));
   const minDur=Math.min(...timed.map(v=>v.duration)),maxDur=Math.max(...timed.map(v=>v.duration));
   if((minWords<=6&&maxWords>=11)||maxDur-minDur>=2){
    let templated=0,covered=0,firstScene=timed[0].sceneId;const clock:number[]=[];
    for(let pos=0;pos<Math.max(...timed.map(v=>v.ends.length));pos++){
     const vals=timed.filter(v=>v.ends.length>pos);
     if(vals.length<5)continue;
     let best={count:0,at:0,sceneId:vals[0].sceneId};
     for(const seed of vals){const near=vals.filter(v=>Math.abs(v.ends[pos]-seed.ends[pos])<=.06);if(near.length>best.count)best={count:near.length,at:seed.ends[pos],sceneId:near[0].sceneId};}
     if(best.count>=5&&best.count>=timed.length*.8){templated++;if(!clock.some(t=>Math.abs(t-best.at)<=.06))clock.push(best.at);covered=Math.max(covered,best.count);if(templated===1)firstScene=best.sceneId;}
    }
    if(templated>=2)repeat('same-departure-timing','Same departure timing every scene',`Objects leave on the same clock (${clock.map(t=>t.toFixed(1)+'s').join(', ')}) in ${covered} of ${timed.length} scenes, from a ${minWords}-word line to a ${maxWords}-word line. Each object holds while its line still needs it and leaves as the line lets it go — a fixed departure schedule is a template, not word-level timing.`,firstScene);
   }
  }
 }
 // A varied departure clock does not hide a fixed departure
 // order either: the extra object leaving first, the companion
 // second and the main object last in scene after scene, while
 // the spoken line names them in a different order each time, is
 // reverse cast-rank choreography — the objects leave by their
 // size in the cast, not as the line lets them go. Departure
 // timing cannot see it because every leaving instant changes,
 // and arrival order cannot because they landed on their words.
 // Reverse cast order that is also the spoken order is honest
 // timing, the main object holding to the cut is the resting
 // choice and not a departure, objects the line never names
 // have no spoken order to contradict, a small accent or setting
 // plane is layering, a pair has no composed cast order, the
 // same recurring cast keeping its order is continuity, a fixed
 // departure clock or a bare tail already says the schedule, and
 // her own hand timing is her choice.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5&&!issues.some(i=>i.title==='Same departure timing every scene')){
  const ordered=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15)).slice(0,3);
   if(cast.length<3||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const captionWords=normWords(s.caption);
   const mention=cast.map(e=>{
    const nameWords=normWords((e.label||'').split(':').slice(1).join(':')||e.label);
    if(!nameWords.length)return -1;
    for(let at=0;at+nameWords.length<=captionWords.length;at++)if(nameWords.every((w,k)=>captionWords[at+k]===w))return at;
    return -1;
   });
   if(mention.some(at=>at<0)||new Set(mention).size<3)return null;
   const ends=cast.map(e=>Math.min(e.clipWindow?.end??s.duration,s.duration));
   if(ends.some((end,j)=>end>s.duration-.35||end<=Math.max(cast[j].delay||0,cast[j].clipWindow?.start??0)+.35))return null;
   const sorted=[...ends].sort((a,b)=>a-b);
   if(sorted[1]-sorted[0]<.15||sorted[2]-sorted[1]<.15)return null;
   const spokenOrder=[0,1,2].sort((a,b)=>mention[a]-mention[b]).join(',');
   return {sceneId:s.id,castKey:cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),spokenOrder,rankOrder:ends[1]-ends[2]>=.15&&ends[0]-ends[1]>=.15&&spokenOrder!=='2,1,0'};
  }).filter((v):v is {sceneId:string;castKey:string;spokenOrder:string;rankOrder:boolean}=>!!v);
  const rankOrdered=ordered.filter(v=>v.rankOrder);
  if(rankOrdered.length>=5&&rankOrdered.length>=ordered.length*.8&&new Set(rankOrdered.map(v=>v.castKey)).size>=3&&new Set(rankOrdered.map(v=>v.spokenOrder)).size>=3)repeat('same-departure-order','Same departure order every scene',`The extra object leaves first, the companion second and the main object last in ${rankOrdered.length} of ${ordered.length} scenes, even where the spoken line names them in a different order and every leaving instant changes. Each object holds while its line still needs it and leaves as the line lets it go — not in reverse cast-size order for the whole video.`,rankOrdered[0].sceneId);
 }
 // The departure-order check above judges the first three
 // objects, so a fourth or later object named at the end of the
 // line yet leaving first, in reverse rank order, in scene after
 // scene hides behind an honest first three — a sixth object
 // named last and leaving before an honest first five included. Late-cast objects
 // the line names first leaving first is honest timing, holding
 // to the cut is the resting choice and not a departure, a small
 // accent or setting plane is layering, objects the line never
 // names have no spoken order to contradict, the same recurring
 // cast keeping its order is continuity, a fixed departure clock,
 // the cast-order finding or a bare tail already says the
 // schedule, and her own hand timing is her choice.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5&&!issues.some(i=>i.title==='Same departure timing every scene'||i.title==='Same departure order every scene')){
  const ordered=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
   if(cast.length<4||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const captionWords=normWords(s.caption);
   const mention=cast.map(e=>{
    const nameWords=normWords((e.label||'').split(':').slice(1).join(':')||e.label);
    if(!nameWords.length)return -1;
    for(let at=0;at+nameWords.length<=captionWords.length;at++)if(nameWords.every((w,k)=>captionWords[at+k]===w))return at;
    return -1;
   });
   if(mention.some(at=>at<0)||new Set(mention).size<cast.length)return null;
   const ends=cast.map(e=>Math.min(e.clipWindow?.end??s.duration,s.duration));
   if(ends.some((end,j)=>end>s.duration-.35||end<=Math.max(cast[j].delay||0,cast[j].clipWindow?.start??0)+.35))return null;
   const lateEnds=ends.slice(3);
   const lateFirst=Math.max(...lateEnds)<=Math.min(ends[0],ends[1],ends[2])-.15&&lateEnds.every((end,k)=>k===0||lateEnds[k-1]-end>=.15);
   const spokenLate=mention.slice(3).some(at=>at>Math.max(mention[0],mention[1],mention[2]));
   return {sceneId:s.id,castKey:cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),lateFirst:lateFirst&&spokenLate};
  }).filter((v):v is {sceneId:string;castKey:string;lateFirst:boolean}=>!!v);
  const lateOrdered=ordered.filter(v=>v.lateFirst);
  if(lateOrdered.length>=5&&lateOrdered.length>=ordered.length*.8&&new Set(lateOrdered.map(v=>v.castKey)).size>=3)repeat('same-late-cast-departure-order','Same late-cast departure order every scene',`The fourth and later objects leave first, in reverse cast order, in ${lateOrdered.length} of ${ordered.length} scenes with four or more objects, even where the spoken line names at least one of them after the main object and the first three objects follow the line. Each object holds while its line still needs it and leaves as the line lets it go — not in reverse cast-size order for the whole video.`,lateOrdered[0].sceneId);
 }
 // Object departure order does not judge the typography either:
 // a headline, eyebrow or support line leaving before every
 // object in scene after scene, while its own words are spoken
 // after at least one object is named — between the objects
 // counts, the later names do not hide it — and every leaving
 // instant
 // changes, is title-card choreography in reverse — the type
 // goes first and the line's things are left behind, not the
 // scene holding each layer while the line still needs it.
 // Typography departure timing cannot see it because the type
 // clock moves, and object departure order cannot because the
 // objects left as the line let them go. Type words spoken first
 // leaving first is honest timing, type holding to the cut is
 // the resting choice and not a departure, small type is
 // layering, type words the line never says have no spoken
 // order to contradict, a reality marker eyebrow is needed
 // type, grief or fear lines may hold one quiet departure, the
 // same recurring cast and type keeping their order is
 // continuity, a fixed object or type departure clock or a
 // bare tail already says the schedule, and her own hand timing
 // is her choice. One channel's finding covers the type
 // schedule as a whole, so a smaller channel is judged only
 // behind larger type that left on its words.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5&&!issues.some(i=>i.title==='Same departure timing every scene')){
  const typeDepartureChannels=[
   {key:'same-headline-departure-order',title:'Same headline departure order every scene',timingTitle:'Same typography departure timing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-departure-order',title:'Same eyebrow departure order every scene',timingTitle:'Same eyebrow departure timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&extentAtLeast(e,p,14,4)&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-departure-order',title:'Same support-text departure order every scene',timingTitle:'Same support-text departure timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&extentAtLeast(e,p,18,5)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of typeDepartureChannels){
   if(issues.some(i=>i.title.endsWith('departure order every scene')&&i.title!=='Same departure order every scene'&&i.title!=='Same late-cast departure order every scene'))break;
   if(issues.some(i=>i.title===ch.timingTitle))continue;
   const ordered=p.scenes.map(s=>{
    if(s.manualAdded||normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const type=ch.pick(s);
    if(!type||type.manualAdded||type.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main)return null;
    const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
    if(cast.length<2||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
    const captionWords=normWords(s.caption);
    const mentionOf=(words:string[])=>{
     if(!words.length)return -1;
     for(let at=0;at+words.length<=captionWords.length;at++)if(words.every((w,k)=>captionWords[at+k]===w))return at;
     return -1;
    };
    const typeMention=mentionOf(normWords(type.text));
    const mention=cast.map(e=>mentionOf(normWords((e.label||'').split(':').slice(1).join(':')||e.label))).filter(at=>at>=0);
    if(typeMention<0||mention.length<2)return null;
    const typeEnd=Math.min(type.clipWindow?.end??s.duration,s.duration);
    const objectEnds=cast.map(e=>Math.min(e.clipWindow?.end??s.duration,s.duration));
    if(typeEnd>s.duration-.35||typeEnd<=Math.max(type.delay||0,type.clipWindow?.start??0)+.35||objectEnds.some((end,j)=>end>s.duration-.35||end<=Math.max(cast[j].delay||0,cast[j].clipWindow?.start??0)+.35))return null;
    return {sceneId:s.id,castKey:normWords(type.text).join(' ')+'|'+cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),typeFirst:typeEnd<=Math.min(...objectEnds)-.15&&typeMention>Math.min(...mention)};
   }).filter((v):v is {sceneId:string;castKey:string;typeFirst:boolean}=>!!v);
   const typeFirst=ordered.filter(v=>v.typeFirst);
   if(typeFirst.length>=5&&typeFirst.length>=ordered.length*.8&&new Set(typeFirst.map(v=>v.castKey)).size>=3)repeat(ch.key,ch.title,`The ${ch.noun} leaves before every object in ${typeFirst.length} of ${ordered.length} scenes with ${ch.noun} and objects, even where its words are spoken after at least one object is named and every leaving instant changes. Typography holds while its line still needs it and leaves as the line lets it go — not the type first and the line's things left behind for the whole video.`,typeFirst[0].sceneId);
  }
 }
 // The type-first departure check cannot see its mirror either:
 // a headline, eyebrow or support line leaving after every
 // object in scene after scene, while its own words are spoken
 // before at least one object is named — between the objects
 // counts, the earlier name does not hide it — and every leaving
 // instant
 // changes, is the same fixed order reversed — the line's
 // things go, then the type that called them, not the scene
 // holding each layer while the line still needs it.
 // Typography departure timing cannot see it because the type
 // clock moves, and object departure order cannot because the
 // objects left as the line let them go. Type words spoken last
 // leaving last is honest timing, type holding to the cut is
 // the resting choice and not a departure, small type is
 // layering, type words the line never says have no spoken
 // order to contradict, a reality marker eyebrow is needed
 // type, grief or fear lines may hold one quiet departure, the
 // same recurring cast and type keeping their order is
 // continuity, a fixed object or type departure clock or a
 // bare tail already says the schedule, and her own hand timing
 // is her choice. One channel's finding covers the type
 // schedule as a whole, so a smaller channel is judged only
 // behind larger type that left on its words.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5&&!issues.some(i=>i.title==='Same departure timing every scene')){
  const lateTypeDepartureChannels=[
   {key:'same-headline-late-departure-order',title:'Same headline late departure order every scene',timingTitle:'Same typography departure timing every scene',noun:'headline',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow-late-departure-order',title:'Same eyebrow late departure order every scene',timingTitle:'Same eyebrow departure timing every scene',noun:'eyebrow',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&extentAtLeast(e,p,14,4)&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text-late-departure-order',title:'Same support-text late departure order every scene',timingTitle:'Same support-text departure timing every scene',noun:'support line',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&extentAtLeast(e,p,18,5)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of lateTypeDepartureChannels){
   if(issues.some(i=>i.title.endsWith('late departure order every scene')))break;
   if(issues.some(i=>i.title===ch.timingTitle))continue;
   const ordered=p.scenes.map(s=>{
    if(s.manualAdded||normWords(s.caption).some(w=>stillWords.has(w)))return null;
    const type=ch.pick(s);
    if(!type||type.manualAdded||type.manualFields?.some(f=>f==='delay'||f==='clipWindow'))return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main)return null;
    const cast=objects.filter((e,j)=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*(j===1?.25:.15));
    if(cast.length<2||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
    const captionWords=normWords(s.caption);
    const mentionOf=(words:string[])=>{
     if(!words.length)return -1;
     for(let at=0;at+words.length<=captionWords.length;at++)if(words.every((w,k)=>captionWords[at+k]===w))return at;
     return -1;
    };
    const typeMention=mentionOf(normWords(type.text));
    const mention=cast.map(e=>mentionOf(normWords((e.label||'').split(':').slice(1).join(':')||e.label))).filter(at=>at>=0);
    if(typeMention<0||mention.length<2)return null;
    const typeEnd=Math.min(type.clipWindow?.end??s.duration,s.duration);
    const objectEnds=cast.map(e=>Math.min(e.clipWindow?.end??s.duration,s.duration));
    if(typeEnd>s.duration-.35||typeEnd<=Math.max(type.delay||0,type.clipWindow?.start??0)+.35||objectEnds.some((end,j)=>end>s.duration-.35||end<=Math.max(cast[j].delay||0,cast[j].clipWindow?.start??0)+.35))return null;
    return {sceneId:s.id,castKey:normWords(type.text).join(' ')+'|'+cast.map(e=>normWords((e.label||'').split(':').slice(1).join(':')||e.label).join(' ')).join('|'),typeLast:typeEnd>=Math.max(...objectEnds)+.15&&typeMention<Math.max(...mention)};
   }).filter((v):v is {sceneId:string;castKey:string;typeLast:boolean}=>!!v);
   const typeLast=ordered.filter(v=>v.typeLast);
   if(typeLast.length>=5&&typeLast.length>=ordered.length*.8&&new Set(typeLast.map(v=>v.castKey)).size>=3)repeat(ch.key,ch.title,`The ${ch.noun} leaves after every object in ${typeLast.length} of ${ordered.length} scenes with ${ch.noun} and objects, even where its words are spoken before at least one object is named and every leaving instant changes. Typography holds while its line still needs it and leaves as the line lets it go — not the line's things first and the type that called them left behind for the whole video.`,typeLast[0].sceneId);
  }
 }
 // Varied object arrivals and departures do not hide a fixed
 // object dwell either: comparable objects landing on their words
 // and leaving at varied instants, yet each staying on screen for
 // the identical span (first 1.8s, next 2.6s) in scene after
 // scene, were shown by a template schedule, not for as long as
 // the spoken line needs them — arrival timing sees only the
 // landing instant and departure timing only the leaving instant,
 // neither sees the span between. Every sorted span is judged, so
 // a fourth or later object staying one fixed span behind varied
 // first three — sixth and seventh behind an honest first five
 // included — is the same schedule in the deep cast. Holding to the cut is the
 // resting choice and has no dwell to judge, one repeated span
 // can be the subject shown for its word, a small accent or
 // setting plane is layering, a barely-there flash has no dwell,
 // lines of similar length and duration may honestly compose a
 // similar span, her own hand timing is her choice, a fixed
 // arrival or departure clock already says the schedule, and a
 // bare tail already said per scene covers everything leaving
 // early.
 if(issues.filter(i=>i.title==='Scene ends empty').length<5&&!issues.some(i=>i.title==='Same arrival timing every scene'||i.title==='Same departure timing every scene')){
  const timed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15);
   if(cast.length<3||cast.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='delay'||f==='clipWindow')))return null;
   const spans=cast.map(e=>{const start=Math.max(e.delay||0,e.clipWindow?.start??0);const end=Math.min(e.clipWindow?.end??s.duration,s.duration);return end<=s.duration-.35&&end-start>.35?end-start:null;}).filter((span):span is number=>span!==null).sort((a,b)=>a-b);
   return {sceneId:s.id,spans,words:normWords(s.caption).length,duration:s.duration};
  }).filter((v):v is {sceneId:string;spans:number[];words:number;duration:number}=>!!v);
  if(timed.length>=5){
   const minWords=Math.min(...timed.map(v=>v.words)),maxWords=Math.max(...timed.map(v=>v.words));
   const minDur=Math.min(...timed.map(v=>v.duration)),maxDur=Math.max(...timed.map(v=>v.duration));
   if((minWords<=6&&maxWords>=11)||maxDur-minDur>=2){
    let templated=0,covered=0,firstScene=timed[0].sceneId;const clock:number[]=[];
    for(let pos=0;pos<Math.max(...timed.map(v=>v.spans.length));pos++){
     const vals=timed.filter(v=>v.spans.length>pos);
     if(vals.length<5)continue;
     let best={count:0,at:0,sceneId:vals[0].sceneId};
     for(const seed of vals){const near=vals.filter(v=>Math.abs(v.spans[pos]-seed.spans[pos])<=.06);if(near.length>best.count)best={count:near.length,at:seed.spans[pos],sceneId:near[0].sceneId};}
     if(best.count>=5&&best.count>=timed.length*.8){templated++;if(!clock.some(t=>Math.abs(t-best.at)<=.06))clock.push(best.at);covered=Math.max(covered,best.count);if(templated===1)firstScene=best.sceneId;}
    }
    if(templated>=2)repeat('same-object-dwell','Same object screen time every scene',`Objects stay on screen for the same spans (${clock.map(t=>t.toFixed(1)+'s').join(', ')}) in ${covered} of ${timed.length} scenes, from a ${minWords}-word line to a ${maxWords}-word line, even where their arrivals and departures change. Each object is shown for as long as its line needs it — a fixed screen time is a template, not word-level timing.`,firstScene);
   }
  }
 }
 // Varied objects, arrivals and transitions do not hide one
 // scene clock either: a three-word fragment and a fourteen-word
 // joined line both cut after the identical duration means the
 // scene length came from a template, not from the spoken line
 // it carries — the short line hangs after its words end and the
 // long line is rushed or cut against them. Similar-length lines
 // may honestly run a similar length, near-identical counts, and
 // her own hand-set or added scene duration is her choice.
 {
  const timed=p.scenes.map(s=>{
   if(s.manualAdded||s.manualFields?.includes('duration'))return null;
   const words=normWords(s.caption).length;
   return words?{sceneId:s.id,duration:s.duration,words}:null;
  }).filter((v):v is {sceneId:string;duration:number;words:number}=>!!v);
  let bestSceneClock:{sceneId:string;count:number;duration:number;minWords:number;maxWords:number}|null=null;
  for(const seed of timed){
   const matching=timed.filter(v=>Math.abs(v.duration-seed.duration)<=.06);
   if(!bestSceneClock||matching.length>bestSceneClock.count)bestSceneClock={sceneId:matching[0].sceneId,count:matching.length,duration:seed.duration,minWords:Math.min(...matching.map(v=>v.words)),maxWords:Math.max(...matching.map(v=>v.words))};
  }
  if(bestSceneClock&&bestSceneClock.count>=5&&bestSceneClock.count>=timed.length*.8&&bestSceneClock.minWords<=5&&bestSceneClock.maxWords>=12)repeat('same-scene-duration','Same scene duration every scene',`${bestSceneClock.count} of ${timed.length} scenes run for the same ${bestSceneClock.duration.toFixed(2)}s, from a ${bestSceneClock.minWords}-word line to a ${bestSceneClock.maxWords}-word line. A scene lasts as long as its spoken line lasts — the caption and audio decide the cut, not one clock for every scene.`,bestSceneClock.sceneId);
 }
 const transitions=p.scenes.filter(s=>s.transition&&s.transition!=='cut'&&s.transitionSource!=='manual'&&!s.manualFields?.includes('transition'));
 const transitionCounts=new Map<string,{sceneId:string;count:number}>();
 for(const s of transitions){const c=transitionCounts.get(s.transition);if(c)c.count++;else transitionCounts.set(s.transition,{sceneId:s.id,count:1});}
 for(const [t,c] of transitionCounts)if(c.count>=4&&c.count>=transitions.length*.8)repeat('same-transition','Same transition every scene',`${c.count} of ${transitions.length} scenes change with the same ${t} transition. A transition is chosen for the moment it joins, not applied to every cut.`,c.sceneId);
 // Varied transitions do not hide a transition on every cut:
 // alternating slide and dip-black still moves the whole frame at
 // every scene change, where a clean cut is the resting choice and
 // a transition is earned by the moment it joins. Her hand-set
 // transitions are her choice, and the same-transition finding
 // above already covers one transition repeated everywhere.
 if(!issues.some(i=>i.title==='Same transition every scene')){
  const eligible=p.scenes.filter(s=>s.transitionSource!=='manual'&&!s.manualFields?.includes('transition'));
  const moved=eligible.filter(s=>s.transition&&s.transition!=='cut'&&(s.transition as string)!=='none');
  if(moved.length>=5&&moved.length>=eligible.length*.8)repeat('transition-every-cut','Transition on every cut',`${moved.length} of ${eligible.length} scenes change with a transition instead of a clean cut, even though the transitions vary. A transition is earned by the moment it joins — a chapter turn, a time jump, a comparison — not applied to every scene change.`,moved[0].id);
 }
 // Varied, sparse transitions do not hide a metronome either:
 // slide, dip-black, wipe and zoom bridges all running for the
 // identical duration keep one clock whatever moment each joins —
 // a chapter turn and a comparison do not take the same time to
 // cross. The duration judged is the effective one she sees,
 // defaults and the short-scene cap included. Near-identical
 // counts, her hand-set transition or duration is her choice,
 // and a repeated kind or a transition on every cut is already
 // said above.
 if(!issues.some(i=>i.title==='Same transition every scene'||i.title==='Transition on every cut')){
  const bridges=p.scenes.slice(1).map(s=>{
   const kind=normalizeTransitionType(s.transition);
   if(kind==='cut'||s.transitionSource==='manual'||s.manualFields?.some(f=>f==='transition'||f==='transitionDuration'))return null;
   return {sceneId:s.id,kind,duration:getTransitionDuration(s)};
  }).filter((v):v is {sceneId:string;kind:Exclude<ReturnType<typeof normalizeTransitionType>,'cut'>;duration:number}=>!!v);
  let bestBridge:{sceneId:string;count:number;duration:number;kinds:number}|null=null;
  for(const seed of bridges){
   const matching=bridges.filter(v=>Math.abs(v.duration-seed.duration)<=.03);
   if(!bestBridge||matching.length>bestBridge.count)bestBridge={sceneId:matching[0].sceneId,count:matching.length,duration:seed.duration,kinds:new Set(matching.map(v=>v.kind)).size};
  }
  if(bestBridge&&bestBridge.count>=5&&bestBridge.count>=bridges.length*.8&&bestBridge.kinds>=3)repeat('same-transition-tempo','Same transition tempo every scene',`${bestBridge.count} of ${bridges.length} transitions run for the same ${bestBridge.duration.toFixed(2)}s, even though ${bestBridge.kinds} different transition kinds join different moments. A transition takes the time its moment needs — a chapter turn crosses slower than a comparison — not one clock for every bridge.`,bestBridge.sceneId);
 }
 // Varied objects, motion, framing and backgrounds do not hide a
 // composition that never uses the top of the frame: every object
 // and typography layer sitting in the lower half, scene after
 // scene, leaves the upper half bare while the line is spoken —
 // the small, low objects with empty top areas of the played
 // proof. One low scene can be a horizon; a video of them is a
 // strip at the bottom of the frame, not a composition. Earned
 // typography or an object in the upper frame carries it, a
 // setting plane occupying the top (mountains, skyline) carries
 // it too, and her own hand-placed or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(!content.length||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const upperSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&visualRect(e,p).y<35&&visualRect(e,p).h>=20);
   return {sceneId:s.id,low:!upperSetting&&contentBounds(content,p).minY>=50};
  }).filter((v):v is {sceneId:string;low:boolean}=>!!v);
  const lowScenes=composed.filter(v=>v.low);
  if(lowScenes.length>=5&&lowScenes.length>=composed.length*.8)repeat('content-sits-low','Content sits low every scene',`Every object and typography layer sits in the lower half of the frame in ${lowScenes.length} of ${composed.length} scenes, leaving the top half bare while each line is spoken. A composition uses the frame the line earns — the subject established in the frame, typography or a second object carrying the upper area when the line calls for it — not small objects in a strip at the bottom.`,lowScenes[0].sceneId);
 }
 // The mirror crowding: every object and typography layer in
 // the upper half, scene after scene, leaves the lower half bare
 // above the caption — a strip at the top of the frame, not a
 // composition, however varied the objects and motion are. One
 // high scene can be a sky subject; a video of them never uses
 // the lower frame. Earned typography or an object in the lower
 // frame carries it, a setting plane occupying the bottom
 // (riverbank, ground) carries it too, and her own hand-placed
 // or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(!content.length||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const lowerSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&visualRect(e,p).y+visualRect(e,p).h>65&&visualRect(e,p).h>=20);
   return {sceneId:s.id,high:!lowerSetting&&contentBounds(content,p).maxY<=50};
  }).filter((v):v is {sceneId:string;high:boolean}=>!!v);
  const highScenes=composed.filter(v=>v.high);
  if(highScenes.length>=5&&highScenes.length>=composed.length*.8)repeat('content-sits-high','Content sits high every scene',`Every object and typography layer sits in the upper half of the frame in ${highScenes.length} of ${composed.length} scenes, leaving the lower half bare while each line is spoken. A composition uses the frame the line earns — the subject established in the frame, typography or a second object carrying the lower area when the line calls for it — not every layer gathered at the top.`,highScenes[0].sceneId);
 }
 // The same crowding sideways: varied objects, motion and
 // backgrounds do not hide every object and typography layer
 // living in one half of the frame, scene after scene, while the
 // other half stays bare. One one-sided scene can be a subject
 // against open water, and alternating sides by line is
 // composition; the same half crowded in nearly every scene is a
 // strip down one side, not a composition. Earned typography or
 // an object on the other side carries that half, a setting plane
 // occupying it carries it too, and her own hand-placed or added
 // content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(!content.length||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const setting=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentAtLeast(e,p,20,20));
   const leftSetting=setting.some(e=>visualRect(e,p).x<35);
   const rightSetting=setting.some(e=>visualRect(e,p).x+visualRect(e,p).w>65);
   const bounds=contentBounds(content,p);
   const side=bounds.maxX<=50&&!rightSetting?'left':bounds.minX>=50&&!leftSetting?'right':null;
   return {sceneId:s.id,side};
  }).filter((v):v is {sceneId:string;side:'left'|'right'|null}=>!!v);
  for(const side of ['left','right'] as const){
   const crowded=composed.filter(v=>v.side===side);
   if(crowded.length>=5&&crowded.length>=composed.length*.8)repeat('content-one-side','Content crowded to one side every scene',`Every object and typography layer sits in the ${side} half of the frame in ${crowded.length} of ${composed.length} scenes, leaving the other half bare while each line is spoken. A composition uses the frame the line earns — the subject established in the frame, typography or a second object carrying the other side when the line calls for it — not every layer crowded into one half.`,crowded[0].sceneId);
  }
 }
 // Neither half crowded can still leave both sides bare: every
 // object and typography layer gathered into a narrow centre
 // column, scene after scene, uses neither side of the frame —
 // the one-sided check above cannot see it because the strip
 // crosses the middle. One centred scene can be a subject against
 // open space; a video of them is a column, not a composition.
 // Earned typography or an object reaching a side carries that
 // side, a setting plane reaching a side carries it too, and her
 // own hand-placed or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(!content.length||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const sideSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentAtLeast(e,p,20,20)&&(visualRect(e,p).x<25||visualRect(e,p).x+visualRect(e,p).w>75));
   const bounds=contentBounds(content,p);
   return {sceneId:s.id,strip:!sideSetting&&bounds.minX>=25&&bounds.maxX<=75};
  }).filter((v):v is {sceneId:string;strip:boolean}=>!!v);
  const stripScenes=composed.filter(v=>v.strip);
  if(stripScenes.length>=5&&stripScenes.length>=composed.length*.8)repeat('content-centre-strip','Content in a centre strip every scene',`Every object and typography layer sits in a narrow centre column in ${stripScenes.length} of ${composed.length} scenes, leaving both sides of the frame bare while each line is spoken. A composition uses the frame the line earns — the subject established in the frame, typography or a second object carrying a side when the line calls for it — not every layer gathered into the middle.`,stripScenes[0].sceneId);
 }
 // Varied position does not hide a tiny composition either: every
 // object and typography layer gathered into a small cluster —
 // moved around the frame so it is never low, one-sided or centred
 // twice — still leaves most of the frame bare while the line is
 // spoken, the small objects of the played proof at proper scale
 // nowhere. One small scene can be a distant subject; a video of
 // them is a thumbnail, not a composition. Earned typography or
 // an object at proper scale carries the frame, a large setting
 // plane carries it too, and her own hand-placed or added content
 // is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(!content.length||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const largeSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentAtLeast(e,p,40,30));
   const {spanX,spanY}=contentBounds(content,p);
   return {sceneId:s.id,small:!largeSetting&&spanX<=42&&spanY<=42};
  }).filter((v):v is {sceneId:string;small:boolean}=>!!v);
  const smallScenes=composed.filter(v=>v.small);
  if(smallScenes.length>=5&&smallScenes.length>=composed.length*.8)repeat('content-too-small','Content too small every scene',`Every object and typography layer is gathered into a small cluster in ${smallScenes.length} of ${composed.length} scenes, leaving most of the frame bare while each line is spoken, wherever the cluster sits. Objects are sized properly inside the frame with margin — the subject established at a scale the line earns, typography or a second object carrying the rest — not a thumbnail moved around the frame.`,smallScenes[0].sceneId);
 }
 // Varied objects, motion, framing and backgrounds do not hide a
 // crowded composition either: two comparable opaque objects
 // half-covering each other, scene after scene, read as one
 // stacked cluster however the cluster moves — the separate
 // layers she asked for never each get their own place. A slight
 // depth overlap, a small foreground accent against a large
 // object, an object resting on its setting plane, objects that
 // never share the screen, and her own hand-placed objects are
 // layering, not crowding.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.85&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   if(objects.length<2||objects.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   let crowded=false;
   for(let i=0;i<objects.length&&!crowded;i++)for(let j=i+1;j<objects.length;j++){
    const a=objects[i],b=objects[j];
    if(Math.max(startOf(a),startOf(b))>=Math.min(endOf(a),endOf(b)))continue;
    const ra=visualRect(a,p),rb=visualRect(b,p);
    const areaA=ra.w*ra.h,areaB=rb.w*rb.h;
    const shared=overlap(ra,rb);
    if(shared>=Math.min(areaA,areaB)*.45&&shared>=Math.max(areaA,areaB)*.25){crowded=true;break;}
   }
   return {sceneId:s.id,crowded};
  }).filter((v):v is {sceneId:string;crowded:boolean}=>!!v);
  const crowdedScenes=composed.filter(v=>v.crowded);
  if(crowdedScenes.length>=5&&crowdedScenes.length>=composed.length*.8)repeat('objects-overlap','Objects overlap every scene',`Two composed objects half-cover each other in ${crowdedScenes.length} of ${composed.length} scenes, so the separate layers read as one stacked cluster while each line is spoken. Composed objects each get their own place in the frame — overlap is depth or a relation the line earns, not the arrangement for the whole video.`,crowdedScenes[0].sceneId);
 }
 // Varied boxes do not hide fixed slot choreography either: the
 // companion sitting in the same direction from the main object —
 // always lower-right, always above — scene after scene is the
 // same arrangement moved around the frame, however the cluster
 // travels. One scene can place its relation where the line puts
 // it, and alternating sides by line is composition; a small
 // accent, a setting plane, objects that never share the screen,
 // a half-covering pair already said above, and her own
 // hand-placed objects are layering, not choreography.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   if(objects.length<2)return null;
   const [main,companion]=objects;
   if(main.manualAdded||companion.manualAdded||[main,companion].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const mainArea=extentArea(main,p),compArea=extentArea(companion,p);
   if(compArea<mainArea*.25)return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(companion))>=Math.min(endOf(main),endOf(companion)))return null;
   const shared=overlap(visualRect(main,p),visualRect(companion,p));
   if(shared>=Math.min(mainArea,compArea)*.45&&shared>=Math.max(mainArea,compArea)*.25)return null;
   const dx=(companion.x+companion.width/2)-(main.x+main.width/2);
   const dy=(companion.y+companion.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat('same-companion-direction','Same companion placement every scene',`The companion object sits ${direction} the main object in ${c.count} of ${composed.length} scenes, wherever the pair travels in the frame. Composed objects are placed as each line relates them — beside, above, answering from the other side — not in one fixed slot relative to the subject for the whole video.`,c.sceneId);
 }
 // Varied direction does not hide a fixed ring either: the
 // companion circling the main object at exactly the same centre
 // distance — right in one scene, below in the next, upper-left
 // after that — is one spacing template rotated around the
 // subject, however the pair travels and whatever the objects are.
 // Nearer or farther as the line relates them is composition, the
 // same pair keeping its distance is continuity, a small accent,
 // a setting plane, objects that never share the screen, a
 // half-covering pair and her own hand-placed objects are
 // layering, and a fixed slot already said above covers the
 // arrangement, so this is not a duplicate finding.
 if(!issues.some(i=>i.title==='Same companion placement every scene')){
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   if(objects.length<2)return null;
   const [main,companion]=objects;
   if(main.manualAdded||companion.manualAdded||[main,companion].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const mainArea=extentArea(main,p),compArea=extentArea(companion,p);
   if(compArea<mainArea*.25)return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(companion))>=Math.min(endOf(main),endOf(companion)))return null;
   const shared=overlap(visualRect(main,p),visualRect(companion,p));
   if(shared>=Math.min(mainArea,compArea)*.45&&shared>=Math.max(mainArea,compArea)*.25)return null;
   const dx=(companion.x+companion.width/2)-(main.x+main.width/2);
   const dy=(companion.y+companion.height/2)-(main.y+main.height/2);
   const distance=Math.hypot(dx,dy);
   const nameOf=(e:CanvasElement)=>(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
   return {sceneId:s.id,distance:distance<18?null:distance,pair:nameOf(main)+'|'+nameOf(companion)};
  }).filter((v):v is {sceneId:string;distance:number|null;pair:string}=>!!v);
  let best:{sceneId:string;count:number;distance:number}|null=null;
  for(const seed of composed){
   if(seed.distance===null)continue;
   const matched=composed.filter(v=>v.distance!==null&&Math.abs(v.distance-seed.distance!)<=1.5);
   if(new Set(matched.map(v=>v.pair)).size<3)continue;
   if(!best||matched.length>best.count)best={sceneId:seed.sceneId,count:matched.length,distance:seed.distance};
  }
  if(best&&best.count>=5&&best.count>=composed.length*.8)repeat('same-companion-distance','Same companion distance every scene',`The companion object sits the same distance from the main object in ${best.count} of ${composed.length} scenes, circling it at one fixed spacing however its direction changes. Composed objects are placed nearer or farther as each line relates them — close when the line joins them, apart when it separates them — not on one ring around the subject for the whole video.`,best.sceneId);
 }
 // A varied companion does not hide fixed slot choreography in
 // the rest of the cast either: the extra object sitting in the
 // same direction from the main object — always upper-right,
 // always below — scene after scene is the same arrangement moved
 // around the frame, however the companion is placed. One scene
 // can place its third thing where the line puts it, and
 // alternating sides by line is composition; a small accent, a
 // setting plane, objects that never share the screen, a
 // half-covering pair already said above, and her own hand-placed
 // objects are layering, not choreography.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   if(objects.length<3)return null;
   const [main,,extra]=objects;
   if(main.manualAdded||extra.manualAdded||[main,extra].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const mainArea=extentArea(main,p),extraArea=extentArea(extra,p);
   if(extraArea<mainArea*.15)return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(extra))>=Math.min(endOf(main),endOf(extra)))return null;
   const shared=overlap(visualRect(main,p),visualRect(extra,p));
   if(shared>=Math.min(mainArea,extraArea)*.45&&shared>=Math.max(mainArea,extraArea)*.25)return null;
   const dx=(extra.x+extra.width/2)-(main.x+main.width/2);
   const dy=(extra.y+extra.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat('same-extra-direction','Same extra-object placement every scene',`An extra object sits ${direction} the main object in ${c.count} of ${composed.length} scenes with extra objects, wherever the cast travels in the frame and however the companion is placed. Composed objects are placed as each line relates them — beside, above, answering from the other side — not in one fixed slot relative to the subject for the whole video.`,c.sceneId);
 }
 // A varied companion and extra do not hide fixed slot
 // choreography in the rest of the cast either: the fourth object
 // sitting in the same direction from the main object — always
 // upper-right, always below — scene after scene is the same
 // arrangement moved around the frame, however the second and
 // third things are placed. One scene can place its fourth thing
 // where the line puts it, and alternating sides by line is
 // composition; a small accent, a setting plane, objects that
 // never share the screen, a half-covering pair already said
 // above, and her own hand-placed objects are layering, not
 // choreography. An extra-object slot already said above covers
 // the fixed arrangement, so this is not a duplicate finding.
 if(!issues.some(i=>i.title==='Same extra-object placement every scene')){
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   if(objects.length<4)return null;
   const [main,,,fourth]=objects;
   if(main.manualAdded||fourth.manualAdded||[main,fourth].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const mainArea=extentArea(main,p),fourthArea=extentArea(fourth,p);
   if(fourthArea<mainArea*.15)return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(fourth))>=Math.min(endOf(main),endOf(fourth)))return null;
   const shared=overlap(visualRect(main,p),visualRect(fourth,p));
   if(shared>=Math.min(mainArea,fourthArea)*.45&&shared>=Math.max(mainArea,fourthArea)*.25)return null;
   const dx=(fourth.x+fourth.width/2)-(main.x+main.width/2);
   const dy=(fourth.y+fourth.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat('same-fourth-direction','Same fourth-object placement every scene',`A fourth object sits ${direction} the main object in ${c.count} of ${composed.length} scenes with four objects, wherever the cast travels in the frame and however the companion and extra objects are placed. Composed objects are placed as each line relates them — beside, above, answering from the other side — not in one fixed slot relative to the subject for the whole video.`,c.sceneId);
 }
 // A varied companion, extra and fourth do not hide fixed slot
 // choreography in the rest of the cast either: the fifth object
 // sitting in the same direction from the main object — always
 // lower-left, always above — scene after scene is the same
 // arrangement moved around the frame, however the earlier things
 // are placed. One scene can place its fifth thing where the line
 // puts it, and alternating sides by line is composition; a small
 // accent, a setting plane, objects that never share the screen, a
 // half-covering pair already said above, and her own hand-placed
 // objects are layering, not choreography. An extra- or
 // fourth-object slot already said above covers the fixed
 // arrangement, so this is not a duplicate finding.
 if(!issues.some(i=>i.title==='Same extra-object placement every scene'||i.title==='Same fourth-object placement every scene')){
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   if(objects.length<5)return null;
   const [main,,,,fifth]=objects;
   if(main.manualAdded||fifth.manualAdded||[main,fifth].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const mainArea=extentArea(main,p),fifthArea=extentArea(fifth,p);
   if(fifthArea<mainArea*.15)return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(fifth))>=Math.min(endOf(main),endOf(fifth)))return null;
   const shared=overlap(visualRect(main,p),visualRect(fifth,p));
   if(shared>=Math.min(mainArea,fifthArea)*.45&&shared>=Math.max(mainArea,fifthArea)*.25)return null;
   const dx=(fifth.x+fifth.width/2)-(main.x+main.width/2);
   const dy=(fifth.y+fifth.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat('same-fifth-direction','Same fifth-object placement every scene',`A fifth object sits ${direction} the main object in ${c.count} of ${composed.length} scenes with five objects, wherever the cast travels in the frame and however the earlier objects are placed. Composed objects are placed as each line relates them — beside, above, answering from the other side — not in one fixed slot relative to the subject for the whole video.`,c.sceneId);
 }
 // A varied cast through the fifth object does not hide fixed
 // slot choreography deeper in the cast either: a composed scene
 // runs well past five objects, and the sixth, seventh or later
 // object sitting in the same direction from the main object —
 // always lower-left, always above — scene after scene is the
 // same arrangement moved around the frame, however the earlier
 // things are placed. The rank is judged, not a named rank list,
 // so no later object hides behind a varied earlier cast. One
 // scene can place its late thing where the line puts it, and
 // alternating sides by line is composition; a small accent, a
 // setting plane, objects that never share the screen, a
 // half-covering pair already said above, and her own hand-placed
 // objects are layering, not choreography. An extra-, fourth- or
 // fifth-object slot already said above covers the fixed
 // arrangement, so this is not a duplicate finding, and the first
 // late rank found fixed says it for the deeper cast.
 if(!issues.some(i=>i.title==='Same extra-object placement every scene'||i.title==='Same fourth-object placement every scene'||i.title==='Same fifth-object placement every scene')){
  const ordinal=(n:number)=>['sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'][n-6]??`${n}th`;
  const maxRank=Math.max(0,...p.scenes.map(s=>s.elements.length));
  for(let rank=5;rank<maxRank;rank++){
   const composed=p.scenes.map(s=>{
    if(s.manualAdded)return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    if(objects.length<=rank)return null;
    const main=objects[0],late=objects[rank];
    if(main.manualAdded||late.manualAdded||[main,late].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
    const mainArea=extentArea(main,p),lateArea=extentArea(late,p);
    if(lateArea<mainArea*.15)return null;
    const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
    const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
    if(Math.max(startOf(main),startOf(late))>=Math.min(endOf(main),endOf(late)))return null;
    const shared=overlap(visualRect(main,p),visualRect(late,p));
    if(shared>=Math.min(mainArea,lateArea)*.45&&shared>=Math.max(mainArea,lateArea)*.25)return null;
    const dx=(late.x+late.width/2)-(main.x+main.width/2);
    const dy=(late.y+late.height/2)-(main.y+main.height/2);
    if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
    const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
    const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
    return {sceneId:s.id,direction};
   }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
   const directionCounts=new Map<string,{sceneId:string;count:number}>();
   for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
   let said=false;
   for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8){repeat(`same-${ordinal(rank+1)}-direction`,`Same ${ordinal(rank+1)}-object placement every scene`,`A ${ordinal(rank+1)} object sits ${direction} the main object in ${c.count} of ${composed.length} scenes with a ${ordinal(rank+1)} object, wherever the cast travels in the frame and however the earlier objects are placed. Composed objects are placed as each line relates them — beside, above, answering from the other side — not in one fixed slot relative to the subject for the whole video.`,c.sceneId);said=true;break;}
   if(said)break;
  }
 }
 // Varied direction does not hide a fixed ring in the rest of
 // the cast either: an extra, fourth, fifth or later object
 // circling the main object at exactly the same centre distance
 // — right in one scene, below in the next, upper-left after
 // that — is one spacing template rotated around the subject,
 // however the companion is placed. The rank is judged, not a
 // named rank list, so no deeper object hides behind a varied
 // earlier cast. Nearer or farther as the line relates them is
 // composition, the same pair keeping its distance is
 // continuity, a small accent, a setting plane, objects that
 // never share the screen, a half-covering pair and her own
 // hand-placed objects are layering, and a fixed slot or an
 // earlier ring already said above covers the arrangement, so
 // this is not a duplicate finding.
 {
  const ordinal=(n:number)=>['sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'][n-6]??`${n}th`;
  const channels=[
   {rank:2,key:'same-extra-distance',title:'Same extra-object distance every scene',noun:'An extra object',cast:'scenes with extra objects',said:['Same extra-object placement every scene','Same companion distance every scene']},
   {rank:3,key:'same-fourth-distance',title:'Same fourth-object distance every scene',noun:'A fourth object',cast:'scenes with four objects',said:['Same fourth-object placement every scene','Same companion distance every scene','Same extra-object distance every scene']},
   {rank:4,key:'same-fifth-distance',title:'Same fifth-object distance every scene',noun:'A fifth object',cast:'scenes with five objects',said:['Same fifth-object placement every scene','Same companion distance every scene','Same extra-object distance every scene','Same fourth-object distance every scene']},
  ];
  const maxRank=Math.max(0,...p.scenes.map(s=>s.elements.length));
  for(let rank=5;rank<maxRank;rank++)channels.push({rank,key:`same-${ordinal(rank+1)}-distance`,title:`Same ${ordinal(rank+1)}-object distance every scene`,noun:`A ${ordinal(rank+1)} object`,cast:`scenes with a ${ordinal(rank+1)} object`,said:[`Same ${ordinal(rank+1)}-object placement every scene`,'Same companion distance every scene','Same extra-object distance every scene','Same fourth-object distance every scene','Same fifth-object distance every scene',...Array.from({length:rank-5},(_,j)=>`Same ${ordinal(j+6)}-object distance every scene`)]});
  for(const ch of channels){
   if(ch.said.some(t=>issues.some(i=>i.title===t)))continue;
   const composed=p.scenes.map(s=>{
    if(s.manualAdded)return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    if(objects.length<=ch.rank)return null;
    const main=objects[0],other=objects[ch.rank];
    if(main.manualAdded||other.manualAdded||[main,other].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
    const mainArea=extentArea(main,p),otherArea=extentArea(other,p);
    if(otherArea<mainArea*.15)return null;
    const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
    const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
    if(Math.max(startOf(main),startOf(other))>=Math.min(endOf(main),endOf(other)))return null;
    const shared=overlap(visualRect(main,p),visualRect(other,p));
    if(shared>=Math.min(mainArea,otherArea)*.45&&shared>=Math.max(mainArea,otherArea)*.25)return null;
    const dx=(other.x+other.width/2)-(main.x+main.width/2);
    const dy=(other.y+other.height/2)-(main.y+main.height/2);
    const distance=Math.hypot(dx,dy);
    const nameOf=(e:CanvasElement)=>(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
    return {sceneId:s.id,distance:distance<18?null:distance,pair:nameOf(main)+'|'+nameOf(other)};
   }).filter((v):v is {sceneId:string;distance:number|null;pair:string}=>!!v);
   let best:{sceneId:string;count:number}|null=null;
   for(const seed of composed){
    if(seed.distance===null)continue;
    const matched=composed.filter(v=>v.distance!==null&&Math.abs(v.distance-seed.distance!)<=1.5);
    if(new Set(matched.map(v=>v.pair)).size<3)continue;
    if(!best||matched.length>best.count)best={sceneId:seed.sceneId,count:matched.length};
   }
   if(best&&best.count>=5&&best.count>=composed.length*.8)repeat(ch.key,ch.title,`${ch.noun} sits the same distance from the main object in ${best.count} of ${composed.length} ${ch.cast}, circling it at one fixed spacing however its direction and the rest of the cast change. Composed objects are placed nearer or farther as each line relates them — close when the line joins them, apart when it separates them — not on one ring around the subject for the whole video.`,best.sceneId);
  }
 }
 // Varied cast slots do not hide fixed typography choreography
 // either: the headline sitting in the same direction from the main
 // object — always upper-left, always below — scene after scene is
 // the same arrangement moved around the frame, however the pair
 // travels and even where the typography itself is earned by a
 // question or a figure. One scene can place its words where the
 // line puts them, and alternating sides by line is composition; a
 // small label, type and object that never share the screen, a
 // headline half-covering the object already said per scene, and
 // her own hand-placed type or object are layering, not
 // choreography.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
   if(!objects.length||!head)return null;
   const main=objects[0];
   if(main.manualAdded||head.manualAdded||[main,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(head))>=Math.min(endOf(main),endOf(head)))return null;
   const mainArea=extentArea(main,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(main,p),visualRect(head,p));
   if(shared>=Math.min(mainArea,headArea)*.45&&shared>=Math.max(mainArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(main.x+main.width/2);
   const dy=(head.y+head.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat('same-typography-direction','Same typography placement every scene',`The headline sits ${direction} the main object in ${c.count} of ${composed.length} scenes with typography, wherever the pair travels in the frame. Typography is placed as each line and composition need it — answering the subject from the side the line earns — not in one fixed slot relative to the object for the whole video.`,c.sceneId);
 }
 // A varied headline does not hide fixed slot choreography in the
 // rest of the typography either: the eyebrow always upper-left of
 // the main object, or the support line always below it, scene
 // after scene is the same arrangement moved around the frame,
 // however the pair travels. One scene can place its words where
 // the line puts them, and alternating sides by line is
 // composition; a small label, a reality marker keeping its
 // place, type and object that never share the screen, a
 // half-covering pair already said per scene, and her own
 // hand-placed type or object are layering, not choreography. A
 // headline or eyebrow slot already said above covers the fixed
 // arrangement, so the next channel is not a duplicate finding.
 for(const ch of [
  {key:'same-eyebrow-direction',title:'Same eyebrow placement every scene',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-direction',title:'Same support-text placement every scene',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(ch.noun==='eyebrow'&&issues.some(i=>i.title==='Same typography placement every scene'))break;
  if(ch.noun==='support line'&&issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'))break;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(!objects.length||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];
   if(main.manualAdded||head.manualAdded||[main,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(head))>=Math.min(endOf(main),endOf(head)))return null;
   const mainArea=extentArea(main,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(main,p),visualRect(head,p));
   if(shared>=Math.min(mainArea,headArea)*.45&&shared>=Math.max(mainArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(main.x+main.width/2);
   const dy=(head.y+head.height/2)-(main.y+main.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the main object in ${c.count} of ${composed.length} scenes with typography, wherever the pair travels in the frame. Typography is placed as each line and composition need it — answering the subject from the side the line earns — not in one fixed slot relative to the object for the whole video.`,c.sceneId);
 }
 // Typography varied beside the main object can still keep one
 // fixed slot beside the companion — the headline always upper-left
 // of the second object, scene after scene, is the same arrangement
 // moved around the frame, however the cast travels. The same
 // choreography in the eyebrow or the support line counts too. A
 // small label, a reality marker keeping its place, a small accent
 // or setting plane beside the type, type and companion that never
 // share the screen, a half-covering pair already said per scene,
 // and her own hand-placed type or object are layering, not
 // choreography. A typography slot beside the main object already
 // said above covers the fixed arrangement, so this is not a
 // duplicate finding.
 for(const ch of [
  {key:'same-typography-companion-direction',title:'Same typography placement beside the companion every scene',noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-eyebrow-companion-direction',title:'Same eyebrow placement beside the companion every scene',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-companion-direction',title:'Same support-text placement beside the companion every scene',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'||i.title==='Same support-text placement every scene'))break;
  if(ch.noun==='eyebrow'&&issues.some(i=>i.title==='Same typography placement beside the companion every scene'))break;
  if(ch.noun==='support line'&&issues.some(i=>i.title==='Same typography placement beside the companion every scene'||i.title==='Same eyebrow placement beside the companion every scene'))break;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(objects.length<2||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];const companion=objects[1];
   if(!extentAtLeast(companion,p,12,10)||extentArea(companion,p)<extentArea(main,p)*.25)return null;
   if(companion.manualAdded||head.manualAdded||[companion,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(companion),startOf(head))>=Math.min(endOf(companion),endOf(head)))return null;
   const companionArea=extentArea(companion,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(companion,p),visualRect(head,p));
   if(shared>=Math.min(companionArea,headArea)*.45&&shared>=Math.max(companionArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(companion.x+companion.width/2);
   const dy=(head.y+head.height/2)-(companion.y+companion.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the companion object in ${c.count} of ${composed.length} scenes with a companion, wherever the cast travels in the frame and however the typography sits beside the main object. Typography is placed as each line and composition need it — answering the cast from the side the line earns — not in one fixed slot beside the second object for the whole video.`,c.sceneId);
 }
 // Typography varied beside the main and companion objects can
 // still keep one fixed slot beside the extra object — the headline
 // always upper-left of the third object, scene after scene, is the
 // same arrangement moved around the frame, however the cast
 // travels. The same choreography in the eyebrow or the support
 // line counts too. A small label, a reality marker keeping its
 // place, a small accent or setting plane beside the type, type and
 // extra object that never share the screen, a half-covering pair
 // already said per scene, and her own hand-placed type or object
 // are layering, not choreography. A typography slot beside the
 // main or companion object already said above covers the fixed
 // arrangement, so this is not a duplicate finding.
 for(const ch of [
  {key:'same-typography-extra-direction',title:'Same typography placement beside the extra object every scene',noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-eyebrow-extra-direction',title:'Same eyebrow placement beside the extra object every scene',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-extra-direction',title:'Same support-text placement beside the extra object every scene',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'||i.title==='Same support-text placement every scene'||i.title==='Same typography placement beside the companion every scene'||i.title==='Same eyebrow placement beside the companion every scene'||i.title==='Same support-text placement beside the companion every scene'))break;
  if(ch.noun==='eyebrow'&&issues.some(i=>i.title==='Same typography placement beside the extra object every scene'))break;
  if(ch.noun==='support line'&&issues.some(i=>i.title==='Same typography placement beside the extra object every scene'||i.title==='Same eyebrow placement beside the extra object every scene'))break;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(objects.length<3||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];const extra=objects[2];
   if(!extentAtLeast(extra,p,12,10)||extentArea(extra,p)<extentArea(main,p)*.15)return null;
   if(extra.manualAdded||head.manualAdded||[extra,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(extra),startOf(head))>=Math.min(endOf(extra),endOf(head)))return null;
   const extraArea=extentArea(extra,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(extra,p),visualRect(head,p));
   if(shared>=Math.min(extraArea,headArea)*.45&&shared>=Math.max(extraArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(extra.x+extra.width/2);
   const dy=(head.y+head.height/2)-(extra.y+extra.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the extra object in ${c.count} of ${composed.length} scenes with an extra object, wherever the cast travels in the frame and however the typography sits beside the main and companion objects. Typography is placed as each line and composition need it — answering the cast from the side the line earns — not in one fixed slot beside the third object for the whole video.`,c.sceneId);
 }
 // Typography varied beside the main, companion and extra objects
 // can still keep one fixed slot beside the fourth object — the
 // headline always upper-left of the fourth object, scene after
 // scene, is the same arrangement moved around the frame, however
 // the cast travels. The same choreography in the eyebrow or the
 // support line counts too. A small label, a reality marker keeping
 // its place, a small accent or setting plane beside the type, type
 // and fourth object that never share the screen, a half-covering
 // pair already said per scene, and her own hand-placed type or
 // object are layering, not choreography. A typography slot beside
 // the main, companion or extra object already said above covers
 // the fixed arrangement, so this is not a duplicate finding.
 for(const ch of [
  {key:'same-typography-fourth-direction',title:'Same typography placement beside the fourth object every scene',noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-eyebrow-fourth-direction',title:'Same eyebrow placement beside the fourth object every scene',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-fourth-direction',title:'Same support-text placement beside the fourth object every scene',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'||i.title==='Same support-text placement every scene'||i.title==='Same typography placement beside the companion every scene'||i.title==='Same eyebrow placement beside the companion every scene'||i.title==='Same support-text placement beside the companion every scene'||i.title==='Same typography placement beside the extra object every scene'||i.title==='Same eyebrow placement beside the extra object every scene'||i.title==='Same support-text placement beside the extra object every scene'))break;
  if(ch.noun==='eyebrow'&&issues.some(i=>i.title==='Same typography placement beside the fourth object every scene'))break;
  if(ch.noun==='support line'&&issues.some(i=>i.title==='Same typography placement beside the fourth object every scene'||i.title==='Same eyebrow placement beside the fourth object every scene'))break;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(objects.length<4||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];const fourth=objects[3];
   if(!extentAtLeast(fourth,p,12,10)||extentArea(fourth,p)<extentArea(main,p)*.15)return null;
   if(fourth.manualAdded||head.manualAdded||[fourth,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(fourth),startOf(head))>=Math.min(endOf(fourth),endOf(head)))return null;
   const fourthArea=extentArea(fourth,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(fourth,p),visualRect(head,p));
   if(shared>=Math.min(fourthArea,headArea)*.45&&shared>=Math.max(fourthArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(fourth.x+fourth.width/2);
   const dy=(head.y+head.height/2)-(fourth.y+fourth.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the fourth object in ${c.count} of ${composed.length} scenes with a fourth object, wherever the cast travels in the frame and however the typography sits beside the main, companion and extra objects. Typography is placed as each line and composition need it — answering the cast from the side the line earns — not in one fixed slot beside the fourth object for the whole video.`,c.sceneId);
 }
 // Typography varied beside the main, companion, extra and fourth
 // objects can still keep one fixed slot beside the fifth object —
 // the headline always upper-left of the fifth object, scene after
 // scene, is the same arrangement moved around the frame, however
 // the cast travels. The same choreography in the eyebrow or the
 // support line counts too. A small label, a reality marker keeping
 // its place, a small accent or setting plane beside the type, type
 // and fifth object that never share the screen, a half-covering
 // pair already said per scene, and her own hand-placed type or
 // object are layering, not choreography. A typography slot beside
 // the main, companion, extra or fourth object already said above
 // covers the fixed arrangement, so this is not a duplicate finding.
 for(const ch of [
  {key:'same-typography-fifth-direction',title:'Same typography placement beside the fifth object every scene',noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-eyebrow-fifth-direction',title:'Same eyebrow placement beside the fifth object every scene',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-fifth-direction',title:'Same support-text placement beside the fifth object every scene',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'||i.title==='Same support-text placement every scene'||i.title==='Same typography placement beside the companion every scene'||i.title==='Same eyebrow placement beside the companion every scene'||i.title==='Same support-text placement beside the companion every scene'||i.title==='Same typography placement beside the extra object every scene'||i.title==='Same eyebrow placement beside the extra object every scene'||i.title==='Same support-text placement beside the extra object every scene'||i.title==='Same typography placement beside the fourth object every scene'||i.title==='Same eyebrow placement beside the fourth object every scene'||i.title==='Same support-text placement beside the fourth object every scene'))break;
  if(ch.noun==='eyebrow'&&issues.some(i=>i.title==='Same typography placement beside the fifth object every scene'))break;
  if(ch.noun==='support line'&&issues.some(i=>i.title==='Same typography placement beside the fifth object every scene'||i.title==='Same eyebrow placement beside the fifth object every scene'))break;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(objects.length<5||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];const fifth=objects[4];
   if(!extentAtLeast(fifth,p,12,10)||extentArea(fifth,p)<extentArea(main,p)*.15)return null;
   if(fifth.manualAdded||head.manualAdded||[fifth,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(fifth),startOf(head))>=Math.min(endOf(fifth),endOf(head)))return null;
   const fifthArea=extentArea(fifth,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(fifth,p),visualRect(head,p));
   if(shared>=Math.min(fifthArea,headArea)*.45&&shared>=Math.max(fifthArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(fifth.x+fifth.width/2);
   const dy=(head.y+head.height/2)-(fifth.y+fifth.height/2);
   if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
   const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
   const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
   return {sceneId:s.id,direction};
  }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
  const directionCounts=new Map<string,{sceneId:string;count:number}>();
  for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
  for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the fifth object in ${c.count} of ${composed.length} scenes with a fifth object, wherever the cast travels in the frame and however the typography sits beside the main, companion, extra and fourth objects. Typography is placed as each line and composition need it — answering the cast from the side the line earns — not in one fixed slot beside the fifth object for the whole video.`,c.sceneId);
 }
 // Typography varied beside the cast through the fifth object
 // can still keep one fixed slot beside a sixth or later object —
 // a composed scene runs well past five objects, and the headline
 // always upper-left of the sixth, seventh or later object, scene
 // after scene, is the same arrangement moved around the frame,
 // however the cast travels. The rank is judged, not a named rank
 // list, so no later object hides behind a varied earlier cast,
 // and the same choreography in the eyebrow or the support line
 // counts too. A small label, a reality marker keeping its place,
 // a small accent or setting plane beside the type, type and late
 // object that never share the screen, a half-covering pair
 // already said per scene, and her own hand-placed type or object
 // are layering, not choreography. A typography slot beside the
 // main, companion, extra, fourth or fifth object already said
 // above covers the fixed arrangement, so this is not a duplicate
 // finding, and the first late rank found fixed says it for the
 // deeper cast.
 if(!issues.some(i=>i.title==='Same typography placement every scene'||i.title==='Same eyebrow placement every scene'||i.title==='Same support-text placement every scene'||i.title==='Same typography placement beside the companion every scene'||i.title==='Same eyebrow placement beside the companion every scene'||i.title==='Same support-text placement beside the companion every scene'||i.title==='Same typography placement beside the extra object every scene'||i.title==='Same eyebrow placement beside the extra object every scene'||i.title==='Same support-text placement beside the extra object every scene'||i.title==='Same typography placement beside the fourth object every scene'||i.title==='Same eyebrow placement beside the fourth object every scene'||i.title==='Same support-text placement beside the fourth object every scene'||i.title==='Same typography placement beside the fifth object every scene'||i.title==='Same eyebrow placement beside the fifth object every scene'||i.title==='Same support-text placement beside the fifth object every scene')){
  const ordinal=(n:number)=>['sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'][n-6]??`${n}th`;
  const maxRank=Math.max(0,...p.scenes.map(s=>s.elements.length));
  let said=false;
  for(let rank=5;rank<maxRank&&!said;rank++){
   for(const ch of [
    {key:`same-typography-${ordinal(rank+1)}-direction`,title:`Same typography placement beside the ${ordinal(rank+1)} object every scene`,noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
    {key:`same-eyebrow-${ordinal(rank+1)}-direction`,title:`Same eyebrow placement beside the ${ordinal(rank+1)} object every scene`,noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
    {key:`same-support-text-${ordinal(rank+1)}-direction`,title:`Same support-text placement beside the ${ordinal(rank+1)} object every scene`,noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   ]){
    const composed=p.scenes.map(s=>{
     if(s.manualAdded)return null;
     const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
     const head=ch.pick(s);
     if(objects.length<=rank||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
     const main=objects[0];const late=objects[rank];
     if(!extentAtLeast(late,p,12,10)||extentArea(late,p)<extentArea(main,p)*.15)return null;
     if(late.manualAdded||head.manualAdded||[late,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
     const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
     const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
     if(Math.max(startOf(late),startOf(head))>=Math.min(endOf(late),endOf(head)))return null;
     const lateArea=extentArea(late,p),headArea=extentArea(head,p);
     const shared=overlap(visualRect(late,p),visualRect(head,p));
     if(shared>=Math.min(lateArea,headArea)*.45&&shared>=Math.max(lateArea,headArea)*.25)return null;
     const dx=(head.x+head.width/2)-(late.x+late.width/2);
     const dy=(head.y+head.height/2)-(late.y+late.height/2);
     if(Math.hypot(dx,dy)<18)return {sceneId:s.id,direction:null};
     const sector=Math.round(Math.atan2(dy,dx)/(Math.PI/4));
     const direction=['to the right of','at the lower right of','below','at the lower left of','to the left of','at the upper left of','above','at the upper right of'][(sector+8)%8];
     return {sceneId:s.id,direction};
    }).filter((v):v is {sceneId:string;direction:string|null}=>!!v);
    const directionCounts=new Map<string,{sceneId:string;count:number}>();
    for(const v of composed){if(!v.direction)continue;const c=directionCounts.get(v.direction);if(c)c.count++;else directionCounts.set(v.direction,{sceneId:v.sceneId,count:1});}
    for(const [direction,c] of directionCounts)if(c.count>=5&&c.count>=composed.length*.8){repeat(ch.key,ch.title,`The ${ch.noun} sits ${direction} the ${ordinal(rank+1)} object in ${c.count} of ${composed.length} scenes with a ${ordinal(rank+1)} object, wherever the cast travels in the frame and however the typography sits beside the earlier objects. Typography is placed as each line and composition need it — answering the cast from the side the line earns — not in one fixed slot beside the ${ordinal(rank+1)} object for the whole video.`,c.sceneId);said=true;break;}
    if(said)break;
   }
  }
 }
 // Varied typography direction does not hide a fixed ring either:
 // the headline, eyebrow or support line circling the main object
 // at exactly the same centre distance — right in one scene, below
 // in the next, upper-left after that — is one spacing template
 // rotated around the subject, however the pair travels and
 // whatever the words are. Nearer or farther as the line and
 // composition need is design, the same subject and words keeping
 // their distance is continuity, a small label, a reality marker
 // keeping its place, type and object that never share the screen,
 // a half-covering pair and her own hand-placed type or object are
 // layering, and a fixed slot or an earlier typography ring
 // already said above covers the arrangement, so this is not a
 // duplicate finding.
 for(const ch of [
  {key:'same-typography-distance',title:'Same typography distance every scene',noun:'headline',minW:18,minH:6,slot:'Same typography placement every scene',said:[] as string[],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-eyebrow-distance',title:'Same eyebrow distance every scene',noun:'eyebrow',minW:14,minH:4,slot:'Same eyebrow placement every scene',said:['Same typography distance every scene'],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  {key:'same-support-text-distance',title:'Same support-text distance every scene',noun:'support line',minW:18,minH:5,slot:'Same support-text placement every scene',said:['Same typography distance every scene','Same eyebrow distance every scene'],pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
 ]){
  if(issues.some(i=>i.title===ch.slot||ch.said.includes(i.title)))continue;
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const head=ch.pick(s);
   if(!objects.length||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
   const main=objects[0];
   if(main.manualAdded||head.manualAdded||[main,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(startOf(main),startOf(head))>=Math.min(endOf(main),endOf(head)))return null;
   const mainArea=extentArea(main,p),headArea=extentArea(head,p);
   const shared=overlap(visualRect(main,p),visualRect(head,p));
   if(shared>=Math.min(mainArea,headArea)*.45&&shared>=Math.max(mainArea,headArea)*.25)return null;
   const dx=(head.x+head.width/2)-(main.x+main.width/2);
   const dy=(head.y+head.height/2)-(main.y+main.height/2);
   const distance=Math.hypot(dx,dy);
   const nameOf=(e:CanvasElement)=>(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
   return {sceneId:s.id,distance:distance<18?null:distance,pair:nameOf(main)+'|'+normWords(head.text).join(' ')};
  }).filter((v):v is {sceneId:string;distance:number|null;pair:string}=>!!v);
  let best:{sceneId:string;count:number}|null=null;
  for(const seed of composed){
   if(seed.distance===null)continue;
   const matched=composed.filter(v=>v.distance!==null&&Math.abs(v.distance-seed.distance!)<=1.5);
   if(new Set(matched.map(v=>v.pair)).size<3)continue;
   if(!best||matched.length>best.count)best={sceneId:seed.sceneId,count:matched.length};
  }
  if(best&&best.count>=5&&best.count>=composed.length*.8)repeat(ch.key,ch.title,`The ${ch.noun} sits the same distance from the main object in ${best.count} of ${composed.length} scenes with typography, circling it at one fixed spacing however its direction and words change. Typography is placed nearer or farther as each line and composition need it — answering the subject from where the line earns — not on one ring around the object for the whole video.`,best.sceneId);
 }
 // Typography varied in distance from the main object can still
 // keep a fixed ring around the rest of the cast: the headline
 // circling the companion, extra, fourth, fifth or later object
 // at exactly the same centre distance — right in one scene,
 // below in the next — is one spacing template rotated around
 // that object, however the main object and words change. The
 // rank is judged, not a named rank list, so no deeper object
 // hides behind a varied earlier cast. The same ring in the
 // eyebrow or support line counts too. Nearer or
 // farther as the line needs is design, the same object and
 // words keeping their distance is continuity, a small label, a
 // reality marker, a small accent or setting plane, type and
 // object that never share the screen, a half-covering pair and
 // her own hand-placed type or object are layering, and a fixed
 // slot beside that object, a main-object ring, an earlier
 // typography channel or an earlier cast ring already said
 // above covers the arrangement, so this is not a duplicate.
 const castRanks=[
  {rank:1,object:'companion',cast:'scenes with a companion',minRatio:.25},
  {rank:2,object:'extra object',cast:'scenes with extra objects',minRatio:.15},
  {rank:3,object:'fourth object',cast:'scenes with four objects',minRatio:.15},
  {rank:4,object:'fifth object',cast:'scenes with five objects',minRatio:.15},
 ];
 {
  const ordinal=(n:number)=>['sixth','seventh','eighth','ninth','tenth','eleventh','twelfth','thirteenth','fourteenth','fifteenth','sixteenth','seventeenth','eighteenth','nineteenth','twentieth'][n-6]??`${n}th`;
  const maxRank=Math.max(0,...p.scenes.map(s=>s.elements.length));
  for(let rank=5;rank<maxRank;rank++)castRanks.push({rank,object:`${ordinal(rank+1)} object`,cast:`scenes with a ${ordinal(rank+1)} object`,minRatio:.15});
 }
 for(const rank of castRanks){
  for(const ch of [
   {key:'same-typography',title:'Same typography distance',noun:'headline',minW:18,minH:6,mainTitle:'Same typography distance every scene',slotTitle:'Same typography placement',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-eyebrow',title:'Same eyebrow distance',noun:'eyebrow',minW:14,minH:4,mainTitle:'Same eyebrow distance every scene',slotTitle:'Same eyebrow placement',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'same-support-text',title:'Same support-text distance',noun:'support line',minW:18,minH:5,mainTitle:'Same support-text distance every scene',slotTitle:'Same support-text placement',pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ]){
   const title=`${ch.title} beside the ${rank.object} every scene`;
   const earlier=castRanks.slice(0,rank.rank-1).map(r=>`${ch.title} beside the ${r.object} every scene`);
   const earlierChannels=['Same typography distance','Same eyebrow distance','Same support-text distance'].slice(0,['headline','eyebrow','support line'].indexOf(ch.noun)).map(t=>`${t} beside the ${rank.object} every scene`);
   if(issues.some(i=>i.title===ch.mainTitle||i.title===`${ch.slotTitle} beside the ${rank.object} every scene`||earlier.includes(i.title)||earlierChannels.includes(i.title)))continue;
   const composed=p.scenes.map(s=>{
    if(s.manualAdded)return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const head=ch.pick(s);
    if(objects.length<=rank.rank||!head||!extentAtLeast(head,p,ch.minW,ch.minH))return null;
    const main=objects[0];const other=objects[rank.rank];
    if(!extentAtLeast(other,p,12,10)||extentArea(other,p)<extentArea(main,p)*rank.minRatio)return null;
    if(other.manualAdded||head.manualAdded||[other,head].some(e=>e.manualFields?.some(f=>f==='x'||f==='y')))return null;
    const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
    const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
    if(Math.max(startOf(other),startOf(head))>=Math.min(endOf(other),endOf(head)))return null;
    const otherArea=extentArea(other,p),headArea=extentArea(head,p);
    const shared=overlap(visualRect(other,p),visualRect(head,p));
    if(shared>=Math.min(otherArea,headArea)*.45&&shared>=Math.max(otherArea,headArea)*.25)return null;
    const dx=(head.x+head.width/2)-(other.x+other.width/2);
    const dy=(head.y+head.height/2)-(other.y+other.height/2);
    const distance=Math.hypot(dx,dy);
    const nameOf=(e:CanvasElement)=>(e.label||'').replace(/^[^:]*:\s*/,'').replace(/\s*\(\d+\)\s*$/,'').trim().toLowerCase();
    return {sceneId:s.id,distance:distance<18?null:distance,pair:nameOf(other)+'|'+normWords(head.text).join(' ')};
   }).filter((v):v is {sceneId:string;distance:number|null;pair:string}=>!!v);
   let best:{sceneId:string;count:number}|null=null;
   for(const seed of composed){
    if(seed.distance===null)continue;
    const matched=composed.filter(v=>v.distance!==null&&Math.abs(v.distance-seed.distance!)<=1.5);
    if(new Set(matched.map(v=>v.pair)).size<3)continue;
    if(!best||matched.length>best.count)best={sceneId:seed.sceneId,count:matched.length};
   }
   if(best&&best.count>=5&&best.count>=composed.length*.8)repeat(`${ch.key}-${rank.object.replace(' object','')}-distance`,title,`The ${ch.noun} sits the same distance beside the ${rank.object} in ${best.count} of ${composed.length} ${rank.cast}, circling it at one fixed spacing however its direction, words and the rest of the cast change. Typography is placed nearer or farther as each line and composition need it — answering the cast from where the line earns — not on one ring around the ${rank.object} for the whole video.`,best.sceneId);
  }
 }
 // Varied objects, motion, framing and backgrounds do not hide a
 // main object with no margin either: the largest object touching
 // a frame edge, scene after scene, reads as cropped by the frame
 // rather than composed inside it — objects sit inside the frame
 // with margin, not as the frame. One edge-touching scene can be a
 // deliberate crop, a small accent at the edge is layering, a
 // setting plane reaching the edge is the ground, a full-frame
 // object is already said per scene, and her own hand-placed main
 // object is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   if(!objects.length)return null;
   const main=objects.reduce((a,e)=>extentArea(e,p)>extentArea(a,p)?e:a);
   if(main.manualAdded||main.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height'))return null;
   const mr=visualRect(main,p);
   const big=extentArea(main,p)>=900&&Math.max(main.width,main.height)>=35&&!(mr.w>=92&&mr.h>=92);
   return {sceneId:s.id,edge:big&&(mr.x<=1||mr.y<=1||mr.x+mr.w>=99||mr.y+mr.h>=99)};
  }).filter((v):v is {sceneId:string;edge:boolean}=>!!v);
  const edgeScenes=composed.filter(v=>v.edge);
  if(edgeScenes.length>=5&&edgeScenes.length>=composed.length*.8)repeat('content-touches-edge','Main object touches the frame edge every scene',`The main object touches a frame edge with no margin in ${edgeScenes.length} of ${composed.length} scenes, so it reads as cropped by the frame while each line is spoken. Objects are sized properly inside the frame with margin — the subject established within the frame, the background carrying the edges — not pressed against them scene after scene.`,edgeScenes[0].sceneId);
 }
 // Neither low, high nor small can still leave the top and bottom
 // of the frame bare: every composed layer flattened into one thin
 // horizontal band across the middle, scene after scene, uses the
 // width and none of the height — a strip, not a composition,
 // however varied the objects and motion inside it are. The small
 // check above cannot see it because the band is wide. One band
 // scene can be a horizon, a lone wide subject (a train, a river)
 // is its own shape, earned typography above or below the band
 // carries the height, a setting plane occupying the top or
 // bottom (mountains, riverbank) carries it too, and her own
 // hand-placed or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(content.length<2||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const heightSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&visualRect(e,p).h>=20&&(visualRect(e,p).y<35||visualRect(e,p).y+visualRect(e,p).h>65));
   const {spanX,spanY}=contentBounds(content,p);
   return {sceneId:s.id,band:!heightSetting&&spanX>=55&&spanY<=30};
  }).filter((v):v is {sceneId:string;band:boolean}=>!!v);
  const bandScenes=composed.filter(v=>v.band);
  if(bandScenes.length>=5&&bandScenes.length>=composed.length*.8)repeat('content-thin-band','Content in a thin band every scene',`Every object and typography layer is flattened into a thin horizontal band across the middle of the frame in ${bandScenes.length} of ${composed.length} scenes, leaving the top and bottom bare while each line is spoken. A composition uses the height the line earns — the subject established in the frame, typography or a second object carrying the upper or lower area when the line calls for it — not every layer in one strip.`,bandScenes[0].sceneId);
 }
 // The mirror squeeze: neither one-sided, centre-strip nor small
 // can still leave both sides of the frame bare in turn — every
 // composed layer gathered into one tall narrow column, moved from
 // the left of the frame to the right so no single half is crowded
 // twice, uses the height and none of the width. The small check
 // above cannot see it because the column is tall, and the
 // one-sided check cannot because the column alternates sides. One
 // column scene can be a subject against open water, a lone tall
 // subject (a lighthouse, a tower) is its own shape, earned
 // typography beside the column carries the width, a setting plane
 // occupying a side (harbour wall, skyline) carries it too, and her
 // own hand-placed or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(content.length<2||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const widthSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&visualRect(e,p).w>=20&&(visualRect(e,p).x<35||visualRect(e,p).x+visualRect(e,p).w>65));
   const {spanX,spanY}=contentBounds(content,p);
   return {sceneId:s.id,column:!widthSetting&&spanY>=55&&spanX<=30};
  }).filter((v):v is {sceneId:string;column:boolean}=>!!v);
  const columnScenes=composed.filter(v=>v.column);
  if(columnScenes.length>=5&&columnScenes.length>=composed.length*.8)repeat('content-thin-column','Content in a thin column every scene',`Every object and typography layer is squeezed into a thin vertical column in ${columnScenes.length} of ${composed.length} scenes, leaving the rest of the frame's width bare while each line is spoken, wherever the column sits. A composition uses the width the line earns — the subject established in the frame, typography or a second object carrying the other side when the line calls for it — not every layer stacked in one column.`,columnScenes[0].sceneId);
 }
 // Varied objects, sizes, slots and motion do not hide a cast
 // lined up centre-to-centre either: three comparable objects
 // whose centres share one horizontal line — the rest of the cast
 // sitting off the line does not break it — scene after
 // scene, is a row template moved around the frame — the thin-band
 // check cannot see it when the objects are tall enough to use the
 // height. The mirror column, centres sharing one vertical line,
 // is the same template turned sideways, and the thin-column check
 // cannot see it when the objects are wide enough. A pair aligned
 // is ordinary composition, a small accent or setting plane in the
 // line is layering, objects that never share the screen have no
 // line between them, a band or column already said above covers
 // the squeeze, and her own hand-placed objects are her choice.
 // The diagonal is the same template turned corner to corner:
 // centres collinear on a slope, either direction, scene after
 // scene — row and column cannot see it because both spreads are
 // wide. A deliberate journey or slope in one scene is composition;
 // a cast strung corner to corner in every scene is choreography.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
   const main=objects[0];
   if(!main)return null;
   const cast=objects.filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15&&!e.manualAdded&&!e.manualFields?.some(f=>f==='x'||f==='y'));
   if(cast.length<3)return null;
   return {sceneId:s.id,...lineSubset([],cast,3,s.duration)};
  }).filter((v):v is {sceneId:string;row:boolean;column:boolean;diagonal:boolean}=>!!v);
  const rowScenes=composed.filter(v=>v.row);
  if(!issues.some(i=>i.title==='Content in a thin band every scene')&&rowScenes.length>=5&&rowScenes.length>=composed.length*.8)repeat('objects-in-row','Objects in a row every scene',`At least three comparable objects line up centre-to-centre in one horizontal row in ${rowScenes.length} of ${composed.length} scenes with a composed cast, even when the rest of the cast sits off the line, wherever the row sits and however the objects swap places inside it. Composed objects are placed as each line relates them — one answering above, one set lower, the subject established where its line puts it — not strung on one line for the whole video.`,rowScenes[0].sceneId);
  const columnScenes=composed.filter(v=>v.column);
  if(!issues.some(i=>i.title==='Content in a thin column every scene')&&columnScenes.length>=5&&columnScenes.length>=composed.length*.8)repeat('objects-in-column','Objects in a column every scene',`At least three comparable objects line up centre-to-centre in one vertical column in ${columnScenes.length} of ${composed.length} scenes with a composed cast, even when the rest of the cast sits off the line, wherever the column sits and however the objects swap places inside it. Composed objects are placed as each line relates them — one answering beside, one set across, the subject established where its line puts it — not stacked on one line for the whole video.`,columnScenes[0].sceneId);
  const diagonalScenes=composed.filter(v=>v.diagonal);
  if(diagonalScenes.length>=5&&diagonalScenes.length>=composed.length*.8)repeat('objects-on-diagonal','Objects on a diagonal every scene',`At least three comparable objects line up centre-to-centre on one diagonal in ${diagonalScenes.length} of ${composed.length} scenes with a composed cast, even when the rest of the cast sits off the line, whichever corner it runs to and however the objects swap places along it. Composed objects are placed as each line relates them — one answering above, one set across, the subject established where its line puts it — not strung corner to corner for the whole video.`,diagonalScenes[0].sceneId);
 }
 // Typography can complete the line the object check cannot see:
 // two comparable objects are only a pair, but a headline, eyebrow
 // or support line strung centre-to-centre with two of them in a
 // row, column or diagonal — a further object off the line does
 // not break it — scene after scene, is the same alignment
 // template with the words as one of its beads. Type set off the
 // object line is composition, small type or a reality marker is
 // layering or meaning, a small accent or setting plane is not a
 // cast member, layers that never share the screen have no line
 // between them, an object alignment or band/column squeeze
 // already said covers the template, and her own hand-placed type
 // and objects are her choice. One channel's finding covers the
 // type alignment as a whole.
 if(!issues.some(i=>['Objects in a row every scene','Objects in a column every scene','Objects on a diagonal every scene'].includes(i.title))){
  const typeLineChannels=[
   {key:'typography-in-row',noun:'headline',minW:18,minH:6,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='heading'&&extentAtLeast(e,p,18,6)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'eyebrow-in-row',noun:'eyebrow',minW:14,minH:4,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/eyebrow|kicker/i.test(e.label||'')&&extentAtLeast(e,p,14,4)&&normWords(e.text).length>0&&!realityMarker.has(normWords(e.text).join(' '))).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
   {key:'support-text-in-row',noun:'support line',minW:18,minH:5,pick:(s:VideoProject['scenes'][number])=>s.elements.filter(e=>visible(e)&&e.opacity>=.35&&e.type==='body'&&/subline|support|subtitle|standfirst/i.test(e.label||'')&&extentAtLeast(e,p,18,5)&&normWords(e.text).length>0).sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0]},
  ];
  for(const ch of typeLineChannels){
   if(issues.some(i=>/^(Typography|Eyebrow|Support text) (in a row|in a column|on a diagonal) every scene$/.test(i.title)))break;
   const composed=p.scenes.map(s=>{
    if(s.manualAdded)return null;
    const type=ch.pick(s);
    if(!type||type.manualAdded||type.manualFields?.some(f=>f==='x'||f==='y'))return null;
    const objects=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&extentAtLeast(e,p,8,8)&&!coveringExtent(e,p)&&!textLayer(e)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')).sort((a,b)=>extentArea(b,p)-extentArea(a,p));
    const main=objects[0];
    if(!main)return null;
    const cast=objects.filter(e=>extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15&&!e.manualAdded&&!e.manualFields?.some(f=>f==='x'||f==='y'));
    if(cast.length<2)return null;
    return {sceneId:s.id,...lineSubset([type],cast,2,s.duration)};
   }).filter((v):v is {sceneId:string;row:boolean;column:boolean;diagonal:boolean}=>!!v);
   const label=ch.noun==='headline'?'Typography':ch.noun==='eyebrow'?'Eyebrow':'Support text';
   const rowScenes=composed.filter(v=>v.row);
   if(!issues.some(i=>i.title==='Content in a thin band every scene')&&rowScenes.length>=5&&rowScenes.length>=composed.length*.8)repeat(ch.key,`${label} in a row every scene`,`The ${ch.noun} and two comparable objects line up centre-to-centre in one horizontal row in ${rowScenes.length} of ${composed.length} scenes with ${ch.noun} and objects, even when another object sits off the line, wherever the row sits and however the layers swap places inside it. Typography and objects are placed as each line relates them — the words carrying an edge, an object answering above or below — not strung on one line for the whole video.`,rowScenes[0].sceneId);
   const columnScenes=composed.filter(v=>v.column);
   if(!issues.some(i=>i.title==='Content in a thin column every scene')&&columnScenes.length>=5&&columnScenes.length>=composed.length*.8)repeat(ch.key.replace('-in-row','-in-column'),`${label} in a column every scene`,`The ${ch.noun} and two comparable objects line up centre-to-centre in one vertical column in ${columnScenes.length} of ${composed.length} scenes with ${ch.noun} and objects, even when another object sits off the line, wherever the column sits and however the layers swap places inside it. Typography and objects are placed as each line relates them — the words carrying a side, an object answering across — not stacked on one line for the whole video.`,columnScenes[0].sceneId);
   const diagonalScenes=composed.filter(v=>v.diagonal);
   if(diagonalScenes.length>=5&&diagonalScenes.length>=composed.length*.8)repeat(ch.key.replace('-in-row','-on-diagonal'),`${label} on a diagonal every scene`,`The ${ch.noun} and two comparable objects line up centre-to-centre on one diagonal in ${diagonalScenes.length} of ${composed.length} scenes with ${ch.noun} and objects, even when another object sits off the line, whichever corner it runs to and however the layers swap places along it. Typography and objects are placed as each line relates them — the words carrying an edge, an object answering across — not strung corner to corner for the whole video.`,diagonalScenes[0].sceneId);
  }
 }
 // Neither low, high, one-sided, centred, small, band nor column
 // can still leave three quarters of the frame bare: every composed
 // layer gathered into one corner quadrant, the corner rotating so
 // no half is crowded twice and the cluster just wide and tall
 // enough to pass the small check, uses one quarter of the frame
 // while the line is spoken. One cornered scene can be a subject
 // against open water, a lone subject in a corner is its own
 // placement, earned typography across the frame carries the rest,
 // a setting plane occupying the rest (riverbank, skyline) carries
 // it too, and her own hand-placed or added content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(content.length<2||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const {minX,maxX,minY,maxY}=contentBounds(content,p);
   const spanX=maxX-minX,spanY=maxY-minY;
   const restSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentAtLeast(e,p,40,30)&&(visualRect(e,p).x<minX-10||visualRect(e,p).x+visualRect(e,p).w>maxX+10||visualRect(e,p).y<minY-10||visualRect(e,p).y+visualRect(e,p).h>maxY+10));
   const cornered=!restSetting&&spanX<=54&&spanY<=54&&(spanX>42||spanY>42)&&(maxX<=58||minX>=42)&&(maxY<=58||minY>=42);
   return {sceneId:s.id,cornered};
  }).filter((v):v is {sceneId:string;cornered:boolean}=>!!v);
  const cornerScenes=composed.filter(v=>v.cornered);
  if(cornerScenes.length>=5&&cornerScenes.length>=composed.length*.8)repeat('content-cornered','Content cornered every scene',`Every object and typography layer is gathered into one corner of the frame in ${cornerScenes.length} of ${composed.length} scenes, leaving the rest of the frame bare while each line is spoken, wherever the corner sits. A composition uses the frame the line earns — the subject established in the frame, typography or a second object carrying the rest when the line calls for it — not every layer in one quadrant.`,cornerScenes[0].sceneId);
 }
 // Varied objects, slots, alignment and motion do not hide the
 // same composition rectangle either: every composed layer inside
 // one identical bounding box, scene after scene, is a fixed layout
 // frame with the cast swapping places inside it — low, high,
 // one-sided, small, band, column and cornered cannot see it when
 // the rectangle is wide and tall and well placed. A lone subject
 // is its own framing, a setting plane carrying the rest of the
 // frame breaks the rectangle, layers that never share the screen
 // compose no box together, a band, column, small, cornered or
 // same-framing finding already said covers the squeeze, and her
 // own hand-placed content is her choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const content=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||'')&&(textLayer(e)?normWords(e.text).length>0:extentAtLeast(e,p,8,8)));
   if(content.length<2||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(...content.map(startOf))>=Math.min(...content.map(endOf)))return null;
   const {minX,maxX,minY,maxY}=contentBounds(content,p);
   const restSetting=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentAtLeast(e,p,40,30)&&(visualRect(e,p).x<minX-10||visualRect(e,p).x+visualRect(e,p).w>maxX+10||visualRect(e,p).y<minY-10||visualRect(e,p).y+visualRect(e,p).h>maxY+10));
   const boxed=!restSetting&&(maxX-minX)>=45&&(maxY-minY)>=40&&((maxX-minX)>54||(maxY-minY)>54);
   return {sceneId:s.id,minX,minY,maxX,maxY,boxed};
  }).filter((v):v is {sceneId:string;minX:number;minY:number;maxX:number;maxY:number;boxed:boolean}=>!!v);
  let bestBox:{sceneId:string;count:number}|null=null;
  for(const seed of composed.filter(v=>v.boxed)){const count=composed.filter(v=>v.boxed&&Math.abs(v.minX-seed.minX)<=2&&Math.abs(v.minY-seed.minY)<=2&&Math.abs(v.maxX-seed.maxX)<=2&&Math.abs(v.maxY-seed.maxY)<=2).length;if(!bestBox||count>bestBox.count)bestBox={sceneId:seed.sceneId,count};}
  const alreadySaid=issues.some(i=>['Content in a thin band every scene','Content in a thin column every scene','Content too small every scene','Content cornered every scene','Same framing every scene'].includes(i.title));
  if(!alreadySaid&&bestBox&&bestBox.count>=5&&bestBox.count>=composed.length*.8)repeat('same-composition-box','Same composition box every scene',`Every object and typography layer sits inside the identical rectangle of the frame in ${bestBox.count} of ${composed.length} composed scenes, however the cast swaps places inside it. A composition is sized and placed as each line earns it — one scene opening wide, one closing in on the subject, typography carrying an edge when the line calls for it — not one fixed layout frame for the whole video.`,bestBox.sceneId);
 }
 // A varying composition rectangle does not hide fixed visual
 // weight either: the cast rotating and swapping shapes around one
 // identical area-weighted centre, scene after scene, is balance
 // choreographed to a point — the box checks cannot see it because
 // the rectangle itself changes. A lone subject is its own
 // framing, a large setting plane carries weight the object
 // centroid cannot judge, layers that never share the screen
 // compose no centre together, earned typography counts in the
 // weight so type carrying an edge at a changing place breaks the
 // point, a small accent is layering, a box, band, column, small,
 // cornered, row, diagonal or same-framing finding already said
 // covers the template, and her own hand-placed content is her
 // choice.
 {
  const composed=p.scenes.map(s=>{
   if(s.manualAdded)return null;
   const layersAll=s.elements.filter(e=>visible(e)&&e.opacity>=.35&&!coveringExtent(e,p)&&!isBackgroundLayer(e as unknown as AgentElement)&&!/background effect|setting|environment|paper grain|foreground frame|midground/i.test(e.label||''));
   const objects=layersAll.filter(e=>!textLayer(e)&&extentAtLeast(e,p,8,8));
   const main=objects.slice().sort((a,b)=>extentArea(b,p)-extentArea(a,p))[0];
   if(!main)return null;
   const content=layersAll.filter(e=>textLayer(e)?normWords(e.text).length>0&&extentAtLeast(e,p,18,6):extentAtLeast(e,p,12,10)&&extentArea(e,p)>=extentArea(main,p)*.15);
   if(content.length<3||content.some(e=>e.manualAdded||e.manualFields?.some(f=>f==='x'||f==='y'||f==='width'||f==='height')))return null;
   const startOf=(e:CanvasElement)=>Math.max(e.delay||0,e.clipWindow?.start??0);
   const endOf=(e:CanvasElement)=>e.clipWindow?.end??s.duration;
   if(Math.max(...content.map(startOf))>=Math.min(...content.map(endOf)))return null;
   const settingWeight=s.elements.some(e=>visible(e)&&e.opacity>=.35&&/setting|environment/i.test(e.label||'')&&extentArea(e,p)>=2400);
   const {spanX,spanY}=contentBounds(content,p);
   const weight=content.reduce((sum,e)=>sum+extentArea(e,p)*e.opacity,0);
   const cx=content.reduce((sum,e)=>sum+(e.x+e.width/2)*extentArea(e,p)*e.opacity,0)/weight;
   const cy=content.reduce((sum,e)=>sum+(e.y+e.height/2)*extentArea(e,p)*e.opacity,0)/weight;
   return {sceneId:s.id,cx,cy,eligible:!settingWeight&&spanX>=45&&spanY>=40&&(spanX>54||spanY>54)};
  }).filter((v):v is {sceneId:string;cx:number;cy:number;eligible:boolean}=>!!v);
  let bestCentre:{sceneId:string;count:number}|null=null;
  for(const seed of composed.filter(v=>v.eligible)){const count=composed.filter(v=>v.eligible&&Math.abs(v.cx-seed.cx)<=2&&Math.abs(v.cy-seed.cy)<=2).length;if(!bestCentre||count>bestCentre.count)bestCentre={sceneId:seed.sceneId,count};}
  const eligible=composed.filter(v=>v.eligible);
  const alreadySaid=issues.some(i=>['Same composition box every scene','Content in a thin band every scene','Content in a thin column every scene','Content too small every scene','Content cornered every scene','Same framing every scene','Objects in a row every scene','Objects in a column every scene','Objects on a diagonal every scene'].includes(i.title));
  if(!alreadySaid&&bestCentre&&bestCentre.count>=5&&bestCentre.count>=eligible.length*.8)repeat('same-visual-centre','Same visual centre every scene',`The visual weight of the composition balances at the identical point of the frame in ${bestCentre.count} of ${eligible.length} composed scenes, however the cast rotates and swaps shapes around it. Where a scene's weight sits follows its line — one scene leaning into the subject, one opening across the frame, typography carrying an edge when the line calls for it — not balance choreographed to one point for the whole video.`,bestCentre.sceneId);
 }
 // The ground she sees is the covering backdrop layer when one
 // sits over the scene colour — varied scene colours hidden behind
 // the identical backdrop are still the same background frame after
 // frame, and a scene background image is a ground too. Her own
 // hand-set backdrop or background is her choice.
 const grounds=p.scenes.map(s=>{
  if(s.manualAdded)return null;
  const covers=s.elements.filter(e=>visible(e)&&e.opacity>=.9&&e.width>=98&&e.height>=98&&isBackgroundLayer(e as unknown as AgentElement)&&!/background effect/i.test(e.label||''));
  const backdrop=covers.find(e=>/backdrop/i.test(e.label||''))??covers.find(e=>e.imageUrl||e.bgColor);
  if(backdrop){
   if(backdrop.manualAdded||backdrop.manualFields?.some(f=>f==='imageUrl'||f==='bgColor'||f==='color'))return null;
   const ground=backdrop.imageUrl?`backdrop:${backdrop.imageUrl}`:backdrop.bgColor?`backdrop:${backdrop.bgColor.toLowerCase()}`:'';
   return ground?{sceneId:s.id,ground}:null;
  }
  if(s.manualFields?.some(f=>f==='backgroundColor'||f==='backgroundGradient'||f==='backgroundImage'))return null;
  const ground=s.backgroundType==='gradient'?(s.backgroundGradient??'').toLowerCase():s.backgroundType==='solid'?s.backgroundColor.toLowerCase():s.backgroundImage?`image:${s.backgroundImage}`:'';
  return ground?{sceneId:s.id,ground}:null;
 }).filter((v):v is {sceneId:string;ground:string}=>!!v);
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
