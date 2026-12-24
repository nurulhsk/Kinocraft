import { applySongWordTimes, beatPulse, type SongWord } from './songLyrics';
import type { CaptionStyleConfig } from '../types/studio';
import { buildTimedCaptionWords } from './captionEngine';
import { captionWordColor } from './captionWordPose';

export const LYRIC_LAYOUTS = ['poetry','editorial','nostalgia','romance','echo','asymmetric','centerpiece','split','diagonal','orbit','poster','underline','ribbon','two-column','staircase','headline','grid','corner','radial','frame','mirror','side-note','cards','cross','arch','baseline','book','spotlight','marquee','spectrum'] as const;
export const LYRIC_ANIMATIONS = ['cascade','slide','typewriter','mask','elastic','float','replacement','karaoke','focus','echo','split','dissolve','impact','rotate','blur'] as const;
export type LyricLayout = typeof LYRIC_LAYOUTS[number];
export type LyricAnimation = typeof LYRIC_ANIMATIONS[number];
export interface LyricWordStyle { text:string; color:string; size:number; rotation:number; opacity:number; }
export interface LyricSettings { wordTimes?: Record<string,SongWord[]>; beatTimes?: Record<string,number[]>; beatReactive?: boolean; wordStyles?: Record<string, Record<number,LyricWordStyle>>; layout: LyricLayout; animation: LyricAnimation; size: number; speed: number; x: number; y: number; width: number; spacing: number; rotation: number; background: 'transparent'|'solid'|'gradient'; color: string; accent: string; backgroundColor: string; font: 'serif'|'sans'|'mono'; intensity: number; }
export const LYRIC_DEFAULT: LyricSettings = {layout:'poetry',animation:'cascade',size:1,speed:1,x:50,y:50,width:85,spacing:1.15,rotation:0,background:'transparent',color:'#F5EEE4',accent:'#E4BFA1',backgroundColor:'#15151C',font:'serif',intensity:1};
export const LYRIC_PRESETS: {name:string; layout:LyricLayout; animation:LyricAnimation; font:LyricSettings['font']}[] = [
{name:'Cinematic Poetry',layout:'poetry',animation:'cascade',font:'serif'}, {name:'Editorial Kinetic',layout:'editorial',animation:'impact',font:'sans'}, {name:'Bengali Nostalgia',layout:'nostalgia',animation:'mask',font:'serif'}, {name:'Hindi Romance',layout:'romance',animation:'float',font:'serif'}, {name:'Echo Typography',layout:'echo',animation:'echo',font:'sans'}, {name:'Minimal Storytelling',layout:'asymmetric',animation:'slide',font:'serif'}, {name:'Single Word Focus',layout:'centerpiece',animation:'replacement',font:'sans'}, {name:'Split Verse',layout:'split',animation:'split',font:'serif'}, {name:'Diagonal Rhythm',layout:'diagonal',animation:'rotate',font:'sans'}, {name:'Orbital Verse',layout:'orbit',animation:'elastic',font:'sans'}, {name:'Bold Poster',layout:'poster',animation:'focus',font:'sans'}, {name:'Underlined Verse',layout:'underline',animation:'karaoke',font:'serif'},
{name:'Ribbon Verse',layout:'ribbon',animation:'slide',font:'sans'}, {name:'Two Columns',layout:'two-column',animation:'mask',font:'serif'}, {name:'Staircase Poetry',layout:'staircase',animation:'cascade',font:'sans'}, {name:'Headline and Whisper',layout:'headline',animation:'focus',font:'serif'}, {name:'Typographic Mosaic',layout:'grid',animation:'elastic',font:'sans'}, {name:'Corner Dialogue',layout:'corner',animation:'split',font:'serif'}, {name:'Radial Lettering',layout:'radial',animation:'rotate',font:'sans'}, {name:'Framed Verse',layout:'frame',animation:'dissolve',font:'serif'}, {name:'Mirror Verse',layout:'mirror',animation:'echo',font:'serif'}, {name:'Margin Notes',layout:'side-note',animation:'typewriter',font:'mono'}, {name:'Lyric Cards',layout:'cards',animation:'cascade',font:'sans'}, {name:'Cross Composition',layout:'cross',animation:'slide',font:'sans'}, {name:'Arc of Words',layout:'arch',animation:'float',font:'serif'}, {name:'Horizontal Chorus',layout:'baseline',animation:'karaoke',font:'sans'}, {name:'Open Book',layout:'book',animation:'mask',font:'serif'}, {name:'Spotlight Verse',layout:'spotlight',animation:'focus',font:'serif'}, {name:'Rolling Marquee',layout:'marquee',animation:'slide',font:'sans'}, {name:'Spectrum Lyrics',layout:'spectrum',animation:'impact',font:'sans'}];
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function normalizeLyric(value?: Partial<LyricSettings>): LyricSettings {
 const v={...LYRIC_DEFAULT,...value};
 const num=(n:number,d:number,a:number,b:number)=>Number.isFinite(n)?clamp(n,a,b):d;
 const color=(c:string,d:string)=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)?c:d;
 return {...v,color:color(v.color,LYRIC_DEFAULT.color),accent:color(v.accent,LYRIC_DEFAULT.accent),backgroundColor:color(v.backgroundColor,LYRIC_DEFAULT.backgroundColor),layout:LYRIC_LAYOUTS.includes(v.layout)?v.layout:'poetry',animation:LYRIC_ANIMATIONS.includes(v.animation)?v.animation:'cascade',size:num(v.size,1,.4,2),speed:num(v.speed,1,.25,4),x:num(v.x,50,0,100),y:num(v.y,50,0,100),width:num(v.width,85,20,100),spacing:num(v.spacing,1.15,.8,2),rotation:num(v.rotation,0,-45,45),intensity:num(v.intensity,1,0,2),font:['serif','sans','mono'].includes(v.font)?v.font:'serif',background:['transparent','solid','gradient'].includes(v.background)?v.background:'transparent'};
}
// Grapheme-safe reveal for Indic scripts and combining marks.
const graphemeParts=(text:string)=>Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),s=>s.segment);
export function revealGraphemes(text:string, progress:number):string {
 const parts=graphemeParts(text);
 return parts.slice(0,Math.ceil(parts.length*clamp(progress))).join('');
}
/**
 * Typewriter reveal state: settled graphemes plus the one now inking.
 *
 * The painter used to draw revealGraphemes' ceil() prefix at full
 * alpha, centred on the *partial* width — so every new grapheme
 * popped in at alpha 1 and shoved all previous glyphs half a
 * character left in the same frame (and the size could shrink
 * mid-word when the growing prefix crossed the layout limit).
 * Here the current grapheme inks over its own slot on a raised
 * cosine (zero slope at both ends, full exactly at the slot end,
 * so completion timing is unchanged), and the painter anchors the
 * segments to the full word width, so settled glyphs never move.
 */
