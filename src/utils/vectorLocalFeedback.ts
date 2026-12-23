import type {Scene,CanvasElement} from '../types/studio';
import {validateVectorGraphic,vectorDataUrl,type VectorGraphic} from './vectorForge';
import {vectorEffectExtent} from './vectorPaintExtent';
import {transformVectorPath,vectorAnchorBounds} from './vectorTransform';
import {localProposition,type LocalSceneDirection} from './localDirector';
import {MAX_VECTOR_REVIEW_SCENES,parseVectorReviewReply,type VectorReviewRequest,type VectorReviewLayer} from './vectorLocalReviewProtocol';

export type VectorReviewOwner={sceneIndex:number;layerId:string};
type LayerBinding={layerId:string;graphic:VectorGraphic;imageUrl:string};
type Binding=LayerBinding[];
export type VectorFeedbackEngineRequest={engine:'vector-forge';requestId:string;sceneId:string;context:VectorReviewRequest;allowedActions:{correction:string;layer:string[];dx:[number,number];dy:[number,number];noChange:null}};
export type VectorFeedbackPlan={requests:VectorReviewRequest[];engineRequests:VectorFeedbackEngineRequest[];bindings:Map<number,Map<string,Binding>>};
const bounds=(g:VectorGraphic):[number,number,number,number]|undefined=>{
 const b=g.paths.map(vectorAnchorBounds);if(!b.length||b.some(v=>!v))return;
 return [Math.min(...b.map(v=>v!.left)),Math.min(...b.map(v=>v!.top)),Math.max(...b.map(v=>v!.right)),Math.max(...b.map(v=>v!.bottom))];
};
const eligible=(e:CanvasElement,g:VectorGraphic,b:[number,number,number,number])=>
 !e.hidden&&!e.locked&&e.type==='image'&&e.diagram===true&&g.paths.length<=32&&b[2]-b[0]<980&&b[3]-b[1]<980&&
 !g.texts?.length&&!g.groups?.length&&!g.clips?.length&&!g.artboards?.length&&
 g.paths.every(p=>!p.locked&&!p.hidden&&!p.liveCompound&&!p.paintStack);
