import {planPulseEmotion} from './pulseEmotion';
import {sceneDurationSec} from './subtitles';
import type {Scene} from '../types/studio';
export interface MusicDirectionPoint {time:number;gain:number}
/** Attenuation only; smooth interpolation between scene centers. */
export function planMusicContinuity(scenes:Scene[]):MusicDirectionPoint[]{
 const cues=planPulseEmotion(scenes);let time=0;
 // Brain section gain (fear/sad lower, joy full) blended with
 // per-line intensity, smoothstepped at section borders.
 return scenes.map((s,i)=>{const d=sceneDurationSec(s);const section=s.bgmSectionGain??1;
  // Section gain arrives 0.5-1 (grief/silence low, climax full);
  // clamping at .8 flattened the story's emotional shape to a
  // barely-audible wobble. Honour the section, floor only for safety.
  const gain=Math.max(.45,Math.min(1,section*(.92+.08*cues[i].intensity)));
  const point={time:time+d/2,gain};time+=d;return point;});
}
export function musicContinuityGain(points:readonly MusicDirectionPoint[]|undefined,t:number):number{
 if(!points?.length||!Number.isFinite(t))return 1;
 let lo=0,hi=points.length-1;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(points[mid].time<t)lo=mid+1;else hi=mid;}
 const b=points[lo],a=points[Math.max(0,lo-1)];
 if(!Number.isFinite(a.gain)||!Number.isFinite(b.gain)||!Number.isFinite(a.time)||!Number.isFinite(b.time))return 1;
 const x=b.time>a.time?Math.max(0,Math.min(1,(t-a.time)/(b.time-a.time))):0;
 return Math.max(.45,Math.min(1,a.gain+(b.gain-a.gain)*x*x*(3-2*x)));
}
