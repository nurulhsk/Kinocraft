import type {CanvasElement,Scene} from '../types/studio';
import type {CameraMotion} from './cameraMotion';
import type {NarrativeScene} from './pulseNarrative';

type Context=Pick<NarrativeScene,'role'|'relation'>;
/** Fit the complete native illustration, including supported translation keyframes.
 * Decline unknown/rotating/scaling geometry rather than risking a cropped subject.
 */
export function planNativeCamera(elements:readonly CanvasElement[],duration:number,context:Context,previous?:CameraMotion):CameraMotion|undefined{
 // Background never moves (owner 2026-12-24 19:21 IST): opening
 // lean-in / closing pull-back drag the whole frame and its
 // background. Separate object/effect layers carry movement;
 // a manual camera stays the user's choice.
 void elements; void duration; void context; void previous;
 return undefined;
}

type BridgeScene=Pick<Scene,'duration'|'captionWindow'|'transition'|'transitionSource'|'cameraMotion'>;
/** Owner 2026-12-24: dissolve is very bad in this kind of video and does
 * not fit the audio/script. A narration gap is not a reason to dissolve —
 * the clean cut already chosen upstream stands. Kept as a no-op so the
 * compiler call site stays stable; manual dissolve remains the user's
 * own choice in the gallery, never an auto conversion.
 */
export function planSilentBridge(_previous:BridgeScene,_current:BridgeScene,_context:Context):Pick<Scene,'transition'|'transitionDuration'|'transitionSource'|'transitionReason'>|undefined{
 return undefined;
}
