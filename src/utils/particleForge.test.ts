import test from 'node:test';import assert from 'node:assert/strict';import {particleFrame,particleEdgeFade,sparkLifeAlpha,particleStreakOffset,smokeDissipation,emberBurn,bubbleWobble,drawParticles,normalizeParticles,PARTICLE_PRESETS,type ParticleSettings,type ParticleKind} from './particleForge';
const s:ParticleSettings={kind:'dust',count:80,speed:1,size:3,seed:1,color:'#ffffff'};
test('all presets generate finite deterministic frames',()=>{for(const kind of PARTICLE_PRESETS){const a=particleFrame({...s,kind},.7);assert.equal(a.length,80);assert.deepEqual(a,particleFrame({...s,kind},.7));assert.ok(a.every(p=>Object.values(p).every(Number.isFinite)));}});
test('time and seed alter frames',()=>{assert.notDeepEqual(particleFrame(s,0),particleFrame(s,1));assert.notDeepEqual(particleFrame(s,0),particleFrame({...s,seed:2},0));});
test('zero speed freezes',()=>assert.deepEqual(particleFrame({...s,speed:0},0),particleFrame({...s,speed:0},10)));
test('limits and defaults',()=>{assert.equal(normalizeParticles({...s,count:9999})?.count,300);assert.equal(normalizeParticles({...s,color:'invalid'})?.color,'#ffffff');assert.equal(normalizeParticles(),undefined);});
test('edge fade zero at wrap edge, exact mid-frame',()=>{assert.equal(particleEdgeFade(0),0);assert.equal(particleEdgeFade(1),0);assert.equal(particleEdgeFade(.5),1);assert.equal(particleEdgeFade(.2),1);assert.ok(particleEdgeFade(.06)>.2&&particleEdgeFade(.06)<.3)});
test('spark life envelope ignites from zero and dies at zero',()=>{assert.equal(sparkLifeAlpha(0),0);assert.equal(sparkLifeAlpha(1),0);assert.ok(sparkLifeAlpha(.2)>.75);let prev=0;for(let i=1;i<=19;i++){const v=sparkLifeAlpha(i/100);assert.ok(v>prev);prev=v}for(let i=20;i<=100;i++){const v=sparkLifeAlpha(i/100);assert.ok(v<prev);prev=v}assert.equal(sparkLifeAlpha(NaN),0)});
test('sparks respawn invisibly and burst ignites instead of popping on (60fps)',()=>{const sparks={...s,kind:'sparks' as ParticleKind,seed:7};let prev=particleFrame(sparks,0);for(let f=1;f<=3600;f++){const cur=particleFrame(sparks,f/60);cur.forEach((p,i)=>{const jump=Math.hypot(p.x-prev[i].x,p.y-prev[i].y);if(jump>.2)assert.ok(Math.max(p.alpha,prev[i].alpha)<.05,`sparks jump ${jump.toFixed(2)} alpha ${Math.max(p.alpha,prev[i].alpha).toFixed(3)}`);assert.ok(Math.abs(p.alpha-prev[i].alpha)<.2,`sparks alpha step ${Math.abs(p.alpha-prev[i].alpha).toFixed(3)}`)});prev=cur}const burst={...s,kind:'burst' as ParticleKind,seed:7};assert.ok(particleFrame(burst,0).every(p=>p.alpha===0));prev=particleFrame(burst,0);for(let f=1;f<=180;f++){const cur=particleFrame(burst,f/60);cur.forEach((p,i)=>assert.ok(Math.abs(p.alpha-prev[i].alpha)<.1));prev=cur}assert.ok(particleFrame(burst,.5).some(p=>p.alpha>.2))});
test('owner verdict: spark ignition does not pop at high speed settings (60fps)',()=>{for(const kind of ['sparks','burst'] as ParticleKind[])for(const speed of [2,4]){const st={...s,kind,seed:7,count:300,speed};let prev=particleFrame(st,0);let peak=0;for(let f=1;f<=360;f++){const cur=particleFrame(st,f/60);cur.forEach((p,i)=>{peak=Math.max(peak,p.alpha);assert.ok(Math.abs(p.alpha-prev[i].alpha)<.12,`${kind} speed ${speed} alpha step ${Math.abs(p.alpha-prev[i].alpha).toFixed(3)}`)});prev=cur}assert.ok(peak>.25,`${kind} speed ${speed} still reaches a visible peak ${peak.toFixed(3)}`)}});
test('wrapping particles teleport only while invisible (60fps, 60s)',()=>{for(const kind of ['rain','snow','pollen','smoke','bubbles','embers','data','dust','stars','network'] as ParticleKind[]){const st={...s,kind,seed:7};let prev=particleFrame(st,0);for(let f=1;f<=3600;f++){const cur=particleFrame(st,f/60);cur.forEach((p,i)=>{const jump=Math.hypot(p.x-prev[i].x,p.y-prev[i].y);if(jump>.2)assert.ok(Math.max(p.alpha,prev[i].alpha)<.05||(kind==='rain'||kind==='data')&&((p.y<0||p.y>1)&&(prev[i].y<0||prev[i].y>1)||(p.x<0||p.x>1)&&(prev[i].x<0||prev[i].x>1)),`${kind} jump ${jump.toFixed(2)} alpha ${Math.max(p.alpha,prev[i].alpha).toFixed(3)}`);assert.ok(p.alpha>=0&&p.alpha<=1);assert.ok(Math.abs(p.alpha-prev[i].alpha)<.1,`${kind} alpha step ${Math.abs(p.alpha-prev[i].alpha).toFixed(3)}`)});prev=cur}}});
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
test('data columns are centred and every column can be seen',()=>{
 // Columns used to sit on cell edges (x = k/24) under the x edge
 // fade, so the leftmost column was alpha 0 forever (~1/24 of all
 // data particles invisible) though data never wraps horizontally.
 const st={...s,kind:'data' as ParticleKind,count:300,seed:7};
 const seen=new Map<number,number>();
 for(let f=0;f<=600;f++)for(const p of particleFrame(st,f/60)){
  const col=Math.floor(p.x*24);
  assert.ok(Math.abs(p.x-(col+.5)/24)<1e-12,'column centred in its cell');
  seen.set(col,Math.max(seen.get(col)??0,p.alpha));
 }
 assert.equal(seen.size,24,'all 24 columns populated');
 for(const [col,alpha] of seen)assert.ok(alpha>.2,`column ${col} visible, max alpha ${alpha.toFixed(3)}`);
 // The vertical wrap still teleports only while invisible.
 let prev=particleFrame(st,0);
 for(let f=1;f<=3600;f++){const cur=particleFrame(st,f/60);cur.forEach((p,i)=>{if(Math.abs(p.y-prev[i].y)>.2)assert.ok((p.y<0||p.y>1)&&(prev[i].y<0||prev[i].y>1),'data wrap offscreen');assert.equal(p.x,prev[i].x,'data column never moves');});prev=cur;}
});
test('data streak length follows each drop fall speed',()=>{
 // dy was hardcoded .4 while drops fall at .15..55 heights/s, so
 // every streak measured the same 6.4px (r=2) whatever the speed.
 const st={...s,kind:'data' as ParticleKind,count:300,seed:7};
 const a=particleFrame(st,0),b=particleFrame(st,.5);
 const streaks=new Set<number>();
 a.forEach((p,i)=>{
  let travelled=b[i].y-p.y;const span=1+2*(p.dy*p.r*8/400+.015);if(travelled<0)travelled+=span;
  assert.ok(Math.abs(travelled/.5-p.dy)<1e-9,`reported dy is the real fall speed ${i}`);
  const off=particleStreakOffset(p,1280,720,2);
  assert.equal(off.x,0,'data streak stays vertical');
  assert.ok(Math.abs(off.y-p.dy*16)<1e-12,'streak scales with speed');
  streaks.add(off.y);
 });
 assert.ok(streaks.size>100,'streak lengths vary with speed, not one fixed length');
 const speeds=a.map(p=>p.dy);
 assert.ok(Math.min(...speeds)<.2&&Math.max(...speeds)>.5,'full speed range present');
});
test('smoke dissipates and embers burn out as they rise',()=>{
 // Smoke expanded 3x in radius at flat alpha (denser as it
 // dissipates); embers rose at constant size/brightness.
 assert.equal(smokeDissipation(0),1);
 assert.ok(Math.abs(smokeDissipation(1)-.3)<1e-12);
 assert.equal(smokeDissipation(NaN),1);
 let prev=1;for(let i=1;i<=20;i++){const v=smokeDissipation(i/20);assert.ok(v<prev);prev=v;}
 assert.equal(emberBurn(0,0,0).radiusScale,1);
 assert.ok(Math.abs(emberBurn(1,0,0).radiusScale-.35)<1e-12);
 assert.ok(emberBurn(1,0,0).alphaScale<emberBurn(0,0,0).alphaScale,'ember dims with age');
 assert.ok(emberBurn(0,0,0).alphaScale!==emberBurn(0,.3,0).alphaScale,'ember flickers');
 // Wiring: same seed/time, bubbles are the unchanged control —
 // identical positions, smoke/ember alpha and radius carry the
 // life curves exactly.
 const bubbles=particleFrame({...s,kind:'bubbles',seed:7},.5);
 const smoke=particleFrame({...s,kind:'smoke',seed:7},.5);
 const embers=particleFrame({...s,kind:'embers',seed:7},.5);
 bubbles.forEach((b,i)=>{
  const q=1-b.y;
  assert.equal(smoke[i].y,b.y);
  assert.ok(Math.abs(b.x-smoke[i].x)<=.018*q+1e-9||Math.abs(Math.abs(b.x-smoke[i].x)-1)<=.018*q+1e-9,'bubble wobble bounded by age');
  const baseR=b.r/bubbleWobble(q,.5,i).radiusScale;
  assert.ok(Math.abs(smoke[i].r/baseR-(3+q*6))<1e-9,'smoke expansion unchanged');
  if(b.alpha>1e-9)assert.ok(Math.abs(smoke[i].alpha/b.alpha-.14*smokeDissipation(q)*particleEdgeFade(smoke[i].x,.045)/particleEdgeFade(b.x,.045))<1e-9,'smoke alpha dissipates');
  assert.equal(embers[i].x,smoke[i].x);assert.equal(embers[i].y,b.y);
  const burn=emberBurn(q,.5,i);
  assert.ok(Math.abs(embers[i].r/baseR-burn.radiusScale)<1e-9,'ember shrinks');
  if(b.alpha>1e-9)assert.ok(Math.abs(embers[i].alpha/b.alpha-burn.alphaScale*particleEdgeFade(embers[i].x,.045)/particleEdgeFade(b.x,.045))<1e-9,'ember dims and flickers');
 });
 // Flicker never steps hard at 60fps.
 let before=particleFrame({...s,kind:'embers',seed:7},0);
 for(let f=1;f<=600;f++){const cur=particleFrame({...s,kind:'embers',seed:7},f/60);cur.forEach((p,i)=>assert.ok(Math.abs(p.alpha-before[i].alpha)<.1,'ember alpha step'));before=cur;}
});

