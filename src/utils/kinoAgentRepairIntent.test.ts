import test from 'node:test';
import assert from 'node:assert/strict';
import {applyActions,runAgentLoop,validateActions, type AgentElement, type AgentScene} from './kinoAgent';
const background:AgentElement={id:'bg',type:'image',label:'Director backdrop: poster',x:0,y:0,width:100,height:100,color:'#FFFFFF',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:-12,fullBleed:true};
const scene=():AgentScene=>({id:'s1',title:'Boat',duration:5,backgroundType:'gradient',backgroundColor:'#16283F',transition:'dissolve',caption:'The boat crossed the river past the lighthouse',elements:[structuredClone(background)]});
test('real visual repair retains initial explicit mute and volume metadata',async()=>{
 const original=[scene()];const snapshot=structuredClone(original);
 let calls=0;
 const model=async (prompt:string)=>{
  calls++;
  if(prompt.includes('Fix ONLY'))return {actions:[{kind:'set-transition',scene:0,transition:'cut'},{kind:'add-layer',scene:0,label:'Director subject visual: boat',delay:.4}]};
  return {actions:[{kind:'set-bgm',enabled:false,volume:.15}]};
 };
 const r=await runAgentLoop(original,{model,maxRounds:2});
 assert.ok(calls>=2&&r.rounds>=1);assert.equal(r.issues.length,0);
 assert.equal(r.scenes[0].transition,'cut');
 assert.deepEqual(r.bgm,{enabled:false,volume:.15});
 assert.deepEqual(original,snapshot);
});
test('repair cannot unmute or invent new project audio preferences while fixing a scene',async()=>{
 const original=[scene()];
 const model=async(prompt:string)=>prompt.includes('Fix ONLY')
  ? {actions:[{kind:'set-bgm',enabled:true,volume:1,mood:'other'},{kind:'set-transition',scene:0,transition:'cut'},{kind:'add-layer',scene:0,label:'Director subject visual: boat',delay:.4}]}
  : {actions:[{kind:'set-bgm',enabled:false,volume:0}]};
 const r=await runAgentLoop(original,{model,maxRounds:2});
 assert.equal(r.issues.length,0);
 assert.deepEqual(r.bgm,{enabled:false,volume:0});
 assert.ok(r.rejected.some(a=>a.reason.includes('visual repair cannot change project audio settings')));
 assert.equal(r.actions.filter(a=>a.kind==='set-bgm').length,1);
});
test('partial validated project setting commands retain prior explicit fields',()=>{
 const original=[scene()];
 const v=validateActions(original,[{kind:'set-bgm',enabled:false},{kind:'set-bgm',volume:0},{kind:'set-bgm',mood:'calm'}]);
 assert.equal(v.actions.length,3);
 const r=applyActions(original,v.actions);
 assert.deepEqual(r.bgm,{enabled:false,volume:0,mood:'calm'});
 assert.strictEqual(r.scenes,original);
});
test('repair-only attempted settings do not add project preferences',async()=>{
 const model=async(prompt:string)=>prompt.includes('Fix ONLY')
  ? {actions:[{kind:'set-bgm',enabled:true,volume:1},{kind:'set-transition',scene:0,transition:'cut'},{kind:'add-layer',scene:0,label:'Director subject visual: boat',delay:.4}]}
  : {actions:[]};
 const r=await runAgentLoop([scene()],{model,maxRounds:2});
 assert.equal(r.issues.length,0);
 assert.equal(r.bgm,undefined);
 assert.equal(r.actions.filter(a=>a.kind==='set-bgm').length,0);
});
