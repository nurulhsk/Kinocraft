import type {Scene} from '../types/studio';
import {captionIsAbsentOrNonEvent,requestsPulseSilence} from './pulseSilence';
import {authoredPulseFoley,directPulseAudio} from './pulseAudioDirection';
import {hasOnlyDeniedLocalNamedEffect} from './pulseAssertedEffects';

/** Restrict generation metadata, not existing user media or manually authored
 * controls. A visual rebuild is not an implicit opt-in to new sound cues. */
export function enforcePulseFoleyPolicy(scenes:readonly Scene[], enabled=false):Scene[]{
  return scenes.map(scene=>{
    if(scene.manualAdded)return scene;
    const silent=requestsPulseSilence(scene.caption??'')||captionIsAbsentOrNonEvent(scene.caption??'')||hasOnlyDeniedLocalNamedEffect(scene.caption??'');
    if(enabled&&!silent)return scene;
    let changed=false;
    const elements=scene.elements.map(e=>{
      if(authoredPulseFoley(e)||e.soundFx===undefined)return e;
      changed=true;
      const {soundFx,...rest}=e;return rest;
    });
    // Preserve any scene-level hand choice. The opt-out also avoids
    // introducing new automatically planned mix markers, as before.
    let next:Scene=scene;
    if(!enabled){
      if(scene.pulseAudioMix!==undefined&&!scene.manualFields?.includes('pulseAudioMix')){
        const {pulseAudioMix,...rest}=next;next=rest;changed=true;
      }
      if(scene.bgmSectionGain!==undefined&&!scene.manualFields?.includes('bgmSectionGain')){
        const {bgmSectionGain,...rest}=next;next=rest;changed=true;
      }
    }
    return changed?{...next,elements}:scene;
  });
}

/** Only an explicit per-build opt-in may invoke automatic cue direction.
 * The final gate still suppresses newly generated cues on explicit silence
 * or non-event captions. No audio is synthesized by this function. */
export function finalizePulseFoley(scenes:readonly Scene[], enabled=false):Scene[]{
  return enforcePulseFoleyPolicy(enabled?directPulseAudio(scenes):scenes,enabled);
}
