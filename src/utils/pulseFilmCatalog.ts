// Reference catalog: style names/categories only, from the user-provided
// Lemo-Opuscar gallery https://lemomo-ai.github.io/lemo-opuscar/.
// Native recipes are original KinoCraft implementation, not demo prompts/films.
// A treatment is not a complete reimplementation of an external demonstration:
// source media, data, custom art or 3D assets may still be required.
export type FilmFamily = 'field-journal'|'technical-sheet'|'archival-print'|'ink-outline'|'cut-paper'|'graphic-pop'|'silver-screen';
export type FilmTexture = 'none'|'dots'|'stripes'|'grid';
export type FilmRequirement = 'native'|'footage'|'image-art'|'geometry-3d'|'measurement'|'data'|'map';
export interface FilmRecipe {
 saturation:number;contrast:number;tint:[number,number,number];edge?:number;
 texture?:FilmTexture;textureSize?:number;textureAngle?:number;textureOpacity?:number;levels?:number;
}
type Row=[name:string, family:FilmFamily, saturation:number,contrast:number,tint:[number,number,number],texture:FilmTexture,requirement:FilmRequirement,edge?:number,levels?:number];
const groups:readonly {category:string;rows:Row[]}[]=[
 {category:'Edit & Documentary',rows:[
 ['Caption News','technical-sheet',.85,1.1,[-4,1,8],'none','footage'],
 ['1920s Newsreel','archival-print',.13,.86,[13,6,-12],'dots','footage'],
 ['Live Countdown Split-screen','graphic-pop',1.16,1.13,[-4,2,7],'grid','native'],
 ['City Symphony','silver-screen',.2,1.25,[-3,1,5],'none','footage'],
 ['Visual Investigation','technical-sheet',.59,1.12,[-7,1,13],'grid','footage'],
 ['Constructivist Montage','ink-outline',1.05,1.25,[18,-6,-8],'stripes','native',1.5,6],
 ['Sports Telestrator','graphic-pop',1.22,1.07,[-4,8,-2],'none','footage',2.2],
 ['Broadcast News Package','technical-sheet',1.07,1.16,[-9,4,15],'none','footage'],
 ]},
 {category:'Painting & Illustration',rows:[
 ['Crayon Picture Book','graphic-pop',1.17,.88,[8,5,-4],'dots','native',1.8],
 ['Watercolor Brush','field-journal',.65,.8,[5,5,1],'dots','native'],
 ['Impasto Oil Painting','field-journal',1.13,1.14,[11,3,-10],'stripes','native',.8],
 ['Urban Sketch · Pen & Wash','ink-outline',.64,.94,[6,5,-5],'stripes','native',1.4],
 ['Colored-Pencil Science Illustration','technical-sheet',.89,.98,[2,3,-2],'stripes','native',.9],
 ]},
 {category:'Sketch & Board',rows:[
 ['One-line Drawing','ink-outline',.02,1.24,[2,2,2],'none','native',2.1],
 ['Whiteboard Explainer','ink-outline',.25,1.24,[9,9,9],'none','native',1.5],
 ['Chalkboard','silver-screen',.14,1.02,[-19,-7,-9],'dots','native',2],
 ['Sketchnote','ink-outline',.52,1.11,[9,7,-5],'dots','native',1.2],
 ['Stick-figure Explainer','silver-screen',.02,1.25,[0,0,0],'none','native',2.4],
 ['Tablet Sketch Explainer','ink-outline',.7,1.08,[-4,3,11],'none','native',1.2],
 ['Marker on Paper','cut-paper',1.26,.92,[7,5,-2],'stripes','native',1.3],
 ]},
 {category:'Traditional Crafts',rows:[
 ['Chinese Ink Wash','silver-screen',.08,.87,[1,2,4],'dots','native',.6],
 ['Shadow Puppetry','silver-screen',.12,1.5,[12,-5,-21],'none','native',1.8,4],
 ['Ukiyo-e','cut-paper',.82,1.03,[13,4,-12],'stripes','native',1.2,8],
 ['Red Paper-cut','cut-paper',.90,1.28,[34,-15,-18],'none','native',1.1,4],
 ['Paper-cut Lightbox','cut-paper',.76,.99,[11,6,-9],'none','native',.75,7],
 ['Stained Glass','graphic-pop',1.43,1.19,[1,1,3],'grid','native',3.3,6],
 ['Gilded Illumination','archival-print',.75,1.11,[28,13,-21],'dots','native',1.3],
 ]},
 {category:'Print & Printmaking',rows:[
 ['Risograph Print','graphic-pop',1.11,.96,[12,-5,9],'dots','native',.6,6],
 ['Halftone Dossier','archival-print',.27,1.24,[10,6,-6],'dots','native',.7,5],
 ['Woodcut Print','ink-outline',.34,1.43,[10,0,-16],'stripes','native',1.9,4],
 ['Copperplate Engraving','ink-outline',.09,1.16,[11,6,-6],'stripes','native',1.1],
 ['Silkscreen Travel Poster','graphic-pop',1.21,1.07,[12,3,-9],'none','native',.8,6],
 ['Scratchboard Long Take','silver-screen',.06,1.40,[-3,1,4],'stripes','native',1.8],
 ['Pop Art','graphic-pop',1.56,1.16,[10,-2,9],'dots','native',2.4,5],
 ['Vintage Engraving Collage','archival-print',.38,1.15,[21,8,-14],'stripes','native',.9],
 ]},
 {category:'Graphic & Type',rows:[
 ['Swiss Motion Graphics','graphic-pop',.78,1.22,[6,-4,-4],'grid','native',.8,5],
 ['60s Spy Title Sequence','silver-screen',.23,1.36,[10,-8,-6],'none','native',1.4],
 ['Art Deco','archival-print',.82,1.26,[24,9,-19],'stripes','native',1.4,6],
 ['Pictogram Motion','ink-outline',.54,1.28,[0,3,6],'none','native',1.3,5],
 ['Bauhaus Shapes','graphic-pop',1.38,1.22,[5,0,-7],'none','native',1.0,5],
 ['Scale Zoom Explainer','technical-sheet',1.02,1.12,[-6,5,11],'none','native'],
 ['Text Flash Cuts','graphic-pop',1.25,1.27,[11,-5,8],'none','image-art'],
 ['Silhouette Rhythm','silver-screen',.03,1.46,[0,0,1],'none','native',1.2,4],
 ]},
 {category:'Line Diagrams',rows:[
 ['Blueprint','technical-sheet',.51,1.21,[-27,-3,27],'grid','native',1.5],
 ['Isometric Infographic','technical-sheet',.99,1.07,[-5,4,7],'grid','native',.7],
 ['Exploded Teardown','technical-sheet',.62,1.13,[-8,7,15],'none','native',1.4],
 ['Line-Art Cutaway','ink-outline',.31,1.19,[4,4,6],'stripes','native',1.1],
 ['Color-Coded Mechanism','graphic-pop',1.16,1.04,[-4,6,0],'none','native',.9],
 ['Instruction Manual Art','ink-outline',.19,1.16,[6,7,8],'none','native',1.25],
 ['Pen Plotter','silver-screen',.02,1.23,[3,4,5],'stripes','native',1.1],
 ['Assembly-Line Diagram','technical-sheet',.88,1.10,[-6,3,9],'grid','native',1.25],
 ]},
 {category:'Cartoons',rows:[
 ['1930s Rubber Hose Cartoon','silver-screen',.05,1.25,[5,3,-2],'none','native',2,5],
 ['80s Cel Anime','graphic-pop',1.25,1.14,[5,2,10],'none','native',1.7,7],
 ['Sci-Fi Sitcom Toon','graphic-pop',1.17,1.08,[-4,5,10],'none','native',1.8],
 ['Mid-century Cartoon','cut-paper',.91,.95,[18,6,-13],'none','native',1.8,6],
 ['Comic History Cartoon','archival-print',.85,1.07,[15,5,-13],'dots','image-art',1.2],
 ['Manga Panels','ink-outline',.02,1.36,[0,0,2],'dots','image-art',2.2,5],
 ]},
 {category:'Games',rows:[
 ['16-bit Pixel RPG','graphic-pop',1.13,1.06,[6,5,-9],'grid','native',.65,8],
 ['2.5D Pixel Art','cut-paper',1.22,1.09,[-4,7,7],'grid','native',.75,9],
 ['Microgame Frenzy','graphic-pop',1.47,1.22,[6,-3,9],'none','native',1.2,6],
 ['Rhythm Game Show','graphic-pop',1.39,1.19,[-7,3,18],'grid','native',1.4,7],
 ]},
 {category:'Film & Tape',rows:[
 ['CRT ASCII Terminal','technical-sheet',.16,1.35,[-24,27,-15],'grid','native',.9,6],
 ['1920s Silent Film','silver-screen',.05,1.24,[8,4,-4],'stripes','native',.7,6],
 ['Liminal Found Footage','field-journal',.43,.83,[-6,4,8],'dots','footage'],
 ['Scratch Film','archival-print',.25,1.29,[13,2,-8],'stripes','native',.9],
 ['Double Exposure','field-journal',.78,.91,[-5,1,12],'none','footage'],
 ]},
 {category:'Screens & Interfaces',rows:[
 ['Dark Tech Keynote','technical-sheet',1.05,1.18,[-12,2,18],'none','native'],
 ['Mascot Screencast','graphic-pop',1.12,1.04,[5,2,-7],'none','image-art',1.3],
 ['Sci-fi Hologram HUD','technical-sheet',1.24,1.16,[-21,8,27],'grid','native',1.35],
 ['Tabletop App Flythrough','cut-paper',.95,1.03,[4,5,7],'none','geometry-3d'],
 ['Spreadsheet Film','technical-sheet',.69,1.02,[-5,10,-5],'grid','data',.7],
 ['1-bit Dither','silver-screen',0,1.42,[0,0,0],'dots','native',.95,2],
 ]},
 {category:'Light & Lines',rows:[
 ['Circuit Board','technical-sheet',.91,1.19,[-21,15,-6],'grid','native',1.1],
 ['Firefly Pointillism','field-journal',.68,1.27,[9,5,-18],'dots','native',.7],
 ['Flow-field Wind Lines','technical-sheet',.78,.98,[-9,9,17],'stripes','native',.95],
 ['Oscilloscope Math','technical-sheet',.37,1.31,[-19,27,-9],'grid','data',1.4],
 ['Neon Tubes','graphic-pop',1.59,1.28,[-5,-9,23],'none','native',2.3],
 ]},
 {category:'3D & Miniature',rows:[
 ['Brick Toy','graphic-pop',1.23,1.11,[6,1,-4],'grid','geometry-3d',.8,7],
 ['Paper Pop-up Book','cut-paper',.92,.90,[12,6,-7],'none','geometry-3d',.85],
 ['Tilt-Shift Miniature','field-journal',1.01,1.07,[3,7,-6],'none','geometry-3d'],
 ['Low-poly Isometric Island','field-journal',1.16,1.03,[-1,7,9],'none','geometry-3d',.8,6],
 ['Glass Product Render','technical-sheet',.46,.94,[-5,4,13],'none','geometry-3d'],
 ['Memphis Diorama','graphic-pop',1.33,1.04,[12,-2,12],'dots','geometry-3d',.8,7],
 ['Isometric People Scene','cut-paper',.96,1.03,[7,4,-5],'none','geometry-3d',.95],
 ['Crayon World 3D','graphic-pop',1.13,.92,[8,4,0],'dots','geometry-3d',1.4],
 ]},
 {category:'Instruments & Evidence',rows:[
 ['Satellite Briefing','technical-sheet',.74,1.13,[-9,8,3],'grid','measurement',.65],
 ['Engineering Briefing Board','technical-sheet',.77,1.17,[-8,4,12],'grid','native',1.1],
 ['LiDAR Survey','technical-sheet',.49,1.23,[-5,19,6],'dots','measurement',.9],
 ['Under the Microscope','field-journal',1.05,1.13,[-5,0,11],'dots','measurement',.7],
 ['Archive Light Table','archival-print',.55,.94,[18,10,-12],'none','footage'],
 ['Security X-ray','technical-sheet',.21,1.27,[-17,4,25],'none','measurement',1.1],
 ['Radar Sweep Documentary','technical-sheet',.38,1.24,[-24,22,-5],'grid','measurement',1.3],
 ['Thermal Camera','graphic-pop',1.31,1.19,[14,-3,7],'none','measurement',.65],
 ]},
 {category:'Data & Maps',rows:[
 ['Data Storytelling','technical-sheet',1.02,1.09,[-6,3,8],'none','data'],
 ['Projection-Mapped Model','technical-sheet',1.20,1.14,[-6,7,18],'grid','geometry-3d',.65],
 ['Data Physicalization','graphic-pop',1.06,1.09,[8,-1,5],'none','data',.7],
 ['Transit Map','graphic-pop',1.20,1.07,[-2,5,13],'none','map',1.6],
 ['3D Map Explainer','technical-sheet',.91,1.12,[-5,9,5],'grid','map',.8],
 ['Blob Simulation','graphic-pop',1.37,.96,[-3,4,16],'none','native',.5],
 ]},
];
export type FilmReferenceId=`reference-${string}`;
export const PULSE_FILM_CATALOG=groups.flatMap(({category,rows})=>rows.map(([label,family,saturation,contrast,tint,texture,requirement,edge,levels],i)=>{
 const id:FilmReferenceId=`reference-${label.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase()}`;
 return {id,label,category,family,requirement,
  recipe:{saturation,contrast,tint,edge,levels,texture,textureSize:24+i*5,textureAngle:category==='Print & Printmaking'?27+i*11:category==='Film & Tape'?90:35+i*7,textureOpacity:.09+i*.014} satisfies FilmRecipe,
  description:requirement==='native'?'Native editable visual treatment; tailored scene choreography is being expanded.':`Native visual treatment; full ${requirement.replaceAll('-',' ')} style needs suitable source material or a dedicated renderer.`
 };
}));
export const FILM_REFERENCE_COUNT=PULSE_FILM_CATALOG.length;
export const filmReference=(id:string)=>PULSE_FILM_CATALOG.find(v=>v.id===id);
export const PULSE_FILM_REFERENCE_URL='https://lemomo-ai.github.io/lemo-opuscar/';
