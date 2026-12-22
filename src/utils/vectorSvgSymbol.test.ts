import assert from 'node:assert/strict';
import {test} from 'node:test';
import {moveVectorPoint,vectorSvg} from './vectorForge';
import {importSvgToVectorGraphic} from './vectorSvgImport';
const svg=(content:string)=>'<svg viewBox="0 0 1000 1000">'+content+'</svg>';
const symbol=(attrs='',kids='<rect x="10" y="10" width="80" height="30"/>')=>
 '<defs><symbol id="tile" viewBox="0 0 100 50" '+attrs+'><title>চিহ্ন &amp; টালি</title>'+kids+'</symbol></defs>';
test('sized symbol instances preserve default meet, viewBox origin, inherited paint and separate edits',()=>{
 const doc=importSvgToVectorGraphic(svg(symbol()+
  '<use href="#tile" x="10" y="20" width="200" height="100" fill="#aa5522"/>'+
  '<use href="#tile" x="480" y="200" width="200" height="200" fill="#2255aa"><title>আলাদা</title></use>'));
 assert.equal(doc.paths.length,2);
 assert.deepEqual(doc.paths.map(p=>p.name),['চিহ্ন & টালি','আলাদা']);
 assert.deepEqual(doc.paths.map(p=>p.fill),['#aa5522','#2255aa']);
 assert.deepEqual(doc.paths.map(p=>[p.nodes[0].x,p.nodes[0].y]),[[30,40],[500,270]]);
 const moved=moveVectorPoint(doc,0,0,'node',60,60);
 assert.deepEqual(moved.paths[1],doc.paths[1]);
 assert.equal(vectorSvg(importSvgToVectorGraphic(vectorSvg(moved))),vectorSvg(moved));
 const aligned=importSvgToVectorGraphic(svg('<defs><symbol id="tile" viewBox="10,20,100,50" preserveAspectRatio="xMaxYMax meet" fill="blue"><rect x="20" y="30" width="40" height="20"/></symbol></defs><use href="#tile" x="200" y="100" width="300" height="100"/>'));
 assert.deepEqual([aligned.paths[0].nodes[0].x,aligned.paths[0].nodes[0].y],[320,120]);
});
test('symbol viewport none stretches paint safely, while source and instance style cascade separately',()=>{
 const d=importSvgToVectorGraphic(svg(symbol('preserveAspectRatio="none" fill="red"','<g><rect x="10" y="10" width="80" height="30"/><rect x="10" y="12" width="20" height="10" style="fill:lime"><title>Accent</title></rect></g>')+
  '<use href="#tile" x="300" y="100" width="200" height="200" style="fill:blue"/>'));
 assert.deepEqual(d.paths.map(p=>p.fill),['#ff0000','#00ff00']);
 assert.deepEqual(d.paths.map(p=>p.name),['চিহ্ন & টালি','Accent']);
 assert.deepEqual([d.paths[0].nodes[0].x,d.paths[0].nodes[0].y],[320,140]);
});
test('symbol slice refuses clipping-dependent artwork, but explicit overflow visible and in-bounds slice import',()=>{
 const use='<use href="#tile" x="100" y="100" width="200" height="200"/>';
 assert.throws(()=>importSvgToVectorGraphic(svg(symbol('preserveAspectRatio="xMidYMid slice"')+use)),/clipping at an SVG symbol viewport/);
 const d=importSvgToVectorGraphic(svg(symbol('preserveAspectRatio="xMidYMid slice" overflow="visible"')+use));
 assert.equal(d.paths[0].nodes[0].x,40);
 assert.doesNotThrow(()=>importSvgToVectorGraphic(svg(symbol('preserveAspectRatio="xMidYMid slice"','<rect x="30" y="10" width="40" height="30"/>')+use)));
});
test('symbols fail closed for remote and recursive references, unsafe attributes and unrepresentable viewports',()=>{
 const good='<use href="#tile" x="100" y="100" width="200" height="100"/>';
 for(const bad of [
  symbol()+good.replace('#tile','https://example.invalid/w.svg#tile'),
  symbol()+'<use href="#tile" width="50%" height="50"/>',
  symbol()+'<use href="#tile" width="50"/>',
  symbol('',good)+good,
  symbol('transform="translate(1 1)"')+good,
  symbol('fill="url(https://example.invalid/paint.svg#x)"')+good,
  symbol('onload="alert(1)"')+good,
  symbol()+'<use href="#tile" transform="rotate(15)" width="100" height="50"/>',
  '<g data-kinocraft-symbol-viewport="0"><rect width="50" height="50"/></g>',
  symbol('', '<image href="https://example.invalid/remote.png"/>')+good,
 ])assert.throws(()=>importSvgToVectorGraphic(svg(bad)),/SVG import:/);
});

test('physical offsets and viewport dimensions on local symbol instances retain exact editable geometry',()=>{
 const physical=importSvgToVectorGraphic(svg(symbol()+'<use href="#tile" x="1in" y="72pt" width="5.08cm" height="25.4mm" fill="#aa5522"/>'));
 const pixel=importSvgToVectorGraphic(svg(symbol()+'<use href="#tile" x="96" y="96" width="192" height="96" fill="#aa5522"/>'));
 assert.deepEqual(physical,pixel);
 assert.deepEqual(importSvgToVectorGraphic(svg('<defs><rect id="r" width="20" height="10"/></defs><use href="#r" x="6pc" y="25.4mm"/>')),importSvgToVectorGraphic(svg('<defs><rect id="r" width="20" height="10"/></defs><use href="#r" x="96" y="96"/>')));
 assert.throws(()=>importSvgToVectorGraphic(svg('<defs><symbol id="tile" viewBox="0 0 100mm 50"><rect width="10" height="10"/></symbol></defs><use href="#tile" width="1in" height="1in"/>')),/viewBox/);
});
