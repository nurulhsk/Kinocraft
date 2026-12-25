import type { AspectRatio, CanvasElement, Scene, VoiceoverVisualStyle } from '../types/studio';
export type ScriptLayout = 'editorial' | 'figure' | 'comparison' | 'topic';
export interface ScriptBeat { text:string; duration:number; layout:ScriptLayout; }
const numeric = /[+−-]?\p{Nd}+(?:[.,]\p{Nd}+)*(?:\s*(?:%|percent\b|million\b|billion\b|trillion\b|lakh\b|crore\b|কোটি|লক্ষ|শতাংশ|करोड़|लाख|प्रतिशत))?/iu;
const versus = /\s+(?:versus|vs\.?|বনাম|बनाम)\s+/iu;
const topicRules = [ [/\b(?:forests?|trees?|deforestation|ecosystem|nature)\b|বন|গাছ|जंगल|पेड़/iu,'TreePine'], [/\b(?:factor(?:y|ies)|industrial|manufacturing|industry)\b|কারখানা|कारखाना/iu,'Factory'], [/\b(?:energy|electricity|solar|fuel)\b|বিদ্যুৎ|ऊर्जा/iu,'Zap'], [/\b(?:money|profit|wealth|cost|price)\b|টাকা|লাভ|पैसा|लाभ/iu,'Coins'], [/\b(?:water|river|ocean|rain)\b|নদী|पानी/iu,'Droplets'], [/\b(?:technology|network|internet|computer)\b|প্রযুক্তি|तकनीक/iu,'Network'] ] as const;
const topic = (s:string) => topicRules.find(([rx])=>rx.test(s))?.[1];
export function suggestLayout(text:string):ScriptLayout { return text.split(versus).length===2 ? 'comparison' : numeric.test(text) ? 'figure' : topic(text) ? 'topic' : 'editorial'; }
export function splitScript(script:string,wpm=145,language='en'):ScriptBeat[]{
 if(!Number.isFinite(wpm)||wpm<60||wpm>240) throw new Error('Narration speed must be 60–240 words per minute.');
 if(script.length>60000) throw new Error('Use up to 60,000 characters per storyboard.');
 const segmenter = new Intl.Segmenter(language,{granularity:'sentence'});
 const maxWords=Math.max(3,Math.floor(wpm*10/60));
 const result:ScriptBeat[]=[];
 for(const line of script.trim().split(/\n+/u)) for(const {segment} of segmenter.segment(line)){
  const words=segment.trim().split(/\s+/u).filter(Boolean);
  for(let i=0;i<words.length;i+=maxWords){const text=words.slice(i,i+maxWords).join(' ');result.push({text,duration:Math.max(2,Math.min(12,Math.round(text.split(/\s+/u).length*60/wpm*10)/10)),layout:suggestLayout(text)});}
 }
 if(result.length>300) throw new Error('Storyboard exceeds 300 scenes. Split your script into chapters.');
 return result;
}
const themes:Record<VoiceoverVisualStyle,string[]>={editorial:['#101820','#FF987D','#F4F6F8'],documentary:['#14241D','#B6DCA0','#F4F6F8'],kinetic:['#171329','#C6B2FF','#F4F6F8'],data:['#102237','#81D9F4','#F4F6F8']};
export function compileScriptScenes(beats:readonly ScriptBeat[],style:VoiceoverVisualStyle,ratio:AspectRatio):Scene[]{
 if(!beats.length||beats.length>300||beats.some(b=>!b.text.trim()||!Number.isFinite(b.duration)||b.duration<1||b.duration>12))throw new Error('Each scene needs narration and a duration of 1–12 seconds.');
 const [bg,accent,ink]=themes[style]; const portrait=ratio==='9:16'||ratio==='4:5'; const uid=globalThis.crypto.randomUUID();
 return beats.map((b,i)=>{const id=`script-${uid}-${i}`,elements:CanvasElement[]=[];
 const add=(type:CanvasElement['type'],label:string,x:number,y:number,width:number,height:number,props:Partial<CanvasElement>={})=>elements.push({id:`${id}-${elements.length}`,type,label,x,y,width,height,color:ink,fontSize:30,opacity:1,animation:'fade',delay:0,animDuration:.35,zIndex:elements.length,...props});
 const words=b.text.trim(); const size=Math.max(16,Math.min(38,Math.round(42-Math.max(0,words.length-45)*.15))); const value=words.match(numeric)?.[0]; const parts=words.split(versus);
 add('shape','Accent line',7,9,13,1.5,{shapeKind:'rect',color:accent,animation:'none'});
 if(b.layout==='figure'&&value){add('heading','Narrated figure',7,16,86,26,{text:value,color:accent,fontSize:58});add('body','Figure context',7,46,86,34,{text:words,fontSize:size});}
 else if(b.layout==='comparison'&&parts.length===2){parts.forEach((p,j)=>{const x=portrait?7:7+j*45,y=portrait?17+j*33:24,w=portrait?86:41;
  // Distinct layer identity: both sides shared 'Comparison
  // panel' / 'Comparison text', so the Layers panel rows were
  // identical and an edit could not say which side it meant.
  // First side keeps its exact label; second is named by side
  // and its own words.
  const side=j?` · ${portrait?'bottom':'right'}: ${p.trim().slice(0,32)}`:'';
  add('shape',`Comparison panel${side}`,x,y,w,29,{shapeKind:'rect',color:'#293440'});add('body',`Comparison text${side}`,x+3,y+3,w-6,23,{text:p,fontSize:Math.min(size,27),color:j?accent:ink});});}
 else if(b.layout==='topic'&&topic(words)){add('vector-icon','Topic icon',portrait?30:70,portrait?16:24,portrait?40:23,portrait?26:40,{lucideIconName:topic(words),color:accent});add('heading','Narration',7,portrait?46:22,portrait?86:59,portrait?34:56,{text:words,fontSize:size});}
 else {add('heading','Narration',7,20,86,60,{text:words,fontSize:size});}
 return {id,title:Array.from(words).slice(0,45).join(''),caption:words,duration:b.duration,backgroundType:'solid',backgroundColor:bg,transition:'cut',elements};});
}
