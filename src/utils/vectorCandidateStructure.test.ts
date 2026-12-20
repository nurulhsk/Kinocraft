import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorPath} from './vectorForge';
import {summarizeVectorCandidate} from './vectorCandidateStructure';
const triangle:VectorPath={name:'Body',nodes:[{x:100,y:100},{x:400,y:100},{x:400,y:400}],
 closed:true,fill:'#1166aa',stroke:'none',width:0};
const gradient={from:'#112233',to:'#aabbcc',angle:33};

test('summarizes separate editable paths, linked contours, native gradients and hidden clip source accurately',()=>{
 const graphic={title:'Fixture',paths:[
  {...triangle,fillRule:'evenodd' as const,contours:[triangle.nodes],gradient},
  {...triangle,name:'Stroke',closed:false,fill:'none',stroke:'#123456',width:8},
  {...triangle,name:'Mask',fill:'none'},
  {...triangle,name:'Disabled paint',fill:'none',paintStack:[{kind:'gradient' as const,gradient,enabled:false as const}]},
 ],clips:[{target:0,source:2}]};
 const snapshot=JSON.stringify(graphic);
 const out=summarizeVectorCandidate(graphic);
 assert.deepEqual(out.parts.map(({name,painted,clipSource,clipped})=>({name,painted,clipSource,clipped})),[
  {name:'Body',painted:true,clipSource:false,clipped:true},
  {name:'Stroke',painted:true,clipSource:false,clipped:false},
  {name:'Mask',painted:false,clipSource:true,clipped:false},
  {name:'Disabled paint',painted:false,clipSource:false,clipped:false},
 ]);
 assert.equal(out.paths,4);
 assert.equal(out.paintedPaths,2);
 assert.equal(out.openPaths,1);
 assert.equal(out.compoundPaths,1);
 assert.equal(out.gradients,2);
 assert.equal(out.anchorCount,15);
 assert.equal(out.clipLinks,1);
 assert.equal(JSON.stringify(graphic),snapshot);
});
test('transparent path remains editable and metadata is not copied into the summary',()=>{
 const out=summarizeVectorCandidate({title:'Private brief data',description:'Private description',paths:[{...triangle,appearance:{opacity:0}}]});
 assert.equal(out.paths,1);assert.equal(out.paintedPaths,0);
 assert.doesNotMatch(JSON.stringify(out),/Private/);
});
