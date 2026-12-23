import test from 'node:test';
import assert from 'node:assert/strict';
import {directLocalBatches,parseLocalDirection} from './localDirector';
import {applyNeedBasedEngines} from './pulseEngineSelection';
import type {Scene} from '../types/studio';

const captions = [
  'Quarterly revenue rose 185 percent in the report.',
  'Quarterly sales grew 85.5 percent this year.',
  'Quarterly profit fell -85 percent in the report.',
];
const fixtureScene=(caption:string,index:number):Scene=>({
  id:`scene-${index}`, title:`scene-${index}`, duration:5,
  backgroundType:'solid', backgroundColor:'#14241D', transition:'cut',
  caption, captionWindow:{startSec:0,endSec:5},
  colorGrade:{mode:'autonomous',saturation:100,warmth:0,hue:0,contrast:100} as Scene['colorGrade'],
  elements:[{id:`hero-${index}`,type:'image',label:'Vector Forge / hero',x:10,y:10,width:60,height:50,
    color:'#ffffff',fontSize:24,opacity:1,animation:'fade',delay:0,zIndex:1}],
});
const row=(caption:string,index:number)=>({
  scene:index+1,meaning:caption,emotion:'wonder',intention:'statement',subject:`report sheet ${index}`,action:'shows',
  secondary:'figures',relation:'with',setting:'office',style:'flat vector',camera:'locked',
  engines:{ vector:{draw:'report sheet showing narrated figure',avoid:'decorative shapes',background:'clean'},
    motion:{how:'sink',speed:'slow'},caption:{emphasis:['revenue','sales','profit'][index]},
    evidence:{kind:'figure',figure:['85','85','85'][index]},
    chroma:{palette:['#123456','#abcdef'],warmth:40,saturation:140},audio:{cue:'sync-word',word:['revenue','sales','profit'][index]}},
});

test('fixture model rows travel through real batch parser and actual engine mutations without invented numbers',async()=>{
  const raw=await directLocalBatches(captions,async (_prompt,{from,to})=>[
    {generated_text:[{role:'assistant',content:JSON.stringify(captions.slice(from,to).map((c,i)=>row(c,i+from)))}]},
  ],()=>{});
  const direction=parseLocalDirection(raw,captions.length);
  assert.ok(direction);
  const scenes=captions.map(fixtureScene);
  const applied:string[]=[];
  const logs=applyNeedBasedEngines(scenes,captions,direction,scenes.map(()=>new Set<string>()),applied);
  assert.equal(logs.length,3);
  const actual=['185 percent','85.5 percent','-85 percent'];
  scenes.forEach((scene,i)=>{
    assert.equal(scene.elements[0].animation,'slide-down');
    assert.equal(scene.elements[0].animDuration,1.15);
    assert.equal(scene.elements.find(e=>e.type==='metric')?.accentValue,actual[i]);
    assert.equal(scene.captionHighlightedWords?.length,1);
    assert.equal(scene.colorGrade?.warmth,16);
    assert.equal(scene.colorGrade?.saturation,112);
    assert.equal(scene.caption,captions[i]);
    assert.equal(scene.duration,5);
    assert.ok(logs[i].selected.some(x=>x.engine==='motion-forge'&&x.reason.includes('Qwen motion sink/slow')));
    assert.ok(logs[i].selected.some(x=>x.engine==='evidence'&&!x.reason.includes('Qwen evidence figure')));
  });
});

test('literal model figure still applies when grounded in the actual caption',async()=>{
  const caption='Quarterly revenue rose 85 percent in the report.';
  const raw=await directLocalBatches([caption],async()=>[{generated_text:JSON.stringify([
    {...row(caption,0),engines:{...row(caption,0).engines,evidence:{kind:'figure',figure:'85 percent'}}},
  ])}],()=>{});
  const direction=parseLocalDirection(raw,1);assert.ok(direction);
  const scenes=[fixtureScene(caption,0)];
  const log=applyNeedBasedEngines(scenes,[caption],direction,[new Set<string>()],[]);
  assert.equal(scenes[0].elements.find(e=>e.type==='metric')?.accentValue,'85 percent');
  assert.ok(log[0].selected.some(x=>x.engine==='evidence'&&x.reason.includes('Qwen evidence figure')));
});