/**
 * Typewriter progress on the spoken window, like karaoke.
 *
 * The painter used to feed the reveal the generic entrance
 * progress: 150ms of anticipation over a denominator capped at
 * 0.6s. So letters leaked in before the word was sung, a normal
 * 0.3s word was fully typed ~60ms after it started, and a 2s
 * held word finished typing 0.45s in and then sat static for
 * the remaining 1.55s of singing. Typewriter is a spoken-sync
 * animation, not an entrance: progress is the fraction of the
 * word's own window that has been sung (the user's speed still
 * scales it), exactly 0 at the start and 1 at the end.
 */
export function lyricTypewriterProgress(startSec:number,endSec:number,time:number,speed=1):number{
 if(![startSec,endSec,time,speed].every(Number.isFinite)||endSec<=startSec||speed<=0)return 0;
 return clamp((time-startSec)*speed/(endSec-startSec));
}
export interface LyricTypewriterReveal { settled:string; current:string; currentAlpha:number; }
export function lyricTypewriterReveal(text:string,progress:number):LyricTypewriterReveal{
 const parts=graphemeParts(text);
 if(!parts.length)return{settled:'',current:'',currentAlpha:0};
 const p=clamp(Number.isFinite(progress)?progress:0);
 if(p>=1)return{settled:text,current:'',currentAlpha:1};
 const slot=p*parts.length,index=Math.min(parts.length-1,Math.floor(slot)),frac=slot-index;
 return{settled:parts.slice(0,index).join(''),current:parts[index],currentAlpha:(1-Math.cos(Math.PI*frac))/2};
}
/**
 * Karaoke accent ignition. The accent overlay is clipped to the
 * spoken fraction of the word; drawn at full alpha, the first
 * 60fps frame of a 0.3s word already showed 5.6% of the word in
 * full accent — a hard sliver, unlike the mask/wipe reveals which
 * ignite over their first third. Same raised-cosine ignition here:
 * full accent alpha from 35% of the spoken window on, exact 0/1
 * ends, clip travel unchanged.
 */
