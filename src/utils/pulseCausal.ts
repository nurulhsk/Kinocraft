import type { CanvasElement } from '../types/studio';
import { narrativeTokens } from './pulseNarrative';
// Narrow explicit causal grammar; no inference of causality from mere conjunction.
export function pulseCausalSubjects(text:string){
 if(/[?]|\b(?:not|never|no|may|might|could|would|can|if|without)\b/i.test(text))return undefined;
 const m=/^\s*(?:the\s+)?(?:heavy\s+)?([\p{L}]+)\s+(?:causes?|triggers?|leads?\s+to|results?\s+in)\s+(?:the\s+)?([\p{L}]+)\s*[.!]?\s*$/iu.exec(text);
 if(!m||m[1].toLowerCase()===m[2].toLowerCase())return undefined;
 const tokens=narrativeTokens(text);return {cause:m[1].toLowerCase(),effect:m[2].toLowerCase(),causeAt:tokens.indexOf(m[1].toLowerCase()),effectAt:tokens.lastIndexOf(m[2].toLowerCase())};
}
export function choreographPulseCause(text:string,elements:CanvasElement[],routed:boolean):boolean{
 const pair=pulseCausalSubjects(text);if(!pair||routed||elements.length!==2)return false;
 const [a,b]=elements;
 const matches=(e:CanvasElement,s:string)=>narrativeTokens(e.label.replace(/^AssetVault · /,'')).some(w=>w===s||w+'s'===s||w===s+'s');
 if(!matches(a,pair.cause)||!matches(b,pair.effect)||elements.some(e=>!['image','vector-icon'].includes(e.type)||!e.clipWindow||e.motionTracks?.scale?.length||!Number.isFinite(e.clipWindow.start)||!Number.isFinite(e.clipWindow.end)))return false;
 const ac=a.clipWindow!,bc=b.clipWindow!;
 const begin=ac.start+(a.animDuration??.24)+.05, trigger=bc.start;
 const response=trigger+(b.animDuration??.24)+.05, end=Math.min(ac.end,bc.end)-.15;
 if(trigger-begin<.35||end-response<.45)return false;
 const al=ac.end-ac.start,bl=bc.end-bc.start;
 a.motionTracks={...a.motionTracks,scale:[{at:0,value:.88,easing:'hold'},{at:(begin-ac.start)/al,value:.88,easing:'smooth'},{at:(trigger-ac.start)/al,value:1,easing:'linear'},{at:1,value:1,easing:'linear'}]};
 b.motionTracks={...b.motionTracks,scale:[{at:0,value:.78,easing:'hold'},{at:(response-bc.start)/bl,value:.78,easing:'smooth'},{at:(end-bc.start)/bl,value:1,easing:'linear'},{at:1,value:1,easing:'linear'}]};
 return true;
}
