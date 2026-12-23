import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {StageCanvas} from '../components/StageCanvas';
import {AppRecoveryNotice} from '../components/AppRecoveryBoundary';
import {createDefaultCaptionStyle} from './captionEngine';
import {extractAcousticFeatures,analyzeVoiceoverToBlueprints} from './voiceoverEngine';
import {parseSrt,cueSceneSpans} from './subtitles';
import {compileOfflineScenes,buildOfflinePlans} from './offlineDirector';
import {executePulsePlan} from './pulseExecution';import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {assertGeneratedScenes} from './pulseGenerationSafety';import {assertPulseVisualIntent,hasMeaningfulPulseVisual} from './pulseVisualIntent';
import {prepareGeneratedTimelineCommit,retainValidatedGeneration,buildScriptPulseInput} from './pulseUiCommit';
import {createProjectHistory,projectHistoryReducer,undoTarget} from './projectHistory';
import {splitScript} from './scriptToScene';
import {reviewExecutedPulseScenes} from './reviewExecutedPulseScenes';
import type {LocalDirectorSession} from './localDirectorClient';
import type {Scene,VideoProject,VoiceoverTrackMeta} from '../types/studio';
const captionLines=['A farmer carries a basket beside the river.','Solar: 40% versus Wind: 60%.','Map of India and Japan.','How blood circulates through the heart.'];
const srt='1\n00:00:00,000 --> 00:00:03,010\n'+captionLines[0]+'\n\n2\n00:00:03,260 --> 00:00:07,110\n'+captionLines[1]+'\n\n3\n00:00:07,360 --> 00:00:09,195\n'+captionLines[2]+'\n\n4\n00:00:09,445 --> 00:00:11,815\n'+captionLines[3];
function profile(){
 const dir=process.env.KINOCRAFT_UI_FIXTURE_DIR;
 if(dir){const wav=readFileSync(dir+'/Fixture-narration.wav');assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.toString('ascii',36,40),'data');const pcm=new Float32Array(wav.readUInt32LE(40)/2);for(let i=0;i<pcm.length;i++)pcm[i]=wav.readInt16LE(44+i*2)/32768;return extractAcousticFeatures(pcm,16000);}
 return extractAcousticFeatures(Float32Array.from({length:193040},(_,i)=>Math.sin(i*.16)*.25),16000);
}
const originalProject:VideoProject={id:'disposable',name:'Old project',category:'Education',aspectRatio:'9:16',updatedAt:'2026-01-01',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:true,scenes:[{id:'old-scene',title:'Old scene',caption:'Old caption',duration:2,backgroundType:'solid',backgroundColor:'#111',transition:'cut',elements:[]}]};
const noop=()=>{};
function markup(project:VideoProject,scene:Scene,time:number){return renderToStaticMarkup(createElement(StageCanvas,{project,projectTime:time,projectName:project.name,previewAtTime:false,previewResetEpoch:1,strictTimingPreview:0,aspectRatio:project.aspectRatio,scene,previousScene:null,sceneLocalTime:0,isPlaying:false,showCaptions:true,captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:true,canRedo:false,onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop}));}
for(const ratio of ['16:9','9:16'] as const)test('actual voiceover SRT compiler, engine runtime, project reducer and editable stage semantic visuals '+ratio,async()=>{
 const p=profile(),cues=parseSrt(srt),catalog=getBuiltInAssetCatalog();
 const analysis=analyzeVoiceoverToBlueprints(p,{cutMode:'hybrid',minPauseMs:240,beatSensitivity:.65,visualStyle:'documentary',transcript:captionLines.join(' '),audioName:'Fixture-narration.wav',variationSeed:0,subtitleCues:cues});
 const shell=compileOfflineScenes(analysis.segments,buildOfflinePlans(analysis.segments,'documentary'),'documentary',false,{aspectRatio:ratio,deferIllustration:true});
 const spans=cueSceneSpans(cues,p.durationSec);assert.equal(shell.length,spans.length);
 const original=shell.map((s,i)=>({...s,duration:spans[i].durationSec,caption:spans[i].caption,captionWindow:spans[i].captionWindow}));
 const execution=executePulsePlan([original,catalog,analysis.beats,analysis.pauses,ratio,cues,{enabled:false,counts:{}}],true);
 const validate=(scenes:Scene[])=>{assertGeneratedScenes(scenes,p.durationSec,cues);assertPulseVisualIntent(scenes,execution.visualRequirements);};
 validate(execution.scenes);assert.ok(execution.scenes.every(s=>hasMeaningfulPulseVisual(s,ratio)));
 const visible=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.opacity>0);
 const farmer=visible(execution.scenes[0]);assert.ok(farmer.some(e=>e.vectorGraphic?.paths.some(p=>/basket rim/i.test(p.name))),'literal carried basket must be actual editable geometry');assert.ok(farmer.some(e=>e.vectorGraphic?.paths.some(p=>p.name==='Place river beside bank')),'literal river beside grounded farmer must be actual geometry');
 assert.ok(visible(execution.scenes[1]).some(e=>e.graphicKind==='dm-compare'&&e.dataMotion?.csv==='label,value\nSolar,40\nWind,60'));
 assert.ok(visible(execution.scenes[2]).some(e=>e.graphicKind==='gm-highlight'&&e.geoMotion?.csv==='country\nIndia\nJapan'));
 assert.ok(visible(execution.scenes[3]).some(e=>e.graphicKind==='vm-blood-circulation'),'literal mechanism must use blood circulation, not generic heart icon');
 const signal=new AbortController().signal;
 // Actual model-response routing exercised with injectable worker fixture;
 // rejected model proposals preserve actual generated visual.
 const session={direction:Promise.resolve({direction:null,status:'fixture'}),close:noop,review:async()=>{throw Error('fixture worker failed');}} satisfies LocalDirectorSession;
 const voice:VoiceoverTrackMeta={name:'Fixture',audioUrl:'fixture.wav',durationSec:p.durationSec,waveform:p.waveform,beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'documentary'};
 const final=await retainValidatedGeneration(execution.scenes,validate,async candidate=>(await reviewExecutedPulseScenes({scenes:candidate,original,execution,assets:catalog,aspectRatio:ratio,voice,manualAudioMaster:false,enableAutoFoley:true,session,signal,progress:noop})).scenes,signal,noop);
 assert.ok(final.every(s=>hasMeaningfulPulseVisual(s,ratio)));
 const focus=prepareGeneratedTimelineCommit(originalProject.scenes,final,true);
 const priorProject={...originalProject,aspectRatio:ratio};
 const state=projectHistoryReducer(createProjectHistory([priorProject]),{type:'edit',id:originalProject.id,record:true,update:proj=>({...proj,scenes:focus.scenes})});
 assert.equal(focus.sceneIndex,0);assert.equal(focus.time,0);assert.equal(state.projects[0].scenes.length,4);assert.deepEqual(undoTarget(state,originalProject.id),priorProject);
 for(const scene of state.projects[0].scenes){const html=markup(state.projects[0],scene,0);assert.ok(scene.id!=='old-scene');assert.match(html,/data-testid="video-stage"/);const visual=scene.elements.filter(e=>!e.hidden&&hasMeaningfulPulseVisual({...scene,backgroundType:'solid',backgroundImage:undefined,elements:[e]}));assert.ok(visual.length>0);assert.ok(visual.some(e=>html.includes('stage-element-'+e.id+'" role="button"')));assert.ok(!html.includes('Old caption'));}
});
test('text storyboard uses same actual runtime, append selects new scene, prior preserved',()=>{
 const beats=splitScript(captionLines.join('\n'),145,'en');const original=buildScriptPulseInput(beats,'documentary','9:16',true);assert.ok(original.every(s=>s.elements.length===0));
 const execution=executePulsePlan([original,getBuiltInAssetCatalog(),[],[],'9:16'],false);
 assertPulseVisualIntent(execution.scenes,execution.visualRequirements);assert.ok(execution.scenes.every(s=>hasMeaningfulPulseVisual(s,'9:16')));
 const focus=prepareGeneratedTimelineCommit(originalProject.scenes,execution.scenes,false);assert.equal(focus.sceneIndex,1);assert.equal(focus.time,2);assert.equal(focus.scenes[0].id,'old-scene');assert.notEqual(focus.scenes[1].id,'old-scene');
});
test('invalid review cannot replace validated output, cancellation rejects and no project edit occurs',async()=>{
 const scene:Scene={...originalProject.scenes[0],id:'new',caption:'Example',elements:[{id:'layer',type:'shape',label:'Fixture',x:1,y:1,width:30,height:30,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1}]};
 const validate=(scenes:Scene[])=>assertGeneratedScenes(scenes,2);
 const warnings:string[]=[];const baseline=[scene];const kept=await retainValidatedGeneration(baseline,validate,async candidate=>{candidate[0].elements=[];return candidate;},new AbortController().signal,m=>warnings.push(m));assert.deepEqual(kept,baseline);assert.equal(kept[0].elements.length,1);assert.equal(warnings.length,1);
 const c=new AbortController();await assert.rejects(retainValidatedGeneration(baseline,validate,async candidate=>{c.abort();return candidate;},c.signal,noop),{name:'AbortError'});
 assert.throws(()=>prepareGeneratedTimelineCommit(originalProject.scenes,[{...scene,elements:[]}],true));assert.equal(originalProject.scenes[0].id,'old-scene');
});

