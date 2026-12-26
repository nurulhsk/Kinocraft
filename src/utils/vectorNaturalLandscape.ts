import {chooseBridgeSpan,drawGroundedBridge,type BridgeSpan,type BridgeMaterial} from './vectorBridgeGeometry';
import {type NaturalPlacementCandidate} from './vectorNaturalPlacement';
import {rankPhysicalRelations,type PhysicalEvidence,type RelationCandidate} from './vectorPhysicalRelations';
import {D,type Pt} from './sentenceDraw';
import {generatedArtworkFootprint} from './vectorComposition';
import {validateVectorGraphic,type VectorGraphic,type VectorPath,type VectorNode} from './vectorForge';
import type {VectorDrawingDirection} from './vectorDirectedDrawing';
/** Explicit natural-scene vocabulary and compositional relationships. This is
 * a bounded offline semantic parser, not open-ended image understanding.
 * A recognized scene can still be partial and its visual realism is unscored. */
export type NaturalRole='sky'|'land'|'river'|'sea'|'lake'|'mountain'|'sun'|'cloud'|'bridge'|'house'|'tree'|'plant'|'rock'|'boat'|'lighthouse';
type Side='left'|'right'|'center'|'both';
type RoleRequest={role:NaturalRole;count:number;explicitCount:boolean;side:Side;clause:string};
type Layer={role:NaturalRole;id:string;name:string;paths:VectorPath[];depth:number};
export type NaturalFidelity={status:'grounded'|'partial';expected:RoleRequest[];actual:Partial<Record<NaturalRole,number>>;issues:string[];visualRecognition:'not-assessed';placements?:{role:NaturalRole;chosen:{x:number;y:number;width:number;height:number};baseline:{x:number;y:number;width:number;height:number};margin:number;modelVersion:number;support:number;contactPoints:Pt[]}[];physical?:{role:NaturalRole;rule:string;points:Pt[];pass:boolean}[];attributes?:{role:NaturalRole;component:string;expectedColor:string;matched:boolean}[];bridgeSpans?:BridgeSpan[];relationGraph?:PhysicalEvidence[]};
export type NaturalLandscape={direction:VectorDrawingDirection;layers:Layer[];fidelity:NaturalFidelity;aspect:number};
const roleRx:Record<Exclude<NaturalRole,'sky'|'land'>,RegExp>={
 river:/\b(?:river|rivers|stream|streams)\b|নদী|नदी/iu,
 sea:/\b(?:sea|ocean|inlet|coast(?:al)? water)\b|সমুদ্র|সাগর|समुद्र|सागर/iu,
 lake:/\b(?:lake|pond|lakes|ponds)\b|হ্রদ|পুকুর|झील|तालाब/iu,
 mountain:/\b(?:mountains?|hills?|ridges?|mountainous)\b|পাহাড়|পর্বত|पहाड़|पर्वत|पहाड़ी/iu,
 sun:/\b(?:sun|solar disc)\b|সূর্য(?!াস্ত|োদয়)|सूरज|सूर्य(?!ास्त|ोदय)/iu,
 cloud:/\b(?:clouds?|cumulus)\b|মেঘ|बादल/iu,
 bridge:/\b(?:bridges?|footbridges?)\b|সেতু|ব্রিজ|पुल/iu,
 house:/\b(?:houses?|cottages?|huts?|homes?|cabins?)\b|বাড়ি|ঘর|मकान|घर|झोपड़ी/iu,
 tree:/\b(?:trees?|pines?|evergreens?|forest)\b|গাছ|পাইন|पेड़|चीड़/iu,
 plant:/\b(?:shrubs?|grasses?|reeds?|vegetation|plants?|bushes?)\b|ঝোপ|ঘাস|গাছপালা|झाड़ी|घास|वनस्पति/iu,
 rock:/\b(?:rocks?|rocky banks?|boulders?)\b|পাথর|শিলা|चट्टान|पत्थर/iu,
 boat:/\b(?:boats?|sailboats?|fishing vessels?)\b|নৌকা|নাও|नाव|नौका/iu,
 lighthouse:/\b(?:lighthouses?)\b|বাতিঘর|प्रकाशस्तंभ|लाइटहाउस/iu,
};
const sceneWords=/\b(?:landscape|village|countryside|settlement|coastal|shoreline|riverbank|countryside|scenery|headland)\b|গ্রাম|দৃশ্য|তীর|गाँव|गांव|परिदृश्य|तट/iu;
const plural=(role:NaturalRole,clause:string)=>({
 mountain:/mountains|hills|ranges|silhouettes|multiple|layered|পাহাড়|पहाड़/iu.test(clause)?3:1,
 cloud:/clouds|cumulus|মেঘ|बादल/iu.test(clause)?2:1,
 house:/cottages|houses|cluster|huts|homes|বাড়ি|मकान/iu.test(clause)?3:1,
 tree:/dense|forest|towering|trees|pines|evergreens|গাছ|पेड़/iu.test(clause)?(/dense|forest|towering|ঘন|घने/iu.test(clause)?7:4):1,
 plant:/shrubs|reeds|grasses|vegetation|ঝোপ|ঘাস|झाड़ी|घास/iu.test(clause)?8:3,rock:4,boat:/boats|নৌকা|नाव/iu.test(clause)?2:1,
 } as Partial<Record<NaturalRole,number>>)[role]??1;
