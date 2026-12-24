import test from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHICS, drawAnimatedGraphic, loopTriangle, forestPresence, forestStumpSize, forestTreeBase, FOREST_ROW_BASE_Y, FOREST_TREE_COUNT, rocketPose, rocketExhaustAlpha, rocketExhaustParticle, ROCKET_EXHAUST_RATE, flowAlpha, radarBlip, mechanismTime, GEAR_TOOTH_WIDTH, pipelinePackets, PIPELINE_PATH, PIPELINE_LENGTH, PIPELINE_SPEED, PIPELINE_PACKET_RADIUS, flowPacketPosition, NETWORK_PACKET_SPEED, CHIP_PACKET_SPEED, SOLAR_WIRE_PATH, SOLAR_PACKET_SPEED, pipelineValveAngle, pipelineValveSpoke, PIPELINE_VALVE_CENTRE_X, PIPELINE_VALVE_CENTRE_Y, PIPELINE_VALVE_RADIUS, solarRayLength, SOLAR_RAY_BASE_LENGTH, SOLAR_RAY_PULSE_LENGTH, ORBIT_STAR_RADIUS, ORBIT_ELLIPSE_RATIO, ORBIT_PLANETS, orbitPlanetPosition, ORBIT_UNIT_PERIMETER, factoryPackageX, factoryMechanismClock, FACTORY_PACKAGE_WIDTH, FACTORY_PACKAGE_TRAVEL, FACTORY_PACKAGE_SPEED, FACTORY_PACKAGE_COUNT, factoryPressDip, factoryPackageStamped, FACTORY_STAMP_CENTRE_X, FACTORY_STAMP_RADIUS, FACTORY_PRESS_HOUSING_X, FACTORY_PRESS_HOUSING_Y, FACTORY_PRESS_HOUSING_WIDTH, FACTORY_PRESS_HOUSING_HEIGHT, FACTORY_PRESS_HOUSING_BOTTOM, FACTORY_PRESS_RAM_X, FACTORY_PRESS_RAM_WIDTH, FACTORY_PRESS_RAM_HEIGHT, FACTORY_PRESS_RAM_REST_Y, FACTORY_PACKAGE_TOP, FACTORY_PACKAGE_HEIGHT, FACTORY_PRESS_DIP, FACTORY_CONVEYOR_FRAME_Y, FACTORY_PRESS_LEG_X, FACTORY_PRESS_LEG_WIDTH, FACTORY_CONVEYOR_FRAME_HEIGHT, FACTORY_ROLLER_RADIUS, FACTORY_ROLLER_CENTRE_Y, coinTransferX, COIN_RADIUS, COIN_TRAVEL_START, COIN_TRAVEL, COIN_SPEED, COIN_COUNT, waterCycleRainDrop, WATER_CYCLE_CLOUD_LEFT, WATER_CYCLE_CLOUD_RIGHT, WATER_CYCLE_RAIN_COUNT, WATER_CYCLE_RAIN_TOP, WATER_CYCLE_WATER_TOP, WATER_CYCLE_RAIN_STREAK, WATER_CYCLE_RAIN_SPEED, waterCycleEvaporationDot, WATER_CYCLE_MOUNTAIN_RIGHT, WATER_CYCLE_EVAPORATION_COUNT, trafficCarPose, TRAFFIC_CAR_WIDTH, TRAFFIC_WHEEL_WIDTH, trafficCarX, trafficWheelAngle, TRAFFIC_SPEED, TRAFFIC_WHEEL_RADIUS, TRAFFIC_TRAVEL, heartScale, heartEcgOffset, HEART_BEAT_RATE, HEART_ECG_WAVELENGTH, HEART_ECG_TRACE_X, HEART_ECG_TRACE_Y, BATTERY_FILL_X, BATTERY_FILL_WIDTH, BATTERY_SEGMENT_COUNT, BATTERY_SEGMENT_WIDTH, batterySegmentX, atomElectronPosition, ATOM_ORBIT_RX, ATOM_ORBIT_RY, ATOM_ORBIT_PERIMETER, ATOM_ELECTRON_RATE, dnaHelixPoint, DNA_POINT_COUNT, DNA_AMPLITUDE, turbineWindGust, TURBINE_GUST_LENGTH, TURBINE_GUST_TRAVEL, TURBINE_GUST_SPEED, TURBINE_GUST_COUNT, SCALE_PIVOT_X, SCALE_PIVOT_Y, SCALE_BEAM_HALF, SCALE_PAN_DROP, SCALE_PAN_HALF, scaleBeamAngle, scaleBeamEnds } from './animatedGraphics';
function commands(kind: typeof GRAPHICS[number][0], t: number, speed=1) {
 const log: unknown[][]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})}, {get(target,key){if(key in target)return (target as any)[key];return (...args: unknown[])=>{log.push([key,...args]);};},set(target,key,value){log.push([key,value]);(target as any)[key]=value;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:kind,color:'#80d4c7',secondaryColor:'#f3b866',graphicSpeed:speed},t,0,0,240,160);
 return JSON.stringify(log);
}
test('64 distinct graphic mechanisms animate deterministically and honor zero speed',()=>{
 assert.equal(GRAPHICS.length,64);assert.equal(new Set(GRAPHICS.map(g=>g[0])).size,64);
 const designs=new Set<string>();
 for(const [kind] of GRAPHICS){const a=commands(kind,0.15),b=commands(kind,2.7);assert.notEqual(a,b,kind);assert.equal(b,commands(kind,2.7),kind);assert.equal(commands(kind,0,0),commands(kind,2.7,0),kind);assert.ok(!a.includes('null'),kind);designs.add(a);}
 assert.equal(designs.size,64);
});

test('VectorMotion channels freeze independently and combined freeze is deterministic',()=>{
 for(const [kind] of GRAPHICS.filter(g=>g[0].startsWith('vm-'))){
  const render=(t:number,flow:number,mechanism:number)=>{const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){(o as any)[k]=v;log.push([k,v]);return true;}}) as unknown as CanvasRenderingContext2D;drawAnimatedGraphic(ctx,{color:'#80d4c7',graphicKind:kind,graphicFlowSpeed:flow,graphicMechanismSpeed:mechanism},t,0,0,240,160);return JSON.stringify(log);};
  assert.equal(render(0,0,0),render(3,0,0),kind);
  // Assembly conveyor indexes on the mechanism clock with the arm
  // (dwell at the station), so it has no flow-channel element left;
  // soil erosion is the mirror case (rain/runoff are flow, the
  // slope itself has no mechanism).
  if(kind!=='vm-assembly-robot')assert.notEqual(render(0,1,0),render(3,1,0),kind);
  if(kind!=='vm-soil-erosion')assert.notEqual(render(0,0,1),render(3,0,1),kind);
 }
});



test('looping graphics never pop at the wrap (forest, battery, rocket)',()=>{
 // One 60fps frame either side of each loop boundary: state barely moves.
 const frame=1/60;
 for(const rate of [.12,.18]){ // forest loss / battery charge
  const before=loopTriangle(1-rate*frame), after=loopTriangle(rate*frame);
  assert.ok(Math.abs(after-before)<.01,`loop jump ${before} -> ${after}`);
  assert.equal(loopTriangle(0),0); assert.ok(Math.abs(loopTriangle(.5)-1)<1e-9);
 }
 // Trees shrink/regrow through intermediate sizes, never stump<->full in a frame.
 let prev=forestPresence(0,5);
 for(let p=0;p<=1;p+=.01){const v=forestPresence(p,5);assert.ok(Math.abs(v-prev)<.2);prev=v;}
 assert.equal(forestPresence(0,5),1); assert.equal(forestPresence(1,5),0);
 // Rocket is invisible at both ends of its loop, so the teleport is unseen,
 // and fully present mid-flight.
 assert.ok(rocketPose(0).alpha<1e-9); assert.ok(rocketPose(.999).alpha<.01);
 assert.ok(rocketPose(.5).alpha>.99);
 // The rise accelerates off the pad instead of leaving at full cruise
 // speed: endpoints and loop length unchanged (90 -> 27 over the
 // loop), velocity zero at f=0, peak 4/3 of mean at f=2/3, back to
 // exactly mean speed at f=1, and y falls monotonically throughout.
 assert.equal(rocketPose(0).y,90); assert.ok(Math.abs(rocketPose(.999999).y-27)<.001);
 const rocketVel=(f:number)=>(rocketPose(f).y-rocketPose(f+1e-6).y)/1e-6/63;
 assert.ok(Math.abs(rocketVel(0))<.001,`pad velocity ${rocketVel(0)}`);
 assert.ok(Math.abs(rocketVel(2/3)-4/3)<.001,`peak velocity ${rocketVel(2/3)}`);
 const topVel=(rocketPose(.999999-1e-6).y-rocketPose(.999999).y)/1e-6/63;
 assert.ok(Math.abs(topVel-1)<.001,`top velocity ${topVel}`);
 assert.ok(Math.abs(rocketPose(.5).y-(90-63*.375))<1e-9,'mid-flight below the old linear midpoint: still building speed');
 let prevY=rocketPose(0).y;
 for(let f=0;f<=1;f+=1/600){const y=rocketPose(f).y;assert.ok(y<=prevY+1e-12,`y rises at f=${f}`);prevY=y;}
 // First 60fps frame at the shipped rate (.17 loops/s) moves a small
 // fraction of the old constant step (63*.17/60 = .1785 units).
 const firstStep=rocketPose(0).y-rocketPose(.17/60).y;
 assert.ok(firstStep<.02,`first frame step ${firstStep}`);
 // Exhaust particles are born bright at the nozzle and dead-invisible at
 // the wrap, so the teleport back to the nozzle is never seen; alpha
 // only ever falls, by a small step per 60fps frame at the exhaust rate
 // (life 0.5s, so q advances 1/30 per frame).
 assert.equal(rocketExhaustAlpha(0),1); assert.equal(rocketExhaustAlpha(1),0);
 assert.ok(rocketExhaustAlpha(.999)<.001);
 let prevExhaust=rocketExhaustAlpha(0);
 for(let q=0;q<=1;q+=1/30){const v=rocketExhaustAlpha(q);assert.ok(v<=prevExhaust,`exhaust rises ${prevExhaust} -> ${v}`);assert.ok(prevExhaust-v<.06,`exhaust step ${prevExhaust} -> ${v}`);prevExhaust=v;}
 assert.equal(rocketExhaustAlpha(Number.NaN),0); assert.equal(rocketExhaustAlpha(2),0);
 // Exhaust runs on the rocket's intensity-scaled clock: at intensity
 // 1 the shipped rate is unchanged (2 lives/s, staggered by .1), at
 // half intensity a particle takes twice as long through its life,
 // and at zero intensity the exhaust is frozen with the rocket.
 assert.equal(ROCKET_EXHAUST_RATE,2);
 assert.ok(Math.abs(rocketExhaustParticle(0,.25,1).q-.5)<1e-12);
 assert.ok(Math.abs(rocketExhaustParticle(0,.25,.5).q-.25)<1e-12);
 assert.ok(Math.abs(rocketExhaustParticle(3,10,0).q-.3)<1e-12);
 assert.ok(Math.abs(rocketExhaustParticle(0,1,.5).q-rocketExhaustParticle(0,.5,1).q)<1e-12,'half intensity = half clock');
 assert.ok(Math.abs(rocketExhaustParticle(2,3,.5).wiggle-Math.sin(16+1.5))<1e-12);
 for(let i=0;i<10;i++){const q=rocketExhaustParticle(i,7.31,.7).q;assert.ok(q>=0&&q<1,`q in range ${q}`);}
});

