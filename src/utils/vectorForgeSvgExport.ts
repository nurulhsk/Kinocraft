import {validateVectorGraphic,vectorSvg,type VectorGraphic} from './vectorForge';
import {namedArtboardGuide,vectorNamedArtboard} from './vectorNamedArtboards';
import {visibleVectorPaint,vectorEffectExtent,vectorPaintExtent} from './vectorPaintExtent';
const eps=1e-9;

export type VectorExportFrame={x:number;y:number;width:number;height:number};
export type VectorExportOptions={
 mode:'drawing'|'artboard'|'tight';
 longEdge:number;
 padding?:number;
 artboard?:VectorExportFrame;
 background:string;
};
export type VectorSvgFile={svg:string;width:number;height:number;frame:VectorExportFrame;filename:string};

const floor=(x:number)=>Math.floor(x*1e6)/1e6;
const ceil=(x:number)=>Math.ceil(x*1e6)/1e6;
function cropDrawing(doc:VectorGraphic,padding:number):VectorExportFrame{
 if(doc.texts?.length)throw Error('Tight crop with point text requires exact font metrics; use full drawing or artboard.');
 if(typeof padding!=='number'||!Number.isFinite(padding)||padding<0||padding>250)throw Error('Crop padding must be 0–250 drawing units.');
 const linked=new Map(doc.clips?.map(c=>[c.target,c.source]));
 const bounds=doc.paths.flatMap((path,index)=>{
  if(!visibleVectorPaint(path))return [];
  const b=vectorEffectExtent(path),source=linked.get(index);
  if(source===undefined)return [b];
  // Crop against the geometry bounds of the mask only. Do not include the mask's
  // own painted stroke/fill treatment in the clip extent; holes may leave margin.
  const mask=vectorPaintExtent(doc.paths[source],false);
  const overlap={minX:Math.max(b.minX,mask.minX),minY:Math.max(b.minY,mask.minY),
   maxX:Math.min(b.maxX,mask.maxX),maxY:Math.min(b.maxY,mask.maxY)};
  return overlap.minX<=overlap.maxX&&overlap.minY<=overlap.maxY?[overlap]:[];
 });
 if(!bounds.length)throw Error('Tight crop needs at least one visible filled or stroked path.');
 const left=Math.min(...bounds.map(b=>b.minX))-padding,right=Math.max(...bounds.map(b=>b.maxX))+padding;
 const top=Math.min(...bounds.map(b=>b.minY))-padding,bottom=Math.max(...bounds.map(b=>b.maxY))+padding;
 const x=floor(right-left<1?(right+left-1)/2:left),y=floor(bottom-top<1?(bottom+top-1)/2:top);
 return {x,y,width:ceil(Math.max(1,right-x)),height:ceil(Math.max(1,bottom-y))};
}
function boundedArtboard(value:VectorExportFrame|undefined):VectorExportFrame{
 if(!value)throw Error('Show an artboard guide before exporting that artboard.');
 const {x,y,width,height}=value;
 if([x,y,width,height].some(n=>typeof n!=='number'||!Number.isFinite(n))||width<1||height<1||
    x<0||y<0||x+width>1000+eps||y+height>1000+eps)throw Error('Invalid artboard export frame.');
 return {x,y,width,height};
}
export function createVectorSvgFile(graphic:VectorGraphic,options:VectorExportOptions):VectorSvgFile{
 if(!['drawing','artboard','tight'].includes(options.mode))throw Error('Choose an SVG framing option.');
 if(!Number.isInteger(options.longEdge)||options.longEdge<64||options.longEdge>8192)throw Error('SVG long edge must be 64–8192 px.');
 if(typeof options.background!=='string'||!/^(?:#[a-f\d]{6}|transparent)$/i.test(options.background))throw Error('Use transparent or a six-digit hex background.');
 const doc=validateVectorGraphic(graphic);
 const f=options.mode==='tight'?cropDrawing(doc,options.padding??0):
  options.mode==='artboard'?boundedArtboard(options.artboard):{x:0,y:0,width:1000,height:1000};
 const edge=Math.max(f.width,f.height),width=Math.max(1,Math.round(f.width/edge*options.longEdge)),height=Math.max(1,Math.round(f.height/edge*options.longEdge));
 const format=(value:number)=>String(+value.toFixed(8));
 const frame=[f.x,f.y,f.width,f.height].map(format).join(' ');
 // Keep the existing trusted serializer as the sole authority for path/style markup.
 // Only the outer viewport and the validated optional matte are different.
 const canonical=vectorSvg(doc);
 const endOfRoot=canonical.indexOf('>');
 if(!canonical.startsWith('<svg ')||endOfRoot<0||!canonical.endsWith('</svg>'))throw Error('Vector Forge returned an invalid SVG document.');
 // A viewport change must not orphan path IDs by stripping the document's
 // editable group table. Carry only this explicitly allowlisted canonical key.
 const root=canonical.slice(0,endOfRoot);
 const groups=/\sdata-kinocraft-groups="([^"]+)"(?=\s|$)/.exec(root)?.[1];
 if(groups!==undefined&&(groups.length>40000||!/^(?:[A-Za-z0-9_.!~*'()-]|%[0-9A-F]{2})+$/.test(groups))){
  throw Error('Vector Forge returned invalid SVG group metadata.');
 }
 const editableRoot=groups===undefined?'':' data-kinocraft-groups="'+groups+'"';
 const body=canonical.slice(endOfRoot+1,-6);
 const background=options.background.toLowerCase()==='transparent'?'':`<rect x="${format(f.x)}" y="${format(f.y)}" width="${format(f.width)}" height="${format(f.height)}" fill="${options.background}"/>`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${frame}" overflow="hidden"${editableRoot}>${background}${body}</svg>`;
 // Filenames may use Unicode letters but never slash, controls, quotes or executable extensions.
 const filename=(doc.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,55)||'vector-drawing')+'.svg';
 return {svg,width,height,frame:f,filename};
}

/** Export one independent document board using the trusted viewport crop;
 * no artwork translation, no preview-only crop and no changes to other boards. */
export function createNamedArtboardSvgFile(
 graphic:VectorGraphic,id:string,options:Pick<VectorExportOptions,'longEdge'|'background'>,
):VectorSvgFile {
 const doc=validateVectorGraphic(graphic),board=vectorNamedArtboard(doc,id);
 if(!board)throw Error('The named artboard no longer belongs to this drawing.');
 const file=createVectorSvgFile(doc,{...options,mode:'artboard',artboard:namedArtboardGuide(board).frame});
 const ordinal=doc.artboards!.findIndex(b=>b.id===id)+1;
 const safe=board.name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,45)||'artboard';
 return {...file,filename:file.filename.slice(0,-4)+'-'+ordinal+'-'+safe+'.svg'};
}
