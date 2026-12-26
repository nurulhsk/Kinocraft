import type {Scene} from '../types/studio';
import {choosePulseVisualOperation,visualChoiceLabel,visualChoiceKey,planComposition,composeScene,makeDirectedScene,type EngineChoice} from './unifiedDirector';
export type StoryRole='Opening'|'Question'|'Explanation'|'Evidence'|'Comparison'|'Transition'|'Conclusion';
type Visual={choice:EngineChoice;text:string};
export type StoryBeat={role:StoryRole;visuals:Visual[];mirror:boolean;motif:string;reprise:boolean};
type Input={text:string;duration:number};
function signature(v:Visual){return JSON.stringify(v.choice)+(v.choice.operation==='documentary'?v.text.trim():'');}
function role(text:string,i:number):StoryRole{
 if(/[?？]\s*$/u.test(text))return 'Question';
 if(/\b(?:in conclusion|to conclude|in summary|ultimately|to sum up)\b|শেষ কথা|निष्कर्ष/iu.test(text))return 'Conclusion';
 if(choosePulseVisualOperation(text).operation==='documentary')return 'Evidence';
 if(/\b(?:versus|vs\.?|compared (?:with|to)|whereas)\b|বনাম|बनाम/iu.test(text))return 'Comparison';
 if(i===0)return 'Opening';
 if(/^(?:however|meanwhile|next|now|on the other hand|তারপর|এরপর|अब|फिर)\b/iu.test(text.trim()))return 'Transition';
 return 'Explanation';
}
/** Grounded, sequence-aware planning. Never borrow numbers, locations or claims from another beat. */
export function planStory(beats:readonly Input[],multi:boolean):StoryBeat[]{
 const candidates=beats.map(b=>multi&&b.duration>=3&&b.text.length<=240?planComposition(b.text):[{choice:choosePulseVisualOperation(b.text),text:b.text}].filter(v=>v.choice.operation!=='preserve-existing'));
 const counts=new Map<string,number>();
 for(const list of candidates)for(const v of list){const k=signature(v);counts.set(k,(counts.get(k)??0)+1);}
 const seen=new Map<string,number>();
 return beats.map((b,i)=>{
  const visuals=candidates[i];
  const repeated=visuals.some(v=>seen.has(signature(v)));
  // Preserve primary data/evidence and local facts; vary only spatial treatment.
  const key=visuals.map(v=>visualChoiceKey(v.choice)).join('|');const occurrence=seen.get('layout:'+key)??0;
  const motif=visuals.filter(v=>(counts.get(signature(v))??0)>1).map(v=>visualChoiceLabel(v.choice)).join(' + ');
  for(const v of visuals)seen.set(signature(v),(seen.get(signature(v))??0)+1);
  seen.set('layout:'+key,occurrence+1);
  return {role:role(b.text,i),visuals,mirror:occurrence%2===1,motif,reprise:repeated};
 });
}
export function storyLabel(p:StoryBeat){return `${p.role} · ${p.visuals.map(v=>visualChoiceLabel(v.choice)).join(' + ')||'Original'}${p.reprise?' · recurring visual':p.motif?' · recurring motif introduced':''}`;}
export function directStoryScene(scene:Scene,text:string,p:StoryBeat,accent:string,foley:boolean,portrait:boolean):Scene{
 if(!p.visuals.length)return scene;
 if(p.visuals.length>1)return composeScene(scene,text,accent,foley,portrait,p.visuals,p.mirror);
 const next=makeDirectedScene(scene,text,accent,foley,p.visuals[0].choice);
 // Alternate single-graphic composition only when the same visual recurs.
 // Keep caption readable and inside the stage; leave timings and other layers unchanged.
 if(!p.mirror||portrait)return next;
 return {...next,elements:next.elements.map(e=>e.id===scene.id+'-unified-graphic'?{...e,x:11,width:78,y:19,height:53}:e)};
}
