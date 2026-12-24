import { DOCUMENTARY_GRAPHICS, drawDocumentary, type DocumentaryKind } from './documentaryStudio';
import { GEO_GRAPHICS, drawGeoMotion, type GeoKind } from './geoMotion';
import { DATA_GRAPHICS, drawDataMotion, type DataKind } from './dataMotion';
import { SCENE_GRAPHICS, defaultParts, drawSceneParts } from './sceneBuilder';
import { VECTOR_GRAPHICS, drawVectorMotion, vectorMechanismTime, conveyorRollerAngle, type VectorKind } from './vectorMotion';
import type { CanvasElement } from '../types/studio';

export const GRAPHICS = [
 ['turbine','Wind turbine','Environment','Rotating blades and moving air currents'],
 ['solar','Solar energy','Environment','Sun rays and flowing electrical charge'],
 ['water-cycle','Water cycle','Environment','Evaporation, cloud formation and falling rain'],
 ['forest','Forest loss','Environment','Tree removal and expanding cleared ground'],
 ['factory','Factory conveyor','Operations','Moving packages and rotating conveyor rollers'],
 ['orbit','Planetary orbit','Education','Orbiting planets and rotating satellite'],
 ['atom','Atomic model','Education','Electrons moving on intersecting orbital paths'],
 ['dna','DNA helix','Healthcare','Twisting double helix with connecting base pairs'],
 ['heart','Heartbeat monitor','Healthcare','Moving ECG trace and contracting heart'],
 ['network','Data network','SaaS & Tech','Packets traveling along connected nodes'],
 ['chip','Microprocessor','SaaS & Tech','Electrical signals traveling through traces'],
 ['battery','Battery charging','SaaS & Tech','Progressive cell fill and current flow'],
 ['scale','Balance scale','Education','Tilting beam and suspended pans'],
 ['coins','Money transfer','FinTech','Coins moving between two accounts'],
 ['pipeline','Fluid pipeline','Operations','Moving liquid through a pipe and valve'],
 ['traffic','Road traffic','Operations','Vehicles moving in opposite lanes'],
 ['gears','Mechanical gears','Operations','Interlocking counter-rotating gears'],
 ['radar','Radar sweep','SaaS & Tech','Rotating sweep and pulsing target returns'],
 ['wave','Wave propagation','Education','Traveling wave and moving particles'],
 ['rocket','Rocket launch','Education','Ascending rocket and exhaust particles'],
 ...VECTOR_GRAPHICS,
 ...SCENE_GRAPHICS,
 ...DATA_GRAPHICS,
 ...GEO_GRAPHICS,
 ...DOCUMENTARY_GRAPHICS,
] as const;
export type AnimatedGraphicKind = typeof GRAPHICS[number][0];
type GraphicStyle = Pick<CanvasElement,'color'|'secondaryColor'|'graphicSpeed'|'graphicIntensity'|'graphicKind'|'graphicFlowSpeed'|'graphicMechanismSpeed'|'sceneParts'|'dataMotion'|'geoMotion'|'documentary'>;
const TAU = Math.PI*2;
/** Smooth 0→1→0 loop progress (raised cosine): a looping graphic returns
 * through the states it came from instead of teleporting at the wrap. */
export function loopTriangle(phaseValue: number): number {
 const f = ((phaseValue % 1) + 1) % 1;
 return (1 - Math.cos(f * TAU)) / 2;
}
/** Tree presence as forest-loss progress passes its threshold: shrinks away
 * (and regrows on the return leg) instead of popping to a stump. */
export function forestPresence(progress: number, index: number, count = 12): number {
 const local = Math.max(0, Math.min(1, (index / count - progress) * count + 1));
 return (1 - Math.cos(local * Math.PI)) / 2;
}
/** Stump size as its tree is lost. The stump used to draw at full
 * 8x5 the first frame presence dropped below 1 — while the tree
 * was still 99.99% standing — so a stump wider than the trunk
 * popped in behind a full tree, the same threshold pop the
 * shrink itself was written to avoid. The stump now grows in
 * exact complement to presence (presence is already raised
 * cosine, so stump growth lands with zero slope at both ends):
 * nothing while the tree stands, full 8x5 only once it is gone,
 * and the regrowth leg reverses it frame for frame. */
export function forestStumpSize(presence: number): { w: number; h: number } {
 const gone = 1 - Math.max(0, Math.min(1, Number.isFinite(presence) ? presence : 1));
 return { w: 8 * gone, h: 5 * gone };
}
/** Forest rows stand on their own ground. The back row's bases sat
 * at y=90 while the only ground band was drawn at y=125, so six
 * trees (and their stumps, anchored at y=91) floated 35 units
 * above the soil with nothing under them — a depth row with no
 * ground to stand on. Each row now reads its base from here and
 * the painter draws a ground band whose top is that row's base,
 * the back band a shade darker so the depth still reads. Tree
 * positions, shrink timing and stump anchoring are unchanged. */
export const FOREST_ROW_BASE_Y = [90, 125] as const;
export const FOREST_TREE_COUNT = 12;
export function forestTreeBase(index: number): { x: number; y: number; row: number } {
 const i = ((Math.floor(index) % FOREST_TREE_COUNT) + FOREST_TREE_COUNT) % FOREST_TREE_COUNT;
 const row = Math.floor(i / 6);
 return { x: 23 + (i % 6) * 38, y: FOREST_ROW_BASE_Y[row], row };
}
/** Rocket loop pose: rises, fades out at the top, fades in at the pad —
 * the wrap back to the bottom is never visible. The rise used to be
 * linear in phase, so the rocket left the pad already at its full
 * cruise speed (63 units per loop, 10.7 units/s at the shipped rate)
 * in the first frame it faded in — a launch with no acceleration,
 * the same velocity teleport the mechanism clock removes elsewhere.
 * Progress is now f^2(2-f): zero velocity at the pad, building
 * through mid-flight (peak 4/3 of mean at f=2/3), and back to
 * exactly the old mean speed at the top where it fades out, so the
 * loop length, endpoints and alpha envelope are unchanged. */
export function rocketPose(phaseValue: number): { y: number; alpha: number } {
 const f = ((phaseValue % 1) + 1) % 1;
 return { y: 90 - f * f * (2 - f) * 63, alpha: Math.sin(f * Math.PI) ** 1.5 };
}
/** Exhaust particle alpha over its life q (0 at the nozzle, 1 at death):
 * born bright and small at the nozzle, expanding as it fades to exactly
 * 0 at death. Exhaust dots used to die at full alpha and teleport back
 * to the nozzle — a pop every half second per particle, the same wrap
 * the scene-builder smoke already masks with its (1-f) fade. The 1.5
 * power also lands the fade with zero slope, so the last frames settle
 * instead of cutting. */
export function rocketExhaustAlpha(q: number): number {
 if (!Number.isFinite(q)) return 0;
 const f = Math.max(0, Math.min(1, q));
 return (1 - f) ** 1.5;
}
/** Exhaust particle life phase. The rocket's own loop rate scales
 * with intensity (t*.17*intensity), but exhaust used raw t*2, so at
 * intensity 0.5 the rocket rose at half speed while its exhaust
 * still cycled and wiggled at full rate — thrust that did not match
 * the climb. Particle phase and lateral wiggle now run on the same
 * intensity-scaled clock as the rocket; at intensity 1 the shipped
 * motion is unchanged. */
export const ROCKET_EXHAUST_RATE = 2;
export function rocketExhaustParticle(index: number, time: number, intensity = 1): { q: number; wiggle: number } {
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const raw = t * ROCKET_EXHAUST_RATE * k + index * .1;
 return { q: raw - Math.floor(raw), wiggle: Math.sin(index * 8 + t * k) };
}
/** Heartbeat monitor: the ECG spike belongs to the contraction it
 * sits beside. The heart scales on pulse(m*1.2), peaking at
 * m=0.25/1.2, but the trace phase had no offset, so at peak
 * contraction the nearest spike peak was already 40 units into
 * the trace (x=130) — it had entered 0.58s before the beat it
 * was supposed to mark, most of a beat period early. Intensity
 * also multiplied only the trace frequency, so at intensity 0.5
 * the heart beat at 1.2Hz with half amplitude while the ECG ran
 * at 0.6Hz and the two drifted apart without bound. Trace phase
 * now carries the offset that puts a spike peak exactly at the
 * trace start (x=90) at peak contraction, repeating every
 * wavelength, and intensity scales spike height like it scales
 * contraction amplitude — never the rate, so they cannot drift. */
