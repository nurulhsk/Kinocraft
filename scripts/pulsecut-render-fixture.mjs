// Deterministic provider-response fixture; does not call OpenRouter or the full editor.
import {compileComposition} from '../src/utils/pulseComposition.ts';
import {motionPose} from '../src/utils/motionComposer.ts';
import {vectorSvg} from '../src/utils/vectorForge.ts';
import fs from 'node:fs';
const path=(d,fill,stroke='none',strokeWidth=0)=>({d,fill,stroke,strokeWidth,opacity:1});
const layer=(label,x,y,width,height,viewBox,paths,motion=[])=>({kind:'vector',label,x,y,width,height,viewBox,paths,motion,color:'#ffffff'});
const rect=(w,h,c)=>path(`M 0 0 H ${w} V ${h} H 0 Z`,c);
const composition={background:'#142934',layers:[
 layer('Geological cutaway',5,36,90,50,[0,0,900,281],[rect(900,281,'#93684b'),path('M 0 0 H 900 V 40 H 0 Z','#d4b17c'),path('M 0 105 Q 180 85 390 110 T 900 96 V 157 Q 700 172 480 147 T 0 154 Z','#74513e'),path('M 0 214 Q 220 195 400 215 T 900 202 V 281 H 0 Z','#4a3e39')]),
 layer('Aquifer',5,61,90,18,[0,0,900,101],[path('M 0 0 H 900 V 101 H 0 Z','#3a9caa'),...Array.from({length:8},(_,i)=>path(`M ${i*115} 34 q 26 -14 52 0 t 52 0`,'none','#8dd4d6',3))],[{property:'scale',at:0,value:1},{property:'scale',at:1,value:.7},{property:'y',at:0,value:61},{property:'y',at:1,value:68}]),
 layer('City buildings',13,15,54,25,[0,0,540,141],[path('M 0 141 V 53 H 100 V 141 Z','#a9c4c8'),path('M 100 141 V 13 H 188 V 141 Z','#e7d4b0'),path('M 208 141 V 68 H 300 V 141 Z','#779b9c'),path('M 330 141 V 0 H 424 V 141 Z','#c69a6b'),path('M 444 141 V 48 H 540 V 141 Z','#92b3b6'),...Array.from({length:5},(_,i)=>path(`M 113 ${25+i*19} h 63 v 8 h -63 Z`,'#54717b')),...Array.from({length:6},(_,i)=>path(`M 343 ${12+i*19} h 68 v 8 h -68 Z`,'#664f42'))]),
 layer('Pump and well',69,22,18,52,[0,0,180,292],[path('M 80 50 H 105 V 280 H 80 Z','#d9d0b9'),path('M 60 50 V 21 H 125 V 50 Z','#f2b65d'),path('M 90 21 V 6 H 150 V 50','none','#f2b65d',12),path('M 92 250 V 72','none','#53e5ea',5),path('M 80 83 L 92 63 L 104 83','none','#53e5ea',5)]),
 layer('Water indicator',87,48,6,12,[0,0,60,67],[path('M 30 4 V 53 M 12 35 L 30 59 L 48 35','none','#5ae1df',7)],[{property:'y',at:0,value:48},{property:'y',at:1,value:65}]),
 {kind:'text',label:'Section title',text:'When groundwater disappears',x:5,y:4,width:90,height:10,color:'#f4eee3',fontSize:50},
 {kind:'text',label:'Caption',text:'Water is extracted faster than it is replenished.',x:5,y:88,width:90,height:8,color:'#c6d9d9',fontSize:28}
]};
const scene=compileComposition({id:'fixture',title:'Aquifer',duration:12,backgroundType:'solid',backgroundColor:'#000000',transition:'cut',caption:'',elements:[]},composition,[]);
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const frame=t=>`<div class="frame" style="background:${scene.backgroundColor}">${scene.elements.map(e=>{const p=motionPose(e,t,scene.duration);return `<div style="position:absolute;left:${p.x}%;top:${p.y}%;width:${e.width}%;height:${e.height}%;opacity:${p.opacity};transform:rotate(${p.rotation}deg) scale(${p.scale});color:${e.color};font-size:${e.fontSize*.43}px;font-weight:600;overflow:hidden;">${e.vectorForge?vectorSvg(e.vectorForge):esc(e.text)}</div>`}).join('')}</div>`;
const html=`<!doctype html><html><meta charset="utf-8"><style>body{margin:0;background:#101821;color:#e5eef1;font:14px Arial,sans-serif;padding:18px}main{display:flex;gap:14px}.frame{width:576px;height:324px;position:relative;overflow:hidden}.frame svg{width:100%;height:100%}h2{margin:0 0 12px}p{margin:7px 0}</style><h2>PulseCut · compiler rendering fixture</h2><main><section>${frame(0)}<p>0s · before extraction</p></section><section>${frame(12)}<p>12s · after extraction</p></section></main><p>Deterministic test input, not live AI output or a screenshot of the full editor.</p></html>`;
fs.writeFileSync(process.argv[2]||'pulsecut-fixture.html',html);
