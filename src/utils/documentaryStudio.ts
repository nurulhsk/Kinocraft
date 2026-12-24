import { EDITORIAL_GRAPHICS, isEditorial, editorialDefaults, drawEditorial } from './editorialStudio';
export const DOCUMENTARY_GRAPHICS = [
 ['ds-headline','Documentary · Newspaper headline','Education','Editorial headline with animated column reveal'],
 ['ds-quote','Documentary · Quotation','Education','Quotation and attribution reveal'],
 ['ds-evidence','Documentary · Evidence board','Education','Evidence cards linked to a central question'],
 ['ds-document','Documentary · Document highlight','Education','Editable document excerpt with sweeping highlight'],
 ['ds-source','Documentary · Source citation','Education','Source title, publisher and reference reveal'],
 ['ds-timeline','Documentary · Historical timeline','Education','Chronological milestones revealed in supplied order'],
 ...EDITORIAL_GRAPHICS,
] as const;
export type DocumentaryKind = typeof DOCUMENTARY_GRAPHICS[number][0];
export interface DocumentaryData { title:string; body:string; source:string; date:string; entries:string; duration:number; paperColor:string; inkColor:string; highlightLine:number }
export function defaultDocumentary(kind?:string):DocumentaryData {
 const base:DocumentaryData={title:kind==='ds-evidence'?'Investigation question':kind==='ds-timeline'?'Timeline of events':kind==='ds-source'?'Source title':kind==='ds-document'?'Document excerpt':kind==='ds-quote'?'Quotation':'Your headline',body:kind==='ds-quote'?'Paste the exact quotation here.':kind==='ds-document'?'Paste a document excerpt here.\nSelect the line to emphasize.\nKeep the original wording.':'Replace this sample with your own verified text.',source:'Add source / attribution',date:'Add date',entries:kind==='ds-timeline'?'Date 1 | First event\nDate 2 | Second event\nDate 3 | Third event':'Evidence A | Add a verified finding\nEvidence B | Add a verified finding\nEvidence C | Add a verified finding',duration:3,paperColor:'#eee8d8',inkColor:'#25313a',highlightLine:2};
 return isEditorial(kind)?{...base,...editorialDefaults(kind)}:base;
}
export function documentaryEntries(raw:string):{label:string;detail:string}[]{
 return raw.split(/\r?\n/).filter(l=>l.trim()).slice(0,4).map(l=>{const i=l.indexOf('|');return {label:(i<0?l:l.slice(0,i)).trim().slice(0,60),detail:(i<0?'':l.slice(i+1)).trim().slice(0,180)};});
}
export function revealFraction(t:number,duration:number,index=0,count=1){const d=Number.isFinite(duration)?Math.max(.25,Math.min(60,duration)):3;return Math.max(0,Math.min(1,(Number.isFinite(t)?t:0)/d*count-index));}
// Secondary text (kicker, attribution, source) must not sit at full alpha before
// the content it belongs to has revealed: it fades in over its own window of the
// reveal, smoothstep-soft at both ends, settling before the reveal completes.
export function documentaryFadeAlpha(progress:number,start:number,span:number){
 const p=Number.isFinite(progress)?progress:0,s=Number.isFinite(start)?start:0,w=Number.isFinite(span)&&span>0?span:1;
 const v=Math.max(0,Math.min(1,(p-s)/w));return v*v*(3-2*v);
}
export function drawDocumentary(ctx:CanvasRenderingContext2D,kind:DocumentaryKind,t:number,style:{color?:string;secondaryColor?:string;documentary?:DocumentaryData}){
 const d={...defaultDocumentary(kind),...style.documentary},accent=style.color||'#80d4c7',gold=style.secondaryColor||'#f3b866',paper=d.paperColor,ink=d.inkColor;
 if(isEditorial(kind)){drawEditorial(ctx,kind,d,accent,gold,revealFraction(t,d.duration));return;}
 const f=revealFraction(t,d.duration), smooth=(v:number)=>v*v*(3-2*v);
 const rect=(x:number,y:number,w:number,h:number,c:string)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
 const line=(x:number,y:number,X:number,Y:number,c:string,width=1)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();};
 const text=(v:string,x:number,y:number,size:number,c:string,max=208,bold=false,serif=false)=>{ctx.font=`${bold?'bold ':''}${size}px ${serif?'serif':'sans-serif'}`;ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=c;ctx.fillText(v,x,y,max);};
 const wrap=(v:string,x:number,y:number,w:number,size:number,maxLines:number,c:string,bold=false,serif=false)=>{
  ctx.font=`${bold?'bold ':''}${size}px ${serif?'serif':'sans-serif'}`;
  // Character-based wrapping is robust for scripts without space-separated words.
  const max=Math.max(1,Math.floor(w/(size*.58)));const lines:string[]=[];
  for(const paragraph of v.split(/\r?\n/)){let chars=Array.from(paragraph);if(!chars.length)lines.push('');while(chars.length){let n=Math.min(max,chars.length);if(n<chars.length){const candidate=chars.slice(0,n).join('');const sp=candidate.lastIndexOf(' ');if(sp>max*.5)n=Array.from(candidate.slice(0,sp)).length;}lines.push(chars.splice(0,n).join('').trim());while(chars[0]===' ')chars.shift();}}
  lines.slice(0,maxLines).forEach((l,i)=>text(l+(i===maxLines-1&&lines.length>maxLines?'…':''),x,y+i*(size+3),size,c,w,bold,serif));
 };
 const reveal=(x:number,y:number,w:number,h:number,progress:number,draw:()=>void)=>{ctx.save();ctx.beginPath();ctx.rect(x,y,Math.max(0,w*smooth(progress)),h);ctx.clip();draw();ctx.restore();};
 const faded=(alpha:number,draw:()=>void)=>{if(alpha<=0)return;ctx.save();ctx.globalAlpha*=alpha;draw();ctx.restore();};
 const early=documentaryFadeAlpha(f,0,.2),late=documentaryFadeAlpha(f,.6,.3),sourceLate=documentaryFadeAlpha(f,.7,.25),afterCards=documentaryFadeAlpha(f,.8,.15);
 rect(4,4,232,152,'#14212b');
 if(kind==='ds-headline'){
  rect(9,9,222,142,paper);faded(early,()=>{text('EDITORIAL  /  '+d.date,17,22,7,ink);line(17,28,223,28,ink);line(17,30,223,30,ink,.4);});
  reveal(16,34,208,49,f,()=>wrap(d.title,17,51,205,17,2,ink,true,true));
  rect(17,86,206*smooth(f),2,accent);reveal(16,90,208,40,f,()=>wrap(d.body,17,101,205,8,3,ink,false,true));faded(sourceLate,()=>{line(17,132,223,132,ink,.5);text(d.source,17,143,7,ink);});
 }else if(kind==='ds-quote'){
  rect(10,10,220,140,'#202f3b');rect(17,20,3,110*smooth(f),accent);faded(early,()=>text('“',28,56,48,gold,55,true,true));
  reveal(29,53,194,66,f,()=>wrap(d.body,30,66,188,12,4,'#f1eee6',false,true));faded(late,()=>text(d.title,30,130,8,accent,190,true));faded(sourceLate,()=>text(d.source,30,142,7,'#cbd5e1',190));
 }else if(kind==='ds-evidence'){
  faded(early,()=>wrap(d.title,13,21,212,10,2,'#f1eee6',true));const es=documentaryEntries(d.entries);const n=es.length;
  es.forEach((e,i)=>{const x=13+(i%2)*110,y=48+Math.floor(i/2)*43,r=revealFraction(t,d.duration,i,Math.max(1,n));if(r<=0)return;ctx.save();ctx.globalAlpha*=smooth(r);line(120,34,x+49,y,gold,.8);rect(x,y,104,39,paper);rect(x,y,104*smooth(r),2,accent);text(e.label,x+4,y+12,8,ink,96,true);wrap(e.detail,x+4,y+23,96,6.5,2,ink);ctx.restore();});faded(afterCards,()=>text(d.source,13,145,7,'#cbd5e1'));
 }else if(kind==='ds-document'){
  rect(24,9,192,142,paper);faded(early,()=>{text(d.title,33,22,10,ink,174,true);line(33,27,207,27,ink,.6);});const lines=d.body.split(/\r?\n/).slice(0,8);const selected=Math.max(1,Math.min(8,Math.round(d.highlightLine)||1));
  lines.forEach((v,i)=>{const y=40+i*13;if(i+1===selected)rect(31,y-9,178*smooth(f),12,gold);text(v,33,y,8,ink,174);});faded(sourceLate,()=>text(d.source,33,144,6.5,ink,174));
 }else if(kind==='ds-source'){
  rect(13,26,214,108,'#253644');rect(13,26,214*smooth(f),3,accent);faded(early,()=>text('SOURCE  /  '+d.date,21,43,7,gold));reveal(20,48,200,43,f,()=>wrap(d.title,21,61,198,13,2,'#f1eee6',true));faded(late,()=>wrap(d.source,21,97,198,8,2,'#cbd5e1'));faded(sourceLate,()=>text(d.body,21,125,7,accent,198));
 }else if(kind==='ds-timeline'){
  faded(early,()=>text(d.title,13,22,11,'#f1eee6',214,true));const es=documentaryEntries(d.entries),n=es.length;line(26,79,214,79,'#536779',2);line(26,79,26+188*smooth(f),79,accent,2);
  es.forEach((e,i)=>{const x=n===1?120:26+i*188/Math.max(1,n-1),r=revealFraction(t,d.duration,i,Math.max(1,n)),top=i%2===0;if(r<=0)return;ctx.save();ctx.globalAlpha*=smooth(r);line(x,79,x,top?54:104,gold,.8);ctx.beginPath();ctx.arc(x,79,3.5,0,Math.PI*2);ctx.fillStyle=gold;ctx.fill();const tx=Math.max(12,Math.min(179,x-23));text(e.label,tx,top?42:116,8,'#f1eee6',49,true);wrap(e.detail,tx,top?52:126,49,6.5,2,'#cbd5e1');ctx.restore();});faded(afterCards,()=>text(d.source,13,151,6.5,'#a8b8c5'));
 }
}
