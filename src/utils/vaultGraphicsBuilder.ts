/** Generate graphics on demand, without bundling a stock-media library.
 *
 * Renderer engines actually used here (owner 2026-12-23):
 *  - Three.js: real geometry (sphere / torus / box / cone / cylinder /
 *    icosahedron chosen from the SUBJECT, never a generic cube for
 *    everything) projected through a PerspectiveCamera, faces shaded
 *    by their normal against a key light, painter-sorted.
 *  - D3: scaleBand/scaleLinear/line/pie/arc for literal data only.
 * Style comes from the caller (scene palette), not a forced dark
 * house template: background, ink and accent are parameters.
 */
import {scaleBand, scaleLinear, line as d3Line, pie, arc} from 'd3';
import {
  PerspectiveCamera, BoxGeometry, SphereGeometry, TorusGeometry,
  ConeGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, Vector3,
  type BufferGeometry,
} from 'three';
export type VaultGraphicKind='bar'|'line'|'donut'|'cube';
export interface VaultDatum {label:string;value:number;displayValue?:string}
export interface VaultStyle {background?:string;ink?:string;accent?:string;subject?:string;aspectRatio?:'16:9'|'9:16'|'1:1'|'4:5'}
const escapeXml=(v:string)=>v.replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function parseVaultData(input:string):VaultDatum[]{
 const rows=input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(rows.length<1||rows.length>16)throw Error('Enter 1–16 rows, one label and number per line.');
 const result=rows.map(row=>{const idx=row.lastIndexOf(',');const label=row.slice(0,idx).trim();const value=Number(row.slice(idx+1).trim());if(idx<1||!label||label.length>40||!Number.isFinite(value)||value<0||value>1e12)throw Error('Use Label, Number on each line (nonnegative values).');return {label,value};});
 if(new Set(result.map(x=>x.label)).size!==result.length)throw Error('Each label must be unique.');
 return result;
}

function shade(hex:string,amt:number):string{
 const m=/^#([0-9a-f]{6})$/i.exec(hex); if(!m) return hex;
 const n=parseInt(m[1],16);
 const f=(v:number)=>Math.round(Math.min(255,Math.max(0,amt>=0?v+(255-v)*amt:v*(1+amt))));
 return `#${[f(n>>16&255),f(n>>8&255),f(n&255)].map(v=>v.toString(16).padStart(2,'0')).join('')}`;
}

function mix(a:string,b:string,t:number):string{
 const pa=/^#([0-9a-f]{6})$/i.exec(a),pb=/^#([0-9a-f]{6})$/i.exec(b); if(!pa||!pb)return a;
 const na=parseInt(pa[1],16),nb=parseInt(pb[1],16),f=(x:number,y:number)=>Math.round(x+(y-x)*Math.min(1,Math.max(0,t)));
 return `#${[f(na>>16&255,nb>>16&255),f(na>>8&255,nb>>8&255),f(na&255,nb&255)].map(v=>v.toString(16).padStart(2,'0')).join('')}`;
}

/** Subject -> real Three.js geometry. A globe scene gets a sphere
 *  with latitude/longitude structure, an orbit scene a ringed sphere,
 *  a product/box scene a shaded box, a fly-through concentric rings.
 *  Never the same wireframe cube whatever the script says. */
