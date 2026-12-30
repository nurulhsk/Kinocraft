export const STUDIO_GROUPS=['PulseCut tools','Independent engines'] as const;
export const STUDIO_TOOLS=[
 {id:'pulse',name:'PulseCut',group:'PulseCut tools',description:'Build scenes from narration audio or script',keywords:'transcription script'},
 {id:'director',name:'Scene direction',group:'PulseCut tools',description:'Review scene direction, transitions and pacing',keywords:'KinoDirector smart automatic pacing'},
 {id:'design',name:'Design review',group:'PulseCut tools',description:'Review composition and layout issues',keywords:'DesignSense alignment overlap safe margins'},
 {id:'editorial',name:'Editorial graphics',group:'PulseCut tools',description:'Create documentary and news graphics',keywords:'Editorial Studio evidence timeline newspaper'},
 {id:'chroma',name:'Color grading',group:'PulseCut tools',description:'Grade scenes and generate palettes',keywords:'ChromaCraft color colour saturation'},
 {id:'caption',name:'Caption controls',group:'PulseCut tools',description:'Caption typography, custom fonts and LyricMotion',keywords:'Voiceover Caption Studio subtitles text song lyrics'},
 {id:'audio',name:'Audio mix',group:'PulseCut tools',description:'Balance voice, music and sound effects',keywords:'AudioMaster mixer ducking gain'},
 {id:'assets',name:'Asset library',group:'PulseCut tools',description:'Store and reuse creative assets',keywords:'AssetVault library images audio saved layers'},
 {id:'vector',name:'VectorForge',group:'Independent engines',description:'Draw and edit vector graphics',keywords:'svg shapes paths'},
 {id:'vox',name:'VoxScore',group:'Independent engines',description:'Generate and manage background music',keywords:'VoxCore soundtrack score'},
 {id:'foley',name:'KinetiFoley',group:'Independent engines',description:'Open existing editable scene and layer sound effects',keywords:'KineticFoley SFX sound effects audio'},
 {id:'kinetic',name:'Kinetic Typography',group:'Independent engines',description:'Warp letter vector points with keyframes and export video',keywords:'text type bezier anchor morph rive after effects'},
] as const;
export type StudioToolId=typeof STUDIO_TOOLS[number]['id'];
export function findStudioTools(query:string){
 const terms=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
 return STUDIO_TOOLS.filter(t=>terms.every(term=>`${t.name} ${t.group} ${t.description} ${t.keywords}`.toLowerCase().includes(term)));
}
