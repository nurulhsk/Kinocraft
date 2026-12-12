import test from 'node:test';import assert from 'node:assert/strict';import {defaultCamera,cameraAtTime,applyCamera} from './cameraMotion';
const c={...defaultCamera(),enabled:true};
test('legacy and disabled camera are identity',()=>{assert.deepEqual(cameraAtTime(undefined,2,5),{x:50,y:50,zoom:1});assert.deepEqual(cameraAtTime(defaultCamera(),2,5),{x:50,y:50,zoom:1});});
test('smooth interpolation is deterministic and holds endpoints',()=>{assert.equal(cameraAtTime(c,-1,4).zoom,1);assert.equal(cameraAtTime(c,2,4).zoom,1.25);assert.equal(cameraAtTime(c,8,4).zoom,1.5);assert.deepEqual(cameraAtTime(c,1,4),cameraAtTime(c,1,4));});
test('motion window holds before and after interval',()=>{const d={...c,start:25,end:75};assert.equal(cameraAtTime(d,1,4).zoom,1);assert.equal(cameraAtTime(d,3,4).zoom,1.5);});
test('focus clamps at every zoom to avoid exposing edges',()=>{const d={...c,to:{x:100,y:0,zoom:2}};assert.deepEqual(cameraAtTime(d,4,4),{x:75,y:25,zoom:2});});
test('transform centers requested focus',()=>{const calls:unknown[]=[];applyCamera({translate:(...p)=>{calls.push(['translate',...p]);},scale:(...p)=>{calls.push(['scale',...p]);}},{x:75,y:25,zoom:2},1920,1080);assert.deepEqual(calls,[['translate',960,540],['scale',2,2],['translate',-1440,-270]]);});
test('invalid numeric values remain finite',()=>{const d={...c,start:NaN,end:NaN,to:{x:NaN,y:Infinity,zoom:NaN}};assert.ok(Object.values(cameraAtTime(d,1,4)).every(Number.isFinite));});