/** Only explicit ownership recorded during this procedural draw may be reviewed. */
export function prepareVectorFeedback(scenes:readonly Scene[],owners:readonly VectorReviewOwner[],direction:readonly LocalSceneDirection[]):VectorFeedbackPlan{
 const requests:VectorReviewRequest[]=[],engineRequests:VectorFeedbackEngineRequest[]=[],bindings=new Map<number,Map<string,Binding>>();
 for(let i=0;i<scenes.length&&requests.length<MAX_VECTOR_REVIEW_SCENES;i++){
  const scene=scenes[i];if(!direction[i])continue;
  const ids=new Set(owners.filter(o=>o.sceneIndex===i).map(o=>o.layerId));
  const layers:VectorReviewLayer[]=[],bind=new Map<string,Binding>();
  for(const e of scene.elements){
   if(layers.length>=10)break;
   if(!ids.has(e.id)||e.hidden||!e.vectorGraphic||!e.imageUrl||/-part-[^/]+$/.test(e.id))continue;
   try{
    // The sentence renderer emits articulated parts as separate sibling layers.
    // Treat the body and every generated part as one indivisible object.
    const members=[e,...scene.elements.filter(other=>ids.has(other.id)&&other.id.startsWith(e.id+'-part-'))];
    const gs=members.map(m=>({m,g:validateVectorGraphic(m.vectorGraphic),b:bounds(validateVectorGraphic(m.vectorGraphic))}));
    if(gs.some(({m,g,b})=>!b||m.hidden||!m.imageUrl||vectorDataUrl(g)!==m.imageUrl))continue;
    const boxes=gs.map(row=>row.b!);
    const b:[number,number,number,number]=[Math.min(...boxes.map(v=>v[0])),Math.min(...boxes.map(v=>v[1])),Math.max(...boxes.map(v=>v[2])),Math.max(...boxes.map(v=>v[3]))];
    const key='L'+(layers.length+1),movable=b[2]-b[0]<980&&b[3]-b[1]<980&&gs.every(({m,g,b})=>eligible(m,g,b!));
    layers.push({key,name:e.label.slice(0,120),placement:[e.x,e.y,e.width,e.height],fullBleed:!!e.fullBleed,bounds:b,paths:gs.flatMap(({g})=>g.paths).slice(0,8).map(p=>{const pb=vectorAnchorBounds(p)!;return {name:p.name.slice(0,80),bounds:[pb.left,pb.top,pb.right,pb.bottom],fill:p.fill};}),movable});
    if(movable)bind.set(key,members.map(m=>({layerId:m.id,graphic:structuredClone(m.vectorGraphic!),imageUrl:m.imageUrl!})));
   }catch{/* invalid geometry is not sent for model edits */}
  }
  if(!bind.size)continue;
  const request={scene:i+1,caption:scene.caption.slice(0,800),claim:localProposition(direction[i]).slice(0,500),layers};
  if(JSON.stringify(request).length>12000)continue;
  requests.push(request);bindings.set(i+1,bind);
  engineRequests.push({engine:'vector-forge',requestId:'vector-forge:'+scene.id,sceneId:scene.id,context:request,
    allowedActions:{correction:'Judge composition from names/bounds only: hero grounded not floating, nothing hiding the hero, scale believable, depth order sky<far<mid<foreground, caption area clear. Return null unless a justified geometric relationship needs one small correction. Or return {layer,dx,dy}; layer is one allowed key; dx/dy are artwork units 0–1000 (x right,y down). Move all paths together; never infer pixels, invent objects or alter other layers.',layer:[...bind.keys()],dx:[-60,60],dy:[-60,60],noChange:null}});
 }
 return {requests,engineRequests,bindings};
}
/** One atomic bounded whole-layer geometry update per reviewed scene. */
export function applyVectorFeedback(scenes:readonly Scene[],plan:VectorFeedbackPlan,replies:readonly unknown[],signal?:AbortSignal){
 const log:string[]=[],out=structuredClone(scenes) as Scene[];
 if(signal?.aborted)return {scenes:out,applied:0,log:['Vector review cancelled.']};
 let applied=0;
 for(const request of plan.requests){
  if(signal?.aborted)return {scenes:structuredClone(scenes) as Scene[],applied:0,log:['Vector review cancelled.']};
  const engineRequest=plan.engineRequests.find(r=>r.context.scene===request.scene);
  const matches=replies.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)&&
   (r as Record<string,unknown>).requestId===engineRequest?.requestId&&
   (r as Record<string,unknown>).sceneId===engineRequest?.sceneId&&
   (r as Record<string,unknown>).engine==='vector-forge');
  const reply=matches.length===1?parseVectorReviewReply({scene:request.scene,move:(matches[0] as Record<string,unknown>).correction},request):null;
  if(!reply){log.push(`scene ${request.scene}: vector review unusable, original retained`);continue;}
  if(!reply.move){log.push(`scene ${request.scene}: model requested no geometry change`);continue;}
  const binding=plan.bindings.get(request.scene)?.get(reply.move.layer),scene=out[request.scene-1];
  if(!binding||!scene||scene.id!==engineRequest?.sceneId){log.push(`scene ${request.scene}: ownership changed, original retained`);continue;}
  try{
   const updates=binding.map(part=>{
    const el=scene.elements.find(e=>e.id===part.layerId);
    if(!el||el.hidden||el.locked||!el.vectorGraphic||el.imageUrl!==part.imageUrl||
      JSON.stringify(el.vectorGraphic)!==JSON.stringify(part.graphic))throw Error('Drawing changed');
    let g=validateVectorGraphic(el.vectorGraphic);const b=bounds(g);
    if(!b||!eligible(el,g,b))throw Error('Layer not movable');
    for(let p=0;p<g.paths.length;p++){
     const result=transformVectorPath(g,p,{kind:'translate',x:reply.move!.dx,y:reply.move!.dy});
     if(!result.ok)throw Error(result.message);
     // Anchor validation covers editable geometry; conservative paint/effect
     // extents additionally reject any new clipping introduced by the move.
     const before=vectorEffectExtent(g.paths[p]),after=vectorEffectExtent(result.graphic.paths[p]);
     const overflow=(v:typeof before)=>[Math.max(0,-v.minX),Math.max(0,-v.minY),Math.max(0,v.maxX-1000),Math.max(0,v.maxY-1000)];
     const old=overflow(before);if(overflow(after).some((v,i)=>v>old[i]+1e-6))throw Error('Move would clip visible paint.');
     g=result.graphic;
    }
    g=validateVectorGraphic(g);const imageUrl=vectorDataUrl(g);
    if(imageUrl===el.imageUrl)throw Error('No geometric change');
    return {el,g,imageUrl};
   });
   for(const {el,g,imageUrl} of updates){el.vectorGraphic=g;el.imageUrl=imageUrl;}
   applied++;
   log.push(`scene ${request.scene}: local model translated "${updates[0].el.label}" (${reply.move.dx}, ${reply.move.dy}), preserving ${updates.length} grouped layer(s)`);
  }catch{log.push(`scene ${request.scene}: rejected unsafe geometry; original retained`);}
 }
 return {scenes:out,applied,log};
}
