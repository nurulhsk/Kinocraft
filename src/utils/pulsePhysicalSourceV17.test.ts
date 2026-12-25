import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {planSourceBoundContext,composeSourceBoundContext} from './sourceBoundContextComposition';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applySemanticMotion} from './semanticObjectMotion';
import type {Scene} from '../types/studio';
const texts=['Gravity pulls a stone toward the ground','The rock will not fall','A cart rolls to the right','Earth orbits the sun','The moon is bright','The river dries because the rain stops'];
const fixture=(caption:string,i=0):Scene=>({id:'physical-'+i,title:'fixture',caption,duration:5,captionWindow:{startSec:0,endSec:5},captionRows:[{text:caption,startSec:0,endSec:5}],backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const names=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.vectorGraphic).flatMap(e=>e.vectorGraphic!.paths.map(p=>p.name));
test('real PulseCut execution chooses source-grounded physical objects without generic placeholders',()=>{
 const input=texts.map(fixture),r=executePulsePlan([input,getBuiltInAssetCatalog(),[],[],'16:9'],false,undefined,true);
 const out=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(out.quality.ok,true,out.quality.issues.join(';'));
 const [force,still,cart,orbit,moon,river]=out.scenes;
 for(const s of [force,still])assert.ok(names(s).includes('stone irregular silhouette'),JSON.stringify(s.elements.filter(e=>!e.hidden).map(e=>e.label)));
 assert.ok(names(force).includes('downward force arrowhead'));
 assert.ok(names(force).includes('simple load-bearing ground'));
 assert.ok(!names(still).includes('downward force arrowhead'));
 assert.ok(names(cart).includes('Cart / wooden bed'));
 assert.equal(names(cart).filter(n=>n==='Wheel / tyre').length,2);
 assert.ok(!names(cart).some(n=>/^(?:Bullock|Driver|Hay|Sack|Hill|Sky)\b/.test(n)));
 assert.ok(names(orbit).includes('Globe'));assert.ok(names(orbit).some(n=>n.startsWith('Globe / continent')));
 assert.ok(names(orbit).includes('Sun disc / disc'));
 assert.ok(!names(orbit).some(n=>/Stand|axis rod|axis knob|Meridian ring|Ground shadow|Cloud \/|Sun ray/.test(n)));
 assert.ok(names(moon).includes('Moon lunar disc'));assert.ok(names(moon).some(n=>n.startsWith('crater rim')));
 assert.ok(!names(moon).some(n=>/jupiter|gas giant|planet ring/i.test(n)));
 assert.ok(names(river).includes('exposed sediment channel'));assert.ok(names(river).includes('exposed channel cracks'));
 assert.ok(!names(river).some(n=>/boat|rain drop|river water surface/i.test(n)));
 assert.equal(out.scenes.map(s=>s.caption).join('|'),texts.join('|'));
 assert.deepEqual(out.scenes.map(s=>s.duration),input.map(s=>s.duration));
});
test('negative physical claim never animates fall and no unrelated actors enter',()=>{
 const s=fixture(texts[1]);
 const composed=composeSourceBoundContext(s,'16:9',0);assert.ok(composed);
 const out=applySemanticMotion(finalizeSemanticVoiceover([composed],[{text:s.caption,startSec:0,endSec:5}]))[0];
 const rock=out.elements.find(e=>e.label==='PulseCut context · rock'&&!e.hidden);assert.ok(rock);
 assert.equal(rock.semanticVisualAnchor?.role,'subject');
 assert.ok(!rock.motionTracks?.y?.length);
 assert.ok(out.elements.filter(e=>!e.hidden).every(e=>!e.label.includes('force')&&!e.label.includes('negation')));
});
test('literal recognized local-language objects and motion are grounded, metaphors and nonphysical carts are not',()=>{
 for(const t of ['পাথরটি পড়বে না','एक पत्थर नहीं गिरेगा','ঠেলাগাড়িটি ডান দিকে চলছে','ठेला दाईं ओर चलता है','পৃথিবী সূর্যের চারদিকে ঘোরে','पृथ्वी सूर्य के चारों ओर घूमती है','চাঁদটি উজ্জ্বল','चाँद चमक रहा है','নদী শুকিয়ে যায় কারণ বৃষ্টি থামে','नदी सूखती है क्योंकि बारिश रुकती है']){
  assert.equal(planSourceBoundContext(t)?.kind,'physical',t);
  const out=composeSourceBoundContext(fixture(t),'9:16',0);assert.ok(out,t);assert.ok(out!.elements.every(e=>e.x>=0&&e.y>=0&&e.x+e.width<=100.01&&e.y+e.height<=100.01));
 }
 for(const t of ['Rock star falls','A stone wall falls','Rock the boat','Add to cart','A shopping cart is moving','Bullock cart rolls','The Sun orbits Earth','Earth does not orbit the Sun','Earth orbits the Sun and Mars','Imagine Earth orbits the sun','A globe stands on the desk','The Moon is bright like a lamp','The river flows because rain starts','The river does not dry because it rains']){
  assert.notEqual(planSourceBoundContext(t)?.kind,'physical',t);
 }
});
test('authored visuals remain untouched and independent native objects are editable',()=>{
 const seeded=fixture(texts[3]);seeded.elements=[{id:'manual',label:'my own image',type:'shape',shapeKind:'rect',x:1,y:1,width:10,height:10,color:'#000',fontSize:12,opacity:1,animation:'none',delay:0,zIndex:20,manualAdded:true}];
 const out=composeSourceBoundContext(seeded,'16:9',0)!;
 assert.deepEqual(out.elements.find(e=>e.id==='manual'),seeded.elements[0]);
 const generated=out.elements.filter(e=>e.id!=='manual');assert.ok(generated.length>=3);assert.ok(new Set(generated.map(e=>e.id)).size===generated.length);
});
test('actual editable SVG layers rasterize visible, separately placed physical subjects in both orientations',async()=>{
 const {default:sharp}=await import('sharp');
 for(const aspect of ['16:9','9:16'] as const)for(const [i,text] of texts.entries()){
  const scene=composeSourceBoundContext(fixture(text,i),aspect,0)!;
  const layers=scene.elements.filter(e=>!e.hidden&&e.imageUrl?.startsWith('data:image/svg+xml'));
  assert.ok(layers.length);
  for(const e of layers){
   const svg=Buffer.from(decodeURIComponent(e.imageUrl!.split(',')[1]));
   const raw=await sharp(svg).resize(128,128,{fit:'fill'}).ensureAlpha().raw().toBuffer();
   assert.ok(Array.from(raw).some((v,j)=>j%4===3&&v>40),e.label+' native geometry must paint actual pixels');
  }
 }
});
