import type {Scene, CanvasElement} from '../types/studio';
import {createIllustration,validateVector} from './vectorDocument';
import {buildDetailedIllustration,DETAIL_FAMILIES,illustrationSeed,type DetailFamily} from './proceduralIllustrationsV2';
import {defaultGeo,readGeo} from './geoMotion';
import {defaultData,readData} from './dataMotion';
import {autoScoreSceneFoley} from './kinetiFoley';
import {defaultDocumentary} from './documentaryStudio';

export type PulseVisualChoice={engine:'pulsecut';operation:'evidence';capability:'data-motion';csv:string;unit:string}|{engine:'pulsecut';operation:'evidence';capability:'geo-motion';csv:string}|{engine:'vector-forge';operation:'vector-illustration';id:string}|{engine:'pulsecut';operation:'documentary'}|{engine:'pulsecut';operation:'preserve-existing'};
export type EngineChoice=PulseVisualChoice; // compatibility type name
export const visualChoiceKey=(choice:PulseVisualChoice)=>choice.operation==='evidence'?choice.capability:choice.operation;
export function visualChoiceLabel(choice:PulseVisualChoice){return ({'data-motion':'Data comparison','geo-motion':'Geography','vector-illustration':'VectorForge',documentary:'Documentary','preserve-existing':'Original'})[visualChoiceKey(choice)];}
const illustrations = [ [/\b(?:wetlands?|marsh ecosystem)\b/iu,'wetland'], [/\b(?:water treatment|water purification)\b/iu,'treatment'], [/\b(?:gear train|gearbox)\b/iu,'geartrain'], [/\b(?:aquifer|groundwater cross.section)\b/iu,'aquifer'], [/\bparallel circuits?\b/iu,'circuit'], [/\b(?:forest|forests|deforestation|forest ecosystem)\b|বনভূমি|जंगल/iu,'forest'], [/\b(?:soil cross.section|soil layers|soil erosion)\b/iu,'soil'], [/\b(?:watershed|river basin)\b/iu,'watershed'], [/\b(?:factory|factories)\b|কারখানা|कारखाना/iu,'factory'], [/\bsolar (?:panel|power|energy)s?\b/iu,'solar'], [/\bwind turbines?\b/iu,'wind'], [/\banimal cells?\b/iu,'cell'], [/\bearth.s (?:interior|core)\b/iu,'earth']] as const;
const countries=['India','Bangladesh','Brazil','China','Japan','Canada','Australia','Germany','France','Indonesia','Pakistan','Nepal','Russia','Mexico','United States','United Kingdom','South Africa'];
export function choosePulseVisualOperation(text:string):PulseVisualChoice {
 // A narrowly defined, explicit same-unit comparison; no inferred quantities.
 if(!/[?？]|\b(?:not|never|may|might|could|if|approximately|about|estimated)\b/iu.test(text)){
 const m=text.trim().match(/^([\p{L}][\p{L} ]{0,35}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)\s+(?:versus|vs\.?)\s+([\p{L}][\p{L} ]{0,35}):\s*(\d+(?:\.\d+)?)\s*(%|kg|km|tonnes|million|billion)[.]?$/iu);
 if(m&&m[3].toLowerCase()===m[6].toLowerCase()&&m[1].trim().toLowerCase()!==m[4].trim().toLowerCase()&&Number(m[2])+Number(m[5])>0&&(m[3]!=='%'||Math.max(Number(m[2]),Number(m[5]))<=100)){
 const csv=`label,value\n${m[1].trim()},${m[2]}\n${m[4].trim()},${m[5]}`;try{readData('dm-compare',csv);return {engine:'pulsecut',operation:'evidence',capability:'data-motion',csv,unit:m[3]};}catch{/* preserve original */}
 }
 }
 if(/\b(?:according to|research paper|published study|government report|official report)\b|গবেষণা অনুযায়ী|अध्ययन के अनुसार/iu.test(text))return {engine:'pulsecut',operation:'documentary'};
 const names=countries.filter(n=>new RegExp(`\\b${n}\\b`,'i').test(text));
 if(names.length&&/\b(?:country|countries|region|map|border|migration|across|located|geograph\w*|in|from)\b/i.test(text)){
 const csv='country\n'+names.join('\n');try{readGeo('gm-highlight',csv);return {engine:'pulsecut',operation:'evidence',capability:'geo-motion',csv};}catch{/* preserve original */}
 }
 // Retain explicit numeric and relational treatments unless a stronger grounded route applies.
 if(/\p{Nd}|\b(?:because|therefore|versus|but|causes?|then)\b/iu.test(text))return {engine:'pulsecut',operation:'preserve-existing'};
 const illustration=illustrations.find(([rx])=>rx.test(text));return illustration?{engine:'vector-forge',operation:'vector-illustration',id:illustration[1]}:{engine:'pulsecut',operation:'preserve-existing'};
}
/** Native editable geometry; use scene identity and narration to vary structure, not just color. */
export function directedIllustration(id:string,text:string,sceneId:string){
 if(!DETAIL_FAMILIES.includes(id as DetailFamily))return createIllustration(id);
 const doc=buildDetailedIllustration(id as DetailFamily,illustrationSeed(sceneId+'|'+text),/^(forest|wetland|watershed|soil|aquifer)$/.test(id)?'earth':'editorial');
 validateVector(doc);return doc;
}
export function coordinateScene(scene:Scene,text:string,accent:string,foley=false):Scene {
 return makeDirectedScene(scene,text,accent,foley,choosePulseVisualOperation(text));
}
export function makeDirectedScene(scene:Scene,text:string,accent:string,foley:boolean,choice:EngineChoice):Scene {
 if(choice.operation==='preserve-existing')return scene;
 const ink='#F4F6F8';const duration=Math.max(.25,Math.min(60,scene.duration));
 const base:CanvasElement={id:scene.id+'-unified-graphic',type:'animated-graphic',label:visualChoiceLabel(choice),x:7,y:12,width:86,height:60,color:accent,fontSize:28,opacity:1,animation:'none',delay:0,zIndex:1};
 let graphic:CanvasElement;
 if(choice.operation==='vector-illustration')graphic={...base,type:'image',label:'VectorForge · Conceptual illustration',vectorForge:directedIllustration(choice.id,text,scene.id),animation:'fade',animDuration:Math.min(.4,duration)};
 else if(choice.operation==='evidence'&&choice.capability==='geo-motion')graphic={...base,graphicKind:'gm-highlight',geoMotion:{...defaultGeo('gm-highlight'),title:'Countries mentioned in narration',csv:choice.csv,duration,landColor:'#536779'}};
 else if(choice.operation==='evidence'&&choice.capability==='data-motion')graphic={...base,graphicKind:'dm-compare',dataMotion:{...defaultData('dm-compare'),title:'Narrated comparison',unit:choice.unit,csv:choice.csv,duration}};
 else graphic={...base,graphicKind:'ds-excerpt',documentary:{...defaultDocumentary('ds-excerpt'),title:'Narrated evidence claim',body:text,source:'Narration only — source not verified',date:'',entries:'',duration}};
 const heading:CanvasElement={...base,id:scene.id+'-unified-caption',type:'body',label:'Narration context',x:7,y:76,width:86,height:17,color:ink,fontSize:Math.max(16,Math.min(29,36-Math.floor(text.length/12))),text,animation:'none',zIndex:2};
 const next={...scene,elements:[graphic,heading]};
 return foley?{...next,elements:autoScoreSceneFoley(next)}:next;
}

