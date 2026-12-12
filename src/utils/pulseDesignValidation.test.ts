import test from 'node:test';import assert from 'node:assert/strict';
import {inspectPulseDesign} from './pulseDesignValidation';import type {CanvasElement,Scene} from '../types/studio';
const e:CanvasElement={id:'s-directed-0',label:'Narrated statistic',type:'heading',text:'250 million',x:8,y:82,width:84,height:12,fontSize:12,color:'#eeeeee',opacity:1,animation:'slide-up',delay:0,zIndex:0};
const s:Scene={id:'s',title:'s',caption:'250 million',duration:4,backgroundType:'solid',backgroundColor:'#ffffff',transition:'cut',elements:[e]};
test('reports contrast and small typography without mutation',()=>{const before=JSON.stringify(s);assert.deepEqual(inspectPulseDesign([s]).map(x=>x.code),['design-statistic-font-size','design-base-contrast']);assert.equal(JSON.stringify(s),before);});
test('manual layers and complex backgrounds are protected',()=>{assert.deepEqual(inspectPulseDesign([{...s,elements:[{...e,id:'manual'}]}]),[]);assert.deepEqual(inspectPulseDesign([{...s,backgroundType:'gradient',elements:[{...e,fontSize:32}]}]),[]);});
test('valid statistic passes; out of bounds is reported',()=>{const good={...e,fontSize:32,color:'#111111'};assert.deepEqual(inspectPulseDesign([{...s,elements:[good]}]),[]);assert.equal(inspectPulseDesign([{...s,elements:[{...good,y:95}]}])[0].code,'design-statistic-bounds');});
