import { mix, type DrawingLike, type Parts } from './vectorBuilderKit';
import type { VectorNode } from './vectorForge';

/** An editable, deterministic 2-D side-profile rig. The action changes limb
 * angles, joint locations, balance and contour geometry, not decorative
 * icons or an external raster. This is a bounded stylised illustration rig,
 * not unrestricted pose synthesis. */
export type HumanAction = 'walking' | 'running' | 'reaching';
export interface HumanPose { action: HumanAction; facing: 'left'|'right' }
type Pt=[number,number];
type Limb = {a:Pt;b:Pt;c:Pt};
type Rig = {hip:Pt;shoulder:Pt;head:Pt;farLeg:Limb;nearLeg:Limb;farArm:Limb;nearArm:Limb};
const plus=(p:Pt,q:Pt):Pt=>[p[0]+q[0],p[1]+q[1]];
const step=(p:Pt,len:number,angle:number):Pt=>plus(p,[len*Math.cos(angle*Math.PI/180),len*Math.sin(angle*Math.PI/180)]);
const chain=(a:Pt,upper:number,lower:number,theta:number,phi:number):Limb=>{const b=step(a,upper,theta);return {a,b,c:step(b,lower,phi)};};
const mid=(a:Pt,b:Pt,t=.5):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

/** Anatomically scaled adult (head height ~103, body ~720 units). All
 * extremities derive from fixed segment length with pose-specific angles. */
export function humanPoseRig(action:HumanAction):Rig{
 const hip:Pt=action==='running'?[450,500]:action==='reaching'?[466,518]:[474,500];
 const lean=action==='running'?24:action==='reaching'?8:5;
 const shoulder=step(hip,205,-90+lean);
 const head=step(shoulder,96,-84);
 const farHip=plus(hip,[-13,0]),nearHip=plus(hip,[17,1]);
 const farShoulder=plus(shoulder,[-17,4]),nearShoulder=plus(shoulder,[10,2]);
 if(action==='running')return {hip,shoulder,head,
  farLeg:chain(farHip,186,185,131,28),nearLeg:chain(nearHip,186,185,42,99),
  farArm:chain(farShoulder,112,115,39,-45),nearArm:chain(nearShoulder,112,115,132,34)};
 if(action==='reaching')return {hip,shoulder,head,
  farLeg:chain(farHip,183,180,98,84),nearLeg:chain(nearHip,183,180,72,85),
  farArm:chain(farShoulder,112,115,115,78),nearArm:chain(nearShoulder,112,115,-54,-69)};
 return {hip,shoulder,head,
  farLeg:chain(farHip,185,183,122,95),nearLeg:chain(nearHip,185,183,58,79),
  farArm:chain(farShoulder,112,115,48,76),nearArm:chain(nearShoulder,112,115,122,99)};
}

/** Closed variable-width contour around an oriented joint chain. The joint
 * is one continuous fabric silhouette, with a bounded miter and curved
 * cubic corner; no stacked rectangle or stick limbs. */
function contour(points:Pt[],widths:number[]):VectorNode[]{
 const edges=(sign:number):Pt[]=>points.map((p,i)=>{
  const before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
  const dx=after[0]-before[0],dy=after[1]-before[1],len=Math.hypot(dx,dy)||1;
  return [p[0]-sign*dy/len*widths[i]/2,p[1]+sign*dx/len*widths[i]/2];
 });
 const ring=[...edges(1),...edges(-1).reverse()];
 return ring.map((p,i)=>{const prev=ring[(i+ring.length-1)%ring.length],next=ring[(i+1)%ring.length];
  return {x:p[0],y:p[1],in:mid(p,prev,.22),out:mid(p,next,.22)};
 });
}

