/** Layered schematic illustrations. All motion is evaluated from scene time, never wall time. */
export const VECTOR_GRAPHICS = [
 ['vm-water-treatment','Water treatment plant','Operations','Moving water, rotating aerator and settling particles'],
 ['vm-power-station','Thermal power station','Education','Steam circulation, turbine rotation and electrical transmission'],
 ['vm-blood-circulation','Blood circulation','Healthcare','Pumping heart and moving oxygenated/deoxygenated blood'],
 ['vm-container-port','Container terminal','Operations','Gantry crane trolley, suspended container and moving truck'],
 ['vm-soil-erosion','Soil erosion cross-section','Environment','Rainfall, surface runoff and sediment transport'],
 ['vm-assembly-robot','Robotic assembly cell','Operations','Articulated arm, gripper and indexed conveyor'],
] as const;
export type VectorKind = typeof VECTOR_GRAPHICS[number][0];
export type VectorMotionStyle = { color?: string; secondaryColor?: string; graphicFlowSpeed?: number; graphicMechanismSpeed?: number; graphicIntensity?: number };
const TAU=Math.PI*2;
const clamp=(v:number|undefined,fallback:number,max:number)=>Number.isFinite(v)?Math.max(0,Math.min(max,v!)):fallback;
/** Alpha for a looping flow element (pipe particle, raindrop, bubble, truck):
 * raised-cosine ramp at both ends of its travel, exactly 0 at the wrap and
 * 1 through the middle, so the teleport back to the start is never seen.
 * Same masking animatedGraphics.flowAlpha / particleForge use at their wrap
 * edges — vector schematics were the remaining unmasked loop. */
export function vectorFlowAlpha(phaseValue:number, edge=0.1):number{
 const f=((phaseValue%1)+1)%1;
 const u=Math.min(1,Math.min(f,1-f)/edge);
 return (1-Math.cos(u*Math.PI))/2;
}
/** Mechanism clock with spin-up from rest. Rotors, the robot arm, the crane
 * trolley and the heart used raw mechanism time, so at scene start they were
 * already at full speed in the first frame (rotor ~5 rad/s, trolley ~37
 * units/s) — a velocity teleport from the still frame before the scene.
 * This integrates a smoothstep rate ramp: rate is exactly 0 at t=0, rises
 * monotonically to exactly 1 at the end of the ramp (never overspeeds), and
 * the clock then runs at full rate with a constant half-ramp lag, so steady
 * motion is unchanged apart from that fixed phase offset. */
export function vectorMechanismTime(mechanismSeconds:number, rampSeconds=0.9):number{
 if(!Number.isFinite(mechanismSeconds)||mechanismSeconds<=0)return 0;
 const ramp=Number.isFinite(rampSeconds)&&rampSeconds>0?rampSeconds:0.9;
 if(mechanismSeconds>=ramp)return mechanismSeconds-ramp/2;
 const u=mechanismSeconds/ramp;
 return ramp*(u*u*u-0.5*u*u*u*u);
}
/** Conveyor roller angle derived from the load it carries: angle =
 * load displacement / roller radius, so the roller surface and the
 * packages/boxes on it move at exactly the same speed. The two
 * conveyors used to spin their rollers at a flat 4 rad/s while the
 * load travelled faster — factory packages at 42.68 units/s over a
 * 32 units/s roller surface (33% slip), assembly boxes at 28.8 over
 * 20 (44% slip) — so every load visibly slid across its rollers.
 * Clock is whichever channel drives the load (mechanism time for
 * the factory, flow time for the assembly cell), so spin-up and
 * channel speeds stay coherent with the load. */
export function conveyorRollerAngle(clock:number, travelPerCycle:number, cyclesPerClock:number, radius:number):number{
 if(![clock,travelPerCycle,cyclesPerClock,radius].every(Number.isFinite)||radius<=0)return 0;
 return clock*travelPerCycle*cyclesPerClock/radius;
}
/** Assembly conveyor indexes one box per arm cycle and dwells at
 * the station. Boxes used to run continuously at 28.8 units/s on
 * the flow clock while the arm grasped on its own 4.49s mechanism
 * cycle, so at successive bottom-of-stroke moments the nearest
 * box centre sat 19.2, 9.4, 14.7, 13.9, 10.2, 18.4 units from the
 * wrist — the gripper closed on empty air or a lid edge, never on
 * a box, despite the graphic calling itself an indexed conveyor.
 * Travel is still the full offscreen-to-offscreen range
 * (-23..240, 263 units, wrap hidden, no ghost fade), but the
 * displacement now steps one spacing (52.6) per arm cycle during
 * phase .60-.95 — after release at the top, while the open
 * gripper is still high — with raised-cosine velocity (zero at
 * both joins), then dwells through descent, grasp, lift and
 * release with one box centred exactly under the wrist
 * (station centre 165.68, the measured bottom-of-stroke wrist x).
 * Rollers turn by displacement/radius, so they roll only while
 * the load indexes and rest during the dwell, like the load. */
