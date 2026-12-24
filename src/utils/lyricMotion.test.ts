import assert from 'node:assert/strict';
import test from 'node:test';
import { LYRIC_LAYOUTS, LYRIC_ANIMATIONS, LYRIC_PRESETS, normalizeLyric, revealGraphemes, lyricTypewriterReveal, lyricTypewriterProgress, lyricKaraokeAccentAlpha, lyricUnderlineProgress, lyricDecorationAlpha, lyricAmbientEnvelope, drawLyricMotion, lyricMotionAt, lyricElasticScale, lyricWordTiming, lyricPageCrossfade, parseLyricLrc } from './lyricMotion';
import { createDefaultCaptionStyle, applyCaptionTemplate } from './captionEngine';
import { validateCues } from './subtitles';
test('unique lyric layouts and animations',()=>{assert.equal(new Set(LYRIC_LAYOUTS).size,30);assert.equal(new Set(LYRIC_ANIMATIONS).size,15);assert.equal(new Set(LYRIC_PRESETS.map(p=>p.layout)).size,30)});
test('invalid settings normalized',()=>{const s=normalizeLyric({size:Infinity,x:-100,rotation:90});assert.equal(s.size,1);assert.equal(s.x,0);assert.equal(s.rotation,45)});
test('grapheme reveal does not cut Indic syllables',()=>{assert.equal(revealGraphemes('কি',.5),'কি');assert.equal(revealGraphemes('कि',.5),'कि');assert.equal(revealGraphemes('কি',0),'')});
test('motion is deterministic and finite',()=>{for(const a of LYRIC_ANIMATIONS){const v=lyricMotionAt(a,.3,1,2,1);assert.deepEqual(v,lyricMotionAt(a,.3,1,2,1));assert.ok(Object.values(v).every(Number.isFinite))}});
test('standard preset exits lyric mode without changing its base style',()=>{const base=createDefaultCaptionStyle();assert.deepEqual(applyCaptionTemplate({...base,lyricMotion:normalizeLyric()},'karaoke-pill'),base)});
test('LRC timing and multilingual text',()=>{const cues=parseLyricLrc('[00:01.25]হৃদয়ে\n[00:03.50]कुछ बातें',5);assert.equal(cues[0].startSec,1.25);assert.equal(cues[0].endSec,3.5);assert.equal(cues[1].text,'कुछ बातें');assert.equal(validateCues(cues,5),null)});
test('lyric entrance departs gently, no cubic/sine lurch',()=>{const a=lyricMotionAt('slide',0,0,0,1),b=lyricMotionAt('slide',.25,0,0,1),c=lyricMotionAt('slide',1,0,0,1);assert.equal(a.x,90);assert.equal(c.x,0);assert.ok(b.x>90*.55&&b.x<90*.72,`first quarter travel ${(1-b.x/90).toFixed(3)}`);let peak=0,prev=lyricMotionAt('cascade',0,0,0,1).y;for(let i=1;i<=60;i++){const y=lyricMotionAt('cascade',i/60,0,0,1).y;peak=Math.max(peak,(prev-y)*60/35);prev=y}assert.ok(peak<1.7,`peak velocity ${peak}`);const first=90-lyricMotionAt('slide',1/12.6,0,0,1).x;assert.ok(first/90<.075,`first 60fps frame at .21s window ${(first/90).toFixed(3)}`)});
test('dissolve fade is gentle at both ends, not linear',()=>{
 // Pure fade takes the raised cosine bridge/exit/page fades use.
 // Raw alpha=p put 7.9% of the fade in the first 60fps frame of a
 // 0.21s word window and dead-stopped at full alpha on the last.
 const a=(p:number)=>lyricMotionAt('dissolve',p,0,0,1).alpha;
 assert.equal(a(0),0);assert.equal(a(1),1);assert.ok(Math.abs(a(.5)-.5)<1e-12,'half alpha at midpoint');
 const frame=1/(60*.21);
 assert.ok(a(frame)<.02,`first frame alpha ${a(frame)}`);
 assert.ok(1-a(1-frame)<.02,`last frame alpha step ${1-a(1-frame)}`);
 let peak=0,prev=0;for(let i=1;i<=600;i++){const v=a(i/600);peak=Math.max(peak,(v-prev)*600);prev=v}
 assert.ok(peak>1.5&&peak<1.65,`peak alpha velocity ${peak}`);
});
test('mask reveal ignites instead of exposing a full-alpha sliver',()=>{
 // Mask travel is unchanged (mask=ease progress, exact ends), but
 // alpha ignites over the first third. Old alpha=1 exposed 6.7% of
 // the word width at full strength in the first 60fps frame of a
 // 0.21s word window; effective visible ink is now mask*alpha.
 const at=(p:number)=>lyricMotionAt('mask',p,0,0,1);
 assert.equal(at(0).mask,0);assert.equal(at(0).alpha,0);
 assert.equal(at(1).mask,1);assert.equal(at(1).alpha,1);
 assert.ok(Math.abs(at(.5).mask-.7)<1e-12,'mask travel unchanged at midpoint');
 assert.equal(at(.5).alpha,1,'full alpha once ignition completes');
 const frame=1/(60*.21),first=at(frame);
 assert.ok(first.mask>.06&&first.mask<.075,`first-frame mask ${first.mask}`);
 assert.ok(first.alpha<.1,`first-frame alpha ${first.alpha}`);
 assert.ok(first.mask*first.alpha<.01,`effective ink ${first.mask*first.alpha}`);
 let prev=0,peak=0;
 for(let f=1;f<=60;f++){const v=at(f/60).alpha;assert.ok(v>=prev);peak=Math.max(peak,v-prev);prev=v;}
 assert.ok(peak<.12,`alpha step ${peak}`);
});

