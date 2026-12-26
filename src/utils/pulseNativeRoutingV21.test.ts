import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes,offlineLayerRoute} from './offlineIntelligence';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {routePulseEngine} from './pulseEngineRouting';
import {buildScriptPulseInput} from './pulseUiCommit';
import {suggestLayout} from './scriptToScene';
import {compileOfflineScenes,buildOfflinePlans} from './offlineDirector';
import type {SceneSegmentBlueprint} from './voiceoverEngine';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applySemanticMotion} from './semanticObjectMotion';
import {applyPulseFilmStyle} from './pulseFilmStyle';
import {assertGeneratedScenes} from './pulseGenerationSafety';

const source=[
 'Blood circulates through the human body.',
 'Solar accounts for 40% while wind accounts for 60%.',
 'India and Japan are connected by trade.',
 'The water treatment plant filters dirty water.',
 'The scientist said: "Knowledge matters."',
 'Why is hope important?',
 'A boat floats on the river near a forest.',
 'The robot assembles parts in the robotic assembly cell.',
 'The farmer walks through the village with a basket.',
];
const expected=['mechanism','comparison','map','mechanism','documentary','typography','illustration','mechanism','illustration'];
const primary=['scene-composition','evidence','evidence','scene-composition','documentary','kinetic-type','vector-illustration','scene-composition','vector-illustration'];
const catalog=getBuiltInAssetCatalog();
const blueprint=(caption:string,index:number)=>({index,caption,durationSec:5,startSec:index*5,endSec:(index+1)*5,sceneSeed:index+1} as SceneSegmentBlueprint);
test('actual script storyboard selects the native engine rather than forced VectorForge',()=>{
 const input=buildScriptPulseInput(source.map(text=>({text,duration:5,layout:suggestLayout(text)})),'documentary','16:9',true);
 const r=executePulsePlan([input,catalog,[],[],'16:9'],false,undefined,true);
 const final=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(final.quality.ok,true,final.quality.issues.join(';'));
 assert.deepEqual(final.decisions.map(d=>d.route),expected);
 assert.deepEqual(r.enginePlan.instructions.filter(i=>i.role==='primary').map(i=>i.operation),primary);
 for(let i=0;i<source.length;i++){
  const s=final.scenes[i];
  assert.equal(s.caption,source[i]);assert.equal(s.duration,5);
  assert.ok(s.elements.some(e=>!e.hidden&&offlineLayerRoute(e)===expected[i]));
  if(expected[i]!=='illustration')assert.ok(s.elements.every(e=>e.hidden||!e.vectorGraphic&&!e.vectorForge),source[i]);
 }
 assert.equal(final.scenes[1].elements.find(e=>e.dataMotion)?.dataMotion?.csv,'label,value\nSolar,40\nwind,60');
 assert.equal(final.scenes[2].elements.find(e=>e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
 assert.equal(final.scenes[4].elements.find(e=>e.documentary)?.documentary?.body,'Knowledge matters.');
 assert.ok(final.scenes[6].elements.filter(e=>!e.hidden).length>=4,'independent contextual scenery retained');
});
test('voiceover entry and final timing + film styles retain actual native engine output',()=>{
 const blueprints=source.map(blueprint);
 const cues=source.map((text,i)=>({startSec:i*5,endSec:(i+1)*5,text}));
 const input=compileOfflineScenes(blueprints,buildOfflinePlans(blueprints,'documentary'),'documentary',false,{vectorForgeGraphics:true,aspectRatio:'16:9'});
 const r=executePulsePlan([input,catalog,[],[],'16:9',cues],false,undefined,true);
 const editorial=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(editorial.quality.ok,true,editorial.quality.issues.join(';'));
 const scenes=applyPulseFilmStyle(applySemanticMotion(finalizeSemanticVoiceover(editorial.scenes,cues),{}),'auto').scenes;
 assertGeneratedScenes(scenes,45,cues);
 assert.deepEqual(scenes.map(s=>s.caption),source);
 for(let i=0;i<source.length;i++)assert.ok(scenes[i].elements.some(e=>!e.hidden&&offlineLayerRoute(e)===expected[i]),source[i]);
});
test('natural language routes are guarded against speculative, negated, unmatched and unlike-unit claims',()=>{
 for(const text of ['Blood does not circulate through the body.','Imagine a water treatment plant filters water.','Does blood circulate?','A plant grows in the garden.','India is beautiful.','Solar is 40% while wind is 60 kg.','If India and Japan trade, what happens?','Solar is 40% while wind is 120%.'])
  assert.equal(routePulseEngine(text,catalog,5),undefined,text);
 for(const [text,kind] of [['How blood circulates?','vm-blood-circulation'],['রক্ত সঞ্চালন','vm-blood-circulation'],['भारत और जापान का नक्शा','gm-highlight']]){
  assert.equal(routePulseEngine(text,catalog,5)?.elementTemplate.graphicKind,kind,text);
 }
});

test('explicit attribution keeps a whole unverified documentary excerpt over incidental map or data keywords',()=>{
 const cases=[
  ['According to Example Report, rainfall increased; Map of India','ds-excerpt','rainfall increased; Map of India'],
  ['The scientist said: "Trade between India and Japan increased."','ds-quote','Trade between India and Japan increased.'],
  ['According to Example Report, Solar accounts for 40% while wind accounts for 60%.','ds-excerpt','Solar accounts for 40% while wind accounts for 60%.'],
 ] as const;
 for(const [caption,kind,body] of cases){
  const direct=routePulseEngine(caption,catalog,5);
  assert.equal(direct?.elementTemplate.graphicKind,kind,caption);
  assert.equal(direct?.elementTemplate.documentary?.body,body);
  assert.ok(direct?.elementTemplate.documentary?.source.includes('unverified'));
  assert.equal(routePulseEngine(caption,catalog.filter(a=>a.elementTemplate.graphicKind!==kind),5),undefined,'missing excerpt should not become a map');
  const input=buildScriptPulseInput([{text:caption,duration:5,layout:suggestLayout(caption)}],'documentary','16:9',true);
  const r=executePulsePlan([input,catalog,[],[],'16:9'],false,undefined,true);
  const final=directOfflineEditorialScenes(r.scenes,'16:9');
  assert.equal(final.quality.ok,true,final.quality.issues.join(';'));
  assert.equal(final.decisions[0].route,'documentary');
  assert.equal(r.enginePlan.instructions.find(i=>i.role==='primary')?.operation,'documentary');
  const actual=final.scenes[0].elements.filter(e=>!e.hidden&&e.documentary);
  assert.equal(actual.length,1);assert.equal(actual[0].documentary?.body,body);
  assert.ok(final.scenes[0].elements.every(e=>e.hidden||!e.geoMotion&&!e.dataMotion));
 }
});
