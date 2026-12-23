import type {VectorGraphic,VectorPath,VectorNode} from './vectorForge';
import {vectorBoolean,type VectorPolygon} from './vectorBoolean';
import {isVectorClipLinked,replaceVectorPathsPreservingClips} from './vectorClip';
import {MAX_VECTOR_PATHS} from './vectorLimits';
import {vectorMetadataText,VECTOR_TITLE_MAX} from './vectorSvgMetadata';

export const LIVE_COMPOUND_MODES=['unite','minus-front','intersect','exclude'] as const;
export type VectorLiveCompoundMode=typeof LIVE_COMPOUND_MODES[number];
export type VectorLiveOperand={name:string;nodes:VectorNode[];closed:true;fill:string;stroke:'none';width:0;pathId?:string;fillRule?:'evenodd'|'nonzero'};
export type VectorLiveCompound={mode:VectorLiveCompoundMode;sources:[VectorLiveOperand,VectorLiveOperand]};
const modes=new Set<string>(LIVE_COMPOUND_MODES);
const idOk=(id:unknown):id is string=>typeof id==='string'&&/^[a-z][a-z0-9_-]{0,63}$/i.test(id);
const object=(raw:unknown,keys:readonly string[])=>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid live compound data.');
 const v=raw as Record<string,unknown>;
 if(Object.keys(v).some(k=>!keys.includes(k)&&v[k]!==undefined))throw Error('Live compounds require simple solid filled straight paths, without effects or links.');
 return v;
};
const coord=(v:unknown):number=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1000)throw Error('Live compound point must be inside the artboard.');return v;};
export function readLiveOperand(raw:unknown):VectorLiveOperand{
 const p=object(raw,['name','nodes','closed','fill','stroke','width','pathId','fillRule']);
 if(p.closed!==true||typeof p.fill!=='string'||!/^#[0-9a-f]{6}$/i.test(p.fill)||p.stroke!=='none'||p.width!==0||
  !Array.isArray(p.nodes)||p.nodes.length<3||p.nodes.length>160||
  (p.pathId!==undefined&&!idOk(p.pathId))||(p.fillRule!==undefined&&p.fillRule!=='evenodd'&&p.fillRule!=='nonzero'))
  throw Error('Choose simple closed solid-filled straight paths with no stroke.');
 const nodes=p.nodes.map(n=>{const item=object(n,['x','y']);return {x:coord(item.x),y:coord(item.y)};});
 return {name:vectorMetadataText(p.name,VECTOR_TITLE_MAX,'path name'),nodes,closed:true,fill:p.fill,stroke:'none',width:0,
 ...(p.pathId===undefined?{}:{pathId:p.pathId}),...(p.fillRule===undefined?{}:{fillRule:p.fillRule})} as VectorLiveOperand;
}
export function readVectorLiveCompound(raw:unknown):VectorLiveCompound{
 const value=object(raw,['mode','sources']);
 if(typeof value.mode!=='string'||!modes.has(value.mode)||!Array.isArray(value.sources)||value.sources.length!==2)throw Error('Invalid live Pathfinder operation or operands.');
 const sources=value.sources.map(readLiveOperand) as [VectorLiveOperand,VectorLiveOperand];
 if(sources[0].pathId&&sources[0].pathId===sources[1].pathId)throw Error('Duplicate live compound source identity.');
 return {mode:value.mode as VectorLiveCompoundMode,sources};
}
function geometry(compound:VectorLiveCompound){
 const [back,front]=compound.sources;
 let cells:VectorPolygon[];
 switch(compound.mode){
  case 'unite':cells=vectorBoolean('union',back.nodes,front.nodes);break;
  case 'minus-front':cells=vectorBoolean('subtract',back.nodes,front.nodes);break;
  case 'intersect':cells=vectorBoolean('intersect',back.nodes,front.nodes);break;
  case 'exclude':cells=[...vectorBoolean('subtract',back.nodes,front.nodes),...vectorBoolean('subtract',front.nodes,back.nodes)];break;
 }
 // Engine cells partition the filled area without overlaps. One even-odd
 // compound path renders the exact area (including holes and islands).
 if(!cells.length)throw Error('This operation produces an empty shape. The original paths were not changed.');
 if(cells.length>8||cells.some(c=>c.length<3||c.length>48)||cells.reduce((n,c)=>n+c.length,0)>240)
  throw Error('This result exceeds editable contour limits. Simplify the operands first.');
 const snap=(v:number)=>coord(v<0&&v>-1e-7?0:v>1000&&v<1000+1e-7?1000:v);
 const rings=cells.map(c=>c.map(p=>({x:snap(p.x),y:snap(p.y)})));
 return {nodes:rings[0],...(rings.length>1?{contours:rings.slice(1)}:{}),fillRule:'evenodd' as const,
  closed:true,fill:compound.mode==='minus-front'?back.fill:front.fill,stroke:'none' as const,width:0};
}
export function renderLiveCompound(compound:VectorLiveCompound,name='Compound shape',pathId?:string):VectorPath{
 return {name,...geometry(compound),...(pathId?{pathId}:{}),liveCompound:compound};
}
export function checkLiveCompoundPath(path:VectorPath,raw:unknown):VectorLiveCompound{
 const live=readVectorLiveCompound(raw), expected=geometry(live);
 const {nodes,contours,fillRule,closed,fill,stroke,width}=path;
 if(JSON.stringify({nodes,contours,fillRule,closed,fill,stroke,width})!==JSON.stringify(expected)||
  path.gradient||path.strokeStyle||path.appearance||path.shadow||path.glow||path.paintStack||path.cornerRadius!==undefined||path.innerShadow)
  throw Error('The live compound result no longer matches its sources. Expand it explicitly before editing the output appearance or anchors.');
 return live;
}
function unlinked(graphic:VectorGraphic,index:number){
 const path=graphic.paths[index];
 if(!path||path.locked||path.hidden||isVectorClipLinked(graphic,index)||graphic.groups?.some(g=>path.pathId&&g.members.includes(path.pathId)))
  throw Error('Choose visible, unlocked paths outside clip links and groups.');
 return path;
}
export function createLiveCompound(graphic:VectorGraphic,first:number,second:number,mode:VectorLiveCompoundMode){
 const [a,b]=[first,second].sort((x,y)=>x-y);
 if(!Number.isInteger(a)||b!==a+1)throw Error('Choose two adjacent paths in stacking order.');
 const sourceA=readLiveOperand(unlinked(graphic,a)),sourceB=readLiveOperand(unlinked(graphic,b));
 const compound=readVectorLiveCompound({mode,sources:[sourceA,sourceB]});
 const result=renderLiveCompound(compound,'Compound shape',sourceA.pathId);
 const paths=[...graphic.paths.slice(0,a),result,...graphic.paths.slice(b+1)];
 return {graphic:replaceVectorPathsPreservingClips(graphic,paths),index:a};
}
export function changeLiveCompound(graphic:VectorGraphic,index:number,mode:VectorLiveCompoundMode,sourceIndex?:0|1,dx=0,dy=0){
 const path=unlinked(graphic,index);
 if(!path.liveCompound)throw Error('Choose a live compound shape.');
 const live=readVectorLiveCompound(path.liveCompound);
 const sources=live.sources.map((source,i)=>i!==sourceIndex?source:{...source,nodes:source.nodes.map(p=>({x:coord(p.x+dx),y:coord(p.y+dy)}))}) as [VectorLiveOperand,VectorLiveOperand];
 const updated=renderLiveCompound(readVectorLiveCompound({mode,sources}),path.name,path.pathId);
 return {graphic:replaceVectorPathsPreservingClips(graphic,graphic.paths.map((p,i)=>i===index?updated:p)),index};
}
export function finishLiveCompound(graphic:VectorGraphic,index:number,action:'release'|'expand'){
 const path=unlinked(graphic,index);
 if(!path.liveCompound)throw Error('Choose a live compound shape.');
 const {liveCompound,...result}=path;
 let replacement:VectorPath[]=[result];
 if(action==='release'){
  if(graphic.paths.length>=MAX_VECTOR_PATHS)throw Error('The drawing is full; make room to release both sources.');
  const used=new Set(graphic.paths.filter((_,i)=>i!==index).map(p=>p.pathId).filter(Boolean));
  replacement=liveCompound.sources.map(source=>{const {pathId,...rest}=source;return pathId&&!used.has(pathId)?{...rest,pathId}:rest;});
 }
 return {graphic:replaceVectorPathsPreservingClips(graphic,[...graphic.paths.slice(0,index),...replacement,...graphic.paths.slice(index+1)]),index};
}
/** Ordinary editing cannot accidentally change a derived compound's editable result. */
export function preserveLiveCompounds(before:VectorGraphic|undefined,next:VectorGraphic|undefined){
 if(!before||before===next||!next)return next;
 for(const p of before.paths){
  if(!p.liveCompound)continue;
  const candidate=next.paths.find(n=>n.pathId===p.pathId);
  if(!candidate||JSON.stringify(candidate)!==JSON.stringify(p))return before;
 }
 // Catch transformations/copies that left source metadata but stale geometry.
 try{for(const p of next.paths)if(p.liveCompound)checkLiveCompoundPath(p,p.liveCompound);}
 catch{return before;}
 return next;
}
