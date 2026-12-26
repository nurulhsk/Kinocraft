import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoScoreSceneFoley, legacyScoreSceneFoley, recommendSmartFoley,
  collectFoleyCuesInWindow, collectRecentProjectFoley, createRecentFoleyIndex,
  computeLayerPhysicsAudioProfile,
  createDefaultLayerSoundFx,
  FOLEY_PRESETS, foleyPlaybackGain,
} from './kinetiFoley';
import type { CanvasElement, Scene } from '../types/studio';

function makeElement(overrides: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: 'el-1',
    type: 'heading',
    label: 'Headline',
    x: 20,
    y: 30,
    width: 40,
    height: 18,
    color: '#FFFFFF',
    fontSize: 36,
    opacity: 1,
    animation: 'slide-up',
    easing: 'ease-out',
    animDuration: 0.55,
    delay: 0.4,
    zIndex: 1,
    soundFx: createDefaultLayerSoundFx('silk-whoosh', 'on-enter'),
    ...overrides,
  };
}

test('FOLEY_PRESETS provides 484 distinct procedural foley presets across 11 categories', () => {
  assert.equal(FOLEY_PRESETS.length, 484);
  const ids = new Set(FOLEY_PRESETS.map((p) => p.id));
  assert.equal(ids.size, 484);
  const cats = new Set(FOLEY_PRESETS.map((p) => p.category));
  assert.equal(cats.size, 11);
});

test('computeLayerPhysicsAudioProfile couples stereo pan to X position and body pitch to element size', () => {
  const leftSmall = makeElement({ x: 4, width: 14, height: 14 });
  const rightLarge = makeElement({ x: 35, width: 60, height: 55 });
  const centered = makeElement({ x: 30, width: 40, height: 20 });

  const leftProfile = computeLayerPhysicsAudioProfile(leftSmall, 'enter');
  const rightProfile = computeLayerPhysicsAudioProfile(rightLarge, 'enter');
  const centerProfile = computeLayerPhysicsAudioProfile(centered, 'enter');

  assert.ok(leftProfile.pan < -0.5, `Left element should pan left, got ${leftProfile.pan}`);
  assert.ok(rightProfile.pan > 0.2, `Right element should pan right, got ${rightProfile.pan}`);
  assert.equal(centerProfile.pan, 0);

  // Larger hero element should synthesize a deeper (lower multiplier) pitch than small badge
  assert.ok(
    leftProfile.sizePitchFactor > rightProfile.sizePitchFactor,
    `Small badge (${leftProfile.sizePitchFactor}) should have higher pitch than large hero (${rightProfile.sizePitchFactor})`
  );

  // Manual pan overrides auto X tracking
  const manualPanEl = makeElement({
    x: 4,
    width: 14,
    soundFx: { ...createDefaultLayerSoundFx('glass-pop'), spatialPan: 0.75 },
  });
  assert.equal(computeLayerPhysicsAudioProfile(manualPanEl).pan, 0.75);
});

test('computeLayerPhysicsAudioProfile couples Bounce, Elastic, and Typewriter physics accurately', () => {
  const bounceEl = makeElement({ easing: 'bounce', animation: 'bounce-in' });
  const bounceProfile = computeLayerPhysicsAudioProfile(bounceEl, 'enter');
  assert.equal(bounceProfile.echoImpacts.length, 4);
  assert.ok(bounceProfile.echoImpacts[0].gain > bounceProfile.echoImpacts[3].gain);
  assert.equal(bounceProfile.waveformBars.length, 32);

  const elasticEl = makeElement({ easing: 'elastic', animation: 'pop' });
  const elasticProfile = computeLayerPhysicsAudioProfile(elasticEl, 'enter');
  assert.ok(elasticProfile.elasticModDepth >= 0.3);

  const typeEl = makeElement({ animation: 'typewriter', easing: 'linear' });
  const typeProfile = computeLayerPhysicsAudioProfile(typeEl, 'enter');
  assert.equal(typeProfile.echoImpacts.length, 5);
});

