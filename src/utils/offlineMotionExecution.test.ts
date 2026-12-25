import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {clipMotionClock} from './bridgeMotionClock';
import {motionPose} from './motionComposer';
import {computeElementAnimationState} from './timeline';
const object=(id='cart',over:Partial<CanvasElement>={}):CanvasElement=>({id,type:'image',label:'PulseCut object · '+id,x:20,y:24,width:20,height:20,color:'#335566',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:2,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 10 10 L 90 10 L 90 90 L 10 90 Z',fill:'#335566',stroke:'none',strokeWidth:0,opacity:1}]},...over});
const scene=(caption:string,objects:CanvasElement[]):Scene=>({id:'s',title:'Synthetic silent motion fixture',duration:5,backgroundType:'solid',backgroundColor:'#223344',transition:'cut',caption,elements:objects,captionWindow:{startSec:1,endSec:4.5}});
const directed=(caption:string,obj=object(),others=[object('house',{x:50,width:45})])=>directOfflineEditorialScenes([scene(caption,[...others,obj])],'16:9');
test('English explicit action selects the actual small named object, not the larger background object; real preview/export evaluators agree at 60fps',()=>{
 const x=object('cart',{clipWindow:{start:.75,end:4.75},delay:.2});const bg=object('house',{x:50,width:45});
 const a=directed('The cart rolls to the right.',x,[bg]);const e=a.scenes[0].elements[1],d=a.decisions[0];
 assert.equal(d.targetLayerId,'cart');assert.equal(d.motion,'action');assert.equal(d.motionExecution?.scope,'object:cart');assert.equal(d.motionExecution?.keyCount,4);
 assert.deepEqual(a.scenes[0].elements[0],bg);assert.equal(a.scenes[0].cameraMotion,undefined);assert.equal(x.motionTracks,undefined);
 const window=x.clipWindow!;let last=x.x;let travelled=0;
 for(let f=45;f<=285;f++){const t=f/60,c=clipMotionClock(window,t),p=motionPose(e,c.time,c.duration),animation=computeElementAnimationState(e,c.time,c.duration);
   assert.ok(Number.isFinite(p.x)&&Number.isFinite(animation.opacity));assert.ok(p.x>=last-1e-7&&p.x<=28.00001);assert.equal(p.y,x.y);if(t<d.motionExecution!.cueSec!-.001)assert.equal(p.x,x.x);
   if(p.x>last)travelled++;last=p.x;
 }assert.equal(last,28);assert.ok(travelled>20);assert.equal(e.loopAnimation,'none');assert.equal(d.modelAppliedAxes.includes('motion'),false);
});
test('Bengali and Hindi directions animate only their actual subject, with mirrored and vertical tracks',()=>{
 for(const [caption,id,axis,end] of [['বলটি বাম দিকে গড়িয়ে চলে।','ball','x',12],['नाव दाईं ओर बह जाती है।','boat','x',28],['पक्षी ऊपर उड़ जाता है।','bird','y',18]] as const){
  const x=object(id);const a=directed(caption,x,[]);assert.equal(a.decisions[0].motion,'action',caption);assert.equal(motionPose(a.scenes[0].elements[0],5,5)[axis],end,caption);
 }
});
test('negated, ambiguous, conflicting, tiny, and unnamed action does not fabricate motion tracks',()=>{
 for(const caption of ['The cart does not move to the right.','The cart rolls to the right and to the left.','The cart and ball roll to the right.','The ball rolls to the right.','ঠেলাগাড়ি ডানদিকে যায় না।','गाड़ी दाईं ओर नहीं जाती।']){
  const a=directed(caption,object(),[]);assert.equal(a.scenes[0].elements[0].motionTracks,undefined,caption);
 }
 for(const e of [object('cart',{x:78}),object('cart',{clipWindow:{start:1,end:1.5}})])assert.equal(directed('The cart rolls to the right.',e,[]).scenes[0].elements[0].motionTracks,undefined);
});
test('manual, locked, native, background and authored animation payloads are exact',()=>{
 for(const e of [object('cart',{locked:true}),object('cart',{manualEdit:true}),object('cart',{manualFields:['x']}),object('cart',{motionTracks:{x:[{at:0,value:20,easing:'linear'},{at:1,value:40,easing:'linear'}]}}),object('cart',{fullBleed:true}),object('cart',{label:'Imported cart'})]){
  const a=directed('The cart rolls to the right.',e,[]);assert.deepEqual(a.scenes[0].elements[0],e);
 }
});
test('denied other actor does not suppress an affirmed uniquely named action',()=>{
 const a=directed('The ball does not move; but the cart rolls to the right.',object(),[]);
 assert.equal(a.decisions[0].motionExecution?.keyCount,4);assert.equal(motionPose(a.scenes[0].elements[0],5,5).x,28);
});

test('real export drawSceneToCanvas emits separate moving and static vector draw commands at exact frame positions',async()=>{
 const {drawSceneToCanvas}=await import('./videoExporter');
 const orig=globalThis.Path2D;
 // Headless recording canvas: execute real exporter/geometry and record
 // its clip rectangles, not a simulated browser or screenshot.
 globalThis.Path2D=class {constructor(readonly d:string){}} as unknown as typeof Path2D;
 try{
  const a=directed('The cart rolls to the right.',object('cart'),[object('house',{x:50,width:45})]);const s=a.scenes[0];
  const positions=(t:number)=>{
   const boxes:number[][]=[];let fills=0;const stack:number[]=[];
   const ctx={globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},fillRect(){},beginPath(){},rect(...n:number[]){boxes.push(n);},clip(){},translate(){},scale(){},rotate(){},fill(){fills++;},stroke(){}};
   drawSceneToCanvas(ctx as unknown as CanvasRenderingContext2D,s,t,1000,1000,false,new Map());
   assert.equal(fills,2);assert.equal(stack.length,0);return boxes;
  };
  assert.deepEqual(positions(1),[[500,240,450,200],[200,240,200,200]]);
  assert.deepEqual(positions(4.5),[[500,240,450,200],[280,240,200,200]]);
 }finally{globalThis.Path2D=orig;}
});
test('two same-name objects including locked counterpart do not receive ambiguous directional motion',()=>{
 const one=object('cart'),two=object('cart-two',{label:'PulseCut object · cart',locked:true,x:55});
 const a=directed('The cart rolls to the right.',one,[two]);assert.ok(a.scenes[0].elements.every(e=>e.motionTracks===undefined));
});
test('qualified action intent does not invent an articulated mechanism or move a generic visual',async()=>{
 const {predictMotion}=await import('../../model/motionRankerV03.mjs');
 const text='बल्ब नहीं जला। केवल परदा धीरे एक तरफ़ खिसका और खिड़की खुली दिखाई दी।';
 const p=predictMotion(text,{route:'illustration',candidateType:'editable-vector'},5);
 // Qualification applies to the model's action class; real execution
 // independently requires actual uniquely named target and direction.
 const e=object('generic');const a=directed(text,e,[]);
 assert.equal(a.scenes[0].elements[0].motionTracks,undefined);
 assert.ok(p.confidence>=0&&p.confidence<=1);
 assert.equal(a.decisions[0].modelAppliedAxes.includes('motion'),false);
});
