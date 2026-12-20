import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  DEFAULT_VECTOR_VIEWPORT,constrainVectorViewport,fitVectorViewport,panVectorViewport,vectorViewportViewBox,zoomVectorViewport,
} from './vectorViewport';

test('cursor model coordinate remains invariant for non-central zoom',()=>{
  const view={x:150,y:50,size:500},p={x:.25,y:.75};
  const next=zoomVectorViewport(view,2,p);
  assert.deepEqual(next,{x:212.5,y:237.5,size:250});
  assert.equal(next.x+next.size*p.x,view.x+view.size*p.x);
  assert.equal(next.y+next.size*p.y,view.y+view.size*p.y);
  assert.equal(vectorViewportViewBox(next),'212.5 237.5 250 250');
});
test('panning moves the art opposite view origin and stays bounded',()=>{
  const view={x:250,y:250,size:500};
  assert.deepEqual(panVectorViewport(view,{x:80,y:-60}),{x:170,y:310,size:500});
  assert.deepEqual(panVectorViewport(view,{x:1e5,y:-1e5}),{x:-400,y:900,size:500});
  assert.deepEqual(constrainVectorViewport({x:-9000,y:9000,size:2000}),{x:-1800,y:800,size:2000});
});
test('zoom clamps to 50–800% and cannot drift at either clamp',()=>{
  const view=DEFAULT_VECTOR_VIEWPORT,center={x:.5,y:.5};
  const tiny=zoomVectorViewport(view,99,center),large=zoomVectorViewport(view,.01,center);
  assert.deepEqual(tiny,{x:437.5,y:437.5,size:125});
  assert.deepEqual(large,{x:-500,y:-500,size:2000});
  assert.strictEqual(zoomVectorViewport(tiny,2,center),tiny);
  assert.strictEqual(zoomVectorViewport(large,.5,center),large);
});
test('fit follows the custom artboard geometry without distorting aspect ratio',()=>{
  assert.deepEqual(fitVectorViewport({x:100,y:220,width:800,height:450},20),{x:80,y:25,size:840});
  assert.deepEqual(fitVectorViewport(),DEFAULT_VECTOR_VIEWPORT);
  assert.deepEqual(fitVectorViewport({x:200,y:200,width:0,height:100}),DEFAULT_VECTOR_VIEWPORT);
});
test('invalid deltas and zoom factors are never allowed to corrupt view state',()=>{
  assert.strictEqual(panVectorViewport(DEFAULT_VECTOR_VIEWPORT,{x:NaN,y:20}),DEFAULT_VECTOR_VIEWPORT);
  assert.strictEqual(zoomVectorViewport(DEFAULT_VECTOR_VIEWPORT,0,{x:0,y:0}),DEFAULT_VECTOR_VIEWPORT);
  assert.deepEqual(constrainVectorViewport({x:NaN,y:2,size:100}),DEFAULT_VECTOR_VIEWPORT);
});