test('pollen rides a breeze sideways, bubbles wobble as they rise',()=>{
 // Pollen shared snow's straight fall; bubbles rose rigid.
 const pollen=particleFrame({...s,kind:'pollen',seed:7},.5);
 const snow=particleFrame({...s,kind:'snow',seed:7},.5);
 pollen.forEach((p,i)=>{
  assert.ok(p.dx>=.025&&p.dx<=.08,'breeze carries pollen sideways');
  assert.ok(Math.abs(p.dy)<=.008,'pollen drift near level, not snowfall');
  assert.ok(snow[i].dy>=.035&&snow[i].dy<=.125,'snow still falls');
 });
 assert.notDeepEqual(pollen.map(p=>[p.x,p.y]),snow.map(p=>[p.x,p.y]),'pollen no longer moves like snow');
 // Bubble wobble: zero offset at spawn, bounded by age, radius pulses.
 assert.equal(bubbleWobble(0,1,3).xOffset,0);
 for(let i=0;i<50;i++){const w=bubbleWobble(1,i/10,i);assert.ok(Math.abs(w.xOffset)<=.018);assert.ok(w.radiusScale>=.93&&w.radiusScale<=1.07);}
 assert.ok(bubbleWobble(.5,0,0).radiusScale!==bubbleWobble(.5,.4,0).radiusScale,'radius pulses');
 // Smooth at 60fps: no x or radius steps.
 let prev=particleFrame({...s,kind:'bubbles',seed:7},0);
 for(let f=1;f<=600;f++){const cur=particleFrame({...s,kind:'bubbles',seed:7},f/60);cur.forEach((p,i)=>{const jump=Math.abs(p.x-prev[i].x);if(jump<.2)assert.ok(jump<.01,'bubble x step');assert.ok(Math.abs(p.r-prev[i].r)<.05,'bubble radius step');});prev=cur;}
});