test('flow elements fade at the wrap instead of teleporting at full alpha',()=>{
 // Packets/packages/coins/rain previously popped from travel end back
 // to start fully opaque. Alpha is 0 at both ends, 1 mid-travel, and
 // moves by a small step per 60fps frame at the fastest flow rate.
 assert.equal(flowAlpha(0),0); assert.ok(flowAlpha(.999)<.001);
 assert.equal(flowAlpha(.5),1); assert.equal(flowAlpha(.1),1); assert.equal(flowAlpha(.9),1);
 let prev=flowAlpha(0);
 for(let f=0;f<=1;f+=1/60){const v=flowAlpha(f);assert.ok(Math.abs(v-prev)<.3,`alpha step ${prev} -> ${v}`);prev=v;}
 // Symmetric ramp: entering and leaving look the same.
 for(const f of [.02,.05,.08])assert.ok(Math.abs(flowAlpha(f)-flowAlpha(1-f))<1e-9);
});

test('radar blips light when the sweep reaches them, then decay',()=>{
 const TAU=Math.PI*2, target=1.1;
 // Peak exactly as the sweep line passes; dark just before it arrives.
 assert.ok(Math.abs(radarBlip(target,target)-1)<1e-9);
 assert.ok(radarBlip(target-0.5,target)<0.05);
 // Monotone phosphor decay behind the sweep.
 let prev=radarBlip(target,target);
 for(let behind=0.1;behind<TAU-0.2;behind+=0.1){const v=radarBlip(target+behind,target);assert.ok(v<prev,`decay ${prev} -> ${v}`);prev=v;}
 // No single-frame pop at the directed sweep rate (1.5 rad/s, 60fps).
 let last=radarBlip(0,target);
 for(let a=0;a<=TAU;a+=1.5/60){const v=radarBlip(a,target);assert.ok(Math.abs(v-last)<0.35,`blip step ${last} -> ${v}`);last=v;}
});

test('mechanisms spin up from rest instead of starting at full speed',()=>{
 // First 60fps frame: raw layer time would already advance mechanisms a
 // full frame at full rate (factory rollers, wave phase 4 rad/s); the
 // spin-up clock barely moves, so velocity starts at zero.
 assert.equal(mechanismTime(0),0);
 assert.ok(mechanismTime(1/60)<0.0001,`first frame ${mechanismTime(1/60)}`);
 // Rate rises monotonically 0 -> 1 and never overspeeds; after the ramp
 // the clock runs at exact full rate with a constant half-ramp lag, so
 // steady motion (period, amplitude) is unchanged.
 let prevRate=0;
 for(let t=0.01;t<=2;t+=0.01){
  const rate=(mechanismTime(t)-mechanismTime(t-0.01))/0.01;
  assert.ok(rate>=prevRate-1e-9,`rate fell at ${t}`);
  assert.ok(rate<=1+1e-9,`overspeed at ${t}: ${rate}`);
  prevRate=rate;
 }
 assert.ok(Math.abs(mechanismTime(5)-4.55)<1e-12);
 assert.ok(Math.abs((mechanismTime(5)-mechanismTime(4))-1)<1e-12);
 // Wiring: the first rotate() a gear/turbine draws in its first frame is
 // the spun-up angle, not the raw full-speed angle.
 const firstRotate=(kind:'gears'|'turbine',t:number)=>{
  const angles:number[]=[];
  const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>{if(k==='rotate')angles.push(a[0] as number);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
  drawAnimatedGraphic(ctx,{graphicKind:kind,color:'#80d4c7',secondaryColor:'#f3b866'},t,0,0,240,160);
  return angles[0];
 };
 assert.ok(Math.abs(firstRotate('gears',1/60))<0.0002,`gear first frame ${firstRotate('gears',1/60)}`);
 assert.ok(Math.abs(firstRotate('turbine',1/60))<0.0002,`turbine first frame ${firstRotate('turbine',1/60)}`);
 // Steady state: one second apart, long after the ramp, a gear advances
 // exactly one radian (its raw rate) — spin-up changed only the start.
 assert.ok(Math.abs((firstRotate('gears',6)-firstRotate('gears',5))-1)<1e-9);
});

test('factory conveyor rollers roll at package speed instead of slipping',()=>{
 // Packages travel 194 units per cycle at 0.22 cycles per mechanism
 // second = 42.68 units/s; rollers used to spin at a flat 4 rad/s,
 // so packages slid faster than the rollers under them. Spoke angle
 // now derives from travel over the roller radius. Rollers also sat
 // at y=111 (top y=103), 11 units below the package bottoms at y=92
 // and mostly under the frame (92..105) — spinning under nothing.
 // Radius 6.5 is housed exactly by the 13-tall frame, top flush
 // with the frame top the packages ride on.
 const segments:number[][][]=[];let pending:number[]|null=null;
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='moveTo')pending=[a[0],a[1]];if(k==='lineTo'&&pending){segments.push([pending,[a[0],a[1]]]);pending=[a[0],a[1]];}};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},5,0,0,240,160);
 const spoke=segments.find(([a])=>a[0]===24&&a[1]===FACTORY_ROLLER_CENTRE_Y);
 assert.ok(spoke,'first roller spoke drawn');
 // Mechanism clock at t=5 is 4.55 (spin-up lag); angle = travel/radius.
 const angle=mechanismTime(5)*194*.22/FACTORY_ROLLER_RADIUS;
 assert.ok(Math.abs(spoke[1][0]-(24+6*Math.cos(angle)))<1e-9,`spoke x ${spoke[1][0]}`);
 assert.ok(Math.abs(spoke[1][1]-(FACTORY_ROLLER_CENTRE_Y+6*Math.sin(angle)))<1e-9,`spoke y ${spoke[1][1]}`);
 // Surface speed equals package speed exactly.
 const surface=(angle/mechanismTime(5))*FACTORY_ROLLER_RADIUS;
 assert.ok(Math.abs(surface-42.68)<1e-9,`roller surface ${surface} = package speed`);
 // Contact: roller top = package bottom, roller bottom = frame bottom.
 assert.equal(FACTORY_ROLLER_CENTRE_Y-FACTORY_ROLLER_RADIUS,FACTORY_PACKAGE_TOP+FACTORY_PACKAGE_HEIGHT,'roller top touches package bottom');
 assert.equal(FACTORY_ROLLER_CENTRE_Y+FACTORY_ROLLER_RADIUS,FACTORY_CONVEYOR_FRAME_Y+FACTORY_CONVEYOR_FRAME_HEIGHT,'roller bottom flush with frame');
 assert.ok(!segments.some(([a])=>a[1]===111),'old detached roller centre gone');
});

test('factory packages roll in opaque from offscreen instead of ghosting in',()=>{
 // Packages used to travel x=15+q*194 under the flow-alpha mask: at
 // q=0.05 one was fully inside the frame at alpha 0.5. Travel is now
 // offscreen-to-offscreen (-22..240) at the same 42.68 units/s, seven
 // packages keeping the old spacing, wrap fully out of frame.
 assert.ok(Math.abs(FACTORY_PACKAGE_SPEED-42.68)<1e-9);
 const frame=1/60;
 for(let i=0;i<FACTORY_PACKAGE_COUNT;i++){
  for(let m=0;m<20;m+=frame){
   const x0=factoryPackageX(i,m),x1=factoryPackageX(i,m+frame);
   if(x1>x0)assert.ok(Math.abs((x1-x0)/frame-FACTORY_PACKAGE_SPEED)<1e-6,`speed i=${i} m=${m}`);
   else assert.ok(x0+FACTORY_PACKAGE_WIDTH>240-1&&x1<0,`wrap offscreen i=${i} m=${m}: ${x0} -> ${x1}`);
  }
 }
 // Even spacing, always.
 for(const m of [0,0.37,2.9,11.3]){
  const xs=Array.from({length:FACTORY_PACKAGE_COUNT},(_,i)=>factoryPackageX(i,m)).sort((a,b)=>a-b);
  for(let i=0;i<FACTORY_PACKAGE_COUNT;i++){
   const gap=(xs[(i+1)%FACTORY_PACKAGE_COUNT]-xs[i]+FACTORY_PACKAGE_TRAVEL)%FACTORY_PACKAGE_TRAVEL;
   assert.ok(Math.abs(gap-FACTORY_PACKAGE_TRAVEL/FACTORY_PACKAGE_COUNT)<1e-9,`spacing m=${m}: ${gap}`);
  }
 }
 // Wiring: painter draws every package at the helper x, alpha untouched.
 const rects:{a:number[];alpha:number}[]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({a,alpha:(o as any).globalAlpha});};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},5,0,0,240,160);
 const packages=rects.filter(r=>r.a[1]===FACTORY_PACKAGE_TOP&&r.a[2]===FACTORY_PACKAGE_WIDTH&&r.a[3]===FACTORY_PACKAGE_HEIGHT);
 assert.equal(packages.length,FACTORY_PACKAGE_COUNT,'all packages drawn');
 assert.ok(packages.every(r=>r.alpha===1),'packages opaque, no ghost fade');
 const expected=Array.from({length:FACTORY_PACKAGE_COUNT},(_,i)=>factoryPackageX(i,mechanismTime(5))).sort((a,b)=>a-b);
 assert.deepEqual(packages.map(r=>r.a[0]).sort((a,b)=>a-b),expected,'packages at helper positions');
});

