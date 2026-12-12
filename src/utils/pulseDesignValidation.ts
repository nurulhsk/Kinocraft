import type {Scene} from '../types/studio';
import type {PulseQualityIssue} from './pulseQuality';
import {contrastRatio} from './designSense';
/** Read-only final design diagnostics. No automatic restyling or timing changes. */
export function inspectPulseDesign(scenes:readonly Scene[]):PulseQualityIssue[]{
 const issues:PulseQualityIssue[]=[];
 for(const s of scenes){
  for(const e of s.elements){
   if(!e.id.startsWith(`${s.id}-directed-`)||e.hidden||e.locked)continue;
   const statistic=e.type==='heading'&&e.label==='Narrated statistic';
   const icon=e.type==='vector-icon'&&e.label.startsWith('AssetVault · ')&&e.badgeStyle==='minimal';
   if(!statistic&&!icon)continue;
   const report=(code:string)=>issues.push({sceneId:s.id,layerId:e.id,code,corrected:false});
   if(statistic&&(!Number.isFinite(e.fontSize)||e.fontSize<18))report('design-statistic-font-size');
   if(statistic&&[e.x,e.y,e.width,e.height].every(Number.isFinite)&&(e.x<0||e.y<0||e.x+e.width>100||e.y+e.height>100))report('design-statistic-bounds');
   if(s.backgroundType==='solid'&&!s.backgroundImage&&!s.backgroundGradient&&!s.colorGrade&&!e.bgColor&&e.opacity===1&&!e.layerLink){
    const ratio=contrastRatio(e.color,s.backgroundColor);
    if(ratio!==null&&ratio<4.5)report('design-base-contrast');
   }
  }
 }
 return issues;
}
