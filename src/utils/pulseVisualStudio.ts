import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import type {VectorPath,VectorDocument} from './vectorDocument';
import {validateVector} from './vectorDocument';
import {illustrationSeed} from './proceduralIllustrationsV2';
import {autoScoreSceneFoley} from './kinetiFoley';
import type {MotionTracks} from './motionComposer';
import {staggeredTranslation} from './pulseVisualMotion';
import {planNativeCamera,planSilentBridge} from './pulseFinalCinematics';
import {planPulseNarrative} from './pulseNarrative';

// Native, deterministic scene compiler. All geometry uses the existing editable VectorForge format.
export {visualTopics,matchVisualTopic} from './pulseVisualTopics';
export type {VisualTopic} from './pulseVisualTopics';
import {matchVisualTopic,energySubject,type VisualTopic} from './pulseVisualTopics';
const P={ink:'#203640',dark:'#344e58',mid:'#617e85',light:'#b4cac6',paper:'#e7e9d9',white:'#f7f5e9',water:'#3e839e',blue:'#83bdcc',green:'#577e62',leaf:'#8ca77b',soil:'#a9805d',sand:'#d7b78b',rust:'#bd6248',gold:'#e3b563',shadow:'#a4b2aa'};
const r=(x:number,y:number,w:number,h:number)=>`M ${x} ${y} h ${w} v ${h} h ${-w} Z`;
const e=(x:number,y:number,rx:number,ry=rx)=>`M ${x-rx} ${y} a ${rx} ${ry} 0 1 0 ${2*rx} 0 a ${rx} ${ry} 0 1 0 ${-2*rx} 0 Z`;
const p=(points:number[][])=>'M '+points.map(q=>q.map(n=>+n.toFixed(3)).join(' ')).join(' L ')+' Z';
const line=(points:number[][])=>'M '+points.map(q=>q.join(' ')).join(' L ');
const path=(d:string,fill:string,stroke='none',strokeWidth=0,opacity=1):VectorPath=>({d,fill,stroke,strokeWidth,opacity});
const key=(at:number,value:number,easing:'linear'|'smooth'|'hold'='linear')=>({at,value,easing});
const rect=(x:number,y:number,w:number,h:number,f:string)=>path(r(x,y,w,h),f);
const dot=(x:number,y:number,rx:number,ry:number,f:string)=>path(e(x,y,rx,ry),f);
const stroke=(d:string,c:string,w=1)=>path(d,'none',c,w);
function box(x:number,y:number,w:number,h:number,d:number,f=P.mid):VectorPath[]{return [path(p([[x,y],[x+d,y-d*.55],[x+w+d,y-d*.55],[x+w,y]]),P.light,P.dark,.6),rect(x,y,w,h,f),path(p([[x+w,y],[x+w+d,y-d*.55],[x+w+d,y+h-d*.55],[x+w,y+h]]),P.dark),stroke(`M ${x} ${y} H ${x+w} V ${y+h} H ${x}`,P.ink,.6)];}
function building(x:number,y:number,w:number,h:number,d:number):VectorPath[]{const a=box(x,y,w,h,d);let windows='',frames='';for(let row=0;row<Math.floor(h/8);row++)for(let col=0;col<Math.floor(w/7);col++){windows+=r(x+2+col*7,y+2+row*8,4,4)+' ';frames+=`M ${x+4+col*7} ${y+2+row*8} v 4 `;}a.push(path(windows||r(x+2,y+2,3,3),P.paper),stroke(frames||`M ${x+2} ${y+2} h 3`,P.mid,.4),rect(x+w*.4,y+h-8,w*.2,8,P.dark));return a;}
function tree(x:number,y:number,h:number,kind:number):VectorPath[]{const a=[dot(x+3,y+1,h*.34,h*.07,P.shadow),path(p([[x-1.5,y],[x-1,y-h*.65],[x+1.7,y-h*.7],[x+2,y]]),P.soil),stroke(`M ${x} ${y-h*.3} l ${-h*.19} ${-h*.23} M ${x} ${y-h*.42} l ${h*.19} ${-h*.19}`,P.soil,1)];if(kind%2===0){for(let k=0;k<3;k++)a.push(path(p([[x,y-h+k*h*.19],[x-h*(.19+k*.05),y-h*.53+k*h*.15],[x+h*(.19+k*.05),y-h*.53+k*h*.15]]),k%2?P.leaf:P.green));}else{a.push(dot(x,y-h*.66,h*.28,h*.29,P.green),dot(x-h*.14,y-h*.59,h*.19,h*.21,P.leaf),dot(x+h*.12,y-h*.72,h*.17,h*.19,P.light));}return a;}
function tank(x:number,y:number,w:number,h:number):VectorPath[]{return [dot(x+3,y+h,w*.6,3,P.shadow),rect(x-w/2,y,w,h,P.mid),dot(x,y+h,w/2,4,P.mid),dot(x,y,w/2,4,P.light),stroke(`M ${x-w*.3} ${y+3} v ${h-3} M ${x+w*.25} ${y+3} v ${h-3}`,P.paper,1),stroke(`M ${x-w/2} ${y+h*.5} h ${w}`,P.dark,1)];}
function gear(cx:number,cy:number,radius:number,teeth:number):VectorPath[]{const pts:number[][]=[];for(let i=0;i<teeth*4;i++){const a=i*Math.PI*2/(teeth*4),rr=radius*(i%4===1||i%4===2?1:.84);pts.push([cx+Math.cos(a)*rr,cy+Math.sin(a)*rr]);}const spokes=Array.from({length:6},(_,i)=>{const a=i*Math.PI/3;return e(cx+Math.cos(a)*radius*.49,cy+Math.sin(a)*radius*.49,radius*.14);}).join(' ');return [path(p(pts),P.gold,P.ink,.8),dot(cx,cy,radius*.7,radius*.7,P.dark),path(spokes,P.light),dot(cx,cy,radius*.2,radius*.2,P.paper)];}
export function buildPulseVisual(scene:Scene,text:string,topic:VisualTopic,occurrence=0,ratio:AspectRatio='16:9'):Scene{
 const seed=illustrationSeed(text+'|'+occurrence);let state=seed;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const elements:CanvasElement[]=[];const W=320,H=180;const portrait=ratio!=='16:9';const ar=ratio==='9:16'?9/16:ratio==='4:5'?4/5:ratio==='1:1'?1:16/9;const w=portrait?94:86;const h=w*ar/(W/H);const stage={x:(100-w)/2,y:(88-h)/2,w,h};
 // Coordinates in an illustration plane. Component bounds are independent, and motion uses native keyframes.
 const group=(label:string,paths:VectorPath[],bounds:[number,number,number,number]=[0,0,W,H],motion?:MotionTracks)=>{const [x,y,w,h]=bounds;for(let i=0;i<paths.length;i+=100){const doc:VectorDocument={viewBox:bounds,paths:paths.slice(i,i+100)};validateVector(doc);elements.push({id:scene.id+'-pv-'+elements.length,type:'image',label:label+(i?' · detail':''),vectorForge:doc,x:stage.x+x/W*stage.w,y:stage.y+y/H*stage.h,width:w/W*stage.w,height:h/H*stage.h,color:P.ink,fontSize:18,opacity:1,animation:'none',delay:0,zIndex:elements.length+1,...(motion?{motionTracks:motion}:{})});}};
 const move=(x:number,y:number,dx:number,dy:number):MotionTracks=>({x:[key(0,stage.x+x/W*stage.w),key(1,stage.x+(x+dx)/W*stage.w)],y:[key(0,stage.y+y/H*stage.h),key(1,stage.y+(y+dy)/H*stage.h)]});
 const flow=(x:number,y:number,dx:number,dy:number,index:number,count:number):MotionTracks=>staggeredTranslation(stage.x+x/W*stage.w,stage.y+y/H*stage.h,dx/W*stage.w,dy/H*stage.h,index,count);
 const spin=(degrees:number):MotionTracks=>({rotation:[key(0,0),key(1,degrees)]});
 const fade=(a:number,b:number):MotionTracks=>({opacity:[key(0,a),key(.25,a),key(.85,b,'smooth'),key(1,b)]});
 const detail=(n:number,x:number,y:number,w:number,h:number,c:string)=>path(Array.from({length:n},()=>e(+(x+rand()*w).toFixed(1),+(y+rand()*h).toFixed(1),+(.4+rand()*1.1).toFixed(1),+(.3+rand()*.5).toFixed(1))).join(' '),c);
 const grid=(x:number,y:number,w:number,h:number,step:number)=>stroke(Array.from({length:Math.floor(w/step)},(_,i)=>`M ${x+i*step} ${y} v ${h}`).join(' ')+Array.from({length:Math.floor(h/step)},(_,i)=>`M ${x} ${y+i*step} h ${w}`).join(' '),P.light,.35);
 const terrain=()=>group('Terrain and depth',[rect(0,0,W,H,P.paper),path(p([[0,74],[72,36],[158,62],[244,30],[320,66],[320,180],[0,180]]),P.light),path(p([[0,112],[94,82],[183,106],[320,74],[320,180],[0,180]]),P.leaf),detail(120,0,114,320,60,P.shadow)]);
 const destructive=/deforest|logging|loss|extract|deplet|sink|erosion|retreat|pollut|waste|damage|declin/iu.test(text);
 switch(topic){
 case 'computing':{
 const variant=((occurrence%3)+3)%3;
 if(variant===1){
  // A package-level detail view, rather than another identical board establishing shot.
  group('Processor detail backdrop',[rect(0,0,W,H,'#18343e'),grid(0,0,W,H,12),rect(22,16,276,148,'#244d50')]);
  group('Enlarged processor package',[...box(68,25,184,125,8,P.mid),rect(80,37,160,101,P.ink),rect(103,48,114,79,P.dark),rect(115,58,90,58,P.light),grid(115,58,90,58,6)]);
  const pins:VectorPath[]=[];for(let i=0;i<20;i++){const x=76+i*8.4;pins.push(rect(x,17,3,12,P.gold),rect(x,150,3,12,P.gold));}for(let i=0;i<12;i++){const y=34+i*9;pins.push(rect(57,y,13,3,P.gold),rect(252,y,13,3,P.gold));}group('Processor contact pins',pins);
  group('Chip detail guides',[stroke('M 38 90 H 57 M 265 90 H 286 M 160 7 V 17 M 160 162 V 174',P.blue,1.4)]);
  for(let i=0;i<4;i++)group('Contact signal '+i,[dot(34,52+i*24,2.8,2.8,P.white)],[30,48+i*24,8,8],flow(30,48+i*24,42,0,i,4));
  break;
 }
 if(variant===2){
  // Conceptual data-flow illustration, not a claim about a particular chip architecture.
  group('Signal flow backdrop',[rect(0,0,W,H,'#18343e'),grid(0,0,W,H,10)]);
  group('Conceptual input and output blocks',[...box(16,61,55,56,5,P.mid),...box(249,61,55,56,5,P.mid),...Array.from({length:5},(_,i)=>rect(26,70+i*8,34,3,P.light)),...Array.from({length:5},(_,i)=>rect(259,70+i*8,34,3,P.light))]);
  group('Conceptual processing core',[...box(112,39,96,102,8,P.dark),rect(124,50,72,80,P.ink),...Array.from({length:9},(_,i)=>rect(130+i%3*22,59+Math.floor(i/3)*23,16,16,i%2?P.mid:P.blue))]);
  const links:VectorPath[]=[];for(let i=0;i<5;i++){const y=70+i*10;links.push(stroke(`M 71 ${y} H 112 M 208 ${y} H 249`,P.gold,1.2));}group('Conceptual signal connections',links);
  for(let i=0;i<5;i++){const y=70+i*10;group('Incoming signal '+i,[dot(75,y,2.5,2.5,P.white)],[71,y-4,8,8],flow(71,y-4,32,0,i,5));group('Outgoing signal '+i,[dot(212,y,2.5,2.5,P.blue)],[208,y-4,8,8],flow(208,y-4,32,0,i,5));}
  break;
 }
 group('Circuit board substrate',[rect(0,0,W,H,'#173e49'),grid(0,0,W,H,8),path(p([[20,24],[295,24],[310,155],[35,165]]),'#244d50',P.light,.7)]);
 const traces:VectorPath[]=[];for(let i=0;i<18;i++){const y=20+i*8;traces.push(stroke(`M 12 ${y} H ${70+i%5*9} L ${112+i%5*9} ${90+(i-9)*3} H 208 L ${250+i%4*8} ${y} H 308`,i%3?P.gold:P.blue,.9));}group('Conductive copper traces',traces);
 for(let i=0;i<6;i++){const x=25+(i%3)*112,y=i<3?28:125;group('Surface mount components '+i,[...box(x,y,44,16,4,'#334750'),...Array.from({length:7},(_,j)=>rect(x+2+j*6,y-4,3,4,P.gold)),...Array.from({length:7},(_,j)=>rect(x+2+j*6,y+16,3,4,P.gold))]);}
 group('Processor package',[...box(115,50,90,78,9,'#425966'),rect(129,60,62,54,P.ink),rect(136,67,48,40,P.mid),grid(136,67,48,40,4),...Array.from({length:16},(_,i)=>rect(118+i*5,128,2,6,P.gold)),...Array.from({length:16},(_,i)=>rect(118+i*5,44,2,6,P.gold))]);
 for(let i=0;i<6;i++)group('Signal pulse '+i,[dot(28,42+i*18,3,2,P.white)],[24,38+i*18,8,8],flow(24,38+i*18,75,0,i,6));break;}
 case 'health':{
 group('Clinical illustration surface',[rect(0,0,W,H,'#dce8e7'),grid(0,0,W,H,10)]);
 group('Clinical workstation',[...box(18,34,83,61,7,'#536c78'),rect(25,42,69,43,P.ink),stroke('M 29 65 H 42 L 48 57 53 77 60 48 65 65 H 91',P.blue,1.7),rect(50,95,18,14,P.dark),rect(33,108,53,5,P.mid)]);
 group('Clinical patient bed',[...box(103,114,174,16,13,P.light),rect(111,130,5,20,P.dark),rect(259,130,5,20,P.dark),dot(112,151,5,5,P.dark),dot(262,151,5,5,P.dark),stroke('M 111 111 V 88 M 268 114 V 91',P.dark,3)]);
 group('Patient silhouette',[dot(133,99,13,12,P.sand),path('M 145 99 Q 170 91 192 101 L 247 111 L 246 119 H 143 Z',P.blue),stroke('M 169 102 L 196 112 H 221',P.light,2)]);
 group('Clinical equipment',[stroke('M 294 42 V 140 M 282 140 H 306 M 281 42 H 300',P.dark,2),rect(281,46,14,25,P.white),rect(283,59,10,10,P.blue),stroke('M 288 71 V 85 Q 288 102 219 103',P.mid,1)]);
 group('Monitor signal',[dot(30,65,2,2,P.white)],[27,62,6,6],move(27,62,60,0));break;}
 case 'agriculture':{
 group('Field landscape',[rect(0,0,W,H,'#d7e5dd'),path('M 0 75 Q 70 24 133 62 T 320 56 V 180 H 0 Z',P.light),path('M 0 95 L 320 69 V 180 H 0 Z',P.soil)]);
 for(let row=0;row<6;row++){const y=94+row*15;group('Cultivated furrow '+row,[path(p([[0,y],[320,y-14],[320,y-8],[0,y+8]]),row%2?P.sand:P.dark),detail(85,0,y-5,320,9,P.sand)]);const plants:VectorPath[]=[];for(let i=0;i<15;i++){const x=8+i*21+(row%2)*5,h=7+row*2;plants.push(stroke(`M ${x} ${y} v ${-h} M ${x} ${y-h*.35} q -8 -8 -9 -5 M ${x} ${y-h*.6} q 8 -7 9 -5`,P.green,1.6),dot(x,y-h,1.8,3,P.gold));}group('Crop row '+row,plants,[0,y-24,320,30],{rotation:[key(0,-.3),key(.5,.3),key(1,-.3)]});}
 group('Irrigation channel',[path('M 0 164 Q 120 152 205 162 T 320 150 V 180 H 0 Z',P.water),stroke('M 0 169 Q 120 157 205 167 T 320 155',P.blue,1.4)]);break;}

 case 'subsidence':{
 group('Geological cutaway',[rect(0,0,W,H,P.paper),path('M 0 70 Q 80 65 160 70 T 320 70 V 100 H 0 Z',P.sand),rect(0,100,W,27,P.soil),rect(0,127,W,30,P.water),rect(0,157,W,23,P.dark),detail(210,0,76,320,100,P.shadow),stroke('M 0 99 H 320 M 0 127 H 320 M 0 157 H 320',P.ink,.7)]);
 const city:VectorPath[]=[];for(let i=0;i<7;i++){const x=8+i*42,h=20+Math.floor(rand()*32);city.push(...building(x,70-h,26,h,7));}group('Surface buildings',city,[0,7,320,68],destructive?move(0,7,0,8):undefined);
 group('Well casing and pump',[rect(151,44,12,104,P.dark),rect(154,44,6,104,P.blue),...box(142,29,28,15,6),stroke('M 158 37 H 197 V 23 H 240',P.dark,8),stroke('M 158 37 H 197 V 23 H 240',P.blue,3),stroke('M 140 144 h 33 M 140 148 h 33',P.paper,1)]);
 for(let i=0;i<5;i++){const y=132+i*3;group('Water moving up well',[dot(157,y,2,2,P.white)],[151,y-3,12,6],move(151,y-3,0,-85));}if(destructive)group('Falling water table',[rect(0,127,320,12,P.sand),detail(130,0,127,320,12,P.soil)],[0,127,320,12],fade(0,1));break;}
 case 'forest':case 'soil':{
 terrain();const cut=topic==='soil'||occurrence%3===1;const rows=cut?2:3;
 if(cut)group('Root and soil profile',[rect(0,128,320,52,P.soil),rect(0,151,320,29,P.sand),detail(220,0,130,320,49,P.dark),stroke('M 0 150 Q 80 140 160 152 T 320 151',P.dark,1)]);
 for(let row=0;row<rows;row++){const a:VectorPath[]=[];for(let i=0;i<11-row*2;i++){const x=12+i*(296/(10-row*2))+rand()*5,y=92+row*18+rand()*7,h=15+row*12+rand()*17;if(destructive&&topic==='forest'&&row===rows-1&&x>170){group('Tree canopy removal',tree(x,y,h,i),[x-h*.4,y-h-3,h*.8,h+7],fade(1,0));a.push(rect(x-2,y-4,4,5,P.soil),dot(x,y-4,2,1,P.sand));}else a.push(...tree(x,y,h,i+occurrence));if(cut&&row===rows-1)a.push(stroke(`M ${x} ${y} l -3 23 -9 12 M ${x} ${y+10} l 10 14 3 9`,P.dark,.8));}group('Forest depth band '+row,a);}
 if(topic==='soil'){group('Surface runoff channel',[path('M 0 119 Q 80 113 154 123 T 320 138 L 320 146 Q 231 134 154 131 T 0 125 Z',P.water)]);for(let i=0;i<6;i++)group('Transported sediment',[dot(14+i*22,122,2,1,P.gold)],[9+i*22,119,10,6],move(9+i*22,119,145,15));}break;}
 case 'industry':case 'water':{
 group('Engineering floor',[rect(0,0,W,H,P.paper),path(p([[0,110],[175,40],[320,100],[320,180],[0,180]]),P.light),grid(0,112,320,68,12),path(p([[8,130],[177,62],[311,119],[141,175]]),P.shadow)]);
 if(topic==='water'){for(let i=0;i<4;i++){const x=40+i*73,y=79+(i%2)*14;group('Treatment basin '+(i+1),[...tank(x,y,42,45),dot(x,y,19,6,P.water),stroke(`M ${x-14} ${y} h 28`,P.white,1)]);if(i<3)group('Connecting pipe',[stroke(`M ${x+21} ${y+26} H ${x+73-21} V ${y+26+(i%2?-14:14)}`,P.dark,7),stroke(`M ${x+21} ${y+26} H ${x+73-21} V ${y+26+(i%2?-14:14)}`,P.blue,3)]);for(let j=0;j<3;j++)group('Water circulation',[dot(x-12+j*11,y,1.5,1.5,P.white)],[x-15+j*11,y-3,6,6],move(x-15+j*11,y-3,0,18));}break;}
 if(occurrence%3===0){group('Factory shell and roof',[...box(18,46,165,76,20),rect(25,58,151,58,P.ink),...box(212,44,70,55,14),...tank(265,109,28,44)]);group('Production floor',[rect(29,102,146,12,P.mid),stroke('M 32 108 H 170',P.paper,1),...Array.from({length:12},(_,i)=>dot(35+i*12,109,3,3,P.dark))]);for(let i=0;i<4;i++){const x=37+i*28;group('Conveyor product',[...box(x,89,15,12,4,P.gold)],[x,85,22,18],move(x,85,22,0));}group('Robot pedestal',[...box(90,86,22,17,6),stroke('M 104 88 L 121 59 L 150 78',P.gold,8),dot(121,59,5,5,P.dark),dot(150,78,4,4,P.dark)]);}
 else if(occurrence%3===1){for(let i=0;i<3;i++){const x=18+i*98;group('Machine enclosure',[...box(x,56,72,66,12),rect(x+6,65,59,43,P.ink),rect(x+10,68,51,35,P.mid),stroke(`M ${x+12} 98 H ${x+58}`,P.white,1)]);const cx=x+35,cy=85;group('Rotating mechanism',gear(cx,cy,15,14),[cx-17,cy-17,34,34],spin((i%2?-1:1)*360));}}
 else {for(let i=0;i<5;i++)group('Process vessel',tank(34+i*60,57+(i%2)*22,34,49));group('Pipe network',[stroke('M 34 56 V 35 H 274 V 57 M 94 78 V 35 M 154 56 V 35 M 214 78 V 35',P.dark,7),stroke('M 34 56 V 35 H 274 V 57 M 94 78 V 35 M 154 56 V 35 M 214 78 V 35',P.blue,3)]);for(let i=0;i<4;i++)group('Process flow',[dot(40+i*40,35,2,2,P.white)],[36+i*40,31,8,8],flow(36+i*40,31,65,0,i,4));}
 group('Service road markings',[stroke('M 9 151 H 311',P.dark,14),stroke('M 10 151 H 310',P.paper,1),...Array.from({length:12},(_,i)=>rect(10+i*25,150,12,2,P.gold))]);break;}
 case 'energy':{
 terrain();const subject=energySubject(text);if(subject==='wind'){for(let i=0;i<5;i++){const x=36+i*61,y=55+(i%2)*18;group('Turbine tower',[path(p([[x-3,y],[x+3,y],[x+6,y+77],[x-6,y+77]]),P.white),dot(x,y+77,12,3,P.dark)]);const blades=Array.from({length:3},(_,j)=>{const a=j*2*Math.PI/3;return path(p([[x,y],[x+29*Math.cos(a),y+29*Math.sin(a)],[x+24*Math.cos(a+.17),y+24*Math.sin(a+.17)],[x+4*Math.cos(a+.8),y+4*Math.sin(a+.8)]]),P.white,P.dark,.7);});group('Rotor', [...blades,dot(x,y,4,4,P.gold)],[x-31,y-31,62,62],spin(360*(1+i*.12)));}}
 else if(subject==='solar'){for(let row=0;row<3;row++)for(let i=0;i<4;i++){const x=11+i*76+row*4,y=48+row*29;const a=[stroke(`M ${x+14} ${y+20} v 9 M ${x+54} ${y+20} v 9`,P.dark,2),path(p([[x,y],[x+56,y],[x+66,y+20],[x+10,y+20]]),P.ink,P.dark,1)];for(let j=1;j<7;j++)a.push(stroke(`M ${x+j*8} ${y} l 10 20`,P.blue,.5));for(let j=1;j<4;j++)a.push(stroke(`M ${x+j*2.5} ${y+j*5} h 56`,P.blue,.5));group('Photovoltaic array',a);}}
 else {
 for(let i=0;i<4;i++){const x=35+i*80,y=56+i%2*12;group('Transmission tower',[stroke(`M ${x-12} 140 L ${x} ${y} L ${x+12} 140 M ${x-19} ${y+15} H ${x+19} M ${x-8} ${y+42} L ${x+8} ${y+65} M ${x+8} ${y+42} L ${x-8} ${y+65}`,P.dark,1.8),dot(x-19,y+15,2,2,P.gold),dot(x+19,y+15,2,2,P.gold)]);}
 group('Power transmission lines',[stroke('M 16 71 Q 56 100 96 83 T 176 71 T 256 83 M 54 71 Q 94 100 134 83 T 214 71 T 294 83',P.dark,1.2)]);
 for(let i=0;i<4;i++)group('Electrical flow',[dot(32+i*64,79,2.5,2.5,P.gold)],[28+i*64,75,8,8],flow(28+i*64,75,35,0,i,4));
 }
 group('Substation and transmission',[...box(234,140,37,21,9),stroke('M 15 159 H 230 M 276 151 H 312',P.dark,3),...Array.from({length:8},(_,i)=>dot(20+i*26,159,2,2,P.gold))]);break;}
 case 'ocean':{
 group('Ocean depth layers',[rect(0,0,W,H,P.paper),rect(0,36,W,144,P.water),path('M 0 60 Q 80 45 160 60 T 320 60 V 180 H 0 Z',P.mid),path('M 0 143 Q 80 132 160 151 T 320 146 V 180 H 0 Z',P.sand),detail(180,0,145,320,35,P.soil),stroke('M 0 36 Q 40 29 80 36 T 160 36 T 240 36 T 320 36',P.white,2)]);
 for(let i=0;i<11;i++){const x=10+i*28,y=55+rand()*75;const fish=[path(`M ${x} ${y} q 9 -7 18 0 q -9 7 -18 0 l -6 -5 v 10 Z`,i%2?P.gold:P.light),dot(x+14,y-1,1,1,P.ink)];group('Swimming fish',fish,[x-7,y-8,26,16],move(x-7,y-8,i%2?24:-15,0));}
 for(let i=0;i<14;i++){const x=10+i*23,h=10+rand()*25;group('Benthic vegetation',[stroke(`M ${x} 160 q -8 ${-h*.5} 0 ${-h} M ${x} 160 q 14 ${-h*.5} 11 ${-h*.8} M ${x} 160 q -12 ${-h*.3} -11 ${-h*.65}`,i%2?P.green:P.rust,2.4)]);}if(/plastic|waste|pollut/iu.test(text))for(let i=0;i<8;i++){const x=12+i*38,y=40+i%3*7;group('Floating debris',[path(p([[x,y],[x+8,y+2],[x+6,y+9],[x-1,y+6]]),P.rust)],[x-2,y-2,12,13],move(x-2,y-2,9,12));}break;}
 case 'city':case 'economy':{
 group('City plan and roads',[rect(0,0,W,H,P.paper),rect(0,0,W,H,P.light),rect(0,76,W,24,P.dark),rect(145,0,26,H,P.dark),stroke('M 0 88 H 320 M 158 0 V 180',P.paper,1),detail(100,0,0,W,H,P.shadow)]);
 for(let row=0;row<2;row++)for(let i=0;i<7;i++){if(i===3)continue;const x=8+i*44,y=row?130:38,h=16+rand()*30;group('Urban block',building(x,y-h,26,h,9));}
 for(let i=0;i<6;i++){const x=12+i*40,y=i%2?91:80;group('Moving transport',[rect(x,y,18,6,i%2?P.gold:P.rust),rect(x+12,y+1,5,4,P.white),dot(x+4,y+6,2,2,P.ink),dot(x+14,y+6,2,2,P.ink)],[x-1,y-1,21,10],move(x-1,y-1,i%2?-12:22,0));}break;}
 case 'orbit':{
 group('Space and planetary body',[rect(0,0,W,H,P.ink),detail(240,0,0,W,H,P.light),dot(160,90,57,57,P.water),path('M 116 59 Q 141 43 153 57 L 171 60 168 76 144 84 133 103 116 89 Z M 186 71 L 205 79 214 97 194 118 178 108 181 91 Z',P.leaf),stroke(e(160,90,105,48),P.light,.6),stroke(e(160,90,134,70),P.mid,.6)]);
 for(let i=0;i<4;i++){const a=i*Math.PI/2+occurrence*.4,x=160+105*Math.cos(a),y=90+48*Math.sin(a);const aPaths=[rect(x-6,y-5,12,10,P.gold),rect(x-20,y-4,12,8,P.blue),rect(x+8,y-4,12,8,P.blue),stroke(`M ${x-17} ${y-4} v 8 M ${x+14} ${y-4} v 8 M ${x-8} ${y} H ${x+8}`,P.dark,.7)];const tracks:MotionTracks={x:[],y:[]};for(let j=0;j<=16;j++){const q=a+j/16*Math.PI*.8;tracks.x!.push(key(j/16,stage.x+(160+105*Math.cos(q)-22)/W*stage.w));tracks.y!.push(key(j/16,stage.y+(90+48*Math.sin(q)-8)/H*stage.h));}group('Orbiting satellite',aPaths,[x-22,y-8,44,16],tracks);}break;}
 }
 return {...scene,backgroundType:'solid',backgroundColor:P.ink,backgroundImage:undefined,backgroundGradient:undefined,elements};
}