export function lyricKaraokeAccentAlpha(spokenProgress:number):number{
 const q=clamp(Number.isFinite(spokenProgress)?spokenProgress:0);
 return (1-Math.cos(Math.PI*Math.min(1,q/.35)))/2;
}
/**
 * Underline bar progress on the spoken window.
 *
 * The painter used to grow the bar with the generic entrance
 * progress (150ms anticipation, denominator capped at 0.6s) and
 * linearly: for a normal 0.3s word the bar was already 71% drawn
 * in the frame the word started being sung, reached full width
 * 60ms in, then sat static for the rest of the word — and its
 * edge velocity teleported from 0 to full rate and dead-stopped
 * at full width. A 2s held word was fully underlined 0.45s in.
 *
 * The underline is a spoken-sync mark like karaoke/typewriter:
 * nothing before the word starts, half width at its midpoint,
 * full exactly at its end, sung words stay underlined. The edge
 * travels on a raised cosine (zero velocity at both ends, peak
 * 1.57x mid-word), so the first 60fps frame of a 0.3s word
 * draws 0.8% of the bar instead of a linear 5.6% lurch. The
 * user's speed still scales it, as with typewriter.
 */
export function lyricUnderlineProgress(startSec:number,endSec:number,time:number,speed=1):number{
 if(![startSec,endSec,time,speed].every(Number.isFinite)||endSec<=startSec||speed<=0)return 0;
 const q=clamp((time-startSec)*speed/(endSec-startSec));
 return (1-Math.cos(Math.PI*q))/2;
}
/**
 * Elastic lyric-word scale, released from rest.
 *
 * The old formula added a raw sine wiggle on top of the sine
 * ease-out: its slope at p=0 was ~2.67 scale units per progress
 * unit, so on a typical 0.3s word entrance the very first 60fps
 * frame jumped scale by 0.138 (0.5 -> 0.638) while the word was
 * still fading in — a pop, not an elastic settle, and at
 * intensity 2 the first frame jumped 0.276. The wiggle also
 * barely overshot (max scale 1.016), so it paid the lurch
 * without the playful character.
 *
 * This is a true damped spring (zeta 0.6) driving the same
 * 0.5*intensity travel: zero initial velocity, first 60fps
 * frame of a 0.3s entrance moves scale ~0.032, peak velocity
 * ~3.5x mean, one clear ~4.9% overshoot at intensity 1, then
 * settles exactly on 1. Endpoints are unchanged (start
 * 1-0.5*intensity, end 1), so layouts and alpha are untouched.
 */
export function lyricElasticScale(p:number,intensity:number):number{
 const u=clamp(Number.isFinite(p)?p:0);
 const amp=.5*clamp(Number.isFinite(intensity)?intensity:0,0,2);
 if(u<=0)return 1-amp;
 if(u>=1)return 1;
 // zeta=0.6, omega=7: wd=5.6, zeta/sqrt(1-zeta^2)=0.75.
 // The linear term cancels the spring's residual at u=1
 // (raw(1)=0.99547) so the settle lands exactly on target.
 const spring=1-Math.exp(-4.2*u)*(Math.cos(5.6*u)+.75*Math.sin(5.6*u))+.00453*u;
 return 1-amp+amp*spring;
}
/**
 * Ambient-motion onset envelope (float bob, marquee sway).
 *
 * These two motions are driven by raw caption time, so they used
 * to start at full velocity on the first frame: the marquee row
 * teleported to 7.2% of frame width per second of sway while the
 * words were still igniting, and float words were already
 * displaced up to 6 units at arbitrary phase, moving at up to
 * 12 units/s, in the frame they faded in. Every other loop in
 * the app ramps its amplitude from rest; these were the
 * exceptions. Raised-cosine over the first 0.9s of the caption
 * (zero slope at both ends), exact 0 at t=0 and exact 1 from
 * 0.9s on — sway/bob phase and peak amplitude unchanged, later
 * pages and the preset preview (drawn near the window end)
 * untouched.
 */
