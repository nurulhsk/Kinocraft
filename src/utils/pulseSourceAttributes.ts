import type {CanvasElement,Scene} from '../types/studio';
import {buildPulseSourceGraph} from './pulseSourceGraph';
import {SOURCE_COLOR_WORDS as COLOR_WORDS} from './pulseSourcePalette';
import {vectorDataUrl,type VectorPath} from './vectorForge';
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import type {PulseVisualObjectIdentity} from './pulseVisualObjectIdentity';

// Bind only a color modifier owned by the exact source noun phrase.
// Materials are not colors: a wooden/metal/glass claim is not repaired
// by painting a cardboard or plastic geometry a different hue.
const modifiers=/^(?:a|an|the|this|that|one|two|three|four|small|large|big|little|tall|short|old|new|round|square|wooden|metal|plastic|glass|ceramic|leather|fabric|paper|cardboard|brass|steel|tiny|bright|dark|light|deep|pale)$/i;
const englishColor=(t:string)=>/^[a-z]+$/i.test(t)&&!['gold','silver'].includes(t)&&Object.prototype.hasOwnProperty.call(COLOR_WORDS,t);
function exactOwnedColor(scene:Scene,owner:PulseVisualObjectIdentity){
 const caption=scene.caption,at=owner.sourceIndex,end=at+owner.sourceText.length;
 if(caption.slice(at,end)!==owner.sourceText)return;
 const graph=buildPulseSourceGraph(caption);
 if(!graph.asserted||graph.language!=='en')return;
 const node=graph.nodes.find(n=>n.start<=at&&n.end>=end);
 if(!node)return;
 // A known token cannot paint a different compound head (e.g. a red
 // paper cup). The mention must end at its phrase head, or be the last
 // noun of a specific "front of a white door" surface phrase.
 const tail=caption.slice(end,node.end).trim();
 if(tail&&!/^\b(?:front|side|back|cover|panel|wall|face|surface)(?:\s+(?:panel|wall|face|surface))?$/i.test(tail)&&! /^(?:and|or|[,;])\s+(?:a|an|the|this|that|one|two|three|four)\s+/i.test(tail))return;
 if(node.headEnd>end&&!tail)return;
 let prefix=caption.slice(node.start,at);
 // Qualifier-bearing host: only the exact post-of noun phrase owns paint.
 const of=prefix.toLowerCase().lastIndexOf(' of ');
 if(of>=0){
  if(!/\b(?:front|side|back|cover|panel|wall|face|surface)(?:\s+(?:panel|wall|face|surface))?\s+of\s*$/i.test(prefix.slice(0,of+4)))return;
  prefix=prefix.slice(of+4);
 }
 // Tentative list: permit only a fresh explicit determiner after a
 // conjunction, never borrow another object's modifier.
 const join=[...prefix.matchAll(/\b(?:and|or|but)\b|[,;]/gi)].at(-1);
 if(join){
  const rest=prefix.slice(join.index!+join[0].length);
  if(!/^\s*(?:a|an|the|this|that|one|two|three|four)\s+/i.test(rest))return;
  prefix=rest;
 }
 if(!/^\s*[a-z ]+$/i.test(prefix))return;
 const words=[...prefix.matchAll(/[a-z]+/gi)],lower=words.map(m=>m[0].toLowerCase()),hits=lower.flatMap((w,i)=>englishColor(w)?[i]:[]);
 if(hits.length!==1||lower.some(w=>!englishColor(w)&&!modifiers.test(w)))return;
 const hit=words[hits[0]],index=at-prefix.length+hit.index!,text=caption.slice(index,index+hit[0].length);
 // An original cue boundary is authority; never carry an adjective
 // from a different caption row. Ambiguous repeated rows abstain.
 if((scene.captionRows?.length??0)>1&&!scene.captionRows!.some(row=>{
  const first=caption.indexOf(row.text);return first>=0&&first===caption.lastIndexOf(row.text)&&index>=first&&end<=first+row.text.length;
 }))return;
 return {color:COLOR_WORDS[text.toLowerCase()],sourceText:text,sourceIndex:index};
}

