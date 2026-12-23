import type { Scene } from '../../types/studio';
/**
 * OPTIONAL isolated module: not imported by PulseCut or the app.
 * Capabilities chosen from every repo Alisha sent (2026-12-23),
 * reimplemented as original Kinocraft code. Licence handling:
 * MIT/Apache ideas with notices in NOTICE; AGPL (OpenMontage),
 * Sustainable Use (oh-my-openagent) and custom licences (Hypit,
 * Duix) are ideas only — no code copied, bundled or embedded.
 */
export interface ProductionStage { id: string; label: string; gate: string }
/** OpenMontage idea: explicit production pipeline with quality gates. */
export const PRODUCTION_PIPELINE: ProductionStage[] = [
  { id: 'research', label: 'Understand whole script', gate: 'arc + continuity known' },
  { id: 'storyboard', label: 'Storyboard scenes', gate: 'one idea per scene, muted-readable' },
  { id: 'assets', label: 'Prepare layers/assets', gate: 'matched to scene, nothing invented' },
  { id: 'edit', label: 'Cue-timed edit', gate: 'transitions earned, layers staggered' },
  { id: 'verify', label: 'Verify preview', gate: 'quality gate pass or retry gentler' },
  { id: 'publish', label: 'Export/publish', gate: 'owner approval' },
];
/** Toonflow idea (MIT post-v1.1.8): storyboard + character/world
 *  consistency bible + canvas cards, so recurring subjects stay same. */
export function consistencyBible(scenes: Scene[]) {
  const words = new Map<string, number>();
  for (const s of scenes) for (const w of s.caption.toLowerCase().match(/[a-z]{4,}/g) ?? [])
    words.set(w, (words.get(w) ?? 0) + 1);
  const recurring = [...words].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
  const palette = [...new Set(scenes.map(s => s.backgroundColor))];
  return { recurringSubjects: recurring, paletteLock: palette,
    cards: scenes.map((s, i) => ({ scene: i + 1, caption: s.caption, transition: s.transition,
      layers: s.elements.filter(e => !e.hidden).length })) };
}
/** Hypit idea (custom licence, ideas only): word-anchored timing —
 *  a visual cue lands when its anchor word is spoken. */
export function wordAnchor(caption: string, duration: number, anchor?: RegExp) {
  const words = caption.split(/\s+/).filter(Boolean);
  const idx = anchor ? words.findIndex(w => anchor.test(w)) : words.findIndex(w => /\d/.test(w));
  const at = idx < 0 ? 0.35 : Math.min(duration - 0.5, Math.max(0.15, duration * (idx + 0.5) / Math.max(words.length, 1)));
  return { word: idx < 0 ? null : words[idx], atSec: +at.toFixed(3), frame: Math.round(at * 60) };
}
/** Pixelle idea (Apache-2.0): topic -> script/provider template choice.
 *  Provider is a slot, never a hard dependency; local rules default. */
export function templateForTopic(captions: readonly string[]) {
  const text = captions.join(' ').toLowerCase();
  const kind = /meter|depth|ocean|space|planet|science/.test(text) ? 'journey-explainer'
    : /money|price|market|business|growth/.test(text) ? 'data-story'
    : /village|home|mother|story|once/.test(text) ? 'narrative-world' : 'typographic-explainer';
  return { kind, provider: 'local-rules', externalProviderRequired: false };
}
/** OpenMotion idea (Apache-2.0): a Motion.md-style spec that can
 *  remake the same motion deterministically from text. */
export function motionSpecMarkdown(scenes: Scene[]): string {
  const lines = ['# Motion spec (Kinocraft, deterministic remake)', 'fps: 60', ''];
  scenes.forEach((s, i) => {
    lines.push(`## Scene ${i + 1} — ${s.duration.toFixed(2)}s`,
      `caption: ${s.caption}`,
      `transition-in: ${i === 0 ? 'none' : `${s.transition} ${s.transitionDuration ?? 0.55}s (${s.transitionReason ?? 'smart'})`}`,
      `layers: ${s.elements.filter(e => !e.hidden).map(e => `${e.label}@${(e.delay || 0).toFixed(2)}s`).join(' | ')}`, '');
  });
  return lines.join('\n');
}
/** Duix idea (custom licence, heavy GPU): optional adapter slot only.
 *  Disabled by default; Kinocraft never requires it. */