/** Conservative complementary composition: at most two distinct engines.
 * Preserve single-engine behavior unless explicitly enabled. */
export function planComposition(text:string):{choice:EngineChoice;text:string}[] {
 const primary=choosePulseVisualOperation(text);
 const candidates:{choice:EngineChoice;text:string}[]=[];
 const add=(choice:EngineChoice,fragment:string)=>{if(choice.operation!=='preserve-existing'&&!candidates.some(c=>visualChoiceKey(c.choice)===visualChoiceKey(choice)))candidates.push({choice,text:fragment});};
 // Only parse complete explicit comparison clauses; never extract numbers from prose.
 const clauses=text.split(/(?:[;\n]+|(?<=[.!?])\s+)/u).map(s=>s.trim()).filter(Boolean);
 for(const clause of clauses){const choice=choosePulseVisualOperation(clause);if(choice.operation==='evidence'&&choice.capability==='data-motion')add(choice,clause);}
 add(primary,text);
 for(const clause of clauses){add(choosePulseVisualOperation(clause),clause);}
 // Geographic context and a conceptual illustration can coexist, without implying measured data.
 if(primary.operation==='evidence'&&primary.capability==='geo-motion'||primary.operation==='documentary'){
  const names=countries.filter(n=>new RegExp(`\\b${n}\\b`,'i').test(text));
  if(primary.operation==='documentary'&&names.length&&/\b(?:in|from|across|country|countries|region|map|border)\b/i.test(text)){
   const csv='country\n'+names.join('\n');try{readGeo('gm-highlight',csv);add({engine:'pulsecut',operation:'evidence',capability:'geo-motion',csv},text);}catch{/* no map */}
  }
  if(!/[?？]|\b(?:not|never|fictional|hypothetical)\b/iu.test(text)){
   const illustration=illustrations.find(([rx])=>rx.test(text));if(illustration)add({engine:'vector-forge',operation:'vector-illustration',id:illustration[1]},text);
  }
 }
 return candidates.slice(0,2);
}
export function compositionLabel(text:string,multi:boolean):string {
 return multi?(planComposition(text).map(p=>visualChoiceLabel(p.choice)).join(' + ')||'Original'):visualChoiceLabel(choosePulseVisualOperation(text));
}
export function composeScene(scene:Scene,text:string,accent:string,foley=false,portrait=false,planned=planComposition(text),mirror=false):Scene {
 const plan=planned;
 if(plan.length<2||!Number.isFinite(scene.duration)||scene.duration<3||text.length>240)return coordinateScene(scene,text,accent,foley);
 const duration=scene.duration,delay=Math.min(.8,duration*.18);
 const boxes=portrait?[{x:8,y:7,width:84,height:39},{x:13,y:49,width:74,height:25}]:[{x:5,y:14,width:53,height:58},{x:61,y:21,width:34,height:44}];
 // Reuse the existing layer factories, with an explicit choice so that evidence priority
 // cannot accidentally replace a supporting illustration or map.
 const graphics=plan.map(({choice,text:fragment},i)=>{
  const layer=makeDirectedScene(scene,fragment,accent,false,choice).elements[0];
  const start=i===0?0:delay, reveal=Math.max(.25,Math.min(60,(duration-start)*.65));
  const box=boxes[i];
  return {...layer,...box,...(!portrait&&mirror?{x:100-box.x-box.width}:{}),id:scene.id+'-composition-'+i,label:(i===0?'Primary · ':'Supporting · ')+layer.label,delay:start,zIndex:i+1,animation:'fade' as const,animDuration:Math.min(.4,(duration-start)*.2),...(layer.geoMotion?{geoMotion:{...layer.geoMotion,duration:reveal}}:{}),...(layer.dataMotion?{dataMotion:{...layer.dataMotion,duration:reveal}}:{}),...(layer.documentary?{documentary:{...layer.documentary,duration:reveal}}:{})};
 });
 const caption:CanvasElement={id:scene.id+'-composition-caption',type:'body',label:'Narration context',x:7,y:79,width:86,height:17,color:'#F4F6F8',fontSize:Math.max(16,Math.min(29,36-Math.floor(text.length/12))),text,opacity:1,animation:'none',delay:0,zIndex:3};
 const next={...scene,elements:[...graphics,caption]};
 return foley?{...next,elements:autoScoreSceneFoley(next)}:next;
}

/** Legacy helper name retained for callers; returns canonical owner/operation. */
export const chooseEngine=choosePulseVisualOperation;
