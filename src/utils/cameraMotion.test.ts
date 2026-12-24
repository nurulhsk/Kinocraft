import test from 'node:test';import assert from 'node:assert/strict';import {defaultCamera,cameraAtTime,applyCamera} from './cameraMotion';
const c={...defaultCamera(),enabled:true};
test('legacy and disabled camera are identity',()=>{assert.deepEqual(cameraAtTime(undefined,2,5),{x:50,y:50,zoom:1});assert.deepEqual(cameraAtTime(defaultCamera(),2,5),{x:50,y:50,zoom:1});});
test('smooth interpolation is deterministic and holds endpoints',()=>{assert.equal(cameraAtTime(c,-1,4).zoom,1);assert.ok(Math.abs(cameraAtTime(c,2,4).zoom-Math.sqrt(1.5))<1e-9);assert.equal(cameraAtTime(c,8,4).zoom,1.5);assert.deepEqual(cameraAtTime(c,1,4),cameraAtTime(c,1,4));});
test('motion window holds before and after interval',()=>{const d={...c,start:25,end:75};assert.equal(cameraAtTime(d,1,4).zoom,1);assert.equal(cameraAtTime(d,3,4).zoom,1.5);});
test('focus clamps at every zoom to avoid exposing edges',()=>{const d={...c,to:{x:100,y:0,zoom:2}};assert.deepEqual(cameraAtTime(d,4,4),{x:75,y:25,zoom:2});});
test('transform centers requested focus',()=>{const calls:unknown[]=[];applyCamera({translate:(...p)=>{calls.push(['translate',...p]);},scale:(...p)=>{calls.push(['scale',...p]);}},{x:75,y:25,zoom:2},1920,1080);assert.deepEqual(calls,[['translate',960,540],['scale',2,2],['translate',-1440,-270]]);});
test('invalid numeric values remain finite',()=>{const d={...c,start:NaN,end:NaN,to:{x:NaN,y:Infinity,zoom:NaN}};assert.ok(Object.values(cameraAtTime(d,1,4)).every(Number.isFinite));});
test('zoom is geometric: perceived zoom rate follows the easing, symmetric start/end',()=>{
 // Linear zoom under symmetric smooth easing felt 1.5x faster at
 // 10% than at 90% (1->1.5) and 3.7x for 1->4: push-in rushed,
 // then crawled. Log-space zoom makes equal easing steps equal
 // zoom ratios.
 const d={...c,to:{x:50,y:50,zoom:4}};
 assert.ok(Math.abs(cameraAtTime(d,2,4).zoom-2)<1e-9,'midpoint is geometric mean sqrt(1*4)=2, not 2.5');
 const rate=(t:number)=>Math.log(cameraAtTime(d,t+1/60,4).zoom/cameraAtTime(d,t,4).zoom)*60;
 const early=rate(0.4),late=rate(3.6-1/60);
 assert.ok(Math.abs(early/late-1)<0.1,`perceived zoom rate symmetric: early ${early} late ${late}`);
 // Zoom-out is the exact mirror of zoom-in.
 const out={...c,from:{x:50,y:50,zoom:4},to:{x:50,y:50,zoom:1}};
 assert.ok(Math.abs(cameraAtTime(out,2,4).zoom-2)<1e-9);
 assert.equal(cameraAtTime(out,0,4).zoom,4);assert.equal(cameraAtTime(out,4,4).zoom,1);
 // 60fps steps stay small and smooth through a full push-in.
 let prev=cameraAtTime(d,0,4).zoom,prevStep=0;
 for(let f=1;f<=240;f++){const z=cameraAtTime(d,f/60,4).zoom;const step=Math.log(z/prev);
  assert.ok(step>=0&&step<0.01,`per-frame zoom ratio step ${step}`);
  assert.ok(Math.abs(step-prevStep)<0.002,'zoom rate has no kink');prev=z;prevStep=step;}
});
test('pan is screen-space: push-in does not accelerate the pan',()=>{
 // Scene-linear pan under a push-in accelerated on screen:
 // last/first screen pan rate measured 2.0x (zoom 1->1.5),
 // 3.2x (1->2), 8.5x (1->4) — crawl, then sideways rush.
 // Interpolating the screen offset (50-x)*zoom makes linear
 // easing give a constant perceived pan rate.
 for(const [zoomTo,xTo] of [[1.5,65],[2,70],[4,75]] as const){
  const d={...c,easing:'linear' as const,to:{x:xTo,y:50,zoom:zoomTo}};
  const screen=(t:number)=>{const pose=cameraAtTime(d,t,4);return (50-pose.x)*pose.zoom;};
  const rate=(t:number)=>Math.abs(screen(t+1/60)-screen(t))*60;
  const early=rate(0.4),mid=rate(2),late=rate(3.6-1/60);
  // From full frame the edge clamp still binds early (at zoom 1
  // the focus is pinned to centre), so the rate is not perfectly
  // constant — but 8.5x rush is now at most 1.51x (zoom 1->4;
  // 1.06x at 1->1.5, the directed push-in range).
  assert.ok(late/early<1.6,`zoom ${zoomTo}: pan rate early ${early} late ${late}`);
  assert.ok(mid/early<1.6,`zoom ${zoomTo}: pan rate mid ${mid} early ${early}`);
  // Endpoints exact, focus monotonic, no edge exposure.
  assert.equal(cameraAtTime(d,0,4).x,50);assert.equal(cameraAtTime(d,4,4).x,xTo);
  let prev=50;
  for(let f=0;f<=240;f++){const pose=cameraAtTime(d,f/60,4);
   assert.ok(pose.x>=prev-1e-9,'focus never reverses');prev=pose.x;
   const margin=50/pose.zoom;
   assert.ok(pose.x>=margin-1e-9&&pose.x<=100-margin+1e-9,'frame edge never exposed');}
 }
 // When the pan is feasible throughout (starts zoomed), the
 // perceived pan rate is exactly constant under linear easing.
 const feasible={...c,easing:'linear' as const,from:{x:50,y:50,zoom:2},to:{x:70,y:50,zoom:4}};
 const fScreen=(t:number)=>{const pose=cameraAtTime(feasible,t,4);return (50-pose.x)*pose.zoom;};
 const fRate=(t:number)=>Math.abs(fScreen(t+1/60)-fScreen(t))*60;
 assert.ok(Math.abs(fRate(0.4)/fRate(3.6-1/60)-1)<0.01);
 assert.ok(Math.abs(fRate(2)/fRate(0.4)-1)<0.01);
 // Pure pan at constant zoom is unchanged scene-linear motion.
 const panOnly={...c,easing:'linear' as const,from:{x:40,y:60,zoom:2},to:{x:60,y:40,zoom:2}};
 assert.ok(Math.abs(cameraAtTime(panOnly,1,4).x-45)<1e-9);
 assert.ok(Math.abs(cameraAtTime(panOnly,1,4).y-55)<1e-9);
 // Pure push-in on centre stays centred.
 const push={...c,to:{x:50,y:50,zoom:4}};
 assert.equal(cameraAtTime(push,2,4).x,50);assert.equal(cameraAtTime(push,2,4).y,50);
});

