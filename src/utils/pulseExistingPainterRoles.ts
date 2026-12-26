import {SOURCE_COLOR_WORDS as COLOR_WORDS} from './pulseSourcePalette';
// Existing native illustration paths reused as literal editable actors.
// This is a capability manifest over already-painted geometry, not a
// topic-to-picture table. Every entry explicitly selects a complete
// object from its original composite; incidental unrelated props are
// deliberately excluded. No path geometry is synthesized here.
import {D} from './sentenceDraw';
import {HEROES} from './sentenceGeneral';
import {drawDetail,type DetailKind} from './sentenceDetails';
import {outlineVectorStroke} from './vectorStrokeOutline';
import {applyMatrixToNodes,multiplyMatrix,scaleMatrix,translationMatrix} from './vectorTransformStudio';
import {generatedArtworkFootprint} from './vectorComposition';
import type {VectorDrawingDirection} from './vectorDirectedDrawing';
import type {PulseVisualSourceMention} from './pulseVisualObjectIdentity';
import {pulseVisualSourceMention} from './pulseVisualObjectIdentity';
import type {VectorPath} from './vectorForge';
import {editorialIsNegated} from './editorialLanguage';

type Part={name:string;select:RegExp;min:number};
type Recipe={subject:string;aliases:RegExp;source:{hero:string}|{detail:DetailKind};parts:readonly Part[]};
const part=(name:string,select:RegExp,min=1):Part=>({name,select,min});
const detail=(subject:string,aliases:RegExp,kind:DetailKind,...parts:Part[]):Recipe=>({subject,aliases,source:{detail:kind},parts});
const hero=(subject:string,aliases:RegExp,key:string,...parts:Part[]):Recipe=>({subject,aliases,source:{hero:key},parts});
// Path-group provenance is retained in the vector document. Exact local
// words map to the same existing literal object, not an inferred scene.
const RECIPES:readonly Recipe[]=[
 hero('lock',/\b(?:padlocks?|locks?)\b|তালা|তালাটি|ताला|ताले/giu,'key-lock',part('Lock body',/^Lock (?:body|top plate|rivet)/i,3),part('Lock shackle',/^Lock shackle/i,2),part('Lock keyhole',/^Lock keyhole/i,2)),
 detail('wrench',/\b(?:wrench(?:es)?|spanners?)\b|রেঞ্চ|রেঞ্চটি|रिंच|पाना/giu,'plug-repair',part('Wrench handle',/^Wrench handle$/i),part('Wrench jaw',/^Wrench (?:head|jaw notch)$/i,2)),
 hero('toolbox',/\btool[ -]?box(?:es)?\b|যন্ত্রের বাক্স|औजारों का डिब्बा/giu,'worker-tools',part('Toolbox body',/^Worker toolbox$/i),part('Toolbox lid',/^Worker toolbox (?:lid|latch)$/i,2),part('Toolbox handle',/^Worker toolbox handle$/i)),
 hero('plate',/\bplates?\b|থালা|থালাটি|प्लेट|थाली/giu,'food-plate',part('Plate body',/^Plate$/i),part('Plate rim',/^Plate inner$/i)),
 hero('fork',/\bforks?\b|কাঁটাচামচ|कांटा|काँटा/giu,'food-plate',part('Fork handle',/^Fork handle$/i),part('Fork tines',/^Fork tines$/i)),
 detail('envelope',/\benvelopes?\b|খাম|ख़त का लिफाफा|लिफाफा|लिफ़ाफ़ा/giu,'salary-envelope',part('Envelope body',/^Envelope (?:body|shade)$/i,2),part('Envelope flap',/^Envelope flap/i,2),part('Envelope seal',/^Envelope seal/i,2)),
 detail('watch',/\b(?:wristwatches|wristwatch|wrist watches|wrist watch|watches|watch)\b|হাতঘড়ি|হাতঘড়ি|কব্জির ঘড়ি|कलाई घड़ी/giu,'luxury-watch',part('Watch strap',/^(?:Watch strap|Strap stitching)/i,4),part('Watch case',/^Watch (?:case|face|inner ring|crown|glint)/i,4),part('Watch hands',/^(?:Hour hand|Minute hand|Watch centre pin)$/i,3)),
 detail('school bag',/\b(?:school bags?|school backpacks?|backpacks?)\b|স্কুল ব্যাগ|স্কুলের ব্যাগ|स्कूल बैग|बस्ता/giu,'school-bag',part('Bag body',/^Bag (?:body|shade|top handle)$/i,3),part('Bag pocket',/^(?:Front pocket|Pocket zip|Zip pull|Side bottle pocket|Bag badge star)$/i,4),part('Bag strap',/^Shoulder strap$/i)),
 detail('bag',/\bbags?\b|ব্যাগ|थैला|बैग/giu,'grocery-bag',part('Bag body',/^Bag (?:body|shade|folded rim)$/i,3),part('Bag handle',/^Bag handle$/i)),
 detail('box',/\b(?:boxes|box|cartons?)\b|বাক্স|বাক্সটি|डिब्बा|डिब्बे/giu,'delivery-box',part('Box shell',/^Box (?:front|side|top)$/i,3),part('Box tape',/^Box tape/i,2)),
 detail('bottle',/\bbottles?\b|বোতল|बोतल/giu,'product-bottle',part('Bottle body',/^Bottle (?:body|shade|neck|shine)$/i,4),part('Bottle cap',/^(?:Bottle cap|Cap ridges)/i,3),part('Bottle label',/^Bottle label$/i)),
 detail('tap',/\b(?:water taps?|taps?|faucets?)\b|জলের কল|জলকল|পানির কল|नल|पानी का नल/giu,'water-tap',part('Tap pipe',/^(?:Tap riser pipe|Tap horizontal pipe|Tap spout|Tap mouth|Pipe shine)$/i,5),part('Tap wheel',/^Tap wheel/i,3)),
 detail('bucket',/\bbuckets?\b|বালতি|बाल्टी/giu,'water-tap',part('Bucket body',/^Bucket$/i),part('Bucket handle',/^Bucket handle$/i)),
 detail('pipe',/\bpipes?\b|পাইপ|নল|पाइप|नली/giu,'leak-drips',part('Pipe body',/^Pipe (?:horizontal|vertical|joint band|shine)$/i,4)),
 detail('chain',/\bchains?\b|শিকল|চেইন|ज़ंजीर|जंजीर|चेन/giu,'debt-chain',part('Chain links',/^Chain link/i,3)),
 detail('door',/\bdoors?\b|দরজা|दरवाज़ा|दरवाजा/giu,'rent-house',part('Door body',/^House door$/i),part('Door knob',/^Door knob$/i)),
 detail('window',/\bwindows?\b|জানালা|खिड़की|खिडकी/giu,'rent-house',part('Window body',/^Window left$/i),part('Window cross',/^Window cross left$/i)),
 detail('wheel',/\bwheels?\b|চাকা|पहिया|पहिये|पहिए/giu,'bicycle',part('Wheel body',/^Rear (?:wheel|hub|spokes)$/i,3)),
 hero('ball',/\bballs?\b|বল|গোল বল|गेंद/giu,'child-play',part('Ball body',/^(?:Play ball|Ball patch|Ball patch side)$/i,3)),
 detail('calendar',/\bcalendars?\b|ক্যালেন্ডার|कैलेंडर|पंचांग/giu,'calendar-page',part('Calendar sheet',/^Calendar (?:sheet|header)$/i,2),part('Calendar binding',/^Binder ring/i,2),part('Calendar dates',/^Calendar day/i,10)),
 hero('leaf',/\b(?:leaf|leaves)\b|পাতা|পত্র|पत्ती|पत्ते/giu,'farm-crop',part('Leaf body',/^Leaf left 1$/i)),
 detail('paper',/\b(?:paper(?: sheet)?|sheet of paper)\b|কাগজ|कागज़|कागज/giu,'receipt',part('Paper sheet',/^Receipt (?:sheet|shade edge)$/i,2)),
 detail('cork',/\bcorks?\b|কর্ক|कॉर्क/giu,'plug-repair',part('Cork body',/^Cork (?:plug|cap|grain)/i,4)),
 hero('fried egg',/\bfried eggs?\b|ভাজা ডিম|तला अंडा/giu,'food-plate',part('Egg white',/^Fried egg white$/i),part('Egg yolk',/^Egg yolk$/i)),
 detail('water drop',/\b(?:water drops?|water droplets?|droplets?)\b|জলের ফোঁটা|পানির ফোঁটা|पानी की बूंद|पानी की बूँद/giu,'leak-drips',part('Water drop body',/^Falling drop large$/i)),
 hero('rice',/\bcooked rice\b|ভাত|पका चावल/giu,'food-plate',part('Rice mound',/^Rice mound$/i),part('Rice shade',/^Rice shade$/i)),
];
export interface ExistingPainterRole {subject:string;mention:PulseVisualSourceMention;count:number}
const boundary=/[\p{L}\p{M}\p{N}]/u;
const literalColorNounCue=(prefix:string)=>{
 const m=prefix.match(/\b(?:a|an|the|my|his|her|this|that|one|two|three|four)\s+(?:(?:small|large|old|new|metal|broken)\s+)?([a-z]+)\s+$/i);
 return !!m&&Object.prototype.hasOwnProperty.call(COLOR_WORDS,m[1].toLowerCase());
};
function literalHits(caption:string,recipe:Recipe){
 return [...caption.matchAll(recipe.aliases)].filter(hit=>{
  const at=hit.index!,end=at+hit[0].length;
  if(at&&boundary.test(caption[at-1]))return false;
  if(end<caption.length&&boundary.test(caption[end])){
   const suffix=caption.slice(end).match(/^[\p{L}\p{M}]+/u)?.[0]??'';
   if(/^[\p{Script=Latin}]/u.test(hit[0])||! /^(?:টি|টা|গুলো|গুলি|দের|রা|কে|এর|ের|র|তে|য়|য়|য়ে|ও|টার|টির|ों|ें|े|ो)$/u.test(suffix))return false;
  }
  // 'watch' as a verb does not name a wristwatch. Require an actual noun
  // cue unless the unambiguous wristwatch form is supplied.
  if(recipe.subject==='watch'&&/^watch(?:es)?$/iu.test(hit[0])&&!/\b(?:a|an|the|my|his|her|its|one|two|three|wrist)\s+(?:(?:gold|silver|old|new|small|large|digital|analog|broken)\s+)?$/iu.test(caption.slice(0,at))&&!literalColorNounCue(caption.slice(0,at)))return false;
  if(recipe.subject==='lock'&&/^locks?$/iu.test(hit[0])&&!/\b(?:a|the|this|that|my|his|her|one|two|three|four|pad)\s+(?:(?:small|large|old|new|metal|broken)\s+)?$/iu.test(caption.slice(0,at))&&!literalColorNounCue(caption.slice(0,at)))return false;
  // 'tap' as a tap/click instruction or to tap a surface is not plumbing.
  if(recipe.subject==='tap'&&/^taps?$/iu.test(hit[0])&&!/\b(?:a|the|this|that|water|running)\s*$/iu.test(caption.slice(0,at)))return false;
  return true;
 });
}
/** Discover only source-stated nouns with an existing validated painter
 * capability; exact compound matches own overlapping generic nouns. */
