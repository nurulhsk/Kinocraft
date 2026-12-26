import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {compilePhysicsBeat,createAtmosphereLayer,fitNativeTypeBeat,literalAtmosphereCue} from './offlineMotionEngine';
import {motionPose} from './motionComposer';
import {validateMotionTracks} from './motionValidation';
import {particleFrame} from './particleForge';
import {typeProgress,typeMotionSettledTime,splitText,countText} from './typeMotion';
import {planPulseEngineInstructions} from './pulseEngineContract';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import type {TypeSegmentPlan} from './typeIntelligence';
const object=(name='ball',patch:Partial<CanvasElement>={}):CanvasElement=>({id:name,type:'image',label:'PulseCut object · '+name,x:20,y:20,width:20,height:20,color:'#ff0000',opacity:1,fontSize:16,animation:'none',delay:0,zIndex:2,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 L 0 100 Z',fill:'#ff0000',stroke:'none',opacity:1,strokeWidth:0}]},...patch});
const s=(caption:string,elements:CanvasElement[]=[object()]):Scene=>({id:'s',title:'Original silent engine fixture',caption,duration:5,captionWindow:{startSec:0,endSec:5},elements,backgroundType:'solid',backgroundColor:'#112233',transition:'cut'});
test('native PhysicsMotion gravity/bounce compiles real 60fps trajectory to bounded editable tracks, no unrelated layer movement',()=>{
 for(const [caption,mode] of [['The ball falls.','gravity'],['The ball drops and bounces.','bounce'],['বলটি পড়ে যায়।','gravity'],['गेंद उछल जाती है।','bounce']] as const){
 const e=object(caption.includes('বল')?'বল':caption.includes('गेंद')?'गेंद':'ball');const scene=s(caption,[e,object('house',{x:60})]);const plan=compilePhysicsBeat(scene);
 assert.ok(plan,caption);assert.equal(plan.mode,mode);assert.deepEqual(validateMotionTracks(plan.element.motionTracks!),[]);assert.ok(plan.keyCount>20&&plan.keyCount<200);
 const values:number[]=[];for(let f=0;f<=300;f++){const t=f/60,p=motionPose(plan.element,t,5);assert.ok(p.y>=e.y-.001&&p.y<=e.y+plan.amplitude+.001);assert.equal(p.x,e.x);assert.equal(p.scale,1);if(t<plan.startSec-.001)assert.equal(p.y,e.y);values.push(p.y);}
 assert.equal(values.at(-1),27);assert.ok(values.some((v,i)=>i>0&&v<values[i-1]-.01),'native restitution rebounds after impact');assert.equal(e.motionTracks,undefined);assert.deepEqual(scene.elements[1],object('house',{x:60}));assert.notEqual(plan.version,'unavailable');
 }
});
test('physical intent refuses denied, ambiguous, conflicting, unrelated, clipped, collision and author/native cases',()=>{
 for(const caption of ['The ball does not fall.','The ball and bowl fall.','The apple falls.','The ball price drops.','বলটি পড়ে না।','गेंद नहीं गिरती।']){
 assert.equal(compilePhysicsBeat(s(caption,[object('ball'),object('bowl',{x:60})])),undefined,caption);
 }
 for(const e of [object('ball',{locked:true}),object('ball',{manualEdit:true}),object('ball',{motionTracks:{y:[{at:0,value:20,easing:'linear'},{at:1,value:23,easing:'linear'}]}}),object('ball',{fullBleed:true}),object('ball',{y:78}),object('ball',{clipWindow:{start:1,end:1.5}})])assert.equal(compilePhysicsBeat(s('The ball falls.',[e])),undefined);
 assert.equal(compilePhysicsBeat(s('The ball falls.',[object(),object('bowl',{x:20,y:41})])),undefined);
});
test('ParticleForge is gated to actually affirmed concrete atmosphere; separate transparent layer, stable real particle frame, no wonder/negation fabrication',()=>{
 for(const text of ['No rain falls.','Rain is rare.','A moment of wonder.','There is no rain. But the sun rises.','বৃষ্টি পড়ছে না।','बारिश हो रही नहीं।'])assert.equal(literalAtmosphereCue(text),undefined,text);
 for(const [text,kind] of [['Rain falls gently.','rain'],['তুষার পড়ছে।','snow'],['धूल उड़ रही है।','dust']]){
 const scene=s(text),layer=createAtmosphereLayer(scene);assert.ok(layer,text);assert.equal(layer.particleForge.kind,kind);assert.equal(layer.type,'shape');assert.equal(layer.label,'PulseCut atmosphere · '+kind);assert.equal(layer.height,78);
 const a=particleFrame(layer.particleForge,.5),b=particleFrame(layer.particleForge,.5),c=particleFrame(layer.particleForge,1);assert.deepEqual(a,b);assert.notDeepEqual(a,c);assert.ok(a.length<=48);assert.equal(scene.elements.length,1);
 }
 const planned=planPulseEngineInstructions(['A moment of wonder.','No rain falls.','Rain falls gently.']);
 const particles=planned.instructions.filter(i=>i .operation==='layer-motion').flatMap(i=>i.subTasks.filter(x=>x.id==='particle-forge'));assert.equal(particles.length,1);assert.equal(particles[0].payload.preset,'rain');
});
const typePlan:TypeSegmentPlan={segmentIndex:0,effect:'rise',split:'character',durationMs:600,staggerMs:80,emphasisScale:1.1,hierarchy:'headline',reasons:[]};
const textLayer=(text:string,patch:Partial<CanvasElement>={}):CanvasElement=>({id:'t',label:'PulseCut kinetic headline',type:'heading',x:10,y:10,width:80,height:20,fontSize:40,color:'#ffffff',opacity:1,animation:'fade',delay:0,zIndex:2,text,...patch});
test('TypeMotion actual clip-budgeted native token reveal preserves complex script, gives reading hold and guards literal counter',()=>{
 const source='এই নদীর ওপর ছোট সেতু আছে।';const e=textLayer(source,{clipWindow:{start:1,end:2.5},delay:.1});const scene=s(source,[e]);
 const result=fitNativeTypeBeat(e,scene,typePlan)!;assert.ok(result);assert.equal(result.typeMotion?.split,'word');assert.equal(result.text,source);assert.deepEqual(result.clipWindow,e.clipWindow);assert.equal(result.animation,'none');
 const settled=typeMotionSettledTime(source,result.typeMotion!);assert.ok(settled<=1.4-.35+.001);
 const n=splitText(source,'word').filter(t=>/\S/u.test(t)).length;assert.equal(typeProgress(settled+.000001,n-1,n,result.typeMotion!),1);
 const count=textLayer('42%');const counter=fitNativeTypeBeat(count,s('42% growth',[count]),{...typePlan,effect:'counter'})!;assert.equal(counter.typeMotion?.effect,'counter');assert.equal(countText('42%',counter.typeMotion!.duration,counter.typeMotion!), '42%');
 const multiple=textLayer('42% and 58%');const bad=fitNativeTypeBeat(multiple,s(multiple.text!,[multiple]),{...typePlan,effect:'counter'})!;assert.notEqual(bad.typeMotion?.effect,'counter');
 assert.equal(fitNativeTypeBeat(textLayer('invented'),scene,typePlan),undefined);assert.equal(fitNativeTypeBeat({...e,locked:true},scene,typePlan),undefined);
});
test('actual offline engine apply preserves existing user/native layers and no invented particle atmosphere',()=>{
 const e=object('ball',{label:'Imported user ball',animation:'none',delay:.4}),title=textLayer('A moment of wonder.',{manualEdit:true,typeMotion:{effect:'fade',split:'word',duration:.5,stagger:.01,distance:3,reverse:false,accent:'#ffffff',startValue:0}});
 const scene=s('A moment of wonder.',[e,title]);const result=applyPulseEngineDecisions([scene],undefined,'16:9',undefined,{enableAutoFoley:false});
 assert.ok(result.scenes[0].elements.every(x=>!x.particleForge));assert.deepEqual(result.scenes[0].elements.find(x=>x.id===title.id),title);
 const actual=result.scenes[0].elements.find(x=>x.id===e.id);if(actual){assert.equal(actual.delay,e.delay);assert.equal(actual.animation,e.animation);}
 assert.equal(scene.elements[0],e);assert.equal(scene.elements[1],title);
});
test('actual offline MotionForge pipeline creates physical track or separate atmosphere via existing engine, not synthetic signature',()=>{
 const rain=s('Rain falls gently.',[object('umbrella',{manualEdit:true})]);
 const r=applyPulseEngineDecisions([rain],undefined,'16:9',undefined,{enableAutoFoley:false});
 assert.ok(r.scenes[0].elements.some(e=>e.particleForge?.kind==='rain'&&e.label==='PulseCut atmosphere · rain'));assert.ok(r.applied.some(a=>a.includes('ParticleForge affirmed atmosphere')));
 assert.deepEqual(r.scenes[0].elements.find(e=>e.id==='umbrella'),rain.elements[0]);
 const physical=s('The ball falls.',[object()]);
 const p=applyPulseEngineDecisions([physical],undefined,undefined,undefined,{enableAutoFoley:false});
 const ball=p.scenes[0].elements.find(e=>e.label.includes('ball'));assert.ok((ball?.motionTracks?.y?.length??0)>20);assert.ok(p.applied.some(a=>a.includes('PhysicsMotion')));
 assert.equal(motionPose(ball!,5,5).y,27);
});

test('real export renderer produces actual synthetic pixels for the native ballistic editable path; neighboring object remains still',async()=>{
 const {drawSceneToCanvas}=await import('./videoExporter');const {default:sharp}=await import('sharp');
 const green=object('house',{x:60,y:25,width:25,height:25,vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 L 100 0 L 100 100 L 0 100 Z',fill:'#00ff00',stroke:'none',strokeWidth:0,opacity:1}]}});
 const src=s('The ball drops and bounces.',[object(),green]);const plan=compilePhysicsBeat(src)!;assert.ok(plan);
 const scene={...src,elements:[plan.element,green]};const original=globalThis.Path2D;globalThis.Path2D=class {constructor(readonly d:string){}} as unknown as typeof Path2D;
 type State={x:number;y:number;sx:number;sy:number;alpha:number;fill:string};
 async function frame(time:number){
  let state:State={x:0,y:0,sx:1,sy:1,alpha:1,fill:'#000000'};const stack:State[]=[];const paths:string[]=[];
  const style=()=>`fill="${state.fill}" fill-opacity="${state.alpha}" transform="matrix(${state.sx} 0 0 ${state.sy} ${state.x} ${state.y})"`;
  const ctx={get globalAlpha(){return state.alpha;},set globalAlpha(v:number){state.alpha=v;},get fillStyle(){return state.fill;},set fillStyle(v:string){state.fill=v;},
    save(){stack.push({...state});},restore(){state=stack.pop()!;},fillRect(x:number,y:number,w:number,h:number){paths.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style()}/>`);},
    translate(x:number,y:number){state.x+=x*state.sx;state.y+=y*state.sy;},scale(x:number,y:number){state.sx*=x;state.sy*=y;},rotate(){throw Error('fixture does not rotate');},beginPath(){},rect(){},clip(){},fill(p:{d:string}){paths.push(`<path d="${p.d}" ${style()}/>`);},stroke(){throw Error('fixture has no stroke');}};
  // Real drawSceneToCanvas projection and editable vector draw; backend
  // records supported operations and rasterizes via librsvg, not browser.
  drawSceneToCanvas(ctx as unknown as CanvasRenderingContext2D,scene,time,400,400,false,new Map());assert.equal(stack.length,0);assert.equal(paths.length,3);
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">${paths.join('')}</svg>`)).removeAlpha().raw().toBuffer();
 }
 try{
 const first=await frame(.05),last=await frame(4.5);
 const find=(b:Buffer,r:number,g:number,bl:number)=>{let n=0,minY=400,maxY=-1;for(let i=0;i<b.length;i+=3)if(b[i]===r&&b[i+1]===g&&b[i+2]===bl){n++;const y=Math.floor(i/3/400);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}return {n,minY,maxY};};
 assert.deepEqual(find(first,255,0,0),{n:6400,minY:80,maxY:159});assert.deepEqual(find(last,255,0,0),{n:6400,minY:108,maxY:187});assert.deepEqual(find(first,0,255,0),find(last,0,255,0));
 for(let y=0;y<400;y++)for(let x=200;x<400;x++){const i=3*(y*400+x);assert.equal(first[i],last[i]);assert.equal(first[i+1],last[i+1]);assert.equal(first[i+2],last[i+2]);}
 }finally{globalThis.Path2D=original;}
});
