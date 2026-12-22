import {compileVectorForgeDirection,type VectorDrawingDirection,type VectorDrawingInstruction} from './vectorDirectedDrawing';
import {MAX_VECTOR_PATHS,type VectorPath,type VectorNode,type VectorGradient} from './vectorForge';
import {generatedArtworkFootprint} from './vectorComposition';
import type {VectorGenerationContract} from './vectorGenerationContract';

// Offline semantic planner. Its procedural component vocabulary is deliberately bounded;
// unrecognized concepts must fail rather than substitute an unrelated stock illustration.
type Subject='camera'|'rocket'|'plant'|'clock'|'bulb'|'satellite';
type Paint=Omit<VectorPath,'name'|'nodes'|'closed'|'contours'|'pathId'|'hidden'|'locked'>;
type Accent={base:string;light:string;dark:string};
const colors:Record<string,string>={teal:'#398f91',blue:'#4379c8',red:'#c84b54',green:'#4d9161',purple:'#8c61b7',orange:'#da8946',yellow:'#d3a83c',pink:'#cf7299',black:'#353d4d',white:'#e7e9e6',silver:'#a4b5bd',gold:'#c7a05b'};
const mix=(a:string,b:string,n:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-n)+parseInt(b.slice(i,i+2),16)*n).toString(16).padStart(2,'0')).join('');
const palette=(base:string):Accent=>({base,light:mix(base,'#ffffff',.42),dark:mix(base,'#102433',.54)});
const grad=(from:string,to:string,angle=90)=>({from,to,angle});
const baseStyle=(fill:string,extra:Partial<Paint>={}):Paint=>({fill,stroke:'none',width:0,...extra});
type PartColorRule={aliases:readonly string[];requirement:string;targets:RegExp};
const partColorRules:Readonly<Record<Subject,readonly PartColorRule[]>>={
 camera:[{aliases:['optical lens','lens'],requirement:'Optical lens',targets:/^lens-(glass|ring|ridge|inner)$/},{aliases:['shutter release','shutter'],requirement:'Shutter release',targets:/^shutter$/}],
 rocket:[{aliases:['exhaust flames','exhaust flame','flames','flame'],requirement:'Exhaust flame',targets:/^flame-(outer|inner)$/},{aliases:['porthole','window'],requirement:'Porthole',targets:/^porthole-glass$/},{aliases:['nose cone'],requirement:'Nose cone',targets:/^nose$/}],
 plant:[{aliases:['ceramic pot','pot'],requirement:'Ceramic pot',targets:/^pot-(body|rim)$/},{aliases:['foliage','leaves','leaf'],requirement:'Foliage',targets:/^(leaf-|vein-)/}],
 clock:[{aliases:['clock face','face','dial'],requirement:'Clock face',targets:/^face$/},{aliases:['hour hand'],requirement:'Hour hand',targets:/^hour$/},{aliases:['minute hand'],requirement:'Minute hand',targets:/^minute$/}],
 bulb:[{aliases:['bulb glass','glass'],requirement:'Bulb glass',targets:/^glass$/},{aliases:['screw base','base','socket'],requirement:'Screw base',targets:/^thread-body$/},{aliases:['filament'],requirement:'Filament',targets:/^filament$/}],
 satellite:[{aliases:['solar panels','solar panel','panels','panel'],requirement:'Solar panel',targets:/^(left|right)-cells$/},{aliases:['antenna dish','antenna','dish'],requirement:'Antenna',targets:/^dish(-face)?$/}],
};
type AssignedPart={rule:PartColorRule;accent:Accent};
type Geometry={clockTime?:[number,number,number];leafCount?:number;lensScale?:number};
type Brief={subject:Subject;accent:Accent;partColors:readonly AssignedPart[];geometry:Geometry;shadow:boolean;modern:boolean;prompt:string;};
const synonyms:Record<Subject,RegExp>={camera:/\b(camera|photographic camera)\b/i,rocket:/\b(rocket|spaceship|spacecraft)\b/i,plant:/\b(plant|houseplant|potted plant)\b/i,clock:/\b(clock|wall clock)\b/i,bulb:/\b(light bulb|lightbulb|bulb)\b/i,satellite:/\b(satellite|space satellite)\b/i};
// Grammar covers subject, palette, style and background. Some detailed named features
// are inherent in a subject, but unsupported residual clauses are not silently accepted.
const words=new Set('a an the create make draw design render illustration graphic vector polished professional detailed high quality high-end realistic smooth clean modern vintage retro of in with on and style colored colour color transparent background no text editable parts individually all soft shadow without shadows isolated standalone'.split(' '));
const details:Record<Subject,string[]>={
 camera:'camera photographic rounded metal metallic body leather grip layered optical lens colored reflections reflection shutter release viewfinder exposure dial'.split(' '),
 rocket:'rocket spaceship spacecraft space launch nose cone fins fin exhaust flame flames window porthole'.split(' '),
 plant:'plant houseplant potted pot ceramic leaves leaf foliage stems stem'.split(' '),
 clock:'clock wall analog round hands hand hour minute second markers face dial'.split(' '),
 bulb:'light bulb lightbulb glass glowing filament screw base socket incandescent'.split(' '),
 satellite:'satellite space solar panels panel antenna dish receiver metallic body solar-powered'.split(' ')
};
export function interpretVectorPrompt(prompt:string):Brief{
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>500)throw Error('Enter a short illustration prompt.');
 const normalized=prompt.normalize('NFKC').toLowerCase().replace(/[–—]/g,'-');
 if(/[^a-z0-9#\s.,!?;:'’()-]/i.test(normalized))throw Error('Offline prompt grammar currently accepts English text only.');
 const matched=(Object.keys(synonyms) as Subject[]).filter(s=>synonyms[s].test(normalized));
 if(matched.length!==1)throw Error('Choose a supported subject: camera, rocket, potted plant, clock, light bulb or satellite.');
 const subject=matched[0];
 // Do not silently ignore explicit exclusions or arbitrary style requests.
 let residual=normalized.replace(/\b(?:no text|transparent background|without (?:a )?shadow|no shadows?)\b/g,'');
 if(/\b(?:without|no|not|except)\b/.test(residual))throw Error('That exclusion is not supported by the offline planner yet.');
 const geometry:Geometry={};
 // Numerical directives are applied to real editable geometry. Invalid or repeated
 // directives are rejected rather than producing an unrelated default illustration.
 if(subject==='clock')residual=residual.replace(/\b(?:showing|set to|at)\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g,(_all,h,m,s)=>{
  const time:[number,number,number]=[Number(h),Number(m),Number(s??0)];
  if(time[0]>23||time[1]>59||time[2]>59||geometry.clockTime)throw Error('Specify one valid clock time (HH:MM or HH:MM:SS).');
  geometry.clockTime=time;return '';
 });
 if(subject==='plant')residual=residual.replace(/\b(\d+)\s+leaves\b/g,(_all,n)=>{
  const count=Number(n);
  if(![3,5,7,9].includes(count)||geometry.leafCount!==undefined)throw Error('Choose one leaf count: 3, 5, 7 or 9.');
  geometry.leafCount=count;return 'leaves';
 });
 if(subject==='camera')residual=residual.replace(/\b(compact|large)\s+(?:optical\s+)?lens\b/g,(_all,size)=>{
  if(geometry.lensScale!==undefined)throw Error('Choose one lens size.');
  geometry.lensScale=size==='compact'?.80:1.10;return 'lens';
 });
 const rules=partColorRules[subject],partColors:AssignedPart[]=[];
 const aliases=rules.flatMap(rule=>rule.aliases).sort((a,b)=>b.length-a.length);
 const colorToken='(?:#[0-9a-f]{6}|\\b(?:'+Object.keys(colors).join('|')+')\\b)';
 const partPattern=new RegExp('('+colorToken+')\\s+('+aliases.map(a=>a.replace(/ /g,'\\s+')).join('|')+')\\b','g');
 const basePrompt=residual.replace(partPattern,(_match,color:string,part:string)=>{
  const rule=rules.find(r=>r.aliases.includes(part.replace(/\s+/g,' ')))!;
  const rgb=color.startsWith('#')?color:colors[color];
  const previous=partColors.find(p=>p.rule===rule);
  if(previous&&previous.accent.base!==rgb)throw Error('A required part cannot have two conflicting colors.');
  if(!previous)partColors.push({rule,accent:palette(rgb)});
  return part;
 });
 const hexColors=basePrompt.match(/#[0-9a-f]{6}\b/g)??[];
 const named=Object.keys(colors).filter(c=>new RegExp('\\b'+c+'\\b').test(basePrompt));
 const selected=[...new Set([...hexColors,...named.map(c=>colors[c])])];
 if(selected.length>1)throw Error('Use one main accent and explicitly name each separately colored supported part.');
 if(/\b(?:background)\b/.test(residual))throw Error('Only a transparent background is currently supported.');
 const allowed=new Set([...words,...details[subject],...Object.keys(colors)]);
 const check=residual.replace(/#[0-9a-f]{6}\b/g,'').match(/[a-z]+(?:-[a-z]+)?|\d+/g)??[];
 const unsupported=check.filter(w=>!allowed.has(w));
 if(unsupported.length)throw Error('Unsupported prompt detail: '+[...new Set(unsupported)].slice(0,5).join(', ')+'. No substitute drawing was generated.');
 const defaults:Record<Subject,string>={camera:colors.teal,rocket:colors.red,plant:colors.green,clock:colors.blue,bulb:colors.gold,satellite:colors.blue};
 return {subject,accent:palette(selected[0]??defaults[subject]),partColors,geometry,shadow:!/(?:without (?:a )?shadow|no shadows?)/.test(normalized),modern:/\bmodern\b/.test(normalized),prompt:prompt.trim()};
}
class Drawing {
 commands:VectorDrawingInstruction[]=[];
 constructor(readonly brief:Brief){}
 box(id:string,name:string,x:number,y:number,w:number,h:number,r:number,fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'primitive',id,name,shape:{kind:'rectangle',x,y,width:w,height:h,radius:r},style:baseStyle(fill,style)});
 }
 oval(id:string,name:string,x:number,y:number,w:number,h:number,fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'primitive',id,name,shape:{kind:'ellipse',x,y,width:w,height:h},style:baseStyle(fill,style)});
 }
 path(id:string,name:string,nodes:VectorNode[],fill:string,style:Partial<Paint>={}){
  this.commands.push({kind:'path',path:{pathId:id,name,nodes,closed:true,...baseStyle(fill,style)}});
 }
 poly(id:string,name:string,points:[number,number][],fill:string,style:Partial<Paint>={}){
  this.path(id,name,points.map(([x,y])=>({x,y})),fill,style);
 }
 shadow(x:number,y:number,w:number,h:number){
  if(this.brief.shadow){
   this.oval('ground-shadow','Ground shadow',x,y,w,h,'#152e3b',{appearance:{opacity:.08}});
   this.oval('ground-shadow-inner','Ground shadow / core',x+w*.12,y+h*.24,w*.76,h*.52,'#152e3b',{appearance:{opacity:.14}});
  }
 }
}
function camera(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent,r=d.brief.modern?27:54;
 d.shadow(155,750,690,50);
 d.box('body-side','Camera body / side',162,322,700,410,r,a.dark,{gradient:grad(a.dark,'#152734',0)});
 d.box('body','Camera body',139,300,700,410,r,a.base,{gradient:grad(a.light,a.base,94)});
 d.box('top','Metal top plate',139,300,700,118,Math.min(r,42),'#d6e4dc',{gradient:grad('#fcf5e1','#9eb8b4',95)});
 d.box('bottom','Metal bottom plate',139,650,700,60,Math.min(r,30),a.base,{gradient:grad(a.light,a.dark)});
 d.box('grip','Leather grip',157,412,664,235,24,'none',{paintStack:[{kind:'gradient',gradient:grad('#294855','#182d39')},{kind:'pattern',opacity:.17,pattern:{type:'dots',size:12,angle:0,weight:14,foreground:'#d0e4d9',background:'none'}}]});
 d.box('grip-edge','Grip edge',790,429,10,202,5,a.base);
 d.box('finder-housing','Viewfinder housing',385,231,202,84,20,'#b8cfbf',{gradient:grad('#e3ecd8','#83a7a4')});
 d.box('finder','Viewfinder frame',427,252,115,42,8,'#204451');
 d.box('finder-glass','Viewfinder / glass',438,260,93,26,5,'#6bada6',{gradient:grad('#8edbc6','#203b59',32)});
 d.box('shutter-collar','Shutter collar',642,268,112,36,8,'#4e7276',{gradient:grad('#c4d5cb','#416771')});
 d.oval('shutter','Shutter release',664,253,68,30,'#efc77c',{gradient:grad('#ffebba','#b27e38')});
 d.box('dial-base','Exposure dial',200,264,126,45,9,'#32545b',{gradient:grad('#88a9a2','#2c5056')});
 d.oval('dial','Exposure dial / rim',200,253,126,26,'#dfe8d0',{gradient:grad('#faf6db','#87a6a1')});
 for(let i=0;i<5;i++)d.box('dial-groove-'+i,'Dial groove '+i,216+i*21,279,3,19,1.5,'#a4c1b3');
 d.box('rangefinder','Rangefinder',183,331,124,52,13,'#263f47');
 d.box('rangefinder-glass','Rangefinder / glass',192,339,106,36,9,'#7fafa7',{gradient:grad('#c0e0bb','#214b62',75)});
 d.oval('lens-mount','Optical lens / mount',266,340,407,407,'#9bbdb1',{gradient:grad('#f1e9cc','#476f70',116),shadow:{color:'#081a24',offsetX:12,offsetY:12,blur:12,opacity:.45}});
 d.oval('lens-ring','Optical lens / ring',286,360,366,366,'#162f3b',{gradient:grad('#526c73','#122630')});
 d.oval('lens-ridge','Optical lens / ridge',306,380,326,326,'#94b0ac',{gradient:grad('#e0e8d5','#3c666e')});
 d.oval('lens-inner','Optical lens / inner ring',319,393,300,300,'#16303f',{gradient:grad('#354e57','#0d2633')});
 d.oval('lens-glass','Optical lens / glass',338,412,262,262,'#377d8d',{gradient:{kind:'radial',centerX:32,centerY:22,radius:85,stops:[{offset:0,color:'#b1e7c3'},{offset:.38,color:'#418b9c'},{offset:.7,color:'#203b65'},{offset:1,color:'#102633'}]}});
 d.oval('lens-core','Optical lens / aperture',402,476,132,132,'#17354f',{gradient:grad('#4c8198','#101f3b')});
 d.path('reflection','Optical lens / reflection',[{x:366,y:510,out:[371,449]},{x:450,y:433,in:[410,431],out:[480,431]},{x:492,y:446,in:[495,438],out:[461,451]},{x:390,y:510,in:[417,465],out:[374,533]}],'#c3edcb',{appearance:{opacity:.55}});
 d.oval('highlight','Optical lens / highlight',399,460,37,21,'#eff8dc',{appearance:{opacity:.8}});
 d.oval('lower-reflection','Optical lens / lower reflection',524,600,35,17,'#7bd2c6');
 const lensScale=d.brief.geometry.lensScale??1;
 if(lensScale!==1){
  const ids=/^(lens-|reflection$|highlight$|lower-reflection$)/,cx=469.5,cy=543.5;
  const point=(x:number,y:number):[number,number]=>[cx+(x-cx)*lensScale,cy+(y-cy)*lensScale];
  for(const c of d.commands){
   if(c.kind==='primitive'&&ids.test(c.id)&&c.shape.kind==='ellipse'){
    [c.shape.x,c.shape.y]=point(c.shape.x,c.shape.y);c.shape.width*=lensScale;c.shape.height*=lensScale;
   }else if(c.kind==='path'&&ids.test(c.path.pathId??'')){
    c.path.nodes=c.path.nodes.map(n=>{const [x,y]=point(n.x,n.y);return {...n,x,y,...(n.in?{in:point(...n.in)}:{}),...(n.out?{out:point(...n.out)}:{})};});
   }
  }
 }
 return [{name:'Camera body',colors:[a.base],minSpan:600},{name:'Optical lens',minPaths:7,minSpan:360*lensScale},{name:'Shutter release'}];
}
function rocket(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(310,875,380,35);
 d.path('fin-left','Fin / left',[{x:386,y:550,out:[330,570]},{x:273,y:755,in:[291,642]},{x:393,y:700},{x:454,y:600}],'#334c68',{gradient:grad(a.light,a.dark,20)});
 d.path('fin-right','Fin / right',[{x:614,y:550,out:[670,570]},{x:727,y:755,in:[709,642]},{x:607,y:700},{x:546,y:600}],a.dark,{gradient:grad(a.base,a.dark,160)});
 d.poly('fin-left-inset','Fin / left bevel',[[374,580],[304,706],[388,671],[406,612]],a.light,{appearance:{opacity:.66}});
 d.poly('fin-right-inset','Fin / right bevel',[[626,580],[696,706],[612,671],[594,612]],a.light,{appearance:{opacity:.37}});
 d.path('flame-outer','Exhaust flame / outer',[{x:420,y:718,out:[385,794]},{x:500,y:860,in:[430,810],out:[570,810]},{x:580,y:718,in:[615,794]}],'#e77c37',{gradient:grad('#fff0ac','#df632b')});
 d.path('flame-inner','Exhaust flame / inner',[{x:464,y:731,out:[445,769]},{x:500,y:815,in:[470,790],out:[530,790]},{x:536,y:731,in:[555,769]}],'#fff2a1',{gradient:grad('#fff9d6','#f5b64c')});
 d.box('nozzle','Engine nozzle',411,677,178,59,18,'#354858',{gradient:grad('#8cabb6','#263e53',0)});
 d.path('fuselage','Rocket body',[{x:500,y:126,out:[450,168],in:[550,168]},{x:390,y:293,in:[408,231],out:[369,335]},{x:359,y:397,out:[350,532]},{x:411,y:685,in:[370,639]},{x:589,y:685},{x:641,y:397,in:[650,532]},{x:610,y:293,in:[631,335],out:[592,231]}],'#e2eaf0',{gradient:grad('#fcf9ea','#8ba8b9',0)});
 d.path('nose','Nose cone',[{x:500,y:126,out:[450,168],in:[550,168]},{x:390,y:293,in:[408,231]},{x:610,y:293,out:[592,231]}],a.base,{gradient:grad(a.light,a.base,0)});
 d.box('trim','Rocket body / accent band',397,631,206,28,12,a.base,{gradient:grad(a.light,a.dark,0)});
 d.oval('porthole-rim','Porthole / rim',409,342,182,182,'#546c80',{gradient:grad('#dce5e8','#42556d',112)});
 d.oval('porthole-gasket','Porthole / gasket',424,357,152,152,'#183b55');
 d.oval('porthole-glass','Porthole / glass',436,369,128,128,'#549abe',{gradient:{kind:'radial',centerX:30,centerY:20,radius:85,stops:[{offset:0,color:'#d1f8ff'},{offset:.45,color:'#6cbbd9'},{offset:1,color:'#1b3d65'}]}});
 d.oval('porthole-glint','Porthole / glint',453,388,30,15,'#f7ffff',{appearance:{opacity:.78}});
 d.box('body-highlight','Rocket body / highlight',383,443,13,138,6,'#ffffff',{appearance:{opacity:.48}});
 d.box('service-panel','Rocket body / service panel',569,524,45,71,10,'#a1bdca',{gradient:grad('#d7e5e8','#8daebc',0)});
 for(let i=0;i<3;i++)d.box('service-slot-'+i,'Rocket body / panel slot '+i,579,536+i*16,25,5,2,'#637f92');
 for(let i=0;i<6;i++){
  const angle=i*Math.PI/3, x=500+83*Math.cos(angle)-3,y=433+83*Math.sin(angle)-3;
  d.oval('port-rivet-'+i,'Porthole / rivet '+i,x,y,6,6,'#d1e0e1');
 }
 d.poly('center-fin','Fin / centre',[[500,566],[541,690],[500,741],[459,690]],a.base,{gradient:grad(a.light,a.dark,0)});
 return [{name:'Rocket body',minPaths:2,minSpan:500},{name:'Nose cone',colors:[a.base]},{name:'Porthole',minPaths:3},{name:'Exhaust flame',minPaths:2}];
}
function plant(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(275,806,450,45);
 // Thin independent stems and compound-curved leaves with an editable central vein.
 const leaf=(id:string,tip:[number,number],base:[number,number],bend:number)=>{
  const [tx,ty]=tip,[bx,by]=base,dx=tx-bx,dy=ty-by,len=Math.hypot(dx,dy),px=-dy/len*bend,py=dx/len*bend;
  const mid:[number,number]=[(tx+bx)/2,(ty+by)/2];
  d.path('leaf-'+id,'Foliage / leaf '+id,[{x:bx,y:by,out:[bx+dx*.26+px,by+dy*.26+py]},{x:tx,y:ty,in:[tx-dx*.26+px,ty-dy*.26+py],out:[tx-dx*.26-px,ty-dy*.26-py]},{x:mid[0]-px*.75,y:mid[1]-py*.75,in:[mid[0]+dx*.2-px,mid[1]+dy*.2-py],out:[mid[0]-dx*.25-px,mid[1]-dy*.25-py]}],a.base,{gradient:grad(a.light,a.dark,45)});
  d.poly('vein-'+id,'Foliage / vein '+id,[[bx,by],[mid[0]+2,mid[1]],[tx,ty],[mid[0]-2,mid[1]]],a.light,{appearance:{opacity:.55}});
 };
 d.poly('stem-main','Stem / main',[[490,657],[502,208],[514,208],[511,657]],a.dark);
 d.poly('stem-left','Stem / left',[[498,583],[313,395],[321,385],[508,563]],a.dark);
 d.poly('stem-right','Stem / right',[[503,530],[683,344],[691,352],[511,551]],a.dark);
 leaf('top',[507,126],[507,398],82);
 leaf('upper-left',[266,229],[504,479],78);
 leaf('upper-right',[752,211],[511,451],78);
 const count=d.brief.geometry.leafCount??5;
 if(count>=5){leaf('left',[218,412],[503,606],72);leaf('right',[799,386],[508,591],73);}
 if(count>=7){leaf('middle-left',[184,320],[500,538],58);leaf('middle-right',[816,297],[508,505],58);}
 if(count>=9){leaf('lower-left',[245,537],[503,650],49);leaf('lower-right',[765,515],[508,633],49);}
 d.path('pot-body','Ceramic pot',[{x:305,y:630},{x:362,y:799,out:[384,818]},{x:638,y:799,in:[616,818]},{x:695,y:630}],'#bd744f',{gradient:grad('#ebaf86','#8c4b35',0)});
 d.oval('pot-rim','Ceramic pot / rim',296,596,408,74,'#d99668',{gradient:grad('#f5c398','#a35a3e')});
 d.oval('soil','Soil',326,610,348,42,'#42382d',{gradient:grad('#544d3e','#221f1a')});
 d.box('stem-front','Stem / front',496,584,14,46,5,a.dark);
 return [{name:'Foliage',minPaths:count*2,colors:[a.light]},{name:'Ceramic pot',minPaths:2,minSpan:300},{name:'Stem',minPaths:3}];
}
function clock(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(250,820,500,45);
 d.oval('frame','Clock frame',170,170,660,660,a.base,{gradient:grad(a.light,a.dark,125)});
 d.oval('frame-inset','Clock frame / inset',196,196,608,608,'#314456',{gradient:grad('#617789','#233848',125)});
 d.oval('face','Clock face',211,211,578,578,'#f0f0e6',{gradient:grad('#fffff6','#d3dfe3',115)});
 for(let i=0;i<12;i++){
  const theta=i*Math.PI/6,rx=Math.sin(theta),ry=-Math.cos(theta),r1=i%3===0?220:230,r2=260,w=i%3===0?7:3;
  d.poly('mark-'+i,'Hour marker / '+(i===0?12:i),[[500+rx*r1-ry*w,500+ry*r1+rx*w],[500+rx*r2-ry*w,500+ry*r2+rx*w],[500+rx*r2+ry*w,500+ry*r2-rx*w],[500+rx*r1+ry*w,500+ry*r1-rx*w]],'#334958');
 }
 const hand=(id:string,name:string,theta:number,length:number,w:number,fill:string)=>{
  const x=Math.sin(theta),y=-Math.cos(theta);d.poly(id,name,[[500-y*w,500+x*w],[500+x*length-y*w*.4,500+y*length+x*w*.4],[500+x*length+y*w*.4,500+y*length-x*w*.4],[500+y*w,500-x*w]],fill);
 };
 const time=d.brief.geometry.clockTime;
 hand('hour','Hour hand',time?((time[0]%12)+time[1]/60+time[2]/3600)*Math.PI/6:-Math.PI/3,145,13,'#2c3c4d');
 hand('minute','Minute hand',time?(time[1]+time[2]/60)*Math.PI/30:Math.PI/3,209,8,'#2c3c4d');
 hand('second','Second hand',time?time[2]*Math.PI/30:Math.PI*.83,231,3,a.base);
 d.oval('hub','Hand pivot',482,482,36,36,a.base,{gradient:grad(a.light,a.dark)});
 return [{name:'Clock frame',minPaths:2,colors:[a.light],minSpan:600},{name:'Hour marker',minPaths:12},{name:'Hour hand'},{name:'Minute hand'},{name:'Second hand'}];
}
function bulb(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(340,856,320,43);
 d.oval('contact','Screw base / contact',452,805,96,45,'#354654',{gradient:grad('#748793','#253441',0)});
 d.box('thread-body','Screw base',398,675,204,126,27,'#aebbc4',{gradient:grad('#f2f4f0','#697e8b',0)});
 for(let i=0;i<4;i++)d.box('thread-'+i,'Screw base / thread '+i,393,691+i*24,214,17,8,'#8297a2',{gradient:grad('#d4e1e4','#6d828e',0)});
 d.path('glass','Bulb glass',[{x:500,y:125,out:[345,125],in:[655,125]},{x:287,y:337,in:[287,214],out:[287,435]},{x:385,y:563,in:[340,490],out:[406,589]},{x:416,y:691,in:[416,638]},{x:584,y:691,out:[584,638]},{x:615,y:563,in:[594,589],out:[660,490]},{x:713,y:337,in:[713,435],out:[713,214]}],a.light,{gradient:{kind:'radial',centerX:36,centerY:35,radius:90,stops:[{offset:0,color:'#fffbe5'},{offset:.38,color:a.light},{offset:1,color:a.dark}]}});
 d.path('glass-reflection','Bulb glass / reflection',[{x:342,y:330,out:[349,213]},{x:457,y:170,in:[408,177],out:[470,164]},{x:458,y:192,in:[474,181],out:[398,220]},{x:365,y:333,in:[369,274],out:[357,346]}],'#ffffff',{appearance:{opacity:.64}});
 d.path('glass-shade','Bulb glass / rim',[{x:679,y:360,out:[665,455]},{x:594,y:590,in:[624,550],out:[584,630]},{x:584,y:666},{x:558,y:666,out:[566,599]},{x:648,y:443,in:[614,515],out:[665,391]}],a.dark,{appearance:{opacity:.32}});
 d.box('collar','Screw base / collar',395,657,210,43,15,'#d5e1df',{gradient:grad('#fff7da','#7c9295',0)});
 d.poly('support-left','Filament / support left',[[464,650],[434,385],[443,383],[476,650]],'#9d733d');
 d.poly('support-right','Filament / support right',[[535,650],[557,383],[566,385],[546,650]],'#9d733d');
 d.path('filament','Filament',[{x:436,y:379,out:[442,357]},{x:453,y:367,out:[462,388]},{x:473,y:383,out:[481,356]},{x:493,y:365,out:[500,387]},{x:513,y:382,out:[524,355]},{x:535,y:366,out:[546,386]},{x:566,y:378}], 'none',{stroke:'#ffed9b',width:10});
 // Filament is an open editable stroke rather than a fake closed filled contour.
 const filament=d.commands.at(-1);if(filament?.kind==='path')filament.path.closed=false;
 d.oval('glow-hotspot','Filament / glow',405,338,190,90,'#fff6c1',{appearance:{opacity:.17}});
 return [{name:'Bulb glass',minPaths:3,colors:[a.light]},{name:'Screw base',minPaths:5},{name:'Filament',minPaths:3}];
}
function satellite(d:Drawing):VectorGenerationContract['parts']{
 const a=d.brief.accent;
 d.shadow(270,761,460,42);
 d.box('beam','Solar panel / support beam',130,457,740,44,11,'#8c9da9',{gradient:grad('#dce6ed','#637887')});
 for(const [side,x] of [['left',112],['right',652]] as const){
   d.box(side+'-frame','Solar panel / '+side+' frame',x,360,236,230,16,'#b9c9d2',{gradient:grad('#e4edf1','#647a8d',120)});
   d.box(side+'-cells','Solar panel / '+side+' cells',x+12,372,212,206,9,a.base,{paintStack:[{kind:'gradient',gradient:grad(a.dark,a.light,120)},{kind:'pattern',pattern:{type:'grid',size:43,angle:0,weight:6,foreground:'#aac8df',background:'none'},opacity:.8}],fill:'none'});
   d.box(side+'-shine','Solar panel / '+side+' highlight',x+18,379,200,12,6,'#eff9ff',{appearance:{opacity:.32}});
 }
 d.box('body-side','Satellite body / side',377,382,270,250,36,'#566d7f',{gradient:grad('#b7c7d0','#44576a',0)});
 d.box('body','Satellite body',348,368,258,250,36,'#d4dfe5',{gradient:grad('#f8f7ee','#93a9b8',0)});
 d.box('body-panel','Satellite body / panel',369,395,213,185,28,'#8dabbc',{gradient:grad('#dae6eb','#708a9b')});
 d.box('gold-band','Satellite body / thermal band',368,545,216,35,10,'#d2a34f',{gradient:grad('#ffe6a0','#b07931',0)});
 d.box('receiver','Satellite body / receiver',391,416,166,97,14,'#365571',{gradient:grad('#749fb3','#243c56',120)});
 d.oval('receiver-light','Satellite body / indicator',415,440,28,28,'#78d7c1',{gradient:grad('#e2fff4','#369986')});
 d.box('mast','Antenna / mast',466,242,26,135,10,'#7391a2',{gradient:grad('#d5e3e4','#597d8e',0)});
 d.path('dish','Antenna / dish',[{x:351,y:219,out:[405,307]},{x:479,y:306,in:[416,306],out:[562,306]},{x:610,y:219,in:[560,307]}],'#a5b9c2',{gradient:grad('#f6f6e9','#89a7b8')});
 d.oval('dish-face','Antenna / dish face',351,186,259,65,'#d6e3e3',{gradient:grad('#fcf8e8','#96b9c5',0)});
 d.poly('dish-support','Antenna / feed support',[[479,215],[508,139],[518,144],[490,221]],'#8498a6');
 d.oval('feed','Antenna / feed',497,126,36,36,'#d7ab53',{gradient:grad('#fff1bd','#a97c32')});
 return [{name:'Satellite body',minPaths:5},{name:'Solar panel',minPaths:5,colors:[a.light]},{name:'Antenna',minPaths:4}];
}
function recolorPartGradient(g:VectorGradient,a:Accent):VectorGradient{
 if(g.kind===undefined)return {...g,from:a.light,to:a.base};
 const stops=g.stops.map((stop,i)=>({...stop,color:i===0?a.light:i===1?a.base:a.dark}));
 return {...g,stops};
}
/** Semantic color directives change only the named native paths/paints, not geometry or other objects. */
function applyAssignedPartColor(command:VectorDrawingInstruction,a:Accent):void{
 const paint=command.kind==='primitive'?command.style:command.path;
 if(paint.paintStack){
  paint.paintStack=paint.paintStack.map(entry=>{
   if(entry.kind==='gradient')return {...entry,gradient:recolorPartGradient(entry.gradient,a)};
   if(entry.kind==='fill')return {...entry,color:a.base};
   if(entry.kind==='stroke')return {...entry,stroke:a.base};
   return entry;
  });
 }else if(paint.fill==='none'){
  if(paint.stroke!=='none'&&paint.width>0)paint.stroke=a.base;
 }else{
  paint.fill=a.base;
  if(paint.gradient)paint.gradient=recolorPartGradient(paint.gradient,a);
 }
}
const composers={camera,rocket,plant,clock,bulb,satellite};
function planSingleVectorPrompt(prompt:string):VectorDrawingDirection{
 const brief=interpretVectorPrompt(prompt),drawing=new Drawing(brief);
 const parts=[...composers[brief.subject](drawing)];
 for(const assignment of brief.partColors){
  const {rule,accent}=assignment;
  const matches=drawing.commands.filter(c=>rule.targets.test(c.kind==='primitive'?c.id:c.path.pathId??''));
  if(!matches.length)throw Error('The requested colored part is not supported by this drawing.');
  for(const command of matches)applyAssignedPartColor(command,accent);
  const index=parts.findIndex(p=>p.name===rule.requirement);
  if(index<0)parts.push({name:rule.requirement,colors:[accent.base]});
  else parts[index]={...parts[index],colors:[accent.base]};
 }
 return {version:1,title:brief.subject[0].toUpperCase()+brief.subject.slice(1)+' illustration',description:brief.prompt,commands:drawing.commands,requirements:{parts}};
}
type Slot={left:number;top:number;right:number;bottom:number};
const slotsFor=(relation:string):[Slot,Slot]=>{
 const left={left:65,top:115,right:475,bottom:885},right={left:525,top:115,right:935,bottom:885};
 const top={left:100,top:55,right:900,bottom:475},bottom={left:100,top:525,right:900,bottom:945};
 return relation.includes('right of')?[right,left]:relation==='above'?[top,bottom]:relation==='below'?[bottom,top]:[left,right];
};
/** Scene layout is independent from the object vocabulary. All original paths remain
 * editable, with stable per-object IDs and logical groups; never flatten or simplify.
 * Respect the native 128-path budget without dropping detail. */
