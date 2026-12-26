import type {CanvasElement} from '../types/studio';
import {D,type Pt} from './sentenceDraw';
import {naturalLayerGraphic} from './vectorNaturalLandscape';
import type {VectorPath} from './vectorForge';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import type {OceanBeat} from './oceanDepthDirector';
import type {OceanDocumentaryShotKind} from './oceanDocumentaryShots';
export type SemanticRole='subject'|'context'|'evidence'|'action'|'continuation';
export type SemanticVisualAnchor={sourceText:string;role:SemanticRole};
export type SourceLayer=CanvasElement&{semanticVisualAnchor?:SemanticVisualAnchor};
export function bindVisual(e:CanvasElement,sourceText:string,role:SemanticRole):SourceLayer{
 return {...e,semanticVisualAnchor:{sourceText,role}};
}
const d=D.absolute();
const alpha=(p:VectorPath,value:number):VectorPath=>({...p,appearance:{...p.appearance,opacity:value}});
const shade=(a:string,b:string,k:number)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
const line=(n:string,pts:Pt[],c:string,w=.004)=>d.line(n,pts,c,w);
/** Background/environment geometry follows the subject's physical setting.
 * Each plane is separately editable and independently transforms. No image
 * plate is baked together with the hero subject. Context may be inferred
 * solely from the established ocean journey, and is never a claimed cue word. */
