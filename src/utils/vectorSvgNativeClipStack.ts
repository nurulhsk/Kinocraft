import {MAX_VECTOR_PATHS} from './vectorLimits';
import {vectorSvgGroupPathId} from './vectorSvgGroups';
import {isVectorNativeClipSourceId} from './vectorClip';
import {validateVectorPaintStack,vectorPaintStackSvg,type VectorPaintEntry} from './vectorPaintStack';
import {validateVectorPathAppearance,type VectorPathAppearance} from './vectorPathAppearance';
import {vectorEncodeSvgText,vectorMetadataText,VECTOR_TITLE_MAX} from './vectorSvgMetadata';

type NativeClipStack={
 id:string;d:string;closed:boolean;name:string;paints:VectorPaintEntry[];
 pathId?:string;sourceId?:string;clipId?:string;rule?:'evenodd'|'nonzero';hidden?:VectorPathAppearance;
};
const stackId=/^g(?:[0-9]|[1-9][0-9]|[1-4][0-9][0-9]|50[0-9]|51[01])-stack$/;
const clipId=/^forge-clip-(?:[0-9]|[1-9][0-9]|[1-4][0-9][0-9]|50[0-9]|51[01])$/;
const MAX_PAYLOAD=24000;
const fail=(message:string):never=>{throw new Error('SVG import: '+message);};
const keys=['id','d','closed','name','paints','sourceId','clipId','rule','hidden','pathId'];
function stackData(input:unknown):NativeClipStack{
 if(!input||typeof input!=='object'||Array.isArray(input))return fail('Invalid native paint stack.');
 const p=input as Record<string,unknown>;
 if(Object.keys(p).some(k=>!keys.includes(k))||typeof p.id!=='string'||!stackId.test(p.id)||
  typeof p.d!=='string'||!p.d||p.d.length>30000||typeof p.closed!=='boolean')return fail('Invalid native paint stack geometry.');
 if((p.sourceId!==undefined&&p.clipId!==undefined)||
  (p.sourceId!==undefined&&(typeof p.sourceId!=='string'||!isVectorNativeClipSourceId(p.sourceId)))||
  (p.clipId!==undefined&&(typeof p.clipId!=='string'||!clipId.test(p.clipId))))return fail('Native paint stack has an invalid local clip role.');
 if(p.pathId!==undefined&&(typeof p.pathId!=='string'||!vectorSvgGroupPathId.test(p.pathId)))return fail('Invalid native SVG group member.');
 if(p.rule!==undefined&&p.rule!=='evenodd'&&p.rule!=='nonzero')return fail('Invalid native paint fill rule.');
 const hidden=validateVectorPathAppearance(p.hidden);
 if(p.hidden!==undefined&&(!p.sourceId||hidden?.opacity!==0))return fail('Only an authored hidden mask can carry native stack opacity.');
 const paints=validateVectorPaintStack(p.paints);
 return {id:p.id,d:p.d,closed:p.closed,name:vectorMetadataText(p.name,VECTOR_TITLE_MAX,'layer name'),paints,
  ...(p.sourceId?{sourceId:p.sourceId as string}:{}),...(p.clipId?{clipId:p.clipId as string}:{}),
  ...(p.pathId?{pathId:p.pathId as string}:{}),...(p.rule?{rule:p.rule}:{}),...(hidden?{hidden}:{})};
}
const roleAttrs=(p:NativeClipStack)=> (p.sourceId?' id="'+p.sourceId+'"':'')+(p.clipId?' clip-path="url(#'+p.clipId+')"':'');
export function hiddenNativeClipAttributes(appearance:VectorPathAppearance|undefined){
 return appearance?.opacity===0?' opacity="0"'+(appearance.blendMode?' data-kinocraft-mask-blend="'+appearance.blendMode+'"':''):'';
}
export function vectorSvgNativeClipStack(value:NativeClipStack):string;
export function vectorSvgNativeClipStack(value:NativeClipStack,oversize:'fallback'):string|undefined;
export function vectorSvgNativeClipStack(value:NativeClipStack,oversize?:'fallback'):string|undefined{
 const p=stackData(value),appearance=p.hidden?.opacity===0?' opacity="0"':'';
 const payload=encodeURIComponent(JSON.stringify(p));
 if(payload.length>MAX_PAYLOAD)return oversize==='fallback'?undefined:fail('Native paint stack is too large.');
 // Canonical live pattern paint is anchored to the first editable point.
 // Derive that origin from the validated canonical geometry, not extra metadata.
 const hasPattern=p.paints.some(paint=>paint.kind==='pattern');
 const start=hasPattern?/^M ([+0-9.eE-]+) ([+0-9.eE-]+)(?: |$)/.exec(p.d):null;
 if(!start&&hasPattern)return fail('Native pattern paint is missing its editable origin.');
 const origin=start?{x:Number(start[1]),y:Number(start[2])}:undefined;
 if(origin&&[origin.x,origin.y].some(n=>!Number.isFinite(n)||n<0||n>1000))return fail('Native pattern origin is outside the drawing.');
 // Hidden or disabled patterns are still validated, and no SVG definition is parsed as paint.
 const body=vectorPaintStackSvg(p.paints,p.closed,p.id,p.d,p.rule,origin);
 return '<g'+roleAttrs(p)+appearance+' data-kinocraft-paint-stack="'+payload+'"><title>'+
  vectorEncodeSvgText(p.name,VECTOR_TITLE_MAX,'layer name')+'</title>'+body+'</g>';
}

/** Only byte-exact wrappers from the native serializer are projected back into one editable path. */
export function unpackNativeSvgClipStacks(source:string){
 if(/\bdata-kinocraft-stack-key\s*=/.test(source))return fail('Reserved SVG import key.');
 const descriptors=new Map<string,NativeClipStack>();
 let rest=source,out='';
 const marker=' data-kinocraft-paint-stack="';
 while(rest.includes(marker)){
  const at=rest.indexOf(marker), start=rest.lastIndexOf('<g',at);
  const end=rest.indexOf('"',at+marker.length);
  if(start<0||end<0||end-at>MAX_PAYLOAD+marker.length||descriptors.size>=MAX_VECTOR_PATHS)return fail('Invalid native SVG paint stack.');
  let p:NativeClipStack;
  try{p=stackData(JSON.parse(decodeURIComponent(rest.slice(at+marker.length,end))));}
  catch{return fail('Invalid native SVG paint metadata.');}
  const expected=vectorSvgNativeClipStack(p);
  if(!rest.startsWith(expected,start))return fail('Native SVG paint metadata does not match its rendered layers.');
  const key='stack-'+descriptors.size;
  descriptors.set(key,p);
  out+=rest.slice(0,start)+'<path'+roleAttrs(p)+hiddenNativeClipAttributes(p.hidden)+' d="'+p.d+'" fill="none" stroke="none"'+
   (p.rule?' fill-rule="'+p.rule+'"':'')+' data-kinocraft-stack-key="'+key+'"><title>'+
   vectorEncodeSvgText(p.name,VECTOR_TITLE_MAX,'layer name')+'</title></path>';
  rest=rest.slice(start+expected.length);
 }
 return {source:out+rest,descriptors};
}