test('typewriter grapheme inks in over its slot instead of popping full-alpha',()=>{
 // Old painter drew ceil() graphemes at alpha 1: the first 60fps
 // frame of a 0.21s word window already showed 'm' at full strength.
 const at=(p:number)=>lyricTypewriterReveal('memories',p);
 assert.deepEqual(at(0),{settled:'',current:'m',currentAlpha:0});
 assert.deepEqual(at(1),{settled:'memories',current:'',currentAlpha:1});
 const first=at(1/(60*.21));
 assert.equal(first.settled,'');assert.equal(first.current,'m');
 assert.ok(first.currentAlpha>0&&first.currentAlpha<.85,`first-frame alpha ${first.currentAlpha}`);
 // Slot boundary is continuous: 'm' reaches full alpha exactly as
 // it becomes settled and 'e' starts from zero.
 assert.ok(at(.124).currentAlpha>.99);
 assert.deepEqual(at(.125),{settled:'m',current:'e',currentAlpha:0});
 // Mid-slot is half alpha; settled prefix only ever grows.
 assert.ok(Math.abs(at(.5625).currentAlpha-.5)<1e-12);
 assert.equal(at(.5).settled,'memo');assert.equal(at(.5).current,'r');
 // Indic grapheme cluster inks as one unit, never split.
 const indic=lyricTypewriterReveal('কি',.5);assert.equal(indic.settled,'');assert.equal(indic.current,'কি');assert.ok(Math.abs(indic.currentAlpha-.5)<1e-12);
 assert.deepEqual(lyricTypewriterReveal('memories',NaN),{settled:'',current:'m',currentAlpha:0});
});