export const OPTIONAL_GPU_ADAPTER = { id: 'optional-heavy-gpu-avatar', enabled: false,
  requires: 'owner opt-in + suitable GPU', fallback: 'local engines carry the scene' } as const;
/** OpenCreator idea (Apache-2.0): translation/dubbing templates with
 *  memory — a glossary that keeps names/terms consistent across scenes.
 *  Template/memory only; no external dubbing service is required. */
export function translationMemory(scenes: Scene[], targetLang = 'owner-choice') {
  const bible = consistencyBible(scenes);
  return { targetLang, glossary: bible.recurringSubjects.map(term => ({ term, keep: 'same spelling/pronunciation every scene' })),
    dubbingTemplate: 'caption-timed lines, word anchors preserved, owner voice choice' };
}
/** ViMax idea (MIT): storyboard shot list before generation —
 *  shot size, camera and subject per scene, checked before render. */
export function storyboardShots(scenes: Scene[]) {
  return scenes.map((s, i) => ({ scene: i + 1,
    shot: /mars|planet|everest|mountain/.test(s.caption.toLowerCase()) ? 'wide' : i % 3 === 2 ? 'close' : 'medium',
    camera: s.cameraMotion ? 'directed' : 'locked-with-layer-motion',
    subject: s.caption.split(/\s+/).slice(0, 6).join(' ') }));
}
/** CogVideo 2B (Apache-2.0, heavy GPU): optional adapter slot only,
 *  disabled by default, never required on Vega 8. */
export const OPTIONAL_VIDEO_MODEL_ADAPTER = { id: 'optional-cogvideo-2b', enabled: false,
  requires: 'owner opt-in + heavy GPU', fallback: 'local engines' } as const;
/** OpenShorts idea (MIT, core only; cloud excluded): clip, reframe
 *  and caption plan for short-form cuts from a long scene list. */
