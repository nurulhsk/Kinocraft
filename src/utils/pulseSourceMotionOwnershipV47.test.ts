import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {generatedArtworkFootprint} from './vectorComposition';
import {isFixedPulseScenicPart} from './pulseVisualObjectIdentity';
import {buildPulseSourceGraph} from './pulseSourceGraph';
import {directPulseVectorGraphic,pulseVectorForgeElements} from './pulseVectorForgeProducer';
const cat=getBuiltInAssetCatalog();
function actual(text:string,ratio:'16:9'|'9:16'='16:9'){
 const cue={text,startSec:0,endSec:6},base:Scene={id:'v47',title:text,caption:text,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 const r=executePulsePlan([[base],cat,[],[],ratio,[cue]],false,undefined,true),d=directOfflineEditorialScenes(r.scenes,ratio),timed=finalizeSemanticVoiceover(d.scenes,[cue]),motion=applyPulseGroupSourceMotion(timed);
 return {before:timed[0],after:motion.scenes[0],coverage:d.decisions[0].sourceCoverage,animated:motion.animated};
}
const group=(s:Scene,subject:string)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.subject===subject);
const primary=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.role==='primary');
const paint=(s:Scene,subject:string)=>{const parts=group(s,subject).map(e=>{const b=generatedArtworkFootprint(e.vectorGraphic!)!;return {l:e.x+b.minX*e.width/1000,r:e.x+b.maxX*e.width/1000,t:e.y+b.minY*e.height/1000,b:e.y+b.maxY*e.height/1000};});return{l:Math.min(...parts.map(p=>p.l)),r:Math.max(...parts.map(p=>p.r)),t:Math.min(...parts.map(p=>p.t)),b:Math.max(...parts.map(p=>p.b))};};
test('actual ordinary train and aircraft motion keep scenery stationary, not owned vehicle parts',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [caption,part,subject,axis] of [
  ['The train travels to the left.','Track','train','x'],
  ['A blue balloon floats upward beside a house.','Field','balloon','y'],
 ] as const){
  const a=actual(caption,ratio),land=a.after.elements.find(e=>e.label==='Vector Forge / '+part);
  assert.ok(land,caption+' '+ratio);assert.equal(land.semanticVisualObject,undefined);assert.equal(land.motionTracks,undefined);assert.equal(land.animation,'none');assert.equal(!!land.hidden,part==='Field');
  assert.deepEqual(land.vectorGraphic,a.before.elements.find(e=>e.id===land.id)!.vectorGraphic);
  assert.equal(a.animated,1,caption+' '+ratio);
  const moving=group(a.after,subject);assert.ok(moving.length>=2);assert.ok(moving.every(e=>e.motionTracks?.[axis]?.length));
  const changes=moving.map(e=>e.motionTracks![axis]!.at(-1)!.value-e.motionTracks![axis]![0].value);
  assert.ok(changes.every(x=>Math.abs(x-changes[0])<1e-5));assert.ok(changes[0]<0);
 }
 assert.equal(isFixedPulseScenicPart('crawler crane',{name:'Track',role:'detail'},['Track / crawler belt','Track / drive wheel']),false);
 assert.equal(isFixedPulseScenicPart('farm',{name:'Field',role:'subject'},['Field / patchwork below']),false);
 assert.equal(isFixedPulseScenicPart('train',{name:'Track',role:'detail'},['Track / rail upper','Track / sleeper 1']),true);
});
test('unambiguous atop or on top of source relation produces actual contact, not side-by-side staging',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const t of ['A small apple sits atop a box.','A flower rests on top of a box.']){
  const g=buildPulseSourceGraph(t);assert.equal(g.edges[0]?.relation,'on',t);
  const a=actual(t,ratio),actor=t.includes('apple')?'apple':'flower',x=paint(a.after,actor),y=paint(a.after,'box');
  assert.deepEqual(a.coverage?.unresolved,[]);assert.ok(Math.abs(x.b-y.t)<=3,t+' '+ratio);assert.ok((x.l+x.r)/2>=y.l&&(x.l+x.r)/2<=y.r);
 }
});
test('complete literal relations recover native actual assets when broad sentence family substitutes subject',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [caption,subjects] of [
  ['A small book lies beside a key.',['book','key']],
  ['A flower grows beside a book.',['flower','book']],
  ['The clock hangs above a red book.',['book','wall clock']],
 ] as const){
  const a=actual(caption,ratio);assert.deepEqual(primary(a.after).map(e=>e.semanticVisualObject!.subject).sort(),[...subjects].sort(),caption+' '+ratio);
  assert.deepEqual(a.coverage?.unresolved,[]);
  assert.ok(!a.after.elements.some(e=>!e.hidden&&/Sentence illustration \/ (?:book-education|key-lock)/.test(e.label)));
  assert.ok(primary(a.after).every(e=>generatedArtworkFootprint(e.vectorGraphic!)));
  if(caption.includes('grows')){assert.ok(group(a.after,'flower').some(e=>e.motionTracks?.scale?.length));assert.ok(group(a.after,'book').every(e=>!e.motionTracks?.scale?.length));}
  if(caption.includes('hangs'))assert.ok(paint(a.after,'wall clock').b<paint(a.after,'book').t);
 }
});

test('unrequested detached aerial field is hidden but explicit and manual source field is not discarded',()=>{
 for(const ratio of ['16:9','9:16'] as const){
  const automatic=actual('A blue balloon floats upward beside a house.',ratio);
  assert.ok(automatic.after.elements.some(e=>e.label==='Vector Forge / Field'&&e.hidden));
  const explicit=actual('A balloon rises upward above a field.',ratio);
  assert.ok(explicit.after.elements.some(e=>!e.hidden&&/Field|land/i.test(e.label)),ratio);
 }
 const manual=directPulseVectorGraphic({caption:'A hot air balloon above fields',durationSec:6});assert.ok(manual);
 const editable=pulseVectorForgeElements(manual,{x:5,y:5,width:90,height:90},'manual',0);
 assert.ok(editable.some(e=>e.label==='Vector Forge / Field'&&!e.hidden));
});
