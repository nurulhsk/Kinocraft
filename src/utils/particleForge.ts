export const PARTICLE_PRESETS = ['dust','rain','snow','sparks','smoke','bubbles','data','stars','embers','network','pollen','burst'] as const;
export type ParticleKind = typeof PARTICLE_PRESETS[number];
export interface ParticleSettings { kind: ParticleKind; count: number; speed: number; size: number; seed: number; color: string; }
export function normalizeParticles(s?: ParticleSettings): ParticleSettings | undefined {
 if (!s || !PARTICLE_PRESETS.includes(s.kind)) return undefined;
 const clamp=(v:number,lo:number,hi:number,f:number)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):f;
 return {kind:s.kind,count:Math.round(clamp(s.count,1,300,80)),speed:clamp(s.speed,0,4,1),size:clamp(s.size,.5,12,3),seed:Math.round(clamp(s.seed,0,2147483647,1)),color:/^#[0-9a-f]{6}$/i.test(s.color)?s.color:'#ffffff'};
}
const fract=(x:number)=>x-Math.floor(x);
/**
 * Wrap-edge fade: wrapping kinds teleport a full frame when
 * fract() rolls over (measured jump 1.0–1.4 of the frame at
 * alpha up to 0.8 — a visible pop at the edge every cycle).
 * Fading alpha to zero inside the edge margin makes the
 * teleport happen while invisible; mid-frame alpha is exact.
 */
export function particleEdgeFade(v:number,margin=.12){
 const d=Math.min(v,1-v)/margin;if(d>=1)return 1;if(d<=0)return 0;
 const s=d*d*(3-2*d);return s*s;
}
/**
 * Spark/burst life envelope. The old factor was (1-p) alone: alpha
 * faded to 0 at the rim, then fract() respawned the particle at the
 * centre at full alpha — measured teleport 0.40 of the frame at
 * alpha 0.98, a 0.97 alpha step in one 60fps frame, every cycle.
 * Burst had the same pop once at layer start (all particles stacked
 * at the centre, alpha 0.98 at t=0). A raised-cosine ignition over
 * the first 12% of life starts alpha at exactly 0 with zero slope,
 * so respawn happens while invisible; the (1-p) fade-out and peak
 * character are otherwise unchanged.
 */
export function sparkLifeAlpha(p:number,rate=0){
 const u=Math.max(0,Math.min(1,Number.isFinite(p)?p:0));
 // Ignition over the first fifth of life, not the first eighth:
 // at the fastest spark life rate (.7/s) the .12 window put a
 // .13 alpha step into one 60fps frame — respawn was invisible
 // but the ignite itself popped. A fifth caps the step under
 // .09 while the (1-u) burn-down character is unchanged.
 // But a life-fraction window compresses with the speed setting:
 // at speed 2 the fastest spark ignited in half the time and
 // popped .147 alpha in one frame, .288 at speed 4 (measured).
 // Ignition is a duration, not a fraction: hold it near .26s of
 // real time (window = rate x .26 of life), never under the
 // fifth that speed 1 already had, capped so a speed-4 spark
 // still reaches a visible peak before burning down.
 const r=Number.isFinite(rate)?Math.max(0,rate):0;
 const window=Math.max(.2,Math.min(.65,r*.26));
 const ignition=.5-.5*Math.cos(Math.PI*Math.min(1,u/window));
 return ignition*(1-u);
}
/**
 * Rain/data streak offset, aligned with the drop's pixel velocity.
 * The painter used to draw to (dx*r*20, dy*r*8) whatever the frame
 * shape: rain travels dx=-.07 frame-widths/s against dy=.8..1.3
 * frame-heights/s (3-5 degrees from vertical in a square frame,
 * ~2-3 in 9:16), yet its streak slanted 8-12 degrees — rain
 * visibly falling one way and streaking another, worst in the
 * vertical frames explainer work uses. The vertical extent keeps
 * the old dy*r*8; the horizontal extent now derives from the
 * velocity ratio in pixels, (dx*w)/(dy*h), so streak and travel
 * share one direction at any aspect. Data drops (dx=0) stay
 * vertical, unchanged.
 */
export function particleStreakOffset(p:{dx:number;dy:number},w:number,h:number,r:number):{x:number;y:number}{
 const y=p.dy*r*8;
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||p.dy===0)return {x:0,y};
 return {x:y*(p.dx*w)/(p.dy*h),y};
}
/**
 * Rising-particle life. Smoke puffs expanded threefold in radius
 * (ninefold in area) as they rose while alpha stayed flat, so a
 * puff grew denser as it dissipated — the opposite of smoke.
 * Alpha now decays with age to 30% at the top, on top of the
 * edge fade that hides the wrap. Embers rose at constant size
 * and brightness, never burning out; they now shrink to 35% of
 * their radius, dim with age, and flicker like the stars do
 * (alpha step under .05 per 60fps frame). Bubbles are unchanged:
 * a bubble does not dissipate or burn as it rises.
 */