export function buildHumanPose(d:DrawingLike,pose:HumanPose):Parts{
 const r=humanPoseRig(pose.action),a=d.brief.accent;
 const skin='#bd8058',skinLight='#d89c70',skinDark='#92603f',hair='#28232b';
 const trouser='#35485a',trouserDark='#283643',shoe='#27343c',sole='#ced1c3';
 const map=(p:Pt):Pt=>[pose.facing==='left'?1000-p[0]:p[0],p[1]];
 const nodes=(ns:VectorNode[])=>ns.map(n=>{const [x,y]=map([n.x,n.y]);return {x,y,...(n.in?{in:map(n.in)}:{}),...(n.out?{out:map(n.out)}:{})};});
 const draw=(id:string,name:string,ps:Pt[],fill:string)=>d.path(id,name,nodes(ps.map(([x,y])=>({x,y}))),fill);
 const smooth=(id:string,name:string,ns:VectorNode[],fill:string)=>d.path(id,name,nodes(ns),fill);
 const tube=(id:string,name:string,ps:Pt[],w:number[],fill:string)=>smooth(id,name,contour(ps,w),fill);
 const stroke=(id:string,name:string,ps:Pt[],fill:string,width:number)=>d.stroke(id,name,nodes(ps.map(([x,y])=>({x,y}))),fill,width);
 const oval=(id:string,name:string,center:Pt,rx:number,ry:number,fill:string)=>{const [x,y]=map(center);d.oval(id,name,x-rx,y-ry,2*rx,2*ry,fill);};

 // Contact shadow follows feet rather than a decorative floating base.
 const floor=Math.max(r.farLeg.c[1],r.nearLeg.c[1])+22;
 const left=Math.min(r.farLeg.c[0],r.nearLeg.c[0])-48,right=Math.max(r.farLeg.c[0],r.nearLeg.c[0])+79;
 d.shadow(pose.facing==='left'?1000-right:left,floor-9,right-left,21);

 const leg=(id:string,l:Limb,far:boolean)=>{
  const color=far?trouserDark:trouser,shade=far?'#202c37':'#263b49';
  tube(id,'Leg '+id+' / trousers',[l.a,l.b,l.c],[79,66,42],color);
  // Seam follows actual joint chain, stops short of ankle. Fold sits across
  // the bent knee (rather than fixed horizontal decoration).
  stroke(id+'-seam','Leg '+id+' / seam',[mid(l.a,l.b,.18),mid(l.a,l.b,.78),mid(l.b,l.c,.68)],mix(color,'#b7c1bb',.22),3.2);
  const bend=mid(l.b,l.c,.12);
  draw(id+'-fold','Leg '+id+' / knee fold',[plus(l.b,[-22,-6]),plus(l.b,[22,4]),plus(bend,[14,18]),plus(bend,[-6,8])],shade);
  // Shoe toe follows travel direction; the lifted leg points slightly down.
  const foot=l.c,tilt=foot[1]<floor-80?12:0;
  smooth(id+'-shoe','Leg '+id+' / shoe',[
   {x:foot[0]-22,y:foot[1]-13,out:[foot[0]-29,foot[1]-2]},
   {x:foot[0]-25,y:foot[1]+17},
   {x:foot[0]+61,y:foot[1]+18+tilt,in:[foot[0]+40,foot[1]+22+tilt],out:[foot[0]+79,foot[1]+15+tilt]},
   {x:foot[0]+63,y:foot[1]+3+tilt,in:[foot[0]+78,foot[1]+7+tilt],out:[foot[0]+30,foot[1]-5]},
   {x:foot[0]+16,y:foot[1]-20}
  ],shoe);
  stroke(id+'-sole','Leg '+id+' / sole',[plus(foot,[-23,16]),plus(foot,[30,19+tilt]),plus(foot,[65,17+tilt])],sole,4);
  for(let i=0;i<3;i++)stroke(id+'-lace-'+i,'Leg '+id+' / lacing '+(i+1),[plus(foot,[10+i*9,-6]),plus(foot,[15+i*9,1])],sole,2.6);
 };
 const hand=(id:string,p:Pt,from:Pt,raised:boolean,far:boolean)=>{
  const dx=p[0]-from[0],dy=p[1]-from[1],len=Math.hypot(dx,dy)||1;const v:Pt=[dx/len,dy/len],n:Pt=[-v[1],v[0]];
  const at=(f:number,s:number):Pt=>plus(p,[v[0]*f+n[0]*s,v[1]*f+n[1]*s]);
  smooth(id+'-hand','Arm '+id+' / hand',contour([at(-8,0),at(10,0),at(raised?29:20,0)],[21,27,19]),far?skinDark:skinLight);
  draw(id+'-thumb','Arm '+id+' / thumb',[at(0,-11),at(11,-20),at(18,-13),at(14,-7)],far?skinDark:skin);
  for(let i=0;i<3;i++)stroke(id+'-finger-'+i,'Arm '+id+' / finger crease '+(i+1),[at(raised?9:12,-7+i*7),at(raised?25:19,-7+i*7)],skinDark,2.2);
 };
 const arm=(id:string,l:Limb,far:boolean)=>{
  tube(id+'-arm','Arm '+id+' / arm',[l.a,l.b,l.c],[39,34,20],far?skinDark:skin);
  const cuff=mid(l.a,l.b,.52);
  tube(id+'-sleeve','Arm '+id+' / sleeve',[l.a,cuff],[65,48],far?a.dark:a.base);
  stroke(id+'-cuff','Arm '+id+' / cuff',[plus(cuff,[-14,-9]),plus(cuff,[13,8])],far?a.base:a.dark,3.5);
  hand(id,l.c,l.b,pose.action==='reaching'&&!far,far);
 };
 leg('far',r.farLeg,true);arm('far',r.farArm,true);leg('near',r.nearLeg,false);
 const h=r.hip,s=r.shoulder;
 smooth('torso','Torso',[
  {x:s[0]-62,y:s[1]+16,out:[s[0]-81,s[1]+76]},
  {x:h[0]-53,y:h[1]+8,in:[h[0]-58,h[1]-70],out:[h[0]-25,h[1]+22]},
  {x:h[0]+53,y:h[1]+9,out:[h[0]+62,h[1]-75]},
  {x:s[0]+48,y:s[1]+15,in:[s[0]+53,s[1]+98],out:[s[0]+28,s[1]-25]},
  {x:s[0],y:s[1]-12,out:[s[0]-24,s[1]-18]}
 ],a.base);
 draw('shirt-side','Torso / side panel',[plus(s,[-47,30]),plus(s,[-15,40]),plus(h,[-14,10]),plus(h,[-53,8])],a.dark);
 draw('shirt-collar','Torso / collar',[plus(s,[-28,-6]),plus(s,[27,-8]),plus(s,[18,29]),plus(s,[1,17]),plus(s,[-7,31])],a.light);
 stroke('shirt-seam','Torso / side seam',[plus(s,[27,47]),mid(plus(s,[26,47]),plus(h,[33,-8])),plus(h,[33,-8])],a.dark,3.4);
 for(let i=0;i<3;i++)stroke('shirt-fold-'+i,'Torso / fabric fold '+(i+1),[plus(h,[-23+i*16,-17-i*5]),plus(h,[4+i*13,-38-i*6])],a.dark,3);
 if(pose.action==='running'){
   // Fabric trails the forward-leaning body, reinforcing actual motion.
   draw('shirt-hem','Torso / wind swept hem',[plus(h,[-49,-2]),plus(h,[29,10]),plus(h,[-53,19]),plus(h,[-76,7])],a.dark);
 }
 const head=r.head;
 tube('neck','Head / neck',[plus(s,[4,-4]),plus(head,[-5,36])],[47,38],skinDark);
 // Profile face with a shaped nose, jaw, chin and lip, not an oval smile.
 smooth('head','Head',[
  {x:head[0]-43,y:head[1]-17,out:[head[0]-44,head[1]-53]},
  {x:head[0]+3,y:head[1]-56,in:[head[0]-27,head[1]-60],out:[head[0]+30,head[1]-53]},
  {x:head[0]+43,y:head[1]-16,in:[head[0]+41,head[1]-33]},
  {x:head[0]+55,y:head[1]+3},
  {x:head[0]+41,y:head[1]+9},
  {x:head[0]+44,y:head[1]+19},
  {x:head[0]+40,y:head[1]+29,out:[head[0]+35,head[1]+45]},
  {x:head[0]+12,y:head[1]+49,in:[head[0]+30,head[1]+49],out:[head[0]-13,head[1]+45]},
  {x:head[0]-36,y:head[1]+26,in:[head[0]-29,head[1]+37]}
 ],skinLight);
 smooth('hair','Head / swept hair',[
   {x:head[0]-43,y:head[1]+16,out:[head[0]-55,head[1]-19]},
   {x:head[0]-34,y:head[1]-52,out:[head[0]-4,head[1]-72]},
   {x:head[0]+20,y:head[1]-61,in:[head[0]+5,head[1]-74],out:[head[0]+54,head[1]-48]},
   {x:head[0]+43,y:head[1]-30},
   {x:head[0]+13,y:head[1]-41},
   {x:head[0]-13,y:head[1]-16},
   {x:head[0]-19,y:head[1]+15}
 ],hair);
 oval('ear','Head / ear',plus(head,[-18,7]),11,15,skin);
 stroke('ear-detail','Head / ear detail',[plus(head,[-22,0]),plus(head,[-12,5]),plus(head,[-19,15])],skinDark,2.6);
 stroke('brow','Head / eyebrow',[plus(head,[21,-16]),plus(head,[34,-17]),plus(head,[40,-13])],hair,4);
 oval('eye','Head / eye',plus(head,[31,-8]),4.5,3.8,hair);
 stroke('mouth','Head / lips',[plus(head,[35,20]),plus(head,[43,19])],'#754d3d',2.7);
 stroke('hair-detail','Head / hair texture',[plus(head,[-30,-39]),plus(head,[-8,-48]),plus(head,[20,-51])],mix(hair,'#ffffff',.23),3);
 arm('near',r.nearArm,false);
 return [{name:'Leg far',minPaths:7},{name:'Arm far',minPaths:7},{name:'Leg near',minPaths:7},
  {name:'Torso',minPaths:5,colors:[a.base]},{name:'Head',minPaths:8,minSpan:90},{name:'Arm near',minPaths:7}];
}

