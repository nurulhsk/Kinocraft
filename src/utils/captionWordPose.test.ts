import {test} from 'node:test';
import assert from 'node:assert/strict';
import {captionWordPose as pose} from './captionWordPose';
test('emphasis reserves constant space as the spoken word changes',()=>{
 for(const animation of ['pop-scale','bounce-lift','glow-pulse'] as const){
  assert.equal(pose(animation,2,1).reserveScale,true);
  assert.equal(pose(animation,2,2).reserveScale,true);
  assert.equal(pose(animation,2,3).reserveScale,true);
  assert.ok(pose(animation,2,2).scale>1);
 }
});
test('progressive reveal hides future words but retains pose slots',()=>{
 assert.equal(pose('type-reveal',3,2).visible,false);
 assert.equal(pose('type-reveal',2,2).visible,true);
 assert.equal(pose('type-reveal',1,2).visible,true);
});
test('active emphasis and opacity stay consistent across supported styles',()=>{
 for(const animation of ['pop-scale','karaoke-pill','bounce-lift','glow-pulse','type-reveal','fade-smooth'] as const){
  const active=pose(animation,2,2);assert.equal(active.active,true);assert.equal(active.opacity,1);assert.equal(active.visible,true);
  assert.ok(pose(animation,3,2).opacity<1);
 }
 assert.equal(pose('bounce-lift',2,2).lift,-4);
 assert.equal(pose('bounce-lift',2,3).lift,0);
});
