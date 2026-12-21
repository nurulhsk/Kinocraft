import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupVectorPaths,type GroupPath} from './vectorGroup';
import {stageVectorGroupTransform,currentVectorGroupDraft,type GroupTransformFields} from './vectorGroupTransformDraft';
const box=(name:string,x:number,fill:string):GroupPath=>({name,fill,stroke:'none',width:0,closed:true,
 nodes:[{x,y:200},{x:x+200,y:200},{x:x+200,y:400},{x,y:400}]});
const settings:GroupTransformFields={kind:'rotate',x:'0',y:'0',angle:'90',percent:'100',pivot:'custom',pivotX:'500',pivotY:'500'};
const fixture=()=>groupVectorPaths({title:'Fixture',paths:[
 {...box('Mask',200,'none'),contours:[[{x:250,y:250},{x:300,y:250},{x:300,y:300},{x:250,y:300}]]},
 box('Body',100,'#aa7744'),box('Unrelated',650,'#aabbcc'),
],clips:[{source:0,target:1,rule:'evenodd'}]},[0,1],'clip-pair','Mask + shape');
test('custom pivot stages real linked compound geometry without changing source or unrelated paths',()=>{
 const source=fixture(),original=structuredClone(source);
 const staged=stageVectorGroupTransform(source,'clip-pair',settings);assert.ok(staged.ok);
 const candidate=currentVectorGroupDraft(staged.draft,source,'clip-pair',settings);assert.ok(candidate);
 const n=candidate.paths[0].nodes[0],c=candidate.paths[0].contours?.[0][0];assert.ok(c);
 assert.ok(Math.abs(n.x-800)<1e-8&&Math.abs(n.y-200)<1e-8);
 assert.ok(Math.abs(c.x-750)<1e-8&&Math.abs(c.y-250)<1e-8);
 assert.deepEqual(candidate.clips,source.clips);assert.equal(candidate.paths[2],source.paths[2]);
 assert.deepEqual(source,original);
 assert.equal(currentVectorGroupDraft(staged.draft,{...source},'clip-pair',settings),undefined);
 assert.equal(currentVectorGroupDraft(staged.draft,source,'clip-pair',{...settings,angle:'45'}),undefined);
});
test('invalid pivot, no-op, incomplete clip group and locked paths cannot stage',()=>{
 const source=fixture();
 for(const v of ['','1001','NaN','-5'])assert.equal(stageVectorGroupTransform(source,'clip-pair',{...settings,pivotX:v}).ok,false);
 assert.equal(stageVectorGroupTransform(source,'clip-pair',{...settings,angle:'360'}).ok,false);
 const truncated=groupVectorPaths({...source,groups:undefined},[0,2],'clip-pair','Incomplete');
 assert.equal(stageVectorGroupTransform(truncated,'clip-pair',settings).ok,false);
 const locked={...source,paths:source.paths.map((p,i)=>i===1?{...p,locked:true}:p)};
 assert.equal(stageVectorGroupTransform(locked,'clip-pair',settings).ok,false);
});
