/** Deterministic text animation shared by stage and export. All times are clip-local. */
export const TYPE_EFFECTS = ['fade','rise','drop','slide','scale','flip','wipe','type','focus','gradient','counter','orbit'] as const;
export type TypeEffect = typeof TYPE_EFFECTS[number];
export type TypeMotionSettings = { effect:TypeEffect; split:'word'|'character'|'line'; duration:number; stagger:number; distance:number; reverse:boolean; accent:string; startValue:number; startSec?:number };
export const DEFAULT_TYPE_MOTION:TypeMotionSettings={effect:'rise',split:'word',duration:.65,stagger:.065,distance:35,reverse:false,accent:'#FF784B',startValue:0};
const clamp=(v:number,a=0,b=1)=>Math.min(b,Math.max(a,v));
const num=(v:unknown,d:number,a:number,b:number)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,a,b):d;
export function normalizeTypeMotion(v:unknown):TypeMotionSettings|undefined {
 if(!v||typeof v!=='object')return;const s=v as Partial<TypeMotionSettings>;
 if(!TYPE_EFFECTS.includes(s.effect as TypeEffect))return;
 return {effect:s.effect!,split:s.split==='character'||s.split==='line'?s.split:'word',duration:num(s.duration,.65,.1,5),stagger:num(s.stagger,.065,0,.5),distance:num(s.distance,35,0,150),reverse:s.reverse===true,accent:typeof s.accent==='string'&&/^#[0-9a-f]{6}$/i.test(s.accent)?s.accent:'#FF784B',startValue:num(s.startValue,0,-1e9,1e9),...(typeof s.startSec==='number'&&Number.isFinite(s.startSec)?{startSec:num(s.startSec,0,0,120)}:{})};
}
export function splitText(text:string,split:TypeMotionSettings['split']):string[]{
 if(split==='line')return [text];
 // Preserve shaping for complex scripts; animate whole words rather than isolated glyphs.
 if(split==='word'||/[^\u0000-\u024f]/u.test(text))return text.match(/\S+|\s+/gu)??[];
 return typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),s=>s.segment):Array.from(text);
}
export function typeProgress(time:number,index:number,count:number,s:TypeMotionSettings){return clamp((time-(s.reverse?count-1-index:index)*s.stagger)/s.duration);}
/** When the last staggered token lands. Preview used duration+2s
 * as its settled shortcut, so a long headline (stagger .5 x 20
 * words = 10s of reveal) froze mid-reveal in preview while
 * export kept animating — preview/export parity break. Token
 * count matches drawTypeMotion's non-space tokens; wrapping
 * never changes it. */
