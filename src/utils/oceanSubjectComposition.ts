import type {CanvasElement} from '../types/studio';
import {D,type Pt} from './sentenceDraw';
import {naturalLayerGraphic} from './vectorNaturalLandscape';
import type {VectorPath} from './vectorForge';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import {bindVisual,type SourceLayer,type SemanticRole} from './oceanSceneContext';
import {makeLink} from './layerLink';
import type {OceanBeat} from './oceanDepthDirector';
const d=D.absolute();
const alpha=(p:VectorPath,v:number):VectorPath=>({...p,appearance:{...p.appearance,opacity:v}});
const poly=(n:string,pts:Pt[],c:string)=>d.poly(n,pts,c);
const line=(n:string,pts:Pt[],c:string,w=.004)=>d.line(n,pts,c,w);
const oval=(n:string,x:number,y:number,rx:number,ry:number,c:string)=>d.ellipse(n,x,y,rx,ry,c);
/** Native semantic parts, not baked sprites. Object-level groups have
 * coherent shared source anchors and can be linked/moved independently of
 * environment. Geometry is an editorial illustration, not an accurate
 * reconstruction of any specific historical wreck or organism specimen. */
export function oceanSubjectComposition(sceneId:string,caption:string,beat:OceanBeat,zStart:number,duration:number):SourceLayer[]{
 const out:SourceLayer[]=[];
 const subjectAnchor=(rx:RegExp)=>caption.match(rx)?.[0]??'';
 const add=(name:string,paths:VectorPath[],sourceText:string,role:SemanticRole=beat.continued?'continuation':'subject')=>{
  const id=sceneId+'-ocean-subject-'+out.length;
  const {graphic,slot}=naturalLayerGraphic({role:'land',id:'ocean-subject-'+out.length,name,paths:paths.map((p,i)=>({...p,pathId:'part-'+i})),depth:out.length});
  const e:CanvasElement={id,type:'image',label:'PulseCut ocean · '+name,...slot,color:'#dce9ea',fontSize:16,opacity:1,animation:'fade',animDuration:Math.min(.24,duration*.25),delay:0,zIndex:zStart+out.length,diagram:true,diagramFit:'fill',vectorGraphic:graphic,imageUrl:pulseNormalizedVectorDataUrl(graphic),loopAnimation:'none',fullBleed:false,exitAnimation:'none'};
  out.push(bindVisual(e,sourceText,role));
 };
 if(beat.kind==='everest'){
  const phrase=subjectAnchor(/\b(?:mount everest|everest|its peak)\b|এভারেস্ট|তার চূড়া|एवरेस्ट|उसकी चोटी/iu);
  const near='#4b6072',lit='#839ca7',dark='#263d51';
  add('submerged mountain bedrock',[d.blob('continuous bedrock',[[0,.85],[.16,.83],[.35,.87],[.66,.83],[1,.87],[1,1],[0,1]],dark,'none',0,.42),line('bedrock contour',[[.05,.92],[.29,.91],[.56,.95],[.86,.90]],near,.005)],phrase,'context');
  add('Everest mountain massif',[poly('main massif and connected footing',[[.17,.92],[.24,.78],[.31,.65],[.37,.55],[.42,.39],[.48,.28],[.53,.37],[.57,.44],[.62,.60],[.69,.66],[.79,.84],[.87,.92]],near),poly('left illuminated rock facet',[[.17,.92],[.31,.65],[.42,.39],[.48,.28],[.45,.53],[.37,.70],[.31,.92]],lit),poly('right dark rock face',[[.48,.28],[.53,.37],[.62,.60],[.79,.84],[.87,.92],[.61,.92],[.58,.71],[.50,.55]],dark),
    poly('snow summit',[[.40,.45],[.42,.39],[.48,.28],[.53,.37],[.57,.44],[.51,.40],[.49,.47],[.45,.41]],'#dfedf0'),line('rock ridges',[[.31,.80],[.39,.68],[.45,.55]],'#adc3c5',.005),line('mountain ridge',[[.58,.55],[.66,.72],[.73,.84]],'#688593',.005)],phrase);
 }else if(beat.kind==='diver'){
  const phrase=subjectAnchor(/\b(?:deepest dive|diver|diving|tank|their back)\b|ডুবুরি|ডাইভার|গোতাখোর|পিঠে|गोताखोर|डाइवर|पीठ/iu);
  const suit='#243d50',suitLight='#527b92',mask='#91cfe5',fins='#d1aa6c';
  add('diver fins and legs',[poly('far fin',[[.25,.58],[.15,.65],[.12,.63],[.23,.53]],fins),poly('far leg',[[.43,.52],[.34,.58],[.24,.60],[.20,.55],[.32,.53],[.38,.48]],suitLight),poly('near thigh',[[.43,.49],[.34,.46],[.27,.52],[.19,.52],[.20,.58],[.31,.58],[.41,.59]],suit),poly('near fin blade',[[.20,.51],[.10,.46],[.06,.49],[.15,.57],[.20,.56]],fins)],phrase);
  add('diver suit and arm',[d.blob('streamlined wetsuit shoulders',[[.34,.47],[.42,.39],[.51,.37],[.61,.41],[.62,.51],[.54,.55],[.43,.57],[.34,.54]],suit,'none',0,.58),poly('side seam highlight',[[.39,.47],[.51,.42],[.59,.43],[.54,.48],[.44,.49]],suitLight),d.blob('extended arm',[[.56,.44],[.65,.47],[.74,.45],[.77,.48],[.73,.52],[.64,.53],[.56,.50]],suitLight,'none',0,.45),oval('gloved hand',.77,.48,.018,.015,'#a9bac5')],phrase);
  const tankPhrase=subjectAnchor(/\b(?:tank|their back)\b|ট্যাঙ্ক|পিঠে|टैंक|पीठ/iu)||phrase;
  add('diver breathing cylinder',[d.blob('pressurized cylinder silhouette',[[.34,.35],[.38,.30],[.52,.31],[.60,.36],[.57,.40],[.42,.40],[.34,.38]],'#a3b2af','none',0,.7),line('cylinder light streak',[[.38,.33],[.50,.34],[.55,.36]],'#e2e7d8',.006),poly('cylinder retaining harness',[[.43,.31],[.455,.31],[.46,.40],[.44,.41]],'#334e5d'),poly('valve neck',[[.59,.355],[.625,.365],[.63,.388],[.59,.385]],'#829c9d'),line('regulator hose',[[.62,.38],[.63,.40],[.66,.43],[.68,.44]],'#b5c8ca',.005)],tankPhrase);
  add('diver head mask and regulator',[oval('hooded head',.64,.40,.047,.058,suit),d.blob('face mask',[[.63,.37],[.68,.36],[.71,.39],[.70,.43],[.64,.435],[.62,.42]],mask,'#c7e5e9',.004,.6),oval('regulator breathing mouthpiece',.697,.445,.016,.014,'#bbc8bd'),line('mask harness',[[.64,.37],[.62,.39],[.60,.40]],'#a7b7c0',.005)],phrase);
 }else if(beat.kind==='titanic'){
  const phrase=subjectAnchor(/\b(?:titanic|shipwreck)\b|টাইটানিক|জাহাজের ধ্বংসাবশেষ|टाइटैनिक|जहाज का मलबा/iu);
  add('Titanic shipwreck',[d.blob('damaged hull resting on sediment',[[.13,.64],[.28,.61],[.41,.60],[.61,.57],[.79,.48],[.82,.53],[.79,.62],[.74,.71],[.61,.77],[.34,.78],[.19,.72]],'#3c4f55','none',0,.42),poly('exposed weathered bow plates',[[.61,.57],[.79,.48],[.82,.53],[.74,.71],[.61,.77]],'#655b50'),poly('deep hull shadow',[[.13,.64],[.19,.72],[.34,.78],[.61,.77],[.74,.71],[.55,.73],[.31,.72]],'#223540'),line('rust seam',[[.26,.66],[.48,.67],[.70,.63]],'#926f59',.005),...Array.from({length:7},(_,i)=>oval('dark porthole '+i,.29+i*.047,.64-i*.004,.006,.010,'#112334'))],phrase);
  add('Titanic wreck superstructure',[poly('collapsed deck section',[[.28,.61],[.30,.54],[.41,.53],[.47,.59],[.55,.57],[.61,.57],[.61,.61]],'#69736e'),poly('damaged roof remains',[[.33,.54],[.35,.48],[.49,.50],[.53,.56],[.41,.53]],'#7d7b72'),poly('collapsed stern detail',[[.20,.63],[.22,.57],[.29,.56],[.30,.61]],'#454f50'),line('broken railings',[[.47,.54],[.50,.50],[.56,.52],[.58,.56]],'#9d917e',.004),line('forward rail line',[[.62,.57],[.66,.53],[.73,.51]],'#899688',.003)],phrase);
 }else if(beat.kind==='snailfish'){
  const phrase=subjectAnchor(/\b(?:snailfish|deepest fish|you)\b|স্নেইলফিশ|গভীরতম মাছ|स्नेलफिश|सबसे गहरी मछली/iu);
  add('pale snailfish',[d.blob('soft tapering body',[ [.23,.45],[.29,.35],[.43,.32],[.55,.38],[.66,.44],[.79,.46],[.89,.40],[.87,.51],[.78,.55],[.67,.53],[.52,.59],[.36,.58],[.26,.54] ],'#cbd1c8','none',0,.65),d.blob('lower translucent tissue',[[.27,.50],[.43,.53],[.57,.53],[.66,.49],[.77,.50],[.67,.55],[.52,.59],[.36,.58]],'#879da0','none',0,.58),oval('small eye',.31,.41,.011,.016,'#344e59'),line('small mouth',[[.23,.46],[.27,.48],[.31,.47]],'#71898c',.003)],phrase);
  add('snailfish translucent swimming fins',[alpha(d.blob('soft dorsal fin',[[.41,.34],[.48,.27],[.59,.35],[.67,.43],[.54,.38]],'#aac4c3','none',0,.65),.85),alpha(d.blob('rounded pectoral fin',[[.42,.46],[.48,.52],[.52,.59],[.46,.61],[.41,.57]],'#98b8b8','none',0,.7),.85),line('subtle fin structure',[[.44,.49],[.47,.55],[.48,.59]],'#d9e3d9',.003)],phrase);
 }else if(beat.kind==='submarine'){
  const phrase=subjectAnchor(/\bsubmarine\b|সাবমেরিন|पनडुब्बी/iu);
  const scale=beat.analogyCan?.70:1,origin=beat.analogyCan?.02:0;
  const q=(x:number,y:number):Pt=>[origin+x*scale,y];
  const hullPts:Pt[]=[[.14,.43],[.22,.35],[.42,.32],[.66,.34],[.78,.39],[.85,.47],[.78,.55],[.64,.59],[.40,.59],[.22,.54]];
  add('submarine pressure hull',[d.blob('elongated pressure vessel',hullPts.map(p=>q(...p)),'#879aa3','none',0,.55),d.blob('submerged hull shadow',[[.14,.46],[.29,.48],[.49,.50],[.68,.47],[.85,.47],[.78,.55],[.64,.59],[.40,.59],[.22,.54]].map(p=>q(...p as Pt)),'#3f5665','none',0,.5),line('hull reflection',[[.25,.38],[.43,.36],[.63,.38],[.76,.42]].map(p=>q(...p as Pt)),'#c5d2d1',.006)],phrase);
  add('submarine sail and stabilizers',[poly('conning tower',[[.36,.33],[.37,.22],[.48,.21],[.52,.33]].map(p=>q(...p as Pt)),'#607888'),line('periscope',[[.45,.22],[.45,.15],[.49,.15]].map(p=>q(...p as Pt)),'#a0b5b8',.009),poly('stern stabilizer upper',[[.75,.40],[.85,.27],[.88,.30],[.84,.47]].map(p=>q(...p as Pt)),'#617a86'),poly('stern stabilizer lower',[[.76,.53],[.86,.63],[.88,.60],[.84,.47]].map(p=>q(...p as Pt)),'#546d7b'),line('stern screw shaft',[[.85,.47],[.91,.47]].map(p=>q(...p as Pt)),'#a5b4b3',.006),oval('screw blade',q(.90,0)[0],.47,.012,.047,'#738b92')],phrase);
 }else if(beat.kind==='glowfish'){
  const phrase=subjectAnchor(/\b(?:own light|bioluminescen\w*|light)\b|নিজের আলো|জৈব আলো|अपनी रोशनी|जैव प्रकाश/iu);
  add('bioluminescent sea creature',[d.blob('swimming organism silhouette',[[.31,.41],[.39,.30],[.50,.33],[.62,.44],[.73,.47],[.82,.38],[.82,.57],[.73,.52],[.62,.55],[.48,.61],[.36,.57],[.30,.49]],'#4a8294','none',0,.62),d.blob('ventral body shading',[[.31,.49],[.45,.52],[.62,.48],[.73,.47],[.82,.57],[.73,.52],[.62,.55],[.48,.61],[.36,.57]],'#214b65','none',0,.55),oval('small eye',.36,.41,.015,.02,'#d8e7df'),oval('pupil',.36,.41,.006,.008,'#213d50')],phrase);
  add('visible luminous organs',Array.from({length:5},(_,i)=>oval('light emitting organ '+i,.41+i*.045,.51-i*.006,.011,.015,'#a2f7e3')),phrase,'action');
 }
 const parentNames:Partial<Record<OceanBeat['kind'],string>>={diver:'diver suit and arm',titanic:'Titanic shipwreck',submarine:'submarine pressure hull',snailfish:'pale snailfish',glowfish:'bioluminescent sea creature'};
 const name=parentNames[beat.kind],parent=name?out.find(e=>e.label==='PulseCut ocean · '+name):undefined;
 if(parent){return out.map(e=>e.id===parent.id?e:{...e,layerLink:makeLink(parent)});}
 return out;
}
