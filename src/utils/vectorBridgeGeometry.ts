import {D,type Pt} from './sentenceDraw';
import type {VectorPath} from './vectorForge';
import {rankPhysicalRelations,type PhysicalFeatures} from './vectorPhysicalRelations';
/** The bridge is inferred from sampled painted shoreline, never a fixed
 * frame-width icon. Hard eligibility precedes any learned preference. */
type Side='left'|'right'|'center'|'both';
export type SurfaceAt=(x:number,y:number)=>{role:string;id:string}|undefined;
export type BridgeSpan={x0:number;x1:number;y:number;waterLeft:number;waterRight:number;coverage:number;footDepth:number;leftBank:string;rightBank:string;deckSamples:Pt[];bankPoints:Pt[];footingPoints:Pt[];modelVersion:number;candidateCount:number;cue:Side};
const isWater=(r:string|undefined)=>r==='river'||r==='sea'||r==='lake'||r==='canal';
const close=(n:number)=>Math.round(n*10000)/10000;
export function chooseBridgeSpan(surfaceAt:SurfaceAt,side:Side,long=false,occupied:readonly BridgeSpan[]=[]):BridgeSpan|null{
 const candidates:{features:PhysicalFeatures;span:BridgeSpan}[]=[];
 // Use visible full scene shoreline intersections, not projected bbox alone.
 // Each span must cross one contiguous body of water with two nearby banks.
 for(const y of [.57,.60,.63,.66,.69,.72,.75,.78,.81]){
  const checkY=y+.019,step=.0025;let start:number|undefined;
  const runs:[number,number][]=[];
  for(let i=4;i<=396;i++){
   const x=i*step,water=isWater(surfaceAt(x,checkY)?.role);
   if(water&&start===undefined)start=x;
   if(!water&&start!==undefined){runs.push([start,x-step]);start=undefined;}
  }
  for(const [left,right] of runs){
   const width=right-left;if(width<.055||width>.64)continue;
   for(const margin of [.018,.026,.036]){
    const x0=left-margin,x1=right+margin,span=x1-x0,center=(x0+x1)/2;
    if(x0<.025||x1>.975||span<.09||span>.75||long&&span<.16)continue;
    if(side==='left'&&center>.55||side==='right'&&center<.45)continue;
    const leftBank=surfaceAt(x0+.002,checkY),rightBank=surfaceAt(x1-.002,checkY);
    if(leftBank?.role!=='land'||rightBank?.role!=='land'||leftBank.id===rightBank.id)continue;
    const deckSamples:Pt[]=Array.from({length:41},(_,j)=>[x0+(x1-x0)*j/40,checkY]);
    const hits=deckSamples.filter(([x,y])=>isWater(surfaceAt(x,y)?.role)).length;
    const coverage=hits/deckSamples.length;
    if(coverage<.56||coverage>.93)continue;
    // All inner deck-water points must form a single continuous crossing;
    // reject islands or a bridge that merely clips a river in one corner.
    const sequence=deckSamples.map(([x,y])=>isWater(surfaceAt(x,y)?.role));
    const first=sequence.indexOf(true),last=sequence.lastIndexOf(true);
    if(first<1||last>=sequence.length-1||sequence.slice(first,last+1).some(x=>!x))continue;
    if(occupied.some(o=>Math.abs(o.y-y)<.085&&Math.min(o.x1,x1)>Math.max(o.x0,x0)))continue;
    const footDepth=[.045,.035,.025].find(depth=>{
     const feet:Pt[]=[[x0+.002,y+.016+depth],[x0+margin*.45,y+.016+depth],[x1-.002,y+.016+depth],[x1-margin*.45,y+.016+depth]];
     return feet.every(([x,y])=>surfaceAt(x,y)?.role==='land');
    });
    if(!footDepth)continue;
    const footingPoints:Pt[]=[[x0+.002,y+.016+footDepth],[x0+margin*.45,y+.016+footDepth],[x1-.002,y+.016+footDepth],[x1-margin*.45,y+.016+footDepth]];
    const bankPoints:Pt[]=[[x0+.002,checkY],[x1-.002,checkY]];
    const cue=side==='left'?Math.max(0,1-center):side==='right'?Math.max(0,center):1;
    const depthScale=Math.max(0,1-Math.abs(span-(long?.25:.18))/.42-Math.abs(y-.67)*.7);
    const clearance=Math.min(1,coverage/.74),safeMargin=Math.min(1,Math.min(x0,1-x1)/.08);
    candidates.push({features:[1,coverage,1,depthScale,Math.min(clearance,safeMargin),cue],span:{x0,x1,y,waterLeft:left,waterRight:right,coverage,footDepth,leftBank:leftBank.id,rightBank:rightBank.id,deckSamples,bankPoints,footingPoints,modelVersion:1,candidateCount:0,cue:side}});
   }
  }
 }
 const ranked=rankPhysicalRelations(candidates.map(c=>({value:c.span,evidence:{subject:'bridge',targets:[c.span.leftBank,c.span.rightBank],kind:'crosses',features:c.features}})));if(!ranked)return null;
 return {...ranked.selected.value,modelVersion:ranked.modelVersion,candidateCount:ranked.eligibleCount};
}
export type BridgeMaterial='stone'|'timber'|'suspension';
export function drawGroundedBridge(d:D,name:string,s:BridgeSpan,color:string,kind:BridgeMaterial,lightRight:boolean):VectorPath[]{
 const {x0,x1,y,waterLeft:l,waterRight:r,footDepth}=s,span=x1-x0,th=.012,footY=y+th+footDepth;
 const mix=(a:string,b:string,k:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
 const lit=mix(color,'#e0d9c9',.31),dark=mix(color,'#283441',.35);
 const leftFoot=l-.004,rightFoot=r+.004;
 const out:VectorPath[]=[
  d.poly(name+' / left abutment foundation',[[x0,y],[leftFoot,y],[leftFoot-.002,footY],[x0-.003,footY]],dark),
  d.poly(name+' / right abutment foundation',[[rightFoot,y],[x1,y],[x1+.003,footY],[rightFoot+.002,footY]],dark),
  d.poly(name+' / left abutment lit face',[[x0,y],[x0+.006,y],[x0+.003,footY],[x0-.003,footY]],lightRight?dark:lit),
  d.poly(name+' / right abutment lit face',[[x1-.006,y],[x1,y],[x1+.003,footY],[x1-.003,footY]],lightRight?lit:dark),
 ];
 if(kind==='stone'){
   // A continuous masonry arch with an actual open underside (no white fill).
   const apexY=y+th+.004,arch:Pt[]=Array.from({length:29},(_,i)=>{
     const t=i/28;return [rightFoot-(rightFoot-leftFoot)*t,footY-(footY-apexY)*Math.sin(Math.PI*t)];});
   out.push(d.poly(name+' / masonry arch and spandrel',[[x0,y],[x1,y],[x1,footY],[rightFoot,footY],...arch,[leftFoot,footY],[x0,footY]],color));
   out.push(d.line(name+' / arch stone rim',arch,lit,.0035));
   for(let i=0;i<=7;i++){const t=i/7,x=leftFoot+(rightFoot-leftFoot)*t,yy=footY-(footY-apexY)*Math.sin(Math.PI*t);out.push(d.line(name+' / voussoir seam '+i,[[x,yy],[x,y+th]],dark,.001));}
   out.push(d.rect(name+' / left support pillar',x0,y+th,Math.max(.006,leftFoot-x0),footDepth,0,color),
            d.rect(name+' / right support pillar',rightFoot,y+th,Math.max(.006,x1-rightFoot),footDepth,0,color));
 }else{
   const pw=Math.min(.010,span*.055),tx1=x0+(l-x0)*.55,tx2=x1-(x1-r)*.55;
   if(kind==='suspension'){
    const h=Math.max(.065,Math.min(.12,span*.42)),top=y-h;
    const cable:Pt[]=Array.from({length:19},(_,i)=>{const t=i/18;return [tx1+(tx2-tx1)*t,top+h*.74*4*t*(1-t)];});
    out.push(d.rect(name+' / left support pillar',tx1-pw/2,top,pw,h+th+footDepth,0,color),d.rect(name+' / right support pillar',tx2-pw/2,top,pw,h+th+footDepth,0,color),
      d.rect(name+' / left tower cap',tx1-pw*.75,top-.004,pw*1.5,.006,0,lit),d.rect(name+' / right tower cap',tx2-pw*.75,top-.004,pw*1.5,.006,0,lit),
      d.line(name+' / main suspension cable',cable,dark,.0025),d.line(name+' / left anchorage cable',[[x0,y+.003],[tx1,top]],dark,.002),d.line(name+' / right anchorage cable',[[tx2,top],[x1,y+.003]],dark,.002));
    cable.slice(1,-1).filter((_,i)=>i%2===0).forEach(([x,cy],i)=>out.push(d.line(name+' / vertical hanger '+(i+1),[[x,cy],[x,y]],color,.0015)));
   }else{
    out.push(d.rect(name+' / left support pillar',tx1-pw/2,y,pw,th+footDepth,0,dark),
      d.rect(name+' / right support pillar',tx2-pw/2,y,pw,th+footDepth,0,dark),
      d.poly(name+' / timber cross brace',[[tx1,y+th],[tx1+.004,y+th],[tx1+span*.22,y+.045],[tx1+span*.21,y+.048]],color));
   }
 }
 out.push(d.rect(name+' / pedestrian deck',x0,y,span,th,0,color),d.rect(name+' / deck lit edge',x0,y,span,.0035,0,lit),
  d.line(name+' / guardrail top',[[x0,y-.014],[x1,y-.014]],dark,.002));
 for(let i=0;i<=8;i++){const x=x0+span*i/8;out.push(d.line(name+' / guardrail upright '+i,[[x,y-.014],[x,y]],dark,.0015));}
 return out;
}
