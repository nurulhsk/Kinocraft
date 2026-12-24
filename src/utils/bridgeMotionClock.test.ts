import test from 'node:test';
import assert from 'node:assert/strict';
import {incomingBridgeMotionTime,outgoingBridgeMotionTime,clipMotionClock} from './bridgeMotionClock';
import {clipVisible} from './layerClips';
import {computeElementAnimationState} from './timeline';
import {motionPose} from './motionComposer';
import type {CanvasElement,Scene,VideoProject} from '../types/studio';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StageCanvas} from '../components/StageCanvas';
import {createDefaultCaptionStyle} from './captionEngine';

const layer:CanvasElement={id:'motion',type:'shape',label:'Motion',x:20,y:30,width:30,height:20,
 color:'#fff',fontSize:20,opacity:1,animation:'slide-up',easing:'linear',animDuration:1,delay:0,
 zIndex:0,clipWindow:{start:.2,end:3},loopAnimation:'float',
 motionTracks:{x:[{at:0,value:20,easing:'ease-in'},{at:1,value:40,easing:'linear'}]}};

test('incoming bridge entrance lead decays continuously, never rewinds at the boundary',()=>{
 const d=.8;
 assert.ok(Math.abs(incomingBridgeMotionTime(0,d,true)-.36)<1e-12);
 assert.equal(incomingBridgeMotionTime(d,d,true),d);
 assert.equal(incomingBridgeMotionTime(0,d,false),0);
 let previous=-1;
 for(let i=0;i<=100;i++){
  const t=i*d/100,clock=incomingBridgeMotionTime(t,d,true);
  assert.ok(clock>=previous);previous=clock;
 }
 assert.ok(d-incomingBridgeMotionTime(d-.000001,d,true)<.000001);
});
test('bridge motion clock rate meets the scene rate at both ends, no lurch when the bridge ends',()=>{
 const d=.8,h=1/6000;
 const rate=(t:number)=>(incomingBridgeMotionTime(t+h,d,true)-incomingBridgeMotionTime(t-h,d,true))/(2*h);
 // Old linear lead ran the clock at a constant 0.55 through the bridge, then
 // jumped to 1.0 at the boundary. The raised-cosine lead keeps the same lead
 // at the start and midpoint but its rate is 1 at both ends.
 assert.ok(Math.abs(incomingBridgeMotionTime(d/2,d,true)-d/2-.18)<1e-12);
 assert.ok(Math.abs(rate(h)-1)<.01,`start rate ${rate(h)}`);
 assert.ok(Math.abs(rate(d-h)-1)<.01,`end rate ${rate(d-h)}`);
 let min=Infinity,max=-Infinity,previousRate=rate(h);
 for(let i=1;i<600;i++){
  const r=rate(i*d/600);
  min=Math.min(min,r);max=Math.max(max,r);
  assert.ok(Math.abs(r-previousRate)<.02,'rate changes smoothly, never steps');
  previousRate=r;
 }
 assert.ok(min>.25&&max<1.001,`rate stays a gentle dip, got ${min}..${max}`);
 // At 60fps the clock never advances more than one frame of scene time.
 for(let i=0;i<Math.ceil(d*60);i++){
  const step=incomingBridgeMotionTime((i+1)/60,d,true)-incomingBridgeMotionTime(i/60,d,true);
  assert.ok(step>0&&step<=1/60+1e-9,`frame step ${step}`);
 }
});
test('incoming/outgoing presentation clock changes actual native motion, without advancing layer visibility',()=>{
 const elapsed=.25,d=.8;
 const incoming=clipMotionClock(layer.clipWindow!,incomingBridgeMotionTime(elapsed,d,true));
 const old=clipMotionClock(layer.clipWindow!,elapsed);
 assert.ok(incoming.time>old.time);
 assert.notDeepEqual(computeElementAnimationState(layer,incoming.time,incoming.duration),computeElementAnimationState(layer,old.time,old.duration));
 // Even if the lead would display a layer early, logical visibility wins.
 assert.equal(clipVisible(layer,.1,3),false);
 const outgoing=clipMotionClock(layer.clipWindow!,outgoingBridgeMotionTime(3,elapsed,d));
 assert.ok(outgoing.time>outgoing.duration);
 const terminal=motionPose(layer,outgoing.duration,outgoing.duration);
 assert.equal(motionPose(layer,outgoing.time,outgoing.duration).x,terminal.x); // actual GSAP keyed endpoint held
 assert.notDeepEqual(computeElementAnimationState(layer,outgoing.time,outgoing.duration),
   computeElementAnimationState(layer,outgoing.duration,outgoing.duration)); // continuing loop life
 assert.equal(clipVisible(layer,3,3),true);
});

