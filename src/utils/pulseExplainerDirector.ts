import type {AspectRatio, CanvasElement, Scene} from '../types/studio';
import type {ScriptBeat} from './scriptToScene';

/** Offline, deterministic animated explainer storyboard. Layers are editable in the normal editor.
 * This does not synthesize character rigs or align against recorded audio. */
const subjects = [
 {rx:/\b(?:money|save|saving|bank|salary|income|wealth|cash|deposit)\b|টাকা|সঞ্চয়|पैसा|बचत/iu,icon:'wallet',label:'Personal finance',kind:'money'},
 {rx:/\b(?:inflation|price|expensive|cost|rising|growth|percent)\b|মুদ্রাস্ফীতি|দাম|महंगाई|कीमत/iu,icon:'trending-up',label:'Changing prices',kind:'growth'},
 {rx:/\b(?:health|heart|doctor|hospital|medical|care)\b|স্বাস্থ্য|চিকিৎসা|स्वास्थ्य|अस्पताल/iu,icon:'heart-pulse',label:'Health',kind:'health'},
 {rx:/\b(?:science|research|atom|experiment|physics)\b|বিজ্ঞান|গবেষণা|विज्ञान/iu,icon:'atom',label:'Science',kind:'science'},
 {rx:/\b(?:time|day|year|month|calendar|deadline)\b|সময়|বছর|दिन|साल/iu,icon:'calendar-days',label:'Time',kind:'time'},
 {rx:/\b(?:work|job|office|employee|business|career)\b|কাজ|চাকরি|नौकरी|काम/iu,icon:'briefcase-business',label:'Work',kind:'work'},
] as const;
export function classifyExplainer(text:string){return subjects.find(s=>s.rx.test(text))??{icon:'lightbulb',label:'Idea',kind:'idea'};}
const palettes=[{bg:'#111E31',accent:'#75D6DB',warm:'#FFC18A',ink:'#F4F6FA'},{bg:'#211D31',accent:'#A5A3FA',warm:'#FFCB8E',ink:'#F8F7FB'},{bg:'#132B2B',accent:'#89D9BA',warm:'#F4BD7D',ink:'#F7FAF7'}];
export function directExplainerScenes(beats:readonly ScriptBeat[],ratio:AspectRatio):Scene[]{
 if(!beats.length||beats.length>300)throw Error('Provide 1–300 script beats.');
 const portrait=ratio==='9:16'||ratio==='4:5';
 const idPrefix=`explainer-${crypto.randomUUID()}`;
 return beats.map((beat,i)=>{
  if(!beat.text.trim()||!Number.isFinite(beat.duration)||beat.duration<1||beat.duration>12)throw Error('Invalid narration beat or duration.');
  const subject=classifyExplainer(beat.text),p=palettes[i%palettes.length];
  const id=`${idPrefix}-${i}`,elements:CanvasElement[]=[];
  const add=(type:CanvasElement['type'],label:string,x:number,y:number,width:number,height:number,props:Partial<CanvasElement>={})=>elements.push({id:`${id}-layer-${elements.length}`,type,label,x,y,width,height,color:p.ink,fontSize:32,opacity:1,animation:'slide-up',animDuration:.65,delay:0,zIndex:elements.length,...props});
  // Composited editorial illustration, not a single flattened SVG. Every layer can be moved, replaced and animated.
  add('shape','Illustration stage',portrait?8:6,portrait?14:12,portrait?84:88,portrait?49:72,{shapeKind:'rect',color:'#25364B',animation:'fade'});
  add('shape','Color accent',portrait?12:10,portrait?17:17,portrait?76:80,2,{shapeKind:'rect',color:p.accent,animation:'slide-right',delay:.1});
  const figureX=portrait?18:16,figureY=portrait?26:31;
  add('shape','Character · head',figureX+10,figureY,17,portrait?9:18,{shapeKind:'circle',color:p.warm,animation:'pop',delay:.18,loopAnimation:'bob',loopSpeed:.65});
  add('shape','Character · torso',figureX+7,figureY+(portrait?9:18),23,portrait?17:27,{shapeKind:'rect',color:p.accent,animation:'slide-up',delay:.28,loopAnimation:'sway',loopSpeed:.7});
  add('shape','Character · left arm',figureX+1,figureY+(portrait?12:22),8,portrait?13:19,{shapeKind:'rect',color:p.warm,animation:'rotate-in',delay:.4,loopAnimation:'sway',loopSpeed:.9});
  add('shape','Character · right arm',figureX+28,figureY+(portrait?12:22),8,portrait?13:19,{shapeKind:'rect',color:p.warm,animation:'rotate-in',delay:.45,loopAnimation:'sway',loopSpeed:1.1});
  const iconX=portrait?59:63,iconY=portrait?29:35;
  add('vector-icon',`Subject · ${subject.label}`,iconX,iconY,portrait?24:21,portrait?15:31,{lucideIconName:subject.icon,color:p.warm,animation:'zoom-in',delay:.55,loopAnimation:'pulse',loopSpeed:.8});
  add('heading','Visual concept',portrait?15:56,portrait?49:66,portrait?70:38,portrait?10:13,{text:subject.label,fontSize:portrait?30:36,color:p.accent,animation:'slide-left',delay:.65});
  // Keep caption in a distinct editable layer, instead of burning narration into artwork.
  const excerpt=beat.text.trim();
  add('body','Narration caption',portrait?8:9,portrait?70:83,portrait?84:82,portrait?19:13,{text:excerpt,fontSize:portrait?27:29,animation:'fade',delay:.75});
  return {id,title:`${subject.label} · ${i+1}`,caption:excerpt,duration:beat.duration,backgroundType:'solid',backgroundColor:p.bg,transition:i%3===0?'fade':'cut',elements};
 });
}
