import type { DocumentaryData } from './documentaryStudio';
export const EDITORIAL_GRAPHICS = [
 ['ds-brief','Editorial · News brief','Education','Headline with concise context and attribution'],
 ['ds-comparison','Editorial · Side-by-side comparison','Education','Two contrasting findings or periods'],
 ['ds-verification','Editorial · Claim and evidence','Education','Claim, evidence and qualified conclusion'],
 ['ds-metric','Editorial · Key figure','Education','Prominent figure with context and source'],
 ['ds-chapter','Editorial · Chapter opener','Education','Numbered chapter with supporting subtitle'],
 ['ds-correction','Editorial · Correction notice','Education','Transparent correction with original and revised statement'],
 ['ds-process','Editorial · Event sequence','Education','Three sequential steps with animated connections'],
 ['ds-stakeholders','Editorial · Stakeholder perspectives','Education','Three attributed perspectives'],
 ['ds-research','Editorial · Research paper','Education','Study question, methodology and findings'],
 ['ds-limitations','Editorial · Evidence limitations','Education','Finding, uncertainty and scope'],
 ['ds-source-compare','Editorial · Source comparison','Education','Two separately attributed sources'],
 ['ds-factcheck','Editorial · Fact-check assessment','Education','Claim, supporting evidence and qualified assessment'],
 ['ds-dataset','Editorial · Dataset provenance','Education','Dataset, coverage and measurement method'],
 ['ds-excerpt','Editorial · Evidence excerpt','Education','Exact excerpt with separately identified context'],
] as const;
export type EditorialKind=typeof EDITORIAL_GRAPHICS[number][0];
export function isEditorial(kind?:string):kind is EditorialKind{return EDITORIAL_GRAPHICS.some(e=>e[0]===kind);}
export function editorialDefaults(kind:EditorialKind):Partial<DocumentaryData>{
 const entries:Partial<Record<EditorialKind,string>>={
 'ds-comparison':'Earlier | Add earlier finding\nLater | Add later finding',
 'ds-verification':'Claim | Enter the claim\nEvidence | Enter verified evidence\nAssessment | State limitations and conclusion',
 'ds-correction':'Original | Enter original statement\nCorrection | Enter corrected statement',
 'ds-process':'Step 1 | Enter event\nStep 2 | Enter event\nStep 3 | Enter event',
 'ds-stakeholders':'Group A | Enter attributed view\nGroup B | Enter attributed view\nGroup C | Enter attributed view',
 'ds-research':'Question | Enter study question\nMethod | Enter research method\nFinding | Enter reported finding',
 'ds-limitations':'Finding | Enter reported finding\nUncertainty | Enter uncertainty\nScope | Enter limitations',
 'ds-source-compare':'Source A | Enter attributed finding\nSource B | Enter attributed finding',
 'ds-factcheck':'Claim | Enter exact claim\nEvidence | Enter documented evidence\nAssessment | Enter qualified assessment',
 'ds-dataset':'Dataset | Enter dataset name\nCoverage | Enter time and region\nMethod | Enter measurement method'};
 return {title:kind==='ds-research'?'Enter paper title':kind==='ds-excerpt'?'Enter document title':kind==='ds-dataset'?'Enter dataset title':kind==='ds-metric'?'Enter figure':kind==='ds-chapter'?'Enter chapter title':'Enter headline',body:kind==='ds-excerpt'?'Paste the exact excerpt here.':'Add concise context',entries:entries[kind]??'',date:kind==='ds-chapter'?'01':'Add date'};
}
export function editorialUsesEntries(kind?:string){return ['ds-comparison','ds-verification','ds-correction','ds-process','ds-stakeholders','ds-research','ds-limitations','ds-source-compare','ds-factcheck','ds-dataset'].includes(kind??'');}
/** Reveal alpha/bar progress with soft ends. Fades and accent bars used
 * raw linear progress, so alpha velocity teleported from 0 to
 * 1/duration in the first frame and cut back to 0 at full alpha —
 * the same hard landing the lyric/type reveals were fixed for.
 * Smoothstep keeps endpoints and midpoint exact, with zero slope
 * at both ends. */
