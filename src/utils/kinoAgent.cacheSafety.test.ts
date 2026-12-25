import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentDecisionCache, runAgentLoop, type AgentScene } from './kinoAgent';

const scene=(id='scene-a', layerId='hero', values: Record<string, unknown>={}): AgentScene => ({
  id,title:'Shot',duration:4,backgroundType:'solid',backgroundColor:'#202020',
  transition:'cut',transitionDuration:0,caption:'A red boat is floating',
  elements:[{id:layerId,type:'image',label:'boat',x:11,y:20,width:25,height:25,
  color:'#ff0000',fontSize:16,opacity:1,animation:'fade',delay:0,zIndex:10,...values}],
});
const command='arbitrary editorial improve request';
const decision=(id='hero')=>({actions:[{kind:'move-layer',scene:0,layer:id,x:65,y:25}]});

test('identical original editable state and command can reuse a validated model decision',async()=>{
  const cache=new AgentDecisionCache();let calls=0;
  const model=async()=>{calls++; return decision()};
  const source=[scene()];
  const first=await runAgentLoop(source,{command,cache,model,maxRounds:0});
  const second=await runAgentLoop(source,{command,cache,model,maxRounds:0});
  assert.equal(first.scenes[0].elements[0].x,65);
  assert.equal(second.scenes[0].elements[0].x,65);
  assert.equal(second.fromCache,true);assert.equal(calls,1);
  assert.equal(source[0].elements[0].x,11);
});
test('changed locked and manual layer state invalidates cache and rejects attempted move',async()=>{
  const cache=new AgentDecisionCache();let calls=0;
  const model=async()=>{calls++;return decision()};
  await runAgentLoop([scene()],{command,cache,model,maxRounds:0});
  for (const values of [{locked:true},{manualEdit:true},{manualAdded:true}]) {
    const s=[scene('scene-a','hero',values)];
    const result=await runAgentLoop(s,{command,cache,model,maxRounds:0});
    assert.equal(result.fromCache,false);
    assert.equal(result.scenes[0].elements[0].x,11);
    assert.equal(result.actions.length,0);
    assert.ok(result.rejected.some(r=>/manual edit|locked/.test(r.reason)));
  }
  assert.equal(calls,4);
});
test('cached actions are revalidated even when a stale entry has been seeded for exact context',async()=>{
  const cache=new AgentDecisionCache();
  const s=[scene('scene-a','hero',{locked:true})];
  const key=cache.contextKey(s,command,{});
  assert.ok(key);cache.set(key!,decision().actions as any);
  const result=await runAgentLoop(s,{command,cache,model:async()=>{throw new Error('cache must be used')},maxRounds:0});
  assert.equal(result.fromCache,true);
  assert.equal(result.scenes[0].elements[0].x,11);
  assert.equal(result.actions.length,0);
  assert.ok(result.rejected.some(r=>/locked/.test(r.reason)));
});
test('same caption on another scene/layer and changed geometry or mode are separate decisions',async()=>{
  const cache=new AgentDecisionCache();
  const a=[scene()], b=[scene('other','other-hero')];
  const base=cache.contextKey(a,command,{currentScene:0,aspect:16/9,showCaptions:true});
  assert.notEqual(base,cache.contextKey(b,command,{currentScene:0,aspect:16/9,showCaptions:true}));
  assert.notEqual(base,cache.contextKey([scene('scene-a','hero',{x:40})],command,{currentScene:0,aspect:16/9,showCaptions:true}));
  assert.notEqual(base,cache.contextKey(a,command,{currentScene:1,aspect:16/9,showCaptions:true}));
  assert.notEqual(base,cache.contextKey(a,command,{currentScene:0,aspect:9/16,showCaptions:true}));
  assert.notEqual(base,cache.contextKey(a,command,{currentScene:0,aspect:16/9,showCaptions:false}));
  let calls=0;
  await runAgentLoop(a,{command,cache,model:async()=>{calls++;return decision()},maxRounds:0});
  const r=await runAgentLoop(b,{command,cache,model:async()=>{calls++;return decision('other-hero')},maxRounds:0});
  assert.equal(r.scenes[0].elements[0].x,65);assert.equal(calls,2);assert.equal(r.fromCache,false);
});
