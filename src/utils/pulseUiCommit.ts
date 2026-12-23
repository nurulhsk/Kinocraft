import type {Scene,AspectRatio,VoiceoverVisualStyle} from '../types/studio';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {getSceneStartTime} from './timeline';
import {compileScriptScenes,type ScriptBeat} from './scriptToScene';
/** The automatic storyboard starts with clean scene shells, not generic icons, characters or repeated caption layers. The manual layout choice remains available. */
export function buildScriptPulseInput(beats:readonly ScriptBeat[],style:VoiceoverVisualStyle,ratio:AspectRatio,automatic:boolean):Scene[]{
 const scenes=compileScriptScenes(beats,style,ratio);return automatic?scenes.map(s=>({...s,elements:[]})):scenes;
}
/** Generation is transactional: only validated new scenes become editable. */
export function prepareGeneratedTimelineCommit(current:readonly Scene[],generated:readonly Scene[],replace:boolean){
 const duration=generated.reduce((sum,s)=>sum+s.duration,0);assertGeneratedScenes(generated,duration);
 const scenes=replace?[...generated]:[...current,...generated];
 if(new Set(scenes.map(s=>s.id)).size!==scenes.length)throw Error('Duplicate scene identity. Existing timeline was not changed.');
 const sceneIndex=replace?0:current.length;
 return {scenes,sceneIndex,time:getSceneStartTime(scenes,sceneIndex)};
}
/** A model review is optional, never permission to discard already validated work. */
export async function retainValidatedGeneration<T>(baseline:T,validate:(v:T)=>void,review:((v:T)=>Promise<T>)|undefined,signal:AbortSignal,onRejected:(message:string)=>void):Promise<T>{
 signal.throwIfAborted();validate(baseline);
 if(!review)return baseline;
 try{const reviewed=await review(structuredClone(baseline));signal.throwIfAborted();validate(reviewed);return reviewed;}
 catch(error){signal.throwIfAborted();onRejected(error instanceof Error?error.message:String(error));return baseline;}
}
