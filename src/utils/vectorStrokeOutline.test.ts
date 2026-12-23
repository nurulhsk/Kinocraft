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
  [{...line,strokeStyle:{cap:'butt',dash:[4,5]}},/contour/],
  [{...ring,strokeStyle:{cap:'round',dash:[20,10]}},/seam-aware/],[{...ring,fill:'#224466'},/without fill/],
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


test('round open caps become editable positive-area outline and preserve stroke opacity',()=>{
 const model=art({...line,strokeStyle:{cap:'round',opacity:.4}});
 const p=outlineVectorStroke(model,0).paths[0];
 assert.equal(p.closed,true);assert.equal(p.width,0);assert.equal(p.pathId,'line-one');
 assert.ok(p.nodes.length>10&&p.nodes.length<=48);
 assert.ok(Math.min(...p.nodes.map(n=>n.x))<=90.1&&Math.max(...p.nodes.map(n=>n.x))>=189.9);
 assert.deepEqual(p.paintStack,[{kind:'fill',color:'#345678',opacity:.4}]);
});
test('cubic centreline and round caps become bounded editable native outline',()=>{
 const model=art({...line,nodes:[{x:150,y:150,out:[150,250]},{x:350,y:150,in:[350,250]}],strokeStyle:{cap:'round',join:'round'}});
 const original=JSON.stringify(model),converted=outlineVectorStroke(model,0),p=converted.paths[0];
 assert.equal(JSON.stringify(model),original);
 assert.equal(p.stroke,'none');assert.equal(p.fill,'#345678');
 assert.ok(p.nodes.length>=12&&p.nodes.length<=48);
 assert.ok(p.nodes.every(n=>!n.in&&!n.out));
 assert.deepEqual(createKinoVectorDocument(converted).graphic.paths[0].nodes,p.nodes);
});
test('open dashed strokes retain all dash shapes as one editable nonzero compound path',()=>{
 const model=art({...line,nodes:[{x:100,y:100},{x:300,y:100}],strokeStyle:{cap:'round',dash:[30,20],dashOffset:0}});
 const converted=outlineVectorStroke(model,0),p=converted.paths[0];
 assert.equal(p.fillRule,'nonzero');assert.equal(p.contours?.length,3);
 const rings=[p.nodes,...p.contours!];
 assert.ok(rings.every(r=>r.length<=48));
 assert.deepEqual(createKinoVectorDocument(converted).graphic.paths[0].contours,p.contours);
});
test('rounded closed solid stroke preserves nested transparent hole',()=>{
 const model=art({...ring,strokeStyle:{join:'round'}});
 const converted=outlineVectorStroke(model,0),p=converted.paths[0];
 assert.equal(p.fillRule,'evenodd');assert.equal(p.contours?.length,1);
 assert.ok(p.nodes.length>8&&p.nodes.length<=48);
 assert.equal(Math.min(...p.nodes.map(n=>n.x)),90);
 assert.equal(Math.max(...p.contours![0].map(n=>n.x)),190);
 assert.deepEqual(createKinoVectorDocument(converted).graphic.paths[0].contours,p.contours);
});
test('closed cubic circle retains true hollow center and editable approximated inner rail',()=>{
 const k=55.22847498;
 const p:VectorPath={...ring,strokeStyle:{join:'round'},nodes:[
  {x:400,y:300,in:[400-k,300],out:[400+k,300]},
  {x:500,y:400,in:[500,400-k],out:[500,400+k]},
  {x:400,y:500,in:[400+k,500],out:[400-k,500]},
  {x:300,y:400,in:[300,400+k],out:[300,400-k]},
 ]};
 const converted=outlineVectorStroke(art(p),0),out=converted.paths[0];
 assert.equal(out.fillRule,'evenodd');assert.equal(out.contours?.length,1);
 assert.ok(out.nodes.length<=48&&out.contours![0].length<=48);
 assert.ok(Math.min(...out.nodes.map(n=>n.x))<291);
 assert.ok(Math.min(...out.contours![0].map(n=>n.x))>309);
});