export const HEART_BEAT_RATE = 1.2;
export const HEART_ECG_WAVELENGTH = 58;
export const HEART_ECG_TRACE_X = 90;
export const HEART_ECG_TRACE_Y = 80;
export const HEART_ECG_POINTS = 140;
export const HEART_ECG_PHASE_OFFSET = 0.69;
export function heartScale(mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const pulse = .5 + .5 * Math.sin(m * HEART_BEAT_RATE * TAU);
 return 1 + .12 * pulse ** 6 * k;
}
export function heartEcgOffset(index: number, mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const raw = index / HEART_ECG_WAVELENGTH - m * HEART_BEAT_RATE + HEART_ECG_PHASE_OFFSET;
 const f = raw - Math.floor(raw);
 const v = f > .4 && f < .48 ? -30 * (1 - Math.abs(f - .44) / .04)
  : f >= .48 && f < .56 ? 20 * (1 - Math.abs(f - .52) / .04) : 0;
 return v === 0 || k === 0 ? 0 : v * k;
}
/** Alpha for a looping flow element (packet, package, coin, raindrop):
 * raised-cosine ramp at both ends of its travel, exactly 0 at the wrap
 * and 1 through the middle, so the teleport back to the start is never
 * seen. Same masking the particle engine uses at its wrap edge. */
export function flowAlpha(phaseValue: number, edge = 0.1): number {
 const f = ((phaseValue % 1) + 1) % 1;
 const u = Math.min(1, Math.min(f, 1 - f) / edge);
 return (1 - Math.cos(u * Math.PI)) / 2;
}
/** Radar target brightness from the sweep: a blip lights as the sweep line
 * reaches it, then decays over the rest of the revolution. Targets used to
 * pulse on their own clock, glowing before the sweep ever touched them.
 * The short rise ahead of the line keeps the light-up from popping in a
 * single 60fps frame; the decay is the phosphor afterglow. */
/** Mechanism clock with spin-up from rest, shared with the vector
 * schematics: turbine blades, conveyor rollers, orbiting planets/electrons,
 * gears, the radar sweep, the balance beam and the travelling wave used
 * raw layer time, so in the layer's first frame they were already at full
 * speed (factory rollers, wave phase 4 rad/s) — a velocity
 * teleport from the still frame before the layer entered. Rate rises
 * monotonically 0 -> 1 over the ramp and never overspeeds; steady motion
 * is unchanged apart from a constant half-ramp phase lag. Flow elements
 * (packets, coins, rain, traffic) keep raw time: they are distributed
 * along their travel at entry, like the vector flow channel. */
export const mechanismTime = vectorMechanismTime;
/** Gear tooth width for the meshing pair (centres 78 apart, 12 teeth,
 * root radius 34, tip radius 41). At width 10 the counter-rotating
 * teeth interpenetrated by ~0.6 square units at mesh — the two colours
 * visibly ate into each other twice per tooth pass. Width 9 is the
 * widest tooth that clears the mating gap at every angle (sampled
 * polygon overlap is exactly 0), and the tip still stops 3 units
 * short of the mating root disc. */
export const GEAR_TOOTH_WIDTH = 9;
/** Pipeline flow packets travelling the whole pipe at one speed.
 * Each segment used to carry its own packet on its own phase, so a
 * packet's speed was its segment's length times the cycle rate —
 * 44, 56, 74.4, 56 and 41.6 units/s along the five segments — and
 * at every corner the packet faded out while a different packet
 * faded in on the next segment: the fluid never actually travelled
 * the pipe, it teleported segment to segment at changing speed.
 * Packets now walk the full path by arc length at the old
 * mean speed (54.4 units/s), evenly spaced, fading only at the
 * pipe's two ends where the wrap happens. Position is continuous
 * through every bend and speed magnitude never changes.
 * The pipe itself used to end capped at x=20 and x=220, twenty
 * units inside the frame on both sides, so the fluid faded in
 * at a sealed cap floating in mid-frame and faded out at
 * another — no source, no sink. The path now runs ten units
 * past both frame edges (400 units total), the painter draws
 * this same path so pipe and packets cannot drift apart, and
 * the fade completes seven units in, while the radius-3 packet
 * is still entirely offscreen: packets cross both frame edges
 * opaque, like the factory packages and transfer coins. */
export const PIPELINE_PATH: readonly (readonly [number, number])[] =
  [[-10,115],[75,115],[75,45],[168,45],[168,115],[250,115]];
export const PIPELINE_LENGTH = 400;
export const PIPELINE_PACKET_RADIUS = 3;
export const PIPELINE_ALPHA_EDGE = 7 / PIPELINE_LENGTH;
export const PIPELINE_SPEED = 54.4;
export function pipelinePackets(time: number, intensity = 1): { x: number; y: number; alpha: number; distance: number }[] {
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const rate = PIPELINE_SPEED * Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const count = 6;
 const packets = [];
 for (let i = 0; i < count; i++) {
  const distance = ((t * rate + i * PIPELINE_LENGTH / count) % PIPELINE_LENGTH + PIPELINE_LENGTH) % PIPELINE_LENGTH;
  let rest = distance, x = PIPELINE_PATH[0][0], y = PIPELINE_PATH[0][1];
  for (let s = 0; s < PIPELINE_PATH.length - 1; s++) {
   const [ax, ay] = PIPELINE_PATH[s], [bx, by] = PIPELINE_PATH[s + 1];
   const len = Math.hypot(bx - ax, by - ay);
   if (rest <= len) { const f = len ? rest / len : 0; x = ax + (bx - ax) * f; y = ay + (by - ay) * f; break; }
   rest -= len; x = bx; y = by;
  }
  packets.push({ x, y, alpha: flowAlpha(distance / PIPELINE_LENGTH, PIPELINE_ALPHA_EDGE), distance });
 }
 return packets;
}
/** One flow packet walking a polyline at constant speed (units/s),
 * by arc length. Network and chip packets used to advance by phase
 * fraction, so speed was edge length x cycle rate: the network's
 * long diagonals ran at ~62 units/s against ~40 on the short edges
 * (53% faster for the same packet), and chip packets travelled only
 * the horizontal leg of each pin trace, fading out at the bend up
 * to 16 units short of the pin end they were drawn toward. Packets
 * now walk the whole path — through the bend — at one shipped
 * speed (the old mean), fading only at the path ends where the
 * wrap happens. Offset is a phase fraction of the path length, so
 * entry distribution is unchanged. */
export const NETWORK_PACKET_SPEED = 46.9;
export const CHIP_PACKET_SPEED = 30;
/** Solar charge packet path: panel underside down the drop wire, then
 * along the output wire. It used to travel only the horizontal leg
 * (85 units in 1s, phase-fraction), fading in at the corner — the
 * charge never came down from the panel it was drawn leaving, the
 * same bend-shortfall the chip packets had. It now walks the whole
 * 107-unit wire by arc length at its old linear speed (85 units/s),
 * through the bend, fading only at the two ends where it wraps. */
/** Pipeline valve spoke angle on the intensity clock. Packets
 * scaled with intensity but the valve spun on raw mechanism
 * time, so at intensity 0 the fluid froze while the valve kept
 * turning at full rate. Half intensity is the half-clock state,
 * zero freezes the spoke horizontal, intensity 1 is unchanged
 * (1 rad per mechanism second, like gears/turbine/radar). */
export function pipelineValveAngle(mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 return m * k;
}
/** Valve wheel spokes reach the rim they turn. The rim ring has
 * radius 18 but the spoke line ran only +-12 from the centre, so
 * even with its round cap (1.5) it stopped at 13.5 — a 4.5-unit
 * gap to the rim's inner edge, a cross floating inside a ring
 * instead of a wheel. Spoke endpoints now derive from the rim
 * radius itself, so they land exactly on the rim at every angle;
 * centre, rim, pipe and rotation rate are unchanged. */
