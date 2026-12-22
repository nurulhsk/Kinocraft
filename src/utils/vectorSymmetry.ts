import {MAX_VECTOR_PATHS} from './vectorLimits';
import {validateVectorGraphic,vectorContours,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';
import {transformVectorPath,type TransformPoint} from './vectorTransform';

export type VectorSymmetry =
  | {kind:'reflect'; axis:readonly [TransformPoint,TransformPoint]}
  | {kind:'radial'; pivot:TransformPoint; sectors:number};
export type VectorSymmetryResult = {
  graphic:VectorGraphic;
  originalIndex:number;
  cloneIndices:number[];
};

const EPS=1e-8;
const inRange=(n:number,lo:number,hi:number)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const snap=(n:number,lo:number,hi:number)=>Math.abs(n-lo)<EPS?lo:Math.abs(n-hi)<EPS?hi:n;
function guidePoint(p:TransformPoint):boolean{
  return Array.isArray(p)&&p.length===2&&inRange(p[0],-1000,2000)&&inRange(p[1],-1000,2000);
}
function arbitraryReflection(path:VectorPath,[origin,terminal]:readonly [TransformPoint,TransformPoint]):VectorPath{
  const dx=terminal[0]-origin[0],dy=terminal[1]-origin[1],length=Math.hypot(dx,dy);
  if(length<1e-6)throw new Error('Choose two distinct points for the reflection axis.');
  const ux=dx/length,uy=dy/length;
  // Reflect about the infinite line. Avoid composing in-artboard rotate/mirror steps,
  // because such intermediate positions can fail bounds checks even if the result fits.
  function apply(px:number,py:number,lo:number,hi:number,message:string):[number,number]{
    const x=px-origin[0],y=py-origin[1],projection=x*ux+y*uy;
    const nextX=snap(origin[0]+2*projection*ux-x,lo,hi),nextY=snap(origin[1]+2*projection*uy-y,lo,hi);
    if(!inRange(nextX,lo,hi)||!inRange(nextY,lo,hi))throw new Error(message);
    return [nextX,nextY];
  }
  const [nodes,...contours]=vectorContours(path).map(ring=>ring.map((node):VectorNode=>{
    const [x,y]=apply(node.x,node.y,0,1000,'Reflection would move an anchor outside the artboard.');
    const curve=(p:TransformPoint)=>apply(...p,-1000,2000,'Reflection would move a curve handle outside the editable range.');
    return {x,y,...(node.in?{in:curve(node.in)}:{}),...(node.out?{out:curve(node.out)}:{})};
  }));
  return {...path,nodes,...(path.contours?.length?{contours}:{})};
}

/** Add detached copies after the source path. Every copy must fit; failure changes nothing.
 * Guide points and handles use Vector Forge's own coordinate system. Radial sectors include
 * the unchanged original. Paint settings are independently cloned, not geometrically remapped.
 */
export function cloneVectorSymmetry(graphic:VectorGraphic,index:number,symmetry:VectorSymmetry):VectorSymmetryResult {
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length)throw new Error('Select a finished vector path.');
  const validated=validateVectorGraphic(graphic);
  const source=validated.paths[index];
  const clones:VectorPath[]=[];
  let makeClone:(ordinal:number)=>VectorPath;
  let count:number;
  if(symmetry.kind==='reflect'){
    if(!Array.isArray(symmetry.axis)||symmetry.axis.length!==2||!symmetry.axis.every(guidePoint)){
      throw new Error('Choose two valid reflection-axis points.');
    }
    count=1;
    makeClone=()=>{
      const [a,b]=symmetry.axis;
      const mirror=a[0]===b[0]&&a[1]!==b[1]?'horizontal':a[1]===b[1]&&a[0]!==b[0]?'vertical':undefined;
      if(mirror){
        const result=transformVectorPath({title:graphic.title,paths:[source]},0,{kind:'mirror',direction:mirror,pivot:a});
        if(!result.ok)throw new Error(result.message);
        return result.graphic.paths[0];
      }
      return arbitraryReflection(source,symmetry.axis);
    };
  }else if(symmetry.kind==='radial'){
    const {pivot,sectors}=symmetry;
    if(!guidePoint(pivot)||!Number.isInteger(sectors)||sectors<2||sectors>12){
      throw new Error('Choose a valid rotation center and 2–12 sectors.');
    }
    count=sectors-1;
    makeClone=i=>{
      const result=transformVectorPath({title:graphic.title,paths:[source]},0,{kind:'rotate',degrees:360*i/sectors,pivot});
      if(!result.ok)throw new Error(result.message);
      return result.graphic.paths[0];
    };
  }else throw new Error('Unsupported vector symmetry.');
  if(graphic.paths.length+count>MAX_VECTOR_PATHS)throw new Error(`Symmetry would exceed the ${MAX_VECTOR_PATHS}-path drawing limit.`);
  for(let i=1;i<=count;i++){
    const clone=makeClone(i);
    const name=`${source.name.slice(0,80)} · ${symmetry.kind==='reflect'?'Reflection':`Sector ${i+1}`}`;
    // Validate/copy each individually so paint, gradient stops, handles and dash arrays
    // are not shared with the original or sibling clones.
    clones.push(validateVectorGraphic({title:graphic.title,paths:[{...clone,name}]}).paths[0]);
  }
  return {graphic:{...graphic,paths:[...graphic.paths.slice(0,index+1),...clones,...graphic.paths.slice(index+1)]},
    originalIndex:index,cloneIndices:clones.map((_,i)=>index+1+i)};
}
