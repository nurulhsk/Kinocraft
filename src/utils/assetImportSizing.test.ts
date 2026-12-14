import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimizedRasterSize} from './customAssetStore';
test('large landscape and portrait images fit the 1600px edge',()=>{
 assert.deepEqual(optimizedRasterSize(4000,2000),{width:1600,height:800});
 assert.deepEqual(optimizedRasterSize(2000,4000),{width:800,height:1600});
});
test('small and narrow images are never enlarged',()=>{
 assert.deepEqual(optimizedRasterSize(17,3),{width:17,height:3});
 assert.deepEqual(optimizedRasterSize(10000,1),{width:1600,height:1});
});
test('invalid dimensions are rejected',()=>{
 for(const w of [0,-1,NaN,Infinity])assert.throws(()=>optimizedRasterSize(w,100));
 assert.throws(()=>optimizedRasterSize(100,100,0));
});