export function shortsPlan(scenes: Scene[]) {
  return scenes.map((s, i) => ({ scene: i + 1, clipSec: +Math.min(s.duration, 12).toFixed(2),
    reframe: '9:16 safe centre, headline + subject kept in frame', captions: 'word-anchored, caption design untouched' }));
}
/** Paperclip idea (MIT): roles + approval gate around autonomous work. */
export const AGENT_ROLES = ['director-rules', 'editor-engines', 'qa-gate', 'publisher-owner-approval'] as const;
const STOP=new Set('the a an and or of to in is are was were has have had with from that this than then into over under almost better still already everything down here'.split(' '));
/** Word-anchor keyword: the concrete word a visual cue should land on. */
export function keywordAnchor(caption:string,duration:number){
 const words=caption.replace(/[^A-Za-z0-9,.'-]/g,' ').split(/\s+/).filter(Boolean);
 let best=-1,score=-1;
 words.forEach((w,i)=>{const lw=w.toLowerCase().replace(/[^a-z]/g,'');let sc=0;
  if(/\d/.test(w))sc+=9; if(/^[A-Z]/.test(w)&&i>0)sc+=4; if(lw.length>=7)sc+=2; if(STOP.has(lw))sc-=6;
  if(sc>score){score=sc;best=i;}});
 const idx=best<0?0:best; const at=Math.min(Math.max(0.25,duration*(idx+0.5)/Math.max(words.length,1)),Math.max(0.3,duration-0.6));
 return {word:words[idx]??'',index:idx,atSec:+at.toFixed(3),frame:Math.round(at*60)};
}
/** Camera preset library (ai-video-generator + agent-toolkit ideas):
 * named moves with duration/hold, chosen by meaning, never random. */
export const CAMERA_PRESETS=[
 {id:'slow-push',move:'zoom-in',seconds:4,hold:0.6,when:'reveal/detail'},
 {id:'pull-back',move:'zoom-out',seconds:4,hold:0.6,when:'scale/context'},
 {id:'descent-slide',move:'slide-down',seconds:3.5,hold:0.5,when:'depth/journey down'},
 {id:'lateral-drift',move:'slide-side',seconds:5,hold:0.5,when:'journey continues'},
 {id:'locked-hold',move:'locked',seconds:0,hold:1,when:'statement/number lands'}] as const;
export function cameraPresetFor(caption:string){
 const c=caption.toLowerCase();
 if(/meter|deep|down|trench|underwater/.test(c))return CAMERA_PRESETS[2];
 if(/mars|planet|world|ocean|map/.test(c))return CAMERA_PRESETS[1];
 if(/look|see|inside|closer|reveal|discover/.test(c))return CAMERA_PRESETS[0];
 if(/\d/.test(c))return CAMERA_PRESETS[4];
 return CAMERA_PRESETS[3];
}
/** Format templates (ai-video-generator + Pixelle + OpenMotion):
 * content shape chosen from script, style follows script. */
export function formatTemplate(captions:readonly string[]){
 const t=captions.join(' ').toLowerCase();
 if(/meter|depth|journey|ocean|space/.test(t))return{id:'journey-ladder',beats:['hook scale','descend','dark turn','deepest point','wider truth']};
 if(/money|price|growth|market|business/.test(t))return{id:'data-story',beats:['claim','evidence chart','comparison','consequence']};
 if(/how|why|step|first|then|finally/.test(t))return{id:'explainer-steps',beats:['question','step cards','diagram','answer']};
 return{id:'typographic-statement',beats:['hook line','card build','keyword land','hold']};
}
/** Variant plan (Hypit/OpenMotion ideas): same composition, swapped
 * aspect/language/hook — timing re-flows from word anchors. */
export function variantPlan(scenes:Scene[]){
 return ['16:9','9:16','1:1'].map(aspect=>({aspect,scenes:scenes.length,
  reframe:aspect==='9:16'?'headline top, subject centre, caption safe bottom':'headline left, subject right',
  timing:'word anchors re-flow, transitions kept'}));
}
/** Hook scoring for shorts (OpenShorts idea): pick strongest moments. */
export function hookScores(scenes:Scene[]){
 return scenes.map((s,i)=>{const c=s.caption;let score=0;
  if(/\d/.test(c))score+=3; if(/never|forever|deepest|better|gone|first/.test(c.toLowerCase()))score+=2;
  if(c.split(/\s+/).length<=12)score+=1;
  return{scene:i+1,score,clipSec:+Math.min(s.duration,12).toFixed(2)};}).sort((a,b)=>b.score-a.score);
}
/** Diagram kind rotation (Archify idea): route, ladder, comparison,
 * timeline, node-link — chosen by meaning, never stamped. */
export function diagramKindFor(caption:string,index:number){
 const c=caption.toLowerCase();
 if(/before|after|versus|compared|better than/.test(c))return'comparison-pair';
 if(/meter|depth|deeper|down/.test(c))return'depth-ladder';
 if(/first|then|finally|year|history/.test(c))return'timeline-track';
 if(/connect|network|system|because/.test(c))return'node-link';
 return['story-route','scale-ladder','trend-line'][index%3];
}
export function repoCapabilitySummary(scenes: Scene[]): string {
  const bible = consistencyBible(scenes);
  const tpl = templateForTopic(scenes.map(s => s.caption));
  const fmt=formatTemplate(scenes.map(s=>s.caption)); const hooks=hookScores(scenes);
 return `format ${fmt.id} beats=${fmt.beats.length}; variants ${variantPlan(scenes).length}; top-hook scene ${hooks[0]?.scene??0}; pipeline ${PRODUCTION_PIPELINE.map(s => s.id).join('>')}; template ${tpl.kind} (${tpl.provider}); ` +
    `consistency recurring=[${bible.recurringSubjects.join(',')}] palette=${bible.paletteLock.length}; ` +
    `translation-memory ${translationMemory(scenes).glossary.length} terms; roles ${AGENT_ROLES.join('/')}; gpu-adapter off-optional; video-model off-optional; storyboard ${storyboardShots(scenes).length} shots; shorts-plan ${shortsPlan(scenes).length} clips (cloud excluded)`;
}