export function collectExistingPainterRoles(caption:string):ExistingPainterRole[]{
 if(editorialIsNegated(caption))return [];
 const hits=RECIPES.flatMap(recipe=>literalHits(caption,recipe).map(hit=>({recipe,hit}))).sort((a,b)=>b.hit[0].length-a.hit[0].length||a.hit.index!-b.hit.index!);
 const found:ExistingPainterRole[]=[];
 for(const {recipe,hit} of hits){
  const mention=pulseVisualSourceMention(caption,hit[0],hit.index!,recipe.subject);if(!mention)continue;
  if(found.some(f=>f.mention.sourceIndex<mention.sourceIndex+mention.sourceText.length&&mention.sourceIndex<f.mention.sourceIndex+f.mention.sourceText.length))continue;
  // Explicit small counts are source data; no fabricated crowd size.
  const prefix=caption.slice(Math.max(0,mention.sourceIndex-24),mention.sourceIndex).trim();
  const count=prefix.match(/(?:^|\s)(one|two|three|four|[1-4]|একটি|একটা|দুটি|দুটো|তিনটি|তিনটে|চারটি|এক|দুই|তিন|চার|এক|दो|तीन|चार|एक)\s*$/iu)?.[1];
  const n=count?({one:1,two:2,three:3,four:4,'একটি':1,'একটা':1,'দুটি':2,'দুটো':2,'তিনটি':3,'তিনটে':3,'চারটি':4,'এক':1,'দুই':2,'তিন':3,'চার':4,'एक':1,'दो':2,'तीन':3,'चार':4} as Record<string,number>)[count.toLowerCase()]??Number(count):1;
  found.push({subject:recipe.subject,mention,count:n});
 }
 return found.sort((a,b)=>a.mention.sourceIndex-b.mention.sourceIndex);
}
const cache=new Map<string,VectorDrawingDirection>();
/** Compose the existing selected paths under independent stable part
 * ownership. Reject incomplete manifests; return no art when a painter
 * changed or its required geometry disappeared. */
