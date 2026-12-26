import {editorialIsNegated,editorialWords} from './editorialLanguage';
import {analyzeSemantics,verbLemma} from './scriptSemantics';
import {literalPhysicalActionSpan,literalScopedDirection,literalActionIsStopped} from './offlineMotionExecution';

// Source-first syntax contract. No dependency on the object/asset catalog.
// A concrete or unknown noun phrase exists independently of whether an
// engine can paint it. Exact source offsets are the only identity.
export type SourceGraphRole='actor'|'patient'|'instrument'|'context'|'destination'|'subject';
export type SourceRelation='above'|'below'|'left'|'right'|'beside'|'toward'|'away'|'on'|'inside'|'through'|'from'|'with'|'at'|'using';
export interface SourceGraphNode {id:string;role:SourceGraphRole;text:string;start:number;end:number;headStart:number;headEnd:number;confidence:'syntax'|'tentative'}
export interface SourceGraphAction {text:string;start:number;end:number;lemma:string|null;actorId:string|null;patientId:string|null;asserted:boolean}
export interface SourceGraphEdge {from:string;to:string;relation:SourceRelation;sourceText:string;start:number;end:number;asserted:boolean}
export interface PulseSourceGraph {caption:string;nodes:SourceGraphNode[];actions:SourceGraphAction[];edges:SourceGraphEdge[];asserted:boolean;language:'en'|'bn'|'hi'|'mixed'|'other'}
type Token={text:string;lower:string;start:number;end:number};
const tokens=(text:string,offset=0):Token[]=>[...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)].map(m=>({text:m[0],lower:m[0].normalize('NFC').toLowerCase(),start:offset+m.index!,end:offset+m.index!+m[0].length}));
const DET=new Set('a an the this that these those my your his her our their its one two three four five six seven eight nine ten some several each every many few another both'.split(' '));
const PRONOUN=new Set('i you we he she it they me him her us them who what which someone something nothing everything there'.split(' '));
const AUX=new Set('am is are was were be been being do does did have has had will would can could shall should may might must'.split(' '));
const ADV=new Set('slowly quickly suddenly gently quietly steadily silently sharply softly smoothly rapidly now then again just still always almost very really not never'.split(' '));
const DIRECTIONS=new Set('left right leftward leftwards rightward rightwards upward upwards downward downwards forward backward backwards away back up down here there inside outside around'.split(' '));
const state=new Set(['be','seem','appear','become','remain','stay']);
const attachmentVerb=(text:string):string|null=>{
 const roots:[RegExp,string][]=[
 [/^attach(?:es|ed|ing)?$/,'attach'],[/^mount(?:s|ed|ing)?$/,'mount'],[/^fix(?:es|ed|ing)?$/,'fix'],
 [/^fasten(?:s|ed|ing)?$/,'fasten'],[/^affix(?:es|ed|ing)?$/,'affix'],[/^pin(?:s|ned|ning)?$/,'pin'],
 [/^tap(?:e|es|ed|ing)$/,'tape'],[/^secur(?:e|es|ed|ing)$/,'secure'],
 [/^(?:stick(?:s|ing)?|stuck)$/,'stick'],[/^nail(?:s|ed|ing)?$/,'nail'],[/^(?:hangs?|hanging|hung)$/,'hang']
 ];
 return roots.find(([rx])=>rx.test(text))?.[1]??null;
};
const isAttachmentLemma=(text:string|null)=>!!text&&/^(?:attach|mount|fix|fasten|affix|pin|tape|secure|stick|nail|hang)$/u.test(text);

