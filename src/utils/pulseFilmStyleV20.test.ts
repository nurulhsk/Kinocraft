import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {applyPulseFilmStyle,choosePulseFilmLook,normalizePulseFilmStyle,PULSE_FILM_STYLES} from './pulseFilmStyle';
import {directPulseVectorScene,pulseVectorSceneElements} from './pulseVectorForgeProducer';
import {validateVectorGraphic} from './vectorForge';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {composeSourceBoundContext} from './sourceBoundContextComposition';
import type {CanvasElement,Scene} from '../types/studio';
const caption='The villagers gather by a bridge across a river.';
const make=(text=caption):Scene=>{
 const p=directPulseVectorScene({caption:text,durationSec:4,staging:'balanced'})!;
 assert.ok(p?.quality.ok);
 return {id:'bridge',title:'Test',caption:text, duration:4,backgroundType:'solid',backgroundColor:'#346857',transition:'cut',captionWindow:{startSec:.2,endSec:3.8},captionRows:[{text,startSec:.2,endSec:3.8}],elements:pulseVectorSceneElements(p,{x:0,y:0,width:100,height:100},'bridge',0)};
};
const svg=(e:CanvasElement)=>decodeURIComponent(e.imageUrl!.split(',').slice(1).join(','));
test('classic is identity-safe; malformed and old project preferences remain original',()=>{
 const s=make();assert.equal(normalizePulseFilmStyle('unknown'),'classic');
 const styled=applyPulseFilmStyle([s],'classic');assert.equal(styled.scenes[0],s);assert.equal(styled.styledLayers,0);
});
test('auto chooses coherent, explainable multilingual style and restrained treatment for a tie',()=>{
 assert.equal(choosePulseFilmLook([{caption:'The river runs along the forest.'},{caption:'Birds fly above the ocean.'}],'auto').look,'field-journal');
 assert.equal(choosePulseFilmLook([{caption:'পরমাণু ও কক্ষপথের বিজ্ঞান'}],'auto').look,'technical-sheet');
 assert.equal(choosePulseFilmLook([{caption:'प्राचीन इतिहास और साम्राज्य'}],'auto').look,'archival-print');
 assert.equal(choosePulseFilmLook([{caption:'A forest and a circuit.'}],'auto').look,'ink-outline');
 assert.equal(choosePulseFilmLook([{caption:'The next day.'}],'auto').look,'ink-outline');
});
test('every explicit style generates a distinct real SVG pixel result; same geometry, timing, source and unique editable layers',async()=>{
 const s=make();const before=JSON.stringify(s);
 const hashes=new Set<string>();
 for(const style of PULSE_FILM_STYLES.filter(s=>s.id!=='classic'&&s.id!=='auto'&&!s.id.startsWith('reference-'))){
  const result=applyPulseFilmStyle([s],style.id),out=result.scenes[0];
  assert.ok(result.styledLayers>0,style.id);assert.equal(out.filmStyle,style.id);
  assert.equal(out.caption,s.caption);assert.equal(out.duration,s.duration);assert.equal(out.captionWindow,s.captionWindow);assert.equal(out.captionRows,s.captionRows);
  assert.deepEqual(out.elements.map(e=>[e.id,e.label,e.x,e.y,e.width,e.height,e.motionTracks,e.delay,e.animation,e.semanticVisualObject,e.semanticVisualTiming,e.diagramFit]),s.elements.map(e=>[e.id,e.label,e.x,e.y,e.width,e.height,e.motionTracks,e.delay,e.animation,e.semanticVisualObject,e.semanticVisualTiming,e.diagramFit]));
  for(const e of out.elements.filter(e=>e.vectorGraphic)){
   validateVectorGraphic(e.vectorGraphic);
   if(e.diagramFit==='fill')assert.match(svg(e),/preserveAspectRatio="none"/);
  }
  const e=out.elements.find(e=>e.label==='Vector Forge / Bridge deck')!;
  const raw=await sharp(Buffer.from(svg(e))).resize(177,17,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  hashes.add(raw.toString('base64'));
  assert.equal(applyPulseFilmStyle([out],style.id).scenes[0],out);
 }
 assert.equal(hashes.size,7);assert.equal(JSON.stringify(s),before);
});
test('manual, locked, imported layers and data charts remain untouched',()=>{
 const s=make();
 const e=s.elements.find(e=>e.vectorGraphic)!;
 const external={...e,id:'other-owner',label:'Imported photo'};
 const locked={...e,id:s.id+'-locked',locked:true};
 const manual={...e,id:s.id+'-manual',manualFields:['color']};
 const withOverrides={...s,elements:[...s.elements,external,locked,manual]};
 const result=applyPulseFilmStyle([withOverrides],'ink-outline').scenes[0];
 assert.equal(result.elements.at(-3),external);assert.equal(result.elements.at(-2),locked);assert.equal(result.elements.at(-1),manual);
 assert.equal(result.backgroundColor,s.backgroundColor);
 const chart={...e,id:s.id+'-chart',type:'chart' as const,label:'Data chart'};
 const withChart={...s,elements:[...s.elements,chart]};
 assert.equal(applyPulseFilmStyle([withChart],'silver-screen').scenes[0],withChart);
});
test('actual source-bound gravity composition retains caption timing and vector fill geometry',()=>{
 const s:Scene={id:'gravity',title:'Gravity',caption:'Gravity pulls a stone toward the ground.',duration:4,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]};
 const compiled=composeSourceBoundContext(s,'9:16',0)!;assert.ok(compiled);
 const styled=applyPulseFilmStyle([compiled],'technical-sheet').scenes[0];
 assert.equal(styled.elements.length,compiled.elements.length);assert.equal(styled.caption,compiled.caption);
 assertGeneratedScenes([styled],4,[]);
 assert.ok(styled.elements.some(e=>e.vectorGraphic&&e.imageUrl?.includes('preserveAspectRatio')));
});
import {PULSE_FILM_CATALOG,FILM_REFERENCE_COUNT} from './pulseFilmCatalog';
import {createHash} from 'node:crypto';
test('all 99 source-inspired catalog entries render actual native style treatments with honest requirements',async()=>{
 assert.equal(FILM_REFERENCE_COUNT,99);
 assert.equal(new Set(PULSE_FILM_CATALOG.map(s=>s.id)).size,99);
 assert.equal(new Set(PULSE_FILM_CATALOG.map(s=>s.category)).size,15);
 const s=make(),hashes=new Set<string>();let textures=0;
 for(const style of PULSE_FILM_CATALOG){
  const result=applyPulseFilmStyle([s],style.id),out=result.scenes[0];
  assert.ok(result.styledLayers>0,style.label);assert.equal(out.filmStyle,style.id);
  assert.equal(out.caption,s.caption);assert.equal(out.captionRows,s.captionRows);
  assert.deepEqual(out.elements.map(e=>[e.id,e.motionTracks,e.delay,e.diagramFit]),s.elements.map(e=>[e.id,e.motionTracks,e.delay,e.diagramFit]));
  const sky=out.elements.find(e=>e.label==='Vector Forge / Background sky')!;
  const deck=out.elements.find(e=>e.label==='Vector Forge / Bridge deck')!;
  assert.ok(sky&&deck);
  for(const e of [sky,deck]){
   validateVectorGraphic(e.vectorGraphic!);
   assert.match(svg(e),/preserveAspectRatio="none"/);
   if(svg(e).includes('<pattern '))textures++;
  }
  const a=await sharp(Buffer.from(svg(sky))).resize(320,180,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  const b=await sharp(Buffer.from(svg(deck))).resize(177,17,{fit:'fill'}).ensureAlpha().raw().toBuffer();
  hashes.add(createHash('sha256').update(a).update(b).digest('hex'));
  if(style.requirement!=='native')assert.match(style.description,/needs suitable source material/);
 }
 assert.equal(hashes.size,99,'every listed treatment must differ in real rendered pixels on the fixture');
 assert.ok(textures>20,'real native vector pattern fills should be visible');
});
test('specific technique chooses matching native reference; text motion uses existing TypeMotion engine',()=>{
 const s=make();
 assert.equal(choosePulseFilmLook([{caption:'A blueprint of the water system.'}],'auto').look,'reference-blueprint');
 assert.equal(choosePulseFilmLook([{caption:'A chalkboard explains a calculation.'}],'auto').look,'reference-chalkboard');
 const title:CanvasElement={id:s.id+'-heading',label:'Opening title',type:'heading',text:'A river flows',x:7,y:5,width:45,height:10,color:'#ffffff',fontSize:30,opacity:1,animation:'none',delay:.2,zIndex:500};
 const input={...s,elements:[...s.elements,title]};
 const output=applyPulseFilmStyle([input],'reference-swiss-motion-graphics').scenes[0];
 const heading=output.elements.at(-1)!;
 assert.equal(heading.typeMotion?.effect,'slide');
 assert.equal(heading.text,title.text);assert.equal(heading.delay,title.delay);assert.equal(heading.x,title.x);
});
test('film look directs existing native entrance for a standalone visual, never source-gated or linked objects',()=>{
 const s=make();
 const source=s.elements.find(e=>e.vectorGraphic)!;
 const isolated:CanvasElement={...source,id:s.id+'-standalone',label:'Editorial standalone visual',width:30,height:30,fullBleed:false,diagramFit:undefined,animation:'fade',animDuration:.45,delay:.4,clipWindow:{start:.4,end:3.4},semanticVisualAnchor:undefined,semanticVisualTiming:undefined,semanticVisualObject:undefined,motionTracks:undefined,physicsMotion:undefined,depthMotion:undefined,layerLink:undefined,loopAnimation:'none'};
 const input={...s,elements:[isolated]};
 const result=applyPulseFilmStyle([input],'reference-pop-art').scenes[0].elements[0];
 assert.equal(result.animation,'pop');assert.equal(result.delay,.4);assert.deepEqual(result.clipWindow,isolated.clipWindow);
 const linked={...isolated,semanticVisualAnchor:{sourceText:'bridge',role:'subject' as const}};
 assert.equal(applyPulseFilmStyle([{...s,elements:[linked]}],'reference-pop-art').scenes[0].elements[0].animation,'fade');
});
import {filmStyleSourceStatus} from './pulseFilmStyle';
test('footage/measurement/3D references advertise source requirements rather than claiming evidence',()=>{
 const s=make();
 for(const style of ['reference-lidar-survey','reference-glass-product-render','reference-caption-news','reference-transit-map'] as const)assert.equal(filmStyleSourceStatus([s],style).ready,false);
 assert.equal(filmStyleSourceStatus([s],'reference-watercolor-brush').ready,true);
});

import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applySemanticMotion} from './semanticObjectMotion';
const fixture=(caption:string,i=0):Scene=>({id:'autofilm-hotfix-'+i,title:'fixture',caption,duration:4,captionWindow:{startSec:.1,endSec:3.8},captionRows:[{text:caption,startSec:.1,endSec:3.8}],backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const native=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.vectorGraphic&&e.imageUrl);
async function pixels(e:CanvasElement){
 const w=Math.max(8,Math.round(e.width*3.2)),h=Math.max(8,Math.round(e.height*1.8));
 return createHash('sha256').update(await sharp(Buffer.from(svg(e))).resize(w,h,{fit:'fill'}).ensureAlpha().raw().toBuffer()).digest('hex');
}
const preserve=(s:Scene)=>s.elements.map(e=>({id:e.id,box:[e.x,e.y,e.width,e.height],delay:e.delay,window:e.clipWindow,motion:e.motionTracks,
  group:e.semanticVisualObject,anchor:e.semanticVisualAnchor,timing:e.semanticVisualTiming,diagramFit:e.diagramFit,nodes:e.vectorGraphic?.paths.map(p=>p.nodes)}));
test('ordinary mixed narration uses source-grounded final native scene data, real distinct paint and preserved source clock',async()=>{
 const captions=['A boat floats on the river near a forest.','Gravity pulls a stone toward the ground.','The next day.'];
 const inputs=captions.map(fixture);
 const cues=captions.map((text,i)=>({text,startSec:i*4+.1,endSec:i*4+3.8}));
 const r=executePulsePlan([inputs,getBuiltInAssetCatalog(),[],[],'16:9'],false,undefined,true);
 const edited=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(edited.quality.ok,true,edited.quality.issues.join(';'));
 const before=applySemanticMotion(finalizeSemanticVoiceover(edited.scenes,cues));
 const auto=applyPulseFilmStyle(before,'auto');
 assert.ok(auto.styledLayers>0);assert.notEqual(auto.decision.look,'classic');
 assert.equal(auto.scenes[0].filmStyle,'reference-watercolor-brush');
 assert.equal(auto.scenes[1].filmStyle,'reference-colored-pencil-science-illustration');
 assert.equal(auto.scenes[2].filmStyle,auto.decision.look);
 assert.match(auto.decision.sceneLooks![0].reason,/grounded visual cue/);
 assert.match(auto.decision.sceneLooks![1].reason,/grounded visual cue/);
 assert.ok(auto.scenes.slice(0,2).some(s=>native(s).some(e=>svg(e).includes('<pattern '))),'actual native catalog texture is rendered');
 for(let i=0;i<before.length;i++){
  const a=before[i],b=auto.scenes[i];
  assert.equal(b.caption,a.caption);assert.equal(b.duration,a.duration);assert.deepEqual(b.captionRows,a.captionRows);
  assert.deepEqual(preserve(b),preserve(a));
  const changed=native(a).filter(e=>b.elements.find(f=>f.id===e.id)?.imageUrl!==e.imageUrl);
  assert.ok(changed.length, a.caption);
  const candidate=changed.find(e=>e.width>8&&e.height>6)??changed[0];
  const after=b.elements.find(e=>e.id===candidate.id)!;
  assert.notEqual(await pixels(candidate),await pixels(after),a.caption+' actual raster differs');
 }
 assert.deepEqual(applyPulseFilmStyle(before,'auto'),auto,'automatic decision and actual styling deterministic');
 assert.equal(applyPulseFilmStyle(auto.scenes,'auto').styledLayers,0,'already-directed scene is idempotent');
});
test('ordinary no-domain and tied narration no longer silently uses Original; actual unknown native artwork is styled',async()=>{
 const src=composeSourceBoundContext(fixture('The rock will not fall.'),'16:9',0)!;
 assert.ok(src);const auto=applyPulseFilmStyle([src],'auto');
 assert.equal(auto.decision.look,'ink-outline');assert.ok(auto.styledLayers>0);
 assert.match(auto.decision.reason,/Auto/);
 const e=src.elements.find(e=>e.label==='PulseCut context · rock')!;
 assert.notEqual(await pixels(e),await pixels(auto.scenes[0].elements.find(f=>f.id===e.id)!));
 assert.equal(choosePulseFilmLook([{caption:'The next day.'}],'auto').look,'ink-outline');
 assert.equal(choosePulseFilmLook([{caption:'A forest and a circuit.'}],'auto').look,'ink-outline');
 assert.equal(applyPulseFilmStyle([src],'classic').scenes[0],src);
});
test('actual Bengali and Hindi native source direction works without aesthetic keywords and never mutates factual/hand-edited layers',async()=>{
 const texts=['পৃথিবী সূর্যের চারদিকে ঘোরে।','गुरुत्वाकर्षण पत्थर को ज़मीन की ओर खींचता है।','নদী শুকিয়ে যায় কারণ বৃষ্টি থামে।'];
 const original=texts.map((c,i)=>composeSourceBoundContext(fixture(c,i),'9:16',i)!);
 assert.ok(original.every(Boolean));
 const result=applyPulseFilmStyle(original,'auto');
 assert.equal(result.scenes[0].filmStyle,'reference-colored-pencil-science-illustration');assert.equal(result.scenes[1].filmStyle,'reference-colored-pencil-science-illustration');
 assert.equal(result.scenes[2].filmStyle,'reference-watercolor-brush');
 for(let i=0;i<original.length;i++){
  const a=original[i],b=result.scenes[i];
  assert.equal(a.caption,b.caption);assert.deepEqual(preserve(a),preserve(b));
  const changed=native(a).find(e=>b.elements.find(f=>f.id===e.id)?.imageUrl!==e.imageUrl);
  assert.ok(changed);assert.notEqual(await pixels(changed),await pixels(b.elements.find(f=>f.id===changed.id)!));
 }
 const one=original[0],e=one.elements.find(e=>e.vectorGraphic)!;
 const manual={...e,id:one.id+'-agent-edited',agentEdited:true};
 const chart={...e,id:one.id+'-chart',type:'chart' as const,label:'Literal chart'};
 assert.equal(applyPulseFilmStyle([{...one,elements:[...one.elements,manual]}],'auto').scenes[0].elements.at(-1),manual);
 const protectedScene={...one,elements:[...one.elements,chart]};
 assert.equal(applyPulseFilmStyle([protectedScene],'auto').scenes[0],protectedScene);
});

import {directOceanDepthScene} from './oceanDepthDirector';
test('Auto native dark-face texture has readable light accents and preserves explicit catalog recipe and source geometry',async()=>{
 const source=directOceanDepthScene(fixture('Everything down here makes its own light.'),{kind:'glowfish',depthM:1000,continued:false},'16:9',0);
 const auto=applyPulseFilmStyle([source],'auto').scenes[0];
 assert.equal(auto.filmStyle,'reference-firefly-pointillism');
 const manual=applyPulseFilmStyle([source],'reference-firefly-pointillism').scenes[0];
 const patterns=(s:Scene)=>s.elements.flatMap(e=>e.vectorGraphic?.paths.flatMap(p=>p.paintStack?.filter(x=>x.kind==='pattern')??[])??[]);
 const automatic=patterns(auto),explicit=patterns(manual);
 assert.ok(automatic.some(p=>p.pattern.foreground==='#d5e0e6'&&(p.opacity??0)>=.23));
 assert.ok(automatic.some(p=>p.pattern.foreground==='#26323a'));
 assert.ok(explicit.every(p=>p.pattern.foreground==='#292b36'&&(p.opacity??0)<.2));
 assert.deepEqual(preserve(source),preserve(auto));
 const a=auto.elements.find(e=>e.label.includes('bioluminescent sea creature'))!;
 const b=manual.elements.find(e=>e.id===a.id)!;
 assert.notEqual(await pixels(a),await pixels(b));
 // An actual generated background gradient receives a second native
 // pattern paint only in Auto; the source gradient itself remains paint.
 const dark=source.elements.find(e=>e.label.includes('bioluminescent sea creature'))!;
 const index=dark.vectorGraphic!.paths.findIndex(p=>p.name==='ventral body shading');
 assert.ok(index>=0);
 const grad={from:'#061627',to:'#12334a',angle:90};
 const changed={...dark,vectorGraphic:{...dark.vectorGraphic!,paths:dark.vectorGraphic!.paths.map((p,i)=>i===index?{...p,fill:'#061627',gradient:grad}:p)}};
 const testScene={...source,elements:source.elements.map(e=>e.id===dark.id?changed:e)};
 const adaptive=applyPulseFilmStyle([testScene],'auto').scenes[0].elements.find(e=>e.id===dark.id)!;
 const graded=applyPulseFilmStyle([testScene],'reference-firefly-pointillism').scenes[0].elements.find(e=>e.id===dark.id)!;
 const route=adaptive.vectorGraphic!.paths[index];
 assert.ok(route.paintStack?.some(p=>p.kind==='pattern'),'broad dark gradient gains real native texture');
 const gradientPaint=route.paintStack!.find(p=>p.kind==='gradient')!;
 assert.deepEqual(gradientPaint.gradient,graded.vectorGraphic!.paths[index].gradient);
});
