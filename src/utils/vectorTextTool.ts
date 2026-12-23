import {vectorSvg,type VectorGraphic} from './vectorForge';
import {validateVectorPointTexts,type VectorPointText} from './vectorPointTextModel';
export * from './vectorPointTextModel';
export function vectorSvgWithText(graphic:VectorGraphic,texts:readonly VectorPointText[]):string{
 const merged=new Map((graphic.texts??[]).map(t=>[t.id,t]));
 for(const t of texts)merged.set(t.id,t);
 return vectorSvg({...graphic,texts:validateVectorPointTexts([...merged.values()])});
}