function composeScene(prompt:string,directions:VectorDrawingDirection[],relation:string):VectorDrawingDirection{
 if(directions.reduce((n,d)=>n+d.commands.length,0)>MAX_VECTOR_PATHS)throw Error('This scene exceeds the current 128 editable path limit; no detail was discarded. Generate the objects separately.');
 const commands:VectorDrawingInstruction[]=[],parts:VectorGenerationContract['parts'][number][]=[],groups:NonNullable<VectorDrawingDirection['groups']>=[];
 directions.forEach((dir,i)=>{
  const slot:Slot=directions.length===2?slotsFor(relation)[i]:({left:55+(i%2)*465,top:55+Math.floor(i/2)*(directions.length===3?440:465),right:480+(i%2)*465,bottom:directions.length===3?475+Math.floor(i/2)*440:480+Math.floor(i/2)*465});
  const original=compileVectorForgeDirection(dir).graphic,extent=generatedArtworkFootprint(original);
  if(!extent)throw Error('Empty source object.');
  const s=Math.min((slot.right-slot.left)/(extent.maxX-extent.minX),(slot.bottom-slot.top)/(extent.maxY-extent.minY));
  const tx=(slot.left+slot.right)/2-s*(extent.maxX+extent.minX)/2,ty=(slot.top+slot.bottom)/2-s*(extent.maxY+extent.minY)/2;
  const prefix='Object '+(i+1)+': ',idPrefix='obj'+(i+1)+'-';
  const point=(pair:[number,number]):[number,number]=>[pair[0]*s+tx,pair[1]*s+ty];
  const node=(n:VectorNode):VectorNode=>({x:n.x*s+tx,y:n.y*s+ty,...(n.in?{in:point(n.in)}:{}),...(n.out?{out:point(n.out)}:{})});
  const paths=original.paths.map(p=>{
   const path:VectorPath={...p,pathId:idPrefix+p.pathId!,name:prefix+p.name,nodes:p.nodes.map(node),width:p.width*s,
    ...(p.contours?{contours:p.contours.map(r=>r.map(node))}:{}),
    ...(p.shadow?{shadow:{...p.shadow,blur:p.shadow.blur*s,offsetX:p.shadow.offsetX*s,offsetY:p.shadow.offsetY*s}}:{}),
    ...(p.innerShadow?{innerShadow:{...p.innerShadow,blur:p.innerShadow.blur*s,offsetX:p.innerShadow.offsetX*s,offsetY:p.innerShadow.offsetY*s}}:{}),
    ...(p.glow?{glow:{...p.glow,radius:Math.max(1,p.glow.radius*s)}}:{}),
    ...(p.cornerRadius?{cornerRadius:p.cornerRadius*s}:{}),
    ...(p.paintStack?{paintStack:p.paintStack.map(v=>v.kind==='stroke'?{...v,width:v.width*s}:v.kind==='pattern'?{...v,pattern:{...v.pattern,size:Math.max(12,Math.min(240,v.pattern.size*s))}}:v)}:{})};
   return path;
  });
  commands.push(...paths.map(path=>({kind:'path' as const,path})));
  groups.push({id:'object-'+(i+1),name:dir.title,members:paths.map(p=>p.pathId!)});
  for(const p of dir.requirements?.parts??[])parts.push({...p,name:prefix+p.name,minSpan:(p.minSpan??18)*s,region:slot});
 });
 return {version:1,title:'Vector illustration scene',description:prompt.trim(),commands,groups,requirements:{parts}};
}
export function planVectorPrompt(prompt:string):VectorDrawingDirection{
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>500)throw Error('Enter an illustration prompt of up to 500 characters.');
 // Split only when every segment is a recognized subject; otherwise retain single-object parsing.
 const segments=prompt.split(/\s+(?:and|next to)\s+|\s*,\s*(?:and\s+)?/i).map(p=>p.trim()).filter(Boolean);
 const subjectSegments=segments.filter(segment=>Object.values(synonyms).some(pattern=>pattern.test(segment)));
 if(segments.length>=3&&subjectSegments.length>=2){
  if(segments.length>4)throw Error('Offline scene planner supports up to four objects; no objects were discarded.');
  // Do not fall back to a partial scene if one of the requested objects is unsupported.
  return composeScene(prompt,segments.map(planSingleVectorPrompt),'grid');
 }
 // Parse relations only when both sides independently conform to the subject grammar.
 // Ordinary phrases such as "lens and shutter" keep their original single-object meaning.
 for(const match of prompt.matchAll(/\s+(to the left of|to the right of|left of|right of|above|below|next to|and)\s+/gi)){
  const start=match.index!,end=start+match[0].length;
  let first:VectorDrawingDirection,second:VectorDrawingDirection;
  try{first=planSingleVectorPrompt(prompt.slice(0,start));second=planSingleVectorPrompt(prompt.slice(end));}
  catch{continue;}
  return composeScene(prompt,[first,second],match[1].toLowerCase());
 }
 return planSingleVectorPrompt(prompt);
}
// Both the editor and future PulseCut's offline director can call this without supplying
// coordinates, SVG or hand-authored drawing commands at inference time.
export function generateOfflineVectorFromPrompt(prompt:string){
 return compileVectorForgeDirection(planVectorPrompt(prompt));
}
