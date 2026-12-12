import type {Scene, CanvasElement} from '../types/studio';
import {inspectPulseDesign} from './pulseDesignValidation';
import {contrastRatio} from './designSense';
import type {PulseQualityIssue} from './pulseQuality';

/** Conservative, deterministic revision of generated layers only. Never rewrites narration,
 * data payloads, clip windows, or motion. Accept only a strictly improved diagnostic score. */
export function revisePulseDesign(input: readonly Scene[]) {
 const corrected: PulseQualityIssue[] = [];
 const scenes = input.map(scene => {
  let current = scene;
  for(let pass=0;pass<2;pass++) {
   const before = inspectPulseDesign([current]);
   if(!before.length) break;
   const elements = current.elements.map(e => {
    if(e.locked || e.hidden || !e.id.startsWith(`${scene.id}-directed-`)) return e;
    const codes = new Set(before.filter(i=>i.layerId===e.id).map(i=>i.code));
    const patch: Partial<CanvasElement> = {};
    if(codes.has('design-base-contrast')) {
     const white=contrastRatio('#ffffff',current.backgroundColor)??0;
     const black=contrastRatio('#000000',current.backgroundColor)??0;
     if(Math.max(white,black)>=4.5) patch.color=white>=black?'#ffffff':'#000000';
    }
    // Do not resize animated text or change the geometry of linked layers.
    if(codes.has('design-statistic-font-size') && !e.typeMotion && !e.layerLink && !e.motionTracks && e.height>=8) patch.fontSize=18;
    return Object.keys(patch).length?{...e,...patch}:e;
   });
   const candidate={...current,elements};
   const after=inspectPulseDesign([candidate]);
   const key=(i:PulseQualityIssue)=>JSON.stringify([i.layerId,i.code]);
   const oldKeys=new Set(before.map(key));
   if(after.length>=before.length || after.some(i=>!oldKeys.has(key(i)))) break;
   const remaining=new Set(after.map(key));
   corrected.push(...before.filter(i=>!remaining.has(key(i))).map(i=>({...i,corrected:true})));
   current=candidate;
  }
  return current;
 });
 return {scenes,corrected};
}