test('actual DOM preview StageCanvas uses the continuous bridge entrance clock',()=>{
 const plain:CanvasElement={...layer,id:'incoming-proof',motionTracks:undefined,loopAnimation:'none',clipWindow:{start:.1,end:2},animDuration:.8};
 const previous:Scene={id:'previous',title:'Prior',caption:'',duration:2,transition:'cut',backgroundType:'solid',backgroundColor:'#111',elements:[]};
 const current:Scene={id:'incoming',title:'Incoming',caption:'',duration:2,transition:'dissolve',transitionDuration:.8,backgroundType:'solid',backgroundColor:'#111',elements:[plain]};
 const project:VideoProject={id:'fixture',name:'Bridge',category:'Education',aspectRatio:'16:9',updatedAt:'2026-01-01',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[previous,current]};
 const local=.2,clock=clipMotionClock(plain.clipWindow!,incomingBridgeMotionTime(local,.8,true));
 const expected=computeElementAnimationState(plain,clock.time,clock.duration);
 const noop=()=>{};
 const markup=renderToStaticMarkup(createElement(StageCanvas,{
  project,projectTime:2+local,projectName:'Bridge',previewAtTime:true,aspectRatio:'16:9',
  scene:current,previousScene:previous,sceneLocalTime:local,isPlaying:true,showCaptions:false,
  captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:false,canRedo:false,
  onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,
  onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop,
 }));
 const element=markup.match(/<div[^>]*data-testid="stage-element-incoming-proof"[^>]*>/)?.[0];
 assert.ok(element,'DOM preview renders actual incoming layer instead of raster fallback');
 assert.ok(element.includes(`translate3d(${expected.translateX}px, ${expected.translateY}px, 0)`),element);
 assert.ok(element.includes(`opacity:${expected.opacity}`),element);
});

test('outgoing bridge preview holds its camera end pose and grade like export',()=>{
 // Export draws the outgoing scene whole at its duration (camera end
 // pose, grade, depth/link, blur, typewriter, type motion). Preview
 // used to drop all of those the frame the bridge started, so a
 // push-in scene snapped un-zoomed and ungraded under the dissolve.
 const out:CanvasElement={...layer,id:'outgoing-proof',motionTracks:undefined,loopAnimation:'none',clipWindow:undefined,animation:'none'};
 const previous:Scene={id:'previous',title:'Prior',caption:'',duration:2,transition:'cut',backgroundType:'solid',backgroundColor:'#111',elements:[out],
  cameraMotion:{enabled:true,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:2},easing:'smooth',start:0,end:100},
  colorGrade:{enabled:true,exposure:0,contrast:100,saturation:50,warmth:0,hue:0,fade:0}};
 const current:Scene={id:'incoming',title:'Incoming',caption:'',duration:2,transition:'dissolve',transitionDuration:.8,backgroundType:'solid',backgroundColor:'#111',elements:[]};
 const project:VideoProject={id:'fixture',name:'Bridge',category:'Education',aspectRatio:'16:9',updatedAt:'2026-01-01',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[previous,current]};
 const noop=()=>{};
 const markup=renderToStaticMarkup(createElement(StageCanvas,{
  project,projectTime:2.2,projectName:'Bridge',previewAtTime:true,aspectRatio:'16:9',
  scene:current,previousScene:previous,sceneLocalTime:.2,isPlaying:true,showCaptions:false,
  captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:false,canRedo:false,
  onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,
  onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop,
 }));
 const bridge=markup.slice(markup.indexOf('bridge-outgoing-layer'));
 assert.ok(bridge.includes('saturate(0.5)'),bridge.slice(0,600));
 assert.ok(bridge.includes('scale(2)'),bridge.slice(0,1200));
});

