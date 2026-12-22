export const PARTICLE_PRESETS = ['dust','rain','snow','sparks','smoke','bubbles','data','stars','embers','network','pollen','burst'] as const;
export type ParticleKind = typeof PARTICLE_PRESETS[number];
export interface ParticleSettings { kind: ParticleKind; count: number; speed: number; size: number; seed: number; color: string; }
export function normalizeParticles(s?: ParticleSettings): ParticleSettings | undefined {
 if (!s || !PARTICLE_PRESETS.includes(s.kind)) return undefined;
 const clamp=(v:number,lo:number,hi:number,f:number)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):f;
 return {kind:s.kind,count:Math.round(clamp(s.count,1,300,80)),speed:clamp(s.speed,0,4,1),size:clamp(s.size,.5,12,3),seed:Math.round(clamp(s.seed,0,2147483647,1)),color:/^#[0-9a-f]{6}$/i.test(s.color)?s.color:'#ffffff'};
}
const fract=(x:number)=>x-Math.floor(x);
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
 case 'sparks':case 'burst':{const p=s.kind==='burst'?Math.min(1,t*.45):fract(b+t*(.3+c*.4));const angle=a*Math.PI*2;x=.5+Math.cos(angle)*p*.65;y=.7+Math.sin(angle)*p*.55+p*p*.15;alpha*=1-p;break;}
 case 'data':y=fract(b+t*(.15+c*.4));x=Math.floor(a*24)/24;dy=.4;break;
 case 'network':x=.5+Math.sin(a*6.28+t*.3)*(.15+c*.3);y=.5+Math.cos(b*6.28+t*.23)*(.15+d*.3);break;
 }
 return {x,y,alpha,r,dx,dy};});
}
export function drawParticles(ctx:CanvasRenderingContext2D,s:ParticleSettings,time:number,x:number,y:number,w:number,h:number){
 const settings=normalizeParticles(s);if(!settings||w<=0||h<=0)return;
 const points=particleFrame(settings,time),unit=Math.min(w,h)/400,base=ctx.globalAlpha;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle=settings.color;ctx.strokeStyle=settings.color;
 if(settings.kind==='network'){ctx.lineWidth=Math.max(.5,unit);for(let i=0;i<Math.min(points.length,100);i++)for(let j=i+1;j<Math.min(points.length,100);j++){const a=points[i],b=points[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<.13){ctx.globalAlpha=base*(1-d/.13)*.35;ctx.beginPath();ctx.moveTo(x+a.x*w,y+a.y*h);ctx.lineTo(x+b.x*w,y+b.y*h);ctx.stroke();}}}
 for(const p of points){ctx.globalAlpha=base*p.alpha;const px=x+p.x*w,py=y+p.y*h,r=Math.max(.3,p.r*unit);ctx.beginPath();if(settings.kind==='rain'||settings.kind==='data'){ctx.lineWidth=r;ctx.moveTo(px,py);ctx.lineTo(px+p.dx*r*20,py+p.dy*r*8);ctx.stroke();}else if(settings.kind==='smoke'){const g=ctx.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,settings.color);g.addColorStop(1,settings.color+'00');ctx.fillStyle=g;ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();}else{ctx.arc(px,py,r,0,Math.PI*2);if(settings.kind==='bubbles'){ctx.lineWidth=Math.max(.5,r*.2);ctx.stroke();}else ctx.fill();}}
 ctx.restore();
}