export function lyricAmbientEnvelope(time:number):number{
 if(!Number.isFinite(time))return 1;
 const u=clamp(time/.9);
 return (1-Math.cos(Math.PI*u))/2;
}
export function lyricMotionAt(animation:LyricAnimation,p:number,t:number,i:number,intensity:number){
 // Ease-out depart quintic, same curve as layer/type entrances:
 // front-loaded (70% by midpoint) but departs at 0.6x mean, not
 // sine-out's maximal 1.57x at p=0. A lyric word's entrance window
 // is short (denominator ~0.21s for a 0.3s word), so sine-out put
 // 12.4% of the whole slide/fade into the first 60fps frame — the
 // word teleported in at full speed. Quintic first frame ~6.7%
 // at that window, ~1.9% at the 0.6s cap; peak ~1.65x, exact ends.
 p=clamp(p); const e=p<=0?0:p>=1?1:p*(0.6+p*(3.4+p*(-3.8+0.8*p*p))), q=(1-e)*intensity; let x=0,y=0,scale=1,angle=0,alpha=e,mask=1,blur=0;
 switch(animation){
 case 'cascade': y=35*q;break; case 'slide':x=90*q;break; case 'typewriter':alpha=1;break;
 // Mask travel stays e, but the revealed sliver ignites over the
 // first third instead of appearing at full alpha: at a 0.21s word
 // window the first 60fps frame already exposed 6.7% of the word
 // width at alpha 1. Raised-cosine ignition keeps the mask-led
 // character (full alpha from e=.35 on) with no first-frame pop.
 case 'mask':mask=e;alpha=(1-Math.cos(Math.PI*Math.min(1,e/.35)))/2;break;
 case 'elastic':scale=lyricElasticScale(p,intensity);break;case 'float':y=Math.sin(t*2+i)*6*intensity*lyricAmbientEnvelope(t);break;
 case 'replacement':y=-45*q;scale=.8+.2*e;break;case 'karaoke':alpha=1;break;case 'focus':scale=.65+.35*e;break;
 case 'echo':x=-20*q;break;case 'split':x=(i%2?1:-1)*90*q;break;
 // Dissolve is a pure fade, so it takes the symmetric raised
 // cosine every other fade in the app uses (bridge dissolve,
 // layer exit fade, lyric page crossfade) — gentle at both
 // ends, half alpha at midpoint. Raw alpha=p was the one
 // linear fade left: alpha velocity teleported from 0 to full
 // rate on the first frame (7.9% of the whole fade in one
 // 60fps frame at a 0.21s word window) and cut to a dead stop
 // at full alpha on the last. Raised cosine first/last frame
 // ~1.5%, peak 1.57x mid-fade, exact 0/1 ends.
 case 'dissolve':alpha=(1-Math.cos(Math.PI*p))/2;break;
 case 'impact':scale=1+1.2*q;break;case 'rotate':angle=-.5*q;break;case 'blur':blur=12*q;break;
 } return {x,y,scale,angle,alpha,mask,blur};
}
/**
 * One lyric word's spoken-window timing curves.
 *
 * The painter used to switch state discretely at the word boundary:
 * a karaoke word sat at 0.4 alpha while future and jumped to full
 * alpha in the single frame it became active (a 0.6 alpha teleport
 * every word), and a non-key word's colour switched base->accent at
 * its start and back at its end in one frame each. Preview and
 * export share this painter, so both popped identically.
 *
 * `arrival` is the karaoke undim: raised-cosine over the 150ms
 * before the word is spoken (the onset is known, so the rise is
 * anticipation, like the beat pulse), exactly 1 from the start
 * onward — sung words stay full. `emphasis` is the colour curve:
 * the same rise, held through the spoken window, then a 150ms
 * raised-cosine settle back after the end. Both have zero
 * derivative at the boundary, so no 60fps frame carries a jump;
 * gapless neighbours overlap (next already full at its start while
 * the previous settles), so colour hands over instead of swapping.
 */
export function lyricWordTiming(startSec:number,endSec:number,time:number):{arrival:number;emphasis:number}{
 if(![startSec,endSec,time].every(Number.isFinite)||endSec<startSec)return{arrival:0,emphasis:0};
 const raised=(u:number)=>{const c=clamp(u);return(1-Math.cos(Math.PI*c))/2;};
 const arrival=time>=startSec?1:raised((time-startSec+.15)/.15);
 const emphasis=time<startSec?arrival:time<=endSec?1:1-raised((time-endSec)/.15);
 return{arrival,emphasis};
}

