import {parseVectorSvgAbsoluteLength} from './vectorSvgLengths';
import {vectorSvgRootViewport} from './vectorSvgViewport';
import {multiplyVectorSvgMatrix,parseVectorSvgTransform,type VectorSvgMatrix} from './vectorSvgTransform';
import {VECTOR_TITLE_MAX,vectorDecodeSvgText,vectorEncodeSvgText} from './vectorSvgMetadata';

type Attr={name:string;value:string;raw:string};
type Node={tag:string;attrs:Attr[];kids:Node[];text?:string};
type ReadAttrs=(tag:string,source:string)=>Record<string,string>;
const figures=new Set(['path','rect','circle','ellipse','line','polygon','polyline']);
const gradients=new Set(['linearGradient','radialGradient']);
const known=new Set(['svg','defs','g','use','symbol','title','desc','stop','clipPath',...figures,...gradients]);
const isTarget=(node:Node)=>node.tag==='g'||node.tag==='symbol'||figures.has(node.tag);
const value=(node:Node,key:string)=>node.attrs.find(a=>a.name===key)?.value;
const format=(attrs:readonly Attr[])=>attrs.map(a=>a.raw).join('');
const fragment=/^#([A-Za-z_][A-Za-z_0-9-]{0,99})$/;
const xlink='http://www.w3.org/1999/xlink';
const fail=(detail:string):never=>{throw new Error('SVG import: '+detail);};

function rawAttrs(source:string):Attr[]{
 const attrs:Attr[]=[],seen=new Set<string>();
 const pattern=/\s+([A-Za-z][-A-Za-z0-9:]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
 let pos=0;
 while(pos<source.length){
  if(!source.slice(pos).trim())break;
  pattern.lastIndex=pos;
  const m=pattern.exec(source);
  if(!m||seen.has(m[1]))return fail('Malformed or duplicate reusable SVG attribute.');
  pos=pattern.lastIndex;seen.add(m[1]);
  attrs.push({name:m[1],value:m[2]??m[3],raw:m[0]});
 }
 return attrs;
}

function parse(source:string):Node{
 const stack:Node[]=[];
 let root:Node|undefined,budget=512;
 while((source=source.trimStart()).length){
  const meta=/^<(title|desc)\s*>([^<]*)<\/\1\s*>/.exec(source);
  if(meta){
   if(--budget<0||!stack.length)return fail('Too many SVG elements or misplaced metadata.');
   stack.at(-1)!.kids.push({tag:meta[1],text:meta[2],attrs:[],kids:[]});
   source=source.slice(meta[0].length);continue;
  }
  const m=/^<(\/?)([A-Za-z][A-Za-z0-9]*)(\s[^<>]*?)?(\/?)>/.exec(source);
  if(!m||!known.has(m[2])||--budget<0)return fail('Unsupported element in SVG with reusable references.');
  const [,closing,tag,attr='',selfClosing]=m;
  source=source.slice(m[0].length);
  if(closing){
   if(attr.trim()||selfClosing||stack.pop()?.tag!==tag)return fail('Mismatched SVG closing tag.');
   continue;
  }
  const n={tag,attrs:rawAttrs(attr),kids:[]};
  if(stack.length)stack.at(-1)!.kids.push(n);
  else{
   if(root||tag!=='svg')return fail('Expected one SVG root.');
   root=n;
  }
  if(!selfClosing)stack.push(n);
  if(stack.length>16)return fail('SVG element nesting is too deep.');
 }
 if(!root||stack.length)return fail('Unclosed SVG element.');
 return root;
}

function offset(raw:string|undefined):number{
 return raw===undefined?0:parseVectorSvgAbsoluteLength(raw,'use position/size');
}
function viewBoxNumber(raw:string):number{
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)||!Number.isFinite(Number(raw))||Math.abs(Number(raw))>1e8)return fail('SVG symbol requires bounded unitless viewBox coordinates.');
 return Number(raw);
}

const useOnly=new Set(['href','xlink:href','x','y','id','transform','width','height']);
const symbolOnly=new Set(['id','viewBox','preserveAspectRatio','overflow']);
const viewportMarker='data-kinocraft-symbol-viewport';
const matrixAttr=(m:VectorSvgMatrix)=>' transform="matrix('+m.map(v=>v.toString()).join(' ')+')"';
function viewBox(n:Node){
 const raw=value(n,'viewBox')?.trim();
 if(!raw||/(?:^,|,$|,\s*,|px)/.test(raw))return fail('SVG symbol requires an explicit four-number viewBox.');
 const box=raw.split(/(?:\s*,\s*|\s+)/).map(viewBoxNumber);
 if(box.length!==4||box[2]<=0||box[3]<=0)return fail('SVG symbol requires positive viewBox dimensions.');
 return box;
}
function instanceViewport(use:Node,symbol:Node){
 const w=offset(value(use,'width')),h=offset(value(use,'height'));
 if(w<=0||h<=0)return fail('SVG symbol use requires explicit positive width and height.');
 const projected=vectorSvgRootViewport(w,h,viewBox(symbol),value(symbol,'preserveAspectRatio'));
 const {matrix:m,frame}=projected, factor=Math.max(w,h)/1000;
 const matrix:VectorSvgMatrix=[m[0]*factor,0,0,m[3]*factor,(m[4]-frame.left)*factor,(m[5]-frame.top)*factor];
 if(matrix.some(v=>!Number.isFinite(v)||Math.abs(v)>1e8))return fail('SVG symbol viewport scale is out of editable range.');
 return {matrix,w,h,overflow:value(symbol,'overflow')};
}

