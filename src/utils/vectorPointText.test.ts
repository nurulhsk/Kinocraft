import test from 'node:test';
import assert from 'node:assert/strict';
import {createVectorPointText,validateVectorPointTexts,vectorSvgWithText} from './vectorTextTool';
import {validateVectorGraphic,vectorSvg,vectorDataUrl,type VectorGraphic} from './vectorForge';
import {downloadKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {createVectorSvgFile} from './vectorForgeSvgExport';
import {recoveryDrawing} from './vectorForgeRecovery';
import {createVectorHistory,vectorHistoryReducer as r} from './vectorHistory';
const t=createVectorPointText({id:'text-test',text:'কৃষক & < किसान > Farmer\n  next 🌾',x:100,y:300,align:'left',letterSpacing:2,fill:'#ffcc00'});
const shape={name:'test',closed:true,nodes:[{x:10,y:10},{x:300,y:10},{x:10,y:300}],fill:'#102030',stroke:'none',width:0};
const doc=(paths:VectorGraphic['paths']=[]):VectorGraphic=>({title:'Artwork',paths,texts:[t]});
test('persistent native text-only and mixed documents reopen with Unicode and exact style',()=>{
 for(const paths of [[],[shape]]){
  const x=doc(paths),copy=parseKinoVectorDocument(downloadKinoVectorDocument(x).json).graphic;
  assert.deepEqual(copy,validateVectorGraphic(x));
  assert.deepEqual(recoveryDrawing(x).texts,[t]);
  const svg=vectorSvg(x);
  assert.ok(svg.includes('কৃষক &amp; &lt; किसान &gt; Farmer'));
  assert.deepEqual(importSvgToVectorGraphic(svg).texts,[t]);
  assert.deepEqual(importSvgToVectorGraphic(createVectorSvgFile(x,{mode:'drawing',longEdge:720,background:'transparent'}).svg).texts,[t]);
  assert.equal(decodeURIComponent(vectorDataUrl(x).split(',')[1]),svg);
  assert.equal((vectorSvgWithText(x,[t]).match(/<text /g)??[]).length,1);
  assert.throws(()=>createVectorSvgFile(x,{mode:'tight',longEdge:720,background:'transparent'}),/font metrics/);
 }
});
test('point text validation rejects duplicate, unsafe XML, invalid coordinates, altered imported markup',()=>{
 for(const change of [{text:'\ud800'},{text:'\x01'},{x:NaN},{fontSize:401},{id:'x<y'},{untrusted:'x'}]){
  assert.throws(()=>validateVectorPointTexts([{...t,...change}]));
 }
 assert.throws(()=>validateVectorPointTexts([t,t]),/Duplicate/);
 assert.throws(()=>validateVectorGraphic({title:'Empty',paths:[]}));
 assert.throws(()=>importSvgToVectorGraphic(vectorSvg(doc()).replace('font-size="64"','font-size="96"')),/modified/);
 assert.throws(()=>importSvgToVectorGraphic(vectorSvg(doc()).replace('viewBox="0 0 1000 1000"','viewBox="0 0 500 500"')),/full original/);
});
test('actual vector history adds, modifies and removes persistent text with undo and redo',()=>{
 let h=createVectorHistory<VectorGraphic|undefined>({graphic:undefined,selection:{path:0,node:0}});
 const write=(graphic:VectorGraphic|undefined)=>{h=r(h,{type:'update',apply:old=>({...old,graphic})});};
 write(doc());write({...doc(),texts:[{...t,x:350,text:'Edited'}]});write(undefined);
 h=r(h,{type:'undo'});assert.equal(h.now.graphic?.texts?.[0].x,350);
 h=r(h,{type:'undo'});assert.deepEqual(h.now.graphic?.texts,[t]);
 h=r(h,{type:'redo'});assert.equal(h.now.graphic?.texts?.[0].text,'Edited');
 h=r(h,{type:'redo'});assert.equal(h.now.graphic,undefined);
});
