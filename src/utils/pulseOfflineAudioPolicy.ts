import type { BackgroundMusicConfig, Scene, VideoProject } from '../types/studio';
import { decideSegmentMix,type AudioSegmentMix } from './audioEngineIntelligence';
import {directPulseScript} from './pulseSceneDirector';
import { validPulseAudioMix } from './pulseAudioRuntime';
import { requestsPulseAccompanimentSilence, requestsPulseMusicOff } from './pulseSilence';
import { createDefaultBackgroundMusicConfig } from './voxScoreEngine';

/** A deliberate custom or manually selected/on/off bed belongs to the user. */
const ownsMusic = (p: Pick<VideoProject,'backgroundMusic'>) =>
 Boolean(p.backgroundMusic?.manualChoice||
  p.backgroundMusic?.enabled&&p.backgroundMusic.source==='custom'&&p.backgroundMusic.customAudioUrl&&!p.backgroundMusic.bgmCredits);

export interface PlannedOfflineAudioMix {
 sceneId:string;
 caption:string;
 durationSec:number;
 mix:AudioSegmentMix|undefined;
}
/** Finish the normal offline audio instruction after its visual/Foley gate.
 * The validated engine plan already exists; do not generate a second plan.
 * Audio metadata may reduce authorized accompaniment, never create a new
 * source itself, alter the narration processing, or enable an ambience bed.
 */
export function finishOfflineAudioDirection(
 scenes:readonly Scene[], planned:readonly PlannedOfflineAudioMix[]|undefined,
 project:Pick<VideoProject,'backgroundMusic'|'audioTrackId'>,
 autoMusic:boolean, autoFoley:boolean, chosenMusic?:BackgroundMusicConfig,
):{scenes:Scene[];music?:BackgroundMusicConfig} {
 const userMusic=ownsMusic(project);
 // Undefined from directPulseMusic previously left a default or old auto
 // bed sounding. Honor explicit opt-out and entirely silent narration;
 // manual selected/off/custom choices are not rewritten.
 const musicOff=!autoMusic||scenes.some(s=>requestsPulseMusicOff(s.caption??''))||
  scenes.length>0&&scenes.every(s=>requestsPulseAccompanimentSilence(s.caption??''));
 const music=musicOff&&!userMusic?{...createDefaultBackgroundMusicConfig(null),enabled:false,trackId:null}:
  musicOff||userMusic?undefined:chosenMusic;
 const directedBed=Boolean(music?.enabled);
 const next=scenes.map((s,i)=>{
  if(s.manualAdded||s.manualFields?.includes('pulseAudioMix'))return s;
  const silence=requestsPulseAccompanimentSilence(s.caption??'');
  const noMusic=requestsPulseMusicOff(s.caption??'');
  // A continuation merge may shift every subsequent index. Reuse a
  // prior directive only when the final scene's actual source identity
  // and window still match, never simply by its current array position.
  const matches=planned?.filter(r=>r.sceneId===s.id&&r.caption===s.caption&&Math.abs(r.durationSec-s.duration)<.001)??[];
  let m=matches.length===1&&validPulseAudioMix(matches[0].mix)?matches[0].mix:undefined;
  if(!m&&(silence||noMusic)&&Number.isFinite(s.duration)&&s.duration>0){
   // The normal plan became stale or was absent. An unambiguous explicit
   // source command is still binding; use the existing audio engine on
   // this exact final cue, not a neighboring mix or arbitrary parameters.
   const decision=directPulseScript([s.caption],[{durationSec:s.duration,visualBeatsSec:[]}],true,true)[0];
   if(decision)m=decideSegmentMix(decision,undefined);
  }
  if(!validPulseAudioMix(m))return s;
  // Keep deliberate silence even without a bed or Foley opt-in. Do not
  // attach a broad uncertain 'silence' suggestion as a hard mute.
  if(!silence&&!noMusic&&(!directedBed||m.silence))return s;
  return {...s,pulseAudioMix:{...structuredClone(m),scope:'accompaniment-only' as const,segmentIndex:i,
   silence,musicLevel:silence||noMusic?0:m.musicLevel,
   foleyBudget:autoFoley&&!silence?m.foleyBudget:0,
   ambienceBed:'none' as const,ambienceDb:0,transition:'none' as const,transitionLevelDb:0}};
 });
 return {scenes:next,music};
}
