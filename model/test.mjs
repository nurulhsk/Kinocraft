import assert from 'node:assert/strict';
import fs from 'node:fs';
import {predict,baselinePredict} from './editorialRanker.mjs';
import MODEL from './editorialWeights.mjs';
import PROMOTION from './editorialPromotion.mjs';
const input='The stall sold 12 baskets on Monday, 18 on Tuesday and 9 on Wednesday.';
const a=predict(input,{},6); const b=predict(input,{next:'Explicit map title, future narration'},6);
assert.deepEqual(a,b,'Future script must not leak into current editorial decisions');
assert.deepEqual(a,predict(input,{},6),'Deterministic inference');
assert.equal(a.route.label,'data');
assert.equal(predict(input,{availableRoutes:['documentary']},6).route.label,'documentary');
assert.equal(predict(input,{availableRoutes:['documentary']},6).route.confidence,a.route.ranked.find(r=>r.label==='documentary').confidence,'Filtering may not inflate confidence');
assert.equal(predict(input,{availableRoutes:[]},6).route.label,null);
assert.equal(predict(input,{availableRoutes:[]},6).route.accepted,false);
assert.equal(predict('𓀀𓀁𓀂',{},6).unknown,true);
assert.equal(predict('𓀀𓀁𓀂',{},6).route.accepted,false);
assert.equal(predict('',{},6).unknown,true);
assert.equal(a.motion.accepted,false,'Learned motion remains advisory: independent promotion did not pass');
assert.equal(PROMOTION.version,MODEL.version);
for(const axis of ['route','motion','pace'])assert.equal(a[axis].accepted,a[axis].candidateAccepted&&PROMOTION.enabled[axis]);
assert.equal(baselinePredict('Do not draw a falling plane; the sentence is about fear, not an accident.',{},6).route.label,'abstract');
assert.equal(MODEL.axes.route.weights.length,8);
assert.equal(MODEL.axes.motion.weights.length,8);
assert.equal(MODEL.axes.pace.weights.length,3);
for(const axis of ['route','motion','pace'])assert.ok(Math.abs(a[axis].ranked.reduce((x,y)=>x+y.confidence,0)-1)<1e-12);
const rows=fs.readFileSync(new URL('./dataset.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse);
const stats={};
for(const split of ['validation','test']) {
 const r=rows.filter(x=>x.split===split);stats[split]={n:r.length,unknown:0,route:{accepted:0,correct:0},motion:{accepted:0,correct:0},pace:{accepted:0,correct:0}};
 for(const x of r){const p=predict(x.text,x,x.duration);stats[split].unknown+=p.unknown;for(const axis of ['route','motion','pace']){if(p[axis].accepted){stats[split][axis].accepted++;stats[split][axis].correct+=p[axis].label===x.labels[axis];}}}
}
fs.writeFileSync(new URL('./runtime-gate-evaluation.json',import.meta.url),JSON.stringify(stats,null,2)+'\n');
console.log('Runtime gates passed; post-fit conservative acceptance results:',JSON.stringify(stats));
