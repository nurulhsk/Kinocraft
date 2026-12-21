type Pair=[number,number];
type Node={x:number;y:number;in?:Pair;out?:Pair};
type EditablePath={name:string;nodes:Node[];closed:boolean;contours?:Node[][]};
type XY={x:number;y:number};
type Cubic=[XY,XY,XY,XY];
const EPS=1e-8;
const FLATNESS=.02; // Vector Forge uses 1000x1000 coordinate units.
const MAX_DEPTH=16;
const MAX_POINTS=2048;
const MAX_WORK=12_000;
const sub=(a:XY,b:XY)=>({x:a.x-b.x,y:a.y-b.y});
const dot=(a:XY,b:XY)=>a.x*b.x+a.y*b.y;
const cross=(a:XY,b:XY)=>a.x*b.y-a.y*b.x;
const len=(a:XY)=>Math.hypot(a.x,a.y);
const mid=(a:XY,b:XY)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const point=(p:Pair|undefined,fallback:XY)=>p?{x:p[0],y:p[1]}:{x:fallback.x,y:fallback.y};
const side=(v:number)=>v>EPS?1:v< -EPS?-1:0;
function halves([a,b,c,d]:Cubic):[Cubic,Cubic]{
  const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),p=mid(ab,bc),q=mid(bc,cd),m=mid(p,q);
  return [[a,ab,p,m],[m,q,cd,d]];
}
function pointDistance(p:XY,a:XY,b:XY) {
  const v=sub(b,a),delta=sub(p,a),ll=dot(v,v);
  if(ll<EPS*EPS)return len(delta);
  const t=Math.max(0,Math.min(1,dot(delta,v)/ll));
  return Math.hypot(delta.x-t*v.x,delta.y-t*v.y);
}
function intersects(a:XY,b:XY,c:XY,d:XY) {
  if(Math.max(a.x,b.x)+EPS<Math.min(c.x,d.x)||Math.max(c.x,d.x)+EPS<Math.min(a.x,b.x)||
    Math.max(a.y,b.y)+EPS<Math.min(c.y,d.y)||Math.max(c.y,d.y)+EPS<Math.min(a.y,b.y)) return false;
  const u=sub(b,a),v=sub(d,c);
  return side(cross(u,sub(c,a))/len(u))*side(cross(u,sub(d,a))/len(u))<=0 &&
    side(cross(v,sub(a,c))/len(v))*side(cross(v,sub(b,c))/len(v))<=0;
}
function flatRing(cubics:Cubic[]):XY[]{
  const result:XY[]=[cubics[0][0]];
  let work=0;
  function recurse(c:Cubic,depth:number){
    if(++work>MAX_WORK||result.length>MAX_POINTS)throw new Error('The outline is too complex for a safe split.');
    const [a,b,d,e]=c;
    if(Math.max(pointDistance(b,a,e),pointDistance(d,a,e))<=FLATNESS){
      if(len(sub(a,e))<=EPS)throw new Error('The outline contains a collapsed segment.');
      result.push(e);return;
    }
    if(depth>=MAX_DEPTH)throw new Error('The outline is too tight for a safe split.');
    for(const piece of halves(c)) recurse(piece,depth+1);
  }
  for(const cubic of cubics)recurse(cubic,0);
  result.pop(); // close implicitly
  return result;
}
function validateSimpleFlat(points:XY[]){
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],c=points[(i+2)%points.length];
    if(side(cross(sub(b,a),sub(c,b))/len(sub(b,a)))===0&&dot(sub(b,a),sub(c,b))<=0){
      throw new Error('The closed outline doubles back.');
    }
    for(let j=i+2;j<points.length;j++){
      if(i===0&&j===points.length-1)continue;
      if(intersects(a,b,points[j],points[(j+1)%points.length]))throw new Error('The closed outline crosses or touches itself.');
    }
  }
}
function strictlyInside(p:XY,ring:XY[]){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if(pointDistance(p,a,b)<=FLATNESS*2)throw new Error('The seam is too close to the boundary.');
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
/** Verify different original Bézier spans do not cross, including between flat samples. */
function validateCurvePairs(cubics:Cubic[]){
  let work=0;
  function box(c:Cubic){
    return {lx:Math.min(...c.map(p=>p.x)),hx:Math.max(...c.map(p=>p.x)),
      ly:Math.min(...c.map(p=>p.y)),hy:Math.max(...c.map(p=>p.y))};
  }
  function separatedAtAnchor(a:Cubic,b:Cubic,anchor:XY):boolean{
    const ports=(c:Cubic)=>c.map(p=>sub(p,anchor)).filter(p=>len(p)>EPS).map(p=>({x:p.x/len(p),y:p.y/len(p)}));
    const u=ports(a),v=ports(b);
    if(!u.length||!v.length)return false;
    const axes=[...u,...v,...u.flatMap(x=>v.flatMap(y=>[sub(x,y),{x:x.y+y.y,y:-x.x-y.x}]))];
    return axes.some(axis=>{
      const span=len(axis);
      if(span<=EPS)return false;
      const projection=(p:XY)=>side(dot(axis,sub(p,anchor))/span);
      const p=a.map(projection),q=b.map(projection);
      // A cubic with a strict control is strictly on that side away from endpoints.
      const outsideA=[0,3].filter(i=>len(sub(a[i],anchor))>EPS);
      const outsideB=[0,3].filter(i=>len(sub(b[i],anchor))>EPS);
      return outsideA.length===1&&outsideB.length===1&&(
        p[outsideA[0]]>0&&q[outsideB[0]]<0&&p.every(x=>x>=0)&&q.every(x=>x<=0)||
        p[outsideA[0]]<0&&q[outsideB[0]]>0&&p.every(x=>x<=0)&&q.every(x=>x>=0)
      );
    })&&a.filter((p,i)=>(i===0||i===3)&&len(sub(p,anchor))<=EPS).length===1&&
      b.filter((p,i)=>(i===0||i===3)&&len(sub(p,anchor))<=EPS).length===1;
  }
  function recurse(a:Cubic,b:Cubic,depth:number,anchor?:XY):void{
    const p=box(a),q=box(b);
    if(p.hx+EPS<q.lx||q.hx+EPS<p.lx||p.hy+EPS<q.ly||q.hy+EPS<p.ly)return;
    if(++work>MAX_WORK||depth>=MAX_DEPTH)throw new Error('The closed outline crosses, touches, or is too close for a safe split.');
    if(anchor&&separatedAtAnchor(a,b,anchor))return;
    const hasAnchor=(c:Cubic)=>anchor&&(c[0]===anchor||c[3]===anchor)?anchor:undefined;
    if(Math.max(p.hx-p.lx,p.hy-p.ly)>=Math.max(q.hx-q.lx,q.hy-q.ly)){
      for(const half of halves(a))recurse(half,b,depth+1,hasAnchor(half));
    }else{
      for(const half of halves(b))recurse(a,half,depth+1,hasAnchor(half));
    }
  }
  for(let i=0;i<cubics.length;i++)for(let j=i+1;j<cubics.length;j++){
    const anchor=j===i+1?cubics[i][3]:i===0&&j===cubics.length-1?cubics[0][0]:undefined;
    recurse(cubics[i],cubics[j],0,anchor);
  }
}
/** Conservative test against original Bézier hulls, not only the display samples. */
function validateSeam(cubics:Cubic[],a:XY,b:XY){
  const direction=sub(b,a);
  const span=len(direction);
  const axis={x:direction.x/span,y:direction.y/span};
  const onEnd=(p:XY)=>len(sub(p,a))<=EPS||len(sub(p,b))<=EPS;
  let work=0;
  function recurse(c:Cubic,depth:number,allowFirst:boolean,allowLast:boolean) {
    if(++work>MAX_WORK)throw new Error('The seam is too close to a complex boundary.');
    const values=c.map(p=>sub(p,a));
    const xs=values.map(p=>dot(axis,p));
    if(Math.max(...xs)< -EPS||Math.min(...xs)>span+EPS)return;
    const ys=values.map(p=>side(cross(axis,p)));
    const endAllowed=(i:number)=>ys[i]!==0||xs[i]< -EPS||xs[i]>span+EPS||
      (i===0&&allowFirst&&onEnd(c[0]))||(i===3&&allowLast&&onEnd(c[3]));
    if((ys.every(y=>y>=0)&&ys.some(y=>y>0)||ys.every(y=>y<=0)&&ys.some(y=>y<0))&&endAllowed(0)&&endAllowed(3))return;
    if(depth>=MAX_DEPTH||ys.every(y=>y===0))throw new Error('The seam touches or crosses the original outline. Choose two different anchors.');
    const [left,right]=halves(c);
    recurse(left,depth+1,allowFirst,false);
    recurse(right,depth+1,false,allowLast);
  }
  for(const cubic of cubics)recurse(cubic,0,onEnd(cubic[0]),onEnd(cubic[3]));
}
function goodCoordinate(n:number,min:number,max:number){return Number.isFinite(n)&&n>=min&&n<=max;}
function cloneNode(n:Node):Node{
  const {in:entry,out:exit,...rest}=n;
  return {...rest,...(entry?{in:[...entry] as Pair}:{}),...(exit?{out:[...exit] as Pair}:{})};
}

/**
 * Split a simple closed path at two nonadjacent anchors, with a straight closure on each piece.
 * Preserves all original cubic controls and paint settings; only the seam-facing handles are
 * cleared on each duplicated endpoint. Stroke follows the new boundary, and object-bounds
 * gradients are naturally recomputed on each piece by Vector Forge's existing renderer.
 */
export function splitClosedVectorPath<T extends EditablePath>(path:T,first:number,second:number):[T,T]{
  if(path.contours?.length)throw new Error('Select a single closed contour to split; compound paths are unchanged.');
  const n=path.nodes.length;
  if(!path.closed||n<4||n>48||![first,second].every(i=>Number.isInteger(i)&&i>=0&&i<n)||
     first===second||(first+1)%n===second||(second+1)%n===first){
    throw new Error('Select two nonadjacent anchors on a closed path with at least four nodes.');
  }
  const nodes=path.nodes;
  for(const node of nodes){
    if(!node||!goodCoordinate(node.x,0,1000)||!goodCoordinate(node.y,0,1000)||
       [node.in,node.out].some(handle=>handle!==undefined&&(!Array.isArray(handle)||handle.length!==2||handle.some(v=>!goodCoordinate(v,-1000,2000))))){
      throw new Error('The closed path has an invalid anchor or handle.');
    }
  }
  const cubics=nodes.map((a,i):Cubic=>{
    const b=nodes[(i+1)%n],chord=sub(b,a),span=len(chord);
    if(span<=EPS)throw new Error('The outline contains overlapping adjacent anchors.');
    const c1=point(a.out,a),c2=point(b.in,b);
    const axes=[{x:1,y:0},{x:0,y:1},{x:chord.x/span,y:chord.y/span}];
    // Each accepted cubic must be monotone along some tested axis, excluding within-segment loops.
    if(!axes.some(axis=>{
      const jumps=[sub(c1,a),sub(c2,c1),sub(b,c2)].map(v=>side(dot(axis,v)));
      return jumps.some(j=>j!==0)&&(jumps.every(j=>j>=0)||jumps.every(j=>j<=0));
    }))throw new Error('A looping or reversing cubic is too complex for a safe split.');
    return [a,c1,c2,b];
  });
  const ring=flatRing(cubics);
  validateSimpleFlat(ring);
  validateCurvePairs(cubics);
  const a=nodes[first],b=nodes[second];
  if(len(sub(a,b))<=EPS)throw new Error('Seam anchors must be distinct.');
  validateSeam(cubics,a,b);
  if(!strictlyInside(mid(a,b),ring))throw new Error('The seam must lie inside the closed path.');

  function piece(from:number,to:number,index:number):T{
    const slice:Node[]=[cloneNode(nodes[from])];
    for(let i=(from+1)%n;;i=(i+1)%n){
      slice.push(cloneNode(nodes[i]));
      if(i===to)break;
    }
    delete slice[0].in;
    delete slice[slice.length-1].out;
    return {...path,name:`${path.name.slice(0,88)} · ${index}`,nodes:slice,closed:true};
  }
  return [piece(first,second,1),piece(second,first,2)];
}
