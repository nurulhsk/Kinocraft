/** Generate graphics on demand, without bundling a stock-media library. */
import {scaleBand, scaleLinear, line as d3Line, pie, arc} from 'd3';
import {PerspectiveCamera, BoxGeometry, EdgesGeometry, Vector3} from 'three';
export type VaultGraphicKind='bar'|'line'|'donut'|'cube';
export interface VaultDatum {label:string;value:number}
const escapeXml=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function parseVaultData(input:string):VaultDatum[]{
 const rows=input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(rows.length<1||rows.length>16)throw Error('Enter 1–16 rows, one label and number per line.');
 const result=rows.map(row=>{const idx=row.lastIndexOf(',');const label=row.slice(0,idx).trim();const value=Number(row.slice(idx+1).trim());if(idx<1||!label||label.length>40||!Number.isFinite(value)||value<0||value>1e12)throw Error('Use Label, Number on each line (nonnegative values).');return {label,value};});
 if(new Set(result.map(x=>x.label)).size!==result.length)throw Error('Each label must be unique.');
 return result;
}
export function buildVaultGraphic(kind:VaultGraphicKind,title:string,rows:VaultDatum[]):string {
 const W=1280,H=720,ink='#e8f0f8',accent='#48c7b1',muted='#94a3b8';
 const heading=`<text x="80" y="100" fill="${ink}" font-family="Arial,sans-serif" font-size="44" font-weight="700">${escapeXml(title.slice(0,65))}</text>`;
 let body='';
 if(kind==='cube'){
  const camera=new PerspectiveCamera(42,W/H,.1,100);camera.position.set(4,3,5);camera.lookAt(0,0,0);camera.updateMatrixWorld();camera.updateProjectionMatrix();
  const geometry=new BoxGeometry(2.7,2.7,2.7),edges=new EdgesGeometry(geometry),positions=edges.getAttribute('position');
  for(let i=0;i<positions.count;i+=2){const a=new Vector3().fromBufferAttribute(positions,i).project(camera),b=new Vector3().fromBufferAttribute(positions,i+1).project(camera);body+=`<line x1="${640+a.x*260}" y1="${405-a.y*260}" x2="${640+b.x*260}" y2="${405-b.y*260}" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`;}
  edges.dispose();geometry.dispose();
 }else{
  if(!rows.length)throw Error('Add data before creating a chart.');
  const max=Math.max(1,...rows.map(r=>r.value));
  if(kind==='bar'){
   const y=scaleBand<string>().domain(rows.map(r=>r.label)).range([160,630]).padding(.25),x=scaleLinear().domain([0,max]).range([0,700]);
   for(const r of rows){const yy=y(r.label)??0;body+=`<text x="75" y="${yy+25}" fill="${ink}" font-size="22" font-family="Arial">${escapeXml(r.label.slice(0,24))}</text><rect x="385" y="${yy}" width="${x(r.value)}" height="${Math.min(34,y.bandwidth())}" rx="5" fill="${accent}"/><text x="${Math.min(1120,395+x(r.value))}" y="${yy+25}" fill="${ink}" font-size="20" font-family="Arial">${r.value.toLocaleString('en-US')}</text>`;}
  }else if(kind==='line'){
   const x=scaleLinear().domain([0,Math.max(1,rows.length-1)]).range([120,1130]),y=scaleLinear().domain([0,max]).range([580,180]);
   const path=d3Line<VaultDatum>().x((_,i)=>x(i)).y(d=>y(d.value))(rows)||'';
   body+=`<path d="${path}" stroke="${accent}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
   rows.forEach((r,i)=>{body+=`<circle cx="${x(i)}" cy="${y(r.value)}" r="8" fill="${accent}"/><text x="${x(i)}" y="${Math.max(150,y(r.value)-18)}" text-anchor="middle" fill="${ink}" font-size="19" font-family="Arial">${r.value.toLocaleString('en-US')}</text><text x="${x(i)}" y="625" text-anchor="middle" fill="${muted}" font-size="17" font-family="Arial">${escapeXml(r.label.slice(0,12))}</text>`;});
  }else{
   if(!rows.some(r=>r.value>0))throw Error('A donut chart needs a value greater than zero.');
   const colors=['#48c7b1','#6d8bf5','#f7bb65','#e47da6','#a6d47c','#8bd6e5'];
   const arcs=pie<VaultDatum>().sort(null).value(d=>d.value)(rows),shape=arc<any>().innerRadius(145).outerRadius(235);
   arcs.forEach((d,i)=>{body+=`<path d="${shape(d)??''}" fill="${colors[i%colors.length]}" transform="translate(460 405)"/>`;body+=`<rect x="760" y="${190+i*32}" width="17" height="17" fill="${colors[i%colors.length]}"/><text x="788" y="${205+i*32}" fill="${ink}" font-size="20" font-family="Arial">${escapeXml(d.data.label.slice(0,20))}: ${d.data.value.toLocaleString('en-US')}</text>`;});
  }
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#101820"/>${heading}${body}</svg>`;
}
