import {MAX_VECTOR_PATHS} from './vectorLimits';
import {isVectorClipLinked} from './vectorClip';
import {validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {vectorGeometryBounds} from './vectorLayout';
type PathWithOutline=VectorPath&{pathId?:string;hidden?:boolean;locked?:boolean};
export type RepeatStep={x:number;y:number;rotation?:number;scale?:number};
export type RepeatGrid={rows:number;columns:number;columnStep:RepeatStep;rowStep:RepeatStep;pivot?:readonly [number,number]};
export type RepeatGhost={row:number;column:number;path:VectorPath};
type Failure={ok:false;message:string};
type Preview={ok:true;ghosts:RepeatGhost[]}|Failure;
const bounded=(v:number,min:number,max:number)=>Number.isFinite(v)&&v>=min&&v<=max;
function validStep(s:RepeatStep){
 return bounded(s.x,-1000,1000)&&bounded(s.y,-1000,1000)&&bounded(s.rotation??0,-360,360)&&bounded(s.scale??1,.01,20);
}
const fail=(message:string):Failure=>({ok:false,message});
const roundEdges=(v:number,lo:number,hi:number)=>Math.abs(v-lo)<1e-8?lo:Math.abs(v-hi)<1e-8?hi:v;

/** [0,0] remains the original. Blended transforms apply once, so intermediate offboard positions don't reject valid cells. */
export function previewVectorRepeat(graphic:VectorGraphic,pathIndex:number,grid:RepeatGrid):Preview {
 const source=(Number.isInteger(pathIndex)?graphic.paths[pathIndex]:undefined) as PathWithOutline|undefined;
 if(!source||source.hidden||source.locked)return fail('Select a visible, unlocked path to repeat.');
 if(isVectorClipLinked(graphic,pathIndex))return fail('Repeat cannot duplicate clipped artwork or its mask as a single path.');
 if(!Number.isInteger(grid.rows)||!Number.isInteger(grid.columns)||grid.rows<1||grid.columns<1||
    grid.rows>40||grid.columns>40||!validStep(grid.columnStep)||!validStep(grid.rowStep))return fail('Enter valid grid dimensions, spacing, rotation and positive scale.');
 const count=grid.rows*grid.columns-1;
 if(count<1)return fail('A repeat needs at least 2 cells.');
 if(graphic.paths.length+count>MAX_VECTOR_PATHS)return fail(`This repeat would exceed the ${MAX_VECTOR_PATHS}-path limit.`);
 const bounds=vectorGeometryBounds(source);
 if(!bounds)return fail('Finish drawing the selected path before repeating.');
 const [px,py]=grid.pivot??[(bounds.left+bounds.right)/2,(bounds.top+bounds.bottom)/2];
 if(!bounded(px,-1000,2000)||!bounded(py,-1000,2000))return fail('Enter a valid repeat pivot.');
 const ghosts:RepeatGhost[]=[];
 const {pathId:_id,hidden:_hidden,locked:_locked,...paint}=source;
 for(let row=0;row<grid.rows;row++)for(let column=0;column<grid.columns;column++){
  if(!row&&!column)continue;
  const x=column*grid.columnStep.x+row*grid.rowStep.x,y=column*grid.columnStep.y+row*grid.rowStep.y;
  const scale=(grid.columnStep.scale??1)**column*(grid.rowStep.scale??1)**row;
  if(!bounded(scale,.001,100))return fail(`Repeat at row ${row+1}, column ${column+1} scales beyond the editable range.`);
  const angle=((grid.columnStep.rotation??0)*column+(grid.rowStep.rotation??0)*row)*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const map=(oldX:number,oldY:number,lo:number,hi:number):[number,number]=>{
   const dx=(oldX-px)*scale,dy=(oldY-py)*scale;
   const nx=roundEdges(px+x+cos*dx-sin*dy,lo,hi),ny=roundEdges(py+y+sin*dx+cos*dy,lo,hi);
   if(!bounded(nx,lo,hi)||!bounded(ny,lo,hi))throw Error('outside editable range');
   return [nx,ny];
  };
  try{
   const suffix=` · ${row+1},${column+1}`;
   const ring=(nodes:VectorNode[])=>nodes.map(node=>{
    const [x,y]=map(node.x,node.y,0,1000);
    return {x,y,...(node.in?{in:map(...node.in,-1000,2000)}:{}),...(node.out?{out:map(...node.out,-1000,2000)}:{})};
   });
   const path:VectorPath={...structuredClone(paint),name:paint.name.slice(0,100-suffix.length)+suffix,
    nodes:ring(paint.nodes),...(paint.contours?{contours:paint.contours.map(ring)}:{})};
   validateVectorGraphic({title:graphic.title,paths:[path]});
   ghosts.push({row,column,path});
  }catch{return fail(`Repeat at row ${row+1}, column ${column+1} is outside editable geometry limits.`);}
 }
 return {ok:true,ghosts};
}

/** Revalidate with the latest source at commit. Append only; no original index or active selection moves. */
export function applyVectorRepeat<T extends VectorGraphic>(graphic:T,pathIndex:number,grid:RepeatGrid):{ok:true;graphic:T;addedIndices:number[]}|Failure{
 const result=previewVectorRepeat(graphic,pathIndex,grid);
 if(!result.ok)return result;
 const paths=[...graphic.paths,...result.ghosts.map(g=>g.path)];
 return {ok:true,graphic:{...graphic,paths},addedIndices:result.ghosts.map((_,i)=>graphic.paths.length+i)};
}