export function existingPainterDirection(subject:string):VectorDrawingDirection|null{
 const old=cache.get(subject);if(old)return structuredClone(old);
 const recipe=RECIPES.find(r=>r.subject===subject);if(!recipe)return null;
 const d=D.absolute(),raw='hero' in recipe.source?HEROES[recipe.source.hero]?.(d,.5,.82,.66,0):drawDetail(d,recipe.source.detail,.5,.82,.66);
 if(!raw?.length)return null;
 const original=raw.map(p=>({...p,name:'detail' in recipe.source?p.name.replace(recipe.source.detail+' ',''):p.name}));
 const owned=new Set<VectorPath>(),commands:VectorDrawingDirection['commands'][number][]=[],requirements:{name:string;minPaths:number;minSpan:number}[]=[];
 for(const group of recipe.parts){
  const paths=original.filter(p=>group.select.test(p.name));
  if(paths.length<group.min||paths.some(p=>owned.has(p)))return null;
  const bounds=generatedArtworkFootprint({title:subject,paths});if(!bounds)return null;
  for(const p of paths){owned.add(p);commands.push({kind:'path',path:{...structuredClone(p),name:group.name+' / '+p.name}});}
  requirements.push({name:group.name,minPaths:paths.length,minSpan:Math.max(1,Math.min(12,Math.max(bounds.maxX-bounds.minX,bounds.maxY-bounds.minY)*.5))});
 }
 if(!commands.length)return null;
 // Normalize the complete existing object as one physical square-coordinate
 // drawing BEFORE splitting parts. Small sub-art within a larger original
 // hero otherwise magnifies per-layer crop padding into overflowing boxes.
 const selected=commands.flatMap(c=>c.kind==='path'?[c.path]:[]);
 // Painter paths originally live inside a single sentence composition
 // and have no pathId. The native producer manifest addresses paths by
 // ID; assign distinct stable ownership IDs BEFORE compilation. An empty
 // ID would cause every part to include the whole graphic.
 const visible=selected.map((path,index)=>{
  let p={...path,pathId:'painter-'+subject.replace(/[^a-z0-9]+/g,'-')+'-'+index};
  // Existing native stroke expansion preserves visible thick, short
  // strokes without hitting the tight-box width cap when enlarged.
  if(p.fill==='none'&&p.stroke!=='none'&&p.width>0)try{p={...outlineVectorStroke({title:subject,paths:[p]},0).paths[0],pathId:p.pathId};}catch{/* keep exact original stroke; scale is bounded below */}
  return p;
 });
 const b=generatedArtworkFootprint({title:subject,paths:visible});if(!b)return null;
 const magnitude=Math.max(b.maxX-b.minX,b.maxY-b.minY);if(magnitude<=0)return null;
 const maxStroke=Math.max(0,...visible.map(p=>p.width));
 const factor=Math.min(780/magnitude,maxStroke>0?70/maxStroke:Infinity),cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2;
 const matrix=multiplyMatrix(translationMatrix(500-cx*factor,500-cy*factor),scaleMatrix(factor,factor));
 // Native painter paths are simple flat artwork; do not silently alter an
 // authored gradient/paint stack/advanced appearance if a painter evolves.
 if(visible.some(p=>p.gradient||p.paintStack||p.liveCompound||p.shadow||p.glow||p.innerShadow))return null;
 const normalized=visible.map(p=>({...p,nodes:applyMatrixToNodes(p.nodes,matrix),...(p.contours?{contours:p.contours.map(c=>applyMatrixToNodes(c,matrix))}:{}),width:p.width*factor}));
 const direction:VectorDrawingDirection={version:1,title:subject+' (existing editable illustration)',description:'Reused complete native painter object paths, no unrelated props.',commands:normalized.map(path=>({kind:'path' as const,path})),requirements:{parts:requirements}};
 cache.set(subject,structuredClone(direction));return direction;
}
export function existingPainterSubjects(){return RECIPES.map(r=>r.subject);}
