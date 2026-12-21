import type {VectorDocument,VectorPath} from './vectorDocument';

/** Deterministic native-vector scene grammar. No network, image assets or AI. */
export const DETAIL_FAMILIES = ['factory','forest','aquifer','watershed','solar','wind','cell','circuit','wetland','soil','treatment','geartrain','earth'] as const;
export type DetailFamily = typeof DETAIL_FAMILIES[number];
const palettes = {
 editorial:['#172d3b','#416575','#82a8ab','#dce7df','#d6a35d','#a75b47','#f0e8d5'],
 earth:['#35443e','#657d64','#a2b18b','#dce4ca','#c79d65','#97634f','#f4e7cf'],
 monochrome:['#283746','#586c80','#8ca3b7','#d5e0e9','#b8c6d3','#75899d','#edf2f6'],
} as const;
export type DetailPalette=keyof typeof palettes;
export function illustrationSeed(text:string):number {let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return h>>>0;}
export function buildDetailedIllustration(family:DetailFamily,seed=1,palette:DetailPalette='editorial'):VectorDocument {
 const c=palettes[palette];if(!c||!DETAIL_FAMILIES.includes(family))throw Error('Unknown detailed illustration or palette');
 let s=Math.imul((seed>>>0)^0x9e3779b9,0x85ebca6b)>>>0;const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};const n=(a:number,b:number)=>a+Math.floor(rand()*(b-a+1));
 const paths:VectorPath[]=[];const add=(d:string,f:number,stroke=-1,w=1)=>{paths.push({d,fill:f<0?'none':c[f],stroke:stroke<0?'none':c[stroke],strokeWidth:w,opacity:1});};
 const rect=(x:number,y:number,w:number,h:number,f:number,st=-1)=>add(`M ${x} ${y} h ${w} v ${h} h ${-w} Z`,f,st);
 const poly=(p:number[][],f:number,st=-1)=>add('M '+p.map(p=>p.join(' ')).join(' L ')+' Z',f,st);
 const line=(d:string,f=0,w=1)=>add(d,-1,f,w);
 const ell=(x:number,y:number,rx:number,ry:number,f:number,st=-1)=>add(`M ${x-rx} ${y} a ${rx} ${ry} 0 1 0 ${2*rx} 0 a ${rx} ${ry} 0 1 0 ${-2*rx} 0 Z`,f,st);
 const box=(x:number,y:number,w:number,h:number,d:number,f=2)=>{rect(x,y,w,h,f,0);poly([[x,y],[x+d,y-d/2],[x+w+d,y-d/2],[x+w,y]],3,0);poly([[x+w,y],[x+w+d,y-d/2],[x+w+d,y+h-d/2],[x+w,y+h]],1,0);};
 const tree=(x:number,y:number,h:number,kind:number)=>{rect(x-1.5,y-h*.5,3,h*.5,0);if(kind===0){poly([[x,y-h],[x-h*.29,y-h*.43],[x+h*.29,y-h*.43]],1);poly([[x,y-h*.8],[x-h*.36,y-h*.21],[x+h*.36,y-h*.21]],2);}else{ell(x,y-h*.68,h*.31,h*.3,1);ell(x-h*.15,y-h*.51,h*.23,h*.24,2);ell(x+h*.16,y-h*.54,h*.22,h*.22,2);}};
 const ground=()=>{poly([[9,112],[205,68],[311,125],[116,173]],3,1);poly([[9,112],[116,173],[311,125],[311,132],[116,180],[9,119]],1);};
 const tank=(x:number,y:number,w:number,h:number)=>{rect(x-w,y-h,w*2,h,2,0);ell(x,y,w,w*.3,2,0);ell(x,y-h,w,w*.3,3,0);line(`M ${x+w*.55} ${y-h+3} V ${y-3}`,1,2);};
 const arrow=(x:number,y:number)=>{line(`M ${x} ${y} h 15 m -5 -4 l 5 4 -5 4`,4,2);};
 const mode=n(0,2);
 switch(family){
 case 'factory': {
 ground();const rows=mode===0?2:3;for(let i=0;i<rows;i++){const x=26+i*78,y=70+(i%2)*26,h=n(32,48);box(x,y,52,h,14);for(let j=0;j<4;j++)rect(x+5+j*12,y+7,7,11,0);rect(x+18,y+h-18,18,18,1);if(i!==1){rect(x+5,y-32,9,32,1,0);ell(x+9.5,y-32,4.5,2,0);rect(x+5,y-23,9,5,5);}}for(let i=0;i<mode+2;i++)tank(216+i*24,110+(i%2)*15,9,n(19,32));line('M 58 139 H 170 L 222 121 H 281',0,6);line('M 58 139 H 170 L 222 121 H 281',4,2);for(let i=0;i<5;i++)rect(61+i*20,130,9,7,4,0);break;}
 case 'forest':case 'wetland':case 'watershed': {
 const wet=family!=='forest';poly([[0,79],[56,23],[110,70],[171,14],[242,65],[320,34],[320,135],[0,135]],1);poly([[0,102],[60,66],[138,94],[216,60],[320,94],[320,180],[0,180]],2);poly([[0,132],[75,102],[156,126],[231,105],[320,130],[320,180],[0,180]],3);
 if(wet){add(mode===0?'M 132 86 C 80 111 206 116 144 139 S 70 163 85 180 H 166 C 135 157 239 140 191 119 S 145 99 155 86 Z':'M 217 78 C 260 102 129 115 182 137 S 269 151 240 180 H 308 C 320 148 215 133 238 112 S 281 91 237 78 Z',1);line('M 15 152 Q 38 145 61 151 M 263 156 Q 280 149 306 154',2,2);}
 for(let i=0;i<13;i++){const x=12+i*24+n(-3,3),y=110+n(0,52);if(wet&&x>100&&x<250&&i%2===0)continue;tree(x,y,n(22,44),mode===1?1:i%2);}if(family==='wetland'){for(let i=0;i<8;i++){const x=14+i*40;line(`M ${x} 177 q -8 -17 -6 -28 M ${x} 177 q 10 -18 12 -30 M ${x} 177 v -25`,1,2);}}break;}
 case 'aquifer':case 'soil': {
 const top=mode===0?48:mode===1?61:70;const ys=[top,top+17,top+43,top+67,177];for(let i=0;i<4;i++){const y=ys[i],b=ys[i+1];add(`M 8 ${y} Q 95 ${y-9} 160 ${y} T 312 ${y} V ${b} Q 240 ${b+4} 160 ${b} T 8 ${b} Z`,[2,4,1,0][i]);}for(let i=0;i<18;i++){const x=n(15,305),y=n(top+20,170);ell(x,y,n(1,3),1,6);}for(let i=0;i<5;i++)tree(28+i*65,top,n(19,33),i%2);
 if(family==='aquifer'){const x=mode===1?230:130;rect(x,top-15,8,83,6,0);line(`M ${x+4} ${top+65} V ${top-20} h 31`,0,4);line(`M 12 ${top+43} Q 160 ${top+53} 308 ${top+43}`,3,2);arrow(x+10,top-20);}else{for(let i=0;i<5;i++){const x=28+i*65;line(`M ${x} ${top} v 21 l -12 14 M ${x} ${top+12} l 12 17`,0,1.5);}}break;}
 case 'solar':case 'wind': {
 ground();if(family==='solar'){const rows=mode+2;for(let i=0;i<rows;i++)for(let j=0;j<3;j++){const x=22+j*87+i*8,y=58+i*25;poly([[x,y],[x+58,y],[x+69,y+19],[x+11,y+19]],0,1);line(`M ${x+5} ${y+9} h 58 M ${x+19} ${y} l 11 19 M ${x+39} ${y} l 11 19`,3,1);line(`M ${x+25} ${y+19} v 7 M ${x+52} ${y+19} v 7`,1,2);}box(244,145,32,17,8,4);}else{for(let i=0;i<mode+3;i++){const x=36+i*62,y=65+(i%2)*21,r=n(18,27);poly([[x-3,y],[x+3,y],[x+6,y+70],[x-6,y+70]],1);for(let j=0;j<3;j++){const a=j*Math.PI*2/3+i*.27;poly([[x,y],[x+Math.cos(a)*r,y+Math.sin(a)*r],[x+Math.cos(a+.22)*r*.7,y+Math.sin(a+.22)*r*.7]],6,0);}ell(x,y,4,4,4,0);}}break;}
 case 'cell': {
 ell(160,90,130,76,1);ell(160,90,124,70,3);ell(130+mode*28,87,39,35,2,0);ell(130+mode*28,87,15,13,5);for(let i=0;i<8;i++){const a=i*Math.PI/4;const x=Math.round(160+94*Math.cos(a)),y=Math.round(90+49*Math.sin(a));ell(x,y,13,7,4,0);line(`M ${x-9} ${y} q 4 -6 8 0 t 8 0`,0,1);}for(let i=0;i<16;i++){const x=n(63,256),y=n(46,133);if(Math.abs(x-(130+mode*28))<46&&Math.abs(y-87)<40)continue;ell(x,y,2,2,1);}break;}
 case 'circuit': {
 const branches=mode+3;line('M 29 25 H 290 M 29 155 H 290 M 29 25 V 155 M 290 25 V 155',1,3);rect(18,72,22,32,3,0);line('M 13 80 H 45 M 21 94 H 37',0,3);for(let i=0;i<branches;i++){const x=64+i*(210/(branches-1));line(`M ${x} 25 V 155`,1,3);rect(x-15,65,30,50,0);rect(x-12,69,24,42,4);for(let j=0;j<3;j++)rect(x-12,76+j*10,24,3,5);ell(x,25,3,3,4);ell(x,155,3,3,4);}break;}
 case 'treatment': {
 ground();const k=mode+3;for(let i=0;i<k;i++){const x=36+i*(240/(k-1)),y=108+(i%2)*16;tank(x,y,20,45);ell(x,y-44,17,5,1);for(let j=0;j<3;j++)line(`M ${x-13} ${y-30+j*8} h 26`,3,1);if(i<k-1){line(`M ${x+20} ${y-18} h 10 v ${i%2===0?16:-16} H ${x+240/(k-1)-20}`,0,4);}}break;}
 case 'geartrain': {
 const k=mode+3;let x=36;const y=90;for(let i=0;i<k;i++){const r=mode===2?26:32-i*3;const teeth=12;const p:number[][]=[];for(let j=0;j<teeth*4;j++){const a=j*Math.PI*2/(teeth*4),rr=r+(j%4===1||j%4===2?3:-3);p.push([+(x+Math.cos(a)*rr).toFixed(2),+(y+Math.sin(a)*rr).toFixed(2)]);}poly(p,i%2?4:1,0);ell(x,y,r*.68,r*.68,3,0);for(let j=0;j<4;j++){const a=j*Math.PI/2;ell(x+Math.cos(a)*r*.42,y+Math.sin(a)*r*.42,4,4,1);}ell(x,y,6,6,0);x+=r+(mode===2?26:29-i*3);}break;}
 case 'earth': {
 ell(160,90,78,78,1,0);ell(160,90,70,70,5);ell(160,90,45,45,4);ell(160,90,21,21,6);poly([[160,90],[160,12],[215,35],[238,90]],2,0);line('M 160 90 L 160 12 M 160 90 H 238',0,2);for(let i=0;i<4;i++){const y=36+i*34;line(`M 242 ${y} h ${40+mode*8} M 38 ${y} h 23`,1,1);}break;}
 }
 if(paths.length>100)throw Error('Detailed illustration exceeds native path budget: '+family);
 return {viewBox:[0,0,320,180],paths};
}
