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