export const ASSEMBLY_BOX_WIDTH=23;
export const ASSEMBLY_BOX_TRAVEL=240+ASSEMBLY_BOX_WIDTH;
export const ASSEMBLY_BOX_COUNT=5;
export const ASSEMBLY_BOX_SPACING=ASSEMBLY_BOX_TRAVEL/ASSEMBLY_BOX_COUNT;
export const ASSEMBLY_STATION_CENTRE=165.68;
/** Assembly boxes rest on the rollers that carry them. Box bottom
 * sat at y=123 (top 109 + height 14) while roller centres sat at
 * y=130 with radius 5, so roller tops reached only y=125 — every
 * box hovered 2 units above its rollers (and 1 above the conveyor
 * frame top at 124) while indexing. Roller centre now derives
 * from the box: centre = box bottom + radius = 128, roller top
 * exactly at the box bottom, roller bottom 133 inside the frame
 * (124..136). Box, lid and gripper geometry are unchanged. */
export const ASSEMBLY_BOX_Y=109;
export const ASSEMBLY_BOX_HEIGHT=14;
export const ASSEMBLY_ROLLER_RADIUS=5;
export const ASSEMBLY_ROLLER_CENTRE_Y=ASSEMBLY_BOX_Y+ASSEMBLY_BOX_HEIGHT+ASSEMBLY_ROLLER_RADIUS;
export const ASSEMBLY_CYCLE_SECONDS=TAU/1.4;
export function assemblyBoxDisplacement(mechanismTime:number):number{
 const m=Number.isFinite(mechanismTime)?Math.max(0,mechanismTime):0;
 const cycle=Math.floor(m/ASSEMBLY_CYCLE_SECONDS);
 const phase=m/ASSEMBLY_CYCLE_SECONDS-cycle;
 const u=Math.max(0,Math.min(1,(phase-.60)/.35));
 const step=(1-Math.cos(u*Math.PI))/2;
 return (cycle+step)*ASSEMBLY_BOX_SPACING;
}
export function assemblyBoxX(index:number, mechanismTime:number):number{
 const i=((Math.floor(index)%ASSEMBLY_BOX_COUNT)+ASSEMBLY_BOX_COUNT)%ASSEMBLY_BOX_COUNT;
 const left=ASSEMBLY_STATION_CENTRE-ASSEMBLY_BOX_WIDTH/2
  +i*ASSEMBLY_BOX_SPACING+assemblyBoxDisplacement(mechanismTime);
 const wrapped=((left+ASSEMBLY_BOX_WIDTH)%ASSEMBLY_BOX_TRAVEL+ASSEMBLY_BOX_TRAVEL)%ASSEMBLY_BOX_TRAVEL;
 return wrapped-ASSEMBLY_BOX_WIDTH;
}
export function assemblyRollerAngle(mechanismTime:number):number{
 return assemblyBoxDisplacement(mechanismTime)/ASSEMBLY_ROLLER_RADIUS;
}
/** Status-light glow for the assembly cell: lights used to hard-swap colour
 * at slot boundaries (one frame accent, next frame metal). Glow peaks at the
 * centre of each light's slot and crossfades through the boundary, where the
 * outgoing and incoming lights are both at half glow. */
export function vectorStatusGlow(phaseValue:number, index:number, count=3):number{
 const n=Math.max(1,Math.round(count));
 const pos=(((phaseValue%1)+1)%1)*n;
 let d=Math.abs(pos-(index+0.5));
 d=Math.min(d,n-d);
 return d>=1?0:(1+Math.cos(Math.PI*d))/2;
}
/** Soil-erosion rain falls at one speed over the slope. Drops used to
 * share one cycle rate (0.55/s) over different fall distances — cloud
 * base y=33 to a ground line that drops from y=74 to ~110 across the
 * slope — so a drop over the low ground fell at ~42 units/s while one
 * over the high ground fell at ~23, nearly twice as fast for no reason
 * but where it landed. The streak also slanted (-2 over 5) while x
 * never moved, implying a sideways velocity the drop did not have.
 * Cycle rate now derives from fall distance, so every drop falls at
 * SOIL_RAIN_SPEED (the old mean), fading at cloud and ground where it
 * wraps, and the streak is vertical like its velocity.
 * The landing line is the slope itself, not a straight approximation
 * of it: bottom used to be 74+(x-77)*.24 while the drawn surface is
 * the polyline below, so eight drops' streaks ended up to 4.7 units
 * above the ground and faded out in mid-air, and the rest speared up
 * to 6 units into the hillside. Bottom now reads the same surface
 * points the painter draws, so every streak lands on the slope. */
export const SOIL_RAIN_SPEED=32;
export const SOIL_SURFACE=[[0,74],[44,62],[83,75],[134,94],[190,111],[240,112]] as const;
export function soilSurfaceY(x:number):number{
 if(!Number.isFinite(x))return SOIL_SURFACE[0][1];
 for(let i=1;i<SOIL_SURFACE.length;i++){
  const [x0,y0]=SOIL_SURFACE[i-1],[x1,y1]=SOIL_SURFACE[i];
  if(x<=x1)return y0+(y1-y0)*Math.max(0,x-x0)/(x1-x0);
 }
 return SOIL_SURFACE[SOIL_SURFACE.length-1][1];
}
/** Soil-erosion trees stand on the slope they root in. Their bases
 * used to sit at y=74-sin(i*.8)*10, unrelated to the surface
 * polyline: the first trunk ended 3.55 units under the slope and
 * the fourth hovered 1.42 units above it, roots dangling in air
 * while rain landed on the true surface beside them. Base y now
 * reads soilSurfaceY at the tree's x — the same surface the
 * painter draws and the rain lands on — so trunk, roots and
 * canopy shift together and every tree is grounded. */