test('factory press ram stamps each package as it centres, never penetrating',()=>{
 // The ram used to hang static at y=54..69, 2 units above the
 // package top, while packages rolled under it forever. It now
 // dips harmonically over one package-spacing period, peaking
 // exactly when a package centre passes under the ram centre.
 const period=FACTORY_PACKAGE_TRAVEL/FACTORY_PACKAGE_COUNT/FACTORY_PACKAGE_SPEED;
 // Package 0 centres under the ram (x=109, centre 120) at
 // m*speed/travel=0.5; full dip there, ram bottom just touching.
 const stamp=0.5*FACTORY_PACKAGE_TRAVEL/FACTORY_PACKAGE_SPEED;
 assert.ok(Math.abs(factoryPackageX(0,stamp)+FACTORY_PACKAGE_WIDTH/2-120)<1e-9,'package centred at stamp');
 assert.ok(Math.abs(factoryPressDip(stamp)-FACTORY_PRESS_DIP)<1e-9,'full dip at stamp');
 assert.ok(Math.abs(FACTORY_PRESS_RAM_REST_Y+FACTORY_PRESS_DIP+FACTORY_PRESS_RAM_HEIGHT-FACTORY_PACKAGE_TOP)<1e-9,'ram touches package top, no penetration');
 // Fully raised half a period later, when the gap between two
 // packages is under the ram.
 assert.ok(Math.abs(factoryPressDip(stamp+period/2))<1e-9,'ram raised between packages');
 // Every package gets stamped: dip peaks once per period, and
 // whenever the dip is near full a package centre is near 120.
 const frame=1/60;
 let peaks=0,prev=factoryPressDip(0),prevStep=0;
 for(let m=frame;m<20;m+=frame){
  const dip=factoryPressDip(m);
  assert.ok(dip>=-1e-9&&dip<=FACTORY_PRESS_DIP+1e-9,`dip range m=${m}: ${dip}`);
  assert.ok(Math.abs(dip-prev)<0.5,`ram step per 60fps frame m=${m}: ${prev} -> ${dip}`);
  if(prevStep>0&&dip-prev<=0&&prev>FACTORY_PRESS_DIP-0.01)peaks++;
  prevStep=dip-prev;prev=dip;
  if(dip>FACTORY_PRESS_DIP-0.1){
   const nearest=Math.min(...Array.from({length:FACTORY_PACKAGE_COUNT},(_,i)=>Math.abs(factoryPackageX(i,m)+FACTORY_PACKAGE_WIDTH/2-120)));
   assert.ok(nearest<3,`near-full dip only over a centred package m=${m}: nearest centre ${nearest}`);
  }
 }
 assert.ok(peaks>=20,`one stamp per package period, got ${peaks} in 20s`);
 assert.equal(factoryPressDip(Number.NaN),factoryPressDip(0));
 // Wiring: painter draws the ram at rest+dip on the mechanism
 // clock, body unchanged.
 for(const t of [0.4,2.3,5,7.9]){
  const rects:number[][]=[];
  const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push(a);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
  drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},t,0,0,240,160);
  const ram=rects.find(a=>a[0]===FACTORY_PRESS_RAM_X&&a[2]===FACTORY_PRESS_RAM_WIDTH&&a[3]===FACTORY_PRESS_RAM_HEIGHT);
  assert.ok(ram,`ram drawn t=${t}`);
  assert.ok(Math.abs(ram[1]-(FACTORY_PRESS_RAM_REST_Y+factoryPressDip(mechanismTime(t))))<1e-9,`ram y t=${t}: ${ram[1]}`);
  assert.ok(rects.some(a=>a[0]===85&&a[1]===15&&a[2]===70&&a[3]===39),'press body unchanged');
 }
});

test('factory packages carry the stamp only after the press',()=>{
 // Ram touched every package as it centred, but the package leaving
 // looked identical to the one entering. Now unstamped before the
 // ram centre, stamped from the stamp moment until wrap.
 const stamp=0.5*FACTORY_PACKAGE_TRAVEL/FACTORY_PACKAGE_SPEED;
 assert.equal(FACTORY_STAMP_CENTRE_X,120);
 assert.equal(factoryPackageStamped(0,stamp-1/60),false,'unmarked approaching');
 assert.equal(factoryPackageStamped(0,stamp),true,'marked at stamp moment');
 assert.equal(factoryPackageStamped(0,stamp+2),true,'mark rides package out');
 // Every package flips exactly once per travel, at its centre
 // crossing, and the in-frame line always splits at the press:
 // left of ram unmarked, right of ram marked.
 for(let m=0;m<20;m+=1/60){
  for(let i=0;i<FACTORY_PACKAGE_COUNT;i++){
   const centre=factoryPackageX(i,m)+FACTORY_PACKAGE_WIDTH/2;
   assert.equal(factoryPackageStamped(i,m),centre>=120,`package ${i} m=${m}`);
  }
 }
 assert.equal(factoryPackageStamped(0,Number.NaN),factoryPackageStamped(0,0));
 // Wiring: painter rings exactly the stamped packages, at package
 // centre, radius from the helper constants.
 for(const t of [0.4,2.3,5,7.9]){
  const arcs:number[][]=[];
  const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='arc')arcs.push(a);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
  drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},t,0,0,240,160);
  const m=mechanismTime(t);
  const rings=arcs.filter(a=>a[2]===FACTORY_STAMP_RADIUS);
  const expected=Array.from({length:FACTORY_PACKAGE_COUNT},(_,i)=>i)
   .filter(i=>factoryPackageStamped(i,m))
   .map(i=>factoryPackageX(i,m)+FACTORY_PACKAGE_WIDTH/2).sort((a,b)=>a-b);
  assert.equal(rings.length,expected.length,`stamp rings t=${t}`);
  rings.map(a=>a[0]).sort((a,b)=>a-b).forEach((x,j)=>{
   assert.ok(Math.abs(x-expected[j])<1e-9,`ring ${j} x t=${t}`);
  });
  for(const a of rings)assert.equal(a[1],FACTORY_PACKAGE_TOP+14,'ring on package face');
 }
});

test('transfer coins slide bank to bank opaque instead of ghosting mid-air',()=>{
 // Coins used to travel x=72+f*96 under the flow-alpha mask: at f=0.05
 // one was fully in the open gap between the banks at alpha 0.5.
 // Travel is now 55..185 at the same 48 units/s, banks painted over
 // the coins, so emergence/entry and the wrap are hidden by a bank.
 assert.ok(Math.abs(COIN_SPEED-48)<1e-9);
 const frame=1/60;
 for(let i=0;i<COIN_COUNT;i++){
  for(let t=0;t<20;t+=frame){
   const x0=coinTransferX(i,t),x1=coinTransferX(i,t+frame);
   if(x1>x0)assert.ok(Math.abs((x1-x0)/frame-COIN_SPEED)<1e-6,`speed i=${i} t=${t}`);
   else assert.ok(x0-COIN_RADIUS>=175&&x1+COIN_RADIUS<=65,`wrap hidden in banks i=${i} t=${t}: ${x0} -> ${x1}`);
  }
 }
 // Even spacing, always.
 for(const t of [0,0.37,2.9,11.3]){
  const xs=Array.from({length:COIN_COUNT},(_,i)=>coinTransferX(i,t)).sort((a,b)=>a-b);
  for(let i=0;i<COIN_COUNT;i++){
   const gap=(xs[(i+1)%COIN_COUNT]-xs[i]+COIN_TRAVEL)%COIN_TRAVEL;
   assert.ok(Math.abs(gap-COIN_TRAVEL/COIN_COUNT)<1e-9,`spacing t=${t}: ${gap}`);
  }
 }
 // Wiring: painter draws every coin at the helper x, alpha untouched,
 // and paints the bank bodies after the coins so they occlude them.
 const events:{kind:string;a:number[];alpha:number}[]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='arc'||k==='fillRect')events.push({kind:k as string,a,alpha:(o as any).globalAlpha});};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'coins',color:'#80d4c7',secondaryColor:'#f3b866'},5,0,0,240,160);
 const coins=events.filter(e=>e.kind==='arc'&&e.a[1]===80&&e.a[2]===COIN_RADIUS);
 assert.equal(coins.length,COIN_COUNT,'all coins drawn');
 assert.ok(coins.every(e=>e.alpha===1),'coins opaque, no ghost fade');
 const expected=Array.from({length:COIN_COUNT},(_,i)=>coinTransferX(i,5)).sort((a,b)=>a-b);
 assert.deepEqual(coins.map(e=>e.a[0]).sort((a,b)=>a-b),expected,'coins at helper positions');
 const lastCoin=events.lastIndexOf(coins[coins.length-1]);
 const bankBodies=events.map((e,idx)=>({e,idx})).filter(({e})=>e.kind==='fillRect'&&e.a[1]===63&&e.a[2]===50&&e.a[3]===58);
 assert.equal(bankBodies.length,2,'both bank bodies drawn');
 assert.ok(bankBodies.every(({idx})=>idx>lastCoin),'banks painted over coins');
 assert.equal(COIN_TRAVEL_START+COIN_TRAVEL,185);
});

test('meshing gear teeth clear each other instead of interpenetrating',()=>{
 // Centres 78 apart, 12 teeth, tip radius 41, root radius 34, second
 // gear counter-rotates with a half-tooth phase offset. Tooth width 10
 // overlapped the mating tooth by ~0.6 square units at mesh; the
 // shipped width must give exactly zero sampled overlap at all angles,
 // and the tip must stop short of the mating root disc (78-41=37>34).
 const teeth=(cx:number,ang:number)=>Array.from({length:12},(_,i)=>{
  const a=ang+i*Math.PI/6,w=GEAR_TOOTH_WIDTH/2;
  return [[-w,-41],[w,-41],[w,-29],[-w,-29]].map(([x,y])=>[cx+x*Math.cos(a)-y*Math.sin(a),80+x*Math.sin(a)+y*Math.cos(a)]);
 });
 const inside=(p:number[],poly:number[][])=>{let s=0;for(let i=0;i<4;i++){const a=poly[i],b=poly[(i+1)%4];const cr=(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);if(cr){const sg=Math.sign(cr);if(s&&sg!==s)return false;s=sg;}}return true;};
 for(let k=0;k<180;k++){
  const th=k/180*Math.PI/6,A=teeth(81,th),B=teeth(159,-th+Math.PI/12);
  for(let x=112;x<=128;x+=0.4)for(let y=60;y<=100;y+=0.4){
   const p=[x,y];
   assert.ok(!(A.some(t=>inside(p,t))&&B.some(t=>inside(p,t))),`tooth overlap at angle ${th} point ${p}`);
  }
 }
 assert.ok(78-41>34,'tip clears mating root disc');
 // Wiring: the painter actually draws teeth at the shipped width.
 const rects:number[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:number[])=>{if(k==='fillRect')rects.push(a);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'gears',color:'#80d4c7',secondaryColor:'#f3b866'},2,0,0,240,160);
 const toothRects=rects.filter(r=>r[1]===-41&&r[3]===12);
 assert.equal(toothRects.length,24,'both gears draw 12 teeth');
 assert.ok(toothRects.every(r=>r[2]===GEAR_TOOTH_WIDTH&&r[0]===-GEAR_TOOTH_WIDTH/2),'teeth at shipped width');
});

