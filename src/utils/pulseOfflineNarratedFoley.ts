import type {CanvasElement,LayerSfxPreset,Scene,SceneCaptionRow} from '../types/studio';
import {detectAssertedPulseEffects} from './pulseAssertedEffects';
import {suppressNewPulseEffects} from './pulseSilence';
import {authoredPulseFoley} from './pulseAudioDirection';
import {createDefaultLayerSoundFx,FOLEY_PRESET_MAP,sceneFoleyReservations,type FoleyReservation} from './kinetiFoley';
import {clipWindow} from './layerClips';
import {computeElementAnimationState} from './timeline';
import {motionPose} from './motionComposer';
import {verifiedCueWords} from './semanticVisualBeats';
import {spokenWordTime,narratedFoleySourceOwners,sourceFoleyMatches,type SfxEvent} from './pulseSfxDirection';

const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
// Horn presets share a synth across cars, vans, trucks and buses, but
// they are not interchangeable visible subjects. Bind the actual source
// vehicle before consulting editable layers; decline a multi-vehicle
// ambiguous clause rather than sounding an incidental vehicle.
const vehicleName=(word:string):string|undefined=>({
 car:'car',cars:'car',bus:'bus',buses:'bus',truck:'truck',trucks:'truck',
 van:'van',vans:'van',rickshaw:'rickshaw',rickshaws:'rickshaw',
 horn:'horn',horns:'horn',
} as Record<string,string>)[norm(word)];
function hornSource(text:string,event:SfxEvent,context:readonly string[]):Set<string>|undefined {
 if(event.preset!=='pro-car-horn')return undefined;
 const raw=text.trim().split(/\s+/u),i=event.wordIndex;
 let lo=i,hi=i+1;
 while(lo>0&&!/[,.!?;—]$/.test(raw[lo-1]))lo--;
 while(hi<raw.length&&!/[,.!?;—]$/.test(raw[hi-1]))hi++;
 const before=raw.slice(lo,i),after=raw.slice(i+1,hi);
 const named=(words:string[])=>new Set(words.map(vehicleName).filter((v):v is string=>!!v&&v!=='horn'));
 const held=(words:string[])=>words.some(w=>vehicleName(w)==='horn');
 const prior=named(before);
 if(prior.size)return prior.size===1?prior:new Set();
 // Inverted/source-object form: "Behind her honked the car horn."
 // A late locative mention ("It honked beside the car") does not
 // become the subject. For explicit pronouns, use only a single
 // vehicle in the most recent source clause that named one.
 const pronoun=before.some(w=>/^(?:it|they)$/i.test(norm(w)));
 if(pronoun){
   for(const line of [...context].reverse()){
     const owners=named(line.trim().split(/\s+/u));
     if(owners.size)return owners.size===1?owners:new Set();
   }
   return new Set();
 }
 if(held(before))return new Set(['horn']);
 const following=named(after.slice(0,4));
 if(following.size===1&&!after.slice(0,4).some(w=>/^(?:near|beside|behind|inside|at|by|along|toward|towards)$/i.test(norm(w))))return following;
 if(held(after.slice(0,4))&&!following.size)return new Set(['horn']);
 return new Set();
}
function isHost(e:CanvasElement,hornNames:Set<string>|undefined,literalNames:readonly string[],pythonVisual=false):boolean {
 const object=e.semanticVisualObject;
 // The Python composer emits intact editable native subjects with exact
 // reservedMedia/source anchor metadata, not legacy VectorForge identities.
 // Only accept a genuine native Python subject; never a label or backdrop.
 const native=pythonVisual&&e.type==='image'&&e.vectorForge&&e.reservedMedia&&e.semanticVisualTiming&&e.semanticVisualAnchor;
 if(e.fullBleed||!e.vectorGraphic&&!e.vectorForge&&!e.imageUrl&&!e.graphicKind&&!e.sceneParts?.length)return false;
 if(!native&&(!object||object.role!=='primary'||object.editorialRole!=='subject'))return false;
 const names=native?[e.reservedMedia!.subject,e.reservedMedia!.sourceText]:[object!.subject,object!.sourceText];
 // Python claims may include source determiners/adjectives; horn source
 // still has to match exactly one source vehicle, not incidental objects.
 if(hornNames!==undefined)return native?names.some(name=>[...hornNames].some(owner=>sourceFoleyMatches(name,owner))):names.map(norm).some(name=>hornNames.has(vehicleName(name)??name));
 return literalNames.some(owner=>names.some(name=>sourceFoleyMatches(name,owner)));
}
function visible(e:CanvasElement,at:number,duration:number):boolean {
 const w=clipWindow(e,duration),t=at-w.start,d=w.end-w.start;
 if(t<0||t>=d||e.hidden||e.opacity<=0||!Number.isFinite(e.delay)||t<e.delay)return false;
 const native=computeElementAnimationState(e,t,d);
 const pose=motionPose(e,t,d);
 return native.opacity>.01&&pose.opacity>.01;
}
function rows(s:Scene):SceneCaptionRow[]{
 const list=s.captionRows?.length?s.captionRows:[{text:s.caption,startSec:s.captionWindow?.startSec??0,endSec:s.captionWindow?.endSec??s.duration}];
 return list.filter(r=>r.text.trim()&&Number.isFinite(r.startSec)&&Number.isFinite(r.endSec)&&r.startSec>=0&&r.endSec>r.startSec&&r.endSec<=s.duration+.000001);
}
function onset(row:SceneCaptionRow,event:SfxEvent,duration:number):number{
 const ws=verifiedCueWords({...row,wordTimes:row.wordTimes?.map(w=>({...w}))});
 const raw=row.text.trim().split(/\s+/u);
 // The detector's offsets are whitespace-word indices. Exact per-word
 // alignment only when both tokenizations agree; do not pretend an estimate
 // is a verified ASR onset.
 if(ws?.length===raw.length&&ws[event.wordIndex]&&norm(ws[event.wordIndex].text)===norm(raw[event.wordIndex]))return ws[event.wordIndex].startSec;
 return spokenWordTime({caption:row.text,duration,captionWindow:{startSec:row.startSec,endSec:row.endSec}},event.wordIndex);
}
/** Local, opt-in native KinetiFoley cues on already-renderable narrated
 * subjects, after final source timing. No guessed generic entrance sound,
 * duplicate component cues, arbitrary foreground host, or scene mutation. */
