import type { AspectRatio, CanvasElement, Scene, SceneCaptionRow } from '../types/studio';

type VectorPath={d:string;fill:string;stroke:string;strokeWidth:number;opacity:number};
type VectorDocument={viewBox:readonly number[];paths:readonly VectorPath[]};

type Operation = 'pour' | 'heat' | 'filter' | 'collect';
export type ProcessStep = Readonly<{ operation: Operation; actionWord: number }>;
export type NarratedProcess = Readonly<{ subject: 'water'; steps: readonly ProcessStep[] }>;
type WordTiming = Readonly<{ time: number; end: number }>;

const words = (value: string) => value.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const marker = /\b(first|initially|second|third|fourth|then|next|after that|finally|lastly)\b/giu;
const opening = /^(?:first|initially)$/iu;
const last = /^(?:finally|lastly)$/iu;
const excluded = /[?？]|\b(?:not|never|without|unless|might|may|could|should|if|whether|instead|would|either|or|while|simultaneously|before)\b/iu;
const action = /^(?:(?:we|you|they)\s+)?(pours?|heats?|filters?|collects?)\s+((?:the\s+)?water|it)\b([\s\S]*)$/idu;
const normal = { pour:'pour', pours:'pour', heat:'heat', heats:'heat', filter:'filter', filters:'filter', collect:'collect', collects:'collect' } as const;

/** Narrow, fail-closed local recognizer. Narration must explicitly name water and three or four distinct operations in order. */
export function planNarratedProcess(text: string): NarratedProcess | undefined {
  const s = text.trim().normalize('NFC');
  if (!s || s.length > 700 || excluded.test(s)) return;
  const boundaries = [...s.matchAll(marker)];
  if (boundaries.length < 3 || boundaries.length > 4 || boundaries[0].index !== 0 ||
      !opening.test(boundaries[0][0]) ||
      !last.test(boundaries.at(-1)![0]) ||
      boundaries.slice(1, -1).some((m, i) => opening.test(m[0]) || last.test(m[0]) ||
        (/^(?:second|third|fourth)$/iu.test(m[0]) && m[0].toLowerCase() !== ['second', 'third', 'fourth'][i]))) return;
  const steps: ProcessStep[] = [];
  for (let i = 0; i < boundaries.length; i++) {
    const m = boundaries[i];
    const untrimmed = m.index! + m[0].length;
    const begin = untrimmed + (s.slice(untrimmed).match(/^[ ,:]+/u)?.[0].length ?? 0);
    const segment = s.slice(begin, boundaries[i + 1]?.index ?? s.length).trim();
    const parsed = action.exec(segment);
    if (!parsed?.indices?.[1]) return;
    const subject = parsed[2];
    if (!i && subject.toLowerCase() === 'it') return;
    const operation = normal[parsed[1].toLowerCase() as keyof typeof normal];
    if (!operation || steps.some(p => p.operation === operation)) return;
    // Do not claim a complex operation after an ordinary-looking lead clause.
    // Only supported preposition phrases or simple temperature/speed modifiers are allowed.
    const trailing = parsed[3].replace(/[\s,.;!]+$/u, '').trim();
    if (trailing && !/^(?:(?:slowly|gently|carefully|evenly)|(?:(?:in|into|through)\s+(?:(?:the|a|an)\s+)?(?:clean\s+)?(?:pot|kettle|vessel|tank|container|cup|jar|bottle|funnel|filter|sieve|mesh)))(?:\s+(?:slowly|gently|carefully|evenly))?$/iu.test(trailing)) return;
    steps.push({ operation, actionWord: words(s.slice(0, begin + parsed.indices[1][0])).length });
  }
  return { subject:'water', steps };
}

const muted='#94B3C5', glass='#D1EBEE', water='#5EE5D2', heat='#FFD18A';
const line=(d:string,stroke:string,strokeWidth=4):VectorPath=>({d,stroke,strokeWidth,fill:'none',opacity:1});
const fill=(d:string,color:string):VectorPath=>({d,stroke:'none',strokeWidth:0,fill:color,opacity:1});
const doc = (...paths:VectorPath[]):VectorDocument => ({viewBox:[0,0,100,84],paths});

