import test from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic,vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {serializeVectorPathClipboard,parseVectorPathClipboard} from './vectorForgePathClipboard';
import {applyVectorRepeat} from './vectorRepeat';
import {drawingSwatches,applyPaletteSwatch} from './vectorForgePresets';
import {previewVectorRecolor} from './vectorRecolor';

const ring:VectorPath={
 name:'Radial ring',closed:true,fillRule:'evenodd',fill:'none',stroke:'none',width:0,
 nodes:[{x:120,y:130},{x:210,y:130},{x:210,y:250},{x:120,y:250}],
 contours:[[{x:145,y:150},{x:185,y:150},{x:185,y:230},{x:145,y:230}]],
 paintStack:[
  {kind:'fill',color:'#1f6699',opacity:.5},
  {kind:'gradient',gradient:{kind:'radial',centerX:24,centerY:68,radius:90,
    stops:[{offset:0,color:'#ffffff',opacity:.4},{offset:1,color:'#555588'}]},opacity:.64},
  {kind:'stroke',stroke:'#225588',width:12,strokeStyle:{opacity:.35,dash:[6,5],join:'miter',miterLimit:6}},
 ],
};
const art:VectorGraphic={title:'Ring fixture',paths:[ring]};
test('stacked compound fills retain even–odd hole, radial properties, tight-crop stroke bounds and no duplicate data',()=>{
 const doc=createKinoVectorDocument(art);
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 const svg=vectorSvg(art);
 assert.match(svg,/radialGradient id="g0-stack-paint-1" cx="24%" cy="68%" r="90%"/);
 assert.equal((svg.match(/fill-rule="evenodd"/g)??[]).length,2);
 assert.match(svg,/stroke-dasharray="6 5" stroke-miterlimit="6" stroke-opacity="0.35"/);
 assert.deepEqual(createVectorSvgFile(art,{mode:'tight',longEdge:320,background:'transparent'}).frame,{x:84,y:94,width:162,height:192});
 assert.equal(doc.graphic.paths[0].gradient,undefined);
 assert.equal(doc.graphic.paths[0].strokeStyle,undefined);
});
test('native stack strictly forbids duplicate or unknown nested payloads and enforces bounded entries',()=>{
 const stack=ring.paintStack!;
 for(const value of [
  {...ring,stroke:'#ffffff'},
  {...ring,strokeStyle:{opacity:.5}},
  {...ring,paintStack:[{...stack[1],gradient:{kind:'linear',angle:50,stops:[{offset:0,color:'#000000'},{offset:1,color:'#ffffff',evil:true}]}}]},
  {...ring,paintStack:[{...stack[2],strokeStyle:{dash:[2,3],url:'https://outside.invalid'}}]},
  {...ring,paintStack:Array(7).fill(stack[0])},
 ])assert.throws(()=>createKinoVectorDocument({...art,paths:[value]}));
 assert.equal(validateVectorGraphic({...art,paths:[{...ring,fill:'#ff0000'}]}).paths[0].fill,'none');
});
test('copy and repeat preserve native stack and contours; palette targets and recolor act on the stack only',()=>{
 const exported=serializeVectorPathClipboard(art,[0]);
 assert.deepEqual(parseVectorPathClipboard(exported).paths[0].paintStack,ring.paintStack);
 const repeated=applyVectorRepeat(art,0,{rows:1,columns:2,rowStep:{x:0,y:0},columnStep:{x:120,y:0}});
 assert.ok(repeated.ok);
 assert.deepEqual(repeated.graphic.paths[1].paintStack,ring.paintStack);
 assert.notEqual(repeated.graphic.paths[1].paintStack,ring.paintStack);
 assert.ok(drawingSwatches(art).includes('#1f6699'));
 const next=applyPaletteSwatch(ring,'stack-stop:1:1','#ff8800');
 assert.equal(next.fill,'none');
 const changed=next.paintStack![1];
 assert.ok(changed.kind==='gradient'&&changed.gradient.kind==='radial');
 assert.equal(changed.gradient.stops[1].color,'#ff8800');
 const recolored=previewVectorRecolor(art,{from:'#1f6699',to:'#4caabb'});
 assert.equal(recolored.changeCount,1);assert.equal(recolored.artwork.paths[0].contours,ring.contours);
});
