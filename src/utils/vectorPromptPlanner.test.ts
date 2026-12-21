import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineVectorFromPrompt,planVectorPrompt,vectorLayerCount} from './vectorPromptPlanner';
import {vectorSvg} from './vectorForge';
import {transformVectorPath} from './vectorTransform';
const inputs=['A polished vintage teal camera with rounded metal body and layered optical lens, transparent background, no text','A red rocket with flame and porthole','A green potted plant with ceramic pot','A modern blue wall clock with hands and markers'];
for(const prompt of inputs)test('offline plain prompt: '+prompt,()=>{
 const direction=planVectorPrompt(prompt),result=generateOfflineVectorFromPrompt(prompt);
 assert.ok(result.graphic.paths.length>=15);assert.equal(new Set(result.graphic.paths.map(p=>p.pathId)).size,result.graphic.paths.length);
 assert.equal(result.graphic.description,prompt);assert.deepEqual(result,generateOfflineVectorFromPrompt(prompt));
 assert.ok(vectorSvg(result.graphic).includes('<path'));
 for(let i=0;i<result.graphic.paths.length;i++){
  const moved=transformVectorPath(result.graphic,i,{kind:'translate',x:1,y:1});
  assert.equal(moved.ok,true);
  if(moved.ok)for(let j=0;j<result.graphic.paths.length;j++)if(j!==i)assert.equal(moved.graphic.paths[j],result.graphic.paths[j]);
 }
 assert.ok(direction.requirements?.parts.length);
});
test('semantic colors and shadow toggle affect geometry/paint',()=>{
 const red=generateOfflineVectorFromPrompt('red rocket'),blue=generateOfflineVectorFromPrompt('blue rocket without shadow');
 assert.notEqual(vectorSvg(red.graphic),vectorSvg(blue.graphic));
 assert.ok(red.graphic.paths.some(p=>p.pathId==='ground-shadow'));
 assert.ok(!blue.graphic.paths.some(p=>p.pathId==='ground-shadow'));
});
test('unsupported subject and qualifiers cannot pass as good-looking substitutes',()=>{
 for(const prompt of ['unicorn','camera and rocket','camera on a beach','clock without hands','rocket with unicorn','blue red camera','plant on a white background'])assert.throws(()=>generateOfflineVectorFromPrompt(prompt));
});

test('new subjects are drawn from plain prompts with native editable parts',()=>{
 for(const p of ['a gold light bulb','a blue satellite with solar panels and antenna']){
  const g=generateOfflineVectorFromPrompt(p).graphic;
  assert.ok(g.paths.length>=14);
  assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
  assert.ok(vectorSvg(g).includes('<path'));
 }
});
const center=(g:ReturnType<typeof generateOfflineVectorFromPrompt>['graphic'],id:string)=>{
 const group=g.groups!.find(group=>group.id===id)!;
 const points=g.paths.filter(p=>group.members.includes(p.pathId!)).flatMap(p=>p.nodes);
 return [(Math.min(...points.map(p=>p.x))+Math.max(...points.map(p=>p.x)))/2,(Math.min(...points.map(p=>p.y))+Math.max(...points.map(p=>p.y)))/2];
};
test('composes two objects with independent palette, identity, geometry and groups',()=>{
 const prompt='A gold light bulb to the left of a blue satellite';
 const g=generateOfflineVectorFromPrompt(prompt).graphic;
 assert.equal(g.groups?.length,2);
 assert.ok(g.paths.length<=80);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
 assert.ok(center(g,'object-1')[0]<center(g,'object-2')[0]);
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj1-')&&p.name.includes('Bulb glass')));
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj2-')&&p.name.includes('Solar panel')));
 assert.equal(g.description,prompt);
 assert.deepEqual(g,generateOfflineVectorFromPrompt(prompt).graphic);
});
test('respects right, above, below, and repeated subject instances',()=>{
 for(const [relation,axis,sign] of [['to the right of',0,1],['above',1,-1],['below',1,1],['next to',0,-1]] as const){
  const g=generateOfflineVectorFromPrompt('a gold light bulb '+relation+' a blue satellite').graphic;
  assert.equal(Math.sign(center(g,'object-1')[axis]-center(g,'object-2')[axis]),sign);
 }
 const g=generateOfflineVectorFromPrompt('a gold light bulb and a purple light bulb').graphic;
 assert.equal(g.groups?.length,2);
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj2-')));
});
test('never discards paths to force an over-budget scene',()=>{
 assert.throws(()=>generateOfflineVectorFromPrompt('a red rocket next to a teal camera'),/80 editable path limit/);
 assert.throws(()=>generateOfflineVectorFromPrompt('a gold light bulb left of a blue satellite above a plant'));
});

