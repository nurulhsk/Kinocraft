export const VECTOR_BLEND_MODES=['normal','multiply','screen','overlay'] as const;
export type VectorBlendMode=typeof VECTOR_BLEND_MODES[number];
export type VectorPathAppearance={opacity?:number;blendMode?:VectorBlendMode};

/** Whole-path paint composition, distinct from opacity of any one fill or stroke. */
export function validateVectorPathAppearance(value:unknown):VectorPathAppearance|undefined{
  if(value===undefined)return undefined;
  if(value===null||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid vector path appearance.');
  const appearance=value as Record<string,unknown>;
  if(Object.keys(appearance).some(key=>key!=='opacity'&&key!=='blendMode'))throw new Error('Invalid appearance field.');
  const {opacity,blendMode}=appearance;
  if(opacity!==undefined&&(typeof opacity!=='number'||!Number.isFinite(opacity)||opacity<0||opacity>1))
    throw new Error('Path opacity must be between 0 and 1.');
  if(blendMode!==undefined&&!VECTOR_BLEND_MODES.includes(blendMode as VectorBlendMode))
    throw new Error('Unknown path blend mode.');
  const result:VectorPathAppearance={};
  if(typeof opacity==='number'&&opacity!==1)result.opacity=opacity;
  if(blendMode!==undefined&&blendMode!=='normal')result.blendMode=blendMode as VectorBlendMode;
  return Object.keys(result).length?result:undefined;
}

/** One mode/opacity descriptor supplies SVG markup attributes for the image and React preview. */
export function vectorPathAppearanceProps(value?:VectorPathAppearance){
  const appearance=validateVectorPathAppearance(value);
  return {
    opacity:appearance?.opacity,
    style:appearance?.blendMode?{mixBlendMode:appearance.blendMode}:undefined,
  };
}
export function vectorPathAppearanceAttributes(value?:VectorPathAppearance):string{
  const {opacity,style}=vectorPathAppearanceProps(value);
  return (opacity===undefined?'':` opacity="${opacity}"`)+(style?` style="mix-blend-mode:${style.mixBlendMode}"`:'');
}

/** Keep CSS blend modes inside one artwork, never blending with the editor or outside artwork. */
export const VECTOR_BLEND_ISOLATION_PROPS={style:{isolation:'isolate' as const}};
export const VECTOR_BLEND_ISOLATION_ATTRIBUTES=' style="isolation:isolate"';

export function vectorPathAppearanceVisible(appearance?:VectorPathAppearance):boolean {
  return validateVectorPathAppearance(appearance)?.opacity!==0;
}