const resultState=/^(?:open|closed|shut|empty|full|loose|tight|free|visible|dark|bright|still|silent|awake|asleep|broken|clean|dry|wet)$/u;
const conjunction=/^(?:and|or|but|while|then|because|therefore|whereas|however)$/iu;
const countWord=/^\d+$/u;
const noNoun=(a:readonly Token[])=>!a.length||a.every(t=>DET.has(t.lower)||AUX.has(t.lower)||ADV.has(t.lower)||DIRECTIONS.has(t.lower)||PRONOUN.has(t.lower)||countWord.test(t.lower));
const spatialEnglish:[string[],SourceRelation,SourceGraphRole][]=[
 [['away','from'],'away','destination'],[['to','the','left','of'],'left','context'],[['to','the','right','of'],'right','context'],
 [['next','to'],'beside','context'],[['left','of'],'left','context'],[['right','of'],'right','context'],
 [['towards'],'toward','destination'],[['toward'],'toward','destination'],[['above'],'above','context'],[['over'],'above','context'],
 [['below'],'below','context'],[['under'],'below','context'],[['beneath'],'below','context'],
 [['beside'],'beside','context'],[['near'],'beside','context'],[['alongside'],'beside','context'],
 [['inside'],'inside','context'],[['within'],'inside','context'],[['into'],'inside','destination'],[['on','top','of'],'on','context'],[['atop'],'on','context'],[['onto'],'on','context'],[['on'],'on','context'],
 [['through'],'through','context'],[['across'],'through','context'],[['along'],'through','context'],
 [['using'],'using','instrument'],[['with'],'with','instrument'],[['by'],'with','context'],
 [['to'],'toward','destination'],[['from'],'from','context'],[['in'],'inside','context'],[['at'],'at','context'],
];
const findLink=(ts:Token[],i:number)=>spatialEnglish.find(([p])=>p.every((x,j)=>ts[i+j]?.lower===x));
const noRoleHead=(t:Token)=>DET.has(t.lower)||AUX.has(t.lower)||ADV.has(t.lower)||DIRECTIONS.has(t.lower)||PRONOUN.has(t.lower)||countWord.test(t.lower)||conjunction.test(t.lower);
function phraseHead(ts:Token[]):Token|undefined{
 // "a cup of tea" names a cup as the object; if its contents are
 // stated as a separate action they receive a graph node later.
 const of=ts.findIndex(t=>t.lower==='of');const scope=of>0?ts.slice(0,of):ts;
 return [...scope].reverse().find(t=>!noRoleHead(t));
}
function graphForClause(caption:string,clause:string,offset:number,language:PulseSourceGraph['language'],asserted:boolean,base:number){
 const ts=tokens(clause,offset),nodes:SourceGraphNode[]=[],actions:SourceGraphAction[]=[],edges:SourceGraphEdge[]=[];
 const add=(part:Token[],role:SourceGraphRole,confidence:SourceGraphNode['confidence']='syntax',localHead?:Token)=>{
  while(part.length&&(ADV.has(part[0].lower)||AUX.has(part[0].lower)||conjunction.test(part[0].lower)))part=part.slice(1);
  while(part.length&&(ADV.has(part.at(-1)!.lower)||AUX.has(part.at(-1)!.lower)||DIRECTIONS.has(part.at(-1)!.lower)||conjunction.test(part.at(-1)!.lower)))part=part.slice(0,-1);
  const head=localHead??phraseHead(part);if(!part.length||!head||noNoun(part))return;
  const start=part[0].start,end=part.at(-1)!.end;
  if(nodes.some(n=>n.start===start&&n.end===end))return nodes.find(n=>n.start===start&&n.end===end);
  const node={id:'source-'+base+'-'+nodes.length,role,text:caption.slice(start,end),start,end,headStart:head.start,headEnd:head.end,confidence};
  nodes.push(node);return node;
 };
 if(!ts.length)return {nodes,actions,edges};
 const sem=analyzeSemantics([clause])[0],phys=asserted?literalPhysicalActionSpan(clause):undefined;
 if(language==='en'||language==='mixed'&&ts.slice(0,2).every(t=>/^[a-z\d]+$/i.test(t.text))){
  // Prefer a literal physical verb only after a real noun phrase. The
  // previous classifier mis-read "ball bearing rolls" as 'bear' and
  // "box slides left" as 'leave'. Neither noun owns that predicate.
  let vi=-1,lemma:string|null=null;
  const physicalAt=phys?ts.findIndex(t=>t.start===offset+phys.index):-1;
  if(physicalAt>0&&!noNoun(ts.slice(0,physicalAt))){vi=physicalAt;lemma=verbLemma(ts[vi].lower);}
  if(vi<0&&sem?.action&&sem.action!=='be'){
   const candidates=ts.flatMap((t,i)=>i>0&&verbLemma(t.lower)===sem.action&&!DET.has(ts[i-1]?.lower)&&!noNoun(ts.slice(0,i))?[i]:[]);
   if(candidates.length){vi=candidates[0];lemma=sem.action;}
  }
  if(vi<0){
   for(let i=1;i<ts.length;i++){
    const t=ts[i],v=verbLemma(t.lower);
    if(v&&!AUX.has(t.lower)&&!ADV.has(t.lower)&&!DET.has(ts[i-1]?.lower)&&!noNoun(ts.slice(0,i))){
     if(t.lower.endsWith('ing')&&!AUX.has(ts[i-1]?.lower)&&ts.slice(i+1).some(x=>verbLemma(x.lower)&&/s$|ed$/u.test(x.lower)))continue;
     vi=i;lemma=v;break;
    }
   }
  }
  if(vi<0){vi=ts.findIndex((t,i)=>i>0&&/^(?:am|is|are|was|were|be)$/u.test(t.lower));if(vi>=0)lemma='be';}
  // Passive attachment is a spatial state, not the copula or motion
  // toward a destination: "is attached to / is mounted on".
  const attachedAt=ts.findIndex((t,i)=>i>0&&!DET.has(ts[i-1].lower)&&!!attachmentVerb(t.lower)&&
   !noNoun(ts.slice(0,i))&&ts.slice(i+1).some(x=>/^(?:to|on|onto)$/u.test(x.lower))&&
   (AUX.has(ts[i-1].lower)||/^(?:to|on|onto)$/u.test(ts[i+1]?.lower??'')||i===vi||vi<0||lemma==='be'));
  if(attachedAt>0){vi=attachedAt;lemma=attachmentVerb(ts[vi].lower);}
  const initialLink=ts.findIndex((_,i)=>!!findLink(ts,i));
  // A bare word in an explicit environment list is not a finite verb
  // ('farmer ... river, house, land and tree'). Do not cast land action.
  if(vi>initialLink&&initialLink>0&&caption.slice(ts[0].start,ts[vi].start).includes(',')&&ts[vi].lower===lemma&&!AUX.has(ts[vi-1]?.lower)){vi=-1;lemma=null;}
  let actorEnd=vi>=0?vi:initialLink>0?initialLink:ts.length;
  while(actorEnd>0&&(AUX.has(ts[actorEnd-1].lower)||ADV.has(ts[actorEnd-1].lower)))actorEnd--;
  // Imperative without stated actor: no imagined person.
  const imperative=vi<0&&!!verbLemma(ts[0].lower)&&!DET.has(ts[0].lower);
  const actor=!imperative?add(ts.slice(0,actorEnd),vi>=0?'actor':'subject',vi>=0||initialLink>0?'syntax':'tentative'):undefined;
  let actionToken=vi>=0?ts[vi]:imperative?ts[0]:undefined;
  if(imperative){vi=0;lemma=verbLemma(ts[0].lower);}
  const stopped=literalActionIsStopped(clause);
  if(stopped){
   const stopIndex=ts.findIndex((t,j)=>j>=actorEnd&&/^(?:stop(?:s|ped|ping)?|ceas(?:e|es|ed|ing)|halt(?:s|ed|ing)?)$/u.test(t.lower));
   if(stopIndex>=0){vi=stopIndex;lemma='stop';actionToken=ts[stopIndex];}
  }
  const from=vi>=0?vi+1:actorEnd;
  let i=from;
  while(i<ts.length&&!findLink(ts,i)&&(ADV.has(ts[i].lower)||DIRECTIONS.has(ts[i].lower)||AUX.has(ts[i].lower)))i++;
  const firstLink=ts.findIndex((_,j)=>j>=i&&!!findLink(ts,j));
  const until=firstLink<0?ts.length:firstLink;
  // A state predicate adjective is not a new person/object.
  const stateOnly=lemma&&state.has(lemma);
  const object=ts.slice(i,until);const patient=!stopped&&!stateOnly&&i<until&&!(object.length===1&&resultState.test(object[0].lower))?add(object,'patient'):undefined;
  if(actionToken)actions.push({text:actionToken.text,start:actionToken.start,end:actionToken.end,lemma,actorId:actor?.id??null,patientId:patient?.id??null,asserted});
  for(let cursor=firstLink;cursor>=0&&cursor<ts.length;){
   const link=findLink(ts,cursor);if(!link){cursor++;continue;}
   const [words,rawRelation,rawRole]=link,end=cursor+words.length;
   const attachment=rawRelation==='toward'&&words.length===1&&words[0]==='to'&&isAttachmentLemma(lemma)&&lemma!=='hang';
   const relation=attachment?'on':rawRelation,role=attachment?'context':rawRole;
   let next=end;while(next<ts.length&&!findLink(ts,next)&&!conjunction.test(ts[next].lower))next++;
   const roleKind=relation==='with'&&(!patient||stateOnly)?'context':role;
   const target=add(ts.slice(end,next),roleKind);
   const source=(patient&&lemma&&!state.has(lemma)&&/^(?:put|place|set|lay|rest|hang|mount|attach|fix|fasten|affix|pin|tape|secure|stick|nail|position|drop|keep|leave|carry|take|bring)$/u.test(lemma)&&roleKind!=='instrument')?patient:actor;
   if(target&&source){const start=ts[cursor].start,stop=ts[end-1].end;edges.push({from:source.id,to:target.id,relation,sourceText:caption.slice(start,stop),start,end:stop,asserted});}
   cursor=next;
  }
 }else if(language==='bn'||language==='hi'||language==='mixed'){
  // Explicit SOV markers and postpositions are real source evidence. Do
  // not default to the first recognized asset as the actor. Local grammar
  // is deliberately bounded to unambiguous chunks; unknowns remain nodes.
  let vi=phys?ts.findIndex(t=>t.start<=offset+phys.index&&t.end>offset+phys.index):-1;
  if(vi<0){
   let k=ts.length-1;
   while(k>0&&/^(?:है|हैं|था|थी|थे|रहा|रही|रहे|होगा|होगी|হয়|হয়|আছে|ছিল|হবে|যায়|যায়)$/u.test(ts[k].text))k--;
   if(k>0&&(/(?:ता|ती|ते|या|यी|ए|करता|करती|करते|ছে|ছিল|ল|লেছে|লেন|য়|য়|তে|লও)$/u.test(ts[k].text)||sem?.action||/^(?:বসে|দাঁড়ায়|দাঁড়ায়|থাকে|बैठा|बैठी|बैठे|खड़ा|खड़ी|खड़े)$/u.test(ts[k].text)))vi=k;
   else if(k<ts.length-1)vi=ts.length-1; // explicit existence/state
   else if(k>=3&&/[\p{Script=Bengali}]/u.test(ts[k].text)&&/ে$/u.test(ts[k].text))vi=k; // likely finite SOV predicate; raw source retained
  }
  const end=vi>=0?vi:ts.length;
  const nominal=ts.slice(0,end);
  const localDet=/^(?:একটি|একটা|একজন|দুটি|দুটো|দুই|তিনটি|চারটি|এক|तीन|चार|एक|दो|कुछ|यह|वह|उस|इस)$/u;
  const localDirection=/^(?:ডানদিকে|বাঁদিকে|বামদিকে|ডানে|বামে|উপরে|ওপরে|নিচে|নীচে|দিকে|দূরে|ऊपर|नीचे|दाएँ|दाएं|बाएँ|बाएं|दूर)$/u;
  const pp:(t:Token)=>{relation:SourceRelation;role:SourceGraphRole}|undefined=t=>{
   if(/^(?:में|पर|পাশে|কাছে|মধ্যে|ভিতরে|তীরে|पास)$/u.test(t.text))return {relation:/পাশে|কাছে|पास/u.test(t.text)?'beside':'inside',role:'context'};
   if(/^(?:উপরে|ওপরে|ऊपर)$/u.test(t.text))return {relation:'above',role:'context'};
   if(/^(?:নিচে|নীচে|नीचे)$/u.test(t.text))return {relation:'below',role:'context'};
   if(/^(?:দিকে|ओर|तरफ)$/u.test(t.text))return {relation:'toward',role:'destination'};
   if(/^(?:থেকে|से)$/u.test(t.text))return {relation:'from',role:'context'};
   if(/^(?:দিয়ে|দিয়ে|द्वारा)$/u.test(t.text))return {relation:'using',role:'instrument'};
   if(/^(?:को|কে)$/u.test(t.text))return {relation:'with',role:'patient'};
  };
  // First nominal phrase: count/determiner plus head. Bengali suffixes
  // and Hindi separate grammatical markers bound later phrases.
  let first=0;while(first<nominal.length&&localDet.test(nominal[first].text))first++;
  const actorEnd=Math.min(nominal.length,first+1),actor=add(nominal.slice(0,actorEnd),'actor',vi>=0?'syntax':'tentative',nominal[first]);
  let patient:SourceGraphNode|undefined;
  for(let i=actorEnd;i<nominal.length;){
   const begin=i;
   while(i<nominal.length&&localDet.test(nominal[i].text))i++;
   if(i>=nominal.length)break;
   const head=nominal[i],after=nominal[i+1];
   if(localDirection.test(head.text)){i++;continue;}
   let marker=after?pp(after):undefined,used=marker?1:0;
   if(after&&/^(?:के|की|का)$/u.test(after.text)&&nominal[i+2]){marker=pp(nominal[i+2]);used=marker?2:0;}
   if(!marker&&/[\p{Script=Bengali}]/u.test(head.text)&&/(?:তে|য়ে|য়ে|য়|য়)$/u.test(head.text))marker={relation:'inside',role:'context'};
   if(!marker&&/[\p{Script=Bengali}]/u.test(head.text)&&/কে$/u.test(head.text))marker={relation:'with',role:'patient'};
   const role=marker?.role??'patient';
   const n=add(nominal.slice(begin,i+1),role,marker||nominal.length-i<=2?'syntax':'tentative',head);
   if(n&&role==='patient'&&!patient)patient=n;
   if(n&&actor&&marker&&role!=='patient'){
    const start=used?nominal[i+1].start:head.start,stop=used?nominal[i+used].end:head.end;
    edges.push({from:actor.id,to:n.id,relation:marker.relation,sourceText:caption.slice(start,stop),start,end:stop,asserted});
   }
   i+=1+used;
  }
  if(patient&&/^(?:put|place|set|lay|keep|drop|carry|take|bring)$/u.test(sem?.action??''))for(const edge of edges)if(edge.relation==='inside'||edge.relation==='on'||edge.relation==='toward')edge.from=patient.id;
  if(vi>=0)actions.push({text:ts[vi].text,start:ts[vi].start,end:ts[vi].end,lemma:sem?.action??null,actorId:actor?.id??null,patientId:patient?.id??null,asserted});
 }
 return {nodes,actions,edges};
}

