import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendSmartBridge, smartBridgeProject } from './smartBridge';
import type { Scene, CanvasElement } from '../types/studio';
const scene=(title:string,extra:Partial<Scene>={}):Scene=>({id:title,title,duration:5,backgroundType:'solid',backgroundColor:'#111111',transition:'fade',caption:'',elements:[],...extra});
const element=(type:CanvasElement['type'],extra:Partial<CanvasElement>={}):CanvasElement=>({id:type,type,label:type,x:10,y:10,width:50,height:50,color:'#ffffff',fontSize:24,opacity:1,animation:'none',delay:0,zIndex:1,...extra});
const cases:[string,Scene,Scene,string][]=[
 ['short',scene('a'),scene('b',{duration:1}),'cut'],
 ['chapter',scene('Energy'),scene('Chapter 2'),'dip-black'],
 ['urgent',scene('Energy'),scene('Breaking alert'),'cut'],
 ['chart reveal',scene('Energy'),scene('Energy chart',{elements:[element('chart')]}),'cut'],
 ['consecutive charts',scene('Energy',{elements:[element('chart')]}),scene('Energy chart',{elements:[element('line-chart')]}),'cut'],
 ['vertical motion',scene('Energy'),scene('Energy rotor',{elements:[element('graphic-shape',{animation:'slide-up'})]}),'slide-up'],
 ['horizontal motion',scene('Energy'),scene('Energy route',{elements:[element('graphic-shape',{animation:'slide-left'})]}),'slide'],
 ['detail',scene('Forest',{backgroundType:'image'}),scene('Close-up of forest',{backgroundType:'image'}),'zoom'],
 ['photo continuity',scene('Forest habitat',{backgroundType:'image'}),scene('Forest habitat animals',{backgroundType:'image'}),'cut'],
 ['medium change',scene('Forest',{backgroundType:'image'}),scene('Forest illustration'),'cut'],
 ['new subject',scene('Forest'),scene('Economy'),'cut'],
 ['text density',scene('Forest'),scene('Forest facts',{elements:[element('heading'),element('body'),element('callout')]}),'cut'],
 ['hidden chart',scene('Forest'),scene('Forest facts',{elements:[element('chart',{hidden:true})]}),'cut'],
 ['contrast',scene('Forest'),scene('Forest facts',{backgroundColor:'#ffffff'}),'cut'],
 ['Hindi chapter',scene('Forest'),scene('अध्याय दो'),'dip-black'],
 ['Bengali urgency',scene('Forest'),scene('জরুরি সংবাদ'),'cut'],
];
for(const [name,a,b,expected] of cases)test(name,()=>assert.equal(recommendSmartBridge(a,b).transition,expected));
test('caption timing limits duration',()=>assert.ok(recommendSmartBridge(scene('Energy'),scene('Chapter 2',{caption:'Narration'})).duration<=.35));
test('late captions allow longer duration',()=>assert.equal(recommendSmartBridge(scene('Energy'),scene('Chapter 2',{caption:'Narration',captionWindow:{startSec:1,endSec:4}})).duration,.7));
test('repeat dynamic replaced by cut, never dissolve',()=>assert.equal(recommendSmartBridge(scene('Energy'),scene('Energy rotor',{elements:[element('graphic-shape',{animation:'slide-up'})]}),'slide-up').transition,'cut'));
test('manual protected and first scene untouched; no timing mutation',()=>{const a=[scene('Forest'),scene('Forest facts',{transition:'zoom',transitionDuration:.6,transitionSource:'manual'}),scene('Forest habitat')];const b=smartBridgeProject(a);assert.equal(b[0],a[0]);assert.equal(b[1],a[1]);assert.equal(b[2].transitionSource,'smart');assert.equal(b[2].duration,a[2].duration);assert.equal(b[2].elements,a[2].elements);assert.equal(a[2].transition,'fade');});
test('selected bridge may explicitly replace manual',()=>{const a=[scene('Forest'),scene('Forest facts',{transitionSource:'manual'}),scene('Forest habitat')];const b=smartBridgeProject(a,1);assert.equal(b[1].transitionSource,'smart');assert.equal(b[2],a[2]);});
test('camera movement avoids competing animation',()=>{const b=scene('Forest detail',{cameraMotion:{enabled:true,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:2},easing:'smooth',start:0,end:100}});assert.equal(recommendSmartBridge(scene('Forest'),b).transition,'cut');});
test('single scene untouched',()=>{const a=scene('Forest');assert.equal(smartBridgeProject([a])[0],a);});
test('auto bridge never chooses dissolve/blur/wipe (owner verdict)',()=>{for(const [name,a,b] of cases){const t=recommendSmartBridge(a,b).transition;assert.ok(!['dissolve','blur-dissolve','wipe'].includes(t),name+': '+t);}});
