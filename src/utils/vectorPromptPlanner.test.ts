import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateOfflineVectorFromPrompt,planVectorPrompt} from './vectorPromptPlanner';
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
 for(const prompt of ['elephant','camera and elephant','camera, rocket and elephant','camera on a beach','clock without hands','rocket with unicorn','blue red camera','plant on a white background'])assert.throws(()=>generateOfflineVectorFromPrompt(prompt));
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
 assert.ok(g.paths.length<=128);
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
test('larger two-object scenes preserve all editable paths',()=>{
 const g=generateOfflineVectorFromPrompt('a red rocket next to a teal camera').graphic;
 assert.ok(g.paths.length>40&&g.paths.length<=128);
 assert.equal(g.groups?.length,2);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
});
test('three objects retain distinct editable groups and IDs',()=>{
 const prompt='a red rocket, a blue camera and a green plant';
 const g=generateOfflineVectorFromPrompt(prompt).graphic;
 assert.equal(g.groups?.length,3);
 assert.equal(g.description,prompt);
 assert.ok(g.paths.length<=128);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
 for(let i=1;i<=3;i++)assert.ok(g.groups?.find(group=>group.id==='object-'+i)?.members.length);
 assert.deepEqual(g,generateOfflineVectorFromPrompt(prompt).graphic);
});
test('four objects retain independent editable groups',()=>{
 const g=generateOfflineVectorFromPrompt('a red rocket, a blue camera, a green plant and a yellow bulb').graphic;
 assert.equal(g.groups?.length,4);
 assert.ok(g.paths.length<=128);
 assert.equal(new Set(g.paths.map(p=>p.pathId)).size,g.paths.length);
 for(let i=1;i<=4;i++)assert.ok(g.groups?.find(group=>group.id==='object-'+i)?.members.every(id=>id.startsWith('obj'+i+'-')));
});
test('rejects unsupported chained spatial grammar instead of silently dropping an object',()=>{
 assert.throws(()=>generateOfflineVectorFromPrompt('a gold light bulb left of a blue satellite above a plant'));
});

test('plain paired supported subjects remain editable rather than being rejected for the obsolete 40-path limit',()=>{
 const g=generateOfflineVectorFromPrompt('camera and rocket').graphic;
 assert.equal(g.groups?.length,2);assert.ok(g.paths.length>40&&g.paths.length<=128);
});

test('independent named part colors preserve all unrelated path geometry and paints',()=>{
 const plain=generateOfflineVectorFromPrompt('a teal camera').graphic;
 const colored=generateOfflineVectorFromPrompt('a teal camera with gold lens').graphic;
 assert.equal(colored.paths.length,plain.paths.length);
 assert.deepEqual(colored.paths.map(p=>p.nodes),plain.paths.map(p=>p.nodes));
 const unchanged=colored.paths.filter(p=>!/^lens-(glass|ring|ridge|inner)$/.test(p.pathId??''));
 assert.deepEqual(unchanged,plain.paths.filter(p=>!/^lens-(glass|ring|ridge|inner)$/.test(p.pathId??'')));
 const glass=colored.paths.find(p=>p.pathId==='lens-glass')!;
 assert.equal(glass.fill,'#c7a05b');assert.ok(vectorSvg(colored).includes('#c7a05b'));
 assert.equal(generateOfflineVectorFromPrompt('a red rocket with #18aabb flame').graphic.paths.find(p=>p.pathId==='flame-outer')!.fill,'#18aabb');
 assert.equal(generateOfflineVectorFromPrompt('a green plant with blue pot').graphic.paths.find(p=>p.pathId==='pot-body')!.fill,'#4379c8');
 assert.equal(generateOfflineVectorFromPrompt('a blue clock with purple hour hand').graphic.paths.find(p=>p.pathId==='hour')!.fill,'#8c61b7');
 assert.equal(generateOfflineVectorFromPrompt('a gold light bulb with red filament').graphic.paths.find(p=>p.pathId==='filament')!.stroke,'#c84b54');
 const satellite=generateOfflineVectorFromPrompt('a blue satellite with orange solar panels').graphic;
 assert.ok(JSON.stringify(satellite.paths.find(p=>p.pathId==='left-cells')!.paintStack).includes('#da8946'));
});
test('part colors are explicit, bounded, conflict checked and object-local',()=>{
 for(const prompt of ['a red rocket with blue flame and green flame','a teal camera with blue unicorn','a blue red camera'])assert.throws(()=>generateOfflineVectorFromPrompt(prompt));
 const scene=generateOfflineVectorFromPrompt('a teal camera with gold lens next to a red rocket with blue flame').graphic;
 assert.equal(scene.groups!.length,2);assert.equal(scene.paths.find(p=>p.pathId==='obj1-lens-glass')!.fill,'#c7a05b');assert.equal(scene.paths.find(p=>p.pathId==='obj2-flame-outer')!.fill,'#4379c8');
});
