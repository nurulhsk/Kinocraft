import test from 'node:test';
import assert from 'node:assert/strict';
import {revisePulseDesign} from './pulseRevision';
import {inspectPulseDesign} from './pulseDesignValidation';
import type {Scene,CanvasElement} from '../types/studio';
const layer:CanvasElement={id:'s-directed-1',type:'heading',label:'Narrated statistic',text:'42%',x:10,y:70,width:80,height:10,color:'#222222',fontSize:12,opacity:1,animation:'fade',delay:0,zIndex:1};
const scene:Scene={id:'s',title:'Test',duration:5,caption:'42%',captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#222222',transition:'cut',elements:[layer]};
test('revision improves contrast and size without mutating input or timing',()=>{const before=JSON.stringify(scene);const r=revisePulseDesign([scene]);assert.equal(r.corrected.length,2);assert.equal(inspectPulseDesign(r.scenes).length,0);assert.equal(JSON.stringify(scene),before);assert.equal(r.scenes[0].duration,5);assert.deepEqual(r.scenes[0].captionWindow,scene.captionWindow);assert.equal(r.scenes[0].elements[0].text,'42%');assert.deepEqual(revisePulseDesign(r.scenes).scenes,r.scenes);});
test('manual and locked layers remain untouched',()=>{for(const e of [{...layer,id:'manual'},{...layer,locked:true}]){const s={...scene,elements:[e]};assert.deepEqual(revisePulseDesign([s]).scenes,[s]);}});
