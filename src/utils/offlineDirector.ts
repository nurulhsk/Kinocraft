import {planPulseMotionDraft} from './pulseMotionDraft';
import type { AspectRatio, CanvasElement, Scene, VoiceoverVisualStyle } from '../types/studio';
import {editorialIsNegated} from './editorialLanguage';
import { sentenceIllustrationElements } from './sentenceIllustration';
import type { SceneSegmentBlueprint } from './voiceoverEngine';
import type { SmartDirectedScenePlan } from './smartDirectorEngine';
import { autoScoreSceneFoley } from './kinetiFoley';
import { directPulseVectorGraphic, directPulseVectorScene, pulseVectorForgeElements, pulseVectorSceneElements } from './pulseVectorForgeProducer';

// Only literal transcript facts are used. No guessed numerical datasets or semantic API calls.
const themes = {
  editorial: { background: '#101820', panel: '#263440', accent: '#FF987D', text: '#F4F6F8' },
  kinetic: { background: '#171329', panel: '#30294C', accent: '#C6B2FF', text: '#F4F6F8' },
  documentary: { background: '#14241D', panel: '#293D32', accent: '#B6DCA0', text: '#F4F6F8' },
  data: { background: '#102237', panel: '#203A50', accent: '#81D9F4', text: '#F4F6F8' },
} satisfies Record<VoiceoverVisualStyle, {background:string; panel:string; accent:string; text:string}>;
const topics = [
  { rx: /\b(factory|factories|industrial|industry|manufacturing|corporation)\b|কারখানা|कारखाना/iu, icon: 'Factory', pattern: 'iso-grid' },
  { rx: /\b(water|river|ocean|pollution|contamination)\b|নদী|দূষণ|पानी|प्रदूषण/iu, icon: 'Droplets', pattern: 'wave-mesh' },
  { rx: /\b(tree|trees|forest|forests|deforestation|environment|nature|ecosystem)\b|বন|গাছ|পরিবেশ|जंगल|पेड़|पर्यावरण/iu, icon: 'TreePine', pattern: 'mountain-layers' },
  { rx: /\b(energy|electricity|power|solar|battery|fuel)\b|বিদ্যুৎ|শক্তি|बिजली|ऊर्जा/iu, icon: 'Zap', pattern: 'circuit-board' },
  { rx: /\b(money|profit|market|cost|price|wealth|tax)\b|টাকা|লাভ|অর্থ|पैसा|लाभ|धन/iu, icon: 'Coins', pattern: 'data-matrix' },
  { rx: /\b(country|countries|border|world|global|route)\b|দেশ|বিশ্ব|देश|दुनिया/iu, icon: 'Globe', pattern: 'topography' },
  { rx: /\b(network|computer|technology|software|internet|AI)\b|প্রযুক্তি|तकनीक/iu, icon: 'Network', pattern: 'circuit-board' },
] as const;
function clip(text: string, length: number) { const chars = Array.from(text); return chars.length > length ? chars.slice(0, length - 1).join('') + '…' : text; }
const numeric = /[+−-]?[\p{Nd}]+(?:[.,][\p{Nd}]+)*(?:\s*(?:%|percent\b|percentage\b|million\b|billion\b|trillion\b|lakh\b|crore\b|শতাংশ|লক্ষ|কোটি|प्रतिशत|लाख|करोड़))?/giu;
// Conservative discourse analysis: retain the original clauses and connectors.
// Questions, negations and uncertain causal statements are deliberately not diagrammed as facts.
export function analyzeNarrationRelation(caption: string): {kind: 'cause'|'contrast'|'sequence'; parts: [string,string]; connector: string} | undefined {
  if (editorialIsNegated(caption)||/[?？]|\b(?:might|may|could|possibly|whether|if)\b|হয়তো|যদি|शायद|यदि/iu.test(caption)) return;
  const rules = [
    {kind:'cause', rx:/\s+(because|due to|কারণ|क्योंकि)\s+/iu},
    {kind:'cause', rx:/\s+(therefore|as a result|consequently|leads? to|results? in|causes?|ফলে|इसलिए|जिससे)\s+/iu},
    {kind:'contrast', rx:/\s+(but|whereas|while in contrast|however|কিন্তু|लेकिन|जबकि)\s+/iu},
    {kind:'sequence', rx:/\s+(then|after that|followed by|তারপর|এরপর|फिर|उसके बाद)\s+/iu},
  ] as const;
  for (const rule of rules) {
    if(rule.kind==='contrast'&&/\bnot only\b[^.!?]*\bbut also\b/iu.test(caption))continue;
    const parts = caption.split(rule.rx);
    if (parts.length !== 3) continue;
    const a = parts[0].replace(/[,;: ]+$/u,'').trim(), b = parts[2].trim();
    if (a.length < 4 || b.length < 4 || a.length > 105 || b.length > 105) continue;
    // Preserve reading order even for "because"; connector remains verbatim.
    return {kind:rule.kind, parts:[a,b], connector:parts[1]};
  }
}
export function buildOfflinePlans(blueprints: readonly SceneSegmentBlueprint[], style: VoiceoverVisualStyle): SmartDirectedScenePlan[] {
  return blueprints.map((bp, i) => {
    const caption = bp.caption.trim();
    const values = [...caption.matchAll(numeric)].map(m => m[0].trim());
    const topic = topics.find(t => t.rx.test(caption));
    const relation = analyzeNarrationRelation(caption);
    const comparison = caption.split(/\s+(?:versus|vs\.?|compared (?:to|with)|বনাম|बनाम)\s+/iu);
    const isComparison = comparison.length === 2 && comparison.every(v => v.trim());
    const isDate = values.length === 1 && /^(?:1[0-9]{3}|20[0-9]{2})$/.test(values[0]) && /\b(?:in|since|year|during|by)\s+\d{4}\b/i.test(caption);
    const layoutId = isComparison || relation ? 'contrast-comparison' : values.length ? 'metric-wave-deck' : i % 2 ? 'editorial-split-left' : 'editorial-split-right';
    return {
      sceneIndex: i, caption, headline: clip(caption.replace(/\s+/g,' '), 68), subcopy: caption,
      visualSource:'built-in-graphics', matchedMediaId:null, mediaMatchReason: isComparison ? 'Literal comparison' : relation ? `Narrated ${relation.kind}: ${relation.connector}` : isDate ? 'Year mentioned in narration' : values.length ? 'Literal number from narration; no invented dataset' : topic ? 'Keyword-matched illustration' : 'Editorial text treatment',
      layoutId, lucideIconName: topic?.icon ?? (isDate ? 'Clock' : values.length ? 'BarChart3' : ''),
      graphicShapeKind:'corner-frame', patternKind:topic?.pattern ?? 'dot-halftone', accentColor:themes[style].accent,
      transition:'cut', easing:'ease-out', metricValue: !isComparison && !relation ? values[0] : undefined,
      metricLabel: isDate ? 'Year mentioned' : 'Narrated figure',
      beforeText: isComparison ? comparison[0].trim() : relation?.parts[0], afterText: isComparison ? comparison[1].trim() : relation?.parts[1],
      calloutTag: !isComparison ? relation?.connector : undefined,
      highlightedWords: values.slice(0,4),
    };
  });
}

