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
test('auto chooses coherent, explainable multilingual style and abstains on a tie',()=>{
 assert.equal(choosePulseFilmLook([{caption:'The river runs along the forest.'},{caption:'Birds fly above the ocean.'}],'auto').look,'field-journal');
 assert.equal(choosePulseFilmLook([{caption:'পরমাণু ও কক্ষপথের বিজ্ঞান'}],'auto').look,'technical-sheet');
 assert.equal(choosePulseFilmLook([{caption:'प्राचीन इतिहास और साम्राज्य'}],'auto').look,'archival-print');
 assert.equal(choosePulseFilmLook([{caption:'A forest and a circuit.'}],'auto').look,'classic');
 assert.equal(choosePulseFilmLook([{caption:'The next day.'}],'auto').look,'classic');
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
