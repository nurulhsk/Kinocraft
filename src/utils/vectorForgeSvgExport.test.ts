import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {validateVectorGraphic,type VectorGraphic,type VectorPath} from './vectorForge';

type OptionalStroke={cap?:'square';join?:'miter';miterLimit?:number;dash?:number[];dashOffset?:number;opacity?:number};
type StrokePath=VectorPath & {strokeStyle?:OptionalStroke};
const strokeSupported=(path:StrokePath)=>Boolean((validateVectorGraphic({title:'Probe',paths:[path]}).paths[0] as StrokePath).strokeStyle);

const curve:VectorPath={name:'Edge',closed:false,fill:'none',stroke:'#334455',width:10,
 nodes:[{x:100,y:100,out:[100,-100]},{x:300,y:100,in:[300,-100]}]};
const art:VectorGraphic={title:'Curve / Test.svg',paths:[curve]};
const tight={mode:'tight',longEdge:840,background:'transparent'} as const;

test('tight framing computes true cubic extrema beyond endpoint bounds, stroke and crop padding',()=>{
 const file=createVectorSvgFile(art,{...tight,padding:0});
 assert.deepEqual(file.frame,{x:95,y:-55,width:210,height:160});
 assert.deepEqual([file.width,file.height],[840,640]);
 const padded=createVectorSvgFile(art,{...tight,padding:10});
 assert.deepEqual(padded.frame,{x:85,y:-65,width:230,height:180});
 assert.match(padded.svg,/viewBox="85 -65 230 180"/);
 assert.match(file.svg,/C 100 -100 300 -100 300 100/);
});
test('crop ignores unpainted paths, includes closing segment, and protects miter/square strokes',()=>{
 const invisible:StrokePath={...curve,stroke:'none',strokeStyle:{opacity:0},nodes:[{x:0,y:0},{x:1000,y:1000}]};
 assert.deepEqual(createVectorSvgFile({...art,paths:[curve,invisible]},tight).frame,createVectorSvgFile(art,tight).frame);
 const closed:VectorPath={...curve,closed:true,fill:'#335577',stroke:'none',width:0,
  nodes:[{x:100,y:100,in:[100,-100]},{x:200,y:300},{x:300,y:100,out:[300,-100]}]};
 assert.equal(createVectorSvgFile({title:'Closed',paths:[closed]},tight).frame.y,-50);
 const miter={...curve,strokeStyle:{cap:'square',join:'miter',miterLimit:8} as const};
 if(strokeSupported(miter))assert.ok(createVectorSvgFile({title:'Miter',paths:[miter]},tight).frame.width>=280);
});
test('export includes validated gradient and dash style with clean background and unchanged drawing',()=>{
 const path:StrokePath={...curve,closed:true,fill:'#ffffff',nodes:[...curve.nodes,{x:340,y:405}],
  gradient:{kind:'radial',centerX:40,centerY:30,radius:60,stops:[{offset:0,color:'#123456'},{offset:1,color:'#446688',opacity:.5}]},
  strokeStyle:{dash:[3,6],dashOffset:-2,opacity:.35,cap:'square',join:'miter',miterLimit:5}};
 const graphic={...art,paths:[path]},before=structuredClone(graphic);
 const file=createVectorSvgFile(graphic,{mode:'artboard',longEdge:1920,artboard:{x:218.75,y:0,width:562.5,height:1000},background:'#010203'});
 assert.equal(file.filename,'curve-test-svg.svg');
 assert.deepEqual([file.width,file.height],[1080,1920]);
 assert.match(file.svg,/<rect x="218.75" y="0" width="562.5" height="1000" fill="#010203"\/>/);
 assert.match(file.svg,/<radialGradient id="g0"[^>]*>/);
 if(strokeSupported(path)){
  assert.match(file.svg,/stroke-dasharray="3 6"/);
  assert.match(file.svg,/stroke-miterlimit="5"/);
 }
 assert.deepEqual(graphic,before);
 assert.ok(!createVectorSvgFile(graphic,{mode:'drawing',longEdge:512,background:'transparent'}).svg.includes('<rect'));
});
test('reject unsafe or out-of-bounds values and no invented crop for blank artwork',()=>{
 assert.throws(()=>createVectorSvgFile(art,{...tight,background:'url(https://example.com)'}));
 assert.throws(()=>createVectorSvgFile(art,{...tight,longEdge:9000}));
 assert.throws(()=>createVectorSvgFile(art,{...tight,padding:NaN}));
 assert.throws(()=>createVectorSvgFile({title:'invalid',paths:[{...curve,stroke:'url(https://example.com)'}]},tight));
 assert.throws(()=>createVectorSvgFile(art,{...tight,mode:'artboard',artboard:{x:1,y:0,width:1000,height:1000}}));
 assert.throws(()=>createVectorSvgFile({title:'Empty ink',paths:[{...curve,stroke:'none'}]},tight),/visible/);
});

test('tight crop includes every contour of a compound native layer',()=>{
 const graphic={title:'Compound',paths:[{name:'Rings',closed:true,fill:'#aabbcc',stroke:'none',width:0,fillRule:'evenodd' as const,
  nodes:[{x:100,y:100},{x:150,y:100},{x:150,y:150},{x:100,y:150}],
  contours:[[{x:220,y:200},{x:350,y:200},{x:350,y:300},{x:220,y:300}]]}]};
 const file=createVectorSvgFile(graphic,{mode:'tight',longEdge:500,background:'transparent'});
 assert.deepEqual(file.frame,{x:100,y:100,width:250,height:200});
 assert.match(file.svg,/fill-rule="evenodd"/);
});