test('typewriter types on the spoken window, not the entrance window',()=>{
 // Old painter fed the reveal entrance progress (150ms anticipation,
 // denominator capped at 0.6s): a 2s held word was fully typed 0.45s
 // after it started, and letters appeared before it was sung at all.
 const at=(t:number,speed=1)=>lyricTypewriterProgress(2,4,t,speed);
 assert.equal(at(1.9),0,'no letters before the word is sung');
 assert.equal(at(2),0);assert.equal(at(3),.5);assert.equal(at(4),1);assert.equal(at(4.5),1);
 assert.ok(at(2.45)<.25,`held word still typing at +0.45s: ${at(2.45)}`);
 // A normal 0.3s word finishes at its end, not ~60ms after its start.
 assert.ok(Math.abs(lyricTypewriterProgress(2,2.3,2.06)-.2)<1e-9);
 assert.equal(lyricTypewriterProgress(2,2.3,2.3),1);
 // User speed still scales the typing; invalid timing is inert.
 assert.equal(at(2.5,2),.5);assert.equal(at(3,.5),.25);
 assert.equal(lyricTypewriterProgress(NaN,4,3),0);
 assert.equal(lyricTypewriterProgress(4,2,3),0);
 assert.equal(lyricTypewriterProgress(2,4,3,0),0);
});

test('karaoke accent ignites instead of exposing a full-alpha sliver',()=>{
 // Clip travel is the spoken fraction (unchanged); accent alpha
 // ignites over the first third like mask/wipe. Old alpha was 1,
 // so the first frame of a 0.3s word showed 5.6% of it in full
 // accent.
 assert.equal(lyricKaraokeAccentAlpha(0),0);
 assert.equal(lyricKaraokeAccentAlpha(.35),1);
 assert.equal(lyricKaraokeAccentAlpha(1),1);
 const q=1/(60*.3),a=lyricKaraokeAccentAlpha(q);
 assert.ok(a>0&&a<.08,`first-frame accent alpha ${a}`);
 assert.ok(q*a<.005,`effective accent ink ${q*a}`);
 let prev=0;for(let f=1;f<=60;f++){const v=lyricKaraokeAccentAlpha(f/60);assert.ok(v>=prev);prev=v;}
 assert.equal(lyricKaraokeAccentAlpha(NaN),0);
});

test('typewriter painter anchors settled glyphs to the full word width',()=>{
 // Recording fake canvas: measureText is 10px per character, so
 // 'memories' is 80 wide and settled text must always start at
 // x=-40. The old painter centred the partial prefix, so 'me'
 // started at -10 and 'mem' at -15 — settled glyphs jumped left
 // on every grapheme.
 const fills:{text:string;x:number;alpha:number;align:string;style:unknown}[]=[];
 const ctx={
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},rotate(){},scale(){},
  fillRect(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},
  measureText:(text:string)=>({width:text.length*10}),
  fillText(text:string,x:number){fills.push({text,x,alpha:this.globalAlpha,align:this.textAlign,style:this.fillStyle});},
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  globalAlpha:1,textAlign:'center',textBaseline:'middle',font:'',fillStyle:'',strokeStyle:'',lineWidth:1,filter:'',
 };
 const style={...createDefaultCaptionStyle(),lyricMotion:normalizeLyric({layout:'poetry',animation:'typewriter',background:'transparent'})};
 // One word over 2s (caption lead-in puts its start at .08s, end
 // 1.88s): before the start nothing is typed; t=.4175 is 1.5/8
 // through the spoken window -> settled 'm' + inking 'e';
 // t=.6425 is 2.5/8 -> settled 'me' + inking 'm'. Both settled
 // prefixes must share the -40 anchor.
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,.03,1000,1000,style);
 assert.equal(fills.length,0,'no letters before the word is sung');
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,.4175,1000,1000,style);
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,.6425,1000,1000,style);
 const settled=fills.filter(f=>(f.text==='m'||f.text==='me')&&f.alpha===1);
 assert.equal(settled.length,2);
 for(const f of settled){assert.equal(f.x,-40,`settled anchor ${f.text} at ${f.x}`);assert.equal(f.align,'left');assert.equal(f.alpha,1);}
 const inking=fills.filter(f=>f.text==='e'||(f.text==='m'&&f.alpha<1));
 assert.equal(inking.length,2);
 for(const f of inking)assert.ok(f.alpha>0&&f.alpha<1,`inking alpha ${f.text} ${f.alpha}`);
});

