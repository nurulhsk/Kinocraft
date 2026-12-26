import {suppressNewPulseEffects} from './pulseSilence';
import type { Scene, CanvasElement } from '../types/studio';
import { autoScoreSceneFoley, createDefaultLayerSoundFx, sceneFoleyReservations, type FoleyReservation } from './kinetiFoley';
import { exitSfx, movementSfx, spokenWordTime, transitionSfx, narratedFoleySourceOwners, sourceFoleyMatches, type SfxEvent } from './pulseSfxDirection';
import { clipWindow } from './layerClips';
import {detectAssertedPulseEffects as detectSfxEvents,hasOnlyDeniedLocalNamedEffect} from './pulseAssertedEffects';

/** Authored/locked/hidden cue choice, including explicit clearing. */
export const authoredPulseFoley=(e:CanvasElement):boolean =>
  !!(e.locked||e.hidden||e.manualAdded||e.manualFields?.includes('soundFx')||
    (e.manualEdit&&!e.manualFields?.length));

/** Require a matching narrated physical event, not merely an animated graphic. */
export function pulseFoleyNecessary(text:string, element:CanvasElement, preset:string, previousCaption:string|string[]=''):boolean {
 if (element.hidden || element.locked || element.opacity===0 || element.soundFx) return false;
 return detectSfxEvents(text,previousCaption).some(e=>e.preset===preset&&subjectVisible(element,e,narratedFoleySourceOwners(text,e,previousCaption)));
}
/** Conservative narrative budget; never mute existing cues or change music/mix settings. */
export function pulseFoleyBudget(scene: Pick<Scene,'caption'|'duration'>, previousCaption: string|string[]='', namedCount?: number): number {
 const text=scene.caption.trim();
 if (!Number.isFinite(scene.duration)||scene.duration<=0||!text) return 0;
 // Absent/non-event line ("the ferry failed to arrive"): a
 // movement sound would enact the event the line says did not
 // happen. Existing/her cues survive untouched (directPulseAudio
 // returns the scene as-is); no new cue is directed here.
 if (suppressNewPulseEffects(text)||hasOnlyDeniedLocalNamedEffect(text)) return 0;
 if (/\b(?:in silence|a moment of silence|silent tribute|mourning|grief|quiet reflection)\b/i.test(text)) return 0;
 const action=scene.duration>=4 && /\b(?:impact|collision|explosion|machinery|assembly|rapid movement)\b/i.test(text) && !/\b(?:no|not|never|without|might|could)\b|\?/i.test(text) ? 2 : 1;
 // Narrated events are the story asking for sound (Alisha
 // 2026-12-24: SFX at the exact moment, matched to the scene;
 // many objects/layers, word-by-word interaction). A flat budget
 // of one meant a line naming bell + dog + rain only ever sounded
 // the bell — the other tellings were silent no matter how long
 // the scene. Budget follows how many physical events the line
 // actually names, bounded by scene length so a short scene keeps
 // one gesture (no metronome/clutter): >=5.5s up to three named
 // events, >=3.2s up to two, shorter scenes one.
 const named=namedCount??detectSfxEvents(text,previousCaption).length;
 return pulseFoleyBudgetFor(scene,named,action);
}
/** Budget from an already-detected named-event count, so the
 *  director detects once per scene instead of per check — the
 *  rule scan is the expensive part on a low-end CPU. */
