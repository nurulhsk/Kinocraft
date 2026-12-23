import type {VectorGraphic} from './vectorForge';
import {vectorMetadataText} from './vectorSvgMetadata';

/** Multiple named, independently cropped frames on the existing native
 * 1000×1000 artwork space. They never transform or duplicate artwork. */
export const MAX_VECTOR_ARTBOARDS=16;
export type VectorArtboardFrame={x:number;y:number;width:number;height:number};
export type VectorNamedArtboard=VectorArtboardFrame&{id:string;name:string;margin:number};
export type VectorArtboardDraft=Omit<VectorNamedArtboard,'id'>;
const ID=/^artboard-[A-Za-z0-9_-]{1,48}$/;
const EPS=1e-9;
const keys=['id','name','x','y','width','height','margin'];
function number(raw:unknown,lo:number,hi:number):number{
 if(typeof raw!=='number'||!Number.isFinite(raw)||raw<lo||raw>hi)throw Error('Enter finite artboard coordinates and size within the 1000 × 1000 artwork.');
 return raw;
}
function name(raw:unknown):string{
 const value=vectorMetadataText(raw,80,'artboard name');
 if(/[\x00-\x1f\x7f]/.test(value))throw Error('Artboard names must be on one line.');
 return value;
}
function validateArtboard(raw:unknown):VectorNamedArtboard{
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!keys.includes(k)))
  throw Error('Invalid named artboard data.');
 const row=raw as Record<string,unknown>;
 if(typeof row.id!=='string'||!ID.test(row.id))throw Error('Invalid artboard identity.');
 const x=number(row.x,0,999),y=number(row.y,0,999),width=number(row.width,1,1000),height=number(row.height,1,1000);
 if(x+width>1000+EPS||y+height>1000+EPS)throw Error('The artboard extends beyond the editable artwork.');
 const margin=number(row.margin,0,(Math.min(width,height)-1)/2);
 return {id:row.id,name:name(row.name),x,y,width,height,margin};
}
/** Undefined keeps legacy drawings byte-compatible. Explicit [] is also
 * valid and represents deletion of the final named board. */
export function validateVectorArtboards(value:unknown):VectorNamedArtboard[]|undefined{
 if(value===undefined)return;
 if(!Array.isArray(value)||value.length>MAX_VECTOR_ARTBOARDS)throw Error('A drawing supports up to 16 named artboards.');
 const ids=new Set<string>(),names=new Set<string>();
 return value.map(raw=>{
  const board=validateArtboard(raw),key=board.name.normalize('NFKC').toLowerCase();
  if(ids.has(board.id)||names.has(key))throw Error('Artboard identities and names must be unique.');
  ids.add(board.id);names.add(key);return board;
 });
}
function artboards(graphic:VectorGraphic):VectorNamedArtboard[]{
 return validateVectorArtboards(graphic.artboards)??[];
}
function newId(boards:VectorNamedArtboard[]):string{
 if(typeof globalThis.crypto?.randomUUID==='function')return 'artboard-'+globalThis.crypto.randomUUID();
 let n=1;while(boards.some(b=>b.id==='artboard-'+n))n++;
 return 'artboard-'+n;
}
export function addVectorArtboard(graphic:VectorGraphic,draft:VectorArtboardDraft,id?:string):VectorGraphic{
 const previous=artboards(graphic);
 if(previous.length>=MAX_VECTOR_ARTBOARDS)throw Error('Remove one of the 16 named artboards before creating another.');
 return {...graphic,artboards:validateVectorArtboards([...previous,{...draft,id:id??newId(previous)}])!};
}
export function updateVectorArtboard(graphic:VectorGraphic,id:string,draft:VectorArtboardDraft):VectorGraphic{
 const previous=artboards(graphic),index=previous.findIndex(b=>b.id===id);
 if(index<0)throw Error('This artboard no longer belongs to the drawing.');
 const board=validateArtboard({...draft,id});
 if(JSON.stringify(previous[index])===JSON.stringify(board))return graphic;
 return {...graphic,artboards:validateVectorArtboards(previous.map((old,i)=>i===index?board:old))!};
}
export function removeVectorArtboard(graphic:VectorGraphic,id:string):VectorGraphic{
 const previous=artboards(graphic);
 if(!previous.some(b=>b.id===id))throw Error('This artboard no longer belongs to the drawing.');
 return {...graphic,artboards:previous.filter(b=>b.id!==id)};
}
export function vectorNamedArtboard(graphic:VectorGraphic,id:string):VectorNamedArtboard|undefined{
 return artboards(graphic).find(b=>b.id===id);
}
export function namedArtboardGuide(board:VectorNamedArtboard):{frame:VectorArtboardFrame;safe:VectorArtboardFrame}{
 const {x,y,width,height,margin}=validateArtboard(board);
 return {frame:{x,y,width,height},safe:{x:x+margin,y:y+margin,width:width-2*margin,height:height-2*margin}};
}
/** A path-editing operation may return only geometry. Carry document-level
 * artboards forward unless the edit explicitly supplies artboards (including
 * an empty array). Opening a different document does not call this helper. */
export function preserveVectorArtboards(before:VectorGraphic|undefined,next:VectorGraphic|undefined):VectorGraphic|undefined{
 if(!next||next.artboards!==undefined||before?.artboards===undefined)return next;
 return {...next,artboards:before.artboards};
}
