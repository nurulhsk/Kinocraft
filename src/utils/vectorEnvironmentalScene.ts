import type {CanvasElement} from '../types/studio';
import {generatedArtworkFootprint} from './vectorComposition';
import {planNaturalLandscape,naturalLayerGraphic,type NaturalFidelity,type NaturalRole} from './vectorNaturalLandscape';
import {vectorDataUrl,validateVectorGraphic,type VectorGraphic,type VectorNode,type VectorPath} from './vectorForge';

/**
 * Environmental scene is a list of real editable assets, not a single artwork
 * with background baked in. The sole sky plane is independent. Terrain,
 * waterways, every structure and each vegetation instance have transparent
 * local vector artwork + individual preview coordinates and stable identity.
 */
type LegacyKind='sky'|'land'|'river'|'canal'|'house'|'tree'|'plant';
type EnvironmentKind=LegacyKind|NaturalRole;
type Slot={x:number;y:number;width:number;height:number};
export type EnvironmentAsset={id:string;kind:EnvironmentKind;ordinal:number;slot:Slot;depth:number;graphic:VectorGraphic;fit?:'fill'};
export type EnvironmentalScenePlan={assets:EnvironmentAsset[];expected:Partial<Record<EnvironmentKind,number>>;issues:string[];fidelity?:NaturalFidelity};
type Point=[number,number];
const n=(x:number,y:number,inn?:Point,out?:Point):VectorNode=>({x,y,...(inn?{in:inn}:{}),...(out?{out}: {})});
const polygon=(points:Point[])=>points.map(([x,y])=>n(x,y));
const rect=(x:number,y:number,w:number,h:number)=>polygon([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
const ellipse=(x:number,y:number,rx:number,ry:number)=>{const k=.55228475;return [
 n(x+rx,y,[x+rx,y-k*ry],[x+rx,y+k*ry]),n(x,y+ry,[x+k*rx,y+ry],[x-k*rx,y+ry]),
 n(x-rx,y,[x-rx,y+k*ry],[x-rx,y-k*ry]),n(x,y-ry,[x-k*rx,y-ry],[x+k*rx,y-ry])]};
const p=(name:string,nodes:VectorNode[],fill:string):VectorPath=>({name,nodes,closed:true,fill,stroke:'none',width:0});
const line=(name:string,nodes:VectorNode[],stroke:string,width:number):VectorPath=>({name,nodes,closed:false,fill:'none',stroke,width,strokeStyle:{cap:'round',join:'round'}});
const CASES:Record<Exclude<LegacyKind,'sky'>,RegExp>={
 land:/\b(ground|land|fields?|terrain|farmland|hills?|meadow)\b|জমি|মাঠ|ভূমি|खेत|मैदान|भूमि/iu,
 river:/\b(river|rivers|stream|streams)\b|নদী|नदी/iu,
 canal:/\b(canal|canals|irrigation ditch)\b|খাল|নালা|नहर/iu,
 house:/\b(house|houses|cottage|cottages|huts?|homes?)\b|বাড়ি|ঘর|मकान|झोपड़ी|घर/iu,
 tree:/\b(tree|trees|grove|orchard|woodland)\b|গাছ|বৃক্ষ|पेड़|वृक्ष/iu,
 plant:/\b(plants?|shrubs?|bush(?:es)?|reeds?|grasses?)\b|গাছপালা|ঝোপ|ঘাস|पौधे|पौधा|झाड़ी|घास/iu,
};
const sceneSetting=/\b(village|rural|countryside|landscape|riverbank|pastoral|farm scene|environment|scenery)\b|গ্রাম|গ্রাম্য|প্রকৃতি|পল্লী|गाँव|गांव|ग्रामीण|परिदृश्य/iu;
const countWord:Record<string,number>={one:1,two:2,three:3,four:4,five:5,'এক':1,'দুই':2,'তিন':3,'চার':4,'পাঁচ':5,'एक':1,'दो':2,'तीन':3,'चार':4,'पांच':5};
function requestedCount(caption:string,kind:Exclude<LegacyKind,'sky'>):number{
 const matches=[...caption.matchAll(new RegExp(CASES[kind].source,'giu'))];
 if(!matches.length)return 0;
 const count=matches.map(m=>{
   const before=caption.slice(Math.max(0,(m.index??0)-32),m.index??0);
   const words=before.trim().split(/\s+/).slice(-3).reverse();
   for(const raw of words){
     if(/[,;.!?।]/u.test(raw))break;
     const text=raw.toLowerCase().replace(/[০-৯०-९]/gu,ch=>String(ch.charCodeAt(0)-(ch.charCodeAt(0)>=0x09e6?0x09e6:0x0966)));
     if(countWord[text])return countWord[text];
     if(/^\d+$/.test(text))return Math.min(100,Math.max(1,Number(text)));
     // Do not steal a preceding object's count across words or conjunctions.
     if(!/^(?:green|large|small|tall|short|old|new|red|blue|বড়|ছোট|সবুজ|बड़ा|छोटा|हरा)$/iu.test(text))break;
   }
   return kind==='tree'&&/trees|grove|orchard|গাছপালা/i.test(m[0])?3:kind==='house'&&/houses|cottages|huts|homes/i.test(m[0])?2:kind==='plant'&&/plants|shrubs|bushes|grasses|reeds/i.test(m[0])?3:1;
 });
 return count.reduce((a,b)=>a+b,0);
}
type SceneColors={sky:string;land:string;distant:string;bank:string;water:string;waterDark:string;waterLight:string;leaf:string;leafShade:string;leafLight:string;trunk:string;roof:string;roofDark:string;wall:string;wallShade:string;window:string};
const PALETTES:Record<string,SceneColors>={
 day:{sky:'#dce8d6',land:'#729b7d',distant:'#acc4a4',bank:'#527f6d',water:'#73b6b3',waterDark:'#3d8f96',waterLight:'#c6e0cc',leaf:'#4c826a',leafShade:'#376b5c',leafLight:'#8bb18a',trunk:'#8e7358',roof:'#a85c4f',roofDark:'#764c47',wall:'#e7c6a0',wallShade:'#c49d7c',window:'#425f65'},
 dusk:{sky:'#edc2a5',land:'#567e78',distant:'#a2aea1',bank:'#43665f',water:'#549ba0',waterDark:'#347985',waterLight:'#d1ccb1',leaf:'#386c64',leafShade:'#2e5554',leafLight:'#79a28a',trunk:'#755e55',roof:'#af594f',roofDark:'#70454a',wall:'#e9bf91',wallShade:'#b58a71',window:'#f6d78b'},
 night:{sky:'#334c66',land:'#3b655f',distant:'#567981',bank:'#244c4e',water:'#357a8b',waterDark:'#245567',waterLight:'#8badad',leaf:'#32605b',leafShade:'#25494c',leafLight:'#668f7c',trunk:'#625555',roof:'#84504f',roofDark:'#553d4c',wall:'#b89983',wallShade:'#8d796e',window:'#edbf79'},
};
function palette(caption:string):SceneColors{
 return /\b(night|moonlight|midnight)\b|রাত|रात/iu.test(caption)?PALETTES.night:/\b(sunset|dusk|evening|twilight)\b|সূর্যাস্ত|সন্ধ্যা|शाम|सूर्यास्त/iu.test(caption)?PALETTES.dusk:PALETTES.day;
}
function ground(c:SceneColors):VectorPath[]{
 return [
 p('rolling distant slope',[n(0,168,undefined,[145,76]),n(295,94,[190,78],[399,124]),n(564,53,[456,83],[727,23]),n(1000,154,[870,54]),n(1000,1000),n(0,1000)],c.distant),
 p('main earth bank',[n(0,275,undefined,[133,175]),n(320,220,[200,232],[425,220]),n(590,162,[484,204],[760,125]),n(1000,280,[880,201]),n(1000,1000),n(0,1000)],c.land),
 p('near grassy bank',[n(0,695,undefined,[155,561]),n(350,654,[240,634],[491,695]),n(775,568,[619,624],[862,537]),n(1000,666,[958,588]),n(1000,1000),n(0,1000)],c.bank),
 line('distant field contour',[n(27,375,undefined,[156,322]),n(268,317,[143,320]),n(369,337)],c.leafLight,6),
 line('near field contour',[n(620,729,undefined,[740,700]),n(955,716,[848,691])],c.leafLight,8),
 ];
}
function water(c:SceneColors,canal:boolean):VectorPath[]{
 if(canal)return [
  p('straight irrigation water',polygon([[432,0],[558,0],[923,1000],[50,1000]]),c.water),
  p('left bank tint',polygon([[432,0],[449,0],[116,1000],[50,1000]]),c.waterDark),
  p('right bank tint',polygon([[542,0],[558,0],[923,1000],[857,1000]]),c.waterDark),
  line('long reflection',[n(482,163),n(371,648),n(325,920)],c.waterLight,9),
  line('second reflection',[n(555,308),n(680,892)],c.waterLight,7),
 ];
 return [
  p('curved water channel',[n(441,0,undefined,[394,103]),n(536,183,[444,113],[682,288]),n(704,415,[700,334],[704,593]),n(457,638,[605,576],[325,723]),n(142,1000,[219,820]),n(863,1000,undefined,[988,871]),n(966,702,[985,801],[950,554]),n(813,408,[845,450],[765,287]),n(594,0,[633,111])],c.water),
  p('shaded river bend',[n(594,0,[594,0],[633,111]),n(813,408,[765,287],[845,450]),n(966,702,[950,554],[985,801]),n(863,1000,[988,871]),n(748,1000,undefined,[857,823]),n(858,699,[887,764],[861,575]),n(735,410,[795,545],[704,272])],c.waterDark),
  line('upper reflected current',[n(511,110,undefined,[523,149]),n(610,231,[550,204])],c.waterLight,8),
  line('middle reflected current',[n(632,381,undefined,[665,474]),n(552,555,[616,509])],c.waterLight,12),
  line('near current 1',[n(317,798,undefined,[420,745]),n(571,721,[498,730])],c.waterLight,14),
  line('near current 2',[n(346,866,undefined,[478,811]),n(725,811,[582,800])],c.waterLight,9),
 ];
}
function house(c:SceneColors,ordinal:number):VectorPath[]{
 const a=ordinal%2===0?c.roof:'#996950';
 return [
 p('wall main',polygon([[111,390],[504,208],[887,397],[887,903],[111,903]]),c.wall),
 p('right wall shade',polygon([[695,365],[887,397],[887,903],[695,903]]),c.wallShade),
 p('left roof',polygon([[43,422],[480,99],[703,383],[662,440],[476,190],[99,456]]),a),
 p('right roof',polygon([[480,99],[957,420],[899,465],[662,440]]),c.roofDark),
 p('roof rim',polygon([[43,422],[99,456],[662,440],[899,465],[957,420],[664,400]]),c.roofDark),
 p('plinth',rect(100,895,798,33),c.wallShade),
 p('door shadow',rect(421,612,158,291),c.roofDark),
 p('door',rect(439,629,122,274),c.trunk),
 p('left window',rect(199,513,146,159),c.window),
 p('right window',rect(706,515,111,142),c.window),
 line('left pane cross vertical',[n(272,518),n(272,667)],c.wallShade,9),
 line('left pane cross horizontal',[n(204,590),n(340,590)],c.wallShade,9),
 line('right pane cross',[n(761,519),n(761,652)],c.wallShade,8),
 line('gable brace',[n(291,376),n(477,225),n(648,377)],c.wallShade,9),
 p('door handle',ellipse(541,759,10,10),c.wallShade),
 ];
}
function tree(c:SceneColors,ordinal:number):VectorPath[]{
 const side=ordinal%2===0?1:-1; const shift=ordinal%3*17;
 return [
 p('curved trunk',[n(430,976,undefined,[470,821]),n(459,640,[461,768],[448,521]),n(396,433,[418,493],[426,408]),n(480,455,[464,444],[528,542]),n(568,366,[539,463],[608,374]),n(552,598,[583,479],[546,770]),n(601,976,[575,861])],c.trunk),
 p('trunk shade',[n(520,976,undefined,[535,805]),n(511,594,[517,719],[512,491]),n(568,366,[539,463],[608,374]),n(552,598,[583,479],[546,770]),n(601,976,[575,861])],c.roofDark),
 line('left branch',[n(492,672,undefined,[484,537]),n(269+shift,393,[390,463])],c.trunk,29),
 line('right branch',[n(532,623,undefined,[576,494]),n(753-shift,375,[687,431])],c.trunk,27),
 p('canopy silhouette',[n(96,416,undefined,[50,302]),n(242,162,[102,179],[311,129]),n(447,84,[354,72],[581,59]),n(678,121,[595,88],[812,119]),n(894,291,[887,166],[948,405]),n(778,552,[904,531],[682,599]),n(528,516,[604,579],[419,638]),n(282,538,[393,585],[144,525])],c.leaf),
 p('under canopy shade',[n(94,411,undefined,[156,391]),n(316,440,[235,421],[398,462]),n(517,406,[442,452],[632,458]),n(900,293,[811,390],[948,405]),n(778,552,[904,531],[682,599]),n(528,516,[604,579],[419,638]),n(282,538,[393,585],[144,525])],c.leafShade),
 p('upper leaf highlight',[n(218+shift,207,undefined,[295,137]),n(421,107,[344,115],[487,92]),n(567,166,[536,121],[509,183]),n(400,188,[462,159],[306,205]),n(244+shift,269,[282,241])],c.leafLight),
 line('organic crown detail',[n(322,265,undefined,[354,239]),n(429,231,[394,236]),n(483+side*24,241)],c.leafLight,14),
 ];
}
function plant(c:SceneColors,ordinal:number):VectorPath[]{
 const delta=ordinal%2*30;return [
 line('central stem',[n(499,961,undefined,[475,703]),n(513,385,[516,598]),n(519,160)],c.leafShade,25),
 p('left lower blade',[n(491,821,undefined,[164,831]),n(74+delta,446,[111,752],[253,495]),n(491,821,[375,571])],c.leaf),
 p('right upper blade',[n(510,646,undefined,[831,654]),n(927-delta,232,[844,483],[702,293]),n(510,646,[640,408])],c.leafLight),
 p('left upper blade',[n(516,526,undefined,[224,548]),n(136,118,[164,413],[346,184]),n(516,526,[424,314])],c.leafLight),
 p('right lower blade',[n(505,877,undefined,[793,893]),n(921,541,[842,792],[754,581]),n(505,877,[640,678])],c.leaf),
 p('tall blade',[n(519,215,undefined,[413,80]),n(593,30,[490,30],[681,104]),n(519,215,[600,207])],c.leaf),
 ];
}
function asset(kind:LegacyKind,ordinal:number,slot:Slot,depth:number,c:SceneColors):EnvironmentAsset{
 const paths=(kind==='sky'?[p('sky plane',rect(0,0,1000,1000),c.sky)]:kind==='land'?ground(c):kind==='river'||kind==='canal'?water(c,kind==='canal'):kind==='house'?house(c,ordinal):kind==='tree'?tree(c,ordinal):plant(c,ordinal))
  .map((path,index)=>({...path,name:kind+' '+ordinal+' / '+path.name,pathId:kind+'-'+ordinal+'-'+index}));
 const title=kind.charAt(0).toUpperCase()+kind.slice(1)+' '+ordinal;
 const graphic:VectorGraphic=validateVectorGraphic({title,paths,...(paths.length>1?{groups:[{id:'group-'+kind+'-'+ordinal,name:title,members:paths.map(p=>p.pathId!)}]}:{})});
 return {kind,ordinal,id:kind+'-'+ordinal,slot,depth,graphic};
}
/** Only deliberately environmental requests. Separate environment does not
 * silently replace a scene containing named non-environmental subjects; the
 * producer keeps those assets in their existing foreground slots. */
export function planEnvironmentalScene(caption:string):EnvironmentalScenePlan|null{
 if(!caption||caption.length>4000)return null;
 const rich=planNaturalLandscape(caption,16/9);
 if(rich){
  const expected=Object.fromEntries(rich.fidelity.expected.map(r=>[r.role,r.count]));
  const assets=rich.layers.map((l,i)=>({...naturalLayerGraphic(l),kind:l.role,id:l.id,ordinal:rich.layers.slice(0,i+1).filter(k=>k.role===l.role).length,depth:l.depth,fit:'fill' as const}));
  return {assets,expected,issues:rich.fidelity.issues,fidelity:rich.fidelity};
 }
 const expected:Partial<Record<EnvironmentKind,number>>={};
 for(const kind of Object.keys(CASES) as Array<Exclude<LegacyKind,'sky'>>){const count=requestedCount(caption,kind);if(count)expected[kind]=count;}
 // Avoid hijacking generic "a tree by the road" or a single illustration.
 if(!sceneSetting.test(caption)&&Object.keys(expected).length<3)return null;
 if(!expected.house&&!expected.tree&&!expected.river&&!expected.canal)return null;
 if(Object.keys(expected).length<2)return null;
 if(Object.entries(expected).some(([kind,count])=>kind!=='land'&&count>5))return {assets:[],expected,issues:['Explicit environmental instance count exceeds the current five-per-kind arrangement limit. No requested objects were silently dropped.']};
 expected.sky=1;expected.land=1;
 const c=palette(caption);
 const assets:EnvironmentAsset[]=[
  asset('sky',1,{x:0,y:0,width:100,height:100},0,c),
  asset('land',1,{x:0,y:36,width:100,height:64},1,c),
 ];
 const riverCount=expected.river??0,canalCount=expected.canal??0;
 for(let i=0;i<riverCount;i++)assets.push(asset('river',i+1,{x:riverCount>1?12+i*36:25,y:38,width:riverCount>1?34:58,height:62},2+i,c));
 for(let i=0;i<canalCount;i++)assets.push(asset('canal',i+1,{x:riverCount?3+i*4:30+i*15,y:40,width:riverCount?17:34,height:60},8+i,c));
 const hs=[{x:65,y:33,width:20,height:35},{x:11,y:28,width:17,height:31},{x:79,y:30,width:14,height:27},{x:21,y:29,width:13,height:25},{x:58,y:26,width:11,height:21}];
 const trees=[{x:7,y:24,width:15,height:39},{x:83,y:24,width:17,height:43},{x:60,y:24,width:11,height:30},{x:21,y:25,width:11,height:30},{x:72,y:20,width:10,height:26}];
 const plants=[{x:3,y:76,width:10,height:23},{x:87,y:73,width:12,height:26},{x:16,y:83,width:7,height:16},{x:76,y:81,width:8,height:18},{x:24,y:86,width:6,height:13}];
 for(let i=0;i<(expected.house??0);i++)assets.push(asset('house',i+1,hs[i],20+i,c));
 for(let i=0;i<(expected.tree??0);i++)assets.push(asset('tree',i+1,trees[i],30+i,c));
 for(let i=0;i<(expected.plant??0);i++)assets.push(asset('plant',i+1,plants[i],40+i,c));
 const issues=critiqueEnvironmentalScene({assets,expected,issues:[]});return {assets,expected,issues};
}
export function critiqueEnvironmentalScene(plan:EnvironmentalScenePlan):string[]{
 const issues:string[]=[],ids=new Set<string>();
 for(const [kind,count] of Object.entries(plan.expected))if(plan.assets.filter(a=>a.kind===kind).length!==count)issues.push('Missing independently editable '+kind+' instance');
 for(const a of plan.assets){
   if(ids.has(a.id)||!a.graphic.paths.length||a.graphic.paths.some(p=>!p.pathId))issues.push('Missing unique editable asset/path identity');ids.add(a.id);
   if(![a.slot.x,a.slot.y,a.slot.width,a.slot.height].every(Number.isFinite)||a.slot.x<0||a.slot.y<0||a.slot.width<=0||a.slot.height<=0||a.slot.x+a.slot.width>100||a.slot.y+a.slot.height>100)issues.push('Asset outside scene coordinates');
   if(a.kind!=='sky'&&a.kind!=='land'&&a.graphic.paths.some(p=>p.closed&&p.fill!=='none'&&Math.min(...p.nodes.map(n=>n.x))<=2&&Math.min(...p.nodes.map(n=>n.y))<=2&&Math.max(...p.nodes.map(n=>n.x))>=998&&Math.max(...p.nodes.map(n=>n.y))>=998))issues.push('Opaque full-asset plate');
   const footprint=generatedArtworkFootprint(a.graphic);
   if(!footprint||Math.max(footprint.maxX-footprint.minX,footprint.maxY-footprint.minY)<18)
     issues.push('Object has no meaningful visible geometry');
   if(!plan.fidelity&&a.kind!=='sky'&&a.graphic.paths.filter(path=>generatedArtworkFootprint({title:a.graphic.title,paths:[path]})).length<3)
     issues.push('Object has inadequate editable geometry');
 }
 if(plan.assets.filter(a=>a.kind==='sky').length!==1)issues.push('Exactly one separately editable sky plane required');
 return [...new Set(issues)];
}
/** Native preview uses the same editable CanvasElement vectorGraphic and SVG
 * export path as the manual editor. No merged bitmap or complete scene SVG. */
export function environmentalSceneElements(plan:EnvironmentalScenePlan,box:Slot,idPrefix:string,baseZIndex:number):CanvasElement[]{
 const issues=[...plan.issues,...critiqueEnvironmentalScene(plan)];
 if(issues.length)throw Error([...new Set(issues)].join('; '));
 return [...plan.assets].sort((a,b)=>a.depth-b.depth).map(a=>({
  id:idPrefix+'-environment-'+a.id,type:'image',
  label:a.kind==='sky'?'Vector Forge / Background / Sky':'Vector Forge / Environment / '+a.kind+' / '+a.ordinal,
  x:box.x+a.slot.x/100*box.width,y:box.y+a.slot.y/100*box.height,
  width:a.slot.width/100*box.width,height:a.slot.height/100*box.height,
  color:a.graphic.paths[0].fill,fontSize:30,opacity:1,zIndex:baseZIndex+a.depth,
  animation:'none',easing:'ease-out',animDuration:.35,delay:0,
  vectorGraphic:a.graphic,imageUrl:vectorDataUrl(a.graphic),diagram:true,...(a.fit?{diagramFit:a.fit}:{}),
 } satisfies CanvasElement));
}
export function isEnvironmentalSubject(subject:string):boolean{
 return /^(?:house|tree|plant|plants|land|river|canal|farm|rice paddy|tea garden|village|forest|bush|grass)$/i.test(subject);
}
