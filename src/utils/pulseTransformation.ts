import type {CanvasElement} from '../types/studio';
import {narrativeTokens} from './pulseNarrative';
export function pulseTransformationSubjects(text:string){
 if(/[?]|\b(?:not|never|no|may|might|could|would|can|if|without)\b/i.test(text))return undefined;
 const m=/^\s*(?:the\s+|a\s+|an\s+)?([\p{L}]+)\s+(?:becomes?|turns?\s+into|transforms?\s+into|melts?\s+into|freezes?\s+into|grows?\s+into)\s+(?:the\s+|a\s+|an\s+)?([\p{L}]+)\s*[.!]?\s*$/iu.exec(text);
 if(!m)return undefined;const source=m[1].toLowerCase(),target=m[2].toLowerCase();if(source===target)return undefined;
 const tokens=narrativeTokens(text);return {source,target,sourceAt:tokens.indexOf(source),targetAt:tokens.lastIndexOf(target)};
}
export function choreographPulseTransformation(text:string,elements:CanvasElement[],routed:boolean):boolean{
 const p=pulseTransformationSubjects(text);if(!p||routed||elements.length!==2)return false;
 const [a,b]=elements;
 const matches=(e:CanvasElement,s:string)=>narrativeTokens(e.label.replace(/^AssetVault · /,'')).includes(s);
 if(!matches(a,p.source)||!matches(b,p.target)||elements.some(e=>!['image','vector-icon'].includes(e.type)||!e.clipWindow||Object.values(e.motionTracks??{}).some(k=>k.length)||!Number.isFinite(e.clipWindow.start)||!Number.isFinite(e.clipWindow.end)))return false;
 const ac=a.clipWindow!,bc=b.clipWindow!,al=ac.end-ac.start,bl=bc.end-bc.start;
 const begin=bc.start+(b.animDuration??.24),finish=begin+.45;
 if(bc.start-ac.start<(a.animDuration??.24)+.3||finish>Math.min(ac.end,bc.end)-.15||al<=0||bl<=0)return false;
 a.motionTracks={opacity:[{at:0,value:a.opacity??1,easing:'hold'},{at:(begin-ac.start)/al,value:a.opacity??1,easing:'smooth'},{at:(finish-ac.start)/al,value:0,easing:'linear'},{at:1,value:0,easing:'hold'}],scale:[{at:0,value:1,easing:'hold'},{at:(begin-ac.start)/al,value:1,easing:'smooth'},{at:(finish-ac.start)/al,value:.8,easing:'linear'}]};
 b.motionTracks={scale:[{at:0,value:.8,easing:'hold'},{at:(begin-bc.start)/bl,value:.8,easing:'smooth'},{at:(finish-bc.start)/bl,value:1,easing:'linear'},{at:1,value:1,easing:'hold'}]};
 return true;
}