const art:Record<Operation,{label:string;apparatus:VectorDocument;action:VectorDocument}> = {
  pour:{
    label:'Pour',
    apparatus:doc(line('M 9 38 L 28 15 L 46 30 L 42 37 L 34 36 L 25 51 Z M 15 33 L 9 29 Q 4 25 10 20 L 16 18 M 53 54 L 57 76 H 87 L 92 54 M 51 54 H 94',glass)),
    action:doc(line('M 42 37 C 57 37 57 50 65 55 V 62 M 69 60 V 65 M 75 63 V 67',water),fill('M 58 69 H 87 L 86 75 H 59 Z',water)),
  },
  heat:{
    label:'Heat',
    apparatus:doc(line('M 20 31 L 24 60 H 76 L 81 31 M 16 31 H 85 M 28 20 H 72 M 39 20 V 14 H 61 V 20 M 8 34 H 21 M 80 34 H 92',glass),line('M 19 69 H 81',muted,3)),
    action:doc(line('M 33 80 C 29 75 37 73 33 67 M 49 80 C 45 75 53 73 49 66 M 65 80 C 61 75 69 73 65 67',heat,3.5),line('M 27 49 C 35 46 43 53 52 49 S 66 48 74 49',water,3)),
  },
  filter:{
    label:'Filter',
    apparatus:doc(line('M 15 16 H 85 L 61 43 V 54 H 41 V 43 Z M 14 32 H 85 M 36 64 L 40 79 H 62 L 67 64',glass),line('M 25 27 H 75 M 35 23 L 43 29 M 49 23 L 57 29 M 63 23 L 70 28',muted,2)),
    action:doc(line('M 50 37 V 49 M 50 56 V 60 M 50 64 V 67',water,4),fill('M 41 72 H 62 L 61 78 H 42 Z',water)),
  },
  collect:{
    label:'Collect',
    apparatus:doc(line('M 43 14 H 59 V 26 L 67 34 V 71 Q 67 77 61 77 H 41 Q 35 77 35 71 V 34 L 43 26 Z M 43 18 H 59 M 27 78 H 75',glass),line('M 73 30 V 64 M 71 39 H 76 M 71 49 H 76 M 71 60 H 76',muted,2)),
    action:doc(fill('M 37 52 H 65 V 71 Q 65 75 61 75 H 41 Q 37 75 37 71 Z',water),line('M 49 24 V 34 M 49 37 V 41',water)),
  },
};

function slot(index:number,count:number,wide:boolean){
  if(wide){const step=88/count;return {x:6+step*index,y:27,width:step-4,height:42};}
  const step=76/count;
  return {x:12,y:6+step*index,width:36,height:step-2};
}

/** Return independent native vector layers only when all operative words have reliable source time and a readable hold. */
export function narratedProcessOnsets(
  plan: NarratedProcess, spokenWords: readonly WordTiming[], sceneStart: number, start: number, end: number,
): number[] {
  if (![sceneStart,start,end].every(Number.isFinite)||start<0||end<=start||plan.steps.length<3||plan.steps.length>4) return [];
  let preceding = -Infinity;
  for(const word of spokenWords){
    if (!Number.isFinite(word.time)||!Number.isFinite(word.end)||word.time < sceneStart+start-.002||
        word.end < word.time||word.time < preceding-.002||word.end > sceneStart+end+.002) return [];
    preceding=word.end;
  }
  const times = plan.steps.map(s => (spokenWords[s.actionWord]?.time ?? NaN) - sceneStart);
  if (times.some((t,i)=>!Number.isFinite(t)||t<start-.002||t>end-.50||i>0&&t-times[i-1]<.42)) return [];
  return times.map(t=>Math.max(start,t));
}

// All paths are closed-over constants above; source caption/JSON never enters SVG markup.
const vectorUrl=(doc:VectorDocument)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${doc.viewBox.join(' ')}" width="100" height="84">${doc.paths.map(p=>
   `<path d="${p.d}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" opacity="${p.opacity}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`);

export interface ProcessCue extends SceneCaptionRow {
  wordTimes: readonly {text:string;startSec:number;endSec:number}[];
}

