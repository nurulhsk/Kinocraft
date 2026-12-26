import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,CanvasElement} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {GENERATED_MEDIA} from '../data/library';
import {existingPainterSubjects,existingPainterDirection,collectExistingPainterRoles} from './pulseExistingPainterRoles';
import {generatedArtworkFootprint} from './vectorComposition';
import {compileVectorForgeDirection} from './vectorDirectedDrawing';
import {directPulseExactRoleGraphic,pulseVectorForgeElements,sourceBoundVectorSlot} from './pulseVectorForgeProducer';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {hasVisiblePulsePhoto,isRealPulsePhoto} from './pulseVisualRetention';
import {pulseSourceSpatialRelation,planPulseSourceContract} from './pulseSourceContract';
const catalog=getBuiltInAssetCatalog();
const base=(caption:string):Scene=>({id:'v44',title:caption,caption,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]});
function actual(text:string,ratio:'16:9'|'9:16'='16:9',scene?:Scene){
 const cue={text,startSec:0,endSec:6};
 const r=executePulsePlan([[scene??base(text)],catalog,[],[],ratio,[cue]],false,undefined,true),edit=directOfflineEditorialScenes(r.scenes,ratio),timed=finalizeSemanticVoiceover(edit.scenes,[cue]);
 return {r,edit,timed,motion:applyPulseGroupSourceMotion(timed)};
}
const live=(scene:Scene)=>scene.elements.filter(e=>!e.hidden&&e.opacity>.01);
const primary=(scene:Scene)=>live(scene).filter(e=>e.semanticVisualObject?.role==='primary');
test('all existing complete object painter groups retain actual geometry, unique path ownership and native editable parts',()=>{
 for(const subject of existingPainterSubjects()){
  const d=existingPainterDirection(subject);assert.ok(d,subject);
  const g=compileVectorForgeDirection(d!).graphic;
  assert.ok(g.paths.length,subject);assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length,subject);
  const text='The '+(subject==='rice'?'cooked rice':subject)+' is visible.';
  const m=collectExistingPainterRoles(text).find(r=>r.subject===subject)?.mention;assert.ok(m,subject);
  const p=directPulseExactRoleGraphic(text,m!,6,subject);assert.ok(p,subject);
  const parts=pulseVectorForgeElements(p!,sourceBoundVectorSlot(p!.graphic,{x:10,y:10,width:80,height:70},'16:9'),'test',1);
  const ids=parts.flatMap(e=>e.vectorGraphic!.paths.map(path=>path.pathId));
  assert.equal(ids.length,new Set(ids).size,subject+' no duplicate part contents');
  assert.equal(ids.length,p!.graphic.paths.length,subject+' every original path belongs to exactly one emitted part');
  assert.equal(parts.filter(e=>e.semanticVisualObject?.role==='primary').length,1);
 }
});
test('actual ordinary multi-object staging uses separately editable reused literal art across languages, no generic substitute',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [text,expected] of [
  ['A wrench lies beside a toolbox.',['wrench','toolbox']],
  ['A plate rests beside a fork.',['plate','fork']],
  ['The lock is beside a key.',['lock','key']],
  ['একটি জানালা দরজার পাশে আছে।',['window','door']],
  ['एक चाबी ताले के पास है।',['key','lock']],
 ] as const){
  const a=actual(text,ratio),s=a.timed[0],actors=primary(s);
  assert.deepEqual(actors.map(e=>e.semanticVisualObject!.subject),expected,text+' '+ratio);
  assert.deepEqual(a.edit.decisions[0].sourceCoverage?.unresolved,[],text);
  assert.equal(pulseSourceSpatialRelation(planPulseSourceContract(text))?.kind,'beside',text);
  // Thick original stroke crops may carry transparent padding; inspect
  // the actual visible native artwork footprint, not that empty space.
  const bounds=actors.map(a=>live(s).filter(e=>e.semanticVisualObject?.groupId===a.semanticVisualObject!.groupId).map(e=>{const f=generatedArtworkFootprint(e.vectorGraphic!)!;return [e.x+f.minX*e.width/1000,e.x+f.maxX*e.width/1000] as const;}));
  assert.ok(Math.max(...bounds[0].map(b=>b[1]))<Math.min(...bounds[1].map(b=>b[0])),text);
  assert.ok(live(s).every(e=>e.x>=-.01&&e.y>=-.01&&e.x+e.width<=100.01&&e.y+e.height<=100.01),text);
  assert.equal(a.motion.animated,0,'static source is held');
  assert.equal(s.caption,text);assert.equal(s.duration,6);
 }
});
test('ordinary physical motions use actual source-owned painter groups and exact clip-relative clock in EN / BN / HI',()=>{
 for(const [text,axis] of [['The box slides to the left.','x'],['A leaf falls downward.','y'],['The chain moves to the right.','x'],['একটি বাক্স ডানদিকে সরে যায়।','x'],['बाल्टी ऊपर उठती है।','y'],['একটি পাখি গাছের দিকে উড়ে যায়।','x']] as const){
  const a=actual(text),p=primary(a.motion.scenes[0]).find(e=>e.motionTracks?.[axis]?.length);
  assert.equal(a.motion.animated,1,text);assert.ok(p,text);
  assert.deepEqual(a.timed[0].captionRows,a.motion.scenes[0].captionRows);
  const group=live(a.motion.scenes[0]).filter(e=>e.semanticVisualObject?.groupId===p!.semanticVisualObject!.groupId);
  const delta=p!.motionTracks![axis]!.at(-1)!.value-p!.motionTracks![axis]![0].value;
  for(const e of group){const k=e.motionTracks?.[axis];assert.ok(k);assert.ok(Math.abs(k!.at(-1)!.value-k![0].value-delta)<1e-6);}
  assert.ok(Math.abs(delta)>=2,text);
 }
});
test('unrelated automatic studio illustration is not a protected source photograph; manual and true photos remain protected',()=>{
 const s=base('A woman holds a paper.');
 const auto:CanvasElement={id:s.id+'-directed-0',label:'AssetVault · Hardware Paper-Fold Studio Art',type:'image',imageUrl:GENERATED_MEDIA.productLaunch,x:10,y:10,width:80,height:70,color:'#fff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:1};
 assert.equal(isRealPulsePhoto(auto),false);assert.equal(hasVisiblePulsePhoto({...s,elements:[auto]}),false);
 assert.equal(hasVisiblePulsePhoto({...s,elements:[{...auto,manualAdded:true}]}),true);
 assert.equal(hasVisiblePulsePhoto({...s,elements:[{...auto,id:'photo',label:'User photo',imageUrl:'/user/photo.jpg'}]}),true);
 const a=actual(s.caption);assert.deepEqual(primary(a.timed[0]).map(e=>e.semanticVisualObject!.subject),['woman','paper']);
 assert.ok(!live(a.timed[0]).some(e=>e.imageUrl===GENERATED_MEDIA.productLaunch));
 assert.equal(a.motion.animated,0,'unsupported hold joint action not fabricated');
});
test('explicit existing structural part description reaches actual PulseCut engine and keeps independent source geometry',()=>{
 const text='A botanical chronometer composed of a gold ring named rim; blue disc inside rim; two coral petals named ornaments on either side of rim';
 const a=actual(text),parts=live(a.timed[0]).filter(e=>e.id.includes('-source-structure-'));
 assert.deepEqual(parts.map(e=>e.label),['Vector Forge / Rim','Vector Forge / Disc','Vector Forge / Ornaments 1','Vector Forge / Ornaments 2']);
 assert.ok(parts.every(e=>e.vectorGraphic?.paths.length));assert.equal(a.timed[0].caption,text);
 assert.equal(a.timed[0].duration,6);
});
test('compound, denied or nonphysical noun mention cannot silently get unrelated painter movement',()=>{
 for(const text of ['A ball bearing rolls to the left.','A leaf does not fall.','The children watch a movie.','Please tap the screen.']){
  const a=actual(text);assert.equal(a.motion.animated,0,text);
  if(text.includes('bearing'))assert.ok(!primary(a.timed[0]).some(e=>e.semanticVisualObject!.subject==='ball'));
 }
});
