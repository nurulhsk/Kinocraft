import test from 'node:test';
import assert from 'node:assert/strict';
import { pulseFoleyBudget, directPulseAudio } from './pulseAudioDirection';
import { detectSfxEvents } from './pulseSfxDirection';
import { createDefaultLayerSoundFx, collectFoleyCuesInWindow } from './kinetiFoley';
import type { Scene, CanvasElement } from '../types/studio';
const scene=(caption:string,duration=5):Scene=>({id:'s',title:'s',caption,duration,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[]});
test('silence and reflective narration suppress new effects',()=>{for(const text of ['A moment of silence','In grief','Quiet reflection',''])assert.equal(pulseFoleyBudget(scene(text)),0);});
test('ordinary narration uses one cue, explicit action may use two',()=>{assert.equal(pulseFoleyBudget(scene('The city grew')),1);assert.equal(pulseFoleyBudget(scene('The machinery starts')),2);assert.equal(pulseFoleyBudget(scene('The machinery starts',3)),1);assert.equal(pulseFoleyBudget(scene('No machinery starts')),1);});
test('existing cues survive silence without mutation',()=>{const s=scene('A moment of silence');s.elements=[{id:'e',soundFx:createDefaultLayerSoundFx('silk-whoosh'),hidden:true} as CanvasElement];assert.equal(directPulseAudio([s])[0],s);});
test('movement sounds at its moment, matched and quiet (owner 2026-12-24)',()=>{const s=scene('A city grows');s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:1.2} as CanvasElement];const out=directPulseAudio([s]);assert.equal(out[0].elements[0].soundFx?.preset,'pro-soft-slide');assert.equal(out[0].elements[0].soundFx?.narrationCueSec,1.2);assert.ok((out[0].elements[0].soundFx?.volume??0)>=.38,'audible under voice');assert.equal(s.elements[0].soundFx,undefined);});
test('dissolve stays silent but fade layer-in sounds (owner 2026-12-24: no SFX at layer in/out)',()=>{const s={...scene('A city grows'),transition:'dissolve' as const};s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:.6} as CanvasElement];const fx=directPulseAudio([s])[0].elements[0].soundFx;assert.equal(fx?.preset,'pro-soft-reveal');assert.equal(fx?.narrationCueSec,.6);assert.ok((fx?.volume??0)>=.5,'audible under voice');});
test('clean cut sounds at the boundary, pop layer-in pops',()=>{
 const s=scene('A city grows');s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'none',animDuration:.2,delay:0} as CanvasElement];
 const fx=directPulseAudio([s])[0].elements[0].soundFx;assert.equal(fx?.preset,'pro-fast-air');assert.ok((fx?.narrationCueSec??9)<.1);
 const p={...scene('A city grows'),transition:'dissolve' as const};p.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'pop',animDuration:.2,delay:.8} as CanvasElement];
 assert.equal(directPulseAudio([p])[0].elements[0].soundFx?.preset,'glass-pop');
});
test('quiet bridge whoosh raised to audible floor, no second cue stacked',()=>{
 const s=scene('A city grows');
 const whoosh={...createDefaultLayerSoundFx('silk-whoosh'),volume:.32,narrationCueSec:.4};
 s.elements=[
  {id:'h',type:'heading',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:.4,soundFx:whoosh} as CanvasElement,
  {id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:1} as CanvasElement,
 ];
 const out=directPulseAudio([s])[0];
 assert.equal(out.elements[0].soundFx?.volume,.55);
 assert.equal(out.elements.filter(e=>e.soundFx).length,1,'one audible cue, not two quiet ones');
 assert.equal(collectFoleyCuesInWindow(out,-.001,5).length,1);
});
test('wipe transition sounds at the boundary',()=>{const s={...scene('A city grows'),transition:'wipe' as const};s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:0} as CanvasElement];const fx=directPulseAudio([s])[0].elements[0].soundFx;assert.equal(fx?.preset,'pro-swipe-double');assert.ok((fx?.narrationCueSec??9)<.1);});