const newFamilies:[string,string][]=[
 ['person','Head'],['tree','Canopy'],['mountain','Mountain'],['ocean wave','Wave'],['sun','Sun disc'],
 ['rain cloud','Cloud'],['city skyline','Building'],['house','Roof'],['bridge','Tower'],['factory','Factory building'],
 ['car','Car body'],['train','Train body'],['sailboat','Sail'],['airplane','Fuselage'],['book','Book cover'],
 ['smartphone','Screen'],['laptop','Screen'],['coin','Coin'],['bar chart','Bar'],['heart','Heart'],
 ['globe','Globe'],['gear','Gear tooth']
];
for(const [subject,part] of newFamilies)test('offline family: '+subject,()=>{
 const prompt='a '+subject,direction=planVectorPrompt(prompt),result=generateOfflineVectorFromPrompt(prompt);
 assert.ok(result.graphic.paths.length>=20&&result.graphic.paths.length<=50,result.graphic.paths.length+' paths');
 assert.ok(vectorLayerCount(result.graphic)>=28,'flat detail layers '+vectorLayerCount(result.graphic)); // Phase 9 flat: detail/part layers, no volumetric grading paints
 assert.ok((result.graphic.groups?.length??0)>=2,'named layer groups');
 assert.equal(new Set(result.graphic.paths.map(p=>p.pathId)).size,result.graphic.paths.length);
 assert.deepEqual(result,generateOfflineVectorFromPrompt(prompt));
 assert.ok(vectorSvg(result.graphic).includes('<path'));
 assert.ok((direction.requirements?.parts.length??0)>=2);
 for(const required of direction.requirements!.parts)
  assert.ok(result.graphic.paths.some(p=>p.name===required.name||p.name.startsWith(required.name+' / ')),required.name);
 assert.ok(result.graphic.paths.some(p=>p.name===part||p.name.startsWith(part+' / ')));
 assert.notEqual(vectorSvg(result.graphic),vectorSvg(generateOfflineVectorFromPrompt('a purple '+subject).graphic));
 for(const i of [0,Math.floor(result.graphic.paths.length/2),result.graphic.paths.length-1]){
  const moved=transformVectorPath(result.graphic,i,{kind:'translate',x:1,y:1});
  assert.equal(moved.ok,true);
  if(moved.ok)for(let j=0;j<result.graphic.paths.length;j++)if(j!==i)assert.equal(moved.graphic.paths[j],result.graphic.paths[j]);
 }
});
test('new family shadow toggle and detailed natural prompts',()=>{
 const tree=generateOfflineVectorFromPrompt('a green tree with trunk and leaves and fruit').graphic;
 const bare=generateOfflineVectorFromPrompt('a green tree without shadow').graphic;
 assert.ok(tree.paths.some(p=>p.pathId==='ground-shadow'));
 assert.ok(!bare.paths.some(p=>p.pathId==='ground-shadow'));
 for(const p of ['a person standing and smiling','a mountain with snowcap and pine trees','a suspension bridge with cables and towers over a river','a heart with pulse and medical badge','a modern city skyline with buildings and windows'])
  assert.ok(generateOfflineVectorFromPrompt(p).graphic.paths.length>=14,p);
});
test('new family synonyms do not swallow neighbouring subjects',()=>{
 assert.equal(generateOfflineVectorFromPrompt('a houseplant').graphic.title,'Plant illustration');
 assert.equal(generateOfflineVectorFromPrompt('a house').graphic.title,'House illustration');
 assert.equal(generateOfflineVectorFromPrompt('a plane').graphic.title,'Airplane illustration');
 assert.equal(generateOfflineVectorFromPrompt('a car').graphic.title,'Car illustration');
 assert.equal(generateOfflineVectorFromPrompt('a camera').graphic.title,'Camera illustration');
});
test('new families keep honest rejection of unsupported prompts',()=>{
 for(const prompt of ['a tree with unicorn','a cloud','a ship','a desktop computer','a house with a car','a smartphone without screen','a red blue tree'])
  assert.throws(()=>generateOfflineVectorFromPrompt(prompt),Error,prompt);
});
test('composes two new families within the path budget',()=>{
 const g=generateOfflineVectorFromPrompt('a green tree next to a red house').graphic;
 assert.equal(g.groups?.length,2);
 assert.ok(g.paths.length<=80);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj1-')&&p.name.includes('Canopy')));
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj2-')&&p.name.includes('Roof')));
 assert.deepEqual(g,generateOfflineVectorFromPrompt('a green tree next to a red house').graphic);
 assert.throws(()=>generateOfflineVectorFromPrompt('an elephant next to a camera'),/80 editable path limit/);
});

