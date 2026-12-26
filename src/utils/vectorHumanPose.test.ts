import test from 'node:test';
import assert from 'node:assert/strict';
import { humanPoseRig,literalHumanPoseSuffix } from './vectorHumanPose';
import { generateOfflineVectorFromPrompt,planVectorScenePrompt } from './vectorPromptPlanner';
import { directPulseVectorGraphic,directPulseVectorScene,pulseVectorSceneElements,detectSceneSubjectsForDirector } from './pulseVectorForgeProducer';
import { downloadKinoVectorDocument,parseKinoVectorDocument } from './vectorForgeDocument';
import { moveVectorPoint,vectorSvg } from './vectorForge';
import { generatedArtworkFootprint } from './vectorComposition';

test('action geometry remains a joint-based adult rig, not a reused silhouette',()=>{
 const actions=['walking','running','reaching'] as const;
 const rigs=actions.map(humanPoseRig);
 const distance=(p:number[],q:number[])=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 for(const r of rigs){
  for(const arm of [r.nearArm,r.farArm]){
   assert.ok(Math.abs(distance(arm.a,arm.b)-112)<1e-9);
   assert.ok(Math.abs(distance(arm.b,arm.c)-115)<1e-9);
  }
  for(const leg of [r.nearLeg,r.farLeg]){
   assert.ok(distance(leg.a,leg.b)>=182&&distance(leg.a,leg.b)<=187);
   assert.ok(distance(leg.b,leg.c)>=179&&distance(leg.b,leg.c)<=186);
  }
 }
 assert.notDeepEqual(rigs[0].nearLeg,rigs[1].nearLeg);
 assert.ok(rigs[2].nearArm.c[1]<rigs[2].head[1]-25);
 assert.ok(rigs[1].head[0]>rigs[0].head[0]);
});

test('pose artwork is mirrored, bounded, distinct, deterministic and native-editable',()=>{
 const prompts=['person walking right','person running right','person reaching upward'] as const;
 const drawings=prompts.map(p=>generateOfflineVectorFromPrompt(p).graphic);
 for(const [i,g] of drawings.entries()){
  assert.ok(g.paths.length>=45&&g.paths.length<80);
  assert.equal(g.groups?.length,6);
  assert.deepEqual(generateOfflineVectorFromPrompt(prompts[i]).graphic,g);
  const footprint=generatedArtworkFootprint(g)!;
  assert.ok(footprint.minX>=0&&footprint.minY>=0&&footprint.maxX<=1000&&footprint.maxY<=1000);
  const restored=parseKinoVectorDocument(downloadKinoVectorDocument(g).json).graphic;
  assert.deepEqual(restored,g);
  const pathIndex=g.paths.findIndex(p=>p.pathId==='near-arm');assert.ok(pathIndex>=0);
  const node=g.paths[pathIndex].nodes[0];
  const edited=moveVectorPoint(restored,pathIndex,0,'node',node.x+7,node.y-3);
  assert.notDeepEqual(edited.paths[pathIndex].nodes,g.paths[pathIndex].nodes);
  assert.deepEqual(edited.paths.filter((_,j)=>j!==pathIndex),g.paths.filter((_,j)=>j!==pathIndex));
  assert.doesNotMatch(vectorSvg(g),/<image\b/);
 }
 assert.notDeepEqual(drawings[0].paths,drawings[1].paths);
 assert.notDeepEqual(drawings[1].paths,drawings[2].paths);
 const left=generateOfflineVectorFromPrompt('person walking left').graphic;
 const right=drawings[0];
 for(const p of right.paths.filter(p=>p.pathId!=='ground-shadow')){
   const q=left.paths.find(x=>x.pathId===p.pathId)!;assert.ok(q);
   // Primitive ellipses can reverse point order on reflection but their
   // geometric x-centre must mirror and y bounds remain exactly the same.
   const bounds=(n:typeof p.nodes)=>[Math.min(...n.map(v=>v.x)),Math.max(...n.map(v=>v.x)),Math.min(...n.map(v=>v.y)),Math.max(...n.map(v=>v.y))];
   const a=bounds(p.nodes),b=bounds(q.nodes);
   assert.ok(Math.abs(a[0]+b[1]-1000)<1e-7 && Math.abs(a[1]+b[0]-1000)<1e-7);
   assert.ok(Math.abs(a[2]-b[2])<1e-7 && Math.abs(a[3]-b[3])<1e-7);
 }
});

