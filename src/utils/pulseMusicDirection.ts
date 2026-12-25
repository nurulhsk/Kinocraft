import {entirelySilentDirection} from './pulseSilence';
import type {BackgroundMusicConfig, Scene, VoxScoreProfileId} from '../types/studio';
import type {AudioEmotion, AudioEmotionCue} from './pulseEmotion';
import {AUDIO_TRACKS} from '../data/library';
import {applyVoxScoreProfile,createDefaultBackgroundMusicConfig} from './voxScoreEngine';
import {planBgmSections,withRoyaltySectionBeds} from './pulseBgmSections';
import {selectRoyaltyFreeBed,bgmCreditsText} from '../data/bgmLibrary';
const choices:Record<AudioEmotion,[string,VoxScoreProfileId,number]>={
 neutral:['track-editorial-pulse','podcast-pocket',.6],
 calm:['track-lofi-focus','ambient-breathe',.55],
 sadness:['track-lofi-focus','podcast-pocket',.48],
 curiosity:['track-ambient-glass','broadcast-duck',.6],
 tension:['track-cinematic-rise','cinema-swell',.6],
 urgency:['track-kinetic-spark','beat-sync',.55],
 hope:['track-cinematic-rise','cinema-swell',.65],
};
/** Opt-in BGM direction. Royalty-free bed first; procedural fallback. Never replace an existing selection. */
export function directPulseMusic(scenes:readonly (Pick<Scene,'id'|'duration'>&Partial<Pick<Scene,'caption'>>)[], cues:readonly AudioEmotionCue[], enabled:boolean, current:BackgroundMusicConfig|undefined, legacyTrack:string|null|undefined, plan?:{trackId:string;profile:string;baseVolume:number;duckDepth:number;dominantShare:number}|null,options:{localOnly?:boolean}={}):BackgroundMusicConfig|undefined {
 // Preserve only a selection that is actually sounding. A disabled
 // config (old project: trackId set, enabled false) or an
 // enabled-but-sourceless config must still be directed on a
 // PulseCut regeneration — both made preview BGM silently absent.
 // Only the user's OWN music is preserved. An inbuilt library
 // track is not a choice to protect: Alisha 2026-12-24 heard the
 // inbuilt bed, called it useless, and royalty-free BGM must
 // actually replace it on regeneration/reload. But a config she
 // explicitly chose/applied by hand (manualChoice: a library
 // track she picked, VoxScore tuning, KinoDirector cap, or BGM
 // switched off) is her manual edit — auto direction returning
 // undefined leaves it exactly as she set it.
 // Explicit music-off directions outrank any style or mood.
 const noMusicDirective=(s:{caption?:string})=>/(?:^|[.!?।;]\s*)(?:no (?:background )?music(?: or sound)?|without (?:background )?music|no soundtrack|কোনো মিউজিক নয়|কোনো গান নয়|গান ছাড়া|बिना संगीत|कोई संगीत नहीं)[.!?।;]*\s*$/iu.test(s.caption??'');
 const ownMusic=current?.enabled&&current.source==='custom'&&current.customAudioUrl&&!current.bgmCredits;
 if(!enabled||ownMusic||current?.manualChoice||!scenes.length||entirelySilentDirection(scenes)||scenes.some(noMusicDirective))return undefined;
 const byId=new Map(cues.map(c=>[c.sceneId,c]));
 const weights=new Map<AudioEmotion,number>();let total=0;
 for(const s of scenes){if(!Number.isFinite(s.duration)||s.duration<=0)continue;const e=byId.get(s.id)?.emotion??'neutral';weights.set(e,(weights.get(e)??0)+s.duration);total+=s.duration;}
 if(!total)return undefined;
 const ranked=[...weights.entries()].sort((a,b)=>b[1]-a[1]);
 // A clear plurality is the story's mood even under half the
 // runtime (40% wonder, 25% calm, rest neutral is a wonder
 // video). The old >50%-or-neutral rule put the neutral bed
 // under almost every mixed script — BGM that matched nothing
 // (Alisha 2026-12-24). Neutral wins only when it actually leads
 // or the vote is genuinely split.
 const lead=ranked[0],second=ranked[1];
 const emotion=lead[0]!=='neutral'&&lead[1]>=total*.35&&(!second||lead[1]-second[1]>=total*.1)?lead[0]
  :lead[1]>total*.5?lead[0]:'neutral';
 // PulseCut brain section plan (owner: BGM follows the story's
 // sections, actually applied — not a plan on paper). Dominant
 // section chooses the bed; duck depth from section duckDb.
 const usePlan=plan&&plan.dominantShare>.5;
 const [track,profile,plannedVolume]=usePlan?[plan.trackId,plan.profile as VoxScoreProfileId,plan.baseVolume]:choices[emotion];
 // Brain plan volumes were authored pre-duck too low to hear.
 const baseVolume=Math.max(.5,Math.min(.7,plannedVolume));
 if(!AUDIO_TRACKS.some(t=>t.id===track))return undefined;
 // Section-wise beds: the bed follows the story's emotion sections
 // (crossfaded in the engine), not one bed for the whole video.
 const sectionBeds=planBgmSections(scenes,cues).filter(s=>AUDIO_TRACKS.some(t=>t.id===s.trackId));
 const base={...applyVoxScoreProfile(createDefaultBackgroundMusicConfig(track),profile),baseVolume,
   ...(usePlan?{duckDepth:plan.duckDepth}:{}),narrativeContinuity:true,
   ...(sectionBeds.length>1?{sectionBeds}:{})};
 // Offline mode must use its existing local procedural library only.
 if(options.localOnly)return base;
 // BGM relies on the royalty-free library for now (Alisha 2026-12-24);
 // procedural beds remain the fallback path so Kinocraft can create
 // its own BGM later — kept, never deleted. Only a first-choice mood
 // match takes over, and section emotion changes keep their own
 // royalty bed per section (crossfaded), not one bed whole-video.
 const royalty=sectionBeds.length>1?withRoyaltySectionBeds(sectionBeds):null;
 if(royalty){
   const dominant=royalty.beds.find(b=>b.moods[0]===emotion)??royalty.beds[0];
   return {...base,source:'custom' as const,trackId:null,sectionBeds:royalty.sections,
     customAudioUrl:dominant.url,
     customName:royalty.beds.map(b=>`${b.title} — ${b.creator} (${b.licence})`).join(' · '),
     bgmCredits:bgmCreditsText(royalty.beds)};
 }
 const bed=selectRoyaltyFreeBed(emotion);
 if(bed&&bed.moods[0]===emotion){
   const {sectionBeds:_ignored,...rest}=base;
   return {...rest,source:'custom' as const,trackId:null,
     customAudioUrl:bed.url,customName:`${bed.title} — ${bed.creator} (${bed.licence})`,
     bgmCredits:bgmCreditsText([bed])};
 }
 return base;
}
