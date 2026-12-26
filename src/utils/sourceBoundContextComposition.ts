import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import {planPhysicalSource,physicalSourceLayers,type PhysicalSourcePlan} from './pulsePhysicalSource';
import {editorialIsNegated} from './editorialLanguage';
import {D,type Pt} from './sentenceDraw';
import {directPulseVectorGraphic} from './pulseVectorForgeProducer';
import {naturalLayerGraphic} from './vectorNaturalLandscape';
import type {VectorPath} from './vectorForge';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import {bindVisual,type SemanticRole,type SourceLayer} from './oceanSceneContext';
import {rankPhysicalRelations,type PhysicalEvidence} from './vectorPhysicalRelations';
type ContextKind='rail'|'street'|'water'|'garden';
type RolePlan={subject:string;literal:string;support:'rail'|'road'|'water'|'ground'|'air';targetX:number;targetY:number;width:number;maxHeight:number};
type ContextPlan={kind:ContextKind;setting:string;extraSetting?:string;roles:RolePlan[]};
const literal=(caption:string,rx:RegExp)=>caption.match(rx)?.[0]??'';
const train=/\btrain\b|ট্রেন|রেলগাড়ি|ट्रेन|रेलगाड़ी/iu;
const rail=/\b(?:railway|railroad|tracks?|rail station|station)\b|রেললাইন|রেলপথ|স্টেশন|रेल की पटरी|रेलवे|पटरी|स्टेशन/iu;
const bicycle=/\b(?:bicycle|bike)\b|সাইকেল|साइकिल/iu;
const street=/\b(?:street|road|cycle lane)\b|রাস্তা|সড়ক|सड़क|मार्ग/iu;
const city=/\b(?:city|urban)\b|শহর|নগর|शहर|नगर/iu;
const boat=/\b(?:boat|rowboat|ferry)\b|নৌকা|নাও|नाव|नौका/iu;
const river=/\b(?:river|lake|water)\b|নদী|হ্রদ|জল|नदी|झील|पानी/iu;
const dock=/\b(?:dock|pier|jetty|wharf)\b|ঘাট|জেটি|घाट|जेटी/iu;
const forest=/\b(?:forest|woods|woodland)\b|বন|জঙ্গল|वन|जंगल/iu;
const bee=/\bbee\b|মৌমাছি|मधुमक्खी/iu;
const flower=/\bflower\b|ফুল|फूल/iu;
const garden=/\b(?:garden|meadow)\b|বাগান|তৃণভূমি|बगीचा|बगीचे|उद्यान/iu;
const motionRelation=/\b(?:on|over|along|overhead|across|toward|towards|through|into|floats?|floating|swims?|travels?|rolls?|approaches?|flies|flying|near|beside|by|next to|reaches?|arrives?|at|in)\b|উপর|উপরে|দিকে|কাছে|পাশে|পৌঁছায়|পৌঁছেছে|চলছে|ভাসছে|উড়ে|মধ্যে|তে|पर|ऊपर|ओर|पास|बगल|पहुँचता|पहुँची|चलती|चलता|तैरती|उड़ती|में/iu;
// Negation comes from the shared language authority, figurative/exclusion
// semantics are a separate reason to abstain from a literal setting.
const figurativeOrExclusion=/\b(?:instead of|unlike|metaphor|as if|like a)\b|ছাড়া|যেন|जैसे/iu;
/** Narrow explicit subject + relationship + setting proof. Every route uses
 * the same source-role, independent geometry and hard support contract.
 * Unknown, negated, complex or ambiguous scenes stay in the existing director;
 * this does not claim universal semantic understanding. */
