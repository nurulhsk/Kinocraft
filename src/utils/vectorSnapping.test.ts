import assert from 'node:assert/strict';
import {test} from 'node:test';
import {snapVectorAnchor} from './vectorSnapping';

const identity={a:1,b:0,c:0,d:1};
test('snap tolerance is CSS pixels under zoom in, out and rotated anisotropic scaling',()=>{
  assert.equal(snapVectorAnchor({x:504,y:160},{matrix:{a:2,b:0,c:0,d:2}}).point.x,500);
  assert.equal(snapVectorAnchor({x:504.01,y:160},{matrix:{a:2,b:0,c:0,d:2}}).point.x,504.01);
  assert.equal(snapVectorAnchor({x:515.99,y:160},{matrix:{a:.5,b:0,c:0,d:.5}}).point.x,500);
  assert.deepEqual(snapVectorAnchor({x:505,y:505},{matrix:{a:0,b:3,c:-1,d:0}}).point,{x:505,y:500});
});
test('combines independent grid and existing anchor alignment with meaningful guides',()=>{
  const anchor={x:122,y:213,pathIndex:0,nodeIndex:2};
  const result=snapVectorAnchor({x:120,y:251},{matrix:identity,grid:50,anchors:[anchor]});
  assert.deepEqual(result,{point:{x:122,y:250},guides:[
    {axis:'x',value:122,source:'anchor',target:anchor},{axis:'y',value:250,source:'grid'},
  ]});
});
test('at equal distance select anchor over artboard/grid and lowest value within a source',()=>{
  const a={x:496,y:300,pathIndex:1,nodeIndex:0};
  const b={x:504,y:250,pathIndex:1,nodeIndex:1};
  const r=snapVectorAnchor({x:500,y:270},{matrix:identity,anchors:[b,a],grid:496,artboard:false});
  assert.deepEqual(r.guides,[{axis:'x',value:496,source:'anchor',target:a}]);
  assert.equal(snapVectorAnchor({x:500,y:270},{matrix:identity,anchors:[a]}).guides[0].source,'artboard');
});
test('exclude moving anchor, enable modifier bypass, and never snap to out-of-bounds grid',()=>{
  const anchor={x:200,y:200,pathIndex:0,nodeIndex:0};
  assert.deepEqual(snapVectorAnchor({x:202,y:201},{matrix:identity,anchors:[anchor],exclude:anchor}).guides,[]);
  assert.deepEqual(snapVectorAnchor({x:503,y:502},{matrix:identity,bypass:true}),{point:{x:503,y:502},guides:[]});
  assert.deepEqual(snapVectorAnchor({x:997,y:999},{matrix:identity,grid:1001,artboard:false}).guides,[]);
});
test('ignore degenerate matrix, allow snap sources to be disabled, handle half-grid ties stably',()=>{
  assert.deepEqual(snapVectorAnchor({x:503,y:509},{matrix:{a:1,b:1,c:1,d:1}}).guides,[]);
  assert.deepEqual(snapVectorAnchor({x:503,y:509},{matrix:identity,artboard:false,existingAnchors:false,grid:false}).guides,[]);
  assert.equal(snapVectorAnchor({x:15,y:34},{matrix:identity,grid:10}).point.x,10);
});
test('artboard can follow visible non-square frame rather than hidden canvas edges',()=>{
  const frame={x:100,y:220,width:800,height:450};
  assert.deepEqual(snapVectorAnchor({x:104,y:674},{matrix:identity,artboard:frame}).point,{x:100,y:670});
  assert.deepEqual(snapVectorAnchor({x:3,y:3},{matrix:identity,artboard:frame}).guides,[]);
});

test('snaps to inner safe edges rather than an unrelated grid across artboard zoom',()=>{
  const frame={x:100,y:220,width:800,height:450};
  const safeArea={x:204,y:278.5,width:592,height:333};
  const at=(x:number,y:number,scale:number)=>snapVectorAnchor({x,y},{matrix:{a:scale,b:0,c:0,d:scale},artboard:frame,safeArea,grid:50});
  assert.deepEqual(at(205,610,2),{point:{x:204,y:611.5},guides:[
    {axis:'x',value:204,source:'safeArea'},{axis:'y',value:611.5,source:'safeArea'},
  ]});
  assert.equal(at(208.01,570,2).point.x,208.01);
  assert.equal(at(215,570,.5).point.x,204);
});
test('safe guide edges never duplicate frame or steal exact anchor ties, and bypass disables all',()=>{
 const frame={x:100,y:220,width:800,height:450};
 const same=snapVectorAnchor({x:100,y:220},{matrix:identity,artboard:frame,safeArea:frame});
 assert.deepEqual(same.guides.map(g=>g.source),['artboard','artboard']);
 const anchor={x:204,y:317,pathIndex:0,nodeIndex:0};
 const opts={matrix:identity,artboard:frame,safeArea:{x:204,y:278.5,width:592,height:333},anchors:[anchor]};
 assert.equal(snapVectorAnchor({x:204,y:290},opts).guides[0].source,'anchor');
 assert.deepEqual(snapVectorAnchor({x:204,y:290},{...opts,bypass:true}).guides,[]);
});