test('karaoke undim and word colour emphasis never jump at the spoken boundary',()=>{
 // Word spoken 2.0-2.6s. Old painter: alpha factor .4 future -> 1 active
 // in one frame (0.6 jump), colour base->accent->base in one frame each.
 const at=(t:number)=>lyricWordTiming(2,2.6,t);
 assert.equal(at(1.8).arrival,0);assert.equal(at(1.8).emphasis,0);
 assert.equal(at(2).arrival,1);assert.equal(at(2).emphasis,1);
 assert.equal(at(2.3).emphasis,1);assert.equal(at(2.6).emphasis,1);
 assert.equal(at(2.75).emphasis,0);
 // Sung word stays undimmed after its end; only colour emphasis settles.
 assert.equal(at(3).arrival,1);assert.equal(at(3).emphasis,0);
 // Mid-rise / mid-settle are halfway, symmetric.
 assert.ok(Math.abs(at(1.925).emphasis-.5)<1e-9);
 assert.ok(Math.abs(at(2.675).emphasis-.5)<1e-9);
 // No 60fps frame carries a jump in either curve (old alpha jump was .6).
 let prev=at(1.7),maxStep=0;
 for(let f=1;f<=72;f++){const cur=at(1.7+f/60);maxStep=Math.max(maxStep,Math.abs(cur.arrival-prev.arrival),Math.abs(cur.emphasis-prev.emphasis));prev=cur;}
 assert.ok(maxStep<.18,`60fps step ${maxStep}`);
 // Gapless handover: next word is already full emphasis at its start
 // (rise happened in anticipation), previous settles to 0 over 150ms —
 // colour hands over with an overlap, never a one-frame swap.
 assert.equal(lyricWordTiming(2.6,3.1,2.6).emphasis,1);
 assert.ok(Math.abs(lyricWordTiming(2,2.6,2.675).emphasis-.5)<1e-9);
 assert.equal(lyricWordTiming(2,2.6,2.75).emphasis,0);
 // Invalid timing is inert, never NaN.
 assert.deepEqual(lyricWordTiming(NaN,2,1),{arrival:0,emphasis:0});
 assert.deepEqual(lyricWordTiming(3,2,2.5),{arrival:0,emphasis:0});
});

test('lyric page change crossfades instead of hard-cutting the whole page',()=>{
 // Switch at t=3 (outgoing page's last word ends). Old painter drew
 // exactly one page: previous page full alpha at 2.999, gone at 3.0,
 // next page appearing full strength in the same frame — in
 // centerpiece that hard cut happened on every word.
 const at=(t:number)=>lyricPageCrossfade(3,t);
 assert.deepEqual(at(2.8),{incoming:0,outgoing:1});
 assert.deepEqual(at(3.2),{incoming:1,outgoing:0});
 // Centred on the switch: equal power, both pages at sqrt(1/2).
 assert.ok(Math.abs(at(3).incoming-Math.SQRT1_2)<1e-9);
 assert.ok(Math.abs(at(3).outgoing-Math.SQRT1_2)<1e-9);
 // Complementary throughout, monotone, no 60fps frame jump.
 let prev=at(2.7),maxStep=0;
 for(let f=1;f<=36;f++){const cur=at(2.7+f/60);
  assert.ok(Math.abs(cur.incoming**2+cur.outgoing**2-1)<1e-9);
  assert.ok(cur.incoming>=prev.incoming&&cur.outgoing<=prev.outgoing);
  maxStep=Math.max(maxStep,Math.abs(cur.incoming-prev.incoming));prev=cur;}
 assert.ok(maxStep<.2,`60fps step ${maxStep}`);
 // Fast words cap the half-window so pages never ghost through two
 // boundaries: a 0.25s word gets half=0.1, done 0.1s after switch.
 assert.deepEqual(lyricPageCrossfade(3,3.1,.1),{incoming:1,outgoing:0});
 assert.deepEqual(lyricPageCrossfade(3,2.9,.1),{incoming:0,outgoing:1});
 // Invalid timing falls back to the incoming page, never NaN.
 assert.deepEqual(lyricPageCrossfade(NaN,3),{incoming:1,outgoing:0});
 assert.deepEqual(lyricPageCrossfade(3,3,0),{incoming:1,outgoing:0});
});

