import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentDecisionCache, AgentHistory, runAgentLoop, type AgentElement, type AgentScene } from './kinoAgent';
const layer = (id:string, more:Partial<AgentElement>={}):AgentElement => ({
 id, type:'image',label:'Director subject visual: '+id,x:id==='first'?10:55,y:20,width:25,height:25,
 color:'#fff',fontSize:16,opacity:1,animation:'fade',delay:0,zIndex:10,diagram:true,...more,
});
const scene = (elements:AgentElement[],id='scene'):AgentScene => ({
 id,title:id,duration:5,caption:'A boat and tree',backgroundType:'gradient',backgroundColor:'#222',transition:'cut',elements,
});
test('exact selected ID receives resize in English and Bengali; all other layers/scenes remain unchanged',async()=>{
 for(const command of ['make selected layer smaller','ছোট করো','নির্বাচিত লেয়ারটি ছোট করো']){
  const original=[scene([layer('first'),layer('chosen')]),scene([layer('chosen')],'other')];
  const result=await runAgentLoop(original,{command,currentScene:0,selectedLayerId:'chosen'});
  assert.equal(result.actions.length,1,command);
  assert.equal(result.scenes[0].elements[1].width,20,command);
  assert.equal(result.scenes[0].elements[1].x,57.5,command);
  assert.strictEqual(result.scenes[0].elements[0],original[0].elements[0]);
  assert.strictEqual(result.scenes[1],original[1]);
  assert.equal(original[0].elements[1].width,25);
  assert.equal(result.scenes[0].elements[1].manualEdit,true);
 }
});
test('locked, missing, duplicate or protected selections reject without model/cache retry',async()=>{
 const cases=[
  {elements:[layer('first'),layer('chosen',{locked:true})],selected:'chosen'},
  {elements:[layer('first'),layer('chosen',{manualEdit:true})],selected:'chosen'},
  {elements:[layer('first'),layer('chosen',{hidden:true})],selected:'chosen'},
  {elements:[layer('first'),layer('chosen')],selected:'missing'},
  {elements:[layer('first'),layer('chosen'),layer('chosen')],selected:'chosen'},
  {elements:[layer('first'),layer('chosen')],selected:null},
 ];
 for(const c of cases){
  const original=[scene(c.elements)];
  let calls=0;
  const model=async()=>{calls++;return {actions:[{kind:'resize-layer',scene:0,layer:'first',scale:.5}]}};
  const result=await runAgentLoop(original,{command:'make selected layer smaller',currentScene:0,selectedLayerId:c.selected,cache:new AgentDecisionCache(),model});
  assert.equal(result.actions.length,0);
  assert.ok(result.rejected.length);
  assert.strictEqual(result.scenes,original);
  assert.equal(calls,0);
 }
});
test('ambiguous scopes reject even if local model is explicitly available', async()=>{
 const original=[scene([layer('first'),layer('chosen')])];
 for(const command of ['make selected layer smaller and all objects bigger','make selected layer smaller in scene 2','make selected layer and first smaller']){
 const result=await runAgentLoop(original,{command,currentScene:0,selectedLayerId:'chosen',model:async()=>{throw Error('must not run')}});
 assert.equal(result.actions.length,0,command);assert.strictEqual(result.scenes,original,command);
 }
});
test('selected typography scales glyphs and keeps the other typography layer untouched', async()=>{
 const original=[scene([layer('first',{type:'heading',text:'First',fontSize:40}),layer('chosen',{type:'heading',text:'Tree',fontSize:40})])];
 const r=await runAgentLoop(original,{command:'make selected layer smaller',currentScene:0,selectedLayerId:'chosen'});
 assert.equal(r.actions.length,1);
 assert.equal(r.scenes[0].elements[1].fontSize,32);assert.strictEqual(r.scenes[0].elements[0],original[0].elements[0]);
});
test('selected resize remains one undoable immutable edit',async()=>{
 const original=[scene([layer('first'),layer('chosen')])];
 const history=new AgentHistory();
 history.push(original);
 const r=await runAgentLoop(original,{command:'ছোট করো',currentScene:0,selectedLayerId:'chosen'});
 assert.equal(r.actions.length,1);
 assert.equal(history.depth,1);
 assert.strictEqual(history.undo(r.scenes),original);
 assert.strictEqual(history.redo(original),r.scenes);
});