export function applyOfflineNarratedFoley(scenes:readonly Scene[],enabled=false):{scenes:Scene[];cues:number}{
 let cues=0,prior:string[]=[],elapsed=0;
 let tails:FoleyReservation[]=[];
 const result=scenes.map(s=>{
  const context=[...prior];prior=[...prior,s.caption].slice(-2);
  const offset=elapsed;elapsed+=Number.isFinite(s.duration)&&s.duration>0?s.duration:0;
  tails=tails.filter(r=>r.end+.06>offset);
  const original=sceneFoleyReservations(s,offset);tails.push(...original);
  if(!enabled||s.manualAdded||s.manualFields?.includes('elements')||!Number.isFinite(s.duration)||s.duration<=0||suppressNewPulseEffects(s.caption)||s.pulseAudioMix?.silence)return s;
  const assigned=new Map<string,CanvasElement>();
  for(const row of rows(s)){
   if(suppressNewPulseEffects(row.text)){context.push(row.text);continue;}
   const priorRows=context.slice(-2);
   const events=detectAssertedPulseEffects(row.text,priorRows);
   context.push(row.text);
   for(const event of events){
    if(assigned.size+original.length>=2||!Object.hasOwn(FOLEY_PRESET_MAP,event.preset))continue;
    let at=onset(row,event,s.duration);
    if(!Number.isFinite(at)||at<row.startSec||at>=row.endSec)continue;
    // Ambiguous real subjects are not guessed even if only one is currently
    // editable. A manual/hidden subject is never repurposed as an audio host.
    const hornNames=hornSource(row.text,event,priorRows);
    const literalNames=hornNames===undefined?narratedFoleySourceOwners(row.text,event,priorRows):[];
    const candidates=s.elements.filter(e=>isHost(e,hornNames,literalNames,s.motionDraft==='python-editorial')&&(s.motionDraft==='python-editorial'||visible(e,at,s.duration)));
    if(candidates.length!==1)continue;
    const host=candidates[0];
    // Motion comes first. For the same asserted verb on a Python-authored
    // moving subject, use the real key on the edited native track rather
    // than independently estimating a second word timestamp. Physical
    // sounds with no depicted action (e.g. an illustrated barking dog)
    // remain narration-timed, provided the owner is already visible.
    const motion=host.semanticMotionEvent;
    if(s.motionDraft==='python-editorial'&&motion&&norm(motion.sourceText)===norm(event.cueWord)){
      const key=host.motionTracks?.[motion.channel]?.find(k=>Math.abs(k.at-motion.at)<=.00011&&k.easing==='bezier');
      if(!key)continue;
      const shared=key.at*s.duration;
      if(shared<row.startSec||shared>=row.endSec)continue;
      // Verified ASR word time is authoritative. Do not invent exact
      // sync when a cramped visual lane delayed the visual action.
      if(motion.basis==='word'&&Math.abs(shared-at)>.12)continue;
      at=shared;
    }
    if(!visible(host,at,s.duration))continue;
    if(authoredPulseFoley(host)||host.manualEdit||host.agentEdited||host.manualFields?.length||host.soundFx||assigned.has(host.id))continue;
    const fx=createDefaultLayerSoundFx(event.preset as LayerSfxPreset,'on-enter');
    const python=s.motionDraft==='python-editorial';
    const layer={...host,soundFx:{...fx,volume:python?.76:.5,narrationCueSec:at,...(python?{sourceNarrated:true}:{})}};
    const reservation=sceneFoleyReservations({...s,elements:[layer]},offset)[0];
    if(!reservation||tails.some(r=>reservation.start<r.end+.06&&reservation.end>r.start-.06))continue;
    assigned.set(host.id,layer);
    tails.push(reservation);cues++;
   }
  }
  return assigned.size?{...s,elements:s.elements.map(e=>assigned.get(e.id)??e)}:s;
 });
 return {scenes:result,cues};
}
