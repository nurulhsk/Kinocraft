import {naturalPlacementModel} from './vectorNaturalPlacementWeights';
export type NaturalPlacementFeatures=readonly [number,number,number,number,number];
export type NaturalPlacementCandidate={x:number;y:number;width:number;height:number;features:NaturalPlacementFeatures;eligible:boolean};
export function rankNaturalPlacement(candidates:readonly NaturalPlacementCandidate[]){
 const safe=candidates.filter(c=>c.eligible&&c.features.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
 if(!safe.length)return null;
 const score=(x:NaturalPlacementCandidate)=>x.features.reduce((sum,f,i)=>sum+f*naturalPlacementModel.weights[i],0);
 const baseline=safe[0];const ranked=[...safe].sort((a,b)=>score(b)-score(a));
 const margin=ranked.length>1?score(ranked[0])-score(ranked[1]):0;
 return {chosen:ranked[0],baseline,score:score(ranked[0]),margin,modelVersion:naturalPlacementModel.version};
}
