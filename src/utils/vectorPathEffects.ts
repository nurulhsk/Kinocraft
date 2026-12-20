import {vectorInnerShadowReference} from './vectorInnerShadow';
import {vectorInnerLightingSvg} from './vectorInnerLighting';
import type {VectorPath} from './vectorForge';
import {vectorGlowReference,vectorGlowSvg} from './vectorGlow';
import {vectorShadowReference,vectorShadowSvg} from './vectorShadow';
import {vectorLightingReference,vectorLightingSvg} from './vectorLighting';
import {vectorEffectRegion,visibleVectorPaint} from './vectorPaintExtent';

export function vectorPathEffect(path:VectorPath,id:string){
 if(!visibleVectorPaint(path))return undefined;
 const inner=vectorInnerShadowReference(path.innerShadow,id);
 if(inner)return {kind:'inner-lighting' as const,filter:inner,region:vectorEffectRegion(path)};
 const both=vectorLightingReference(path.shadow,path.glow,id);
 const shadow=vectorShadowReference(path.shadow,id);
 const glow=vectorGlowReference(path.glow,id);
 const filter=both??shadow??glow;
 if(!filter)return undefined;
 return {kind:both?'lighting' as const:shadow?'shadow' as const:'glow' as const,filter,region:vectorEffectRegion(path)};
}
export function vectorPathEffectSvg(path:VectorPath,id:string):string{
 const effect=vectorPathEffect(path,id);
 if(!effect)return '';
 if(effect.kind==='inner-lighting')return vectorInnerLightingSvg(path.innerShadow,path.shadow,path.glow,id,effect.region);
 if(effect.kind==='lighting')return vectorLightingSvg(path.shadow,path.glow,id,effect.region);
 if(effect.kind==='shadow')return vectorShadowSvg(path.shadow,id,effect.region);
 return vectorGlowSvg(path.glow,id,effect.region);
}