function threeScene(subject:string,accent:string,ink:string,W:number,H:number,background:string):string{
 const t=subject.toLowerCase();
 const camera=new PerspectiveCamera(42,W/H,.1,100);
 if(/inside|fly ?through|tunnel|corridor/.test(t))camera.position.set(0,0,6.2);
 else camera.position.set(3.6,2.4,5.2);
 if(W<H)camera.position.multiplyScalar(H/W);
 camera.lookAt(0,0,0);
 camera.updateMatrixWorld();camera.updateProjectionMatrix();
 const project=(v:Vector3)=>{const p=v.clone().project(camera);return [W*.5+p.x*W*.4,H*.5-p.y*H*.38,p.z] as const;};
 const light=new Vector3(-0.5,0.8,0.6).normalize();
 const parts:{geo:BufferGeometry;rx:number;ry:number;rz:number;dx:number;dy:number;dz:number;color:string;wire?:boolean}[]=[];
 if(/globe|earth|planet|world|orbit|satellite|moon|mars/.test(t)){
  parts.push({geo:new SphereGeometry(1.55,28,18),rx:0.35,ry:-0.6,rz:0.12,dx:0,dy:0,dz:0,color:accent});
  if(/orbit|satellite|ring/.test(t)){
   parts.push({geo:new TorusGeometry(2.25,0.035,10,72),rx:1.25,ry:0,rz:-0.35,dx:0,dy:0,dz:0,color:ink});
   parts.push({geo:new BoxGeometry(0.34,0.22,0.22),rx:0.4,ry:0.6,rz:0,dx:1.95,dy:0.85,dz:0.4,color:shade(accent,0.35)});
  }
 }else if(/inside|fly ?through|tunnel|depth|perspective|corridor/.test(t)){
  for(let i=0;i<5;i++)parts.push({geo:new TorusGeometry(0.8+i*0.75,0.05,10,56),rx:0,ry:0,rz:0,dx:0,dy:0,dz:-i*0.55,color:shade(accent,i*0.09-0.15)});
 }else if(/cone|pyramid|mountain|peak|volcano/.test(t)){
  parts.push({geo:new ConeGeometry(1.7,2.9,7,3),rx:0.08,ry:0.5,rz:0,dx:0,dy:0,dz:0,color:accent});
 }else if(/cylinder|tower|column|rocket|tube|pipe/.test(t)){
  parts.push({geo:new CylinderGeometry(0.95,1.1,2.9,28,1),rx:0.12,ry:0.4,rz:0.06,dx:0,dy:0,dz:0,color:accent});
  if(/rocket/.test(t))parts.push({geo:new ConeGeometry(0.95,1.1,28),rx:0.12,ry:0.4,rz:0.06,dx:-0.12,dy:1.95,dz:0,color:shade(accent,0.3)});
 }else if(/depth|deeper|trench|abyss|underwater|beneath|descend|sank|sinking|dive|submersible|ocean floor|sea floor/.test(t)){
  // Descent through depth planes: vessel sphere dropping past
  // receding rings toward a floor — depth itself is the subject.
  parts.push({geo:new SphereGeometry(0.85,24,16),rx:0.3,ry:-0.5,rz:0.1,dx:-0.7,dy:1.05,dz:0.6,color:accent});
  parts.push({geo:new CylinderGeometry(0.16,0.16,1.5,12),rx:0,ry:0,rz:1.1,dx:-1.55,dy:1.35,dz:0.6,color:shade(accent,0.3)});
  for(let i=0;i<4;i++)parts.push({geo:new TorusGeometry(1.15+i*0.5,0.035,8,56),rx:Math.PI/2.25,ry:0,rz:0,dx:0.35,dy:0.75-i*0.62,dz:-i*0.5,color:shade(ink,-0.1-i*0.12)});
 }else if(/layers?|stacked|cross[- ]section|strata|geolog/.test(t)){
  for(let i=0;i<4;i++)parts.push({geo:new BoxGeometry(3.4-i*0.35,0.52,2.3-i*0.2),rx:0,ry:0.12*(i%2?1:-1),rz:0,dx:0,dy:-1.05+i*0.62,dz:-i*0.12,color:shade(accent,i*0.13-0.22)});
 }else if(/atom|molecule/.test(t)){
  parts.push({geo:new SphereGeometry(0.8,24,16),rx:0.3,ry:-0.4,rz:0,dx:0,dy:0,dz:0,color:accent});
  for(const [dx,dy,dz] of [[1.7,0.9,0.3],[-1.7,-0.8,0.5],[0.4,-1.7,-0.4]] as const)
   parts.push({geo:new SphereGeometry(0.42,18,12),rx:0.2,ry:0.3,rz:0,dx,dy,dz,color:shade(accent,0.35)});
  parts.push({geo:new TorusGeometry(2.15,0.03,8,64),rx:1.15,ry:0.25,rz:0.45,dx:0,dy:0,dz:0,color:ink});
  parts.push({geo:new TorusGeometry(2.15,0.03,8,64),rx:0.35,ry:1.05,rz:-0.4,dx:0,dy:0,dz:0,color:shade(ink,-0.2)});
 }else if(/rotate|rotating|crystal|gem|diamond/.test(t)){
  parts.push({geo:new IcosahedronGeometry(1.65,0),rx:0.5,ry:0.8,rz:0.2,dx:0,dy:0,dz:0,color:accent});
  parts.push({geo:new TorusGeometry(2.3,0.03,8,64),rx:1.1,ry:0.3,rz:0.5,dx:0,dy:0,dz:0,color:ink});
 }else{
  parts.push({geo:new BoxGeometry(2.6,2.6,2.6),rx:0.42,ry:-0.65,rz:0.08,dx:0,dy:0,dz:0,color:accent});
 }
 if(!/inside|fly ?through|tunnel|corridor/.test(t)){
  // Perspective ground plane: receding floor the object sits in,
  // so the panel reads as a depth scene, not a floating glyph.
  parts.push({geo:new PlaneGeometry(6.2,3.4,6,4),rx:-Math.PI/2.35,ry:0,rz:0,dx:0,dy:-1.72,dz:-0.9,color:shade(background,0.16)});
 }
 let body='';
 const faces:{pts:[number,number][];z:number;fill:string;stroke:string}[]=[];
 // Soft ground shadow ellipse under the object.
 body+=`<ellipse cx="${W*.5}" cy="${H*.9}" rx="${Math.min(W*.24,H*.42)}" ry="${Math.min(W,H)*.047}" fill="#000000" opacity="0.22"/>`;
 for(const part of parts){
  const geo=part.geo.index?part.geo.toNonIndexed():part.geo;
  const pos=geo.getAttribute('position');
  const rot=(v:Vector3)=>{
   const x=v.clone();
   x.applyAxisAngle(new Vector3(1,0,0),part.rx);
   x.applyAxisAngle(new Vector3(0,1,0),part.ry);
   x.applyAxisAngle(new Vector3(0,0,1),part.rz);
   return x.add(new Vector3(part.dx,part.dy,part.dz));
  };
  for(let i=0;i<pos.count;i+=3){
   const vs=[0,1,2].map(k=>rot(new Vector3().fromBufferAttribute(pos,i+k)));
   const normal=new Vector3().subVectors(vs[1],vs[0]).cross(new Vector3().subVectors(vs[2],vs[0])).normalize();
   const view=new Vector3().subVectors(camera.position,vs[0]).normalize();
   if(normal.dot(view)<=0.02)continue; // back-face cull
   const lit=0.25+0.75*Math.max(0,normal.dot(light));
   const projected=vs.map(project);
   faces.push({pts:projected.map(p=>[p[0],p[1]] as [number,number]),
    z:projected.reduce((a,p)=>a+p[2],0)/3,
    fill:mix(shade(part.color,(lit-0.62)*0.85),background,Math.min(0.55,Math.max(0,(projected.reduce((a,p)=>a+p[2],0)/3-0.55)*1.6))),stroke:shade(part.color,-0.35)});
  }
  geo.dispose(); if(geo!==part.geo)part.geo.dispose();
 }
 faces.sort((a,b)=>b.z-a.z);
 for(const f of faces){
  body+=`<polygon points="${f.pts.map(p=>`${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}" fill="${f.fill}" stroke="${f.stroke}" stroke-width="0.7" stroke-linejoin="round"/>`;
 }
 return body;
}

