import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rankPhysicalRelations,relationEligible,relationScore,uniformRelationScore,type PhysicalEvidence,type PhysicalFeatures} from './vectorPhysicalRelations';
import {chooseBridgeSpan} from './vectorBridgeGeometry';
import {physicalRelationModel} from './vectorPhysicalRelationWeights';
test('frozen independent synthetic relationship preferences are not training data',()=>{
 const bytes=readFileSync(new URL('../../model/physical-relation-independent-holdout-v6.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'0d34fbe46436fe1b5735b7783da21424be8772e26a33bd8bb430e114eae46167');
 const rows=JSON.parse(bytes.toString()).holdout as {group:string;a:PhysicalFeatures;b:PhysicalFeatures;prefer:'a'|'b'}[];
 const training=JSON.parse(readFileSync(new URL('../../model/physical-relation-training-v6.json',import.meta.url),'utf8'));
 assert.ok(rows.every(r=>![...training.train,...training.validation].some(t=>t.group===r.group)));
 const hits=(fn:(x:PhysicalFeatures)=>number)=>rows.filter(r=>(fn(r.a)>=fn(r.b)?'a':'b')===r.prefer).length;
 assert.equal(hits(relationScore),24);assert.equal(hits(uniformRelationScore),24);assert.equal(hits(x=>x[0]+x[1]+x[2]),15);
 assert.equal(physicalRelationModel.version,6);
});
test('hard safety precedes scoring for diverse relationships; impossible high-score candidate abstains',()=>{
 const good:PhysicalEvidence={subject:'bench',targets:['sidewalk'],kind:'supported-by',features:[1,1,1,.8,.9,.8]};
 const floating:PhysicalEvidence={...good,features:[.5,.99,1,1,1,1]};
 assert.equal(rankPhysicalRelations([{value:'floating',evidence:floating}]),null);
 assert.equal(rankPhysicalRelations([{value:'good',evidence:good},{value:'floating',evidence:floating}])?.selected.value,'good');
 for(const [kind,targets,features] of [
 ['on-water',['harbor'],[1,.4,1,1,1,1]],['inside',['shelf'],[1,.75,1,1,1,1]],['above',['street'],[.6,1,1,1,1,1]],['connects',['one bank'],[1,1,1,1,1,1]],['clear-of',['post'],[1,1,1,1,.6,1]]
 ] as const)assert.equal(relationEligible({subject:'object',targets:[...targets],kind,features}),false);
});
test('continuous river or road crossing needs distinct connected support, not a few coincidental pixels',()=>{
 const mask=(x:number,y:number)=>x<.41?{role:'land',id:'west'}:x>.59?{role:'land',id:'east'}:{role:'river',id:'water'};
 const span=chooseBridgeSpan(mask,'center');assert.ok(span);assert.ok(span.coverage>=.56);assert.equal(span.leftBank,'west');assert.equal(span.rightBank,'east');
 assert.equal(chooseBridgeSpan((x,y)=>{const p=mask(x,y);return p.role==='land'?{...p,id:'same'}:p},'center'),null);
 assert.equal(chooseBridgeSpan((x,y)=>x>.495&&x<.505?{role:'river',id:'thin'}:{role:'land',id:x<.5?'west':'east'},'center'),null);
});
