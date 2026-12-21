import assert from 'node:assert/strict';
import test from 'node:test';
import {vectorSvg,validateVectorGraphic,type VectorGraphic} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {appendVectorPathClipboard,serializeVectorPathClipboard} from './vectorForgePathClipboard';
import {filterOutlinePaths,initializeOutline,prepareOutlineEdit,setOutlineFlag} from './vectorPathOutline';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {visibleVectorPaint} from './vectorPaintExtent';
const square={closed:true,fill:'#445566',stroke:'none',width:0,nodes:[{x:20,y:20},{x:190,y:20},{x:190,y:180},{x:20,y:180}]};
const g:VectorGraphic={title:'Test',paths:[{...square,name:'গোলাপের পাতা'},{...square,name:'Blue'}]};
test('optional metadata is strict and stable in native document, omitted from plain SVG paint',()=>{
 const a=initializeOutline(g)!;
 const hidden=setOutlineFlag(a,'path-1','hidden',true);
 const locked=setOutlineFlag(hidden,'path-2','locked',true);
 const native=parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(locked))).graphic;
 assert.equal(native.paths[0].hidden,true);assert.equal(native.paths[1].locked,true);
 assert.equal(visibleVectorPaint(native.paths[0]),false);
 assert.equal(visibleVectorPaint(native.paths[1]),true);
 assert.doesNotMatch(vectorSvg(native),/গোলাপের পাতা/);
 assert.match(vectorSvg(native),/<title>Blue<\/title>/);
 assert.throws(()=>validateVectorGraphic({...g,paths:[{...g.paths[0],locked:'true'}]}));
 assert.throws(()=>validateVectorGraphic({...a,paths:[a.paths[0],a.paths[0]]}));
});
test('lock guard prevents point changes/removal/order edits but permits new independent paths',()=>{
 const a=initializeOutline(g)!;
 const locked=setOutlineFlag(a,'path-1','locked',true);
 const [p1,p2]=locked.paths;
 assert.equal(prepareOutlineEdit(locked,{...locked,paths:[{...p1,nodes:[{x:24,y:20},...p1.nodes.slice(1)]},p2]}),locked);
 assert.equal(prepareOutlineEdit(locked,{...locked,paths:[p2]}),locked);
 assert.equal(prepareOutlineEdit(locked,{...locked,paths:[p2,p1]}),locked);
 const copy=prepareOutlineEdit(locked,{...locked,paths:[p1,p2,{...p1}]} as VectorGraphic)!;
 assert.equal(copy.paths[0],p1);assert.notEqual(copy.paths[2].pathId,p1.pathId);
 assert.equal(copy.paths[2].locked,undefined);
});
test('legacy numbering, Unicode name/status filtering, editable clipboard copies',()=>{
 const a=initializeOutline(g)!;
 const b=setOutlineFlag(a,'path-1','hidden',true);
 assert.deepEqual(filterOutlinePaths(b.paths,'গোলাপের','hidden').map(r=>r.index),[0]);
 assert.deepEqual(filterOutlinePaths(b.paths,'গোলাপের','visible'),[]);
 const copied=appendVectorPathClipboard(b,serializeVectorPathClipboard(b,[0])).graphic;
 assert.equal(copied.paths[2].hidden,true);
 assert.equal(copied.paths[2].pathId,undefined);
 assert.notEqual(prepareOutlineEdit(b,copied)?.paths[2].pathId,b.paths[0].pathId);
});

test('tight SVG crop ignores hidden extent while including locked painted rows',()=>{
 const a=initializeOutline({...g,paths:[g.paths[0],{...g.paths[1],nodes:[{x:650,y:600},{x:850,y:600},{x:850,y:850},{x:650,y:850}]}]})!;
 const b=setOutlineFlag(setOutlineFlag(a,'path-1','hidden',true),'path-2','locked',true);
 const svg=createVectorSvgFile(b,{mode:'tight',longEdge:512,padding:0,background:'transparent'});
 assert.deepEqual(svg.frame,{x:650,y:600,width:200,height:250});
 assert.doesNotMatch(svg.svg,/গোলাপের পাতা/);
});
