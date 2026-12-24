import type { CanvasElement } from '../types/studio';
import type { MotionTracks } from './motionComposer';
import type { NarrativeRelation } from './pulseNarrative';
import type { VisualRect } from './pulseComposition';

// Native motion only. Never changes clip windows or speech timestamps.
export function pulseEntranceOrder(type:CanvasElement['type'], rect:VisualRect, relation:NarrativeRelation, text:string, emphasis:boolean):CanvasElement['animation'][] {
 const [x,y,w,h]=rect, cx=x+w/2, cy=y+h/2;
 const inward:CanvasElement['animation']=cx<45?'slide-right':cx>55?'slide-left':cy<40?'slide-down':'slide-up';
 const direction:CanvasElement['animation'][]= /\b(?:rise|rises|rising|increase|grow|grows|growth)\b/i.test(text)?['slide-up']: /\b(?:fall|falls|falling|decline|declines|declining|decrease|decreases|drop)\b/i.test(text)?['slide-down']:[];
 const semantic:CanvasElement['animation'][]=relation==='contrast'?[inward]:direction;
 const reflective=/\b(?:grief|mourning|silence|quiet|peace|lonely|remember|memory)\b/i.test(text);
 if(reflective&&!emphasis&&!semantic.length)return [...new Set<CanvasElement['animation']>(['zoom-in',inward,'slide-up','slide-left','slide-right'])];
 const base:CanvasElement['animation'][]=type==='image'?['zoom-in',inward,'slide-up','slide-left','slide-right']:type==='pattern-visual'?[inward,'slide-up','zoom-in','slide-left','slide-right']:emphasis?['pop',inward,'zoom-in','slide-up','slide-left','slide-right']:[inward,'zoom-in','slide-up','slide-left','slide-right','pop'];
 return [...new Set([...semantic,...base])];
}
export function pulseMeaningTracks(text:string, count:number, length:number, entrance:number, tracks:MotionTracks):MotionTracks {
 // Do not compete with vocal accents or crowd multi-asset compositions.
 if(count!==1||length<2||tracks.scale?.length)return tracks;
 const up=/\b(?:grow|grows|growing|growth|expand|expands|expanding|increase|increases|increasing)\b/i.test(text);
 const down=/\b(?:shrink|shrinks|shrinking|decline|declines|declining|decrease|decreases|decreasing)\b/i.test(text);
 if(up===down)return tracks;
 const at=Math.min(.5,(entrance+.1)/length);
 // The return leg is 'smooth', not 'linear': growth lands on the
 // peak at rest (smoothstep zero slope), so a linear return
 // teleported scale velocity from ~0 to full shrink speed in one
 // frame — measured step out of the peak 253x the step into it —
 // and was still shrinking at that full speed when the scene cut.
 // Smoothstep departs and lands at rest, same peak and timing.
 return {...tracks,scale:[{at:0,value:1,easing:'hold'},{at,value:1,easing:'smooth'},{at:.85,value:up?1.035:.965,easing:'smooth'},{at:1,value:1,easing:'linear'}]};
}
export function canCarryPulseVisual(previous:CanvasElement|undefined, current:CanvasElement, previousDuration:number, sameBackground:boolean):boolean {
 if(!previous||!sameBackground||current.clipWindow?.start!==0||previous.clipWindow?.end!==previousDuration||previous.exitAnimation!=='none')return false;
 if(previous.label!==current.label||previous.type!==current.type||previous.imageUrl!==current.imageUrl||previous.lucideIconName!==current.lucideIconName||previous.patternKind!==current.patternKind||previous.graphicShapeKind!==current.graphicShapeKind)return false;
 return (['x','y','width','height','opacity','rotation','color'] as const).every(k=>previous[k]===current[k])&&(['x','y','scale','rotation','opacity'] as const).every(k=>{const keys=previous.motionTracks?.[k];return !keys?.length||keys.at(-1)?.value===(k==='scale'||k==='opacity'?1:0);});
}
