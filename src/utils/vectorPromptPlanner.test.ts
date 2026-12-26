import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineVectorFromPrompt,planVectorPrompt,vectorLayerCount,parseVectorCompositionPlan,critiqueVectorScene,depthToneColor} from './vectorPromptPlanner';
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
 // 'unicorn' alone now draws through the VectorForge brain (2026-12-24);
 // mixed/unsupported prompts still throw rather than substitute.
 for(const prompt of ['camera on a beach','clock without hands','rocket with unicorn','blue red camera','plant on a white background'])assert.throws(()=>generateOfflineVectorFromPrompt(prompt));
 assert.ok(generateOfflineVectorFromPrompt('unicorn').graphic.paths.length>=15);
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
 assert.ok(g.paths.length<=512);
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
 // Union budget is 512: rocket+camera (87 paths) and elephant+camera now fit.
 assert.ok(generateOfflineVectorFromPrompt('a red rocket next to a teal camera').graphic.paths.length>80);
 assert.throws(()=>generateOfflineVectorFromPrompt(Array(16).fill('elephant').join(', ')),/supports up to eight objects|512 editable path limit/);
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
 for(const prompt of ['a tree with unicorn','a ship','a desktop computer','a house with a car','a smartphone without screen','a red blue tree'])
  assert.throws(()=>generateOfflineVectorFromPrompt(prompt),Error,prompt);
});
test('composes two new families within the path budget',()=>{
 const g=generateOfflineVectorFromPrompt('a green tree next to a red house').graphic;
 assert.equal(g.groups?.length,2);
 assert.ok(g.paths.length<=512);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj1-')&&p.name.includes('Canopy')));
 assert.ok(g.paths.some(p=>p.pathId?.startsWith('obj2-')&&p.name.includes('Roof')));
 assert.deepEqual(g,generateOfflineVectorFromPrompt('a green tree next to a red house').graphic);
 assert.ok(generateOfflineVectorFromPrompt('an elephant next to a camera').graphic.paths.length<=512);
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
 for(const prompt of ['a farm with unicorn','a brain without folds','a key and a trophy and a shield and a river and a farm and a house and a tree and a sun and a bridge'])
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
 // VectorForge brain round: unicorn is drawn by the illustration brain now;
 // a truly unknown subject still declines honestly.
 assert.ok(planVectorScenePrompt('a unicorn and a house by the sea').subjects.length>=2);
 assert.throws(()=>planVectorScenePrompt('a dragon and a house by the sea'));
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
 assert.ok(quality.maxGraphicPaths<=512&&quality.totalPaths<=300);
 const broken=assessVectorSceneQuality({
  backgroundGraphic:compileVectorForgeDirection(plan.background.direction).graphic,
  subjects:[{subject:'boat',graphic:compileVectorForgeDirection(plan.subjects[0].direction).graphic,slot:{x:90,y:90,width:40,height:40}}]});
 assert.equal(broken.ok,false);
});

