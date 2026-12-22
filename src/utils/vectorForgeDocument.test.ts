import {MAX_VECTOR_PATHS} from './vectorLimits';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic,vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';
import {
 createKinoVectorDocument,downloadKinoVectorDocument,KINOVECTOR_FORMAT,KINOVECTOR_MAX_BYTES,
 parseKinoVectorDocument,
} from './vectorForgeDocument';

const drawing:VectorGraphic={title:'পুকুরের বাঁধ / Lake gate',paths:[
 {name:'Copper frame',closed:true,fill:'#bb5522',stroke:'#335577',width:3.2,
  gradient:{kind:'radial',centerX:42,centerY:30,radius:65,stops:[{offset:0,color:'#102030'},{offset:.45,color:'#345678',opacity:.4},{offset:1,color:'#112233'}]},
  nodes:[{x:100,y:150,in:[80,110],out:[125,180]},{x:350,y:300},{x:210,y:700,out:[220,600]}]},
 {name:'Water line',closed:false,fill:'none',stroke:'#8888ff',width:9,nodes:[{x:150,y:200,out:[420,280]},{x:500,y:600,in:[480,590]}]},
]};
const addEnvelope=(value:unknown)=>JSON.stringify({format:KINOVECTOR_FORMAT,version:1,graphic:value});

test('editable native file preserves names, path order, anchors, handles, colors and gradient stop alpha',()=>{
 const original=structuredClone(drawing);
 const file=downloadKinoVectorDocument(drawing);
 assert.equal(file.filename.endsWith('.kinovector.json'),true);
 assert.ok(file.filename.includes('পুকুরের'));
 assert.ok(!file.filename.includes('/'));
 assert.ok(!file.json.includes('<svg')&&!file.json.includes('http://'));
 const copy=parseKinoVectorDocument(file.json).graphic;
 assert.deepEqual(copy,validateVectorGraphic(drawing));
 assert.equal(vectorSvg(copy),vectorSvg(drawing));
 copy.paths[0].nodes[0].out![0]=65;
 assert.deepEqual(drawing,original);
 assert.equal(parseKinoVectorDocument(file.json).graphic.paths[0].nodes[0].out![0],125);
});

test('keeps supported stroke presentation settings and refuses a lossy import into older Vector Forge',()=>{
 const strokeStyle={cap:'square' as const,join:'miter' as const,dash:[3,6,8],dashOffset:-5,miterLimit:6,opacity:.4};
 const styled={...drawing,paths:drawing.paths.map((p,i)=>i===1?{...p,strokeStyle}:p)};
 const supported=Boolean((validateVectorGraphic(styled).paths[1] as VectorPath & {strokeStyle?:unknown}).strokeStyle);
 if(supported){
  const doc=parseKinoVectorDocument(downloadKinoVectorDocument(styled).json);
  assert.deepEqual((doc.graphic.paths[1] as VectorPath & {strokeStyle?:unknown}).strokeStyle,strokeStyle);
  assert.equal(vectorSvg(doc.graphic),vectorSvg(styled));
 }else{
  assert.throws(()=>parseKinoVectorDocument(addEnvelope(styled)),/avoid losing them/);
  assert.throws(()=>downloadKinoVectorDocument(styled),/avoid losing them/);
 }
});

test('rejects raw SVG, JSON of other types, wrong schema versions, unknown media and keys',()=>{
 for(const file of ['<svg xmlns="http://www.w3.org/2000/svg"/>','{}','[]','null',
  JSON.stringify({format:KINOVECTOR_FORMAT,version:2,graphic:drawing}),
  JSON.stringify({format:KINOVECTOR_FORMAT,version:1,graphic:drawing,media:['https://invalid.example']}),
  addEnvelope({...drawing,href:'https://invalid.example'}),
  addEnvelope({...drawing,paths:[{...drawing.paths[0],imageUrl:'data:image/png;base64,not-a-picture'}]}),
  addEnvelope({...drawing,paths:[{...drawing.paths[0],nodes:[{x:0,y:0,script:'alert(1)'},{x:1,y:1},{x:2,y:2}]}]}),
  addEnvelope({...drawing,paths:[{...drawing.paths[0],stroke:'url(https://invalid.example)'}]}),
  addEnvelope({...drawing,paths:[{...drawing.paths[0],closed:false}]}),
  addEnvelope({...drawing,paths:[{...drawing.paths[0],gradient:{...drawing.paths[0].gradient,href:'data:text/plain,hello'}}]}),
 ]){
  assert.throws(()=>parseKinoVectorDocument(file));
 }
 assert.throws(()=>parseKinoVectorDocument(`{"format":"${KINOVECTOR_FORMAT}","version":1,"__proto__":{},"graphic":${JSON.stringify(drawing)}}`));
});

