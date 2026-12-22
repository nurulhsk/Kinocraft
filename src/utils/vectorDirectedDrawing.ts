import { assertGeneratedArtwork } from './vectorComposition';
import { createKinoVectorDocument,type KinoVectorDocument } from './vectorForgeDocument';
import { makeVectorPrimitive,type VectorPrimitiveSpec } from './vectorPrimitives';
import { assertVectorGenerationContract,freezeVectorGenerationContract,type VectorGenerationContract } from './vectorGenerationContract';
import { MAX_VECTOR_PATHS,type VectorGraphic,type VectorPath } from './vectorForge';

type Style=Omit<VectorPath,'name'|'nodes'|'closed'|'contours'|'pathId'|'hidden'|'locked'>;
export type VectorDrawingInstruction =
 | {kind:'path';path:VectorPath}
 | {kind:'primitive';id:string;name:string;shape:VectorPrimitiveSpec;style:Style};
export interface VectorDrawingDirection {
 version:1; title:string; description?:string; commands:readonly VectorDrawingInstruction[];
 groups?:VectorGraphic['groups']; clips?:VectorGraphic['clips']; requirements?:VectorGenerationContract;
}

/** Pure execution of a PulseCut drawing direction: no AI calls, network, templates or random output. */
export function compileVectorForgeDirection(direction:VectorDrawingDirection):KinoVectorDocument{
 if(!direction||direction.version!==1||!Array.isArray(direction.commands)||direction.commands.length<1||direction.commands.length>MAX_VECTOR_PATHS)
  throw Error(`Expected a version 1 drawing direction with 1–${MAX_VECTOR_PATHS} editable commands.`);
 const paths=direction.commands.map((command,index)=>{
  try{
   if(command.kind==='path')return structuredClone(command.path);
   if(command.kind!=='primitive')throw Error('Unknown drawing command.');
   if(typeof command.id!=='string'||!command.id||typeof command.name!=='string'||!command.name.trim())throw Error('Primitive needs an ID and name.');
   const primitive=makeVectorPrimitive(command.shape,command.style);
   const {fill,stroke,width,...style}=command.style;
   return {...primitive,...structuredClone(style),fill,stroke,width,name:command.name,pathId:command.id};
  }catch(error){throw Error(`Drawing command ${index+1} failed: ${error instanceof Error?error.message:'invalid geometry'}`);}
 });
 const result=createKinoVectorDocument({title:direction.title,...(direction.description===undefined?{}:{description:direction.description}),paths,
  ...(direction.groups?{groups:structuredClone(direction.groups)}:{}),...(direction.clips?{clips:structuredClone(direction.clips)}:{})});
 assertGeneratedArtwork(result.graphic,18);
 if(direction.requirements)assertVectorGenerationContract(result.graphic,freezeVectorGenerationContract(direction.requirements));
 return result;
}
