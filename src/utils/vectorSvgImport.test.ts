import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {moveVectorPoint,vectorSvg} from './vectorForge';

const wrap=(text:string,attrs='viewBox="0 0 100 100"')=>'<svg '+attrs+'>'+text+'</svg>';
test('imports straight, relative, repeated, and closed commands as editor nodes',()=>{
 const doc=importSvgToVectorGraphic(wrap('<path id="edge" d="M10 10 20 10 h30 v40 l-40 0 Z" fill="#abc"/>'));
 assert.equal(doc.paths[0].fill,'#aabbcc');
 assert.deepEqual(doc.paths[0].nodes,[{x:100,y:100},{x:200,y:100},{x:500,y:100},{x:500,y:500},{x:100,y:500}]);
 assert.equal(doc.paths[0].closed,true);
});
test('cubic and smooth cubic retain independently editable reflected handles',()=>{
 const d=importSvgToVectorGraphic(wrap('<path d="M10 10 C10 20 40 30 50 40 s20 10 30 20" fill="none" stroke="blue"/>'));
 const p=d.paths[0];assert.deepEqual(p.nodes[1],{x:500,y:400,in:[400,300],out:[600,500]});
 assert.match(vectorSvg(moveVectorPoint(d,0,1,'out',650,450)),/C 650 450 700 500 800 600/);
});
test('quadratic and smooth quadratic convert exactly to cubic',()=>{
 const p=importSvgToVectorGraphic(wrap('<path d="M10 10 Q25 25 40 10 T70 10" fill="none" stroke="red"/>')).paths[0];
 assert.deepEqual(p.nodes,[{x:100,y:100,out:[200,200]},{x:400,y:100,in:[300,200],out:[500,0]},{x:700,y:100,in:[600,0]}]);
});
test('converts SVG quarter-turn and radius-zero arcs into editable segments',()=>{
 const p=importSvgToVectorGraphic(wrap('<path d="M50 20 A30 30 0 0 1 80 50 a0 30 0 0 1 -5 0" fill="none" stroke="#f00"/>')).paths[0];
 assert.deepEqual(p.nodes.map(({x,y})=>[x,y]),[[500,200],[800,500],[750,500]]);
 assert.ok(Math.abs(p.nodes[0].out![0]-665.685)<.001);
 assert.ok(Math.abs(p.nodes[1].in![1]-334.315)<.001);
 assert.equal(p.nodes[2].in,undefined);
});
test('letterboxes shifted non-square viewBox, inherits paint, and supports basic shapes',()=>{
 const input='<g fill="rgb(1, 2, 3)" stroke="#fc0" stroke-width="2"><rect x="-10" width="10" height="10"/><circle cx="0" cy="10" r="5"/><ellipse cx="10" cy="10" rx="4" ry="2"/><line x1="-10" x2="25" y1="1" y2="1"/><polygon points="0,0 2,1 3,5"/></g>';
 const d=importSvgToVectorGraphic(wrap(input,'xmlns="http://www.w3.org/2000/svg" viewBox="-10 0 50 20"'),'Sketch');
 assert.equal(d.title,'Sketch');assert.equal(d.paths.length,5);
 assert.deepEqual(d.paths[0].nodes[0],{x:0,y:300});assert.equal(d.paths[0].fill,'#010203');assert.equal(d.paths[0].stroke,'#ffcc00');assert.equal(d.paths[0].width,40);
 assert.equal(d.paths[3].fill,'none');
});
test('rejects external references, event handlers, script, styles, entities and nested svg',()=>{
 for(const input of [
  '<script>bad()</script>','<image href="https://example.org/x"/>','<g onload="bad()"/>',
  '<path d="M1 1H5V5Z" fill="url(https://example.org/x)"/>','<path d="M1 1H5V5Z" style="fill:red"/>',
  '<foreignObject/>','<g id="&#x41;"/>','<svg xmlns="https://example.org"/>','</g>','<g id="a" id="b"/>',
 ])assert.throws(()=>importSvgToVectorGraphic(wrap(input)),/SVG import/);
 assert.throws(()=>importSvgToVectorGraphic('<!DOCTYPE svg SYSTEM "file:///etc/passwd">'+wrap('<rect width="5" height="5"/>')),/SVG import/);
});
test('fails closed on unsupported topology, clipping and oversized input',()=>{
 for(const d of ['M1 1 H50 V50 Z M2 2 H8 V8 Z','M-1 5 H25 V50 Z','M1 1, H5 V5 Z','M1 1 Q2 2','M1 1 A5 5 0 2 0 9 9']){
  assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="'+d+'"/>')));
 }
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect transform="rotate(10)" width="10" height="10"/>')),/Unsupported/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="10" height="10"/>'.repeat(41))),/40/);
 assert.throws(()=>importSvgToVectorGraphic(' '.repeat(250001)),/250 KB/);
});
test('preserves a two-anchor closed cubic loop with a De Casteljau split',()=>{
 const doc=importSvgToVectorGraphic('<?xml version="1.0"?>\n'+wrap('<!-- export note --><path d="M10 10 C10 40 50 40 50 10 C50 5 10 5 10 10 Z"/>'));
 const p=doc.paths[0];
 assert.equal(p.nodes.length,3);
 assert.deepEqual(p.nodes[1],{x:300,y:325,in:[200,325],out:[400,325]});
 assert.deepEqual(p.nodes[0].in,[100,50]);
 assert.deepEqual(p.nodes[2].out,[500,50]);
});
