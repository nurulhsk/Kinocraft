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
