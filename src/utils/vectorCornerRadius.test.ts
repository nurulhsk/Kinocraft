import test from 'node:test';
import assert from 'node:assert/strict';
import {supportsVectorCornerRadius,validateVectorCornerRadius,vectorRoundedPathData,type CornerPath} from './vectorCornerRadius';

const square:CornerPath={closed:true,nodes:[{x:10,y:10},{x:110,y:10},{x:110,y:110},{x:10,y:110}]};
test('square rounds with correct native tangent and cubic points; source anchors are unchanged',()=>{
  const data=vectorRoundedPathData({...square,cornerRadius:20});
  assert.equal(data,'M 30 10 L 90 10 C 101.0457 10 110 18.9543 110 30 L 110 90 C 110 101.0457 101.0457 110 90 110 L 30 110 C 18.9543 110 10 101.0457 10 90 L 10 30 C 10 18.9543 18.9543 10 30 10 Z');
  assert.equal(JSON.stringify(square.nodes),'[{"x":10,"y":10},{"x":110,"y":10},{"x":110,"y":110},{"x":10,"y":110}]');
});
test('very large radius cannot consume another corner or reverse a short segment',()=>{
  const thin:CornerPath={closed:true,cornerRadius:500,nodes:[{x:0,y:0},{x:200,y:0},{x:200,y:20},{x:0,y:20}]};
  const d=vectorRoundedPathData(thin);
  assert.ok(d?.startsWith('M 10 0 L 190 0'));assert.ok(d?.includes('200 10 L 200 10'));
  assert.doesNotMatch(d! ,/NaN|Infinity/);
});
test('concave and reversed outlines round predictably; degenerate anchors do not corrupt geometry',()=>{
  const points=[{x:0,y:0},{x:120,y:0},{x:65,y:55},{x:120,y:120},{x:0,y:120}];
  for(const nodes of [points,points.slice().reverse(),[points[0],...points]]){
    const d=vectorRoundedPathData({nodes,closed:true,cornerRadius:20});
    assert.ok(d?.endsWith(' Z'));assert.match(d!,/ C /);assert.doesNotMatch(d!,/NaN|Infinity/);
  }
  assert.equal(vectorRoundedPathData({closed:true,cornerRadius:20,nodes:[{x:1,y:0},{x:2,y:0},{x:3,y:0}]}),undefined);
});
test('legacy, open or already curved paths keep existing native geometry; invalid radius rejected',()=>{
  assert.equal(vectorRoundedPathData(square),undefined);
  assert.equal(vectorRoundedPathData({...square,closed:false,cornerRadius:9}),undefined);
  const curved:CornerPath={...square,nodes:[{...square.nodes[0],out:[20,30]},...square.nodes.slice(1)],cornerRadius:20};
  assert.equal(supportsVectorCornerRadius(curved),false);
  assert.equal(vectorRoundedPathData(curved),undefined);
  for(const invalid of [-1,501,null,Infinity,'10'])assert.throws(()=>validateVectorCornerRadius(invalid),/radius/);
});