test('safe startup/recovery notices render accessible instructions without automatic reload',()=>{const failed=renderToStaticMarkup(createElement(AppRecoveryNotice,{}));assert.match(failed,/role="alert"/);assert.match(failed,/Reload editor/);assert.match(failed,/recovery data has not been cleared/);const start=renderToStaticMarkup(createElement(AppRecoveryNotice,{startup:true}));assert.match(start,/could not start/);assert.ok(!start.includes('window.location.reload'));});

test('actual StageCanvas playing across a nonempty outgoing bridge renders without the live win ReferenceError',()=>{
 const layer={id:'outgoing-actual',type:'shape',label:'Outgoing',x:20,y:20,width:30,height:30,color:'#123456',fontSize:20,opacity:1,animation:'fade',delay:.1,animDuration:.3,zIndex:1,clipWindow:{start:.2,end:2}} as const;
 const previous:Scene={id:'prior',title:'Prior',caption:'',duration:2,backgroundType:'solid',backgroundColor:'#111',transition:'cut',elements:[layer]};
 const current:Scene={id:'next',title:'Next',caption:'',duration:2,backgroundType:'solid',backgroundColor:'#222',transition:'dissolve',transitionDuration:.8,elements:[{...layer,id:'incoming-actual',color:'#654321',clipWindow:undefined}]};
 const project={...originalProject,scenes:[previous,current]};
 const html=renderToStaticMarkup(createElement(StageCanvas,{project,projectTime:2.2,projectName:project.name,previewAtTime:true,aspectRatio:'9:16',scene:current,previousScene:previous,sceneLocalTime:.2,isPlaying:true,showCaptions:false,captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:false,canRedo:false,onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop}));
 assert.match(html,/data-playing="true"/);assert.ok(html.includes('#123456'),'actual outgoing layer must render');assert.ok(html.includes('stage-element-incoming-actual'),'actual incoming layer must render');
});

test('actual final preview holds last valid visual sample at logical end without extending authored captions or clips',()=>{
 const duration=2.365;
 const scene:Scene={id:'last-scene',title:'Last',caption:'Ended timed caption',captionWindow:{startSec:0,endSec:2.3},duration,backgroundType:'solid',backgroundColor:'#cceebb',transition:'cut',elements:[{id:'last-artwork',type:'shape',label:'Last visible artwork',x:10,y:10,width:50,height:50,color:'#345678',fontSize:20,opacity:1,animation:'fade',delay:0,animDuration:.25,zIndex:1,clipWindow:{start:0,end:duration}}]};
 const project={...originalProject,scenes:[scene]};
 const html=renderToStaticMarkup(createElement(StageCanvas,{project,projectTime:duration,projectName:project.name,previewAtTime:true,aspectRatio:'16:9',scene,previousScene:null,sceneLocalTime:duration+1e-6,isPlaying:false,showCaptions:true,captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:false,canRedo:false,onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop}));
 assert.ok(html.includes('stage-element-last-artwork'));assert.ok(!html.includes('Ended timed caption'));assert.equal(scene.duration,duration);assert.equal(scene.elements[0].clipWindow?.end,duration);
});
