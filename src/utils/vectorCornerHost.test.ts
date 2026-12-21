import test from 'node:test';
import assert from 'node:assert/strict';
import {pathData,validateVectorGraphic,vectorSvg,type VectorPath,type VectorGraphic} from './vectorForge';
import {createKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {parseVectorRecovery,recoveryDrawing} from './vectorForgeRecovery';

const triangle:VectorPath={name:'Rounded cutaway',closed:true,fill:'#427fc1',stroke:'none',width:0,
 nodes:[{x:120,y:180},{x:740,y:200},{x:420,y:690}]};
const drawing=(path:VectorPath):VectorGraphic=>({title:'Cutaway',paths:[path]});
const tight={mode:'tight',longEdge:600,background:'transparent'} as const;

test('native and recovery drafts retain only editable radius and original anchors',()=>{
 const path={...triangle,cornerRadius:120};
 const doc=createKinoVectorDocument(drawing(path));
 assert.deepEqual(parseKinoVectorDocument(JSON.stringify(doc)),doc);
 assert.equal(doc.graphic.paths[0].cornerRadius,120);
 assert.deepEqual(doc.graphic.paths[0].nodes,triangle.nodes);
 const captured=recoveryDrawing(drawing(path));
 const restored=parseVectorRecovery(JSON.stringify({version:1,enabled:true,draft:{capturedAt:1,graphic:captured}})).draft!.graphic;
 assert.equal(restored.paths[0].cornerRadius,120);
 assert.deepEqual(restored.paths[0].nodes,triangle.nodes);
 assert.equal(pathData(restored.paths[0]),pathData(path));
 assert.doesNotMatch(JSON.stringify(captured),/Rounded cutaway/);
});
test('tight crop and effect envelope use the same live cubic as the serializers; old anchors do not inflate the crop',()=>{
 const rounded={...triangle,cornerRadius:120};
 const source=createVectorSvgFile(drawing(triangle),tight);
 const output=createVectorSvgFile(drawing(rounded),tight);
 assert.ok(output.frame.x>source.frame.x&&output.frame.y>source.frame.y);
 assert.ok(output.frame.width<source.frame.width&&output.frame.height<source.frame.height);
 assert.ok(output.svg.includes(pathData(rounded)));
 assert.ok(vectorSvg(drawing(rounded)).includes(pathData(rounded)));
 assert.match(pathData(rounded),/ C /);
 assert.doesNotMatch(pathData(triangle),/ C /);
 const shadow={color:'#000000',offsetX:40,offsetY:-20,blur:10,opacity:.5};
 const effect=createVectorSvgFile(drawing({...rounded,shadow}),tight);
 assert.ok(effect.frame.width>output.frame.width&&effect.frame.y<output.frame.y);
});
test('compound radius is rejected by native validator, and malformed recovery is fail-closed',()=>{
 const compound={...triangle,contours:[[{x:330,y:300},{x:430,y:300},{x:360,y:400}]]};
 assert.ok(pathData(compound).match(/ M /));
 const bad={...compound,cornerRadius:60};
 assert.throws(()=>validateVectorGraphic(drawing(bad)),/compound/);
 assert.throws(()=>createKinoVectorDocument(drawing(bad)),/compound/);
 assert.throws(()=>parseVectorRecovery(JSON.stringify({version:1,enabled:true,draft:{capturedAt:1,graphic:drawing(bad)}})),/No drawing was restored/);
 assert.equal(createKinoVectorDocument(drawing({...compound,cornerRadius:0})).graphic.paths[0].cornerRadius,undefined);
 assert.equal(pathData(bad),pathData(compound),'drawing guard retains original compound geometry without applying rounding');
});

test('live rounded masked artwork reuses exact clip cubic, geometry-only tight crop and editable stack/recovery data',()=>{
 const mask:VectorPath={...triangle,name:'Live mask',fill:'none',cornerRadius:120};
 const target:VectorPath={name:'Paint stack',closed:true,fill:'none',stroke:'none',width:0,
  nodes:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1000},{x:0,y:1000}],
  paintStack:[{kind:'fill',color:'#22aa55',opacity:.5},{kind:'stroke',stroke:'#663399',width:35,enabled:false}]};
 const clipped:VectorGraphic={title:'Round live mask',paths:[target,mask],clips:[{target:0,source:1,rule:'evenodd'}]};
 const plain={...clipped,paths:[target,{...mask,cornerRadius:undefined}]};
 const rounded=createVectorSvgFile(clipped,tight),raw=createVectorSvgFile(plain,tight);
 assert.match(rounded.svg,/<clipPath id="forge-clip-0"/);
 assert.ok(rounded.svg.includes(`<path d="${pathData(mask)}" clip-rule="evenodd"`));
 assert.match(rounded.svg,/fill="#22aa55" stroke="none" fill-opacity="0.5"/);
 assert.doesNotMatch(rounded.svg,/<title>Live mask<\/title>/);
 assert.ok(rounded.frame.x>raw.frame.x&&rounded.frame.width<raw.frame.width);
 const restored=recoveryDrawing(parseKinoVectorDocument(JSON.stringify(createKinoVectorDocument(clipped))).graphic);
 assert.equal(restored.paths[1].cornerRadius,120);
 assert.deepEqual(restored.paths[0].paintStack,target.paintStack);
 assert.deepEqual(restored.clips,clipped.clips);
 assert.equal(pathData(restored.paths[1]),pathData(mask));
 assert.throws(()=>validateVectorGraphic({...clipped,paths:[{...target,glow:{mode:'outer',color:'#ffffff',radius:4,opacity:.5}},mask]}),/not supported/);
});
