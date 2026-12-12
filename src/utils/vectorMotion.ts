/** Layered schematic illustrations. All motion is evaluated from scene time, never wall time. */
export const VECTOR_GRAPHICS = [
 ['vm-water-treatment','Water treatment plant','Operations','Moving water, rotating aerator and settling particles'],
 ['vm-power-station','Thermal power station','Education','Steam circulation, turbine rotation and electrical transmission'],
 ['vm-blood-circulation','Blood circulation','Healthcare','Pumping heart and moving oxygenated/deoxygenated blood'],
 ['vm-container-port','Container terminal','Operations','Gantry crane trolley, suspended container and moving truck'],
 ['vm-soil-erosion','Soil erosion cross-section','Environment','Rainfall, surface runoff and sediment transport'],
 ['vm-assembly-robot','Robotic assembly cell','Operations','Articulated arm, gripper and indexed conveyor'],
] as const;
export type VectorKind = typeof VECTOR_GRAPHICS[number][0];
export type VectorMotionStyle = { color?: string; secondaryColor?: string; graphicFlowSpeed?: number; graphicMechanismSpeed?: number; graphicIntensity?: number };
const TAU=Math.PI*2;
const clamp=(v:number|undefined,fallback:number,max:number)=>Number.isFinite(v)?Math.max(0,Math.min(max,v!)):fallback;
export function drawVectorMotion(c:CanvasRenderingContext2D, kind:VectorKind, t:number, style:VectorMotionStyle){
 const p=style.color||'#80d4c7', a=style.secondaryColor||'#f3b866', metal='#6e8799', pale='#dce7ed', base='#243847', shade='#41596a', water='#438bb8', red='#dc7275';
 const f=t*clamp(style.graphicFlowSpeed,1,4), m=t*clamp(style.graphicMechanismSpeed,1,4), intensity=clamp(style.graphicIntensity,1,1);
 const frac=(v:number)=>v-Math.floor(v); const wave=(v:number)=>.5+.5*Math.sin(v*TAU);
 const rect=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 const path=(pts:number[][],color:string,w=1)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const poly=(pts:number[][],color:string)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill();};
 const circle=(x:number,y:number,r:number,color:string)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();};
 const outline=(x:number,y:number,r:number,color:string,w=1)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const curve=(x:number,y:number,x1:number,y1:number,x2:number,y2:number,ex:number,ey:number,color:string,w:number)=>{c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x1,y1,x2,y2,ex,ey);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
 const pipe=(pts:number[][],color:string,w=8)=>{path(pts,base,w+4);path(pts,color,w);};
 const particles=(pts:number[][],time:number,color:string,n=7,r=2)=>{const lengths=pts.slice(1).map((q,i)=>Math.hypot(q[0]-pts[i][0],q[1]-pts[i][1]));const total=lengths.reduce((x,y)=>x+y,0);if(!total)return;for(let k=0;k<n;k++){let d=frac(time+k/n)*total;let j=0;while(j<lengths.length-1&&d>lengths[j])d-=lengths[j++];let u=lengths[j]?d/lengths[j]:0;circle(pts[j][0]+(pts[j+1][0]-pts[j][0])*u,pts[j][1]+(pts[j+1][1]-pts[j][1])*u,r,color);}};
 const rotor=(x:number,y:number,r:number,angle:number)=>{circle(x,y,r+3,base);outline(x,y,r,metal,2);for(let i=0;i<6;i++){let q=angle+i*TAU/6;poly([[x,y],[x+Math.cos(q)*r,y+Math.sin(q)*r],[x+Math.cos(q+.4)*r*.8,y+Math.sin(q+.4)*r*.8]],p);}circle(x,y,3,a);};
 const building=(x:number,y:number,w:number,h:number)=>{rect(x,y,w,h,shade);poly([[x,y],[x+10,y-7],[x+w+10,y-7],[x+w,y]],metal);poly([[x+w,y],[x+w+10,y-7],[x+w+10,y+h-7],[x+w,y+h]],base);};
 const truck=(x:number,y:number)=>{rect(x,y,27,12,p);rect(x+28,y+3,11,9,a);rect(x+31,y+4,6,4,pale);for(let k of [6,32]){circle(x+k,y+13,4,base);circle(x+k,y+13,1.5,metal);}};
 switch(kind){
 case 'vm-water-treatment':{
 rect(8,136,224,8,base);const route=[[9,62],[29,62],[29,92],[92,92],[92,58],[155,58],[155,100],[222,100],[222,126]];pipe(route,water,7);particles(route,f*.22,pale,12);
 for(let i=0;i<3;i++){const x=14+i*74;rect(x,78,64,49,shade);rect(x+4,83,56,39,i===0?'#577c87':water);path([[x,78],[x,127],[x+64,127],[x+64,78]],metal,3);rect(x+4,115,56,7,i===0?'#88735b':base);}
 for(let i=0;i<13;i++){let q=frac(f*.19+i/13);circle(21+(i*13)%49,87+q*28,1.6,a);}
 for(let i=0;i<10;i++){let q=frac(f*.7+i/10);outline(101+(i*17)%50,117-q*29,1+q*2,pale,.8);}
 rect(114,44,12,38,metal);rotor(120,94,14,m*3);rect(107,35,26,12,base);
 for(let i=0;i<6;i++){let x=165+i*8;path([[x,84],[x+5,107]],pale,1.2);circle(x+3,88+frac(f*.3+i/6)*22,1.2,a);}
 building(21,39,38,19);for(let i=0;i<5;i++)path([[26+i*6,44],[26+i*6,53]],pale);building(174,26,39,22);path([[178,42],[187,33],[194,41],[205,30]],p,2);break;}
 case 'vm-power-station':{
 rect(7,137,226,8,base);building(15,58,54,76);rect(24,75,36,49,base);for(let i=0;i<5;i++){let q=wave(m*.8+i*.18);poly([[27+i*6,121],[30+i*6,93-13*q*intensity],[33+i*6,121]],a);}rect(27,25,15,33,metal);rect(24,22,21,5,shade);
 for(let i=0;i<8;i++){let q=frac(f*.28+i/8);c.save();c.globalAlpha*=.45*(1-q)*intensity;circle(35+q*34,18-q*15,3+q*6,pale);c.restore();}
 let steam=[[61,68],[80,68],[80,39],[120,39],[120,72]];pipe(steam,metal);particles(steam,f*.4,pale,7);
 rect(92,72,69,42,shade);rotor(112,93,18,m*4);rotor(139,93,12,m*5);path([[158,93],[179,93]],metal,6);building(179,78,30,35);circle(193,94,8,base);outline(193,94,5,p,2);
 let ret=[[145,113],[145,129],[78,129],[78,111],[69,111]];pipe(ret,water,5);particles(ret,f*.28,pale,5,1.5);
 for(let x of [205,226]){path([[x-8,69],[x,27],[x+8,69],[x-8,69],[x+5,48],[x-5,48],[x+8,69]],metal,1.4);path([[x-9,42],[x+9,42]],metal,2);}let wire=[[194,78],[205,42],[226,42],[239,46]];path(wire,p,1.5);particles(wire,f*.75,a,5,1.5);break;}
 case 'vm-blood-circulation':{
 // Schematic systemic and pulmonary circuits, not anatomical scale.
 // Two parallel systemic branches: arterial supply above, venous return below.
 const arterialLeft=[[108,82],[79,82],[55,60],[35,60],[35,90]], venousLeft=[[35,90],[35,119],[74,119],[108,101]];
 const arterialRight=[[132,82],[161,82],[185,60],[205,60],[205,90]], venousRight=[[205,90],[205,119],[165,119],[132,101]];
 for(const route of [arterialLeft,arterialRight]){pipe(route,red,8);particles(route,f*.28,a,7,2);}
 for(const route of [venousLeft,venousRight]){pipe(route,water,8);particles(route,f*.28,pale,7,2);}
 for(let side of [-1,1]){let x=120+side*19;c.save();c.translate(x,45);c.scale(side,1);c.beginPath();c.moveTo(0,-24);c.bezierCurveTo(30,-27,44,22,17,25);c.bezierCurveTo(7,26,0,15,0,-24);c.fillStyle='#a77e91';c.fill();path([[0,-15],[10,0],[22,12]],pale,2);path([[10,0],[22,-10]],pale,1.5);c.restore();}
 const lungA=[[113,78],[113,54],[95,42]],lungB=[[145,42],[127,54],[127,78]];pipe(lungA,water,5);pipe(lungB,red,5);particles(lungA,f*.7,pale,3,1.4);particles(lungB,f*.7,a,3,1.4);
 c.save();c.translate(120,94);let z=1+.09*wave(m*1.2)*intensity;c.scale(z,z);c.beginPath();c.moveTo(0,26);c.bezierCurveTo(-38,5,-35,-25,-13,-23);c.bezierCurveTo(-5,-26,1,-14,3,-10);c.bezierCurveTo(18,-33,43,-10,24,11);c.bezierCurveTo(14,22,3,28,0,26);c.fillStyle=red;c.fill();curve(-4,-18,-9,0,8,9,0,24,'#904e61',2);c.restore();
 for(let x of [35,205])for(let i=0;i<5;i++){let y=64+i*12;path([[x-8,y],[x+8,y]],metal,1);circle(x+Math.sin(f*3+i)*5,y,1.6,pale);}break;}
 case 'vm-container-port':{
 rect(0,104,240,26,water);rect(0,130,240,14,shade);for(let i=0;i<8;i++){let x=frac(f*.12+i/8)*240;path([[x,119],[x+12,119]],pale,1);}
 poly([[4,92],[120,92],[107,120],[17,120]],base);rect(17,85,91,8,metal);for(let i=0;i<4;i++){rect(24+i*20,69,18,16,i%2?p:a);for(let j=0;j<3;j++)path([[27+i*20+j*4,72],[27+i*20+j*4,82]],shade,.8);}
 for(let x of [105,205]){rect(x,32,7,99,metal);path([[x-12,129],[x+3,78],[x+18,129]],metal,3);}rect(78,28,145,7,shade);for(let i=0;i<13;i++)path([[79+i*11,28],[85+i*11,17],[90+i*11,28]],metal,1.5);path([[79,17],[221,17]],metal,2);
 let trolley=112+74*wave(m*.16),drop=18+32*wave(m*.32+.25)*intensity;rect(trolley-9,35,18,8,p);path([[trolley-6,43],[trolley-6,43+drop],[trolley+6,43+drop],[trolley+6,43]],pale,1.5);rect(trolley-16,43+drop,32,14,a);for(let i=0;i<5;i++)path([[trolley-12+i*5,46+drop],[trolley-12+i*5,54+drop]],shade,1);truck(145+frac(f*.14)*75,117);break;}
 case 'vm-soil-erosion':{
 poly([[0,74],[44,62],[83,75],[134,94],[190,111],[240,112],[240,155],[0,155]],'#8e684d');poly([[0,94],[44,81],[83,95],[134,112],[190,129],[240,130],[240,155],[0,155]],'#654d43');path([[0,74],[44,62],[83,75],[134,94],[190,111],[240,112]],p,5);
 for(let i=0;i<24;i++){let x=5+(i*29)%228,y=112+(i*17)%34;circle(x,y,1.2,i%2?metal:a);}
 for(let i=0;i<4;i++){let x=13+i*17,y=74-Math.sin(i*.8)*10;rect(x-2,y-18,4,18,shade);circle(x,y-22,10,p);for(let j=0;j<3;j++)path([[x,y],[x-8+j*8,y+11],[x-12+j*12,y+20]],a,1);}
 for(let i=0;i<5;i++)circle(95+i*20,22+(i%2)*5,15,metal);for(let i=0;i<20;i++){let q=frac(f*.55+i/20),x=77+(i*23)%150;let bottom=74+(x-77)*.24;let y=33+q*(bottom-33);path([[x,y],[x-2,y+5]],pale,1.4);}
 let runoff=[[78,75],[134,94],[190,111],[238,112]];path(runoff,water,4);particles(runoff,f*.4,pale,8,1.6);particles([[83,83],[137,102],[190,119],[238,121]],f*.32,a,9,1.4);break;}
 case 'vm-assembly-robot':{
 rect(8,124,224,12,shade);for(let i=0;i<12;i++){let x=15+i*19;outline(x,130,5,metal,1.4);path([[x,130],[x+4*Math.cos(f*4),130+4*Math.sin(f*4)]],pale,1);}
 for(let i=0;i<5;i++){let x=frac(f*.12+i/5)*240-12;rect(x,109,23,14,base);rect(x+4,105,15,5,p);}
 rect(89,98,40,26,metal);rect(84,120,50,7,base);let shoulder=[109,94],elbow=[109+43*Math.cos(-1.3+.65*Math.sin(m*1.4)*intensity),94+43*Math.sin(-1.3+.65*Math.sin(m*1.4)*intensity)], wrist=[elbow[0]+39*Math.cos(.35+.65*Math.sin(m*1.4+.8)*intensity),elbow[1]+39*Math.sin(.35+.65*Math.sin(m*1.4+.8)*intensity)];path([shoulder,elbow,wrist],base,15);path([shoulder,elbow,wrist],p,10);for(let q of [shoulder,elbow,wrist]){circle(q[0],q[1],7,shade);outline(q[0],q[1],4,pale,1.5);}let gap=4+5*wave(m*.45)*intensity;path([[wrist[0]-gap,wrist[1]+14],[wrist[0]-gap,wrist[1]+5],[wrist[0]+gap,wrist[1]+5],[wrist[0]+gap,wrist[1]+14]],a,3);
 building(17,51,39,44);rect(23,56,27,21,base);path([[26,69],[32,64],[37,70],[46,60]],p,1.5);for(let i=0;i<3;i++)circle(26+i*9,86,2,i===Math.floor(frac(m*.5)*3)?a:metal);path([[56,81],[70,81],[70,100],[89,100]],metal,3);break;}
 }
}
