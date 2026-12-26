import {test} from 'node:test';
import {executePulsePlan} from './pulseExecution';
import type {Scene,LibraryAsset} from '../types/studio';
import assert from 'node:assert/strict';
import {planNaturalLandscape} from './vectorNaturalLandscape';
import {planEnvironmentalScene,environmentalSceneElements} from './vectorEnvironmentalScene';
import {directPulseVectorScene,pulseVectorSceneElements,directPulseVectorGraphic} from './pulseVectorForgeProducer';
import {generateOfflineVectorFromPrompt} from './vectorPromptPlanner';
import {planOpenVectorComposition} from './vectorOpenComposition';
import {naturalPlacementModel} from './vectorNaturalPlacementWeights';
import {rankNaturalPlacement} from './vectorNaturalPlacement';
const english='A coastal village at sunrise. Two whitewashed cottages on the left bank. A red-and-white lighthouse on the right headland. Two wooden fishing boats on the blue sea. Layered mountains in the distance, a golden sun upper-right and ivory clouds upper-left. Foreground rocks and green reeds.';
const bengali='সূর্যাস্তের পাহাড়ি গ্রামের দৃশ্য। বাম তীরে দুটি বাড়ি। ডান তীরে একটি সেতু, নদী ও গাছ। আকাশে সোনালি সূর্য ডানে। বাঁয়ে মেঘ। সামনে পাথর ও ঘাস।';
const hindi='पहाड़ी गाँव का परिदृश्य। बाईं ओर दो घर। दाईं ओर एक पुल। नीली नदी और चीड़ के पेड़। ऊपर दाएं सुनहरा सूरज, बाईं ओर बादल। सामने चट्टान और घास।';
for(const [name,prompt] of [['English',english],['Bengali',bengali],['Hindi',hindi]])test('held-out natural '+name+' scene has real independent grounded components',()=>{
 const r=planNaturalLandscape(prompt,16/9);assert.ok(r);
 assert.equal(r.fidelity.status,'grounded',JSON.stringify(r.fidelity));assert.equal(r.fidelity.actual.house,2);
 assert.ok(r.fidelity.placements?.some(p=>p.modelVersion===6));assert.ok(r.fidelity.placements!.filter(p=>['house','boat','lighthouse','tree'].includes(p.role)).every(p=>p.support>=2/3));
 assert.ok(r.fidelity.attributes?.every(a=>a.matched));
 const scene=directPulseVectorScene({caption:prompt,durationSec:5});assert.ok(scene?.environment?.fidelity);
 const native=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},name,0);
 assert.equal(native.length,r.layers.length);
 assert.equal(new Set(native.map(e=>e.id)).size,native.length);
 assert.ok(native.every(e=>e.vectorGraphic&&e.vectorGraphic.paths.every(p=>p.pathId)));
 assert.equal(native.filter(x=>x.label.includes(' / house / ')).length,2);
 const moved=structuredClone(native),house=moved.find(x=>x.label.endsWith('house / 1'))!;house.width*=1.1;house.x+=2;
 assert.equal(native.filter((x,i)=>JSON.stringify(x)!==JSON.stringify(moved[i])).length,1);
 const manual=generateOfflineVectorFromPrompt(prompt);assert.equal(manual.graphic.title,'Natural landscape');
});
test('literal repeated noun mentions do not multiply object instance count',()=>{
 const r=planNaturalLandscape(english+' The sea laps against rocks. The cottages remain on the bank. Boats gently drift.',16/9)!;
 assert.equal(r.fidelity.actual.house,2);assert.equal(r.fidelity.actual.boat,2);
});
test('partial or unsupported detailed scene does not generate unrelated stock graphic',()=>{
 const p=english+' A standing astronaut watches the sea.';
 const scene=planNaturalLandscape(p,16/9)!;assert.equal(scene.fidelity.status,'partial');
 assert.equal(directPulseVectorScene({caption:p,durationSec:5}),null);
 assert.equal(directPulseVectorGraphic({caption:p,durationSec:5}),null);
 assert.throws(()=>generateOfflineVectorFromPrompt(p),/Natural scene incomplete/);
});
test('trained first-party ranking and hard safety are separate',()=>{
 assert.equal(naturalPlacementModel.metrics.heldout.count,6);
 assert.equal(naturalPlacementModel.metrics.heldout.learned,6);
 const winner=rankNaturalPlacement([{x:0,y:0,width:.2,height:.2,eligible:false,features:[1,1,1,1,1]},{x:.1,y:.1,width:.1,height:.1,eligible:true,features:[1,1,.2,.4,.7]},{x:.3,y:.2,width:.1,height:.1,eligible:true,features:[1,1,.9,.9,.9]}]);
 assert.equal(winner?.chosen.x,.3);
});
test('open structural grammar does not claim that abstract ring and petals constitute a recognizable observatory',()=>{
 const r=planOpenVectorComposition('A solar botanical observatory composed of a gold metal ring named rim; blue glass disc named lens inside rim; six green organic radial petals named leaves around rim; lighting: upper-right');
 assert.ok(r.ok);assert.equal(r.semanticFidelity.status,'partial');assert.ok(r.semanticFidelity.issues[0].includes('telescope'));
 assert.equal(r.semanticFidelity.visualRecognition,'not-assessed');
});

