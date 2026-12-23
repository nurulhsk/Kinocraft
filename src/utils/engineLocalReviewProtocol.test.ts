import test from 'node:test';import assert from 'node:assert/strict';
import {coordinateEngineReviews,engineReviewPrompt,parseEngineReviewReplies} from './engineLocalReviewProtocol';
import {prepareFinishingEngineReviews} from './finishingEngineLocalReview';
import type {Scene} from '../types/studio';
import {gradeFilter} from './chromaCraft';
import {revealFraction} from './documentaryStudio';
const base={id:'s',caption:'A chapter of history',title:'A',duration:4,backgroundType:'solid',backgroundColor:'#111',transition:'cut',elements:[]} as Scene;
const generated={...base,colorGrade:{enabled:true,mode:'autonomous',exposure:0,contrast:100,saturation:85,warmth:0,hue:0,fade:0},elements:[{id:'doc',documentary:{duration:2,title:'Chapter',body:'A literal quote'},type:'animated-graphic'},{id:'type',text:'A chapter',typeMotion:{duration:1,effect:'scale'}}]} as Scene;
test('actual finishing intermediate parameters are altered by bounded model corrections, no facts or source words change',async()=>{
 const req=prepareFinishingEngineReviews(generated,base,new Set(['chroma-craft','documentary-studio','type-motion']),0);
 assert.equal(req.length,3);const result=await coordinateEngineReviews([generated],req,async rows=>rows.map(r=>({...r,context:undefined,allowedActions:undefined,correction:r.engine==='chroma-craft'?{saturation:90}:r.engine==='documentary-studio'?{duration:2.2}:{duration:1.1}})).map(({context,allowedActions,...r})=>r));
 assert.equal(result.reports.filter(r=>r.status==='applied').length,3);
 const s=result.value[0];assert.notEqual(gradeFilter(s.colorGrade),gradeFilter(generated.colorGrade));assert.notEqual(revealFraction(1,s.elements[0].documentary!.duration),revealFraction(1,2));assert.equal(s.elements[1].typeMotion!.duration,1.1);assert.equal(s.elements[1].text,'A chapter');assert.equal(s.caption,base.caption);
});
test('manual/locked ownership, invalid and mismatched proposals preserve output',async()=>{
 const selected=new Set(['chroma-craft','documentary-studio','type-motion']);assert.equal(prepareFinishingEngineReviews(generated,generated,selected,0).length,0);
 const requests=prepareFinishingEngineReviews(generated,base,selected,0);const result=await coordinateEngineReviews([generated],requests,async rows=>rows.map(r=>({engine:r.engine,requestId:r.requestId,sceneId:r.sceneId,correction:{duration:99,caption:'invented'}})));
 assert.deepEqual(result.value,[generated]);assert.equal(result.reports.every(r=>r.status==='rejected'),true);
 const r=requests[0].request;assert.equal(parseEngineReviewReplies([{engine:r.engine,requestId:'unknown',sceneId:r.sceneId,correction:null}],[r]).length,0);
 assert.match(engineReviewPrompt([r]).system,/text-only/);
});
test('aborted model review cannot commit a late reply',async()=>{
 const controller=new AbortController();const requests=prepareFinishingEngineReviews(generated,base,new Set(['chroma-craft']),0);
 await assert.rejects(coordinateEngineReviews([generated],requests,async rows=>{controller.abort();return rows.map(r=>({engine:r.engine,requestId:r.requestId,sceneId:r.sceneId,correction:{saturation:90}}));},controller.signal),{name:'AbortError'});
});
test('think-wrapped review reply parses and one bad row salvages the rest',()=>{
 const req=prepareFinishingEngineReviews(generated,base,new Set(['chroma-craft','type-motion']),0).map(a=>a.request);
 const raw='<think>reasoning</think>[{"requestId":"'+req[0].requestId+'","correction":{"saturation":90}},{"requestId":"bogus","correction":null}]';
 const out=parseEngineReviewReplies(raw,req);assert.equal(out.length,1);assert.equal(out[0].engine,'chroma-craft');
 assert.match(engineReviewPrompt([req[0]]).user,/^\/no_think/);
});
