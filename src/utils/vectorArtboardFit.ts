import {validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {vectorGeometryBounds,type VectorBounds} from './vectorLayout';
import {vectorStrokeVisible} from './vectorStroke';

export type ArtboardRect={x:number;y:number;width:number;height:number};
export type ArtboardAnchor={horizontal:'left'|'center'|'right';vertical:'top'|'middle'|'bottom'};
export type ArtboardPlacement={rect:ArtboardRect;margin:number;anchor:ArtboardAnchor;mode:'fit'|'place';allowUpscale?:boolean};
type Result<T>={ok:true;graphic:T;scale:number;paintBounds:VectorBounds}|{ok:false;message:string};
type Envelope={bounds:VectorBounds;pad:number};
type OutlinePath=VectorPath&{hidden?:boolean;locked?:boolean};
const finite=(n:number,lo:number,hi:number)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const fail=(message:string)=>({ok:false as const,message});
const snap=(v:number,lo:number,hi:number)=>Math.abs(v-lo)<1e-8?lo:Math.abs(v-hi)<1e-8?hi:v;

function visibleFill(p:VectorPath){
 return p.closed&&(p.gradient?(p.gradient.kind===undefined||p.gradient.stops.some(stop=>(stop.opacity??1)>0)):p.fill!=='none');
}
function envelope(p:VectorPath):Envelope|undefined {
 if(!visibleFill(p)&&!vectorStrokeVisible(p))return;
 const bounds=vectorGeometryBounds(p);
 if(!bounds)return;
 // Round stroke envelope is exact isotropic padding; square caps and miter joins use safe worst-case extensions.
 // Dashes can shrink visible stroke, but must never push selected art outside the safe box.
 const cap=p.strokeStyle?.cap==='square'?Math.SQRT2:1;
 const join=p.strokeStyle?.join==='miter'&&p.nodes.length>=3?(p.strokeStyle.miterLimit??4):1;
 const pad=vectorStrokeVisible(p)?p.width/2*Math.max(cap,join):0;
 return {bounds,pad};
}
function compound(rows:readonly Envelope[],scale:number):VectorBounds{
 return {
  left:Math.min(...rows.map(({bounds,pad})=>bounds.left*scale-pad)),
  right:Math.max(...rows.map(({bounds,pad})=>bounds.right*scale+pad)),
  top:Math.min(...rows.map(({bounds,pad})=>bounds.top*scale-pad)),
  bottom:Math.max(...rows.map(({bounds,pad})=>bounds.bottom*scale+pad)),
 };
}
/** Analytic safe scale: constrain every possible min/max envelope pair, keeping stroke width fixed. */
function fitScale(rows:readonly Envelope[],width:number,height:number){
 let upper=Infinity;
 for(const a of rows)for(const b of rows){
  const x=a.bounds.right-b.bounds.left,y=a.bounds.bottom-b.bounds.top, padded=a.pad+b.pad;
  if(x>0)upper=Math.min(upper,(width-padded)/x);
  if(y>0)upper=Math.min(upper,(height-padded)/y);
 }
 return upper;
}
const adjust=(min:number,max:number,frameMin:number,frameMax:number,axis:'start'|'center'|'end')=>
 axis==='start'?frameMin-min:axis==='end'?frameMax-max:(frameMin+frameMax-min-max)/2;

/** Stack/order and unselected paths remain untouched. Both placement modes commit atomically. */
export function arrangeVectorArtboard<T extends VectorGraphic>(graphic:T,indices:readonly number[],op:ArtboardPlacement):Result<T>{
 const selected=[...new Set(indices)];
 if(!selected.length||selected.some(i=>!Number.isInteger(i)||!graphic.paths[i]))return fail('Select valid artwork to place.');
 const chosen=new Set(selected);
 if(graphic.clips?.some(c=>chosen.has(c.target)!==chosen.has(c.source)))return fail('Select the clipped artwork and every path sharing its mask before placing them.');
 const rows=selected.map(i=>graphic.paths[i] as OutlinePath);
 if(rows.some(p=>p.locked||p.hidden))return fail('Show and unlock every selected path before placing artwork.');
 const {x,y,width,height}=op.rect;
 if(!finite(x,0,1000)||!finite(y,0,1000)||!finite(width,1,1000-x)||!finite(height,1,1000-y)||
  !finite(op.margin,0,(Math.min(width,height)-1)/2))return fail('Enter a valid frame and safe margin inside the artboard.');
 if(!rows.every(p=>vectorGeometryBounds(p)!==undefined))return fail('Finish drawing every selected path.');
 const paint=rows.flatMap(p=>{const e=envelope(p);return e?[e]:[];});
 if(!paint.length)return fail('The selection has no visible paint.');
 const w=width-2*op.margin,h=height-2*op.margin;
 if(paint.some(e=>2*e.pad>Math.min(w,h)))return fail('The frame is too small for the preserved stroke width.');
 const limit=op.mode==='fit'?fitScale(paint,w,h):1;
 const scale=op.mode==='fit'?Math.min(op.allowUpscale===false?1:Infinity,Number.isFinite(limit)?limit:1):1;
 if(scale<=0)return fail('The frame is too small for the preserved stroke width.');
 const unplaced=compound(paint,scale);
 if(unplaced.right-unplaced.left>w+1e-8||unplaced.bottom-unplaced.top>h+1e-8)return fail('Selection does not fit. Use Fit to scale it.');
 const dx=adjust(unplaced.left,unplaced.right,x+op.margin,x+width-op.margin,
  op.anchor.horizontal==='left'?'start':op.anchor.horizontal==='right'?'end':'center');
 const dy=adjust(unplaced.top,unplaced.bottom,y+op.margin,y+height-op.margin,
  op.anchor.vertical==='top'?'start':op.anchor.vertical==='bottom'?'end':'center');
 const apply=(oldX:number,oldY:number,lo:number,hi:number):[number,number]=>{
  const nx=snap(oldX*scale+dx,lo,hi),ny=snap(oldY*scale+dy,lo,hi);
  if(!finite(nx,lo,hi)||!finite(ny,lo,hi))throw Error('Placement would move an anchor or handle outside its editable range.');
  return [nx,ny];
 };
 try {
  const paths=graphic.paths.map((path,i)=>{
   if(!chosen.has(i))return path;
   const ring=(nodes:VectorNode[])=>nodes.map(node=>{
    const [x,y]=apply(node.x,node.y,0,1000);
    return {x,y,...(node.in?{in:apply(...node.in,-1000,2000)}:{}),...(node.out?{out:apply(...node.out,-1000,2000)}:{})};
   });
   const fitted={...path,nodes:ring(path.nodes),...(path.contours?{contours:path.contours.map(ring)}:{})};
   validateVectorGraphic({title:graphic.title,paths:[fitted]});return fitted;
  });
  return {ok:true,graphic:{...graphic,paths},scale,paintBounds:{left:unplaced.left+dx,right:unplaced.right+dx,top:unplaced.top+dy,bottom:unplaced.bottom+dy}};
 }catch(error){return fail(error instanceof Error?error.message:'Could not place selected artwork.');}
}