export function buildVaultGraphic(kind:VaultGraphicKind,title:string,rows:VaultDatum[],style:VaultStyle={}):string {
 // Manual vault line/donut presets retain their original design space.
 // Automated bar/3D diagrams are authored at the actual target aspect.
 const aspect=(kind==='bar'||kind==='cube')?style.aspectRatio:undefined;
 const [W,H]=aspect==='9:16'?[720,1280]:aspect==='4:5'?[800,1000]:aspect==='1:1'?[1000,1000]:[1280,720];
 const background=style.background??'#101820';
 const ink=style.ink??'#e8f0f8';
 const accent=style.accent??'#48c7b1';
 const muted=shade(ink,-0.25);
 const heading=title.trim()
  ?`<text x="${W*.0625}" y="${H*.139}" fill="${ink}" font-family="Arial,sans-serif" font-size="44" font-weight="700">${escapeXml(title.slice(0,65))}</text>`:'';
 let body='';
 if(kind==='cube'){
  body=threeScene(style.subject??title,accent,ink,W,H,background);
 }else{
  if(!rows.length)throw Error('Add data before creating a chart.');
  const max=Math.max(1,...rows.map(r=>r.value));
  if(kind==='bar'){
   const tall=W/H<1.2;
   const axis=tall?W*.09:385, end=tall?W*.91:1085;
   const y=scaleBand<string>().domain(rows.map(r=>r.label))
      .range(tall?[H*.18,H*.76]:[160,630]).padding(tall ? .38 : .25);
   const x=scaleLinear().domain([0,max]).range([0,end-axis]);
   if(!tall)body+=`<line x1="385" y1="150" x2="385" y2="640" stroke="${muted}" stroke-width="2"/>`;
   rows.forEach((r,i)=>{
     const yy=y(r.label)??0,barHeight=Math.min(tall?H*.072:34,y.bandwidth());
     const label=escapeXml(r.label.slice(0,24)),figure=escapeXml(r.displayValue??r.value.toLocaleString('en-US'));
     // Vertical/square charts have labels above their bars rather than
     // cropping an entire 16:9 chart through a portrait full-bleed layer.
     if(tall)body+=`<text x="${axis}" y="${yy-12}" fill="${ink}" font-size="32" font-family="Arial">${label}</text><text x="${end}" y="${yy-12}" text-anchor="end" fill="${ink}" font-size="30" font-family="Arial">${figure}</text><rect x="${axis}" y="${yy}" width="${x(r.value)}" height="${barHeight}" rx="5" fill="${shade(accent,i*0.07-0.1)}"/>`;
     else body+=`<text x="75" y="${yy+25}" fill="${ink}" font-size="22" font-family="Arial">${label}</text><rect x="${axis}" y="${yy}" width="${x(r.value)}" height="${barHeight}" rx="5" fill="${shade(accent,i*0.07-0.1)}"/><text x="${Math.min(1120,395+x(r.value))}" y="${yy+25}" fill="${ink}" font-size="20" font-family="Arial">${figure}</text>`;
   });
  }else if(kind==='line'){
   const x=scaleLinear().domain([0,Math.max(1,rows.length-1)]).range([120,1130]),y=scaleLinear().domain([0,max]).range([580,180]);
   const path=d3Line<VaultDatum>().x((_,i)=>x(i)).y(d=>y(d.value))(rows)||'';
   body+=`<line x1="120" y1="580" x2="1130" y2="580" stroke="${muted}" stroke-width="2"/>`;
   body+=`<path d="${path}" stroke="${accent}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
   rows.forEach((r,i)=>{body+=`<circle cx="${x(i)}" cy="${y(r.value)}" r="8" fill="${accent}"/><text x="${x(i)}" y="${Math.max(150,y(r.value)-18)}" text-anchor="middle" fill="${ink}" font-size="19" font-family="Arial">${escapeXml(r.displayValue??r.value.toLocaleString('en-US'))}</text><text x="${x(i)}" y="625" text-anchor="middle" fill="${muted}" font-size="17" font-family="Arial">${escapeXml(r.label.slice(0,12))}</text>`;});
  }else{
   if(!rows.some(r=>r.value>0))throw Error('A donut chart needs a value greater than zero.');
   const colors=[accent,shade(accent,0.25),shade(accent,-0.25),'#e47da6','#a6d47c','#8bd6e5'];
   const arcs=pie<VaultDatum>().sort(null).value(d=>d.value)(rows),shape=arc<any>().innerRadius(145).outerRadius(235);
   arcs.forEach((d,i)=>{body+=`<path d="${shape(d)??''}" fill="${colors[i%colors.length]}" transform="translate(460 405)"/>`;body+=`<rect x="760" y="${190+i*32}" width="17" height="17" fill="${colors[i%colors.length]}"/><text x="788" y="${205+i*32}" fill="${ink}" font-size="20" font-family="Arial">${escapeXml(d.data.label.slice(0,20))}: ${escapeXml(d.data.displayValue??d.data.value.toLocaleString('en-US'))}</text>`;});
  }
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${background}"/>${heading}${body}</svg>`;
}
