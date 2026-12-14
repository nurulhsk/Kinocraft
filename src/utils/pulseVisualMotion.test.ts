import {test} from 'node:test';
import assert from 'node:assert/strict';
import {staggeredTranslation as motion} from './pulseVisualMotion';
import {validateMotionTracks} from './motionValidation';
test('signal cohorts have staggered starts and common travel duration',()=>{
 const first=motion(10,20,30,-5,0,5),last=motion(10,20,30,-5,4,5);
 assert.equal(first.x![1].at,.65);assert.equal(last.x![1].at,.3);assert.ok(Math.abs(last.x![2].at-last.x![1].at-.65)<1e-9);
 assert.equal(last.x![0].easing,'hold');assert.equal(last.x!.at(-1)!.value,40);assert.equal(last.y!.at(-1)!.value,15);
});
test('all cohort tracks satisfy renderer motion limits and retain endpoints',()=>{
 for(let count=1;count<=32;count++)for(let index=0;index<count;index++){
  const t=motion(10,20,15,-10,index,count);assert.deepEqual(validateMotionTracks(t),[]);
  assert.equal(t.x![0].value,10);assert.equal(t.y![0].value,20);assert.equal(t.x!.at(-1)!.value,25);assert.equal(t.y!.at(-1)!.value,10);
 }
});
test('invalid cohort metadata fails explicitly',()=>{
 for(const [i,n] of [[-1,4],[4,4],[0,0],[.5,4],[0,NaN]])assert.throws(()=>motion(0,0,1,1,i,n));
});
