import {test} from 'node:test';
import assert from 'node:assert/strict';
import {vectorComparisonFrame,vectorComparisonBox,focusVectorComparison,panVectorComparison,VECTOR_COMPARISON_OVERVIEW} from './vectorComparisonViewport';

test('shared viewport derives exact artboard crops and recenters clicks from either preview',()=>{
 const centered=vectorComparisonFrame(4,500,500);
 assert.deepEqual(vectorComparisonBox(centered),{x:375,y:375,span:250});
 assert.deepEqual(vectorComparisonBox(panVectorComparison(centered,1,-1)),{x:437.5,y:312.5,span:250});
 assert.deepEqual(vectorComparisonBox(focusVectorComparison(centered,.75,.25)),{x:437.5,y:312.5,span:250});
});
test('view remains inside the 1000-wide artboard and reset gives full view',()=>{
 assert.deepEqual(vectorComparisonBox(panVectorComparison(vectorComparisonFrame(8,0,1000),-1,1)),{x:0,y:875,span:125});
 assert.deepEqual(vectorComparisonBox(VECTOR_COMPARISON_OVERVIEW),{x:0,y:0,span:1000});
 assert.throws(()=>vectorComparisonFrame(8,NaN,0));
});
