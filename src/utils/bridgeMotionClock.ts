import type { ClipWindow } from './layerClips';

/** A bridge may present motion early, but must not change the scene/clip
 * visibility clock, subtitle clock, narration or camera clock. The entrance
 * lead decays continuously to zero, so ending the bridge cannot jump back. */
export function incomingBridgeMotionTime(localTime:number, transitionSec:number, hasOutgoing:boolean):number {
  const time=Number.isFinite(localTime)?Math.max(0,localTime):0;
  if(!hasOutgoing||!Number.isFinite(transitionSec)||transitionSec<=0||time>=transitionSec)return time;
  return time + (transitionSec-time)*0.45;
}

/** Keep the preceding scene's last visible layers living through its visual
 * bridge without advancing any media/visibility/caption ownership. */
export function outgoingBridgeMotionTime(previousDuration:number, incomingLocalTime:number, transitionSec:number):number {
  const duration=Number.isFinite(previousDuration)?Math.max(0,previousDuration):0;
  const elapsed=Number.isFinite(incomingLocalTime)?Math.max(0,incomingLocalTime):0;
  const bridge=Number.isFinite(transitionSec)?Math.max(0,transitionSec):0;
  return duration+Math.min(elapsed,bridge);
}

/** Clip-relative seconds for the shared entrance/loop/physics/key evaluator.
 * Keyed motion clamps at its terminal key; loop life can continue. */
export function clipMotionClock(window:ClipWindow,motionSceneTime:number):{time:number;duration:number}{
  const duration=Math.max(0,window.end-window.start);
  return {time:Math.max(0,(Number.isFinite(motionSceneTime)?motionSceneTime:window.start)-window.start),duration};
}