const numbers:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,'এক':1,'একটি':1,'দুই':2,'দুটি':2,'দুইটি':2,'তিন':3,'তিনটি':3,'চার':4,'চারটি':4,'পাঁচ':5,'পাঁচটি':5,'একটা':1,'দুটো':2,'एक':1,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'छह':6,'सात':7,'आठ':8};
const normDigits=(s:string)=>s.replace(/[০-৯०-९]/gu,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x09e6?0x09e6:0x0966)));
const directionRx=[{side:'both' as const,rx:/both sides|both banks|দুই তীর|দুই পাশে|दोनों किनार/giu},{side:'left' as const,rx:/upper[- ]left|middle[- ]left|to the left|left bank|left side|on the left|left shore|বাম|বাঁ|बाएँ|बाईं|बाएं/giu},{side:'right' as const,rx:/upper[- ]right|middle[- ]right|to the right|right bank|right side|on the right|right shore|ডান|दाएँ|दाईं|दाएं|दाहिन/giu}];
const countDetail=(r:RoleRequest)=>r.count+(r.side==='center'?0:2)+(/layered|overlapping|turquoise|crimson|evergreen|dense|suspension|silhouette|golden|left bank|right bank/i.test(r.clause)?3:0);
function requests(prompt:string):RoleRequest[]{
 const clauses=prompt.split(/[.!?।;\n]+/u).map(s=>s.trim()).filter(Boolean);
 const found:RoleRequest[]=[];
 for(const role of Object.keys(roleRx) as Array<keyof typeof roleRx>){
  let request:RoleRequest|undefined;
  for(const clause of clauses){
   const m=roleRx[role].exec(clause);if(!m||m.index===undefined)continue;
   // Exclude adjectival mentions (a riverbank is not another river).
   const before=normDigits(clause.slice(Math.max(0,m.index-80),m.index));
   const countHit=before.match(/(?:^|[^\p{L}\p{N}])([\p{L}\p{M}\p{N}]+)\s+(?:(?:small|modest|large|wooden|fishing|tall|evergreen|pine|blue|red|whitewashed|stone|narrow|নতুন|ছোট|বড়|छोटे|छोटी|बड़े|हरे|सफेद)\s+){0,4}$/iu);
   const token=countHit?.[1]?.toLowerCase()??'';
   const exact=numbers[token]??(/^\d+$/.test(token)?Number(token):0);
   const explicitCount=exact>0;
   let side:Side='center',dist=Infinity;
   for(const {side:s,rx} of directionRx){
     for(const hit of clause.matchAll(rx)){
       const gap=Math.abs((hit.index??0)-m.index);
       const hi=hit.index??0,segStart=clause.lastIndexOf(',',hi)+1,segStop=clause.indexOf(',',hi),segEnd=segStop<0?clause.length:segStop;
       const owners=Object.entries(roleRx).flatMap(([key,rx])=>[...clause.matchAll(new RegExp(rx.source,'giu'))].map(n=>({key,at:n.index??0})));const local=owners.filter(o=>o.at>=segStart&&o.at<segEnd);
       const owner=(local.length?local:owners).sort((a,b)=>Math.abs(a.at-hi)-Math.abs(b.at-hi))[0];
       if(gap<dist&&gap<100&&owner?.key===role){dist=gap;side=s;}
     }
   }
   const candidate={role,count:explicitCount?exact:plural(role,clause),explicitCount,side,clause};
   // Repeated mentions identify the same role, not additional objects.
   if(!request||explicitCount&&!request.explicitCount||(!request.explicitCount&&!explicitCount&&(countDetail(candidate)>countDetail(request)||candidate.side!=='center'&&request.side==='center')))request=candidate;
  }
  if(request)found.push(request);
 }
 return found;
}
const mix=(a:string,b:string,k:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
const colors:Record<string,string>={'slate-blue':'#46627b','crimson-red':'#b33b49','deep-blue':'#396c8c','coral-red':'#d9685d','blue-green':'#527f76','peach-orange':'#efad81',turquoise:'#57b3b0',teal:'#4d8b8a',navy:'#22344d',indigo:'#263854',crimson:'#b33b49',coral:'#d9685d',slate:'#46627b',cream:'#f7e7bd',golden:'#f7cb76',amber:'#eab05d',ivory:'#f7f0db',orange:'#ec9a62',peach:'#efad81',blue:'#47799a',green:'#5d8d70',white:'#e9e4d3',red:'#b84b4d',terracotta:'#bc6b51',brown:'#80634d','নীল':'#47799a','লাল':'#b84b4d','সবুজ':'#5d8d70','সোনালি':'#f7cb76','সাদা':'#e9e4d3','नीला':'#47799a','नीली':'#47799a','नीले':'#47799a','लाल':'#b84b4d','हरा':'#5d8d70','सुनहरा':'#f7cb76','सफेद':'#e9e4d3'};
function colorNear(clause:string,words:RegExp,fallback:string){
 const roles=[...clause.matchAll(new RegExp(words.source,'giu'))];
 const hits=roles.flatMap(m=>Object.entries(colors).flatMap(([word,c])=>{
  const pattern=new RegExp('(^|[^\\p{L}\\p{N}])'+word+'(?=$|[^\\p{L}\\p{N}])','giu');
  return [...clause.matchAll(pattern)].flatMap(v=>{
   const at=(v.index??0)+v[1].length,end=at+word.length,gap=(m.index??0)-end;
   return gap>=0&&gap<32?[{c,d:gap-word.length*.1}]:[];
  });
 })).sort((a,b)=>a.d-b.d);
 return hits[0]?.c??fallback;
}
function sceneAssetName(role:NaturalRole,i:number){return role==='sky'?'Background Sky':role.charAt(0).toUpperCase()+role.slice(1)+' '+i;}
const dims=(x:number)=>Math.max(0,Math.min(1,x));
function cabin(d:D,name:string,x:number,y:number,w:number,h:number,wall:string,roof:string,window:string,lightRight=false):VectorPath[]{
 const q=(a:number,b:number):Pt=>[x+w*a,y+h*b];
 const poly=(label:string,pts:Pt[],c:string)=>d.poly(name+' / '+label,pts.map(z=>q(...z)),c);
 const r=(label:string,a:number,b:number,ww:number,hh:number,c:string)=>d.rect(name+' / '+label,x+a*w,y+b*h,w*ww,h*hh,0,c);
 const shade=mix(wall,lightRight?'#f5ead2':'#22344d',.28),rim=mix(roof,lightRight?'#f5c2a0':'#442f38',.28);
 return [{...d.ellipse(name+' / ground contact shadow',x+w*.53+(lightRight?-1:1)*w*.08,y+h*.99,w*.46,h*.038,'#263446'),appearance:{opacity:.22}},poly('front wall',[[.05,.4],[.38,.12],[.72,.4],[.72,.97],[.05,.97]],wall),poly('side wall',[[.72,.4],[.96,.30],[.96,.86],[.72,.97]],shade),
 poly('front pitched roof',[[0,.40],[.38,.04],[.79,.40],[.72,.43],[.38,.15],[.05,.45]],roof),
 poly('side roof',[[.38,.04],[.64,0],[1,.30],[.79,.40]],rim),
 r('door',.30,.64,.17,.33,mix(wall,'#293d4a',.58)),r('window left',.12,.49,.13,.19,window),r('window right',.54,.49,.13,.19,window),
 poly('side window',[[.79,.47],[.9,.43],[.9,.61],[.79,.64]],window),
 ...[.185,.605].flatMap(a=>[d.line(name+' / window mullion', [q(a,.49),q(a,.68)],shade,.0024),d.line(name+' / window crossbar',[q(a-.065,.58),q(a+.065,.58)],shade,.0024)]),
 poly('stone footing',[[.04,.95],[.73,.95],[.96,.85],[.96,.89],[.73,1],[.04,1]],shade)];
}
function lighthouse(d:D,name:string,x:number,y:number,w:number,h:number,red:string):VectorPath[]{
 const q=(a:number,b:number):Pt=>[x+a*w,y+b*h];
 const poly=(n:string,pts:Pt[],c:string)=>d.poly(name+' / '+n,pts.map(z=>q(...z)),c);
 const white='#f1e9d6',shadow='#b8b0a4',dark='#294352';
 return [{...d.ellipse(name+' / rock contact shadow',x+w*.54,y+h*.985,w*.39,h*.035,'#263446'),appearance:{opacity:.22}},poly('tower silhouette',[[.27,.98],[.37,.20],[.65,.20],[.75,.98]],white),
 poly('tower shaded side',[[.56,.20],[.65,.20],[.75,.98],[.59,.98]],shadow),
 poly('lower red stripe',[[.30,.69],[.72,.69],[.74,.83],[.28,.83]],red),
 poly('upper red stripe',[[.34,.39],[.68,.39],[.70,.53],[.32,.53]],red),
 poly('lantern room glass',[[.29,.07],[.73,.07],[.73,.20],[.29,.20]],'#f8d88e'),
 poly('lantern roof',[[.21,.08],[.51,0],[.81,.08]],red),
 poly('walkway',[[.22,.20],[.80,.20],[.80,.23],[.22,.23]],dark),
 d.line(name+' / lantern mullion left',[q(.40,.08),q(.40,.20)],dark,.0025),
 d.line(name+' / lantern mullion right',[q(.61,.08),q(.61,.20)],dark,.0025),
 poly('entry door',[[.43,.85],[.56,.85],[.56,.98],[.43,.98]],dark)];
}
function boat(d:D,name:string,x:number,y:number,w:number,h:number,wood:string):VectorPath[]{
 const q=(a:number,b:number):Pt=>[x+a*w,y+b*h];
 return [d.blob(name+' / hull',[q(0,.58),q(.24,.74),q(.72,.72),q(1,.49),q(.88,.86),q(.29,.98),q(.13,.83)],wood,'none',0,.55),
 d.blob(name+' / hull shadow',[q(.15,.80),q(.44,.88),q(.91,.67),q(.86,.88),q(.31,.98)],mix(wood,'#24364a',.4),'none',0,.55),
 d.poly(name+' / seating plank',[q(.26,.61),q(.70,.60),q(.76,.67),q(.31,.69)],'#e5c8a0'),
 d.line(name+' / mast',[q(.52,.64),q(.51,.12)],'#5d5445',.003),
 d.line(name+' / rigging',[q(.51,.12),q(.87,.51)],'#ded6ba',.0014),
 d.line(name+' / gunwale',[q(.08,.67),q(.44,.76),q(.91,.57)],'#d6aa76',.003)];
}
function cloudMass(d:D,name:string,x:number,y:number,w:number,h:number,fill:string,rim:string):VectorPath[]{
 const q=(a:number,b:number):Pt=>[x+a*w,y+b*h];
 const outline:Pt[]=[[.03,.71],[.01,.58],[.08,.45],[.19,.43],[.22,.24],[.31,.12],[.42,.18],[.48,.05],[.59,0],[.70,.10],[.76,.28],[.86,.30],[.96,.43],[.99,.60],[.94,.75],[.85,.79],[.71,.79],[.60,.83],[.43,.78],[.31,.84],[.16,.79]];
 const body=outline.map(z=>q(...z));
 const edge=outline.map(([a,b])=>q(.5+(a-.5)*1.018,.5+(b-.5)*1.025));
 const shade:Pt[]=[[.03,.69],[.18,.65],[.36,.69],[.54,.63],[.70,.66],[.88,.61],[.97,.63],[.94,.75],[.85,.79],[.71,.79],[.60,.83],[.43,.78],[.31,.84],[.16,.79]];
 return [d.blob(name+' / ivory scalloped contour',edge,rim,'none',0,.85),d.blob(name+' / rounded cumulus body',body,fill,'none',0,.85),
 d.blob(name+' / soft underside',shade.map(z=>q(...z)),mix(fill,'#4c7482',.24),'none',0,.65),
 {...d.blob(name+' / illuminated lobe',[q(.19,.43),q(.23,.23),q(.31,.13),q(.41,.20),q(.40,.33),q(.29,.41)],mix(fill,rim,.28),'none',0,.75),appearance:{opacity:.65}}];
}
const contourSamples=new WeakMap<VectorPath,Pt[]>();
function inside(path:VectorPath,x:number,y:number){
 if(!path.closed)return false;
 let points=contourSamples.get(path);
 if(!points){points=[];
 for(let i=0;i<path.nodes.length;i++){
  const a=path.nodes[i],b=path.nodes[(i+1)%path.nodes.length],c=a.out??[a.x,a.y],d=b.in??[b.x,b.y];
  for(let j=0;j<12;j++){const t=j/12,u=1-t;points.push([(u*u*u*a.x+3*u*u*t*c[0]+3*u*t*t*d[0]+t*t*t*b.x)/1000,(u*u*u*a.y+3*u*u*t*c[1]+3*u*t*t*d[1]+t*t*t*b.y)/1000]);}
 }contourSamples.set(path,points);}
 let hit=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
 const a=points[i],b=points[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])hit=!hit;
 }return hit;
}
/** Native independent asset construction from role, count, side and local
 * modifiers. Produces a coherent scene only for the bounded environmental
 * vocabulary; human semantic recognition is deliberately not self-certified. */
