import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareVectorFeedback,applyVectorFeedback} from './vectorLocalFeedback';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {vectorDataUrl,type VectorGraphic} from './vectorForge';
import {parseLocalDirection} from './localDirector';
import type {CanvasElement,Scene} from '../types/studio';

const graphic:VectorGraphic={title:'Editable fish',paths:[{name:'fish body',closed:true,fill:'#1267a8',stroke:'none',width:0,nodes:[{x:330,y:300,out:[400,260]},{x:550,y:350},{x:330,y:420}]},{name:'fish eye',closed:true,fill:'#222222',stroke:'none',width:0,nodes:[{x:500,y:330},{x:510,y:340},{x:500,y:350}]}]};
const layer=(id:string,over:Partial<CanvasElement>={}):CanvasElement=>({id,label:'Vector Forge / fish',type:'image',x:0,y:0,width:100,height:100,color:'#123456',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1,vectorGraphic:structuredClone(graphic),imageUrl:vectorDataUrl(graphic),diagram:true,...over});
const scene=(caption:string,elements:CanvasElement[]):Scene=>({id:'water-1',title:'Water',caption,duration:5,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',captionWindow:{startSec:0,endSec:5},elements});
const direction=parseLocalDirection([{scene:1,meaning:'Fish is below the waterline',subject:'fish',action:'swims',relation:'below',secondary:'waterline',setting:'ocean',style:'flat vector',camera:'locked'}],1)!;
test('genuine generated object geometry refinement changes pixels source, not merely label; preserves manual content and timing',()=>{
 const original=[scene('মাছটি জলের নিচে সাঁতার কাটছে।',[layer('manual'),layer('drawn')])],snapshot=structuredClone(original);
 const plan=prepareVectorFeedback(original,[{sceneIndex:0,layerId:'drawn'}],direction);
 assert.equal(plan.engineRequests.length,1);
 const request=plan.engineRequests[0];
 assert.equal(request.context.caption,original[0].caption);
 assert.equal(request.context.claim,'fish swims below waterline');
 assert.deepEqual(request.allowedActions.layer,['L1']);
 const reply={engine:request.engine,requestId:request.requestId,sceneId:request.sceneId,correction:{layer:'L1',dx:0,dy:40}};
 const result=applyVectorFeedback(original,plan,[reply]);
 assert.equal(result.applied,1);
 const actual=result.scenes[0].elements[1];
 assert.equal(actual.vectorGraphic?.paths[0].nodes[0].y,340);
 assert.deepEqual(actual.vectorGraphic?.paths[0].nodes[0].out,[400,300]);
 assert.equal(actual.vectorGraphic?.paths[1].nodes[0].y,370);
 assert.equal(actual.imageUrl,vectorDataUrl(actual.vectorGraphic!));
 assert.notEqual(actual.imageUrl,original[0].elements[1].imageUrl);
 assert.deepEqual(result.scenes[0].elements[0],original[0].elements[0]);
 assert.equal(result.scenes[0].caption,original[0].caption);
 assert.deepEqual(result.scenes[0].captionWindow,original[0].captionWindow);
 assert.deepEqual(original,snapshot);
});
test('unauthorized, locked, malformed, stale, out-of-bounds and cancelled corrections retain original',()=>{
 const input=[scene('मछली पानी के नीचे तैरती है।',[layer('manual'),layer('drawn'),layer('locked',{locked:true})])];
 const plan=prepareVectorFeedback(input,[{sceneIndex:0,layerId:'drawn'},{sceneIndex:0,layerId:'locked'}],direction);
 const req=plan.engineRequests[0],base={engine:req.engine,requestId:req.requestId,sceneId:req.sceneId};
 const good={...base,correction:{layer:'L1',dx:0,dy:30}};
 for(const replies of [
  [{...good,sceneId:'other'}],[{...good,requestId:'other'}],[{...good,engine:'motion-forge'}],
  [{...base,correction:{layer:'L2',dx:0,dy:30}}],[{...base,correction:{layer:'L1',dx:0,dy:900}}],
  [{...base,correction:{layer:'L1',dx:0,dy:20,fill:'#000000'}}],[good,good],
  [{...base,correction:null}],
 ]){
  const result=applyVectorFeedback(input,plan,replies);
  assert.equal(result.applied,0);assert.deepEqual(result.scenes,input);
 }
 const stale=structuredClone(input);stale[0].elements[1].locked=true;
 assert.deepEqual(applyVectorFeedback(stale,plan,[good]).scenes,stale);
 const cancel=new AbortController();cancel.abort();
 assert.deepEqual(applyVectorFeedback(input,plan,[good],cancel.signal).scenes,input);
 const near=structuredClone(graphic);near.paths[0].nodes[0].x=10;
 const edge=[scene('Fish near left boundary',[layer('edge',{vectorGraphic:near,imageUrl:vectorDataUrl(near)})])];
 const edgePlan=prepareVectorFeedback(edge,[{sceneIndex:0,layerId:'edge'}],direction),r=edgePlan.engineRequests[0];
 assert.equal(applyVectorFeedback(edge,edgePlan,[{engine:r.engine,requestId:r.requestId,sceneId:r.sceneId,correction:{layer:'L1',dx:-60,dy:0}}]).applied,0);
});
test('actual procedural draw registers only its new generated vector layers for local review',()=>{
 const input=[scene('The fish swims below the waterline.',[])];
 const result=applyPulseEngineDecisions(input,undefined,'16:9',direction,{generatedInput:true});
 assert.ok(result.vectorReviewOwners.length>0);
 assert.ok(result.vectorReviewOwners.every(o=>result.scenes[o.sceneIndex].elements.some(e=>e.id===o.layerId&&e.vectorGraphic)));
 const plan=prepareVectorFeedback(result.scenes,result.vectorReviewOwners,result.vectorReviewDirections);

 assert.ok(plan.engineRequests.length>0,'actual newly generated drawing must be eligible');
 const req=plan.engineRequests[0],hero=req.context.layers.find(l=>l.movable&&l.name.endsWith('Hero fish'));
 assert.ok(hero,'generated fish body and independent fins must be eligible as one object');
 const reply={engine:req.engine,sceneId:req.sceneId,requestId:req.requestId,correction:{layer:hero.key,dx:0,dy:10}};
 const refined=applyVectorFeedback(result.scenes,plan,[reply]);
 assert.equal(refined.applied,1);
 const fish=result.scenes[0].elements.filter(e=>e.label.includes('Hero fish')&&e.vectorGraphic);
 assert.ok(fish.length>=3);
 for(const e of fish){
  const updated=refined.scenes[0].elements.find(other=>other.id===e.id)!;
  assert.equal(updated.vectorGraphic!.paths[0].nodes[0].y,e.vectorGraphic!.paths[0].nodes[0].y+10);
  assert.notEqual(updated.imageUrl,e.imageUrl);
 }

 const none=applyPulseEngineDecisions(input,undefined,'16:9',direction);
 assert.equal(none.vectorReviewOwners.length,0,'manual callers cannot grant generated ownership');
});
