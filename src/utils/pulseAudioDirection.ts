import {requestsPulseSilence} from './pulseSilence';
import type { Scene, CanvasElement } from '../types/studio';
import { autoScoreSceneFoley, sceneFoleyReservations, type FoleyReservation } from './kinetiFoley';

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
export function directPulseAudio(scenes: readonly Scene[]): Scene[] {
 let offset=0;
 let reservations:FoleyReservation[]=[];
 return scenes.map(scene=>{
  reservations=reservations.filter(r=>r.end>=offset-.06);
  const maxNew=pulseFoleyBudget(scene);
  const reserved=reservations.map(r=>({start:r.start-offset,end:r.end-offset}));
  const scored=maxNew?{...scene,elements:autoScoreSceneFoley(scene,false,{reserved,maxNew,allowCue:(element,preset)=>pulseFoleyNecessary(scene.caption,element,preset)})}:scene;
  reservations.push(...sceneFoleyReservations(scored,offset));
  offset+=scene.duration;
  return scored;
 });
}
