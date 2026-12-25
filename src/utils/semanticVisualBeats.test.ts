import {test} from 'node:test';import assert from 'node:assert/strict';
import {continuesCaptionClause,finalizeSemanticVoiceover,resolveSemanticLayerWindow,verifiedCueWords,type SemanticVisualAnchor} from './semanticVisualBeats';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {captionAtSceneTime,exportProjectSubtitles} from './captionEngine';
import {parseSrt,cueSceneSpans,type SubtitleCue} from './subtitles';
import {layerRenderability} from './layerRenderability';
import type {CanvasElement,Scene,DetectedPause} from '../types/studio';
const object=(id:string,text:string,role:SemanticVisualAnchor['role']='subject'):CanvasElement=>({id,type:'shape',label:'PulseCut object · '+text,x:20,y:20,width:25,height:28,color:'#df7040',fontSize:20,opacity:1,animation:'fade',animDuration:.4,delay:0,zIndex:1,shapeKind:'rect',semanticVisualAnchor:{sourceText:text,role}});
const scene=(id:string,caption:string,duration:number,elements:CanvasElement[],start=0,end=duration):Scene=>({id,title:caption,caption,duration,backgroundType:'solid',backgroundColor:'#223348',transition:'cut',captionWindow:{startSec:start,endSec:end},elements});
const pause=(startSec:number,endSec:number):DetectedPause=>({startSec,endSec,midSec:(startSec+endSec)/2,durationMs:(endSec-startSec)*1000,depth:1});
test('actual fully aligned word times determine independent phrase onset and end, including contraction and number punctuation',()=>{
 const cue:SubtitleCue={startSec:1,endSec:4,text:"Let's move 3,800 meters",wordTimes:[{text:"Let's",startSec:1.1,endSec:1.35},{text:'move',startSec:1.5,endSec:1.8},{text:'3,800',startSec:2.4,endSec:3.2},{text:'meters',startSec:3.4,endSec:3.85}]};
 assert.equal(verifiedCueWords(cue)?.length,4);
 assert.deepEqual(resolveSemanticLayerWindow(cue,{sourceText:'3,800 meters',role:'evidence'}),{basis:'word',sourceStartSec:2.4,sourceEndSec:3.85});
 assert.deepEqual(resolveSemanticLayerWindow(cue,{sourceText:'move',role:'action'}),{basis:'word',sourceStartSec:1.5,sourceEndSec:1.8});
 assert.equal(resolveSemanticLayerWindow(cue,{sourceText:'car',role:'subject'}),undefined);
});
test('cue-only phrase estimates respect real breath intervals; no fabricated ASR word rows',()=>{
 const cue:SubtitleCue={startSec:0,endSec:4,text:'boat tree'};
 const a=resolveSemanticLayerWindow(cue,{sourceText:'boat',role:'subject'},{pauses:[pause(1,3)]})!;
 const b=resolveSemanticLayerWindow(cue,{sourceText:'tree',role:'subject'},{pauses:[pause(1,3)]})!;
 assert.deepEqual(a,{basis:'cue-estimated',sourceStartSec:0,sourceEndSec:1});
 assert.deepEqual(b,{basis:'cue-estimated',sourceStartSec:3,sourceEndSec:4});
 const output=finalizeSemanticVoiceover([scene('x',cue.text,4,[object('a','boat'),object('b','tree')])],[cue],{pauses:[pause(1,3)]})[0];
 assert.equal(output.captionRows?.[0].wordTimes,undefined);
 assert.deepEqual(output.elements.map(e=>e.clipWindow),[{start:0,end:4},{start:3,end:4}]);
});
test('stale, overlapping, out-of-bound, or multi-token word entry falls back honestly',()=>{
 for(const wordTimes of [
  [{text:'wrong',startSec:0,endSec:1},{text:'boat',startSec:1,endSec:2}],
  [{text:'red',startSec:0,endSec:1.5},{text:'boat',startSec:1,endSec:2}],
  [{text:'red',startSec:-.1,endSec:1},{text:'boat',startSec:1,endSec:2}],
  [{text:'red boat',startSec:0,endSec:2}]
 ]){
  const cue={text:'red boat',startSec:0,endSec:2,wordTimes};
  assert.equal(verifiedCueWords(cue),undefined);
  assert.equal(resolveSemanticLayerWindow(cue,{sourceText:'boat',role:'subject'})?.basis,'cue-estimated');
 }
});
test('confirmed split clause groups visual scene while preserving source SRT, real word timings and total VO; no future object appears',()=>{
 const cues:SubtitleCue[]=[
 {text:'A small cart rolls past',startSec:0,endSec:2,wordTimes:[{text:'A',startSec:.1,endSec:.15},{text:'small',startSec:.2,endSec:.5},{text:'cart',startSec:.65,endSec:.95},{text:'rolls',startSec:1.1,endSec:1.45},{text:'past',startSec:1.65,endSec:1.95}]},
 {text:'the blue gate.',startSec:2,endSec:3.5,wordTimes:[{text:'the',startSec:2.1,endSec:2.2},{text:'blue',startSec:2.4,endSec:2.65},{text:'gate',startSec:2.85,endSec:3.2}]},
 {text:'A new house appears.',startSec:3.5,endSec:5}
 ];
 const spans=cueSceneSpans(cues,5.4);
 const source=[scene('first',cues[0].text,spans[0].durationSec,[object('c','cart')]),scene('second',cues[1].text,spans[1].durationSec,[object('c','cart','continuation'),object('g','blue gate')]),scene('third',cues[2].text,spans[2].durationSec,[object('h','house')],0,1.5)];
 const before=JSON.stringify(source);const out=finalizeSemanticVoiceover(source,cues);
 assert.equal(JSON.stringify(source),before);
 assert.equal(out.length,2);assert.equal(out[0].duration,3.5);assert.equal(out[1].duration,1.9);
 assertGeneratedScenes(out,5.4,cues);
 assert.deepEqual(parseSrt(exportProjectSubtitles(out,'srt')),cues.map(({wordTimes,...x})=>x));
 assert.equal(captionAtSceneTime(out[0],1.9)?.text,cues[0].text);
 assert.equal(captionAtSceneTime(out[0],2.5)?.text,cues[1].text);
 assert.equal(captionAtSceneTime(out[0],2.5)?.wordTimes?.[1].startSec,.4);
 const cart=out[0].elements.find(e=>e.id==='c')!,gate=out[0].elements.find(e=>e.id==='g')!;
 assert.deepEqual(cart.clipWindow,{start:.65,end:3.5});
 assert.equal(gate.clipWindow?.start,2.4);assert.ok(gate.clipWindow!.end>3.2);
 assert.equal(gate.semanticVisualTiming?.basis,'word');
 assert.ok(out[0].elements.every(e=>layerRenderability(e,out[0].duration).possible));
});
test('scene count follows semantic boundaries and measured breaths, not source word count or every cue',()=>{
 const a={text:'A boat passes along',startSec:0,endSec:2},b={text:'the coast.',startSec:2,endSec:3};
 // 'along' is a dangling preposition, definitive continuation.
 const left={...a,text:'A boat passes by'};
 assert.equal(continuesCaptionClause(left,b),true);
 assert.equal(continuesCaptionClause(left,b,[pause(1.8,2.3)]),false);
 assert.equal(continuesCaptionClause({...left,text:'A boat passes.'},b),false);
 assert.equal(continuesCaptionClause(left,{...b,startSec:2.5,endSec:3.5}),false);
 const s=[scene('a',left.text,2,[object('a','boat')]),scene('b',b.text,1,[object('b','coast')])];
 assert.equal(finalizeSemanticVoiceover(s,[left,b]).length,1);
 assert.equal(finalizeSemanticVoiceover(s,[left,b],{pauses:[pause(1.8,2.3)]}).length,2);
 assert.equal(finalizeSemanticVoiceover([s[0],{...s[1],backgroundColor:'#aabbcc'}],[left,b]).length,2);
});
test('manual objects and unresolved anchors remain unchanged, no guessed semantic layer time',()=>{
 const cue={text:'A house and a tree.',startSec:0,endSec:4};
 const manual={...object('a','tree'),manualEdit:true,delay:.7};const missing=object('b','truck');
 const input=scene('s',cue.text,4,[manual,missing,object('c','house')]);
 const out=finalizeSemanticVoiceover([input],[cue])[0];
 assert.deepEqual(out.elements[0],manual);
 assert.deepEqual(out.elements[1],missing);
 assert.equal(out.elements[2].semanticVisualTiming?.basis,'cue-estimated');
});
test('caption-row validation rejects omitted, duplicated, shifted or changed source rows',()=>{
 const a={text:'A cart passes by',startSec:0,endSec:2},b={text:'the gate.',startSec:2,endSec:3};
 const out=finalizeSemanticVoiceover([scene('a',a.text,2,[object('a','cart')]),scene('b',b.text,1,[object('b','gate')])],[a,b]);
 assertGeneratedScenes(out,3,[a,b]);
 const s=out[0],rows=s.captionRows!;
 assert.throws(()=>assertGeneratedScenes([{...s,captionRows:[rows[0]]}],3,[a,b]));
 assert.throws(()=>assertGeneratedScenes([{...s,captionRows:[rows[0],{...rows[1],startSec:2.04}]}],3,[a,b]));
 assert.throws(()=>assertGeneratedScenes([{...s,captionRows:[rows[0],{...rows[1],text:'wrong'}]}],3,[a,b]));
});
test('production exporter clip clock: second object has zero pixels before recognized word, later present, first object unchanged',async()=>{
 const {drawSceneToCanvas}=await import('./videoExporter');const {default:sharp}=await import('sharp');
 const cue:SubtitleCue={startSec:0,endSec:4,text:'boat then tree',wordTimes:[{text:'boat',startSec:.2,endSec:.6},{text:'then',startSec:1.4,endSec:1.8},{text:'tree',startSec:2.4,endSec:3}]};
 const make=(id:string,text:string,x:number,fill:string):CanvasElement=>({...object(id,text),type:'image',x,y:25,width:20,height:20,animation:'none',vectorForge:{viewBox:[0,0,100,100],paths:[{d:'M 0 0 H100 V100 H0 Z',fill,stroke:'none',strokeWidth:0,opacity:1}]}});
 const s=finalizeSemanticVoiceover([scene('r',cue.text,4,[make('b','boat',20,'#ff0000'),make('t','tree',60,'#00ff00')])],[cue])[0];
 const prior=globalThis.Path2D;globalThis.Path2D=class {constructor(readonly d:string){}} as unknown as typeof Path2D;
 type State={x:number;y:number;sx:number;sy:number;alpha:number;fill:string};
 async function frame(time:number){
  let state:State={x:0,y:0,sx:1,sy:1,alpha:1,fill:'#000000'};const stack:State[]=[];const paths:string[]=[];
  const style=()=>`fill="${state.fill}" fill-opacity="${state.alpha}" transform="matrix(${state.sx} 0 0 ${state.sy} ${state.x} ${state.y})"`;
  const ctx={get globalAlpha(){return state.alpha;},set globalAlpha(v:number){state.alpha=v;},get fillStyle(){return state.fill;},set fillStyle(v:string){state.fill=v;},
   save(){stack.push({...state});},restore(){state=stack.pop()!;},fillRect(x:number,y:number,w:number,h:number){paths.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style()}/>`);},
   translate(x:number,y:number){state.x+=x*state.sx;state.y+=y*state.sy;},scale(x:number,y:number){state.sx*=x;state.sy*=y;},rotate(){throw Error('fixture does not rotate');},beginPath(){},rect(){},clip(){},fill(p:{d:string}){paths.push(`<path d="${p.d}" ${style()}/>`);}};
  drawSceneToCanvas(ctx as unknown as CanvasRenderingContext2D,s,time,400,400,false,new Map());
  assert.equal(stack.length,0);
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">${paths.join('')}</svg>`)).removeAlpha().raw().toBuffer();
 }
 try{
  const before=await frame(2.3),after=await frame(2.5);
  const count=(b:Buffer,r:number,g:number,bl:number)=>{let n=0;for(let i=0;i<b.length;i+=3)if(b[i]===r&&b[i+1]===g&&b[i+2]===bl)n++;return n;};
  assert.equal(count(before,255,0,0),6400);assert.equal(count(after,255,0,0),6400);
  assert.equal(count(before,0,255,0),0);assert.equal(count(after,0,255,0),6400);
  assert.equal(s.elements[1].clipWindow?.start,2.4);
 }finally{globalThis.Path2D=prior;}
});
test('only superseded hidden draft placeholders are removed from freshly composed scenes; user/linked/native layers remain',()=>{
 const cue={text:'A house.',startSec:0,endSec:2};
 const generated={...object('h','house')};
 const draft={...object('draft','pattern'),label:'Decorative pattern',hidden:true,semanticVisualAnchor:undefined};
 const manual={...draft,id:'manual',manualEdit:true};
 const parent={...draft,id:'parent'};
 const linked={...object('child','house'),layerLink:{parentId:'parent',anchorX:0,anchorY:0,anchorRotation:0}};
 const media={...draft,id:'media',imageUrl:'local:test'};
 const input=scene('s',cue.text,2,[draft,manual,parent,media,linked,generated]);
 const out=finalizeSemanticVoiceover([input],[cue])[0];
 assert.ok(!out.elements.some(e=>e.id==='draft'));
 assert.ok(['manual','parent','media','child','h'].every(id=>out.elements.some(e=>e.id===id)));
 assert.ok(input.elements.some(e=>e.id==='draft'));
});
test('merged split cues preserve native parent-linked subjects and all child references',()=>{
 const a={text:'A fish swims past',startSec:0,endSec:2},b={text:'the rock.',startSec:2,endSec:3};
 const parent=object('fish','fish');const child={...object('fin','fish'),label:'PulseCut object · fin',layerLink:{parentId:'fish',anchorX:32.5,anchorY:34,anchorRotation:0}};
 const s1=scene('s1',a.text,2,[parent,child]),s2=scene('s2',b.text,1,[{...parent,semanticVisualAnchor:{sourceText:'fish',role:'continuation'}},{...child,semanticVisualAnchor:{sourceText:'fish',role:'continuation'}}]);
 const out=finalizeSemanticVoiceover([s1,s2],[a,b])[0];
 assert.equal(out.duration,3);assert.equal(out.elements.length,4);
 const ids=new Set(out.elements.map(e=>e.id));assert.equal(ids.size,4);
 for(const e of out.elements.filter(e=>e.layerLink))assert.ok(ids.has(e.layerLink!.parentId));
});
test('explicit empty generated visual anchor still resolves a literal named subject; continuation never repeats entrance',()=>{
 const cue={text:'The bright green leaf remains.',startSec:0,endSec:3};
 const leaf={...object('leaf','green leaf'),semanticVisualAnchor:{role:'subject' as const,sourceText:''}};
 const carried={...object('prior','prior object','continuation'),animation:'fade' as const,animDuration:.4};
 const out=finalizeSemanticVoiceover([scene('c',cue.text,3,[leaf,carried])],[cue])[0];
 assert.ok(out.elements[0].semanticVisualTiming?.sourceStartSec!>0);
 assert.equal(out.elements[1].animation,'none');assert.equal(out.elements[1].clipWindow?.start,0);
});
