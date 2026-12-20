import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangeVectorArtboard,type ArtboardPlacement} from './vectorArtboardFit';
import type {VectorGraphic,VectorPath} from './vectorForge';
const curve:VectorPath={name:'Curve',closed:false,fill:'none',stroke:'#eef0aa',width:20,nodes:[
 {x:200,y:400,out:[200,0]},{x:400,y:400,in:[400,0]},
]};
const box:VectorPath={name:'Box',closed:true,fill:'#223377',stroke:'none',width:0,nodes:[
 {x:300,y:400},{x:500,y:400},{x:500,y:500},{x:300,y:500},
]};
const doc:VectorGraphic={title:'Artwork',paths:[curve,box,{...box,name:'Untouched'}]};
const fit:ArtboardPlacement={rect:{x:100,y:100,width:400,height:380},margin:20,anchor:{horizontal:'right',vertical:'bottom'},mode:'fit'};
test('fits collective real curve extents inside safe margins without stretching',()=>{
 const before=structuredClone(doc),r=arrangeVectorArtboard(doc,[1,0],fit);
 assert.ok(r.ok);
 assert.equal(r.scale,.825); // 400 original y extent, 10 at top only, within 340 safe height
 assert.ok(Math.abs(r.paintBounds.top-120)<1e-8);assert.ok(Math.abs(r.paintBounds.bottom-460)<1e-8);
 assert.ok(Math.abs(r.paintBounds.right-480)<1e-8);
 const d=r.graphic.paths[0].nodes[1].x-r.graphic.paths[0].nodes[0].x;
 assert.ok(Math.abs(d-200*r.scale)<1e-8);
 assert.equal(r.graphic.paths[0].width,20);
 assert.equal(r.graphic.paths[2],doc.paths[2]);assert.deepEqual(doc,before);
});
test('anchor placement is translation only, accounting for round stroke envelope',()=>{
 const r=arrangeVectorArtboard(doc,[0],{mode:'place',rect:{x:300,y:50,width:420,height:400},margin:10,anchor:{horizontal:'left',vertical:'top'}});
 assert.ok(r.ok);assert.equal(r.scale,1);assert.equal(r.paintBounds.left,310);assert.equal(r.paintBounds.top,60);
 assert.deepEqual(r.graphic.paths[0].nodes[0],{x:320,y:370,out:[320,-30]});
});
test('optional no-upscale retains geometry size and aligns bottom-right',()=>{
 const r=arrangeVectorArtboard(doc,[1],{...fit,allowUpscale:false});
 assert.ok(r.ok);assert.equal(r.scale,1);assert.equal(r.paintBounds.bottom,460);assert.equal(r.paintBounds.right,480);
});
test('invalid frame, stroke that cannot fit, and future anchor overflow fail atomically',()=>{
 const before=structuredClone(doc);
 assert.equal(arrangeVectorArtboard(doc,[0,1],{...fit,margin:999}).ok,false);
 assert.equal(arrangeVectorArtboard(doc,[0],{...fit,margin:0,rect:{x:0,y:0,width:15,height:15}}).ok,false);
 assert.equal(arrangeVectorArtboard(doc,[0,1],{...fit,mode:'place'}).ok,false);
 const basic={...doc,paths:[{...curve,nodes:[{...curve.nodes[0],in:[-999,-999] as [number,number]},curve.nodes[1]]},box]};
 assert.equal(arrangeVectorArtboard(basic,[0],{...fit,mode:'place',rect:{x:0,y:0,width:1000,height:1000},anchor:{horizontal:'left',vertical:'top'}}).ok,false);
 assert.deepEqual(doc,before);
});
test('fit and place keep secondary contours joined to the primary artwork',()=>{
 const ring={...box,fillRule:'evenodd' as const,contours:[[{x:340,y:420},{x:380,y:420},{x:360,y:460}]]};
 const r=arrangeVectorArtboard({...doc,paths:[ring]},[0],{mode:'place',rect:{x:400,y:410,width:350,height:280},margin:10,anchor:{horizontal:'left',vertical:'top'}});
 assert.ok(r.ok);assert.equal(r.graphic.paths[0].fillRule,'evenodd');
 assert.deepEqual(r.graphic.paths[0].contours?.[0][0],{x:450,y:440});
});
test('artboard placement only transforms complete shared-mask selections, retaining every clip',()=>{
 const mask={...box,name:'Window',fill:'none'};
 const g:VectorGraphic={title:'Fit clipped art',paths:[curve,box,mask],clips:[{target:0,source:2},{target:1,source:2}]};
 const partial=arrangeVectorArtboard(g,[1,2],fit);
 assert.equal(partial.ok,false);if(!partial.ok)assert.match(partial.message,/every path sharing its mask/);
 const complete=arrangeVectorArtboard(g,[0,1,2],fit);
 assert.ok(complete.ok);assert.deepEqual(complete.graphic.clips,g.clips);
 assert.deepEqual(complete.graphic.paths[1].nodes,complete.graphic.paths[2].nodes);
});