const phase3Families:[string,string][]=[
 ['farm','Barn'],['brain','Brain'],['shield','Shield'],['speech bubble','Speech bubble'],
 ['map pin','Map pin'],['magnifying glass','Lens rim'],['key','Key bow'],['trophy','Trophy cup'],['river','River']
];
for(const [subject,part] of phase3Families)test('phase3 family: '+subject,()=>{
 const prompt='a '+subject,direction=planVectorPrompt(prompt),result=generateOfflineVectorFromPrompt(prompt);
 assert.ok(result.graphic.paths.length>=20&&result.graphic.paths.length<=50,result.graphic.paths.length+' paths');
 assert.ok(vectorLayerCount(result.graphic)>=28,'flat detail layers '+vectorLayerCount(result.graphic)); // Phase 9 flat: detail/part layers, no volumetric grading paints
 assert.ok((result.graphic.groups?.length??0)>=2,'named layer groups');
 assert.equal(new Set(result.graphic.paths.map(p=>p.pathId)).size,result.graphic.paths.length);
 assert.deepEqual(result,generateOfflineVectorFromPrompt(prompt));
 assert.ok((direction.requirements?.parts.length??0)>=2);
 for(const required of direction.requirements!.parts)
  assert.ok(result.graphic.paths.some(p=>p.name===required.name||p.name.startsWith(required.name+' / ')),required.name);
 assert.ok(result.graphic.paths.some(p=>p.name===part||p.name.startsWith(part+' / ')));
 assert.notEqual(vectorSvg(result.graphic),vectorSvg(generateOfflineVectorFromPrompt('a purple '+subject).graphic));
});
test('phase3 families keep honest rejection and bridge-over-river still works',()=>{
 for(const prompt of ['a farm with unicorn','a brain without folds','a key and a trophy and a shield and a river and a farm'])
  assert.throws(()=>generateOfflineVectorFromPrompt(prompt),Error,prompt);
 assert.equal(generateOfflineVectorFromPrompt('a suspension bridge with cables and towers over a river').graphic.title,'Bridge illustration');
});

import {planVectorBackground,planVectorScenePrompt,composeVectorScenePlan,applyVectorSceneVariant,assessVectorSceneQuality} from './vectorPromptPlanner';
import {compileVectorForgeDirection} from './vectorDirectedDrawing';
test('scene backgrounds compile within budget for every kind and variant',()=>{
 for(const kind of ['sky','sea','city','night','field','space'] as const)
  for(const variant of ['day','night','sunset','monsoon','festive','minimal'] as const){
   const direction=planVectorBackground(kind,variant);
   const graphic=compileVectorForgeDirection(direction).graphic;
   assert.ok(graphic.paths.length>=12&&graphic.paths.length<=36,kind+'/'+variant+' '+graphic.paths.length);
   assert.equal(new Set(graphic.paths.map(p=>p.pathId)).size,graphic.paths.length);
  }
});
test('single prompt stages a composed scene with background, slots and variant',()=>{
 const plan=planVectorScenePrompt('a boat and a house by the sea at sunset');
 assert.equal(plan.background.kind,'sea');
 assert.equal(plan.variant,'sunset');
 assert.deepEqual(plan.subjects.map(s=>s.subject),['boat','house']);
 for(const subject of plan.subjects){
  assert.ok(subject.slot.width>=8&&subject.slot.height>=8);
  assert.ok(subject.slot.x>=0&&subject.slot.x+subject.slot.width<=102);
 }
 assert.deepEqual(plan,planVectorScenePrompt('a boat and a house by the sea at sunset'));
 const counted=planVectorScenePrompt('two trees and a car in the city at night');
 assert.deepEqual(counted.subjects.map(s=>s.subject),['tree','tree','car']);
 assert.equal(counted.background.kind,'city');
 assert.equal(counted.variant,'night');
 assert.throws(()=>planVectorScenePrompt('a unicorn and a house by the sea')); // Phase 5: elephant supported, unicorn still honest decline
});
test('variant recolour is deterministic, coherent and geometry-preserving',()=>{
 const graphic=generateOfflineVectorFromPrompt('a red house').graphic;
 for(const variant of ['night','sunset','monsoon','festive','minimal'] as const){
  const recoloured=applyVectorSceneVariant(graphic,variant);
  assert.deepEqual(recoloured,applyVectorSceneVariant(graphic,variant));
  assert.notEqual(vectorSvg(recoloured),vectorSvg(graphic));
  assert.deepEqual(recoloured.paths.map(p=>p.nodes),graphic.paths.map(p=>p.nodes));
  assert.deepEqual(recoloured.paths.map(p=>p.name),graphic.paths.map(p=>p.name));
 }
 assert.equal(applyVectorSceneVariant(graphic,'day'),graphic);
});
test('scene quality self-check passes composed scenes and flags broken ones',()=>{
 const plan=composeVectorScenePlan({
  subjects:[{subject:'boat',prompt:'a boat'},{subject:'house',prompt:'a house'},{subject:'rain cloud',prompt:'a rain cloud'}],
  background:'sea',variant:'monsoon'});
 const quality=assessVectorSceneQuality({
  backgroundGraphic:compileVectorForgeDirection(plan.background.direction).graphic,
  subjects:plan.subjects.map(s=>({subject:s.subject,graphic:applyVectorSceneVariant(compileVectorForgeDirection(s.direction).graphic,'monsoon'),slot:s.slot}))});
 assert.equal(quality.ok,true,quality.issues.join('; '));
 assert.ok(quality.maxGraphicPaths<=80&&quality.totalPaths<=300);
 const broken=assessVectorSceneQuality({
  backgroundGraphic:compileVectorForgeDirection(plan.background.direction).graphic,
  subjects:[{subject:'boat',graphic:compileVectorForgeDirection(plan.subjects[0].direction).graphic,slot:{x:90,y:90,width:40,height:40}}]});
 assert.equal(broken.ok,false);
});