export function typeMotionSettledTime(text:string,s:TypeMotionSettings):number{
 const count=s.split==='line'?(text.trim()?1:0):splitText(text,s.split).filter(t=>/\S/u.test(t)).length;
 return (s.startSec??0)+s.duration+Math.max(0,count-1)*s.stagger;
}
// Ease-out depart curve, same quintic as layer entrances
// (timeline easeOutDepart / motionComposer sineOut): front-loaded
// (70% by midpoint, sine-out's 70.7%) but it departs gently.
// Plain sine-out velocity is maximal at p=0 (1.57x mean), so a
// word at rest teleported to full speed in one frame — 4.03% of
// its whole travel (and fade) in the first 60fps frame of the
// default 0.65s rise, counters jumping the same share of the
// number. The quintic departs at 0.6x, peaks ~1.65x early, lands
// at rest, first-frame travel ~1.76%. The old cubic peaked at 3x.
export const typeEase=(p:number)=>{const t=clamp(p);return t<=0?0:t>=1?1:t*(0.6+t*(3.4+t*(-3.8+0.8*t*t)));};
// 'type' reveal alpha: a token used to be invisible for its whole
// progress window, then pop to full alpha in a single 60fps frame
// at p=1 — every character/word teleported in, unlike every other
// effect which fades on typeEase. The token now inks in over the
// last 35% of its window on a raised cosine (zero slope at both
// ends), reaching full alpha exactly when it used to appear, so
// typewriter completion timing is unchanged.
export function typeRevealAlpha(p:number):number{
 const u=clamp((clamp(p)-.65)/.35);
 return (1-Math.cos(u*Math.PI))/2;
}
// Grouped counters ("1,000", "$2,500", Indian "1,25,000") used to
// miss the number regex entirely — the suffix class cannot cross a
// comma into more digits — so the counter effect showed the final
// grouped value static from frame one while plain numbers counted.
// Grouping is now parsed (western thousands or Indian lakh style,
// whichever the text itself uses; ambiguous forms read western) and
// re-applied at every intermediate value, so the count animates and
// the settled text is byte-identical to the input.
function groupDigits(intPart:string,indian:boolean):string{
 if(intPart.length<=3)return intPart;
 if(!indian)return intPart.replace(/\B(?=(\d{3})+(?!\d))/g,',');
 const tail=intPart.slice(-3);let head=intPart.slice(0,-3);const parts:string[]=[];
 while(head.length>2){parts.unshift(head.slice(-2));head=head.slice(0,-2);}
 if(head)parts.unshift(head);
 return [...parts,tail].join(',');
}
export function countText(text:string,time:number,s:TypeMotionSettings):string{
 const m=text.match(/^([^\d-]*)(-?\d[\d,]*(?:\.\d+)?)([^\d]*)$/);if(!m)return text;
 const raw=m[2],intRaw=raw.replace(/^-/,'').split('.')[0];
 const western=/^\d{1,3}(,\d{3})+$/.test(intRaw),indian=/^\d{1,2}(,\d{2})*,\d{3}$/.test(intRaw);
 if(intRaw.includes(',')&&!western&&!indian)return text;
 const p=clamp(time/s.duration);if(p===1)return text;const target=Number(raw.replace(/,/g,''));if(!Number.isFinite(target))return text;
 const decimals=Math.min(6,raw.split('.')[1]?.length??0);
 const value=s.startValue+(target-s.startValue)*typeEase(p);
 const fixed=Math.abs(value).toFixed(decimals),[intPart,frac]=fixed.split('.');
 return m[1]+(value<0?'-':'')+groupDigits(intPart,indian&&!western)+(frac?'.'+frac:'')+m[3];
}
export function typeLines(ctx:Pick<CanvasRenderingContext2D,'measureText'>,text:string,width:number):string[]{
 return text.split(/\r?\n/).flatMap(line=>{const out:string[]=[];let current='';for(const word of line.trim().split(/\s+/)){const next=current?current+' '+word:word;if(current&&ctx.measureText(next).width>width){out.push(current);current=word;}else current=next;}out.push(current);return out;});
}
export function drawTypeMotion(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number,size:number,lineHeight:number,time:number,s:TypeMotionSettings,unit:number,align:CanvasTextAlign='left'){
 time-=s.startSec??0;
 if(time<0)return;
 // Glyph ink overhangs its advance box (serif/italic first
 // letters); drawing at the element's exact left edge clipped
 // the first letter in preview and export alike. Inset by a
 // fraction of the type size and wrap inside the inset.
 const inset=size*.09;x+=inset;width=Math.max(1,width-inset*2);
 // Ascent inset: serif/italic caps overhang the em box top, and
 // textBaseline 'top' at y=0 clipped the eyebrow's top in played
 // preview (THE OPENING / REMEMBER THIS cut in half). Sit the
 // line a fraction of its size inside the box, preview+export.
 y+=size*.16;
 const lines=typeLines(ctx,text,width);const lineX=(line:string)=>x+(align==='center'?Math.max(0,width-ctx.measureText(line).width)/2:align==='right'?Math.max(0,width-ctx.measureText(line).width):0);const rows=lines.map(line=>splitText(line,s.split));const count=rows.flat().filter(t=>/\S/u.test(t)).length;let index=0;
 ctx.save();
 if(s.effect!=='gradient'&&s.effect!=='counter'&&time>=s.duration+Math.max(0,count-1)*s.stagger){lines.forEach((line,i)=>ctx.fillText(line,lineX(line),y+i*lineHeight));ctx.restore();return;}
 if(s.effect==='counter'){const shown=countText(text,time,s);typeLines(ctx,shown,width).forEach((line,i)=>ctx.fillText(line,lineX(line),y+i*lineHeight));ctx.restore();return;}
 rows.forEach((row,ri)=>{let prefix='';row.forEach(token=>{const offset=ctx.measureText(prefix).width;prefix+=token;if(!/\S/u.test(token))return;
 const p=typeProgress(time,index++,count,s),e=typeEase(p);if(p<=0)return;
 const tw=ctx.measureText(token).width,d=s.distance*unit*(1-e);ctx.save();ctx.translate(lineX(lines[ri])+offset,y+ri*lineHeight);
 if(s.effect==='rise')ctx.translate(0,d);if(s.effect==='drop')ctx.translate(0,-d);if(s.effect==='slide')ctx.translate(-d,0);
 if(s.effect==='scale'||s.effect==='flip'){ctx.translate(tw/2,size/2);ctx.scale(s.effect==='flip'?Math.max(.05,e):.5+.5*e,s.effect==='flip'?1:.5+.5*e);ctx.translate(-tw/2,-size/2);}
 if(s.effect==='orbit'){ctx.translate(-d,Math.sin((1-p)*Math.PI)*d);ctx.rotate((1-e)*-.35);}
 if(s.effect==='focus'&&p<1)ctx.filter=`blur(${Math.max(0,d*.15)}px)`;
 // Wipe travel includes the left glyph-overhang allowance, so at
 // epsilon progress the clip edge is still left of the ink instead
 // of exposing the overhang at full alpha in one frame. The sliver
 // also ignites over the first third (same raised cosine as the
 // lyric mask); from e=.35 on the wipe is full-alpha as before.
 if(s.effect==='wipe'){ctx.beginPath();ctx.rect(-size*.15,-size,(tw+size*.15)*e,size*3);ctx.clip();}
 if(s.effect==='type'&&typeRevealAlpha(p)<=0){ctx.restore();return;}
 if(s.effect==='gradient'&&tw>0){const g=ctx.createLinearGradient(0,0,tw,0);const base=typeof ctx.fillStyle==='string'?ctx.fillStyle:'#ffffff';g.addColorStop(0,base);g.addColorStop(clamp(e,.001,.999),s.accent);g.addColorStop(1,base);ctx.fillStyle=g;}
 if(s.effect==='type')ctx.globalAlpha*=typeRevealAlpha(p);
 else if(s.effect==='wipe')ctx.globalAlpha*=(1-Math.cos(Math.PI*Math.min(1,e/.35)))/2;
 else ctx.globalAlpha*=e;
 ctx.fillText(token,0,0);ctx.restore();});});ctx.restore();
}
