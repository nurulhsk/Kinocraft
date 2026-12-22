import { DOCUMENTARY_GRAPHICS, drawDocumentary, type DocumentaryKind } from './documentaryStudio';
import { GEO_GRAPHICS, drawGeoMotion, type GeoKind } from './geoMotion';
import { DATA_GRAPHICS, drawDataMotion, type DataKind } from './dataMotion';
import { SCENE_GRAPHICS, defaultParts, drawSceneParts } from './sceneBuilder';
import { VECTOR_GRAPHICS, drawVectorMotion, type VectorKind } from './vectorMotion';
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
export function drawAnimatedGraphic(ctx: CanvasRenderingContext2D, style: GraphicStyle, time: number, x: number, y: number, w: number, h: number) {
 if (!(w>0 && h>0)) return;
 const t = Math.max(0, Number.isFinite(time)?time:0) * Math.max(0,Math.min(4,style.graphicSpeed??1));
 const intensity = Math.max(0,Math.min(1,style.graphicIntensity??1));
 const p = style.color || '#80d4c7', s = style.secondaryColor || '#f3b866', ink = '#cbd5e1', dark = '#253746';
 const mod=(v:number,m:number)=>((v%m)+m)%m;
 const phase=(v:number)=>mod(v,1);
 const pulse=(v:number)=>.5+.5*Math.sin(v*TAU);
 const line=(pts:number[][],c=ink,l=2)=>{ctx.beginPath();pts.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke();};
 const rect=(a:number,b:number,c:number,d:number,col=p)=>{ctx.fillStyle=col;ctx.fillRect(a,b,c,d);};
 const dot=(a:number,b:number,r:number,col=p)=>{ctx.beginPath();ctx.arc(a,b,r,0,TAU);ctx.fillStyle=col;ctx.fill();};
 const ring=(a:number,b:number,r:number,col=ink,l=1.5)=>{ctx.beginPath();ctx.arc(a,b,r,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=l;ctx.stroke();};
 const poly=(pts:number[][],col=p)=>{ctx.beginPath();pts.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fillStyle=col;ctx.fill();};
 const ellipse=(a:number,b:number,rx:number,ry:number,rot:number,col=ink)=>{ctx.beginPath();ctx.ellipse(a,b,rx,ry,rot,0,TAU);ctx.strokeStyle=col;ctx.lineWidth=1.4;ctx.stroke();};
 const tree=(a:number,b:number,k=1)=>{rect(a-2*k,b-15*k,4*k,17*k,s);poly([[a,b-39*k],[a-13*k,b-10*k],[a+13*k,b-10*k]],p);};
 const packet=(a:number[],b:number[],f:number,col=s)=>dot(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,3,col);
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();const scale=Math.min(w/240,h/160);ctx.translate(x+(w-240*scale)/2,y+(h-160*scale)/2);ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
 if (style.graphicKind?.startsWith('ds-')) { drawDocumentary(ctx, style.graphicKind as DocumentaryKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('gm-')) { drawGeoMotion(ctx, style.graphicKind as GeoKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('dm-')) { drawDataMotion(ctx, style.graphicKind as DataKind, t, style); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('sb-')) { drawSceneParts(ctx, style.sceneParts ?? defaultParts(style.graphicKind), t); ctx.restore(); return; }
 if (style.graphicKind?.startsWith('vm-')) { drawVectorMotion(ctx, style.graphicKind as VectorKind, t, style); ctx.restore(); return; }
 switch(style.graphicKind){
 case 'turbine': {line([[20,140],[220,140]],ink);poly([[112,138],[118,62],[122,62],[128,138]],ink);for(let j=0;j<3;j++){ctx.save();ctx.translate(120,61);ctx.rotate(t*2*intensity+j*TAU/3);poly([[0,0],[-8,-15],[-3,-53],[4,-49],[5,-13]],p);ctx.restore();}dot(120,61,6,s);for(let i=0;i<4;i++){let a=15+phase(t*.5+i*.23)*175;line([[a,25+i*13],[a+22,25+i*13]],s,1);}break;}
 case 'solar': {dot(50,35,19,s);for(let i=0;i<8;i++){let a=i*TAU/8;line([[50+Math.cos(a)*25,35+Math.sin(a)*25],[50+Math.cos(a)*(30+5*pulse(t)),35+Math.sin(a)*(30+5*pulse(t))]],s);}poly([[70,63],[180,63],[205,116],[45,116]],p);for(let i=1;i<4;i++)line([[70+i*27.5,63],[45+i*40,116]],dark);for(let i=1;i<3;i++)line([[70-i*8,63+i*17],[180+i*8,63+i*17]],dark);line([[125,117],[125,139],[210,139]],ink,4);packet([125,139],[210,139],phase(t));break;}
 case 'water-cycle': {poly([[5,130],[60,90],[100,130]],dark);rect(5,130,230,20,p);for(let i=0;i<4;i++)dot(91+i*20,45+(i%2)*8,19,ink);for(let i=0;i<7;i++){let f=phase(t*.6+i*.15);line([[145+i*9,66+f*50],[141+i*9,74+f*50]],p,3);}for(let i=0;i<5;i++){let f=phase(t*.4+i*.2);dot(35+i*9,125-f*65,3,s);}break;}
 case 'forest': {rect(12,125,216,22,dark);let progress=phase(t*.12)*intensity;for(let i=0;i<12;i++){let a=23+(i%6)*38,b=90+Math.floor(i/6)*35;if(i/12>=progress)tree(a,b,.85);else rect(a-4,b-4,8,5,s);}break;}
 case 'factory': {rect(15,92,210,13,dark);for(let i=0;i<9;i++){let a=24+i*24;ring(a,111,8,ink);line([[a,111],[a+6*Math.cos(t*4),111+6*Math.sin(t*4)]],s);}for(let i=0;i<5;i++){let a=15+phase(t*.22+i*.2)*194;rect(a,71,22,20,p);line([[a+11,71],[a+11,78]],s,3);}rect(85,15,70,39,dark);rect(111,54,18,15,ink);break;}
 case 'orbit': {dot(120,80,18,s);for(let i=0;i<3;i++){let r=32+i*23;ellipse(120,80,r,r*.55,-.2,ink);let a=t*(1.3-i*.3)*intensity+i*2;let px=Math.cos(a)*r,py=Math.sin(a)*r*.55;dot(120+px*Math.cos(-.2)-py*Math.sin(-.2),80+px*Math.sin(-.2)+py*Math.cos(-.2),5+i,p);}break;}
 case 'atom': {dot(115,78,8,s);dot(126,84,7,p);for(let i=0;i<3;i++){let rot=i*Math.PI/3;ellipse(120,80,65,25,rot,p);let a=t*2*intensity+i*2;let px=Math.cos(a)*65,py=Math.sin(a)*25;dot(120+px*Math.cos(rot)-py*Math.sin(rot),80+px*Math.sin(rot)+py*Math.cos(rot),5,s);}break;}
 case 'dna': {let a:number[][]=[],b:number[][]=[];for(let i=0;i<=40;i++){let yy=10+i*3.5,v=Math.sin(i*.29+t*2*intensity)*42;a.push([120+v,yy]);b.push([120-v,yy]);if(i%4===0)line([a[i],b[i]],ink,2);}line(a,p,4);line(b,s,4);break;}
 case 'heart': {ctx.save();ctx.translate(49,75);let z=1+.12*Math.pow(pulse(t*1.2),6)*intensity;ctx.scale(z,z);ctx.beginPath();ctx.moveTo(0,27);ctx.bezierCurveTo(-60,-12,-25,-44,0,-18);ctx.bezierCurveTo(25,-44,60,-12,0,27);ctx.fillStyle=p;ctx.fill();ctx.restore();let pts:number[][]=[];for(let i=0;i<140;i++){let f=phase(i/58-t*1.2*intensity);let v=f>.4&&f<.48?-30*(1-Math.abs(f-.44)/.04):f>=.48&&f<.56?20*(1-Math.abs(f-.52)/.04):0;pts.push([90+i,80+v]);}line(pts,s,2.5);break;}
 case 'network': {let nodes=[[22,80],[80,25],[80,135],[150,48],[150,113],[218,80]];let edges=[[0,1],[0,2],[1,3],[1,4],[2,3],[2,4],[3,5],[4,5]];edges.forEach(([a,b],i)=>{line([nodes[a],nodes[b]],ink);packet(nodes[a],nodes[b],phase(t*.55*intensity+i*.13));});nodes.forEach(([a,b],i)=>{dot(a,b,10,dark);ring(a,b,10,p,2);dot(a,b,3,s);});break;}
 case 'chip': {rect(82,44,76,72,dark);rect(97,58,46,44,p);for(let i=0;i<5;i++){let yy=48+i*15;for(let sign of [-1,1]){let a=120+sign*38,b=120+sign*(76+i*4);line([[a,yy],[b,yy],[b,yy+(i-2)*8]],ink,2);packet([a,yy],[b,yy],phase(t*.65*intensity+i*.17),s);}}break;}
 case 'battery': {rect(35,47,165,66,dark);rect(201,65,9,30,ink);line([[35,47],[200,47],[200,113],[35,113],[35,47]],ink,3);let f=phase(t*.18*intensity);for(let i=0;i<8;i++)if(i/8<=f)rect(42+i*19,54,15,52,p);poly([[123,57],[105,83],[119,83],[112,104],[138,75],[123,75]],s);break;}
 case 'scale': {line([[120,40],[120,137]],ink,5);line([[86,139],[154,139]],ink,5);let a=Math.sin(t*1.5)*.22*intensity;let ends=[-77,77].map(v=>[120+v*Math.cos(a),47+v*Math.sin(a)]);line(ends,p,5);ends.forEach(([xx,yy],i)=>{line([[xx,yy],[xx-20,yy+45],[xx+20,yy+45],[xx,yy]],ink);poly([[xx-26,yy+45],[xx+26,yy+45],[xx+16,yy+55],[xx-16,yy+55]],i?s:p);});break;}
 case 'coins': {for(let a of [15,175]){rect(a,63,50,58,dark);poly([[a-5,63],[a+25,40],[a+55,63]],p);for(let i=0;i<3;i++)rect(a+7+i*15,71,6,40,ink);}line([[70,80],[170,80]],ink);for(let i=0;i<4;i++){let a=72+phase(t*.5*intensity+i*.25)*96;dot(a,80,9,s);ring(a,80,6,dark);}break;}
 case 'pipeline': {line([[20,115],[75,115],[75,45],[168,45],[168,115],[220,115]],dark,23);line([[20,115],[75,115],[75,45],[168,45],[168,115],[220,115]],p,13);let pts=[[20,115],[75,115],[75,45],[168,45],[168,115],[220,115]];for(let i=0;i<pts.length-1;i++)packet(pts[i],pts[i+1],phase(t*.8*intensity+i*.15),s);ring(122,45,18,ink,3);line([[122-12*Math.cos(t),45-12*Math.sin(t)],[122+12*Math.cos(t),45+12*Math.sin(t)]],s,3);break;}
 case 'traffic': {rect(0,38,240,84,dark);for(let i=0;i<10;i++)rect(i*25,79,13,2,ink);for(let j=0;j<2;j++)for(let i=0;i<4;i++){let a=phase(t*.17*intensity*(j? -1:1)+i*.25)*270-30,b=49+j*43;rect(a,b,29,16,j?s:p);rect(a+8,b+2,12,12,ink);for(let k of [5,23]){rect(a+k,b-2,5,3,dark);rect(a+k,b+15,5,3,dark);}}break;}
 case 'gears': {for(let j=0;j<2;j++){ctx.save();ctx.translate(81+j*78,80);ctx.rotate(t*intensity*(j?-1:1)+(j?Math.PI/12:0));dot(0,0,34,j?s:p);for(let i=0;i<12;i++){ctx.save();ctx.rotate(i*TAU/12);rect(-5,-41,10,12,j?s:p);ctx.restore();}dot(0,0,13,dark);ring(0,0,23,ink);ctx.restore();}break;}
 case 'radar': {for(let r of [20,40,60])ring(120,80,r,p);line([[60,80],[180,80]],p,1);line([[120,20],[120,140]],p,1);let a=t*1.5*intensity;ctx.save();ctx.globalAlpha*=.25;ctx.beginPath();ctx.moveTo(120,80);ctx.arc(120,80,60,a-.6,a);ctx.closePath();ctx.fillStyle=p;ctx.fill();ctx.restore();line([[120,80],[120+60*Math.cos(a),80+60*Math.sin(a)]],s,2);for(let [xx,yy] of [[91,51],[145,96],[115,126]]){dot(xx,yy,2+3*pulse(t+xx),s);}break;}
 case 'wave': {let pts:number[][]=[];for(let i=0;i<=220;i++)pts.push([10+i,80+30*Math.sin(i*.065-t*4*intensity)]);line([[10,80],[230,80]],ink,1);line(pts,p,3);for(let i=0;i<=220;i+=20){let yy=80+30*Math.sin(i*.065-t*4*intensity);line([[10+i,80],[10+i,yy]],dark);dot(10+i,yy,4,s);}break;}
 case 'rocket': {let f=phase(t*.17*intensity),yy=90-f*63;for(let i=0;i<10;i++){let q=phase(t*2+i*.1);dot(120+Math.sin(i*8+t)*q*22,yy+25+q*52,2+q*5,s);}poly([[120,yy-24],[106,yy-5],[106,yy+22],[134,yy+22],[134,yy-5]],p);dot(120,yy,7,dark);poly([[106,yy+6],[94,yy+25],[106,yy+22]],ink);poly([[134,yy+6],[146,yy+25],[134,yy+22]],ink);break;}
 }
 ctx.restore();
}
