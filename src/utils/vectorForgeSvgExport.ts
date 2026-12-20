import {validateVectorGraphic,vectorContours,vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';

type OptionalStrokeStyle={cap?:string;join?:string;miterLimit?:number;opacity?:number};
const strokeStyle=(path:VectorPath)=>(path as VectorPath & {strokeStyle?:OptionalStrokeStyle}).strokeStyle;
const vectorStrokeVisible=(path:VectorPath)=>path.stroke.toLowerCase()!=='none'&&path.width>0&&(strokeStyle(path)?.opacity??1)>0;

export type VectorExportFrame={x:number;y:number;width:number;height:number};
export type VectorExportOptions={
 mode:'drawing'|'artboard'|'tight';
 longEdge:number;
 padding?:number;
 artboard?:VectorExportFrame;
 background:string;
};
export type VectorSvgFile={svg:string;width:number;height:number;frame:VectorExportFrame;filename:string};

const eps=1e-9;
const solveQuadratic=(a:number,b:number,c:number)=>{
 if(Math.abs(a)<eps)return Math.abs(b)<eps?[]:[-c/b];
 const discriminant=b*b-4*a*c;
 if(discriminant< -eps)return [];
 if(Math.abs(discriminant)<eps)return [-b/(2*a)];
 // The second root via c/q avoids cancellation for shallow extrema.
 const q=-.5*(b+(b>=0?1:-1)*Math.sqrt(discriminant));
 return [q/a,c/q];
};
function bezierExtremes(p0:number,p1:number,p2:number,p3:number){
 const a=-p0+3*p1-3*p2+p3,b=3*p0-6*p1+3*p2,c=-3*p0+3*p1;
 const values=[p0,p3];
 for(const t of solveQuadratic(3*a,2*b,c))if(t>0&&t<1)values.push(((a*t+b)*t+c)*t+p0);
 return values;
}
function pathExtent(path:VectorPath){
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const nodes of vectorContours(path)){
  minX=Math.min(minX,nodes[0].x);maxX=Math.max(maxX,nodes[0].x);
  minY=Math.min(minY,nodes[0].y);maxY=Math.max(maxY,nodes[0].y);
 for(let i=1;i<nodes.length+Number(path.closed);i++){
  const a=nodes[i-1],b=nodes[i%nodes.length];
  const xs=a.out||b.in?bezierExtremes(a.x,a.out?.[0]??a.x,b.in?.[0]??b.x,b.x):[a.x,b.x];
  const ys=a.out||b.in?bezierExtremes(a.y,a.out?.[1]??a.y,b.in?.[1]??b.y,b.y):[a.y,b.y];
  minX=Math.min(minX,...xs);maxX=Math.max(maxX,...xs);minY=Math.min(minY,...ys);maxY=Math.max(maxY,...ys);
 }
 }
 // Safe envelope for round/bevel and conservative for square caps and miter joins.
 const style=strokeStyle(path);
 const strokePad=vectorStrokeVisible(path)?path.width/2*Math.max(
  style?.cap==='square'?Math.SQRT2:1,
  style?.join==='miter'?(style.miterLimit??4):1,
 ):0;
 return {minX:minX-strokePad,maxX:maxX+strokePad,minY:minY-strokePad,maxY:maxY+strokePad};
}
function visible(path:VectorPath){
 if(vectorStrokeVisible(path))return true;
 if(!path.closed)return false;
 return path.gradient
  ? !path.gradient.kind||path.gradient.stops.some(stop=>(stop.opacity??1)>0)
  : path.fill!=='none';
}
const floor=(x:number)=>Math.floor(x*1e6)/1e6;
const ceil=(x:number)=>Math.ceil(x*1e6)/1e6;
function cropDrawing(doc:VectorGraphic,padding:number):VectorExportFrame{
 if(typeof padding!=='number'||!Number.isFinite(padding)||padding<0||padding>250)throw Error('Crop padding must be 0–250 drawing units.');
 const bounds=doc.paths.filter(visible).map(pathExtent);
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
 const body=canonical.slice(endOfRoot+1,-6);
 const background=options.background.toLowerCase()==='transparent'?'':`<rect x="${format(f.x)}" y="${format(f.y)}" width="${format(f.width)}" height="${format(f.height)}" fill="${options.background}"/>`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${frame}" overflow="hidden">${background}${body}</svg>`;
 // Filenames may use Unicode letters but never slash, controls, quotes or executable extensions.
 const filename=(doc.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,55)||'vector-drawing')+'.svg';
 return {svg,width,height,frame:f,filename};
}