/**
 * Page-change crossfade for paged lyric layouts.
 *
 * The painter used to draw exactly one page: the frame the active
 * word crossed a page boundary the whole previous page vanished
 * and the next appeared at full strength — a hard cut every page,
 * and in centerpiece/spotlight (one word per page) a hard cut on
 * every single word, whatever animation was chosen. The switch
 * moment is the outgoing page's last word end (when the active
 * index flips); the crossfade is centred on it, raised-cosine,
 * equal-power alphas (squares summing to 1, so the frame does not dip dark mid-turn), half-window capped at 40% of
 * the shorter neighbouring word so fast words never ghost through
 * two boundaries at once.
 */
export function lyricPageCrossfade(switchSec:number,time:number,halfWindow=.18):{incoming:number;outgoing:number}{
 if(![switchSec,time,halfWindow].every(Number.isFinite)||halfWindow<=0)return{incoming:1,outgoing:0};
 const u=clamp((time-switchSec+halfWindow)/(2*halfWindow));
 const fade=(1-Math.cos(Math.PI*u))/2;
 return{incoming:Math.sqrt(fade),outgoing:Math.sqrt(1-fade)};
}
/**
 * Layout-decoration ignition (frame / book spine / spotlight /
 * marquee rails).
 *
 * The painter used to draw these scene-level decorations at full
 * alpha from the very first frame, while every word was still
 * fading/sliding in on its entrance — the frame popped in at full
 * strength around an empty composition, then the words ignited
 * inside it. Decorations now ignite with the words: raised-cosine
 * over the first 0.45s of the caption window (capped at half the
 * window so a short caption still reaches full strength by its
 * midpoint), zero slope at both ends, exact 0 at t=0 and exact 1
 * from the window end on. Mid-scene seeks and the preset preview
 * (drawn near the window end) are unchanged.
 */