export const SOIL_TREE_COUNT=4;
export function soilTreeBase(index:number):{x:number;y:number}{
 const i=((Math.floor(index)%SOIL_TREE_COUNT)+SOIL_TREE_COUNT)%SOIL_TREE_COUNT;
 const x=13+i*17;
 return {x,y:soilSurfaceY(x)};
}
/** Soil-erosion rain falls from the cloud that is drawn. Columns used
 * to sit at x=77+(i*23)%150 (77..226) while the cloud spans
 * x=80..190 (five r=15 puffs centred 95..175), so seven of the
 * twenty columns — x=77, 191, 192, 203, 214, 215, 226 — rained out
 * of clear sky, most of them over the bare right slope where only
 * the runoff should reach. Columns now sit at 85..185, all under
 * the cloud, still twenty distinct columns at the same fall speed
 * landing on the same slope; the painter reads the cloud span from
 * the same constants, so cloud and rain cannot drift apart. */
export const SOIL_CLOUD_LEFT=80;
export const SOIL_CLOUD_RIGHT=190;
/** Soil-rain streak ends on the slope, never under it. The landing
 * line was fixed to the drawn surface, but y is the streak's top
 * and the painter always drew 5 units below it, so the visible
 * streak speared up to 2.2 units into the hillside at alpha 0.73
 * (0.8 units even at full alpha) before the wrap fade hid it.
 * Streak length now caps at the remaining fall: full 5 through
 * the descent, shortening over the last 5 units as the drop
 * lands — tail catching up to head — so the streak bottom
 * touches the surface exactly and never crosses it. */
export const SOIL_RAIN_STREAK=5;
export function soilRainDrop(index:number, flowTime:number):{x:number;y:number;bottom:number;q:number;alpha:number;streak:number}{
 const i=((Math.floor(index)%20)+20)%20;
 const x=85+(i*47)%101;
 const bottom=soilSurfaceY(x);
 const fall=bottom-33;
 const f=Number.isFinite(flowTime)?Math.max(0,flowTime):0;
 const raw=f*SOIL_RAIN_SPEED/fall+i/20;
 const q=raw-Math.floor(raw);
 const y=33+q*fall;
 return {x,y,bottom,q,alpha:vectorFlowAlpha(q),streak:Math.min(SOIL_RAIN_STREAK,Math.max(0,bottom-y))};
}
/** Container-port truck wheels roll with the truck. The truck travels
 * 75 units per cycle at 0.14 cycles per flow second = 10.5 units/s,
 * but its wheels were plain concentric circles — no spoke, no rotation,
 * so the truck slid along the quay on fixed wheels. Wheel angle now
 * derives from travel over wheel radius (angle = displacement / r),
 * so the rim surface moves at exactly truck speed, and a spoke makes
 * the rolling visible. Angle uses total travel, not the wrapped
 * cycle position, so it never snaps while the truck fades at its wrap. */
export const PORT_TRUCK_SPEED=75*.14;
export const PORT_TRUCK_WHEEL_RADIUS=4;
export function portTruckWheelAngle(flowTime:number):number{
 if(!Number.isFinite(flowTime)||flowTime<=0)return 0;
 return flowTime*PORT_TRUCK_SPEED/PORT_TRUCK_WHEEL_RADIUS;
}
/** Container-port truck drives in opaque from offscreen. It used to
 * travel x=145..220 under the flow-alpha wrap mask, so at q=0.05 a
 * solid 39-wide truck was already fully inside the frame
 * (x~149..188) at alpha 0.5 — materialising under the crane as a
 * ghost, the same flaw the factory packages, assembly boxes and
 * transfer coins had — and it faded out again from x=212.5 while
 * 27 units of it were still on screen. Travel now spans the full
 * offscreen-to-offscreen range (-39..240) at the same 10.5
 * units/s, in the foreground quay lane in front of ship and gantry
 * legs, so the wrap happens with the truck entirely out of frame
 * at both ends and no fade is needed. Wheel angle is unchanged. */
export const PORT_TRUCK_WIDTH=39;
export const PORT_TRUCK_TRAVEL=240+PORT_TRUCK_WIDTH;
export function portTruckX(flowTime:number):number{
 const f=Number.isFinite(flowTime)?Math.max(0,flowTime):0;
 const q=f*PORT_TRUCK_SPEED/PORT_TRUCK_TRAVEL;
 return -PORT_TRUCK_WIDTH+(q-Math.floor(q))*PORT_TRUCK_TRAVEL;
}
/** Container-port truck stands on the quay, not in it. The quay top
 * is y=130 and the truck was drawn at y=117 with wheel centres at
 * y+13=130 — exactly on the quay surface, so the lower half of
 * every wheel (4 units, the full radius) was buried in the quay
 * while it drove. Body top now sits at y=113: wheel centres at
 * 126, wheel bottoms exactly on the quay top, body bottom at 125
 * clear of the surface. Travel, speed, wrap and wheel angle are
 * unchanged, and the crane container's lowest bottom (107) still
 * clears the truck bed (113). */
