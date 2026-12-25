import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {prepareGeneratedTimelineCommit} from './pulseUiCommit';
import {assertGeneratedScenes} from './pulseGenerationSafety';
const scene=(id:string,duration:number,caption:string)=>({id,title:id,duration,caption,transition:'cut',backgroundType:'solid',backgroundColor:'#333333',elements:[{id:id+'-layer',type:'shape',label:'test visual',x:10,y:10,width:20,height:20,opacity:1,zIndex:1,animation:'none',delay:0}]} as Scene);
const old=[{...scene('manual-old',73.9,'Old narration'),manualAdded:true}];
const generated=[scene('new-a',12,'New first'),scene('new-b',11.5,'New second')];
const expected=23.5;
test('reproduce main: manual retention extends new 23.5 second audio by 73.9 seconds',()=>{
 const snapshot=structuredClone(old);const result=prepareGeneratedTimelineCommit(old,generated,true);
 assert.equal(result.scenes.reduce((sum,s)=>sum+s.duration,0),97.4);
 assert.throws(()=>assertGeneratedScenes(result.scenes,expected),/does not match/);
 assert.deepEqual(old,snapshot);
});
import {prepareVoiceoverTimelineCommit} from './pulseUiCommit';
import {applyGeneratedProjectCommit} from './manualEdit';
import type {VideoProject,VoiceoverTrackMeta} from '../types/studio';
import {createProjectHistory,projectHistoryReducer} from './projectHistory';
import {claimGenBuild,GenBuildCancelled,raceGenBuild} from './genProgress';
const voice=(durationSec:number,audioUrl='synthetic://voice')=>({durationSec,name:'metadata only',audioUrl,waveform:[],beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'editorial'} as VoiceoverTrackMeta);
const oldVoice=voice(73.9,'synthetic://old');const newVoice=voice(23.5,'synthetic://new');
const project={id:'project',voiceover:oldVoice,scenes:old} as VideoProject;
test('73.9 to 23.5 second explicit voiceover replacement starts fresh and commits exact new timeline',()=>{
 const snapshot=structuredClone(project);const next=prepareVoiceoverTimelineCommit(old,generated,true,23.5,[]);
 const committed=applyGeneratedProjectCommit(project,{scenes:next.scenes,voiceover:newVoice});assert.equal(committed.voiceover?.durationSec,23.5);
 assert.equal(committed.scenes.reduce((n,s)=>n+s.duration,0),23.5);assert.deepEqual(committed.scenes.map(s=>s.id),['new-a','new-b']);assert.deepEqual(project,snapshot);
});
test('73.9 to 30 second replacement creates exactly the new 30 second timeline',()=>{
 const clips=[scene('thirty',30,'New 30 second narration')];assert.deepEqual(prepareVoiceoverTimelineCommit(old,clips,true,30,[]).scenes,clips);
});
test('explicit same-duration same-voice build also replaces, not preserves manual title or old scenes',()=>{
 const clips=[scene('same-length',73.9,'Old narration')];const next=prepareVoiceoverTimelineCommit(old,clips,true,73.9,[]);
 const committed=applyGeneratedProjectCommit(project,{scenes:next.scenes,voiceover:oldVoice});assert.deepEqual(committed.scenes,clips);assert.equal(committed.voiceover,oldVoice);
});
test('script-only regeneration continues to preserve compatible manual edits',()=>{
 const previous=[{...scene('new-a',12,'New first'),backgroundColor:'#99cc33',manualFields:['backgroundColor']},generated[1]];
 const result=prepareGeneratedTimelineCommit(previous,generated,true);assert.equal(result.scenes[0].backgroundColor,'#99cc33');
});
test('non-replace rejects incompatible appended timeline without deleting existing scenes',()=>{
 const snapshot=structuredClone(project);assert.throws(()=>prepareVoiceoverTimelineCommit(old,generated,false,23.5,[]),/does not match/);assert.deepEqual(project,snapshot);
});
test('invalid new candidate rejects before any project mutation',()=>{
 const snapshot=structuredClone(project);assert.throws(()=>prepareVoiceoverTimelineCommit(old,[scene('bad',3,'Wrong')],true,23.5,[]),/does not match/);assert.deepEqual(project,snapshot);
});
test('new subtitle windows validated and no old manual caption overrides',()=>{
 const timed=generated.map((s)=>({...s,captionWindow:{startSec:0,endSec:s.duration}}));const cues=[{startSec:0,endSec:12,text:'New first'},{startSec:12,endSec:23.5,text:'New second'}];
 const next=prepareVoiceoverTimelineCommit(old,timed,true,23.5,cues);assertGeneratedScenes(next.scenes,23.5,cues);
 assert.throws(()=>prepareVoiceoverTimelineCommit(old,timed,true,23.5,[{...cues[0],text:'wrong'},cues[1]]),/sync/);
});
test('undo and redo restore exact old/new voiceover and manual timeline, in one history transaction',()=>{
 const state=createProjectHistory([project]);const next=prepareVoiceoverTimelineCommit(old,generated,true,23.5,[]);
 const changed=projectHistoryReducer(state,{type:'edit',id:project.id,record:true,update:p=>applyGeneratedProjectCommit(p,{scenes:next.scenes,voiceover:newVoice})});
 assert.equal(changed.past.length,1);assert.equal(changed.projects[0].voiceover?.audioUrl,newVoice.audioUrl);
 const undone=projectHistoryReducer(changed,{type:'undo',id:project.id});assert.deepEqual(undone.projects[0],project);
 const redone=projectHistoryReducer(undone,{type:'redo',id:project.id});assert.deepEqual(redone.projects[0],changed.projects[0]);
});
test('cancelled in-flight generation cannot commit fresh replacement after abort',async()=>{
 const state=createProjectHistory([project]);let result=state;const claim=claimGenBuild(null);assert.equal(claim.started,true);if(!claim.started)return;
 let finish!:(scenes:Scene[])=>void;const pending=new Promise<Scene[]>(resolve=>{finish=resolve;});
 const work=raceGenBuild(pending,claim.token).then(scenes=>{const next=prepareVoiceoverTimelineCommit(old,scenes,true,23.5,[]);result=projectHistoryReducer(state,{type:'edit',id:project.id,record:true,update:p=>applyGeneratedProjectCommit(p,{scenes:next.scenes,voiceover:newVoice})});});
 claim.token.cancel();finish(generated);await assert.rejects(work,GenBuildCancelled);assert.equal(result,state);assert.deepEqual(result.projects[0],project);
});