test('pipeline packets travel the whole pipe at one speed',()=>{
 // Old form: one packet per segment on its own phase, so speed was
 // segment length x cycle rate (44/56/74.4/56/41.6 units/s) and at
 // each corner a packet faded out while another faded in — the
 // fluid never travelled the pipe. Now six packets walk the full
 // path by arc length at the old mean speed.
 const at=(t:number)=>pipelinePackets(t,1);
 assert.equal(at(0).length,6);
 // Evenly spaced along the path, always.
 for(const t of [0,0.37,2.9,11.3]){
  const d=at(t).map(p=>p.distance).sort((a,b)=>a-b);
  for(let i=0;i<6;i++){
   const gap=(d[(i+1)%6]-d[i]+PIPELINE_LENGTH)%PIPELINE_LENGTH;
   assert.ok(Math.abs(gap-PIPELINE_LENGTH/6)<1e-9,`spacing at t=${t}: ${gap}`);
  }
 }
 // Speed magnitude is the shipped constant inside every segment:
 // finite-difference each packet over one 60fps frame, skipping
 // frames that straddle a bend or the wrap.
 const frame=1/60;
 for(let t=0;t<8;t+=frame){
  const a=at(t),b=at(t+frame);
  for(let i=0;i<6;i++){
   if(b[i].distance<a[i].distance)continue; // wrap frame
   const step=Math.hypot(b[i].x-a[i].x,b[i].y-a[i].y);
   assert.ok(step<=PIPELINE_SPEED*frame+1e-9,`overspeed at t=${t}: ${step}`);
   // Straight travel covers the full step; only a bend frame's
   // chord is shorter, and never below the right-angle chord.
   assert.ok(step>=PIPELINE_SPEED*frame/Math.SQRT2-1e-9,`stall at t=${t}: ${step}`);
  }
 }
 // Continuity through a bend: positions either side of the first
 // corner (distance 85) are a hair apart, not a segment apart.
 const cornerT=85/PIPELINE_SPEED, eps=0.001;
 const before=at(cornerT-eps)[0], after=at(cornerT+eps)[0];
 assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<0.2,
  `corner jump ${before.x},${before.y} -> ${after.x},${after.y}`);
 assert.ok(before.alpha>0.99&&after.alpha>0.99,'no fade at the bend');
 // Alpha masks only the pipe ends: 0 at entry, 1 mid-pipe.
 assert.equal(at(0)[0].alpha,0);
 // The pipe runs past both frame edges, so packets enter and
 // leave opaque instead of fading at capped ends inside the
 // frame: entry x=-10 is fully offscreen (radius 3), and by
 // the frame edge x=0 the fade is already complete.
 assert.equal(PIPELINE_PATH[0][0],-10);
 assert.equal(PIPELINE_PATH[PIPELINE_PATH.length-1][0],250);
 assert.ok(PIPELINE_PATH[0][0]+PIPELINE_PACKET_RADIUS<0,'entry packet fully offscreen');
 const entering=at(10/PIPELINE_SPEED)[0];
 assert.ok(Math.abs(entering.x)<1e-9&&Math.abs(entering.alpha-1)<1e-9,`opaque at frame entry: x=${entering.x} alpha=${entering.alpha}`);
 const leaving=at((PIPELINE_LENGTH-10)/PIPELINE_SPEED)[0];
 assert.ok(Math.abs(leaving.x-240)<1e-9&&Math.abs(leaving.alpha-1)<1e-9,`opaque at frame exit: x=${leaving.x} alpha=${leaving.alpha}`);
 const mid=at((PIPELINE_LENGTH/2)/PIPELINE_SPEED)[0];
 assert.ok(Math.abs(mid.alpha-1)<1e-9,`mid alpha ${mid.alpha}`);
 // Wiring: the painter draws the helper's packets (radius-3 dots).
 const dots:number[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:number[])=>{if(k==='arc'&&a[2]===3)dots.push([a[0],a[1]]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'pipeline',color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
 const want=at(1.3).map(p=>[p.x,p.y]);
 assert.equal(dots.length,6,'six flow packets drawn');
 for(let i=0;i<6;i++)assert.ok(Math.abs(dots[i][0]-want[i][0])<1e-9&&Math.abs(dots[i][1]-want[i][1])<1e-9,`packet ${i} at helper position`);
});

test('network and chip packets travel at one speed, chip through the bend',()=>{
 // Old form advanced packets by phase fraction: network diagonals
 // ran ~62 units/s against ~40 on short edges, and chip packets
 // faded at the pin-trace bend up to 16 units short of the end.
 const nodes=[[22,80],[80,25],[80,135],[150,48],[150,113],[218,80]] as const;
 const edges=[[0,1],[0,2],[1,3],[1,4],[2,3],[2,4],[3,5],[4,5]] as const;
 const frame=1/60;
 // Same speed magnitude on the longest and shortest network edge.
 for(const [a,b] of edges){
  const path=[nodes[a],nodes[b]];
  for(let t=0;t<3;t+=frame){
   const p=flowPacketPosition(path,t,NETWORK_PACKET_SPEED,.13);
   const q=flowPacketPosition(path,t+frame,NETWORK_PACKET_SPEED,.13);
   if(q.distance<p.distance)continue; // wrap frame
   const step=Math.hypot(q.x-p.x,q.y-p.y);
   assert.ok(Math.abs(step-NETWORK_PACKET_SPEED*frame)<1e-9,`edge ${a}-${b} step ${step} at t=${t}`);
  }
 }
 // Chip pin trace: packet rounds the bend and reaches the pin end.
 const pin=[[82,48],[158,48],[158,32]] as const; // i=0, sign=+1 geometry mirrored
 const bendT=76/CHIP_PACKET_SPEED, eps=0.001;
 const before=flowPacketPosition(pin,bendT-eps,CHIP_PACKET_SPEED);
 const after=flowPacketPosition(pin,bendT+eps,CHIP_PACKET_SPEED);
 assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<0.1,'no jump at the bend');
 assert.ok(before.alpha>0.99&&after.alpha>0.99,'no fade at the bend');
 const nearEnd=flowPacketPosition(pin,(92-2)/CHIP_PACKET_SPEED,CHIP_PACKET_SPEED);
 assert.ok(Math.abs(nearEnd.x-158)<1e-9&&Math.abs(nearEnd.y-34)<1e-9,`reaches pin leg: ${nearEnd.x},${nearEnd.y}`);
 assert.equal(flowPacketPosition(pin,0,CHIP_PACKET_SPEED).alpha,0,'alpha masks the wrap');
 // Wiring: painter draws helper positions (radius-3 dots) for both.
 for(const [kind,want] of [
  ['network',edges.map(([a,b],i)=>flowPacketPosition([nodes[a],nodes[b]],1.3,NETWORK_PACKET_SPEED,i*.13))],
  ['chip',Array.from({length:10},(_,k)=>{
    const i=Math.floor(k/2),sign=k%2?1:-1,yy=48+i*15;
    return flowPacketPosition([[120+sign*38,yy],[120+sign*(76+i*4),yy],[120+sign*(76+i*4),yy+(i-2)*8]],1.3,CHIP_PACKET_SPEED,i*.17);
  })],
 ] as const){
  const dots:number[][]=[];
  const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:number[])=>{if(k==='arc'&&a[2]===3)dots.push([a[0],a[1]]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
  drawAnimatedGraphic(ctx,{graphicKind:kind,color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
  // Network nodes also draw radius-3 dots; every packet position
  // must be among the drawn dots, in painter order for chip.
  want.forEach((p,i)=>assert.ok(dots.some(d=>Math.abs(d[0]-p.x)<1e-9&&Math.abs(d[1]-p.y)<1e-9),`${kind} packet ${i} at helper position`));
  if(kind==='chip')assert.equal(dots.length,want.length,'chip packet count');
 }
});

test('solar charge packet comes down the drop wire through the bend',()=>{
 // Old form travelled only the horizontal leg by phase fraction,
 // fading in at the corner: charge never left the panel. It now
 // walks the whole 107-unit wire at its old linear speed.
 const frame=1/60;
 for(let t=0;t<3;t+=frame){
  const p=flowPacketPosition(SOLAR_WIRE_PATH,t,SOLAR_PACKET_SPEED);
  const q=flowPacketPosition(SOLAR_WIRE_PATH,t+frame,SOLAR_PACKET_SPEED);
  if(q.distance<p.distance)continue; // wrap frame
  const step=Math.hypot(q.x-p.x,q.y-p.y);
  // Chord across the right-angle bend is shorter (min step/sqrt(2)).
  assert.ok(step<=SOLAR_PACKET_SPEED*frame+1e-9&&step>SOLAR_PACKET_SPEED*frame*.7,`step ${step} at t=${t}`);
 }
 // On the vertical leg early, rounds the bend without jump or fade,
 // and reaches the output end.
 const drop=flowPacketPosition(SOLAR_WIRE_PATH,11/SOLAR_PACKET_SPEED,SOLAR_PACKET_SPEED);
 assert.ok(Math.abs(drop.x-125)<1e-9&&Math.abs(drop.y-128)<1e-9,`drop leg ${drop.x},${drop.y}`);
 const bendT=22/SOLAR_PACKET_SPEED, eps=0.001;
 const before=flowPacketPosition(SOLAR_WIRE_PATH,bendT-eps,SOLAR_PACKET_SPEED);
 const after=flowPacketPosition(SOLAR_WIRE_PATH,bendT+eps,SOLAR_PACKET_SPEED);
 assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<0.2,'no jump at the bend');
 assert.ok(before.alpha>0.99&&after.alpha>0.99,'no fade at the bend');
 const nearEnd=flowPacketPosition(SOLAR_WIRE_PATH,105/SOLAR_PACKET_SPEED,SOLAR_PACKET_SPEED);
 assert.ok(Math.abs(nearEnd.x-208)<1e-9&&Math.abs(nearEnd.y-139)<1e-9,`reaches output end: ${nearEnd.x},${nearEnd.y}`);
 assert.equal(flowPacketPosition(SOLAR_WIRE_PATH,0,SOLAR_PACKET_SPEED).alpha,0,'alpha masks the wrap');
 // Wiring: painter draws the packet (only radius-3 dot) at the
 // helper position.
 const dots:number[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:number[])=>{if(k==='arc'&&a[2]===3)dots.push([a[0],a[1]]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'solar',color:'#80d4c7',secondaryColor:'#f3b866'},0.13,0,0,240,160);
 const want=flowPacketPosition(SOLAR_WIRE_PATH,0.13,SOLAR_PACKET_SPEED);
 assert.equal(dots.length,1,'one charge packet drawn');
 assert.ok(Math.abs(dots[0][0]-want.x)<1e-9&&Math.abs(dots[0][1]-want.y)<1e-9,'packet at helper position');
});

test('orbit planets clear the star and each other at every angle',()=>{
 // Old inner ellipse: semi-minor 32*.55=17.6 < star radius 18, so
 // the planet (radius 5) crossed the star's face twice a revolution.
 assert.ok(32*ORBIT_ELLIPSE_RATIO<ORBIT_STAR_RADIUS,'old inner orbit really did cross the star');
 for(const planet of ORBIT_PLANETS){
  assert.ok(planet.radius*ORBIT_ELLIPSE_RATIO>=ORBIT_STAR_RADIUS+planet.planetRadius,
   `orbit ${planet.radius} clears the star at its closest`);
 }
 for(let i=0;i<ORBIT_PLANETS.length-1;i++){
  const gap=(ORBIT_PLANETS[i+1].radius-ORBIT_PLANETS[i].radius)*ORBIT_ELLIPSE_RATIO;
  assert.ok(gap>=ORBIT_PLANETS[i].planetRadius+ORBIT_PLANETS[i+1].planetRadius,
   `orbits ${i}/${i+1} cannot overlap`);
 }
 // Sampled over 30s of mechanism clock at 60fps: no planet ever
 // touches the star or another planet, and all stay in frame.
 for(let frame=0;frame<=30*60;frame++){
  const m=mechanismTime(frame/60);
  const planets=[0,1,2].map(i=>orbitPlanetPosition(i,m,1));
  for(const planet of planets){
   assert.ok(Math.hypot(planet.x-120,planet.y-80)>=ORBIT_STAR_RADIUS+planet.planetRadius-1e-9,
    `planet touches star at frame ${frame}`);
   assert.ok(planet.x-planet.planetRadius>=0&&planet.x+planet.planetRadius<=240
    &&planet.y-planet.planetRadius>=0&&planet.y+planet.planetRadius<=160,'planet in frame');
  }
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
   assert.ok(Math.hypot(planets[i].x-planets[j].x,planets[i].y-planets[j].y)
    >=planets[i].planetRadius+planets[j].planetRadius-1e-9,
    `planets ${i}/${j} overlap at frame ${frame}`);
  }
 }
 // Wiring: painter draws star and planets at the helper positions.
 const dots:number[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:number[])=>{if(k==='arc')dots.push([a[0],a[1],a[2]]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'orbit',color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
 assert.equal(dots.length,4,'star plus three planets drawn');
 assert.deepEqual(dots[0],[120,80,ORBIT_STAR_RADIUS],'star drawn first');
 [0,1,2].forEach(i=>{
  const want=orbitPlanetPosition(i,mechanismTime(1.3),1);
  assert.ok(Math.abs(dots[i+1][0]-want.x)<1e-9&&Math.abs(dots[i+1][1]-want.y)<1e-9
   &&dots[i+1][2]===want.planetRadius,`planet ${i} at helper position`);
 });
});

test('water-cycle rain falls from the cloud, straight down, into the water',()=>{
 // Cloud puffs span x=72..170, but rain columns used to run
 // x=145..199 — four of seven fell from empty sky right of the
 // cloud — and each streak slanted -4 over 8 while x never moved.
 // The fall also ended at y=116 (streak bottom 124), fade spent,
 // so drops vanished mid-air above the water surface y=130.
 for(let i=0;i<WATER_CYCLE_RAIN_COUNT;i++){
  const drop=waterCycleRainDrop(i,0);
  assert.ok(drop.x>=WATER_CYCLE_CLOUD_LEFT&&drop.x<=WATER_CYCLE_CLOUD_RIGHT,
   `column ${i} under cloud: ${drop.x}`);
  // And clear of the mountain (base ends x=100, slope surface
  // y=114 at x=84): no column rains through rock to the water.
  assert.ok(drop.x>WATER_CYCLE_MOUNTAIN_RIGHT,`column ${i} clear of mountain: ${drop.x}`);
 }
 // Fall speed unchanged at 30 units/s over the longer 64-unit
 // fall, x fixed per column, alpha masked at both wrap ends.
 // Every column's streak bottom crosses the water surface while
 // still at full alpha, then dissolves inside the water.
 const frame=1/60;
 for(let i=0;i<WATER_CYCLE_RAIN_COUNT;i++){
  let landed=false;
  for(let t=0;t<20;t+=frame){
   const a=waterCycleRainDrop(i,t),b=waterCycleRainDrop(i,t+frame);
   assert.equal(b.x,a.x,`column ${i} x fixed`);
   assert.ok(a.y>=WATER_CYCLE_RAIN_TOP&&a.y<=WATER_CYCLE_WATER_TOP,`y in fall i=${i} t=${t}: ${a.y}`);
   assert.ok(a.alpha>=0&&a.alpha<=1,`alpha in range i=${i} t=${t}`);
   if(a.y+WATER_CYCLE_RAIN_STREAK>=WATER_CYCLE_WATER_TOP&&a.alpha===1)landed=true;
   if(b.y>a.y)assert.ok(Math.abs((b.y-a.y)/frame-WATER_CYCLE_RAIN_SPEED)<1e-6,`fall speed i=${i} t=${t}: ${(b.y-a.y)/frame}`);
   else assert.ok(a.alpha<0.03&&b.alpha<0.03,`wrap masked i=${i} t=${t}: ${a.alpha} -> ${b.alpha}`);
  }
  assert.ok(landed,`column ${i} streak enters the water at full alpha`);
 }
 // Wiring: painter streaks are vertical segments at the helper
 // positions (lineWidth 3 distinguishes rain from other strokes).
 const segments:{pts:number[][];width:number}[]=[];
 let current:number[][]=[],width=0;
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='beginPath')current=[];if(k==='moveTo'||k==='lineTo')current.push(a);if(k==='stroke')segments.push({pts:current,width});};},set(o,k,v){(o as any)[k]=v;if(k==='lineWidth')width=v as number;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'water-cycle',color:'#80d4c7',secondaryColor:'#f3b866'},2.3,0,0,240,160);
 const rain=segments.filter(sg=>sg.width===3&&sg.pts.length===2);
 assert.equal(rain.length,WATER_CYCLE_RAIN_COUNT,'all rain columns drawn');
 rain.forEach((sg,i)=>{
  const want=waterCycleRainDrop(i,2.3);
  assert.ok(Math.abs(sg.pts[0][0]-want.x)<1e-9&&Math.abs(sg.pts[0][1]-want.y)<1e-9,`column ${i} at helper position`);
  assert.equal(sg.pts[1][0],sg.pts[0][0],`column ${i} streak vertical`);
  assert.equal(sg.pts[1][1]-sg.pts[0][1],WATER_CYCLE_RAIN_STREAK,`column ${i} streak length`);
 });
});

