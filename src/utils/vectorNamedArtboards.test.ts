import test from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic,vectorSvg,type VectorGraphic} from './vectorForge';
import {createKinoVectorDocument,downloadKinoVectorDocument,parseKinoVectorDocument} from './vectorForgeDocument';
import {addVectorArtboard,updateVectorArtboard,removeVectorArtboard,namedArtboardGuide,preserveVectorArtboards,validateVectorArtboards,MAX_VECTOR_ARTBOARDS} from './vectorNamedArtboards';
import {createNamedArtboardSvgFile,createVectorSvgFile} from './vectorForgeSvgExport';
import {createVectorHistory,vectorHistoryReducer} from './vectorHistory';
import {recoveryDrawing} from './vectorForgeRecovery';
import {saveVectorGraphic,copySavedVectorGraphic} from './vectorGraphicLibrary';
const art:VectorGraphic={title:'Named test',paths:[
  {name:'Red',closed:true,nodes:[{x:0,y:0},{x:400,y:0},{x:400,y:400},{x:0,y:400}],fill:'#ff0000',stroke:'none',width:0},
  {name:'Blue',closed:true,nodes:[{x:600,y:500},{x:1000,y:500},{x:1000,y:1000},{x:600,y:1000}],fill:'#0000ff',stroke:'none',width:0},
]};
const a={name:'Landscape',x:0,y:0,width:400,height:250,margin:10};
const b={name:'Portrait',x:600,y:500,width:300,height:500,margin:12};
const both=()=>addVectorArtboard(addVectorArtboard(art,a,'artboard-landscape'),b,'artboard-portrait');
test('named boards validate, save and reopen with exact names, geometry, identity and independent safe frames',()=>{
 const doc=both();
 assert.equal(art.artboards,undefined);assert.strictEqual(doc.paths,art.paths);
 assert.deepEqual(namedArtboardGuide(doc.artboards![0]),{frame:{x:0,y:0,width:400,height:250},safe:{x:10,y:10,width:380,height:230}});
 assert.deepEqual(namedArtboardGuide(doc.artboards![1]),{frame:{x:600,y:500,width:300,height:500},safe:{x:612,y:512,width:276,height:476}});
 const reopened=parseKinoVectorDocument(downloadKinoVectorDocument(doc).json).graphic;
 assert.deepEqual(reopened.artboards,doc.artboards);
 assert.deepEqual(reopened,createKinoVectorDocument(doc).graphic);
});
test('artboard edit/add/remove are independent undoable artwork history changes',()=>{
 const doc=both();
 let history=createVectorHistory({graphic:doc,selection:{path:0,node:0}});
 const edit=updateVectorArtboard(doc,'artboard-landscape',{...a,name:'Wide revised',width:500});
 history=vectorHistoryReducer(history,{type:'update',apply:s=>({...s,graphic:edit})});
 assert.equal(history.past.length,1);assert.equal(history.now.graphic.artboards![0].width,500);
 assert.deepEqual(history.now.graphic.artboards![1],doc.artboards![1]);
 history=vectorHistoryReducer(history,{type:'undo'});assert.deepEqual(history.now.graphic,doc);
 history=vectorHistoryReducer(history,{type:'redo'});assert.deepEqual(history.now.graphic,edit);
 const deleted=removeVectorArtboard(edit,'artboard-landscape');
 history=vectorHistoryReducer(history,{type:'update',apply:s=>({...s,graphic:deleted})});
 assert.equal(history.now.graphic.artboards!.length,1);
 history=vectorHistoryReducer(history,{type:'undo'});assert.deepEqual(history.now.graphic,edit);
 assert.strictEqual(updateVectorArtboard(edit,'artboard-landscape',{...a,name:'Wide revised',width:500}),edit);
 const empty=removeVectorArtboard(deleted,'artboard-portrait');
 assert.deepEqual(empty.artboards,[]);
 assert.deepEqual(preserveVectorArtboards(edit,empty)!.artboards,[]);
 assert.deepEqual(preserveVectorArtboards(doc,{...art,title:'Revised only artwork'})!.artboards,doc.artboards);
 assert.strictEqual(removeVectorArtboard(edit,'artboard-landscape').paths,edit.paths);
});
test('independent SVG frame exports retain full artwork model, unique names, true dimensions and clipping',()=>{
 const doc=both();
 const landscape=createNamedArtboardSvgFile(doc,'artboard-landscape',{longEdge:800,background:'transparent'});
 const portrait=createNamedArtboardSvgFile(doc,'artboard-portrait',{longEdge:1000,background:'#101820'});
 assert.deepEqual([landscape.width,landscape.height],[800,500]);assert.match(landscape.svg,/viewBox="0 0 400 250" overflow="hidden"/);
 assert.deepEqual([portrait.width,portrait.height],[600,1000]);assert.match(portrait.svg,/viewBox="600 500 300 500" overflow="hidden"/);
 assert.match(portrait.svg,/<rect x="600" y="500" width="300" height="500" fill="#101820"\/>/);
 assert.notEqual(landscape.filename,portrait.filename);
 assert.match(landscape.filename,/-1-landscape\.svg$/);assert.match(portrait.filename,/-2-portrait\.svg$/);
 assert.equal(vectorSvg(doc),vectorSvg(art),'legacy full drawing output unchanged');
 assert.deepEqual(createVectorSvgFile(doc,{mode:'drawing',longEdge:1000,background:'transparent'}),createVectorSvgFile(art,{mode:'drawing',longEdge:1000,background:'transparent'}));
 assert.throws(()=>createNamedArtboardSvgFile(doc,'artboard-missing',{longEdge:1000,background:'transparent'}),/no longer/);
});
test('reject malformed, duplicate, oversized, out-of-bounds and invalid-safe-margin boards without touching drawing',()=>{
 const original=both(),snapshot=JSON.stringify(original);
 for(const draft of [{...a,name:'portrait'},{...a,name:'\n'},{...a,x:999,width:2},{...a,width:0},{...a,margin:200},{...a,height:NaN}]){
  assert.throws(()=>addVectorArtboard(original,draft,'artboard-unique'));
  assert.equal(JSON.stringify(original),snapshot);
 }
 assert.throws(()=>addVectorArtboard(original,{...a,name:'Third'},'artboard-landscape'),/unique/);
 assert.throws(()=>validateVectorGraphic({...art,artboards:[{...a,id:'bad'}]}),/identity/);
 assert.throws(()=>validateVectorGraphic({...art,artboards:[{...a,id:'artboard-good',arbitrary:'unsupported'}]}),/Invalid/);
 assert.throws(()=>validateVectorArtboards(Array.from({length:MAX_VECTOR_ARTBOARDS+1},(_,i)=>({...a,id:'artboard-'+i,name:'Board '+i}))),/16/);
});
test('legacy documents have no artboards and opt-in recovery preserves frame geometry but not private names',()=>{
 const legacy=parseKinoVectorDocument(downloadKinoVectorDocument(art).json).graphic;
 assert.equal(legacy.artboards,undefined);
 const doc=both(),recovered=recoveryDrawing(doc);
 assert.deepEqual(recovered.artboards?.map(({x,y,width,height,margin})=>({x,y,width,height,margin})),
   doc.artboards?.map(({x,y,width,height,margin})=>({x,y,width,height,margin})));
 assert.deepEqual(recovered.artboards?.map(b=>b.name),['Artboard 1','Artboard 2']);
 assert.notEqual(recovered.artboards?.[0].id,doc.artboards?.[0].id);
});


test('saved VectorForge library copy reopens the exact named artboards',()=>{
 const memory=new Map<string,string>();
 const storage={getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>{memory.set(key,value);}};
 const doc=both(),saved=saveVectorGraphic(storage,doc);
 assert.deepEqual(copySavedVectorGraphic(storage,saved.id).artboards,doc.artboards);
});
