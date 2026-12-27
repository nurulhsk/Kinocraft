import type {CanvasElement} from '../types/studio';
/** Editable local media source, not an external image URL or an AI claim. */
export interface NormalizedMediaCrop {x:number;y:number;width:number;height:number}
export interface DocumentaryMediaSource {
 assetId:string;
 kind:'image'|'video';
 role?:'original'|'excerpt'|'asset';
 width:number;
 height:number;
 sourceStart:number;
 sourceEnd:number;
 crop:NormalizedMediaCrop;
 evidence?:{type:'exact-ocr'|'declared-description'|'declared-name';text:string;verified:boolean;sourceTime?:number};
}
export interface DocumentaryAnnotation {assetId:string;carrierId:string;kind:'ocr'|'tracked'|'rim';reveal?:{startSec:number;endSec:number;direction:'ltr'|'rtl'}}
export function documentaryRevealFraction(annotation:DocumentaryAnnotation|undefined,localTime:number):number {
 const r=annotation?.reveal;
 if(!r||![r.startSec,r.endSec,localTime].every(Number.isFinite)||r.startSec<0||r.endSec<=r.startSec)return 1;
 const p=Math.max(0,Math.min(1,(localTime-r.startSec)/(r.endSec-r.startSec)));
 return p*p*(3-2*p);
}
const unitCrop:NormalizedMediaCrop={x:0,y:0,width:1,height:1};
export function normalizedDocumentaryCrop(source:DocumentaryMediaSource|undefined):NormalizedMediaCrop {
 const c=source?.crop;
 if(!c||![c.x,c.y,c.width,c.height].every(Number.isFinite)||c.x<0||c.y<0||c.width<=0||c.height<=0||c.x+c.width>1.000001||c.y+c.height>1.000001)return unitCrop;
 return {...c,width:Math.min(c.width,1-c.x),height:Math.min(c.height,1-c.y)};
}
/** Both renderers seek the same source-relative clock; a short source
 * holds its final selected frame instead of revealing unselected footage. */
export function documentarySourceTime(source:DocumentaryMediaSource|undefined,localTime:number,mediaDuration:number):number {
 const elapsed=Number.isFinite(localTime)?Math.max(0,localTime):0;
 const available=Number.isFinite(mediaDuration)?Math.max(0,mediaDuration-.001):0;
 if(!source||source.kind!=='video'||![source.sourceStart,source.sourceEnd].every(Number.isFinite)||source.sourceStart<0||source.sourceEnd<=source.sourceStart)return Math.min(available,elapsed);
 const end=Math.min(available,Math.max(source.sourceStart,source.sourceEnd-.001));
 return Math.max(0,Math.min(end,source.sourceStart+elapsed));
}
/** Same centred cover geometry for preview CSS and the actual Canvas crop.
 * All positions are relative to the layer rectangle, in percentages. */
export function documentaryCoverGeometry(source:DocumentaryMediaSource,boxRatio:number,actualWidth=source.width,actualHeight=source.height){
 const crop=normalizedDocumentaryCrop(source);
 const ratio=actualWidth*crop.width/(actualHeight*crop.height);
 const target=Number.isFinite(boxRatio)&&boxRatio>0?boxRatio:ratio;
 const safeRatio=Number.isFinite(ratio)&&ratio>0?ratio:target;
 const w=safeRatio>target?100*safeRatio/target:100;
 const h=safeRatio>target?100:100*target/safeRatio;
 return {crop,outer:{left:(100-w)/2,top:(100-h)/2,width:w,height:h},inner:{left:-100*crop.x/crop.width,top:-100*crop.y/crop.height,width:100/crop.width,height:100/crop.height}};
}

/** New user media invalidates all generated marks that asserted coordinates
 * in the old file. Only automatically authored evidence dependants are
 * removed; unrelated/manual linked layers are preserved. */
export function documentaryReplacement(elements:readonly CanvasElement[],target:CanvasElement,patch:Partial<CanvasElement>){
 const original=target.documentaryMedia;
 if(!original||!Object.prototype.hasOwnProperty.call(patch,'imageUrl')||patch.imageUrl===target.imageUrl)return {patch,removedIds:new Set<string>(),deletedOrigins:[] as string[]};
 const carrierIds=new Set([target.id]),removedIds=new Set<string>();
 if(original.role==='original')for(const layer of elements){
  if(layer.id!==target.id&&layer.documentaryMedia?.assetId===original.assetId&&layer.documentaryMedia.role==='excerpt'){carrierIds.add(layer.id);removedIds.add(layer.id);}
 }
 for(const layer of elements)if(layer.documentaryAnnotation?.assetId===original.assetId&&carrierIds.has(layer.documentaryAnnotation.carrierId))removedIds.add(layer.id);
 const deletedOrigins=elements.filter(e=>removedIds.has(e.id)&&!e.manualAdded).map(e=>e.manualOrigin??e.type+'|'+e.label);
 return {patch:{...patch,documentaryMedia:undefined},removedIds,deletedOrigins};
}