test('owner verdict: generated layers stay manually editable in paused render preview',()=>{
 // PulseCut scenes carry camera/composer/grade, which auto-enter
 // exact render preview. That preview used to be read-only, so no
 // generated layer/typography could be selected or edited by hand.
 const headline:CanvasElement={id:'director-headline',type:'heading',label:'Director headline',text:"There's",
  x:9,y:12,width:60,height:18,color:'#fff',fontSize:64,opacity:1,animation:'fade',delay:0,zIndex:20};
 const scene:Scene={id:'gen',title:'Generated',caption:"There's a beautiful word",duration:4,transition:'cut',
  backgroundType:'solid',backgroundColor:'#cfe3c8',elements:[headline],
  cameraMotion:{enabled:true,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:1.04},easing:'smooth',start:0,end:100}};
 const project:VideoProject={id:'fixture',name:'Gen',category:'Education',aspectRatio:'16:9',updatedAt:'2026-01-01',
  audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[scene]};
 const noop=()=>{};
 const markup=renderToStaticMarkup(createElement(StageCanvas,{
  project,projectTime:1,projectName:'Gen',previewAtTime:true,aspectRatio:'16:9',
  scene,previousScene:null,sceneLocalTime:1,isPlaying:false,showCaptions:false,
  captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:'director-headline',canUndo:false,canRedo:false,
  onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,
  onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop,
 }));
 const element=markup.match(/<div[^>]*data-testid="stage-element-director-headline"[^>]*>/)?.[0];
 assert.ok(element,'generated headline renders');
 assert.ok(element.includes('role="button"'),element);
 assert.ok(element.includes('tabIndex="0"')||element.includes('tabindex="0"'),element);
 assert.ok(element.includes('cursor-grab'),element);
 assert.ok(markup.includes('Delete Director headline'),'selected layer exposes delete');
 assert.ok(markup.includes('Resize Director headline'),'selected layer exposes resize');
});

test('owner verdict: every timeline layer selectable on stage, overlays click-through',()=>{
 // Separate things in the timeline were not editable on screen:
 // the full-frame grade overlay swallowed clicks meant for the
 // subject under it, and a layer whose timing window had not
 // started at the playhead was not rendered at all.
 const subject:CanvasElement={id:'subj',type:'image',label:'Director subject visual: corporations',diagram:true,
  x:30,y:35,width:40,height:40,color:'#fff',fontSize:16,opacity:1,animation:'fade',delay:0,zIndex:10};
 const grade:CanvasElement={id:'grade',type:'image',label:'Director grade overlay',diagram:true,
  x:0,y:0,width:100,height:100,color:'#FF9A3C',fontSize:16,opacity:.2,animation:'fade',delay:0,zIndex:12};
 const late:CanvasElement={id:'late',type:'heading',label:'Director headline',text:'Later',
  x:9,y:12,width:50,height:15,color:'#fff',fontSize:48,opacity:1,animation:'fade',delay:3,zIndex:20,
  clipWindow:{start:3,end:4}};
 const scene:Scene={id:'gen2',title:'Generated',caption:'A line',duration:4,transition:'cut',
  backgroundType:'solid',backgroundColor:'#cfe3c8',elements:[subject,grade,late]};
 const project:VideoProject={id:'fixture',name:'Gen',category:'Education',aspectRatio:'16:9',updatedAt:'2026-01-01',
  audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[scene]};
 const noop=()=>{};
 const markup=renderToStaticMarkup(createElement(StageCanvas,{
  project,projectTime:.5,projectName:'Gen',previewAtTime:true,aspectRatio:'16:9',
  scene,previousScene:null,sceneLocalTime:.5,isPlaying:false,showCaptions:false,
  captionStyle:createDefaultCaptionStyle('karaoke-pill'),selectedElementId:null,canUndo:false,canRedo:false,
  onChangeProjectName:noop,onChangeAspectRatio:noop,onToggleCaptions:noop,onUndo:noop,onRedo:noop,
  onSelectElement:noop,onUpdateElement:noop,onDeleteElement:noop,onDropLibraryAsset:noop,
 }));
 const tag=(id:string)=>markup.match(new RegExp(`<div[^>]*data-testid="stage-element-${id}"[^>]*>`))?.[0]??'';
 assert.ok(tag('subj').includes('role="button"'),'subject selectable under overlay');
 assert.ok(!tag('subj').includes('pointer-events:none'),'subject receives clicks');
 assert.ok(tag('grade').includes('pointer-events:none'),'grade overlay click-through while editing');
 assert.ok(tag('late').includes('role="button"'),'out-of-window layer still on stage, selectable');
});
