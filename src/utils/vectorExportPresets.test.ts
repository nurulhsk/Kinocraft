import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeExportPreset,writeExportPreset,readExportPreset,readExportPresetLibrary,addExportPreset} from './vectorExportPresets';

const frame={x:250,y:25,width:500,height:920};
const preset=makeExportPreset('  Portrait matte  ',{mode:'artboard',artboard:frame,longEdge:2000,background:'#00FFAA'});

test('portable snapshot carries active artboard, dimensions and matte but not drawing data',()=>{
 assert.deepEqual(preset,{name:'Portrait matte',options:{mode:'artboard',artboard:frame,longEdge:2000,background:'#00ffaa'}});
 const json=writeExportPreset(preset);
 assert.deepEqual(readExportPreset(json),preset);
 assert.notEqual(preset.options.artboard,frame);
 for(const key of ['paths','description','graphic','imageUrl','url','scope','selectedPathIndex']){
  assert.throws(()=>readExportPreset(JSON.stringify({...JSON.parse(json),[key]:'external'})));
 }
});
test('malformed settings, unknown versions and frames outside the artboard fail closed',()=>{
 for(const config of [{mode:'tight',padding:-1},{mode:'tight'},{mode:'artboard'},
  {mode:'artboard',artboard:{...frame,width:1000}},{mode:'drawing',artboard:frame},
  {mode:'drawing',longEdge:1.5},{mode:'drawing',background:'url(//remote)'},{mode:'drawing',padding:0}])
  assert.throws(()=>makeExportPreset('Safe',{longEdge:1200,background:'transparent',...config}));
 assert.throws(()=>readExportPreset(writeExportPreset(preset).replace('"version": 1','"version": 2')));
 assert.throws(()=>readExportPreset(' '.repeat(8193)));
});
test('browser library preserves order and rejects case-insensitive duplicate names and excessive count',()=>{
 assert.deepEqual(readExportPresetLibrary(JSON.stringify([preset])),[preset]);
 assert.deepEqual(readExportPresetLibrary(null),[]);
 assert.throws(()=>addExportPreset([preset],{...preset,name:'PORTRAIT MATTE'}),/already exists/);
 assert.throws(()=>addExportPreset(Array.from({length:20},(_,i)=>({...preset,name:String(i)})),preset),/20/);
});