const readNumber=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
export function readProcessCues(value:unknown):ProcessCue[] {
  if(!Array.isArray(value)||value.length<1||value.length>5)throw Error('Expected 1–5 word-timed captions.');
  let previousEnd=0;
  return value.map((row)=>{
   if(!row||typeof row!=='object'||typeof row.text!=='string'||!row.text.trim()||row.text.length>700||/\n\s*\n/.test(row.text)||
      !readNumber(row.startSec)||!readNumber(row.endSec)||row.startSec<previousEnd-1e-6||row.endSec<=row.startSec||
      !Array.isArray(row.wordTimes)||!row.wordTimes.length||row.wordTimes.length>180)throw Error('Invalid caption timing row.');
   previousEnd=row.endSec;
   let wordEnd=row.startSec;
   const wordTimes: ProcessCue["wordTimes"]=row.wordTimes.map((word:unknown)=>{
    if(!word||typeof word!=='object')throw Error('Invalid word timing.');
    const w=word as Record<string,unknown>;
    if(typeof w.text!=='string'||w.text.length>120||words(w.text).length!==1||
       !readNumber(w.startSec)||!readNumber(w.endSec)||w.startSec<wordEnd-.002||
       w.endSec<=w.startSec||w.endSec>row.endSec+.002)throw Error('Invalid word timing.');
    wordEnd=w.endSec;
    return {text:w.text,startSec:w.startSec,endSec:w.endSec};
   });
   const normalize=(text:string)=>words(text.normalize('NFKC').toLowerCase()).join(' ');
   if(normalize(row.text)!==normalize(wordTimes.map(w=>w.text).join(' ')))throw Error('Caption and timed words do not match.');
   return {text:row.text,startSec:row.startSec,endSec:row.endSec,wordTimes};
  });
}

/** Main-compatible offline process: original audio, timed captions, individually editable native SVG layers. */
export function buildNarratedProcessScene(cues:readonly ProcessCue[], duration:number, ratio:AspectRatio, id:string):Scene|undefined {
  if(!Number.isFinite(duration)||duration<=0||!cues.length||cues[0].startSec>.95||
     duration-cues.at(-1)!.endSec>.95||cues.at(-1)!.endSec>duration+.001||
     cues.at(-1)!.endSec-cues[0].startSec>24||
     cues.some((c,i)=>i>0&&c.startSec-cues[i-1].endSec>=.72))return;
  const text=cues.map(c=>c.text.trim()).join(' ');
  const plan=planNarratedProcess(text);
  if(!plan)return;
  const times=narratedProcessOnsets(plan,cues.flatMap(c=>c.wordTimes.map(w=>({time:w.startSec,end:w.endSec}))),0,cues[0].startSec,duration);
  if(!times.length)return;
  const wide=ratio==='16:9';
  const elements:CanvasElement[]=[];
  const add=(props:Omit<CanvasElement,'id'|'zIndex'|'opacity'|'fontSize'|'color'|'animation'|'animDuration'|'easing'>)=>{
   elements.push({...props,id:`${id}-${elements.length}`,zIndex:elements.length,opacity:1,fontSize:25,color:'#E4FAF8',
    animation:'fade',easing:'ease-out',animDuration:.20});
  };
  for(let i=0;i<plan.steps.length;i++){
   const selected=art[plan.steps[i].operation];
   const delay=times[i],geometry=slot(i,plan.steps.length,wide);
   const prefix='Narrated process · '+(i+1)+' '+selected.label;
   add({type:'image',label:prefix+' apparatus',...geometry,diagram:true,imageUrl:vectorUrl(selected.apparatus),delay});
   add({type:'image',label:prefix+' action',...geometry,diagram:true,imageUrl:vectorUrl(selected.action),delay});
   add({type:'body',label:prefix+' label',x:wide?geometry.x:51,y:wide?geometry.y+geometry.height-1:geometry.y+geometry.height*.29,
    width:wide?geometry.width:35,height:9,text:(i+1)+' · '+selected.label,delay});
   if(i)add({type:'image',label:prefix+' handoff',x:wide?geometry.x-5:29,y:wide?44:geometry.y-3,width:wide?5:6,height:wide?8:5,
    diagram:true,imageUrl:vectorUrl(doc(line(wide?'M 11 42 H 80 M 60 23 L 81 42 L 60 61':'M 50 11 V 67 M 29 48 L 50 70 L 71 48',water,9))),delay});
  }
  return {id,title:'Narrated water process',duration,caption:text,captionRows:cues.map(({text,startSec,endSec,wordTimes})=>({text,startSec,endSec,wordTimes:wordTimes.map(w=>({...w}))})),
   backgroundType:'solid',backgroundColor:'#101D31',transition:'cut',elements};
}
