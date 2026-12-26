import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {applyPulseSourceRoleReveals} from './pulseSequentialShot';
import {applyPulseSourceAttributes} from './pulseSourceAttributes';
import {applyPulseFilmStyle} from './pulseFilmStyle';
import {SOURCE_COLOR_WORDS as COLOR_WORDS} from './pulseSourcePalette';
import type {VectorPath} from './vectorForge';
const cat=getBuiltInAssetCatalog();
function actual(caption:string,ratio:'16:9'|'9:16'='16:9'){
 const cue={text:caption,startSec:0,endSec:6},scene:Scene={id:'color',title:caption,caption,duration:6,captionWindow:{startSec:0,endSec:6},captionRows:[cue],backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 const r=executePulsePlan([[scene],cat,[],[],ratio,[cue]],false,undefined,true),d=directOfflineEditorialScenes(r.scenes,ratio);
 const motion=applyPulseGroupSourceMotion(finalizeSemanticVoiceover(d.scenes,[cue])),timed=applyPulseSourceRoleReveals(motion.scenes).scenes;
 return {raw:r.scenes[0],scene:timed[0],auto:applyPulseFilmStyle(timed,'auto').scenes[0],animated:motion.animated};
}
const owned=(s:Scene,subject:string)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.subject===subject);
function color(p:VectorPath){const f=p.paintStack?.find(x=>x.kind==='fill'&&x.enabled!==false);return f&&f.kind==='fill'?f.color:p.fill;}
function proof(s:Scene,subject:string,nounIndex:number,pathName:string,word:string){
 const layers=owned(s,subject).filter(e=>e.semanticVisualObject!.sourceIndex===nounIndex);
 const p=layers.flatMap(e=>e.vectorGraphic!.paths.filter(p=>p.name===pathName&&e.semanticVisualObject!.sourceColor?.pathIds.includes(p.pathId!)))[0];
 assert.ok(p,subject+' '+pathName);
 assert.equal(color(p),COLOR_WORDS[word]);
 for(const l of layers.filter(l=>l.semanticVisualObject?.sourceColor)){
  const a=l.semanticVisualObject!.sourceColor!;
  assert.equal(a.sourceText.toLowerCase(),word);
  assert.equal(s.caption.slice(a.sourceIndex,a.sourceIndex+a.sourceText.length),a.sourceText);
  assert.equal(a.color,COLOR_WORDS[word]);
 }
 return p;
}
const shape=(p:VectorPath)=>[p.nodes,p.contours,p.pathId,p.closed,p.width];
test('ordinary native source colors bind distinct semantic subjects and preserve hardware, geometry and clocks',()=>{
 const caption='A red bottle stands beside a blue box.';
 for(const ratio of ['16:9','9:16'] as const){
  const x=actual(caption,ratio);
  for(const s of [x.scene,x.auto]){
   proof(s,'bottle',caption.indexOf('bottle'),'Bottle body / Bottle body','red');
   proof(s,'box',caption.indexOf('box'),'Box shell / Box front','blue');
   assert.equal(s.duration,6);assert.deepEqual(s.captionRows,[{text:caption,startSec:0,endSec:6}]);
   for(const [subject,name] of [['bottle','Bottle cap / Bottle cap'],['bottle','Bottle label / Bottle label'],['box','Box tape / Box tape front']]){
    const l=owned(s,subject).find(l=>l.vectorGraphic!.paths.some(p=>p.name===name))!;
    assert.ok(l&&!l.semanticVisualObject?.sourceColor?.pathIds.includes(l.vectorGraphic!.paths.find(p=>p.name===name)!.pathId!));
   }
  }
  const before=owned(x.raw,'bottle').flatMap(e=>e.vectorGraphic!.paths),after=owned(x.scene,'bottle').flatMap(e=>e.vectorGraphic!.paths);
  assert.deepEqual(before.map(shape),after.map(shape));assert.equal(x.animated,0);
 }
});
test('same canonical noun instances own different source colors through actual Auto and retain two groups',()=>{
 const caption='A red box lies beside a blue box.',x=actual(caption);
 for(const s of [x.scene,x.auto]){
  proof(s,'box',caption.indexOf('box'),'Box shell / Box front','red');
  proof(s,'box',caption.lastIndexOf('box'),'Box shell / Box front','blue');
  assert.equal(new Set(owned(s,'box').map(e=>e.semanticVisualObject!.groupId)).size,2);
 }
 // Explicit user-selected look still controls appearance, not overridden
 // by the automatic constraint (source paint itself remains editable).
 const film=applyPulseFilmStyle([x.scene],'silver-screen').scenes[0];
 const original=owned(x.scene,'box').find(e=>e.vectorGraphic!.paths.some(p=>p.name==='Box shell / Box front'))!;
 const styled=film.elements.find(e=>e.id===original.id)!;
 assert.notDeepEqual(styled.vectorGraphic!.paths,original.vectorGraphic!.paths);
});
test('existing car and bicycle accents remain native and new exact color surface contact preserves hardware',()=>{
 const c='A yellow bicycle waits next to a black car.',x=actual(c);
 proof(x.auto,'bicycle',c.indexOf('bicycle'),'Body / frame','yellow');
 proof(x.auto,'car',c.indexOf('car'),'Car body','black');
 const m='A green lock is fixed to a white door.',attached=actual(m);
 proof(attached.auto,'lock',m.indexOf('lock'),'Lock body / Lock body','green');
 proof(attached.auto,'door',m.indexOf('door'),'Door body / House door','white');
 assert.ok(owned(attached.scene,'door').some(e=>e.vectorGraphic!.paths.some(p=>p.name==='Door knob / Door knob')));
 assert.equal(attached.animated,0);
});
test('negation, unknown material, manual group and multi-row adjective leakage do not manufacture source paint',()=>{
 for(const caption of ['A wooden box lies beside a metal wrench.','A bottle stands beside a box.','A red box is not beside a blue box.']){
  const x=actual(caption);
  assert.ok(!x.scene.elements.some(e=>e.semanticVisualObject?.sourceColor),caption);
 }
 const caption='A red box lies beside a blue box.',raw=actual(caption).raw;
 const first=owned(raw,'box').find(e=>e.semanticVisualObject?.sourceIndex===caption.indexOf('box'))!;
 const locked={...raw,elements:raw.elements.map(e=>e.id===first.id?{...e,locked:true}:e)};
 const out=applyPulseSourceAttributes(locked);
 assert.ok(!owned(out,'box').filter(e=>e.semanticVisualObject!.groupId===first.semanticVisualObject!.groupId).some(e=>e.semanticVisualObject?.sourceColor));
 const split={...raw,captionRows:[{text:'A red',startSec:0,endSec:1},{text:'box lies beside a blue box.',startSec:1,endSec:6}]};
 const timed=applyPulseSourceAttributes(split);
 assert.ok(!owned(timed,'box').filter(e=>e.semanticVisualObject!.sourceIndex===caption.indexOf('box')).some(e=>e.semanticVisualObject?.sourceColor));
 proof(timed,'box',caption.lastIndexOf('box'),'Box shell / Box front','blue');
});
test('tentative explicitly separated list owns its own color, compound materials cannot become colored subjects',()=>{
 const caption='A red ball and a blue bottle.',x=actual(caption);
 proof(x.auto,'ball',caption.indexOf('ball'),'Ball body / Play ball','red');
 proof(x.auto,'bottle',caption.indexOf('bottle'),'Bottle body / Bottle body','blue');
 const unknown=actual('A red paper cup lies beside a blue box.');
 assert.ok(!owned(unknown.scene,'paper').some(e=>e.semanticVisualObject?.sourceColor));
});
