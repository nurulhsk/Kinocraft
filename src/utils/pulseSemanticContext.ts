import { pulseKnowledge, resolvePulseConcept } from './pulseKnowledge';

// Keep token offsets compatible with the layer director's narration timing.
export function semanticTokens(text:string):string[] {
 return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}
const boundaries = new Set(['but','however','whereas','although','because','therefore','then','কিন্তু','কারণ','তারপর','लेकिन','क्योंकि','फिर']);
export function semanticBounds(tokens:readonly string[],at:number,focusFrom=0):[number,number] {
 let lo=0,hi=tokens.length;
 if(focusFrom>0&&focusFrom<hi){if(at<focusFrom)hi=focusFrom;else lo=focusFrom;}
 for(let i=at-1;i>=lo;i--)if(boundaries.has(tokens[i])){lo=i+1;break;}
 for(let i=at+1;i<hi;i++)if(boundaries.has(tokens[i])){hi=i;break;}
 return [lo,hi];
}
export function contextualConcept(tokens:readonly string[],at:number,focusFrom=0) {
 const bounds=semanticBounds(tokens,at,focusFrom);
 const match=resolvePulseConcept(tokens,at,bounds);
 // Do not fall back to literal assets for unresolved ambiguous senses.
 const candidates=pulseKnowledge.filter(c=>c.aliases.some(a=>{const parts=a.split(' ');return at+parts.length<=bounds[1]&&tokens.slice(at,at+parts.length).join(' ')===a;}));
 return {match,ambiguous:!match&&candidates.length>1};
}
