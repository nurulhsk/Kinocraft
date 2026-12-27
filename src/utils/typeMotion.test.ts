import test from 'node:test';import assert from 'node:assert/strict';import {DEFAULT_TYPE_MOTION as d,TYPE_EFFECTS,normalizeTypeMotion,splitText,typeProgress,countText,typeLines,drawTypeMotion,typeEase,typeRevealAlpha,typeMotionSettledTime} from './typeMotion';
test('optional and invalid settings preserve legacy rendering',()=>{assert.equal(normalizeTypeMotion(undefined),undefined);assert.equal(normalizeTypeMotion({effect:'unknown'}),undefined);});
test('all presets normalize and bound invalid inputs',()=>{for(const effect of TYPE_EFFECTS)assert.equal(normalizeTypeMotion({effect,duration:Infinity,stagger:-10})?.duration,.65);assert.equal(normalizeTypeMotion({...d,stagger:10})?.stagger,.5);});
test('character and word segmentation, Bengali and Hindi shaping',()=>{assert.deepEqual(splitText('ABC','character'),['A','B','C']);assert.deepEqual(splitText('বাংলা কথা','character'),['বাংলা',' ','কথা']);assert.deepEqual(splitText('हिन्दी भाषा','character'),['हिन्दी',' ','भाषा']);});
test('stagger and reverse order',()=>{assert.equal(typeProgress(0,0,3,d),0);assert.ok(typeProgress(.3,0,3,d)>typeProgress(.3,2,3,d));assert.ok(typeProgress(.3,0,3,{...d,reverse:true})<typeProgress(.3,2,3,{...d,reverse:true}));assert.equal(typeProgress(10,2,3,d),1);});
test('counter supports decimals and suffix, final exact text',()=>{assert.equal(countText('42.5%',0,d),'0.0%');assert.equal(countText('42.5%',5,d),'42.5%');assert.equal(countText('2020 to 2025',0,d),'2020 to 2025');});
test('line wrap preserves explicit line breaks',()=>{const ctx={measureText:(s:string)=>({width:s.length} as TextMetrics)};assert.deepEqual(typeLines(ctx,'aa bb\ncc',3),['aa','bb','cc']);});
test('all effects balance canvas save and restore and draw deterministically',()=>{for(const effect of TYPE_EFFECTS){let depth=0;const calls:string[]=[];const ctx={save(){depth++;},restore(){depth--;},measureText:(s:string)=>({width:s.length*8}),translate(){},rotate(){},scale(){},beginPath(){},rect(){},clip(){},createLinearGradient(){return {addColorStop(){}};},fillText(s:string){calls.push(s);},fillStyle:'#ffffff',globalAlpha:1} as unknown as CanvasRenderingContext2D;drawTypeMotion(ctx,effect==='counter'?'42%':'one two',0,0,300,20,25,.64,{...d,effect,duration:.3,stagger:.2},1);assert.equal(depth,0);assert.ok(calls.length>0,effect);}});
test('type easing departs gently, peak bounded, no first-quarter rush',()=>{let peak=0;for(let i=0;i<600;i++){const p=i/600;peak=Math.max(peak,(typeEase(p+1/600)-typeEase(p))*600);}assert.ok(peak<1.7,String(peak));assert.equal(typeEase(0),0);assert.equal(typeEase(1),1);assert.ok(typeEase(.25)<.45);assert.ok(typeEase(.5)>.65&&typeEase(.5)<.75);assert.ok(typeEase(1/39)<.025,`first 60fps frame of default .65s rise ${typeEase(1/39)}`);assert.ok(typeEase(1/39)<typeEase(2/39)-typeEase(1/39),'departure step smaller than next step: no velocity teleport');});
test('grouped counters count instead of sitting static at the final value',()=>{
 const s={...d,duration:1};
 // Old regex could not cross the comma, so these returned the input
 // unchanged at every time — no count at all.
 assert.equal(countText('1,000',0,s),'0');
 assert.equal(countText('1,000',1,s),'1,000');
 const mid=countText('1,000',.5,s);assert.ok(/^\d{3}$/.test(mid),mid); // ~700, below grouping
 assert.equal(countText('$2,500',0,s),'$0');
 assert.equal(countText('$2,500',1,s),'$2,500');
 assert.ok(countText('$2,500',.9,s).includes(','),'grouping re-applied mid-count');
 assert.equal(countText('1,000.5',0,s),'0.0');
 assert.equal(countText('1,000.5',1,s),'1,000.5');
 // Indian lakh grouping is preserved, not rewritten western.
 assert.equal(countText('1,25,000',1,s),'1,25,000');
 assert.ok(/^\d{1,2}(,\d{2})*,\d{3}$/.test(countText('1,25,000',.9,s)),countText('1,25,000',.9,s));
 assert.equal(countText('12,50,000',1,s),'12,50,000');
 // Malformed grouping and multi-number text stay untouched.
 assert.equal(countText('1,00',0,s),'1,00');
 assert.equal(countText('2020 to 2025',0,s),'2020 to 2025');
 // Monotonic at 60fps, no frame jump beyond the plain counter's.
 let prev=0;for(let f=0;f<=60;f++){const v=Number(countText('1,000',f/60,s).replace(/,/g,''));assert.ok(v>=prev);prev=v;}
 assert.equal(prev,1000);
});
test('counter rate even across quarters at 60fps',()=>{const s={...d,duration:1};const at=(t:number)=>Number(countText('100',t,s));assert.ok(at(.25)<45);assert.ok(at(.75)-at(.5)>10);assert.equal(at(1),100);let jump=0;for(let f=0;f<60;f++)jump=Math.max(jump,at((f+1)/60)-at(f/60));assert.ok(jump<=3,String(jump));});
test('type reveal inks in instead of popping at p=1',()=>{assert.equal(typeRevealAlpha(0),0);assert.equal(typeRevealAlpha(.65),0);assert.ok(Math.abs(typeRevealAlpha(.825)-.5)<1e-9);assert.equal(typeRevealAlpha(1),1);let prev=0,step=0;for(let f=1;f<=39;f++){const a=typeRevealAlpha(f/39);assert.ok(a>=prev);step=Math.max(step,a-prev);prev=a;}assert.ok(step<.13,String(step));});
test('wipe reveal ignites and clip edge starts left of the ink',()=>{
 // Old clip was rect(-.15size, tw*e+.15size) at alpha 1: at epsilon
 // progress the left glyph overhang was already exposed full-alpha.
 // Travel now includes the overhang allowance and alpha ignites
 // over the first third; final clip/alpha are unchanged.
 const draw=(time:number)=>{
  const rects:number[][]=[];let alpha=1;
  const ctx={save(){},restore(){},measureText:(s:string)=>({width:s.length*8}),translate(){},rotate(){},scale(){},beginPath(){},rect(...a:number[]){rects.push(a);},clip(){},createLinearGradient(){return {addColorStop(){}};},fillText(){alpha=ctx.globalAlpha;},fillStyle:'#ffffff',globalAlpha:1} as unknown as CanvasRenderingContext2D;
  drawTypeMotion(ctx,'one',0,0,300,20,25,time,{...d,effect:'wipe',stagger:0},1);
  return {rect:rects[0],alpha};
 };
 const first=draw(1/60); // first 60fps frame of the default .65s wipe
 assert.ok(first.rect[0]+first.rect[2]<0,`clip right edge ${first.rect[0]+first.rect[2]} still left of ink`);
 assert.ok(first.alpha<.01,`first-frame alpha ${first.alpha}`);
 const mid=draw(.325);
 assert.equal(mid.alpha,1,'full alpha once ignition completes');
 assert.ok(Math.abs(mid.rect[0]+mid.rect[2]-(24*.7))<1.2,`midpoint edge ${mid.rect[0]+mid.rect[2]}`);
 const done=draw(1);
 assert.equal(done.alpha,1);
});

