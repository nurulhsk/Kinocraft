/** Parse only supported SVG presentation declarations. Never delegates to a CSS parser or DOM. */
const presentationProperties=new Set([
 'color','fill','fill-rule','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-dasharray',
 'stroke-dashoffset','stroke-miterlimit','stroke-opacity','fill-opacity','paint-order','stop-color','stop-opacity',
]);
const paintProperties=new Set(['color','fill','stroke','stop-color']);
const permittedChars=/^[a-z0-9#.,%+\- \t\r\n]+$/;
const rgbFunction=/^rgb\([ \t\r\n]*\d{1,3}[ \t\r\n]*,[ \t\r\n]*\d{1,3}[ \t\r\n]*,[ \t\r\n]*\d{1,3}[ \t\r\n]*\)$/;
const error=(detail:string):never=>{throw new Error('SVG import: '+detail);};

/**
 * Presentation attributes have lower precedence than inline declarations.
 * Duplicate allowlisted declarations resolve in authored order; the last wins.
 * CSS functions other than plain numeric rgb(), custom properties, escaping,
 * !important, selectors, comments and URL references are intentionally unsupported.
 */
export function readVectorSvgInlineStyle(input:string,allowedAttributes:readonly string[]):Record<string,string>{
 if(typeof input!=='string'||input.length>4096)return error('Inline SVG style is too large.');
 const entries=input.split(';');
 if(entries.length>33)return error('Inline SVG style has too many declarations.');
 const style:Record<string,string>=Object.create(null);
 for(const [i,raw] of entries.entries()){
  const declaration=raw.trim();
  if(!declaration){
   if(i===entries.length-1)continue;
   return error('Empty inline SVG style declaration.');
  }
  const parts=/^([A-Za-z-]+)\s*:\s*(\S(?:[\s\S]*?\S)?)$/.exec(declaration);
  if(!parts)return error('Invalid inline SVG style declaration.');
  const name=parts[1].toLowerCase(),value=parts[2].toLowerCase();
  if(!presentationProperties.has(name)||!allowedAttributes.includes(name))return error('Unsupported inline SVG style property '+name+'.');
  if(value.length>256||(!permittedChars.test(value)&&!(paintProperties.has(name)&&rgbFunction.test(value)))){
   return error('Unsupported inline SVG value for '+name+'; references and CSS functions are not allowed.');
  }
  style[name]=value;
 }
 return style;
}
