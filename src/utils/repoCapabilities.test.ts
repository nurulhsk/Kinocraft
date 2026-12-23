import assert from 'node:assert/strict'; import test from 'node:test';
import { consistencyBible, wordAnchor, templateForTopic, motionSpecMarkdown, OPTIONAL_GPU_ADAPTER, PRODUCTION_PIPELINE } from './repoCapabilities';
import type { Scene } from '../types/studio';
const s=(caption:string,i:number):Scene=>({id:`s${i}`,title:caption,duration:8,backgroundType:'solid',backgroundColor:'#0b3d5c',transition:'dissolve',transitionDuration:.55,caption,elements:[{id:`e${i}`,type:'heading',label:'Type Motion / headline',x:5,y:10,width:50,height:12,color:'#fff',fontSize:60,opacity:1,animation:'fade',delay:.3,zIndex:1,text:caption}]});
test('repo capabilities: bible, word anchor, template, motion spec, adapter off',()=>{
 const scenes=[s('At 30 meters ocean light',0),s('At 1000 meters ocean dark',1)];
 assert.ok(consistencyBible(scenes).recurringSubjects.includes('ocean'));
 assert.equal(wordAnchor(scenes[0].caption,8).word,'30');
 assert.equal(templateForTopic(scenes.map(x=>x.caption)).kind,'journey-explainer');
 assert.match(motionSpecMarkdown(scenes),/Scene 2/);
 assert.equal(OPTIONAL_GPU_ADAPTER.enabled,false);
 assert.equal(PRODUCTION_PIPELINE.at(-1)?.id,'publish');
});