test('matching physical event delegates to existing scorer',()=>{const s=scene('The train passes');s.elements=[{id:'e',type:'vector-icon',label:'Train',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:0} as CanvasElement];assert.equal(directPulseAudio([s])[0].elements[0].soundFx?.preset,'pro-train-roll');for(const caption of ['The train is expensive','No train passes','Could the train pass?','The rocket launches'])assert.notEqual(directPulseAudio([{...s,caption}])[0].elements[0].soundFx?.preset,'pro-train-roll');});
test('movement sound stays few across a whole video, events exempt',()=>{
 const transitions=['wipe','slide','zoom','dissolve','slide-up','cut'] as const;
 const anims=['slide-up','zoom-in','bounce-in','typewriter','rotate-in','slide-left'];
 const scenes:Scene[]=Array.from({length:20},(_,i)=>({id:'s'+i,title:'s',caption:i===6?'The bell rang across the harbour':'Small habits compound every day',duration:4,backgroundType:'solid',backgroundColor:'#000',transition:transitions[i%transitions.length],elements:[0,1].map(k=>({id:`e${i}-${k}`,type:'vector-icon',label:k?'Bell':'Idea',x:30,y:30,width:20,height:20,opacity:1,animation:anims[(i+k)%anims.length],animDuration:.4,delay:k*.5} as CanvasElement))}));
 const out=directPulseAudio(scenes);
 const cues=out.flatMap((s,i)=>s.elements.filter(e=>e.soundFx).map(e=>({preset:e.soundFx!.preset,at:i*4+(e.soundFx!.narrationCueSec??0)})));
 const movement=cues.filter(c=>c.preset!=='pro-bike-bell');
 assert.ok(cues.some(c=>c.preset==='pro-bike-bell'),'narrated event still sounds');
 assert.ok(movement.length<=30,`movement density ${movement.length} in 80s`);
 for(let i=1;i<movement.length;i++)assert.ok(movement[i].at-movement[i-1].at>=2.2,`gap ${movement[i-1].preset}->${movement[i].preset}`);
 const byPreset=new Map<string,number>();
 for(const c of movement){const prev=byPreset.get(c.preset);if(prev!==undefined)assert.ok(c.at-prev>=7,`${c.preset} repeats at ${c.at}`);byPreset.set(c.preset,c.at);}
 for(const s of out)assert.ok(s.elements.filter(e=>e.soundFx&&e.soundFx.preset!=='pro-bike-bell').length<=1,'one movement sound per scene');
});
test('event cue lands on a host visible at the spoken word, not a late clip',()=>{
 const s=scene('The bell rang across the harbour',6);
 const el=(o:object)=>({type:'vector-icon',label:'Bell',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:0,...o} as CanvasElement);
 s.elements=[el({id:'late',clipWindow:{start:4.5,end:6}}),el({id:'vis'})];
 const out=directPulseAudio([s])[0];
 assert.notEqual(out.elements[0].soundFx?.preset,'pro-bike-bell','event never on the late clip');
 assert.equal(out.elements[1].soundFx?.preset,'pro-bike-bell');
 // The late layer's own entrance still sounds at its moment —
 // narrated event and layer-in are different beats (owner rule).
 assert.equal(out.elements[0].soundFx?.preset,'pro-soft-reveal');
 assert.equal(out.elements[0].soundFx?.narrationCueSec,4.5);
 assert.equal(collectFoleyCuesInWindow(out,-.001,6).length,2,'cues collectable in preview/export');
 // No visible host at the word: no event cue before the subject
 // appears (a cut-boundary tick may still sound at the transition).
 const s2=scene('The bell rang across the harbour',6);
 s2.elements=[el({id:'d',delay:4})];
 assert.notEqual(directPulseAudio([s2])[0].elements[0].soundFx?.preset,'pro-bike-bell');
});
test('movement sound follows clip start plus delay, transition carrier exists at boundary',()=>{
 const s=scene('A city grows',6);
 s.elements=[{id:'m',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:1.2,clipWindow:{start:2,end:6}} as CanvasElement];
 const out=directPulseAudio([s])[0];
 assert.equal(out.elements[0].soundFx?.narrationCueSec,3.2);
 assert.equal(collectFoleyCuesInWindow(out,-.001,6).length,1);
 const w={...scene('A city grows',6),transition:'wipe' as const};
 w.elements=[
  {id:'big',type:'vector-icon',label:'Backdrop',x:0,y:0,width:90,height:90,opacity:1,animation:'fade',animDuration:.2,delay:0,clipWindow:{start:3,end:6}} as CanvasElement,
  {id:'small',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:1} as CanvasElement,
 ];
 const wout=directPulseAudio([w])[0];
 assert.equal(wout.elements[0].soundFx,undefined);
 assert.equal(wout.elements[1].soundFx?.preset,'pro-swipe-double');
 assert.equal(collectFoleyCuesInWindow(wout,-.001,6).length,1);
});
test('layer out sounds as its exit window opens, paired with layer in (owner 2026-12-24)',()=>{
 const s={...scene('A city grows',6),transition:'dissolve' as const};
 s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:30,height:30,opacity:1,animation:'slide-up',animDuration:.2,delay:.5,exitAnimation:'slide-down-out',exitDuration:.6} as CanvasElement];
 const out=directPulseAudio([s])[0];
 assert.equal(out.elements[0].soundFx?.trigger,'enter-and-exit');
 const cues=collectFoleyCuesInWindow(out,-.001,6);
 assert.deepEqual(cues.map(c=>[c.phase,c.cueTimeSec]),[['enter',.5],['exit',5.4]]);
 assert.ok((out.elements[0].soundFx?.volume??0)>=.5,'audible under voice');
 // No exit animation: no exit sound invented.
 const n={...scene('A city grows',6),transition:'dissolve' as const};
 n.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:30,height:30,opacity:1,animation:'slide-up',animDuration:.2,delay:.5} as CanvasElement];
 assert.equal(directPulseAudio([n])[0].elements[0].soundFx?.trigger,'on-enter');
 // Exit-only layer (no entrance movement) still sounds on the way out.
 const x={...scene('A city grows',6),transition:'dissolve' as const};
 x.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:30,height:30,opacity:1,animation:'none',animDuration:.2,delay:0,exitAnimation:'zoom-out',exitDuration:.3} as CanvasElement];
 const xout=directPulseAudio([x])[0];
 assert.equal(xout.elements[0].soundFx?.trigger,'on-exit');
 assert.equal(xout.elements[0].soundFx?.preset,'pro-fast-air');
 assert.deepEqual(collectFoleyCuesInWindow(xout,-.001,6).map(c=>[c.phase,c.cueTimeSec]),[['exit',5.7]]);
});
test('layer-out sounds stay few across a whole video',()=>{
 const scenes:Scene[]=Array.from({length:20},(_,i)=>({id:'s'+i,title:'s',caption:'Small habits compound every day',duration:3,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[{id:'e'+i,type:'vector-icon',label:'Idea',x:30,y:30,width:30,height:30,opacity:1,animation:'slide-up',animDuration:.3,delay:.3,exitAnimation:'slide-down-out',exitDuration:.45} as CanvasElement]}));
 const out=directPulseAudio(scenes);
 const cues=out.flatMap((s,i)=>collectFoleyCuesInWindow(s,-.001,3).map(c=>({phase:c.phase,at:i*3+c.cueTimeSec})));
 const exits=cues.filter(c=>c.phase==='exit');
 assert.ok(exits.length>=3,`layer out actually sounds (${exits.length} in 60s)`);
 for(let i=1;i<exits.length;i++)assert.ok(exits[i].at-exits[i-1].at>=2.2,`exit gap ${exits[i].at-exits[i-1].at}`);
 assert.ok(cues.length<=32,`total movement density ${cues.length} in 60s, not a metronome`);
});
test('scorer-assigned narrated event is audible under voice, not capped silent',()=>{const s=scene('The train rolled past the station');s.elements=[{id:'e',type:'vector-icon',label:'Train',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',delay:0} as CanvasElement];const fx=directPulseAudio([s])[0].elements[0].soundFx;assert.equal(fx?.preset,'pro-train-roll');assert.ok((fx?.volume??0)>=.45,`narrated volume ${fx?.volume}`);});

test('realistic 2.2s scenes: SFX spread across scenes, no long silence (owner 2026-12-24)',()=>{
 const scenes:Scene[]=Array.from({length:34},(_,i)=>({id:'s'+i,title:'s',caption:'The ocean hides a mountain below the waves today',duration:2.2,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[{id:'e'+i,type:'vector-icon',label:'Mountain',x:30,y:30,width:30,height:30,opacity:1,animation:i%2?'fade':'slide-up',animDuration:.3,delay:.3,exitAnimation:'fade-out',exitDuration:.4} as CanvasElement]}));
 const out=directPulseAudio(scenes);
 const cues=out.flatMap((sc,i)=>collectFoleyCuesInWindow(sc,-.001,2.2).map(c=>({scene:i,at:i*2.2+c.cueTimeSec})));
 const sounding=new Set(cues.map(c=>c.scene)).size;
 assert.ok(sounding>=18,`sounding scenes ${sounding}/34 (was 11)`);
 assert.ok(cues.length<=32,`cues ${cues.length} in 75s, not a metronome`);
 for(let i=1;i<cues.length;i++)assert.ok(cues[i].at-cues[i-1].at<=5,`silence gap ${cues[i-1].at}->${cues[i].at}`);
});
test('narrated event does not silence layer-in sound at a different moment (owner 2026-12-24)',()=>{
 const s={...scene('The bell rang across the harbour',6),transition:'dissolve' as const};
 s.elements=[
  {id:'bell',type:'vector-icon',label:'Bell',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:0} as CanvasElement,
  {id:'idea',type:'vector-icon',label:'Harbour',x:50,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.3,delay:3.5} as CanvasElement,
 ];
 const out=directPulseAudio([s])[0];
 const presets=out.elements.map(e=>e.soundFx?.preset);
 assert.ok(presets.includes('pro-bike-bell'),`event sounds: ${presets}`);
 assert.ok(presets.includes('pro-soft-slide'),`layer-in sounds too: ${presets}`);
 const cues=collectFoleyCuesInWindow(out,-.001,6);
 assert.equal(cues.length,2);
 assert.ok(Math.abs(cues[0].cueTimeSec-cues[1].cueTimeSec)>=.6,'not stacked on one beat');
});
test('bridge headline whoosh re-voiced by gesture, no fixed sound (owner 2026-12-24)',()=>{
 const mk=(i:number,caption:string,anim:string,transition='cut'):Scene=>({id:'s'+i,title:'s',caption,duration:3,backgroundType:'solid',backgroundColor:'#000',transition:transition as never,elements:[
  {id:'h'+i,type:'heading',label:'Director headline',x:10,y:10,width:40,height:15,opacity:1,animation:'fade',delay:.3,soundFx:{...createDefaultLayerSoundFx('silk-whoosh'),volume:.32,narrationCueSec:.3}} as CanvasElement,
  {id:'e'+i,type:'vector-icon',label:'Subject',x:30,y:40,width:20,height:20,opacity:1,animation:anim,delay:.5} as CanvasElement]});
 const out=directPulseAudio([
  mk(0,'Why does the deep ocean hide this?','fade'),
  mk(1,'It grew by 40 percent','pop'),
  mk(2,'The ship began to sink below','slide-up'),
  mk(3,'But the city chose instead','fade','slide'),
  mk(4,'A quiet morning in the village','fade'),
  mk(5,'Then everything changed','zoom-in'),
 ]);
 const presets=out.map(s=>s.elements[0].soundFx!.preset);
 assert.ok(new Set(presets).size>=4,`varied presets, got ${presets.join(',')}`);
 assert.ok(presets.filter(p=>p==='silk-whoosh').length<=1,'not the same whoosh every scene');
 assert.equal(presets[1],'glass-pop','number line pops');
 assert.equal(presets[2],'pro-soft-slide','sinking line slides');
 for(const s of out)assert.ok((s.elements[0].soundFx!.volume)>=.55,'audible floor kept');
 const pitches=new Set(out.map(s=>s.elements[0].soundFx!.pitchShift));
 assert.ok(pitches.size>=3,'pitch varies scene to scene');
});
test('returning movement preset is not sample-identical (owner 2026-12-24)',()=>{
 const scenes:Scene[]=Array.from({length:16},(_,i)=>({id:'s'+i,title:'s',caption:'Layer number '+i+' arrives on stage now',duration:3,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[{id:'e'+i,type:'vector-icon',label:'Idea',x:30,y:30,width:30,height:30,opacity:1,animation:'slide-up',animDuration:.3,delay:.3,exitAnimation:'slide-down-out',exitDuration:.45} as CanvasElement]}));
 const out=directPulseAudio(scenes);
 const cues=out.flatMap(s=>s.elements.filter(e=>e.soundFx?.enabled).map(e=>e.soundFx!));
 assert.ok(cues.length>=6,`movement cues placed (${cues.length})`);
 const voices=new Set(cues.map(fx=>fx.preset+'|'+fx.pitchShift+'|'+fx.brightness.toFixed(2)));
 assert.ok(voices.size>=4,`varied voices, got ${[...voices].join(' ')}`);
 assert.ok(new Set(cues.map(fx=>fx.pitchShift)).size>=3,'pitch varies beyond headline cue');
});
test('re-voiced headline cue fires at the movement it matches, not before it (owner 2026-12-24)',()=>{
 const mk=(caption:string,transition:string,subject?:CanvasElement):Scene=>({id:'s',title:'s',caption,duration:3,backgroundType:'solid',backgroundColor:'#000',transition:transition as never,elements:[
  {id:'h',type:'heading',label:'Director headline',x:10,y:10,width:40,height:15,opacity:1,animation:'fade',delay:.3,soundFx:{...createDefaultLayerSoundFx('silk-whoosh'),volume:.32,narrationCueSec:.3}} as CanvasElement,
  ...(subject?[subject]:[])]});
 // Bounce subject enters at .8s: its slap must sound at .8s, not
 // at the headline's .3s where nothing is bouncing yet.
 const bounce=directPulseAudio([mk('Emissions keep rising','cut',
  {id:'e',type:'vector-icon',label:'Subject',x:30,y:40,width:20,height:20,opacity:1,animation:'bounce-in',delay:.8} as CanvasElement)])[0];
 assert.equal(bounce.elements[0].soundFx?.preset,'pro-rubber-slap');
 assert.equal(bounce.elements[0].soundFx?.narrationCueSec,.8,'sound on the bounce moment');
 assert.equal(collectFoleyCuesInWindow(bounce,-.001,3).length,1,'still one cue, collectable');
 // No mover: a slide transition sounds at the boundary, not .3s late.
 const slide=directPulseAudio([mk('A quiet morning','slide')])[0];
 assert.equal(slide.elements[0].soundFx?.preset,'pro-soft-slide');
 assert.equal(slide.elements[0].soundFx?.narrationCueSec,.02,'transition sound at the boundary');
 // Line-semantic gesture fires on its spoken trigger word, not
 // the headline's fixed arrival (word-level interaction, owner
 // 2026-12-24): "40" is word 4 of 5 in a 3s scene -> 2.1s.
 const number=directPulseAudio([mk('It grew by 40 percent','cut')])[0];
 assert.equal(number.elements[0].soundFx?.preset,'glass-pop');
 assert.equal(number.elements[0].soundFx?.narrationCueSec,2.1,'number pop on the spoken number');
 // Contrast word late in the line likewise.
 const contrast=directPulseAudio([mk('The city promised clean air but delivered smoke','cut')])[0];
 assert.equal(contrast.elements[0].soundFx?.preset,'pro-swipe-double');
 assert.ok((contrast.elements[0].soundFx?.narrationCueSec??0)>1.5,'contrast swipe on the spoken but');
});
test('owner verdict: composed multi-object scene sounds each spaced arrival, short scene stays one gesture',()=>{
 const mk=(duration:number,delays:number[]):Scene=>({id:'s',title:'s',caption:'The boat and lighthouse and rain arrive together',duration,backgroundType:'solid',backgroundColor:'#000',transition:'dissolve',elements:delays.map((d,i)=>({id:'e'+i,type:'vector-icon',label:['Boat','Lighthouse','Rain'][i],x:20+i*25,y:30,width:20,height:20,opacity:1,animation:['slide-right','pop','fade'][i],animDuration:.3,delay:d} as CanvasElement))});
 const long=directPulseAudio([mk(6,[.5,2.5,4.5])])[0];
 const cues=long.elements.filter(e=>e.soundFx);
 assert.equal(cues.length,3,'each separate object arrival sounds in a long composed scene');
 assert.equal(new Set(cues.map(e=>e.soundFx!.preset)).size,3,'arrivals do not repeat one fixed sound');
 assert.deepEqual(cues.map(e=>e.soundFx!.narrationCueSec),[.5,2.5,4.5],'cue on each object entrance moment');
 assert.equal(collectFoleyCuesInWindow(long,-.001,6).length,3,'collectable in preview/export');
 const mid=directPulseAudio([mk(4,[.4,1.9,3.3])])[0];
 assert.equal(mid.elements.filter(e=>e.soundFx).length,2,'mid-length scene budget is two movement sounds');
 const short=directPulseAudio([mk(2.2,[.3,1,1.7])])[0];
 assert.equal(short.elements.filter(e=>e.soundFx).length,1,'short scene keeps one gesture sound, no metronome');
});

test('owner verdict: every named event sounds in a long scene, short scene stays one',()=>{
 const cap='The bell rang across the yard, the dog barked at the gate, and then the rain fell on the roof';
 const el=(id:string,label:string)=>({id,type:'vector-icon',label,x:20,y:20,width:20,height:20,opacity:1,animation:'none',animDuration:.3,delay:0} as CanvasElement);
 const mk=(duration:number)=>({...scene(cap,duration),transition:'dissolve' as const,elements:[el('a','Bell'),el('b','Dog'),el('c','Rain')]});
 const presets=(duration:number)=>directPulseAudio([mk(duration)])[0].elements.filter(e=>e.soundFx).map(e=>e.soundFx!.preset);
 assert.deepEqual(presets(6),['pro-bike-bell','pro-dog-bark','pro-rain-patter'],'three named tellings, three sounds, on their words');
 assert.deepEqual(presets(4),['pro-bike-bell','pro-dog-bark'],'medium scene sounds two named events');
 assert.deepEqual(presets(2.2),['pro-bike-bell'],'short scene keeps one gesture, no clutter');
 assert.equal(pulseFoleyBudget(scene('The city grew')),1,'no named event, ordinary budget unchanged');
 assert.equal(pulseFoleyBudget(scene('A moment of silence',6)),0,'silence still suppresses');
});

test('owner verdict: spoken number and past-tense verb sound on their word, not generic reveal',()=>{
 const mk=(caption:string):Scene=>({...scene(caption,5),transition:'dissolve',elements:[{id:'h',type:'heading',label:'Director headline',x:30,y:30,width:40,height:20,opacity:1,animation:'fade',animDuration:.2,delay:.3,soundFx:{...createDefaultLayerSoundFx('silk-whoosh'),volume:.32,narrationCueSec:.3}} as CanvasElement]});
 const fx=(caption:string)=>directPulseAudio([mk(caption)])[0].elements[0].soundFx;
 assert.equal(fx('Forty taka bought the rice today')?.preset,'glass-pop','spelled-out number pops like a digit');
 assert.equal(fx('The boat sank beside the lighthouse')?.preset,'pro-soft-slide','past-tense sink slides down');
 assert.ok((fx('The boat sank beside the lighthouse')?.narrationCueSec??0)>1.5,'cue on the spoken sank, not headline arrival');
 assert.equal(fx('The lighthouse rose above the river')?.preset,'pro-light-riser','past-tense rise lifts');
 assert.equal(fx('Prices doubled in a single year')?.preset,'pro-light-riser','doubled is a rise gesture');
 assert.equal(fx('The boat did not sink that winter')?.preset,'pro-soft-reveal','negated sink enacts no slide');
 assert.equal(fx('One day the ferry came home')?.preset,'pro-soft-reveal','article-like one is not a number pop');
});

test('owner verdict: human verb-object actions sound, metaphor stays silent',()=>{
 const presets=(cap:string)=>detectSfxEvents(cap).map(e=>e.preset);
 assert.deepEqual(presets('She knocked twice on the wooden door'),['pro-wood-knock']);
 assert.deepEqual(presets('He chopped the onions on the board'),['pro-wood-knock']);
 assert.deepEqual(presets('He hammered the nail into the wall'),['pro-steel-strike']);
 assert.deepEqual(presets('She typed the letter quickly'),['pro-typewriter-clack']);
 assert.deepEqual(presets('The boat creaked as it rocked'),['pro-wood-creak']);
 assert.deepEqual(presets('The horse galloped across the field'),['pro-footsteps']);
 assert.deepEqual(presets('She did not knock on the door'),[],'negated knock silent');
 assert.deepEqual(presets('He chopped the price in half'),[],'metaphor chop silent');
 assert.deepEqual(presets('Her heart sank when she heard the news'),[],'metaphor sink silent');
});

test('owner verdict: background never sounds or lends a gesture, same-family arrivals all sound',()=>{
 const el=(o:object)=>({type:'vector-icon',label:'Boat',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:0,...o} as CanvasElement);
 // Backdrop is the largest layer: it must not steal the layer-out
 // sound from the object actually leaving (background never moves).
 const s={...scene('The boat crossed the river',6),transition:'dissolve' as const};
 s.elements=[el({id:'bg',label:'Director backdrop: river',width:100,height:100,graphicKind:'backdrop',exitAnimation:'slide-left-out',exitDuration:.5}),
  el({id:'boat',animation:'none',exitAnimation:'fade-out',exitDuration:.5})];
 const out=directPulseAudio([s])[0];
 assert.equal(out.elements[0].soundFx,undefined,'backdrop earns no exit sound');
 assert.equal(out.elements[1].soundFx?.trigger,'on-exit','leaving object sounds on the way out');
 // Headline gesture must not borrow the backdrop's animation.
 const h={...scene('A city grows',5),transition:'dissolve' as const};
 h.elements=[el({id:'h',type:'heading',label:'Director headline',delay:.3,soundFx:{...createDefaultLayerSoundFx('silk-whoosh'),volume:.32,narrationCueSec:.3}}),
  el({id:'bg',label:'Director backdrop: city',width:100,height:100,graphicKind:'backdrop',animation:'bounce-in',delay:1})];
 assert.notEqual(directPulseAudio([h])[0].elements[0].soundFx?.preset,'pro-rubber-slap','no gesture borrowed from background');
 // Three objects sliding in on their words: preset + sibling both
 // in cooldown must not silence the third arrival.
 const c={...scene('The boat and the lighthouse and the river changed',7),transition:'dissolve' as const};
 c.elements=[0,1,2].map(i=>el({id:'o'+i,label:['Boat','Lighthouse','River'][i],animation:'slide-up',delay:i*1.6,exitAnimation:'slide-left-out',exitDuration:.5}));
 const cues=directPulseAudio([c])[0].elements.filter(e=>e.soundFx);
 assert.equal(cues.length,3,'every spaced arrival sounds');
 assert.equal(new Set(cues.map(e=>e.soundFx!.preset)).size,3,'arrivals never repeat one fixed sound');
 assert.deepEqual(cues.map(e=>e.soundFx!.narrationCueSec),[0,1.6,3.2],'cue on each entrance moment');
});

test('owner verdict: transition and narrated event never sound from the background layer',()=>{
 const el=(o:object)=>({type:'vector-icon',label:'Boat',x:30,y:30,width:20,height:20,opacity:1,animation:'none',animDuration:.2,delay:0,...o} as CanvasElement);
 const bg=()=>el({id:'bg',label:'Director backdrop: river',width:100,height:100,graphicKind:'backdrop'});
 // Wipe: backdrop is largest, but the swipe belongs to a real layer.
 const wipe={...scene('The boat crossed the river today'),transition:'wipe' as const,elements:[bg(),el({id:'boat'})]};
 const wout=directPulseAudio([wipe])[0];
 assert.equal(wout.elements[0].soundFx,undefined,'backdrop carries no transition sound');
 assert.equal(wout.elements[1].soundFx?.preset,'pro-swipe-double','object layer carries the wipe');
 assert.equal(wout.elements[1].soundFx?.narrationCueSec,.02,'at the boundary moment');
 // Clean-cut tick likewise never on the background.
 const cut={...scene('The boat crossed the river today'),elements:[bg(),el({id:'boat'})]};
 const cout=directPulseAudio([cut])[0];
 assert.equal(cout.elements[0].soundFx,undefined,'backdrop carries no cut tick');
 assert.equal(cout.elements[1].soundFx?.preset,'pro-fast-air');
 // Backdrop alone: no carrier invented, background stays silent.
 const only={...scene('The boat crossed the river today'),transition:'wipe' as const,elements:[bg()]};
 assert.equal(directPulseAudio([only])[0].elements[0].soundFx,undefined,'background-only scene invents no sound');
 // Narrated event: backdrop label names the setting, not the subject.
 const rain={...scene('Then the rain fell on the roof',6),transition:'dissolve' as const,
  elements:[el({id:'bg',label:'Director backdrop: rain',width:100,height:100,graphicKind:'backdrop'}),el({id:'rain',label:'Rain'})]};
 const rout=directPulseAudio([rain])[0];
 assert.equal(rout.elements[0].soundFx,undefined,'backdrop does not host the rain cue');
 assert.equal(rout.elements[1].soundFx?.preset,'pro-rain-patter','rain object sounds on its word');
 assert.equal(collectFoleyCuesInWindow(rout,-.001,6).length,1,'collectable in preview/export');
});

test('owner verdict: her sound choice is never re-directed after preservation',()=>{
 const el=(o:object)=>({type:'vector-icon',label:'Boat',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:.3,...o} as CanvasElement);
 // She cleared the boat's SFX field-level; audio direction running
 // after preservation (reload/agent) used to put a cue back on it.
 // The cleared layer stays silent, the generated neighbour sounds.
 const cleared={...scene('The bell rang over the harbour at dawn',4),transition:'slide' as const};
 cleared.elements=[
  el({id:'boat',label:'Director subject visual: Boat',manualEdit:true,manualFields:['soundFx'],soundFx:undefined}),
  el({id:'bell',label:'Bell',delay:1.6}),
 ];
 const cout=directPulseAudio([cleared])[0];
 assert.equal(cout.elements[0].soundFx,undefined,'cleared layer stays cleared');
 assert.ok(cout.elements[1].soundFx,'generated neighbour still sounds');
 // Her hand-assigned quiet cue keeps its exact volume, and her
 // chosen headline whoosh is not re-voiced to another preset.
 const quiet={...scene('The boat crossed the wide river',4),transition:'slide' as const};
 quiet.elements=[el({id:'boat',manualEdit:true,manualFields:['soundFx'],
  soundFx:{...createDefaultLayerSoundFx('pro-soft-slide'),volume:.2}})];
 assert.equal(directPulseAudio([quiet])[0].elements[0].soundFx?.volume,.2,'her quiet cue untouched');
 const head={...scene('Forty taka in the tin box',4),transition:'slide' as const};
 head.elements=[el({id:'h',type:'heading',label:'Director headline',manualEdit:true,manualFields:['soundFx'],
  soundFx:{...createDefaultLayerSoundFx('silk-whoosh'),volume:.3}})];
 const hout=directPulseAudio([head])[0].elements[0].soundFx;
 assert.equal(hout?.preset,'silk-whoosh','her chosen preset stands');
 assert.equal(hout?.volume,.3);
 // Whole-layer hand edit (moved object, no field list) is hers too.
 const whole={...scene('The bell rang over the harbour at dawn',4),transition:'slide' as const};
 whole.elements=[el({id:'boat',label:'Director subject visual: Boat',manualEdit:true,soundFx:undefined})];
 assert.equal(directPulseAudio([whole])[0].elements[0].soundFx,undefined,'whole-layer hand edit gains no cue');
 // Control: a bulk-style field-level layer (colour only) is not a
 // sound choice and still gets directed.
 const styled={...scene('The boat crossed the wide river',4),transition:'slide' as const};
 styled.elements=[el({id:'boat',manualEdit:true,manualFields:['color']})];
 assert.ok(directPulseAudio([styled])[0].elements[0].soundFx,'style-only layer still directed');
});
test('owner verdict: absent and non-event scenes gain no movement sound, present scenes still do',()=>{
 for(const caption of ['The ferry failed to arrive that morning.','The bell almost rang, but the rope snapped.','She dreamed the thunder cracked over the hills.','The dog did not bark at the gate.','The rain nearly fell, then the clouds moved on.'])
  assert.equal(pulseFoleyBudget(scene(caption)),0,caption);
 for(const caption of ['The ferry was not late for the crossing.','Prices doubled in five years.','The bell did not ring, then it rang at dawn.'])
  assert.ok(pulseFoleyBudget(scene(caption))>=1,caption);
 const s=scene('The ferry failed to arrive that morning.');
 s.elements=[{id:'h',type:'heading',label:'Director headline',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:.3} as CanvasElement,
  {id:'e',type:'vector-icon',label:'Ferry',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:.6} as CanvasElement];
 assert.equal(directPulseAudio([s])[0],s,'no cue added, scene untouched');
 const present=scene('Prices doubled in five years.');
 present.elements=[{id:'h',type:'heading',label:'Director headline',x:30,y:30,width:20,height:20,opacity:1,animation:'fade',animDuration:.2,delay:.3} as CanvasElement];
 assert.ok(directPulseAudio([present])[0].elements[0].soundFx,'present scene still sounds');
});
