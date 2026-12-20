import {isVectorClipLinked} from './vectorClip';
import {vectorContours,type VectorGraphic,type VectorNode} from './vectorForge';

export type VectorShearOptions={axis:'x'|'y';degrees:number;pivot:number};
export function vectorShearRestriction(graphic:VectorGraphic,index:number):string {
 const p=Number.isInteger(index)?graphic.paths[index]:undefined;
 if(!p||p.nodes.length<(p.closed?3:2))return 'Choose a finished path.';
 if(p.locked||p.hidden)return 'Unlock and show the path before skewing.';
 if(isVectorClipLinked(graphic,index))return 'Remove the clip link before skewing its source or target.';
 if(p.cornerRadius||p.shadow||p.glow||p.innerShadow)return 'Remove live rounding and effects before skewing.';
 if(p.gradient||p.paintStack?.some(e=>e.kind==='gradient'||e.kind==='pattern'))return 'Skew requires solid fills, not gradients or patterns.';
 if(p.paintStack?.some(e=>e.kind==='stroke')||(!p.paintStack&&p.stroke!=='none'&&p.width>0))return 'Skew supports solid fills only. Convert visible strokes to editable outlines first.';
 return '';
}
export function shearVectorPath(graphic:VectorGraphic,index:number,opts:VectorShearOptions):VectorGraphic {
 const issue=vectorShearRestriction(graphic,index);
 if(issue)throw new Error(issue);
 const {axis,degrees,pivot}=opts;
 if((axis!=='x'&&axis!=='y')||!Number.isFinite(degrees)||Math.abs(degrees)>75||!Number.isFinite(pivot)||pivot<0||pivot>1000)
  throw new Error('Enter an angle from −75° to 75° and an artboard pivot from 0 to 1000.');
 if(!degrees)return graphic;
 const p=graphic.paths[index],k=Math.tan(degrees*Math.PI/180);
 const point=(x:number,y:number,min:number,max:number):[number,number]=>{
  const raw=axis==='x'?[x+k*(y-pivot),y]:[x,y+k*(x-pivot)];
  const [nx,ny]=raw.map(v=>Math.abs(v-min)<1e-9?min:Math.abs(v-max)<1e-9?max:v);
  if(![nx,ny].every(v=>Number.isFinite(v)&&v>=min&&v<=max))
   throw new Error(min===0?'Skew would move an anchor outside the artboard.':'Skew would move a Bézier handle outside the editable range.');
  return [nx,ny];
 };
 const [nodes,...contours]=vectorContours(p).map(ring=>ring.map((n):VectorNode=>{
  const [x,y]=point(n.x,n.y,0,1000);
  return {...n,x,y,...(n.in?{in:point(...n.in,-1000,2000)}:{}),...(n.out?{out:point(...n.out,-1000,2000)}:{})};
 }));
 return {...graphic,paths:graphic.paths.map((old,i)=>i===index?{...p,nodes,...(p.contours?{contours}:{})}:old)};
}
