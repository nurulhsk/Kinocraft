import type { CanvasElement } from '../types/studio';
import { narrativeTokens } from './pulseNarrative';
// Conservative opposing-action grammar: exact subject/verb clauses, approved selected assets only.
export function choreographPulsePair(text:string,elements:CanvasElement[],routed:boolean):boolean {
 if(routed||elements.length!==2||/[?]|\b(?:not|never|no|may|might|could|would|if|without)\b/i.test(text))return false;
 const m=/^\s*(?:the\s+)?([\p{L}]+)\s+(grows?|expands?|increases?|shrinks?|declines?|decreases?)\s*(?:,\s*)?(?:while|whereas|but|and)\s+(?:the\s+)?([\p{L}]+)\s+(grows?|expands?|increases?|shrinks?|declines?|decreases?)\s*[.!]?\s*$/iu.exec(text);
 if(!m)return false;
 const direction=(v:string)=>/^(grow|expand|increase)/i.test(v)?1:-1;
 if(direction(m[2])===direction(m[4]))return false;
 const subject=(e:CanvasElement,s:string)=>narrativeTokens(e.label.replace(/^AssetVault · /,'')).some(w=>w===s.toLowerCase()||w+'s'===s.toLowerCase()||w===s.toLowerCase()+'s');
 if(!subject(elements[0],m[1])||!subject(elements[1],m[3]))return false;
 if(elements.some(e=>!['image','vector-icon'].includes(e.type)||!e.clipWindow||e.motionTracks?.scale?.length||!Number.isFinite(e.width)||!Number.isFinite(e.height)))return false;
 const [a,b]=elements;const start=Math.max(...elements.map(e=>e.clipWindow!.start+(e.animDuration??.24)))+.05;
 const end=Math.min(...elements.map(e=>e.clipWindow!.end));if(end-start<.8)return false;
 // Reserve the original layout footprint: growth begins smaller, decline ends smaller.
 for(const [i,e] of elements.entries()){
 const clip=e.clipWindow!,len=clip.end-clip.start;const up=direction(i===0?m[2]:m[4])===1;
 const initial=up?.82:1,final=up?1:.82;
 e.motionTracks={...e.motionTracks,scale:[{at:0,value:initial,easing:'hold'},{at:(start-clip.start)/len,value:initial,easing:'smooth'},{at:(end-.1-clip.start)/len,value:final,easing:'linear'},{at:1,value:final,easing:'linear'}]};
 }
 return true;
}