export const PIPELINE_VALVE_CENTRE_X = 122;
export const PIPELINE_VALVE_CENTRE_Y = 45;
export const PIPELINE_VALVE_RADIUS = 18;
export function pipelineValveSpoke(angle: number): [[number, number], [number, number]] {
 const a = Number.isFinite(angle) ? angle : 0;
 const dx = PIPELINE_VALVE_RADIUS * Math.cos(a), dy = PIPELINE_VALVE_RADIUS * Math.sin(a);
 return [[PIPELINE_VALVE_CENTRE_X - dx, PIPELINE_VALVE_CENTRE_Y - dy],
  [PIPELINE_VALVE_CENTRE_X + dx, PIPELINE_VALVE_CENTRE_Y + dy]];
}
/** Solar ray length on the same intensity clock as the charge
 * packet. Rays pulsed on raw mechanism time while the packet
 * scaled with intensity, so at intensity 0 the charge froze
 * but the sun still pulsed at full rate — the same dead-control
 * flaw factory/water-cycle had. Half intensity is the half-clock
 * state, zero freezes rays mid-length, intensity 1 is unchanged
 * (30..35 units, 1Hz raised sine). */
export const SOLAR_RAY_BASE_LENGTH = 30;
export const SOLAR_RAY_PULSE_LENGTH = 5;
export function solarRayLength(mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 return SOLAR_RAY_BASE_LENGTH + SOLAR_RAY_PULSE_LENGTH * (.5 + .5 * Math.sin(m * k * TAU));
}
export const SOLAR_WIRE_PATH: readonly (readonly [number, number])[] =
  [[125,117],[125,139],[210,139]];
export const SOLAR_PACKET_SPEED = 85;
/** Orbit planets clear the star and each other at every angle.
 * The inner ellipse used to have semi-minor axis 32*.55 = 17.6 —
 * inside the star's radius 18 before the planet's own radius 5 is
 * even counted — so twice per revolution the inner planet crossed
 * the star's face instead of passing in front of/behind its orbit.
 * Radii 44/66/90 keep the same .55 ellipse shape and angular rates
 * while the minor-axis gaps (.55*22 = 12.1 and .55*24 = 13.2) also
 * exceed the neighbouring planet radii sums (11 and 13), so no two
 * planets can overlap either. */
export const ORBIT_STAR_RADIUS = 18;
export const ORBIT_ELLIPSE_RATIO = 0.55;
export const ORBIT_PLANETS = [
 { radius: 44, planetRadius: 5, rate: 1.3 },
 { radius: 66, planetRadius: 6, rate: 1.0 },
 { radius: 90, planetRadius: 7, rate: 0.7 },
] as const;
/** Orbit planets travel their ellipse at constant speed. The
 * parametric angle advanced uniformly, but speed along an ellipse
 * with ratio .55 is rate*radius*sqrt(sin^2 a + .55^2 cos^2 a), so
 * each planet crawled at .55x and raced at 1x — inner 31.5 to
 * 57.2 units/s, middle 36.3 to 66, outer 34.6 to 63, a 1.82x
 * surge twice per revolution, the same flaw the atom electrons
 * had. Position now inverts arc length on the unit ellipse
 * (720-step cumulative table, linear between samples, scaled by
 * radius): distance advances at perimeter/period, so period,
 * orbit shape, rotation and the m=0 positions (arc offset of the
 * old a=2i) are all unchanged. */
const ORBIT_ARC_STEPS = 720;
const orbitArcTable: number[] = (() => {
 const table = [0];
 let px = 1, py = 0;
 for (let i = 1; i <= ORBIT_ARC_STEPS; i++) {
  const a = i / ORBIT_ARC_STEPS * TAU;
  const x = Math.cos(a), y = Math.sin(a) * ORBIT_ELLIPSE_RATIO;
  table.push(table[i - 1] + Math.hypot(x - px, y - py));
  px = x; py = y;
 }
 return table;
})();
export const ORBIT_UNIT_PERIMETER = orbitArcTable[ORBIT_ARC_STEPS];
function orbitArcAt(angle: number): number {
 const u = ((angle % TAU) + TAU) % TAU / TAU * ORBIT_ARC_STEPS;
 const i = Math.min(ORBIT_ARC_STEPS - 1, Math.floor(u));
 return orbitArcTable[i] + (orbitArcTable[i + 1] - orbitArcTable[i]) * (u - i);
}
function orbitAngleAtArc(distance: number): number {
 const d = ((distance % ORBIT_UNIT_PERIMETER) + ORBIT_UNIT_PERIMETER) % ORBIT_UNIT_PERIMETER;
 let lo = 0, hi = ORBIT_ARC_STEPS;
 while (lo < hi) { const mid = (lo + hi) >> 1; if (orbitArcTable[mid + 1] < d) lo = mid + 1; else hi = mid; }
 const span = orbitArcTable[lo + 1] - orbitArcTable[lo];
 return (lo + (span > 0 ? (d - orbitArcTable[lo]) / span : 0)) / ORBIT_ARC_STEPS * TAU;
}
export function orbitPlanetPosition(index: number, mechanismClock: number, intensity = 1): { x: number; y: number; radius: number; planetRadius: number } {
 const planet = ORBIT_PLANETS[Math.max(0, Math.min(ORBIT_PLANETS.length - 1, Math.floor(index) || 0))];
 const m = Number.isFinite(mechanismClock) ? mechanismClock : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const a = orbitAngleAtArc(orbitArcAt(index * 2) + m * planet.rate * k * ORBIT_UNIT_PERIMETER / TAU);
 const px = Math.cos(a) * planet.radius, py = Math.sin(a) * planet.radius * ORBIT_ELLIPSE_RATIO;
 return {
  x: 120 + px * Math.cos(-0.2) - py * Math.sin(-0.2),
  y: 80 + px * Math.sin(-0.2) + py * Math.cos(-0.2),
  radius: planet.radius,
  planetRadius: planet.planetRadius,
 };
}
export function flowPacketPosition(
 points: readonly (readonly [number, number])[],
 time: number,
 speed: number,
 offsetPhase = 0,
): { x: number; y: number; alpha: number; distance: number; length: number } {
 const lengths = points.slice(1).map((q, i) => Math.hypot(q[0] - points[i][0], q[1] - points[i][1]));
 const length = lengths.reduce((a, b) => a + b, 0);
 if (!points.length || !(length > 0)) return { x: points[0]?.[0] ?? 0, y: points[0]?.[1] ?? 0, alpha: 0, distance: 0, length: 0 };
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const rate = Number.isFinite(speed) ? Math.max(0, speed) : 0;
 const offset = (Number.isFinite(offsetPhase) ? offsetPhase : 0) * length;
 const distance = ((t * rate + offset) % length + length) % length;
 let rest = distance, x = points[0][0], y = points[0][1];
 for (let s = 0; s < lengths.length; s++) {
  if (rest <= lengths[s]) {
   const f = lengths[s] ? rest / lengths[s] : 0;
   x = points[s][0] + (points[s + 1][0] - points[s][0]) * f;
   y = points[s][1] + (points[s + 1][1] - points[s][1]) * f;
   break;
  }
  rest -= lengths[s]; x = points[s + 1][0]; y = points[s + 1][1];
 }
 return { x, y, alpha: flowAlpha(distance / length), distance, length };
}
/** Turbine wind gusts cross the frame opaque. Gusts used to travel
 * x=15..190 under the flow-alpha wrap mask, so each 22-unit streak
 * faded in fully inside the frame (alpha 0.5 at x~24..46) and faded
 * out again at x~190, still 28 units short of the right edge — wind
 * materialising and vanishing in open sky, the same ghost flaw the
 * factory packages had. Gusts also ignored intensity while the
 * blades they drive scaled with it, so at intensity 0.5 the rotor
 * turned at half rate under full-speed wind. Travel now runs
 * offscreen-to-offscreen (-22..240) at the old 87.5 units/s on the
 * intensity clock, so a gust slides in from the left edge, crosses
 * opaque and leaves at the right; the wrap happens with the whole
 * streak out of frame and no fade is needed. Row heights and the
 * per-row phase offsets are unchanged. */