test('settled time covers the whole stagger, not duration+2',()=>{
 // Preview froze long staggered headlines mid-reveal at
 // duration+2s while export kept animating.
 const words=Array.from({length:20},(_,i)=>'w'+i).join(' ');
 const s={...d,duration:.65,stagger:.5};
 assert.equal(typeMotionSettledTime(words,s),.65+19*.5);
 assert.ok(typeMotionSettledTime(words,s)>s.duration+2);
 assert.equal(typeMotionSettledTime('one',s),.65);
 assert.equal(typeMotionSettledTime('',s),.65);
 assert.equal(typeMotionSettledTime('a b c',{...s,split:'line'}),.65);
 assert.equal(typeMotionSettledTime('abcd',{...s,split:'character'}),.65+3*.5);
 // Last token reaches progress 1 exactly at settled time.
 assert.equal(typeProgress(typeMotionSettledTime(words,s),19,20,s),1);
 assert.ok(typeProgress(typeMotionSettledTime(words,s)-1/60,19,20,s)<1);
});

test('source-relative TypeMotion waits for narration and settles on the same clock',()=>{
 const calls:string[]=[];const ctx={save(){},restore(){},measureText:(s:string)=>({width:s.length*8}),translate(){},fillText(s:string){calls.push(s);},fillStyle:'#ffffff',globalAlpha:1} as unknown as CanvasRenderingContext2D;
 const settings=normalizeTypeMotion({...d,effect:'fade',split:'word',startSec:1.25,duration:.3,stagger:.1})!;
 assert.equal(settings.startSec,1.25);assert.ok(Math.abs(typeMotionSettledTime('one two',settings)-1.65)<1e-9);
 drawTypeMotion(ctx,'one two',0,0,300,20,25,1.24,settings,1);assert.deepEqual(calls,[]);
 drawTypeMotion(ctx,'one two',0,0,300,20,25,1.40,settings,1);assert.deepEqual(calls,['one','two']);
 calls.length=0;drawTypeMotion(ctx,'one two',0,0,300,20,25,1.66,settings,1);assert.deepEqual(calls,['one two']);
 assert.equal(normalizeTypeMotion({...d,startSec:-5})?.startSec,0);
});

test('center-aligned kinetic type keeps the same measured ink origin at settle',()=>{
 const positions:number[]=[];const ctx={save(){},restore(){},measureText:(s:string)=>({width:s.length*10}),translate(x:number){positions.push(x);},fillText(s:string,x:number){if(x)positions.push(x);},fillStyle:'#fff',globalAlpha:1} as unknown as CanvasRenderingContext2D;
 const s={...d,effect:'fade' as const,split:'line' as const,duration:.3,stagger:0};
 drawTypeMotion(ctx,'word',0,0,200,20,22,.15,s,1,'center');assert.equal(positions[0],80);
 positions.length=0;drawTypeMotion(ctx,'word',0,0,200,20,22,.6,s,1,'center');assert.equal(positions[0],80);
});
