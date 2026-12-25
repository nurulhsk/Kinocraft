import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,CanvasElement} from '../types/studio';
import {composeSourceBoundContext,planSourceBoundContext} from './sourceBoundContextComposition';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {analyzeOceanDepthJourney,directOceanDepthScene} from './oceanDepthDirector';
import type {SourceLayer} from './oceanSceneContext';
const s=(caption:string,i=0):Scene=>({id:'test-'+i,title:'source fixture',caption,duration:4,captionWindow:{startSec:0,endSec:4},backgroundType:'solid',backgroundColor:'#445566',transition:'cut',elements:[]});
const fixtures=[
 {caption:'A train approaches the railway station on the tracks.',kind:'rail',subject:['train'],setting:'railway'},
 {caption:'শহরের রাস্তায় একটি সাইকেল চলছে।',kind:'street',subject:['bicycle'],setting:'রাস্তা'},
 {caption:'नदी में नाव तैरती है।',kind:'water',subject:['boat'],setting:'नदी'},
 {caption:'বাগানে মৌমাছি ফুলের কাছে উড়ে যায়।',kind:'garden',subject:['flower','bee'],setting:'বাগান'},
] as const;
for(const f of fixtures)test('actual source roles & native grounds: '+f.kind,()=>{
 const p=planSourceBoundContext(f.caption);assert.ok(p);assert.equal(p.kind,f.kind);assert.deepEqual(p.roles.map(r=>r.subject),f.subject);
 const scene=composeSourceBoundContext(s(f.caption), '16:9',0);assert.ok(scene);
 const layers=scene.elements.filter(x=>!x.hidden) as SourceLayer[];
 assert.ok(layers.length>f.subject.length);assert.equal(scene.backgroundType,'gradient');
 assert.ok(layers.every(x=>x.vectorGraphic&&x.diagramFit==='fill'&&x.semanticVisualAnchor&&!x.fullBleed));
 assert.ok(layers.filter(x=>x.semanticVisualAnchor?.role==='subject').every(x=>f.caption.includes(x.semanticVisualAnchor!.sourceText)));
 assert.equal(layers.filter(x=>x.semanticVisualAnchor?.role==='subject').length,f.subject.length);
 const subject=layers.find(x=>x.semanticVisualAnchor?.role==='subject')!,other=layers.filter(x=>x.id!==subject.id),copy=structuredClone(layers);copy.find(x=>x.id===subject.id)!.x+=3;
 assert.deepEqual(copy.filter(x=>x.id!==subject.id),other);
});
test('unknown, contradictory and absent setting abstain, not another generic scenery',()=>{
 for(const p of ['A train never runs on the railway.','A bicycle.','A fish swims.','A train and a boat on the road and river.','মৌমাছি নেই বাগানে।'])assert.equal(planSourceBoundContext(p),null);
});
test('real production entry uses separate relevant layers, timing and manual content preserved',()=>{
 const authored:CanvasElement={id:'manual',label:'Manual caption',type:'heading',text:'manual',x:4,y:3,width:30,height:9,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:3,locked:true};
 const scene={...s(fixtures[0].caption),elements:[authored]};
 const result=composeSourceBoundContext(scene,'16:9',0)!;assert.deepEqual(result.elements[0],authored);assert.ok(result.elements.slice(1).every(x=>x.zIndex<authored.zIndex));
 const input=fixtures.map((f,i)=>s(f.caption,i));const before=JSON.stringify(input);
 const r=executePulsePlan([input,[],[],[],'16:9'],false,undefined,true);
 const result2=directOfflineEditorialScenes(r.scenes,'16:9');
 assert.equal(JSON.stringify(input),before);assert.equal(result2.scenes.length,input.length);
 for(let i=0;i<input.length;i++){const row=result2.scenes[i];assert.equal(row.caption,input[i].caption);assert.equal(row.duration,input[i].duration);assert.ok(row.elements.filter(x=>!x.hidden&&x.label.startsWith('PulseCut context · ')).length>=3,fixtures[i].kind);}
});
test('multilingual measured ocean descents preserve explicit subjects, depth and context roles',()=>{
 for(const c of [
 ['সমুদ্রের গভীরে নামি।','৩০ মিটার লাল আলো হারিয়ে যায়।','৩০০ মিটার ডুবুরি।','১০০০ মিটার সূর্যের আলো নেই।','৩৮০০ মিটার টাইটানিক।'],
 ['महासागर में नीचे उतरते हैं।','30 मीटर लाल रोशनी चली जाती है।','300 मीटर गोताखोर।','1000 मीटर सूरज की रोशनी नहीं।','3800 मीटर टाइटैनिक।']
 ]){const plan=analyzeOceanDepthJourney(c);assert.ok(plan);assert.deepEqual(plan.map(x=>x.depthM),[0,30,300,1000,3800]);assert.deepEqual(plan.map(x=>x.kind),['depth','red-light','diver','darkness','titanic']);
  const scene=directOceanDepthScene(s(c[4]),plan[4],'16:9',4);assert.ok(scene.elements.some(x=>x.label.includes('Titanic shipwreck')));assert.ok(scene.elements.some(x=>x.label.includes('ocean floor sediment')));assert.ok(scene.elements.filter(x=>x.vectorGraphic).length>=2);
 }
});
