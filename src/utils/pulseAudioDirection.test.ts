import test from 'node:test';
import assert from 'node:assert/strict';
import { pulseFoleyBudget, directPulseAudio } from './pulseAudioDirection';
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
 assert.equal(out.elements[0].soundFx,undefined);
 assert.equal(out.elements[1].soundFx?.preset,'pro-bike-bell');
 assert.equal(collectFoleyCuesInWindow(out,-.001,6).length,1,'cue collectable in preview/export');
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
