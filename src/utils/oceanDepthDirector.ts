import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import {subjectArtElement,type SubjectKind} from '../optional/repoLinks/subjectVisual';
import type {VectorPath} from './vectorDocument';

/** A source-bound sequence, not a hard-coded transcript: depth journey
 * must be explicitly established with several measured descent beats.
 * Retain actual caption timing and current/earlier concepts only. */
export type OceanVisual='everest'|'depth'|'red-light'|'green-appearance'|'diver'|'darkness'|'glowfish'|'titanic'|'abyss'|'submarine'|'snailfish'|'trench'|'pressure'|'mars-comparison';
export interface OceanBeat {kind:OceanVisual;depthM:number;literalDepth?:string;continued:boolean;analogyCan?:boolean}
const measurement=/^\s*(?:(?:at|almost|about|approximately|now at|down to)\s+)?([0-9][0-9,]*(?:\.\d+)?)\s*(meters?|metres?|kilometers?|kilometres?|km)\b/i;
function measured(text:string){const m=text.match(measurement);if(!m)return;const value=Number(m[1].replace(/,/g,''))*(/^(?:km|kil)/i.test(m[2])?1000:1);return Number.isFinite(value)&&value>=0&&value<=12000?{value,literal:m[1]+' '+m[2]}:undefined;}
const sourceDepth=/\b(?:ocean|underwater|sea floor|ocean floor|deep ocean)\b/i;
const continuation=/^\s*(?:its peak\b|their back\b|a soda can\b|you\.?\s*$|it\b|that\b)/i;
export function analyzeOceanDepthJourney(captions:readonly string[]):OceanBeat[]|undefined{
 const script=captions.join(' '),depths=captions.flatMap(c=>{const d=measured(c);return d?[d.value]:[]});
 if(!sourceDepth.test(script)||depths.length<3||new Set(depths).size<3||Math.max(...depths)<1000||!(/\b(?:sink|sinking|descent|abyss|deepest|trench)\b/i.test(script)))return;
 let depthM=0,last:OceanVisual='depth';
 return captions.map(c=>{
  const d=measured(c);if(d)depthM=d.value;
  let kind:OceanVisual='depth',continued=false;
  if(/\b(?:maps? of mars|mars.*maps?|mars.*ocean floor)\b/i.test(c))kind='mars-comparison';
  else if(/\b(?:everest|mount everest)\b/i.test(c))kind='everest';
  else if(/\b(?:bleed green|blood.*green)\b/i.test(c))kind='green-appearance';
  else if(/\bred light\b/i.test(c))kind='red-light';
  else if(/\b(?:titanic|shipwreck)\b/i.test(c))kind='titanic';
  else if(/\b(?:snailfish|deepest fish)\b/i.test(c))kind='snailfish';
  else if(/\b(?:submarine|soda can)\b/i.test(c))kind='submarine';
  else if(/\b(?:challenger deep|trench|touch the bottom|ocean floor|sea floor)\b/i.test(c))kind='trench';
  else if(/\b(?:weight of a car|thumbnail|pressure)\b/i.test(c))kind='pressure';
  else if(/\b(?:dive|diver|diving|tank on)\b/i.test(c))kind='diver';
  else if(/\b(?:sunlight is gone|no sunlight|sunlight.*gone)\b/i.test(c))kind='darkness';
  else if(/\b(?:own light|bioluminescen\w*|make its own)\b/i.test(c))kind='glowfish';
  else if(/\b(?:abyss|abyssal)\b/i.test(c))kind='abyss';
  else if(continuation.test(c)&&last!=='depth'){kind=last;continued=true;}
  else if(/\bkeep going|let'?s sink|how deep|craziest part\b/i.test(c)||d)kind='depth';
  const literalDepth=d?.literal??(/\b\d[\d,]*(?:\.\d+)?\s*(?:km|kilometers?|kilometres?)\s+underwater\b/i.exec(c)?.[0]);
  last=kind;return {kind,depthM,literalDepth,continued,...(kind==='submarine'?{analogyCan:/\bsoda can\b/i.test(c)}:{})};
 });
}
const fill=(d:string,color:string,opacity=1):VectorPath=>({d,fill:color,stroke:'none',strokeWidth:0,opacity});
const stroke=(d:string,color:string,width:number,opacity=1):VectorPath=>({d,fill:'none',stroke:color,strokeWidth:width,opacity});
const box=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
function vector(id:string,label:string,b:ReturnType<typeof box>,paths:VectorPath[],z:number,delay=0):CanvasElement{
 return {id,type:'image',label:'PulseCut ocean · '+label,...b,color:'#d8f0fa',fontSize:16,opacity:1,animation:'fade',animDuration:.2,easing:'ease-out',delay,zIndex:z,diagram:true,vectorForge:{viewBox:[0,0,100,100],paths},loopAnimation:'none'};
}
const gradient=(depth:number)=>depth===0?['#126989','#052b49']:depth<200?['#095b7d','#08314f']:depth<1000?['#12405e','#06182e']:depth<3800?['#10263f','#040b18']:depth<6000?['#0a1829','#020711']:['#07121f','#020509'];
const protectedLayer=(e:CanvasElement)=>!!(e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited);
const autoLayer=(e:CanvasElement)=>/^(?:AssetVault · |Sentence illustration \/ |PulseCut |Director |Repo |Vector Forge \/ |Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule|Narrated |Relationship heading|Comparison panel)/i.test(e.label);
export function directOceanDepthScene(s:Scene,beat:OceanBeat,aspect:AspectRatio,index:number):Scene{
 if(s.manualAdded||s.manualFields?.includes('elements'))return s;
 const colors=gradient(beat.depthM),z0=Math.max(0,...s.elements.map(e=>e.zIndex))+1;
 let z=z0;const added:CanvasElement[]=[];
 const add=(label:string,b:ReturnType<typeof box>,p:VectorPath[],delay=0)=>added.push(vector(s.id+'-ocean-'+added.length,label,b,p,z++,delay));
 const artwork=(kind:SubjectKind,label:string,b=box(13,10,74,69))=>{
  const el=subjectArtElement(kind,label,s.id+'-ocean-'+added.length,'#c6e9e8','#9bd8f3',b,null,{light:beat.depthM>=1000?'dark':beat.depthM>0?'dim':'surface',variant:0,cue:s.caption,staticObjectOnly:true});
  added.push({...el,label:'PulseCut ocean · '+label,animation:'fade',animDuration:Math.min(.35,s.duration*.3),delay:0,zIndex:z++,loopAnimation:'none',exitAnimation:'none',fullBleed:false});
 };
 const nativeDepth=(label='descent arrow')=>{add(label,box(36,10,28,65),[stroke('M 50 8 L 50 76','#9bd8f3',3),fill('M 34 69 L 50 91 L 66 69 Z','#9bd8f3'),stroke('M 32 18 H 68 M 32 37 H 68 M 32 56 H 68','#4c7890',1.5,.7)]);};
 if(beat.kind==='everest'){
  // The mountain peak, water surface and direction are separate,
  // no animals added before narration asks for them.
  add('Everest mountain',box(12,20,76,55),[fill('M 0 98 L 47 6 L 100 98 Z','#58758a'),fill('M 47 6 L 100 98 H 67 L 47 53 Z','#3d566d'),fill('M 35 31 L 47 6 L 61 34 L 53 27 L 47 36 L 41 26 Z','#e2eff2'),stroke('M 22 72 L 35 51 M 65 65 L 85 87','#8ba0ac',1.6)]);
  add('water surface',box(0,12,100,4),[stroke('M0 48 Q 12 12 25 48 T 50 48 T 75 48 T 100 48','#9bd8f3',3)]);
 }else if(beat.kind==='red-light'){
  add('red light attenuation',box(13,9,74,65),[stroke('M 16 14 L 47 82','#ea5154',8,.9),stroke('M 35 14 L 57 82','#ea5154',6,.5),stroke('M 53 14 L 67 82','#ea5154',4,.16),stroke('M 10 47 H 90','#91c9dd',1.5,.65),stroke('M 69 63 L 90 88 M 90 63 L 69 88','#d9e7ef',3)]);
 }else if(beat.kind==='green-appearance'){
  add('green appearance symbolic light drop',box(34,12,32,60),[fill('M 50 4 C 47 17 15 46 15 65 C 15 88 32 99 50 99 C 70 99 85 87 85 65 C 85 46 55 17 50 4 Z','#52ce9d'),fill('M 29 65 Q 25 80 39 86 Q 32 77 34 64 Z','#b6f3d5')]);
 }else if(beat.kind==='darkness'){
  add('light disappears',box(14,8,72,65),[stroke('M 17 8 L 46 76','#b7e0ef',7,.22),stroke('M 47 8 L 57 76','#b7e0ef',5,.13),stroke('M 76 8 L 66 76','#b7e0ef',4,.07),stroke('M 12 78 H88','#6e93aa',1.5,.4)]);
 }else if(beat.kind==='diver')artwork('diver','deep diver with tank');
 else if(beat.kind==='glowfish')artwork('glowfish','bioluminescent sea creature');
 else if(beat.kind==='titanic')artwork('titanic','Titanic shipwreck');
 else if(beat.kind==='snailfish')artwork('snailfish','pale snailfish');
 else if(beat.kind==='submarine'){
  // Separate submarine and can analogy; independent foreground layers.
  add('submarine silhouette',beat.analogyCan?box(8,20,57,43):box(14,18,72,50),[fill('M 5 50 C 5 27 30 18 54 18 C 81 18 96 35 96 50 C 96 70 76 83 49 83 C 22 83 5 69 5 50 Z','#748da0'),fill('M 39 20 V 8 H 62 V 20 Z','#536e83'),fill('M 85 50 L 100 32 V 68 Z','#607b8d'),fill('M 21 55 Q 49 65 78 55 L 78 69 Q 48 81 20 67 Z','#486476'),stroke('M 26 38 H 76','#b8d3dc',2)]);
  if(beat.analogyCan)add('soda can analogy',box(70,23,19,40),[fill('M 24 6 H76 L 88 16 V85 L76 95 H24 L12 85 V16 Z','#8c9da7'),fill('M 24 9 Q50 1 76 9 L78 17 Q50 24 22 17 Z','#d5dce0'),stroke('M 25 30 L 78 70 M 78 30 L25 70','#b4c9d0',3)]);
  add('pressure direction',box(8,13,81,59),[stroke('M0 4 V25 M100 4 V25 M0 96 V75 M100 96 V75','#c9e8f0',2,.75)]);
 }else if(beat.kind==='trench'||beat.kind==='abyss'){
  add(beat.kind==='trench'?'deep ocean floor':'abyss walls',box(0,15,100,66),[fill('M0 0 L13 22 L26 49 L41 96 H0 Z','#183449'),fill('M100 0 L85 23 L74 48 L58 96 H100 Z','#112a3b'),fill('M0 96 H100 V100 H0 Z','#244657'),stroke('M47 9 V77','#92b5c6',1.2,.65),fill('M 43 75 L47 84 L51 75 Z','#92b5c6')]);
 }else if(beat.kind==='pressure'){
  add('car weight analogy',box(15,14,70,34),[fill('M9 46 L22 19 Q30 12 40 12 H65 Q74 13 80 28 L94 46 V77 H9 Z','#6596ae'),fill('M26 25 H65 L76 45 H18 Z','#b7d8e2'),fill('M20 76 A10 10 0 1 0 40 76 A10 10 0 1 0 20 76 Z','#263747'),fill('M66 76 A10 10 0 1 0 86 76 A10 10 0 1 0 66 76 Z','#263747')]);
  add('weight down arrow',box(42,49,16,15),[stroke('M50 0 V70','#e8bd7b',6),fill('M20 60 L50 100 L80 60 Z','#e8bd7b')]);
  add('thumbnail symbolic surface',box(31,65,38,13),[fill('M4 60 Q50 0 96 60 V100 H4 Z','#d7ad95'),fill('M21 62 Q50 18 79 62 Q50 83 21 62 Z','#f0d6c7')]);
 }else if(beat.kind==='mars-comparison'){
  add('Mars mapping symbol',box(8,13,40,55),[fill('M50 3 A47 47 0 1 0 50 97 A47 47 0 1 0 50 3 Z','#b95c42'),fill('M25 25 A12 12 0 1 0 25 49 A12 12 0 1 0 25 25 Z','#85452f'),fill('M70 52 A16 16 0 1 0 70 84 A16 16 0 1 0 70 52 Z','#954c35'),stroke('M4 50 Q50 20 96 50 M4 50 Q50 80 96 50 M50 3 Q18 50 50 97 M50 3 Q82 50 50 97','#eab08d',1.5,.85)]);
  add('ocean bottom mapping symbol',box(54,13,39,55),[fill('M50 3 A47 47 0 1 0 50 97 A47 47 0 1 0 50 3 Z','#226784'),stroke('M12 30 Q32 11 50 30 T88 30 M8 48 Q30 24 49 49 T92 48 M14 67 Q30 46 52 70 T87 67 M28 83 Q52 60 72 83','#9bcbdc',1.7),stroke('M38 39 L62 63 M62 39 L38 63','#e6b671',2)]);
 }else nativeDepth();
 if(beat.literalDepth){
  const t:CanvasElement={id:s.id+'-ocean-depth-literal',type:'heading',label:'PulseCut ocean · literal depth annotation',x:5,y:4,width:90,height:9,color:'#e2f2f7',fontSize:aspect==='9:16'?39:30,opacity:1,animation:'fade',animDuration:.15,delay:0,zIndex:z++,text:beat.literalDepth};
  added.push(t);
 }
 // Leave every author/locked/imported layer unchanged. Hide only known
 // automatic production layers, never delete them. New illustration
 // remains a separate layer stack and never an auto whole-frame camera.
 const old=s.elements.map(e=>!protectedLayer(e)&&autoLayer(e)?{...e,hidden:true}:e);
 const backgroundProtected=s.backgroundType==='image'||!!s.backgroundImage||s.manualFields?.some(k=>k.startsWith('background'));
 return {...s,...(!backgroundProtected?{backgroundType:'gradient' as const,backgroundColor:colors[0],backgroundGradient:`linear-gradient(180deg, ${colors[0]} 0%, ${colors[1]} 100%)`}:{}),...(!s.cameraMotion?.manual&&!s.manualFields?.includes('cameraMotion')?{cameraMotion:undefined}:{}),elements:[...old,...added]};
}
