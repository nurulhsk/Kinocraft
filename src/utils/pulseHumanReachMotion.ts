import type {AspectRatio,CanvasElement,Scene} from '../types/studio';
import {literalHumanPoseSuffix} from './vectorHumanPose';
import {resolveSemanticLayerWindow} from './semanticVisualBeats';
import {normalizeTracks,type MotionKey} from './motionComposer';
import {editorialWords} from './editorialLanguage';
const guard=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||e.motionTracks||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.fullBleed||e.sceneParts?.length||e.exitAnimation&&e.exitAnimation!=='none'||e.loopAnimation&&e.loopAnimation!=='none'||e.soundFx?.enabled);
const finite=(n:number)=>Number.isFinite(n);
const aspectValue=(a:AspectRatio)=>{const [w,h]=a.split(':').map(Number);return w/h;};

/** A single native rig arm raises about its actual source shoulder,
 * not the layer-box center. This is an explicitly narrated stylized
 * reach, not gait animation, contact or full skeletal simulation. */
export function applyPulseHumanReachMotion(scenes:readonly Scene[],aspect:AspectRatio):{scenes:Scene[];reaches:number}{
 let reaches=0;
 const ratio=aspectValue(aspect);
 const result=scenes.map(s=>{
  const direction=literalHumanPoseSuffix(s.caption);
  const phrase=direction.startsWith(' reaching upward')?s.caption.match(/\b(?:reaches|reaching)\s+upward\b/i)?.[0]:undefined;
  if(!phrase||/[?？]/u.test(s.caption)||s.manualAdded||s.manualFields?.includes('elements')||!finite(s.duration))return s;
  const items=s.elements.filter(e=>e.semanticVisualObject?.subject==='person');
  if(!items.length||new Set(items.map(e=>e.semanticVisualObject!.groupId)).size!==1||items.some(guard))return s;
  const near=items.filter(e=>e.semanticVisualObject?.partId==='arm-near'),torso=items.filter(e=>e.semanticVisualObject?.partId==='torso');
  if(near.length!==1||torso.length!==1||near[0].diagramFit!=='fill')return s;
  const arm=near[0],body=torso[0],clip=arm.clipWindow;
  if(!clip||clip.start<0||clip.end>s.duration+.001||clip.end<=clip.start||items.some(e=>!e.clipWindow||Math.abs(e.clipWindow.start-clip.start)>.001||Math.abs(e.clipWindow.end-clip.end)>.001||![e.x,e.y,e.width,e.height,e.delay,e.animDuration??0,e.rotation??0].every(finite)||Math.abs(e.rotation??0)>.001))return s;
  const path=arm.vectorGraphic?.paths.find(p=>p.pathId==='near-arm');
  // The curated buildHumanPose arm contour has three joints and six
  // anchors, first/last form the shoulder pair. Do not guess a pivot
  // for arbitrary user art or a changed rig topology.
  if(!path||path.nodes.length!==6||!path.closed)return s;
  const first=path.nodes[0],last=path.nodes[5];
  const px=arm.x+arm.width*(first.x+last.x)/2000,py=arm.y+arm.height*(first.y+last.y)/2000;
  if(px<body.x-.4||px>body.x+body.width+.4||py<body.y-.4||py>body.y+body.height+.4)return s;
  const rows=s.captionRows?.length?s.captionRows:[{text:s.caption,startSec:s.captionWindow?.startSec??0,endSec:s.captionWindow?.endSec??s.duration}];
  const q=editorialWords(phrase);
  const hits=rows.filter(r=>{const ws=editorialWords(r.text);return ws.some((_,i)=>q.every((w,j)=>ws[i+j]===w));});
  if(hits.length!==1)return s;
  const row=hits[0];
  const cue=resolveSemanticLayerWindow({text:row.text,startSec:row.startSec,endSec:row.endSec,...('wordTimes' in row&&row.wordTimes?{wordTimes:row.wordTimes.map(w=>({...w}))}:{})},{sourceText:phrase,role:'action'});
  if(!cue)return s;
  const start=Math.max(cue.sourceStartSec,clip.start+Math.max(...items.map(e=>Math.max(0,e.delay)+Math.max(0,e.animDuration??0))))+.06;
  const end=Math.min(start+.85,clip.end-.45);
  if(end-start<.55)return s;
  const lens=clip.end-clip.start,begin=(start-clip.start)/lens,land=(end-clip.start)/lens;
  const delta=direction.endsWith('left')?-30:30;
  const cx=arm.x+arm.width/2,cy=arm.y+arm.height/2;
  // In screen units the rotation is aspect-aware. Sample a dense,
  // eased angular path with a matching linear XY curve, such that
  // the source shoulder remains fixed between editable keys too.
  const dx=(cx-px)*ratio,dy=cy-py;
  const pose=(angle:number)=>{
    const r=angle*Math.PI/180,c=Math.cos(r),sn=Math.sin(r);
    return{x:px+(dx*c-dy*sn)/ratio-arm.width/2,y:py+dx*sn+dy*c-arm.height/2,rotation:angle};
  };
  const sample:Array<{at:number;x:number;y:number;rotation:number;easing:MotionKey['easing']}>= [{at:0,...pose(delta),easing:'hold'}];
  for(let i=0;i<=24;i++){const t=i/24,smooth=t*t*(3-2*t),angle=delta*(1-smooth),v=pose(angle);sample.push({at:begin+(land-begin)*t,...v,easing:'linear' as const});}
  sample.push({at:1,...pose(0),easing:'hold' as const});
  // Verify rotated corners stay within the scene, not only their
  // unrotated axis-aligned layer box.
  for(const k of sample){
   const r=k.rotation*Math.PI/180,c=Math.cos(r),sn=Math.sin(r);
   for(const x of [-arm.width/2,arm.width/2])for(const y of [-arm.height/2,arm.height/2]){
    const wx=k.x+arm.width/2+(x*ratio*c-y*sn)/ratio,wy=k.y+arm.height/2+x*ratio*sn+y*c;
    if(wx<0||wx>100||wy<0||wy>100)return s;
   }
  }
  const track=(prop:'x'|'y'|'rotation'):MotionKey[]=>sample.map(k=>({at:k.at,value:k[prop],easing:k.easing}));
  const motionTracks=normalizeTracks({x:track('x'),y:track('y'),rotation:track('rotation')});
  reaches++;return {...s,elements:s.elements.map(e=>e.id===arm.id?{...e,motionTracks}:e)};
 });
 return {scenes:result,reaches};
}
