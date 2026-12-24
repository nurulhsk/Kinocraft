import type {Scene,CanvasElement,AspectRatio,VoiceoverVisualStyle} from '../types/studio';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {getSceneStartTime} from './timeline';
import {compileScriptScenes,type ScriptBeat} from './scriptToScene';
/** The automatic storyboard starts with clean scene shells, not generic icons, characters or repeated caption layers. The manual layout choice remains available. */
export function buildScriptPulseInput(beats:readonly ScriptBeat[],style:VoiceoverVisualStyle,ratio:AspectRatio,automatic:boolean):Scene[]{
 const scenes=compileScriptScenes(beats,style,ratio);return automatic?scenes.map(s=>({...s,elements:[]})):scenes;
}
// Punctuation-insensitive: a Whisper re-transcription of the same
// spoken line ("...the river" -> "...the river.") must still match
// her scene, or every manual edit on it is lost when the scene
// count also changed and position fallback cannot save her.
const normalizeCaption=(t:string)=>t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const captionKey=(s:Scene)=>normalizeCaption(s.caption);
// A re-transcription can also change a word ("at dawn" -> "at
// dusk"), a contraction or a number form ("forty" -> "40"), and a
// line can split into two scenes. Exact caption matching then
// loses every manual edit on that scene when the scene count also
// changed. Token similarity rescues the match — conservatively:
// enough shared words, and one clear winner (see assignment below),
// so a merely similar neighbouring line never steals her edits.
const captionTokens=(t:string)=>normalizeCaption(t).split(' ').filter(Boolean);
// One-letter re-transcription of the same word ("sank" -> "sunk").
const nearToken=(a:string,b:string)=>{
 if(a===b)return true;
 if(a.length<3||b.length<3||Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,edits=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue;}
  if(++edits>1)return false;
  if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++;}
 }
 return edits+(a.length-i)+(b.length-j)<=1;
};
const captionSimilarity=(a:string,b:string)=>{
 const ta=captionTokens(a),tb=captionTokens(b);
 // Short line ("Boat sank" -> "Boat sunk"): one exact word plus a
 // near word is the same line; "Boat rose" shares only the exact
 // word and must not steal her edits.
 if(ta.length===2&&tb.length===2){
  const exact=ta.filter(w=>tb.includes(w)).length;
  const near=ta.some(w=>tb.some(v=>w!==v&&nearToken(w,v)));
  return exact===1&&near?0.75:0;
 }
 if(ta.length<3||tb.length<3)return 0;
 const counts=new Map<string,number>();
 for(const w of ta)counts.set(w,(counts.get(w)??0)+1);
 let shared=0;
 for(const w of tb){const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}}
 const dice=2*shared/(ta.length+tb.length);
 const containment=shared/Math.min(ta.length,tb.length);
 // Split line: one half is contained in the original caption.
 return containment>=0.8&&dice>=0.6?Math.max(dice,0.7):dice;
};
const elementKey=(e:CanvasElement)=>`${e.type}|${e.label}`;
// Generated role labels carry the subject after a colon ("Director
// subject visual: Boat"). Regeneration may pick a different subject
// for the same line ("...: Ferry") — that layer is still the
// counterpart of the one she moved or deleted, by role.
const roleKey=(key:string)=>{
 const sep=key.indexOf('|');if(sep<0)return null;
 const label=key.slice(sep+1);const colon=label.indexOf(': ');
 return colon>0&&/^(Director|Repo) /.test(label)?`${key.slice(0,sep)}|${label.slice(0,colon)}`:null;
};
/**
 * Delete a scene by hand. A generated scene leaves a tombstone on
 * the first remaining scene so regeneration cannot resurrect it
 * (her own hand-added scenes need none — regeneration never
 * recreates them), and tombstones the deleted scene itself carried
 * move along too. Hand-added scenes with the same caption that
 * already exist (her duplicate of the scene she is deleting) are
 * marked pre-deletion, so preserveManualEdits does not mistake
 * them for re-adding the caption and cancel the tombstone.
 */
export function handDeleteScene(scenes:readonly Scene[],index:number):Scene[]{
 if(scenes.length<=1||!Number.isInteger(index)||index<0||index>=scenes.length)return[...scenes];
 const deleted=scenes[index];
 const tombstone=deleted.manualAdded?undefined:normalizeCaption(deleted.manualCaptionOrigin??deleted.caption);
 const carried=[...(deleted.manualDeletedScenes??[]),...(tombstone?[tombstone]:[])];
 // Orphan records riding on the deleted scene are about a DIFFERENT
 // lost line (its layer deletions / scene choices), not this scene:
 // deleting the carrier by hand used to take them with it, so when
 // that line returned the deleted layer resurrected and her choices
 // reset. They move to a remaining scene like tombstones do —
 // preferring a generated scene, since records stranded on a
 // hand-added scene are never applied by preserveManualEdits'
 // carrier loop (it harvests those separately as a safety net).
 const orphanDeleted=deleted.manualOrphanDeleted??[];
 const orphanChoices=deleted.manualOrphanChoices??[];
 const remaining=scenes.filter((_,idx)=>idx!==index);
 const orphanTarget=remaining.findIndex(s=>!s.manualAdded);
 return remaining.map((s,idx)=>{
  let next=s;
  if(idx===0&&carried.length)next={...next,manualDeletedScenes:[...(next.manualDeletedScenes??[]),...carried]};
  if(idx===(orphanTarget>=0?orphanTarget:0)&&(orphanDeleted.length||orphanChoices.length)){
   const seenDeleted=new Set((next.manualOrphanDeleted??[]).map(r=>JSON.stringify(r)));
   const seenChoices=new Set((next.manualOrphanChoices??[]).map(r=>JSON.stringify(r)));
   next={...next,
    ...(orphanDeleted.length?{manualOrphanDeleted:[...(next.manualOrphanDeleted??[]),
     ...orphanDeleted.filter(r=>!seenDeleted.has(JSON.stringify(r)))]}:{}),
    ...(orphanChoices.length?{manualOrphanChoices:[...(next.manualOrphanChoices??[]),
     ...orphanChoices.filter(r=>!seenChoices.has(JSON.stringify(r)))]}:{})};
  }
  if(tombstone&&next.manualAdded&&captionKey(next)===tombstone)
   next={...next,manualPreDeletionCaptions:[...(next.manualPreDeletionCaptions??[]),tombstone]};
  return next;
 });
}
/**
 * Owner verdict 2026-12-24: manual edits must survive Build Scenes.
 * Regeneration rebuilds every layer, so anything she touched by hand
 * (manualEdit layers, layers she added, generated layers she deleted,
 * scene fields she changed, manual transitions) is carried from the
 * current timeline onto the matching regenerated scene — matched by
 * caption, falling back to position when the scene count is unchanged.
 * Untouched generated layers still refresh with the new direction.
 */
