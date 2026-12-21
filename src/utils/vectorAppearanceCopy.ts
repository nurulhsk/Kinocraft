import type {VectorGraphic,VectorPath} from './vectorForge';
import {createKinoVectorDocument} from './vectorForgeDocument';

type PathWithInnerShadow=VectorPath&{innerShadow?:VectorPath['shadow']};
type Paint=Pick<VectorPath,'fill'|'stroke'|'width'|'gradient'|'strokeStyle'|'paintStack'>;
type Compositing=Pick<VectorPath,'appearance'>;
type Lighting=Pick<PathWithInnerShadow,'shadow'|'glow'|'innerShadow'>;
export type VectorAppearanceStyle={paint:Paint;compositing:Compositing;lighting:Lighting};
export type VectorAppearanceParts={paint:boolean;compositing:boolean;lighting:boolean};
export const DEFAULT_VECTOR_APPEARANCE_PARTS:VectorAppearanceParts={paint:true,compositing:false,lighting:false};

const paintOf=(p:Paint):Paint=>({fill:p.fill,stroke:p.stroke,width:p.width,gradient:p.gradient,strokeStyle:p.strokeStyle,paintStack:p.paintStack});
const compositionOf=(p:Compositing):Compositing=>({appearance:p.appearance});
const lightingOf=(p:Lighting):Lighting=>({shadow:p.shadow,glow:p.glow,...(p.innerShadow===undefined?{}:{innerShadow:p.innerShadow})});

/** Clipboard contains only detached appearance. No node, name, clip or geometry-effect payload. */
export function captureVectorAppearance(path:VectorPath):VectorAppearanceStyle {
 const canonical=createKinoVectorDocument({title:'Appearance copy',paths:[path]}).graphic.paths[0];
 return structuredClone({paint:paintOf(canonical),compositing:compositionOf(canonical),lighting:lightingOf(canonical)});
}
function hasFill(paint:Paint):boolean{
 if(paint.paintStack)return paint.paintStack.some(e=>e.kind!=='stroke'&&e.enabled!==false&&(e.opacity??1)>0);
 return paint.fill!=='none'||paint.gradient!==undefined;
}

/** Build a prospective drawing; validate its native and linked-target constraints before any commit. */
export function previewVectorAppearance(
 graphic:VectorGraphic,targetIndex:number,style:VectorAppearanceStyle,parts:VectorAppearanceParts,
):{graphic:VectorGraphic;changed:Array<keyof VectorAppearanceParts>} {
 const target:PathWithInnerShadow|undefined=Number.isInteger(targetIndex)?graphic.paths[targetIndex]:undefined;
 if(!target)throw Error('Choose a destination path.');
 if(!parts.paint&&!parts.compositing&&!parts.lighting)throw Error('Choose an appearance component to apply.');
 if(parts.paint&&!target.closed&&hasFill(style.paint))throw Error('The copied paint contains a fill. Close the destination path or apply only other components.');
 const paint=paintOf(style.paint),compositing=compositionOf(style.compositing),lighting=lightingOf(style.lighting);
 const after={...target};
 const changed:Array<keyof VectorAppearanceParts>=[];
 if(parts.paint&&JSON.stringify(paintOf(target))!==JSON.stringify(paint)){
  Object.assign(after,structuredClone(paint));changed.push('paint');
 }
 if(parts.compositing&&JSON.stringify(compositionOf(target))!==JSON.stringify(compositing)){
  Object.assign(after,structuredClone(compositing));changed.push('compositing');
 }
 if(parts.lighting&&JSON.stringify(lightingOf(target))!==JSON.stringify(lighting)){
  const next=structuredClone(lighting);
  Object.assign(after,next);
  // Do not introduce an unsupported field on older native versions.
  if(next.innerShadow===undefined)delete after.innerShadow;
  changed.push('lighting');
 }
 if(!changed.length)return {graphic,changed};
 const proposed={...graphic,paths:graphic.paths.map((path,index)=>index===targetIndex?after:path)};
 createKinoVectorDocument(proposed); // Also validates owner-defined constraints on clips.
 return {graphic:proposed,changed};
}
