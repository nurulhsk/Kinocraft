import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {enforcePulseFoleyPolicy,finalizePulseFoley} from './pulseFoleyPolicy';
import {enhanceGeneratedScenes} from '../optional/repoLinks/pulseBridge';
import {preserveManualEdits} from './pulseUiCommit';

const cue:NonNullable<CanvasElement['soundFx']>={enabled:true,preset:'pro-bike-bell',trigger:'on-enter',volume:.2,pitchShift:0,brightness:.6,delayOffsetMs:0,physicsCoupling:false,spatialPan:'auto'};
const layer=(id:string,extra:Partial<CanvasElement>={}):CanvasElement=>({id,type:'image',label:'Tree '+id,x:20,y:20,width:30,height:30,color:'#FFFFFF',fontSize:16,opacity:1,animation:'fade',delay:0,zIndex:10,soundFx:{...cue},...extra});
const scene=(caption:string,elements:CanvasElement[]=[],id='s'):Scene=>({id,title:'Scene',duration:4,caption,backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements});
test('legacy Agent visual rebuild with no opt-in strips real bridge-generated cue metadata',()=>{
 const src=scene('The bell rang at dawn in the village');
 const r=enhanceGeneratedScenes([src]);
 assert.ok(r.scenes[0].elements.some(e=>e.soundFx?.enabled),'fixture truly generates cue metadata');
 const result=preserveManualEdits([src],finalizePulseFoley(r.scenes));
 assert.equal(result[0].elements.filter(e=>e.soundFx?.enabled).length,0);
 assert.deepEqual(src.elements,[]);
});
test('explicit legacy opt-in keeps legitimate generated metadata, not a blanket mute',()=>{
 const r=enhanceGeneratedScenes([scene('The bell rang at dawn in the village')]);
 assert.ok(finalizePulseFoley(r.scenes,true)[0].elements.some(e=>e.soundFx?.enabled));
});
test('silence and absent narration prevent auto cues even with explicit opt-in; authored cues survive',()=>{
 for(const caption of ['A moment of silence','The ferry failed to arrive']){
  const generated=scene(caption,[layer('auto'),layer('user',{manualFields:['soundFx'],manualEdit:true}),layer('cleared',{manualFields:['soundFx'],manualEdit:true,soundFx:undefined})]);
  const original=structuredClone(generated);
  const result=finalizePulseFoley([generated],true)[0];
  assert.equal(result.elements[0].soundFx,undefined);
  assert.deepEqual(result.elements[1].soundFx,cue);
  assert.equal(result.elements[2].soundFx,undefined);
  assert.deepEqual(generated,original);
 }
});
test('legacy opt-out preserves manual or locked choices and leaves project media ownership untouched',()=>{
 const authored=[layer('locked',{locked:true}),layer('hidden',{hidden:true}),layer('added',{manualAdded:true}),layer('edited',{manualEdit:true}),layer('field',{manualEdit:true,manualFields:['soundFx']})];
 const generated=scene('Tree',[...authored,layer('auto')]);
 generated.bgmSectionGain=.7;
 generated.manualFields=['bgmSectionGain'];
 const result=enforcePulseFoleyPolicy([generated],false)[0];
 assert.deepEqual(result.elements.slice(0,5),authored);
 assert.equal(result.elements[5].soundFx,undefined);
 assert.equal(result.bgmSectionGain,.7);
 assert.equal(generated.elements[5].soundFx?.enabled,true);
});
test('opt-in never revoices locked authored effects or edits a hand-added scene',()=>{
 const locked=layer('locked',{label:'Director headline',type:'heading',locked:true,soundFx:{...cue,preset:'silk-whoosh'}});
 const manual=scene('A story about a tree',[layer('manual',{soundFx:undefined})],'manual-scene');
 manual.manualAdded=true;
 const first=scene('A story about the tree',[locked,layer('auto',{soundFx:undefined})]);
 const result=finalizePulseFoley([first,manual],true);
 assert.deepEqual(result[0].elements[0],locked);
 assert.strictEqual(result[1],manual);
});
