import test from 'node:test';import assert from 'node:assert/strict';
import {stylePulseStatistic} from './pulseTypography';import type {CanvasElement,Scene} from '../types/studio';
const e:CanvasElement={id:'s-directed-0',label:'Narrated statistic',type:'heading',text:'123456789 billion',x:8,y:82,width:84,height:12,fontSize:42,color:'#F4F6F8',opacity:1,animation:'slide-up',delay:0,zIndex:0,clipWindow:{start:1,end:4}};
const s:Scene={id:'s',title:'s',caption:e.text!,duration:4,backgroundType:'solid',backgroundColor:'#ffffff',transition:'cut',elements:[e]};
test('long statistics use bounded size and readable color without changing timing',()=>{const r=stylePulseStatistic(e,s,true);assert.equal(r.fontSize,24);assert.equal(r.color,'#000000');assert.equal(r.fontFamily,'display');assert.deepEqual(r.clipWindow,e.clipWindow);assert.equal(e.fontSize,42);});
test('manual text and custom font remain untouched',()=>{for(const x of [{...e,id:'manual'},{...e,fontFamily:'serif' as const},{...e,label:'Title'}])assert.equal(stylePulseStatistic(x,s,false),x);});
test('gradient does not trigger contrast correction',()=>{assert.equal(stylePulseStatistic(e,{...s,backgroundType:'gradient'},false).color,e.color);});
