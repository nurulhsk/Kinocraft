import assert from 'node:assert/strict';
import test from 'node:test';
import { compileVectorForgeDirection,type VectorDrawingDirection } from './vectorDirectedDrawing';
import { vectorSvg } from './vectorForge';
const direction:VectorDrawingDirection={version:1,title:'Motor and housing',commands:[
 {kind:'primitive',id:'housing',name:'Housing',shape:{kind:'rectangle',radius:26,x:100,y:100,width:700,height:500},style:{fill:'#112233',stroke:'none',width:0}},
 {kind:'primitive',id:'wheel',name:'Wheel',shape:{kind:'ellipse',x:300,y:200,width:250,height:250},style:{fill:'#f0c020',stroke:'#334455',width:8}},
],groups:[{id:'motor',name:'Motor',members:['housing','wheel']}],requirements:{parts:[
 {name:'Housing',colors:['#112233'],minSpan:600},{name:'Wheel',colors:['#f0c020'],region:{left:300,top:180,right:550,bottom:450}}]}};
test('executes an exact structured direction locally and deterministically',t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('No network allowed');});
 const before=JSON.stringify(direction),a=compileVectorForgeDirection(direction),b=compileVectorForgeDirection(direction);
 assert.deepEqual(a,b);assert.equal(JSON.stringify(direction),before);assert.equal(a.graphic.paths[1].pathId,'wheel');
 assert.equal(a.graphic.paths[1].nodes.length,4);assert.ok(a.graphic.paths[1].nodes.every(n=>n.in&&n.out));
 assert.match(vectorSvg(a.graphic),/<svg/);assert.deepEqual(a.graphic.groups,direction.groups);
});
test('rejects missing part, wrong color, wrong region and invalid geometry rather than substitute artwork',()=>{
 for(const requirements of [{parts:[{name:'Missing'}]},{parts:[{name:'Wheel',colors:['#ff0000']}]},
  {parts:[{name:'Wheel',region:{left:600,top:600,right:900,bottom:900}}]}])
  assert.throws(()=>compileVectorForgeDirection({...direction,requirements}),/required part constraints/);
 const invalid=structuredClone(direction);(invalid.commands[0] as any).shape.width=1200;
 assert.throws(()=>compileVectorForgeDirection(invalid),/Drawing command 1 failed/);
});

import { freezeVectorPartDirections, vectorDirectionManifest } from './vectorDirectedDrawing';
const directed:VectorDrawingDirection={...direction,
 parts:[
  {id:'housing',name:'Housing',role:'subject',zIndex:0,placement:{left:0,top:0,right:1000,bottom:1000},palette:['#112233'],animation:{kind:'rise',delaySec:0,durationSec:.6,easing:'ease-out'}},
  {id:'wheel',name:'Wheel',role:'accent',zIndex:1,placement:{left:250,top:150,right:600,bottom:500},animation:{kind:'rotate-in',delaySec:.25,durationSec:.5,loop:'spin-slow'}},
 ],
 timing:{startSec:.2,durationSec:4.8},palette:['#112233','#f0c020']};
test('additive part/timing direction compiles and yields an addressable layer manifest',()=>{
 const graphic=compileVectorForgeDirection(directed).graphic;
 const manifest=vectorDirectionManifest(directed,graphic);
 assert.deepEqual(manifest.map(entry=>entry.id),['housing','wheel']);
 assert.deepEqual(manifest[1].pathIds,['wheel']);
 assert.equal(manifest[1].animation?.loop,'spin-slow');
 assert.ok(manifest[0].bounds.right>manifest[0].bounds.left);
 assert.deepEqual(freezeVectorPartDirections(directed).timing,{startSec:.2,durationSec:4.8});
 // Directions without the additive fields compile exactly as before.
 assert.deepEqual(compileVectorForgeDirection(direction).graphic,graphic);
});
test('invalid part direction is rejected, never silently dropped',()=>{
 assert.throws(()=>compileVectorForgeDirection({...directed,parts:[directed.parts![0],directed.parts![0]]}),/distinct/);
 assert.throws(()=>compileVectorForgeDirection({...directed,parts:[{id:'ghost',name:'Ghost',zIndex:0}]}),/owns no paths/);
 assert.throws(()=>compileVectorForgeDirection({...directed,parts:[{id:'wheel',name:'Wheel',zIndex:0,placement:{left:700,top:700,right:900,bottom:900}}]}),/outside its directed placement/);
 assert.throws(()=>compileVectorForgeDirection({...directed,timing:{startSec:-1,durationSec:2}}),/timing/);
 assert.throws(()=>compileVectorForgeDirection({...directed,palette:['red']}),/palette/);
 assert.throws(()=>compileVectorForgeDirection({...directed,parts:[{id:'wheel',name:'Wheel',zIndex:0,animation:{kind:'explode' as never}}]}),/animation/);
});