test('collectFoleyCuesInWindow fires enter, exit, and loop-pulse cues deterministically without hidden layers', () => {
  const scene: Scene = {
    id: 's1',
    title: 'Test Scene',
    duration: 4.0,
    backgroundType: 'solid',
    backgroundColor: '#111',
    transition: 'fade',
    caption: '',
    elements: [
      makeElement({
        id: 'enter-exit',
        delay: 0.5,
        soundFx: createDefaultLayerSoundFx('glass-pop', 'enter-and-exit'),
      }),
      makeElement({
        id: 'loop-layer',
        delay: 0.2,
        loopAnimation: 'pulse',
        loopSpeed: 1,
        soundFx: createDefaultLayerSoundFx('mechanical-tick', 'loop-pulse'),
      }),
      makeElement({
        id: 'hidden-layer',
        hidden: true,
        delay: 0.5,
        soundFx: createDefaultLayerSoundFx('sub-thud', 'on-enter'),
      }),
    ],
  };

  // Window crossing 0.5s should trigger enter-exit (enter) but NOT hidden-layer
  const enterCues = collectFoleyCuesInWindow(scene, 0.45, 0.55);
  assert.equal(enterCues.length, 1);
  assert.equal(enterCues[0].element.id, 'enter-exit');
  assert.equal(enterCues[0].phase, 'enter');

  // Window crossing scene exit (4.0 - 0.45 = 3.55s) should trigger exit cue
  const exitCues = collectFoleyCuesInWindow(scene, 3.5, 3.6);
  assert.ok(exitCues.some((c) => c.element.id === 'enter-exit' && c.phase === 'exit'));

  // Loop pulse fires again at 0.2 + 1.1 = 1.3s
  const loopCues = collectFoleyCuesInWindow(scene, 1.25, 1.35);
  assert.ok(loopCues.some((c) => c.element.id === 'loop-layer' && c.phase === 'loop'));
});

test('legacyScoreSceneFoley assigns original sounds to every layer immutably', () => {
  const scene: Scene = {
    id: 's-auto',
    title: 'Auto Score',
    duration: 4,
    backgroundType: 'solid',
    backgroundColor: '#111',
    transition: 'fade',
    caption: '',
    elements: [
      makeElement({ id: 'h1', type: 'heading', soundFx: undefined }),
      makeElement({ id: 'c1', type: 'chart', soundFx: undefined }),
      makeElement({ id: 'v1', type: 'vector-icon', easing: 'elastic', soundFx: undefined }),
      makeElement({ id: 'p1', type: 'pattern-visual', soundFx: undefined }),
    ],
  };

  const scored = legacyScoreSceneFoley(scene);
  assert.equal(scored.length, 4);
  assert.equal(scene.elements[0].soundFx, undefined); // original untouched
  assert.equal(scored[0].soundFx?.preset, 'silk-whoosh');
  assert.equal(scored[1].soundFx?.preset, 'data-chime');
  assert.equal(scored[2].soundFx?.preset, 'elastic-boing');
  assert.equal(scored[3].soundFx?.preset, 'vinyl-shimmer');
  assert.ok(scored.every((el) => el.soundFx?.enabled && el.soundFx.physicsCoupling));
});

test('recent global Foley cues span short scenes without replaying stale events', () => {
  const scene=(id:string,delay:number):Scene=>({id,title:id,duration:.5,backgroundType:'solid',backgroundColor:'#111',transition:'cut',caption:'',elements:[makeElement({id,delay,soundFx:createDefaultLayerSoundFx('glass-pop','on-enter')})]});
  const scenes=[scene('old',.1),scene('recent',.45),scene('new',0)];
  assert.deepEqual(collectRecentProjectFoley(scenes,.1,1.05).map(c=>c.element.id),['recent','new']);
  assert.deepEqual(collectRecentProjectFoley(scenes,1.05,1.1),[]);
  assert.deepEqual(collectRecentProjectFoley(scenes,1.1,1.05),[]);
  // A .5s frame stall (low-end preview) must not silence the cue;
  // only truly stale cues drop.
  assert.deepEqual(collectRecentProjectFoley(scenes,.44,1.0).map(c=>c.element.id),['recent','new']);
});


test('smart scorer respects graphic context, silence, timing and existing manual settings',()=>{
 const scene:Scene={id:'s',title:'Test',duration:5,backgroundType:'solid',backgroundColor:'#000',transition:'cut',caption:'',elements:[
 makeElement({id:'heart',type:'animated-graphic',graphicKind:'heart',soundFx:undefined,delay:0}),
 makeElement({id:'heading',type:'heading',soundFx:undefined,delay:0.1}),
 makeElement({id:'chart',type:'animated-graphic',graphicKind:'dm-race',soundFx:undefined,delay:1}),
 makeElement({id:'body',type:'body',soundFx:undefined,delay:2}),
 makeElement({id:'hidden',type:'animated-graphic',graphicKind:'rocket',hidden:true,soundFx:undefined,delay:2}),
 makeElement({id:'manual',soundFx:{...createDefaultLayerSoundFx('warm-bell'),enabled:false},delay:3}),
 makeElement({id:'locked',locked:true,soundFx:undefined,delay:4})]};
 const scored=autoScoreSceneFoley(scene);
 assert.equal(scored[0].soundFx?.preset,'pro-heartbeat');assert.equal(scored[1].soundFx,undefined);
 assert.equal(scored[2].soundFx?.preset,'pro-data-count');assert.equal(scored[3].soundFx,undefined);
 assert.equal(scored[4].soundFx,undefined);assert.equal(scored[5],scene.elements[5]);assert.equal(scored[6],scene.elements[6]);
 assert.equal(scene.elements[0].soundFx,undefined);
 assert.deepEqual(autoScoreSceneFoley({...scene,elements:scored}),scored);
});