test('water-cycle evaporation rises from open water, not through the mountain',()=>{
 // Mountain triangle (5,130)-(60,90)-(100,130): surface y=92..108
 // over the old evaporation columns x=35..71, yet dots rose from
 // y=125 there — 17..33 units inside the rock, emerging from the
 // slope at full alpha after 26..51% of each cycle.
 const mountainSurface=(x:number)=>x<=60?130-(x-5)*40/55:90+(x-60);
 const frame=1/60;
 for(let i=0;i<WATER_CYCLE_EVAPORATION_COUNT;i++){
  for(let t=0;t<20;t+=frame){
   const a=waterCycleEvaporationDot(i,t),b=waterCycleEvaporationDot(i,t+frame);
   assert.ok(a.x>WATER_CYCLE_MOUNTAIN_RIGHT,`column ${i} clear of mountain: ${a.x}`);
   assert.ok(a.x>WATER_CYCLE_CLOUD_RIGHT,`column ${i} clear of rain zone: ${a.x}`);
   assert.ok(a.y<=125&&a.y>=60,`y in rise range i=${i} t=${t}: ${a.y}`);
   assert.ok(a.alpha>=0&&a.alpha<=1,`alpha in range i=${i} t=${t}`);
   assert.equal(b.x,a.x,`column ${i} x fixed`);
   if(b.y<a.y)assert.ok(Math.abs((a.y-b.y)/frame-26)<1e-6,`rise speed i=${i} t=${t}: ${(a.y-b.y)/frame}`);
   else assert.ok(a.alpha<0.03&&b.alpha<0.03,`wrap masked i=${i} t=${t}: ${a.alpha} -> ${b.alpha}`);
  }
 }
 // Sanity: the old columns really were inside the mountain.
 for(let i=0;i<5;i++)assert.ok(125>mountainSurface(35+i*9),`old column ${i} started inside rock`);
 // Wiring: painter dots (r=3 arcs right of the cloud) sit at the
 // helper positions; cloud puffs are r=19, rain is strokes.
 const dots:number[][]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='arc')dots.push([a[0],a[1],a[2]]);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'water-cycle',color:'#80d4c7',secondaryColor:'#f3b866'},2.3,0,0,240,160);
 const vapour=dots.filter(d=>d[2]===3);
 assert.equal(vapour.length,WATER_CYCLE_EVAPORATION_COUNT,'all evaporation dots drawn');
 vapour.forEach((d,i)=>{
  const want=waterCycleEvaporationDot(i,2.3);
  assert.ok(Math.abs(d[0]-want.x)<1e-9&&Math.abs(d[1]-want.y)<1e-9,`dot ${i} at helper position`);
 });
});

test('forest stump grows as its tree is lost, never popping in full-size',()=>{
 // The stump used to draw at full 8x5 the first frame presence
 // dropped below 1, while the tree was still 99.99% standing.
 assert.deepEqual(forestStumpSize(1),{w:0,h:0});
 assert.deepEqual(forestStumpSize(0),{w:8,h:5});
 assert.deepEqual(forestStumpSize(Number.NaN),{w:0,h:0});
 // Over the whole loss/regrowth loop at 60fps, every tree's stump
 // moves by a small step per frame and is the exact complement of
 // presence; at full presence there is no stump at all.
 const frame=1/60;
 for(let i=0;i<12;i++){
  let prev=forestStumpSize(forestPresence(loopTriangle(0),i));
  for(let t=0;t<=1/.12;t+=frame){
   const presence=forestPresence(loopTriangle(t*.12),i);
   const stump=forestStumpSize(presence);
   assert.ok(Math.abs(stump.w-8*(1-presence))<1e-12,`stump complement i=${i} t=${t}`);
   assert.ok(Math.abs(stump.w-prev.w)<1,`stump step i=${i} t=${t}: ${prev.w} -> ${stump.w}`);
   if(presence>.99)assert.ok(stump.w<.08,`stump barely there under near-full tree i=${i}: ${stump.w}`);
   if(presence===1)assert.equal(stump.w,0,`no stump under standing tree i=${i}`);
   prev=stump;
  }
 }
 // Wiring: at progress ~0.54 tree 6 (a=23,b=125) is half lost, so
 // the painter's stump rect there is the helper size, anchored at
 // the tree base — not the old full 8x5.
 const t=Math.acos(1-2*.54)/(2*Math.PI)/.12;
 const presence=forestPresence(loopTriangle(t*.12),6);
 assert.ok(presence>.4&&presence<.6,`tree 6 half lost: ${presence}`);
 const want=forestStumpSize(presence);
 const rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];
 let fill='';
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3],fill});};},set(o,k,v){(o as any)[k]=v;if(k==='fillStyle')fill=v as string;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'forest',color:'#80d4c7',secondaryColor:'#f3b866'},t,0,0,240,160);
 const stump=rects.find(r=>r.fill==='#f3b866'&&Math.abs(r.w-want.w)<1e-9&&Math.abs(r.h-want.h)<1e-9);
 assert.ok(stump,'partial stump drawn at helper size');
 assert.ok(Math.abs(stump!.x-(23-want.w/2))<1e-9&&Math.abs(stump!.y-(126-want.h))<1e-9,
  `stump anchored at tree base: ${stump!.x},${stump!.y}`);
});

