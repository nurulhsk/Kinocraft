import type {AspectRatio,LibraryAsset} from '../types/studio';
import {planPulseComposition,type VisualRect} from './pulseComposition';
export function scorePulseLayout(rects:readonly VisualRect[], statistic:boolean):number {
 if(!rects.length)return 0;
 const bottom=statistic?76:82;
 let area=0,min=Infinity,cx=0,cy=0;
 for(const [i,[x,y,w,h]] of rects.entries()){
  if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||x<8-1e-6||y<10-1e-6||x+w>92+1e-6||y+h>bottom+1e-6)return -Infinity;
  for(const [bx,by,bw,bh] of rects.slice(i+1))if(Math.min(x+w,bx+bw)-Math.max(x,bx)>1e-6&&Math.min(y+h,by+bh)-Math.max(y,by)>1e-6)return -Infinity;
  const a=w*h;area+=a;min=Math.min(min,a);cx+=a*(x+w/2);cy+=a*(y+h/2);
 }
 return 65*area/(84*(bottom-10))+25*min/(area/rects.length)-.4*(Math.abs(cx/area-50)+Math.abs(cy/area-(10+bottom)/2));
}
// Keep semantic order and the original baseline on ties. No render or asset mutation.
export function optimizePulseComposition(assets:readonly LibraryAsset[],ratio:AspectRatio,relation:string,statistic:boolean):VisualRect[]{
 let best=planPulseComposition(assets,ratio,relation,statistic);
 // Preserve causal hierarchy, comparisons, and single-subject continuity.
 if(assets.length<3||relation==='cause'||relation==='contrast'||relation==='continuation')return best;
 let score=scorePulseLayout(best,statistic);
 for(let cols=1;cols<=Math.min(assets.length,4);cols++){
  const candidate=planPulseComposition(assets,ratio,relation,statistic,cols);
  const value=scorePulseLayout(candidate,statistic);
  if(value>score+1e-6){best=candidate;score=value;}
 }
 return best;
}

// Reserve breathing room for ordinary multi-asset statements. Equal scaling
// preserves physical aspect ratios, ordering and alignment without reflow.
export function spacePulseComposition(rects:VisualRect[],statistic:boolean,protectedLayout:boolean):VisualRect[]{
 if(protectedLayout||rects.length<2||rects.length>6||!Number.isFinite(scorePulseLayout(rects,statistic)))return rects;
 const bottom=statistic?76:82;
 const occupied=rects.reduce((sum,r)=>sum+r[2]*r[3],0)/(84*(bottom-10));
 if(occupied<=.68)return rects;
 const factor=Math.max(.90,Math.sqrt(.68/occupied));
 const centerY=(10+bottom)/2;
 const candidate:VisualRect[]=rects.map(([x,y,w,h])=>[50+(x-50)*factor,centerY+(y-centerY)*factor,w*factor,h*factor]);
 if(candidate.some(r=>r[2]<8||r[3]<8)||!Number.isFinite(scorePulseLayout(candidate,statistic)))return rects;
 return candidate;
}