export function pulseFoleyBudgetFor(scene: Pick<Scene,'caption'|'duration'>, named:number, action=1): number {
 const byLength=scene.duration>=5.5?3:scene.duration>=3.2?2:1;
 return Math.max(action,Math.min(named,byLength),1);
}
export function directPulseAudio(scenes: readonly Scene[]): Scene[] {
 let offset=0;
 let reservations:FoleyReservation[]=[];
 // Movement/transition sound is seasoning, not a metronome: a blind
 // 80s explainer probe placed 37 effects (27.8/min, one slide sound
 // 15 times) and drowned the real narrated events. Professional
 // density: one movement-family sound per scene at most. The old
 // >=4.5s gap + >=14s same-preset cooldown, on real ~2.2s scenes,
 // sounded in only 11 of 34 scenes and clustered in+out pairs
 // between 5s silences — Alisha heard no SFX at layer in/out or
 // transitions (2026-12-24). Recalibrated: >=2.2s between movement
 // sounds, >=7s before the same preset repeats (a sibling variant
 // rotates in instead of silence), and an in+out pair at most
 // every 9s so cues spread across scenes instead of clustering.
 // Narrated events are exempt — the story asked for those.
 let lastMovementAt=-Infinity;
 let lastMovementScene=-1;
 let lastExitAt=-Infinity;
 let lastPairAt=-Infinity;
 let previousCaptions:string[]=[];
 const lastMovementPresetAt=new Map<string,number>();
 let sceneIndex=-1;
 return scenes.map(scene=>{
  sceneIndex++;
  reservations=reservations.filter(r=>r.end>=offset-.06);
  const silent=!!scene.manualAdded||pulseFoleyBudget(scene,previousCaptions,0)===0;
  const detected=silent?[]:detectSfxEvents(scene.caption,previousCaptions);
  const maxNew=silent?0:pulseFoleyBudget(scene,previousCaptions,detected.length);
  // Spaced tellings only: three events named inside one second
  // would stack into one muddy beat, so a later event sounds
  // only >=0.9s after the previous kept telling.
  const events:SfxEvent[]=[];
  if(maxNew)for(const e of detected){
   if(events.length>=maxNew)break;
   const at=spokenWordTime(scene,e.wordIndex);
   if(events.length&&at-spokenWordTime(scene,events[events.length-1].wordIndex)<.9)continue;
   events.push(e);
  }
  if(!maxNew){reservations.push(...sceneFoleyReservations(scene,offset));offset+=scene.duration;previousCaptions=[...previousCaptions,scene.caption].slice(-2);return scene;}
  // A named physical event with no visible source host must not turn
  // into an unrelated entrance/transition cue. Preserve existing hand
  // choices and never substitute a different animated subject.
  const sourceOwners=new Map(events.map(e=>[e,narratedFoleySourceOwners(scene.caption,e,previousCaptions)]));
  const sourceHost=(element:CanvasElement,event:SfxEvent)=>!element.hidden&&!element.locked&&element.opacity!==0&&
   !(/backdrop|background/i.test(element.label??'')||(element.width>=90&&element.height>=90))&&subjectVisible(element,event,sourceOwners.get(event));
  const onStage=(element:CanvasElement,event:SfxEvent)=>sourceHost(element,event)&&visibleAt(element,scene.duration,spokenWordTime(scene,event.wordIndex));
  // A later true source layer may still earn its separate (actual) entrance
  // gesture, but it must not play the physical event before it is visible.
  if(events.length&&!events.some(event=>scene.elements.some(e=>sourceHost(e,event)))){
   reservations.push(...sceneFoleyReservations(scene,offset));offset+=scene.duration;previousCaptions=[...previousCaptions,scene.caption].slice(-2);return scene;
  }
  const reserved=reservations.map(r=>({start:r.start-offset,end:r.end-offset}));
  // Audibility floor (Alisha 2026-12-24: no SFX heard at layer
  // in/out or transitions): the bridge headline whoosh sat at
  // volume .32, then master foleyLevel (~.35-.7) and ducking
  // scaled it to a peak near .07 under voice — placed, collectable,
  // and effectively inaudible. Movement-family cues already in the
  // scene are raised to .55 so the layer-in moment can actually be
  // heard; narrated-event and user cues are untouched.
  const MOVEMENT_PRESETS=new Set(['silk-whoosh','pro-soft-slide','pro-soft-reveal','pro-fast-air','pro-light-riser','pro-spin-air','glass-pop','pro-swipe-double','pro-rubber-slap','pro-type-key']);
  // Background never moves (Alisha 2026-12-24), so it never earns
  // a movement sound and never lends its animation to one: probe
  // showed the full-frame backdrop, being the largest layer,
  // stealing the layer-out sound from the object actually leaving,
  // and the headline cue borrowing a bounce gesture from the
  // backdrop — a sound for movement nobody could see.
  const isBackgroundLayer=(e:CanvasElement)=>/backdrop|background/i.test(e.label??'')||(e.width>=90&&e.height>=90);
  // Her sound choice is hers (owner verdict 2026-12-24: what she
  // did by hand, regeneration must not undo). A layer whose soundFx
  // she set/cleared field-level, or a layer she edited whole, must
  // not gain a cue, lose its cleared silence, or have its chosen
  // preset/volume re-voiced when audio direction runs AFTER manual
  // preservation (reload re-direct, agent rebuild, audio upgrade) —
  // probe: her cleared boat regained pro-soft-slide, her quiet 0.2
  // cue was raised to .55, her chosen headline whoosh was replaced.
  // A bulk-style field-level layer (colour/layout only) is not a
  // sound choice and still gets directed normally.
  const herSoundChoice=authoredPulseFoley;
  // One fixed sound (Alisha 2026-12-24, live f956145: SFX audible
  // but a single sound, no variation, not matching the scene): the
  // bridge stamps the SAME silk-whoosh on every headline, and that
  // cue then blocks every gesture-matched movement sound. Re-voice
  // that bridge cue by the scene's actual gesture — subject
  // entrance, transition, question/number/comparison line — and
  // rotate the family so no preset repeats inside 7s. Pitch and
  // brightness vary per scene too, so even a returning family
  // member does not sound identical. User cues are never touched:
  // only the bridge's own 'Director headline' whoosh is re-voiced.
  const FAMILY=['pro-soft-reveal','silk-whoosh','pro-light-riser','pro-fast-air','pro-soft-slide','glass-pop'];
  // Preset AND moment must match the same gesture. The re-voiced
  // cue borrowed the subject's animation (bounce -> rubber-slap,
  // rotate -> spin-air) but still fired at the headline's own
  // time, up to a second before that movement happened — a sound
  // for a movement nobody could see yet, which reads as random
  // (Alisha 2026-12-24: SFX not matching the scene). A borrowed
  // gesture carries its entrance moment with it; a transition
  // gesture fires at the boundary; line-semantic gestures
  // (question/number/contrast) fire on their spoken trigger word.
  const gestureCue=(carrier:CanvasElement):{preset:string;at?:number}=>{
   const carrierWindow=clipWindow(carrier,scene.duration);
   const mover=scene.elements
    .filter(e=>e.id!==carrier.id&&!e.hidden&&e.opacity!==0&&!isBackgroundLayer(e)&&(e.graphicKind||e.type==='vector-icon')&&movementSfx(e.animation))
    .map(e=>({e,at:entranceAt(e,scene.duration)}))
    .filter(m=>m.at>=carrierWindow.start&&m.at<carrierWindow.end)
    .sort((a,b)=>a.at-b.at)[0];
   if(mover)return{preset:movementSfx(mover.e.animation)!,at:Number(mover.at.toFixed(3))};
   if(scene.transition!=='cut'&&transitionSfx(scene.transition)&&carrierWindow.start<=.02&&carrierWindow.end>.02)
    return{preset:transitionSfx(scene.transition)!,at:.02};
   const cap=scene.caption;
   // Word-level interaction (Alisha 2026-12-24: scenes are made by
   // caption/pause, but inside a scene there is no interaction with
   // the spoken words): a semantic gesture sounds when its trigger
   // word is spoken, not at the headline's fixed .3s arrival — a
   // number pop before the number is said reads as random. Only
   // inside the carrier's clip window; outside it the cue would be
   // uncollectable, so the headline moment stands.
   // Spoken form is what narration actually says (probe
   // 2026-12-24): "Forty taka", "the boat sank", "the lighthouse
   // rose", "prices doubled" all fell through to the generic
   // family reveal at the headline's fixed .3s — a sound matching
   // neither the scene nor the word, exactly Alisha's complaint.
   // Past-tense and spelled-out forms are the normal explainer
   // register, so the gesture families must hear them. A negated
   // trigger ("did not sink") enacts nothing and is skipped, the
   // same rule the word-layer beats follow.
   const words=cap.trim().split(/\s+/).filter(Boolean)
    .map(w=>w.replace(/^[^\w%]+|[^\w%]+$/g,'').toLowerCase());
   const negatedAt=(i:number)=>words.slice(Math.max(0,i-3),i)
    .some(w=>/^(?:not|never|no|n't|didn't|doesn't|don't|can't|cannot|without)$/.test(w));
   const wordAt=(re:RegExp):number|undefined=>{
    for(let i=0;i<words.length;i++){
     if(!re.test(words[i])||negatedAt(i))continue;
     const at=spokenWordTime(scene,i);
     return at>=carrierWindow.start&&at<carrierWindow.end?at:undefined;
    }
    return undefined;
   };
   const NUMWORD=/^(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|crore|million|billion|trillion|percent|half|quarter|twice|double|triple)$/;
   if(/\?|\b(?:why|how|what if|imagine)\b/i.test(cap))return{preset:'pro-light-riser',at:wordAt(/^(?:why|how|what|imagine)$/i)};
   const numAt=wordAt(new RegExp(`^(?:.*\\d.*|.*%.*|${NUMWORD.source.slice(1,-1)})$`,'i'));
   if(numAt!==undefined||/\d|%/.test(cap))return{preset:'glass-pop',at:numAt};
   const contrastAt=wordAt(/^(?:but|however|instead|versus|vs|compared|yet)$/i);
   if(contrastAt!==undefined)return{preset:'pro-swipe-double',at:contrastAt};
   const fallAt=wordAt(/^(?:deep|down|below|fall|falls|fell|falling|sink|sinks|sank|sinking|drop|drops|dropped|plunge|plunged|decline|declined|shrink|shrank|halved)$/i);
   if(fallAt!==undefined)return{preset:'pro-soft-slide',at:fallAt};
   const riseAt=wordAt(/^(?:rise|rises|rose|rising|grow|grows|grew|growth|build|builds|built|climb|climbs|climbed|soar|soared|doubled|tripled)$/i);
   if(riseAt!==undefined)return{preset:'pro-light-riser',at:riseAt};
   return{preset:FAMILY[sceneIndex%FAMILY.length]};
  };
  const raised=scene.elements.map(e=>{
   if(!(e.soundFx?.enabled&&MOVEMENT_PRESETS.has(e.soundFx.preset)))return e;
   // An existing movement cue is a sounded beat: register it so a
   // composed object's arrival .6s later does not stack on it,
   // while a genuinely spaced arrival still sounds.
   const existingAt=offset+(e.soundFx.narrationCueSec??e.delay??0);
   if(existingAt>lastMovementAt){lastMovementAt=existingAt;lastMovementScene=sceneIndex;}
   if(herSoundChoice(e))return e; // her cue exactly as she set it
   let fx=e.soundFx.volume<.55?{...e.soundFx,volume:.55}:e.soundFx;
   if(e.label==='Director headline'&&e.soundFx.preset==='silk-whoosh'){
    const gesture=gestureCue(e);
    let chosen=gesture.preset;
    const cueAt=gesture.at??fx.narrationCueSec??e.delay??0;
    const when=offset+cueAt;
    if(when-(lastMovementPresetAt.get(chosen)??-Infinity)<7){
     // Cooldown rotation must stay in the gesture's own family:
     // picking the first rested family member turned a number
     // line's pop into a soft reveal — varied, but no longer
     // matching the scene (Alisha 2026-12-24).
     const SIB:Record<string,string>={'glass-pop':'pro-light-riser','pro-light-riser':'pro-soft-reveal','pro-soft-reveal':'pro-light-riser','pro-soft-slide':'silk-whoosh','silk-whoosh':'pro-soft-slide','pro-fast-air':'pro-swipe-double','pro-swipe-double':'pro-fast-air','pro-rubber-slap':'glass-pop','pro-type-key':'glass-pop','pro-spin-air':'silk-whoosh'};
     const sib=SIB[chosen];
     const alt=(sib&&when-(lastMovementPresetAt.get(sib)??-Infinity)>=7)?sib
      :FAMILY.find(p=>p!==chosen&&when-(lastMovementPresetAt.get(p)??-Infinity)>=7);
     if(alt)chosen=alt;
    }
    const hash=[...scene.caption].reduce((a,c)=>a+c.charCodeAt(0),sceneIndex*7);
    fx={...fx,preset:chosen as never,narrationCueSec:Number(cueAt.toFixed(3)),pitchShift:[-2,-1,0,1,2][hash%5],brightness:.55+.1*(hash%4)};
    lastMovementAt=Math.max(lastMovementAt,when);lastMovementScene=sceneIndex;lastMovementPresetAt.set(chosen,when);
   }
   return fx===e.soundFx?e:{...e,soundFx:fx};
  });
  const baseScene=raised.some((e,i)=>e!==scene.elements[i])?{...scene,elements:raised}:scene;
  const cueFor=(preset:string)=>{const e=events.find(x=>x.preset===preset);return e?spokenWordTime(scene,e.wordIndex):undefined;};
  let elements=autoScoreSceneFoley(baseScene,false,{reserved,maxNew,allowCue:(element,preset)=>events.some(x=>x.preset===preset&&onStage(element,x))&&!element.hidden&&!element.locked&&element.opacity!==0&&!element.soundFx&&!isBackgroundLayer(element)&&!herSoundChoice(element),cueTime:cueFor});
  // Scorer-assigned narrated cues were capped at .35 while speaking
  // (autoScoreSceneFoley), then playback scales by master foley and
  // a .7 phase factor — peak near .2 under voice, effectively
  // inaudible, while directly assigned events below sit at
  // .45-.55. Same event, same audibility floor either path.
  elements=elements.map(e=>e.soundFx?.narrationCueSec!==undefined&&!scene.elements.find(o=>o.id===e.id)?.soundFx&&e.soundFx.volume<.45?{...e,soundFx:{...e.soundFx,volume:.45}}:e);
  // The scorer only proposes presets from graphic kind/label; a real
  // narrated event whose subject is visibly on stage must not die at
  // that gate. Assign it directly, on the spoken event word.
  const assigned=elements.filter(e=>e.soundFx&&!scene.elements.find(o=>o.id===e.id)?.soundFx).length;
  let budget=maxNew-assigned;
  for(const event of events){
   if(budget<=0)break;
   if(elements.some(e=>e.soundFx?.preset===event.preset&&e.soundFx.narrationCueSec!==undefined))continue;
   const at=spokenWordTime(scene,event.wordIndex);
   if(reserved.some(r=>at<r.end+.06&&at+.4>r.start-.06))continue;
   // The subject must actually be on stage at the spoken word: a
   // host whose clip window has not opened yet (or whose entrance
   // delay is still running) makes the cue uncollectable in
   // preview/export — placed on paper, silent in the video — or
   // sounds before the subject appears. A later visible host wins.
   // Background never sounds (owner 2026-12-24): the backdrop's
   // label names the setting ("Director backdrop: rain"), so it
   // matched the narrated subject and stole the rain cue from
   // the rain object itself — probe 2026-12-24. The event sounds
   // from its object layer, never from the still background.
   const host=elements.find(e=>!e.soundFx&&!e.locked&&!e.hidden&&e.opacity!==0&&!isBackgroundLayer(e)&&!herSoundChoice(e)&&subjectVisible(e,event,sourceOwners.get(event))&&visibleAt(e,scene.duration,at));
   if(!host)continue;
   const fx=createDefaultLayerSoundFx(event.preset as never,'on-enter');
   fx.narrationCueSec=at;
   fx.volume=Math.max(.45,Math.min(fx.volume,.55));
   elements=elements.map(e=>e.id===host.id?{...e,soundFx:fx}:e);
   budget--;
  }
  // Movement/transition sound at its exact moment, matched, quiet
  // under voice. Events already placed win; total stays few (<=2).
  let placed=elements.filter(e=>e.soundFx&&!scene.elements.find(o=>o.id===e.id)?.soundFx).length;
  const hostFree=()=>elements.filter(e=>!e.soundFx&&!e.locked&&!e.hidden&&e.opacity!==0&&!herSoundChoice(e));
  // A scene that already carries a MOVEMENT cue (bridge headline
  // whoosh) gets no second movement sound stacked on it. A
  // narrated-event cue is a different sound at a different moment
  // (the spoken verb) — it must not silence the layer in/out or
  // transition sound Alisha asked for (2026-12-24); the proximity
  // guard in put() still prevents stacking on the same moment.
  let movementPlaced=elements.some(e=>e.soundFx?.enabled&&!e.hidden&&MOVEMENT_PRESETS.has(e.soundFx.preset))?1:0;
  // Composed scenes (Alisha 2026-12-24: many layers, many objects,
  // word-by-word interaction — single object + typography will not
  // do): each separate object arriving on its word is a movement
  // moment, and only the first one sounding left the rest of the
  // arrivals silent even in a 6s scene with entrances 2s apart.
  // Budget by scene length so short scenes keep one gesture sound
  // (no metronome), longer composed scenes sound each spaced
  // arrival. Distinct preset/cooldown rules below still apply, so
  // arrivals never repeat one fixed sound.
  const movementBudget=scene.duration>=5.5?3:scene.duration>=3.2?2:1;
  const put=(host:CanvasElement|undefined,preset:string|undefined,at:number,composed=false)=>{
   if(!host||!preset||placed>=movementBudget+maxNew||movementPlaced>=movementBudget)return;
   // A cue outside the carrier's clip window is never collected by
   // preview/export; placing it would also burn the movement
   // density budget on silence. Refuse without consuming anything.
   const carrier=clipWindow(host,scene.duration);
   if(at<carrier.start||at>=carrier.end)return;
   const when=offset+at;
   // Within one composed scene, object arrivals spaced >=1.2s are
   // separate word beats and may each sound; across scenes the
   // 2.2s breathing gap stands so cues never cluster at boundaries.
   const minGap=composed&&lastMovementScene===sceneIndex?1.2:2.2;
   if(when-lastMovementAt<minGap)return;
   // Never stack on a narrated-event cue at (nearly) the same
   // moment — two sounds on one beat read as one muddy sound.
   if(elements.some(e=>e.soundFx?.enabled&&e.soundFx.narrationCueSec!==undefined&&!MOVEMENT_PRESETS.has(e.soundFx.preset)&&Math.abs(e.soundFx.narrationCueSec-at)<.6))return;
   // Same preset too soon: rotate a sibling variant of the same
   // gesture family rather than leaving the movement silent.
   const SIBLING:Record<string,string>={'pro-soft-slide':'silk-whoosh','silk-whoosh':'pro-soft-slide','pro-soft-reveal':'pro-light-riser','pro-light-riser':'pro-soft-reveal','pro-fast-air':'pro-swipe-double','pro-swipe-double':'pro-fast-air','glass-pop':'pro-light-riser','pro-spin-air':'silk-whoosh'};
   let chosen=preset;
   if(when-(lastMovementPresetAt.get(chosen)??-Infinity)<7){
    const alt=SIBLING[chosen];
    if(alt&&when-(lastMovementPresetAt.get(alt)??-Infinity)>=7)chosen=alt;
    else{
     // Same-family arrivals are the normal composed case (three
     // objects all sliding in on their words): preset + sibling
     // both in cooldown left the third arrival silent, defeating
     // the composed-arrival rule. Rotate to a rested movement-air
     // family member instead of silence; only a fully cooling
     // family stays quiet, so no preset ever repeats inside 7s.
     const rested=FAMILY.find(p=>p!==chosen&&when-(lastMovementPresetAt.get(p)??-Infinity)>=7);
     if(!rested)return;
     chosen=rested;
    }
   }
   if(reserved.some(r=>at<r.end+.06&&at+.4>r.start-.06))return;
   const fx=createDefaultLayerSoundFx(chosen as never,'on-enter');
   fx.narrationCueSec=Number(at.toFixed(3));fx.volume=Math.max(.5,Math.min(fx.volume,.55));
   // Returning preset must not sound identical (Alisha
   // 2026-12-24: one fixed sound, no variation): transition /
   // entrance cues previously always played pitch 0 at default
   // brightness, so the same slide/pop returning after the 7s
   // cooldown was sample-identical. Deterministic per-scene
   // pitch/brightness, same treatment the headline cue got.
   const vHash=[...scene.caption].reduce((a,c)=>a+c.charCodeAt(0),sceneIndex*11+chosen.length);
   fx.pitchShift=[-2,-1,0,1,2][vHash%5];fx.brightness=.5+.09*(vHash%5);
   elements=elements.map(e=>e.id===host.id?{...e,soundFx:fx}:e);placed++;movementPlaced++;
   lastMovementAt=when;lastMovementScene=sceneIndex;lastMovementPresetAt.set(chosen,when);
  };
  const tPreset=transitionSfx(scene.transition);
  // Transition carrier must exist at the boundary moment; the
  // largest layer often opens seconds later and would swallow it.
  // Physical transitions (wipe/slide/zoom) win the scene's one
  // movement sound; the clean-cut tick is only a fallback when no
  // layer entrance sounds — matched movement beats a boundary tick.
  // Transition carrier is never the background either: being the
  // largest layer, the backdrop won the size sort and carried
  // every wipe/cut sound while the object stayed silent (probe
  // 2026-12-24). Background still, effect/object layers sound.
  const putTransition=()=>{if(tPreset)put(hostFree().filter(e=>!isBackgroundLayer(e)&&visibleAt(e,scene.duration,.02,true)).sort((a,b)=>b.width*b.height-a.width*a.height)[0],tPreset,.02);};
  if(scene.transition!=='cut')putTransition();
  // Entrance happens at clip start + delay, not delay alone: a
  // trimmed layer entering at 2s with 1.2s delay moves at 3.2s,
  // and its sound belongs at 3.2s, matched to the movement.
  // Background/backdrop layers never move (Alisha 2026-12-24), so
  // they never earn a movement sound either — only separate object
  // layers arriving on their word do.
  const movers=hostFree().filter(e=>movementSfx(e.animation)&&!isBackgroundLayer(e)&&(e.graphicKind||e.type==='heading'||e.type==='callout'||e.type==='vector-icon'))
   .map(e=>({e,at:entranceAt(e,scene.duration)}))
   .filter(m=>m.at<clipWindow(m.e,scene.duration).end)
   .sort((a,b)=>a.at-b.at);
  for(const mover of movers){
   if(movementPlaced>=movementBudget)break;
   const host=elements.find(e=>e.id===mover.e.id);
   if(!host||host.soundFx)continue;
   put(host,movementSfx(mover.e.animation),mover.at,true);
  }
  if(scene.transition==='cut')putTransition();
  // Layer OUT (Alisha 2026-12-24: in, out and transition all
  // silent to her ear): the largest leaving layer sounds as its
  // exit window opens. Own density budget (>=2.2s between exits,
  // preset cooldown shared with entrances, in+out pair at most
  // every 9s) so in/out alternate
  // instead of becoming a metronome; recording the exit as the
  // last movement sound keeps the next scene's boundary tick
  // from stacking on top of it. A layer that already carries a
  // movement entrance cue pairs it (enter-and-exit, same family);
  // a narrated-event cue is never replayed on the way out.
  const leaver=elements
   .filter(e=>!e.locked&&!e.hidden&&e.opacity!==0&&!isBackgroundLayer(e)&&!herSoundChoice(e)&&exitSfx(e.exitAnimation)&&(e.graphicKind||e.type==='heading'||e.type==='callout'||e.type==='vector-icon'))
   .map(e=>{const w=clipWindow(e,scene.duration);const exitDur=Math.max(.2,Math.min(e.exitDuration??.45,Math.max(.2,scene.duration*.4)));return{e,at:w.end-exitDur,span:w.end-w.start};})
   .filter(m=>m.span>.7&&m.at>entranceAt(m.e,scene.duration)+.8)
   .sort((a,b)=>b.e.width*b.e.height-a.e.width*a.e.height)[0];
  if(leaver){
   const preset=leaver.e.soundFx?.enabled&&MOVEMENT_PRESETS.has(leaver.e.soundFx.preset)?leaver.e.soundFx.preset:exitSfx(leaver.e.exitAnimation)!;
   const when=offset+leaver.at;
   const pairOnly=!!leaver.e.soundFx?.enabled;
   // Never rewrite a cue the user placed themselves; only cues
   // directed this run (or the bridge headline whoosh) may pair.
   const originalCue=scene.elements.find(o=>o.id===leaver.e.id)?.soundFx;
   const pairable=!originalCue||originalCue.preset==='silk-whoosh';
   if((!pairOnly?placed<2:pairable&&MOVEMENT_PRESETS.has(leaver.e.soundFx!.preset))
     &&when-lastExitAt>=2.2
     // In/out pair of the same layer is one gesture, not a repeat,
     // but pairing every scene clusters two cues then silence;
     // pair at most every 9s, entrances carry the scenes between.
     // The 7s preset cooldown still governs separate exits.
     &&(!pairOnly||when-lastPairAt>=9)
     &&(pairOnly||when-(lastMovementPresetAt.get(preset)??-Infinity)>=7)
     &&!reserved.some(r=>leaver.at<r.end+.06&&leaver.at+.4>r.start-.06)){
    if(pairOnly){
     elements=elements.map(e=>e.id===leaver.e.id?{...e,soundFx:{...e.soundFx!,trigger:'enter-and-exit' as const}}:e);
    }else{
     const fx=createDefaultLayerSoundFx(preset as never,'on-exit');
     fx.volume=Math.max(.5,Math.min(fx.volume,.55));
     const vHash=[...scene.caption].reduce((a,c)=>a+c.charCodeAt(0),sceneIndex*13+preset.length);
     fx.pitchShift=[-2,-1,0,1,2][vHash%5];fx.brightness=.5+.09*(vHash%5);
     elements=elements.map(e=>e.id===leaver.e.id?{...e,soundFx:fx}:e);
    }
    if(pairOnly)lastPairAt=when;
    lastExitAt=when;lastMovementAt=Math.max(lastMovementAt,when);lastMovementScene=sceneIndex;lastMovementPresetAt.set(preset,when);
   }
  }
  const scored={...scene,elements};
  reservations.push(...sceneFoleyReservations(scored,offset));
  offset+=scene.duration;
  previousCaptions=[...previousCaptions,scene.caption].slice(-2);
  return scored;
 });
}
/** Entrance moment: clip window opens, then the entrance delay runs. */
function entranceAt(element:CanvasElement,duration:number):number{
 const w=clipWindow(element,duration);
 return w.start+Math.max(0,Number.isFinite(element.delay)?element.delay!:0);
}
/**
 * On stage at time t: inside the clip window and entrance begun.
 * carrierOnly skips the entrance check for scene-level sounds
 * (transition), whose carrier only has to exist at that moment.
 */
function visibleAt(element:CanvasElement,duration:number,t:number,carrierOnly=false):boolean{
 const w=clipWindow(element,duration);
 if(t<w.start||t>=w.end)return false;
 return carrierOnly||t>=entranceAt(element,duration)-.001;
}
function subjectVisible(element:CanvasElement,event:SfxEvent,owners?:readonly string[]):boolean{
 // The legacy score still supports a visible vector/icon/image subject;
 // a narration text label alone is not the physical source.
 if(element.type==='heading'||element.type==='body'||element.type==='callout')return false;
 const text=element.semanticVisualObject?.role==='primary'
  ? [element.semanticVisualObject.subject,element.semanticVisualObject.sourceText].join(' ')
  : [element.label,element.graphicKind].join(' ');
 return (owners??[event.subject,...(event.subjects??[])]).some(owner=>sourceFoleyMatches(text,owner));
}
