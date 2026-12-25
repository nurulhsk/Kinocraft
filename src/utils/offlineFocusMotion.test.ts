import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {motionPose} from './motionComposer';
import {clipMotionClock} from './bridgeMotionClock';
import {computeElementAnimationState} from './timeline';
const object=(name='watch',over:Partial<CanvasElement>={}):CanvasElement=>({id:name,type:'image',label:'PulseCut object · '+name,x:20,y:25,width:20,height:20,color:'#ff0000',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:2,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 L 0 100 Z',fill:'#ff0000',stroke:'none',strokeWidth:0,opacity:1}]},...over});
const staticLayer=object('house',{x:60,y:30,width:30,height:30,color:'#00ff00',vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 L 0 100 Z',fill:'#00ff00',stroke:'none',strokeWidth:0,opacity:1}]}});
const scene=(caption:string,objects:CanvasElement[]):Scene=>({id:'s',title:'Original silent focus fixture',duration:5,backgroundType:'solid',backgroundColor:'#112233',transition:'cut',caption,elements:objects,captionWindow:{startSec:1,endSec:4.5}});
const run=(caption:string,objects:CanvasElement[])=>directOfflineEditorialScenes([scene(caption,objects)],'16:9');
test('explicit focus selects actual named small object; 60fps center-scale settles, leaves geometric position, unrelated layer and camera unchanged',()=>{
 const e=object('watch',{clipWindow:{start:.5,end:4.5},delay:.15});const a=run('Look closer at the watch.',[staticLayer,e]);const f=a.scenes[0].elements[1],d=a.decisions[0];
 assert.equal(d.targetLayerId,'watch');assert.equal(d.motion,'camera-push');assert.equal(d.motionExecution?.scope,'object:watch');assert.equal(d.motionExecution?.keyCount,4);assert.deepEqual(a.scenes[0].elements[0],staticLayer);assert.equal(a.scenes[0].cameraMotion,undefined);
 let last=1;for(let frame=30;frame<=270;frame++){const t=frame/60,c=clipMotionClock(e.clipWindow!,t),p=motionPose(f,c.time,c.duration);
 assert.ok(p.scale>=last-1e-8&&p.scale<=1.1000001);assert.equal(p.x,e.x);assert.equal(p.y,e.y);if(t<d.motionExecution!.cueSec!-.001)assert.equal(p.scale,1);last=p.scale;
 assert.ok(Number.isFinite(computeElementAnimationState(f,c.time,c.duration).opacity));}
 assert.equal(last,1.1);assert.equal(e.motionTracks,undefined);assert.equal(d.modelAppliedAxes.includes('motion'),false);
});
test('dynamic new subject names support Bengali and Hindi exact-label focus, including Bengali definite suffix',()=>{
 for(const [label,caption] of [['মাটির প্রদীপ','মাটির প্রদীপটা কাছে থেকে দেখাও।'],['सीप','सीप को करीब से दिखाओ।'],['compass needle','Magnify the compass needle.']]){
 const a=run(caption,[object(label)]);assert.equal(a.decisions[0].motionExecution?.keyCount,4,caption);assert.equal(motionPose(a.scenes[0].elements[0],5,5).scale,1.1);
 }
});
test('explicit static subject hold clears automatically generated entrance, loop and exit but preserves clip and other objects',()=>{
 const e=object('seashell',{animation:'zoom-in',loopAnimation:'heartbeat',exitAnimation:'fade-out',delay:.25,clipWindow:{start:.5,end:4.5}});
 const a=run('Keep the seashell still.',[staticLayer,e]);const t=a.scenes[0].elements[1];assert.equal(a.decisions[0].motion,'still');assert.equal(t.animation,'none');assert.equal(t.loopAnimation,'none');assert.equal(t.exitAnimation,'none');assert.equal(t.delay,e.delay);assert.deepEqual(t.clipWindow,e.clipWindow);assert.deepEqual(a.scenes[0].elements[0],staticLayer);
});
test('negative, unmatched, scene-wide, ambiguous and duplicate focus never makes scale keys',()=>{
 for(const caption of ['Do not zoom in on the watch.','Zoom in on the whole scene and the watch.','Magnify the shell.','Look closer at the watch and compass.','Zoom in on the watch but do not zoom on the watch.']){
 const a=run(caption,[object(),object('compass',{x:50})]);assert.ok(a.scenes[0].elements.every(e=>!e.motionTracks),caption);
 }
 const a=run('Look closer at the watch.',[object(),object('watch',{id:'second',locked:true,x:50})]);assert.ok(a.scenes[0].elements.every(e=>!e.motionTracks));
});
test('manual/native/full-bleed/source layers and constrained clips are preserved; insufficient margin or collision refuses zoom',()=>{
 for(const e of [object('watch',{locked:true}),object('watch',{manualEdit:true}),object('watch',{manualFields:['animation']}),object('watch',{motionTracks:{scale:[{at:0,value:1,easing:'linear'},{at:1,value:1.4,easing:'linear'}]}}),object('watch',{fullBleed:true}),object('watch',{label:'Imported watch'})]){
 const a=run('Look closer at the watch.',[e]);assert.deepEqual(a.scenes[0].elements[0],e);
 }
 for(const e of [object('watch',{x:2}),object('watch',{clipWindow:{start:1,end:1.5}})])assert.equal(run('Look closer at the watch.',[e]).scenes[0].elements[0].motionTracks,undefined);
 const a=run('Look closer at the watch.',[object(),object('compass',{x:40.1,width:5})]);assert.equal(a.scenes[0].elements[0].motionTracks,undefined);
});

test('production export renderer commands rasterize to real synthetic pixels: focal object grows, background and neighboring object remain byte-identical',async()=>{
 const {drawSceneToCanvas}=await import('./videoExporter');const {default:sharp}=await import('sharp');
 const a=run('Look closer at the watch.',[staticLayer,object()]);const s=a.scenes[0];
 const prior=globalThis.Path2D;globalThis.Path2D=class {constructor(readonly d:string){}} as unknown as typeof Path2D;
 // Deliberately narrow software test backend for rectilinear paths only.
 // It executes actual drawSceneToCanvas, transforms, vector geometry and
 // colors, then rasterizes recorded SVG drawing commands with librsvg.
 // It is not a browser screenshot or full Canvas2D conformance proof.
 type State={x:number;y:number;sx:number;sy:number;alpha:number;fill:string};
 async function frame(time:number){
  let state:State={x:0,y:0,sx:1,sy:1,alpha:1,fill:'#000000'};const stack:State[]=[];const paths:string[]=[];
  const transform=()=>`matrix(${state.sx} 0 0 ${state.sy} ${state.x} ${state.y})`;
  const style=()=>`fill="${state.fill}" fill-opacity="${state.alpha}" transform="${transform()}"`;
  const ctx={get globalAlpha(){return state.alpha;},set globalAlpha(v:number){state.alpha=v;},get fillStyle(){return state.fill;},set fillStyle(v:string){state.fill=v;},
    save(){stack.push({...state});},restore(){state=stack.pop()!;},fillRect(x:number,y:number,w:number,h:number){paths.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style()}/>`);},
    translate(x:number,y:number){state.x+=x*state.sx;state.y+=y*state.sy;},scale(x:number,y:number){state.sx*=x;state.sy*=y;},rotate(){throw Error('fixture does not rotate');},beginPath(){},rect(){},clip(){},fill(p:{d:string}){paths.push(`<path d="${p.d}" ${style()}/>`);},stroke(){throw Error('fixture has no stroke');}};
  drawSceneToCanvas(ctx as unknown as CanvasRenderingContext2D,s,time,400,400,false,new Map());assert.equal(stack.length,0);assert.equal(paths.length,3);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">${paths.join('')}</svg>`;
  return sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
 }
 try{
 const first=await frame(1),last=await frame(4.5);
 const count=(b:Buffer,r:number,g:number,bl:number)=>{let n=0;for(let i=0;i<b.length;i+=3)if(b[i]===r&&b[i+1]===g&&b[i+2]===bl)n++;return n;};
 assert.equal(count(first,255,0,0),6400);assert.equal(count(last,255,0,0),7744);assert.equal(count(first,0,255,0),14400);assert.equal(count(last,0,255,0),14400);
 for(let y=0;y<400;y++)for(let x=0;x<400;x++)if(x>=240||y<90||y>=190){const i=3*(y*400+x);assert.equal(first[i],last[i]);assert.equal(first[i+1],last[i+1]);assert.equal(first[i+2],last[i+2]);}
 }finally{globalThis.Path2D=prior;}
});
test('positive local focus can coexist with a distinct instruction to keep the background fixed',()=>{
 const a=run('Look closer at the watch; keep the background fixed.',[staticLayer,object()]);assert.equal(a.decisions[0].motionExecution?.keyCount,4);assert.deepEqual(a.scenes[0].elements[0],staticLayer);
});
test('actual Vector Forge part label, not fixed catalog, binds to an independent vector layer; native linked parts remain unaltered',()=>{
 const e=object('instrument',{label:'Vector Forge / brass compass',vectorForge:undefined,vectorGraphic:{title:'brass compass',paths:[{name:'Compass',nodes:[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}],closed:true,fill:'#ff0000',stroke:'none',width:0}]}});
 const a=run('Look closer at the brass compass.',[staticLayer,e]);assert.equal(a.decisions[0].targetLayerId,e.id);assert.equal(a.decisions[0].motionExecution?.keyCount,4);assert.deepEqual(a.scenes[0].elements[1].vectorGraphic,e.vectorGraphic);
 const manual={...e,manualEdit:true};assert.deepEqual(run('Look closer at the brass compass.',[manual]).scenes[0].elements[0],manual);
});
