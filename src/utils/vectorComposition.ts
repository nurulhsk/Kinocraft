import {MAX_VECTOR_PATHS} from './vectorLimits';
import {vectorPaintExtent,visibleVectorPaint} from './vectorPaintExtent';
import {vectorStrokeVisible} from './vectorStroke';
import type {VectorGraphic,VectorPath} from './vectorForge';

export const VECTOR_COMPOSITION_BRIEF = [
 'First plan the composition mentally: identify the main subject or action, its large silhouette, supporting parts, and remaining negative space. Then encode the artwork only, not a plan or prose.',
 'Make the main subject recognizable at thumbnail size. Construct its distinctive proportions and outline from useful connected or overlapping shapes; do not use a generic badge, background disc, or unrelated decorations as a substitute for the requested subject.',
 'Separate foreground, subject, and context only when the brief warrants them. Compose paths back to front: large meaningful masses first, secondary forms next, then restrained accents. Use overlap, clear spacing, weight or color contrast to guide attention rather than scattering evenly sized pieces.',
 'Ground every added path in the requested design. Build deliberate contours with few useful anchors and cubic handles where curves matter; use a small coordinated palette or an explicit palette from the brief. Keep requested details, line-art styles and intentionally sparse compositions intact.',
 'Give visible artwork intentional margins unless the brief calls for a crop or edge-to-edge design. Check that the visible paths, not invisible construction geometry, occupy the composition and that the shapes do not cover the focal point unintentionally.',
].join('\n');

const retryInstructions={
 revisionPaint:'The replacement would make the selected path invisible with its original paint. Keep the original paint usable. If it is filled, its contour must enclose a visible area on the canvas; temporary response strokes do not count.',

 revisionShape:'Return one contour only and keep the path open or closed as supplied. Do not change its topology.',
 revision:'Return exactly one path: the replacement for the selected path. Do not redraw or emit its neighbors.',
 format:'Return exactly one valid JSON object matching the response format. No markdown, analysis, extra fields or unfinished objects.',
 geometry:'Use valid bounded anchors and absolute cubic handles. Closed paths need at least three anchors; open paths need at least two. Use only supported paints.',
 blank:'The drawing had no visible paint on the artboard. Use filled closed shapes with area or visible stroked paths for the subject. Do not count invisible construction paths as artwork.',
 tiny:'Only the visible artwork was too small on the artboard. Enlarge or reposition the actual subject paths and keep intentional margins. Do not add oversized invisible geometry or unrelated backgrounds.',
} as const;
type Failure=keyof typeof retryInstructions;

export class VectorCompositionError extends Error {
 readonly pathNumber?:number;
 constructor(readonly code:Failure,message:string,pathNumber?:number){
  super(message);this.name='VectorCompositionError';
  if(code==='geometry'&&typeof pathNumber==='number'&&Number.isInteger(pathNumber)&&pathNumber>=1&&pathNumber<=MAX_VECTOR_PATHS)this.pathNumber=pathNumber;
 }
}
/** Fixed local reasons; model text and parse errors never get copied into a retry prompt. */
export function vectorCompositionRetry(error:unknown):string{
 const local=error instanceof VectorCompositionError?error:undefined;
 const instruction=retryInstructions[local?.code??'geometry'];
 return local?.pathNumber===undefined ? instruction :
  `The previous response had invalid vector geometry or paint in path ${local.pathNumber} (1-based drawing order). Correct that path and return the complete requested result. ${instruction}`;
}

function hasVisibleStroke(path:VectorPath){
 return path.paintStack?path.paintStack.some(entry=>entry.kind==='stroke'&&entry.enabled!==false&&vectorStrokeVisible(entry)):
  vectorStrokeVisible(path);
}
/** A collinear contour cannot enclose filled area. Include controls used by actual path segments. */
function canEnclosePaint(path:VectorPath){
 if(!path.closed)return false;
 return [path.nodes,...(path.contours??[])].some(nodes=>{
  const points=nodes.flatMap((a,i)=>{
   const b=nodes[(i+1)%nodes.length];
   return [[a.x,a.y] as const,...(a.out?[a.out]:[]),...(b.in?[b.in]:[])];
  });
  const [a]=points,b=points.find(p=>Math.hypot(p[0]-a[0],p[1]-a[1])>1e-8);
  if(!b)return false;
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  return points.some(p=>Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))/length>1e-8);
 });
}
type Extent=ReturnType<typeof vectorPaintExtent>;
const intersect=(a:Extent,b:Extent):Extent=>({
 minX:Math.max(a.minX,b.minX),minY:Math.max(a.minY,b.minY),maxX:Math.min(a.maxX,b.maxX),maxY:Math.min(a.maxY,b.maxY),
});
/** Conservative rendered footprint, not a quality or exact pixel/occlusion score. */
export function generatedArtworkFootprint(graphic:VectorGraphic):Extent|undefined{
 const masks=new Map(graphic.clips?.map(link=>[link.target,link.source]));
 const artboard={minX:0,minY:0,maxX:1000,maxY:1000};
 const visible:Extent[]=[];
 for(const [index,path] of graphic.paths.entries()){
  if(!visibleVectorPaint(path)||!hasVisibleStroke(path)&&!canEnclosePaint(path))continue;
  let extent=intersect(vectorPaintExtent(path),artboard);
  const id=masks.get(index);
  if(id!==undefined){
   const mask=graphic.paths[id];
   if(!mask||!canEnclosePaint(mask))continue;
   extent=intersect(extent,vectorPaintExtent({...mask,paintStack:undefined,stroke:'none',width:0}));
  }
  if(extent.maxX>extent.minX&&extent.maxY>extent.minY)visible.push(extent);
 }
 if(!visible.length)return;
 return {
  minX:Math.min(...visible.map(b=>b.minX)),minY:Math.min(...visible.map(b=>b.minY)),
  maxX:Math.max(...visible.map(b=>b.maxX)),maxY:Math.max(...visible.map(b=>b.maxY)),
 };
}
export function assertGeneratedArtwork(graphic:VectorGraphic,minimumSpan:number){
 const box=generatedArtworkFootprint(graphic);
 if(!box)throw new VectorCompositionError('blank','At least one path must have visible paint.');
 if(Math.max(box.maxX-box.minX,box.maxY-box.minY)<minimumSpan)
  throw new VectorCompositionError('tiny','The visible graphic must occupy a meaningful area of the canvas.');
}