export const TURBINE_GUST_LENGTH = 22;
export const TURBINE_GUST_TRAVEL = 240 + TURBINE_GUST_LENGTH;
export const TURBINE_GUST_SPEED = 175 * .5;
export const TURBINE_GUST_COUNT = 4;
export function turbineWindGust(index: number, time: number, intensity = 1): { x: number; y: number } {
 const i = ((Math.floor(index) % TURBINE_GUST_COUNT) + TURBINE_GUST_COUNT) % TURBINE_GUST_COUNT;
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const q = t * TURBINE_GUST_SPEED * k / TURBINE_GUST_TRAVEL + i * .23;
 return { x: -TURBINE_GUST_LENGTH + (q - Math.floor(q)) * TURBINE_GUST_TRAVEL, y: 25 + i * 13 };
}
export function radarBlip(sweepAngle: number, targetAngle: number): number {
 const behind = ((sweepAngle - targetAngle) % TAU + TAU) % TAU;
 const decay = Math.exp(-behind / 1.4);
 const ahead = TAU - behind;
 const rise = ahead < 0.15 ? (1 - Math.cos((1 - ahead / 0.15) * Math.PI)) / 2 : 0;
 return Math.max(decay, rise);
}
/** Factory packages roll in opaque from offscreen. They used to travel
 * x = 15 + q*194 with the flow-alpha wrap mask, so at q=0.05 a package
 * was already fully inside the frame (x~25..47) at alpha 0.5 — a solid
 * box entering as a ghost, the same flaw the assembly boxes had.
 * Travel now spans the full offscreen-to-offscreen range (-22..240,
 * 262 units) at the same 42.68 units/s, so the wrap happens with the
 * package entirely out of frame at both ends and no fade is needed.
 * Seven packages keep the old spacing (262/7 = 37.4 against 38.8);
 * roller angle (travel x rate / radius) is numerically unchanged. */
export const FACTORY_PACKAGE_WIDTH = 22;
export const FACTORY_PACKAGE_TRAVEL = 240 + FACTORY_PACKAGE_WIDTH;
export const FACTORY_PACKAGE_SPEED = 194 * .22;
export const FACTORY_PACKAGE_COUNT = 7;
/** Factory intensity clock. Packages, rollers and press all ran
 * on the raw mechanism clock, so the factory rendered
 * byte-identical at intensity 0, 0.5 and 1 — the intensity
 * control was dead for this graphic while gears, turbine, radar
 * and wave all scale their rate with it. The whole line now
 * shares this one scaled clock, so package speed, roller angle
 * (travel/radius) and press dip stay in exact sync at every
 * intensity: half intensity is the half clock, zero freezes the
 * distributed line at rest, intensity 1 is unchanged. */
export function factoryMechanismClock(mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 return m * k;
}
export function factoryPackageX(index: number, mechanismClock: number): number {
 const i = ((Math.floor(index) % FACTORY_PACKAGE_COUNT) + FACTORY_PACKAGE_COUNT) % FACTORY_PACKAGE_COUNT;
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const q = m * FACTORY_PACKAGE_SPEED / FACTORY_PACKAGE_TRAVEL + i / FACTORY_PACKAGE_COUNT;
 return -FACTORY_PACKAGE_WIDTH + (q - Math.floor(q)) * FACTORY_PACKAGE_TRAVEL;
}
/** Factory press ram dip, synced to the packages it stamps. The
 * press head used to hang static at y=54..69 while packages
 * (top y=71) rolled under it forever — a press that never
 * presses, never even touches. A crank press ram moves
 * harmonically, so the dip is a raised cosine over one
 * package-spacing period (travel/count/speed = 0.877s),
 * peaking exactly when a package centre passes under the ram
 * centre x=120: package x=109 is frac(q)=131/262=0.5, so the
 * stamp moment is frac(count*m*speed/travel)=0.5. The ram
 * rests with its bottom at y=63 and dips 8, so at full dip it
 * just touches the package top (y=71) and never penetrates;
 * velocity is zero at both extremes, so the ram departs and
 * lands from rest like every other mechanism here. Package
 * speed, spacing and roller angle are untouched. The ram body
 * extends up into the housing (top y=40 at rest, y=48 at full
 * dip, housing bottom y=54): at height 15 from y=48 it cleared
 * the housing by 2 units at the stamp moment, so the ram hung
 * detached in mid-air exactly when it pressed. Its bottom edge
 * — rest y=63, dipped y=71 — is unchanged.
 * The housing itself also floated: its bottom sat at y=54 with
 * nothing under it until the conveyor frame at y=92, a 38-unit
 * gap the ram alone bridged. Gantry legs now run from the
 * housing bottom to the frame top at its two ends, drawn
 * behind the packages so the load passes in front of the press
 * frame; housing, ram and package geometry are unchanged. */
export const FACTORY_PRESS_HOUSING_X = 85;
export const FACTORY_PRESS_HOUSING_Y = 15;
export const FACTORY_PRESS_HOUSING_WIDTH = 70;
export const FACTORY_PRESS_HOUSING_HEIGHT = 39;
export const FACTORY_PRESS_HOUSING_BOTTOM = FACTORY_PRESS_HOUSING_Y + FACTORY_PRESS_HOUSING_HEIGHT;
export const FACTORY_PRESS_RAM_X = 111;
export const FACTORY_PRESS_RAM_WIDTH = 18;
export const FACTORY_PRESS_RAM_HEIGHT = 23;
export const FACTORY_PRESS_RAM_REST_Y = 40;
export const FACTORY_PACKAGE_TOP = 71;
export const FACTORY_PRESS_DIP = FACTORY_PACKAGE_TOP - (FACTORY_PRESS_RAM_REST_Y + FACTORY_PRESS_RAM_HEIGHT);
export const FACTORY_CONVEYOR_FRAME_Y = 92;
/** Package height derives from its top and the frame it rides on:
 * at the old fixed height 20 the package bottom sat at y=91, one
 * unit above the conveyor frame top (y=92) — every package hovered
 * over the belt carrying it for the whole travel, the same contact
 * flaw the assembly boxes had over their rollers. Height is now
 * frame-top minus package-top (21), so the bottom rests exactly on
 * the frame; the top stays y=71, so the ram stamp touch is exact. */
export const FACTORY_PACKAGE_HEIGHT = FACTORY_CONVEYOR_FRAME_Y - FACTORY_PACKAGE_TOP;
/** Factory rollers carry the packages they roll. Roller centres sat
 * at y=111 with radius 8, so roller tops reached only y=103 while
 * package bottoms ride at y=92 — an 11-unit gap, and the rollers
 * hung mostly below the conveyor frame (92..105) they belong to,
 * spinning under nothing. Radius now derives from the frame: the
 * 13-tall frame exactly houses a 6.5-radius roller whose top is
 * the frame top itself, so every package bottom touches roller
 * tops and roller bottoms end flush with the frame bottom.
 * Roller angle derives from travel over this radius, so surface
 * speed still equals package speed exactly. */
export const FACTORY_CONVEYOR_FRAME_HEIGHT = 13;
export const FACTORY_ROLLER_RADIUS = FACTORY_CONVEYOR_FRAME_HEIGHT / 2;
export const FACTORY_ROLLER_CENTRE_Y = FACTORY_CONVEYOR_FRAME_Y + FACTORY_ROLLER_RADIUS;
export const FACTORY_PRESS_LEG_X = [88, 146] as const;
export const FACTORY_PRESS_LEG_WIDTH = 6;
export function factoryPressDip(mechanismClock: number): number {
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const cycle = FACTORY_PACKAGE_COUNT * m * FACTORY_PACKAGE_SPEED / FACTORY_PACKAGE_TRAVEL - 0.5;
 return FACTORY_PRESS_DIP * (0.5 + 0.5 * Math.cos(cycle * TAU));
}
/** Stamped packages carry the stamp. The ram touched every package
 * exactly as it centred, yet the package leaving the press looked
 * identical to the one entering — the press changed nothing, so
 * the stamp read as decoration. A package now bears a stamp ring
 * on its face from the stamp moment (centre reaches the ram centre
 * x=120, frac(q)=0.5) until it wraps offscreen; packages still
 * approaching the press are unmarked, so the line reads
 * unstamped -> press -> stamped. Travel, dip and geometry are
 * unchanged; the mark rides the package at its centre. */
