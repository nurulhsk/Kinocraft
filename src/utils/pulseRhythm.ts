import type {CanvasElement} from '../types/studio';
import type {pulseDecisionPolicy} from './pulseDecisionPolicy';
export function pulseRhythm(text:string,length:number,emphasis:boolean,policy:ReturnType<typeof pulseDecisionPolicy>,ordered:CanvasElement['animation'][],previous:CanvasElement['animation']|undefined){
 const calm=/\b(?:grief|mourning|silence|quiet|peace|lonely|remember|memory)\b/i.test(text);
 const protectedMotion=policy.protectPreference(emphasis)||policy.protectedLayout;
 const duration=Math.min(emphasis?.18:calm?.38:.18,Math.max(.03,length*.35));
 const alternatives=!protectedMotion&&previous&&ordered[0]===previous&&ordered.length>1?[...ordered.slice(1),ordered[0]]:ordered;
 return {duration,ordered:alternatives};
}