test('tight framing bounds the clipped paint, includes every compound clip contour, and omits the invisible source',()=>{
 const art={title:'Mask export',paths:[
  {name:'Paint',closed:true,nodes:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1000},{x:0,y:1000}],fill:'#1188aa',stroke:'none',width:0},
  {name:'Hidden clip',closed:true,nodes:[{x:200,y:150},{x:350,y:150},{x:350,y:450},{x:200,y:450}],
   contours:[[{x:400,y:200},{x:600,y:200},{x:600,y:350},{x:400,y:350}]],fill:'none',stroke:'none',width:0},
 ],clips:[{target:0,source:1,rule:'evenodd' as const}]};
 const result=createVectorSvgFile(art,{mode:'tight',longEdge:400,background:'transparent'});
 assert.deepEqual(result.frame,{x:200,y:150,width:400,height:300});
 assert.equal(result.width,400);assert.equal(result.height,300);
 assert.match(result.svg,/clip-path="url\(#forge-clip-0\)"/);
 assert.match(result.svg,/clip-rule="evenodd"/);
 assert.doesNotMatch(result.svg,/<title>Hidden clip<\/title>/);
});

test('tight SVG export intersects clipped paint but includes the full extent of unrelated live lighting',()=>{
 const box=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 const art={title:'Clip and lighting',paths:[
  {name:'Paint',closed:true,nodes:box(0,0,1000,1000),fill:'#1188aa',stroke:'none',width:0},
  {name:'Mask',closed:true,nodes:box(200,150,400,300),fill:'none',stroke:'none',width:0},
  {name:'Other lit path',closed:true,nodes:box(700,200,10,20),fill:'#119999',stroke:'none',width:0,
   shadow:{color:'#224466',offsetX:60,offsetY:10,blur:10,opacity:.8}},
 ],clips:[{target:0,source:1,rule:'evenodd' as const}]};
 const result=createVectorSvgFile(art,{mode:'tight',longEdge:610,background:'transparent'});
 assert.deepEqual(result.frame,{x:200,y:150,width:610,height:300});
 assert.match(result.svg,/clip-path="url\(#forge-clip-0\)"/);
 assert.match(result.svg,/filter="url\(#effect-2\)"/);
 assert.match(result.svg,/id="effect-2"/);
});

test('configured exports preserve the exact canonical SVG group table without carrying arbitrary root attributes',async()=>{
 const {vectorSvg}=await import('./vectorForge');
 const {importSvgToVectorGraphic}=await import('./vectorSvgImport');
 const {groupVectorPaths,transformVectorGroup}=await import('./vectorGroup');
 const flat='<svg viewBox="0 0 1000 1000"><rect id="Front" x="120" y="120" width="210" height="180" fill="#bb2200"/>'+
  '<rect id="Between" x="220" y="240" width="170" height="130" fill="#22bb33"/>'+
  '<rect id="End" x="310" y="340" width="200" height="180" fill="#2255ff"/></svg>';
 const group=groupVectorPaths(importSvgToVectorGraphic(flat),[0,2],'pair','গোষ্ঠী & "<part>"');
 const simple=vectorSvg(group);
 const table=/ data-kinocraft-groups="[^"]+"/.exec(simple)?.[0];
 assert.ok(table);
 for(const options of [
  {mode:'drawing' as const,longEdge:1250,background:'transparent'},
  {mode:'tight' as const,longEdge:900,padding:2,background:'transparent'},
  {mode:'artboard' as const,longEdge:1000,background:'transparent',artboard:{x:0,y:0,width:900,height:900}},
 ]){
  const {svg}=createVectorSvgFile(group,options);
  assert.ok(svg.split('>')[0].includes(table));
  assert.doesNotMatch(svg,/<part>/);
  const reopened=importSvgToVectorGraphic(svg);
  assert.deepEqual(reopened.groups,group.groups);
  assert.deepEqual(reopened.paths.map(p=>p.name),['Front','Between','End']);
  assert.deepEqual(reopened.paths.map(p=>p.fill),['#bb2200','#22bb33','#2255ff']);
  if(options.mode==='drawing'){
   const moved=transformVectorGroup(reopened,'pair',{kind:'translate',x:25,y:0});
   assert.ok(moved.ok);
   assert.deepEqual(moved.graphic.paths.map((p,i)=>p.nodes[0].x-reopened.paths[i].nodes[0].x),[25,0,25]);
  }
 }
 const {svg}=createVectorSvgFile(group,{mode:'drawing',longEdge:1000,background:'#ffffff'});
 const withMatte=importSvgToVectorGraphic(svg);
 assert.deepEqual(withMatte.groups,group.groups);
 assert.deepEqual(withMatte.paths.slice(1).map(p=>p.name),['Front','Between','End']);
 assert.equal(withMatte.paths[0].fill,'#ffffff');
 assert.doesNotMatch(createVectorSvgFile(art,{mode:'drawing',longEdge:1000,background:'transparent'}).svg,/data-kinocraft-groups/);
});
