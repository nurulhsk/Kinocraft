import {validateVectorGroups} from './vectorGroup';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {createKinoVectorDocument} from './vectorForgeDocument';

type ClipLink={target:number;source:number;rule?:'nonzero'|'evenodd'};
type GraphicWithClips=VectorGraphic&{clips?:ClipLink[]};
const drawingOnly=({pathId:_id,locked:_lock,...path}:VectorPath):VectorPath=>path;
const validIndex=(value:unknown,count:number):value is number=>typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<count;

function readClipLinks(value:unknown,count:number):ClipLink[]{
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>count)throw Error('The drawing has invalid clipping references.');
 const targets=new Set<number>();
 const links=value.map((raw:unknown):ClipLink=>{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>k!=='target'&&k!=='source'&&k!=='rule'))
   throw Error('The drawing uses an unsupported clipping dependency.');
  const {target,source,rule}=raw as Record<string,unknown>;
  if(!validIndex(target,count)||!validIndex(source,count)||target===source||targets.has(target)||
     (rule!==undefined&&rule!=='nonzero'&&rule!=='evenodd'))throw Error('The drawing has invalid clipping references.');
  targets.add(target);
  return {target,source,...(rule===undefined?{}:{rule})};
 });
 if(links.some(c=>targets.has(c.source)))throw Error('Nested clipping dependencies cannot be exported on their own.');
 return links;
}

export function selectedVectorExportGraphic(graphic:VectorGraphic,index:number|undefined):VectorGraphic {
 if(!validIndex(index,graphic.paths.length))throw Error('Select a path before exporting it on its own.');
 // Non-model metadata may be private or affect rendering; never silently discard a new dependency.
 if(Object.keys(graphic).some(key=>key!=='title'&&key!=='description'&&key!=='paths'&&key!=='clips'&&key!=='groups'))
  throw Error('This drawing has document-level dependencies. Export the whole drawing instead.');
 validateVectorGroups(graphic.paths,graphic.groups);
 const path=drawingOnly(graphic.paths[index]);
 if(path.hidden)throw Error('Show the selected path before exporting it on its own.');
 const link=readClipLinks((graphic as GraphicWithClips).clips,graphic.paths.length).find(clip=>clip.target===index);
 if(!link)return createKinoVectorDocument({title:path.name,paths:[path]}).graphic;

 // Validate the original linked geometry and paint against the installed native clip schema
 // before discarding its visible paint. On older hosts without the clip model this fails closed.
 const linked:GraphicWithClips={title:path.name,paths:[path,drawingOnly(graphic.paths[link.source])],clips:[{...link,target:0,source:1}]};
 const validated=createKinoVectorDocument(linked).graphic as GraphicWithClips;
 if(validated.clips?.length!==1)throw Error('This Vector Forge version cannot export a linked clip.');
 const source=validated.paths[1];
 const hidden:VectorPath={
  name:'Clip geometry',closed:true,nodes:source.nodes,...(source.contours?{contours:source.contours}:{}),
  ...(source.fillRule?{fillRule:source.fillRule}:{}),...(source.cornerRadius===undefined?{}:{cornerRadius:source.cornerRadius}),
  fill:'none',stroke:'none',width:0,
 };
 return {...validated,paths:[validated.paths[0],hidden]} as GraphicWithClips;
}

export const MAX_COMPOSITE_EXPORT_PATHS=20;

export function compositeVectorExportGraphic(graphic:VectorGraphic,indices:readonly number[]):VectorGraphic {
 if(!indices.length||indices.length>MAX_COMPOSITE_EXPORT_PATHS||new Set(indices).size!==indices.length||
   !indices.every(index=>validIndex(index,graphic.paths.length)))
  throw Error('Choose between 1 and 20 distinct paths for the composite.');
 if(Object.keys(graphic).some(key=>key!=='title'&&key!=='description'&&key!=='paths'&&key!=='clips'&&key!=='groups'))
  throw Error('This drawing has document-level dependencies. Export the whole drawing instead.');
 validateVectorGroups(graphic.paths,graphic.groups);
 const selected=new Set(indices.filter(i=>!graphic.paths[i].hidden));
 if(!selected.size)throw Error('Choose at least one visible path for the composite.');
 const links=readClipLinks((graphic as GraphicWithClips).clips,graphic.paths.length).filter(clip=>selected.has(clip.target));
 const order=[...new Set([...selected,...links.map(clip=>clip.source)])].sort((a,b)=>a-b);
 const positions=new Map(order.map((index,position)=>[index,position]));
 const linked:GraphicWithClips={title:'Selected paths',paths:order.map(index=>drawingOnly(graphic.paths[index])),...(links.length?{
  clips:links.map(link=>({...link,target:positions.get(link.target)!,source:positions.get(link.source)!})),
 }:{})};
 const validated=createKinoVectorDocument(linked).graphic as GraphicWithClips;
 if((validated.clips?.length??0)!==links.length)throw Error('This Vector Forge version cannot export a linked clip.');
 return {...validated,paths:validated.paths.map((source,i):VectorPath=>selected.has(order[i])?source:{
  name:'Clip geometry',closed:true,nodes:source.nodes,...(source.contours?{contours:source.contours}:{}),
  ...(source.fillRule?{fillRule:source.fillRule}:{}),...(source.cornerRadius===undefined?{}:{cornerRadius:source.cornerRadius}),
  fill:'none',stroke:'none',width:0,
 })};
}