export function planNaturalLandscape(prompt:string,aspect=1):NaturalLandscape|null{
 if(!prompt||prompt.length>4000||!sceneWords.test(prompt))return null;
 const req=requests(prompt),get=(r:NaturalRole)=>req.find(x=>x.role===r),has=(r:NaturalRole)=>!!get(r);
 const water=has('river')?'river':has('sea')?'sea':has('lake')?'lake':undefined;
 if(!water||req.length<4||!req.some(x=>['mountain','bridge','lighthouse','boat','cloud'].includes(x.role)))return null;
 const issues:string[]=[];
 if(req.some(r=>r.count<1||r.count>10))issues.push('Requested count exceeds safe independent scene budget.');
 if(req.filter(r=>['river','sea','lake'].includes(r.role)).length>1)issues.push('Multiple separate waterways not resolved.');
 if(/\b(?:person|people|farmer|fisherman|woman|man|child|dog|horse|car|truck|train|observatory|telescope|airplane|aircraft|astronaut|cosmonaut)\b|মানুষ|কৃষক|মহিলা|शख्स|व्यक्ति|किसान/iu.test(prompt))issues.push('Named non-environment foreground subject requires its own semantic composition.');
 if(issues.length)return {direction:{version:1,title:'Natural landscape incomplete',commands:[]},layers:[],aspect,fidelity:{status:'partial',expected:req,actual:{},issues,visualRecognition:'not-assessed'}};
 const attributes:NonNullable<NaturalFidelity['attributes']>=[];
 const d=D.absolute(),layers:Layer[]=[],actual:Partial<Record<NaturalRole,number>>={};
 const physical:NonNullable<NaturalFidelity['physical']>=[];
 const relationGraph:PhysicalEvidence[]=[];
 const placements:NonNullable<NaturalFidelity['placements']>=[], occupied:{x:number;y:number;width:number;height:number;role:NaturalRole}[]=[];
 const add=(role:NaturalRole,paths:VectorPath[])=>{
 const ordinal=(actual[role]??0)+1;actual[role]=ordinal;const id='natural-'+role+'-'+ordinal;
 if(!paths.length){issues.push('Missing '+role);return;}
 // Give each physical object stable separate editable identity and all its own paths.
 const name=sceneAssetName(role,ordinal);
 layers.push({role,id,name,depth:layers.length,paths:paths.map((p,i)=>({...p,name:name+' / '+p.name,pathId:id+'-'+i}))});
 };
 const surfaceLayer=(x:number,y:number)=>{
  for(const l of [...layers].reverse())if(['land','river','sea','lake'].includes(l.role)&&l.paths.some(p=>p.closed&&inside(p,x,y)))return l;
  return undefined;
 };const surface=(x:number,y:number)=>surfaceLayer(x,y)?.role;
 const contactPoints=(role:NaturalRole,x:number,y:number,w:number,h:number):Pt[]=>{
  const [lo,hi]=role==='tree'?[.47,.53]:role==='lighthouse'?[.31,.69]:role==='boat'?[.28,.83]:[.08,.91]; const f=Array.from({length:17},(_,i)=>lo+(hi-lo)*i/16);
  return f.map(t=>[x+w*t,y+h*(role==='boat'?.86:1)+.002]);
 };
 const place=(role:NaturalRole,x:number,y:number,w:number,h:number,side:Side)=>{
   const candidates:RelationCandidate<NaturalPlacementCandidate>[]=[];
   const ground=role==='house'||role==='lighthouse'||role==='tree',waterRole=role==='boat';
   const localOffsets=[[0,0,1],[-.055,.025,.92],[.055,.025,.92],[0,.06,1.06],[-.085,-.025,.82],[.085,-.025,.82],[0,-.045,.84],[0,.09,.92],[.11,.03,.85],[-.11,.03,.85],[0,-.08,.82],[.16,.08,.82],[-.16,.08,.82],[.10,.15,.82],[-.10,.15,.82],[0,.16,.75],[.16,-.03,.7],[-.16,-.03,.7],[0,.17,.65],[.07,.16,.65],[-.07,.16,.65],[0,.23,.65],[.10,.20,.65],[-.1,.20,.65]];
   const consider=(offsets:number[][])=>{
   for(const [dx,dy,k] of offsets){
     const xx=x+dx,yy=y+dy,ww=w*k,hh=h*k,cx=xx+ww/2;
     if(xx<.005||yy<.005||xx+ww>.995||yy+hh>.995)continue;
     const cue=side==='left'?Math.max(0,1-cx/.5):side==='right'?Math.max(0,(cx-.5)/.5):1;
     if((side==='left'&&cx>.5)||(side==='right'&&cx<.5))continue;
     const feet=contactPoints(role,xx,yy,ww,hh).map(([px,py])=>surface(px,py));
     const support=ground?feet.filter(r=>r==='land').length/feet.length:waterRole?feet.filter(r=>r==='river'||r==='sea'||r==='lake').length/feet.length:1;
     if((ground||waterRole)&&support!==1)continue;
     let overlap=0;for(const o of occupied){
       if(ground&&o.role==='cloud'||!ground&&!waterRole&&['house','lighthouse','tree','boat'].includes(o.role))continue;
       // Screen overlap is harmless only if contact footprints remain distinct; foreground ordering follows contact depth.
       if(role==='tree'&&o.role==='house'&&yy+hh>o.y+o.height-.025&&Math.max(0,Math.min(xx+ww,o.x+o.width)-Math.max(xx,o.x))>Math.min(ww,o.width)*.22){overlap=1;continue;}
       if(ground&&['tree','house','lighthouse'].includes(o.role)&&Math.abs(yy+hh-o.y-o.height)<.03&&Math.abs(cx-o.x-o.width/2)<(ww+o.width)*.38){overlap=1;continue;}
       const area=Math.max(0,Math.min(xx+ww,o.x+o.width)-Math.max(xx,o.x))*Math.max(0,Math.min(yy+hh,o.y+o.height)-Math.max(yy,o.y));
       overlap=Math.max(overlap,area/Math.max(.00001,ww*hh));
     }
     const clearance=Math.max(0,1-overlap),depthScale=Math.max(0,1-Math.abs(k-(1+dy*.8))*2.4),margin=Math.min(1,Math.min(xx,yy,1-xx-ww,1-yy-hh)/.07);
     if(overlap>(role==='cloud'?.55:role==='tree'?.62:.38))continue;
     const value:NaturalPlacementCandidate={x:xx,y:yy,width:ww,height:hh,eligible:true,features:[support,cue,clearance,depthScale,margin]};
     const targets=ground||waterRole?[...new Set(contactPoints(role,xx,yy,ww,hh).map(([px,py])=>surfaceLayer(px,py)?.id).filter((id):id is string=>!!id))]:['natural-sky-1'];
     candidates.push({value,evidence:{subject:'natural-'+role+'-'+((actual[role]??0)+1),targets,kind:ground?'supported-by':waterRole?'on-water':'inside',features:[support,1,1,depthScale,Math.min(clearance,.75+.25*margin),cue]}});
   }
   };
   consider(localOffsets);
   // Crowded banks need a second, bounded search. Keep the original
   // requested side, full footing support and overlap/clearance rules;
   // search actual available land rather than dropping a named tree.
   // Run only if the normal local candidate set has no eligible winner.
   let ranked=rankPhysicalRelations(candidates);
   if(!ranked&&role==='tree'){
     const alternatives:number[][]=[];
     for(const k of [.85,.75,.65,.55,.45]){
       for(let cx=.06;cx<=.94;cx+=.035){
         for(let foot=.57;foot<=.94;foot+=.035){
           alternatives.push([cx-w*k/2-x,foot-h*k-y,k]);
         }
       }
     }
     consider(alternatives);
     ranked=rankPhysicalRelations(candidates);
   }
   if(!ranked){issues.push('No grounded, separated placement for '+role);return null;}
   const chosen=ranked.selected.value; relationGraph.push(ranked.selected.evidence);
   const rect=(v:NaturalPlacementCandidate)=>({x:v.x,y:v.y,width:v.width,height:v.height});
   placements.push({role,chosen:rect(chosen),baseline:rect(ranked.baseline.value),margin:ranked.margin,modelVersion:ranked.modelVersion,support:chosen.features[0],contactPoints:ground||waterRole?contactPoints(role,chosen.x,chosen.y,chosen.width,chosen.height):[]});
   if(ground||waterRole)physical.push({role,rule:waterRole?'All sampled hull points intersect visible water':'All sampled footing points rest on visible land',points:contactPoints(role,chosen.x,chosen.y,chosen.width,chosen.height),pass:chosen.features[0]===1});
   occupied.push({...rect(chosen),role});
   return chosen;
 };
 const dusk=/sunset|sunrise|dawn|dusk|evening|শন্ধ্যা|সন্ধ্যা|সূর্যাস্ত|সূর্যোদয়|शाम|सूर्यास्त|सूर्योदय/iu.test(prompt);
 const sky=dusk?'#efb080':'#b6d9df',dark='#263b51',bank=dusk?'#43666c':'#6b8f72';
 const skyPath=d.rect('sky plane',0,0,1,1,0,sky);skyPath.gradient={kind:'linear',angle:90,stops:[{offset:0,color:dusk?'#e99b70':'#91c3d4'},{offset:.62,color:sky},{offset:1,color:dusk?'#f6d4a7':'#e4e9d4'}]};add('sky',[skyPath]);
 const sun=get('sun'),lightRight=sun?.side==='right';
 if(sun){const size=/enormous|large|giant|massive|বিশাল|विशाल/i.test(sun.clause)?.20:.115;
 const cx=sun.side==='right'?.78:sun.side==='left'?.22:.46;
 for(let i=0;i<sun.count;i++){const q=place('sun',cx+i*.12-size/aspect,.225-size,size*2/aspect,size*2,sun.side);if(q)add('sun',[d.ellipse('circular sun',q.x+q.width/2,q.y+q.height/2,q.width/2,q.height/2,colorNear(sun.clause,roleRx.sun,'#f7e7bd'))]);}}
 const clouds=get('cloud');
 if(clouds){const c=/turquoise|teal|ফিরোজা/i.test(clouds.clause)?'#87c7c4':'#f1ebde',side=clouds.side==='left'?0:clouds.side==='right'?1:sun?.side==='right'?0:1;
 for(let i=0;i<clouds.count;i++){const w=(/massive|large|cumulus/i.test(clouds.clause)?.33:.26)*(i%2?.75:1),h=(/massive|large|cumulus/i.test(clouds.clause)?.25:.17)*(i%2?.75:1);const x=side?.63+i*.12:.04+i*.15;const q=place('cloud',x,.045+i*.14,w,h,side?'right':'left');if(q)add('cloud',cloudMass(d,'natural cumulus',q.x,q.y,q.width,q.height,c,'#faf2dd'));}}
 const mountains=get('mountain');
 if(mountains)for(let i=0;i<mountains.count;i++){
 const t=i/Math.max(1,mountains.count-1),c=mix('#9db9c2','#456c7a',t),peaks:Pt[]=Array.from({length:4},(_,j)=>[.08+j*.27+(i%2)*.045,.36+t*.10+(j%2?.05:0)+Math.sin((i+1)*(j+2))*0.035]);
 add('mountain',d.ridge('atmospheric ridge',peaks,.60+i*.018,c,mix(c,lightRight?'#e0e7d8':dark,.2)));
 }
 // Separate land planes and a water plane. River narrows toward the
 // valley, sea/lake opens horizontally. Water does not own either bank.
 const rightBank:Pt[]=[[.52,.61],[.72,.54],[1,.57],[1,1],[.65,1],[.57,.79]];
 const leftBank:Pt[]=[[0,.56],[.22,.52],[.45,.59],[.38,.77],[.22,1],[0,1]];
 const rolling=water==='river'?[...leftBank]:[[0,.60],[.18,.58],[.31,.65],[.20,1],[0,1]] as Pt[];
 const farRight=water==='river'?rightBank:[[.73,.58],[.86,.51],[1,.55],[1,1],[.82,1]] as Pt[];
 const bankLeft=[d.blob('left natural bank',rolling,bank,'none',0,.55),d.blob('left near bank facet',[[0,.78],[.13,.72],[.22,.82],[.18,1],[0,1]],mix(bank,dark,.25),'none',0,.48)];
 const bankRight=[d.blob('right natural bank',farRight,bank,'none',0,.55),d.blob('right near bank facet',[[.76,.74],[.9,.69],[1,.75],[1,1],[.83,1]],mix(bank,dark,.28),'none',0,.55)];
 add('land',[d.rect('continuous distant terrain under water',0,.54,1,.46,0,mix(bank,dark,.12))]);
 const wc=colorNear(get(water)!.clause,roleRx[water],water==='river'?'#57b3b0':'#47799a');
 const channel:Pt[]=water==='river'?[[.46,.54],[.51,.54],[.56,.62],[.53,.70],[.65,.79],[.78,1],[.18,1],[.33,.85],[.43,.74],[.47,.64]]:[[0,.62],[.22,.60],[.5,.62],[.75,.59],[1,.61],[1,1],[0,1]];
 add(water,[d.blob('water body',channel,wc,'none',0,.55),
 d.blob('deep water plane',water==='river'?[[.53,.69],[.54,.75],[.70,.86],[.78,1],[.40,1],[.42,.87],[.49,.78]]:[[0,.79],[.37,.75],[.64,.80],[1,.75],[1,1],[0,1]],mix(wc,dark,.28),'none',0,.55),
 ...d.reflection('water surface ripple',.50,.76,.20,'#c7e0d5',5,4),...d.reflection('near water ripple',.48,.88,.28,'#d6e7d7',5,8)]);
 add('land',bankLeft);add('land',bankRight);
 // Foreground land remains above the water. The matching sun/bridge/
 // structures have separate slots, no precomposited background plate.
 add('land',[d.blob('left foreground rock bank',[[0,.75],[.14,.76],[.27,.86],[.25,1],[0,1]],mix(bank,dark,.42),'none',0,.52)]);
 add('land',[d.blob('right foreground rock bank',[[.76,.83],[.88,.72],[1,.70],[1,1],[.70,1]],mix(bank,dark,.42),'none',0,.52)]);
 const trees=get('tree'),houses=get('house');
 const houseSide=houses?.side==='left'?'left':'right',houseX=houseSide==='left'?.19:.81;
 if(houses){
 const wall=/whitewash/i.test(houses.clause)?'#f1e9da':colorNear(houses.clause,/walls?|দেয়াল|दीवार/iu,/slate/i.test(houses.clause)?'#46627b':'#dfcfb2');
 const roof=colorNear(houses.clause,/roofs?|ছাদ|छत/iu,/crimson/i.test(houses.clause)?'#b33b49':'#b66a55');
 const win=/glow|golden|amber|সোনালি|सुनहरा/i.test(houses.clause)?'#f7ce74':'#5d7c83';
 for(let i=0;i<houses.count;i++){const row=Math.floor(i/3),col=i%3,w=(.105+col*.012)/Math.max(1,aspect*.7),ht=.14+col*.012;
 const x=houseX+(col-1)*.105-w/2+(row%2?.045:0),y=.47+col*.045+row*.12;
 const q=place('house',x,y,w,ht,houseSide);if(q)add('house',cabin(d,'cottage',q.x,q.y,q.width,q.height,wall,roof,win,lightRight));}}
 if(trees){
 const pine=/pine|evergreen|পাইন|चीड़/i.test(trees.clause),side=trees.side==='left'?'left':trees.side==='right'?'right':houseSide;
 for(let i=0;i<trees.count;i++){
 const isLeft=trees.side==='left'||trees.side!=='right'&&(trees.side==='both'||trees.side==='center')&&(i%2===0?side==='left':side!=='left'),x=isLeft?.06+(i%3)*.07:.71+(i%4)*.075;
 const by=.61+(i%3)*.035,ht=.20+(i%4)*.052,c=mix('#315d5c',dark,(i%3)*.14);
 const q=place('tree',x-ht*.22,by-ht,ht*.44,ht,isLeft?'left':'right');if(q)add('tree',pine?d.pine('evergreen trunk and branches',q.x+q.width/2,q.y+q.height,q.height,c,'#547e73'):d.roundTree('tree trunk and canopy',q.x+q.width/2,q.y+q.height,q.height,c,'#638c74'));
 }}
 const lh=get('lighthouse');
 if(lh)for(let i=0;i<lh.count;i++){const x=lh.side==='left'?.08+i*.08:.88-i*.08;const q=place('lighthouse',x,.33,.075/Math.max(1,aspect*.7),.28,lh.side);if(q)add('lighthouse',lighthouse(d,'coastal lighthouse',q.x,q.y,q.width,q.height,'#b44a49'));}
 const bridgeSpans:BridgeSpan[]=[];
 const br=get('bridge');
 if(br)for(let i=0;i<br.count;i++){
  const crossing=chooseBridgeSpan(surfaceLayer,br.side,/long|slender|বিশাল|लंबा/iu.test(br.clause),bridgeSpans);
  if(!crossing){issues.push('No continuous water crossing with nearby opposing grounded banks for bridge');continue;}
  bridgeSpans.push(crossing); relationGraph.push({subject:'natural-bridge-'+((actual.bridge??0)+1),targets:[crossing.leftBank,crossing.rightBank],kind:'crosses',features:[1,crossing.coverage,1,1,1,1]});
  const kind:BridgeMaterial=/suspension|cables?|ঝুলন্ত|लटक|झूला/iu.test(br.clause)?'suspension':/wood|timber|কাঠ|लकड़ी/iu.test(br.clause)?'timber':'stone';
  // Physical contact check includes all four footing samples and
  // meaningful continuous water coverage, not only one crossing pixel.
  physical.push({role:'bridge',rule:'Both abutments grounded; continuous visible water spans at least 56% of deck',points:[...crossing.bankPoints,...crossing.deckSamples.filter(([x])=>x>crossing.waterLeft+.005&&x<crossing.waterRight-.005),...crossing.footingPoints],pass:true});
  add('bridge',drawGroundedBridge(d,'bridge span',crossing,colorNear(br.clause,roleRx.bridge,kind==='stone'?'#6b7378':kind==='timber'?'#8f6b4b':'#263b51'),kind,lightRight));
 }
 const boats=get('boat');
 if(boats)for(let i=0;i<boats.count;i++){const x=water==='river'?.45:boats.side==='right'?.60:boats.side==='left'?.30:.42;const q=place('boat',x+i*(water==='river'?.025:.12),.70+(i%2)*.11,.115,.09,boats.side);if(q)add('boat',boat(d,'wooden fishing boat',q.x,q.y,q.width,q.height,'#9b7152'));}
 const rock=get('rock');
 if(rock)for(let i=0;i<rock.count;i++){const side=i%2===0?0:1,x=side?.81+(i%3)*.052:.04+(i%3)*.056,y=.83+(i%3)*.04,w=.095,h=.085,c=colorNear(rock.clause,roleRx.rock,'#263854');
 const q=(a:number,b:number):Pt=>[x+a*w,y+b*h];add('rock',[d.poly('irregular stone',[q(0,.75),q(.22,.14),q(.65,0),q(1,.42),q(.86,1),q(.20,1)],c),d.poly('lit rock facet',[q(.22,.14),q(.65,0),q(.70,.52),q(.28,.64)],mix(c,'#b0b5b5',.22))]);}
 const plants=get('plant');
 if(plants)for(let i=0;i<plants.count;i++){const side=i%2===0?0:1,x=side?.85+(i%3)*.05:.06+(i%3)*.07,y=.91+(i%2)*.07,h=.095+(i%3)*.02,c=/coral|crimson|red|লাল|लाल/i.test(plants.clause)?'#d9685d':'#77936c';
 if(i%3===0&&/shrub|vegetation|ঝোপ|झाड़ी/i.test(plants.clause))add('plant',[d.blob('low shrub mound',[[x-.045,y],[x-.035,y-.045],[x,y-.065],[x+.038,y-.04],[x+.05,y]],'#477e70','none',0,.8),d.blob('shrub foliage highlight',[[x-.02,y-.03],[x,y-.05],[x+.02,y-.032],[x,y-.018]],'#6c9890','none',0,.7)]);else add('plant',d.reedClump(i%2?'slender reed clump':'wild grass tuft',x,y,h,c,mix(c,dark,.35),i+3,i%2?7:10));}
 const expected:RoleRequest[]=[{role:'sky',count:1,explicitCount:false,side:'center',clause:'independent scene sky'},{role:'land',count:5,explicitCount:false,side:'both',clause:'separate ground and bank planes'},...req];
 for(const r of expected)if(actual[r.role]!==r.count)issues.push('Missing or extra '+r.role+' count: expected '+r.count+', actual '+(actual[r.role]??0));
 for(const layer of layers){
 const foot=generatedArtworkFootprint({title:layer.name,paths:layer.paths});
 if(!foot||foot.maxX-foot.minX<4||foot.maxY-foot.minY<4)issues.push('Missing visible geometry: '+layer.name);
 }
 for(const role of ['house','bridge','boat','lighthouse'] as const){
 const wanted:Record<string,RegExp[]>={house:[/roof/i,/wall/i,/window/i,/door/i],bridge:[/deck/i,/pillar/i,/cable|arch|timber/i,/abutment/i],boat:[/hull/i,/mast/i,/seating/i],lighthouse:[/tower/i,/lantern room/i,/entry door/i]};
 for(const l of layers.filter(x=>x.role===role))if(wanted[role].some(rx=>!l.paths.some(p=>rx.test(p.name))))issues.push('Missing functional component: '+l.name);
 }
 for(const r of req){
   const matching=layers.filter(l=>l.role===r.role);
   if(r.side!=='center'&&r.side!=='both'&&['sun','cloud','house','boat','lighthouse','bridge'].includes(r.role)){
     for(const l of matching){
       const f=generatedArtworkFootprint({title:l.name,paths:l.paths});if(!f)continue;
       const center=(f.minX+f.maxX)/2000;
       if(r.side==='left'&&center>.54||r.side==='right'&&center<.46)issues.push('Explicit side relation missed: '+l.name);
     }
   }
 }
 const checkColor=(role:NaturalRole,component:string,rx:RegExp,c:string)=>{
  const owned=layers.filter(l=>l.role===role).flatMap(l=>l.paths.filter(p=>rx.test(p.name)));
  const matched=owned.length>0&&owned.every(p=>p.fill===c||p.stroke===c);
  attributes.push({role,component,expectedColor:c,matched});if(!matched)issues.push('Required '+component+' paint missing: '+role);
 };
 if(houses){
 const wall=/whitewash/i.test(houses.clause)?'#f1e9da':colorNear(houses.clause,/walls?|দেয়াল|दीवार/iu,/slate/i.test(houses.clause)?'#46627b':'#dfcfb2');
 const roof=colorNear(houses.clause,/roofs?|ছাদ|छत/iu,/crimson/i.test(houses.clause)?'#b33b49':'#b66a55');
 checkColor('house','front wall',/front wall$/,wall);checkColor('house','front roof',/front pitched roof$/,roof);
 if(/glow|golden|amber|সোনালি|सुनहरा/i.test(houses.clause))checkColor('house','glowing window',/window left$|window right$/,'#f7ce74');
 }
 checkColor(water,'water body',/water body$/,wc);
 if(lh)checkColor('lighthouse','red stripes',/red stripe$/,'#b44a49');
 if(sun)checkColor('sun','disc',/circular sun$/,colorNear(sun.clause,roleRx.sun,'#f7e7bd'));
 if(placements.some(p=>['house','tree','lighthouse','boat'].includes(p.role)&&p.support!==1))issues.push('Ground/water support criterion missed.');
 // Paint physical objects far to near by their actual contact plane. Never use object type as depth.
 const depthRoles=['house','tree','lighthouse','boat'];
 const indices=layers.flatMap((l,i)=>depthRoles.includes(l.role)?[i]:[]);
 const feet=(l:Layer)=>placements.filter(p=>p.role===l.role)[Number(l.id.split('-').at(-1))-1]?.chosen;
 const sorted=indices.map(i=>layers[i]).sort((a,b)=>{const x=feet(a),y=feet(b);return (x?x.y+x.height:0)-(y?y.y+y.height:0);});
 indices.forEach((idx,i)=>{layers[idx]=sorted[i]}); layers.forEach((l,i)=>l.depth=i);
 const paths=layers.flatMap(l=>l.paths);
 const groups=layers.filter(l=>l.paths.length>1).map(l=>({id:l.id,name:l.name,members:l.paths.map(p=>p.pathId!)}));
 const safeGroups=groups.length>20?[...groups.slice(0,19),{id:'natural-more',name:'Other independent scene paths',members:groups.slice(19).flatMap(g=>g.members)}]:groups;
 const direction:VectorDrawingDirection={version:1,title:'Natural landscape',description:prompt.trim().slice(0,500),commands:paths.map(path=>({kind:'path',path})),groups:safeGroups};
 return {direction,layers,aspect,fidelity:{status:issues.length?'partial':'grounded',expected,actual,issues,visualRecognition:'not-assessed',placements,attributes,physical,bridgeSpans,relationGraph}};
}
/** Crop each asset into its own editable scene layer. Source paths stay in
 * global authored order; transform is inverse mapping of the layer box. */