test('literal action survives real mixed scene producer and layer paint ordering',()=>{
 const caption='A person walks right beside a tree.';
 const scene=directPulseVectorScene({caption,durationSec:5});assert.ok(scene);
 assert.ok(scene.subjects.some(s=>s.subject==='tree'));
 const actor=scene.subjects.find(s=>s.subject==='person')!;assert.ok(actor);
 const {graphic,manifest}=actor.production;
 assert.ok(graphic.paths.some(p=>p.pathId==='near-arm'));
 // Flat-style pass intentionally strips the contact shadow. Verify precisely
 // the retained layer paths rather than pretending a removed shadow renders.
 const retained=new Set(graphic.paths.map(p=>p.pathId));
 assert.deepEqual(manifest.flatMap(part=>part.pathIds).filter(id=>retained.has(id)),graphic.paths.map(p=>p.pathId));
 const full=directPulseVectorScene({caption,durationSec:5,flatStyle:false})!.subjects.find(s=>s.subject==='person')!.production;
 assert.deepEqual(full.manifest.flatMap(part=>part.pathIds),full.graphic.paths.map(p=>p.pathId));
 assert.deepEqual(manifest.map(p=>p.name),['Ground shadow','Leg far','Arm far','Leg near','Torso','Head','Arm near']);
 const layers=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},'proof',0);
 assert.ok(layers.some(e=>e.vectorGraphic?.paths.some(p=>p.pathId==='near-arm')));
 const actorLayers=layers.filter(e=>e.id.startsWith('proof-s'+scene.subjects.indexOf(actor)+'-'));
 assert.deepEqual(actorLayers.flatMap(e=>e.vectorGraphic!.paths.map(p=>p.pathId)),graphic.paths.map(p=>p.pathId));
 const single=directPulseVectorGraphic({caption:'A person reaches upward.',durationSec:4});assert.ok(single);
 assert.ok(single.graphic.paths.some(p=>p.pathId==='near-arm'));
 const explicit=planVectorScenePrompt('person running left and tree in a field');
 assert.equal(explicit.subjects[0].prompt,'person running left');
 assert.equal(literalHumanPoseSuffix('A tree beside running water.'),'');
 assert.equal(literalHumanPoseSuffix('A person is not running.'),'');
 assert.equal(literalHumanPoseSuffix('A person runs a company.'),'');
 assert.equal(literalHumanPoseSuffix('A person walking, and a man running.'),'');
 assert.throws(()=>generateOfflineVectorFromPrompt('person swimming'),/Unsupported prompt detail/);
});

test('literal Bengali and Hindi single-person actions reach the same native articulated pose, while negated narration abstains',()=>{
 for(const [text,suffix] of [
  ['একজন মানুষ ডানদিকে হাঁটছে।',' walking right'],
  ['একজন মানুষ বাঁদিকে দৌড়াচ্ছে।',' running left'],
  ['एक इंसान दाईं ओर दौड़ रहा है।',' running right'],
  ['एक व्यक्ति बाईं ओर चल रहा है।',' walking left'],
 ] as const){
  assert.equal(literalHumanPoseSuffix(text),suffix,text);
  const actual=directPulseVectorGraphic({caption:text,durationSec:4});
  assert.ok(actual?.graphic.paths.some(p=>p.pathId==='near-arm'),text);
 }
 assert.ok(detectSceneSubjectsForDirector('নদীর পাশে একটি গাছ।').includes('river'));
 assert.ok(detectSceneSubjectsForDirector('নদীতে নৌকা।').includes('river'));
 assert.ok(!detectSceneSubjectsForDirector('একজন মানুষ ডানদিকে হাঁটছে।').includes('river'));
 for(const text of ['একজন মানুষ হাঁটছে না।','नदी चल रही है।','एक इंसान नहीं दौड़ रहा है।','একজন মানুষ হাঁটছে। একজন লোক দৌড়াচ্ছে।'])assert.equal(literalHumanPoseSuffix(text),'',text);
});
