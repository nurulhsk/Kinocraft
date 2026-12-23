import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOfflinePlans,compileOfflineScenes} from './offlineDirector';
import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {assertPulseVisualIntent,hasMeaningfulPulseVisual,hasDesignedPulseTypography} from './pulseVisualIntent';
import {literalDataRows} from './rendererSelection';
import {literalLocalizedMapCountries} from './evidenceIntelligence';
import {matchGeneral} from './sentenceGeneral';
import type {SceneSegmentBlueprint} from './voiceoverEngine';
import type {LocalSceneDirection} from './localDirector';
import type {LibraryAsset,Scene} from '../types/studio';
// A local synthetic raster fixture, not a claimed documentary picture.
const raster='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';
const photo:LibraryAsset={id:'fixture-tiger',name:'Tiger',category:'Visuals',industry:'Education',tags:['tiger'],description:'Approved synthetic raster fixture',isCustom:true,elementTemplate:{type:'image',imageUrl:raster,label:'Tiger',width:40,height:50,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0}};
function compile(captions:string[],deferred=true){
 const bps=captions.map((caption,index)=>({index,caption,durationSec:5,startSec:index*5,endSec:index*5+5,sceneSeed:index+1,headline:caption}) as SceneSegmentBlueprint);
 return compileOfflineScenes(bps,buildOfflinePlans(bps,'documentary'),'documentary',false,{aspectRatio:'9:16',...(deferred?{deferIllustration:true}:{vectorForgeGraphics:true})});
}
const visible=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.opacity>0);
const vector=(s:Scene)=>visible(s).some(e=>e.vectorGraphic||e.vectorForge);
test('actual UI-equivalent mixed multilingual generation chooses genuine visible alternatives and preserves ordinary illustration and timeline',()=>{
 const captions=[
  'Solar: 40% versus Wind: 60%','Sales grew from 10 million to 2 billion.',
  'Map of India and Japan','Country data: India: 40%, Japan: 60%','How blood circulates','A schematic rural settlement',
  'Chapter 2: Migration; A remembered journey','Quotation: “The road is long” — Narrator',
  'The planet Mars rotates in orbit.','A farmer walks beside the river at dawn.',
  'Why does freedom always feel so far away from us?','Sundial','জল আমাদের জীবন।','ভারত ও জাপানের মানচিত্র।',
  'বিক্রি ১০ লক্ষ থেকে ২০ লক্ষ বেড়েছে।','মানুষ কেন মৃত্যুকে ভয় পায়?','पृथ्वी सूर्य के चारों ओर घूमती है।',
  'भारत और जापान का नक्शा।','सौर 40 प्रतिशत बनाम पवन 60 प्रतिशत।','Why do people fear death?',
  'Tiger','According to the archive, the village was abandoned.'
 ];
 const compiled=compile(captions);
 compiled.forEach((s,i)=>{s.captionWindow={startSec:.1,endSec:4.9};assert.equal(s.elements.length,0);assert.equal(s.caption,captions[i]);});
 const before=JSON.stringify(compiled),catalog=[photo,...getBuiltInAssetCatalog()];
 const r=executePulsePlan([compiled,catalog,[],[],'9:16'],false);
 assert.equal(JSON.stringify(compiled),before);
 assertGeneratedScenes(r.scenes,captions.length*5,[]);
 const v=r.scenes.map(visible);
 assert.equal(v[0].find(e=>e.dataMotion)?.dataMotion?.csv,'label,value\nSolar,40\nWind,60');
 assert.ok(v[1].some(e=>e.label.startsWith('D3 data /')));
 assert.equal(v[2].find(e=>e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
 assert.equal(v[3].find(e=>e.geoMotion)?.geoMotion?.csv,'country,value\nIndia,40\nJapan,60');
 assert.ok(v[4].some(e=>e.graphicKind==='vm-blood-circulation'));
 assert.ok(v[5].some(e=>e.graphicKind==='sb-village'&&e.sceneParts?.length));
 assert.ok(v[6].some(e=>e.documentary?.title==='Migration'));assert.ok(v[7].some(e=>e.graphicKind==='ds-quote'));
 assert.ok(v[8].some(e=>e.label.startsWith('Three.js 3D /')));
 assert.equal(vector(r.scenes[9]),true);assert.ok(v[9].some(e=>/Hero person/.test(e.label)));
 assert.ok(hasMeaningfulPulseVisual(r.scenes[10]));
 assert.ok(!v[10].some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[10]));
 assert.ok(hasMeaningfulPulseVisual(r.scenes[11]));
 assert.ok(!v[11].some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[11]));
 assert.ok(v[12].some(e=>e.label.includes('water-drop')));
 assert.equal(v[13].find(e=>e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
 assert.ok(v[14].some(e=>e.label.startsWith('D3 data /')));
 assert.ok(hasMeaningfulPulseVisual(r.scenes[15]));
 assert.ok(!v[15].some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[15]));
 assert.ok(hasMeaningfulPulseVisual(r.scenes[16]));
 assert.ok(!v[16].some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[16]));
 assert.equal(v[17].find(e=>e.geoMotion)?.geoMotion?.csv,'country\nIndia\nJapan');
 assert.ok(v[18].some(e=>e.label.startsWith('D3 data /')));
 assert.ok(hasMeaningfulPulseVisual(r.scenes[19]));
 assert.ok(!v[19].some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[19]));
 assert.ok(v[20].some(e=>e.imageUrl===raster));assert.ok(v[21].some(e=>e.graphicKind==='ds-excerpt'));
 for(const [i,s] of r.scenes.entries()){
  assert.equal(s.caption,captions[i]);assert.equal(s.id,compiled[i].id);assert.equal(s.duration,5);
  assert.deepEqual(s.captionWindow,compiled[i].captionWindow);
  if([0,1,2,3,4,5,6,7,8,13,14,17,18,20,21].includes(i)){assert.equal(vector(s),false,`unexpected vector in ${captions[i]}`);assert.ok(r.engineSelection[i].notNeeded.some(e=>e.engine==='vector-forge'));}
  else assert.ok(hasMeaningfulPulseVisual(s));
 }
 assert.ok(r.engineSelection[4].selected.some(e=>e.engine==='scene-template'));
 assert.ok(r.engineSelection[20].selected.some(e=>e.engine==='asset-vault'));
});
test('model null or inappropriate typography never suppresses narration while an explicit title retains actual designed typography, including old drafts',()=>{
 const captions=['Why does freedom always feel so far away from us?','The brain processes memories.','Title: Sundial'];
 const direction:LocalSceneDirection[]=captions.map((caption,index)=>({index,meaning:caption,emotion:'calm',intention:'statement',subject:caption,action:'',secondary:'',relation:'',setting:'',style:'clean typography',camera:'locked',engines:{vector:null,template:{layout:'typographic'},type:{headline:caption,effect:'fade'},renderer:{kind:'typographic',reason:'injected type choice'}}}));
 for(const deferred of [true,false]){
  const compiled=compile(captions,deferred);
  const r=executePulsePlan([compiled,getBuiltInAssetCatalog(),[],[],'9:16'],false,direction);
  for(const [i,s] of r.scenes.entries()){
   if(i<2){
    assert.equal(r.visualRequirements[i].kind,'visual');
    assert.ok(hasMeaningfulPulseVisual(s),captions[i]);assert.ok(!visible(s).some(e=>e.label==='PulseCut kinetic headline'&&e.text===captions[i]));
   }else{
    assert.equal(r.visualRequirements[i].kind,'designed-typography');assert.ok(hasDesignedPulseTypography(s));
    assert.ok(visible(s).some(e=>e.text?.toLowerCase().includes('sundial')));
   }
   assertPulseVisualIntent(r.scenes,r.visualRequirements);
  }
 }
});
test('literal localized comparisons and map names normalize only explicit bounded supported inputs',()=>{
 assert.deepEqual(literalLocalizedMapCountries('ভারত ও জাপানের মানচিত্র।'),['India','Japan']);
 assert.deepEqual(literalLocalizedMapCountries('भारत और जापान का नक्शा।'),['India','Japan']);
 assert.deepEqual(literalLocalizedMapCountries('भारत और मंगल का नक्शा।'),[]);
 assert.deepEqual(literalLocalizedMapCountries('ভারতের মানুষ ভালো।'),[]);
 assert.deepEqual(literalDataRows('বিক্রি ১০ লক্ষ থেকে ২০ লক্ষ বেড়েছে।'),[{label:'আগে',value:1000000,displayValue:'১০ লক্ষ'},{label:'পরে',value:2000000,displayValue:'২০ লক্ষ'}]);
 assert.deepEqual(literalDataRows('सौर 40 प्रतिशत बनाम पवन 60 प्रतिशत।'),[{label:'सौर',value:40,displayValue:'40 प्रतिशत'},{label:'पवन',value:60,displayValue:'60 प्रतिशत'}]);
 assert.deepEqual(literalDataRows('सौर 40 प्रतिशत बनाम पवन 60 लाख।'),[]);
 assert.deepEqual(literalDataRows('सौर 140 प्रतिशत बनाम पवन 60 प्रतिशत।'),[]);
 assert.equal(matchGeneral('জল আমাদের জীবন।').hero,'water-drop');
});
test('manual original raster stays unchanged and never gets covered by typography fallback',()=>{
 const input=compile(['Why do people fear death?']);
 input[0].elements=[{id:'user-photo',type:'image',label:'Manual supplied raster',imageUrl:raster,x:0,y:0,width:100,height:100,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1,fullBleed:true,locked:true}];
 const r=executePulsePlan([input,getBuiltInAssetCatalog(),[],[],'9:16'],false);
 assert.deepEqual(r.scenes[0].elements.find(e=>e.id==='user-photo'),input[0].elements[0]);
 assert.equal(vector(r.scenes[0]),false);assert.ok(!visible(r.scenes[0]).some(e=>e.label==='PulseCut kinetic headline'));
});
