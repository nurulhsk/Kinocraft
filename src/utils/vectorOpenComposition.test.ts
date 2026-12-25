import test from 'node:test';
import assert from 'node:assert/strict';
import {planOpenVectorComposition,critiqueOpenVectorDirection} from './vectorOpenComposition';
import {planVectorPrompt,generateOfflineVectorFromPrompt} from './vectorPromptPlanner';
import {vectorSvg} from './vectorForge';
import {critiqueVectorForgeBrain,vectorForgeBrainSubject} from './vectorForgeBrain';
import {planEnvironmentalScene,critiqueEnvironmentalScene,environmentalSceneElements} from './vectorEnvironmentalScene';
import {directPulseVectorGraphic,directPulseVectorScene,pulseVectorSceneElements,pulseVectorForgeElements} from './pulseVectorForgeProducer';
const examples=[
'A river laboratory composed of a teal vessel named core; two gold panels named wings on either side of core; blue dome above core',
'A botanical chronometer composed of a gold ring named rim; blue disc inside rim; two coral petals named ornaments on either side of rim',
'A kinetic conservatory composed of a navy terrace named base; mint dome above base; gold spire above dome; teal ribbon below base',
];
for(const p of examples)test('novel structural composition '+p.split(' composed')[0],()=>{
 const outcome=planOpenVectorComposition(p);
 if(!outcome.ok)throw Error(outcome.reason);
 assert.equal(outcome.ok,true);
 assert.deepEqual(critiqueOpenVectorDirection(outcome.blueprint,outcome.direction),[]);
 if(p.includes('disc inside rim')){const disc=outcome.blueprint.parts.find(x=>x.form==='disc')!;assert.equal(disc.relation,'inside');assert.equal(disc.count,1);}
 if(p.includes('two gold panels')){const panel=outcome.blueprint.parts.find(x=>x.form==='panel')!;assert.equal(panel.relation,'either-side');assert.equal(panel.count,2);}
 const doc=generateOfflineVectorFromPrompt(p);
 assert.equal(doc.graphic.title,outcome.blueprint.title);
 assert.ok(doc.graphic.paths.length>=15);
 assert.equal(new Set(doc.graphic.paths.map(x=>x.pathId)).size,doc.graphic.paths.length);
 assert.ok((doc.graphic.groups?.length??0)>=3);
 const production=directPulseVectorGraphic({caption:p,durationSec:5});
 assert.ok(production);
 assert.equal(production.manifest.length,outcome.direction.parts?.length);
 const native=pulseVectorForgeElements(production,{x:5,y:5,width:90,height:90},'novel',0);
 assert.equal(native.length,outcome.direction.parts?.length);
 assert.ok(native.every(x=>x.vectorGraphic&&x.imageUrl?.startsWith('data:image/svg+xml')));
});
test('bad open structural instruction abstains instead of silently choosing a known part',()=>{
 const p='A mysterious device composed of a blue dome; an unknown form above dome';
 assert.equal(planOpenVectorComposition(p).ok,false);
 assert.throws(()=>planVectorPrompt(p));
 assert.equal(directPulseVectorGraphic({caption:p,durationSec:4}),null);
 assert.equal(directPulseVectorScene({caption:p,durationSec:4}),null);
});
test('independent critic rejects hidden or absent requested geometry',()=>{
 const result=planOpenVectorComposition(examples[0]);
 assert.ok(result.ok);
 const direction=structuredClone(result.direction);
 const path=direction.commands.find(c=>c.kind==='path');
 assert.ok(path?.kind==='path');
 path.path.appearance={opacity:0};
 assert.ok(critiqueOpenVectorDirection(result.blueprint,direction).some(x=>/Invisible/i.test(x)));
 const empty={version:1 as const,title:'empty',commands:Array.from({length:7},(_,i)=>({kind:'path' as const,path:{name:'invisible '+i,nodes:[{x:500,y:880},{x:500,y:880}],closed:false,fill:'none',stroke:'none',width:0}}))};
 assert.equal(critiqueVectorForgeBrain(empty).ok,false);
});
const village='A village landscape: two houses, three trees, green land, a river and a canal at sunset';
test('native producer composes each named environmental object into separate editable scene layers',()=>{
 const direct=planEnvironmentalScene(village);
 assert.ok(direct);
 assert.deepEqual(direct.issues,[]);
 assert.deepEqual(direct.expected,{land:1,river:1,canal:1,house:2,tree:3,sky:1});
 const scene=directPulseVectorScene({caption:village,durationSec:6});
 assert.ok(scene?.environment);
 const native=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},'scene',0);
 assert.equal(native.length,9);
 assert.equal(new Set(native.map(x=>x.id)).size,9);
 assert.ok(native.every(e=>e.vectorGraphic&&e.vectorGraphic.paths.every(p=>p.pathId)&&e.imageUrl===('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vectorSvg(e.vectorGraphic)))));
 const prior=structuredClone(native);
 const moved=structuredClone(native);
 const house=moved.find(e=>/house \/ 1$/.test(e.label))!;
 house.width*=1.2;house.height*=1.2;house.x-=2;
 assert.equal(moved.filter((e,i)=>JSON.stringify(e)!==JSON.stringify(prior[i])).length,1);
 const hidden=structuredClone(direct);const asset=hidden.assets.find(a=>a.kind==='tree')!;
 for(const p of asset.graphic.paths)p.appearance={opacity:0};
 assert.ok(critiqueEnvironmentalScene(hidden).length>0);
 assert.throws(()=>environmentalSceneElements(hidden,{x:0,y:0,width:100,height:100},'scene',0));
});
test('explicit counts cannot silently take a preceding noun count or drop excess objects',()=>{
 const multi=planEnvironmentalScene('A rural village: দুই বাড়ি, ৩ গাছ, নদী ও জমি');
 assert.ok(multi);assert.equal(multi.expected.house,2);assert.equal(multi.expected.tree,3);assert.equal(multi.expected.river,1);
 const excess=planEnvironmentalScene('A village with 7 houses, two trees and a river');
 assert.ok(excess?.issues.length);assert.equal(excess.expected.house,7);
});
test('ordinary legacy catalog subject remains available',()=>{
 const legacy=generateOfflineVectorFromPrompt('A happy dog with a red collar');
 assert.ok(legacy.graphic.paths.length>=7);
 // Exact old planner already rejected this structural ambiguity. Don't replace it with a stock drawing.
 assert.throws(()=>generateOfflineVectorFromPrompt('A camera made of metal'),/Unsupported prompt detail/);
});

test('environmental scene keeps the narratively requested farmer as independent editable foreground',()=>{
 const scene=directPulseVectorScene({caption:'A farmer in a village landscape beside a river, house, land and tree',durationSec:6});
 assert.ok(scene?.environment);
 const native=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},'farmer-scene',0);
 assert.equal(native.filter(e=>/Vector Forge \/ Environment|Vector Forge \/ Background \/ Sky/.test(e.label)).length,5);
 assert.ok(native.some(e=>e.label==='Vector Forge / Head'));
 assert.ok(native.some(e=>e.label==='Vector Forge / Torso'));
 assert.ok(native.every(e=>e.vectorGraphic&&e.imageUrl?.startsWith('data:image/svg+xml')));
});