export function planSourceBoundContext(caption:string):ContextPlan|PhysicalSourcePlan|null{
 const physical=planPhysicalSource(caption);if(physical)return physical;
 if(!caption||caption.length>350||figurativeOrExclusion.test(caption)||editorialIsNegated(caption)||!motionRelation.test(caption)||[train,bicycle,boat,bee].filter(rx=>rx.test(caption)).length!==1)return null;
 const make=(subject:string,rx:RegExp,support:RolePlan['support'],targetX:number,targetY:number,width:number,maxHeight:number):RolePlan=>({subject,literal:literal(caption,rx),support,targetX,targetY,width,maxHeight});
 const roles:ContextPlan[]=[];
 if(train.test(caption)&&rail.test(caption))roles.push({kind:'rail',setting:literal(caption,rail),extraSetting:literal(caption,/\bstation\b|স্টেশন|स्टेशन/iu),roles:[make('train',train,'rail',.50,.73,.72,.36)]});
 if(bicycle.test(caption)&&street.test(caption))roles.push({kind:'street',setting:literal(caption,street),extraSetting:literal(caption,city),roles:[make('bicycle',bicycle,'road',.50,.76,.40,.36)]});
 if(boat.test(caption)&&(river.test(caption)||dock.test(caption)))roles.push({kind:'water',setting:literal(caption,river)||literal(caption,dock),extraSetting:literal(caption,dock)||literal(caption,forest),roles:[make('boat',boat,'water',dock.test(caption)?.38:.53,.72,.40,.34)]});
 if(bee.test(caption)&&flower.test(caption)&&garden.test(caption))roles.push({kind:'garden',setting:literal(caption,garden),roles:[make('flower',flower,'ground',.58,.83,.22,.46),make('bee',bee,'air',.40,.40,.12,.16)]});
 return roles.length===1?roles[0]:null;
}
const d=D.absolute();
const alpha=(p:VectorPath,v:number):VectorPath=>({...p,appearance:{...p.appearance,opacity:v}});
const protectedLayer=(e:CanvasElement)=>!!(e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited);
const oldAutomatic=(e:CanvasElement)=>/^(?:AssetVault · |Sentence illustration \/ |PulseCut |Director |Repo |Vector Forge \/ |Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule|Narrated |Relationship heading)/i.test(e.label);
type ContextSurface={id:string;contains:(x:number,y:number)=>boolean};
const palette={physical:'#d6dfd9',rail:'#9eb9bf',street:'#b6cad2',water:'#abd2d7',garden:'#c7e2d3'};
export function composeSourceBoundContext(s:Scene,aspect:AspectRatio,index:number):Scene|null{
 if(s.manualAdded||s.manualFields?.includes('elements')||s.elements.some(e=>!e.hidden&&e.label.startsWith('Vector Forge / Environment /')))return null;
 const plan=planSourceBoundContext(s.caption);if(!plan)return null;
 const manual=s.elements.filter(e=>protectedLayer(e)&&!e.hidden);let z=manual.length?Math.min(...manual.map(e=>e.zIndex))-100:Math.max(0,...s.elements.map(e=>e.zIndex))+1;
 const backgroundProtected=s.backgroundType==='image'||!!s.backgroundImage||s.manualFields?.some(k=>k.startsWith('background'));
 const layers:SourceLayer[]=[],surfaces:Record<string,ContextSurface>={};
 const add=(name:string,paths:VectorPath[],role:SemanticRole='context',sourceText=plan.setting)=>{
  const id=s.id+'-source-context-'+layers.length;
  const {graphic,slot}=naturalLayerGraphic({role:'land',id:'context-'+layers.length,name,paths:paths.map((p,i)=>({...p,pathId:'part-'+i})),depth:layers.length});
  layers.push(bindVisual({id,type:'image',label:'PulseCut context · '+name,...slot,color:'#e4eeee',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:z++,diagram:true,diagramFit:'fill',vectorGraphic:graphic,imageUrl:pulseNormalizedVectorDataUrl(graphic),loopAnimation:'none',fullBleed:false},sourceText,role));return id;
 };
 const kind=plan.kind;
 if(kind==='physical'){
  for(const spec of physicalSourceLayers(plan)){
   let paths=spec.paths;
   if(spec.reuse){
    const canonical=spec.reuse==='cart'?'bullock cart':spec.reuse==='earth'?'globe':'sun';
    const production=directPulseVectorGraphic({caption:canonical,durationSec:s.duration,flatStyle:true});
    if(!production||production.subject!==canonical)return null;
    // The existing native artwork owns the geometry. Select only the
    // independently authored physical object, not stock scenery/accessories.
    const use=spec.reuse==='cart'?/^(?:Cart \/ (?:wooden bed|side rail|rail top bar|axle|pulling shaft)$|Wheel \/)/i
      :spec.reuse==='earth'?/^(?:Globe$|Globe \/ (?:continent|ice cap|highlight))/i
      :/^Sun disc \//i;
    paths=production.graphic.paths.filter(p=>use.test(p.name));
   }
   if(!paths?.length)return null;
   add(spec.name,paths,spec.role,spec.sourceText);
   if(spec.placement){
    const e=layers.at(-1)!;
    const ratio=e.width/e.height,a=aspect==='9:16'?9/16:aspect==='1:1'?1:aspect==='4:5'?4/5:16/9;
    const width=Math.min(spec.placement.width,spec.placement.height*ratio/a),height=width*a/ratio;
    const bottom=(spec.name==='ball' ? .68 : spec.name==='cart' ? .75 : plan.subject==='rock'&&plan.ground&&!plan.force&&!plan.action ? .75 : spec.placement.y+height/2);
    e.x=(spec.placement.x-width/2)*100;e.y=(bottom-height)*100;e.width=width*100;e.height=height*100;
   }
  }
  const old=s.elements.map(e=>!protectedLayer(e)&&oldAutomatic(e)&&!['data','comparison','map'].some(x=>e.label.toLowerCase().includes(x))?{...e,hidden:true}:e);
  return {...s,...(!backgroundProtected?{backgroundType:'solid' as const,backgroundColor:plan.subject==='earth-sun'||plan.subject==='moon'?'#16283c':plan.subject==='dry-river'?'#bca27c':'#d6dfd9'}:{}),elements:[...old,...layers]};
 }
 if(kind==='rail'||kind==='street'){
  if(plan.extraSetting){
   const buildingPaths:VectorPath[]=[];const buildings=kind==='rail'?[[.06,.27,.38,.34],[.53,.33,.39,.27]]:[[.05,.24,.17,.38],[.24,.19,.20,.43],[.50,.31,.18,.31],[.72,.16,.23,.46]];
   // Explicit station/city, architectural masses at a consistent horizon.
   buildings.forEach(([x,y,w,h],i)=>{
    buildingPaths.push(d.rect('wall '+i,x,y,w,h,0,i%2?'#76979f':'#8da8af'),d.poly('lit roof '+i,[[x-.01,y],[x+w*.5,y-.045],[x+w+.01,y],[x+w,y+.02],[x,y+.02]],'#4b7381'));
    for(let a=0;a<(kind==='rail'?3:2);a++)for(let b=0;b<2;b++)buildingPaths.push(d.rect('window '+i+'-'+a+'-'+b,x+w*(.14+a*.25),y+h*(.20+b*.32),w*.13,h*.18,.002,'#dce3da'));
   });
   add(kind==='rail'?'railway station buildings':'city street architecture',buildingPaths,'context',plan.extraSetting);
  }else add('distant horizon ground',[d.blob('distant relief',[[0,.61],[.24,.51],[.46,.57],[.72,.50],[1,.57],[1,.75],[0,.75]],'#91aaa8','none',0,.4)]);
  add(kind==='rail'?'station-side ground':'sidewalk',[d.poly('support plane',[[0,.61],[1,.61],[1,.70],[0,.70]],'#a5b1a8'),d.line('paving edge',[[0,.68],[1,.68]],'#e1e4d7',.005)]);
  if(kind==='rail'){
   const railId=add('railway ballast and track',[d.poly('ballast',[[0,.69],[1,.69],[1,.92],[0,.92]],'#7d827d'),...Array.from({length:12},(_,i)=>d.poly('sleeper '+i,[[i*.09,.70],[i*.09+.028,.70],[i*.09+.044,.85],[i*.09+.016,.85]],'#4a5960')),d.line('near load-bearing rail',[[0,.73],[1,.73]],'#b6c5c5',.009),d.line('far rail',[[0,.82],[1,.82]],'#9faeb0',.008)]);
   surfaces.rail={id:railId,contains:(x,y)=>x>=0&&x<=1&&Math.abs(y-.73)<=.009};
  }else{
   const roadId=add('street road surface',[d.poly('asphalt',[[0,.70],[1,.70],[1,.95],[0,.95]],'#56646b'),d.line('front curb',[[0,.93],[1,.93]],'#adc1c0',.005),...Array.from({length:6},(_,i)=>d.line('lane marker '+i,[[i*.18+.025,.86],[i*.18+.10,.86]],'#d7dfd9',.006))]);
   surfaces.road={id:roadId,contains:(x,y)=>x>=0&&x<=1&&y>=.70&&y<=.95};
  }
 }else if(kind==='water'){
  const hasDock=!!plan.extraSetting&&dock.test(plan.extraSetting);
  if(plan.extraSetting&&!hasDock){
   const forest:VectorPath[]=[];for(let i=0;i<7;i++){const x=.05+i*.145,h=.18+(i%3)*.045;forest.push(...d.pine('far bank tree '+i,x,.51,h,'#4a746d','#83a49b'));}
   add('forested far bank',forest,'context',plan.extraSetting);
  }
  if(!hasDock||river.test(plan.setting))add('far riverbank',[d.blob('bank',[[0,.45],[.18,.42],[.37,.50],[.58,.44],[.78,.48],[1,.41],[1,.57],[0,.57]],'#7b9c83','none',0,.48),d.line('shore contour',[[0,.52],[.25,.53],[.49,.54],[.76,.52],[1,.51]],'#abbfa7',.004)]);
  const waterId=add(hasDock&&!river.test(plan.setting)?'dock water surface':'river water surface',[d.blob('water plane',[[0,.53],[.25,.51],[.50,.56],[.78,.51],[1,.52],[1,1],[0,1]],'#51949e','none',0,.5),...d.reflection('current',.53,.80,.30,'#a4d6d5',7,index+1)]);
  surfaces.water={id:waterId,contains:(x,y)=>x>.025&&x<.975&&y>.58&&y<.97};
  if(hasDock){
   // Existing diagram primitives; the named dock is an independently
   // editable environmental object, not part of a floating boat icon.
   const parts=[d.poly('dock deck',[[.68,.58],[.98,.54],[.98,.69],[.69,.74]],'#9b8270'),
     d.poly('dock fascia',[[.69,.74],[.98,.69],[.98,.74],[.69,.79]],'#685548')];
   for(let i=0;i<4;i++){
    const x=.70+i*.085,y=.72-i*.015;
    parts.push(d.line('dock plank '+i,[[x,.59-i*.012],[x,y]],'#ceb6a0',.004),
      d.rect('dock support post '+i,x,y,.022,.13,.002,'#584b43'));
   }
   add('dock structure',parts,'context',plan.extraSetting);
  }

 }else{
  add('garden foliage depth',[d.blob('distant leaf canopy',[[0,.45],[.12,.32],[.25,.44],[.37,.30],[.53,.47],[.68,.35],[.84,.43],[1,.32],[1,.71],[0,.71]],'#91b9a4','none',0,.55)]);
  const gardenId=add('garden ground',[d.blob('ground and grass support',[[0,.75],[.17,.73],[.35,.77],[.58,.74],[.78,.77],[1,.75],[1,1],[0,1]],'#739d80','none',0,.52),...d.reedClump('low grass',.13,.86,.10,'#709576','#a4bd98',2,5)]);
  surfaces.ground={id:gardenId,contains:(x,y)=>x>.04&&x<.96&&y>=.78&&y<=.95};
  surfaces.air={id:'established-garden-air',contains:(x,y)=>x>.04&&x<.96&&y>.1&&y<.72};
 }
 for(const role of plan.roles){
  const production=directPulseVectorGraphic({caption:role.subject,durationSec:s.duration,flatStyle:true});
  if(!production||production.subject!==role.subject)return null;
  const id=s.id+'-source-object-'+layers.length;
  // Do not carry the stock icon’s baked setting, cartoon face, duplicate
  // support plane or unrelated birds into a physically composited scene.
  const objectPaths=production.graphic.paths.filter(p=>!/^Ground shadow$/i.test(p.name)&&!(
    role.subject==='train'&&/^Track \//i.test(p.name)||
    role.subject==='boat'&&/^(?:Water \/|Sail \/ bird|Hull \/ wave line)/i.test(p.name)||
    role.subject==='bee'&&/^(?:Meadow \/|Head \/ smile|Head \/ cheek blush)/i.test(p.name)||
    role.subject==='flower'&&/^(?:Accent \/ eye|Head \/ eye|Accent \/ smile)/i.test(p.name)
  ));
  const {graphic,slot}=naturalLayerGraphic({role:'land',name:role.subject,id:'object-'+layers.length,paths:objectPaths.map((p,i)=>({...p,pathId:'part-'+i})),depth:layers.length});
  const a=aspect==='9:16'?9/16:aspect==='1:1'?1:aspect==='4:5'?4/5:16/9;
  const ratio=slot.width/slot.height;
  // A landscape-derived 40% slot leaves bicycle/boat illegibly small
  // in the narrow portrait stage. Increase only these isolated actors,
  // preserve the physical aspect and existing contact plane, and leave
  // room for the explicit dock (its edge starts at 67%).
  const portrait=aspect==='9:16';
  const preferredWidth=portrait&&role.subject==='bicycle'?.58:portrait&&role.subject==='boat'?.55:role.width;
  const maxHeight=portrait&&role.subject==='boat'?Math.max(role.maxHeight,.36):role.maxHeight;
  const width=Math.min(preferredWidth,maxHeight*ratio/a),height=width*a/ratio;
  const xx=role.targetX-width/2,yy=role.targetY-height;
  const support=surfaces[role.support];if(!support)return null;
  const f=Array.from({length:17},(_,i)=>xx+width*(.10+.80*i/16));
  const contact=f.filter(x=>support.contains(x,role.targetY)).length/f.length;
  const evidence:PhysicalEvidence={subject:id,targets:[support.id],kind:role.support==='water'?'on-water':role.support==='air'?'inside':'supported-by',features:[contact,1,1,1,1,1]};
  if(!rankPhysicalRelations([{value:null,evidence}])||xx<.02||yy<.02||xx+width>.98||role.targetY>.94)return null;
  layers.push(bindVisual({id,type:'image',label:'PulseCut context · '+role.subject,x:xx*100,y:yy*100,width:width*100,height:height*100,zIndex:z++,color:'#edf2ec',fontSize:16,opacity:1,animation:'none',delay:0,loopAnimation:'none',diagram:true,diagramFit:'fill',vectorGraphic:graphic,imageUrl:pulseNormalizedVectorDataUrl(graphic),fullBleed:false},role.literal,'subject'));
 }
 const old=s.elements.map(e=>!protectedLayer(e)&&oldAutomatic(e)&&!['data','comparison','map'].some(x=>e.label.toLowerCase().includes(x))?{...e,hidden:true}:e);
 return {...s,...(!backgroundProtected?{backgroundType:'gradient' as const,backgroundColor:palette[kind],backgroundGradient:'linear-gradient(180deg, #dce9e7 0%, '+palette[kind]+' 100%)'}:{}),elements:[...old,...layers]};
}
