import {frameClock} from './registry.mjs';
// Optional isolated adapter: caller owns the target and disposes the timeline.
export async function createGsapSampler(initial,tracks,durationFrames,fps){
 const {gsap}=await import('gsap');
 frameClock(0,fps,durationFrames);
 const target={...initial};const timeline=gsap.timeline({paused:true});
 const span=Math.max(1,durationFrames-1)/fps;
 for(const [property,keys] of Object.entries(tracks)){
  if(!['x','y','scale','rotation','opacity'].includes(property))throw Error('Unsupported motion property');
  let at=0;let value=initial[property];
  for(const key of keys){if(!Number.isFinite(key.at)||key.at<at||key.at>1||!Number.isFinite(key.value))throw Error('Invalid keyframe');if(key.at===at){timeline.set(target,{[property]:key.value},at*span)}else{timeline.fromTo(target,{[property]:value},{[property]:key.value,duration:(key.at-at)*span,ease:'power1.inOut',immediateRender:false},at*span)}at=key.at;value=key.value;}
 }
 return {sample(frame){const clock=frameClock(frame,fps,durationFrames);timeline.seek(clock.progress*span,false);return {...target}},dispose(){timeline.kill()}};
}
