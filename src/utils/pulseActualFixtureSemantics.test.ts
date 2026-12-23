import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {extractAcousticFeatures,analyzeVoiceoverToBlueprints} from './voiceoverEngine';
import {parseSrt,cueSceneSpans} from './subtitles';
import {compileOfflineScenes,buildOfflinePlans} from './offlineDirector';
import {executePulsePlan} from './pulseExecution';import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {routePulseEngine} from './pulseEngineRouting';
const captions=['A farmer carries a basket beside the river.','Solar: 40% versus Wind: 60%.','Map of India and Japan.','How blood circulates through the heart.'];
const srt='1\n00:00:00,000 --> 00:00:03,010\n'+captions[0]+'\n\n2\n00:00:03,260 --> 00:00:07,110\n'+captions[1]+'\n\n3\n00:00:07,360 --> 00:00:09,195\n'+captions[2]+'\n\n4\n00:00:09,445 --> 00:00:11,815\n'+captions[3];
function profile(){const dir=process.env.KINOCRAFT_UI_FIXTURE_DIR;if(dir){const wav=readFileSync(dir+'/Fixture-narration.wav');assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.toString('ascii',36,40),'data');const pcm=new Float32Array(wav.readUInt32LE(40)/2);for(let i=0;i<pcm.length;i++)pcm[i]=wav.readInt16LE(44+i*2)/32768;return extractAcousticFeatures(pcm,16000);}return extractAcousticFeatures(Float32Array.from({length:193040},(_,i)=>Math.sin(i*.16)*.25),16000);}
test('actual WAV/SRT UI-shaped fixture retains real basket and bank, source values and explicit animated mechanism at both ratios',()=>{
 const p=profile(),cues=parseSrt(srt),catalog=getBuiltInAssetCatalog();
 for(const ratio of ['16:9','9:16'] as const){
 const analysis=analyzeVoiceoverToBlueprints(p,{cutMode:'hybrid',minPauseMs:250,beatSensitivity:.5,visualStyle:'documentary',transcript:captions.join(' '),subtitleCues:cues});
 const shell=compileOfflineScenes(analysis.segments,buildOfflinePlans(analysis.segments,'documentary'),'documentary',false,{aspectRatio:ratio,deferIllustration:true});
 const spans=cueSceneSpans(cues,p.durationSec),input=shell.map((s,i)=>({...s,duration:spans[i].durationSec,caption:spans[i].caption,captionWindow:spans[i].captionWindow}));
 const actual=executePulsePlan([input,catalog,analysis.beats,analysis.pauses,ratio,cues],false);
 const visible=actual.scenes.map(s=>s.elements.filter(e=>!e.hidden));
 const paths=visible[0].flatMap(e=>e.vectorGraphic?.paths??[]);
 assert.ok(paths.some(p=>/basket rim/i.test(p.name)),JSON.stringify(paths.map(p=>p.name)));
 assert.ok(paths.some(p=>p.name==='Place river beside bank'));
 const hero=visible[0].filter(e=>/Hero (?:person|literal-person)/.test(e.label)).flatMap(e=>e.vectorGraphic?.paths??[]);
 assert.ok(hero.length>15);const nodes=hero.flatMap(p=>p.nodes);const yMin=ratio==='16:9'?219:0,yMax=ratio==='16:9'?781:1000;
 assert.ok(Math.max(...nodes.map(n=>n.y))>=yMin+.85*(yMax-yMin));
 assert.ok(visible[1].some(e=>e.dataMotion?.csv==='label,value\nSolar,40\nWind,60'));
 assert.ok(visible[2].some(e=>e.geoMotion?.csv==='country\nIndia\nJapan'));
 assert.ok(visible[3].some(e=>e.graphicKind==='vm-blood-circulation'),JSON.stringify(visible[3].map(e=>e.label)));
 assert.ok(actual.scenes.every((s,i)=>s.caption===captions[i]&&s.duration===spans[i].durationSec));
 }
});
test('blood mechanism routes actual approved animation for literal process, not heart-only or negated/hypothetical narration',()=>{
 const c=getBuiltInAssetCatalog();
 for(const t of ['How blood circulates through the heart.','Blood flows through the heart and lungs.','How does blood circulate through the body?','The heart pumps blood through the body.','রক্ত কীভাবে সঞ্চালিত হয়।','रक्त का संचार कैसे होता है।'])
 assert.equal(routePulseEngine(t,c,3)?.elementTemplate.graphicKind,'vm-blood-circulation',t);
 for(const t of ['A red heart','Her heart felt heavy','Blood does not flow through the heart','If blood flows through the heart','The heart represents courage'])
 assert.notEqual(routePulseEngine(t,c,3)?.elementTemplate.graphicKind,'vm-blood-circulation',t);
});
