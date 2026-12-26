import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import {subjectArtElement,type SubjectKind} from '../optional/repoLinks/subjectVisual';
import type {VectorPath} from './vectorDocument';
import {bindVisual,oceanSceneContext,type SemanticRole} from './oceanSceneContext';
import {oceanSubjectComposition} from './oceanSubjectComposition';
import {planOceanDocumentaryShot,composeOceanDocumentaryShot} from './oceanDocumentaryShots';

/** A source-bound sequence, not a hard-coded transcript: depth journey
 * must be explicitly established with several measured descent beats.
 * Retain actual caption timing and current/earlier concepts only. */
export type OceanVisual='everest'|'depth'|'red-light'|'green-appearance'|'diver'|'darkness'|'glowfish'|'titanic'|'abyss'|'submarine'|'snailfish'|'trench'|'pressure'|'mars-comparison';
export interface OceanBeat {kind:OceanVisual;depthM:number;literalDepth?:string;continued:boolean;analogyCan?:boolean;pressureAnalogy?:boolean}
const measurement=/(?:^|[.!?।]\s+)\s*(?:(?:at|almost|about|approximately|now at|down to|প্রায়|প্রায়|लगभग|करीब)\s+)?([0-9০-৯०-९][0-9০-৯०-९,]*(?:\.[0-9০-৯०-९]+)?)\s*(meters?|metres?|kilometers?|kilometres?|km\b|মিটার|কিলোমিটার|मीटर|किलोमीटर)/iu;
const digits=(value:string)=>value.replace(/[০-৯०-९]/gu,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x09e6?0x09e6:0x0966)));
function measured(text:string){const m=text.match(measurement);if(!m)return;const value=Number(digits(m[1]).replace(/,/g,''))*(/^(?:km|kil|কিলো|किलो)/iu.test(m[2])?1000:1);return Number.isFinite(value)&&value>=0&&value<=12000?{value,literal:m[1]+' '+m[2]}:undefined;}
const sourceDepth=/\b(?:ocean|underwater|sea floor|ocean floor|deep ocean)\b|সমুদ্র|মহাসাগর|জলের নীচে|সমুদ্রতল|समुद्र|महासागर|पानी के नीचे|समुद्र तल/iu;
const continuation=/^\s*(?:its peak\b|their back\b|a soda can\b|you\.?\s*$|it\b|that\b|তার চূড়া|তাদের পিঠে|সোডার ক্যান|তার পিঠে|उसकी चोटी|उनकी पीठ|उसकी पीठ|सोडा कैन)/iu;
export function analyzeOceanDepthJourney(captions:readonly string[]):OceanBeat[]|undefined{
 const script=captions.join(' '),depths=captions.flatMap(c=>{const d=measured(c);return d?[d.value]:[]});
 if(!sourceDepth.test(script)||depths.length<3||new Set(depths).size<3||Math.max(...depths)<1000||!(/\b(?:sink|sinking|descend(?:s|ing)?|descent|dives?|divers?|diving|abyss|deepest|trench)\b|ডুব|নামি|গভীরতম|গভীর খাদ|डूब|उतर|सबसे गहर|खाई/iu.test(script)))return;
 let depthM=0,last:OceanVisual='depth';
 return captions.map(c=>{
  const d=measured(c);if(d)depthM=d.value;
  let kind:OceanVisual='depth',continued=false;
  if(/\b(?:maps? of mars|mars.*maps?|mars.*ocean floor)\b|মঙ্গলের মানচিত্র|মঙ্গল.*সমুদ্রতল|मंगल के नक्शे|मंगल.*समुद्र तल/iu.test(c))kind='mars-comparison';
  else if(/\b(?:everest|mount everest)\b|এভারেস্ট|एवरेस्ट/iu.test(c))kind='everest';
  else if(/\b(?:bleed green|blood.*green)\b|রক্ত.*সবুজ|সবুজ রক্ত|खून.*हरा|हरा खून/iu.test(c)||last==='red-light'&&/\bdrop\b[^.?!]{0,45}\b(?:looks?|appear\w*)\s+green\b|ফোঁটা.*সবুজ.*দেখায়|बूंद.*हरी.*दिख/iu.test(c))kind='green-appearance';
  else if(/\bred light\b|লাল আলো|लाल (?:रोशनी|प्रकाश)/iu.test(c))kind='red-light';
  else if(/\b(?:titanic|shipwreck)\b|টাইটানিক|জাহাজের ধ্বংসাবশেষ|टाइटैनिक|जहाज का मलबा/iu.test(c))kind='titanic';
  else if(/\b(?:snailfish|deepest fish)\b|স্নেইলফিশ|গভীরতম মাছ|स्नेलफिश|सबसे गहरी मछली/iu.test(c))kind='snailfish';
  else if(/\b(?:submarine|soda can)\b|সাবমেরিন|সোডার ক্যান|पनडुब्बी|सोडा कैन/iu.test(c)){kind='submarine';continued=last==='submarine'&&!/\bsubmarine\b|সাবমেরিন|पनडुब्बी/iu.test(c)&&continuation.test(c);}
  else if(/\b(?:challenger deep|trench|touch the bottom|ocean floor|sea floor)\b|চ্যালেঞ্জার ডিপ|সমুদ্রতল|গভীর খাদ|चैलेंजर डीप|समुद्र तल|गहरी खाई/iu.test(c))kind='trench';
  else if(/\bweight of a car\b|গাড়ির ওজন|कार का वजन/iu.test(c)||(/\bthumbnail\b|নখ|नाखून/iu.test(c)&&/\b(?:weight|pressure|pushes? on)\b|ওজন|চাপ|वजन|दबाव/iu.test(c))||
   (/\bpressure\b|চাপ|दबाव/iu.test(c)&&!(/\b(?:political|social|economic|peer|workplace|blood|financial)\s+pressure\b|রাজনৈতিক চাপ|সামাজিক চাপ|রক্তচাপ|राजनीतिक दबाव|सामाजिक दबाव|रक्तचाप/iu.test(c))
   &&(!!d||/\b(?:water|hydrostatic|ocean|underwater)\s+pressure\b|\b(?:down here|at this depth)\b|জলের চাপ|সমুদ্রের চাপ|পানির চাপ|पानी का दबाव|समुद्र का दबाव/iu.test(c))))kind='pressure';
  else if(/\b(?:dive|diver|diving|tank on)\b|ডুবুরি|ডাইভার|গোতাখোর|गोताखोर|डाइवर/iu.test(c))kind='diver';
  else if(/\b(?:sunlight is gone|no sunlight|sunlight.*gone)\b|সূর্যের আলো.*নেই|সূর্যালোক.*নেই|अंधेरा|सूरज की रोशनी.*नहीं/iu.test(c))kind='darkness';
  else if(/\b(?:own light|bioluminescen\w*|make its own)\b|নিজের আলো|জৈব আলো|अपनी रोशनी|जैव प्रकाश/iu.test(c))kind='glowfish';
  else if(/\b(?:abyss|abyssal)\b|অতল|अतल/iu.test(c))kind='abyss';
  else if(continuation.test(c)&&last!=='depth'){kind=last;continued=true;}
  else if(/\bkeep going|let'?s sink|how deep|craziest part\b/i.test(c)||d)kind='depth';
  const literalDepth=d?.literal??(/\b\d[\d,]*(?:\.\d+)?\s*(?:km|kilometers?|kilometres?)\s+underwater\b/i.exec(c)?.[0]);
  last=kind;return {kind,depthM,literalDepth,continued,...(kind==='submarine'?{analogyCan:/\bsoda can\b|সোডার ক্যান|सोडा कैन/iu.test(c)}:{})};
 });
}
/** A script-wide depth journey is context, not blanket visual authority.
 * A new unrelated substantive beat may still select its own native route. */
export function oceanBeatApplies(caption:string,beat:OceanBeat):boolean {
 if(beat.kind!=='depth'||beat.continued||beat.literalDepth||measured(caption)||sourceDepth.test(caption))return true;
 return /\b(?:sink(?:ing)?|descend(?:s|ing)?|keep going|how deep|how far down|craziest part|deepest|depth|underwater)\b|ডুব|নিচে নাম|নীচে নাম|কত গভীর|গভীরতা|এগিয়ে যাই|डूब|नीचे उतर|कितना गहरा|गहराई/iu.test(caption);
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
 const documentaryShot=planOceanDocumentaryShot(s.caption,beat);
 const colors=gradient(beat.depthM),authored=s.elements.filter(e=>protectedLayer(e)&&!e.hidden),z0=authored.length?Math.min(...authored.map(e=>e.zIndex))-100:Math.max(0,...s.elements.map(e=>e.zIndex))+1;
 const backgroundProtected=s.backgroundType==='image'||!!s.backgroundImage||s.manualFields?.some(k=>k.startsWith('background'));
 const literal=(rx:RegExp)=>s.caption.match(rx)?.[0]??'';
 const roleFor=(label:string):SemanticRole=>{
  if(/soda can/i.test(label))return 'subject';
  if(/weight down arrow|pressure direction/i.test(label)&&beat.continued)return 'continuation';
  if(/descent arrow|descending water column/i.test(label)&&!literal(/\b(?:sink|sinking|descend\w*|keep going|how deep|touch the bottom)\b|ডুব|নামি|গভীর|डूब|उतर|गहर/iu))return 'context';
  return /arrow|attenuation|disappears|direction/i.test(label)?'action':/water surface|abyss walls|deep ocean floor/i.test(label)?'context':beat.continued?'continuation':'subject';
 };
 const anchorFor=(label:string):string=>{
  if(/soda can/i.test(label))return literal(/\b(?:a soda can|soda can)\b|সোডার ক্যান|सोडा कैन/iu);
  if(/green appearance/i.test(label))return literal(/\b(?:bleed green|blood.{0,40}green|green)\b|রক্ত.*সবুজ|সবুজ রক্ত|खून.*हरा|हरा खून/iu);
  if(/ocean bottom mapping/i.test(label))return literal(/\b(?:bottom of (?:our own |the )?ocean|ocean bottom|ocean floor|sea floor)\b|সমুদ্রতল|समुद्र तल/iu);
  if(/thumbnail/i.test(label))return literal(/\bthumbnail\b|নখ|नाखून/iu);
  if(/car weight/i.test(label))return literal(/\b(?:weight of a car|car)\b|গাড়ির ওজন|গাড়ি|कार का वजन|कार/iu);
  if(/weight down arrow|pressure direction/i.test(label))return literal(/\b(?:pressure|pushes on|weight)\b|চাপ|দবাব|दबाव|वजन/iu);
  if(/descent arrow|descending water column/i.test(label))return literal(/\b(?:sink|sinking|descend\w*|keep going|how deep|touch the bottom)\b|ডুব|নামি|গভীর|डूब|उतर|गहर/iu)||beat.literalDepth||'';
  if(/Mars/i.test(label))return literal(/\bmars\b|মঙ্গল|मंगल/iu);
  if(/Everest/i.test(label))return literal(/\beverest\b|এভারেস্ট|एवरेस्ट/iu);
  if(/shipwreck|Titanic/i.test(label))return literal(/\b(?:titanic|shipwreck)\b|টাইটানিক|জাহাজের ধ্বংসাবশেষ|टाइटैनिक|जहाज का मलबा/iu);
  if(/snailfish/i.test(label))return literal(/\bsnailfish\b|স্নেইলফিশ|स्नेलफिश/iu);
  if(/diver|bubble trail/i.test(label))return literal(/\b(?:deepest dive|diver|diving tank|tank)\b|ডুবুরি|ডাইভার|গোতাখোর|गोताखोर|डाइवर/iu);
  if(/submarine/i.test(label))return literal(/\bsubmarine\b|সাবমেরিন|पनडुब्बी/iu);
  if(/light|glow/i.test(label))return literal(/\b(?:red light|sunlight|own light|light|bioluminescen\w*)\b|আলো|प्रकाश|रोशनी/iu);
  return '';
 };
 const contextBeat=beat.kind==='pressure'?{...beat,pressureAnalogy:!!literal(/\b(?:weight of a car|thumbnail)\b|গাড়ির ওজন|নখ|कार का वजन|नाखून/iu)}:beat;
 const added:CanvasElement[]=oceanSceneContext(s.id,contextBeat,index,z0,!!backgroundProtected,documentaryShot?.kind).map(e=>{
  if(/bubble trail|local bioluminescent light|descending water column/i.test(e.label)){
   const sourceText=anchorFor(e.label);
   return bindVisual(e,sourceText,sourceText?'action':beat.continued?'continuation':'context');
  }
  return e;
 });
 let z=z0+added.length;
 const add=(label:string,b:ReturnType<typeof box>,p:VectorPath[],delay=0)=>added.push(bindVisual(vector(s.id+'-ocean-'+added.length,label,b,p,z++,delay),anchorFor(label),roleFor(label)));
 const artwork=(kind:SubjectKind,label:string,b=box(13,10,74,69))=>{
  const el=subjectArtElement(kind,label,s.id+'-ocean-'+added.length,'#c6e9e8','#9bd8f3',b,null,{light:beat.depthM>=1000?'dark':beat.depthM>0?'dim':'surface',variant:0,cue:s.caption,staticObjectOnly:true});
  added.push(bindVisual({...el,label:'PulseCut ocean · '+label,animation:'fade',animDuration:Math.min(.35,s.duration*.3),delay:0,zIndex:z++,loopAnimation:'none',exitAnimation:'none',fullBleed:false},anchorFor(label),beat.continued?'continuation':'subject'));
 };
 const nativeDepth=(label='descent arrow')=>{add(label,box(36,10,28,65),[stroke('M 50 8 L 50 76','#9bd8f3',3),fill('M 34 69 L 50 91 L 66 69 Z','#9bd8f3'),stroke('M 32 18 H 68 M 32 37 H 68 M 32 56 H 68','#4c7890',1.5,.7)]);};
 const nativeSubject=oceanSubjectComposition(s.id,s.caption,beat,z,s.duration);
 if(nativeSubject.length){added.push(...nativeSubject);z+=nativeSubject.length;}
 if(documentaryShot){const layers=composeOceanDocumentaryShot(s,documentaryShot,beat,aspect,z);added.push(...layers);z+=layers.length;}
 else if(beat.kind==='everest'){
  // The native cross-section reaches the bedrock rather than floating.
 }else if(beat.kind==='red-light'){
  add('red light attenuation',box(13,9,74,65),[stroke('M 16 14 L 47 82','#ea5154',8,.9),stroke('M 35 14 L 57 82','#ea5154',6,.5),stroke('M 53 14 L 67 82','#ea5154',4,.16),stroke('M 10 47 H 90','#91c9dd',1.5,.65),stroke('M 69 63 L 90 88 M 90 63 L 69 88','#d9e7ef',3)]);
 }else if(beat.kind==='green-appearance'){
  add('green appearance symbolic light drop',box(34,12,32,60),[fill('M 50 4 C 47 17 15 46 15 65 C 15 88 32 99 50 99 C 70 99 85 87 85 65 C 85 46 55 17 50 4 Z','#52ce9d'),fill('M 29 65 Q 25 80 39 86 Q 32 77 34 64 Z','#b6f3d5')]);
 }else if(beat.kind==='darkness'){
  add('light disappears',box(14,8,72,65),[stroke('M 17 8 L 46 76','#b7e0ef',7,.22),stroke('M 47 8 L 57 76','#b7e0ef',5,.13),stroke('M 76 8 L 66 76','#b7e0ef',4,.07),stroke('M 12 78 H88','#6e93aa',1.5,.4)]);
 }else if(beat.kind==='diver'){if(!nativeSubject.length)artwork('diver','deep diver with tank');}
 else if(beat.kind==='glowfish'){if(!nativeSubject.length)artwork('glowfish','bioluminescent sea creature');}
 else if(beat.kind==='titanic'){if(!nativeSubject.length)artwork('titanic','Titanic shipwreck');}
 else if(beat.kind==='snailfish'){if(!nativeSubject.length)artwork('snailfish','pale snailfish');}
 else if(beat.kind==='submarine'){
  // Separate submarine and can analogy; independent foreground layers.
  if(beat.analogyCan)add('soda can analogy',box(70,23,19,40),[fill('M 24 6 H76 L 88 16 V85 L76 95 H24 L12 85 V16 Z','#8c9da7'),fill('M 24 9 Q50 1 76 9 L78 17 Q50 24 22 17 Z','#d5dce0'),stroke('M 25 30 L 78 70 M 78 30 L25 70','#b4c9d0',3)]);
  add('pressure direction',box(8,13,81,59),[stroke('M18 5 L32 29 M82 5 L68 29 M18 95 L32 71 M82 95 L68 71','#c9e8f0',2,.75),fill('M27 25 L34 32 L34 23 Z','#c9e8f0'),fill('M66 23 L66 32 L73 25 Z','#c9e8f0'),fill('M27 75 L34 68 L34 77 Z','#c9e8f0'),fill('M66 77 L66 68 L73 75 Z','#c9e8f0')]);
 }else if(beat.kind==='trench'||beat.kind==='abyss'){
  add(beat.kind==='trench'?'deep ocean floor':'abyss walls',box(0,15,100,66),[fill('M0 0 L13 22 L26 49 L41 96 H0 Z','#183449'),fill('M100 0 L85 23 L74 48 L58 96 H100 Z','#112a3b'),fill('M0 96 H100 V100 H0 Z','#244657'),stroke('M47 9 V77','#92b5c6',1.2,.65),fill('M 43 75 L47 84 L51 75 Z','#92b5c6')]);
 }else if(beat.kind==='pressure'){
  const car=literal(/\bweight of a car\b|গাড়ির ওজন|कार का वजन/iu),thumb=literal(/\bthumbnail\b|নখ|नाखून/iu);
  if(car)add('car weight analogy',box(15,14,70,34),[fill('M9 46 L22 19 Q30 12 40 12 H65 Q74 13 80 28 L94 46 V77 H9 Z','#6596ae'),fill('M26 25 H65 L76 45 H18 Z','#b7d8e2'),fill('M20 76 A10 10 0 1 0 40 76 A10 10 0 1 0 20 76 Z','#263747'),fill('M66 76 A10 10 0 1 0 86 76 A10 10 0 1 0 66 76 Z','#263747')]);
  if(car||thumb)add('weight down arrow',box(42,49,16,15),[stroke('M50 0 V70','#e8bd7b',6),fill('M20 60 L50 100 L80 60 Z','#e8bd7b')]);
  if(thumb)add('thumbnail symbolic surface',box(31,65,38,13),[fill('M4 60 Q50 0 96 60 V100 H4 Z','#d7ad95'),fill('M21 62 Q50 18 79 62 Q50 83 21 62 Z','#f0d6c7')]);
  // A measured water-pressure fact without a named analogy must not
  // invent a car/thumbnail. Reuse the existing all-direction pressure
  // symbol, not a gravitational down-only arrow.
  if(!car&&!thumb)add('pressure direction',box(8,13,81,59),[stroke('M18 5 L32 29 M82 5 L68 29 M18 95 L32 71 M82 95 L68 71','#c9e8f0',2,.75),fill('M27 25 L34 32 L34 23 Z','#c9e8f0'),fill('M66 23 L66 32 L73 25 Z','#c9e8f0'),fill('M27 75 L34 68 L34 77 Z','#c9e8f0'),fill('M66 77 L66 68 L73 75 Z','#c9e8f0')]);
 }else if(beat.kind==='mars-comparison'){
  add('Mars mapping symbol',box(8,13,40,55),[fill('M50 3 A47 47 0 1 0 50 97 A47 47 0 1 0 50 3 Z','#b95c42'),fill('M25 25 A12 12 0 1 0 25 49 A12 12 0 1 0 25 25 Z','#85452f'),fill('M70 52 A16 16 0 1 0 70 84 A16 16 0 1 0 70 52 Z','#954c35'),stroke('M4 50 Q50 20 96 50 M4 50 Q50 80 96 50 M50 3 Q18 50 50 97 M50 3 Q82 50 50 97','#eab08d',1.5,.85)]);
  add('ocean bottom mapping symbol',box(54,13,39,55),[fill('M50 3 A47 47 0 1 0 50 97 A47 47 0 1 0 50 3 Z','#226784'),stroke('M12 30 Q32 11 50 30 T88 30 M8 48 Q30 24 49 49 T92 48 M14 67 Q30 46 52 70 T87 67 M28 83 Q52 60 72 83','#9bcbdc',1.7),stroke('M38 39 L62 63 M62 39 L38 63','#e6b671',2)]);
 }else nativeDepth();
 if(beat.literalDepth){
  const t:CanvasElement={id:s.id+'-ocean-depth-literal',type:'heading',label:'PulseCut ocean · literal depth annotation',x:5,y:4,width:90,height:9,color:'#e2f2f7',fontSize:aspect==='9:16'?39:30,opacity:1,animation:'fade',animDuration:.15,delay:0,zIndex:z++,text:beat.literalDepth};
  added.push(bindVisual(t,literal(new RegExp(beat.literalDepth.replace(/[.*+?^\$\{\}()|[\]\\]/g,'\\$&'),'iu')),'evidence'));
 }
 // Leave every author/locked/imported layer unchanged. Hide only known
 // automatic production layers, never delete them. New illustration
 // remains a separate layer stack and never an auto whole-frame camera.
 const old=s.elements.map(e=>!protectedLayer(e)&&autoLayer(e)?{...e,hidden:true}:e);
 return {...s,...(!backgroundProtected?{backgroundType:'gradient' as const,backgroundColor:colors[0],backgroundGradient:`linear-gradient(180deg, ${colors[0]} 0%, ${colors[1]} 100%)`}:{}),...(!s.cameraMotion?.manual&&!s.manualFields?.includes('cameraMotion')?{cameraMotion:undefined}:{}),elements:[...old,...added]};
}
