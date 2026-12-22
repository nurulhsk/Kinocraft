import { applySongWordTimes, beatPulse, type SongWord } from './songLyrics';
import type { CaptionStyleConfig } from '../types/studio';
import { buildTimedCaptionWords } from './captionEngine';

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
export function revealGraphemes(text:string, progress:number):string {
 const parts=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),s=>s.segment);
 return parts.slice(0,Math.ceil(parts.length*clamp(progress))).join('');
}
export function lyricMotionAt(animation:LyricAnimation,p:number,t:number,i:number,intensity:number){
 p=clamp(p); const e=1-(1-p)**3, q=(1-e)*intensity; let x=0,y=0,scale=1,angle=0,alpha=e,mask=1,blur=0;
 switch(animation){
 case 'cascade': y=35*q;break; case 'slide':x=90*q;break; case 'typewriter':alpha=1;break; case 'mask':mask=e;alpha=1;break;
 case 'elastic':scale=1-.5*q+Math.sin(p*3*Math.PI)*(1-p)*.2*intensity;break;case 'float':y=Math.sin(t*2+i)*6*intensity;break;
 case 'replacement':y=-45*q;scale=.8+.2*e;break;case 'karaoke':alpha=1;break;case 'focus':scale=.65+.35*e;break;
 case 'echo':x=-20*q;break;case 'split':x=(i%2?1:-1)*90*q;break;case 'dissolve':alpha=p;break;
 case 'impact':scale=1+1.2*q;break;case 'rotate':angle=-.5*q;break;case 'blur':blur=12*q;break;
 } return {x,y,scale,angle,alpha,mask,blur};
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
 const baseIndex=Math.floor(index/per)*per, page=words.slice(baseIndex,baseIndex+per);
 const family=s.font==='serif'?'Georgia, "Noto Serif Bengali", "Noto Serif Devanagari", serif':s.font==='mono'?'monospace':'Arial, "Noto Sans Bengali", "Noto Sans Devanagari", sans-serif';
 const maxW=w*s.width/100; const base=Math.min(w*.13,h*.11)*s.size; const n=page.length;
 const step=Math.min(base*s.spacing,h*.72/Math.max(1,n));
 ctx.save(); ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
 if(s.background!=='transparent'){if(s.background==='gradient'){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,s.backgroundColor);g.addColorStop(1,'#08090D');ctx.fillStyle=g;}else ctx.fillStyle=s.backgroundColor;ctx.fillRect(0,0,w,h);}
 ctx.translate(w*s.x/100,h*s.y/100);ctx.rotate(s.rotation*Math.PI/180);ctx.textAlign='center';ctx.textBaseline='middle';
 if(s.layout==='frame'){ctx.strokeStyle=s.accent;ctx.lineWidth=units;ctx.strokeRect(-maxW*.48,-h*.39,maxW*.96,h*.78);}
 if(s.layout==='book'){ctx.strokeStyle=s.accent;ctx.globalAlpha=.5;ctx.beginPath();ctx.moveTo(0,-h*.32);ctx.lineTo(0,h*.32);ctx.stroke();ctx.globalAlpha=1;}
 if(s.layout==='spotlight'){const g=ctx.createRadialGradient(0,0,0,0,0,maxW*.48);g.addColorStop(0,s.accent+'35');g.addColorStop(1,'transparent');ctx.fillStyle=g;ctx.fillRect(-maxW*.48,-maxW*.48,maxW*.96,maxW*.96);}
 if(s.layout==='marquee'){ctx.strokeStyle=s.accent;ctx.lineWidth=units;for(const sy of [-1,1]){ctx.beginPath();ctx.moveTo(-maxW/2,sy*base);ctx.lineTo(maxW/2,sy*base);ctx.stroke();}}
 
 page.forEach((word,i)=>{
 const isActive=word.index===index, emphasized=highlights.includes(word.index), key=emphasized||i===Math.floor(n/2); let x=0,y=(i-(n-1)/2)*step, size=base, angle=0, weight=700;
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
 case 'marquee':x=(i-(n-1)/2)*maxW*.34+(Math.sin(t*.9)*maxW*.08);y=0;size*=.7;weight=900;break;
 case 'spectrum':x=(i%2?1:-1)*maxW*.13;size*=.55+i*.15;break;
 }
 const custom=sceneId?s.wordStyles?.[sceneId]?.[word.index]:undefined; const override=custom?.text===word.rawText?custom:undefined; if(override){size*=clamp(override.size,.5,2);angle+=clamp(override.rotation,-45,45)*Math.PI/180;}
 const p=clamp((t-word.startSec+Math.min(.15,duration*.08))*s.speed/Math.max(.08,Math.min(.6,(word.endSec-word.startSec)*.7)));
 const m=lyricMotionAt(s.animation,p,t,i,s.intensity); const future=t<word.startSec;
 let label=word.rawText;if(s.animation==='typewriter')label=revealGraphemes(label,p);if(!label)return;
 ctx.save();ctx.translate(x+m.x*units,y+m.y*units);ctx.rotate(angle+m.angle);const pulse=s.beatReactive&&sceneId?1+.08*beatPulse(s.beatTimes?.[sceneId]??[],t):1;ctx.scale(m.scale*pulse,m.scale*pulse);ctx.globalAlpha=clamp(m.alpha*(future&&s.animation==='karaoke'?.4:1)*(override?clamp(override.opacity):1));
 ctx.font=`${weight} ${size}px ${family}`;const measured=ctx.measureText(label).width;const limit=maxW*(s.layout==='cross'?(i===0?.29:.23):s.layout==='arch'?.20:['grid','baseline','marquee','radial','arch','cross'].includes(s.layout)?.29:['split','orbit','two-column','corner','book','cards'].includes(s.layout)?.43:.76);if(measured>limit){size*=limit/measured;ctx.font=`${weight} ${size}px ${family}`;}
 const tw=ctx.measureText(label).width;
 if(s.layout==='ribbon'||s.layout==='cards'){ctx.fillStyle=s.backgroundColor;ctx.fillRect(-tw/2-size*.23,-size*.65,tw+size*.46,size*1.3);ctx.strokeStyle=s.accent;ctx.lineWidth=units;ctx.strokeRect(-tw/2-size*.23,-size*.65,tw+size*.46,size*1.3);}
 if(s.animation==='mask'){ctx.beginPath();ctx.rect(-tw/2,-size,tw*m.mask,size*2);ctx.clip();}
 if(m.blur>0)ctx.filter=`blur(${m.blur*units}px)`;
 if(s.layout==='echo'||s.animation==='echo'){ctx.fillStyle=s.accent;const a=ctx.globalAlpha;for(let k=3;k>=1;k--){ctx.globalAlpha=a*.11;ctx.fillText(label,k*5*units,k*7*units);}ctx.globalAlpha=a;}
 ctx.fillStyle=override?.color??(key||isActive?s.accent:s.color);ctx.fillText(label,0,0);
 if(s.animation==='karaoke'){ctx.fillStyle=override?.color??s.color;ctx.fillText(label,0,0);ctx.save();ctx.beginPath();ctx.rect(-tw/2,-size,tw*clamp((t-word.startSec)/Math.max(.001,word.endSec-word.startSec)),size*2);ctx.clip();ctx.fillStyle=s.accent;ctx.fillText(label,0,0);ctx.restore();}
 if(s.layout==='mirror'){ctx.save();ctx.scale(1,-1);ctx.globalAlpha*=.16;ctx.fillStyle=s.accent;ctx.fillText(label,0,-size*.85);ctx.restore();}
 if(s.layout==='underline'||(s.layout==='nostalgia'&&key)){ctx.fillStyle=s.accent;ctx.fillRect(-tw/2,size*.6,tw*p,Math.max(1,units*1.5));}
 ctx.restore();
 });ctx.restore();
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
