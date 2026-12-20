import {test} from 'node:test';
import assert from 'node:assert/strict';
import {vectorCanvasSoloIndex,vectorCanvasVisibleRows} from './vectorCanvasSolo';

test('temporary isolation follows the visible selected path and never reveals hidden geometry',()=>{
 const paths=[{}, {hidden:true}, {}];
 assert.equal(vectorCanvasSoloIndex(paths,0,true,true),0);
 assert.equal(vectorCanvasSoloIndex(paths,2,true,true),2);
 for(const selected of [1,4,-1,1.5])assert.equal(vectorCanvasSoloIndex(paths,selected,true,true),undefined);
 assert.equal(vectorCanvasSoloIndex(paths,0,true,false),undefined);
 assert.equal(vectorCanvasSoloIndex(paths,0,false,true),undefined);
 assert.deepEqual(paths,[{}, {hidden:true}, {}]);
});
test('only canvas rows are filtered, preserving original source, IDs and render order',()=>{
 const rows=[{index:0},{index:2},{index:4}];
 assert.equal(vectorCanvasVisibleRows(rows,undefined),rows);
 assert.deepEqual(vectorCanvasVisibleRows(rows,2),[rows[1]]);
 assert.deepEqual(rows,[{index:0},{index:2},{index:4}]);
});
