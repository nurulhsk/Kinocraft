import type {MotionTracks,MotionKey} from './motionComposer';

/** Stagger repeated visual signals without changing their geometry or scene length.
 * A common normalized travel interval gives each signal the same travel speed.
 * Endpoints remain visible; no opacity/rotation channel is overwritten.
 */
export function staggeredTranslation(x:number,y:number,dx:number,dy:number,index:number,count:number):MotionTracks{
 if(![x,y,dx,dy,index,count].every(Number.isFinite)||!Number.isInteger(count)||count<1||!Number.isInteger(index)||index<0||index>=count)throw Error('Invalid signal motion');
 const start=count===1?0:.3*index/(count-1);
 const end=start+.65;
 const channel=(from:number,delta:number):MotionKey[]=>{
  const keys:MotionKey[]=[{at:0,value:from,easing:'linear'}];
  if(start>0){keys[0].easing='hold';keys.push({at:start,value:from,easing:'linear'});}
  keys.push({at:end,value:from+delta,easing:'hold'},{at:1,value:from+delta,easing:'linear'});
  return keys;
 };
 return {x:channel(x,dx),y:channel(y,dy)};
}
