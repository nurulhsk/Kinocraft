import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,AspectRatio} from '../types/studio';
import {composeSourceBoundContext} from './sourceBoundContextComposition';
import {applyPulseContextActionMotion} from './pulseContextActionMotion';
import {applyPulseWheelRig} from './pulseWheelRig';
import {motionPose} from './motionComposer';
import {linkedTransforms,parentChain} from './layerLink';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {applyPulseFilmStyle} from './pulseFilmStyle';
const caption='A bicycle travels along the road.';
const mk=(text=caption):Scene=>({id:'cycle',title:'bicycle',duration:5,caption:text,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#345678',transition:'cut',elements:[]});
const native=(aspect:AspectRatio,text=caption)=>applyPulseContextActionMotion([composeSourceBoundContext(mk(text),aspect,0)!]).scenes[0];
for(const aspect of ['16:9','9:16','1:1','4:5'] as const)test('native wheel illustration split and displacement-driven rotation: '+aspect,()=>{
 const input=native(aspect),raw=JSON.stringify(input),actor=input.elements.find(e=>e.label==='PulseCut context · bicycle')!;
 const result=applyPulseWheelRig([input],aspect);assert.equal(result.articulatedWheels,2);
 const s=result.scenes[0],body=s.elements.find(e=>e.id===actor.id)!,wheels=s.elements.filter(e=>e.label.startsWith('PulseCut wheel · '));assert.equal(wheels.length,2);
 assert.equal(JSON.stringify(input),raw);
 assert.deepEqual(s.elements.filter(e=>e.id!==actor.id&&!e.label.startsWith('PulseCut wheel · ')),input.elements.filter(e=>e.id!==actor.id));
 const allPaths=[...body.vectorGraphic!.paths,...wheels.flatMap(w=>w.vectorGraphic!.paths)];
 assert.equal(allPaths.length,actor.vectorGraphic!.paths.length);
 assert.deepEqual(allPaths.map(p=>p.pathId).sort(),actor.vectorGraphic!.paths.map(p=>p.pathId).sort());
 assert.ok(body.vectorGraphic!.paths.every(p=>!/^Body \/ tire$|^Detail \/ (?:spoke|hub)$/.test(p.name)));
 const tires=actor.vectorGraphic!.paths.filter(p=>p.name==='Body / tire').sort((a,b)=>a.nodes[0].x-b.nodes[0].x);
 const ratio=aspect==='16:9'?16/9:aspect==='9:16'?9/16:aspect==='4:5'?4/5:1;
 for(const [i,w] of wheels.entries()){
  assert.equal(w.vectorGraphic!.paths.length,8);assert.equal(w.layerLink!.parentId,body.id);assert.deepEqual(parentChain(s.elements,w.id).map(x=>x.id),[body.id]);assert.equal(w.zIndex<body.zIndex,true);
  const tire=tires[i],ry=(Math.max(...tire.nodes.map(n=>n.y))-Math.min(...tire.nodes.map(n=>n.y)))/2;
  const radius=actor.height*(ry+tire.width/2)/1000/ratio;
  const x0=motionPose(body,0,5).x;
  for(let t=0;t<=5;t+=.125){
    const pose=motionPose(body,t,5),wheel=motionPose(w,t,5);
    assert.ok(Math.abs(wheel.rotation-(pose.x-x0)*180/(Math.PI*radius))<.001,'wheel phase proportional to signed travel');
    const transform=linkedTransforms(s,w,t,640,360,1)[0];
    assert.ok(Math.abs((transform.x-transform.anchorX)/640*100-(pose.x-body.x))<.001,'axle follows parent exactly');
    assert.equal(pose.y,body.y);assert.equal(wheel.y,w.y);
  }
 }
 assertGeneratedScenes([s],5);
 const styled=applyPulseFilmStyle([s],'cut-paper').scenes[0];assert.equal(styled.filmStyle,'cut-paper');
 for(const w of wheels){const after=styled.elements.find(e=>e.id===w.id)!;assert.deepEqual(after.motionTracks,w.motionTracks);assert.deepEqual(after.layerLink,w.layerLink);}
 assert.equal(applyPulseWheelRig([s],aspect).articulatedWheels,0,'idempotent; never double-rig');
});
test('explicit left travel produces reversed wheel rotation; manual, static and malformed source abstain',()=>{
 const scene=native('16:9','A bicycle moves to the left along the road.');
 const rig=applyPulseWheelRig([scene],'16:9');assert.equal(rig.articulatedWheels,2);
 const w=rig.scenes[0].elements.find(e=>e.label==='PulseCut wheel · front')!;
 assert.ok(motionPose(w,5,5).rotation<0);
 const base=native('16:9'),actor=base.elements.find(e=>e.label==='PulseCut context · bicycle')!;
 actor.locked=true;assert.equal(applyPulseWheelRig([base],'16:9').articulatedWheels,0);
 actor.locked=false;actor.motionTracks=undefined;assert.equal(applyPulseWheelRig([base],'16:9').articulatedWheels,0);
 const malformed=native('16:9');const target=malformed.elements.find(e=>e.label==='PulseCut context · bicycle')!;target.vectorGraphic={...target.vectorGraphic!,paths:target.vectorGraphic!.paths.filter(p=>p.name!=='Detail / hub')};
 assert.equal(applyPulseWheelRig([malformed],'16:9').articulatedWheels,0);
});
