export const STUDIO_GROUPS = ['Direction & review', 'Graphics & design', 'Audio & narration', 'Assets'] as const;
export const STUDIO_TOOLS = [
  {id:'director',name:'KinoDirector™',group:'Direction & review',description:'Coordinate scene direction, transitions and Foley',keywords:'smart automatic pacing'},
  {id:'design',name:'DesignSense™',group:'Direction & review',description:'Review composition and layout issues',keywords:'alignment overlap safe margins'},
  {id:'vector',name:'VectorForge™',group:'Graphics & design',description:'Draw and edit vector graphics',keywords:'svg shapes paths'},
  {id:'editorial',name:'Editorial Studio™',group:'Graphics & design',description:'Create documentary and news graphics',keywords:'evidence timeline newspaper'},
  {id:'chroma',name:'ChromaCraft™',group:'Graphics & design',description:'Grade scenes and generate palettes',keywords:'color colour saturation'},
  {id:'pulse',name:'PulseCut™',group:'Audio & narration',description:'Direct visuals from narration audio or script',keywords:'transcription script'},
  {id:'vox',name:'VoxScore™',group:'Audio & narration',description:'Generate and manage background music',keywords:'soundtrack score'},
  {id:'caption',name:'Voiceover Caption Studio',group:'Audio & narration',description:'Caption typography, custom fonts and LyricMotion',keywords:'subtitles text song lyrics'},
  {id:'audio',name:'AudioMaster™',group:'Audio & narration',description:'Balance voice, music and sound effects',keywords:'mixer ducking gain'},
  {id:'assets',name:'AssetVault™',group:'Assets',description:'Store and reuse creative assets',keywords:'library images audio saved layers'},
] as const;
export type StudioToolId = typeof STUDIO_TOOLS[number]['id'];
export function findStudioTools(query: string) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return STUDIO_TOOLS.filter(t=>terms.every(term=>`${t.name} ${t.group} ${t.description} ${t.keywords}`.toLowerCase().includes(term)));
}