test('smart gravity cue is placed at clip-relative first impact, not entrance',()=>{
 const el=makeElement({soundFx:undefined,clipWindow:{start:1,end:4},delay:.1,physicsMotion:{mode:'gravity',speed:2,amplitude:15,damping:.3,restitution:.65,angle:30}});
 const scene:Scene={id:'physics',title:'Physics',duration:5,backgroundType:'solid',backgroundColor:'#000',transition:'cut',caption:'',elements:[el]};
 const scored={...scene,elements:autoScoreSceneFoley(scene)};
 assert.equal(scored.elements[0].soundFx?.cueAnchor,'first-impact');
 // clip start 1 + entrance delay .1 + fall 1/speed .5 = impact at 1.6,
 // matching physics starting at the layer delay (motionPose).
 assert.equal(collectFoleyCuesInWindow(scored,-.001,1.59).length,0);
 assert.equal(collectFoleyCuesInWindow(scored,1.59,1.6)[0].cueTimeSec,1.6);
});
test('smart scoring preserves muted and locked effects, attenuates caption intervals and explicitly rescores templates',()=>{
 const el=makeElement({type:'animated-graphic',graphicKind:'heart',delay:.2});
 const muted=makeElement({id:'muted',soundFx:{...createDefaultLayerSoundFx('warm-bell'),enabled:false}});
 const locked=makeElement({id:'locked',locked:true,delay:3});
 const scene:Scene={id:'s',title:'Test',duration:5,backgroundType:'solid',backgroundColor:'#000',transition:'cut',caption:'A narrated scene',captionWindow:{startSec:0,endSec:2},elements:[el,muted,locked]};
 const scored=autoScoreSceneFoley(scene,true);
 assert.equal(scored[0].soundFx?.preset,'pro-heartbeat');assert.ok(scored[0].soundFx!.volume<=.35);
 assert.equal(scored[1],muted);assert.equal(scored[2],locked);
 assert.equal(autoScoreSceneFoley(scene)[0],el);
});

 test('indexed playback Foley matches original scan across boundaries and stalls', () => {
 const scenes:Scene[] = Array.from({length:120},(_,i)=>({id:`s${i}`,title:'test',duration:.5+(i%5)*.13,backgroundType:'solid',backgroundColor:'#111',transition:'cut',caption:'',elements:[makeElement({id:`e${i}`,delay:(i%3)*.1,soundFx:createDefaultLayerSoundFx('glass-pop',i%2?'loop-pulse':'enter-and-exit')})]}));
 const indexed=createRecentFoleyIndex(scenes);
 for(let i=0;i<3500;i++){const now=i*.031;const prev=now-(i%7===0?.9:.033);assert.deepEqual(indexed(prev,now),collectRecentProjectFoley(scenes,prev,now));}
 assert.deepEqual(indexed(2,1),[]);
 assert.deepEqual(createRecentFoleyIndex([])(0,1),[]);
 });

test('enter/exit cue gain has no extra phase attenuation (owner 2026-12-24)',()=>{
 // Directed cue .55 through a typical foley master .585 must reach
 // the preset at .32, so a .49-peak movement preset lands ~.16
 // peak under voice instead of the old .7-factored ~.05 chain.
 assert.ok(Math.abs(foleyPlaybackGain(.55,.585,'enter')-.32175)<1e-9);
 assert.equal(foleyPlaybackGain(.55,.585,'exit'),foleyPlaybackGain(.55,.585,'enter'));
 assert.ok(foleyPlaybackGain(.55,.585,'loop')<foleyPlaybackGain(.55,.585,'enter'),'loops stay tucked');
 assert.equal(foleyPlaybackGain(0,.585,'enter'),0,'user volume 0 is silent');
 assert.equal(foleyPlaybackGain(.55,0,'enter'),0);
 assert.equal(foleyPlaybackGain(1,1,'enter'),.95,'cap holds');
  // Quiet movement presets are loudness-compensated toward the
  // family (slide RMS .080 vs fast-air .150 measured); others and
  // the cap are unchanged, volume 0 stays silent.
  assert.ok(foleyPlaybackGain(.55,.585,'enter','pro-soft-slide')>foleyPlaybackGain(.55,.585,'enter')*1.4,'slide compensated');
  assert.ok(foleyPlaybackGain(.55,.585,'enter','pro-spin-air')>foleyPlaybackGain(.55,.585,'enter'),'spin compensated');
  assert.equal(foleyPlaybackGain(.55,.585,'enter','pro-fast-air'),foleyPlaybackGain(.55,.585,'enter'),'loud preset unchanged');
  assert.equal(foleyPlaybackGain(0,.585,'enter','pro-soft-slide'),0,'compensated zero stays silent');
  assert.equal(foleyPlaybackGain(1,1,'enter','pro-soft-slide'),.95,'cap holds with compensation');
});