/** Honest abstract fallback: not a claim to depict a recognized object or factual relationship. */
export function buildUnresolvedVisual(scene:Scene,text:string,index:number,ratio:AspectRatio):Scene {
 const portrait=ratio!=='16:9', w=88, ar=ratio==='9:16'?9/16:ratio==='4:5'?4/5:ratio==='1:1'?1:16/9,h=w*ar/(16/9), top=(88-h)/2;
 const elements:CanvasElement[]=[];
 const add=(label:string,paths:VectorPath[],bounds:[number,number,number,number],motion?:MotionTracks)=>{const [x,y,bw,bh]=bounds;const vectorForge:VectorDocument={viewBox:bounds,paths};validateVector(vectorForge);elements.push({id:scene.id+'-abstract-'+elements.length,type:'image',label,x:6+x/320*w,y:top+y/180*h,width:bw/320*w,height:bh/180*h,color:P.white,fontSize:18,opacity:1,animation:'none',delay:0,zIndex:elements.length,motionTracks:motion,vectorForge});};
 add('Unresolved concept · abstract canvas',[rect(0,0,320,180,'#182d3c'),stroke('M 12 12 H 308 V 168 H 12 Z',P.mid,.7)], [0,0,320,180]);
 const seed=illustrationSeed(text+'|'+index),mode=seed%3;
 const centers=mode===0?[[65,90],[160,90],[255,90]]:mode===1?[[160,42],[86,125],[234,125]]:[[60,120],[160,57],[260,120]];
 add('Abstract composition connectors',[stroke(line(centers),P.mid,1.5)], [0,0,320,180]);
 centers.forEach(([x,y],i)=>{const paths=[dot(x,y,28,28,'#294956'),stroke(e(x,y,23),P.blue,1),stroke(e(x,y,16),P.light,.6),path(p([[x,y-11],[x+11,y],[x,y+11],[x-11,y]]),i===1?P.gold:P.light)];add('Unresolved concept motif '+(i+1),paths,[x-30,y-30,60,60],{opacity:[key(0,.35),key(.35+i*.12,1),key(1,1)]});});
 // An explicit editor-visible and on-canvas status; narration stays in the real subtitle track.
 elements.push({id:scene.id+'-review',type:'body',label:'Review needed · unsupported subject',text:'Illustration needs review',x:8,y:portrait?74:88,width:84,height:7,color:P.light,fontSize:18,opacity:1,animation:'none',delay:0,zIndex:elements.length});
 return {...scene,backgroundType:'solid',backgroundColor:P.ink,backgroundImage:undefined,backgroundGradient:undefined,elements};
}
export function isIllustrationLayer(el:CanvasElement):boolean {
 if(el.hidden||el.opacity<=0||el.width<=0||el.height<=0)return false;
 return Boolean(el.vectorForge?.paths.length||el.dataMotion||el.geoMotion||(el.graphicKind&&!el.documentary&&!String(el.graphicKind).startsWith('ds-'))||(el.type==='image'&&el.imageUrl));
}
export function assertPulseVisuals(scenes:Scene[]):void {for(const scene of scenes){if(!scene.elements.some(isIllustrationLayer))throw Error('PulseCut: missing visual layers in '+scene.title);for(const el of scene.elements)if(el.vectorForge)validateVector(el.vectorForge);}}
export function upgradePulseScenes(original:Scene[],directed:Scene[],ratio:AspectRatio,foley=false):Scene[]{
 if(original.length!==directed.length)throw Error('PulseCut storyboard length mismatch.');
 const narrative=planPulseNarrative(original.map((scene,i)=>scene.caption||directed[i].caption||''));
 const seen=new Map<VisualTopic,number>();let previous:Scene|undefined;let previousNative=false;
 const result=directed.map((scene,i)=>{
 const text=original[i]?.caption||scene.caption||'';const topic=matchVisualTopic(text);let next:Scene;let native=false;
 // Explicit charts and uploaded media retain their native visualization; maps and older vectors are used when no stronger topic is recognized.
 if(scene.elements.some(el=>isIllustrationLayer(el)&&(el.dataMotion||(el.type==='image'&&el.imageUrl&&!el.vectorForge)))){
 next={...scene,elements:scene.elements.filter(el=>!(el.type==='heading'||el.type==='body')||!el.text||!text.toLowerCase().includes(el.text.trim().toLowerCase())||el.text.length<28)};
 }else if(topic&&!/\b(?:fictional|hypothetical|not about)\b/iu.test(text)){
 const occurrence=seen.get(topic)||0;seen.set(topic,occurrence+1);next=buildPulseVisual(scene,text,topic,occurrence,ratio);native=true;
 next={...next,cameraMotion:planNativeCamera(next.elements,next.duration,narrative[i],previous?.cameraMotion)};
 }else if(!/\b(?:fictional|hypothetical|not about)\b/iu.test(text)&&scene.elements.some(el=>isIllustrationLayer(el)&&(el.geoMotion||el.vectorForge))){
 next={...scene,elements:scene.elements.filter(el=>!el.documentary&&!(el.type==='heading'||el.type==='body'))};
 }else{next={...buildUnresolvedVisual(scene,text,i,ratio),cameraMotion:undefined};}
 if(native&&previousNative&&previous){const bridge=planSilentBridge(previous,next,narrative[i]);if(bridge)next={...next,...bridge};}
 previous=next;previousNative=native;
 return foley?{...next,elements:autoScoreSceneFoley(next)}:next;
 });assertPulseVisuals(result);return result;
}