// Actual existing native painted-path names, not a generic recolor of
// each object component. Only visible surface semantics are eligible.
// Preserve caps, labels, hardware, eyes, beaks, spokes, stems, etc.
type Shade='base'|'dark'|'light'|'highlight';
type Rule=[RegExp,Shade];
const surfaces:Record<string,readonly Rule[]>={
 bottle:[[/^Bottle body \/ Bottle body$/i,'base'],[/^Bottle body \/ Bottle (?:shade|neck)$/i,'dark'],[/^Bottle body \/ Bottle shine$/i,'highlight']],
 box:[[/^Box shell \/ Box front$/i,'base'],[/^Box shell \/ Box side$/i,'dark'],[/^Box shell \/ Box top$/i,'light']],
 door:[[/^Door body \/ House door$/i,'base']],
 lock:[[/^Lock body \/ Lock body$/i,'base'],[/^Lock body \/ Lock top plate$/i,'light']],
 bag:[[/^Bag body \/ Bag body$/i,'base'],[/^Bag body \/ Bag shade$/i,'dark'],[/^Bag body \/ Bag folded rim$/i,'light']],
 'school bag':[[/^Bag body \/ Bag body$/i,'base'],[/^Bag body \/ Bag shade$/i,'dark'],[/^Bag pocket \/ Front pocket$/i,'light']],
 ball:[[/^Ball body \/ Play ball$/i,'base']],
 leaf:[[/^Leaf body \/ Leaf left 1$/i,'base']],
 wrench:[[/^Wrench handle \/ Wrench handle$/i,'dark'],[/^Wrench jaw \/ Wrench head$/i,'base']],
 flower:[[/^Body \/ petal$/i,'base']],
 bird:[[/^Bird \/ (?:body|head|tail feather [13]|crest feather [12])$/i,'base'],[/^Bird \/ (?:wing|tail feather 2)$/i,'dark'],[/^Bird \/ (?:belly|cheek)$/i,'light']],
 book:[[/^Book cover$/i,'base']],
 key:[[/^Key (?:bow|shaft|tooth \/ (?:1|extra 1))$/i,'base'],[/^Key (?:bow \/ shade|shaft \/ groove|tooth \/ 2|collar \/ [12])$/i,'dark'],[/^Key (?:shaft \/ shine|tooth \/ dot)$/i,'light']],
 bicycle:[[/^Body \/ frame$/i,'base'],[/^Body \/ fork$/i,'dark']],
 car:[[/^Car body$/i,'base'],[/^Car body \/ (?:cabin|door)$/i,'dark']],
 house:[[/^House \/ wall$/i,'base'],[/^House \/ side wall$/i,'dark']],
};
const rgb=(s:string)=>/^#[0-9a-f]{6}$/i.test(s)?[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)):undefined;
function shade(color:string,variant:Shade):string{
 const c=rgb(color)!;
 const toward=variant==='dark'?0:255,alpha=variant==='dark'?.25:variant==='light'?.18:variant==='highlight'?.62:0;
 return '#'+c.map(v=>Math.round(v+(toward-v)*alpha).toString(16).padStart(2,'0')).join('');
}
function tint(p:VectorPath,color:string,variant:Shade):VectorPath|undefined{
 if(!p.pathId||p.hidden||(p.appearance?.opacity??1)<=.01||p.liveCompound||p.gradient)return;
 const base=shade(color,variant);
 // Simple native fill and outline stack only. Do not flatten, recolor,
 // or claim complex authored gradients/patterns/effects as literal paint.
 if(p.paintStack){
  if(p.paintStack.filter(x=>x.kind==='fill'&&x.enabled!==false).length!==1||p.paintStack.some(x=>x.kind!=='fill'&&x.kind!=='stroke'))return;
  return {...p,paintStack:p.paintStack.map(x=>x.kind==='fill'&&x.enabled!==false?{...x,color:base}:x)};
 }
 if(p.closed&&rgb(p.fill))return {...p,fill:base};
 // The native key ring is explicitly drawn as a thick open paint
 // stroke, not an outline on a filled surface. Its named bow owns color.
 if(/^Key bow(?: \/ shade)?$/i.test(p.name)&&p.width>0&&rgb(p.stroke))return {...p,stroke:base};
 return;
}
const authored=(e:CanvasElement)=>!!(e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length);
/** Final native source binding, before optional aesthetic look. No
 * geometry, clips, motion, material simulation or unrelated paint changes. */
export function applyPulseSourceAttributes(scene:Scene):Scene{
 if(scene.manualAdded||scene.manualFields?.length||scene.filmStyle)return scene;
 const groups=new Map<string,CanvasElement[]>();
 for(const e of scene.elements){const id=e.semanticVisualObject?.groupId;if(id&&!e.hidden)groups.set(id,[...(groups.get(id)??[]),e]);}
 const replacements=new Map<string,CanvasElement>();
 for(const parts of groups.values()){
  if(parts.some(authored))continue;
  const primary=parts.filter(e=>e.semanticVisualObject?.role==='primary');
  if(primary.length!==1)continue;
  const owner=primary[0].semanticVisualObject!,rules=surfaces[owner.subject];if(!rules)continue;
  const attr=exactOwnedColor(scene,owner);if(!attr)continue;
  const updates=parts.flatMap(e=>{
   if(!e.vectorGraphic||!e.id.startsWith(scene.id+'-'))return [];
   const ids:string[]=[];
   const paths=e.vectorGraphic.paths.map(p=>{
    const rule=rules.find(([re])=>re.test(p.name));if(!rule)return p;
    const painted=tint(p,attr.color,rule[1]);if(!painted)return p;
    ids.push(p.pathId!);return painted;
   });
   if(!ids.length)return [];
   const graphic={...e.vectorGraphic,paths};
   return [{...e,vectorGraphic:graphic,imageUrl:e.diagramFit==='fill'?pulseNormalizedVectorDataUrl(graphic):vectorDataUrl(graphic),
    semanticVisualObject:{...e.semanticVisualObject!,sourceColor:{...attr,pathIds:ids}}}];
  });
  // Must actually own at least one central base surface. Secondary
  // highlights alone are not evidence the object was colored.
  if(!updates.some(e=>e.vectorGraphic.paths.some(p=>e.semanticVisualObject.sourceColor.pathIds.includes(p.pathId!)&&rules.some(([rx,v])=>v==='base'&&rx.test(p.name)))))continue;
  for(const e of updates)replacements.set(e.id,e);
 }
 return replacements.size?{...scene,elements:scene.elements.map(e=>replacements.get(e.id)??e)}:scene;
}
