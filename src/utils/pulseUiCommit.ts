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
 // A rescued hand-added layer parked on the deleted scene belongs
 // to a DIFFERENT lost line (manualRescuedFrom), not to this
 // scene: deleting the carrier by hand used to take her sticker
 // with it, so when its own line returned on a later build it
 // came back without the layer (probe). It re-parks on the
 // nearest remaining scene like the orphan records do —
 // preferring a generated scene, since preserveManualEdits' goes-
 // home loop only scans generated scenes and a layer stranded on
 // a hand-added scene would never travel home. Her own unstamped
 // layers on the deleted scene are that scene's and go with it:
 // she deleted the scene on purpose.
 const rescuedLayers=deleted.elements.filter(e=>e.manualRescuedFrom);
 const remaining=scenes.filter((_,idx)=>idx!==index);
 const orphanTarget=remaining.findIndex(s=>!s.manualAdded);
 const rescueTarget=(()=>{
  if(!rescuedLayers.length)return -1;
  const nearest=(generatedOnly:boolean)=>{
   for(let d=1;d<scenes.length;d++){
    const prev=scenes[index-d],next=scenes[index+d];
    if(prev&&(!generatedOnly||!prev.manualAdded))return remaining.indexOf(prev);
    if(next&&(!generatedOnly||!next.manualAdded))return remaining.indexOf(next);
   }
   return -1;
  };
  const generated=nearest(true);
  return generated>=0?generated:nearest(false);
 })();
 return remaining.map((s,idx)=>{
  let next=s;
  if(idx===rescueTarget&&rescuedLayers.length){
   const fresh=rescuedLayers.filter(e=>!next.elements.some(x=>x.id===e.id));
   if(fresh.length)next={...next,elements:[...next.elements,...fresh]
    .sort((a,b)=>a.zIndex-b.zIndex)};
  }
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
 // A deleted line can also return reshaped by re-transcription:
 // split into consecutive pieces, or merged into one scene with a
 // line she kept. Per-scene filtering failed both ways (probe):
 // the first split piece matched the tombstone and consumed it,
 // so the last piece ("at dawn") walked back in; and the merged
 // scene was similar enough to the tombstone that the whole
 // scene — kept line included — was filtered away. A split run
 // is filtered whole for one tombstone; a merged scene survives
 // (the tombstone record rides on, so a later split back into
 // pieces is filtered then).
 const tokenCounts=(tokens:string[])=>{
  const counts=new Map<string,number>();
  for(const w of tokens)counts.set(w,(counts.get(w)??0)+1);
  return counts;
 };
 const containmentOf=(needle:string[],hay:string[])=>{
  if(!needle.length)return 0;
  const counts=tokenCounts(hay);let shared=0;
  for(const w of needle){const c=counts.get(w)??0;if(c>0){shared++;counts.set(w,c-1);}}
  return shared/needle.length;
 };
 const keptOrigins=matchable.map(s=>normalizeCaption(s.manualCaptionOrigin??s.caption));
 const isKeptExact=(gen:Scene)=>keptOrigins.includes(captionKey(gen));
 const mergedWithKept=(gen:Scene)=>{
  const genTokens=captionTokens(gen.caption);
  // Another generated scene already carries the kept line whole:
  // this merged copy is not its only home, so it may be filtered.
  const keptElsewhere=(kept:string)=>generated.some(other=>other!==gen&&captionKey(other)===kept);
  for(const kept of keptOrigins){
   const keptTokens=captionTokens(kept);
   if(keptTokens.length<2||genTokens.length<=keptTokens.length)continue;
   if(containmentOf(keptTokens,genTokens)<0.8||keptElsewhere(kept))continue;
   for(const [tk,count] of sceneTombstones){
    if(count<=0)continue;
    const tombTokens=captionTokens(tk);
    if(genTokens.length>tombTokens.length&&containmentOf(tombTokens,genTokens)>=0.8)return true;
   }
  }
  return false;
 };
 const splitRunAt=(start:number)=>{
  let best:{key:string;end:number;coverage:number}|undefined,secondCoverage=0;
  for(const [tk,count] of sceneTombstones){
   if(count<=0)continue;
   const tombTokens=captionTokens(tk);
   if(tombTokens.length<4)continue;
   const usedCounts=new Map<string,number>();let end=start;
   while(end<generated.length){
    const piece=generated[end];
    if(current.some(s=>s.id===piece.id)||isKeptExact(piece))break;
    const pieceTokens=captionTokens(piece.caption);
    if(pieceTokens.length<2||pieceTokens.length>=tombTokens.length)break;
    if(containmentOf(pieceTokens,tombTokens)<0.8)break;
    // A piece that is really a kept line reworded is hers.
    if(keptOrigins.some(kept=>captionSimilarity(kept,piece.caption)>=0.7))break;
    for(const w of pieceTokens)usedCounts.set(w,(usedCounts.get(w)??0)+1);
    end++;
   }
   if(end-start<2)continue;
   let covered=0;
   for(const [w,c] of tokenCounts(tombTokens))covered+=Math.min(c,usedCounts.get(w)??0);
   const coverage=covered/tombTokens.length;
   if(coverage<0.8)continue;
   if(!best||coverage>best.coverage){secondCoverage=best?.coverage??0;best={key:tk,end,coverage};}
   else if(coverage>secondCoverage)secondCoverage=coverage;
  }
  return best&&best.coverage-secondCoverage>0.1?best:undefined;
 };
 const survivingGenerated:Scene[]=[];
 for(let gi=0;gi<generated.length;gi++){
  const gen=generated[gi];
  // Reload re-direct regenerates from the current scenes themselves
  // (same ids): those are her timeline, never tombstone-filtered.
  if(current.some(s=>s.id===gen.id)){survivingGenerated.push(gen);continue;}
  const k=captionKey(gen);const n=sceneTombstones.get(k)??0;
  if(n>0){sceneTombstones.set(k,n-1);continue;}
  if(mergedWithKept(gen)){survivingGenerated.push(gen);continue;}
  const run=splitRunAt(gi);
  if(run){
   sceneTombstones.set(run.key,(sceneTombstones.get(run.key)??1)-1);
   gi=run.end-1;continue;
  }
  // Re-transcription can reword the deleted line ("crossed the
  // river" -> "crossed the wide river"): exact tombstones then
  // let the scene she deleted walk back in. A unique high
  // similarity to a tombstone filters it too — unless the caption
  // exactly matches a scene she kept, which is hers, not deleted.
  if(!isKeptExact(gen)){
   let bestKey='',bestScore=0,secondScore=0;
   for(const [tk,count] of sceneTombstones){
    if(count<=0)continue;
    const score=captionSimilarity(tk,gen.caption);
    if(score>bestScore){secondScore=bestScore;bestScore=score;bestKey=tk;}
    else if(score>secondScore)secondScore=score;
   }
   if(bestKey&&bestScore>=0.7&&bestScore-secondScore>0.1){
    sceneTombstones.set(bestKey,(sceneTombstones.get(bestKey)??1)-1);continue;
   }
  }
  survivingGenerated.push(gen);
 }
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
 // A longer line can split into three or more pieces, though:
 // then no single piece is similar enough to match at all (every
 // choice vanished, probe), or the first two pieces matched and
 // the third — adjacent only to a secondary — lost her
 // background/transition/deletion/layer style and the deleted
 // layer walked back in there. So a contiguous run of pieces
 // that together cover her line is one split, however many
 // pieces: first piece primary, the rest secondaries.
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
 // A final piece can be two words ("at dawn"): inside a covering
 // run that is enough, alone it would be too weak to match.
 const splitPiece=(caption:string,wholeTokens:string[])=>{
  const tokens=captionTokens(caption);
  if(tokens.length<2||tokens.length>=wholeTokens.length)return false;
  const counts=new Map<string,number>();
  for(const w of wholeTokens)counts.set(w,(counts.get(w)??0)+1);
  let shared=0;
  for(const w of tokens){const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}}
  return shared/tokens.length>=0.8;
 };
 const handGenIds=new Set(current.filter(s=>s.manualAdded).map(s=>s.id));
 const handGen=(gen:Scene)=>handGenIds.has(gen.id);
 for(;;){
  let best:{old:Scene;start:number;end:number;coverage:number}|undefined;
  for(const old of matchable){
   const origin=old.manualCaptionOrigin??old.caption;
   const wholeTokens=captionTokens(origin);
   if(wholeTokens.length<5)continue;
   const primary=[...assigned].find(([idx,o])=>o===old&&!splitSecondary.has(idx))?.[0];
   // An old scene already matched elsewhere is not a split donor;
   // one matched as a primary may still gather its other pieces.
   if(used.has(old)&&primary===undefined)continue;
   for(let start=0;start<survivingGenerated.length;start++){
    const counts=new Map<string,number>();
    for(const w of wholeTokens)counts.set(w,(counts.get(w)??0)+1);
    let shared=0;
    for(let end=start;end<survivingGenerated.length;end++){
     const gen=survivingGenerated[end];
     if(handGen(gen)||(assigned.has(end)&&end!==primary))break;
     if(!splitPiece(gen.caption,wholeTokens))break;
     for(const w of captionTokens(gen.caption)){
      const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}
     }
     if(end===start)continue;
     if(primary!==undefined&&(primary<start||primary>end))continue;
     const coverage=shared/wholeTokens.length;
     if(coverage<0.8)continue;
     // Best coverage, then the shortest run achieving it: a
     // neighbouring subset line must not be swallowed once her
     // line is already covered.
     if(!best||coverage>best.coverage
      ||(coverage===best.coverage&&end-start<best.end-best.start))
      best={old,start,end,coverage};
    }
   }
  }
  if(!best)break;
  const primary=[...assigned].find(([idx,o])=>o===best!.old&&!splitSecondary.has(idx))?.[0]
   ??best.start;
  let gathered=false;
  for(let i=best.start;i<=best.end;i++){
   if(assigned.has(i))continue;
   assigned.set(i,best.old);
   if(i!==primary)splitSecondary.add(i);
   gathered=true;
  }
  used.add(best.old);
  if(!gathered)break;
 }
 // Fallback for a reworded split whose pieces cover less of her
 // line: a piece beside any piece of the same split (not only
 // the primary) still shares her scene.
 for(let grew=true;grew;){
  grew=false;
  survivingGenerated.forEach((gen,i)=>{
   if(assigned.has(i)||handGen(gen))return;
   for(const [j,old] of assigned){
    if(Math.abs(i-j)!==1)continue;
    const origin=old.manualCaptionOrigin??old.caption;
    // Pieces partition her line (a repeated article at a seam
    // aside): once the gathered pieces already account for its
    // length, a neighbouring subset line is its own scene, not
    // another piece of hers.
    const pieces=[...assigned].filter(([,o])=>o===old);
    const gatheredTokens=pieces.reduce((n,[idx])=>n+captionTokens(survivingGenerated[idx].caption).length,0);
    if(gatheredTokens+captionTokens(gen.caption).length
     >captionTokens(origin).length+pieces.length)continue;
    if(containedIn(gen.caption,origin)&&containedIn(survivingGenerated[j].caption,origin)){
     assigned.set(i,old);splitSecondary.add(i);grew=true;break;
    }
   }
  });
 }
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
 // A kept line merged with a line she deleted is the same merge
 // with one donor missing from the timeline: the tombstone is
 // the second contained line, so her kept scene still donates
 // (style lands, identity rides as an orphan record) instead of
 // the merged scene arriving as a stranger.
 const mergedTombstoneGen=new Set<number>();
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
  const tombstoneContained=[...deletionRecord.keys()].some(tk=>{
   const tokens=captionTokens(tk);
   return tokens.length>=3&&tokens.length<genTokens.length
    &&containmentOf(tokens,genTokens)>=0.8;
  });
  // The kept donor may already be the assigned primary (position
  // fallback or similarity matched the merged scene to it alone):
  // it is still a merge, or its single-line identity stamps the
  // joined scene.
  const primary=assigned.get(i);
  if(primary&&tombstoneContained){
   const tokens=captionTokens(primary.manualCaptionOrigin??primary.caption);
   if(tokens.length>=2&&tokens.length<genTokens.length
    &&containmentOf(tokens,genTokens)>=0.8)mergedTombstoneGen.add(i);
  }
  // Only a real merge: at least two contained scenes, one
  // contained scene beside an already-matched primary, or one
  // contained scene merged with a deleted line (its tombstone).
  if(contained.length>=2||(contained.length===1&&(assigned.has(i)||tombstoneContained))){
   if(contained.length===1&&tombstoneContained&&!assigned.has(i))mergedTombstoneGen.add(i);
   // A run of consecutive lines joined into one scene is one
   // merge however many lines it holds: capping donors at three
   // dropped the fourth/fifth line's layers, deletions and style
   // (they only survived as orphan identity, whose style then
   // overwrote the merged scene). Scattered contained lines keep
   // the old cap — words appearing in a long caption are not a
   // merge of distant scenes.
   const indices=contained.map(s=>matchable.indexOf(s));
   const consecutive=indices.every((n,k)=>k===0||n===indices[k-1]+1);
   const extras=consecutive?[...contained]:contained.slice(0,3);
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
  const isMergedLines=olds.length>1||mergedTombstoneGen.has(i);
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
  // Split secondary shares the old scene's style choices, scene
  // fields and deletions — but field-level LAYER choices were
  // dropped there: she had dimmed/hidden the boat and cleared its
  // sound, yet the second half's boat came back full opacity,
  // visible, sounding. Whole/added layers still land only on the
  // first half (duplicating them would invent a second sticker/
  // moved object); a field-level choice instead merges onto the
  // second half's own regenerated counterpart, and invents
  // nothing when that counterpart is absent (manual stays empty
  // above, so an unmatched donor never rides whole). Absolute
  // scene-relative timing (delay/clip window/keyframes) and a
  // layer link to the old scene's ids do not carry: the second
  // half keeps its generated word timing.
  const splitTimingFields=new Set(['delay','clipWindow','motionTracks','layerLink']);
  for(const s of olds)for(const e of s.elements){
   if(!e.manualEdit||e.manualAdded)continue;
   let donor=e.manualFields?.length?e:undefined;
   if(isSplitSecondary){
    if(!donor)continue;
    const fields=donor.manualFields!.filter(f=>!splitTimingFields.has(f));
    if(!fields.length)continue;
    donor={...donor,manualFields:fields};
   }
   consumes.push({
    key:e.manualOrigin??elementKey(e),
    donor,
    ordinal:roleOrdinal(s.elements,e),
    exactOrdinal:s.elements.filter(x=>(x.manualOrigin??elementKey(x))===(e.manualOrigin??elementKey(e))).indexOf(e),
    zIndex:e.zIndex,done:false,
   });
  }
  for(const s of olds)for(const k of s.manualDeleted??[])consumes.push({key:k,ordinal:0,exactOrdinal:0,done:false,deletion:true});
  const mergedFieldLevel=new Set<CanvasElement>();
  const consumedGen=new Set<CanvasElement>();
  const mergedGen=new Map<CanvasElement,CanvasElement>();
  const applyConsume=(entry:Consume,e:CanvasElement)=>{
   entry.done=true;consumedGen.add(e);
   if(!entry.donor)return;
   mergedFieldLevel.add(entry.donor);
   // agentEdited rides too: a field-level choice the agent set on
   // her command is preserved like hers, but the agent must still
   // be able to revise its own work after regeneration — dropping
   // the marker locked it out ("her manual edit") after one build.
   const mergedLayer:CanvasElement={...e,manualEdit:true,manualOrigin:entry.donor.manualOrigin??elementKey(e),manualFields:[...entry.donor.manualFields!],agentEdited:entry.donor.agentEdited?true:undefined};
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
  // rather than losing her choice; untouched layers refresh. One
  // exception: lines merging back together can each carry the same
  // field-level choice (a split line's halves both dimmed the
  // boat) — the twin that already merged onto the joined scene's
  // one counterpart accounts for it, so the unmerged twin must not
  // ride whole as a second boat.
  const carried=manual.filter(e=>!mergedFieldLevel.has(e)
   &&!(isMergedLines&&e.manualFields?.length&&manual.some(other=>
    other!==e&&other.manualFields?.length&&mergedFieldLevel.has(other)
    &&(other.manualOrigin??elementKey(other))===(e.manualOrigin??elementKey(e)))));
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
  // Each split piece keeps its own place after (or before) the
  // primary piece: one shared +0.001 left three pieces with the
  // same order key, so her order among them was luck next build.
  if(old.manualOrder!==undefined){
   const primaryIndex=[...assigned].find(([idx,o])=>o===old&&!splitSecondary.has(idx))?.[0];
   merged.manualOrder=old.manualOrder
    +(isSplitSecondary&&primaryIndex!==undefined?(i-primaryIndex)*0.001:isSplitSecondary?0.001:0);
  }
  // A merged scene's caption is the generated join of both lines,
  // not her edit of one of them: keeping that line's origin made
  // the next build match (and orphan-exclude) by the half-line.
  if(!isSplitSecondary&&!isMergedLines&&old.manualCaptionOrigin)merged.manualCaptionOrigin=old.manualCaptionOrigin;
  // Extra (merged-line) donors first, primary scene wins conflicts.
  // agentFields rides with the values it marks: a background/
  // duration the agent set on her command survives regeneration,
  // and the agent may still revise it afterwards — dropping the
  // marker made it "her manual choice" and locked the agent out
  // after one build. A field the winning donor set by hand (not
  // in its agentFields) leaves agentFields again.
  // Split secondary shares the old scene for style choices
  // (background, grade, transition, deletions) but not for the
  // line's identity: stamping her edited caption, title, duration
  // and highlights onto BOTH halves put her full caption over the
  // second half's voice and doubled her hand-set duration, so the
  // halves no longer matched the spoken line. Those stay with the
  // first half; the second keeps its generated caption/timing.
  // Merged lines are the inverse: one donor's identity stamped
  // onto the joined scene put her first line's edited caption
  // over BOTH lines' voice, erased the second line's words, and
  // stretched the scene to her single-line duration. Identity
  // does not stamp the merged scene at all — it rides as an
  // orphan choice record keyed to its own line, so it lands
  // again if re-transcription splits the lines back apart.
  const lineIdentity=new Set(['caption','title','duration','captionHighlightedWords','captionWindow']);
  const droppedIdentity:NonNullable<Scene['manualOrphanChoices']>=[];
  for(const s of [...olds].reverse())if(s.manualFields?.length){
   if(isMergedLines){
    // Every donor's own choices ride, not only its identity:
    // the merged scene can show just one donor's background/
    // grade, so recording identity alone made every line come
    // back wearing the merged scene's style when the lines
    // split apart again. Style in the record is refused on a
    // merged return (below) and lands whole on its own line.
    const fields:Record<string,unknown>={};
    for(const f of s.manualFields)fields[f]=(s as unknown as Record<string,unknown>)[f];
    droppedIdentity.push({
     caption:normalizeCaption(s.manualCaptionOrigin??s.caption),
     fields,
     ...(s.manualCaptionOrigin?{captionOrigin:s.manualCaptionOrigin}:{}),
     ...(s.agentFields?.length?{agentFields:[...s.agentFields]}:{}),
    });
   }
   const fields=(isSplitSecondary||isMergedLines)?s.manualFields.filter(f=>!lineIdentity.has(f)):s.manualFields;
   if(fields.length)merged.manualFields=[...new Set([...(merged.manualFields??[]),...fields])];
   for(const f of fields){
    (merged as unknown as Record<string,unknown>)[f]=(s as unknown as Record<string,unknown>)[f];
    merged.agentFields=s.agentFields?.includes(f)
     ?[...new Set([...(merged.agentFields??[]),f])]
     :(merged.agentFields??[]).filter(x=>x!==f);
   }
  }
  if(droppedIdentity.length)
   // Script order, not donor-application order: on a later
   // merged return the first line's style is the one that lands.
   merged.manualOrphanChoices=[...(merged.manualOrphanChoices??[]),
    ...droppedIdentity.sort((a,b)=>
     matchable.findIndex(s=>normalizeCaption(s.manualCaptionOrigin??s.caption)===a.caption)
     -matchable.findIndex(s=>normalizeCaption(s.manualCaptionOrigin??s.caption)===b.caption))];
  const manualTransition=olds.find(s=>s.transitionSource==='manual');
  if(manualTransition&&!merged.manualFields?.includes('transition')){
   merged.transition=manualTransition.transition;merged.transitionDuration=manualTransition.transitionDuration;
   merged.transitionSource='manual';merged.transitionReason=undefined;
   merged.agentFields=manualTransition.agentFields?.includes('transition')
    ?[...new Set([...(merged.agentFields??[]),'transition'])]
    :(merged.agentFields??[]).filter(x=>x!=='transition');
  }
  if(merged.agentFields&&!merged.agentFields.length)merged.agentFields=undefined;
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
  for(const e of s.elements)if(e.manualAdded&&e.manualEdit){
   // Stamp where it came from: parked on a neighbour with no
   // record, the layer stayed in that wrong scene even when its
   // own line returned on a later build (probe). A layer rescued
   // before keeps its first home, not the carrier it just lost.
   rescued.push(e.manualRescuedFrom?e
    :{...e,manualRescuedFrom:normalizeCaption(s.manualCaptionOrigin??s.caption)});
   rescueAt.push(index);
  }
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
 const orphanRecords:{caption:string;keys:string[];kept?:{key:string;zIndex:number}[];at:number}[]=[];
 current.forEach((s,index)=>{
  if(s.manualAdded||matchedOld.has(s))return;
  if(s.manualDeleted?.length){
   // Remember which same-label/role layers she kept (by zIndex):
   // she may have deleted the SECOND of two same-label objects,
   // and the bare key alone deleted the kept first when the line
   // returned, resurrecting the deleted second.
   const kept=s.elements
    .filter(e=>s.manualDeleted!.some(k=>k===elementKey(e)
     ||(roleKey(k)&&roleKey(k)===roleKey(elementKey(e)))))
    .map(e=>({key:elementKey(e),zIndex:e.zIndex}));
   orphanRecords.push({caption:normalizeCaption(s.manualCaptionOrigin??s.caption),keys:s.manualDeleted,
    ...(kept.length?{kept}:{}),at:index});
  }
  for(const record of s.manualOrphanDeleted??[])orphanRecords.push({...record,at:index});
 });
 if(orphanRecords.length&&mergedScenes.length){
  mergedScenes=mergedScenes.map(s=>({...s}));
  for(const {caption,keys,kept,at} of orphanRecords){
   const target=mergedScenes[nearestMergedIndex(at)];
   target.manualOrphanDeleted=[...(target.manualOrphanDeleted??[]),
    {caption,keys,...(kept?.length?{kept}:{})}];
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
 // A lost line can also return split into pieces: no single piece
 // is the line, so the single-target apply below stamped her
 // identity, style, transition, layer choices and deletion on
 // the first piece only — the other pieces came back with
 // generated colours, the deleted layer restored, her dimmed/
 // hidden object visible again, and no order key, so sorting
 // scattered them ahead of the first piece (probe). A contiguous
 // run of generated pieces covering the lost line is one split
 // return, exactly as in the direct split merge: identity and
 // whole layers land on the first piece, style/transition/
 // deletion/field-level layer choices on every piece. A piece
 // that is a kept scene's own line (or her hand scene) is not a
 // piece of the lost line, and the shortest best-covering run
 // wins so a neighbouring subset line is not swallowed.
 const splitReturnIndices=(recordCaption:string):number[]=>{
  const wholeTokens=captionTokens(recordCaption);
  if(wholeTokens.length<4)return[];
  const order=mergedScenes.map((_,idx)=>idx)
   .sort((a,b)=>(mergedWithOld[a]?.genIndex??a)-(mergedWithOld[b]?.genIndex??b));
  let best:{indices:number[];coverage:number}|undefined;
  for(let start=0;start<order.length;start++){
   const counts=new Map<string,number>();
   for(const w of wholeTokens)counts.set(w,(counts.get(w)??0)+1);
   let shared=0;
   for(let end=start;end<order.length;end++){
    const idx=order[end];const s=mergedScenes[idx];
    const olds=mergedWithOld[idx]?.olds??(mergedWithOld[idx]?.old?[mergedWithOld[idx].old!]:[]);
    if(olds.some(o=>o.manualAdded
     ||normalizeCaption(o.manualCaptionOrigin??o.caption)===recordCaption
     ||normalizeCaption(o.manualCaptionOrigin??o.caption)===captionKey(s)))break;
    if(!splitPiece(s.caption,wholeTokens))break;
    for(const w of captionTokens(s.caption)){
     const n=counts.get(w)??0;if(n>0){shared++;counts.set(w,n-1);}
    }
    if(end===start)continue;
    const coverage=shared/wholeTokens.length;
    if(coverage<0.8)continue;
    const indices=order.slice(start,end+1);
    if(!best||coverage>best.coverage
     ||(coverage===best.coverage&&indices.length<best.indices.length))
     best={indices,coverage};
   }
  }
  return best?.indices??[];
 };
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
    // Not a kept scene whose own line already is that caption: a
    // duplicate occurrence she kept is not the lost scene
    // returning. Without this, deleting a layer in the second
    // occurrence and losing that occurrence in re-transcription
    // deleted the same layer in the first occurrence too — the
    // one she kept — in the very same build (the orphan-choices
    // apply below already guards this; deletions did not).
    const single=mergedScenes.find((s,idx)=>{
     const olds=mergedWithOld[idx]?.olds??(mergedWithOld[idx]?.old?[mergedWithOld[idx].old!]:[]);
     if(olds.some(o=>normalizeCaption(o.manualCaptionOrigin??o.caption)===record.caption))return false;
     const k=captionKey(s);
     return k===record.caption||containedIn(record.caption,s.caption)
      ||captionSimilarity(record.caption,s.caption)>=0.7;
    });
    // Split return: the deletion lands on every piece, or the
    // layer she deleted walks back in on the later pieces.
    const pieces=splitReturnIndices(record.caption);
    const targets=pieces.length?pieces.map(idx=>mergedScenes[idx])
     :single?[single]:[];
    if(!targets.length){remaining.push(record);continue;}
    for(const target of targets){
    for(const key of record.keys){
     const role=roleKey(key);
     // Occurrence-aware, like the direct merge: a candidate at a
     // kept same-label/role layer's zIndex is that kept layer's
     // counterpart — prefer one no kept layer accounts for, so
     // deleting the second object does not delete the first she
     // kept and bring the deleted second back.
     const exact=target.elements.filter(e=>elementKey(e)===key);
     const keptExactZ=new Set((record.kept??[]).filter(k=>k.key===key).map(k=>k.zIndex));
     let chosen=exact.find(e=>!keptExactZ.has(e.zIndex))??exact[0];
     if(!chosen&&role){
      const roleCandidates=target.elements.filter(e=>roleKey(elementKey(e))===role);
      const keptRoleZ=new Set((record.kept??[])
       .filter(k=>roleKey(k.key)===role).map(k=>k.zIndex));
      chosen=roleCandidates.find(e=>!keptRoleZ.has(e.zIndex))??roleCandidates[0];
     }
     if(chosen)target.elements.splice(target.elements.indexOf(chosen),1);
    }
    target.manualDeleted=[...new Set([...(target.manualDeleted??[]),...record.keys])];
    }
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
    ...(elements.length?{elements,
     // Which occurrence each recorded layer was among same-key /
     // same-role layers: she may have moved or restyled the
     // SECOND of two same-label objects, and the bare layer alone
     // landed on (erasing/restyling) the first when the line
     // returned, duplicating the second.
     elementOrdinals:elements.map(e=>({
      exact:s.elements.filter(x=>(x.manualOrigin??elementKey(x))
       ===(e.manualOrigin??elementKey(e))).indexOf(e),
      role:roleKey(e.manualOrigin??elementKey(e))
       ?s.elements.filter(x=>roleKey(x.manualOrigin??elementKey(x))
        ===roleKey(e.manualOrigin??elementKey(e))).indexOf(e):0,
     }))}:{}),
    // Her edited caption returned via fields, but its origin and
    // her scene order did not: the next build matched the scene
    // by her edited caption against the generated one, found
    // nothing once the scene count changed, and reset every
    // choice the orphan record had just restored.
    ...(s.manualCaptionOrigin?{captionOrigin:s.manualCaptionOrigin}:{}),
    ...(s.manualOrder!==undefined?{manualOrder:s.manualOrder}:{}),
    ...(s.agentFields?.length?{agentFields:[...s.agentFields]}:{}),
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
    const singleIndex=mergedScenes.findIndex((s,idx)=>{
     const olds=mergedWithOld[idx]?.olds??(mergedWithOld[idx]?.old?[mergedWithOld[idx].old!]:[]);
     if(olds.some(o=>normalizeCaption(o.manualCaptionOrigin??o.caption)===record.caption))return false;
     const k=captionKey(s);
     return k===record.caption||containedIn(record.caption,s.caption)
      ||captionSimilarity(record.caption,s.caption)>=0.7;
    });
    // Split return: first piece is the primary (identity and
    // whole layers land there, as in the direct split merge);
    // the later pieces share style/transition/layer style below.
    const pieces=splitReturnIndices(record.caption);
    const targetIndex=pieces.length?pieces[0]:singleIndex;
    if(targetIndex<0){remaining.push(record);continue;}
    const target=mergedScenes[targetIndex];
    // The lost line can return merged into a neighbour: the target
    // caption strictly contains it plus another line's words.
    // Stamping the lost line's identity (her edited caption, title,
    // duration, highlights) onto that joined scene put her words
    // over both lines' voice and stretched it to a single-line
    // duration — the same fault the direct merged-line merge
    // already refuses. Style, transition and layers land on the
    // merged scene; identity, caption origin and her order stay
    // in the orphan record until the line returns as its own
    // scene (split back apart), when they land whole.
    const mergedReturn=captionKey(target)!==record.caption
     &&containedIn(record.caption,target.caption);
    const orphanIdentity=new Set(['caption','title','duration','captionHighlightedWords','captionWindow']);
    // On a merged return a style field the joined scene already
    // carries by hand is not overwritten by a later line's
    // record — five returning lines used to repaint the merged
    // scene with the last donor's background. The whole record
    // (identity and style) stays riding until its own line
    // returns, when every field lands on that line alone.
    const appliedFields=record.fields?Object.fromEntries(Object.entries(record.fields)
     .filter(([f])=>!mergedReturn||(!orphanIdentity.has(f)
      &&!target.manualFields?.includes(f)))):undefined;
    if(mergedReturn){
     if(Object.keys(record.fields??{}).length||record.captionOrigin||record.manualOrder!==undefined)
      remaining.push({caption:record.caption,
       ...(Object.keys(record.fields??{}).length?{fields:record.fields}:{}),
       ...(record.captionOrigin?{captionOrigin:record.captionOrigin}:{}),
       ...(record.manualOrder!==undefined?{manualOrder:record.manualOrder}:{}),
       ...(record.agentFields?.length?{agentFields:record.agentFields}:{})});
    }
    if(appliedFields&&Object.keys(appliedFields).length){
     target.manualFields=[...new Set([...(target.manualFields??[]),...Object.keys(appliedFields)])];
     for(const [f,v] of Object.entries(appliedFields)){
      (target as unknown as Record<string,unknown>)[f]=v;
      target.agentFields=record.agentFields?.includes(f)
       ?[...new Set([...(target.agentFields??[]),f])]
       :(target.agentFields??[]).filter(x=>x!==f);
     }
    }
    if(record.transition&&target.transitionSource!=='manual'
     &&!target.manualFields?.includes('transition')){
     target.transition=record.transition;
     target.transitionDuration=record.transitionDuration;
     target.transitionSource='manual';target.transitionReason=undefined;
     target.agentFields=record.agentFields?.includes('transition')
      ?[...new Set([...(target.agentFields??[]),'transition'])]
      :(target.agentFields??[]).filter(x=>x!=='transition');
    }
    if(target.agentFields&&!target.agentFields.length)target.agentFields=undefined;
    // Occurrence-aware, like the direct merge: she may have moved
    // or restyled the SECOND of two same-label objects. Landing
    // on the first candidate erased/restyled the object she kept
    // and duplicated the second. Prefer her layer's zIndex, then
    // its recorded ordinal; never consume one target twice.
    // fieldLevelOnly is the split-secondary share: her dim/hide/
    // cleared-sound choices merge onto that piece's own
    // counterpart (inventing nothing when it is absent, and
    // keeping the piece's generated word timing); whole layers
    // stay with the first piece, not duplicated per piece.
    const splitTiming=new Set(['delay','clipWindow','motionTracks','layerLink']);
    const applyOrphanElements=(scene:Scene,fieldLevelOnly:boolean)=>{
     const consumedTargets=new Set<CanvasElement>();
     (record.elements??[]).forEach((layer,layerIndex)=>{
      let fields=layer.manualFields?.length?layer.manualFields:undefined;
      if(fieldLevelOnly){
       if(!fields)return;
       fields=fields.filter(f=>!splitTiming.has(f));
       if(!fields.length)return;
      }
      const key=layer.manualOrigin??elementKey(layer);
      const role=roleKey(key);
      const ordinal=record.elementOrdinals?.[layerIndex];
      const exact=scene.elements.filter(e=>!consumedTargets.has(e)&&elementKey(e)===key);
      let chosen=exact.find(e=>e.zIndex===layer.zIndex)
       ??exact.find(e=>scene.elements.filter(x=>elementKey(x)===key).indexOf(e)===ordinal?.exact)
       ??exact[0];
      if(!chosen&&role){
       const roleCandidates=scene.elements
        .filter(e=>!consumedTargets.has(e)&&roleKey(elementKey(e))===role);
       chosen=roleCandidates.find(e=>e.zIndex===layer.zIndex)
        ??roleCandidates.find(e=>scene.elements
         .filter(x=>roleKey(elementKey(x))===role).indexOf(e)===ordinal?.role)
        ??roleCandidates[0];
      }
      const at=chosen?scene.elements.indexOf(chosen):-1;
      if(at<0){
       if(!fieldLevelOnly){scene.elements.push(layer);consumedTargets.add(layer);}
       return;
      }
      consumedTargets.add(scene.elements[at]);
      if(fields?.length){
       const mergedLayer:CanvasElement={...scene.elements[at],manualEdit:true,
        manualOrigin:layer.manualOrigin??elementKey(scene.elements[at]),
        manualFields:[...fields],
        agentEdited:layer.agentEdited?true:undefined};
       for(const f of fields)
        (mergedLayer as unknown as Record<string,unknown>)[f]=(layer as unknown as Record<string,unknown>)[f];
       scene.elements[at]=mergedLayer;consumedTargets.add(mergedLayer);
      }else{scene.elements[at]=layer;consumedTargets.add(layer);}
     });
     scene.elements.sort((a,b)=>a.zIndex-b.zIndex);
    };
    applyOrphanElements(target,false);
    if(!mergedReturn&&!target.manualCaptionOrigin){
     if(record.captionOrigin)target.manualCaptionOrigin=record.captionOrigin;
     else if(record.fields&&'caption'in record.fields)target.manualCaptionOrigin=record.caption;
    }
    if(!mergedReturn&&record.manualOrder!==undefined&&target.manualOrder===undefined){
     target.manualOrder=record.manualOrder;orphanOrderApplied=true;
    }
    // Later split pieces share her style choices and transition
    // (never the line's identity — her edited caption/duration
    // over every piece would break the spoken timing), keep any
    // choice that piece already carries of its own, and take
    // their own order key after the primary so sorting cannot
    // scatter them ahead of it.
    pieces.slice(1).forEach((pieceIndex,offset)=>{
     const piece=mergedScenes[pieceIndex];
     for(const [f,v] of Object.entries(record.fields??{})){
      if(orphanIdentity.has(f)||piece.manualFields?.includes(f))continue;
      piece.manualFields=[...new Set([...(piece.manualFields??[]),f])];
      (piece as unknown as Record<string,unknown>)[f]=v;
      piece.agentFields=record.agentFields?.includes(f)
       ?[...new Set([...(piece.agentFields??[]),f])]
       :(piece.agentFields??[]).filter(x=>x!==f);
     }
     if(record.transition&&piece.transitionSource!=='manual'
      &&!piece.manualFields?.includes('transition')){
      piece.transition=record.transition;
      piece.transitionDuration=record.transitionDuration;
      piece.transitionSource='manual';piece.transitionReason=undefined;
      piece.agentFields=record.agentFields?.includes('transition')
       ?[...new Set([...(piece.agentFields??[]),'transition'])]
       :(piece.agentFields??[]).filter(x=>x!=='transition');
     }
     if(piece.agentFields&&!piece.agentFields.length)piece.agentFields=undefined;
     applyOrphanElements(piece,true);
     if(record.manualOrder!==undefined&&target.manualOrder===record.manualOrder
      &&piece.manualOrder===undefined){
      piece.manualOrder=record.manualOrder+(offset+1)*0.001;
      orphanOrderApplied=true;
     }
    });
   }
   carrier.manualOrphanChoices=remaining.length?remaining:undefined;
  });
  // Her restored order applies this build too, not only the next:
  // re-sort scene/old pairs together so later hand-scene keying
  // still pairs each merged scene with its own counterpart record.
  if(orphanOrderApplied){
   // Scenes without an order key must not fall back to their
   // generated index: that is a different key space, and a
   // neighbour generated fourth (index 3) tied the restored
   // scene's order 3 and interleaved itself between split
   // pieces. Unkeyed scenes interpolate between the order
   // anchors they were generated between instead.
   const anchor=mergedScenes.map((scene,idx)=>
    scene.manualOrder??mergedWithOld[idx]?.old?.manualOrder);
   const byGen=mergedScenes.map((_,idx)=>idx)
    .sort((a,b)=>(mergedWithOld[a]?.genIndex??a)-(mergedWithOld[b]?.genIndex??b));
   const keyOf=new Map<number,number>();
   byGen.forEach((idx,pos)=>{
    if(anchor[idx]!==undefined){keyOf.set(idx,anchor[idx]!);return;}
    let prev=pos-1;while(prev>=0&&anchor[byGen[prev]]===undefined)prev--;
    let next=pos+1;while(next<byGen.length&&anchor[byGen[next]]===undefined)next++;
    const prevKey=prev>=0?anchor[byGen[prev]]:undefined;
    const nextKey=next<byGen.length?anchor[byGen[next]]:undefined;
    keyOf.set(idx,prevKey!==undefined&&nextKey!==undefined
     ?prevKey+(nextKey-prevKey)*(pos-prev)/(next-prev)
     :prevKey!==undefined?prevKey+(pos-prev)
     :nextKey!==undefined?nextKey-(next-pos):pos);
   });
   const pairs=mergedScenes.map((scene,idx)=>({scene,old:mergedWithOld[idx],key:keyOf.get(idx)??idx}));
   pairs.sort((a,b)=>a.key-b.key);
   mergedScenes=pairs.map(p=>p.scene);
   mergedWithOld.splice(0,mergedWithOld.length,...pairs.map(p=>p.old));
  }
 }
 // A rescued hand-added layer goes home when its lost line
 // returns: parked on the nearest neighbour when the line
 // vanished, it used to stay in that wrong scene forever — the
 // returning line (exact or split into pieces) came back without
 // her sticker, and the neighbour kept a layer that was never
 // its own (probe). Same return shapes as the orphan records:
 // split pieces (first piece, as whole layers land there), its
 // own scene, a close rewording, or merged into a neighbour —
 // on a merged return the stamp stays, so a later split back
 // apart still sends it home. A kept duplicate occurrence whose
 // own line is that caption is not the lost scene returning.
 // Element ids moved home out of a hand-added carrier (below),
 // stripped from that scene when it is carried whole further down.
 const handRescuedMoved=new Map<string,Set<string>>();
 // Element ids in a hand scene whose rescue stamp is spent: a
 // duplicate copy of a layer that already went home from the
 // generated carrier (below) stays in her duplicate scene, and
 // its stamp clears when that scene is carried whole.
 const handRescuedUnstamped=new Map<string,Set<string>>();
 if(mergedScenes.some(s=>s.elements.some(e=>e.manualRescuedFrom))
  ||current.some(s=>s.manualAdded&&s.elements.some(e=>e.manualRescuedFrom))){
  mergedScenes=mergedScenes.map(s=>({...s,elements:[...s.elements]}));
  const homes=new Map<string,number>();
  const homeIndex=(origin:string)=>{
   if(homes.has(origin))return homes.get(origin)!;
   const pieces=splitReturnIndices(origin);
   let idx=pieces.length?pieces[0]:mergedScenes.findIndex((s,i)=>{
    const olds=mergedWithOld[i]?.olds??(mergedWithOld[i]?.old?[mergedWithOld[i].old!]:[]);
    if(olds.some(o=>normalizeCaption(o.manualCaptionOrigin??o.caption)===origin))return false;
    const k=captionKey(s);
    return k===origin||containedIn(origin,s.caption)
     ||captionSimilarity(origin,s.caption)>=0.7;
   });
   homes.set(origin,idx);return idx;
  };
  // Which rescued layers already went home from a generated
  // carrier, and from which carrier line: duplicating that
  // carrier scene copied the stamp onto the duplicate's copy
  // (new element id), and the hand loop below then sent the
  // copy home too — her duplicate scene came back empty and
  // the returning scene got the sticker twice (probe). New
  // duplicates no longer copy the stamp; this guard covers
  // copies already stamped in her project. A distinct layer
  // stranded on her own scene still goes home, and a duplicate
  // whose original carrier is gone is the sole survivor and
  // still goes home.
  const homedFrom=new Map<string,Set<string>>();
  const noteHomed=(e:CanvasElement,carrier:Scene,carrierIndex:number)=>{
   const key=`${e.manualRescuedFrom}|${e.type}|${e.label}`;
   const olds=mergedWithOld[carrierIndex]?.olds
    ??(mergedWithOld[carrierIndex]?.old?[mergedWithOld[carrierIndex].old!]:[]);
   homedFrom.set(key,new Set([...(homedFrom.get(key)??[]),
    captionKey(carrier),
    ...olds.map(o=>normalizeCaption(o.manualCaptionOrigin??o.caption))]));
  };
  mergedScenes.forEach((carrier,carrierIndex)=>{
   for(const e of [...carrier.elements]){
    const origin=e.manualRescuedFrom;if(!origin)continue;
    const idx=homeIndex(origin);if(idx<0)continue;
    const home=mergedScenes[idx];
    const mergedHome=captionKey(home)!==origin&&containedIn(origin,home.caption);
    if(idx===carrierIndex){
     // Already sitting in the merged scene its line returned
     // inside: keep the stamp for the split back apart. In its
     // own scene again, the rescue is over.
     if(!mergedHome){carrier.elements[carrier.elements.indexOf(e)]
      ={...e,manualRescuedFrom:undefined};noteHomed(e,carrier,carrierIndex);}
     continue;
    }
    carrier.elements.splice(carrier.elements.indexOf(e),1);
    if(!home.elements.some(x=>x.id===e.id))
     home.elements.push(mergedHome?e:{...e,manualRescuedFrom:undefined});
    noteHomed(e,carrier,carrierIndex);
   }
  });
  // A rescued layer can also be stranded on a hand-added scene:
  // hand-deleting its carrier when only her own scenes remained
  // re-parked it there, and this loop only scanned generated
  // scenes, so when its line returned the sticker stayed in her
  // scene and the returning line came back without it (probe).
  // It goes home the same way — but only once home actually
  // returns: until then it stays parked where she can see it,
  // and a duplicate copy whose original already went home is
  // part of her duplicate scene and stays there.
  for(const hand of current){
   if(!hand.manualAdded||generated.some(g=>g.id===hand.id))continue;
   for(const e of hand.elements){
    const origin=e.manualRescuedFrom;if(!origin)continue;
    // Duplicate of the carrier the original just went home
    // from: this copy is part of her duplicate scene and
    // stays there, stamp spent — not a second trip home.
    const homedCarriers=homedFrom.get(`${origin}|${e.type}|${e.label}`);
    if(homedCarriers?.has(captionKey(hand))
     ||homedCarriers?.has(normalizeCaption(hand.manualCaptionOrigin??hand.caption))){
     handRescuedUnstamped.set(hand.id,
      new Set([...(handRescuedUnstamped.get(hand.id)??[]),e.id]));
     continue;
    }
    const idx=homeIndex(origin);if(idx<0)continue;
    const home=mergedScenes[idx];
    if(home.elements.some(x=>x.id===e.id))continue;
    const mergedHome=captionKey(home)!==origin&&containedIn(origin,home.caption);
    home.elements.push(mergedHome?e:{...e,manualRescuedFrom:undefined});
    handRescuedMoved.set(hand.id,
     new Set([...(handRescuedMoved.get(hand.id)??[]),e.id]));
   }
  }
  for(const s of mergedScenes)s.elements.sort((a,b)=>a.zIndex-b.zIndex);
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
  // duplicate of it would copy them once more). A rescued layer
  // that went home out of the hand scene must not also stay in
  // it, or her sticker would sit in two scenes at once.
  .map(({s,index})=>{
   const moved=handRescuedMoved.get(s.id);
   const unstamped=handRescuedUnstamped.get(s.id);
   const stripOrphans=!!(mergedScenes.length
    &&(s.manualOrphanDeleted?.length||s.manualOrphanChoices?.length));
   if(!moved?.size&&!unstamped?.size&&!stripOrphans)return{index,s};
   return{index,s:{...s,
    ...(moved?.size||unstamped?.size?{elements:s.elements
     .filter(e=>!moved?.has(e.id))
     .map(e=>unstamped?.has(e.id)?{...e,manualRescuedFrom:undefined}:e)}:{}),
    ...(stripOrphans
     ?{manualOrphanDeleted:undefined,manualOrphanChoices:undefined}:{})}};
  });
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
/** Explicit voiceover Build Scenes / Replaces timeline starts a fresh timeline.
 * Script-only regeneration retains its existing manual-edit policy. Validate
 * both the generated candidate and final timeline before committing either
 * narration or scenes. Append never removes existing scenes. */
export function prepareVoiceoverTimelineCommit(
 current:readonly Scene[],generated:readonly Scene[],replace:boolean,duration:number,
 cues:readonly import('./subtitles').SubtitleCue[],
){
 assertGeneratedScenes(generated,duration,cues);
 const next=prepareGeneratedTimelineCommit(replace?[]:current,generated,replace);
 assertGeneratedScenes(next.scenes,duration,cues);
 return next;
}
/** A model review is optional, never permission to discard already validated work. */
export async function retainValidatedGeneration<T>(baseline:T,validate:(v:T)=>void,review:((v:T)=>Promise<T>)|undefined,signal:AbortSignal,onRejected:(message:string)=>void):Promise<T>{
 signal.throwIfAborted();validate(baseline);
 if(!review)return baseline;
 try{const reviewed=await review(structuredClone(baseline));signal.throwIfAborted();validate(reviewed);return reviewed;}
 catch(error){signal.throwIfAborted();onRejected(error instanceof Error?error.message:String(error));return baseline;}
}
