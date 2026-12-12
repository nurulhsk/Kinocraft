import type { NarrativeRelation } from './pulseNarrative';
import type { CanvasElement } from '../types/studio';
// Shared scene constraints. Semantic motion outranks variety and learned preferences.
export function pulseDecisionPolicy(text:string, relation:NarrativeRelation, routed:boolean, listLike:boolean) {
 const directional=/\b(?:rise|rises|rising|increase|increases|increasing|grow|grows|growing|growth|expand|expands|expanding|fall|falls|falling|decline|declines|declining|decrease|decreases|decreasing|drop|shrink|shrinks|shrinking)\b/i.test(text);
 const reflective=/\b(?:grief|mourning|silence|quiet|peace|lonely|remember|memory)\b/i.test(text);
 const protectedLayout=routed||listLike||relation!=='statement';
 return {protectedLayout, allowCamera:!routed&&!listLike, allowCarry:!routed&&relation==='continuation',
  protectPreference:(emphasis:boolean)=>routed||emphasis||relation!=='statement'||directional||reflective,
  preserveFirstEntrance:!routed&&(directional||relation==='contrast'),
  allowMeaningTracks:!routed};
}
export function policyEntranceHistory(policy:ReturnType<typeof pulseDecisionPolicy>, used:CanvasElement['animation'][]):CanvasElement['animation'][] {
 return policy.preserveFirstEntrance?[]:used;
}