export function oceanSceneContext(sceneId:string,beat:OceanBeat,index:number,zStart:number,protectedBackground=false,shot?:OceanDocumentaryShotKind):SourceLayer[]{
 const out:SourceLayer[]=[];
 const depth=beat.depthM,shallow=depth<200,lit=depth<1000;
 const comparison=beat.kind==='mars-comparison'||beat.kind==='pressure'&&beat.pressureAnalogy!==false;
 const cutaway=beat.kind==='everest'||beat.kind==='depth';
 const geology=beat.kind==='titanic'||!shot&&(beat.kind==='trench'||beat.kind==='abyss');
 const sky=depth===0;
 const ink=depth<200?'#82ceeb':depth<1000?'#4383a1':'#45748c';
 const dim=depth<200?'#155b77':depth<1000?'#13364e':'#071727';
 const add=(name:string,paths:VectorPath[],role:SemanticRole='context',sourceText='')=>{
  if(!paths.length)return;
  const id=sceneId+'-ocean-context-'+out.length;
  const {graphic,slot}=naturalLayerGraphic({role:'land',id:'ocean-context-'+out.length,name,paths:paths.map((path,i)=>({...path,pathId:'part-'+i})),depth:out.length});
  const element:CanvasElement={id,type:'image',label:'PulseCut ocean · '+name,...slot,color:'#dce5ec',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:zStart+out.length,diagram:true,diagramFit:'fill',vectorGraphic:graphic,imageUrl:pulseNormalizedVectorDataUrl(graphic),loopAnimation:'none',fullBleed:false};
  out.push(bindVisual(element,sourceText,role));
 };
 if(!protectedBackground){
  // True projected water/sky separation on surface comparison, not a second
  // boxed illustration. Open-water scenes never invent a bottom at a
  // measured depth; only explicitly geological beats define one.
  if(sky&&cutaway){
   const skyPlane=d.rect('atmosphere',0,0,1,.22,0,'#93cbdc');skyPlane.gradient={kind:'linear',angle:90,stops:[{offset:0,color:'#d5eef1'},{offset:1,color:'#7ebbd0'}]};
   add('surface atmosphere',[skyPlane,d.blob('distant horizon haze',[[0,.17],[.21,.12],[.43,.17],[.64,.10],[1,.18],[1,.22],[0,.22]],'#8fbac5','none',0,.4)]);
   add('ocean surface boundary',[d.blob('surface current band',[[0,.20],[.16,.19],[.32,.207],[.49,.197],[.65,.215],[.81,.19],[1,.205],[1,.244],[0,.244]],'#5da4bd','none',0,.5),line('surface reflection',[[0,.218],[.16,.209],[.32,.225],[.49,.215],[.65,.231],[.81,.211],[1,.224]],'#c5e6eb',.005)]);
  }
  if(lit&&!comparison){
   const start=sky&&cutaway?.24:0;
   const strength=shallow?.26:.12;
   add('depth-limited sun shafts',[
    alpha(d.poly('oblique incident light',[[.04,start],[.15,start],[.37,.53],[.25,.54]],ink),strength),
    alpha(d.poly('attenuating light beam',[[.27,start],[.33,start],[.55,.65],[.43,.59]],ink),strength*.7),
    alpha(d.poly('diffuse water light',[[.65,start],[.73,start],[.89,.42],[.78,.46]],ink),strength*.65)
   ]);
  }
  if(!comparison){
   // Water volume is not a black screen. Fine suspended matter is subtle,
   // not a school of invented fish, and changes with depth and shot framing.
   const pts:Pt[]=[[.09,.36],[.16,.57],[.22,.30],[.31,.77],[.40,.19],[.51,.64],[.64,.32],[.72,.73],[.84,.39],[.94,.60]];
   const shift=(index%3-1)*.022;
   add('suspended water particles',pts.map(([x,y],i)=>alpha(d.ellipse('suspended particulate '+i,Math.max(.02,Math.min(.98,x+shift)),y,(i%3+1)*.0018,(i%3+1)*.0018,ink),lit?.45:.26)));
  }
  if(geology){
   const trench=beat.kind==='trench'||beat.kind==='abyss';
   if(trench){
    const color=shade(dim,'#294858',.6),near=shade(color,'#081320',.32);
    add('distant descending rock ridges',[d.blob('far left relief',[[0,.15],[.10,.32],[.18,.27],[.32,.66],[.42,.84],[0,.91]],color,'none',0,.52),d.blob('far right relief',[[1,.12],[.90,.35],[.84,.29],[.73,.57],[.61,.86],[1,.90]],shade(color,'#42637a',.18),'none',0,.5)]);
    add('near left rock face',[d.poly('left near ridge',[[0,.38],[.12,.45],[.20,.65],[.33,.83],[.42,.96],[0,1]],near),d.poly('left rock facet',[[0,.38],[.12,.45],[.20,.65],[.04,.60]],color),line('layered relief',[[.01,.67],[.17,.70],[.25,.83]],shade(near,ink,.44),.003)]);
    add('near right rock face',[d.poly('right near ridge',[[1,.29],[.88,.41],[.78,.67],[.68,.83],[.58,.96],[1,1]],near),d.poly('right rock facet',[[1,.29],[.88,.41],[.78,.67],[.94,.55]],color),line('layered relief',[[.99,.62],[.85,.67],[.74,.82]],shade(near,ink,.4),.003)]);
   }else{
    add('distant ocean-floor relief',[d.blob('far sediment bank',[[0,.68],[.18,.62],[.37,.72],[.57,.64],[.76,.69],[1,.60],[1,.94],[0,.94]],shade(dim,'#477180',.46),'none',0,.46)]);
   }
   const y=trench?.82:.69;add('ocean floor sediment',[d.blob('continuous seafloor',[[0,y+.035],[.18,y-.02],[.36,y+.03],[.58,y-.01],[.79,y+.025],[1,y-.03],[1,1],[0,1]],shade(dim,'#315465',.69),'none',0,.42),alpha(line('sediment contours',[[.03,y+.11],[.21,y+.07],[.42,y+.12],[.63,y+.08],[.92,y+.11]],ink,.003),.45),alpha(line('near sediment contours',[[.09,.96],[.34,.93],[.62,.96],[.92,.92]],ink,.003),.3)]);
  }
  // A scientific comparison should look like a deliberate composition, not
  // unrelated watery decoration. Use unobtrusive separate visual support.
  if(comparison){
   const base=beat.kind==='mars-comparison'?'#1f3443':'#293e50';
   add('comparison visual ground',[alpha(d.blob('left ambient focus',[[.01,.13],[.28,.04],[.46,.19],[.40,.74],[.06,.78]],base,'none',0,.65),.55),alpha(d.blob('right ambient focus',[[.52,.17],[.74,.06],[.98,.14],[.96,.78],[.57,.75]],base,'none',0,.65),.55)]);
  }
 }
 // Action support depends on current subject, never a fixed object count.
 // Bubbles have a physical source at the breathing equipment, luminous ray
 // geometry at a light-emitting organism; no extra invented animals.
 if(beat.kind==='diver'){
  add('exhaled bubble trail',[[.69,.31,.018],[.71,.24,.013],[.74,.18,.010],[.72,.115,.008]].flatMap(([x,y,r],i)=>[alpha(d.ellipse('air bubble '+i,x,y,r,r,'none',ink,.003),.85),alpha(line('bubble rim',[[x-r*.45,y-r*.5],[x,y-r*.7]],'#d5edf4',.002),.75)]),'action');
 }else if(beat.kind==='glowfish'){
  add('local bioluminescent light',[
   alpha(d.ellipse('outer diffuse emission',.51,.42,.21,.14,'#58c0cb'),.12),
   alpha(d.ellipse('local emission bloom',.51,.42,.13,.085,'#8bdddd'),.11)
  ],'action');
 }else if(!shot&&(beat.kind==='trench'||beat.kind==='abyss')){
  add('descending water column',[
   alpha(line('descent path',[[.50,.20],[.50,.66]],'#b6e2e6',.004),.7),
   alpha(d.poly('descent head',[[.48,.64],[.52,.64],[.50,.685]],'#b6e2e6'),.7)
  ],'action');
 }
 return out;
}
