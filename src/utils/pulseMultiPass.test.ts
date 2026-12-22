import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimizePulseComposition,scorePulseLayout,spacePulseComposition} from './pulseMultiPass';
import {planPulseComposition} from './pulseComposition';
import type {LibraryAsset} from '../types/studio';
const assets=Array.from({length:5},(_,i)=>({id:String(i),elementTemplate:{type:'vector-icon',width:20,height:20}} as LibraryAsset));
test('candidate scoring rejects unsafe or overlapping layouts',()=>{assert.equal(scorePulseLayout([[0,10,20,20]],false),-Infinity);assert.equal(scorePulseLayout([[8,10,20,20],[10,12,20,20]],false),-Infinity);});
test('optimizer never scores below baseline and improves at least one layout',()=>{let improved=false;for(const ratio of ['16:9','9:16','4:5','1:1'] as const)for(const stat of [true,false])for(let n=3;n<=5;n++){const a=assets.slice(0,n),base=scorePulseLayout(planPulseComposition(a,ratio,'independent',stat),stat),out=optimizePulseComposition(a,ratio,'independent',stat),score=scorePulseLayout(out,stat);assert.ok(score>=base-1e-6);assert.ok(Number.isFinite(score));if(score>base+1e-6)improved=true;assert.deepEqual(out,optimizePulseComposition(a,ratio,'independent',stat));}assert.ok(improved);});
test('protected narrative layouts retain baseline',()=>{for(const relation of ['cause','contrast','continuation'])assert.deepEqual(optimizePulseComposition(assets,'16:9',relation,false),planPulseComposition(assets,'16:9',relation,false));});
test('dense layouts gain breathing room while preserving proportions and alignment',()=>{
 const base:import('./pulseComposition').VisualRect[]=[[8,10,40,72],[52,10,40,72]];
 const out=spacePulseComposition(base,false,false);
 assert.notDeepEqual(out,base);assert.ok(out[0][2]<40);assert.equal(out[0][1],out[1][1]);assert.ok(Math.abs(out[0][2]/out[0][3]-40/72)<1e-9);assert.ok(Number.isFinite(scorePulseLayout(out,false)));assert.equal(base[0][0],8);
});
test('protected, sparse, and invalid layouts remain untouched',()=>{
 const dense:import('./pulseComposition').VisualRect[]=[[8,10,40,72],[52,10,40,72]];
 assert.equal(spacePulseComposition(dense,false,true),dense);
 const sparse:import('./pulseComposition').VisualRect[]=[[10,20,20,20],[60,20,20,20]];
 assert.equal(spacePulseComposition(sparse,false,false),sparse);
 assert.equal(spacePulseComposition(dense,true,false),dense);
});
