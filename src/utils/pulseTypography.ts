import type {CanvasElement,Scene} from '../types/studio';
import {contrastRatio} from './designSense';
/** Generated literal statistics only; never modify captions or user text. */
export function stylePulseStatistic(e:CanvasElement,scene:Scene,portrait:boolean):CanvasElement {
 if(e.type!=='heading'||e.label!=='Narrated statistic'||!e.id.startsWith(`${scene.id}-directed-`)||e.locked||e.hidden||e.fontFamily||e.typeMotion||!e.text)return e;
 const length=Array.from(e.text).length;
 const fontSize=Math.min(e.fontSize,portrait?34:42,Math.max(24,Math.floor((portrait?420:560)/Math.max(1,length))));
 let color=e.color;
 if(scene.backgroundType==='solid'&&!scene.colorGrade&&!e.bgColor&&e.opacity===1){
  const contrast=contrastRatio(color,scene.backgroundColor);
  if(contrast!==null&&contrast<4.5)color=['#FFFFFF','#000000'].find(c=>(contrastRatio(c,scene.backgroundColor)??0)>=4.5)??color;
 }
 return {...e,fontSize,color,fontFamily:'display'};
}
