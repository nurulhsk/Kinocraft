import type {VectorGraphic} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument,KINOVECTOR_FORMAT,KINOVECTOR_VERSION} from './vectorForgeDocument';

export const VECTOR_RECOVERY_KEY='kinocraft.vectorForgeRecovery.v1';
export const VECTOR_RECOVERY_MAX_CHARS=400_000;
export type RecoveryDraft={capturedAt:number;graphic:VectorGraphic};
export type RecoveryRecord={version:1;enabled:boolean;draft:RecoveryDraft|null};
type StorageLike=Pick<Storage,'getItem'|'setItem'>;
const TITLE='Recovered vector draft';
const name=(index:number)=>`Path ${index+1}`;
export const emptyVectorRecovery=(enabled=false):RecoveryRecord=>({version:1,enabled,draft:null});

function exactObject(value:unknown,allowed:string[],label:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error(`Invalid ${label}.`);
 const record=value as Record<string,unknown>;
 if(Object.keys(record).some(key=>!allowed.includes(key)))throw Error(`Unexpected field in ${label}.`);
 return record;
}

/** Only validated vector geometry and paint. Retain authored point text as artwork, never path names, descriptions, source markup or model prompts. */
export function recoveryDrawing(graphic:VectorGraphic):VectorGraphic{
 const paths=graphic.paths.map((path,index)=>({
  name:name(index),nodes:path.nodes,closed:path.closed,fill:path.fill,stroke:path.stroke,width:path.width,
  ...(path.contours===undefined?{}:{contours:path.contours}),
  ...(path.fillRule===undefined?{}:{fillRule:path.fillRule}),
  ...(path.gradient===undefined?{}:{gradient:path.gradient}),
  ...(path.strokeStyle===undefined?{}:{strokeStyle:path.strokeStyle}),
  ...(path.paintStack===undefined?{}:{paintStack:path.paintStack}),
  ...(path.cornerRadius===undefined?{}:{cornerRadius:path.cornerRadius}),
  ...(path.appearance===undefined?{}:{appearance:path.appearance}),
  ...(path.shadow===undefined?{}:{shadow:path.shadow}),
  ...(path.glow===undefined?{}:{glow:path.glow}),
  ...(path.innerShadow===undefined?{}:{innerShadow:path.innerShadow}),
  ...(path.liveCompound?{liveCompound:{mode:path.liveCompound.mode,sources:path.liveCompound.sources.map(({pathId:_,...source},i)=>({...source,name:'Source '+(i+1)})) as [typeof path.liveCompound.sources[0],typeof path.liveCompound.sources[1]]}}:{}),
  ...(path.hidden?{hidden:true}:{}),...(path.locked?{locked:true}:{}),
 }));
 return createKinoVectorDocument({title:TITLE,paths,...(graphic.clips===undefined?{}:{clips:graphic.clips}),...(graphic.texts===undefined?{}:{texts:graphic.texts}),
   // Frame positions survive recovery; personal names and identities do not.
   ...(graphic.artboards===undefined?{}:{artboards:graphic.artboards.map((b,i)=>({id:'artboard-'+(i+1),name:'Artboard '+(i+1),x:b.x,y:b.y,width:b.width,height:b.height,margin:b.margin}))})}).graphic;
}
export function recoverySignature(graphic:VectorGraphic|undefined):string{
 return graphic?JSON.stringify(recoveryDrawing(graphic)):'';
}
export function parseVectorRecovery(raw:string|null):RecoveryRecord{
 if(raw===null)return emptyVectorRecovery();
 if(raw.length>VECTOR_RECOVERY_MAX_CHARS)throw Error('Stored recovery data is oversized and has not been changed.');
 try{
  const record=exactObject(JSON.parse(raw),['version','enabled','draft'],'recovery record');
  if(record.version!==1||typeof record.enabled!=='boolean')throw Error('Unsupported recovery version.');
  if(record.draft===null)return emptyVectorRecovery(record.enabled);
  if(!record.enabled)throw Error('Disabled recovery cannot contain a draft.');
  const draft=exactObject(record.draft,['capturedAt','graphic'],'recovery snapshot');
  if(typeof draft.capturedAt!=='number'||!Number.isSafeInteger(draft.capturedAt)||draft.capturedAt<0||draft.capturedAt>8.64e15)
   throw Error('Invalid capture time.');
  const {graphic}=parseKinoVectorDocument(JSON.stringify({format:KINOVECTOR_FORMAT,version:KINOVECTOR_VERSION,graphic:draft.graphic}));
  if(graphic.title!==TITLE||graphic.description!==undefined||graphic.groups!==undefined||graphic.paths.some((path,i)=>path.name!==name(i)||path.pathId!==undefined||path.liveCompound?.sources.some((source,j)=>source.name!=='Source '+(j+1)||source.pathId!==undefined)))
   throw Error('Unexpected drawing metadata.');
  return {version:1,enabled:true,draft:{capturedAt:draft.capturedAt,graphic}};
 }catch{throw Error('Stored recovery could not be validated. No drawing was restored or overwritten.');}
}
export function writeVectorRecovery(storage:StorageLike,expect:string|null,next:RecoveryRecord):string{
 if(storage.getItem(VECTOR_RECOVERY_KEY)!==expect)throw Error('Recovery changed in another tab. Reopen the dialog to review it.');
 const raw=JSON.stringify(next);
 if(raw.length>VECTOR_RECOVERY_MAX_CHARS)throw Error('Drawing exceeds the local recovery limit. Download an editable drawing file instead.');
 // Do not even write an incorrectly formed internal record.
 parseVectorRecovery(raw);
 try{storage.setItem(VECTOR_RECOVERY_KEY,raw);}
 catch{throw Error('Browser storage could not save the recovery. Your project was not changed.');}
 return raw;
}