// ---- Planner union: main's capabilities alongside the 105 families ----
const paintOf=(g:ReturnType<typeof generateOfflineVectorFromPrompt>['graphic'],id:string)=>{
 const path=g.paths.find(p=>p.pathId===id)!;
 return JSON.stringify({fill:path.fill,stroke:path.stroke,paintStack:path.paintStack,gradient:path.gradient});
};
test('union: three and four objects retain distinct editable groups and IDs',()=>{
 const three=generateOfflineVectorFromPrompt('a red rocket, a blue camera and a green plant').graphic;
 assert.equal(three.groups?.length,3);assert.ok(three.paths.length<=512);
 assert.equal(new Set(three.paths.map(p=>p.pathId)).size,three.paths.length);
 const four=generateOfflineVectorFromPrompt('a red rocket, a blue camera, a green plant and a yellow bulb').graphic;
 assert.equal(four.groups?.length,4);assert.ok(four.paths.length<=512);
 assert.equal(new Set(four.paths.map(p=>p.pathId)).size,four.paths.length);
 for(let i=1;i<=4;i++)assert.ok(four.groups?.find(group=>group.id==='object-'+i)?.members.every(id=>id.startsWith('obj'+i+'-')));
 assert.equal(generateOfflineVectorFromPrompt('camera and rocket').graphic.groups?.length,2);
});
test('union: independent named part colors preserve unrelated geometry',()=>{
 const plain=generateOfflineVectorFromPrompt('a teal camera').graphic;
 const colored=generateOfflineVectorFromPrompt('a teal camera with gold lens').graphic;
 assert.equal(colored.paths.length,plain.paths.length);
 assert.deepEqual(colored.paths.map(p=>p.nodes),plain.paths.map(p=>p.nodes));
 assert.ok(paintOf(colored,'lens-glass').includes('#c7a05b'));
 assert.ok(vectorSvg(colored).includes('#c7a05b'));
 assert.ok(paintOf(generateOfflineVectorFromPrompt('a red rocket with #18aabb flame').graphic,'flame-outer').includes('#18aabb'));
 assert.ok(paintOf(generateOfflineVectorFromPrompt('a green plant with blue pot').graphic,'pot-body').includes('#4379c8'));
 assert.ok(paintOf(generateOfflineVectorFromPrompt('a blue clock with purple hour hand').graphic,'hour').includes('#8c61b7'));
 assert.equal(generateOfflineVectorFromPrompt('a gold light bulb with red filament').graphic.paths.find(p=>p.pathId==='filament')!.stroke,'#c84b54');
 assert.ok(paintOf(generateOfflineVectorFromPrompt('a blue satellite with orange solar panels').graphic,'left-cells').includes('#da8946'));
 const scene=generateOfflineVectorFromPrompt('a teal camera with gold lens next to a red rocket with blue flame').graphic;
 assert.ok(paintOf(scene,'obj1-lens-glass').includes('#c7a05b'));
 assert.ok(paintOf(scene,'obj2-flame-outer').includes('#4379c8'));
 for(const prompt of ['a red rocket with blue flame and green flame','a teal camera with blue unicorn','a blue red camera'])
  assert.throws(()=>generateOfflineVectorFromPrompt(prompt));
});
test('union: clock time, leaf count and lens size drive real geometry',()=>{
 const g=generateOfflineVectorFromPrompt('a blue clock showing 3:30:15').graphic;
 const angle=(id:string)=>{const n=g.paths.find(p=>p.pathId===id)!.nodes;
  const x=(n[1].x+n[2].x)/2-500,y=(n[1].y+n[2].y)/2-500;
  return (Math.atan2(x,-y)*180/Math.PI+360)%360;};
 assert.ok(Math.abs(angle('hour')-105.125)<1e-7);
 assert.ok(Math.abs(angle('minute')-181.5)<1e-7);
 assert.ok(Math.abs(angle('second')-90)<1e-7);
 assert.throws(()=>generateOfflineVectorFromPrompt('clock showing 25:00'));
 for(const count of [3,5,7,9]){
  const plant=generateOfflineVectorFromPrompt('a green plant with '+count+' leaves').graphic;
  assert.equal(plant.paths.filter(p=>p.pathId?.startsWith('leaf-')).length,count);
  assert.equal(plant.paths.filter(p=>p.pathId?.startsWith('vein-')).length,count);
 }
 assert.throws(()=>generateOfflineVectorFromPrompt('plant with 20 leaves'));
 const standard=generateOfflineVectorFromPrompt('teal camera').graphic;
 const span=(x:typeof standard)=>{const p=x.paths.find(p=>p.pathId==='lens-mount')!;
  return Math.max(...p.nodes.map(n=>n.x))-Math.min(...p.nodes.map(n=>n.x));};
 const small=generateOfflineVectorFromPrompt('teal camera with compact lens').graphic;
 const large=generateOfflineVectorFromPrompt('teal camera with large lens').graphic;
 assert.ok(Math.abs(span(small)/span(standard)-.8)<1e-7);
 assert.ok(Math.abs(span(large)/span(standard)-1.1)<1e-7);
 assert.deepEqual(small.paths.find(p=>p.pathId==='body'),standard.paths.find(p=>p.pathId==='body'));
 assert.throws(()=>generateOfflineVectorFromPrompt('camera with compact lens and large lens'));
 const scene=generateOfflineVectorFromPrompt('a teal camera with large lens next to a green plant with 9 leaves').graphic;
 assert.equal(scene.groups?.length,2);
 assert.equal(scene.paths.filter(p=>p.pathId?.startsWith('obj2-leaf-')).length,9);
});
test('union: 105 families still work beside main subjects',()=>{
 for(const prompt of ['elephant','a farmer','camera and elephant'])
  assert.ok(generateOfflineVectorFromPrompt(prompt).graphic.paths.length>=20,prompt);
});

