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
export function sparkLifeAlpha(p:number){
 const u=Math.max(0,Math.min(1,Number.isFinite(p)?p:0));
 const ignition=.5-.5*Math.cos(Math.PI*Math.min(1,u/.12));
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
function rand(seed:number,i:number,k:number){let n=Math.imul(seed+1,0x9e3779b1)^Math.imul(i+1,0x85ebca6b)^Math.imul(k+1,0xc2b2ae35);n=Math.imul(n^(n>>>16),0x7feb352d);return ((n^(n>>>15))>>>0)/4294967296;}
export function particleFrame(settings:ParticleSettings,time:number){
 const s=normalizeParticles(settings); if(!s)return [];
 const t=Math.max(0,Number.isFinite(time)?time:0)*s.speed;
 return Array.from({length:s.count},(_,i)=>{const a=rand(s.seed,i,0),b=rand(s.seed,i,1),c=rand(s.seed,i,2),d=rand(s.seed,i,3);let x=a,y=b,alpha=.25+.75*d,r=s.size*(.4+c),dx=0,dy=0;
 switch(s.kind){
 case 'rain': dx=-.07;dy=.8+c*.5;x=fract(a+t*dx);y=fract(b+t*dy);break;
 case 'snow': case 'pollen':dy=.035+c*.09;x=fract(a+Math.sin(t*.7+b*7)*.06);y=fract(b+t*dy);break;
 case 'dust':case 'stars':x=fract(a+t*(c-.5)*.035);y=fract(b+t*(d-.5)*.025);alpha*=.55+.45*Math.sin(t*2+i)**2;break;
 case 'smoke':case 'bubbles':case 'embers':y=1-fract(b+t*(.08+c*.18));x=fract(a+Math.sin(t+b*8)*.06);if(s.kind==='smoke'){r*=3+(1-y)*6;alpha*=.14;}break;
 case 'sparks':case 'burst':{const p=s.kind==='burst'?Math.min(1,t*.45):fract(b+t*(.3+c*.4));const angle=a*Math.PI*2;x=.5+Math.cos(angle)*p*.65;y=.7+Math.sin(angle)*p*.55+p*p*.15;alpha*=sparkLifeAlpha(p);break;}
 case 'data':y=fract(b+t*(.15+c*.4));x=Math.floor(a*24)/24;dy=.4;break;
 case 'network':x=.5+Math.sin(a*6.28+t*.3)*(.15+c*.3);y=.5+Math.cos(b*6.28+t*.23)*(.15+d*.3);break;
 }
 if(s.kind!=='network'&&s.kind!=='sparks'&&s.kind!=='burst')alpha*=particleEdgeFade(y)*particleEdgeFade(x,.045);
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
