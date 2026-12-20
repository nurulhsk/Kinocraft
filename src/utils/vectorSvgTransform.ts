/** Strict, bounded SVG affine transform parser; does not evaluate or load source markup. */
export type VectorSvgMatrix=readonly [a:number,b:number,c:number,d:number,e:number,f:number];
type Point=[number,number];
export const identityVectorSvgMatrix:VectorSvgMatrix=[1,0,0,1,0,0];
const error=(value:string):never=>{throw new Error('SVG import: '+value);};
export function multiplyVectorSvgMatrix(L:VectorSvgMatrix,R:VectorSvgMatrix):VectorSvgMatrix{
 const [a,b,c,d,e,f]=L,[A,B,C,D,E,F]=R;
 const result:VectorSvgMatrix=[a*A+c*B,b*A+d*B,a*C+c*D,b*C+d*D,a*E+c*F+e,b*E+d*F+f];
 if(result.some(n=>!Number.isFinite(n)||Math.abs(n)>1e8))return error('Transform matrix is out of range.');
 return result;
}
export function applyVectorSvgMatrix([a,b,c,d,e,f]:VectorSvgMatrix,x:number,y:number):Point{
 return [a*x+c*y+e,b*x+d*y+f];
}
const num='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
const args=new RegExp('^\\s*('+num+')(?:\\s*(?:,\\s*|\\s+)(?:'+num+'))*\\s*$');
function valid(matrix:VectorSvgMatrix):VectorSvgMatrix {
 const [a,b,c,d]=matrix;
 const norm=Math.hypot(a,b)*Math.hypot(c,d);
 if(norm<1e-12||Math.abs(a*d-b*c)<norm*1e-10)return error('Singular transform matrix is not editable.');
 return matrix;
}
export function parseVectorSvgTransform(input:string|undefined):VectorSvgMatrix{
 if(input===undefined)return identityVectorSvgMatrix;
 let rest=input.trim(),result=identityVectorSvgMatrix,index=0;
 if(!rest||rest.length>2048)return error('Empty or oversized transform list.');
 while(rest){
  const m=/^(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)/.exec(rest);
  if(!m||++index>24||!args.test(m[2]))return error('Invalid or unsupported transform list.');
  const v=(m[2].match(new RegExp(num,'g'))??[]).map(Number);
  if(v.some(n=>!Number.isFinite(n)||Math.abs(n)>1e8))return error('Transform argument is out of range.');
  let transform:VectorSvgMatrix;
  if(m[1]==='matrix'&&v.length===6)transform=[v[0],v[1],v[2],v[3],v[4],v[5]];
  else if(m[1]==='translate'&&(v.length===1||v.length===2))transform=[1,0,0,1,v[0],v[1]??0];
  else if(m[1]==='scale'&&(v.length===1||v.length===2))transform=[v[0],0,0,v[1]??v[0],0,0];
  else if(m[1]==='rotate'&&(v.length===1||v.length===3)){
   const radians=(v[0]%360)*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians),x=v[1]??0,y=v[2]??0;
   transform=[cos,sin,-sin,cos,x-x*cos+y*sin,y-x*sin-y*cos];
  }else if((m[1]==='skewX'||m[1]==='skewY')&&v.length===1){
   const slope=Math.tan((v[0]%180)*Math.PI/180);
   transform=m[1]==='skewX'?[1,0,slope,1,0,0]:[1,slope,0,1,0,0];
  }else return error('Wrong number of arguments for '+m[1]+'.');
  result=valid(multiplyVectorSvgMatrix(result,valid(transform)));
  const suffix=rest.slice(m[0].length);
  if(!suffix.trim())break;
  const separator=/^(?:\s*,\s*|\s+)/.exec(suffix);
  if(!separator||separator[0].length===suffix.length)return error('Missing transform or separator.');
  rest=suffix.slice(separator[0].length);
 }
 return result;
}
export function vectorSvgStrokeScale([a,b,c,d]:VectorSvgMatrix):number{
 const x=Math.hypot(a,b),y=Math.hypot(c,d);
 if(Math.abs(x-y)>Math.max(x,y)*1e-8||Math.abs(a*c+b*d)>x*y*1e-8){
  return error('A skewed or non-uniform stroke cannot be represented by one editable width.');
 }
 return x;
}
export const preservesVectorSvgGradient=([a,b,c,d]:VectorSvgMatrix)=>a>0&&d>0&&Math.abs(b)<=1e-12&&Math.abs(c)<=1e-12;