export function buildPulseSourceGraph(caption:string):PulseSourceGraph{
 const b=/[\p{Script=Bengali}]/u.test(caption),h=/[\p{Script=Devanagari}]/u.test(caption),e=/[\p{Script=Latin}]/u.test(caption);
 const language:PulseSourceGraph['language']=Number(b)+Number(h)+Number(e)>1?'mixed':b?'bn':h?'hi':e?'en':'other';
 const asserted=!editorialIsNegated(caption)&&!/[?]|\b(?:might|could|possibly|if|suppose|imagine)\b|হয়তো|যদি|शायद|अगर/u.test(caption);
 const nodes:SourceGraphNode[]=[],actions:SourceGraphAction[]=[],edges:SourceGraphEdge[]=[];
 // Split only explicit clause punctuation/connectors; offsets are from
 // original string, never a translated or rewritten source.
 const chunks:{text:string;start:number}[]=[];let cursor=0;
 for(const sep of caption.matchAll(/[;.!?।]|\b(?:while|whereas|but|however|then|because|therefore)\b/giu)){
  if(sep.index!>cursor)chunks.push({text:caption.slice(cursor,sep.index),start:cursor});
  cursor=sep.index!+sep[0].length;
 }
 if(cursor<caption.length)chunks.push({text:caption.slice(cursor),start:cursor});
 for(const [i,m] of chunks.entries()){
  const p=graphForClause(caption,m.text,m.start,language,asserted,i);
  nodes.push(...p.nodes);actions.push(...p.actions);edges.push(...p.edges);
 }
 return {caption,nodes,actions,edges,asserted,language};
}


/** One physical motion owner, distinguished from the grammatical actor.
 * A worker pushes a box right: the box travels. A box slides right:
 * the box is the grammatical actor. Carrying/throwing/complex joint
 * actions need dedicated existing rigs; do not translate props alone. */
export function sourceGraphMotionOwners(graph:PulseSourceGraph){
 return graph.actions.filter(a=>a.asserted&&a.actorId&&a.lemma!=='stop').flatMap(a=>{
  const explicit=literalScopedDirection(graph.caption);
  const transitive=!!a.patientId&&!!explicit&&/^(?:move|push|pull|drag|roll|slide|lift|lower|drop)$/u.test(a.lemma??'');
  const id=transitive?a.patientId:a.actorId;
  const node=graph.nodes.find(n=>n.id===id&&n.confidence==='syntax');
  return node?[{node,patientMotion:transitive}]:[];
 });
}