test('elastic lyric scale is released from rest, overshoots once, settles exact',()=>{
 // Old formula: slope ~2.67 at p=0, first 60fps frame of a 0.3s
 // entrance jumped scale 0.138, yet max overshoot was only 1.016.
 assert.equal(lyricElasticScale(0,1),.5);
 assert.equal(lyricElasticScale(1,1),1);
 assert.equal(lyricElasticScale(0,2),0);
 assert.equal(lyricElasticScale(.5,0),1);
 assert.equal(lyricElasticScale(NaN,1),.5);
 // First frame of a 0.3s entrance (p step 1/18) is a small move.
 const first=lyricElasticScale(1/18,1)-.5;
 assert.ok(first>0&&first<.045,`first frame step ${first}`);
 // One clear overshoot, bounded; never dips back under start.
 let max=0,min=Infinity,prev=.5,peakStep=0;
 for(let f=1;f<=180;f++){const v=lyricElasticScale(f/180,1);max=Math.max(max,v);min=Math.min(min,v);peakStep=Math.max(peakStep,Math.abs(v-prev));prev=v;}
 assert.ok(max>1.035&&max<1.065,`overshoot ${max}`);
 assert.ok(min>=.5,`min ${min}`);
 // Peak 60fps step on a 0.3s entrance stays bounded (old first
 // frame alone was .138); wiring: motion uses the same curve.
 let prev2=.5,peak2=0;
 for(let f=1;f<=18;f++){const v=lyricElasticScale(f/18,1);peak2=Math.max(peak2,Math.abs(v-prev2));prev2=v;}
 assert.ok(peak2<.11,`peak frame step ${peak2}`);
 assert.equal(lyricMotionAt('elastic',.4,0,0,1).scale,lyricElasticScale(.4,1));
 assert.equal(lyricMotionAt('elastic',1,0,0,1).scale,1);
});

test('underline bar tracks the spoken window with a gentle edge, not the entrance',()=>{
 // Old painter: bar width = tw * entrance progress (150ms
 // anticipation, denominator capped at 0.6s), linear. A 0.3s word
 // was already 71% underlined when singing started and full 60ms
 // in; a 2s held word was full 0.45s in. Edge velocity teleported
 // at both ends.
 const at=(t:number,speed=1)=>lyricUnderlineProgress(2,2.3,t,speed);
 assert.equal(at(1.9),0,'no bar before the word is sung');
 assert.equal(at(2),0);
 assert.ok(Math.abs(at(2.15)-.5)<1e-12,'half width at the spoken midpoint');
 assert.equal(at(2.3),1,'full exactly at the word end');
 assert.equal(at(2.6),1,'sung word stays underlined');
 // Held word still drawing at +0.45s (old bar was already full).
 assert.ok(lyricUnderlineProgress(2,4,2.45)<.15,`held word bar ${lyricUnderlineProgress(2,4,2.45)}`);
 // Gentle edge: first/last 60fps frame of a 0.3s word moves the
 // edge ~0.8% of the bar, not linear's 5.6% lurch/dead stop.
 const frame=1/60;
 assert.ok(at(2+frame)<.015,`first frame bar ${at(2+frame)}`);
 assert.ok(1-at(2.3-frame)<.015,`last frame step ${1-at(2.3-frame)}`);
 let prev=0,peak=0;
 for(let f=1;f<=18;f++){const v=at(2+f/60);assert.ok(v>=prev);peak=Math.max(peak,v-prev);prev=v;}
 assert.ok(peak<.1,`peak frame step ${peak}`);
 // User speed scales it like typewriter; invalid timing is inert.
 assert.ok(Math.abs(at(2.075,2)-.5)<1e-9);assert.ok(Math.abs(at(2.15,.5)-lyricUnderlineProgress(2,2.3,2.075))<1e-12);
 assert.equal(lyricUnderlineProgress(NaN,2.3,2.1),0);
 assert.equal(lyricUnderlineProgress(2.3,2,2.1),0);
 assert.equal(lyricUnderlineProgress(2,2.3,2.1,0),0);
});