/** Preserve only a literal person/action clause from narration. Do not infer
 * action from nearby words ("running water"), profession, metaphor, other
 * actor species or an ambiguous multi-person action. */
export function literalHumanPoseSuffix(caption:string):string{
 // Local narration needs the same literal action routing as English.
 // Accept only explicit singular person clauses and direction words,
 // not isolated walk/run vocabulary from water, trains, or metaphors.
 const bn=[...caption.matchAll(/(?:^|[^\p{L}\p{M}])(?:একজন\s+)?(?:মানুষ|লোকটি|লোক)\s+(?:(বাঁদিকে|বামদিকে|ডানদিকে)\s+)?(হাঁটছে|হাঁটছেন|দৌড়াচ্ছে|দৌড়াচ্ছেন|হাত\s+উঁচু\s+করছে)(?![\p{L}\p{M}])(?=\s*(?:[।.,;!?]|$|(?:পাশে|কাছে|দিয়ে)(?![\p{L}\p{M}])))/gu)];
 const hi=[...caption.matchAll(/(?:^|[^\p{L}\p{M}])(?:एक\s+)?(?:इंसान|व्यक्ति|आदमी)\s+(?:(बाईं\s+ओर|बाएं|दाईं\s+ओर|दाएं)\s+)?(चल\s+रहा\s+है|दौड़\s+रहा\s+है|हाथ\s+ऊपर\s+उठा\s+रहा\s+है)(?![\p{L}\p{M}])(?=\s*(?:[।.,;!?]|$))/gu)];
 if(bn.length||hi.length){
  if(bn.length+hi.length!==1||/(?:^|[^\p{L}\p{M}])(?:না|নয়|নেই|नहीं|मत)(?![\p{L}\p{M}])/u.test(caption))return '';
  const row=bn[0]??hi[0],verb=row[2],direction=row[1]??'';
  const action=/হাঁট|चल/.test(verb)?'walking':/দৌড়|दौड़/.test(verb)?'running':'reaching upward';
  return ' '+action+' '+(/বাঁ|বাম|बां|बाई|बाएं/.test(direction)?'left':'right');
 }
 const matches=[...caption.matchAll(/\b(?:person|human figure|human|man)\s+(?:is\s+)?(walking|walks|running|runs|reaching upward|reaches upward)(?:\s+(left|right))?\b(?=\s*(?:[.,;!?]|$|\b(?:beside|near|past|along|toward|towards|through|across|around|in|on|outside|at)\b))/gi)];
 if(matches.length!==1 || /\b(?:not|never|without)\s+(?:walking|running|reaching)\b/i.test(caption))return '';
 const [,verb,direction]=matches[0];
 const key=verb.toLowerCase();
 return ' '+(key.startsWith('walk')?'walking':key.startsWith('run')?'running':'reaching upward')+' '+(direction?.toLowerCase()==='left'?'left':'right');
}
