import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import type {OceanBeat} from './oceanDepthDirector';
import {D,type Pt} from './sentenceDraw';
import {naturalLayerGraphic} from './vectorNaturalLandscape';
import type {VectorPath} from './vectorForge';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import {bindVisual,type SourceLayer,type SemanticRole} from './oceanSceneContext';
import {editorialIsNegated} from './editorialLanguage';

/** Native shot roles for measured underwater documentary narration.
 * OpenMotion/Shotcraft principle: choose silhouette, visual relation and
 * source-timed hold from the story, not from a cyclic style preset. A
 * depth question, descent, absence of light, open abyss, bottom arrival
 * and a trench profile are different visual statements. No extra
 * measurement, animal, footage or literal geometry of a named place
 * is invented; these remain conceptual, independently editable diagrams. */
export type OceanDocumentaryShotKind='overview'|'descent'|'red-attenuation'|'light-loss'|'appearance-insert'|'open-abyss'|'bottom-arrival'|'basin-profile';
export interface OceanDocumentaryShot {kind:OceanDocumentaryShotKind;anchor:string;reason:string}
const find=(caption:string,rx:RegExp)=>caption.match(rx)?.[0]??'';
const descent=/\b(?:sink(?:ing)?|descend(?:s|ing)?|dives?|go down|keep going)\b|ডুব\w*|নিচে নাম\w*|নীচে নাম\w*|এগিয়ে যাই|डूब\w*|नीचे उतर\w*|आगे बढ़\w*/iu;
const contact=/\b(?:touch(?:es|ed)? the bottom|reach(?:es|ed)? the bottom|arriv(?:e|es|ed) at the (?:sea|ocean) floor)\b|তলদেশ ছুঁই|সমুদ্রতল ছুঁই|তলায় পৌঁছ|तल को छू|तल तक पहुँच|तल तक पहुंच/iu;
export function planOceanDocumentaryShot(caption:string,beat:OceanBeat):OceanDocumentaryShot|undefined{
 const choose=(kind:OceanDocumentaryShotKind,anchor:string,reason:string):OceanDocumentaryShot=>({kind,anchor,reason});
 if(beat.kind==='depth'){
  const q=find(caption,/\b(?:how deep|how far down|what depth)\b|কত গভীর|কতটা গভীর|कितना गहरा|कितनी गहराई/iu);
  if(q)return choose('overview',q,'question establishes the extent of the water column');
  const action=find(caption,descent);
  if(action&&!editorialIsNegated(caption)&&!/[?？]/u.test(caption))return choose('descent',action,'explicit descent earns a moving locator');
 }else if(beat.kind==='red-light'){
  const a=find(caption,/\bred light\b|লাল আলো|लाल (?:रोशनी|प्रकाश)/iu);
  if(a)return choose('red-attenuation',a,'wavelength absence needs a depth attenuation diagram');
 }else if(beat.kind==='darkness'){
  const a=find(caption,/\bsunlight\b|সূর্যের আলো|সূর্যালোক|सूरज की रोशनी|सूर्य का प्रकाश/iu);
  if(a)return choose('light-loss',a,'absence of incident light needs contrasting lit and dark regions');
 }else if(beat.kind==='green-appearance'){
  const a=find(caption,/\b(?:bleed green|blood.{0,30}green|green)\b|রক্ত.*সবুজ|সবুজ রক্ত|खून.*हरा|हरा खून/iu);
  if(a)return choose('appearance-insert',a,'hypothetical appearance shown symbolically, not a physical injury');
 }else if(beat.kind==='abyss'){
  const a=find(caption,/\b(?:the abyss|abyssal|abyss)\b|অতল|अतल/iu);
  if(a)return choose('open-abyss',a,'abyss establishes deep water, not arrival at the bottom');
 }else if(beat.kind==='trench'){
  const a=find(caption,contact);
  if(a&&!editorialIsNegated(caption)&&!/[?？]/u.test(caption))return choose('bottom-arrival',a,'explicit contact earns close floor shot and contact locator');
  const trench=find(caption,/\b(?:challenger deep|trench|deepest point|ocean floor|sea floor)\b|চ্যালেঞ্জার ডিপ|গভীর খাদ|সমুদ্রতল|चैलेंजर डीप|गहरी खाई|समुद्र तल/iu);
  if(trench)return choose('basin-profile',trench,'named deepest region earns schematic basin cross section');
 }
}
const d=D.absolute();
const line=(name:string,points:Pt[],color:string,width=.005)=>d.line(name,points,color,width);
const poly=(name:string,points:Pt[],color:string)=>d.poly(name,points,color);
const alpha=(p:VectorPath,opacity:number)=>({...p,appearance:{...p.appearance,opacity}});
const gradientRect=(name:string,x:number,y:number,w:number,h:number,top:string,bottom:string)=>{
 const p=d.rect(name,x,y,w,h,0,top);p.gradient={kind:'linear',angle:90,stops:[{offset:0,color:top},{offset:1,color:bottom}]};return p;
};
/** Pure normalized native geometry. Each concept has its own paintable
 * layer and actual literal semantic anchor; no bitmap/card or generator. */