export const PORT_QUAY_TOP=130;
export const PORT_TRUCK_Y=PORT_QUAY_TOP-PORT_TRUCK_WHEEL_RADIUS-13;
/** Container-port crane travels between its gantry legs. The trolley
 * used to run 112..186 while the left leg stands at x=105..112, so
 * the trolley (18 wide) overlapped the leg by up to 56 sq units and
 * the suspended container (32 wide, left edge down to 96) passed
 * straight through it — up to 98 sq units of overlap, for ~29% of
 * every cycle. Travel is now 130..186: the container's left edge
 * stops at 114, clear of the left leg, and its right edge at 202,
 * clear of the right leg at 205, with the drop cycle unchanged. */
export const PORT_CRANE_LEG_X=[105,205] as const;
export const PORT_CRANE_LEG_WIDTH=7;
/** The suspended container sways like the pendulum it is. The trolley
 * runs 158+28*sin(w*m) with w=2*pi*0.16, so it accelerates toward
 * centre hardest at each travel extreme (28*w^2 = 28.3 units/s^2),
 * yet the cables stayed vertical and the container tracked the
 * trolley exactly — a load on cables cannot do that; it lags
 * outward at the extremes. Sway is the steady-state forced-pendulum
 * response s = 28*w^2/(g/L-w^2)*sin(w*m), L = cable length to the
 * container centre, so a longer drop sways more. g=600 units/s^2 is
 * the schematic gravity (anti-sway damped crane, not free swing):
 * max sway 1.48 units, which still clears the left leg by 0.77 and
 * the right by 1.77. The container also rides up the arc,
 * y = 43+sqrt(drop^2-s^2), keeping cable length exact. */
export const PORT_CRANE_SWAY_GRAVITY=600;
export function containerPortCranePose(mechanismTime:number,intensity=1):{trolley:number;drop:number;sway:number;container:{x:number;y:number;w:number;h:number}}{
 const m=Number.isFinite(mechanismTime)?Math.max(0,mechanismTime):0;
 const k=Number.isFinite(intensity)?Math.max(0,Math.min(1,intensity)):1;
 const wave=(v:number)=>.5+.5*Math.sin(v*TAU);
 const trolley=130+56*wave(m*.16);
 const drop=18+32*wave(m*.32+.25)*k;
 const w=TAU*.16;
 const sway=28*w*w/(PORT_CRANE_SWAY_GRAVITY/(drop+7)-w*w)*Math.sin(w*m);
 return {trolley,drop,sway,container:{x:trolley+sway-16,y:43+Math.sqrt(Math.max(0,drop*drop-sway*sway)),w:32,h:14}};
}
/** Assembly robot gripper works to the arm's own cycle. The arm runs
 * sin(1.4*m) (period ~4.49s): wrist lowest at phase 0.198, highest
 * at 0.604. The gripper used to open/close on wave(m*.45), period
 * 2.22s — a different clock — so at successive bottom-of-stroke
 * moments its gap drifted 7.97 -> 7.71 -> 7.43 ... (nearly fully
 * open where it should grasp), closing instead at arbitrary
 * mid-stroke points. Gap now follows the arm phase: open through
 * the descent, closing over the final approach (phase .05-.20) to
 * shut exactly at the bottom, held shut through the lift, opening
 * over the final rise (.45-.60) to release at the top, then open for the next descent.
 * Raised-cosine transitions, so gap velocity is zero at every join.
 * Arm trajectory is unchanged. Finger geometry now fits the box
 * it meets at the station: the lid is 15 wide (half 7.5) centred
 * under the wrist, so the old closed gap of 4 drove both fingers
 * through the lid and 3 units into the box body (tips at
 * wrist+14 = y112, body top y109). Closed gap 8.5 frames the lid
 * with 1 unit clearance a side, open gap 12 clears it on the
 * descent, and the painter's finger tips end at wrist+11, level
 * with the box top at the bottom of the stroke. */
