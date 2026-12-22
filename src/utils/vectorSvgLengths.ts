/** SVG/CSS absolute lengths: 96 CSS px per inch. No viewport/font-relative values. */
const unitToPx:Readonly<Record<string,number>>=Object.freeze({px:1,in:96,cm:96/2.54,mm:96/25.4,q:96/101.6,pt:96/72,pc:16});
const pattern=/^([+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)(px|in|cm|mm|q|pt|pc)?$/i;
export function parseVectorSvgAbsoluteLength(raw:string,feature='stroke'):number{
 const parsed=pattern.exec(raw.trim());
 if(!parsed)throw Error('SVG import: Use absolute SVG '+feature+' lengths (unitless, px, in, cm, mm, Q, pt or pc).');
 const authored=Number(parsed[1]),px=authored*unitToPx[parsed[2]?.toLowerCase()??'px'];
 if(!Number.isFinite(authored)||Math.abs(authored)>1e8||!Number.isFinite(px)||Math.abs(px)>1e8)throw Error('SVG import: SVG '+feature+' length is outside the supported range.');
 return px;
}
