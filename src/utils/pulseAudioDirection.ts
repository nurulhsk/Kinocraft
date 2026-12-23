import {requestsPulseSilence} from './pulseSilence';
import type { Scene, CanvasElement, LayerSfxPreset } from '../types/studio';
import { autoScoreSceneFoley, createDefaultLayerSoundFx, sceneFoleyReservations, type FoleyReservation } from './kinetiFoley';

/** Require a matching narrated physical event, not merely an animated graphic. */
export function pulseFoleyNecessary(text:string, element:CanvasElement, preset:string):boolean {
 if (/\b(?:no|not|never|without|might|could|perhaps|imagine|hypothetical)\b|\?/i.test(text)) return false;
 if (element.hidden || element.locked || element.opacity===0 || element.soundFx) return false;
 const events:Record<string,RegExp>={
  'pro-train-roll': /\btrain\s+(?:moves|rolls|passes|arrives|departs)\b/i,
  'pro-truck-pass': /\b(?:truck|lorry)\s+(?:moves|passes|drives|arrives)\b/i,
  'pro-rain-patter': /\brain\s+(?:falls|pours|patters|starts)\b/i,
  'pro-water-flow': /\b(?:water|river)\s+(?:flows|rushes|pours)\b/i,
  'pro-water-drop': /\b(?:water|rain)\s+(?:drips|drops|splashes)\b/i,
  'pro-leaf-rustle': /\b(?:leaves|foliage)\s+rustle(?:s|d)?\b/i,
  'pro-rocket-ignition': /\brocket\s+(?:ignites|launches|lifts off)\b/i,
  'pro-gear-turn': /\b(?:gear|gears|motor)\s+(?:turns?|spins?|starts?)\b/i,
  'pro-turbine-spin': /\bturbine\s+(?:spins|turns|starts)\b/i,
  'pro-heartbeat': /\bheart\s+(?:beats|pounds|races)\b/i,
  'pro-coin-drop': /\bcoins?\s+(?:falls?|drops?|clatters?)\b/i,
  'pro-conveyor': /\b(?:conveyor|machinery)\s+(?:moves|runs|starts)\b/i,
  'pro-robot-servo': /\brobot\s+(?:moves|turns|rotates)\b/i,
 };
 return events[preset]?.test(text)??false;
}
/** Conservative narrative budget; never mute existing cues or change music/mix settings. */
export function pulseFoleyBudget(scene: Pick<Scene,'caption'|'duration'>): number {
 const text=scene.caption.trim();
 if (!Number.isFinite(scene.duration)||scene.duration<=0||!text) return 0;
 if (requestsPulseSilence(text)) return 0;
 if (/\b(?:in silence|a moment of silence|silent tribute|mourning|grief|quiet reflection)\b/i.test(text)) return 0;
 return scene.duration>=4 && /\b(?:impact|collision|explosion|machinery|assembly|rapid movement)\b/i.test(text) && !/\b(?:no|not|never|without|might|could)\b|\?/i.test(text) ? 2 : 1;
}
/** The narrated physical event in this caption, if any (preset to hear). */
export function pulseFoleyEventPreset(text:string):LayerSfxPreset|undefined{
 const probe={hidden:false,locked:false,opacity:1} as CanvasElement;
 const presets:LayerSfxPreset[]=['pro-train-roll','pro-truck-pass','pro-rain-patter','pro-water-flow','pro-water-drop','pro-leaf-rustle','pro-rocket-ignition','pro-gear-turn','pro-turbine-spin','pro-heartbeat','pro-coin-drop','pro-conveyor','pro-robot-servo'];
 return presets.find(p=>pulseFoleyNecessary(text,probe,p));
}
export function directPulseAudio(scenes: readonly Scene[]): Scene[] {
 let offset=0;
 let reservations:FoleyReservation[]=[];
 return scenes.map(scene=>{
  reservations=reservations.filter(r=>r.end>=offset-.06);
  const maxNew=pulseFoleyBudget(scene);
  const reserved=reservations.map(r=>({start:r.start-offset,end:r.end-offset}));
  let scored=maxNew?{...scene,elements:autoScoreSceneFoley(scene,false,{reserved,maxNew,allowCue:(element,preset)=>pulseFoleyNecessary(scene.caption,element,preset)})}:scene;
  // Audible-contribution fix (audit 2026-12-23): autoScore only cues a
  // layer whose recommended preset matches the narrated event, but the
  // final visible layers are full-bleed illustrations (recommended
  // 'pro-soft-reveal') and the matching AssetVault icon is hidden by
  // then — so "rain falls" / "river flows" scored silence. When the
  // narration clearly sounds an event and nothing was cued, put that
  // preset on the largest visible unlocked layer (the hero), ducked
  // under speech. No event -> still silence; budget/reservations kept.
  const eventPreset=maxNew?pulseFoleyEventPreset(scene.caption):undefined;
  if(eventPreset&&!scored.elements.some(e=>!e.hidden&&e.soundFx?.enabled)){
   // Only a scene visual (full-bleed illustration) or a layer whose
   // label names the event subject may carry the cue — never a
   // mismatched icon (a train icon must not sound a rocket launch).
   const subject=eventPreset.replace(/^pro-|-(roll|pass|patter|flow|drop|rustle|ignition|turn|spin|beat|servo)$/g,'');
   const hero=scored.elements.filter(e=>!e.hidden&&!e.locked&&!e.soundFx
     &&(e.fullBleed||e.label.toLowerCase().includes(subject)))
    .sort((a,b)=>b.width*b.height-a.width*a.height||a.zIndex-b.zIndex)[0];
   if(hero){
    const fx=createDefaultLayerSoundFx(eventPreset,'on-enter');
    fx.volume=Math.min(fx.volume,scene.caption?.trim()?.35:.55);
    scored={...scored,elements:scored.elements.map(e=>e.id===hero.id?{...e,soundFx:fx}:e)};
   }
  }
  reservations.push(...sceneFoleyReservations(scored,offset));
  offset+=scene.duration;
  return scored;
 });
}