export const ASSEMBLY_GRIPPER_CLOSED=8.5;
export const ASSEMBLY_GRIPPER_OPEN=12;
export const ASSEMBLY_LID_HALF_WIDTH=7.5;
export function assemblyRobotPose(mechanismTime:number,intensity=1):{shoulder:number[];elbow:number[];wrist:number[];gap:number}{
 const m=Number.isFinite(mechanismTime)?Math.max(0,mechanismTime):0;
 const k=Number.isFinite(intensity)?Math.max(0,Math.min(1,intensity)):1;
 const shoulder=[109,94];
 const elbow=[109+43*Math.cos(-1.3+.65*Math.sin(m*1.4)*k),94+43*Math.sin(-1.3+.65*Math.sin(m*1.4)*k)];
 const wrist=[elbow[0]+39*Math.cos(.35+.65*Math.sin(m*1.4+.8)*k),elbow[1]+39*Math.sin(.35+.65*Math.sin(m*1.4+.8)*k)];
 const phase=((m*1.4/TAU)%1+1)%1;
 const ease=(u:number)=>{const v=Math.max(0,Math.min(1,u));return (1-Math.cos(v*Math.PI))/2;};
 let open:number;
 if(phase<.05)open=1;
 else if(phase<.20)open=1-ease((phase-.05)/.15);
 else if(phase<.45)open=0;
 else if(phase<.60)open=ease((phase-.45)/.15);
 else open=1;
 const gap=ASSEMBLY_GRIPPER_CLOSED+(ASSEMBLY_GRIPPER_OPEN-ASSEMBLY_GRIPPER_CLOSED)*open*k;
 return {shoulder,elbow,wrist,gap};
}
/** Blood capillary dots flow from artery to vein. The arterial route
 * delivers to the top of each side vessel (y=60..90) and the venous
 * route collects from the bottom (y=90..119), yet the capillary dots
 * sat at fixed heights (y=64..112) oscillating sideways
 * (x +/- 5*sin(3f+i)) — blood sloshing across the vessel, never
 * travelling through the capillary bed it was drawn in. Dots now
 * descend the bed at the old oscillation's peak speed (5*3 = 15
 * units/s, slower than the ~31 units/s arterial particles, as
 * capillary flow is), spaced one fifth of the bed apart, fading at
 * the top/bottom wrap so the teleport back up is never seen. */
export const BLOOD_CAPILLARY_TOP=64;
export const BLOOD_CAPILLARY_BOTTOM=112;
export const BLOOD_CAPILLARY_SPEED=15;
export const BLOOD_CAPILLARY_COUNT=5;
export function bloodCapillaryDot(index:number, flowTime:number):{xOffset:number;y:number;q:number;alpha:number}{
 const i=((Math.floor(index)%BLOOD_CAPILLARY_COUNT)+BLOOD_CAPILLARY_COUNT)%BLOOD_CAPILLARY_COUNT;
 const span=BLOOD_CAPILLARY_BOTTOM-BLOOD_CAPILLARY_TOP;
 const f=Number.isFinite(flowTime)?Math.max(0,flowTime):0;
 const raw=f*BLOOD_CAPILLARY_SPEED/span+i/BLOOD_CAPILLARY_COUNT;
 const q=raw-Math.floor(raw);
 return {xOffset:[-2,1,-1,2,0][i],y:BLOOD_CAPILLARY_TOP+q*span,q,alpha:vectorFlowAlpha(q)};
}
/** Power-station turbine rotors clear each other and their housing.
 * The two stages used to sit at x=112 (blade radius 18) and x=139
 * (radius 12): centres 27 apart against blade radii summing to 30,
 * so the blade polygons interpenetrated in ~28% of sampled frames,
 * and the second rotor's casing disc (radius 15, drawn over the
 * first) clipped the first rotor's blade tips beyond x=124. The
 * first casing (radius 21) also stuck 1 unit out of the housing's
 * left edge. Stages now sit at x=112 (r=16) and x=146 (r=11):
 * blade discs clear by 7, casing discs (r+3) clear by 1 and sit
 * inside the housing with 1 unit to spare on every side. Spin
 * rates (4 and 5 rad/s), housing and shaft are unchanged. */
export const POWER_TURBINE_HOUSING={x:92,y:72,w:69,h:42} as const;
export const POWER_TURBINE_CASING_PAD=3;
export const POWER_TURBINE_ROTORS=[
 {x:112,y:93,r:16,rate:4},
 {x:146,y:93,r:11,rate:5},
] as const;
/** Water-treatment aerator honours intensity. The rotor spun at
 * m*3 and its bubbles rose on the flow clock whatever the
 * intensity, so the graphic rendered byte-identical at intensity
 * 0, 0.5 and 1 — the same dead control the factory, water-cycle
 * and pipeline valve had. Rotor angle and bubble rise now share
 * the intensity clock: half intensity is the half-speed aerator,
 * zero stops the rotor and freezes its bubbles distributed in the
 * tank, intensity 1 is unchanged. Settling and filter flow are
 * gravity/process flow and keep their own clock. Bubble columns
 * stay inside the aeration tank's water (x 92..148), rising from
 * the tank floor layer (y=117) to just under the surface (y=88,
 * radius grown to 3, top at 85 against the surface at 83). */