export function compileOfflineScenes(blueprints: readonly SceneSegmentBlueprint[], plans: readonly SmartDirectedScenePlan[], style: VoiceoverVisualStyle, foley: boolean, options: { vectorForgeGraphics?: boolean; aspectRatio?: AspectRatio; sourceDirected?: boolean } = {}): Scene[] {
  if (plans.length !== blueprints.length) throw new Error('Offline storyboard is out of sync.');
  const theme = themes[style];
  const uid = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  return blueprints.map((bp,i) => {
    const plan = plans[i];
    const id = `offline-${uid}-${i}`;
    const draft=options.sourceDirected&&options.aspectRatio?planPulseMotionDraft(plans.map(p=>p.caption),i,id,bp.durationSec,options.aspectRatio):undefined;
    if(draft)return {id,title:clip(plan.caption,45),duration:bp.durationSec,backgroundType:'solid',transition:'cut',caption:bp.caption,...draft};
    const elements: CanvasElement[] = [];
    const add = (type:CanvasElement['type'], label:string, x:number,y:number,width:number,height:number, props:Partial<CanvasElement> = {}) => {
      elements.push({id:`${id}-${elements.length}`,type,label,x,y,width,height,color:theme.text,fontSize:30,opacity:1,animation:'fade',easing:'ease-out',animDuration:Math.min(.45,bp.durationSec*.35),delay:0,zIndex:elements.length,...props});
    };
    const late = Math.min(.18,bp.durationSec*.15);
    add('pattern-visual','Decorative pattern',0,0,100,100,{patternKind:plan.patternKind,color:theme.accent,bgColor:theme.background,opacity:.12,visualSeed:bp.sceneSeed,animation:'none'});
    add('shape','Accent rule',7,9,15,1.5,{shapeKind:'rect',color:theme.accent,animation:'slide-right'});
    if (plan.beforeText && plan.afterText && !(options.aspectRatio && options.vectorForgeGraphics)) {
      add('heading','Relationship heading',7,15,86,12,{text:plan.calloutTag ? (analyzeNarrationRelation(plan.caption)?.kind === 'cause' ? 'Cause & consequence' : analyzeNarrationRelation(plan.caption)?.kind === 'sequence' ? 'Sequence' : 'Contrast') : 'Comparison',fontSize:38});
      [plan.beforeText,plan.afterText].forEach((text,j)=>{
        // Distinct layer identity (owner architecture verdict:
        // every layer separately selectable/editable): both sides
        // arrived labelled 'Comparison panel' / 'Narrated
        // comparison', so the Layers panel showed identical rows
        // and a hand edit/delete/agent command could not say
        // which side it meant. The first side keeps its exact
        // label (manual-edit matching is exact-label first); the
        // second side is named by its own side and words.
        const side = j ? ` · right: ${clip(text,32)}` : '';
        add('shape',`Comparison panel${side}`,7+j*45,31,41,43,{shapeKind:'rect',color:theme.panel});
        add('body',`Narrated comparison${side}`,10+j*45,plan.calloutTag && analyzeNarrationRelation(plan.caption)?.kind === 'sequence' ? 41 : 36,35,plan.calloutTag && analyzeNarrationRelation(plan.caption)?.kind === 'sequence' ? 28 : 33,{text:clip(text,105),fontSize:26,color:j?theme.accent:theme.text,delay:late});
      });
      if (plan.calloutTag) {
        const relation = analyzeNarrationRelation(plan.caption);
        if (relation?.kind === 'sequence') {
          add('heading','Step one',10,31,12,8,{text:'01',fontSize:20,color:theme.accent});
          add('heading','Step two',55,31,12,8,{text:'02',fontSize:20,color:theme.accent,delay:late});
        }
        add('body','Original narration connector',7,77,86,10,{text:plan.calloutTag,fontSize:24,color:theme.accent,delay:late});
      }
    } else if (plan.metricValue && !(options.aspectRatio && options.vectorForgeGraphics)) {
      add('heading','Literal narrated figure',7,16,86,30,{text:clip(plan.metricValue,32),fontSize:64,color:theme.accent,animation:'slide-up'});
      add('body','Narration context',7,50,86,30,{text:clip(plan.caption,160),fontSize:28,delay:late});
    } else {
      const flip = i % 2 === 1;
      // PulseCut -> Vector Forge: when enabled and the caption literally names a
      // supported subject, Vector Forge draws a layered illustrated graphic and
      // each directed part becomes its own animatable scene layer. Otherwise the
      // existing topic-icon treatment stands, unchanged.
      // A caption naming a composable scene (multiple subjects, or a subject
      // in a setting/mood) is staged as background + composed subjects;
      // otherwise the single directed graphic below stands.
      // Sentence-matched illustration fills the whole frame edge-to-edge
      // in 16:9 and vertical alike (owner verdict 2026-12-22), no side
      // box, no centred panel, no letterbox.
      if (options.aspectRatio && options.vectorForgeGraphics) {
        elements.forEach(el=>{el.hidden=true;});
        const { elements: art, background, cameraMotion } = sentenceIllustrationElements(plan.caption, i, id, elements.length, options.aspectRatio, { captions: plans.map(p2 => p2.caption), index: i,sourceDirected:options.sourceDirected });
        elements.push(...art);
        const scene: Scene = {id,title:clip(plan.caption,45),duration:bp.durationSec,backgroundType:'solid',backgroundColor:background,transition:'cut',caption:bp.caption,elements,...(cameraMotion?{cameraMotion}:{})};
        return foley ? {...scene,elements:autoScoreSceneFoley(scene)} : scene;
      }
      const sceneProduction = options.vectorForgeGraphics
        ? directPulseVectorScene({caption:plan.caption,durationSec:bp.durationSec,accentColor:theme.accent})
        : null;
      const production = !sceneProduction && options.vectorForgeGraphics
        ? directPulseVectorGraphic({caption:plan.caption,durationSec:bp.durationSec,accentColor:theme.accent})
        : null;
      if (sceneProduction) {
        elements.push(...pulseVectorSceneElements(sceneProduction,{x:flip?5:40,y:14,width:55,height:72},id,elements.length));
        add('heading','Narration excerpt',flip?65:7,23,28,52,{text:clip(plan.caption,100),fontSize:32,animation:'slide-up',delay:late});
      } else if (production) {
        elements.push(...pulseVectorForgeElements(production,{x:flip?5:61,y:18,width:34,height:58},id,elements.length));
        add('heading','Narration excerpt',flip?45:7,23,48,52,{text:clip(plan.caption,100),fontSize:34,animation:'slide-up',delay:late});
      } else {
        if (plan.lucideIconName) add('vector-icon','Topic illustration',flip?7:67,25,26,40,{lucideIconName:plan.lucideIconName,color:theme.accent,animation:'zoom-in'});
        add('heading','Narration excerpt',plan.lucideIconName && flip?39:7,23,plan.lucideIconName?54:86,52,{text:clip(plan.caption,100),fontSize:34,animation:'slide-up',delay:late});
      }
    }
    const scene:Scene = {id,title:clip(plan.caption,45),duration:bp.durationSec,backgroundType:'solid',backgroundColor:theme.background,transition:'cut',caption:bp.caption,elements};
    return foley ? {...scene,elements:autoScoreSceneFoley(scene)} : scene;
  });
}