test('traffic cars face their direction of travel, mirrored between lanes',()=>{
 const right=trafficCarPose(0),left=trafficCarPose(1);
 assert.equal(right.direction,1);assert.equal(left.direction,-1);
 // Headlight on the leading edge, tail light trailing, cabin rearward.
 assert.ok(right.headlightX>TRAFFIC_CAR_WIDTH/2&&right.tailX<TRAFFIC_CAR_WIDTH/2);
 assert.ok(left.headlightX<TRAFFIC_CAR_WIDTH/2&&left.tailX>TRAFFIC_CAR_WIDTH/2);
 assert.ok(right.cabinX+6<TRAFFIC_CAR_WIDTH/2,'rightward cabin rearward');
 assert.ok(left.cabinX+6>TRAFFIC_CAR_WIDTH/2,'leftward cabin rearward');
 // Exact mirror: every offset in one lane is width-minus in the other.
 assert.equal(left.cabinX,TRAFFIC_CAR_WIDTH-12-right.cabinX);
 assert.equal(left.headlightX,TRAFFIC_CAR_WIDTH-3-right.headlightX);
 assert.equal(left.tailX,TRAFFIC_CAR_WIDTH-3-right.tailX);
 // Wheels mirror too: same front/rear overhang in both lanes.
 assert.deepEqual([...right.wheelX],[5,23]);
 assert.deepEqual([...left.wheelX],[TRAFFIC_CAR_WIDTH-TRAFFIC_WHEEL_WIDTH-23,TRAFFIC_CAR_WIDTH-TRAFFIC_WHEEL_WIDTH-5]);
 const frontInset=(pose:typeof right)=>pose.direction===1?TRAFFIC_CAR_WIDTH-(pose.wheelX[1]+TRAFFIC_WHEEL_WIDTH):pose.wheelX[0];
 const rearInset=(pose:typeof right)=>pose.direction===1?pose.wheelX[0]:TRAFFIC_CAR_WIDTH-(pose.wheelX[1]+TRAFFIC_WHEEL_WIDTH);
 assert.equal(frontInset(right),1);assert.equal(frontInset(left),1);
 assert.equal(rearInset(right),5);assert.equal(rearInset(left),5);
 // Wiring: painter draws headlights at helper offsets in both lanes.
 const rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];let fill='';
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3],fill});};},set(o,k,v){(o as any)[k]=v;if(k==='fillStyle')fill=v as string;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'traffic',color:'#80d4c7',secondaryColor:'#f3b866'},1,0,0,240,160);
 const lights=rects.filter(r=>r.fill==='#f8fafc');
 assert.equal(lights.length,8,'one headlight per car');
 assert.equal(lights.filter(r=>r.y===52).length,4,'lane 0 headlights');
 assert.equal(lights.filter(r=>r.y===95).length,4,'lane 1 headlights');
 // Wiring: 8 cars x 2 wheels x 2 sides, at helper offsets.
 const wheels=rects.filter(r=>r.w===TRAFFIC_WHEEL_WIDTH&&r.h===3);
 assert.equal(wheels.length,32,'one wheel pair per car side');
});

test('factory press ram stays engaged with its housing through the dip',()=>{
 // The ram used to be 15 tall from y=48: at full dip its top sat
 // at y=56, 2 units below the housing bottom (y=54) — detached
 // in mid-air at the exact stamp moment. The body now extends
 // up into the housing; the bottom edge is unchanged.
 assert.equal(FACTORY_PRESS_RAM_REST_Y+FACTORY_PRESS_RAM_HEIGHT,63,'rest bottom unchanged');
 assert.equal(FACTORY_PRESS_DIP,8,'dip unchanged');
 const frame=1/60;
 for(let m=0;m<20;m+=frame){
  const top=FACTORY_PRESS_RAM_REST_Y+factoryPressDip(m);
  const bottom=top+FACTORY_PRESS_RAM_HEIGHT;
  assert.ok(top<FACTORY_PRESS_HOUSING_BOTTOM,`ram engaged at m=${m}: top ${top}`);
  assert.ok(FACTORY_PRESS_HOUSING_BOTTOM-top>=6,`overlap at m=${m}: ${FACTORY_PRESS_HOUSING_BOTTOM-top}`);
  assert.ok(bottom<=FACTORY_PACKAGE_TOP,`never penetrates package at m=${m}: ${bottom}`);
 }
 // Wiring: painter draws the ram at helper geometry and the
 // housing over its top, so the visible ram emerges from the
 // housing with no gap at any phase.
 for(const t of [0,0.4,1.3,2.9]){
  const rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];let fill='';
  const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3],fill});};},set(o,k,v){(o as any)[k]=v;if(k==='fillStyle')fill=v as string;return true;}}) as unknown as CanvasRenderingContext2D;
  drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},t,0,0,240,160);
  const ramIndex=rects.findIndex(r=>r.x===FACTORY_PRESS_RAM_X&&r.w===FACTORY_PRESS_RAM_WIDTH&&r.h===FACTORY_PRESS_RAM_HEIGHT);
  const housingIndex=rects.findIndex(r=>r.x===FACTORY_PRESS_HOUSING_X&&r.y===FACTORY_PRESS_HOUSING_Y&&r.w===FACTORY_PRESS_HOUSING_WIDTH&&r.h===FACTORY_PRESS_HOUSING_HEIGHT);
  assert.ok(ramIndex>=0&&housingIndex>ramIndex,`ram under housing at t=${t}`);
  const ram=rects[ramIndex];
  assert.ok(Math.abs(ram.y-(FACTORY_PRESS_RAM_REST_Y+factoryPressDip(mechanismTime(t))))<1e-9,`ram y t=${t}: ${ram.y}`);
  assert.ok(ram.y<FACTORY_PRESS_HOUSING_BOTTOM&&ram.y+ram.h>FACTORY_PRESS_HOUSING_BOTTOM,`visible ram continuous t=${t}`);
 }
});

test('factory press housing stands on gantry legs, not floating',()=>{
 // Housing bottom y=54, conveyor frame top y=92: a 38-unit gap
 // with nothing under the housing but the ram. Legs now span
 // exactly that gap at both housing ends, clear of the ram.
 assert.equal(FACTORY_CONVEYOR_FRAME_Y-FACTORY_PRESS_HOUSING_BOTTOM,38,'old floating gap');
 for(const legX of FACTORY_PRESS_LEG_X){
  assert.ok(legX>=FACTORY_PRESS_HOUSING_X&&legX+FACTORY_PRESS_LEG_WIDTH<=FACTORY_PRESS_HOUSING_X+FACTORY_PRESS_HOUSING_WIDTH,`leg ${legX} under housing`);
  assert.ok(legX+FACTORY_PRESS_LEG_WIDTH<=FACTORY_PRESS_RAM_X||legX>=FACTORY_PRESS_RAM_X+FACTORY_PRESS_RAM_WIDTH,`leg ${legX} clear of ram`);
 }
 // Wiring: painter draws both legs housing-bottom to frame-top,
 // behind the packages (load passes in front of the press frame).
 const rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];let fill='';
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3],fill});};},set(o,k,v){(o as any)[k]=v;if(k==='fillStyle')fill=v as string;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
 const legIndexes=FACTORY_PRESS_LEG_X.map(legX=>rects.findIndex(r=>r.x===legX&&r.y===FACTORY_PRESS_HOUSING_BOTTOM&&r.w===FACTORY_PRESS_LEG_WIDTH&&r.h===FACTORY_CONVEYOR_FRAME_Y-FACTORY_PRESS_HOUSING_BOTTOM));
 assert.ok(legIndexes.every(i=>i>=0),`legs drawn ${legIndexes}`);
 const firstPackage=rects.findIndex(r=>r.y===FACTORY_PACKAGE_TOP&&r.w===FACTORY_PACKAGE_WIDTH);
 assert.ok(firstPackage>Math.max(...legIndexes),'packages pass in front of legs');
 const housingIndex=rects.findIndex(r=>r.x===FACTORY_PRESS_HOUSING_X&&r.y===FACTORY_PRESS_HOUSING_Y);
 assert.ok(housingIndex>firstPackage,'housing still over ram/packages');
});

test('forest rows stand on their own ground, back row not floating',()=>{
 // Back-row bases sat at y=90 while the only ground band was at
 // y=125: six trees and their stumps floated 35 units above soil.
 for(let i=0;i<FOREST_TREE_COUNT;i++){
  const base=forestTreeBase(i);
  assert.equal(base.y,FOREST_ROW_BASE_Y[base.row],`tree ${i} base on its row ground`);
  assert.equal(base.x,23+(i%6)*38,`tree ${i} x unchanged`);
 }
 assert.deepEqual(forestTreeBase(FOREST_TREE_COUNT),forestTreeBase(0));
 // Wiring: painter draws a ground band topped exactly at each
 // row's base, back band meeting the front band with no gap, and
 // back-row trunks end inside the back band, not above it.
 const rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];let fill='';
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3],fill});};},set(o,k,v){(o as any)[k]=v;if(k==='fillStyle')fill=v as string;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'forest',color:'#80d4c7',secondaryColor:'#f3b866'},0,0,0,240,160);
 const back=rects.find(r=>r.x===12&&r.y===FOREST_ROW_BASE_Y[0]&&r.w===216);
 const front=rects.find(r=>r.x===12&&r.y===FOREST_ROW_BASE_Y[1]&&r.w===216&&r.h===22);
 assert.ok(back,'back ground band drawn at back-row base');
 assert.ok(front,'front ground band drawn at front-row base');
 assert.equal(back!.y+back!.h,front!.y,'bands meet, no gap under back row');
 assert.notEqual(back!.fill,front!.fill,'back band darker, depth reads');
 const trunk=rects.find(r=>r.fill==='#f3b866'&&Math.abs(r.x-(23-2*.85))<1e-9);
 assert.ok(trunk,'back-row trunk drawn');
 assert.ok(trunk!.y+trunk!.h>back!.y&&trunk!.y+trunk!.h<front!.y,
  `back trunk grounded in back band: bottom ${trunk!.y+trunk!.h}`);
});

test('ECG spike enters with the contraction, intensity never changes rate',()=>{
 // Old trace phase had no offset: at peak contraction the nearest
 // spike peak was already at x=130, 40 units into the trace, and
 // intensity multiplied only the trace frequency so heart and ECG
 // drifted apart. Peak contraction is at m=0.25/rate.
 const peak=0.25/HEART_BEAT_RATE;
 assert.ok(Math.abs(heartScale(peak,1)-1.12)<1e-12,'full contraction at peak');
 assert.ok(Math.abs(heartScale(peak,.5)-1.06)<1e-12,'intensity scales contraction');
 for(const k of [1,.5,.25]){
  assert.ok(Math.abs(heartEcgOffset(0,peak,k)+30*k)<1e-9,`spike peak at trace start, intensity ${k}`);
  assert.ok(Math.abs(heartEcgOffset(HEART_ECG_WAVELENGTH,peak,k)+30*k)<1e-9,'next spike one wavelength on');
  // Same peak timing one beat later at every intensity: no drift.
  assert.ok(Math.abs(heartEcgOffset(0,peak+1/HEART_BEAT_RATE,k)+30*k)<1e-9,'next beat still synced');
  assert.ok(Math.abs(heartScale(peak+1/HEART_BEAT_RATE,k)-heartScale(peak,k))<1e-12,'heart period matches');
 }
 assert.equal(heartEcgOffset(0,peak,0),0,'zero intensity flat trace');
 assert.equal(heartScale(peak,0),1,'zero intensity no contraction');
 // Wiring: at layer time whose mechanism clock is the beat peak
 // (mechanismTime(t)=t-0.45 past the ramp), painter draws spike
 // peaks at the trace start and each wavelength, not at x=130.
 const pts:number[][]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='moveTo'||k==='lineTo')pts.push(a);};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'heart',color:'#80d4c7',secondaryColor:'#f3b866'},peak+1/HEART_BEAT_RATE+0.45,0,0,240,160);
 for(const x of [HEART_ECG_TRACE_X,HEART_ECG_TRACE_X+HEART_ECG_WAVELENGTH,HEART_ECG_TRACE_X+2*HEART_ECG_WAVELENGTH])
  assert.ok(pts.some(([px,py])=>Math.abs(px-x)<1e-9&&Math.abs(py-(HEART_ECG_TRACE_Y-30))<1e-9),`spike peak drawn at x=${x}`);
 assert.ok(!pts.some(([px,py])=>Math.abs(px-130)<1e-9&&Math.abs(py-(HEART_ECG_TRACE_Y-30))<1e-9),'old early spike gone');
});

