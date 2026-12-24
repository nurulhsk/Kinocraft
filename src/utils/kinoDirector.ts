import type { VideoProject, Scene } from '../types/studio';
import { recommendSmartBridge } from './smartBridge';
import { normalizeTransitionType, type CanonicalTransitionType } from './transitions';
import { autoScoreSceneFoley, FOLEY_PRESETS, sceneFoleyReservations, type FoleyReservation } from './kinetiFoley';
import { sceneDurationSec } from './subtitles';
import { createDefaultBackgroundMusicConfig } from './voxScoreEngine';
import { markManualFields, markManualSceneFields } from './manualEdit';
export type DirectorMode = 'documentary' | 'balanced' | 'energetic';
export interface DirectorOptions { mode: DirectorMode; bridges: boolean; foley: boolean; music: boolean; replaceUnmarked: boolean; sceneIds: string[] }
export function directProject(project: VideoProject, options: DirectorOptions) {
 const selected = new Set(options.sceneIds);
 let previous: CanonicalTransitionType | undefined;
 let elapsed = 0;
 // Reserve existing cues in all scenes, including unselected scenes and future boundaries.
 const reservations:FoleyReservation[]=[];
 let offset=0;
 for(const scene of project.scenes){reservations.push(...sceneFoleyReservations(scene,offset));offset+=sceneDurationSec(scene);}

 const rows: {id:string; title:string; start:number; duration:number; role:string; bridge:string; foley:string[]; notes:string[]; changed:boolean}[]=[];
 const scenes = project.scenes.map((s,i):Scene=>{
  const enabled=selected.has(s.id), notes:string[]=[];
  const visible=s.elements.filter(e=>!e.hidden&&e.opacity>0);
  const data=visible.some(e=>!!e.dataMotion||/chart|metric|stat/.test(e.type));
  const role=i===0?'Opening':data?'Data explanation':i===project.scenes.length-1?'Closing':s.backgroundType==='image'||visible.some(e=>e.type==='image')?'Visual evidence':'Narrative';
  const captionDuration=Math.max(.1, Math.min(s.duration,s.captionWindow?.endSec??s.duration)-Math.max(0,s.captionWindow?.startSec??0));
  if(project.showCaptions&&s.caption.trim().split(/\s+/).filter(Boolean).length/captionDuration>3.5)notes.push('Fast captions: review reading time.');
  if(visible.length>7)notes.push('Many visible layers: review composition.');
  if(s.duration<1.35)notes.push('Short scene: avoid complex motion.');
  let next=s, bridge=i===0?'Opening — no bridge':'Keep existing transition';
  if(i>0&&enabled&&options.bridges){
   if(s.transitionSource==='manual')bridge='Manual bridge protected';
   else if(!s.transitionSource&&!options.replaceUnmarked)bridge='Unmarked bridge protected';
   else {
    const choice=recommendSmartBridge(project.scenes[i-1],s,previous);
    const duration=options.mode==='energetic'?Math.min(choice.duration,.3):choice.duration;
    const transition=options.mode==='documentary'&&['zoom','slide','slide-up'].includes(choice.transition)?'dissolve':choice.transition;
    bridge=`${transition} · ${duration.toFixed(2)}s — ${choice.reason}${transition!==choice.transition?' Restrained documentary treatment.':''}`;
    // She applied this direction explicitly: mark the bridge fields
    // manual so Build Scenes regeneration keeps her applied bridge
    // (transitionSource stays 'smart' — re-running the director can
    // still replace it, regeneration cannot silently undo it).
    next=markManualSceneFields(next,{transition,transitionDuration:duration,transitionSource:'smart',transitionReason:bridge});
   }
  }
  previous=normalizeTransitionType(next.transition);
  const foley:string[]=[];
  if(enabled&&options.foley){
   const limit=options.mode==='documentary'?1:options.mode==='balanced'?2:3;
   const existing=next.elements.filter(e=>!e.hidden&&e.soundFx?.enabled&&e.soundFx.volume>0).length;
   const budget=Math.max(0,limit-existing);
   const duration=sceneDurationSec(next);
   const reserved=reservations.filter(r=>r.end>elapsed-.06&&r.start<elapsed+duration+.06).map(r=>({start:r.start-elapsed,end:r.end-elapsed}));
   const scored=autoScoreSceneFoley(next,false,{reserved,maxNew:budget});
   if(!budget)notes.push('Existing Foley fills the direction budget; no extra cues added.');
   let count=0;
   const elements=next.elements.map((e,j)=>{
    const fx=scored[j]?.soundFx;
    if(e.soundFx||e.locked||e.hidden||!fx||count>=limit)return e;
    count++;
    foley.push(`${e.label||e.type}: ${FOLEY_PRESETS.find(p=>p.id===fx.preset)?.label??fx.preset}`);
    return markManualFields(e,{soundFx:{...fx,volume:Math.min(fx.volume,options.mode==='documentary'?.24:options.mode==='balanced'?.35:.45)}});
   });
   if(count){
    next={...next,elements};
    reservations.push(...sceneFoleyReservations({...next,elements:elements.filter((e,j)=>!s.elements[j].soundFx&&!!e.soundFx)},elapsed));
   }
  }
  rows.push({id:s.id,title:s.title,start:elapsed,duration:sceneDurationSec(s),role,bridge,foley,notes,changed:next!==s}); elapsed+=sceneDurationSec(s);
  return next;
 });
 const config=project.backgroundMusic??createDefaultBackgroundMusicConfig(project.audioTrackId);
 const cap=options.mode==='documentary'?.22:options.mode==='balanced'?.32:.42;
 const mixerActive=project.audioMaster?.enabled===true;
 const musicChanged=!!(options.music&&project.voiceover&&config.enabled&&(config.trackId||config.customAudioUrl)&&(config.baseVolume>cap||(!mixerActive&&!config.reactiveEnabled)));
 const backgroundMusic=musicChanged?{...config,baseVolume:Math.min(config.baseVolume,cap),reactiveEnabled:mixerActive?config.reactiveEnabled:true,manualChoice:true}:project.backgroundMusic;
 return {project:{...project,scenes,backgroundMusic},rows,musicChanged,musicNote:musicChanged?`${mixerActive?'AudioMaster active: preserve VoxScore reaction settings;':'Enable voice-reactive music and'} cap base volume at ${Math.round(cap*100)}%.`:mixerActive&&options.music?'AudioMaster active: retain existing soundtrack and reaction settings.':'Keep existing soundtrack settings.',changed:musicChanged||rows.some(r=>r.changed)};
}