test('actual PulseCut long natural prompt uses independent native scene path without network',()=>{
 const caption=english+' The framing should remain clean and uncluttered, with a coherent foreground and distant background. Keep the subject layers separately editable, use atmospheric perspective and restrained flat-color shading. The image should have a simple documentary composition with realistic relative scale, clear silhouettes and natural scene grounding. Keep the full scene readable and avoid any typography or decorative border.';
 assert.ok(caption.length>500);
 const scene:Scene={id:'natural-fixture',title:'Natural',caption,duration:8,captionWindow:{startSec:0,endSec:8},backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]};
 const asset:LibraryAsset={id:'Abstract',name:'Abstract',category:'Visuals',industry:'Education',tags:['Abstract'],description:'',elementTemplate:{type:'pattern-visual',patternKind:'wave-mesh',label:'Abstract',width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}};
 const original=JSON.stringify(scene),old=globalThis.fetch;globalThis.fetch=()=>{throw Error('Unexpected network');};
 try{
   const r=executePulsePlan([[scene],[asset],[],[],'16:9'],false,undefined,true);
   const native=r.scenes[0].elements.filter(e=>!e.hidden&&e.vectorGraphic&&e.label.startsWith('Vector Forge /'));
   assert.equal(JSON.stringify(scene),original);assert.equal(r.scenes[0].caption,caption);
   assert.ok(native.length>=20);assert.ok(native.every(e=>!e.fullBleed));assert.equal(native.filter(e=>e.label.includes(' / house / ')).length,2);
   assert.ok(native.some(e=>e.label.includes('lighthouse')));
 }finally{globalThis.fetch=old;}
});

test('crowded cottage-and-pine bank finds all requested grounded independent trees without weakening contact or side constraints',()=>{
 const text='A detailed vector landscape illustration at sunset, aspect ratio 3:2. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 for(const aspect of [1,1.5,16/9]){
  const r=planNaturalLandscape(text,aspect)!;
  assert.equal(r.fidelity.status,'grounded',JSON.stringify(r.fidelity.issues));
  assert.equal(r.fidelity.actual.tree,4);assert.equal(r.fidelity.actual.house,3);
  const trees=r.layers.filter(l=>l.role==='tree');assert.equal(trees.length,4);
  assert.equal(new Set(trees.map(l=>l.id)).size,4);
  const positions=r.fidelity.placements!.filter(p=>p.role==='tree');
  assert.equal(positions.length,4);
  assert.ok(positions.every(p=>p.support===1&&p.contactPoints.length===17&&p.chosen.x+p.chosen.width/2>.5));
  assert.equal(new Set(positions.map(p=>JSON.stringify(p.chosen))).size,4);
  assert.ok(r.fidelity.physical!.every(p=>p.pass));
 }
 const graphic=generateOfflineVectorFromPrompt(text);assert.equal(graphic.graphic.title,'Natural landscape');
 const sun=graphic.graphic.paths.find(p=>/circular sun/.test(p.name))!;
 const xs=sun.nodes.map(n=>n.x),ys=sun.nodes.map(n=>n.y);
 assert.ok(Math.abs((Math.max(...xs)-Math.min(...xs))/(Math.max(...ys)-Math.min(...ys))-1)<.01);
 const y=graphic.graphic.paths.flatMap(p=>p.nodes.map(n=>n.y));assert.ok(Math.min(...y)>=166&&Math.max(...y)<=834);
});