test('underline painter draws nothing before the word and half width at its midpoint',()=>{
 const rects:{x:number;y:number;w:number;h:number}[]=[];
 const ctx={
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},rotate(){},scale(){},
  fillRect(x:number,y:number,w:number,h:number){rects.push({x,y,w,h});},
  strokeRect(){},moveTo(){},lineTo(){},stroke(){},fillText(){},
  measureText:(text:string)=>({width:text.length*10}),
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  globalAlpha:1,textAlign:'center',textBaseline:'middle',font:'',fillStyle:'',strokeStyle:'',lineWidth:1,filter:'',
 };
 const style={...createDefaultCaptionStyle(),lyricMotion:normalizeLyric({layout:'underline',animation:'karaoke',background:'transparent'})};
 // One word over 2s: spoken .08-1.88s, fake width 80. Before the
 // start the old entrance bar was already ~17% drawn.
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,.03,1000,1000,style);
 assert.equal(rects.length,0,'no underline before the word is sung');
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,.98,1000,1000,style);
 assert.equal(rects.length,1);
 assert.equal(rects[0].x,-40);
 assert.ok(Math.abs(rects[0].w-40)<1e-9,`midpoint bar width ${rects[0].w}`);
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories',2,1.95,1000,1000,style);
 assert.equal(rects.length,2);
 assert.ok(Math.abs(rects[1].w-80)<1e-9,`sung bar width ${rects[1].w}`);
});

test('layout decorations ignite with the words instead of popping full-alpha',()=>{
 // Old painter drew frame/book/spotlight/marquee decorations at
 // full alpha from frame one, around words still fading in.
 const at=(t:number,d=4)=>lyricDecorationAlpha(t,d);
 assert.equal(at(0),0);
 assert.ok(Math.abs(at(.225)-.5)<1e-12,'half strength mid-ignition');
 assert.equal(at(.45),1);assert.equal(at(3),1,'mid-scene seek unchanged');
 // First 60fps frame is a whisper, not full strength; monotone,
 // no frame jump anywhere in the ignition.
 assert.ok(at(1/60)<.01,`first frame alpha ${at(1/60)}`);
 let prev=0,peak=0;
 for(let f=1;f<=60;f++){const v=at(f/60);assert.ok(v>=prev);peak=Math.max(peak,v-prev);prev=v;}
 assert.ok(peak<.07,`peak frame step ${peak}`);
 // Short caption: window caps at half the duration, full by midpoint.
 assert.equal(lyricDecorationAlpha(.15,.3),1);
 assert.ok(Math.abs(lyricDecorationAlpha(.075,.3)-.5)<1e-12);
 // Invalid timing never blanks the decoration.
 assert.equal(lyricDecorationAlpha(NaN,4),1);
 assert.equal(lyricDecorationAlpha(1,0),1);
});