export function composeOceanDocumentaryShot(scene:Scene,shot:OceanDocumentaryShot,beat:OceanBeat,_aspect:AspectRatio,zStart:number):SourceLayer[]{
 const out:SourceLayer[]=[];
 const add=(name:string,paths:VectorPath[],role:SemanticRole='context',source='')=>{
  const id=scene.id+'-documentary-shot-'+out.length;
  const {graphic,slot}=naturalLayerGraphic({role:'land',id:'docshot-'+out.length,name,paths:paths.map((p,i)=>({...p,pathId:'part-'+i})),depth:out.length});
  const e:CanvasElement={id,type:'image',label:'PulseCut documentary · '+name,...slot,color:'#dce9ea',fontSize:16,opacity:1,animation:role==='context'?'none':'fade',animDuration:Math.min(.24,scene.duration*.25),delay:0,zIndex:zStart+out.length,diagram:true,diagramFit:'fill',vectorGraphic:graphic,imageUrl:pulseNormalizedVectorDataUrl(graphic),loopAnimation:'none',fullBleed:false,exitAnimation:'none'};
  out.push(bindVisual(e,source,role));
 };
 const guide='#bddce5',dim='#36556a';
 if(shot.kind==='overview'){
  // No invented depth numerals: the first question is a scale query.
  add('open water column overview',[gradientRect('unmeasured open water volume',.27,.23,.62,.61,'#207796','#071b35'),
   alpha(poly('surface-light wedge',[[.28,.23],[.54,.23],[.76,.60],[.53,.60]],'#9bd9e8'),.16),
   alpha(line('unresolved continuation down',[[.58,.62],[.58,.84]],guide,.004),.5)]);
  add('unlabelled depth ruler',[line('vertical depth guide',[[.17,.25],[.17,.83]],guide,.007),
   ...Array.from({length:6},(_,i)=>line('unlabelled depth tick '+i,[[.17,.25+i*.11],[.215,.25+i*.11]],guide,.004)),
   poly('guide continues below',[[.15,.81],[.19,.81],[.17,.86]],guide)],'evidence',shot.anchor);
 }else if(shot.kind==='descent'){
  add('descent column close shot',[gradientRect('water column close framing',.31,.20,.38,.60,'#2a7c98','#071a32'),
   alpha(line('left shaft guide',[[.30,.20],[.30,.80]],guide,.004),.68),alpha(line('right shaft guide',[[.70,.20],[.70,.80]],guide,.004),.68),
   ...Array.from({length:5},(_,i)=>alpha(line('unlabelled motion tick '+i,[[.31,.25+i*.11],[.37,.25+i*.11]],guide,.003),.75))]);
  add('depth descent locator',[d.ellipse('descending locator ring',.50,.70,.032,.024,'#0c263e','#a7e5f1',.006),
   line('locator depth crossline',[[.44,.70],[.56,.70]],'#d8f2fa',.004),poly('downward locator tip',[[.488,.733],[.512,.733],[.50,.756]],'#d8f2fa')],'action',shot.anchor);
 }else if(shot.kind==='red-attenuation'){
  add('spectral water column',[gradientRect('water column light attenuation',.12,.18,.53,.62,'#2d7794','#12314f'),alpha(line('incident line',[[.12,.18],[.65,.18]],guide,.005),.7)]);
  add('red light attenuation trace',[alpha(poly('red surface light',[[.18,.20],[.26,.20],[.40,.40],[.34,.40]],'#ef6a68'),.95),
   alpha(poly('red reduced ray',[[.34,.40],[.40,.40],[.47,.54],[.43,.54]],'#ef6a68'),.38),
   alpha(poly('red almost absent ray',[[.43,.54],[.47,.54],[.52,.64],[.49,.64]],'#ef6a68'),.11),
   line('attenuation boundary',[[.12,.65],[.65,.65]],guide,.004)],'action',shot.anchor);
  add('light absent region',[d.rect('deep dark field',.72,.38,.19,.37,.012,'#071b2f'),
   line('light exclusion mark',[[.76,.49],[.87,.64]],'#d0e1e5',.007),line('light exclusion cross',[[.87,.49],[.76,.64]],'#d0e1e5',.007)],'evidence',shot.anchor);
 }else if(shot.kind==='light-loss'){
  // Light at the surface is context; the caption's local darkness has
  // no false glowing sun or rays. No fabricated threshold measurement.
  add('lit surface reference',[gradientRect('upper lit reference',.09,.15,.29,.62,'#68c4d8','#18425c'),
   alpha(poly('upper incident ray',[[.12,.16],[.17,.16],[.26,.36],[.21,.36]],'#f0f9de'),.45),
   alpha(poly('upper incident ray second',[[.21,.16],[.25,.16],[.31,.31],[.27,.31]],'#e0eef2'),.28)]);
  add('light disappears dark depth section',[gradientRect('unlit local water column',.46,.15,.45,.62,'#0d2136','#030912'),
   alpha(line('dim boundary',[[.46,.23],[.91,.23]],dim,.004),.7),
   line('no incoming light mark',[[.61,.42],[.76,.57]],'#7a9aa8',.006),line('no incoming light cross',[[.76,.42],[.61,.57]],'#7a9aa8',.006)],'evidence',shot.anchor);
 }else if(shot.kind==='appearance-insert'){
  const hand=find(scene.caption,/\bhand\b|হাত|हाथ/iu);
  // Symbolic intact hand, no injury/gore. Color refers to observed
  // appearance in this water-light setting, not green human blood.
  if(hand)add('intact hand symbolic insert',[d.blob('open hand silhouette',[[.17,.63],[.25,.60],[.33,.49],[.34,.32],[.38,.29],[.40,.38],[.43,.28],[.46,.28],[.47,.39],[.50,.34],[.53,.35],[.53,.47],[.57,.44],[.60,.47],[.55,.57],[.47,.68],[.34,.76],[.23,.81]],'#d4ac94','none',0,.32),
   alpha(line('palm crease',[[.35,.57],[.42,.55],[.49,.58]],'#957968',.004),.7)],'subject',hand);
  add('green appearance optical insert',[d.blob('symbolic observed drop',[[.71,.31],[.78,.44],[.83,.56],[.81,.66],[.73,.71],[.65,.66],[.63,.56],[.67,.45]],'#52ce9d','none',0,.55),
   alpha(d.blob('symbolic light reflection',[[.70,.45],[.67,.53],[.69,.59],[.72,.55]],'#b6f3d5','none',0,.4),.8)],'subject',shot.anchor);
  add('appearance magnification outline',[line('optical inset rim',[[.59,.24],[.88,.24],[.88,.78],[.59,.78],[.59,.24]],'#80b3bc',.004)],'context');
 }else if(shot.kind==='open-abyss'){
  // A deep water zone is still water. Do not assert a sea floor or
  // trench wall merely from "abyss"; bottom occurs on its own later cue.
  add('abyss open water volume',[gradientRect('deep unbounded water column',.10,.10,.80,.81,'#122a40','#030a14'),
   alpha(poly('dim lateral depth plane left',[[.10,.10],[.29,.10],[.39,.91],[.10,.91]],'#264557'),.35),
   alpha(poly('dim lateral depth plane right',[[.90,.10],[.72,.10],[.64,.91],[.90,.91]],'#183548'),.35)]);
  add('abyss unlabelled depth guide',[alpha(line('depth guide continues into dark',[[.18,.20],[.18,.80]],guide,.004),.62),
   ...Array.from({length:6},(_,i)=>alpha(line('unlabelled abyss tick '+i,[[.18,.20+i*.11],[.22,.20+i*.11]],guide,.003),Math.max(.22,.65-i*.07))),
   alpha(poly('guide extends beyond',[[.16,.79],[.20,.79],[.18,.83]],guide),.6)],'evidence',shot.anchor);
 }else if(shot.kind==='bottom-arrival'){
  add('bottom contact close sediment',[d.blob('continuous close floor',[[0,.70],[.20,.67],[.39,.72],[.63,.68],[.82,.70],[1,.66],[1,1],[0,1]],'#415c69','none',0,.32),
   alpha(line('near sediment contour',[[.02,.84],[.22,.80],[.49,.86],[.74,.80],[.96,.84]],'#9ab4b9',.005),.6),
   ...Array.from({length:8},(_,i)=>d.ellipse('seafloor sediment grain '+i,.11+i*.11,.77+(i%3)*.05,.012,.006,'#6f858a'))]);
  add('bottom contact locator',[d.ellipse('arrival contact ring',.50,.68,.035,.020,'#13293b','#b4e1e5',.005),
   line('contact indicator crossline',[[.43,.68],[.57,.68]],'#dbeef0',.004)],'action',shot.anchor);
 }else if(shot.kind==='basin-profile'){
  // An editorial cross-section, not literal surveyed bathymetry.
  add('trench basin profile left',[poly('left slope upper plate',[[0,.20],[.18,.25],[.28,.38],[.36,.58],[.46,.80],[0,.80]],'#36566a'),
   poly('left deep slope face',[[0,.38],[.20,.42],[.32,.62],[.46,.80],[0,.91]],'#223747'),
   alpha(line('left contour seam',[[.03,.38],[.20,.44],[.32,.65],[.44,.78]],'#7497a7',.004),.65)]);
  add('trench basin profile right',[poly('right slope upper plate',[[1,.27],[.84,.32],[.74,.42],[.63,.63],[.54,.80],[1,.80]],'#2c4a5c'),
   poly('right deep slope face',[[1,.45],[.84,.46],[.70,.67],[.54,.80],[1,.91]],'#1d3344'),
   alpha(line('right contour seam',[[.97,.45],[.82,.47],[.70,.67],[.56,.78]],'#7497a7',.004),.65)]);
  add('deep ocean floor basin section',[poly('deepest central basin sediment',[[0,.80],[.46,.80],[.54,.80],[1,.80],[1,1],[0,1]],'#354e5e'),
   line('basin bottom seam',[[.43,.80],[.57,.80]],'#9ab9c3',.006)]);
  add('trench profile measurement bracket',[line('depth bracket vertical',[[.50,.20],[.50,.78]],guide,.004),
   line('upper bracket cap',[[.47,.20],[.53,.20]],guide,.004),line('lower bracket cap',[[.47,.78],[.53,.78]],guide,.004)],'evidence',beat.literalDepth??shot.anchor);
 }
 return out;
}
