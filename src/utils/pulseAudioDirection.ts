import {requestsPulseSilence} from './pulseSilence';
import type { Scene, CanvasElement } from '../types/studio';
import { autoScoreSceneFoley, createDefaultLayerSoundFx, sceneFoleyReservations, type FoleyReservation } from './kinetiFoley';
import { detectSfxEvents, movementSfx, spokenWordTime, transitionSfx, type SfxEvent } from './pulseSfxDirection';
import { clipWindow } from './layerClips';

/** Require a matching narrated physical event, not merely an animated graphic. */
export function pulseFoleyNecessary(text:string, element:CanvasElement, preset:string, previousCaption:string|string[]=''):boolean {
 if (element.hidden || element.locked || element.opacity===0 || element.soundFx) return false;
 return detectSfxEvents(text,previousCaption).some(e=>e.preset===preset);
}
/** Conservative narrative budget; never mute existing cues or change music/mix settings. */
export function pulseFoleyBudget(scene: Pick<Scene,'caption'|'duration'>): number {
 const text=scene.caption.trim();
 if (!Number.isFinite(scene.duration)||scene.duration<=0||!text) return 0;
 if (requestsPulseSilence(text)) return 0;
 if (/\b(?:in silence|a moment of silence|silent tribute|mourning|grief|quiet reflection)\b/i.test(text)) return 0;
 return scene.duration>=4 && /\b(?:impact|collision|explosion|machinery|assembly|rapid movement)\b/i.test(text) && !/\b(?:no|not|never|without|might|could)\b|\?/i.test(text) ? 2 : 1;
}
export function directPulseAudio(scenes: readonly Scene[]): Scene[] {
 let offset=0;
 let reservations:FoleyReservation[]=[];
 // Movement/transition sound is seasoning, not a metronome: a blind
 // 80s explainer probe placed 37 effects (27.8/min, one slide sound
 // 15 times) and drowned the real narrated events. Professional
 // density: one movement-family sound per scene at most, >=6s
 // between any two, >=14s before the same preset repeats. Narrated
 // events are exempt — the story asked for those.
 let lastMovementAt=-Infinity;
 let previousCaptions:string[]=[];
 const lastMovementPresetAt=new Map<string,number>();
 return scenes.map(scene=>{
  reservations=reservations.filter(r=>r.end>=offset-.06);
  const maxNew=pulseFoleyBudget(scene);
  const events=maxNew?detectSfxEvents(scene.caption,previousCaptions).slice(0,maxNew):[];
  if(!maxNew){reservations.push(...sceneFoleyReservations(scene,offset));offset+=scene.duration;previousCaptions=[...previousCaptions,scene.caption].slice(-2);return scene;}
  const reserved=reservations.map(r=>({start:r.start-offset,end:r.end-offset}));
  const cueFor=(preset:string)=>{const e=events.find(x=>x.preset===preset);return e?spokenWordTime(scene,e.wordIndex):undefined;};
  let elements=autoScoreSceneFoley(scene,false,{reserved,maxNew,allowCue:(element,preset)=>pulseFoleyNecessary(scene.caption,element,preset,previousCaptions),cueTime:cueFor});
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
   const host=elements.find(e=>!e.soundFx&&!e.locked&&!e.hidden&&e.opacity!==0&&subjectVisible(e,event)&&visibleAt(e,scene.duration,at));
   if(!host)continue;
   const fx=createDefaultLayerSoundFx(event.preset as never,'on-enter');
   fx.narrationCueSec=at;
   fx.volume=Math.min(fx.volume,.35);
   elements=elements.map(e=>e.id===host.id?{...e,soundFx:fx}:e);
   budget--;
  }
  // Movement/transition sound at its exact moment, matched, quiet
  // under voice. Events already placed win; total stays few (<=2).
  let placed=elements.filter(e=>e.soundFx&&!scene.elements.find(o=>o.id===e.id)?.soundFx).length;
  const hostFree=()=>elements.filter(e=>!e.soundFx&&!e.locked&&!e.hidden&&e.opacity!==0);
  let movementPlaced=0;
  const put=(host:CanvasElement|undefined,preset:string|undefined,at:number)=>{
   if(!host||!preset||placed>=2||movementPlaced>=1)return;
   // A cue outside the carrier's clip window is never collected by
   // preview/export; placing it would also burn the movement
   // density budget on silence. Refuse without consuming anything.
   const carrier=clipWindow(host,scene.duration);
   if(at<carrier.start||at>=carrier.end)return;
   const when=offset+at;
   if(when-lastMovementAt<6)return;
   if(when-(lastMovementPresetAt.get(preset)??-Infinity)<14)return;
   if(reserved.some(r=>at<r.end+.06&&at+.4>r.start-.06))return;
   const fx=createDefaultLayerSoundFx(preset as never,'on-enter');
   fx.narrationCueSec=Number(at.toFixed(3));fx.volume=Math.min(fx.volume,.22);
   elements=elements.map(e=>e.id===host.id?{...e,soundFx:fx}:e);placed++;movementPlaced++;
   lastMovementAt=when;lastMovementPresetAt.set(preset,when);
  };
  const tPreset=transitionSfx(scene.transition);
  // Transition carrier must exist at the boundary moment; the
  // largest layer often opens seconds later and would swallow it.
  if(tPreset)put(hostFree().filter(e=>visibleAt(e,scene.duration,.02,true)).sort((a,b)=>b.width*b.height-a.width*a.height)[0],tPreset,.02);
  // Entrance happens at clip start + delay, not delay alone: a
  // trimmed layer entering at 2s with 1.2s delay moves at 3.2s,
  // and its sound belongs at 3.2s, matched to the movement.
  const mover=hostFree().filter(e=>movementSfx(e.animation)&&(e.graphicKind||e.type==='heading'||e.type==='callout'||e.type==='vector-icon'))
   .map(e=>({e,at:entranceAt(e,scene.duration)}))
   .filter(m=>m.at<clipWindow(m.e,scene.duration).end)
   .sort((a,b)=>a.at-b.at)[0];
  if(mover)put(mover.e,movementSfx(mover.e.animation),mover.at);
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
function subjectVisible(element:CanvasElement,event:SfxEvent):boolean{
 const text=`${element.label??''} ${element.text??''} ${element.graphicKind??''}`.toLowerCase();
 // Word-boundary stem match: "Waves"/"Coins" hero type hosts its
 // event, but "training" must not host a train. Any synonym the
 // narration used may host it — a Ferry on stage hosts the ship
 // horn it sounded, a Gate hosts its own creak; requiring the
 // rule's canonical subject left those events silent on paper.
 return (event.subjects??[event.subject]).some(subject=>{
  const stem=subject.replace(/s$/,'');
  return new RegExp(`\\b${stem}s?\\b`).test(text);
 });
}
