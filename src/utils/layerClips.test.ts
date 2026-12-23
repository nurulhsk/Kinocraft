import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clipWindow,clipVisible,editClip,snapClipDelta} from './layerClips';
test('legacy layers fill the scene',()=>{assert.deepEqual(clipWindow({},5),{start:0,end:5});assert.equal(clipVisible({},5,5),true)});
test('trimmed clips are visible only inside window',()=>{const e={clipWindow:{start:1,end:3}};assert.equal(clipVisible(e,0,5),false);assert.equal(clipVisible(e,1,5),true);assert.equal(clipVisible(e,3,5),false);assert.equal(clipVisible({...e,hidden:true},2,5),false)});
test('movement preserves duration and clamps',()=>{assert.deepEqual(editClip({start:1,end:3},'move',10,5),{start:3,end:5});assert.deepEqual(editClip({start:1,end:3},'move',-10,5),{start:0,end:2})});
test('trim respects minimum length and boundaries',()=>{const w={start:1,end:3};assert.equal(editClip(w,'start',10,5).start,3-1/30);assert.equal(editClip(w,'end',10,5).end,5);assert.equal(editClip(w,'end',-10,5).end,1+1/30)});
test('snap uses nearest edge',()=>{assert.equal(snapClipDelta({start:1,end:3},'move',.91,[4],.2),1)});
test('shortened scene clamps stale windows',()=>{assert.deepEqual(clipWindow({clipWindow:{start:4,end:5}},3),{start:3,end:3});assert.equal(clipVisible({clipWindow:{start:4,end:5}},3,3),false)});
import {staggerLayerInOut} from './layerClips';
import type {CanvasElement} from '../types/studio';
const layer=(id:string,zIndex:number,patch:Partial<CanvasElement>={}):CanvasElement=>({
  id,type:'image',label:id,x:0,y:0,width:50,height:50,color:'#ffffff',fontSize:16,
  opacity:1,animation:'fade',delay:0,zIndex,...patch,
} as CanvasElement);
test('stagger: layers come back-to-front and go front-to-back',()=>{
  const patches=staggerLayerInOut([
    layer('hero',3),layer('background',1),layer('midground',2),layer('foreground',4),
  ],4);
  const starts=['background','midground','hero','foreground'].map(id=>patches.get(id)!.clipWindow!.start);
  const ends=['background','midground','hero','foreground'].map(id=>patches.get(id)!.clipWindow!.end);
  assert.deepEqual(starts,[0,.18,.36,.54]);
  assert.deepEqual(ends,[4,3.82,3.64,3.46]);
  for(const patch of patches.values())assert.equal(patch.exitAnimation,'fade-out');
});
test('stagger respects locked/hidden, existing windows, chosen animations, short scenes',()=>{
  const patches=staggerLayerInOut([
    layer('a',1,{animation:'pop',exitAnimation:'zoom-out',clipWindow:{start:1,end:3}}),
    layer('b',2,{animation:'none'}),
    layer('locked',3,{locked:true}),
    layer('hidden',4,{hidden:true}),
  ],4);
  assert.equal(patches.size,2);
  assert.ok(patches.get('a')!.clipWindow!.start>=1&&patches.get('a')!.clipWindow!.end<=3);
  assert.equal(patches.get('a')!.animation,'pop');
  assert.equal(patches.get('a')!.exitAnimation,'zoom-out');
  assert.equal(patches.get('b')!.animation,'fade','no-animation layer gains a fade in');
  assert.equal(staggerLayerInOut([layer('a',1),layer('b',2)],1).size,0,'too short: no-op');
  assert.equal(staggerLayerInOut([layer('a',1)],4).size,0,'single layer: no-op');
  // Many layers in a short-ish scene still keep a visible hold each.
  const many=staggerLayerInOut(Array.from({length:12},(_,i)=>layer(`l${i}`,i)),2);
  for(const patch of many.values())
    assert.ok(patch.clipWindow!.end-patch.clipWindow!.start>=0.69,patch.clipWindow!.end-patch.clipWindow!.start+'');
});
