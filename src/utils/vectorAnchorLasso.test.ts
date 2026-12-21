import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  appendVectorLassoSample,selectVectorAnchorsInLasso,vectorAnchorInsideLasso,vectorAnchorLassoPolygon,VECTOR_LASSO_MAX_SAMPLES,
  type VectorLassoSample,
} from './vectorAnchorLasso';
const s=(x:number,y:number,z=1)=>({point:{x,y},screen:{x:x*z,y:y*z}});
const rect=[s(20,20),s(80,20),s(80,80),s(20,80)];
const anchors=[{id:'a',point:{x:40,y:40}},{id:'edge',point:{x:20,y:40}},{id:'outside',point:{x:90,y:60}}];

test('crossed or concave lasso only selects its actual even-odd fill, including boundary',()=>{
  const concave=[{x:10,y:10},{x:90,y:10},{x:90,y:30},{x:30,y:30},{x:30,y:90},{x:10,y:90}];
  assert.equal(vectorAnchorInsideLasso({x:20,y:80},concave),true);
  assert.equal(vectorAnchorInsideLasso({x:70,y:70},concave),false);
  const crossed=[{x:10,y:10},{x:90,y:90},{x:10,y:90},{x:90,y:10}];
  assert.equal(vectorAnchorInsideLasso({x:50,y:20},crossed),true);
  assert.equal(vectorAnchorInsideLasso({x:50,y:80},crossed),true);
  assert.equal(vectorAnchorInsideLasso({x:80,y:50},crossed),false);
  assert.equal(vectorAnchorInsideLasso({x:20,y:40},vectorAnchorLassoPolygon(rect)!),true);
});

test('replace/add/subtract target selected anchor IDs rather than entire paths',()=>{
  const box=vectorAnchorLassoPolygon(rect)!;
  assert.deepEqual(selectVectorAnchorsInLasso(anchors,box,['outside'],'replace'),['a','edge']);
  assert.deepEqual(selectVectorAnchorsInLasso(anchors,box,['outside','a'],'add'),['outside','a','edge']);
  assert.deepEqual(selectVectorAnchorsInLasso(anchors,box,['outside','a','edge'],'subtract'),['outside']);
});

test('degenerate, tiny CSS-pixel or collinear lasso does not change selection under zoom',()=>{
  assert.equal(vectorAnchorLassoPolygon(rect.map(({point:p})=>s(p.x,p.y,.05))),undefined);
  assert.deepEqual(vectorAnchorLassoPolygon(rect.map(({point:p})=>s(p.x,p.y,2))),rect.map(s=>s.point));
  assert.equal(vectorAnchorLassoPolygon([s(0,0),s(20,20),s(40,40)]),undefined);
});
test('captured samples are bounded without losing original start or latest stroke endpoint',()=>{
  let samples:VectorLassoSample[]=[];
  for(let i=0;i<2200;i++)samples=appendVectorLassoSample(samples,s(i*3,i%2?100:0));
  assert.ok(samples.length<=VECTOR_LASSO_MAX_SAMPLES);
  assert.equal(samples[0].point.x,0);
  assert.equal(samples.at(-1)?.point.x,6597);
  assert.equal(appendVectorLassoSample(samples,s(6597.2,100)).length,samples.length);
});