export const FACTORY_STAMP_CENTRE_X = FACTORY_PRESS_RAM_X + FACTORY_PRESS_RAM_WIDTH / 2;
export const FACTORY_STAMP_RADIUS = 4;
export function factoryPackageStamped(index: number, mechanismClock: number): boolean {
 return factoryPackageX(index, mechanismClock) + FACTORY_PACKAGE_WIDTH / 2 >= FACTORY_STAMP_CENTRE_X;
}
/** Transfer coins leave one bank and enter the other, opaque. They
 * used to travel x = 72 + f*96 under the flow-alpha wrap mask, so at
 * f=0.05 a coin was already fully in the open gap between the banks
 * (x~68..86, banks end at 65 and start at 175) at alpha 0.5 — a solid
 * coin materialising mid-air, the same ghost flaw the factory and
 * assembly boxes had. Travel now runs bank-to-bank (55..185) at the
 * same 48 units/s and the banks are painted over the coins, so a coin
 * slides out from behind the left bank, crosses opaque, and slides in
 * behind the right bank; the wrap happens with the coin entirely
 * hidden inside a bank footprint at both ends and no fade is needed.
 * Four coins keep near the old spacing (130/4 = 32.5 against 24). */
export const COIN_RADIUS = 9;
export const COIN_TRAVEL_START = 55;
export const COIN_TRAVEL = 130;
export const COIN_SPEED = 96 * .5;
export const COIN_COUNT = 4;
export function coinTransferX(index: number, time: number, intensity = 1): number {
 const i = ((Math.floor(index) % COIN_COUNT) + COIN_COUNT) % COIN_COUNT;
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const q = t * COIN_SPEED * k / COIN_TRAVEL + i / COIN_COUNT;
 return COIN_TRAVEL_START + (q - Math.floor(q)) * COIN_TRAVEL;
}
/** Balance-scale beam pivots on the pillar top. The pillar used to
 * run y=40..137 while the beam rotated about (120,47), so the beam
 * crossed the pillar 7 units below its top with no pivot point —
 * the pillar poked through the beam like a finial the beam was
 * threaded onto, and at full tilt the beam visibly slid against
 * the pillar instead of turning on it. The pan strings also landed
 * at ±20 while the pan rim spans ±26, so both rim corners hung
 * unsupported past their chains. Pillar top, beam pivot and the
 * drawn pivot dot now share one point, and the strings land on the
 * rim corners. Beam angle, ends and pan travel are unchanged. */
export const SCALE_PIVOT_X = 120;
export const SCALE_PIVOT_Y = 47;
export const SCALE_BEAM_HALF = 77;
export const SCALE_PAN_DROP = 45;
export const SCALE_PAN_HALF = 26;
export function scaleBeamAngle(mechanismClock: number, intensity = 1): number {
 const m = Number.isFinite(mechanismClock) ? mechanismClock : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 return Math.sin(m * 1.5) * .22 * k;
}
export function scaleBeamEnds(mechanismClock: number, intensity = 1): { x: number; y: number }[] {
 const a = scaleBeamAngle(mechanismClock, intensity);
 return [-SCALE_BEAM_HALF, SCALE_BEAM_HALF].map(v => ({
  x: SCALE_PIVOT_X + v * Math.cos(a),
  y: SCALE_PIVOT_Y + v * Math.sin(a),
 }));
}
/** Water-cycle rain falls from the cloud, straight down, into the
 * water. The cloud spans x=72..170 (four r=19 puffs centred
 * 91..151), but the rain columns used to run x=145..199, so four of
 * the seven columns fell from empty sky to the right of the cloud.
 * Each streak also slanted (-4 over 8) while its x never moved,
 * implying a sideways velocity the drop did not have — the same
 * streak flaw the soil-erosion rain had. Columns now run x=102..168,
 * under the cloud and clear of the mountain (base ends x=100; at
 * x=84/97 the slope surface sits at y=114/127, so those columns
 * rained through solid rock to the water), and the streak is
 * vertical like its velocity.
 * The fall also used to end at y=116 (streak bottom 124) with the
 * fade already spent, so every drop vanished in mid-air 6 units
 * above the water surface (y=130) and the rain never landed. The
 * fall now spans cloud underside to water surface (66..130): the
 * streak bottom crosses into the water at f=0.875, still at full
 * alpha, and dissolves inside it over the fade's last tenth.
 * Fall speed is unchanged at 30 units/s; the cycle lengthens from
 * 50/30 to 64/30 seconds to cover the longer fall. */
export const WATER_CYCLE_CLOUD_LEFT = 72;
export const WATER_CYCLE_CLOUD_RIGHT = 170;
export const WATER_CYCLE_RAIN_COUNT = 7;
export const WATER_CYCLE_RAIN_TOP = 66;
export const WATER_CYCLE_WATER_TOP = 130;
export const WATER_CYCLE_RAIN_STREAK = 8;
export const WATER_CYCLE_RAIN_SPEED = 30;
export function waterCycleRainDrop(index: number, time: number, intensity = 1): { x: number; y: number; alpha: number } {
 const i = ((Math.floor(index) % WATER_CYCLE_RAIN_COUNT) + WATER_CYCLE_RAIN_COUNT) % WATER_CYCLE_RAIN_COUNT;
 const t = (Number.isFinite(time) ? Math.max(0, time) : 0)
  * Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const fall = WATER_CYCLE_WATER_TOP - WATER_CYCLE_RAIN_TOP;
 const f = ((t * WATER_CYCLE_RAIN_SPEED / fall + i * .15) % 1 + 1) % 1;
 return { x: 102 + i * 11, y: WATER_CYCLE_RAIN_TOP + f * fall, alpha: flowAlpha(f) };
}
/** Water-cycle evaporation rises from the open water, not through
 * the mountain. The mountain triangle spans x=5..100 with its
 * surface at y=92..108 over x=35..71, but the evaporation dots
 * used to rise at exactly those x from y=125 — 17..33 units
 * inside the mountain — so each dot spent the first 26..51% of
 * its cycle travelling through solid rock, emerging from the
 * slope at full alpha. Columns now run x=186..222, over the
 * water right of the rain (84..162) and clear of the mountain,
 * rising to cloud height beside the cloud. Rise timing, speed
 * (65 units per 2.5s cycle = 26 units/s) and fade are unchanged.
 * Rain and evaporation also ignored intensity entirely — the
 * whole water cycle rendered byte-identical at intensity 0, 0.5
 * and 1, while every other mechanism graphic scales its rate.
 * Both now run on the intensity clock like the turbine gusts:
 * half intensity is the half clock, zero freezes the distributed
 * drops and vapour in place, and intensity 1 is unchanged. */
export const WATER_CYCLE_MOUNTAIN_RIGHT = 100;
export const WATER_CYCLE_EVAPORATION_COUNT = 5;
export function waterCycleEvaporationDot(index: number, time: number, intensity = 1): { x: number; y: number; alpha: number } {
 const i = ((Math.floor(index) % WATER_CYCLE_EVAPORATION_COUNT) + WATER_CYCLE_EVAPORATION_COUNT) % WATER_CYCLE_EVAPORATION_COUNT;
 const t = (Number.isFinite(time) ? Math.max(0, time) : 0)
  * Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const f = ((t * .4 + i * .2) % 1 + 1) % 1;
 return { x: 186 + i * 9, y: 125 - f * 65, alpha: flowAlpha(f) };
}
export const TRAFFIC_CAR_WIDTH = 29;
export const TRAFFIC_WHEEL_WIDTH = 5;
/** Traffic wheels roll at road speed. Cars travelled 45.9 units/s
 * but their wheels were static rectangles with no rotation mark,
 * so every car slid along the road on locked wheels — the same
 * rolling-without-rotation flaw the conveyor rollers and port
 * truck wheels had. Car x and wheel angle now derive from one
 * travel distance: angle = direction * travel / wheel radius, so
 * rim speed equals road speed exactly and the spoke turns the
 * right way in each lane. Speed, spacing, wrap range and car
 * geometry are unchanged. */
