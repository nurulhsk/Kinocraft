import {test} from 'node:test';
import assert from 'node:assert/strict';
import {directPulseLayers} from './pulseLayerDirector';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {isRealPulsePhoto} from './pulseVisualRetention';
import type {CanvasElement,LibraryAsset,Scene} from '../types/studio';

const raster='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkxoAAAAASUVORK5CYII=';
const element=(id:string,props:Partial<CanvasElement>):CanvasElement=>({id,type:'image',label:id,x:0,y:0,width:100,height:100,color:'#fff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:0,...props});
const asset=(id:string,name:string,photo:boolean):LibraryAsset=>({id,name,category:'Visuals',industry:'Imported',isCustom:photo,tags:[],description:'',elementTemplate:{type:photo?'image':'vector-icon',label:name,width:20,height:20,color:'#fff',fontSize:20,opacity:1,animation:'none',delay:0,...(photo?{imageUrl:raster}:{lucideIconName:name})}});
const scene=(caption:string,elements:CanvasElement[]=[]):Scene=>({id:'asset-proof',title:'Asset proof',caption,duration:5,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',captionWindow:{startSec:0,endSec:5},elements});

test('exact Bengali and Hindi photo names match corresponding English/Unicode caption meaning ahead of generic icon',()=>{
 for(const [caption,name,icon] of [['water','জল','Water'],['पानी','জল','Water'],['পৃথিবী','पृथ्वी','Globe'],['Earth','পৃথিবী','Globe']]){
  const [s]=directPulseLayers([scene(caption)],[asset('generic',icon,false),asset('approved',name,true)],[],[],'16:9');
  assert.ok(s.elements.some(e=>!e.hidden&&e.imageUrl===raster&&e.label===`AssetVault · ${name}`),`${caption} → ${name}`);
  assert.ok(!s.elements.some(e=>!e.hidden&&e.lucideIconName===icon),`${caption}: no duplicate generic icon`);
 }
});

test('compiler illustration is retained unless matched real photo supersedes it, and actual user photo is never discarded',()=>{
 const illustration=element('compiler-art',{label:'Sentence illustration / nature / hero',fullBleed:true,imageUrl:'data:image/svg+xml,%3Csvg/%3E'});
 const original=scene('river',[illustration]);const snapshot=structuredClone(original);
 const [retained]=directPulseLayers([original],[asset('generic','River',false)],[],[],'16:9');
 assert.deepEqual(retained.elements,[illustration]);assert.deepEqual(original,snapshot);
 const [matched]=directPulseLayers([original],[asset('photo','নদী',true),asset('generic','River',false)],[],[],'16:9');
 assert.equal(matched.elements.find(e=>e.id===illustration.id)?.hidden,true,'prior compiled artwork remains editable');
 assert.ok(matched.elements.some(e=>!e.hidden&&isRealPulsePhoto(e)),'actual matching photo visible');
 const applied=applyPulseEngineDecisions([matched],['river'],'16:9').scenes[0];
 assert.ok(applied.elements.some(e=>!e.hidden&&e.imageUrl===raster),'photo survives actual later engine application');
 const manual=element('approved-photo',{imageUrl:raster,x:12,y:8,width:76,height:84});const source=scene('river',[manual]);
 const [preserved]=directPulseLayers([source],[asset('generic','River',false)],[],[],'16:9');
 assert.deepEqual(preserved.elements,[manual]);assert.deepEqual(source.elements,[manual]);
});

test('matched named local raster survives offline storyboard and final editorial pass; no duplicate fallback illustration',async()=>{
 const {executePulsePlan}=await import('./pulseExecution');
 const {directOfflineEditorialScenes}=await import('./offlineIntelligence');
 const {getBuiltInAssetCatalog}=await import('../data/assetCatalog');
 const {buildScriptPulseInput}=await import('./pulseUiCommit');
 const {suggestLayout}=await import('./scriptToScene');
 const {compileOfflineScenes,buildOfflinePlans}=await import('./offlineDirector');
 const {finalizeSemanticVoiceover}=await import('./semanticVisualBeats');
 const catalog=[asset('approved','জল',true),...getBuiltInAssetCatalog()];
 for(const caption of ['Water','পানি','पानी']){
  const script=buildScriptPulseInput([{text:caption,duration:5,layout:suggestLayout(caption)}],'documentary','16:9',true);
  const blueprint=[{index:0,caption,durationSec:5,startSec:0,endSec:5,sceneSeed:1} as import('./voiceoverEngine').SceneSegmentBlueprint];
  const voiced=compileOfflineScenes(blueprint,buildOfflinePlans(blueprint,'documentary'),'documentary',false,{vectorForgeGraphics:true,aspectRatio:'16:9'});
  for(const input of [script,voiced]){
   const execution=executePulsePlan([input,catalog,[],[],'16:9'],false,undefined,true);
   const directed=directOfflineEditorialScenes(execution.scenes,'16:9');
   const final=finalizeSemanticVoiceover(directed.scenes,[{text:caption,startSec:0,endSec:5}])[0];
   assert.equal(final.caption,caption);
   const visible=final.elements.filter(e=>!e.hidden);
   assert.equal(visible.filter(e=>e.imageUrl===raster).length,1,caption);
   assert.ok(!visible.some(e=>e.vectorForge||e.vectorGraphic||e.lucideIconName),'no duplicate vector/icon substitute');
  }
 }
 const unrelated=executePulsePlan([[scene('A bicycle rolls')],catalog,[],[],'16:9'],false,undefined,true).scenes[0];
 assert.ok(!unrelated.elements.some(e=>!e.hidden&&e.imageUrl===raster),'unrelated local photo stays unused');
});

test('hidden, off-stage and late invisible rasters do not block source-grounded visual generation',async()=>{
 const {hasVisiblePulsePhoto}=await import('./pulseVisualRetention');
 for(const patch of [{hidden:true},{x:120},{opacity:0},{delay:8},{width:0},{clipWindow:{start:4,end:4}}] as Partial<CanvasElement>[]){
  const s=scene('river',[element('old-photo',{imageUrl:raster,...patch})]);
  assert.equal(hasVisiblePulsePhoto(s),false);
 }
 const s=scene('river',[element('actual-photo',{imageUrl:raster})]);
 assert.equal(hasVisiblePulsePhoto(s),true);
 assert.equal(hasVisiblePulsePhoto({...s,backgroundImage:raster,backgroundType:'solid',elements:[]}),false);
 assert.equal(hasVisiblePulsePhoto({...s,backgroundImage:raster,backgroundType:'image',elements:[]}),true);
});
