import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, defaultParts, newPart, drawSceneParts } from './sceneBuilder';
import type { ScenePart } from './sceneBuilder';
function render(parts:ScenePart[],t:number){const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){(o as any)[k]=v;log.push([k,v]);return true;}}) as unknown as CanvasRenderingContext2D;drawSceneParts(ctx,parts,t);return JSON.stringify(log);}
test('every component renders, respects visibility and freezes at zero speed',()=>{for(const {kind} of PARTS){const p=newPart(kind,kind);const a=render([p],1);assert.notEqual(a,'[]');assert.equal(a,render([p],1));assert.equal(render([{...p,visible:false}],1),'[]');assert.equal(render([{...p,speed:0}],1),render([{...p,speed:0}],5));if(!['road','house'].includes(kind))assert.notEqual(a,render([p],5),kind);}});
test('independent component transforms and layer order affect render',()=>{const parts=defaultParts('sb-industry');const a=render(parts,1);assert.notEqual(a,render([...parts].reverse(),1));assert.notEqual(a,render(parts.map((p,i)=>i? p:{...p,x:20,rotation:45,opacity:.5}),1));assert.equal(a,render(JSON.parse(JSON.stringify(parts)),1));assert.equal(render([],1),'[]');});
import { partFlowAlpha, windowGlow } from './sceneBuilder';
test('part flow alpha masks the wrap: zero at both ends, full mid-travel, smooth at 60fps',()=>{
 for(const edge of [0.08,0.12,0.18]){
  assert.equal(partFlowAlpha(0,edge),0);
  assert.ok(partFlowAlpha(0.999,edge)<0.01);
  assert.equal(partFlowAlpha(0.5,edge),1);
  let prev=partFlowAlpha(0,edge);
  for(let i=1;i<=600;i++){const v=partFlowAlpha(i/600,edge);assert.ok(Math.abs(v-prev)<0.05,`step ${i}`);prev=v;}
 }
});
test('factory window glow is continuous, no hard blink swap',()=>{
 let prev=windowGlow(0,0);
 for(let i=1;i<=600;i++){const v=windowGlow(i/60,0);assert.ok(Math.abs(v-prev)<0.04,`frame ${i}`);assert.ok(v>=0&&v<=1);prev=v;}
});
import { partMechanismTime, partWheelAngle } from './sceneBuilder';
test('part mechanism clock spins up from rest, never overspeeds, steady lag is half the ramp',()=>{
 assert.equal(partMechanismTime(0),0);
 assert.ok(partMechanismTime(1/60)<0.0001,`first 60fps frame ${partMechanismTime(1/60)}`);
 let prevRate=0;
 for(let i=1;i<=600;i++){const rate=(partMechanismTime(i/60)-partMechanismTime((i-1)/60))*60;assert.ok(rate>=prevRate-1e-9&&rate<=1+1e-9,`rate frame ${i}: ${rate}`);prevRate=rate;}
 assert.ok(Math.abs(partMechanismTime(10)-9.55)<1e-9);
 assert.equal(partMechanismTime(Number.NaN),0);
});
test('turbine/truck/boat/cloud/tree start from rest in the drawn scene, not at full speed',()=>{
 const calls=(kind:string,t:number)=>{const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;drawSceneParts(ctx,[newPart(kind as any,kind)],t);return log;};
 // turbine blade rotation: old raw clock jumped 0.0333 rad in frame one
 const blade=(t:number)=>calls('turbine',t).filter(e=>e[0]==='rotate')[1][1] as number;
 assert.equal(blade(0),0);assert.ok(Math.abs(blade(1/60))<0.001,`blade first frame ${blade(1/60)}`);
 assert.ok(Math.abs((blade(10)-blade(9))-2)<1e-9,'steady rotor rate unchanged at 2 rad/s');
 // truck/boat/cloud translation: old sine started at peak velocity
 for(const kind of ['truck','boat','cloud']){
  const tr=(t:number)=>calls(kind,t).filter(e=>e[0]==='translate')[1] as number[];
  const [x0,y0]=[tr(0)[1],tr(0)[2]];const [x1,y1]=[tr(1/60)[1],tr(1/60)[2]];
  assert.ok(Math.hypot(x1-x0,y1-y0)<0.01,`${kind} first-frame step ${Math.hypot(x1-x0,y1-y0)}`);
 }
 const sway=(t:number)=>calls('tree',t).filter(e=>e[0]==='rotate')[1][1] as number;
 assert.ok(Math.abs(sway(1/60))<0.0001,`tree sway first frame ${sway(1/60)}`);
});
test('truck wheels roll with travel direction instead of spinning one way',()=>{
 assert.equal(partWheelAngle(0),0);
 assert.ok(partWheelAngle(16)>0&&partWheelAngle(-16)<0);
 assert.ok(Math.abs(partWheelAngle(7)-1)<1e-12);
 // angle is a function of displacement, so returning to a position
 // returns the spoke to the same angle (no accumulated one-way spin)
 assert.equal(partWheelAngle(10),partWheelAngle(10));
 assert.equal(partWheelAngle(Number.NaN),0);
});
import { sceneRainDrop, SCENE_RAIN_COUNT } from './sceneBuilder';
test('scene rain streak is vertical like its velocity, timing and fade unchanged',()=>{
 for(let i=0;i<SCENE_RAIN_COUNT;i++){
  const a=sceneRainDrop(i,0.31),b=sceneRainDrop(i,0.31+1/60);
  assert.equal(a.x,-35+(i*17)%70);
  assert.ok(b.y>a.y||b.alpha<0.05,`drop ${i} falls or wraps masked`);
  assert.ok(a.alpha>=0&&a.alpha<=1);
 }
 // painter wiring: every rain streak segment is vertical (same x both ends)
 const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...args:unknown[])=>log.push([k,...args]);},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawSceneParts(ctx,[newPart('rain','rain')],0.31);
 const pts=log.filter(e=>e[0]==='moveTo'||e[0]==='lineTo');
 assert.equal(pts.length,SCENE_RAIN_COUNT*2);
 for(let i=0;i<pts.length;i+=2)assert.equal(pts[i][1],pts[i+1][1],`streak ${i/2} vertical`);
});
import { sceneSmokePuff, SCENE_SMOKE_COUNT } from './sceneBuilder';
test('default industry smoke rises from the factory chimney, not empty sky',()=>{
 const parts=defaultParts('sb-industry');
 const factory=parts.find(p=>p.kind==='factory')!,smoke=parts.find(p=>p.kind==='smoke')!;
 // world transform in drawSceneParts: translate(x*2.4,y*1.6), scale(size/40)
 const fScale=factory.size/40,sScale=smoke.size/40;
 const chimney={left:factory.x*2.4+29*fScale,right:factory.x*2.4+41*fScale,top:factory.y*1.6-48*fScale};
 // puff 0 at mid-life f=0.5: t*.28=0.5
 const puff=sceneSmokePuff(0,0.5/0.28);
 assert.ok(Math.abs(puff.f-0.5)<1e-9);
 const cx=smoke.x*2.4+puff.x*sScale,cy=smoke.y*1.6+puff.y*sScale,r=puff.r*sScale;
 assert.ok(cx>chimney.left&&cx<chimney.right,`mid-life puff centre ${cx} over chimney ${chimney.left}..${chimney.right}`);
 assert.ok(Math.abs(cx-(chimney.left+chimney.right)/2)<1,`centred on chimney: ${cx}`);
 assert.ok(cy-r<chimney.top&&cy+r>chimney.top,'puff emerges through chimney top');
 // every puff stays finite with masked wrap alpha
 for(let i=0;i<SCENE_SMOKE_COUNT;i++){const p=sceneSmokePuff(i,0.31);assert.ok(p.alpha>=0&&p.alpha<=1&&p.r>0);}
 assert.equal(sceneSmokePuff(0,0).alpha,0);
});
test('default village house and trees stand on the river bank, river flush with frame bottom',()=>{
 const parts=defaultParts('sb-village');
 const river=parts.find(p=>p.kind==='river')!,house=parts.find(p=>p.kind==='house')!,trees=parts.filter(p=>p.kind==='tree'),boat=parts.find(p=>p.kind==='boat')!;
 // world transform in drawSceneParts: translate(x*2.4,y*1.6), scale(size/40); scene space 240x160
 const bank=river.y*1.6-12*(river.size/40),riverBottom=river.y*1.6+12*(river.size/40);
 assert.ok(Math.abs(riverBottom-160)<1e-9,`river bottom ${riverBottom} flush with frame bottom 160`);
 assert.ok(Math.abs(house.y*1.6+30*(house.size/40)-bank)<1e-9,'house base on the bank, not in the water');
 for(const tree of trees)assert.ok(Math.abs(tree.y*1.6+30*(tree.size/40)-bank)<1e-9,`tree trunk base on the bank (size ${tree.size})`);
 // boat hull stays inside the river band
 const hullTop=boat.y*1.6+5*(boat.size/40),hullBottom=boat.y*1.6+18*(boat.size/40);
 assert.ok(hullTop>bank&&hullBottom<riverBottom,`boat hull ${hullTop}..${hullBottom} inside river ${bank}..${riverBottom}`);
});
