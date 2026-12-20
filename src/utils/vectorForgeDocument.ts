import {validateVectorGraphic,type VectorGraphic,type VectorPath} from './vectorForge';

export const KINOVECTOR_FORMAT='kinocraft.vector-forge';
export const KINOVECTOR_VERSION=1;
export const KINOVECTOR_MAX_BYTES=1024*1024;
export const KINOVECTOR_SUFFIX='.kinovector.json';
export type KinoVectorDocument={format:typeof KINOVECTOR_FORMAT;version:typeof KINOVECTOR_VERSION;graphic:VectorGraphic};
type MaybeStyledPath=VectorPath & {strokeStyle?:unknown};

function object(value:unknown,allowed:readonly string[],label:string):Record<string,unknown>{
 if(typeof value!=='object'||value===null||Array.isArray(value))throw Error(`Invalid ${label}.`);
 const row=value as Record<string,unknown>;
 if(Object.keys(row).some(key=>!allowed.includes(key)))throw Error(`Unsupported field in ${label}. Only editable Vector Forge data is allowed.`);
 return row;
}
function array(value:unknown,min:number,max:number,label:string):unknown[]{
 if(!Array.isArray(value)||value.length<min||value.length>max)throw Error(`Invalid ${label} length.`);
 return value;
}
function checkGraphic(value:unknown):VectorGraphic{
 const row=object(value,['title','description','paths','clips'],'drawing');
 if(row.clips!==undefined){
  for(const clip of array(row.clips,0,40,'SVG clip links'))object(clip,['target','source','rule'],'SVG clip link');
 }
 const paths=array(row.paths,1,40,'drawing paths');
 const strokeFlags=paths.map(raw=>{
  const p=object(raw,['name','closed','fill','stroke','width','nodes','gradient','strokeStyle','contours','fillRule','appearance','shadow','glow'],'path');
  const rings=[array(p.nodes,2,48,'path points'),...(p.contours===undefined?[]:array(p.contours,1,7,'path contours').map(ring=>array(ring,3,48,'contour points')))];
  for(const node of rings.flat()){
   const part=object(node,['x','y','in','out'],'point');
   if(part.in!==undefined)array(part.in,2,2,'incoming handle');
   if(part.out!==undefined)array(part.out,2,2,'outgoing handle');
  }
  if(p.gradient!==undefined){
   if(p.closed!==true)throw Error('A gradient on an open path cannot be represented safely.');
   // Legacy two-stop gradients remain editable. New gradients keep every stop/alpha/offset.
   const shape=p.gradient&&typeof p.gradient==='object'&&!Array.isArray(p.gradient)?(p.gradient as Record<string,unknown>).kind:undefined;
   if(shape===undefined)object(p.gradient,['from','to','angle'],'legacy gradient');
   else{
    if(shape!=='linear'&&shape!=='radial')throw Error('Unknown gradient type.');
    const g=object(p.gradient,shape==='linear'?['kind','angle','stops']:['kind','centerX','centerY','radius','stops'],'gradient');
    for(const stop of array(g.stops,2,12,'gradient stops'))object(stop,['offset','color','opacity'],'gradient stop');
   }
  }
  if(p.strokeStyle!==undefined)object(p.strokeStyle,['cap','join','dash','dashOffset','miterLimit','opacity'],'stroke style');
  if(p.appearance!==undefined)object(p.appearance,['opacity','blendMode'],'path appearance');
  if(p.shadow!==undefined)object(p.shadow,['color','offsetX','offsetY','blur','opacity'],'drop shadow');
  if(p.glow!==undefined)object(p.glow,['mode','color','radius','opacity'],'path glow');
  return {stroke:p.strokeStyle!==undefined,contours:p.contours!==undefined,fillRule:p.fillRule!==undefined};
 });
 const canonical=validateVectorGraphic(row);
 for(let i=0;i<strokeFlags.length;i++){
  if(strokeFlags[i].stroke&&(canonical.paths[i] as MaybeStyledPath).strokeStyle===undefined)
   throw Error('This version of Vector Forge does not support the file’s stroke settings. Open in a newer version to avoid losing them.');
  if((strokeFlags[i].contours&&!canonical.paths[i].contours)||(strokeFlags[i].fillRule&&!canonical.paths[i].fillRule))throw Error('This file needs compound path support.');
 }
 return canonical;
}
function textSize(text:string){
 if(typeof text!=='string'||text.length>KINOVECTOR_MAX_BYTES||new TextEncoder().encode(text).byteLength>KINOVECTOR_MAX_BYTES)
  throw Error('Vector Forge documents must be 1 MiB or smaller.');
}
export function createKinoVectorDocument(graphic:VectorGraphic):KinoVectorDocument{
 return {format:KINOVECTOR_FORMAT,version:KINOVECTOR_VERSION,graphic:checkGraphic(graphic)};
}
export function parseKinoVectorDocument(input:string):KinoVectorDocument{
 textSize(input);
 let parsed:unknown;
 try{parsed=JSON.parse(input);}
 catch{throw Error('This file is not valid Vector Forge JSON.');}
 const entry=object(parsed,['format','version','graphic'],'document');
 if(entry.format!==KINOVECTOR_FORMAT)throw Error('Choose a native .kinovector.json drawing, not an SVG, media asset or project backup.');
 if(entry.version!==KINOVECTOR_VERSION)throw Error('This Vector Forge document version is not supported.');
 return {format:KINOVECTOR_FORMAT,version:KINOVECTOR_VERSION,graphic:checkGraphic(entry.graphic)};
}
export function downloadKinoVectorDocument(graphic:VectorGraphic):{json:string;filename:string}{
 const doc=createKinoVectorDocument(graphic);
 const json=JSON.stringify(doc,null,2)+'\n';
 textSize(json);
 const safe=doc.graphic.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,56);
 return {json,filename:(safe||'vector-drawing')+KINOVECTOR_SUFFIX};
}