test('decoration painter strokes the frame at ignition alpha, full later',()=>{
 const strokes:{alpha:number}[]=[];
 const ctx={
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},rotate(){},scale(){},
  fillRect(){},strokeRect(){strokes.push({alpha:this.globalAlpha});},
  moveTo(){},lineTo(){},stroke(){},fillText(){},
  measureText:(text:string)=>({width:text.length*10}),
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  globalAlpha:1,textAlign:'center',textBaseline:'middle',font:'',fillStyle:'',strokeStyle:'',lineWidth:1,filter:'',
 };
 const style={...createDefaultCaptionStyle(),lyricMotion:normalizeLyric({layout:'frame',animation:'dissolve',background:'transparent'})};
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories never fade',4,1/60,1000,1000,style);
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories never fade',4,.225,1000,1000,style);
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories never fade',4,2,1000,1000,style);
 assert.equal(strokes.length,3);
 assert.ok(strokes[0].alpha<.01,`first-frame frame alpha ${strokes[0].alpha}`);
 assert.ok(Math.abs(strokes[1].alpha-.5)<1e-12,`mid-ignition alpha ${strokes[1].alpha}`);
 assert.equal(strokes[2].alpha,1);
});

test('ambient float/marquee motion ramps from rest instead of full velocity',()=>{
 // Old float/marquee ran on raw caption time: marquee sway began
 // at 7.2% width/s and float words sat up to 6 units displaced,
 // moving up to 12 units/s, in their fade-in frame.
 const env=lyricAmbientEnvelope;
 assert.equal(env(0),0);
 assert.ok(Math.abs(env(.45)-.5)<1e-12,'half amplitude mid-ramp');
 assert.equal(env(.9),1);assert.equal(env(4),1,'later pages unchanged');
 assert.equal(env(NaN),1,'invalid time never blanks motion');
 assert.ok(env(1/60)<.002,`first frame envelope ${env(1/60)}`);
 // Float: no displacement at t=0 for any phase, first-frame step
 // a whisper, full bob amplitude once the ramp is done.
 for(let i=0;i<6;i++)assert.ok(lyricMotionAt('float',1,0,i,1).y===0);
 const dy=Math.abs(lyricMotionAt('float',1,1/60,0,1).y-lyricMotionAt('float',1,0,0,1).y);
 assert.ok(dy<.01,`float first-frame step ${dy} (old .2)`);
 let peak=0;for(let f=0;f<=600;f++)peak=Math.max(peak,Math.abs(lyricMotionAt('float',1,2+f/60,0,1).y));
 assert.ok(peak>5.9&&peak<=6,`settled float amplitude ${peak}`);
 // Marquee sway through the painter: word x offsets at t=0 are
 // the bare layout slots (no sway), and by 2s the sway is live.
 const xs:number[]=[];
 const ctx={
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(x:number){xs.push(x);},rotate(){},scale(){},
  fillRect(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},fillText(){},
  measureText:(text:string)=>({width:text.length*10}),
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  globalAlpha:1,textAlign:'center',textBaseline:'middle',font:'',fillStyle:'',strokeStyle:'',lineWidth:1,filter:'',
 };
 const style={...createDefaultCaptionStyle(),lyricMotion:normalizeLyric({layout:'marquee',animation:'dissolve',background:'transparent'})};
 // First translate is the stage centre (500,500); word translates follow.
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories never fade',4,0,1000,1000,style);
 const atZero=xs.slice(1);
 xs.length=0;
 drawLyricMotion(ctx as unknown as CanvasRenderingContext2D,'memories never fade',4,2,1000,1000,style);
 const atTwo=xs.slice(1);
 assert.equal(atZero.length,3);assert.equal(atTwo.length,3);
 // maxW=850, slots at -289/0/289 plus slide entrance offset; the
 // sway term itself is exactly 0 at t=0 and ~68*sin(1.8) at t=2,
 // so the centre word (slot 0, slide settled by then) sits at
 // the sway offset alone.
 assert.ok(atZero[1]===0,`marquee sway at t=0 ${atZero[1]}`);
 assert.ok(Math.abs(atTwo[1]-850*.08*Math.sin(1.8))<1,`marquee sway at 2s ${atTwo[1]}`);
});
