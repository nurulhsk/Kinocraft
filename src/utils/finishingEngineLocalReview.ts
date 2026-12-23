import type {Scene} from '../types/studio';
import type {EngineReviewAdapter} from './engineLocalReviewProtocol';
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const inRange=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const exact=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Only generated changes, verified against actual pre-execution snapshot, may be reviewed. */
export function prepareFinishingEngineReviews(scene:Scene,original:Scene,selected:ReadonlySet<string>,sceneIndex:number):EngineReviewAdapter<Scene[]>[]{
 const out:EngineReviewAdapter<Scene[]>[]=[];
 const add=(engine:string,context:unknown,allowedActions:unknown,mutate:(s:Scene,c:Record<string,unknown>)=>Scene|null)=>{
  const request={engine,sceneId:scene.id,requestId:engine+':'+sceneIndex,context,allowedActions};
  out.push({request,apply:(scenes,reply)=>{
   const i=scenes.findIndex(s=>s.id===scene.id),s=scenes[i];if(!s||scenes.filter(x=>x.id===scene.id).length!==1||reply.engine!==engine||reply.sceneId!==scene.id||reply.requestId!==request.requestId||!record(reply.correction))return {value:scenes,applied:false,reason:'Invalid identity or correction'};
   const next=mutate(s,reply.correction);if(!next||exact(next,s))return {value:scenes,applied:false,reason:'Invalid, stale or unchanged correction'};
   const value=scenes.slice();value[i]=next;return {value,applied:true,reason:`Updated actual generated ${engine} parameters`};
  }});
 };
 const grade=scene.colorGrade;
 if(selected.has('chroma-craft')&&!original.colorGrade&&grade?.enabled&&grade.mode==='autonomous'){
  const limits={saturation:{min:Math.max(0,grade.saturation-8),max:Math.min(200,grade.saturation+8)},warmth:{min:Math.max(-100,grade.warmth-5),max:Math.min(100,grade.warmth+5)}};
  add('chroma-craft',{caption:scene.caption.slice(0,1000),grade,authoredPalette:scene.elements.filter(e=>!e.hidden).slice(0,20).map(e=>e.color)}, {description:'Text-only review of actual grade parameters, not pixels. Choose optional numeric saturation or warmth within these bounds; no other keys.',limits},(s,c)=>{
   if(!exact(s.colorGrade,grade)||!Object.keys(c).length||Object.keys(c).some(k=>!Object.prototype.hasOwnProperty.call(limits,k)||!inRange(c[k],limits[k as keyof typeof limits].min,limits[k as keyof typeof limits].max)))return null;
   return {...s,colorGrade:{...grade,...c}};
  });
 }
 const doc=scene.elements.find(e=>e.documentary&&!e.hidden&&!e.locked&&!original.elements.some(o=>o.id===e.id));
 if(selected.has('documentary-studio')&&doc?.documentary){
  const d=doc.documentary;const min=Math.max(.25,d.duration*.8),max=Math.min(scene.duration,d.duration*1.2);
  if(max>=min)add('documentary-studio',{caption:scene.caption.slice(0,1000),card:{id:doc.id,kind:doc.graphicKind,title:d.title,body:d.body,duration:d.duration}}, {description:'Review actual reveal timing, not image content. Only {duration:number} inside bounds; preserve factual text.',min,max},(s,c)=>{
   const e=s.elements.find(x=>x.id===doc.id);if(!e||e.hidden||e.locked||!exact(e.documentary,d)||Object.keys(c).join()!=='duration'||!inRange(c.duration,min,max))return null;
   return {...s,elements:s.elements.map(x=>x.id===doc.id?{...x,documentary:{...d,duration:c.duration as number}}:x)};
  });
 }
 const type=scene.elements.find(e=>e.typeMotion&&!e.hidden&&!e.locked&&!original.elements.find(o=>o.id===e.id)?.typeMotion);
 if(selected.has('type-motion')&&type?.typeMotion){
  const style=type.typeMotion;const min=Math.max(.1,style.duration*.8),max=Math.min(scene.duration,5,style.duration*1.2);
  if(max>=min)add('type-motion',{caption:scene.caption.slice(0,1000),layer:{id:type.id,text:type.text,motion:style}}, {description:'Review actual generated typography motion duration only. {duration:number}; preserve exact text/effect.',min,max},(s,c)=>{
   const e=s.elements.find(x=>x.id===type.id);if(!e||e.hidden||e.locked||e.text!==type.text||!exact(e.typeMotion,style)||Object.keys(c).join()!=='duration'||!inRange(c.duration,min,max))return null;
   return {...s,elements:s.elements.map(x=>x.id===type.id?{...x,typeMotion:{...style,duration:c.duration as number}}:x)};
  });
 }
 return out;
}