export function naturalLayerGraphic(l:Layer):{graphic:VectorGraphic;slot:{x:number;y:number;width:number;height:number}}{
 const fp=generatedArtworkFootprint({title:l.name,paths:l.paths});if(!fp)throw Error('Invisible natural asset');
 const left=l.role==='sky'?0:Math.max(0,fp.minX-6),top=l.role==='sky'?0:Math.max(0,fp.minY-6),right=l.role==='sky'?1000:Math.min(1000,fp.maxX+6),bottom=l.role==='sky'?1000:Math.min(1000,fp.maxY+6);
 const w=right-left,h=bottom-top,cl=(v:number)=>Math.max(-1000,Math.min(2000,v));
 const map=(x:number,y:number):Pt=>[cl((x-left)*1000/w),cl((y-top)*1000/h)];
 const node=(n:VectorNode):VectorNode=>{const [x,y]=map(n.x,n.y);return {x:Math.max(0,Math.min(1000,x)),y:Math.max(0,Math.min(1000,y)),...(n.in?{in:map(...n.in)}:{}),...(n.out?{out:map(...n.out)}:{})}};
 const paths=l.paths.map(p=>({...p,nodes:p.nodes.map(node),width:Math.min(80,p.width*1000/Math.sqrt(w*h)),...(p.contours?{contours:p.contours.map(c=>c.map(node))}:{})}));
 return {graphic:validateVectorGraphic({title:l.name,paths,...(paths.length>1?{groups:[{id:l.id,name:l.name,members:paths.map(p=>p.pathId!)}]}:{})}),slot:{x:left/10,y:top/10,width:w/10,height:h/10}};
}
