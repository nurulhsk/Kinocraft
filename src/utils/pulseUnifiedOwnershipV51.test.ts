import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {createBlankProject} from '../data/templates';
import {executePulsePlan} from './pulseExecution';
import {ownerOf,PULSE_OWNERS} from './pulseOperationOwnership';
import {directOfflineEditorialScenes,offlineLayerRoute} from './offlineIntelligence';
import {applyPulseFinalOperations} from './pulseFinalOperations';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {STUDIO_TOOLS,findStudioTools} from './studioLauncher';
import type {AudioSegmentMix} from './audioEngineIntelligence';
const catalog=getBuiltInAssetCatalog();
function source(captions:string[]){
 const cues=captions.map((text,i)=>({text,startSec:i*5,endSec:(i+1)*5}));
 const scenes=captions.map((caption,i)=>({id:'owner-'+i,title:caption,caption,duration:5,captionWindow:{startSec:0,endSec:5},captionRows:[{text:caption,startSec:0,endSec:5}],backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]} as Scene));
 return {scenes,cues};
}
test('actual scene assembly uses four owners, internal operations and real native evidence, never pretends source audio ran',()=>{
 const captions=['Blood circulates through the human body.','Solar accounts for 40% while wind accounts for 60%.','Map of India and Japan.','The scientist said: "Knowledge matters."','A train reaches the station.','Rain is falling over the village.','Why is hope important?'];
 const {scenes,cues}=source(captions),r=executePulsePlan([scenes,catalog,[],[],'16:9',cues],false,undefined,true);
 assert.deepEqual(new Set(r.enginePlan.instructions.map(i=>i.engine)),new Set(PULSE_OWNERS));
 for(const t of r.operationTrace){assert.equal(t.engine,ownerOf(t.operation));assert.ok(!['music-source','foley-source'].includes(t.operation));}
 assert.equal(r.operationTrace.filter(t=>t.phase==='initial'&&t.operation==='asset-selection').length,scenes.length);
 for(const op of ['scene-composition','evidence','documentary','captions','layer-motion','camera-framing','color-grade','audio-mix','vector-illustration','kinetic-type'])assert.ok(r.operationTrace.some(t=>t.operation===op),op);
 assert.ok(r.engineReport.every(r=>r.stage==='scene-assembly'&&r.engine===ownerOf(r.operation)));
 assert.ok(r.engineReport.filter(r=>r.operation==='music-source'||r.operation==='foley-source').every(r=>r.status==='skipped'));
 assert.equal(r.scenes[1].elements.find(e=>e.dataMotion)?.dataMotion?.csv,'label,value\nSolar,40\nwind,60');
 assert.equal(r.scenes[2].elements.find(e=>e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
 assert.ok(r.scenes[3].elements.some(e=>e.documentary?.body==='Knowledge matters.'));
 assert.ok(r.scenes[0].elements.some(e=>!e.hidden&&offlineLayerRoute(e)==='mechanism'));
 assert.ok(r.scenes[5].elements.some(e=>!e.hidden&&e.particleForge));
 assert.deepEqual(r.scenes.map(s=>s.caption),captions);
});
test('one final PulseCut operation pipeline preserves narration clocks and actual source-owned color while music/Foley opt-out remains silent',()=>{
 const {scenes,cues}=source(['A red bottle stands beside a blue box.','A green leaf falls beside a bottle.']);
 const r=executePulsePlan([scenes,catalog,[],[],'9:16',cues],false,undefined,true);
 const editorial=directOfflineEditorialScenes(r.scenes,'9:16');
 const current={...createBlankProject('unified ownership'),aspectRatio:'9:16' as const};
 const mixes=scenes.map((s,i)=>({sceneId:s.id,caption:s.caption,durationSec:s.duration,mix:r.enginePlan.instructions.find(ins=>ins.operation==='audio-mix'&&ins.segmentIndex===i)?.payload.mix as AudioSegmentMix|undefined}));
 const final=applyPulseFinalOperations(editorial.scenes,editorial.summary,undefined,current,cues,true,{mode:'offline',voiceover:true,autoMusic:false,enableAutoFoley:false,filmStyle:'auto',plannedAudioMix:mixes});
 assertGeneratedScenes(final.scenes,10,cues);
 assert.ok(final.scenes[0].elements.some(e=>e.semanticVisualObject?.sourceColor?.sourceText==='red'));
 assert.ok(final.scenes[1].elements.some(e=>e.semanticVisualObject?.subject==='leaf'&&e.motionTracks?.y?.length));
 assert.equal(final.music?.enabled,false);assert.equal(final.music?.trackId,null);
 assert.ok(final.scenes.every(s=>!s.pulseAudioMix&&s.elements.every(e=>!e.soundFx)));
 const manual=applyPulseFinalOperations(editorial.scenes,'manual',undefined,current,cues,true,{mode:'offline',voiceover:true,processScene:true,autoMusic:true,enableAutoFoley:true,filmStyle:'graphic-pop'});
 assert.equal(manual.scenes,editorial.scenes);assert.equal(manual.summary,'manual');assert.equal(manual.music,undefined);
});
test('all existing manual controls are accessible under PulseCut; three independent producers remain accessible',()=>{
 const tools=STUDIO_TOOLS.filter(t=>t.group==='PulseCut tools').map(t=>t.id);
 assert.deepEqual(tools,['pulse','director','design','editorial','chroma','caption','audio','assets']);
 assert.deepEqual(STUDIO_TOOLS.filter(t=>t.group==='Independent engines').map(t=>t.id),['vector','vox','foley']);
 for(const [query,id] of [['KinoDirector','director'],['DesignSense','design'],['Editorial Studio','editorial'],['ChromaCraft','chroma'],['Caption Studio','caption'],['AudioMaster','audio'],['AssetVault','assets'],['VoxCore','vox'],['KinetiFoley','foley']])assert.ok(findStudioTools(query).some(t=>t.id===id),query);
});
