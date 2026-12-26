import type {Scene,VideoProject} from '../types/studio';
import type {SubtitleCue} from './subtitles';
import {applyPulseFinalPhysics} from './offlineMotionEngine';
import {finishOfflineAudioDirection,type PlannedOfflineAudioMix} from './pulseOfflineAudioPolicy';
import {applyPulseFilmStyle,filmStyleSourceStatus,normalizePulseFilmStyle,type PulseFilmStyle} from './pulseFilmStyle';
import {applySemanticMotion,applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {applyPulseContextActionMotion} from './pulseContextActionMotion';
import {applyPulseWheelRig} from './pulseWheelRig';
import {applyPulseSequentialScriptShots,applyPulseSequentialVoiceoverShots,applyPulseSourceRoleReveals} from './pulseSequentialShot';
import {applyPulseGroupComparisons} from './pulseGroupComparison';
import {applyPulseApproachMotion} from './pulseApproachMotion';
import {applyPulseHumanReachMotion} from './pulseHumanReachMotion';
import {finalizeSemanticVoiceover,type SemanticTimingInput} from './semanticVisualBeats';
import {applyOfflineNarratedFoley} from './pulseOfflineNarratedFoley';
import type {directPulseMusic} from './pulseMusicDirection';

/** PulseCut's own final scene operations. The UI commits the resulting
 * scene once; the source clock, movement arbitration, framing, caption
 * and film treatment, master mix and opt-in source Foley keep their
 * verified order. Native helper modules are all internal capabilities;
 * Foley itself remains a separate authorized source producer. */
export function applyPulseFinalOperations(directedScenes:Scene[],summary:string,music:ReturnType<typeof directPulseMusic>|undefined,
 current:VideoProject,cues:readonly SubtitleCue[],replace:boolean,
 options:{mode:'offline'|'legacy-qwen';voiceover:boolean;filmStyle?:PulseFilmStyle;preserveAuthoredVisuals?:boolean;processScene?:boolean;autoMusic?:boolean;enableAutoFoley?:boolean;semanticTiming?:SemanticTimingInput;plannedAudioMix?:PlannedOfflineAudioMix[]}){
      const authoredPython=options.preserveAuthoredVisuals===true||directedScenes.length>0&&directedScenes.every(s=>s.motionDraft==='python-editorial');
      // Final timing uses the actual engine layers, not the discarded preliminary artwork.
      if(!authoredPython&&options.mode==='offline'&&options.voiceover&&!options.processScene&&replace){
        directedScenes=finalizeSemanticVoiceover(directedScenes,cues,options.semanticTiming);
      }
      // Existing MotionForge tracks on independently supported actors, with
      // final source clock established first (also applies to script-only).
      if(!authoredPython&&options.mode==='offline'&&!options.processScene){
        const physical=applyPulseFinalPhysics(directedScenes);
        directedScenes=physical.scenes;
        if(physical.animated)summary+=' · '+physical.animated+' source-bound physical actions';
        const contextMotion=applyPulseContextActionMotion(directedScenes);
        directedScenes=contextMotion.scenes;
        const wheelRig=applyPulseWheelRig(directedScenes,current.aspectRatio);
        directedScenes=wheelRig.scenes;
        if(wheelRig.articulatedWheels)summary+=' · '+wheelRig.articulatedWheels+' linked rolling wheels';
        if(contextMotion.animatedActors)summary+=' · '+contextMotion.animatedActors+' source-bound actors animated';
        if(options.voiceover&&replace)directedScenes=applySemanticMotion(directedScenes,options.semanticTiming);
        if(!options.voiceover||replace){
          const ordered=options.voiceover?applyPulseSequentialVoiceoverShots(directedScenes,options.semanticTiming):applyPulseSequentialScriptShots(directedScenes);
          directedScenes=ordered.scenes;
          if(ordered.reveals)summary+=' · '+ordered.reveals+' source-timed editorial reveals';
          const comparison=applyPulseGroupComparisons(directedScenes);
          directedScenes=comparison.scenes;
          if(comparison.comparisons)summary+=' · '+comparison.comparisons+' paired group comparisons';
          const approach=applyPulseApproachMotion(directedScenes);
          directedScenes=approach.scenes;
          if(approach.approaches)summary+=' · '+approach.approaches+' source-bound approach motions';
          if(approach.departures)summary+=' · '+approach.departures+' source-bound departure motions';
          const reach=applyPulseHumanReachMotion(directedScenes,current.aspectRatio);
          directedScenes=reach.scenes;
          if(reach.reaches)summary+=' · '+reach.reaches+' articulated reach motions';
          const groupAction=applyPulseGroupSourceMotion(directedScenes,options.voiceover?options.semanticTiming:undefined);
          directedScenes=groupAction.scenes;
          if(groupAction.animated)summary+=' · '+groupAction.animated+' source-owned whole-object actions';
          const arrivals=applyPulseSourceRoleReveals(directedScenes,options.voiceover?options.semanticTiming:undefined);
          directedScenes=arrivals.scenes;
          if(arrivals.reveals)summary+=' · '+arrivals.reveals+' source-role arrivals on narration clock';
        }
      }
      // Optional film styling happens AFTER source-grounded direction and
      // timing. Preserve source geometry, identity and authored look.
      if(!authoredPython&&!options.processScene){
        const requestedFilm=normalizePulseFilmStyle(options.filmStyle??'auto');
        const film=applyPulseFilmStyle(directedScenes,requestedFilm);
        directedScenes=film.scenes;
        if(requestedFilm==='auto'){
          const appliedLooks=new Set(directedScenes.filter(s=>!!s.filmStyle).map(s=>s.filmStyle));
          summary+=' · '+film.decision.reason+' ('+film.styledLayers+' editable layers'+(appliedLooks.size>1?', '+appliedLooks.size+' scene treatments':'')+')';
        }else if(film.styledLayers)summary+=' · '+film.decision.look+' ('+film.styledLayers+' editable layers)';
        const source=filmStyleSourceStatus(directedScenes,film.decision.look);
        if(!source.ready)summary+=' · native treatment only; '+source.reason;
      }
      // Finish the existing audio plan independently of the earlier Foley
      // mutation guard. Explicit sound/music opt-outs, source silence and
      // user-selected music remain distinct; narration stays unprocessed.
      if(options.mode==='offline'&&options.voiceover&&!options.processScene){
        const audio=finishOfflineAudioDirection(directedScenes,options.plannedAudioMix,current,options.autoMusic===true,options.enableAutoFoley===true,music);
        directedScenes=audio.scenes;music=audio.music;
      }
      if(options.mode==='offline'&&options.voiceover&&!options.processScene&&options.enableAutoFoley===true){
        const foley=applyOfflineNarratedFoley(directedScenes,true);
        directedScenes=foley.scenes;
        if(foley.cues)summary+=' · '+foley.cues+' local narrated sound cues';
      }

 const drafts=directedScenes.filter(s=>s.motionDraft==='choreography'||s.motionDraft==='python-editorial').length;
 const slots=directedScenes.flatMap(s=>s.elements).filter(e=>e.reservedMedia&&!e.imageUrl&&!e.vectorForge).length;
 if(drafts)summary+=` · ${drafts} motion-first scenes`;
 if(slots)summary+=` · ${slots} editable media slots awaiting replacement`;
 return {scenes:directedScenes,summary,music};
}
