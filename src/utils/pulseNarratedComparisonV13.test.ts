import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {planPulseEngineInstructions,validatePulseEnginePlan} from './pulseEngineContract';
import type {Scene,LibraryAsset} from '../types/studio';

const fixture=(caption:string,i=0):Scene=>({id:'cmp'+i,title:'fixture',caption,duration:5,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]});
const catalog:LibraryAsset[]=[{id:'abstract',name:'Abstract',category:'Visuals',industry:'Education',tags:[],description:'',elementTemplate:{type:'pattern-visual',patternKind:'wave-mesh',label:'Abstract',width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}},{id:'cmp',name:'Comparison',category:'Visuals',industry:'Education',tags:[],description:'',elementTemplate:{type:'animated-graphic',graphicKind:'dm-compare',label:'Comparison',width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}}];
const positive=[
 ['Solar: 40 percent versus Wind: 60 percent','label,value\nSolar,40\nWind,60','%'],
 ['সৌর: ৪০ শতাংশ বনাম বায়ু: ৬০ শতাংশ','label,value\nসৌর,40\nবায়ু,60','%'],
 ['सौर: ४० प्रतिशत बनाम पवन: ६० प्रतिशत','label,value\nसौर,40\nपवन,60','%'],
 ['Rail: 1,200 kilometers vs Road: 2,000 km','label,value\nRail,1200\nRoad,2000','km'],
 ['Coal: 2 million versus Wind: 3 million','label,value\nCoal,2\nWind,3','million'],
 ['Solar: 40% versus Wind: 60%','label,value\nSolar,40\nWind,60','%'],
];
test('real approved route and contract agree on one localized and spoken chart; original narration unchanged',()=>{
 const input=positive.map(([caption],i)=>fixture(caption,i));const raw=JSON.stringify(input);
 const r=executePulsePlan([input,catalog,[],[],'16:9'],false,undefined,true);
 assert.equal(JSON.stringify(input),raw);
 for(let i=0;i<input.length;i++){
  const [,csv,unit]=positive[i];
  const s=r.scenes[i],charts=s.elements.filter(e=>e.dataMotion&&!e.hidden);
  assert.equal(charts.length,1,input[i].caption);
  assert.equal(charts[0].dataMotion?.csv,csv);
  assert.equal(charts[0].dataMotion?.unit,unit);
  assert.equal(s.caption,input[i].caption);assert.deepEqual(s.captionWindow,input[i].captionWindow);
 }
 const plan=planPulseEngineInstructions(input.map(s=>s.caption));
 assert.deepEqual(validatePulseEnginePlan(plan),[]);
 for(let i=0;i<input.length;i++){
  const [,csv,unit]=positive[i];const ins=plan.instructions.find(i2=>i2 .operation==='evidence'&&i2.segmentIndex===i);
  assert.equal(ins?.payload.csv,csv);assert.equal(ins?.payload.unit,unit);
 }
});
test('ambiguous or wrong narrated data does not produce invented charts',()=>{
 const bad=['Solar: 40 percent versus Wind: 60 kg','Solar: 40% versus solar: 60%','Solar: 140% versus Wind: 60%','Solar: -40% versus Wind: 60%','Solar: 40 percent versus Wind: 60 percent?','না সৌর: ৪০ শতাংশ বনাম বায়ু: ৬০ শতাংশ','Solar: 40,2 percent versus Wind: 60 percent','Solar: 40% versus Wind: 60% extra','Solar: 40% versus Wind: 60% versus Hydro: 20%'];
 const r=executePulsePlan([bad.map((s,i)=>fixture(s,i)),catalog,[],[],'16:9'],false);
 for(const s of r.scenes)assert.ok(!s.elements.some(e=>e.dataMotion&&!e.hidden),s.caption);
});
test('contract rejects conflicting chart values rather than validating invented evidence',()=>{
 const plan=planPulseEngineInstructions([positive[0][0]]);
 const ins=plan.instructions.find(i=>i .operation==='evidence')!;
 assert.ok(ins);
 ins.payload.csv='label,value\nSolar,90\nWind,10';
 assert.ok(validatePulseEnginePlan(plan).some(p=>p.includes('comparison data disagrees')));
});
test('unavailable and ambiguous approved chart identity cannot be bypassed by contract data',()=>{
 const s=fixture(positive[0][0]);
 for(const c of [[catalog[0]],[...catalog,{...catalog[1],elementTemplate:{...catalog[1].elementTemplate,hidden:true}}]]){
  const r=executePulsePlan([[s],c,[],[],'16:9'],false);
  assert.ok(!r.scenes[0].elements.some(e=>e.dataMotion&&!e.hidden));
 }
});
