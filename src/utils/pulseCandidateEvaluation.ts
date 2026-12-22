import type {AspectRatio,LibraryAsset} from '../types/studio';
import {planPulseComposition} from './pulseComposition';
import {pulseCompatibilityBonus} from './pulseVisualCompatibility';
import {scorePulseLayout} from './pulseMultiPass';
// Compare at most four already eligible assets. Never trade a strong relevance lead for geometry.
export function choosePulseCandidate(candidates:readonly {asset:LibraryAsset;score:number}[],selected:readonly LibraryAsset[],ratio:AspectRatio,statistic:boolean):LibraryAsset|undefined {
 const best=candidates[0];if(!best)return undefined;
 let winner=best.asset, value=-Infinity;
 for(const candidate of candidates.slice(0,4)){
  if(best.score-candidate.score>3)continue;
  const layout=planPulseComposition([...selected,candidate.asset],ratio,'statement',statistic);
  const geometry=scorePulseLayout(layout,statistic);
  const score=candidate.score+Math.max(0,Math.min(4,geometry/20))+(best.score-candidate.score<=1?pulseCompatibilityBonus(candidate.asset,selected):0);
  if(score>value){winner=candidate.asset;value=score;}
 }
 return winner;
}