export function lyricDecorationAlpha(time:number,duration:number):number{
 if(![time,duration].every(Number.isFinite)||duration<=0)return 1;
 const window=Math.min(.45,duration/2);
 const u=clamp(time/window);
 return (1-Math.cos(Math.PI*u))/2;
}
/** Shared deterministic Canvas painter. The caller owns the caption timing window. */
export function drawLyricMotion(ctx:CanvasRenderingContext2D,text:string,duration:number,time:number,w:number,h:number,style:CaptionStyleConfig, highlights:number[]=[], sceneId?:string){
 if(!text.trim()||duration<=0||w<=0||h<=0)return;
 const s=normalizeLyric(style.lyricMotion); const t=clamp(time,0,duration); const units=Math.min(w,h)/500;
 const words=applySongWordTimes(buildTimedCaptionWords(text,duration,{textCase:'normal',autoEmphasizeKeywords:false,manualHighlights:highlights}),sceneId?s.wordTimes?.[sceneId]:undefined,duration);
 if(!words.length)return;
 const active=Math.max(0,words.findIndex(a=>t<a.endSec)); const index=t>=words[words.length-1].endSec?words.length-1:active;
 // Page long captions instead of squeezing the entire song into one composition.
 const per=s.layout==='centerpiece'||s.layout==='spotlight'?1: ['orbit','radial','cross'].includes(s.layout)?5: ['baseline','marquee'].includes(s.layout)?3:6;
 const baseIndex=Math.floor(index/per)*per;
 const family=s.font==='serif'?'Georgia, "Noto Serif Bengali", "Noto Serif Devanagari", serif':s.font==='mono'?'monospace':'Arial, "Noto Sans Bengali", "Noto Sans Devanagari", sans-serif';
 const maxW=w*s.width/100; const base=Math.min(w*.13,h*.11)*s.size;
 ctx.save(); ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
 if(s.background!=='transparent'){if(s.background==='gradient'){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,s.backgroundColor);g.addColorStop(1,'#08090D');ctx.fillStyle=g;}else ctx.fillStyle=s.backgroundColor;ctx.fillRect(0,0,w,h);}
 ctx.translate(w*s.x/100,h*s.y/100);ctx.rotate(s.rotation*Math.PI/180);ctx.textAlign='center';ctx.textBaseline='middle';
 // Decorations ignite with the words instead of popping in at
 // full alpha around an empty composition on frame one.
 const decoAlpha=lyricDecorationAlpha(t,duration);ctx.globalAlpha=decoAlpha;
 if(s.layout==='frame'){ctx.strokeStyle=s.accent;ctx.lineWidth=units;ctx.strokeRect(-maxW*.48,-h*.39,maxW*.96,h*.78);}
 if(s.layout==='book'){ctx.strokeStyle=s.accent;ctx.globalAlpha=.5*decoAlpha;ctx.beginPath();ctx.moveTo(0,-h*.32);ctx.lineTo(0,h*.32);ctx.stroke();ctx.globalAlpha=decoAlpha;}
 if(s.layout==='spotlight'){const g=ctx.createRadialGradient(0,0,0,0,0,maxW*.48);g.addColorStop(0,s.accent+'35');g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(-maxW*.48,-maxW*.48,maxW*.96,maxW*.96);}
 if(s.layout==='marquee'){ctx.strokeStyle=s.accent;ctx.lineWidth=units;for(const sy of [-1,1]){ctx.beginPath();ctx.moveTo(-maxW/2,sy*base);ctx.lineTo(maxW/2,sy*base);ctx.stroke();}}
 ctx.globalAlpha=1;
 
 const drawPage=(page:typeof words,alphaMul:number)=>{
 if(alphaMul<=0||!page.length)return;
 const n=page.length; const step=Math.min(base*s.spacing,h*.72/Math.max(1,n));
 page.forEach((word,i)=>{
 const emphasized=highlights.includes(word.index), key=emphasized||i===Math.floor(n/2); let x=0,y=(i-(n-1)/2)*step, size=base, angle=0, weight=700;
 switch(s.layout){case 'poetry':size*=key?1.2:.72;weight=500;break;case 'editorial':x=(i%2?1:-1)*maxW*.12;size*=key?1.35:.8;weight=900;break;case 'nostalgia':size*=.85;weight=500;break;case 'romance':x=Math.sin(i)*maxW*.12;size*=key?1.15:.78;weight=500;break;case 'echo':size*=.94;break;case 'asymmetric':x=(i/Math.max(1,n-1)-.5)*maxW*.45;size*=key?1.1:.75;break;case 'centerpiece':y=0;size*=1.65;break;case 'split':x=(i%2?1:-1)*maxW*.24;size*=.8;break;case 'diagonal':x=(i-(n-1)/2)*maxW*.09;angle=-.15;size*=.85;break;case 'orbit':{const a=i*2*Math.PI/n-Math.PI/2;x=Math.cos(a)*maxW*.27;y=Math.sin(a)*Math.min(h*.25,maxW*.28);size*=.55;break;}case 'poster':weight=900;size*=key?1.5:.8;break;case 'underline':size*=.8;break;
 case 'ribbon':x=(i%2?1:-1)*maxW*.09;size*=.65;break;
 case 'two-column':x=(i%2?1:-1)*maxW*.25;y=(Math.floor(i/2)-(Math.ceil(n/2)-1)/2)*step*1.6;size*=.65;break;
 case 'staircase':x=(i-(n-1)/2)*maxW*.13;y=(i-(n-1)/2)*step*.85;size*=.68;break;
 case 'headline':y=i===0?-h*.22:-h*.05+(i-1)*step*.65;size*=i===0?1.6:.55;weight=i===0?900:500;break;
 case 'grid':x=(i%3-1)*maxW*.33;y=(Math.floor(i/3)-(Math.ceil(n/3)-1)/2)*step*2;size*=.5;break;
 case 'corner':x=(i<Math.ceil(n/2)?-1:1)*maxW*.22;y=(i<Math.ceil(n/2)?-h*.15:h*.15)+(i%Math.ceil(n/2)-1)*step*.8;size*=.65;break;
 case 'radial':{const a=i*2*Math.PI/n-Math.PI/2;x=Math.cos(a)*maxW*.32;y=Math.sin(a)*Math.min(h*.22,maxW*.32);angle=a+Math.PI/2;if(angle>Math.PI/2&&angle<Math.PI*1.5)angle+=Math.PI;size*=.48;break;}
 case 'frame':size*=.65;break;
 case 'mirror':size*=.76;break;
 case 'side-note':x=i===0?-maxW*.12:maxW*.18;size*=i===0?1.35:.52;weight=i===0?900:500;break;
 case 'cards':x=(i%2?1:-1)*maxW*.24;y=(Math.floor(i/2)-(Math.ceil(n/2)-1)/2)*step*1.8;size*=.62;break;
 case 'cross':{const points=[[0,0],[-.34,0],[.34,0],[0,-.24],[0,.24]];x=points[i][0]*maxW;y=points[i][1]*h;size*=i===0?1:.55;break;}
 case 'arch':{const a=(i/Math.max(1,n-1)-.5)*Math.PI*.8;x=Math.sin(a)*maxW*.38;y=-Math.cos(a)*h*.18;angle=a;size*=.55;break;}
 case 'baseline':x=(i-(n-1)/2)*maxW*.32;y=0;size*=.65;break;
 case 'book':x=(i<Math.ceil(n/2)?-1:1)*maxW*.25;y=(i%Math.ceil(n/2)-(Math.ceil(n/2)-1)/2)*step*1.2;size*=.57;weight=500;break;
 case 'spotlight':y=0;size*=1.5;break;
 case 'marquee':x=(i-(n-1)/2)*maxW*.34+(Math.sin(t*.9)*maxW*.08*lyricAmbientEnvelope(t));y=0;size*=.7;weight=900;break;
 case 'spectrum':x=(i%2?1:-1)*maxW*.13;size*=.55+i*.15;break;
 }
 const custom=sceneId?s.wordStyles?.[sceneId]?.[word.index]:undefined; const override=custom?.text===word.rawText?custom:undefined; if(override){size*=clamp(override.size,.5,2);angle+=clamp(override.rotation,-45,45)*Math.PI/180;}
 const p=clamp((t-word.startSec+Math.min(.15,duration*.08))*s.speed/Math.max(.08,Math.min(.6,(word.endSec-word.startSec)*.7)));
 const m=lyricMotionAt(s.animation,p,t,i,s.intensity); const timing=lyricWordTiming(word.startSec,word.endSec,t);
 const label=word.rawText;const typeProgress=s.animation==='typewriter'?lyricTypewriterProgress(word.startSec,word.endSec,t,s.speed):0;const reveal=s.animation==='typewriter'?lyricTypewriterReveal(label,typeProgress):undefined;if(!label||(reveal&&typeProgress<=0))return;
 ctx.save();ctx.translate(x+m.x*units,y+m.y*units);ctx.rotate(angle+m.angle);const pulse=s.beatReactive&&sceneId?1+.08*beatPulse(s.beatTimes?.[sceneId]??[],t):1;ctx.scale(m.scale*pulse,m.scale*pulse);ctx.globalAlpha=clamp(alphaMul*m.alpha*(s.animation==='karaoke'?.4+.6*timing.arrival:1)*(override?clamp(override.opacity):1));
 ctx.font=`${weight} ${size}px ${family}`;const measured=ctx.measureText(label).width;const limit=maxW*(s.layout==='cross'?(i===0?.29:.23):s.layout==='arch'?.20:['grid','baseline','marquee','radial','arch','cross'].includes(s.layout)?.29:['split','orbit','two-column','corner','book','cards'].includes(s.layout)?.43:.76);if(measured>limit){size*=limit/measured;ctx.font=`${weight} ${size}px ${family}`;}
 const tw=ctx.measureText(label).width;
 // Typewriter segments anchor to the full word width (tw), not the
 // revealed prefix: settled glyphs keep their final positions while
 // the current grapheme inks in, instead of the whole partial word
 // re-centring — and jumping left — on every new grapheme.
 const drawLabel=(dx:number,dy:number)=>{
  if(!reveal){ctx.fillText(label,dx,dy);return;}
  const baseAlpha=ctx.globalAlpha,align=ctx.textAlign;ctx.textAlign='left';
  if(reveal.settled)ctx.fillText(reveal.settled,-tw/2+dx,dy);
  if(reveal.current&&reveal.currentAlpha>0){ctx.globalAlpha=baseAlpha*reveal.currentAlpha;ctx.fillText(reveal.current,-tw/2+ctx.measureText(reveal.settled).width+dx,dy);}
  ctx.globalAlpha=baseAlpha;ctx.textAlign=align;
 };
 if(s.layout==='ribbon'||s.layout==='cards'){ctx.fillStyle=s.backgroundColor;ctx.fillRect(-tw/2-size*.23,-size*.65,tw+size*.46,size*1.3);ctx.strokeStyle=s.accent;ctx.lineWidth=units;ctx.strokeRect(-tw/2-size*.23,-size*.65,tw+size*.46,size*1.3);}
 if(s.animation==='mask'){ctx.beginPath();ctx.rect(-tw/2,-size,tw*m.mask,size*2);ctx.clip();}
 if(m.blur>0)ctx.filter=`blur(${m.blur*units}px)`;
 if(s.layout==='echo'||s.animation==='echo'){ctx.fillStyle=s.accent;const a=ctx.globalAlpha;for(let k=3;k>=1;k--){ctx.globalAlpha=a*.11;drawLabel(k*5*units,k*7*units);}ctx.globalAlpha=a;}
 ctx.fillStyle=override?.color??(key?s.accent:captionWordColor(s.color,s.accent,timing.emphasis));drawLabel(0,0);
 if(s.animation==='karaoke'){ctx.fillStyle=override?.color??s.color;ctx.fillText(label,0,0);const spoken=clamp((t-word.startSec)/Math.max(.001,word.endSec-word.startSec));ctx.save();ctx.beginPath();ctx.rect(-tw/2,-size,tw*spoken,size*2);ctx.clip();ctx.globalAlpha*=lyricKaraokeAccentAlpha(spoken);ctx.fillStyle=s.accent;ctx.fillText(label,0,0);ctx.restore();}
 if(s.layout==='mirror'){ctx.save();ctx.scale(1,-1);ctx.globalAlpha*=.16;ctx.fillStyle=s.accent;drawLabel(0,-size*.85);ctx.restore();}
 if(s.layout==='underline'||(s.layout==='nostalgia'&&key)){const bar=lyricUnderlineProgress(word.startSec,word.endSec,t,s.speed);if(bar>0){ctx.fillStyle=s.accent;ctx.fillRect(-tw/2,size*.6,tw*bar,Math.max(1,units*1.5));}}
 ctx.restore();
 });
 };
 // Crossfade centred on the page switch (outgoing page's last word
 // end, when the active index flips) instead of a one-frame cut.
 const curPage=words.slice(baseIndex,baseIndex+per);
 const prevPage=baseIndex>0?words.slice(baseIndex-per,baseIndex):[];
 const nextPage=words.slice(baseIndex+per,baseIndex+2*per);
 const halfFor=(a?:typeof words[number],b?:typeof words[number])=>Math.min(.18,.4*Math.min(a?a.endSec-a.startSec:.45,b?b.endSec-b.startSec:.45));
 let drew=false;
 if(prevPage.length){
  const sw=prevPage[prevPage.length-1].endSec, half=halfFor(prevPage[prevPage.length-1],curPage[0]);
  if(t>=sw&&t-sw<=half){const f=lyricPageCrossfade(sw,t,half);drawPage(prevPage,f.outgoing);drawPage(curPage,f.incoming);drew=true;}
 }
 if(!drew&&nextPage.length&&curPage.length){
  const sw=curPage[curPage.length-1].endSec, half=halfFor(curPage[curPage.length-1],nextPage[0]);
  if(t<sw&&sw-t<=half){const f=lyricPageCrossfade(sw,t,half);drawPage(curPage,f.outgoing);drawPage(nextPage,f.incoming);drew=true;}
 }
 if(!drew)drawPage(curPage,1);
 ctx.restore();
}

