import type {AspectRatio,LibraryAsset} from '../types/studio';
import {type VisualRect} from './pulseComposition';
import {scorePulseLayout} from './pulseMultiPass';
// A supporting icon must not compete equally with a focal illustration.
// Only independent mixed-media scenes qualify; preserve comparisons, lists and continuity.
export function refinePulseHierarchy(assets:readonly LibraryAsset[],ratio:AspectRatio,relation:string,statistic:boolean,baseline:VisualRect[],protectedScene:boolean):VisualRect[]{
 if(protectedScene||relation!=='statement'||assets.length<2||assets.length>3)return baseline;
 const focal=assets.findIndex(a=>a.elementTemplate.type==='image');
 if(focal<0||assets.some((a,i)=>i!==focal&&a.elementTemplate.type!=='vector-icon'))return baseline;
 const aspect=ratio==='16:9'?16/9:ratio==='9:16'?9/16:ratio==='4:5'?4/5:1;
 const bottom=statistic?76:82,h=bottom-10;
 const tall=aspect<1;
 const main:VisualRect=tall?[8,10,84,(h-4)*.68]:[8,10,80*.68,h];
 const support:VisualRect=tall?[8,10+main[3]+4,84,h-main[3]-4]:[8+main[2]+4,10,80-main[2],h];
 const fit=(a:LibraryAsset,b:VisualRect):VisualRect=>{const [x,y,w,h]=b,t=a.elementTemplate;const target=t.type==='vector-icon'?1:Math.max(.35,Math.min(3,t.width>0&&t.height>0?t.width/t.height:1));const fw=Math.min(w,h*target/aspect),fh=fw*aspect/target;return [x+(w-fw)/2,y+(h-fh)/2,fw,fh];};
 let k=0;const count=assets.length-1;
 const out=assets.map((a,i)=>{if(i===focal)return fit(a,main);const [x,y,w,h]=support;const horizontal=tall;const size=((horizontal?w:h)-4*(count-1))/count;const j=k++;return fit(a,horizontal?[x+j*(size+4),y,size,h]:[x,y+j*(size+4),w,size]);});
 const area=(r:VisualRect)=>r[2]*r[3];
 if(!Number.isFinite(scorePulseLayout(out,statistic))||out.some(r=>r[2]<5||r[3]<5)||out.some((r,i)=>i!==focal&&area(out[focal])<1.5*area(r))||area(out[focal])<area(baseline[focal]))return baseline;
 return out;
}

// Explicit narrated focus can distinguish otherwise equal visual assets, including
// icon-only scenes. Never infer priority from asset order or change clip timing.
export function emphasizePulseSubject(text:string,assets:readonly LibraryAsset[],baseline:VisualRect[],statistic:boolean,protectedScene:boolean):VisualRect[]{
 if(protectedScene||assets.length<2||assets.length>4||assets.length!==baseline.length||!Number.isFinite(scorePulseLayout(baseline,statistic)))return baseline;
 if(/[?？]|\b(?:not|never|no|without|if|might|could|versus|compare|comparison|whereas|equal|equally)\b/i.test(text))return baseline;
 const cue=text.match(/\b(?:focus on|main subject is|primary subject is)\s+([^,;.!?]+)[,;.!?]?\s*$/i);
 if(!cue||assets.some(a=>!['image','vector-icon'].includes(a.elementTemplate.type)))return baseline;
 const normalize=(s:string)=>s.toLowerCase().trim().replace(/^the\s+/,'').replace(/\s+/g,' ');
 const matches=assets.map((a,i)=>normalize(a.name)===normalize(cue[1])?i:-1).filter(i=>i>=0);
 if(matches.length!==1)return baseline;
 const focal=matches[0],area=(r:VisualRect)=>r[2]*r[3];
 const candidate:VisualRect[]=baseline.map((r,i)=>{if(i===focal)return r;const [x,y,w,h]=r;const factor=Math.max(.75,Math.min(1,Math.sqrt(area(baseline[focal])/(1.5*area(r)))));return [x+w*(1-factor)/2,y+h*(1-factor)/2,w*factor,h*factor];});
 if(candidate.some((r,i)=>r[2]<8||r[3]<8||(i!==focal&&area(r)>area(candidate[focal])/1.5+1e-6))||!Number.isFinite(scorePulseLayout(candidate,statistic)))return baseline;
 return candidate;
}