export function smokeDissipation(age:number):number{
 const q=Math.max(0,Math.min(1,Number.isFinite(age)?age:0));
 return 1-.7*q;
}
export function emberBurn(age:number,time:number,index:number):{radiusScale:number;alphaScale:number}{
 const q=Math.max(0,Math.min(1,Number.isFinite(age)?age:0));
 const t=Number.isFinite(time)?Math.max(0,time):0;
 const flicker=.55+.45*Math.sin(t*6+index*2.3)**2;
 return {radiusScale:1-.65*q,alphaScale:(1-.55*q)*flicker};
}
/**
 * Bubble wobble. Bubbles rose on the same slow sway as smoke,
 * at constant radius — rigid beads on rails. A real bubble
 * wobbles side to side faster as it grows/rises and its radius
 * pulses as it deforms. Offset amplitude grows with age
 * (0 at spawn, .018 frame-widths at the top) and radius pulses
 * ±7%; both are smooth at 60fps (per-frame steps <.002 widths
 * and <.01 radius scale). Amplitude carries the y edge fade:
 * without it the offset dropped up to .018 widths in the frame
 * where age wraps 1 to 0 (measured) — a sideways snap.
 */
export function bubbleWobble(age:number,time:number,index:number):{xOffset:number;radiusScale:number}{
 const q=Math.max(0,Math.min(1,Number.isFinite(age)?age:0));
 const t=Number.isFinite(time)?Math.max(0,time):0;
 return {xOffset:.018*q*particleEdgeFade(1-q)*Math.sin(t*3.1+index*1.7),radiusScale:1+.07*Math.sin(t*4.3+index*2.1)};
}
function rand(seed:number,i:number,k:number){let n=Math.imul(seed+1,0x9e3779b1)^Math.imul(i+1,0x85ebca6b)^Math.imul(k+1,0xc2b2ae35);n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967296;}
/** Fast streak kinds (rain, data) travel through offscreen
 * margins instead of fading at the edge. The distance-based
 * edge fade is crossed by rain (dy up to 1.3 heights/s) in
 * about five 60fps frames, putting a .33 alpha step into a
 * single frame — drops popped brighter/dimmer at the top and
 * bottom edges every cycle, and worse at speed settings > 1.
 * Travelling span = 1 + 2*margin with margin beyond the
 * streak's own length (dy*r*8 in the painter's units, worst
 * case square frame) makes the wrap happen fully offscreen:
 * entry and exit are the streak crossing the edge gradually,
 * alpha is constant, and the fall speed dy is exact. */
function streakTravel(phase:number,t:number,dy:number,r:number):number{
 const margin=dy*r*8/400+.015,span=1+2*margin;
 return fract(phase+t*dy/span)*span-margin;
}
export function particleFrame(settings:ParticleSettings,time:number){
 const s=normalizeParticles(settings); if(!s)return [];
 const t=Math.max(0,Number.isFinite(time)?time:0)*s.speed;
 return Array.from({length:s.count},(_,i)=>{const a=rand(s.seed,i,0),b=rand(s.seed,i,1),c=rand(s.seed,i,2),d=rand(s.seed,i,3);let x=a,y=b,alpha=.25+.75*d,r=s.size*(.4+c),dx=0,dy=0;
 switch(s.kind){
 case 'rain': dx=-.07;dy=.8+c*.5;x=fract(a+t*dx/1.08)*1.08-.04;y=streakTravel(b,t,dy,r);break;
 case 'snow':dy=.035+c*.09;x=fract(a+Math.sin(t*.7+b*7)*.06);y=fract(b+t*dy);break;
 // Pollen is not snow: it rides a breeze sideways, bobbing,
 // settling or lifting slightly — it shared snow's straight
 // fall (.035..125 heights/s down, no horizontal travel), so a
 // pollen scene read as snowfall. Now dx=.025..08 widths/s of
 // breeze against dy=-.008..004 (near-level drift), with a
 // slow bob; reported dx/dy are the real drift velocities.
 case 'pollen':dx=.025+c*.055;dy=-.008+c*.012;x=fract(a+t*dx+Math.sin(t*.6+b*7)*.03);y=fract(b+t*dy+Math.sin(t*.45+b*9)*.035);break;
 // Dust is not stars: both shared one drift (±.0175 widths/s,
 // ±.0125 heights/s) and the same twinkle, so a dust scene read
 // as a starfield and stars wandered like motes. Stars now hold
 // near-fixed with only a slow parallax creep and keep the
 // twinkle; dust drifts sideways on room air and settles slowly
 // downward (.006..016 heights/s), alpha breathing slowly
 // instead of twinkling. Reported dx/dy are the real velocities.
 case 'stars':dx=(c-.5)*.004;dy=(d-.5)*.003;x=fract(a+t*dx);y=fract(b+t*dy);alpha*=.55+.45*Math.sin(t*2+i)**2;break;
 case 'dust':dx=(c-.5)*.03;dy=.006+d*.01;x=fract(a+t*dx);y=fract(b+t*dy);alpha*=.8+.2*Math.sin(t*.5+i);break;
 case 'smoke':case 'bubbles':case 'embers':{const q=fract(b+t*(.08+c*.18));y=1-q;x=fract(a+Math.sin(t+b*8)*.06);if(s.kind==='smoke'){r*=3+q*6;alpha*=.14*smokeDissipation(q);}else if(s.kind==='embers'){const burn=emberBurn(q,t,i);r*=burn.radiusScale;alpha*=burn.alphaScale;}else{const wob=bubbleWobble(q,t,i);x=fract(x+wob.xOffset);r*=wob.radiusScale;}break;}
 case 'sparks':case 'burst':{const lifeRate=(s.kind==='burst'?.45:.3+c*.4)*s.speed;const p=s.kind==='burst'?Math.min(1,t*.45):fract(b+t*(.3+c*.4));const angle=a*Math.PI*2;x=.5+Math.cos(angle)*p*.65;y=.7+Math.sin(angle)*p*.55+p*p*.15;alpha*=sparkLifeAlpha(p,lifeRate);break;}
 // Data streak length follows the drop's own fall speed, like
 // rain: dy was hardcoded .4 while drops actually fall at
 // .15..55 frame-heights/s, so the slowest drop carried the
 // same streak as one falling 3.7x faster. Reporting the real
 // dy makes particleStreakOffset scale the streak with speed;
 // columns, fall timing and alpha are unchanged.
 case 'data':dy=.15+c*.4;y=streakTravel(b,t,dy,r);x=(Math.floor(a*24)+.5)/24;break;
 case 'network':x=.5+Math.sin(a*6.28+t*.3)*(.15+c*.3);y=.5+Math.cos(b*6.28+t*.23)*(.15+d*.3);break;
 }
 // Data columns are centred in their cells and never move or wrap
 // horizontally, so the x edge fade has no teleport to hide there:
 // with columns on cell edges it held the whole leftmost column
 // (x=0, ~1/24 of the particles, 13 of 300 at seed 7) at alpha 0
 // forever and permanently dimmed the right. Data keeps only the
 // y fade, which hides its real vertical wrap.
 if(s.kind!=='network'&&s.kind!=='sparks'&&s.kind!=='burst'&&s.kind!=='data'&&s.kind!=='rain')alpha*=particleEdgeFade(y)*particleEdgeFade(x,.045);
 return {x,y,alpha,r,dx,dy};});
}
/**
 * Smoke puffs share one radial-gradient sprite per colour,
 * blitted at each puff's size. Creating a fresh gradient (and
 * path-filling a huge soft circle) for every puff on every
 * frame is the most expensive particle kind on integrated GPUs;
 * a scaled drawImage of the same gradient is visually identical.
 */
