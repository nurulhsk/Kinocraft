import {vectorColorToOKLab,vectorColorFromOKLCH,vectorArtworkSwatches,type RecolorArtwork} from './vectorRecolor';

export const VECTOR_HARMONIES={
 analogous:{name:'Analogous',offsets:[0,-30,30,-55,55,-80]},
 complementary:{name:'Complementary',offsets:[0,180,0,180,0,180]},
 split:{name:'Split complementary',offsets:[0,150,210,0,150,210]},
 triadic:{name:'Triadic',offsets:[0,120,240,0,120,240]},
} as const;
export type VectorHarmony=keyof typeof VECTOR_HARMONIES;
export const MAX_VECTOR_HARMONY_SWATCHES=6;
const NEUTRAL=.024;

const lch=(hex:string)=>{
 const [lightness,a,b]=vectorColorToOKLab(hex);
 return {lightness,chroma:Math.hypot(a,b),hue:Math.atan2(b,a)};
};
export function vectorHarmonyInitial(art:RecolorArtwork){
 const swatches=vectorArtworkSwatches(art,true);
 const vivid=swatches.filter(s=>lch(s.color).chroma>=NEUTRAL);
 return {swatches,seed:vivid[0]?.color??'#627bcc',selected:(vivid.length?vivid:swatches).slice(0,4).map(s=>s.color)};
}
export function suggestVectorPalette(sources:readonly string[],seed:string,scheme:VectorHarmony,keepNeutrals=true):Array<{from:string;to:string;neutral:boolean}>{
 if(!Object.hasOwn(VECTOR_HARMONIES,scheme))throw new Error('Choose a color harmony.');
 if(sources.length<1||sources.length>MAX_VECTOR_HARMONY_SWATCHES)throw new Error('Select 1–6 artwork swatches.');
 const values=sources.map(color=>color.toLowerCase());
 if(new Set(values).size!==values.length)throw new Error('Choose each source only once.');
 const anchor=lch(seed);
 const offsets=VECTOR_HARMONIES[scheme].offsets;
 let role=0;
 return values.map(from=>{
  const color=lch(from),neutral=color.chroma<NEUTRAL;
  if(neutral&&keepNeutrals)return {from,to:from,neutral:true};
  const hue=anchor.hue+offsets[role++]*Math.PI/180;
  const chroma=neutral?Math.min(.065,Math.max(.035,anchor.chroma*.65)):color.chroma;
  return {from,to:vectorColorFromOKLCH(color.lightness,chroma,hue),neutral};
 });
}
