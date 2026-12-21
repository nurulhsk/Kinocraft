import assert from 'node:assert/strict';
import test from 'node:test';
import {splitClosedVectorPath as split} from './vectorClosedPathSplit';
type Node={x:number;y:number;in?:[number,number];out?:[number,number]};
const pt=(x:number,y:number):Node=>({x,y});
const circle={name:'Original rounded shape',closed:true,fill:'#214477',stroke:'#abcdef',width:2,strokeStyle:{opacity:.6},gradient:{kind:'linear'},nodes:[
  {x:500,y:200,in:[335,200],out:[665,200]}, {x:800,y:500,in:[800,335],out:[800,665]},
  {x:500,y:800,in:[665,800],out:[335,800]}, {x:200,y:500,in:[200,665],out:[200,335]},
] satisfies Node[]};
const segment=(a:Node,b:Node)=>[a.x,a.y,a.out??[a.x,a.y],b.in??[b.x,b.y],b.x,b.y];
test('duplicates slit endpoints, preserves all original cubic controls and paint, and clears only seam handles',()=>{
  const frozen=JSON.stringify(circle);
  const [right,left]=split(circle,0,2);
  assert.equal(JSON.stringify(circle),frozen);
  assert.ok(right.closed&&left.closed);
  assert.notEqual(right.name,left.name);
  assert.deepEqual([right.fill,left.stroke,right.width,left.strokeStyle,right.gradient],[circle.fill,circle.stroke,circle.width,circle.strokeStyle,circle.gradient]);
  for(const [part,from] of [[right,0],[left,2]] as const){
    assert.equal(part.nodes.length,3);
    assert.equal(part.nodes[0].in,undefined);
    assert.equal(part.nodes[2].out,undefined);
    for(let i=0;i<2;i++)assert.deepEqual(segment(part.nodes[i],part.nodes[i+1]),segment(circle.nodes[(from+i)%4],circle.nodes[(from+i+1)%4]));
    assert.notStrictEqual(part.nodes[0].out,circle.nodes[from].out);
  }
});
function cubicArea(nodes:Node[]){
  const points:Node[]=[];
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i],b=nodes[(i+1)%nodes.length],p=a.out??[a.x,a.y],q=b.in??[b.x,b.y];
    for(let j=0;j<256;j++){
      const t=j/256,u=1-t;
      points.push(pt(u**3*a.x+3*u*u*t*p[0]+3*u*t*t*q[0]+t**3*b.x,u**3*a.y+3*u*u*t*p[1]+3*u*t*t*q[1]+t**3*b.y));
    }
  }
  return points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+a.x*b.y-a.y*b.x;},0)/2;
}
test('piece areas add to the original curve, and reversed traversal preserves winding',()=>{
  const rotated={...circle,nodes:[...circle.nodes].reverse().map(n=>({...n,in:n.out,out:n.in}))};
  for(const path of [circle,rotated]){
    const areas=split(path,3,1).map(p=>cubicArea(p.nodes));
    assert.ok(areas.every(a=>Math.sign(a)===Math.sign(cubicArea(path.nodes))));
    assert.ok(Math.abs(areas[0]+areas[1]-cubicArea(path.nodes))<1e-7);
  }
});
test('accepts simple concave cuts that stay inside, rejects cuts through notch/exterior',()=>{
  const concave={...circle,nodes:[pt(0,0),pt(100,0),pt(100,10),pt(10,10),pt(10,100),pt(0,100)]};
  assert.equal(split(concave,0,3).length,2);
  assert.throws(()=>split(concave,2,4),/inside|cross|touch/i);
});
test('rejects adjacent or duplicate anchors and invalid topology without altering the path',()=>{
  for(const pair of [[0,1],[0,3],[0,0],[-1,1],[3,4]] as const)assert.throws(()=>split(circle,pair[0],pair[1]),/nonadjacent/);
  assert.throws(()=>split({...circle,closed:false},0,2),/closed/);
  assert.throws(()=>split({...circle,nodes:[pt(0,0),pt(100,100),pt(0,100),pt(100,0)]},0,2),/cross|touch/);
});
test('checks the Bézier boundary, not just its anchors',()=>{
  const bowed={...circle,nodes:[pt(0,0),{...pt(100,0),out:[72,25] as [number,number]}, {...pt(100,100),in:[0,70] as [number,number]},pt(0,100)]};
  assert.throws(()=>split(bowed,0,2),/seam.*cross|seam.*touch/i);
  assert.equal(split({...bowed,nodes:[pt(0,0),pt(100,0),pt(100,100),pt(0,100)]},0,2).length,2);
});
test('rejects actual compound-contour data without dropping secondary rings',()=>{
  const compound={...circle,contours:[[pt(475,475),pt(525,475),pt(500,520)]]};
  const saved=JSON.stringify(compound);
  assert.throws(()=>split(compound,0,2),/compound paths are unchanged/);
  assert.equal(JSON.stringify(compound),saved);
});