export function preserveManualEdits(current:readonly Scene[],generated:readonly Scene[]):Scene[]{
 // Scenes she added/duplicated by hand are not match sources for
 // regenerated scenes (a duplicate shares its original's caption);
 // they are carried over whole below.
 const matchable=current.filter(s=>!s.manualAdded);
 // Generated scenes she deleted by hand stay deleted: tombstones
 // (normalized captions, count-aware) filter the regenerated list.
 // Re-adding a scene with that caption by hand cancels one tombstone.
 const sceneTombstones=new Map<string,number>();
 // The tombstone list is a timeline-level record riding on one
 // carrier scene — duplicating that scene used to copy the list, so
 // one hand deletion filtered two regenerated scenes. Count each
 // caption's deletions once: the largest count any single carrier
 // holds (distinct deletions accumulate in one list; a duplicated
 // carrier merely replicates it). A clone left as sole carrier
 // still counts, so the deletion is never forgotten.
 for(const s of current){
  const own=new Map<string,number>();
  // Tombstones were stored with older caption normalization.
  for(const raw of s.manualDeletedScenes??[]){const k=normalizeCaption(raw);if(k)own.set(k,(own.get(k)??0)+1);}
  for(const [k,n] of own)sceneTombstones.set(k,Math.max(sceneTombstones.get(k)??0,n));
 }
 const deletionRecord=new Map(sceneTombstones);
 // A hand-added scene cancels a tombstone only when she added it
 // AFTER the deletion (re-adding that caption). A duplicate that
 // already existed when she deleted the original must not cancel
 // it, or the deleted scene resurrects beside her duplicate.
 // manualPreDeletionCaptions counts, per caption, the deletions
 // that happened while a hand-added scene already existed; only
 // tombstones beyond those can be cancelled by re-adding.
 const eligibleByCaption=new Map<string,number>();
 for(const s of current)if(s.manualAdded){
  const k=captionKey(s);const tombstones=sceneTombstones.get(k)??0;
  const shielded=(s.manualPreDeletionCaptions??[]).filter(raw=>normalizeCaption(raw)===k).length;
  // Shielded for every tombstone of this caption: she made this
  // scene before deleting, so it re-adds nothing. A scene added
  // after at least one deletion (unshielded, or shielded for
  // fewer deletions than exist) cancels one tombstone.
  if(shielded<tombstones)eligibleByCaption.set(k,(eligibleByCaption.get(k)??0)+1);
 }
 for(const [k,eligible] of eligibleByCaption){
  const tombstones=sceneTombstones.get(k)??0;
  const cancels=Math.min(eligible,tombstones);
  if(cancels>0)sceneTombstones.set(k,tombstones-cancels);
 }
 const survivingGenerated=generated.filter(gen=>{
  // Reload re-direct regenerates from the current scenes themselves
  // (same ids): those are her timeline, never tombstone-filtered.
  if(current.some(s=>s.id===gen.id))return true;
  const k=captionKey(gen);const n=sceneTombstones.get(k)??0;
  if(n>0){sceneTombstones.set(k,n-1);return false;}
  // Re-transcription can reword the deleted line ("crossed the
  // river" -> "crossed the wide river"): exact tombstones then
  // let the scene she deleted walk back in. A unique high
  // similarity to a tombstone filters it too — unless the caption
  // exactly matches a scene she kept, which is hers, not deleted.
  if(!matchable.some(s=>normalizeCaption(s.manualCaptionOrigin??s.caption)===k)){
   let bestKey='',bestScore=0,secondScore=0;
   for(const [tk,count] of sceneTombstones){
    if(count<=0)continue;
    const score=captionSimilarity(tk,gen.caption);
    if(score>bestScore){secondScore=bestScore;bestScore=score;bestKey=tk;}
    else if(score>secondScore)secondScore=score;
   }
   if(bestKey&&bestScore>=0.7&&bestScore-secondScore>0.1){
    sceneTombstones.set(bestKey,(sceneTombstones.get(bestKey)??1)-1);return false;
   }
  }
  return true;
 });
 const byCaption=new Map<string,Scene[]>();
 // A caption she edited by hand no longer equals the generated
 // caption — match by the caption it had before her edit.
 for(const s of matchable){const k=normalizeCaption(s.manualCaptionOrigin??s.caption);if(k)byCaption.set(k,[...(byCaption.get(k)??[]),s]);}
 // Assign counterparts before merging, in strict order: exact
 // caption for every scene first (a similar line must never steal
 // a scene another line matches exactly), then a unique high
 // token-similarity match (re-transcription / split line), then
 // position when the scene count is unchanged.
 const assigned=new Map<number,Scene>();
 const used=new Set<Scene>();
 // Repeated caption ("The river rose" twice): first-come matching
 // put her edit on the wrong occurrence when regeneration inserted
 // another same-caption scene. Neighbouring captions identify the
 // occurrence — assign the clearest context matches first, so an
 // inserted duplicate with no context cannot steal hers.
 const originKey=(s:Scene)=>normalizeCaption(s.manualCaptionOrigin??s.caption);
 const contextScore=(old:Scene,genIndex:number)=>{
  const oi=matchable.indexOf(old);let score=0;
  if(oi>0&&genIndex>0&&originKey(matchable[oi-1])===captionKey(survivingGenerated[genIndex-1]))score+=2;
  if(oi>=0&&oi<matchable.length-1&&genIndex<survivingGenerated.length-1
   &&originKey(matchable[oi+1])===captionKey(survivingGenerated[genIndex+1]))score+=2;
  return score;
 };
 const exactPairs:{genIndex:number;old:Scene;score:number}[]=[];
 survivingGenerated.forEach((gen,i)=>{
  if(current.some(s=>s.manualAdded&&s.id===gen.id))return;
  for(const old of byCaption.get(captionKey(gen))??[])exactPairs.push({genIndex:i,old,score:contextScore(old,i)});
 });
 exactPairs.sort((a,b)=>b.score-a.score||a.genIndex-b.genIndex||matchable.indexOf(a.old)-matchable.indexOf(b.old));
 for(const pair of exactPairs){
  if(assigned.has(pair.genIndex)||used.has(pair.old))continue;
  assigned.set(pair.genIndex,pair.old);used.add(pair.old);
 }
 survivingGenerated.forEach((gen,i)=>{
  if(assigned.has(i)||current.some(s=>s.manualAdded&&s.id===gen.id))return;
  let best:Scene|undefined,bestScore=0,secondScore=0;
  for(const s of matchable){
   if(used.has(s))continue;
   const score=captionSimilarity(s.manualCaptionOrigin??s.caption,gen.caption);
   if(score>bestScore){secondScore=bestScore;bestScore=score;best=s;}
   else if(score>secondScore)secondScore=score;
  }
  if(best&&bestScore>=0.7&&bestScore-secondScore>0.1){assigned.set(i,best);used.add(best);}
 });
 // Split line: re-transcription broke one of her scenes into two
 // generated scenes. Similarity matched the first half; the second
 // half found no counterpart, so her scene-level choices (hand-set
 // background, manual transition) vanished there and a layer she
 // deleted walked back in. The second half shares the same old
 // scene as a split secondary: scene fields and deletions carry,
 // her hand layers stay with the first half (not duplicated).
 const splitSecondary=new Set<number>();
 const containedIn=(caption:string,whole:string)=>{
  const tokens=captionTokens(caption),wholeTokens=captionTokens(whole);
  if(tokens.length<3||tokens.length>=wholeTokens.length)return false;
  const counts=new Map<string,number>();
  for(const w of wholeTokens)counts.set(w,(counts.get(w)??0)+1);
  let shared=0;
  for(const w of tokens){const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}}
  return shared/tokens.length>=0.8;
 };
 survivingGenerated.forEach((gen,i)=>{
  if(assigned.has(i)||current.some(s=>s.manualAdded&&s.id===gen.id))return;
  for(const [j,old] of assigned){
   if(splitSecondary.has(j)||Math.abs(i-j)!==1)continue;
   const origin=old.manualCaptionOrigin??old.caption;
   if(containedIn(gen.caption,origin)&&containedIn(survivingGenerated[j].caption,origin)){
    assigned.set(i,old);splitSecondary.add(i);break;
   }
  }
 });
 survivingGenerated.forEach((gen,i)=>{
  if(assigned.has(i)||current.some(s=>s.manualAdded&&s.id===gen.id))return;
  if(survivingGenerated.length===matchable.length&&matchable[i]&&!used.has(matchable[i])){
   assigned.set(i,matchable[i]);used.add(matchable[i]);
  }
 });
 // Merged lines: re-transcription joined two of her scenes into
 // one generated scene whose caption contains both. Similarity
 // tied between them, so neither matched and BOTH scenes' manual
 // edits vanished. Unmatched scenes contained in a longer
 // generated caption ride that scene as extra donors.
 const extraOlds=new Map<number,Scene[]>();
 survivingGenerated.forEach((gen,i)=>{
  if(current.some(s=>s.manualAdded&&s.id===gen.id))return;
  const genTokens=captionTokens(gen.caption);
  if(genTokens.length<5)return;
  const contained=matchable.filter(s=>{
   if(used.has(s))return false;
   const tokens=captionTokens(s.manualCaptionOrigin??s.caption);
   if(tokens.length<3||tokens.length>=genTokens.length)return false;
   const counts=new Map<string,number>();
   for(const w of genTokens)counts.set(w,(counts.get(w)??0)+1);
   let shared=0;
   for(const w of tokens){const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}}
   return shared/tokens.length>=0.8;
  });
  // Only a real merge: at least two contained scenes, or one
  // contained scene beside an already-matched primary.
  if(contained.length>=2||(contained.length===1&&assigned.has(i))){
   const extras=contained.slice(0,3);
   if(!assigned.has(i)){assigned.set(i,extras[0]);used.add(extras[0]);extras.shift();}
   for(const s of extras)used.add(s);
   if(extras.length)extraOlds.set(i,extras);
  }
 });
 const mergedWithOld=survivingGenerated.map((gen,i)=>{
  // Reload re-direct regenerates from the current scenes themselves,
  // so a hand-added scene comes back through the bridge with the
  // same id — rebuilt layers replacing hers. Her own scene is not
  // generated content: keep it whole, exactly as she left it.
  const handScene=current.find(s=>s.manualAdded&&s.id===gen.id);
  if(handScene)return{scene:handScene,old:handScene,genIndex:i};
  const old=assigned.get(i);
  if(!old)return{scene:gen,old:undefined,genIndex:i};
  const olds=[old,...(extraOlds.get(i)??[])];
  const isSplitSecondary=splitSecondary.has(i);
  const manual=isSplitSecondary?[]:olds.flatMap(s=>s.elements.filter(e=>e.manualEdit));
  // Count-aware: each deletion / edited original consumes ONE
  // regenerated layer with that key — deleting or duplicating one of
  // several same-label layers must not wipe the rest. Layers she
  // added/duplicated consume none: the generated original stays too.
  // manualOrigin keeps matching working after she renames a layer.
  // One consume entry per deletion / edited original. Field-level
  // manual layers (bulk style/layout/direction choices) merge onto
  // the regenerated layer: her chosen fields win, the rest (text,
  // geometry, motion) refreshes with the new build. Whole-layer
  // manual edits and deletions consume the regenerated layer
  // outright, as before.
  interface Consume{key:string;donor?:CanvasElement;ordinal:number;exactOrdinal:number;zIndex?:number;done:boolean;deletion?:boolean}
  const roleOrdinal=(elements:readonly CanvasElement[],target:CanvasElement)=>{
   const role=roleKey(elementKey(target));if(!role)return 0;
   return elements.filter(e=>roleKey(elementKey(e))===role).indexOf(target);
  };
  const consumes:Consume[]=[];
  if(!isSplitSecondary)for(const s of olds)for(const e of s.elements)if(e.manualEdit&&!e.manualAdded)consumes.push({
   key:e.manualOrigin??elementKey(e),
   donor:e.manualFields?.length?e:undefined,
   ordinal:roleOrdinal(s.elements,e),
   exactOrdinal:s.elements.filter(x=>(x.manualOrigin??elementKey(x))===(e.manualOrigin??elementKey(e))).indexOf(e),
   zIndex:e.zIndex,done:false,
  });
  for(const s of olds)for(const k of s.manualDeleted??[])consumes.push({key:k,ordinal:0,exactOrdinal:0,done:false,deletion:true});
  const mergedFieldLevel=new Set<CanvasElement>();
  const consumedGen=new Set<CanvasElement>();
  const mergedGen=new Map<CanvasElement,CanvasElement>();
  const applyConsume=(entry:Consume,e:CanvasElement)=>{
   entry.done=true;consumedGen.add(e);
   if(!entry.donor)return;
   mergedFieldLevel.add(entry.donor);
   const mergedLayer:CanvasElement={...e,manualEdit:true,manualOrigin:entry.donor.manualOrigin??elementKey(e),manualFields:[...entry.donor.manualFields!]};
   for(const f of entry.donor.manualFields!)(mergedLayer as unknown as Record<string,unknown>)[f]=(entry.donor as unknown as Record<string,unknown>)[f];
   mergedGen.set(e,mergedLayer);
  };
  // Exact label first — but occurrence-aware. She may have moved
  // or restyled the SECOND of two same-label objects; consuming
  // the first regenerated one erased the object she kept and left
  // her moved layer duplicating the second. Prefer the candidate
  // at her layer's zIndex, then the same ordinal among that label.
  // A deletion record has no layer: prefer a candidate no kept
  // same-label layer accounts for, so deleting the second object
  // does not delete the first.
  const exactCandidates=(entry:Consume)=>gen.elements.filter(e=>!consumedGen.has(e)&&elementKey(e)===entry.key);
  for(const entry of consumes){
   if(entry.done||entry.zIndex===undefined)continue;
   const sameZ=exactCandidates(entry).find(e=>e.zIndex===entry.zIndex);
   if(sameZ)applyConsume(entry,sameZ);
  }
  for(const entry of consumes){
   if(entry.done)continue;
   const candidates=exactCandidates(entry);
   if(!candidates.length)continue;
   if(entry.deletion){
    const keptZ=new Set(olds.flatMap(s=>s.elements).filter(e=>elementKey(e)===entry.key).map(e=>e.zIndex));
    applyConsume(entry,candidates.find(e=>!keptZ.has(e.zIndex))??candidates[0]);
   }else{
    const sameOrdinal=candidates.find(e=>gen.elements.filter(x=>elementKey(x)===entry.key).indexOf(e)===entry.exactOrdinal);
    applyConsume(entry,sameOrdinal??candidates[0]);
   }
  }
  // Role fallback: regeneration relabelled the subject ("Boat" ->
  // "Ferry"), so exact matching left her moved object AND the new
  // one on stage, and a deleted object came back under its new
  // name. The same-role regenerated layer is its counterpart;
  // prefer the same ordinal among that role so a composed scene
  // does not consume the wrong object.
  for(const entry of consumes){
   if(entry.done)continue;
   const role=roleKey(entry.key);if(!role)continue;
   const candidates=gen.elements.filter(e=>!consumedGen.has(e)&&roleKey(elementKey(e))===role);
   if(!candidates.length)continue;
   // A deletion record carries no ordinal. In a composed scene she
   // may have deleted the SECOND object while the first stayed:
   // deleting by ordinal 0 removed the kept object and the deleted
   // one returned renamed. A candidate sitting at a kept same-role
   // layer's zIndex is that kept layer's counterpart — prefer a
   // candidate no kept layer accounts for.
   if(entry.deletion){
    const keptZ=new Set(olds.flatMap(s=>s.elements).filter(e=>roleKey(elementKey(e))===role).map(e=>e.zIndex));
    const unaccounted=candidates.find(e=>!keptZ.has(e.zIndex));
    if(unaccounted){applyConsume(entry,unaccounted);continue;}
   }
   const sameOrdinal=candidates.find(e=>roleOrdinal(gen.elements,e)===entry.ordinal);
   applyConsume(entry,sameOrdinal??candidates[0]);
  }
  const kept=gen.elements.flatMap(e=>mergedGen.has(e)?[mergedGen.get(e)!]:consumedGen.has(e)?[]:[e]);
  // Her whole layers keep their own identity/position; field-level
  // layers whose regenerated counterpart vanished ride along whole
  // rather than losing her choice; untouched layers refresh.
  const carried=manual.filter(e=>!mergedFieldLevel.has(e));
  const elements=[...kept,...carried].sort((a,b)=>a.zIndex-b.zIndex);
  const merged:Scene={...gen,elements};
  const allDeleted=olds.flatMap(s=>s.manualDeleted??[]);
  if(allDeleted.length)merged.manualDeleted=allDeleted;
  // Orphan deletion records riding on the matched scene(s) carry
  // through the merge untouched; they apply below only if the
  // lost line itself returns. Split secondary does not duplicate
  // the record — the first half carries it.
  if(!isSplitSecondary){
   const orphans=olds.flatMap(s=>s.manualOrphanDeleted??[]);
   if(orphans.length)merged.manualOrphanDeleted=orphans;
   const orphanChoices=olds.flatMap(s=>s.manualOrphanChoices??[]);
   if(orphanChoices.length)merged.manualOrphanChoices=orphanChoices;
  }
  if(!isSplitSecondary&&old.manualDeletedScenes?.length)merged.manualDeletedScenes=[...old.manualDeletedScenes];
  if(old.manualOrder!==undefined)merged.manualOrder=old.manualOrder+(isSplitSecondary?0.001:0);
  if(!isSplitSecondary&&old.manualCaptionOrigin)merged.manualCaptionOrigin=old.manualCaptionOrigin;
  // Extra (merged-line) donors first, primary scene wins conflicts.
  for(const s of [...olds].reverse())if(s.manualFields?.length){
   merged.manualFields=[...new Set([...(merged.manualFields??[]),...s.manualFields])];
   for(const f of s.manualFields)(merged as unknown as Record<string,unknown>)[f]=(s as unknown as Record<string,unknown>)[f];
  }
  const manualTransition=olds.find(s=>s.transitionSource==='manual');
  if(manualTransition&&!merged.manualFields?.includes('transition')){
   merged.transition=manualTransition.transition;merged.transitionDuration=manualTransition.transitionDuration;
   merged.transitionSource='manual';merged.transitionReason=undefined;
  }
  return{scene:merged,old,olds,genIndex:i};
 });
 // Her hand-set scene order wins over script order. Unmatched new
 // scenes keep their generated position as their order key.
 if(mergedWithOld.some(m=>m.old?.manualOrder!==undefined)){
  mergedWithOld.sort((a,b)=>(a.old?.manualOrder??a.genIndex)-(b.old?.manualOrder??b.genIndex));
 }
 let mergedScenes=mergedWithOld.map(m=>m.scene);
 // A scene that found no counterpart (its line merged into a
 // neighbour or dropped in re-transcription) used to take her own
 // added layers with it — her photo/sticker vanished silently.
 // Generated layers she merely edited belong to that line and go
 // with it, but content she added herself is hers: rescue it onto
 // the surviving scene nearest its old place, as hand-added scenes
 // are already carried whole.
 const matchedOld=new Set(mergedWithOld.flatMap(m=>m.olds??(m.old?[m.old]:[])));
 // Nearest surviving scene by the neighbours she actually placed
 // the lost scene between — not its raw index into the merged
 // list, whose order is script/manualOrder order: a sticker from
 // a vanished opening scene landed on whichever scene happened
 // to sit at that index, not the neighbour beside it.
 const mergedIndexByOld=new Map<Scene,number>();
 mergedWithOld.forEach((m,idx)=>{
  for(const s of m.olds??(m.old?[m.old]:[]))if(!mergedIndexByOld.has(s))mergedIndexByOld.set(s,idx);
 });
 const nearestMergedIndex=(currentIndex:number)=>{
  for(let d=1;d<current.length;d++){
   const prev=current[currentIndex-d],next=current[currentIndex+d];
   if(prev&&mergedIndexByOld.has(prev))return mergedIndexByOld.get(prev)!;
   if(next&&mergedIndexByOld.has(next))return mergedIndexByOld.get(next)!;
  }
  return Math.min(currentIndex,mergedScenes.length-1);
 };
 const rescued:CanvasElement[]=[];
 const rescueAt:number[]=[];
 current.forEach((s,index)=>{
  if(s.manualAdded||matchedOld.has(s))return;
  for(const e of s.elements)if(e.manualAdded&&e.manualEdit){rescued.push(e);rescueAt.push(index);}
 });
 if(rescued.length&&mergedScenes.length){
  mergedScenes=mergedScenes.map(s=>({...s,elements:[...s.elements]}));
  rescued.forEach((e,k)=>{
   const target=mergedScenes[nearestMergedIndex(rescueAt[k])];
   if(!target.elements.some(x=>x.id===e.id))target.elements.push(e);
  });
  for(const s of mergedScenes)s.elements.sort((a,b)=>a.zIndex-b.zIndex);
 }
 // Same loss for her layer deletions: an unmatched scene took its
 // manualDeleted record with it, so the layer she removed returned
 // on a later build when the line came back merged into a
 // neighbour. The record rides the nearest surviving scene — but
 // as an orphan record carrying the lost line's caption, NOT as
 // the carrier's own manualDeleted: as a plain record it deleted
 // the same-label layer in the carrier scene on the next build,
 // a layer she never deleted there. Records already riding on a
 // scene that now loses its own line re-ride the same way.
 const orphanRecords:{caption:string;keys:string[];at:number}[]=[];
 current.forEach((s,index)=>{
  if(s.manualAdded||matchedOld.has(s))return;
  if(s.manualDeleted?.length)
   orphanRecords.push({caption:normalizeCaption(s.manualCaptionOrigin??s.caption),keys:s.manualDeleted,at:index});
  for(const record of s.manualOrphanDeleted??[])orphanRecords.push({...record,at:index});
 });
 if(orphanRecords.length&&mergedScenes.length){
  mergedScenes=mergedScenes.map(s=>({...s}));
  for(const {caption,keys,at} of orphanRecords){
   const target=mergedScenes[nearestMergedIndex(at)];
   target.manualOrphanDeleted=[...(target.manualOrphanDeleted??[]),{caption,keys}];
  }
 }
 // Orphan records can also be stranded on a hand-added scene:
 // duplicating a carrier copied its records onto the duplicate, and
 // deleting the original then left the only copy there — hand
 // scenes are appended after the apply loops below, so the record
 // never landed and the deleted layer returned when its line did.
 // Harvest those records onto the nearest surviving generated
 // scene (deduped against records already riding there, so a
 // duplicate beside its original does not apply twice); the hand
 // scene itself is stripped of them when carried below.
 if(mergedScenes.length){
  const generatedIdSet=new Set(generated.map(s=>s.id));
  const seenDeleted=new Set(mergedScenes.flatMap(s=>s.manualOrphanDeleted??[]).map(r=>JSON.stringify(r)));
  const seenChoices=new Set(mergedScenes.flatMap(s=>s.manualOrphanChoices??[]).map(r=>JSON.stringify(r)));
  const stranded:{deleted:NonNullable<Scene['manualOrphanDeleted']>;choices:NonNullable<Scene['manualOrphanChoices']>;at:number}[]=[];
  current.forEach((s,index)=>{
   if(!s.manualAdded||generatedIdSet.has(s.id))return;
   const deleted=(s.manualOrphanDeleted??[]).filter(r=>!seenDeleted.has(JSON.stringify(r)));
   const choices=(s.manualOrphanChoices??[]).filter(r=>!seenChoices.has(JSON.stringify(r)));
   for(const r of deleted)seenDeleted.add(JSON.stringify(r));
   for(const r of choices)seenChoices.add(JSON.stringify(r));
   if(deleted.length||choices.length)stranded.push({deleted,choices,at:index});
  });
  if(stranded.length){
   mergedScenes=mergedScenes.map(s=>({...s}));
   for(const {deleted,choices,at} of stranded){
    const target=mergedScenes[nearestMergedIndex(at)];
    if(deleted.length)target.manualOrphanDeleted=[...(target.manualOrphanDeleted??[]),...deleted];
    if(choices.length)target.manualOrphanChoices=[...(target.manualOrphanChoices??[]),...choices];
   }
  }
 }
 // An orphan record applies only when its lost line returns: a
 // generated caption that is, contains, or closely rewords it
 // (merged back into a neighbour, or back as its own scene). The
 // deletion then lands on that scene and becomes its own record;
 // until then the carrier scene's layers are untouched.
 if(mergedScenes.some(s=>s.manualOrphanDeleted?.length)){
  mergedScenes=mergedScenes.map(s=>({...s,elements:[...s.elements]}));
  for(const carrier of mergedScenes){
   if(!carrier.manualOrphanDeleted?.length)continue;
   const remaining:NonNullable<Scene['manualOrphanDeleted']>=[];
   for(const record of carrier.manualOrphanDeleted){
    const target=mergedScenes.find(s=>{
     const k=captionKey(s);
     return k===record.caption||containedIn(record.caption,s.caption)
      ||captionSimilarity(record.caption,s.caption)>=0.7;
    });
    if(!target){remaining.push(record);continue;}
    for(const key of record.keys){
     const role=roleKey(key);
     const idx=target.elements.findIndex(e=>elementKey(e)===key);
     const at=idx>=0?idx:(role?target.elements.findIndex(e=>roleKey(elementKey(e))===role):-1);
     if(at>=0)target.elements.splice(at,1);
    }
    target.manualDeleted=[...new Set([...(target.manualDeleted??[]),...record.keys])];
   }
   carrier.manualOrphanDeleted=remaining.length?remaining:undefined;
  }
 }
 // Same loss for her scene choices: a scene whose line vanished
 // took its hand-set background, manual transition and moved/
 // restyled generated layers with it, so when the line returned on
 // a later build every choice was gone (probe: background, slide
 // transition and moved boat all reset). The choices ride the
 // nearest surviving scene as an orphan record carrying the lost
 // line's caption — never applied to the carrier — and land only
 // when that line returns. Her own added layers already rescue
 // above, so they are not recorded here.
 type OrphanChoice=NonNullable<Scene['manualOrphanChoices']>[number];
 const orphanChoiceRecords:{record:OrphanChoice;at:number}[]=[];
 current.forEach((s,index)=>{
  if(s.manualAdded||matchedOld.has(s))return;
  const fields:Record<string,unknown>={};
  for(const f of s.manualFields??[])fields[f]=(s as unknown as Record<string,unknown>)[f];
  const elements=s.elements.filter(e=>e.manualEdit&&!e.manualAdded);
  if(Object.keys(fields).length||s.transitionSource==='manual'||elements.length
   ||s.manualCaptionOrigin||s.manualOrder!==undefined){
   orphanChoiceRecords.push({at:index,record:{
    caption:normalizeCaption(s.manualCaptionOrigin??s.caption),
    ...(Object.keys(fields).length?{fields}:{}),
    ...(s.transitionSource==='manual'
     ?{transition:s.transition,transitionDuration:s.transitionDuration}:{}),
    ...(elements.length?{elements}:{}),
    // Her edited caption returned via fields, but its origin and
    // her scene order did not: the next build matched the scene
    // by her edited caption against the generated one, found
    // nothing once the scene count changed, and reset every
    // choice the orphan record had just restored.
    ...(s.manualCaptionOrigin?{captionOrigin:s.manualCaptionOrigin}:{}),
    ...(s.manualOrder!==undefined?{manualOrder:s.manualOrder}:{}),
   }});
  }
  for(const record of s.manualOrphanChoices??[])orphanChoiceRecords.push({record,at:index});
 });
 if(orphanChoiceRecords.length&&mergedScenes.length){
  mergedScenes=mergedScenes.map(s=>({...s}));
  for(const {record,at} of orphanChoiceRecords){
   const target=mergedScenes[nearestMergedIndex(at)];
   target.manualOrphanChoices=[...(target.manualOrphanChoices??[]),record];
  }
 }
 let orphanOrderApplied=false;
 if(mergedScenes.some(s=>s.manualOrphanChoices?.length)){
  mergedScenes=mergedScenes.map(s=>({...s,elements:[...s.elements]}));
  mergedScenes.forEach(carrier=>{
   if(!carrier.manualOrphanChoices?.length)return;
   const remaining:OrphanChoice[]=[];
   for(const record of carrier.manualOrphanChoices){
    // The returning line is a generated caption that is, contains,
    // or closely rewords the lost one — but not a kept scene whose
    // own line already is that caption (a duplicate occurrence she
    // kept is not the lost scene returning).
    const targetIndex=mergedScenes.findIndex((s,idx)=>{
     const olds=mergedWithOld[idx]?.olds??(mergedWithOld[idx]?.old?[mergedWithOld[idx].old!]:[]);
     if(olds.some(o=>normalizeCaption(o.manualCaptionOrigin??o.caption)===record.caption))return false;
     const k=captionKey(s);
     return k===record.caption||containedIn(record.caption,s.caption)
      ||captionSimilarity(record.caption,s.caption)>=0.7;
    });
    if(targetIndex<0){remaining.push(record);continue;}
    const target=mergedScenes[targetIndex];
    if(record.fields){
     target.manualFields=[...new Set([...(target.manualFields??[]),...Object.keys(record.fields)])];
     for(const [f,v] of Object.entries(record.fields))
      (target as unknown as Record<string,unknown>)[f]=v;
    }
    if(record.transition&&!target.manualFields?.includes('transition')){
     target.transition=record.transition;
     target.transitionDuration=record.transitionDuration;
     target.transitionSource='manual';target.transitionReason=undefined;
    }
    for(const layer of record.elements??[]){
     const key=layer.manualOrigin??elementKey(layer);
     const role=roleKey(key);
     const idx=target.elements.findIndex(e=>elementKey(e)===key);
     const at=idx>=0?idx:(role?target.elements.findIndex(e=>roleKey(elementKey(e))===role):-1);
     if(at<0){target.elements.push(layer);continue;}
     if(layer.manualFields?.length){
      const mergedLayer:CanvasElement={...target.elements[at],manualEdit:true,
       manualOrigin:layer.manualOrigin??elementKey(target.elements[at]),
       manualFields:[...layer.manualFields]};
      for(const f of layer.manualFields)
       (mergedLayer as unknown as Record<string,unknown>)[f]=(layer as unknown as Record<string,unknown>)[f];
      target.elements[at]=mergedLayer;
     }else target.elements[at]=layer;
    }
    target.elements.sort((a,b)=>a.zIndex-b.zIndex);
    if(!target.manualCaptionOrigin){
     if(record.captionOrigin)target.manualCaptionOrigin=record.captionOrigin;
     else if(record.fields&&'caption'in record.fields)target.manualCaptionOrigin=record.caption;
    }
    if(record.manualOrder!==undefined&&target.manualOrder===undefined){
     target.manualOrder=record.manualOrder;orphanOrderApplied=true;
    }
   }
   carrier.manualOrphanChoices=remaining.length?remaining:undefined;
  });
  // Her restored order applies this build too, not only the next:
  // re-sort scene/old pairs together so later hand-scene keying
  // still pairs each merged scene with its own counterpart record.
  if(orphanOrderApplied){
   const pairs=mergedScenes.map((scene,idx)=>({scene,old:mergedWithOld[idx]}));
   pairs.sort((a,b)=>(a.scene.manualOrder??a.old?.old?.manualOrder??a.old?.genIndex??0)
    -(b.scene.manualOrder??b.old?.old?.manualOrder??b.old?.genIndex??0));
   mergedScenes=pairs.map(p=>p.scene);
   mergedWithOld.splice(0,mergedWithOld.length,...pairs.map(p=>p.old));
  }
 }
 // Tombstones whose carrier scene did not survive matching ride on
 // the first remaining scene, so the deletion is not forgotten.
 // Distinct deletions can ride distinct carriers (delete one scene,
 // reorder, delete another): if one carrier's line then disappears
 // in re-transcription while another carrier survives, the lost
 // carrier's tombstones must still top up the timeline — checking
 // only "some scene carries a list" let that deleted scene walk
 // back in on the next build. Count carried tombstones the same
 // max-per-carrier way as the filter above, and append only the
 // missing count, so a duplicated carrier never double-counts.
 if(deletionRecord.size&&mergedScenes.length){
  const carriedCounts=new Map<string,number>();
  const countCarrier=(s:Scene)=>{
   const own=new Map<string,number>();
   for(const raw of s.manualDeletedScenes??[]){const k=normalizeCaption(raw);if(k)own.set(k,(own.get(k)??0)+1);}
   for(const [k,n] of own)carriedCounts.set(k,Math.max(carriedCounts.get(k)??0,n));
  };
  for(const s of mergedScenes)countCarrier(s);
  // Her hand-added scenes are carried whole below, tombstones too.
  for(const s of current)if(s.manualAdded)countCarrier(s);
  const missing=[...deletionRecord].flatMap(([k,n])=>
   Array<string>(Math.max(0,n-(carriedCounts.get(k)??0))).fill(k));
  if(missing.length){
   mergedScenes[0]={...mergedScenes[0],
    manualDeletedScenes:[...(mergedScenes[0].manualDeletedScenes??[]),...missing]};
  }
 }
 // Carry her hand-added/duplicated scenes over whole, near where she
 // put them. Skip any already in the generated list by id (reload
 // re-direct regenerates from the same scenes — no doubling there).
 const generatedIds=new Set(generated.map(s=>s.id));
 const handScenes=current.map((s,index)=>({s,index})).filter(({s})=>s.manualAdded&&!generatedIds.has(s.id))
  // Orphan records harvested above must not also ride the hand
  // scene, or they strand there again next build (and a later
  // duplicate of it would copy them once more).
  .map(({s,index})=>({index,s:mergedScenes.length&&(s.manualOrphanDeleted?.length||s.manualOrphanChoices?.length)
   ?{...s,manualOrphanDeleted:undefined,manualOrphanChoices:undefined}:s}));
 if(handScenes.length){
  // One order key space for every scene: generated by their matched
  // scene's manualOrder or generated position, hers by manualOrder.
  // A hand scene without manualOrder (duplicated/added after she
  // reordered, so the duplicate handler cleared it) used to key by
  // its old timeline index — that collides with the next scene's
  // manualOrder and the copy landed AFTER that scene, not where she
  // put it. Splicing by old index had the same flaw when a new
  // generated scene shifted positions. Key hers between the
  // neighbouring scenes she actually placed it between instead.
  const oldKey=new Map<Scene,number>();
  for(const m of mergedWithOld){
   const key=m.old?.manualOrder??m.genIndex;
   for(const s of m.olds??(m.old?[m.old]:[]))if(!oldKey.has(s))oldKey.set(s,key);
  }
  const knownKey=current.map(s=>s.manualAdded?s.manualOrder:oldKey.get(s));
  const handKey=(index:number)=>{
   const own=current[index].manualOrder;if(own!==undefined)return own;
   let prev=index-1;while(prev>=0&&knownKey[prev]===undefined)prev--;
   let next=index+1;while(next<current.length&&knownKey[next]===undefined)next++;
   const prevKey=prev>=0?knownKey[prev]:undefined;
   const nextKey=next<current.length?knownKey[next]:undefined;
   if(prevKey!==undefined&&nextKey!==undefined)
    return prevKey+(nextKey-prevKey)*(index-prev)/(next-prev);
   // Open end: approach the neighbour's key+1 / key-1 without
   // reaching it, so several hand scenes keep their own order.
   if(prevKey!==undefined)return prevKey+1-1/(index-prev+1);
   if(nextKey!==undefined)return nextKey-1+1/(next-index+1);
   return index-0.5;
  };
  const keyed=[
   ...mergedWithOld.map((m,idx)=>({scene:mergedScenes[idx],key:mergedScenes[idx]?.manualOrder??m.old?.manualOrder??m.genIndex})),
   ...handScenes.map(({s,index})=>({scene:s,key:handKey(index)})),
  ];
  keyed.sort((a,b)=>a.key-b.key);
  mergedScenes=keyed.map(k=>k.scene);
 }
 return mergedScenes;
}
/** Generation is transactional: only validated new scenes become editable. */
export function prepareGeneratedTimelineCommit(current:readonly Scene[],generated:readonly Scene[],replace:boolean){
 const duration=generated.reduce((sum,s)=>sum+s.duration,0);assertGeneratedScenes(generated,duration);
 const scenes=replace?preserveManualEdits(current,generated):[...current,...generated];
 if(new Set(scenes.map(s=>s.id)).size!==scenes.length)throw Error('Duplicate scene identity. Existing timeline was not changed.');
 const sceneIndex=replace?0:current.length;
 return {scenes,sceneIndex,time:getSceneStartTime(scenes,sceneIndex)};
}
/** A model review is optional, never permission to discard already validated work. */
export async function retainValidatedGeneration<T>(baseline:T,validate:(v:T)=>void,review:((v:T)=>Promise<T>)|undefined,signal:AbortSignal,onRejected:(message:string)=>void):Promise<T>{
 signal.throwIfAborted();validate(baseline);
 if(!review)return baseline;
 try{const reviewed=await review(structuredClone(baseline));signal.throwIfAborted();validate(reviewed);return reviewed;}
 catch(error){signal.throwIfAborted();onRejected(error instanceof Error?error.message:String(error));return baseline;}
}