const smokeSprites = new Map<string, HTMLCanvasElement>();
function smokeSprite(color:string):HTMLCanvasElement|undefined{
 if(typeof document==='undefined')return undefined;
 let sprite=smokeSprites.get(color);
 if(!sprite){
  if(smokeSprites.size>=8)smokeSprites.clear();
  sprite=document.createElement('canvas');sprite.width=128;sprite.height=128;
  const c=sprite.getContext('2d');if(!c)return undefined;
  const g=c.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,color);g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(0,0,128,128);
  smokeSprites.set(color,sprite);
 }
 return sprite;
}
export function drawParticles(ctx:CanvasRenderingContext2D,s:ParticleSettings,time:number,x:number,y:number,w:number,h:number){
 const settings=normalizeParticles(s);if(!settings||w<=0||h<=0)return;
 const points=particleFrame(settings,time),unit=Math.min(w,h)/400,base=ctx.globalAlpha;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle=settings.color;ctx.strokeStyle=settings.color;
 if(settings.kind==='network'){ctx.lineWidth=Math.max(.5,unit);for(let i=0;i<Math.min(points.length,100);i++)for(let j=i+1;j<Math.min(points.length,100);j++){const a=points[i],b=points[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<.13){ctx.globalAlpha=base*(1-d/.13)*.35;ctx.beginPath();ctx.moveTo(x+a.x*w,y+a.y*h);ctx.lineTo(x+b.x*w,y+b.y*h);ctx.stroke();}}}
 for(const p of points){ctx.globalAlpha=base*p.alpha;const px=x+p.x*w,py=y+p.y*h,r=Math.max(.3,p.r*unit);ctx.beginPath();if(settings.kind==='rain'||settings.kind==='data'){ctx.lineWidth=r;ctx.moveTo(px,py);const streak=particleStreakOffset(p,w,h,r);ctx.lineTo(px+streak.x,py+streak.y);ctx.stroke();}else if(settings.kind==='smoke'){const sprite=smokeSprite(settings.color);if(sprite){ctx.drawImage(sprite,px-r,py-r,r*2,r*2);}else{const g=ctx.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,settings.color);g.addColorStop(1,settings.color+'00');ctx.fillStyle=g;ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();}}else{ctx.arc(px,py,r,0,Math.PI*2);if(settings.kind==='bubbles'){ctx.lineWidth=Math.max(.5,r*.2);ctx.stroke();}else ctx.fill();}}
 ctx.restore();
}
