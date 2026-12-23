import type {AspectRatio,CanvasElement,Scene} from '../types/studio';
import {hasVisiblePulseLayer} from './pulseGenerationSafety';
import {visibleVectorPaint,vectorPaintExtent} from './vectorPaintExtent';
import {validateVectorGraphic} from './vectorForge';
import {validateVector} from './vectorDocument';
import {readData,DATA_GRAPHICS,type DataKind} from './dataMotion';
import {readGeo,GEO_GRAPHICS,type GeoKind} from './geoMotion';
import {VECTOR_GRAPHICS} from './vectorMotion';
import {SCENE_GRAPHICS} from './sceneBuilder';
export type PulseVisualRequirement={sceneId:string;kind:'visual'|'designed-typography';aspectRatio?:AspectRatio};
const visible=(scene:Scene,e:CanvasElement)=>hasVisiblePulseLayer(e,scene.duration);
export function paintedGraphic(e:CanvasElement,ratio?:AspectRatio):boolean{
 const aspect=ratio==='9:16'?9/16:ratio==='4:5'?4/5:ratio==='1:1'?1:16/9;
 const target=aspect*e.width/e.height;
 const w=e.fullBleed&&ratio?Math.min(1000,target*1000):1000,h=e.fullBleed&&ratio?Math.min(1000,1000/target):1000;
 const x=(1000-w)/2,y=(1000-h)/2;
 try{
  if(e.vectorGraphic){
   const graph=validateVectorGraphic(e.vectorGraphic);
   return graph.paths.some(p=>{if(!visibleVectorPaint(p))return false;const b=vectorPaintExtent(p);return Math.min(b.maxX,x+w)-Math.max(b.minX,x)>1&&Math.min(b.maxY,y+h)-Math.max(b.minY,y)>1;});
  }
  if(e.vectorForge){validateVector(e.vectorForge);return e.vectorForge.paths.some(p=>p.opacity>0&&(p.fill!=='none'||p.stroke!=='none'&&p.strokeWidth>0));}
 }catch{return false;}
 return false;
}
const rasterURL=(url?:string)=>typeof url==='string'&&(/^(?:data:image\/(?:png|jpe?g|webp|gif|avif);base64,|blob:|https?:\/\/)/i.test(url))&&!/\.svg(?:[?#]|$)/i.test(url);
function structured(e:CanvasElement):boolean{
 try{
  const k=e.graphicKind;
  if(e.type!=='animated-graphic'||!k)return false;
  if(DATA_GRAPHICS.some(([id])=>id===k)&&e.dataMotion){readData(k as DataKind,e.dataMotion.csv);return true;}
  if(GEO_GRAPHICS.some(([id])=>id===k)&&e.geoMotion){readGeo(k as GeoKind,e.geoMotion.csv);return true;}
  if(SCENE_GRAPHICS.some(([id])=>id===k))return !!e.sceneParts?.some(p=>p.visible&&p.opacity>0&&p.size>0);
  if(VECTOR_GRAPHICS.some(([id])=>id===k))return true;
  return !!(k.startsWith('ds-')&&e.documentary&&(e.documentary.title||e.documentary.body||e.documentary.entries));
 }catch{return false;}
}
/** Real artwork, decoded/source raster, verified animated graphic. A pattern,
 * decorative vector icon, plain background, heading or karaoke text alone
 * cannot pass an ordinary narration scene. */
export function hasMeaningfulPulseVisual(scene:Scene,ratio?:AspectRatio):boolean{
 if(scene.backgroundType==='image'&&rasterURL(scene.backgroundImage))return true;
 return scene.elements.some(e=>{
  if(!visible(scene,e))return false;
  if(structured(e))return true;
  if(e.type==='image'&&rasterURL(e.imageUrl)&&!e.vectorGraphic&&!e.vectorForge)return true;
  if(e.type==='image'&&/^(D3 data|Three\.js 3D|Content world) \//.test(e.label)&&e.imageUrl?.startsWith('data:image/svg+xml;utf8,')){
   try{return /<(?:path|polygon|rect|line)\b/.test(decodeURIComponent(e.imageUrl.slice('data:image/svg+xml;utf8,'.length)));}catch{return false;}
  }
  if(!paintedGraphic(e,ratio))return false;
  if(!/^(Sentence illustration|Vector Forge|Scene Template|Type Motion|MotionForge) \//.test(e.label))return true;
  // Generated backdrop-only layers do not substitute for an actual subject.
  // An environment/setting may be the meaningful subject itself; require real
  // painted geometry beyond a single field/pattern, not just its label.
  const p=e.vectorGraphic?.paths.filter(visibleVectorPaint)??[];
  if(/\/ abstract-/i.test(e.label))return false; // random abstract motif is not narrative proof
  if(/\/ composed-/i.test(e.label)&&!/\/ (?:Hero|Subject|Sentence details)\b/i.test(e.label))return false;

  if(/\/ (?:Hero|Subject|World focus|Sentence details|Word plaque|Composed|Setting background|Environment detail)\b/i.test(e.label))
   return p.length>=2&&!p.every(path=>/^(?:Composed setting landmark|Composed setting opening|Composed setting disc|Place light field|Background)$/i.test(path.name));
  return false;
 });
}
export function hasDesignedPulseTypography(scene:Scene,ratio?:AspectRatio):boolean{
 // Only called when the planner explicitly approved an appropriate title.
 // Native design elements must actually exist; a raw narration heading alone fails.
 const actual=scene.elements.filter(e=>visible(scene,e));
 return actual.some(e=>['heading','body','callout'].includes(e.type)&&!!e.text?.trim()&&
  (!!e.typeMotion||e.animation!=='none'))&&
  actual.some(e=>paintedGraphic(e,ratio)||structured(e));
}
export function assertPulseVisualIntent(scenes:readonly Scene[],requirements:readonly PulseVisualRequirement[]){
 const byId=new Map(requirements.map(r=>[r.sceneId,r]));
 if(byId.size!==scenes.length||requirements.length!==scenes.length)throw Error('PulseCut visual intent does not match generated scenes.');
 for(const [i,scene] of scenes.entries()){
  const requirement=byId.get(scene.id);
  const designed=hasDesignedPulseTypography(scene,requirement?.aspectRatio)&&scene.elements.some(e=>!e.hidden&&/^Type Motion \/ (?:headline|badge text)\b/.test(e.label));
  if(!requirement||!(hasMeaningfulPulseVisual(scene,requirement.aspectRatio)||designed))
   throw Error(`Scene ${i+1} needs visual review: no supported non-caption artwork was generated. Existing timeline was not changed.`);
 }
}