/** Expand local SVG use references purely as bounded data before ordinary SVG validation. */
export function expandVectorSvgLocalUses(source:string,readAttrs:ReadAttrs,registerViewport?:(w:number,h:number)=>number):string{
 if(new RegExp('\\b'+viewportMarker+'\\s*=').test(source))return fail('Reserved SVG symbol attribute.');
 if(!/<(?:use|symbol)(?:[\s/>])/.test(source))return source;
 const root=parse(source),ids=new Map<string,Node>(),uses:Node[]=[];
 const hasXlink=value(root,'xmlns:xlink')===xlink;
 if(value(root,'xmlns:xlink')!==undefined&&!hasXlink)return fail('Unsupported SVG xlink namespace.');
 function inspect(n:Node,parent?:Node){
  const id=value(n,'id');
  if(id!==undefined){
   if(ids.has(id))return fail('Duplicate SVG identifier.');
   ids.set(id,n);
  }
  const tag=n.tag;
  if(!parent?tag!=='svg':
    tag==='defs'||tag==='desc'?parent.tag!=='svg':
    gradients.has(tag)||tag==='clipPath'||tag==='symbol'?parent.tag!=='defs':
    tag==='stop'?!gradients.has(parent.tag):
    tag==='title'?!['svg','use','symbol',...figures].includes(parent.tag):
    !['svg','g','defs','clipPath','symbol'].includes(parent.tag)||tag==='svg'||(parent.tag==='clipPath'&&!figures.has(tag)))return fail('Unsupported reusable SVG hierarchy.');
  if(tag==='title'||tag==='desc'){
   if(n.text===undefined)return fail('Only plain SVG metadata text is allowed.');
   vectorDecodeSvgText(n.text,tag==='title'?VECTOR_TITLE_MAX:500,tag);
  }else if(tag==='use'){
   uses.push(n);
   if(n.kids.length>1||n.kids.some(k=>k.tag!=='title'))return fail('SVG use can contain only one plain title.');
   const attrs=readAttrs('g',format(n.attrs.filter(a=>!useOnly.has(a.name))));
   if(attrs.fill?.includes('(')&&!/^url\(\s*#[A-Za-z_][A-Za-z_0-9-]*\s*\)$/.test(attrs.fill)&&!/^rgb\(/i.test(attrs.fill))
    return fail('SVG use paint cannot reference an external file.');
   if(attrs.stroke&&/url\s*\(/i.test(attrs.stroke))return fail('SVG use stroke cannot reference an external file.');
   offset(value(n,'x'));offset(value(n,'y'));
   parseVectorSvgTransform(value(n,'transform'));
  }else if(tag==='symbol'){
   const overflow=value(n,'overflow');
   if(!id||!fragment.test('#'+id)||(overflow!==undefined&&overflow!=='visible'&&overflow!=='hidden')||
     !n.kids.some(k=>k.tag!=='title')||n.kids.filter(k=>k.tag==='title').length>1)return fail('Unsupported SVG symbol definition.');
   viewBox(n);
   vectorSvgRootViewport(undefined,undefined,viewBox(n),value(n,'preserveAspectRatio'));
   const a=readAttrs('g',format(n.attrs.filter(a=>!symbolOnly.has(a.name))));
   if(a.transform!==undefined||a[viewportMarker]!==undefined||
     (a.fill&&/url\s*\(/i.test(a.fill)&&!/^url\(\s*#[A-Za-z_][A-Za-z_0-9-]*\s*\)$/.test(a.fill))||
     (a.stroke&&/url\s*\(/i.test(a.stroke)))return fail('Unsupported SVG symbol transform or paint.');
  }else{
   const attrs=readAttrs(tag,format(n.attrs.filter(a=>tag!=='svg'||a.name!=='xmlns:xlink')));
   if(attrs.fill&&/url\s*\(/i.test(attrs.fill)&&!/^url\(\s*#[A-Za-z_][A-Za-z_0-9-]*\s*\)$/.test(attrs.fill))
    return fail('SVG fill cannot reference an external file.');
   if(attrs.stroke&&/url\s*\(/i.test(attrs.stroke))return fail('SVG stroke cannot reference an external file.');
  }
  if((tag==='title'||tag==='desc'||tag==='stop')&&n.kids.length)return fail('Unsupported SVG children.');
  n.kids.forEach(k=>inspect(k,n));
 }
 inspect(root);
 const targets=new Map<Node,Node>();
 for(const n of uses){
  const href=value(n,'href'),legacy=value(n,'xlink:href');
  const id=fragment.exec(href??legacy??'')?.[1];
  if(!id||(legacy!==undefined&&(!hasXlink||href!==undefined)))return fail('SVG use needs one local #id reference, never an external URL.');
  const target=ids.get(id);
  if(!target||!isTarget(target))return fail('SVG use target must be a declared supported shape or group.');
  if(target.tag==='symbol')instanceViewport(n,target);
  else if(value(n,'width')!==undefined||value(n,'height')!==undefined)return fail('SVG use width and height are supported only for symbols.');
  targets.set(n,target);
 }
 const visiting=new Set<Node>(),checked=new Set<Node>();
 function validateGraph(n:Node,depth=0){
  if(depth>32||visiting.has(n))return fail('Recursive or excessively nested SVG use reference.');
  if(checked.has(n))return;
  visiting.add(n);
  const target=targets.get(n);
  if(target)validateGraph(target,depth+1);
  n.kids.forEach(k=>validateGraph(k,depth+1));
  visiting.delete(n);checked.add(n);
 }
 validateGraph(root);
 const pieces:string[]=[];
 let size=0,count=0;
 const append=(raw:string)=>{
  size+=raw.length;
  if(size>250000)return fail('Expanded SVG is too large.');
  pieces.push(raw);
 };
 function render(n:Node,cloned=false,usedTitle?:string,depth=0,symbolName?:string){
  if(++count>230||depth>14)return fail('Too many expanded SVG elements or nested references.');
  if(n.tag==='title'||n.tag==='desc'){append('<'+n.tag+'>'+n.text+'</'+n.tag+'>');return;}
  if(n.tag==='use'){
   const transformed=multiplyVectorSvgMatrix(parseVectorSvgTransform(value(n,'transform')),[1,0,0,1,offset(value(n,'x')),offset(value(n,'y'))]);
   const ownAttrs=format(n.attrs.filter(a=>!useOnly.has(a.name)));
   const ownTitle=n.kids[0]?.text;
   const label=ownTitle?vectorDecodeSvgText(ownTitle,VECTOR_TITLE_MAX,'use title'):value(n,'id')?.trim().slice(0,VECTOR_TITLE_MAX)||undefined;
   const target=targets.get(n)!;
   if(target.tag==='symbol'){
    const viewport=instanceViewport(n,target);
    const symbolTitle=target.kids.find(k=>k.tag==='title')?.text;
    const name=label??symbolName??(symbolTitle?vectorDecodeSvgText(symbolTitle,VECTOR_TITLE_MAX,'symbol title'):value(target,'id'));
    const bound=viewport.overflow==='visible'?'':' '+viewportMarker+'="'+(registerViewport?.(viewport.w,viewport.h)??fail('Symbol viewport validation is unavailable.'))+'"';
    append('<g'+ownAttrs+matrixAttr(transformed)+bound+'><g'+format(target.attrs.filter(a=>!symbolOnly.has(a.name)))+matrixAttr(viewport.matrix)+'>');
    let i=0;
    for(const child of target.kids)if(child.tag!=='title'){
     i++;
     render(child,true,undefined,depth+2,i===1?name:name?.slice(0,VECTOR_TITLE_MAX-5)+' '+i);
    }
    append('</g></g>');return;
   }
   append('<g'+ownAttrs+matrixAttr(transformed)+'>');
   render(target,true,label,depth+1);
   append('</g>');return;
  }
  const attrs=format(n.attrs.filter(a=>(n.tag!=='svg'||a.name!=='xmlns:xlink')&&(!cloned||a.name!=='id')));
  append('<'+n.tag+attrs+'>');
  const kids=n.tag==='defs'?n.kids.filter(k=>gradients.has(k.tag)||k.tag==='clipPath'):n.kids;
  const authorTitle=kids.find(k=>k.tag==='title');
  if(cloned&&figures.has(n.tag)&&(!authorTitle||usedTitle)){
   const label=usedTitle??symbolName??value(n,'id')?.trim().slice(0,VECTOR_TITLE_MAX);
   if(label)append('<title>'+vectorEncodeSvgText(label,VECTOR_TITLE_MAX,'path name')+'</title>');
  }
  let index=0;
  for(const k of kids)if(!(usedTitle&&figures.has(n.tag)&&k===authorTitle)){
   const subName=symbolName&&k.tag!=='title'?(++index===1?symbolName:symbolName.slice(0,VECTOR_TITLE_MAX-5)+' '+index):undefined;
   render(k,cloned,undefined,depth+1,subName);
  }
  append('</'+n.tag+'>');
 }
 render(root);return pieces.join('');
}
