import assert from 'node:assert/strict';
import test from 'node:test';
import type {VectorGraphic,VectorPath} from './vectorForge';
import {createKinoVectorDocument} from './vectorForgeDocument';
import {outlineVectorStroke} from './vectorStrokeOutline';
const line:VectorPath={pathId:'line-one',name:'Line',closed:false,fill:'none',stroke:'#345678',width:20,
 nodes:[{x:100,y:100},{x:180,y:100}],strokeStyle:{cap:'square',opacity:.4},appearance:{opacity:.75,blendMode:'multiply'}};
const ring:VectorPath={...line,pathId:'ring-one',name:'Ring',closed:true,strokeStyle:{join:'miter'},
 nodes:[{x:100,y:100},{x:200,y:100},{x:200,y:200},{x:100,y:200}]};
const art=(p:VectorPath):VectorGraphic=>({title:'Test',paths:[p]});
test('square and butt caps preserve exact stroke geometry, opacity and identity',()=>{
 const converted=outlineVectorStroke(art(line),0).paths[0];
 assert.deepEqual(converted.nodes,[{x:90,y:110},{x:190,y:110},{x:190,y:90},{x:90,y:90}]);
 assert.deepEqual(converted.paintStack,[{kind:'fill',color:'#345678',opacity:.4}]);
 assert.equal(converted.closed,true);assert.equal(converted.width,0);assert.equal(converted.pathId,'line-one');
 assert.strictEqual(converted.appearance,line.appearance);
 assert.deepEqual(outlineVectorStroke(art({...line,strokeStyle:{cap:'butt'}}),0).paths[0].nodes.map(n=>n.x),[100,180,180,100]);
});
test('closed miter and bevel rings retain exact outer boundaries and editable transparent hole',()=>{
 const converted=outlineVectorStroke(art(ring),0), path=converted.paths[0];
 assert.deepEqual(path.nodes,[{x:90,y:90},{x:210,y:90},{x:210,y:210},{x:90,y:210}]);
 assert.deepEqual(path.contours?.[0],[{x:110,y:110},{x:190,y:110},{x:190,y:190},{x:110,y:190}]);
 assert.equal(path.fillRule,'evenodd');assert.equal(path.fill,ring.stroke);
 assert.deepEqual(createKinoVectorDocument(converted).graphic.paths[0].contours,path.contours);
 const bevel=outlineVectorStroke(art({...ring,strokeStyle:{join:'bevel'}}),0).paths[0];
 assert.equal(bevel.nodes.length,8);
 assert.deepEqual(bevel.nodes.slice(0,2),[{x:90,y:100},{x:100,y:90}]);
});
test('polyline miter, bevel and miter-limit fallback produce exact supported offset rails',()=>{
 const p={...line,nodes:[{x:100,y:100},{x:200,y:100},{x:200,y:200}],strokeStyle:{cap:'square',join:'miter'} as const};
 assert.deepEqual(outlineVectorStroke(art(p),0).paths[0].nodes,
  [{x:90,y:110},{x:190,y:110},{x:190,y:210},{x:210,y:210},{x:210,y:90},{x:90,y:90}]);
 const expected=[{x:100,y:110},{x:190,y:110},{x:190,y:200},{x:210,y:200},{x:210,y:100},{x:200,y:90},{x:100,y:90}];
 assert.deepEqual(outlineVectorStroke(art({...p,strokeStyle:{cap:'butt',join:'bevel'}}),0).paths[0].nodes,expected);
 assert.deepEqual(outlineVectorStroke(art({...p,strokeStyle:{cap:'butt',join:'miter',miterLimit:1}}),0).paths[0].nodes,expected);
});
test('unsupported strokes and invalid polyline topology reject without mutation',()=>{
 const a={x:100,y:100},b={x:200,y:100},style={cap:'butt',join:'miter'} as const;
 for(const [p,message] of [[{...line,locked:true},/unlocked/],
  [{...line,nodes:[line.nodes[0],{...line.nodes[1],in:[140,80]}]},/straight/],
  [{...line,strokeStyle:{cap:'butt',dash:[4,5]}},/solid/],
  [{...line,strokeStyle:{cap:'round'}},/cap/],[{...ring,fill:'#224466'},/without fill/],
  [{...line,nodes:[{x:1,y:2},{x:100,y:2}]},/artboard/],
  [{...line,nodes:[a,b,b],strokeStyle:style},/collapsed/],
  [{...line,nodes:[a,b,a],strokeStyle:style},/doubles back/],
  [{...line,nodes:[a,b,{x:200,y:105}],strokeStyle:style},/short or tight/],
  [{...line,nodes:[a,{x:200,y:200},{x:100,y:200},b],strokeStyle:style},/crosses or touches/],
 ] as const){
  const model=art(p as VectorPath),snapshot=JSON.stringify(model);
  assert.throws(()=>outlineVectorStroke(model,0),message);
  assert.equal(JSON.stringify(model),snapshot);
 }
});
