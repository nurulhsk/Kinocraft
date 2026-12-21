import assert from 'node:assert/strict';
import test from 'node:test';
import {type VectorPath,validateVectorGraphic} from './vectorForge';
import {insertVectorAnchorAtPercent} from './vectorPreciseSegment';
const curve:VectorPath={name:'Asymmetric cubic',pathId:'asymmetric',closed:false,fill:'none',stroke:'#443355',width:6,
 nodes:[{x:100,y:100,out:[100,100]},{x:900,y:100,in:[100,100]}], strokeStyle:{dash:[10,5]}};
test('true distance keeps one cubic path with the original stroke and native identity',()=>{
 const half=insertVectorAnchorAtPercent(curve,0,0,50);
 assert.equal(half.nodes.length,3);
 assert.ok(Math.abs(half.nodes[1].x-500)<.002);
 assert.equal(half.nodes[1].y,100);
 assert.strictEqual(half.strokeStyle,curve.strokeStyle);
 assert.equal(half.pathId,curve.pathId);
 assert.deepEqual(validateVectorGraphic({title:'Arc',paths:[half]}).paths[0].nodes,half.nodes);
});
test('closed compound closing edge can be split without replacing its outer ring',()=>{
 const compound:VectorPath={...curve,closed:true,fill:'#224466',fillRule:'evenodd',
  nodes:[{x:40,y:40},{x:950,y:40},{x:950,y:950},{x:40,y:950}],
  contours:[[{x:100,y:100},{x:200,y:100},{x:100,y:200}]]};
 const result=insertVectorAnchorAtPercent(compound,2,1,25);
 assert.strictEqual(result.nodes,compound.nodes);assert.equal(result.fillRule,'evenodd');
 assert.deepEqual(result.contours?.[0].at(-1),{x:100,y:175});
});
test('invalid distance, terminal anchor, zero length and rounding are rejected',()=>{
 for(const percent of [0,100,Infinity,NaN])assert.throws(()=>insertVectorAnchorAtPercent(curve,0,0,percent),/distance/);
 assert.throws(()=>insertVectorAnchorAtPercent(curve,1,0,30),/followed/);
 assert.throws(()=>insertVectorAnchorAtPercent({...curve,nodes:[{x:55,y:55},{x:55,y:55}]},0,0,50),/no measurable length/);
 assert.throws(()=>insertVectorAnchorAtPercent({...curve,cornerRadius:8},0,0,50),/rounding/);
});
