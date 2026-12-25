import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clipWindow,clipVisible,editClip,snapClipDelta} from './layerClips';
test('legacy layers fill the scene',()=>{assert.deepEqual(clipWindow({},5),{start:0,end:5});assert.equal(clipVisible({},5,5),true)});
test('trimmed clips are visible only inside window',()=>{const e={clipWindow:{start:1,end:3}};assert.equal(clipVisible(e,0,5),false);assert.equal(clipVisible(e,1,5),true);assert.equal(clipVisible(e,3,5),false);assert.equal(clipVisible({...e,hidden:true},2,5),false)});
test('movement preserves duration and clamps',()=>{assert.deepEqual(editClip({start:1,end:3},'move',10,5),{start:3,end:5});assert.deepEqual(editClip({start:1,end:3},'move',-10,5),{start:0,end:2})});
test('trim respects minimum length and boundaries',()=>{const w={start:1,end:3};assert.equal(editClip(w,'start',10,5).start,3-1/60);assert.equal(editClip(w,'end',10,5).end,5);assert.equal(editClip(w,'end',-10,5).end,1+1/60)});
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
test('owner verdict: stagger never moves the setting, objects stagger among themselves',()=>{
  const patches=staggerLayerInOut([
    layer('backdrop',9,{label:'Director backdrop: Climate',width:100,height:100,exitAnimation:'none'}),
    layer('effect',9.5,{label:'Director background effect v11',x:-1.5,y:-1.5,width:103,height:103,exitAnimation:'none'}),
    layer('boat',10,{label:'Director subject visual: Boat',x:30,y:40,width:40,height:30,exitAnimation:'slide-left-out'}),
    layer('lighthouse',11,{label:'Director relation visual: Lighthouse',x:70,y:30,width:20,height:40}),
    layer('grade',30,{label:'Director grade overlay',width:100,height:100,exitAnimation:'none'}),
    layer('grain',31,{label:'Sentence illustration / market / Paper grain',width:100,height:100,exitAnimation:'none'}),
    layer('setting',8,{label:'Sentence illustration / market / Setting midground',width:100,height:68,exitAnimation:'none'}),
    layer('ground',7,{label:'Scene Template / colour-block ground',width:100,height:100,fullBleed:true,exitAnimation:'none'}),
    layer('pattern',0,{label:'Decorative pattern',type:'pattern-visual',width:100,height:100,animation:'none',exitAnimation:'none'}),
  ],4);
  // No setting layer is patched: no delayed start, no early end, and
  // above all no fade-out exit invented for the backdrop.
  for(const id of ['backdrop','effect','grade','grain','setting','ground','pattern'])
    assert.equal(patches.has(id),false,id+' holds the full scene');
  // Objects take the first stagger slots themselves.
  assert.equal(patches.get('boat')!.clipWindow!.start,0);
  assert.equal(patches.get('boat')!.exitAnimation,'slide-left-out','chosen exit kept');
  assert.ok(patches.get('lighthouse')!.clipWindow!.start>0);
  assert.ok(patches.get('lighthouse')!.clipWindow!.end<4);
  // Her own added full-frame layer is hers: stagger still applies.
  const own=staggerLayerInOut([
    layer('photo',1,{label:'My photo',width:100,height:100,fullBleed:true,manualAdded:true}),
    layer('boat2',2,{label:'Director subject visual: Boat',width:40,height:30}),
  ],4);
  assert.ok(own.has('photo'),'manual layer never treated as setting');
  // Backdrop + one object: nothing to stagger, background untouched.
  assert.equal(staggerLayerInOut([
    layer('backdrop',9,{label:'Director backdrop: Climate',width:100,height:100,exitAnimation:'none'}),
    layer('boat',10,{label:'Director subject visual: Boat',width:40,height:30}),
  ],4).size,0);
});
test('owner verdict: stagger never moves a foreground ground band',()=>{
  // The wide reed/road foreground band is setting, not an object:
  // stagger used to patch it like one, inventing a fade-out exit
  // so the ground left before the cut and eating a stagger slot.
  const patches=staggerLayerInOut([
    layer('hero',8,{label:'Sentence illustration / ship-boat / Hero ship-boat',x:26,y:45,width:62,height:55}),
    layer('detail',10,{label:'Sentence illustration / ship-boat / Sentence details bell / Bell',x:70,y:30,width:16,height:24}),
    layer('reed',12,{label:'Sentence illustration / ship-boat / Foreground and people / Riverbank reed',x:6,y:72,width:93,height:23,exitAnimation:'none'}),
    layer('river',5,{label:'Sentence illustration / ship-boat / Setting midground / Riverbank river',x:0,y:48,width:100,height:52,exitAnimation:'none'}),
  ],4);
  assert.equal(patches.has('reed'),false,'foreground band holds the full scene');
  assert.equal(patches.has('river'),false,'setting band holds the full scene');
  assert.equal(patches.get('hero')!.clipWindow!.start,0,'objects take the first slots');
  assert.ok(patches.get('detail')!.clipWindow!.start>0);
});
