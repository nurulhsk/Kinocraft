import type { AnimatedGraphicKind } from './animatedGraphics';
export type ScenePartKind = 'tree'|'factory'|'smoke'|'road'|'truck'|'cloud'|'sun'|'house'|'river'|'boat'|'rain'|'turbine'|'solar';
export interface ScenePart { id:string; kind:ScenePartKind; x:number; y:number; size:number; rotation:number; opacity:number; speed:number; color:string; visible:boolean; }
export const PARTS: {kind:ScenePartKind; label:string; color:string}[] = [
 {kind:'tree',label:'Tree',color:'#50846a'},{kind:'factory',label:'Factory',color:'#778898'},{kind:'smoke',label:'Emissions',color:'#9aa6ae'},{kind:'road',label:'Road',color:'#536170'},{kind:'truck',label:'Truck',color:'#d49a58'},{kind:'cloud',label:'Cloud',color:'#d4e1e5'},{kind:'sun',label:'Sun',color:'#f3b866'},{kind:'house',label:'House',color:'#c39c75'},{kind:'river',label:'River',color:'#549bb3'},{kind:'boat',label:'Boat',color:'#c68b54'},{kind:'rain',label:'Rain',color:'#81c6e0'},{kind:'turbine',label:'Wind turbine',color:'#d4e1e5'},{kind:'solar',label:'Solar panel',color:'#5883a8'}];
export const SCENE_GRAPHICS = [ ['sb-industry','Industrial landscape','Operations','Build a modular industrial scene'], ['sb-village','Rural settlement','Education','Build a modular rural scene'], ['sb-energy','Renewable energy landscape','Environment','Build a modular energy scene'] ] as const;
export function newPart(kind:ScenePartKind,id:string,x=50,y=50,size=30):ScenePart {return {id,kind,x,y,size,rotation:0,opacity:1,speed:1,color:PARTS.find(p=>p.kind===kind)?.color??'#80d4c7',visible:true};}
export function defaultParts(kind:AnimatedGraphicKind|undefined):ScenePart[]{
 const layout: [ScenePartKind,number,number,number][] = kind==='sb-village' ? [['sun',80,18,18],['cloud',28,18,28],['river',50,83,100],['house',27,50,36],['tree',10,54,27],['tree',68,49,37],['boat',53,82,23]] : kind==='sb-energy' ? [['sun',80,18,19],['cloud',25,18,30],['tree',10,72,22],['turbine',32,48,55],['turbine',68,43,48],['solar',60,79,50]] : [['sun',85,17,18],['cloud',23,15,30],['factory',36,48,56],['smoke',47,16,28],['tree',78,58,34],['road',50,85,100],['truck',25,85,25]];
 return layout.map(([k,x,y,s],i)=>newPart(k,`part-${i}`,x,y,s));
}
export function drawSceneParts(c:CanvasRenderingContext2D,parts:ScenePart[],time:number){
 const tau=Math.PI*2, phase=(n:number)=>((n%1)+1)%1;
 for(const p of parts){if(!p.visible)continue; c.save();c.translate(p.x*2.4,p.y*1.6);c.rotate(p.rotation*Math.PI/180);c.scale(p.size/40,p.size/40);c.globalAlpha*=p.opacity;const t=time*p.speed;const a=p.color;
 const r=(x:number,y:number,w:number,h:number,col=a)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 const d=(x:number,y:number,rad:number,col=a)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,rad,0,tau);c.fill()};
 const l=(pts:number[][],col=a,w=2)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()};
 const poly=(pts:number[][],col=a)=>{c.fillStyle=col;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()};
 switch(p.kind){
 case 'tree': r(-3,-5,6,35,'#795d49');c.save();c.translate(0,-4);c.rotate(Math.sin(t*1.4)*.08);d(-13,-12,17);d(13,-10,18);d(0,-28,20);c.restore();break;
 case 'factory': r(-43,-12,86,41);poly([[-43,-12],[-43,-28],[-21,-12],[-21,-28],[1,-12],[1,-28],[23,-12]]);r(29,-48,12,36,'#475664');for(let i=0;i<4;i++){r(-35+i*20,0,13,12,'#243b49');r(-34+i*20,1,11,10,Math.sin(t*2+i)>0?'#e8ba78':'#678a9b')}r(-8,16,16,13,'#3b4954');break;
 case 'smoke': for(let i=0;i<6;i++){const f=phase(t*.28+i/6);c.save();c.globalAlpha*=1-f;d(f*28-12,-f*45+15,5+f*13);c.restore()}break;
 case 'road': r(-48,-9,96,18);for(let i=0;i<8;i++)r(-45+i*12,-.6,6,1.2,'#e7ded0');break;
 case 'truck': {const x=Math.sin(t*.7)*16;c.translate(x,0);r(-35,-16,47,24);r(12,-10,20,18,'#e1c39c');r(21,-8,9,8,'#385569');for(const xx of [-24,23]){d(xx,10,7,'#283543');l([[xx-4*Math.cos(t*5),10-4*Math.sin(t*5)],[xx+4*Math.cos(t*5),10+4*Math.sin(t*5)]],'#b6c3c7',2)}break;}
 case 'cloud': c.translate(Math.sin(t*.3)*10,0);d(-21,4,13);d(-5,-5,20);d(15,1,17);d(29,7,10);break;
 case 'sun': d(0,0,17);for(let i=0;i<12;i++){const q=i*tau/12+t*.15;l([[Math.cos(q)*22,Math.sin(q)*22],[Math.cos(q)*30,Math.sin(q)*30]],a,2)}break;
 case 'house': r(-30,-5,60,35);poly([[-36,-5],[0,-35],[36,-5]],'#755b50');r(-7,10,14,20,'#554a40');r(-23,4,12,12,'#9fc5cc');r(11,4,12,12,'#9fc5cc');break;
 case 'river': r(-48,-12,96,24);for(let i=0;i<5;i++){const x=-48+phase(t*.2+i*.21)*86;l([[x,-7+i*3],[x+10,-7+i*3]],'#b3e1e6',1)}break;
 case 'boat': c.translate(Math.sin(t*.6)*15,Math.sin(t*2)*2);poly([[-35,5],[35,5],[23,18],[-23,18]],a);l([[0,5],[0,-32]],'#665244',2);poly([[2,-30],[2,3],[27,3]],'#e4dac2');break;
 case 'rain': for(let i=0;i<12;i++){const x=-35+(i*17)%70,y=-36+phase(t*.8+i*.13)*72;l([[x,y],[x-4,y+9]],a,2)}break;
 case 'turbine': poly([[-5,37],[-2,-9],[2,-9],[5,37]]);c.save();c.translate(0,-9);for(let i=0;i<3;i++){c.save();c.rotate(t*2+i*tau/3);poly([[0,0],[-4,-12],[-2,-38],[3,-34],[4,-8]]);c.restore()}d(0,0,4,'#627d88');c.restore();break;
 case 'solar': poly([[-32,-17],[30,-17],[40,12],[-40,12]]);for(let i=1;i<5;i++)l([[-32+i*12.4,-17],[-40+i*16,12]],'#b8d9e3',1);l([[-36,-3],[35,-3]],'#b8d9e3',1);l([[0,12],[0,24]],'#6a7983',3);d(-26+phase(t*.4)*52,-3,2,'#f3db8c');break;
 } c.restore();
 }
}