export const WATER_AERATOR_X=120;
export const WATER_AERATOR_Y=94;
export const WATER_AERATOR_RADIUS=14;
export const WATER_AERATOR_RATE=3;
export const WATER_BUBBLE_COUNT=10;
export const WATER_BUBBLE_BOTTOM=117;
export const WATER_BUBBLE_RISE=29;
export const WATER_BUBBLE_RATE=.7;
export function waterAeratorAngle(mechanismTime:number,intensity=1):number{
 const m=Number.isFinite(mechanismTime)?Math.max(0,mechanismTime):0;
 const k=Number.isFinite(intensity)?Math.max(0,Math.min(1,intensity)):1;
 return m*WATER_AERATOR_RATE*k;
}
export function waterAeratorBubble(index:number,flowTime:number,intensity=1):{x:number;y:number;r:number;q:number;alpha:number}{
 const i=((Math.floor(index)%WATER_BUBBLE_COUNT)+WATER_BUBBLE_COUNT)%WATER_BUBBLE_COUNT;
 const f=Number.isFinite(flowTime)?Math.max(0,flowTime):0;
 const k=Number.isFinite(intensity)?Math.max(0,Math.min(1,intensity)):1;
 const raw=f*WATER_BUBBLE_RATE*k+i/WATER_BUBBLE_COUNT;
 const q=raw-Math.floor(raw);
 return {x:101+(i*17)%50,y:WATER_BUBBLE_BOTTOM-q*WATER_BUBBLE_RISE,r:1+q*2,q,alpha:vectorFlowAlpha(q)};
}
export function drawVectorMotion(c:CanvasRenderingContext2D, kind:VectorKind, t:number, style:VectorMotionStyle){
 const p=style.color||'#80d4c7', a=style.secondaryColor||'#f3b866', metal='#6e8799', pale='#dce7ed', base='#243847', shade='#41596a', water='#438bb8', red='#dc7275';
 const f=t*clamp(style.graphicFlowSpeed,1,4), m=vectorMechanismTime(t*clamp(style.graphicMechanismSpeed,1,4)), intensity=clamp(style.graphicIntensity,1,1);
 const frac=(v:number)=>v-Math.floor(v); const wave=(v:number)=>.5+.5*Math.sin(v*TAU);
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 const path=(pts:number[][],color:string,w=1)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const poly=(pts:number[][],color:string)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();};
 const circle=(x:number,y:number,r:number,color:string)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();};
 const outline=(x:number,y:number,r:number,color:string,w=1)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const curve=(x:number,y:number,x1:number,y1:number,x2:number,y2:number,ex:number,ey:number,color:string,w:number)=>{c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x1,y1,x2,y2,ex,ey);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const pipe=(pts:number[][],color:string,w=8)=>{path(pts,base,w+4);path(pts,color,w);};
 const particles=(pts:number[][],time:number,color:string,n=7,r=2)=>{const lengths=pts.slice(1).map((q,i)=>Math.hypot(q[0]-pts[i][0],q[1]-pts[i][1]));const total=lengths.reduce((x,y)=>x+y,0);if(!total)return;for(let k=0;k<n;k++){const ph=frac(time+k/n);let d=ph*total;let j=0;while(j<lengths.length-1&&d>lengths[j])d-=lengths[j++];let u=lengths[j]?d/lengths[j]:0;c.save();c.globalAlpha*=vectorFlowAlpha(ph);circle(pts[j][0]+(pts[j+1][0]-pts[j][0])*u,pts[j][1]+(pts[j+1][1]-pts[j][1])*u,r,color);c.restore();}};
 const rotor=(x:number,y:number,r:number,angle:number)=>{circle(x,y,r+POWER_TURBINE_CASING_PAD,base);outline(x,y,r,metal,2);for(let i=0;i<6;i++){let q=angle+i*TAU/6;poly([[x,y],[x+Math.cos(q)*r,y+Math.sin(q)*r],[x+Math.cos(q+.4)*r*.8,y+Math.sin(q+.4)*r*.8]],p);}circle(x,y,3,a);};
 const building=(x:number,y:number,w:number,h:number)=>{rect(x,y,w,h,shade);poly([[x,y],[x+10,y-7],[x+w+10,y-7],[x+w,y]],metal);poly([[x+w,y],[x+w+10,y-7],[x+w+10,y+h-7],[x+w,y+h]],base);};
 const truck=(x:number,y:number,angle:number)=>{rect(x,y,27,12,p);rect(x+28,y+3,11,9,a);rect(x+31,y+4,6,4,pale);for(let k of [6,32]){circle(x+k,y+13,PORT_TRUCK_WHEEL_RADIUS,base);path([[x+k-3*Math.cos(angle),y+13-3*Math.sin(angle)],[x+k+3*Math.cos(angle),y+13+3*Math.sin(angle)]],pale,1);circle(x+k,y+13,1.5,metal);}};
 switch(kind){
 case 'vm-water-treatment':{
 rect(8,136,224,8,base);const route=[[9,62],[29,62],[29,92],[92,92],[92,58],[155,58],[155,100],[222,100],[222,126]];pipe(route,water,7);particles(route,f*.22,pale,12);
 for(let i=0;i<3;i++){const x=14+i*74;rect(x,78,64,49,shade);rect(x+4,83,56,39,i===0?'#577c87':water);path([[x,78],[x,127],[x+64,127],[x+64,78]],metal,3);rect(x+4,115,56,7,i===0?'#88735b':base);}
 for(let i=0;i<13;i++){let q=frac(f*.19+i/13);c.save();c.globalAlpha*=vectorFlowAlpha(q);circle(21+(i*13)%49,87+q*28,1.6,a);c.restore();}
 for(let i=0;i<WATER_BUBBLE_COUNT;i++){const bubble=waterAeratorBubble(i,f,intensity);c.save();c.globalAlpha*=bubble.alpha;outline(bubble.x,bubble.y,bubble.r,pale,.8);c.restore();}
 rect(114,44,12,38,metal);rotor(WATER_AERATOR_X,WATER_AERATOR_Y,WATER_AERATOR_RADIUS,waterAeratorAngle(m,intensity));rect(107,35,26,12,base);
 for(let i=0;i<6;i++){let x=165+i*8;path([[x,84],[x+5,107]],pale,1.2);let q=frac(f*.3+i/6);c.save();c.globalAlpha*=vectorFlowAlpha(q);circle(x+3,88+q*22,1.2,a);c.restore();}
 building(21,39,38,19);for(let i=0;i<5;i++)path([[26+i*6,44],[26+i*6,53]],pale);building(174,26,39,22);path([[178,42],[187,33],[194,41],[205,30]],p,2);break;}
 case 'vm-power-station':{
 rect(7,137,226,8,base);building(15,58,54,76);rect(24,75,36,49,base);for(let i=0;i<5;i++){let q=wave(m*.8+i*.18);poly([[27+i*6,121],[30+i*6,93-13*q*intensity],[33+i*6,121]],a);}rect(27,25,15,33,metal);rect(24,22,21,5,shade);
 for(let i=0;i<8;i++){let q=frac(f*.28+i/8);c.save();c.globalAlpha*=.45*(1-q)*intensity*vectorFlowAlpha(q,.15);circle(35+q*34,18-q*15,3+q*6,pale);c.restore();}
 let steam=[[61,68],[80,68],[80,39],[120,39],[120,72]];pipe(steam,metal);particles(steam,f*.4,pale,7);
 rect(POWER_TURBINE_HOUSING.x,POWER_TURBINE_HOUSING.y,POWER_TURBINE_HOUSING.w,POWER_TURBINE_HOUSING.h,shade);for(const stage of POWER_TURBINE_ROTORS)rotor(stage.x,stage.y,stage.r,m*stage.rate);path([[158,93],[179,93]],metal,6);building(179,78,30,35);circle(193,94,8,base);outline(193,94,5,p,2);
 let ret=[[145,113],[145,129],[78,129],[78,111],[69,111]];pipe(ret,water,5);particles(ret,f*.28,pale,5,1.5);
 for(let x of [205,226]){path([[x-8,69],[x,27],[x+8,69],[x-8,69],[x+5,48],[x-5,48],[x+8,69]],metal,1.4);path([[x-9,42],[x+9,42]],metal,2);}let wire=[[194,78],[205,42],[226,42],[239,46]];path(wire,p,1.5);particles(wire,f*.75,a,5,1.5);break;}
 case 'vm-blood-circulation':{
 // Schematic systemic and pulmonary circuits, not anatomical scale.
 // Two parallel systemic branches: arterial supply above, venous return below.
 const arterialLeft=[[108,82],[79,82],[55,60],[35,60],[35,90]], venousLeft=[[35,90],[35,119],[74,119],[108,101]];
 const arterialRight=[[132,82],[161,82],[185,60],[205,60],[205,90]], venousRight=[[205,90],[205,119],[165,119],[132,101]];
 for(const route of [arterialLeft,arterialRight]){pipe(route,red,8);particles(route,f*.28,a,7,2);}
 for(const route of [venousLeft,venousRight]){pipe(route,water,8);particles(route,f*.28,pale,7,2);}
 for(let side of [-1,1]){let x=120+side*19;c.save();c.translate(x,45);c.scale(side,1);c.beginPath();c.moveTo(0,-24);c.bezierCurveTo(30,-27,44,22,17,25);c.bezierCurveTo(7,26,0,15,0,-24);c.fillStyle='#a77e91';c.fill();path([[0,-15],[10,0],[22,12]],pale,2);path([[10,0],[22,-10]],pale,1.5);c.restore();}
 const lungA=[[113,78],[113,54],[95,42]],lungB=[[145,42],[127,54],[127,78]];pipe(lungA,water,5);pipe(lungB,red,5);particles(lungA,f*.7,pale,3,1.4);particles(lungB,f*.7,a,3,1.4);
 c.save();c.translate(120,94);let z=1+.09*wave(m*1.2)*intensity;c.scale(z,z);c.beginPath();c.moveTo(0,26);c.bezierCurveTo(-38,5,-35,-25,-13,-23);c.bezierCurveTo(-5,-26,1,-14,3,-10);c.bezierCurveTo(18,-33,43,-10,24,11);c.bezierCurveTo(14,22,3,28,0,26);c.fillStyle=red;c.fill();curve(-4,-18,-9,0,8,9,0,24,'#904e61',2);c.restore();
 for(let x of [35,205]){for(let i=0;i<5;i++){let y=64+i*12;path([[x-8,y],[x+8,y]],metal,1);}for(let i=0;i<BLOOD_CAPILLARY_COUNT;i++){const dot=bloodCapillaryDot(i,f);c.save();c.globalAlpha*=dot.alpha;circle(x+dot.xOffset,dot.y,1.6,pale);c.restore();}}break;}
 case 'vm-container-port':{
 rect(0,104,240,26,water);rect(0,PORT_QUAY_TOP,240,14,shade);for(let i=0;i<8;i++){let q=frac(f*.12+i/8),x=q*240;c.save();c.globalAlpha*=vectorFlowAlpha(q);path([[x,119],[x+12,119]],pale,1);c.restore();}
 poly([[4,92],[120,92],[107,120],[17,120]],base);rect(17,85,91,8,metal);for(let i=0;i<4;i++){rect(24+i*20,69,18,16,i%2?p:a);for(let j=0;j<3;j++)path([[27+i*20+j*4,72],[27+i*20+j*4,82]],shade,.8);}
 for(let x of PORT_CRANE_LEG_X){rect(x,32,PORT_CRANE_LEG_WIDTH,99,metal);path([[x-12,129],[x+3,78],[x+18,129]],metal,3);}rect(78,28,145,7,shade);for(let i=0;i<13;i++)path([[79+i*11,28],[85+i*11,17],[90+i*11,28]],metal,1.5);path([[79,17],[221,17]],metal,2);
 const {trolley,container}=containerPortCranePose(m,intensity);const cx=container.x+16;rect(trolley-9,35,18,8,p);path([[trolley-6,43],[cx-6,container.y],[cx+6,container.y],[trolley+6,43]],pale,1.5);rect(container.x,container.y,container.w,container.h,a);for(let i=0;i<5;i++)path([[cx-12+i*5,container.y+3],[cx-12+i*5,container.y+11]],shade,1);truck(portTruckX(f),PORT_TRUCK_Y,portTruckWheelAngle(f));break;}
 case 'vm-soil-erosion':{
 poly([...SOIL_SURFACE.map(([x,y])=>[x,y]),[240,155],[0,155]],'#8e684d');poly([[0,94],[44,81],[83,95],[134,112],[190,129],[240,130],[240,155],[0,155]],'#654d43');path(SOIL_SURFACE.map(([x,y])=>[x,y]),p,5);
 for(let i=0;i<24;i++){let x=5+(i*29)%228,y=112+(i*17)%34;circle(x,y,1.2,i%2?metal:a);}
 for(let i=0;i<SOIL_TREE_COUNT;i++){const {x,y}=soilTreeBase(i);rect(x-2,y-18,4,18,shade);circle(x,y-22,10,p);for(let j=0;j<3;j++)path([[x,y],[x-8+j*8,y+11],[x-12+j*12,y+20]],a,1);}
 for(let i=0;i<5;i++)circle(SOIL_CLOUD_LEFT+15+i*20,22+(i%2)*5,15,metal);for(let i=0;i<20;i++){const drop=soilRainDrop(i,f);c.save();c.globalAlpha*=drop.alpha;path([[drop.x,drop.y],[drop.x,drop.y+drop.streak]],pale,1.4);c.restore();}
 let runoff=[[78,75],[134,94],[190,111],[238,112]];path(runoff,water,4);particles(runoff,f*.4,pale,8,1.6);particles([[83,83],[137,102],[190,119],[238,121]],f*.32,a,9,1.4);break;}
 case 'vm-assembly-robot':{
 rect(8,124,224,12,shade);for(let i=0;i<12;i++){let x=15+i*19;outline(x,ASSEMBLY_ROLLER_CENTRE_Y,ASSEMBLY_ROLLER_RADIUS,metal,1.4);const angle=assemblyRollerAngle(m);path([[x,ASSEMBLY_ROLLER_CENTRE_Y],[x+4*Math.cos(angle),ASSEMBLY_ROLLER_CENTRE_Y+4*Math.sin(angle)]],pale,1);}
 for(let i=0;i<5;i++){let x=assemblyBoxX(i,m);rect(x,ASSEMBLY_BOX_Y,ASSEMBLY_BOX_WIDTH,ASSEMBLY_BOX_HEIGHT,base);rect(x+4,ASSEMBLY_BOX_Y-4,15,5,p);}
 rect(89,98,40,26,metal);rect(84,120,50,7,base);const {shoulder,elbow,wrist,gap}=assemblyRobotPose(m,intensity);path([shoulder,elbow,wrist],base,15);path([shoulder,elbow,wrist],p,10);for(let q of [shoulder,elbow,wrist]){circle(q[0],q[1],7,shade);outline(q[0],q[1],4,pale,1.5);}path([[wrist[0]-gap,wrist[1]+11],[wrist[0]-gap,wrist[1]+5],[wrist[0]+gap,wrist[1]+5],[wrist[0]+gap,wrist[1]+11]],a,3);
 building(17,51,39,44);rect(23,56,27,21,base);path([[26,69],[32,64],[37,70],[46,60]],p,1.5);for(let i=0;i<3;i++){circle(26+i*9,86,2,metal);const glow=vectorStatusGlow(m*.5,i);if(glow>0.01){c.save();c.globalAlpha*=glow;circle(26+i*9,86,2,a);c.restore();}}path([[56,81],[70,81],[70,100],[89,100]],metal,3);break;}
 }
}
