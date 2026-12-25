import {physicalRelationModel} from './vectorPhysicalRelationWeights';
export type PhysicalKind='supported-by'|'on-water'|'crosses'|'connects'|'inside'|'above'|'behind'|'clear-of';
export type PhysicalFeatures=readonly [number,number,number,number,number,number];
export type PhysicalEvidence={subject:string;targets:string[];kind:PhysicalKind;features:PhysicalFeatures};
export type RelationCandidate<T>={value:T;evidence:PhysicalEvidence};
export function relationEligible(e:PhysicalEvidence){
 const [contact,coverage,continuity,scale,clearance,cue]=e.features;
 if(!e.subject||!e.targets.length||e.targets.includes(e.subject)||!e.features.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||scale<.45||clearance<.45||cue<.15)return false;
 switch(e.kind){
 case 'supported-by':return contact===1&&coverage>=.85&&continuity>=.8;
 case 'on-water':return contact===1&&coverage>=.75&&continuity>=.8;
 case 'crosses':return contact===1&&coverage>=.56&&continuity===1&&e.targets.length>=2;
 case 'connects':return contact===1&&continuity===1&&e.targets.length>=2;
 case 'inside':return coverage>=.99&&continuity>=.95;
 case 'above':case 'behind':return contact===1&&coverage>=.9;
 case 'clear-of':return clearance>=.9;
 }
}
export const relationScore=(f:PhysicalFeatures)=>f.reduce((s,n,i)=>s+n*physicalRelationModel.weights[i],0);
export const uniformRelationScore=(f:PhysicalFeatures)=>f.reduce((s,n)=>s+n,0);
/** Learned ranking is advisory, because equal weighting tied the frozen independent
 * synthetic holdout. Geometry excludes impossible candidates first. */
export function rankPhysicalRelations<T>(candidates:readonly RelationCandidate<T>[]){
 const safe=candidates.filter(c=>relationEligible(c.evidence));
 if(!safe.length)return null;
 const learned=[...safe].sort((a,b)=>relationScore(b.evidence.features)-relationScore(a.evidence.features));
 const baseline=[...safe].sort((a,b)=>uniformRelationScore(b.evidence.features)-uniformRelationScore(a.evidence.features))[0];
 const margin=learned.length>1?relationScore(learned[0].evidence.features)-relationScore(learned[1].evidence.features):0;
 const selected=margin>=.02?learned[0]:baseline;
 return {selected,baseline,margin,modelVersion:physicalRelationModel.version,usedLearned:margin>=.02,eligibleCount:safe.length};
}
