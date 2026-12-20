/** Metadata is never interpreted as markup or as a drawing layer. */
export const VECTOR_TITLE_MAX=100;
export const VECTOR_DESCRIPTION_MAX=500;
const XML_TEXT=/^[\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]*$/u;
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as const;
const xmlEscapes={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'} as const;

export function vectorMetadataText(value:unknown,max:number,label:string):string{
 if(typeof value!=='string'||!XML_TEXT.test(value))throw new Error('Invalid vector '+label+' text.');
 const normalized=value.replace(/\r\n?/g,'\n').trim();
 if(!normalized||normalized.length>max)throw new Error('Vector '+label+' must have 1–'+max+' characters.');
 return normalized;
}

export function vectorEncodeSvgText(text:string,max:number,label:string):string{
 return vectorMetadataText(text,max,label).replace(/[&<>"']/g,value=>xmlEscapes[value as keyof typeof xmlEscapes]);
}

export function vectorDecodeSvgText(source:string,max:number,label:string):string{
 if(source.length>max*6||source.includes('<'))throw new Error('SVG import: invalid '+label+' text.');
 // Mask only syntactically complete allowed references. Validate separately so decoding &amp;foo;
 // once gives the literal string "&foo;" rather than resolving a second entity.
 if(source.replace(/&(?:amp|lt|gt|quot|apos);/g,'').includes('&'))throw new Error('SVG import: unsupported metadata entity.');
 const decoded=source.replace(/&(amp|lt|gt|quot|apos);/g,(_,name:keyof typeof entities)=>entities[name]);
 return vectorMetadataText(decoded,max,label);
}