test('stars hold near-fixed and twinkle, dust settles without twinkling',()=>{
 // Dust and stars shared one drift and twinkle.
 const dust=particleFrame({...s,kind:'dust',seed:7},.5);
 const stars=particleFrame({...s,kind:'stars',seed:7},.5);
 dust.forEach((p,i)=>{
  assert.ok(p.dy>=.006&&p.dy<=.016,'dust settles slowly downward');
  assert.ok(Math.abs(p.dx)<=.015,'dust drifts on room air');
  assert.ok(Math.abs(stars[i].dx)<=.002&&Math.abs(stars[i].dy)<=.0015,'stars near-fixed, parallax creep only');
 });
 assert.notDeepEqual(dust.map(p=>[p.x,p.y]),stars.map(p=>[p.x,p.y]),'dust no longer moves like stars');
 // Twinkle belongs to stars: over 2s a mid-frame star's alpha
 // swings far more than a dust mote's slow breathing.
 const swing=(kind:ParticleKind)=>{const swings:number[]=[];for(let i=0;i<80;i++){let lo=1,hi=0;for(let f=0;f<=120;f++){const p=particleFrame({...s,kind,seed:7},f/60)[i];lo=Math.min(lo,p.alpha);hi=Math.max(hi,p.alpha);}swings.push(hi-lo);}return swings.sort((a,b)=>a-b)[40];};
 assert.ok(swing('stars')>swing('dust')*1.5,'stars twinkle, dust only breathes');
});
test('owner verdict: fast rain/data alpha never pops at frame edges (60fps)',()=>{
 // Rain crossed the distance edge fade in ~5 frames: .33 alpha
 // step in one frame at speed 1, worse above. Streak kinds now
 // travel through offscreen margins, alpha constant.
 for(const kind of ['rain','data'] as ParticleKind[])for(const speed of [1,2,4]){
  const st={...s,kind,seed:7,speed};let prev=particleFrame(st,0);
  for(let f=1;f<=3600;f++){const cur=particleFrame(st,f/60);
   cur.forEach((p,i)=>assert.ok(Math.abs(p.alpha-prev[i].alpha)<.1,`${kind} speed ${speed} alpha step ${Math.abs(p.alpha-prev[i].alpha).toFixed(3)}`));
   prev=cur;}
 }
 // Rain still fills the frame: most drops visible at any instant.
 const rain=particleFrame({...s,kind:'rain',seed:7,count:300},.5);
 assert.ok(rain.filter(p=>p.y>=0&&p.y<=1).length>240,'rain density kept');
});
