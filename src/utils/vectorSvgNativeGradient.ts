import {MAX_VECTOR_PATHS} from './vectorLimits';
import {validateVectorGradient,vectorGradientSvg,type EditableVectorGradient,type VectorGradient} from './vectorGradient';

const marker=' data-kinocraft-gradient-transition="';
const nativeId=/^g(?:[0-9]|[1-9][0-9]|[1-4][0-9][0-9]|50[0-9]|51[01])$/; // g0..g511, one per editable path
const MAX_PAYLOAD=8192;
const fail=(detail:string):never=>{throw Error('SVG import: '+detail);};

function transitionGradient(input:unknown):EditableVectorGradient|undefined{
 const gradient=validateVectorGradient(input);
 return gradient.kind&&gradient.stops.some(s=>s.midpoint!==undefined||s.easing!==undefined)?gradient:undefined;
}

/** Keep the renderer's samples unchanged; only retain the original editable controls inertly. */
export function vectorSvgPortableGradient(value:VectorGradient,id:string):string{
 const svg=vectorGradientSvg(value,id),gradient=transitionGradient(value);
 if(!gradient||!nativeId.test(id))return svg;
 const payload=encodeURIComponent(JSON.stringify(gradient));
 if(payload.length>MAX_PAYLOAD)return svg;
 const end=svg.indexOf('>');
 return svg.slice(0,end)+marker+payload+'"'+svg.slice(end);
}

/** Accept a descriptor only if it regenerates the entire rendered definition exactly. */
export function unpackNativeSvgGradients(source:string){
 const descriptors=new Map<string,EditableVectorGradient>();
 let rest=source,out='';
 while(rest.includes(marker)){
  const at=rest.indexOf(marker),start=Math.max(rest.lastIndexOf('<linearGradient ',at),rest.lastIndexOf('<radialGradient ',at));
  const end=rest.indexOf('"',at+marker.length);
  if(start<0||end<0||end-at>MAX_PAYLOAD+marker.length||descriptors.size>=MAX_VECTOR_PATHS*6)return fail('Invalid native gradient metadata.');
  const id=/^<(?:linearGradient|radialGradient) id="(g(?:[0-9]|[1-9][0-9]|[1-4][0-9][0-9]|50[0-9]|51[01]))"/.exec(rest.slice(start,at))?.[1];
  if(!id||descriptors.has(id))return fail('Invalid or duplicate native gradient identifier.');
  let gradient:EditableVectorGradient|undefined;
  try{gradient=transitionGradient(JSON.parse(decodeURIComponent(rest.slice(at+marker.length,end))));}
  catch{return fail('Invalid native gradient transition.');}
  if(!gradient)return fail('Native gradient has no editable transition.');
  const expected=vectorSvgPortableGradient(gradient,id);
  if(!rest.startsWith(expected,start))return fail('Native gradient metadata does not match its rendered stops.');
  descriptors.set(id,gradient);
  // The regular SVG parser still checks IDs, hrefs, transforms and scope. Feed it
  // a bounded placeholder definition with the validated authored stop positions.
  const plain={...gradient,stops:gradient.stops.map(({midpoint:_m,easing:_e,...stop})=>stop)};
  out+=rest.slice(0,start)+vectorGradientSvg(plain,id);
  rest=rest.slice(start+expected.length);
 }
 return {source:out+rest,descriptors};
}
