import {isVectorClipLinked} from './vectorClip';
import {validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {offsetVectorPolygon} from './vectorOffset';

export function vectorOutlineStrokeProblem(graphic:VectorGraphic,index:number):string {
 const p=graphic.paths[index];
 if(!p)return 'Select a path.';
 if(p.locked||p.hidden)return 'Select a visible, unlocked path.';
 if(isVectorClipLinked(graphic,index))return 'Remove the clipping link before outlining the stroke.';
 if(p.stroke==='none'||p.width<=0||(p.strokeStyle?.opacity??1)<=0)return 'Choose a visible stroke.';
 if(p.fill!=='none'||p.gradient||p.paintStack)return 'This tool supports a single stroke without fill or additional paints.';
 if(p.shadow||p.glow||p.innerShadow)return 'Remove lighting before outlining the stroke.';
 if(p.strokeStyle?.dash?.length)return 'Use a solid stroke before outlining.';
 if(p.contours||p.cornerRadius||p.nodes.some(n=>n.in||n.out))return 'This tool currently supports straight paths with no compound contours or live rounding.';
 if((p.closed||p.nodes.length>2)&&!['bevel','miter'].includes(p.strokeStyle?.join??'round'))return 'Set Stroke join to bevel or miter.';
 if(p.closed&&p.strokeStyle?.join==='miter'&&(p.strokeStyle.miterLimit??4)>20)return 'Set the stroke miter limit to 20 or less.';
 if(!p.closed&&!['butt','square'].includes(p.strokeStyle?.cap??'round'))return 'Set Stroke cap to butt or square.';
 return '';
}

const delta=(a:VectorNode,b:VectorNode)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a:VectorNode,b:VectorNode)=>a.x*b.y-a.y*b.x;
const dot=(a:VectorNode,b:VectorNode)=>a.x*b.x+a.y*b.y;

/** Build exact finite offset rails. Fail closed if the output needs a topology operation. */
function outlinePolyline(p:VectorPath):VectorNode[] {
 const radius=p.width/2,last=p.nodes.length-1;
 const dirs=p.nodes.slice(1).map((b,i)=>{
  const d=delta(b,p.nodes[i]),length=Math.hypot(d.x,d.y);
  if(length<=1e-8)throw new Error('The selected line has a collapsed segment.');
  return {x:d.x/length,y:d.y/length};
 });
 const cap=p.strokeStyle?.cap==='square'?radius:0;
 const rail=(side:1|-1)=>{
  const offset=(n:VectorNode,u:VectorNode,extension=0)=>({
   x:n.x-u.y*radius*side+u.x*extension,y:n.y+u.x*radius*side+u.y*extension,
  });
  const joins=p.nodes.map((node,i)=>{
   if(i===0)return [offset(node,dirs[0],-cap)];
   if(i===last)return [offset(node,dirs[last-1],cap)];
   const u=dirs[i-1],v=dirs[i],a=offset(node,u),b=offset(node,v),den=cross(u,v);
   if(Math.abs(den)<1e-10){
    if(dot(u,v)<=0)throw new Error('The stroke doubles back at an anchor.');
    return [a];
   }
   const t=cross(delta(b,a),v)/den,m={x:a.x+u.x*t,y:a.y+u.y*t};
   if(den*side<0&&(p.strokeStyle?.join==='bevel'||Math.hypot(m.x-node.x,m.y-node.y)>radius*(p.strokeStyle?.miterLimit??4)+1e-8))
    return [a,b];
   return [m];
  });
  for(let i=0;i<dirs.length;i++){
   if(dot(delta(joins[i+1][0],joins[i].at(-1)!),dirs[i])<=1e-8)
    throw new Error('The outline collapses at a short or tight bend. Narrow the stroke or edit the bend.');
  }
  return joins.flat();
 };
 const ring=[...rail(1),...rail(-1).reverse()];
 if(ring.length>48)throw new Error('The outline exceeds the editable 48-anchor limit.');
 try{offsetVectorPolygon(ring,0);}catch{
  throw new Error('The outline crosses or touches itself. Narrow the stroke or simplify the line.');
 }
 return ring;
}

/** Convert supported exact stroke boundaries into native filled polygons, without flattening curves. */
export function outlineVectorStroke(graphic:VectorGraphic,index:number):VectorGraphic {
 const reason=vectorOutlineStrokeProblem(graphic,index);
 if(reason)throw new Error(reason);
 const p=graphic.paths[index],r=p.width/2;
 const join=p.strokeStyle?.join==='bevel'?'bevel':'miter';
 const miterLimit=join==='miter'?(p.strokeStyle?.miterLimit??4):20;
 const nodes=p.closed?offsetVectorPolygon(p.nodes,r,{join,miterLimit}):outlinePolyline(p);
 const contours=p.closed?[offsetVectorPolygon(p.nodes,-r,{join,miterLimit})]:undefined;
 if([nodes,...(contours??[])].some(ring=>ring.length>48||ring.some(n=>n.x<0||n.x>1000||n.y<0||n.y>1000))) {
  throw new Error('The outline falls outside the editable artboard or exceeds the anchor limit.');
 }
 const opacity=p.strokeStyle?.opacity??1;
 const replacement:VectorPath={
  ...p,closed:true,nodes,contours,fillRule:contours?'evenodd':undefined,
  fill:opacity===1?p.stroke:'none',stroke:'none',width:0,strokeStyle:undefined,
  ...(opacity===1?{}:{paintStack:[{kind:'fill',color:p.stroke,opacity}]}),
 };
 const next={...graphic,paths:graphic.paths.map((path,i)=>i===index?replacement:path)};
 validateVectorGraphic(next);
 return next;
}
