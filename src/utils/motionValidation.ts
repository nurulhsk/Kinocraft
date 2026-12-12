import type {MotionTracks,MotionProperty} from './motionComposer';
// Mirror native renderer limits without importing its browser dependencies.
const limits:Record<MotionProperty,[number,number]>={x:[-200,200],y:[-200,200],scale:[.01,8],rotation:[-3600,3600],opacity:[0,1]};
const easings=new Set(['linear','smooth','ease-in','ease-out','hold','bezier','spring']);
export function validateMotionTracks(tracks:MotionTracks):string[]{
 const issues=new Set<string>();
 for(const [channel,keys] of Object.entries(tracks)){
  if(!Object.prototype.hasOwnProperty.call(limits,channel)){issues.add('unknown-motion-channel');continue;}
  const [lo,hi]=limits[channel as MotionProperty];
  if(!Array.isArray(keys)||keys.length>200){issues.add('invalid-motion-track');continue;}
  for(let i=0;i<keys.length;i++){
   const k=keys[i];
   if(!k||!Number.isFinite(k.at)||!Number.isFinite(k.value)||k.at<0||k.at>1||(i>0&&(!keys[i-1]||k.at<=keys[i-1].at))){issues.add('invalid-motion-keys');continue;}
   if(k.value<lo||k.value>hi)issues.add('motion-value-range');
   if(!easings.has(k.easing))issues.add('invalid-motion-easing');
   if(i>0&&Math.round(k.at*10000)===Math.round(keys[i-1].at*10000))issues.add('motion-key-resolution');
  }
 }
 return [...issues];
}
