import test from 'node:test';import assert from 'node:assert/strict';import {particleFrame,particleEdgeFade,sparkLifeAlpha,particleStreakOffset,drawParticles,normalizeParticles,PARTICLE_PRESETS,type ParticleSettings,type ParticleKind} from './particleForge';
const s:ParticleSettings={kind:'dust',count:80,speed:1,size:3,seed:1,color:'#ffffff'};
test('all presets generate finite deterministic frames',()=>{for(const kind of PARTICLE_PRESETS){const a=particleFrame({...s,kind},.7);assert.equal(a.length,80);assert.deepEqual(a,particleFrame({...s,kind},.7));assert.ok(a.every(p=>Object.values(p).every(Number.isFinite)));}});
test('time and seed alter frames',()=>{assert.notDeepEqual(particleFrame(s,0),particleFrame(s,1));assert.notDeepEqual(particleFrame(s,0),particleFrame({...s,seed:2},0));});
test('zero speed freezes',()=>assert.deepEqual(particleFrame({...s,speed:0},0),particleFrame({...s,speed:0},10)));
test('limits and defaults',()=>{assert.equal(normalizeParticles({...s,count:9999})?.count,300);assert.equal(normalizeParticles({...s,color:'invalid'})?.color,'#ffffff');assert.equal(normalizeParticles(),undefined);});
test('edge fade zero at wrap edge, exact mid-frame',()=>{assert.equal(particleEdgeFade(0),0);assert.equal(particleEdgeFade(1),0);assert.equal(particleEdgeFade(.5),1);assert.equal(particleEdgeFade(.2),1);assert.ok(particleEdgeFade(.06)>.2&&particleEdgeFade(.06)<.3)});
test('spark life envelope ignites from zero and dies at zero',()=>{assert.equal(sparkLifeAlpha(0),0);assert.equal(sparkLifeAlpha(1),0);assert.ok(sparkLifeAlpha(.12)>.85);let prev=0;for(let i=1;i<=12;i++){const v=sparkLifeAlpha(i/100);assert.ok(v>prev);prev=v}for(let i=13;i<=100;i++){const v=sparkLifeAlpha(i/100);assert.ok(v<prev);prev=v}assert.equal(sparkLifeAlpha(NaN),0)});
test('sparks respawn invisibly and burst ignites instead of popping on (60fps)',()=>{const sparks={...s,kind:'sparks' as ParticleKind,seed:7};let prev=particleFrame(sparks,0);for(let f=1;f<=3600;f++){const cur=particleFrame(sparks,f/60);cur.forEach((p,i)=>{const jump=Math.hypot(p.x-prev[i].x,p.y-prev[i].y);if(jump>.2)assert.ok(Math.max(p.alpha,prev[i].alpha)<.05,`sparks jump ${jump.toFixed(2)} alpha ${Math.max(p.alpha,prev[i].alpha).toFixed(3)}`);assert.ok(Math.abs(p.alpha-prev[i].alpha)<.2,`sparks alpha step ${Math.abs(p.alpha-prev[i].alpha).toFixed(3)}`)});prev=cur}const burst={...s,kind:'burst' as ParticleKind,seed:7};assert.ok(particleFrame(burst,0).every(p=>p.alpha===0));prev=particleFrame(burst,0);for(let f=1;f<=180;f++){const cur=particleFrame(burst,f/60);cur.forEach((p,i)=>assert.ok(Math.abs(p.alpha-prev[i].alpha)<.1));prev=cur}assert.ok(particleFrame(burst,.5).some(p=>p.alpha>.2))});
test('wrapping particles teleport only while invisible (60fps, 60s)',()=>{for(const kind of ['rain','snow','pollen','smoke','bubbles','embers','data','dust','stars','network'] as ParticleKind[]){const st={...s,kind,seed:7};let prev=particleFrame(st,0);for(let f=1;f<=3600;f++){const cur=particleFrame(st,f/60);cur.forEach((p,i)=>{const jump=Math.hypot(p.x-prev[i].x,p.y-prev[i].y);if(jump>.2)assert.ok(Math.max(p.alpha,prev[i].alpha)<.05,`${kind} jump ${jump.toFixed(2)} alpha ${Math.max(p.alpha,prev[i].alpha).toFixed(3)}`);assert.ok(p.alpha>=0&&p.alpha<=1)});prev=cur}}});
test('mid-frame alpha survives (fade touches edges only)',()=>{for(const kind of PARTICLE_PRESETS)assert.ok(particleFrame({...s,kind,seed:7},.5).some(p=>p.alpha>(kind==='smoke'?.02:.2)),kind)});
test('rain streaks align with pixel velocity at any aspect',()=>{
 // Old painter: offset (dx*r*20, dy*r*8) = (-1.4r, 6.4..10.4r),
 // slanting 8-12 degrees while rain travels dx=-.07 widths/s
 // against dy=.8..1.3 heights/s. Streak direction must now equal
 // velocity direction in pixels at 9:16, square and 16:9, with
 // the old vertical extent preserved; data stays vertical.
 for(const [w,h] of [[720,1280],[800,800],[1280,720]]){
  for(const p of particleFrame({...s,kind:'rain',seed:7},.5)){
   const r=2,off=particleStreakOffset(p,w,h,r);
   assert.ok(Math.abs(off.y-p.dy*r*8)<1e-12,'vertical extent unchanged');
   assert.ok(Math.abs(off.x/off.y-(p.dx*w)/(p.dy*h))<1e-12,`aligned ${w}x${h}`);
   assert.ok(Math.abs(off.x)<Math.abs(p.dx*r*20),'old over-slant gone');
  }
 }
 assert.deepEqual(particleStreakOffset({dx:0,dy:.4},720,1280,2),{x:0,y:.4*16});
 // Wiring: painter lineTo endpoints carry the aligned offset.
 const lines:number[][]=[];let from:number[]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){if(k in o)return (o as any)[k];return (...args:number[])=>{if(k==='moveTo')from=args;if(k==='lineTo')lines.push([...from,...args]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawParticles(ctx,{...s,kind:'rain',seed:7},.5,0,0,720,1280);
 const pts=particleFrame({...s,kind:'rain',seed:7},.5),unit=Math.min(720,1280)/400;
 assert.equal(lines.length,pts.length);
 lines.forEach(([x0,y0,x1,y1],i)=>{const r=Math.max(.3,pts[i].r*unit),off=particleStreakOffset(pts[i],720,1280,r);
  assert.ok(Math.abs(x1-x0-off.x)<1e-9&&Math.abs(y1-y0-off.y)<1e-9,`painter streak ${i}`);});
});