/** Plain LRC timestamp lines, including repeated timestamps. Enhanced word-level tags are not supported. */
export function parseLyricLrc(source:string,duration:number):import('./subtitles').SubtitleCue[]{
 const rows:{startSec:number;text:string}[]=[];
 let offset=0;
 for(const raw of source.replace(/^\uFEFF/,'').split(/\r?\n/)){
  const off=/^\[offset:([+-]?\d+)\]$/i.exec(raw.trim());if(off){offset=+off[1]/1000;continue;}
  const stamps=[...raw.matchAll(/\[(\d+):([0-5]\d)(?:[.:](\d{1,3}))?\]/g)];if(!stamps.length)continue;
  const text=raw.replace(/\[(\d+):([0-5]\d)(?:[.:](\d{1,3}))?\]/g,'').trim();
  if(/<\d+:\d+/.test(text))throw new Error('Enhanced word-level LRC is not supported. Use plain LRC.');
  for(const m of stamps)rows.push({startSec:+m[1]*60 + +m[2]+Number('0.'+(m[3]||'0')),text});
 }
 rows.forEach(r=>r.startSec+=offset);rows.sort((a,b)=>a.startSec-b.startSec);
 const result=rows.map((r,i)=>({...r,endSec:rows[i+1]?.startSec??duration})).filter(r=>r.text);
 if(!result.length)throw new Error('No timed lyrics found.');return result;
}