export const TRAFFIC_TRAVEL = 300;
export const TRAFFIC_SPEED = TRAFFIC_TRAVEL * .153;
export const TRAFFIC_WHEEL_RADIUS = 2.5;
export function trafficCarX(lane: number, index: number, time: number, intensity = 1): number {
 const direction = lane === 1 ? -1 : 1;
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const q = t * TRAFFIC_SPEED * k / TRAFFIC_TRAVEL * direction + index * .25;
 return ((q % 1) + 1) % 1 * TRAFFIC_TRAVEL - 45;
}
export function trafficWheelAngle(lane: number, index: number, time: number, intensity = 1): number {
 const direction = lane === 1 ? -1 : 1;
 const t = Number.isFinite(time) ? Math.max(0, time) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 return direction * (t * TRAFFIC_SPEED * k + index * TRAFFIC_TRAVEL / 4) / TRAFFIC_WHEEL_RADIUS;
}
/** Car facing for a traffic lane. The car used to be perfectly
 * symmetric — centred cabin, identical wheels, no lights — so a
 * car in the opposite lane was indistinguishable from one going
 * the other way except by its motion; a still frame (or the
 * first frame) read as cars facing nowhere, some apparently
 * reversing. The cabin now sits rearward and a headlight marks
 * the leading edge with a tail light at the trailing edge,
 * mirrored exactly between lanes. The wheels now mirror too:
 * they used to sit at x=5 and x=23 in both lanes, so the same
 * car had a 1-unit front overhang going right and a 5-unit
 * front overhang going left — the wheelbase shifted 4 units
 * toward the nose in one lane only, and the two lanes' cars
 * were not mirror images. Wheel offsets now derive from the
 * direction, so front overhang is 1 and rear overhang is 5 in
 * both lanes. */
export function trafficCarPose(lane: number): { direction: 1 | -1; cabinX: number; headlightX: number; tailX: number; wheelX: readonly [number, number] } {
 const direction = lane === 1 ? -1 : 1;
 const cabinX = direction === 1 ? 6 : TRAFFIC_CAR_WIDTH - 12 - 6;
 const headlightX = direction === 1 ? TRAFFIC_CAR_WIDTH - 4 : 1;
 const tailX = direction === 1 ? 1 : TRAFFIC_CAR_WIDTH - 4;
 const wheelX = direction === 1
  ? [5, 23] as const
  : [TRAFFIC_CAR_WIDTH - TRAFFIC_WHEEL_WIDTH - 23, TRAFFIC_CAR_WIDTH - TRAFFIC_WHEEL_WIDTH - 5] as const;
 return { direction, cabinX, headlightX, tailX, wheelX };
}
/** Battery charge cells are equal segments of the fill. The dividers
 * used to sit at 42+i*19-2 across the 151-wide fill, so the eight
 * cells measured 17, 19, 19, 19, 19, 19, 19 and 20 units — the
 * first cell visibly narrower and the last wider than the rest, as
 * if the charge were stored in uneven compartments. Divider x now
 * derives from fill width / segment count (18.875 each), so every
 * cell is the same width and the last divider lands exactly one
 * segment short of the fill's right edge. Fill, outline, terminal
 * and bolt are unchanged. */
export const BATTERY_FILL_X = 42;
export const BATTERY_FILL_WIDTH = 151;
export const BATTERY_SEGMENT_COUNT = 8;
export const BATTERY_SEGMENT_WIDTH = BATTERY_FILL_WIDTH / BATTERY_SEGMENT_COUNT;
export function batterySegmentX(index: number): number {
 return BATTERY_FILL_X + index * BATTERY_SEGMENT_WIDTH;
}
/** Atom electrons travel their ellipse at constant speed. The
 * parametric angle advanced uniformly (a = 2m + 2i), but speed
 * along a 65x25 ellipse is |dpos/da| = sqrt((65 sin a)^2 +
 * (25 cos a)^2), so each electron crawled at 50 units/s at the
 * major-axis ends and raced at 130 through the minor-axis ends —
 * a 2.6x surge twice per revolution, the same phase-fraction
 * speed flaw the packets had. Position now inverts arc length
 * (720-step cumulative table, linear between samples): distance
 * along the orbit advances at perimeter/period = ~94.5 units/s,
 * so period, orbit shape, rotation and the m=0 positions
 * (arc offset of the old a=2i) are all unchanged. */
export const ATOM_ORBIT_RX = 65;
export const ATOM_ORBIT_RY = 25;
export const ATOM_ELECTRON_RATE = 2;
const ATOM_ARC_STEPS = 720;
const atomArcTable: number[] = (() => {
 const table = [0];
 let px = ATOM_ORBIT_RX, py = 0;
 for (let i = 1; i <= ATOM_ARC_STEPS; i++) {
  const a = i / ATOM_ARC_STEPS * TAU;
  const x = Math.cos(a) * ATOM_ORBIT_RX, y = Math.sin(a) * ATOM_ORBIT_RY;
  table.push(table[i - 1] + Math.hypot(x - px, y - py));
  px = x; py = y;
 }
 return table;
})();
export const ATOM_ORBIT_PERIMETER = atomArcTable[ATOM_ARC_STEPS];
function atomArcAt(angle: number): number {
 const u = ((angle % TAU) + TAU) % TAU / TAU * ATOM_ARC_STEPS;
 const i = Math.min(ATOM_ARC_STEPS - 1, Math.floor(u));
 return atomArcTable[i] + (atomArcTable[i + 1] - atomArcTable[i]) * (u - i);
}
function atomAngleAtArc(distance: number): number {
 const d = ((distance % ATOM_ORBIT_PERIMETER) + ATOM_ORBIT_PERIMETER) % ATOM_ORBIT_PERIMETER;
 let lo = 0, hi = ATOM_ARC_STEPS;
 while (lo < hi) { const mid = (lo + hi) >> 1; if (atomArcTable[mid + 1] < d) lo = mid + 1; else hi = mid; }
 const span = atomArcTable[lo + 1] - atomArcTable[lo];
 return (lo + (span > 0 ? (d - atomArcTable[lo]) / span : 0)) / ATOM_ARC_STEPS * TAU;
}
export function atomElectronPosition(index: number, mechanismClock: number, intensity = 1): { x: number; y: number } {
 const i = ((Math.floor(index) % 3) + 3) % 3;
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const distance = atomArcAt(i * 2) + m * ATOM_ELECTRON_RATE * k * ATOM_ORBIT_PERIMETER / TAU;
 const a = atomAngleAtArc(distance);
 const px = Math.cos(a) * ATOM_ORBIT_RX, py = Math.sin(a) * ATOM_ORBIT_RY;
 const rot = i * Math.PI / 3;
 return {
  x: 120 + px * Math.cos(rot) - py * Math.sin(rot),
  y: 80 + px * Math.sin(rot) + py * Math.cos(rot),
 };
}
/** DNA helix depth: the back strand must pass behind the front.
 * Strand A sits at x = 120 + 42 sin(theta), strand B mirrored, so
 * depth is cos(theta) for A and -cos(theta) for B — but the painter
 * drew all of A, then all of B over it, so B crossed in front at
 * every crossing, including the half of each turn where B is the
 * far strand: the helix read as two flat waves, never twisting
 * through depth. Points now carry their depth and the painter
 * draws back segments first (dimmed), front segments over them, so
 * occlusion flips at every crossing. Geometry, rate and rungs are
 * unchanged; at a crossing (sin = 0, both strands at x=120) depth
 * is exactly +-1, which is what decides who is in front. */