test('camera easings depart/land gently, no lurch or hard stop',()=>{
 // Quadratic ease-in/out peaked at 2x average velocity; plain
 // sine-in/out velocity is maximal at the land/depart end
 // (1.57x), so a short window teleported its first/last frame.
 // Depart/settle pair: ease-out departs at 0.6x, ease-in lands
 // at rest. Measured through log-zoom rate, 1->1.5 push-in.
 for(const easing of ['ease-in','ease-out','smooth','linear'] as const){
  const d={...c,easing};
  const avg=Math.log(1.5)/4;let peak=0;
  for(let f=0;f<240;f++){const r=Math.log(cameraAtTime(d,(f+1)/60,4).zoom/cameraAtTime(d,f/60,4).zoom)*60;peak=Math.max(peak,r/avg);}
  assert.ok(peak<(easing==='ease-in'?1.85:1.7),`${easing} peak zoom-rate ${peak}x average`);
  assert.equal(cameraAtTime(d,0,4).zoom,1);assert.equal(cameraAtTime(d,4,4).zoom,1.5);}
 // Character preserved: ease-in behind at midpoint (~33%),
 // ease-out ahead (~70%).
 const mid=(easing:'ease-in'|'ease-out')=>Math.log(cameraAtTime({...c,easing},2,4).zoom)/Math.log(1.5);
 assert.ok(mid('ease-in')>.28&&mid('ease-in')<.4,`ease-in mid ${mid('ease-in')}`);
 assert.ok(mid('ease-out')>.65&&mid('ease-out')<.75,`ease-out mid ${mid('ease-out')}`);
 // Short window (0.55s of a 4s scene): first/last 60fps frame
 // carries a small share of the move, not sine's 4.76%.
 const short=(easing:'ease-in'|'ease-out')=>({...c,easing,start:0,end:13.75});
 const share=(easing:'ease-in'|'ease-out',f:number)=>Math.log(cameraAtTime(short(easing),(f+1)/60,4).zoom/cameraAtTime(short(easing),f/60,4).zoom)/Math.log(1.5);
 assert.ok(share('ease-out',0)<.03,`ease-out first frame ${share('ease-out',0)}`);
 assert.ok(share('ease-in',32)<.015,`ease-in last frame ${share('ease-in',32)}`);
});
