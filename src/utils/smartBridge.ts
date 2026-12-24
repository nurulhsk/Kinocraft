import type { Scene, CanvasElement } from '../types/studio';
import { normalizeTransitionType, type CanonicalTransitionType } from './transitions';
import { markManualSceneFields } from './manualEdit';

export interface SmartBridgeChoice { transition: CanonicalTransitionType; duration: number; reason: string }
const chartTypes = new Set(['chart','donut-chart','line-chart','funnel-chart','progress-bar','metric','stat-pair']);
const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.filter(w=>w.length>2 && !['the','and','with','this','that','from','for','are','was','scene','slide','into'].includes(w)) ?? []);
function visible(s: Scene): CanvasElement[] { return s.elements.filter(e=>!e.hidden && e.opacity>0 && (!e.clipWindow || e.clipWindow.end>e.clipWindow.start)); }
function describe(s: Scene) {
  const els=visible(s);
  const text=[s.title,s.caption,...els.flatMap(e=>[e.label,e.text,e.subtext,e.dataMotion?.title,e.geoMotion?.title,e.documentary?.title])].filter(Boolean).join(' ');
  const title=s.title+' '+els.filter(e=>e.type==='heading').map(e=>e.text||'').join(' ');
  return {els,text,title,tokens:words(text),data:els.some(e=>chartTypes.has(e.type)||!!e.dataMotion),geo:els.some(e=>!!e.geoMotion),image:s.backgroundType==='image'||els.some(e=>e.type==='image'),dense:els.filter(e=>['heading','body','callout','checklist','comparison'].includes(e.type)).length>=3||s.caption.length>100, horizontal:els.filter(e=>e.animation==='slide-left'&&!['heading','body','pattern-visual'].includes(e.type)).length,vertical:els.filter(e=>e.animation==='slide-up'&&!['heading','body','pattern-visual'].includes(e.type)).length};
}
function similarity(a:Set<string>,b:Set<string>){let n=0; for(const w of a) if(b.has(w)) n++; return n/Math.max(1,a.size+b.size-n);}
function luminance(c:string){ const m=/^#([\da-f]{6})$/i.exec(c); if(!m)return null; const rgb=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255); return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722; }
/** Offline metadata-based direction. The transition plays inside the incoming scene, not over narration timing. */
export function recommendSmartBridge(from:Scene,to:Scene,previous?:CanonicalTransitionType):SmartBridgeChoice {
  const a=describe(from), b=describe(to), related=similarity(a.tokens,b.tokens);
  const minDuration=Math.min(from.duration,to.duration);
  const chapter=/\b(chapter|part\s+\d+|conclusion|epilogue|years? later|flashback|aftermath)\b|অধ্যায়|উপসংহার|अध्याय|निष्कर्ष/i.test(b.title);
  const urgency=/\b(breaking|urgent|alert|warning|sudden|crash|explosion)\b|সতর্কতা|জরুরি|चेतावनी|अचानक/i.test(b.title);
  const detail=/\b(close[ -]?up|detail|zoom|inside|microscopic|magnified)\b|কাছ থেকে|करीब से/i.test(b.title);
  const la=luminance(from.backgroundColor),lb=luminance(to.backgroundColor);
  const contrast=la!==null&&lb!==null&&Math.abs(la-lb)>.55;
  const cameraBusy=!!to.cameraMotion?.enabled && (Math.abs(to.cameraMotion.to.zoom-to.cameraMotion.from.zoom)>.35||Math.abs(to.cameraMotion.to.x-to.cameraMotion.from.x)>12||Math.abs(to.cameraMotion.to.y-to.cameraMotion.from.y)>12);
  const incomingEarly=b.els.some(e=>['heading','metric','chart','line-chart','body'].includes(e.type)&&e.delay<.15&&e.animation!=='none');
  let t:CanonicalTransitionType='cut', seconds=0, reason='Ordinary scene change: clean cut (owner: dissolve/blur do not fit this kind of video).';
  if(!Number.isFinite(minDuration)||minDuration<1.35||urgency){t='cut';seconds=0;reason=urgency?'Urgent editorial beat: immediate cut.':'Short scene: preserve reading and narration time.';}
  else if(chapter&&minDuration>=3){t='dip-black';seconds=.7;reason='Chapter or time break: separate narrative sections.';}
  else if(cameraBusy){t='cut';seconds=0;reason='Active camera movement: avoid competing motion effects.';}
  else if(b.dense|| (a.data&&b.data)){t='cut';seconds=0;reason='Text-heavy or consecutive data scenes: keep information sharp.';}
  else if(detail&&(a.image||b.image||related>.12)){t='zoom';seconds=.42;reason='Move from context into a visual detail.';}
  else if(a.geo&&b.geo){t='cut';seconds=0;reason='Map continuity: cut keeps geographic reference unshifted, no dissolve.';}
  else if(b.geo){t='cut';seconds=0;reason='Geographic explanation arrives on a clean cut.';}
  else if(b.data&&!a.data){t='cut';seconds=0;reason='New data visualization arrives sharp on a clean cut.';}
  else if(b.vertical>b.horizontal&&b.vertical>0){t='slide-up';seconds=.38;reason='Vertical graphic motion motivates an upward bridge.';}
  else if(b.horizontal>0&&b.horizontal>=b.vertical){t='slide';seconds=.38;reason='Horizontal graphic motion motivates a lateral bridge.';}
  else if(contrast){t='cut';seconds=0;reason='Strong background contrast: avoid a muddy blend.';}
  else if(a.image&&b.image&&related>.1){t='cut';seconds=0;reason='Related scenes: clean cut, no dissolve (owner verdict).';}
  else if(a.image!==b.image){t='cut';seconds=0;reason='Medium change: clean cut, no blur-dissolve (owner verdict).';}
  else if(related<.05){t='cut';seconds=0;reason='Different subjects with no clear continuity: neutral editorial cut.';}
  // Avoid consecutive decorative moves; repeated cuts are fine.
  if(previous===t&&['slide','slide-up','zoom','wipe','blur-dissolve'].includes(t)){t='cut';seconds=0;reason+=' Repeated dynamic effect replaced by a clean cut for pacing.';}
  if(t!=='cut'){
    const budget=Math.min(minDuration*.25,to.caption && (!to.captionWindow || to.captionWindow.startSec<.4) ? .35 : .8, incomingEarly ? .35 : .8);
    seconds=Math.floor(Math.min(seconds,budget)*20+1e-8)/20;
    if(seconds<.2){t='cut';seconds=0;reason='Insufficient time for a readable transition.';}
  }
  return {transition:t,duration:seconds,reason};
}
export function smartBridgeProject(scenes:Scene[], target?:number):Scene[] {
  let previous:CanonicalTransitionType|undefined;
  return scenes.map((s,i)=>{
    if(i===0)return s;
    if((target!==undefined&&i!==target)||(target===undefined&&s.transitionSource==='manual')){previous=normalizeTransitionType(s.transition);return s;}
    const choice=recommendSmartBridge(scenes[i-1],s,previous);previous=choice.transition;
    // Explicitly applied by her: mark bridge fields manual so Build
    // Scenes regeneration does not silently undo the applied bridge.
    return markManualSceneFields(s,{transition:choice.transition,transitionDuration:choice.duration,transitionSource:'smart',transitionReason:choice.reason});
  });
}