test('detailed natural-language prompt composes prompt-only, no scene guidance',()=>{
 const prompt='A detailed vector landscape at sunset. A turquoise river flows between rocky banks. A suspension bridge crosses the scene. Cottages with crimson roofs among pine trees. A huge cream sun, turquoise clouds and teal mountains, coral grasses and reeds, reflections in calm water, flat vector illustration with clean organic shapes and cinematic composition.';
 const result=generateOfflineVectorFromPrompt(prompt);
 assert.ok(result.graphic.paths.length>80);
 assert.ok(result.graphic.paths.some(p=>/bridge/i.test(p.name)));
 assert.ok(result.graphic.paths.some(p=>/house|cottage/i.test(p.name)));
});

test('detailed prompt is staged by depth and position hint, not an icon grid',()=>{
 const prompt='A detailed vector landscape illustration at sunset. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 const g=generateOfflineVectorFromPrompt(prompt).graphic;
 const names=g.paths.map(p=>p.name).join('|');
 assert.match(names,/Background Sky \/ sky plane/);assert.match(names,/Mountain \d+ \/ atmospheric ridge/);
 assert.match(names,/Land \d+ \/ left foreground rock bank/);assert.doesNotMatch(names,/coral reef/i);
 const sun=g.paths.find(p=>/Sun \d+ \/ circular sun/.test(p.name))!;
 const centre=(p:typeof sun,axis:'x'|'y')=>(Math.min(...p.nodes.map(n=>n[axis]))+Math.max(...p.nodes.map(n=>n[axis])))/2;
 assert.ok(centre(sun,'x')<450&&centre(sun,'y')<450);
 const roof=g.paths.find(p=>/front pitched roof$/.test(p.name))!;
 const grass=g.paths.find(p=>/wild grass tuft blade 1$/.test(p.name))!;
 assert.ok(centre(roof,'x')>550&&centre(grass,'y')>centre(roof,'y'));
 const bridge=g.paths.find(p=>/bridge span \/ pedestrian deck$/.test(p.name))!;
 assert.ok(centre(bridge,'x')<550);
});

test('prompt aspect ratio composes staged scene inside that frame band',()=>{
 const prompt='A detailed vector landscape illustration at sunset, aspect ratio 3:2. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 const g=generateOfflineVectorFromPrompt(prompt).graphic;
 const ys=g.paths.flatMap(p=>p.nodes.map(n=>n.y));
 assert.ok(Math.min(...ys)>=160&&Math.max(...ys)<=840,`scene band ${Math.min(...ys)}..${Math.max(...ys)}`);
});

test('composition plan parsing and scene critique',()=>{
 const plan=parseVectorCompositionPlan([{correction:{subjects:[{subject:'Sun',x:0.2,y:0.25,scale:1.4,depth:'sky'},{subject:'bad',x:'no'}]}}]);
 assert.equal(plan?.subjects.length,1);assert.equal(plan?.subjects[0]?.subject,'sun');
 const prompt='A detailed vector landscape illustration at sunset, aspect ratio 3:2. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 const g=generateOfflineVectorFromPrompt(prompt,plan).graphic;
 const critique=critiqueVectorScene(g);
 assert.ok(!critique.issues.includes('sun not circular'),critique.issues.join(','));
});

