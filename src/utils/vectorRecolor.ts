import type {VectorGradient} from './vectorGradient';
import type {VectorPaintEntry} from './vectorPaintStack';

export interface RecolorPath {
  fill:string; stroke:string; gradient?:VectorGradient;paintStack?:VectorPaintEntry[];locked?:boolean;hidden?:boolean;
}
export interface RecolorArtwork { paths:RecolorPath[] }
const canRecolorPath=(path:RecolorPath)=>!path.locked&&!path.hidden;
export type RecolorMode='replace'|'shift';
export interface RecolorOptions { from:string;to:string;threshold?:number;mode?:RecolorMode }
type Lab=[number,number,number];

const HEX=/^#[\da-f]{6}$/i;
const linear=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
const gamma=(v:number)=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));

export function vectorColorToOKLab(hex:string):Lab {
  if(!HEX.test(hex))throw new Error('Select a six-digit swatch.');
  const [r,g,b]=[1,3,5].map(i=>linear(parseInt(hex.slice(i,i+2),16)/255));
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.7936177850*m-.0040720468*s,
    1.9779984951*l-2.4285922050*m+.4505937099*s,.0259040371*l+.7827717662*m-.8086757660*s];
}
function linearRgb([L,a,b]:Lab):[number,number,number]{
  const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.2914855480*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,
    -.0041960863*l-.7034186147*m+1.7076147010*s];
}
function fromOKLab(lab:Lab):string{
  return '#'+linearRgb(lab).map(value=>Math.round(gamma(clamp(value))*255).toString(16).padStart(2,'0')).join('');
}

/** Retain requested lightness and hue; reduce chroma only if outside the sRGB gamut. */
export function vectorColorFromOKLCH(lightness:number,chroma:number,hue:number):string{
  if(![lightness,chroma,hue].every(Number.isFinite)||lightness<0||lightness>1||chroma<0||chroma>.5)
    throw new Error('Invalid palette color.');
  const toLab=(amount:number):Lab=>[lightness,Math.cos(hue)*amount,Math.sin(hue)*amount];
  const fits=(amount:number)=>linearRgb(toLab(amount)).every(c=>c>=-1e-7&&c<=1+1e-7);
  if(fits(chroma))return fromOKLab(toLab(chroma));
  let lo=0,hi=chroma;
  for(let k=0;k<14;k++){
    const middle=(lo+hi)/2;
    if(fits(middle))lo=middle;else hi=middle;
  }
  return fromOKLab(toLab(lo));
}

export function vectorColorDistance(a:string,b:string):number{
  if(!HEX.test(a)||!HEX.test(b))throw new Error('Select a six-digit swatch.');
  const x=vectorColorToOKLab(a), y=vectorColorToOKLab(b);
  return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]);
}

function mapStable<T>(list:T[],fn:(value:T)=>T):T[]{
  const next=list.map(fn);
  return next.every((value,index)=>value===list[index])?list:next;
}
function mapGradient(gradient:VectorGradient,paint:(value:string)=>string):VectorGradient{
  if(gradient.kind){
    const stops=mapStable(gradient.stops,stop=>{
      const color=paint(stop.color);return color===stop.color?stop:{...stop,color};
    });
    return stops===gradient.stops?gradient:{...gradient,stops};
  }
  const from=paint(gradient.from),to=paint(gradient.to);
  return from===gradient.from&&to===gradient.to?gradient:{...gradient,from,to};
}
function mapPath(path:RecolorPath,paint:(value:string)=>string):RecolorPath{
  if(path.paintStack){
    const paintStack=mapStable(path.paintStack,entry=>{
      if(entry.kind==='gradient'){
        const gradient=mapGradient(entry.gradient,paint);
        return gradient===entry.gradient?entry:{...entry,gradient};
      }
      if(entry.kind==='pattern'){
        const foreground=paint(entry.pattern.foreground),background=paint(entry.pattern.background);
        return foreground===entry.pattern.foreground&&background===entry.pattern.background?entry:{...entry,pattern:{...entry.pattern,foreground,background}};
      }
      if(entry.kind==='stroke'){
        const stroke=paint(entry.stroke);return stroke===entry.stroke?entry:{...entry,stroke};
      }
      const color=paint(entry.color);return color===entry.color?entry:{...entry,color};
    });
    return paintStack===path.paintStack?path:{...path,paintStack};
  }
  const fill=paint(path.fill),stroke=paint(path.stroke),gradient=path.gradient&&mapGradient(path.gradient,paint);
  return fill===path.fill&&stroke===path.stroke&&gradient===path.gradient?path:{...path,fill,stroke,...(gradient?{gradient}:{})};
}