test('size and geometry bounded before accepting file; malformed path count and shape bounds fail',()=>{
 assert.throws(()=>parseKinoVectorDocument('a'.repeat(KINOVECTOR_MAX_BYTES+1)),/1 MiB/);
 assert.throws(()=>parseKinoVectorDocument('ব'.repeat(KINOVECTOR_MAX_BYTES/2)),/1 MiB/);
 assert.equal(createKinoVectorDocument({...drawing,paths:Array(MAX_VECTOR_PATHS).fill(drawing.paths[0])}).graphic.paths.length,MAX_VECTOR_PATHS);
 assert.throws(()=>createKinoVectorDocument({...drawing,paths:Array(MAX_VECTOR_PATHS+1).fill(drawing.paths[0])}),/length/);
 assert.throws(()=>createKinoVectorDocument({...drawing,paths:[{...drawing.paths[0],nodes:[
  {x:-1,y:50},{x:0,y:0},{x:70,y:20},
 ]}]}));
});

test('native document preserves closed clip geometry and rejects unknown/invalid clip fields atomically',()=>{
 const nodes=[{x:10,y:10},{x:40,y:10},{x:40,y:60}];
 const path={name:'Target',closed:true,nodes,fill:'#12a480',stroke:'none',width:0};
 const maskContours=[nodes.map(p=>({x:p.x+1,y:p.y+1}))];
 const drawing={title:'Clipped drawing',paths:[path,{...path,name:'Mask',fill:'none',contours:maskContours}],
  clips:[{target:0,source:1,rule:'evenodd' as const}]};
 const first=downloadKinoVectorDocument(drawing);
 const reopened=parseKinoVectorDocument(first.json);
 assert.deepEqual(reopened.graphic.clips,drawing.clips);
 assert.deepEqual(reopened.graphic.paths[1].contours,maskContours);
 for(const clips of [
  [{target:0,source:99}], [{target:0,source:0}], [{target:0,source:1},{target:1,source:0}],
  [{target:0,source:1,rule:'bad'}], [{target:0,source:1,href:'https://unauthorized.example/x'}],
 ]){
  const tampered=JSON.parse(first.json);tampered.graphic.clips=clips;
  assert.throws(()=>parseKinoVectorDocument(JSON.stringify(tampered)));
 }
});

test('native document round-trips independent lighting and clipping together, but does not silently strip a clipped target effect',()=>{
 const nodes=[{x:10,y:10},{x:40,y:10},{x:40,y:60}];
 const path={name:'Target',closed:true,nodes,fill:'#12a480',stroke:'none',width:0};
 const effect={color:'#223344',offsetX:10,offsetY:14,blur:5,opacity:.5};
 const drawing={title:'Clipped & lit',paths:[path,{...path,name:'Mask',fill:'none'},{...path,name:'Lighting',shadow:effect}],
  clips:[{target:0,source:1,rule:'evenodd' as const}]};
 const native=downloadKinoVectorDocument(drawing);
 const reopened=parseKinoVectorDocument(native.json);
 assert.deepEqual(reopened.graphic.clips,drawing.clips);
 assert.deepEqual(reopened.graphic.paths[2].shadow,effect);
 const bad=JSON.parse(native.json);bad.graphic.paths[0].shadow=effect;
 assert.throws(()=>parseKinoVectorDocument(JSON.stringify(bad)),/not supported on clipped artwork/);
});