export function editorialRevealAlpha(progress:number):number{
 const p=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
 return p*p*(3-2*p);
}
export function drawEditorial(ctx:CanvasRenderingContext2D,kind:EditorialKind,d:DocumentaryData,accent:string,gold:string,f:number){
 const rect=(x:number,y:number,w:number,h:number,c:string)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
 const txt=(v:string,x:number,y:number,size:number,c:string,w:number,b=false)=>{ctx.font=`${b?'bold ':''}${size}px sans-serif`;ctx.fillStyle=c;ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText(v,x,y,w);};
 const wrap=(v:string,x:number,y:number,w:number,size:number,n:number,c:string,b=false)=>{ctx.font=`${b?'bold ':''}${size}px sans-serif`;const lines:string[]=[];let s='';for(const word of v.trim().split(/\s+/)){const next=s?s+' '+word:word;if(s&&ctx.measureText(next).width>w){lines.push(s);s=word;}else s=next;}if(s)lines.push(s);lines.slice(0,n).forEach((l,i)=>txt(l+(i===n-1&&lines.length>n?'…':''),x,y+i*(size+3),size,c,w,b));};
 const reveal=(p:number,fn:()=>void)=>{ctx.save();ctx.globalAlpha*=editorialRevealAlpha(p);fn();ctx.restore();};
 const white='#f1eee6',muted='#b8c9d6',panel='#20303e';
 rect(4,4,232,152,'#14212b');rect(12,10,216,2,accent);txt(kind.slice(3).toUpperCase().replace('-',' '),12,24,7,gold,145,true);txt(d.date,169,24,6,muted,59);
 if(kind==='ds-metric'){reveal(f,()=>{txt(d.title,13,83,41,accent,213,true);wrap(d.body,15,101,207,10,3,white);});}
 else if(kind==='ds-chapter'){rect(13,43,3,85*editorialRevealAlpha(f),accent);reveal(f,()=>{txt('CHAPTER '+d.date,23,56,9,gold,199,true);wrap(d.title,23,77,200,18,2,white,true);wrap(d.body,23,119,200,8,2,muted);});}
 else if(kind==='ds-excerpt'){rect(12,32,216,99,panel);rect(12,32,3,99*editorialRevealAlpha(f),accent);reveal(f,()=>{wrap(d.title,21,47,198,10,2,gold,true);wrap(d.body,21,73,198,10,5,white);});}
 else if(kind==='ds-brief'){rect(12,35,216*editorialRevealAlpha(f),3,accent);reveal(f,()=>{wrap(d.title,14,56,210,19,2,white,true);wrap(d.body,14,104,210,10,3,muted);});}
 else {const entries=d.entries.split(/\r?\n/).filter(l=>l.trim()).slice(0,kind==='ds-comparison'||kind==='ds-correction'||kind==='ds-source-compare'?2:3).map(l=>{const j=l.indexOf('|');return [j<0?l.trim():l.slice(0,j).trim(),j<0?'':l.slice(j+1).trim()];});wrap(d.title,12,38,216,10,1,white,true);
 entries.forEach(([label,detail],i)=>{const side=kind==='ds-comparison'||kind==='ds-correction'||kind==='ds-source-compare';const x=side?12+i*110:12,y=side?47:45+i*30,w=side?106:216,h=side?85:27;reveal(f*entries.length-i,()=>{rect(x,y,w,h,panel);rect(x,y,2,h, i===0?accent:gold);txt(label,x+6,y+11,8,i===0?accent:gold,w-12,true);wrap(detail,x+6,y+21,w-12,side?9:7,side?5:1,white);if(kind==='ds-process'&&i<entries.length-1)rect(119,y+h,2,3,accent);});});}
 rect(12,138,216,.6,'#536779');txt(d.source,12,149,7,muted,216);
}
