import test from 'node:test';import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';import {reviewExecutedPulseScenes} from './reviewExecutedPulseScenes';import type {Scene,VoiceoverTrackMeta} from '../types/studio';import type {EngineReviewRequest} from './engineLocalReviewProtocol';import type {LocalDirectorSession} from './localDirectorClient';
const original:Scene[]=[{id:'one',title:'one',caption:'Why does 40 percent change the result?',duration:4,backgroundType:'solid',backgroundColor:'#282829',transition:'cut',elements:[]}];
test('central execution review uses actual selected intermediate state; injected model replies correct real scene before commit',async()=>{
 const r=executePulsePlan([original,[],[],[],'16:9'],false);
 const requests:EngineReviewRequest[]=[];
 const session={direction:Promise.resolve({direction:null,status:'fixture'}),close(){},async review(rows:readonly EngineReviewRequest[]){requests.push(...rows);return rows.map(x=>({engine:x.engine,requestId:x.requestId,sceneId:x.sceneId,correction:x.engine==='caption-studio'?{wordIndexes:[0,1]}:null}));}} satisfies LocalDirectorSession;
 const voice={audioUrl:'v',durationSec:4,waveform:[0,.5,0]} as VoiceoverTrackMeta;
 const result=await reviewExecutedPulseScenes({scenes:r.scenes,original,execution:r,assets:[],aspectRatio:'16:9',voice,manualAudioMaster:false,enableAutoFoley:false,session,signal:new AbortController().signal,progress(){}});
 assert.ok(requests.some(x=>x.engine==='caption-studio'));assert.equal(requests.every(x=>r.engineSelection[0].selected.some(y=>y.engine===x.engine)),true);assert.ok(result.reports.some(x=>x.status==='applied'&&x.engine==='caption-studio'));assert.deepEqual(result.scenes[0].captionHighlightedWords,[0,1]);assert.equal(result.scenes[0].caption,original[0].caption);assert.equal(result.scenes[0].duration,4);assert.ok(result.reports.some(x=>x.status==='not-needed'));assert.equal(original[0].captionHighlightedWords,undefined);
});