test('model plan preserves cluster offsets and anchorage critique passes',()=>{
 const prompt='A detailed vector landscape illustration at sunset, aspect ratio 3:2. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 const plan=parseVectorCompositionPlan({subjects:[{subject:'house',x:0.75,y:0.55,scale:1,depth:'mid'}]});
 const g=generateOfflineVectorFromPrompt(prompt,plan).graphic;
 const roofs=g.paths.filter(p=>/^House \d+ \/ cottage \/ front pitched roof$/i.test(p.name));
 assert.ok(roofs.length>=3,'cluster roofs '+roofs.length);
 const centres=new Set(roofs.map(p=>Math.round(p.nodes.reduce((a,n)=>a+n.x,0)/p.nodes.length/20)));
 assert.ok(centres.size>=3,'cluster instances must not stack on planned centre');
 const issues=critiqueVectorScene(g).issues.join(',');
 assert.doesNotMatch(issues,/chimney floating|pier not reaching/);
});

test('atmospheric depth grading separates far and foreground values',()=>{
 const lum=(h:string)=>{const n=parseInt(h.slice(1),16);return 0.299*(n>>16)+0.587*((n>>8)&255)+0.114*(n&255);};
 assert.ok(lum(depthToneColor('#587d8c','far'))>lum('#587d8c'));
 assert.ok(lum(depthToneColor('#d94f52','foreground'))<lum('#d94f52'));
 assert.equal(depthToneColor('#d94f52','mid'),'#d94f52');
 assert.equal(depthToneColor('none','far'),'none');
});

test('quality gate guards richness floor, not only excess',()=>{
 const prompt='A detailed vector landscape illustration at sunset, aspect ratio 3:2. A turquoise river flows toward the foreground. A suspension bridge crosses the middle-left. Cottages with crimson roofs stand to the right among pine trees. A huge cream sun dominates the upper-left sky. Turquoise cumulus clouds rise across the upper-right background. Mountain silhouettes create depth. Coral-red wild grasses and reeds frame the foreground, with reflections in the water.';
 const g=generateOfflineVectorFromPrompt(prompt).graphic;
 const issues=critiqueVectorScene(g).issues.join(',');
 assert.doesNotMatch(issues,/sparse foreground|no dark framing|detail too sparse|cluster too small/,issues);
 // A thinned scene (foreground/detail stripped) must fail the gate.
 const thin={paths:g.paths.filter(p=>!/foreground|^Plant \d+ \//i.test(p.name))};
 assert.match(critiqueVectorScene(thin).issues.join(','),/sparse|thin|framing/);
 const noFrame={paths:g.paths.filter(p=>!/foreground rock bank$/i.test(p.name))};
 assert.match(critiqueVectorScene(noFrame).issues.join(','),/no dark framing/);
 const distorted={paths:g.paths.map(p=>/circular sun$/.test(p.name)?{...p,nodes:p.nodes.map(n=>({...n,x:n.x*1.4}))}:p)};
 assert.match(critiqueVectorScene(distorted).issues.join(','),/sun not circular/);
});

test('round 5: multi-word 105 subject names accept their own words',()=>{
 // "hot air balloon" used to reject its own detail words hot, air.
 for(const prompt of ['a hot air balloon','hot-air balloon','a windmill','a double helix','elephants','a thatched hut','an auto rickshaw','a sand timer','balance scales','a bank vault','forest fire','cracked earth','a parliament building','a market crash','a speech balloon']){
  const g=generateOfflineVectorFromPrompt(prompt).graphic;
  assert.ok(g.paths.length>=10,prompt);
 }
 assert.match(generateOfflineVectorFromPrompt('a hot air balloon').graphic.title,/Balloon/);
 // Unsupported detail still fails honestly; nothing is substituted.
 assert.throws(()=>generateOfflineVectorFromPrompt('a hot air balloon with a dragon'));
 assert.throws(()=>generateOfflineVectorFromPrompt('a dragon'));
});