test('factory packages rest on the conveyor frame, not hovering',()=>{
 // Package top y=71 at old height 20 put the bottom at y=91, one
 // unit above the frame top y=92 — hovering over its own belt.
 assert.equal(FACTORY_PACKAGE_TOP+FACTORY_PACKAGE_HEIGHT,FACTORY_CONVEYOR_FRAME_Y,'package bottom = frame top exact');
 assert.equal(FACTORY_PACKAGE_HEIGHT,21);
 const rects:{x:number;y:number;w:number;h:number}[]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3]});};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
 const packages=rects.filter(r=>r.y===FACTORY_PACKAGE_TOP&&r.w===FACTORY_PACKAGE_WIDTH);
 assert.equal(packages.length,FACTORY_PACKAGE_COUNT,'all packages drawn');
 assert.ok(packages.every(r=>r.h===FACTORY_PACKAGE_HEIGHT&&r.y+r.h===FACTORY_CONVEYOR_FRAME_Y),'every package bottom on frame');
 assert.ok(!rects.some(r=>r.y===FACTORY_PACKAGE_TOP&&r.h===20),'old hovering height gone');
});

test('battery charge cells are equal segments of the fill',()=>{
 // Dividers used to sit at 42+i*19-2 across the 151-wide fill:
 // cells measured 17, 19x6 and 20 — first narrower, last wider.
 assert.equal(BATTERY_SEGMENT_WIDTH,BATTERY_FILL_WIDTH/BATTERY_SEGMENT_COUNT);
 const edges=Array.from({length:BATTERY_SEGMENT_COUNT+1},(_,i)=>batterySegmentX(i));
 assert.equal(edges[0],BATTERY_FILL_X);
 assert.equal(edges[BATTERY_SEGMENT_COUNT],BATTERY_FILL_X+BATTERY_FILL_WIDTH,'last edge = fill right edge exact');
 for(let i=1;i<edges.length;i++)
  assert.ok(Math.abs(edges[i]-edges[i-1]-BATTERY_SEGMENT_WIDTH)<1e-9,`cell ${i} width ${edges[i]-edges[i-1]}`);
 // Wiring: painter draws the seven dividers at the derived x,
 // vertical across the fill height, old uneven x gone.
 const segments:number[][][]=[];let pending:number[]|null=null;
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='moveTo')pending=[a[0],a[1]];if(k==='lineTo'&&pending){segments.push([pending,[a[0],a[1]]]);pending=[a[0],a[1]];}};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'battery',color:'#80d4c7',secondaryColor:'#f3b866'},1.3,0,0,240,160);
 const dividers=segments.filter(([a,b])=>a[1]===54&&b[1]===106&&a[0]===b[0]);
 assert.equal(dividers.length,BATTERY_SEGMENT_COUNT-1,'seven dividers drawn');
 dividers.forEach(([a],k)=>assert.ok(Math.abs(a[0]-batterySegmentX(k+1))<1e-9,`divider ${k+1} x ${a[0]}`));
 assert.ok(!dividers.some(([a])=>a[0]===59||a[0]===173),'old uneven divider x gone');
});

test('atom electrons travel their ellipse at constant speed',()=>{
 // Parametric angle gave 50 units/s at major-axis ends, 130 at
 // minor-axis ends (2.6x surge twice per revolution).
 const dt=1/600, speeds:number[]=[];
 for(let i=0;i<3;i++){
  for(let step=0;step<600;step++){
   const a=atomElectronPosition(i,step*dt), b=atomElectronPosition(i,(step+1)*dt);
   speeds.push(Math.hypot(b.x-a.x,b.y-a.y)/dt);
   // On the rotated ellipse: unrotate into orbit space.
   const rot=i*Math.PI/3, dx=a.x-120, dy=a.y-80;
   const px=dx*Math.cos(rot)+dy*Math.sin(rot), py=-dx*Math.sin(rot)+dy*Math.cos(rot);
   assert.ok(Math.abs((px/ATOM_ORBIT_RX)**2+(py/ATOM_ORBIT_RY)**2-1)<1e-9,`electron ${i} on orbit`);
  }
  // Period unchanged: one revolution in TAU/rate seconds, m=0
  // position is the old parametric a=2i point.
  const start=atomElectronPosition(i,0), again=atomElectronPosition(i,Math.PI*2/ATOM_ELECTRON_RATE);
  assert.ok(Math.hypot(again.x-start.x,again.y-start.y)<1e-6,'period exact');
  const rot=i*Math.PI/3, px=Math.cos(i*2)*ATOM_ORBIT_RX, py=Math.sin(i*2)*ATOM_ORBIT_RY;
  assert.ok(Math.abs(start.x-(120+px*Math.cos(rot)-py*Math.sin(rot)))<0.05,'m=0 x preserved');
  assert.ok(Math.abs(start.y-(80+px*Math.sin(rot)+py*Math.cos(rot)))<0.05,'m=0 y preserved');
 }
 const expected=ATOM_ELECTRON_RATE*ATOM_ORBIT_PERIMETER/(Math.PI*2);
 assert.ok(Math.min(...speeds)>expected*0.97,`slowest ${Math.min(...speeds)} vs ${expected}`);
 assert.ok(Math.max(...speeds)<expected*1.03,`fastest ${Math.max(...speeds)} vs ${expected}`);
});
test('orbit planets travel their ellipse at constant speed',()=>{
 // Parametric angle gave a 1.82x surge twice per revolution:
 // inner 31.5-57.2, middle 36.3-66, outer 34.6-63 units/s.
 const dt=1/600;
 for(let i=0;i<3;i++){
  const planet=ORBIT_PLANETS[i];
  const expected=planet.rate*planet.radius*ORBIT_UNIT_PERIMETER/(Math.PI*2);
  let slowest=Infinity, fastest=0;
  for(let step=0;step<600;step++){
   const a=orbitPlanetPosition(i,step*dt), b=orbitPlanetPosition(i,(step+1)*dt);
   const speed=Math.hypot(b.x-a.x,b.y-a.y)/dt;
   slowest=Math.min(slowest,speed); fastest=Math.max(fastest,speed);
   // On the rotated ellipse: unrotate into orbit space.
   const dx=a.x-120, dy=a.y-80;
   const px=dx*Math.cos(-0.2)+dy*Math.sin(-0.2), py=-dx*Math.sin(-0.2)+dy*Math.cos(-0.2);
   assert.ok(Math.abs((px/planet.radius)**2+(py/(planet.radius*ORBIT_ELLIPSE_RATIO))**2-1)<1e-9,`planet ${i} on orbit`);
  }
  assert.ok(slowest>expected*0.97,`planet ${i} slowest ${slowest} vs ${expected}`);
  assert.ok(fastest<expected*1.03,`planet ${i} fastest ${fastest} vs ${expected}`);
  // Period unchanged and m=0 position is the old a=2i point.
  const start=orbitPlanetPosition(i,0), again=orbitPlanetPosition(i,Math.PI*2/planet.rate);
  assert.ok(Math.hypot(again.x-start.x,again.y-start.y)<1e-6,'period exact');
  const px=Math.cos(i*2)*planet.radius, py=Math.sin(i*2)*planet.radius*ORBIT_ELLIPSE_RATIO;
  assert.ok(Math.abs(start.x-(120+px*Math.cos(-0.2)-py*Math.sin(-0.2)))<0.05,'m=0 x preserved');
  assert.ok(Math.abs(start.y-(80+px*Math.sin(-0.2)+py*Math.cos(-0.2)))<0.05,'m=0 y preserved');
 }
});

test('dna helix back strand passes behind the front strand',()=>{
 // Old painter drew strand B over A at every crossing, including
 // the half-turn where B is far. Depth must flip with cos(theta):
 // at a crossing both strands sit at x=120, depth exactly +-1.
 for(let i=0;i<DNA_POINT_COUNT;i++)for(const m of [0,.7,2.3]){
  const pt=dnaHelixPoint(i,m);
  assert.ok(Math.abs(((pt.xA-120)/DNA_AMPLITUDE)**2+pt.depthA**2-1)<1e-9,`point ${i} on helix`);
  assert.ok(Math.abs(pt.xA+pt.xB-240)<1e-9,'strands mirrored');
  assert.equal(pt.y,10+i*3.5);
 }
 const front=dnaHelixPoint(0,0), back=dnaHelixPoint(0,Math.PI/2);
 assert.equal(front.xA,120); assert.equal(back.xA,120);
 assert.ok(Math.abs(front.depthA-1)<1e-9,'A in front at theta 0');
 assert.ok(Math.abs(back.depthA+1)<1e-9,'A behind at theta pi, same x');
 // Painter dims back segments (alpha .45) and draws front at full.
 const log: unknown[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){log.push([k,v]);(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'dna',color:'#80d4c7',secondaryColor:'#f3b866'},0,0,0,240,160);
 const alphas=log.filter(e=>e[0]==='globalAlpha').map(e=>e[1] as number);
 // Exactly the 40 back segments are dimmed; front segments never
 // touch alpha (save/restore scopes the dimming in a real canvas).
 assert.equal(alphas.filter(a=>a<1).length,40,'back segments dimmed');
 assert.equal(log.filter(e=>e[0]==='stroke').length,11+80,'rungs plus both strands');
});

test('traffic wheels roll at road speed in both lanes',()=>{
 // Cars slid on static wheels: angle must advance travel/radius,
 // sign following lane direction, rim speed = road speed.
 for(const lane of [0,1]){
  const dir=lane===1?-1:1, dt=1/60;
  for(let i=0;i<4;i++){
   const dx=trafficCarX(lane,i,2+dt)-trafficCarX(lane,i,2);
   assert.ok(Math.abs(dx-dir*TRAFFIC_SPEED*dt)<1e-9,`lane ${lane} car speed`);
   const da=trafficWheelAngle(lane,i,2+dt)-trafficWheelAngle(lane,i,2);
   assert.ok(Math.abs(da-dx/TRAFFIC_WHEEL_RADIUS)<1e-9,`lane ${lane} wheel rolls, no slide`); assert.ok(Math.abs(Math.abs(da)*TRAFFIC_WHEEL_RADIUS/dt-TRAFFIC_SPEED)<1e-9,'rim speed = road speed');
  }
 }
});

