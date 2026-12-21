import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {VectorPath} from './vectorForge';
import {
 addArtboardPreset,addPalettePreset,applyPaletteSwatch,artboardGuide,drawingSwatches,loadVectorForgePresets,
 paletteTargets,removeForgePreset,swatchContrast,VECTOR_FORGE_PRESETS_KEY,
} from './vectorForgePresets';

function storage(){
 let raw:string|null=null;
 return {getItem:()=>raw,setItem:(_key:string,value:string)=>{raw=value;}};
}
const path:VectorPath={name:'Tank',closed:true,fill:'#abcdef',stroke:'#142233',width:2,
 nodes:[{x:30,y:0,out:[40,12]},{x:90,y:50},{x:6,y:44}]};
test('extracts unique paint swatches in reading order, with legacy and multi-stop gradient support',()=>{
 const paths:VectorPath[]=[path,{...path,stroke:'#ABCDEF',fill:'none',gradient:{kind:'linear',angle:42,stops:[
  {offset:0,color:'#10AB02'},{offset:.5,color:'#2c6e98',opacity:.25},{offset:1,color:'#abcdef'},
 ]}},{...path,width:0,stroke:'#224466',gradient:{from:'#ABCD12',to:'#101112',angle:0}},
 {...path,closed:false,stroke:'none',fill:'#101020'}];
 assert.deepEqual(drawingSwatches({paths}),['#abcdef','#142233','#10ab02','#2c6e98','#abcd12','#101112']);
});
test('apply affects only selected paint and never wipes gradient geometry, other stops or path points',()=>{
 const radial:VectorPath={...path,gradient:{kind:'radial',centerX:40,centerY:57,radius:72,stops:[
  {offset:0,color:'#112233'},{offset:.4,color:'#334455',opacity:.4},{offset:1,color:'#667788'},
 ]}};
 const prior=structuredClone(radial);
 assert.ok(!paletteTargets(radial).some(t=>t.value==='fill'));
 assert.deepEqual(applyPaletteSwatch(radial,'stop:1','#A1B2C3'),{
  ...radial,gradient:{...radial.gradient,stops:[{offset:0,color:'#112233'},{offset:.4,color:'#a1b2c3',opacity:.4},{offset:1,color:'#667788'}]},
 });
 assert.deepEqual(radial,prior);
 assert.equal(applyPaletteSwatch({...radial,width:0},'stroke','#124578').width,4);
 assert.equal(applyPaletteSwatch(path,'fill','#102030').fill,'#102030');
 const legacy:VectorPath={...path,gradient:{from:'#102030',to:'#506070',angle:65}};
 assert.deepEqual(applyPaletteSwatch(legacy,'stop:1','#aabbcc').gradient,{from:'#102030',to:'#aabbcc',angle:65});
 assert.throws(()=>applyPaletteSwatch(radial,'fill','#102030'));
 assert.throws(()=>applyPaletteSwatch(path,'stroke','url(https://invalid.example)'));
});
test('compare opaque swatches with stable relative luminance and no quality score',()=>{
 assert.equal(swatchContrast('#ffffff','#000000'),21);
 assert.equal(swatchContrast('#112233','#112233'),1);
 assert.ok(Math.abs(swatchContrast('#777777','#ffffff')-4.478)<.001);
 assert.equal(swatchContrast('#777777','#ffffff'),swatchContrast('#ffffff','#777777'));
});
test('saved palettes and explicit artboard frames are separate and session independent',()=>{
 const store=storage();
 const palette=addPalettePreset(store,' Night sea ',['#102030','#ABCDEF']);
 const board=addArtboardPreset(store,{name:'Portrait safe',width:1080,height:1920,margin:10});
 assert.deepEqual(loadVectorForgePresets(store),{version:1,palettes:[{...palette,name:'Night sea',colors:['#102030','#abcdef']}],artboards:[board]});
 assert.deepEqual(artboardGuide(board),{frame:{x:218.75,y:0,width:562.5,height:1000},safe:{x:275,y:100,width:450,height:800}});
 const wide=artboardGuide({name:'Wide',width:1920,height:1080,margin:0});
 assert.deepEqual(wide.frame,wide.safe);
 removeForgePreset(store,'palettes',palette.id);
 assert.deepEqual(loadVectorForgePresets(store).artboards,[board]);
});
test('reject corrupt, unknown, quota and invalid geometry without dropping existing presets',()=>{
 const store=storage();
 const before=addPalettePreset(store,'Blue',['#0000ff']);
 const saved=store.getItem()!;
 assert.throws(()=>addArtboardPreset(store,{name:'Bad',width:10,height:200,margin:10}));
 assert.throws(()=>addPalettePreset(store,'Dupes',['#0000ff','#0000FF']),/unique/);
 const quota={...store,setItem:()=>{throw Error('quota');}};
 assert.throws(()=>removeForgePreset(quota,'palettes',before.id),/left unchanged/);
 assert.equal(store.getItem(),saved);
 for(const payload of ['polluted',JSON.stringify({version:2,palettes:[],artboards:[]}),
  JSON.stringify({version:1,palettes:[{...before,colors:['javascript:alert(1)']}],artboards:[]})]){
  store.setItem(VECTOR_FORGE_PRESETS_KEY,payload);
  assert.throws(()=>addPalettePreset(store,'New',['#000000']),/left unchanged/);
  assert.equal(store.getItem(),payload);
 }
});