export const DNA_POINT_COUNT = 41;
export const DNA_AMPLITUDE = 42;
export function dnaHelixPoint(index: number, mechanismClock: number, intensity = 1): { xA: number; xB: number; y: number; depthA: number } {
 const i = Math.max(0, Math.min(DNA_POINT_COUNT - 1, Math.floor(index) || 0));
 const m = Number.isFinite(mechanismClock) ? Math.max(0, mechanismClock) : 0;
 const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
 const theta = i * .29 + m * 2 * k;
 const v = Math.sin(theta) * DNA_AMPLITUDE;
 return { xA: 120 + v, xB: 120 - v, y: 10 + i * 3.5, depthA: Math.cos(theta) };
}
export function drawAnimatedGraphic(ctx: CanvasRenderingContext2D, style: GraphicStyle, time: number, x: number, y: number, w: number, h: number) {
 if (!(w>0 && h>0)) return;
 const t = Math.max(0, Number.isFinite(time)?time:0) * Math.max(0,Math.min(4,style.graphicSpeed??1));
 const intensity = Math.max(0,Math.min(1,style.graphicIntensity??1));
 const m = mechanismTime(t);
 const p = style.color || '#80d4c7', s = style.secondaryColor || '#f3b866', ink = '#cbd5e1', dark = '#253746';
 const mod=(v:number,m:number)=>((v%m)+m)%m;
 const phase=(v:number)=>mod(v,1);
 const line=(pts:number[][],c=ink,l=2)=>{ctx.beginPath();pts.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke();};
 const rect=(a:number,b:number,c:number,d:number,col=p)=>{ctx.fillStyle=col;ctx.fillRect(a,b,c,d);};
 const dot=(a:number,b:number,r:number,col=p)=>{ctx.beginPath();ctx.arc(a,b,r,0,TAU);ctx.fillStyle=col;ctx.fill();};
 const ring=(a:number,b:number,r:number,col=ink,l=1.5)=>{ctx.beginPath();ctx.arc(a,b,r,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=l;ctx.stroke();};
 const poly=(pts:number[][],col=p)=>{ctx.beginPath();pts.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fillStyle=col;ctx.fill();};
 const ellipse=(a:number,b:number,rx:number,ry:number,rot:number,col=ink)=>{ctx.beginPath();ctx.ellipse(a,b,rx,ry,rot,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=1.4;ctx.stroke();};
 const tree=(a:number,b:number,k=1)=>{rect(a-2*k,b-15*k,4*k,17*k,s);poly([[a,b-39*k],[a-13*k,b-10*k],[a+13*k,b-10*k]],p);};
 const pathPacket=(pts:readonly (readonly [number,number])[],speed:number,offsetPhase:number,col=s)=>{const pk=flowPacketPosition(pts,t,speed*intensity,offsetPhase);ctx.save();ctx.globalAlpha*=pk.alpha;dot(pk.x,pk.y,3,col);ctx.restore();};
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();const scale=Math.min(w/240,h/160);ctx.translate(x+(w-240*scale)/2,y+(h-160*scale)/2);ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
 if (style.graphicKind?.startsWith('ds-')) { drawDocumentary(ctx, style.graphicKind as DocumentaryKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('gm-')) { drawGeoMotion(ctx, style.graphicKind as GeoKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('dm-')) { drawDataMotion(ctx, style.graphicKind as DataKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('sb-')) { drawSceneParts(ctx, style.sceneParts ?? defaultParts(style.graphicKind), t); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('vm-')) { drawVectorMotion(ctx, style.graphicKind as VectorKind, t, style); ctx.restore(); return; }
 switch(style.graphicKind){
 case 'turbine': {line([[20,140],[220,140]],ink);poly([[112,138],[118,62],[122,62],[128,138]],ink);for(let j=0;j<3;j++){ctx.save();ctx.translate(120,61);ctx.rotate(m*2*intensity+j*TAU/3);poly([[0,0],[-8,-15],[-3,-53],[4,-49],[5,-13]],p);ctx.restore();}dot(120,61,6,s);for(let i=0;i<TURBINE_GUST_COUNT;i++){const gust=turbineWindGust(i,t,intensity);line([[gust.x,gust.y],[gust.x+TURBINE_GUST_LENGTH,gust.y]],s,1);}break;}
 case 'solar': {dot(50,35,19,s);for(let i=0;i<8;i++){let a=i*TAU/8;const rl=solarRayLength(m,intensity);line([[50+Math.cos(a)*25,35+Math.sin(a)*25],[50+Math.cos(a)*rl,35+Math.sin(a)*rl]],s);}poly([[70,63],[180,63],[205,116],[45,116]],p);for(let i=1;i<4;i++)line([[70+i*27.5,63],[45+i*40,116]],dark);for(let i=1;i<3;i++)line([[70-i*8,63+i*17],[180+i*8,63+i*17]],dark);line([[125,117],[125,139],[210,139]],ink,4);pathPacket(SOLAR_WIRE_PATH,SOLAR_PACKET_SPEED,0);break;}
 case 'water-cycle': {poly([[5,130],[60,90],[100,130]],dark);rect(5,WATER_CYCLE_WATER_TOP,230,20,p);for(let i=0;i<4;i++)dot(91+i*20,45+(i%2)*8,19,ink);for(let i=0;i<WATER_CYCLE_RAIN_COUNT;i++){const drop=waterCycleRainDrop(i,t,intensity);ctx.save();ctx.globalAlpha*=drop.alpha;line([[drop.x,drop.y],[drop.x,drop.y+WATER_CYCLE_RAIN_STREAK]],p,3);ctx.restore();}for(let i=0;i<WATER_CYCLE_EVAPORATION_COUNT;i++){const vapour=waterCycleEvaporationDot(i,t,intensity);ctx.save();ctx.globalAlpha*=vapour.alpha;dot(vapour.x,vapour.y,3,s);ctx.restore();}break;}
 case 'forest': {rect(12,FOREST_ROW_BASE_Y[0],216,FOREST_ROW_BASE_Y[1]-FOREST_ROW_BASE_Y[0],'#1d2f3d');rect(12,FOREST_ROW_BASE_Y[1],216,22,dark);let progress=loopTriangle(t*.12)*intensity;for(let i=0;i<FOREST_TREE_COUNT;i++){const {x:a,y:b}=forestTreeBase(i);let presence=forestPresence(progress,i);let stump=forestStumpSize(presence);if(stump.w>0.01)rect(a-stump.w/2,b+1-stump.h,stump.w,stump.h,s);if(presence>0.01)tree(a,b,.85*presence);}break;}
 case 'factory': {const fm=factoryMechanismClock(m,intensity);rect(15,FACTORY_CONVEYOR_FRAME_Y,210,FACTORY_CONVEYOR_FRAME_HEIGHT,dark);for(let i=0;i<9;i++){let a=24+i*24;ring(a,FACTORY_ROLLER_CENTRE_Y,FACTORY_ROLLER_RADIUS,ink);const angle=conveyorRollerAngle(fm,FACTORY_PACKAGE_TRAVEL,FACTORY_PACKAGE_SPEED/FACTORY_PACKAGE_TRAVEL,FACTORY_ROLLER_RADIUS);line([[a,FACTORY_ROLLER_CENTRE_Y],[a+6*Math.cos(angle),FACTORY_ROLLER_CENTRE_Y+6*Math.sin(angle)]],s);}for(const legX of FACTORY_PRESS_LEG_X)rect(legX,FACTORY_PRESS_HOUSING_BOTTOM,FACTORY_PRESS_LEG_WIDTH,FACTORY_CONVEYOR_FRAME_Y-FACTORY_PRESS_HOUSING_BOTTOM,dark);for(let i=0;i<FACTORY_PACKAGE_COUNT;i++){let a=factoryPackageX(i,fm);rect(a,FACTORY_PACKAGE_TOP,FACTORY_PACKAGE_WIDTH,FACTORY_PACKAGE_HEIGHT,p);line([[a+11,FACTORY_PACKAGE_TOP],[a+11,FACTORY_PACKAGE_TOP+7]],s,3);if(factoryPackageStamped(i,fm))ring(a+FACTORY_PACKAGE_WIDTH/2,FACTORY_PACKAGE_TOP+14,FACTORY_STAMP_RADIUS,s,2);}rect(FACTORY_PRESS_RAM_X,FACTORY_PRESS_RAM_REST_Y+factoryPressDip(fm),FACTORY_PRESS_RAM_WIDTH,FACTORY_PRESS_RAM_HEIGHT,ink);rect(FACTORY_PRESS_HOUSING_X,FACTORY_PRESS_HOUSING_Y,FACTORY_PRESS_HOUSING_WIDTH,FACTORY_PRESS_HOUSING_HEIGHT,dark);break;}
 case 'orbit': {dot(120,80,ORBIT_STAR_RADIUS,s);for(let i=0;i<3;i++){const planet=orbitPlanetPosition(i,m,intensity);ellipse(120,80,planet.radius,planet.radius*ORBIT_ELLIPSE_RATIO,-.2,ink);dot(planet.x,planet.y,planet.planetRadius,p);}break;}
 case 'atom': {dot(115,78,8,s);dot(126,84,7,p);for(let i=0;i<3;i++){let rot=i*Math.PI/3;ellipse(120,80,ATOM_ORBIT_RX,ATOM_ORBIT_RY,rot,p);const e=atomElectronPosition(i,m,intensity);dot(e.x,e.y,5,s);}break;}
 case 'dna': {let pts=Array.from({length:DNA_POINT_COUNT},(_,i)=>dnaHelixPoint(i,m,intensity));pts.forEach((pt,i)=>{if(i%4===0)line([[pt.xA,pt.y],[pt.xB,pt.y]],ink,2);});for(const front of [false,true])for(let i=0;i<DNA_POINT_COUNT-1;i++){const mid=(pts[i].depthA+pts[i+1].depthA)/2;for(const [key,col,depth] of [['xA',p,mid],['xB',s,-mid]] as const){if((depth>=0)!==front)continue;ctx.save();if(!front)ctx.globalAlpha*=.45;line([[pts[i][key],pts[i].y],[pts[i+1][key],pts[i+1].y]],col,4);ctx.restore();}}break;}
 case 'heart': {ctx.save();ctx.translate(49,75);let z=heartScale(m,intensity);ctx.scale(z,z);ctx.beginPath();ctx.moveTo(0,27);ctx.bezierCurveTo(-60,-12,-25,-44,0,-18);ctx.bezierCurveTo(25,-44,60,-12,0,27);ctx.fillStyle=p;ctx.fill();ctx.restore();let pts:number[][]=[];for(let i=0;i<HEART_ECG_POINTS;i++)pts.push([HEART_ECG_TRACE_X+i,HEART_ECG_TRACE_Y+heartEcgOffset(i,m,intensity)]);line(pts,s,2.5);break;}
 case 'network': {let nodes=[[22,80],[80,25],[80,135],[150,48],[150,113],[218,80]];let edges=[[0,1],[0,2],[1,3],[1,4],[2,3],[2,4],[3,5],[4,5]];edges.forEach(([a,b],i)=>{line([nodes[a],nodes[b]],ink);pathPacket([nodes[a] as [number,number],nodes[b] as [number,number]],NETWORK_PACKET_SPEED,i*.13);});nodes.forEach(([a,b],i)=>{dot(a,b,10,dark);ring(a,b,10,p,2);dot(a,b,3,s);});break;}
 case 'chip': {rect(82,44,76,72,dark);rect(97,58,46,44,p);for(let i=0;i<5;i++){let yy=48+i*15;for(let sign of [-1,1]){let a=120+sign*38,b=120+sign*(76+i*4);line([[a,yy],[b,yy],[b,yy+(i-2)*8]],ink,2);pathPacket([[a,yy],[b,yy],[b,yy+(i-2)*8]],CHIP_PACKET_SPEED,i*.17,s);}}break;}
 case 'battery': {rect(35,47,165,66,dark);rect(201,65,9,30,ink);line([[35,47],[200,47],[200,113],[35,113],[35,47]],ink,3);let f=loopTriangle(t*.18*intensity);if(f>0.001)rect(BATTERY_FILL_X,54,BATTERY_FILL_WIDTH*f,52,p);for(let i=1;i<BATTERY_SEGMENT_COUNT;i++)line([[batterySegmentX(i),54],[batterySegmentX(i),106]],dark,3);poly([[123,57],[105,83],[119,83],[112,104],[138,75],[123,75]],s);break;}
 case 'scale': {line([[SCALE_PIVOT_X,SCALE_PIVOT_Y],[120,137]],ink,5);line([[86,139],[154,139]],ink,5);let ends=scaleBeamEnds(m,intensity).map(e=>[e.x,e.y]);line(ends,p,5);dot(SCALE_PIVOT_X,SCALE_PIVOT_Y,4,s);ends.forEach(([xx,yy],i)=>{line([[xx,yy],[xx-SCALE_PAN_HALF,yy+SCALE_PAN_DROP],[xx+SCALE_PAN_HALF,yy+SCALE_PAN_DROP],[xx,yy]],ink);poly([[xx-SCALE_PAN_HALF,yy+SCALE_PAN_DROP],[xx+SCALE_PAN_HALF,yy+SCALE_PAN_DROP],[xx+16,yy+55],[xx-16,yy+55]],i?s:p);});break;}
 case 'coins': {line([[70,80],[170,80]],ink);for(let i=0;i<COIN_COUNT;i++){let a=coinTransferX(i,t,intensity);dot(a,80,COIN_RADIUS,s);ring(a,80,6,dark);}for(let a of [15,175]){rect(a,63,50,58,dark);poly([[a-5,63],[a+25,40],[a+55,63]],p);for(let i=0;i<3;i++)rect(a+7+i*15,71,6,40,ink);}break;}
 case 'pipeline': {line(PIPELINE_PATH.map(pt=>[pt[0],pt[1]]),dark,23);line(PIPELINE_PATH.map(pt=>[pt[0],pt[1]]),p,13);for(const pk of pipelinePackets(t,intensity)){ctx.save();ctx.globalAlpha*=pk.alpha;dot(pk.x,pk.y,PIPELINE_PACKET_RADIUS,s);ctx.restore();}ring(PIPELINE_VALVE_CENTRE_X,PIPELINE_VALVE_CENTRE_Y,PIPELINE_VALVE_RADIUS,ink,3);line(pipelineValveSpoke(pipelineValveAngle(m,intensity)),s,3);break;}
 case 'traffic': {rect(0,38,240,84,dark);for(let i=0;i<10;i++)rect(i*25,79,13,2,ink);for(let j=0;j<2;j++)for(let i=0;i<4;i++){let a=trafficCarX(j,i,t,intensity),b=49+j*43;const pose=trafficCarPose(j);const wa=trafficWheelAngle(j,i,t,intensity);rect(a,b,TRAFFIC_CAR_WIDTH,16,j?s:p);rect(a+pose.cabinX,b+2,12,12,ink);rect(a+pose.headlightX,b+3,3,4,'#f8fafc');rect(a+pose.tailX,b+3,3,4,dark);for(let k of pose.wheelX){rect(a+k,b-2,TRAFFIC_WHEEL_WIDTH,3,dark);rect(a+k,b+15,TRAFFIC_WHEEL_WIDTH,3,dark);for(let cy of [b-.5,b+16.5])line([[a+k+2.5-2*Math.cos(wa),cy-1.2*Math.sin(wa)],[a+k+2.5+2*Math.cos(wa),cy+1.2*Math.sin(wa)]],ink,1);}}break;}
 case 'gears': {for(let j=0;j<2;j++){ctx.save();ctx.translate(81+j*78,80);ctx.rotate(m*intensity*(j?-1:1)+(j?Math.PI/12:0));dot(0,0,34,j?s:p);for(let i=0;i<12;i++){ctx.save();ctx.rotate(i*TAU/12);rect(-GEAR_TOOTH_WIDTH/2,-41,GEAR_TOOTH_WIDTH,12,j?s:p);ctx.restore();}dot(0,0,13,dark);ring(0,0,23,ink);ctx.restore();}break;}
 case 'radar': {for(let r of [20,40,60])ring(120,80,r,p);line([[60,80],[180,80]],p,1);line([[120,20],[120,140]],p,1);let a=m*1.5*intensity;ctx.save();ctx.globalAlpha*=.25;ctx.beginPath();ctx.moveTo(120,80);ctx.arc(120,80,60,a-.6,a);ctx.closePath();ctx.fillStyle=p;ctx.fill();ctx.restore();line([[120,80],[120+60*Math.cos(a),80+60*Math.sin(a)]],s,2);for(let [xx,yy] of [[91,51],[145,96],[115,126]]){let b=radarBlip(a,Math.atan2(yy-80,xx-120));ctx.save();ctx.globalAlpha*=.2+.8*b;dot(xx,yy,2+3*b,s);ctx.restore();}break;}
 case 'wave': {let pts:number[][]=[];for(let i=0;i<=220;i++)pts.push([10+i,80+30*Math.sin(i*.065-m*4*intensity)]);line([[10,80],[230,80]],ink,1);line(pts,p,3);for(let i=0;i<=220;i+=20){let yy=80+30*Math.sin(i*.065-m*4*intensity);line([[10+i,80],[10+i,yy]],dark);dot(10+i,yy,4,s);}break;}
 case 'rocket': {let pose=rocketPose(t*.17*intensity),yy=pose.y;ctx.save();ctx.globalAlpha*=pose.alpha;for(let i=0;i<10;i++){let ex=rocketExhaustParticle(i,t,intensity),q=ex.q;ctx.save();ctx.globalAlpha*=rocketExhaustAlpha(q);dot(120+ex.wiggle*q*22,yy+25+q*52,2+q*5,s);ctx.restore();}poly([[120,yy-24],[106,yy-5],[106,yy+22],[134,yy+22],[134,yy-5]],p);dot(120,yy,7,dark);poly([[106,yy+6],[94,yy+25],[106,yy+22]],ink);poly([[134,yy+6],[146,yy+25],[134,yy+22]],ink);ctx.restore();break;}
 }
 ctx.restore();
}
