import type {VectorGraphic} from './vectorForge';
import {MAX_COMPOSITE_EXPORT_PATHS,selectedVectorExportGraphic} from './vectorSelectedExport';
import {createVectorSvgFile,type VectorExportOptions} from './vectorForgeSvgExport';

type SpriteSymbol={id:string;name:string;viewBox:string};
const MAX_SPRITE_BYTES=1024*1024;
const safeId=(name:string)=>name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'')
 .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,42).replace(/-+$/g,'');
const units=(n:number)=>String(+n.toFixed(8));

export function createVectorSprite(graphic:VectorGraphic,selection:readonly number[],options:VectorExportOptions){
 if(!selection.length||selection.length>MAX_COMPOSITE_EXPORT_PATHS||new Set(selection).size!==selection.length||
    selection.some(i=>!Number.isInteger(i)||i<0||i>=graphic.paths.length))
  throw Error('Choose between 1 and 20 distinct paths for the SVG sprite.');
 const symbols:SpriteSymbol[]=[],blocks:string[]=[];
 const taken=new Set<string>();
 let bytes=0;
 for(const index of [...selection].sort((a,b)=>a-b)){
  const artwork=selectedVectorExportGraphic(graphic,index);
  const name=artwork.paths[0].name;
  const base='icon-'+(safeId(name)||'path-'+(index+1));
  let id=base;
  for(let i=2;taken.has(id);i++)id=base+'-'+i;
  taken.add(id);
  const file=createVectorSvgFile(artwork,{...options,background:'transparent'});
  const {x,y,width,height}=file.frame,viewBox=[x,y,width,height].map(units).join(' ');
  // Input is trusted canonical markup, not user-authored SVG. Prefix every local
  // paint/filter/clip definition and its same-document references per symbol.
  const prefix='vf-'+symbols.length+'-';
  const body=file.svg.slice(file.svg.indexOf('>')+1,-6)
   .replace(/(<[A-Za-z][^<>]*?\sid=")([A-Za-z][\w-]*)"/g,(_match,attribute,value)=>attribute+prefix+value+'"')
   .replace(/(="url\(#)([A-Za-z][\w-]*)\)"/g,(_match,attribute,value)=>attribute+prefix+value+')"');
  const block='<symbol id="'+id+'" viewBox="'+viewBox+'" overflow="hidden">'+body+'</symbol>';
  bytes+=new TextEncoder().encode(block).length;
  if(bytes>MAX_SPRITE_BYTES)throw Error('This SVG sprite is too large. Choose fewer paths.');
  symbols.push({id,name,viewBox});
  blocks.push(block);
 }
 return {svg:'<svg xmlns="http://www.w3.org/2000/svg">'+blocks.join('')+'</svg>',symbols,filename:'vector-sprite.svg'};
}