test('turbine wind gusts cross the frame opaque on the intensity clock',()=>{
 // Gusts faded in at x=15 and out at x=190 under the flow-alpha
 // mask, and ignored intensity while the blades scaled with it.
 const dt=1/60;
 for(let i=0;i<TURBINE_GUST_COUNT;i++){
  assert.equal(turbineWindGust(i,0).y,25+i*13,'row height unchanged');
  // Speed preserved at intensity 1, half clock at 0.5, frozen at 0.
  const dx=turbineWindGust(i,1+dt).x-turbineWindGust(i,1).x;
  assert.ok(Math.abs(dx-TURBINE_GUST_SPEED*dt)<1e-9,`gust ${i} speed`);
  assert.ok(Math.abs(turbineWindGust(i,2,.5).x-turbineWindGust(i,1,1).x)<1e-9,'half intensity = half clock');
  assert.equal(turbineWindGust(i,5,0).x,turbineWindGust(i,0,0).x,'zero intensity frozen');
  // Wrap ends fully offscreen: travel starts one length left of
  // the frame and ends exactly at the right edge.
  assert.equal(TURBINE_GUST_TRAVEL,240+TURBINE_GUST_LENGTH);
  for(let step=0;step<600;step++){
   const g=turbineWindGust(i,step*dt);
   assert.ok(g.x>=-TURBINE_GUST_LENGTH&&g.x<=240,`gust ${i} in travel range`);
  }
 }
 // Painter draws gusts with no alpha fade.
 const log: unknown[][]=[];
 const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){log.push([k,v]);(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'turbine',color:'#80d4c7',secondaryColor:'#f3b866'},0.3,0,0,240,160);
 assert.equal(log.filter(e=>e[0]==='globalAlpha').length,0,'no gust fade');
});

test('factory and water-cycle honor intensity instead of ignoring it',()=>{
 // Both rendered byte-identical at intensity 0, 0.5 and 1: the
 // factory line ran on the raw mechanism clock and rain/vapour
 // on raw time, so the intensity control was dead for exactly
 // these two graphics while gears/turbine/radar/wave scale rate.
 assert.equal(factoryMechanismClock(2.7,1),2.7,'intensity 1 unchanged');
 assert.equal(factoryMechanismClock(2.7,.5),1.35,'half intensity = half clock');
 assert.equal(factoryMechanismClock(2.7,0),0,'zero intensity frozen');
 assert.equal(factoryMechanismClock(2.7,2),2.7,'intensity clamped');
 // Whole line shares the scaled clock, so sync is preserved:
 // packages, stamp state and press dip at half intensity are
 // exactly the intensity-1 state at half the mechanism time.
 for(let i=0;i<FACTORY_PACKAGE_COUNT;i++){
  assert.equal(factoryPackageX(i,factoryMechanismClock(2.7,.5)),factoryPackageX(i,1.35));
  assert.equal(factoryPackageStamped(i,factoryMechanismClock(2.7,.5)),factoryPackageStamped(i,1.35));
 }
 assert.equal(factoryPressDip(factoryMechanismClock(2.7,.5)),factoryPressDip(1.35));
 assert.equal(factoryPressDip(factoryMechanismClock(2.7,0)),0,'ram rests frozen');
 // Rain and vapour: half clock, frozen at zero, speed at 1 kept.
 for(let i=0;i<WATER_CYCLE_RAIN_COUNT;i++){
  assert.deepEqual(waterCycleRainDrop(i,2,.5),waterCycleRainDrop(i,1,1));
  assert.deepEqual(waterCycleRainDrop(i,5,0),waterCycleRainDrop(i,0,0));
 }
 for(let i=0;i<WATER_CYCLE_EVAPORATION_COUNT;i++){
  assert.deepEqual(waterCycleEvaporationDot(i,2,.5),waterCycleEvaporationDot(i,1,1));
  assert.deepEqual(waterCycleEvaporationDot(i,5,0),waterCycleEvaporationDot(i,0,0));
 }
 const fall=waterCycleRainDrop(0,1).y-waterCycleRainDrop(0,0).y;
 assert.ok(Math.abs(fall-WATER_CYCLE_RAIN_SPEED)<1e-9,`rain speed at intensity 1: ${fall}`);
 // Wiring: painter output differs by intensity now, and zero
 // intensity is frozen across layer time for both graphics.
 const render=(kind:string,intensity:number,t:number)=>{const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:unknown[])=>log.push([k,...a]);},set(o,k,v){log.push([k,v]);(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;drawAnimatedGraphic(ctx,{graphicKind:kind as any,color:'#80d4c7',secondaryColor:'#f3b866',graphicIntensity:intensity},t,0,0,240,160);return JSON.stringify(log);};
 for(const kind of ['factory','water-cycle']){
  assert.notEqual(render(kind,0,2.7),render(kind,1,2.7),`${kind} intensity 0 differs`);
  assert.notEqual(render(kind,.5,2.7),render(kind,1,2.7),`${kind} intensity .5 differs`);
  assert.equal(render(kind,0,0.15),render(kind,0,2.7),`${kind} frozen at zero intensity`);
 }
 // Factory packages drawn at the scaled-clock positions.
 const rects:{x:number;y:number;w:number;h:number}[]=[];
 const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:number[])=>{if(k==='fillRect')rects.push({x:a[0],y:a[1],w:a[2],h:a[3]});};},set(o,k,v){(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;
 drawAnimatedGraphic(ctx,{graphicKind:'factory',color:'#80d4c7',secondaryColor:'#f3b866',graphicIntensity:.5},2.7,0,0,240,160);
 const packages=rects.filter(r=>r.y===FACTORY_PACKAGE_TOP&&r.w===FACTORY_PACKAGE_WIDTH);
 assert.equal(packages.length,FACTORY_PACKAGE_COUNT);
 packages.forEach((r,i)=>assert.ok(Math.abs(r.x-factoryPackageX(i,factoryMechanismClock(mechanismTime(2.7),.5)))<1e-9,`package ${i} on scaled clock`));
});

test('pipeline valve and solar rays honor intensity like their flow',()=>{
 // Packets scaled with intensity but valve spoke spun and sun
 // rays pulsed on raw mechanism time: at intensity 0 the fluid
 // and charge froze while valve/sun kept full-rate motion.
 assert.equal(pipelineValveAngle(2.7,1),2.7,'intensity 1 unchanged');
 assert.equal(pipelineValveAngle(2.7,.5),1.35,'half intensity = half clock');
 assert.equal(pipelineValveAngle(2.7,0),0,'zero intensity frozen horizontal');
 assert.equal(pipelineValveAngle(2.7,2),2.7,'intensity clamped');
 assert.equal(solarRayLength(0,1),SOLAR_RAY_BASE_LENGTH+SOLAR_RAY_PULSE_LENGTH/2);
 assert.ok(Math.abs(solarRayLength(.25,1)-(SOLAR_RAY_BASE_LENGTH+SOLAR_RAY_PULSE_LENGTH))<1e-12,'ray peak at quarter cycle');
 assert.ok(Math.abs(solarRayLength(.75,1)-SOLAR_RAY_BASE_LENGTH)<1e-12,'ray trough at three-quarter cycle');
 for(const m of [0,.3,1.7,2.7]){
  assert.ok(Math.abs(solarRayLength(m,.5)-solarRayLength(m/2,1))<1e-12,'half intensity = half clock');
  assert.equal(solarRayLength(m,0),solarRayLength(0,0),'zero intensity frozen mid-length');
 }
 // Wiring: both graphics differ by intensity and freeze whole
 // at zero intensity across layer time (flow already froze).
 const render=(kind:string,intensity:number,t:number)=>{const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1,measureText:(v:string)=>({width:v.length*5})},{get(o,k){if(k in o)return (o as any)[k];return (...a:unknown[])=>log.push([k,...a]);},set(o,k,v){log.push([k,v]);(o as any)[k]=v;return true;}}) as unknown as CanvasRenderingContext2D;drawAnimatedGraphic(ctx,{graphicKind:kind as any,color:'#80d4c7',secondaryColor:'#f3b866',graphicIntensity:intensity},t,0,0,240,160);return JSON.stringify(log);};
 for(const kind of ['pipeline','solar']){
  assert.notEqual(render(kind,0,2.7),render(kind,1,2.7),`${kind} intensity 0 differs`);
  assert.notEqual(render(kind,.5,2.7),render(kind,1,2.7),`${kind} intensity .5 differs`);
  assert.equal(render(kind,0,0.15),render(kind,0,2.7),`${kind} frozen at zero intensity`);
 }
});

test('pipeline valve spokes reach the rim they turn',()=>{
 // Rim radius 18, spoke half-length was 12: even with round cap
 // the spoke stopped 4.5 units short of the rim inner edge.
 for(let i=0;i<72;i++){
  const a=i/72*Math.PI*2;
  const [[x1,y1],[x2,y2]]=pipelineValveSpoke(a);
  for(const [x,y] of [[x1,y1],[x2,y2]]){
   const d=Math.hypot(x-PIPELINE_VALVE_CENTRE_X,y-PIPELINE_VALVE_CENTRE_Y);
   assert.ok(Math.abs(d-PIPELINE_VALVE_RADIUS)<1e-9,`spoke end on rim at angle ${a}: ${d}`);
  }
  // Spoke passes through the centre: midpoint is the hub.
  assert.ok(Math.abs((x1+x2)/2-PIPELINE_VALVE_CENTRE_X)<1e-9);
  assert.ok(Math.abs((y1+y2)/2-PIPELINE_VALVE_CENTRE_Y)<1e-9);
 }
 assert.deepEqual(pipelineValveSpoke(0),[[PIPELINE_VALVE_CENTRE_X-PIPELINE_VALVE_RADIUS,PIPELINE_VALVE_CENTRE_Y],[PIPELINE_VALVE_CENTRE_X+PIPELINE_VALVE_RADIUS,PIPELINE_VALVE_CENTRE_Y]]);
 assert.deepEqual(pipelineValveSpoke(Number.NaN),pipelineValveSpoke(0),'non-finite angle rests horizontal');
});

test('balance beam turns on the pillar top, strings land on pan rims',()=>{
 for(let i=0;i<=60;i++){
  const m=i/10, [l,r]=scaleBeamEnds(m,1);
  // Beam midpoint is the pivot at every tilt: it turns on the
  // pillar top instead of sliding against the pillar.
  assert.ok(Math.abs((l.x+r.x)/2-SCALE_PIVOT_X)<1e-9,`pivot x at m=${m}`);
  assert.ok(Math.abs((l.y+r.y)/2-SCALE_PIVOT_Y)<1e-9,`pivot y at m=${m}`);
  for(const e of [l,r]){
   assert.ok(Math.abs(Math.hypot(e.x-SCALE_PIVOT_X,e.y-SCALE_PIVOT_Y)-SCALE_BEAM_HALF)<1e-9,'beam half-length constant');
   // Pan rim corners sit exactly under the string endpoints and
   // the whole pan stays inside the 240-wide frame.
   assert.ok(e.x-SCALE_PAN_HALF>=0&&e.x+SCALE_PAN_HALF<=240,'pan inside frame');
   assert.ok(e.y+SCALE_PAN_DROP+10<=160,'pan bottom inside frame');
  }
 }
 // Rest state and intensity scaling unchanged from shipped angle.
 assert.deepEqual(scaleBeamEnds(0,1),[{x:SCALE_PIVOT_X-SCALE_BEAM_HALF,y:SCALE_PIVOT_Y},{x:SCALE_PIVOT_X+SCALE_BEAM_HALF,y:SCALE_PIVOT_Y}]);
 assert.ok(scaleBeamAngle(2.7,0)===0,'zero intensity level');
 assert.ok(Math.abs(scaleBeamAngle(2.7,.5)-scaleBeamAngle(2.7,1)/2)<1e-12,'half intensity half tilt');
 assert.equal(scaleBeamAngle(Number.NaN,1),0,'non-finite clock rests level');
});