export function vectorArtworkSwatches(art:RecolorArtwork,editableOnly=false):Array<{color:string;count:number}>{
  const counts=new Map<string,number>();
  for(const path of art.paths){
    if(editableOnly&&!canRecolorPath(path))continue;
    mapPath(path,value=>{
    if(HEX.test(value)){
      const key=value.toLowerCase();
      counts.set(key,(counts.get(key)??0)+1);
    }
    return value;
    });
  }
  return Array.from(counts,([color,count])=>({color,count})).sort((a,b)=>b.count-a.count||a.color.localeCompare(b.color));
}

/** A color map is applied in one traversal. Replacement colors are never remapped again. */
export function previewVectorSwatchMap<T extends RecolorArtwork>(art:T, rows:readonly {from:string;to:string}[]){
 const map=new Map<string,string>();
 for(const row of rows){
  if(!HEX.test(row.from)||!HEX.test(row.to))throw new Error('Choose six-digit palette swatches.');
  const from=row.from.toLowerCase(),to=row.to.toLowerCase();
  if(map.has(from))throw new Error('Choose each source swatch only once.');
  map.set(from,to);
 }
 let pathCount=0,changeCount=0;
 const paths=mapStable(art.paths,path=>{
  if(!canRecolorPath(path))return path;
  const next=mapPath(path,value=>{
   const key=value.toLowerCase(),replacement=map.get(key);
   if(!replacement||replacement===key)return value;
   changeCount++;return replacement;
  });
  if(next!==path)pathCount++;
  return next;
 });
 return {artwork:paths===art.paths?art:{...art,paths},pathCount,changeCount};
}

export function previewVectorRecolor<T extends RecolorArtwork>(art:T, options:RecolorOptions):{
  artwork:T; pathCount:number; changeCount:number;swatches:Array<{from:string;to:string;count:number}>;
}{
  if(!HEX.test(options.from)||!HEX.test(options.to))throw new Error('Select two six-digit swatches.');
  const threshold=options.threshold??0;
  if(!Number.isFinite(threshold)||threshold<0||threshold>30)throw new Error('Color similarity must be 0–30.');
  const mode=options.mode??'replace';
  if(mode!=='replace'&&mode!=='shift')throw new Error('Unknown color transform.');
  const from=options.from.toLowerCase(),to=options.to.toLowerCase(),start=vectorColorToOKLab(from),end=vectorColorToOKLab(to);
  const changes=new Map<string,{to:string;count:number}>();
  const evaluated=new Map<string,string>();
  let pathCount=0,changeCount=0;
  const paths=mapStable(art.paths,path=>{
    if(!canRecolorPath(path))return path;
    const revised=mapPath(path,value=>{
      if(!HEX.test(value)||from===to)return value;
      const key=value.toLowerCase();
      let result=evaluated.get(key);
      if(result===undefined){
        const current=vectorColorToOKLab(key);
        const distance=100*Math.hypot(current[0]-start[0],current[1]-start[1],current[2]-start[2]);
        result=key===from?to:(threshold>0&&distance<=threshold?(mode==='replace'?to:
          fromOKLab([current[0]+end[0]-start[0],current[1]+end[1]-start[1],current[2]+end[2]-start[2]])):key);
        evaluated.set(key,result);
      }
      if(result===key)return value;
      const previous=changes.get(key);
      changes.set(key,{to:result,count:(previous?.count??0)+1});
      changeCount++;
      return result;
    });
    if(revised!==path)pathCount++;
    return revised;
  });
  return {artwork:paths===art.paths?art:{...art,paths},pathCount,changeCount,
    swatches:Array.from(changes,([from,{to,count}])=>({from,to,count})).sort((a,b)=>a.from.localeCompare(b.from))};
}
