import {MAX_VECTOR_PATHS} from './vectorLimits';
import {validateVectorClips,type VectorClip} from './vectorClip';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {createKinoVectorDocument} from './vectorForgeDocument';

export const VECTOR_PATH_CLIPBOARD_FORMAT='kinocraft.vector-forge-paths';
export const VECTOR_PATH_CLIPBOARD_VERSION=1;
export const VECTOR_PATH_CLIPBOARD_MAX_BYTES=256*1024;
export const VECTOR_PATH_CLIPBOARD_MAX_PATHS=20;
const MAX_DRAWING_PATHS=MAX_VECTOR_PATHS;
export type VectorPathClipboardFragment={
 format:typeof VECTOR_PATH_CLIPBOARD_FORMAT;version:typeof VECTOR_PATH_CLIPBOARD_VERSION;paths:VectorPath[];clips?:VectorClip[];
};

function checkSize(text:unknown):asserts text is string{
 if(typeof text!=='string'||text.length>VECTOR_PATH_CLIPBOARD_MAX_BYTES||new TextEncoder().encode(text).byteLength>VECTOR_PATH_CLIPBOARD_MAX_BYTES)
  throw Error('Copied path data must be 256 KiB or smaller.');
}
const omitPathId=({pathId:_id,locked:_lock,...path}:VectorPath)=>path;
function makeFragment(paths:unknown,clips?:unknown):VectorPathClipboardFragment{
 if(!Array.isArray(paths)||paths.length<1||paths.length>VECTOR_PATH_CLIPBOARD_MAX_PATHS)
  throw Error(`Choose 1–${VECTOR_PATH_CLIPBOARD_MAX_PATHS} paths.`);
 // The native document validator owns allowed geometry, paint, stops and stroke schema.
 const checked=createKinoVectorDocument({title:'Copied paths',paths,clips:clips as VectorClip[]|undefined}).graphic;
 return {format:VECTOR_PATH_CLIPBOARD_FORMAT,version:VECTOR_PATH_CLIPBOARD_VERSION,paths:checked.paths.map(omitPathId),...(checked.clips?{clips:checked.clips}:{})};
}
export function serializeVectorPathClipboard(graphic:VectorGraphic,selection:readonly number[]):string{
 if(!Array.isArray(selection)||selection.length<1||selection.length>VECTOR_PATH_CLIPBOARD_MAX_PATHS||
    new Set(selection).size!==selection.length||selection.some(index=>!Number.isInteger(index)||index<0||index>=graphic.paths.length))
  throw Error(`Select 1–${VECTOR_PATH_CLIPBOARD_MAX_PATHS} different paths before copying.`);
 const selected=new Set(selection);
 const indices=graphic.paths.flatMap((_,i)=>selected.has(i)?[i]:[]);
 const position=new Map(indices.map((old,i)=>[old,i]));
 const allLinks=validateVectorClips(graphic.clips,graphic.paths)??[];
 if(allLinks.some(c=>selected.has(c.target)&&!selected.has(c.source)))throw Error('Select the clipped artwork and its mask together before copying.');
 const copiedMasks=new Set(allLinks.filter(c=>selected.has(c.target)).map(c=>c.source));
 if(allLinks.some(c=>selected.has(c.source)&&!copiedMasks.has(c.source))){
  throw Error('Select a mask with at least one path that uses it.');
 }
 const clips=allLinks.flatMap(c=>selected.has(c.target)?[{...c,target:position.get(c.target)!,source:position.get(c.source)!}]:[]);
 const fragment=makeFragment(indices.map(i=>graphic.paths[i]),clips.length?clips:undefined);
 const text=JSON.stringify(fragment);
 checkSize(text);
 return text;
}
export function parseVectorPathClipboard(text:string):VectorPathClipboardFragment{
 checkSize(text);
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{throw Error('Paste the editable path text copied by Vector Forge.');}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Not an editable Vector Forge path fragment.');
 const f=raw as Record<string,unknown>;
 if(Object.keys(f).some(key=>key!=='format'&&key!=='version'&&key!=='paths'&&key!=='clips')||f.format!==VECTOR_PATH_CLIPBOARD_FORMAT)
  throw Error('Not an editable Vector Forge path fragment.');
 if(f.version!==VECTOR_PATH_CLIPBOARD_VERSION)throw Error('This Vector Forge path clipboard version is not supported.');
 return makeFragment(f.paths,f.clips);
}
export function appendVectorPathClipboard(current:VectorGraphic|undefined,text:string):{graphic:VectorGraphic;firstNewIndex:number;added:number}{
 const fragment=parseVectorPathClipboard(text);
 const firstNewIndex=current?.paths.length??0;
 if(firstNewIndex+fragment.paths.length>MAX_DRAWING_PATHS)
  throw Error(`A drawing can hold up to ${MAX_VECTOR_PATHS} paths. Copy fewer paths or open an empty drawing.`);
 // Incoming paths are new validated copies. Leave the destination's existing path entries untouched.
 const paths=[...(current?.paths??[]),...fragment.paths];
 const clips=validateVectorClips([...(current?.clips??[]),...(fragment.clips??[]).map(c=>({...c,target:c.target+firstNewIndex,source:c.source+firstNewIndex}))],paths);
 const graphic:VectorGraphic={...(current??{title:'Pasted vector paths'}),paths,...(clips?{clips}:{})};
 return {graphic,firstNewIndex,added:fragment.paths.length};
}
