import type {AspectRatio,CanvasElement,Scene} from '../types/studio';
import {validateVectorGraphic,type VectorNode,type VectorPath,type VectorGraphic} from './vectorForge';
import {normalizeTracks,type MotionTracks} from './motionComposer';
import {makeLink} from './layerLink';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';

/** Rig only the actual editable native bicycle geometry. Each tire, six
 * spokes, and hub become one wheel layer; original frame remains the parent.
 * Rotation is phase-locked to signed travel using the actual tire radius,
 * not an arbitrary loop, and no new shapes are invented. */
const wheelName=/^Body \/ tire$/u;
const spokeName=/^Detail \/ spoke$/u;
const hubName=/^Detail \/ hub$/u;
const wheelLabel='PulseCut context · bicycle';
const rigLabel='PulseCut wheel · ';
type Box={left:number;right:number;top:number;bottom:number};
const box=(p:VectorPath):Box=>({left:Math.min(...p.nodes.map(n=>n.x)),right:Math.max(...p.nodes.map(n=>n.x)),top:Math.min(...p.nodes.map(n=>n.y)),bottom:Math.max(...p.nodes.map(n=>n.y))});
const center=(b:Box)=>({x:(b.left+b.right)/2,y:(b.top+b.bottom)/2});
const protectedLayer=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.fullBleed);
const simple=(p:VectorPath)=>!p.hidden&&!p.paintStack&&!p.liveCompound&&!p.gradient&&!p.contours&&!p.cornerRadius&&!p.shadow&&!p.glow&&!p.innerShadow&&!p.strokeStyle;
function splitGraphic(doc:VectorGraphic){
 if(doc.clips?.length||doc.texts?.length||doc.artboards?.length)return;
 const tires=doc.paths.filter(p=>wheelName.test(p.name)).sort((a,b)=>center(box(a)).x-center(box(b)).x);
 const spokes=doc.paths.filter(p=>spokeName.test(p.name)||hubName.test(p.name));
 if(tires.length!==2||spokes.length!==14||![...tires,...spokes].every(simple)||doc.paths.some(p=>!p.pathId)||new Set(doc.paths.map(p=>p.pathId)).size!==doc.paths.length)return;
 const wheels=tires.map(p=>({tire:p,bounds:box(p),center:center(box(p)),parts:[p]}));
 for(const p of spokes){
  const c=spokeName.test(p.name)?p.nodes[0]:center(box(p));
  const ranked=wheels.map(w=>({w,d:Math.hypot(c.x-w.center.x,c.y-w.center.y)})).sort((a,b)=>a.d-b.d);
  // Native spokes begin on the actual axle; malformed templates abstain.
  if(ranked[0].d>3||ranked[1].d<20)return;
  ranked[0].w.parts.push(p);
 }
 if(wheels.some(w=>w.parts.filter(p=>spokeName.test(p.name)).length!==6||w.parts.filter(p=>hubName.test(p.name)).length!==1))return;
 const removed=new Set(wheels.flatMap(w=>w.parts.map(p=>p.pathId)));
 const remaining=doc.paths.filter(p=>!removed.has(p.pathId));
 if(!remaining.some(p=>p.name==='Body / frame'))return;
 const groups=doc.groups?.map(g=>({...g,members:g.members.filter(id=>!removed.has(id))})).filter(g=>g.members.length);
 return {wheels,body:validateVectorGraphic({...doc,paths:remaining,groups})};
}
const aspectValue=(a:AspectRatio)=>a==='16:9'?16/9:a==='9:16'?9/16:a==='4:5'?4/5:1;
function rig(scene:Scene,e:CanvasElement,aspect:AspectRatio):CanvasElement[]|undefined{
 if(e.label!==wheelLabel||protectedLayer(e)||e.diagramFit!=='fill'||!e.vectorGraphic||!e.motionTracks?.x?.length||
    Object.keys(e.motionTracks).some(k=>k!=='x')||e.animation!=='none'||e.loopAnimation&&e.loopAnimation!=='none'||
    scene.elements.some(c=>c.layerLink?.parentId===e.id)||scene.elements.some(c=>c!==e&&!c.hidden&&c.zIndex>=e.zIndex&&c.zIndex<=e.zIndex+2))return;
 const x=normalizeTracks(e.motionTracks).x;if(!x||x.length<2||Math.abs(x.at(-1)!.value-x[0].value)<2)return;
 let split;try{split=splitGraphic(e.vectorGraphic);}catch{return;}
 if(!split)return;
 const body={...e,zIndex:e.zIndex+2,vectorGraphic:split.body,imageUrl:pulseNormalizedVectorDataUrl(split.body)};
 const layers:CanvasElement[]=[];
 for(const [i,w] of split.wheels.entries()){
  // Symmetric crop centered exactly on the axle, including the tire
  // stroke extent and antialias margin. No center drift during rotation.
  const rx=(w.bounds.right-w.bounds.left)/2,ry=(w.bounds.bottom-w.bounds.top)/2;
  const pad=w.tire.width/2+2,b:Box={left:w.center.x-rx-pad,right:w.center.x+rx+pad,top:w.center.y-ry-pad,bottom:w.center.y+ry+pad};
  const bw=b.right-b.left,bh=b.bottom-b.top;
  if(bw<=0||bh<=0||b.left<-.1||b.top<-.1||b.right>1000.1||b.bottom>1000.1)return;
  const physicalRadius=e.height*(ry+w.tire.width/2)/1000/aspectValue(aspect);
  // Tire centerline must actually be round in stage pixels.
  const pxRadius=e.width*rx/1000,pyRadius=e.height*ry/1000/aspectValue(aspect);
  if(physicalRadius<1||Math.abs(pxRadius-pyRadius)>Math.max(pxRadius,pyRadius)*.045)return;
  const map=(px:number,py:number):[number,number]=>[(px-b.left)*1000/bw,(py-b.top)*1000/bh];
  const node=(n:VectorNode):VectorNode=>{const [nx,ny]=map(n.x,n.y);return {x:nx,y:ny,...(n.in?{in:map(...n.in)}:{}),...(n.out?{out:map(...n.out)}:{})};};
  const paths=w.parts.map(p=>({...p,nodes:p.nodes.map(node),width:p.width*1000/Math.sqrt(bw*bh)}));
  let graphic:VectorGraphic;try{graphic=validateVectorGraphic({title:i===0?'Rear wheel':'Front wheel',paths});}catch{return;}
  const id=e.id+'-wheel-'+i;if(scene.elements.some(c=>c.id===id))return;
  const motionTracks:MotionTracks=normalizeTracks({rotation:x.map(k=>({...k,value:(k.value-x[0].value)*180/(Math.PI*physicalRadius)}))});
  layers.push({
   id,type:'image',label:rigLabel+(i===0?'rear':'front'),x:e.x+e.width*b.left/1000,y:e.y+e.height*b.top/1000,
   width:e.width*bw/1000,height:e.height*bh/1000,zIndex:e.zIndex+i,color:e.color,fontSize:e.fontSize,opacity:1,
   animation:'none',delay:0,loopAnimation:'none',diagram:true,diagramFit:'fill',fullBleed:false,vectorGraphic:graphic,
   imageUrl:pulseNormalizedVectorDataUrl(graphic),layerLink:makeLink(body),motionTracks,
   ...(e.clipWindow?{clipWindow:{...e.clipWindow}}:{})
  });
 }
 return [body,...layers];
}
export function applyPulseWheelRig(scenes:readonly Scene[],aspect:AspectRatio):{scenes:Scene[];articulatedWheels:number}{
 let articulatedWheels=0;
 return {scenes:scenes.map(scene=>{
  if(scene.manualAdded||scene.manualFields?.includes('elements'))return scene;
  let changed=false;const elements=scene.elements.flatMap(e=>{
   const result=rig(scene,e,aspect);if(!result)return [e];changed=true;articulatedWheels+=2;return result;
  });
  return changed?{...scene,elements}:scene;
 }),articulatedWheels};
}
