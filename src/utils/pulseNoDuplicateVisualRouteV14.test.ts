import test from 'node:test';import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
const scene=(id:string,caption:string):Scene=>({id,title:id,caption,duration:5,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
test('one authoritative contextual scene route does not render and hide a duplicate vector illustration first',()=>{
 for(const caption of ['A train approaches the railway station on the tracks.','A boat floats on the river near a forest.','A bicycle travels along the road.']){
  const r=applyPulseEngineDecisions([scene('x',caption)],undefined,'16:9',undefined,{enableAutoFoley:false});
  assert.ok(r.scenes[0].elements.some(e=>!e.hidden&&e.label.startsWith('PulseCut context · ')),caption);
  assert.ok(!r.scenes[0].elements.some(e=>e.id.startsWith('x-pulse-vf-')),caption);
  assert.equal(r.applied.filter(x=>x.includes('source-bound contextual composition')).length,1,caption);
  const reviews=r.offlineReviews?.filter(x=>x .operation==='vector-illustration')??[];
  assert.equal(reviews.length,1,caption);
 }
});
