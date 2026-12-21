// Branch-preserved editable vector document model (path-string paths, native illustrations,
// procedural illustrations). Kept alongside main's node-based Vector Forge (vectorForge.ts)
// during branch unification so neither inbuilt model is discarded; both remain editable.
export interface VectorPath { d:string; fill:string; stroke:string; strokeWidth:number; opacity:number }
export interface VectorDocument { viewBox:[number,number,number,number]; paths:VectorPath[] }
export const VECTOR_SHAPES:Record<string,string>={Rectangle:'M 10 10 H 90 V 90 H 10 Z', Circle:'M 50 5 A 45 45 0 1 1 50 95 A 45 45 0 1 1 50 5 Z', Triangle:'M 50 5 L 95 90 H 5 Z', Diamond:'M 50 5 L 95 50 50 95 5 50 Z', Arrow:'M 5 35 H 60 V 15 L 95 50 60 85 V 65 H 5 Z', Star:'M 50 4 L 64 36 99 38 72 60 81 94 50 75 19 94 28 60 1 38 36 36 Z', Hexagon:'M 25 8 H 75 L 98 50 75 92 H 25 L 2 50 Z', Curve:'M 5 80 C 25 0 75 100 95 20', Ring:'M 50 5 A 45 45 0 1 1 50 95 A 45 45 0 1 1 50 5 Z M 50 25 A 25 25 0 1 0 50 75 A 25 25 0 1 0 50 25 Z'};
const color=(v:string)=>v==='none'||/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v);
export function validateVector(doc:VectorDocument):void {
 if(!Array.isArray(doc.viewBox)||doc.viewBox.length!==4||!doc.viewBox.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e6)||doc.viewBox[2]<=0||doc.viewBox[3]<=0)throw Error('Invalid viewBox');
 if(!Array.isArray(doc.paths)||doc.paths.length<1||doc.paths.length>100)throw Error('Use 1–100 paths');
 for(const p of doc.paths){if(typeof p.d!=='string'||p.d.length>16000||!/^\s*[Mm][\d\s.,+eE\-MmLlHhVvCcSsQqTtAaZz]+$/.test(p.d)||!color(p.fill)||!color(p.stroke)||!Number.isFinite(p.strokeWidth)||p.strokeWidth<0||p.strokeWidth>10000||!Number.isFinite(p.opacity)||p.opacity<0||p.opacity>1)throw Error('Invalid path or style. Use SVG path commands and hex colors.');}
}
export function vectorSvg(doc:VectorDocument):string {validateVector(doc);return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${doc.viewBox.join(' ')}" preserveAspectRatio="xMidYMid meet">${doc.paths.map(p=>`<path d="${p.d}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" opacity="${p.opacity}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')}</svg>`;}
export function vectorUrl(doc:VectorDocument){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vectorSvg(doc));}
export function newVector():VectorDocument{return {viewBox:[0,0,100,100],paths:[{d:VECTOR_SHAPES.Star,fill:'#72B8AE',stroke:'none',strokeWidth:2,opacity:1}]};}
export function importVectorSvg(text:string):VectorDocument {
 if(text.length>500000||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('SVG too large or contains unsupported declarations');
 const xml=new DOMParser().parseFromString(text,'image/svg+xml');const root=xml.documentElement;
 if(root.localName!=='svg'||xml.querySelector('parsererror'))throw Error('Invalid SVG');
 const allowed=new Set(['viewBox','width','height','xmlns','version']);
 if(Array.from(root.attributes).some(a=>!allowed.has(a.name)))throw Error('Unsupported SVG root styling. Export a plain SVG.');
 const vb=(root.getAttribute('viewBox')||`0 0 ${root.getAttribute('width')} ${root.getAttribute('height')}`).trim().split(/[\s,]+/).map(Number) as VectorDocument['viewBox'];
 const paths=Array.from(root.children).filter(e=>!['title','desc'].includes(e.localName)).map(e=>{
 if(e.localName!=='path'||e.children.length||Array.from(e.attributes).some(a=>!['d','fill','stroke','stroke-width','opacity','id'].includes(a.name)))throw Error('Only flat SVG paths with simple fill and stroke are supported. Convert shapes to paths and flatten transforms first.');
 return {d:e.getAttribute('d')||'',fill:e.getAttribute('fill')||'#000000',stroke:e.getAttribute('stroke')||'none',strokeWidth:Number(e.getAttribute('stroke-width')||1),opacity:Number(e.getAttribute('opacity')||1)};
 });const doc={viewBox:vb,paths};validateVector(doc);return doc;
}
export function drawVector(ctx:CanvasRenderingContext2D,doc:VectorDocument,x:number,y:number,w:number,h:number){
 validateVector(doc);const [vx,vy,vw,vh]=doc.viewBox;const s=Math.min(w/vw,h/vh);if(!(s>0))return;
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.translate(x+(w-vw*s)/2,y+(h-vh*s)/2);ctx.scale(s,s);ctx.translate(-vx,-vy);const alpha=ctx.globalAlpha;
 for(const p of doc.paths){const path=new Path2D(p.d);ctx.globalAlpha=alpha*p.opacity;ctx.lineJoin='round';ctx.lineCap='round';if(p.fill!=='none'){ctx.fillStyle=p.fill;ctx.fill(path);}if(p.stroke!=='none'&&p.strokeWidth>0){ctx.strokeStyle=p.stroke;ctx.lineWidth=p.strokeWidth;ctx.stroke(path);}}
 ctx.restore();
}

// Native editable illustrations: all geometry uses the existing VectorForge path model.
export const ILLUSTRATION_CATEGORIES = ['Nature', 'Industry', 'Science'] as const;
export type IllustrationCategory = typeof ILLUSTRATION_CATEGORIES[number];
export const ILLUSTRATION_PALETTES = {
  editorial: ['#34495E','#56A89D','#E9B872','#E5EAF0','#B76A54'],
  monochrome: ['#343C4A','#778597','#B7C3D0','#E5EAF0','#657080'],
  earth: ['#51483D','#72926A','#C3A06C','#ECE3CF','#A56F50'],
} as const;
export type IllustrationPalette = keyof typeof ILLUSTRATION_PALETTES;
type Part = [string, number, number?];
const rect = (x:number,y:number,w:number,h:number) => `M ${x} ${y} H ${x+w} V ${y+h} H ${x} Z`;
const circle = (x:number,y:number,r:number) => `M ${x-r} ${y} A ${r} ${r} 0 1 1 ${x+r} ${y} A ${r} ${r} 0 1 1 ${x-r} ${y} Z`;
const tree = (x:number,y:number):Part[] => [[rect(x-2,y,4,17),0],[`M ${x} ${y-22} L ${x+13} ${y+3} H ${x-13} Z`,1]];
const arrow = (x:number,y:number):Part => [`M ${x} ${y} h 10 v -3 l 6 5 -6 5 v -3 h -10 Z`,2];
export const ILLUSTRATIONS: {id:string; name:string; category:IllustrationCategory; description:string; parts:Part[]}[] = [
 {id:'forest',name:'Forest ecosystem',category:'Nature',description:'Stylized forest canopy, understory and soil layers.',parts:[[rect(5,66,90,9),1],[rect(5,75,90,18),0],...tree(23,49),...tree(49,42),...tree(76,49),[circle(80,19,8),2],[`M 15 83 Q 27 76 39 85 T 65 83 T 87 84`,3,1]]},
 {id:'soil',name:'Soil cross-section',category:'Nature',description:'Conceptual soil strata with roots; not a measured profile.',parts:[[rect(8,25,84,8),1],[rect(8,33,84,19),4],[rect(8,52,84,21),2],[rect(8,73,84,18),0],[`M 50 12 V 42 L 35 59 M 50 42 L 66 64 M 50 50 V 70`,3,2],[`M 50 24 Q 20 20 30 8 Q 49 6 50 24 Q 53 3 74 10 Q 76 23 50 24 Z`,1],[circle(23,81,4),3],[circle(66,82,5),3]]},
 {id:'watershed',name:'Watershed landscape',category:'Nature',description:'Mountains, stream and downstream basin.',parts:[['M 4 63 L 28 12 54 54 72 22 96 63 Z',0],['M 19 31 L 28 12 38 32 29 27 Z',3],['M 4 63 Q 35 55 50 64 T 96 63 V 91 H 4 Z',1],['M 53 55 C 30 67 82 69 53 76 S 40 86 78 91 H 96 C 58 79 89 73 64 67 Z',3]]},
 {id:'factory',name:'Industrial factory',category:'Industry',description:'Factory silhouette with chimneys and production hall.',parts:[[rect(8,52,84,38),0],['M 8 52 L 28 36 V 52 L 48 36 V 52 L 68 36 V 52 Z',1],[rect(70,17,9,35),4],[rect(83,9,7,43),4],...[16,36,56,76].map(x=>[rect(x,62,12,11),3] as Part),[rect(42,78,16,12),2]]},
 {id:'solar',name:'Solar power system',category:'Industry',description:'Solar panel array, sunlight and electricity direction.',parts:[[circle(78,17,10),2],['M 15 39 L 72 39 87 70 5 70 Z',0],...[24,40,56].map(x=>[`M ${x} 40 l -4 29`,3,1] as Part),['M 10 54 H 79',3,1],[rect(42,70,7,17),0],[rect(24,87,43,4),1],arrow(72,83)]},
 {id:'wind',name:'Wind turbine',category:'Industry',description:'Turbine tower and three rotor blades.',parts:[[rect(47,38,6,52),0],['M 50 35 L 44 7 Q 49 2 54 8 L 55 34 Z',3],['M 50 35 L 78 42 Q 84 48 77 51 L 52 40 Z',3],['M 50 35 L 24 54 Q 17 54 19 47 L 46 34 Z',3],[circle(50,36,5),2],[rect(12,90,76,4),1]]},
 {id:'cell',name:'Animal cell schematic',category:'Science',description:'Simplified cell membrane, nucleus and organelle shapes; not to scale.',parts:[[circle(50,50,43),0],[circle(50,50,39),1],[circle(49,49,17),4],[circle(49,49,7),2],['M 19 39 Q 25 22 37 30 Q 40 40 28 42 Z',3],['M 62 68 Q 77 55 80 69 Q 76 81 64 77 Z',3],['M 60 20 Q 77 25 77 43 M 65 21 Q 84 29 82 45',2,2],[circle(28,67,3),2],[circle(36,75,3),2]]},
 {id:'earth',name:'Earth interior',category:'Science',description:'Conceptual concentric interior layers; thicknesses are not to scale.',parts:[[circle(50,50,44),1],[circle(50,50,39),4],[circle(50,50,26),2],[circle(50,50,14),3],['M 50 6 V 94 M 6 50 H 94',0,1]]},
 {id:'process',name:'Three-stage process',category:'Science',description:'Editable input, transformation and output blocks.',parts:[[rect(4,34,23,32),0],[rect(38,34,24,32),1],[rect(73,34,23,32),4],arrow(25,48),arrow(60,48),[circle(15,50,6),3],['M 45 44 H 55 V 56 H 45 Z',3],[circle(84,50,6),3]]},
];
export function createIllustration(id:string,palette:IllustrationPalette='editorial'):VectorDocument {
 if(PROCEDURAL_ILLUSTRATIONS.some(p=>p.id===id))return createProceduralIllustration(id,4,palette);
 const preset=ILLUSTRATIONS.find(p=>p.id===id);if(!preset)throw Error('Unknown illustration');
 const colors=ILLUSTRATION_PALETTES[palette];if(!colors)throw Error('Unknown palette');
 const doc:VectorDocument={viewBox:[0,0,100,100],paths:preset.parts.map(([d,c,line])=>({d,fill:line?'none':colors[c],stroke:line?colors[c]:'none',strokeWidth:line??0,opacity:1}))};validateVector(doc);return doc;
}

// Parametric schematic builders. All components remain independent editable paths.
export const PROCEDURAL_ILLUSTRATIONS = [
 {id:'wetland',name:'Wetland ecosystem',unit:'Reed clusters'},
 {id:'treatment',name:'Water treatment process',unit:'Treatment stages'},
 {id:'geartrain',name:'Gear train schematic',unit:'Gears'},
 {id:'aquifer',name:'Aquifer cross-section',unit:'Geological layers'},
 {id:'circuit',name:'Parallel circuit schematic',unit:'Branches'},
] as const;
export function createProceduralIllustration(id:string,count=4,palette:IllustrationPalette='editorial'):VectorDocument {
 if(!Number.isInteger(count)||count<2||count>8)throw Error('Component count must be 2–8');
 const colors=ILLUSTRATION_PALETTES[palette];if(!colors)throw Error('Unknown palette');
 const parts:Part[]=[];
 const line=(d:string,c=0,w=1.5)=>parts.push([d,c,w]);
 const block=(x:number,y:number,w:number,h:number,c:number)=>parts.push([rect(x,y,w,h),c]);
 if(id==='wetland'){
  block(4,62,92,29,0);block(4,47,92,15,1);
  for(let i=0;i<count;i++){const x=9+i*82/(count-1);line(`M ${x} 62 V 30 M ${x} 46 l -4 -10 M ${x} 50 l 4 -12`,2);parts.push([circle(x,29,2),4]);}
  line('M 7 54 Q 15 50 23 54 T 39 54 T 55 54 T 71 54 T 87 54',3);
 }else if(id==='treatment'){
  const step=90/count,w=step-3;
  for(let i=0;i<count;i++){const x=5+i*step;block(x,32,w,36,0);block(x+1,48,w-2,18,1);line(`M ${x+2} 45 H ${x+w-2}`,3);if(i<count-1)line(`M ${x+w} 50 h 3`,2);}
 }else if(id==='geartrain'){
  const r=42/count;
  for(let i=0;i<count;i++){const x=8+r+i*2*r,y=50;const points=Array.from({length:48},(_,j)=>{const a=j*Math.PI/24,rr=r*(j%4===0||j%4===3?.84:1);return `${(x+rr*Math.cos(a)).toFixed(3)} ${(y+rr*Math.sin(a)).toFixed(3)}`;});parts.push(['M '+points.join(' L ')+' Z',i%2?1:0],[circle(x,y,r*.22),3]);}
 }else if(id==='aquifer'){
  const h=72/count;for(let i=0;i<count;i++){block(5,18+i*h,90,h,i===count-2?1:[2,4,0][i%3]);line(`M 5 ${18+i*h} H 95`,3,.6);}
  const bottom=18+(count-1.5)*h;line(`M 72 8 V ${bottom} H 77 V 8`,3,2);line(`M 12 ${bottom} H 60 l -4 -3 M 60 ${bottom} l -4 3`,3);
 }else if(id==='circuit'){
  line('M 10 20 H 90 M 10 80 H 90 M 10 20 V 44 M 10 56 V 80',3,2);line('M 4 44 H 16 M 7 56 H 13',2,2);
  for(let i=0;i<count;i++){const x=24+i*64/(count-1);line(`M ${x} 20 V 42 M ${x} 58 V 80`,3,1.5);block(x-2.5,42,5,16,1);}
 }else throw Error('Unknown procedural illustration');
 const doc:VectorDocument={viewBox:[0,0,100,100],paths:parts.map(([d,c,w])=>({d,fill:w?'none':colors[c],stroke:w?colors[c]:'none',strokeWidth:w??0,opacity:1}))};validateVector(doc);return doc;
}
