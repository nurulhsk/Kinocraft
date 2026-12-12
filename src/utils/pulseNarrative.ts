// Local, deterministic whole-story planning. Token indices match the layer director.
export const narrativeTokens=(s:string): string[]=>s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu)??[];
export type NarrativeRelation='contrast'|'cause'|'example'|'conclusion'|'continuation'|'statement';
export interface NarrativeScene { relation:NarrativeRelation; focusFrom:number; negated:Set<number>; recurring:Set<string>; role:'opening'|'development'|'closing'; }
const markers: [NarrativeRelation,RegExp][]=[['contrast',/\b(?:but|however|yet|instead|whereas)\b/iu],['cause',/\b(?:because|therefore|consequently|as a result)\b/iu],['example',/\b(?:for example|for instance)\b/iu],['conclusion',/\b(?:in conclusion|ultimately|in summary)\b/iu]];
const generic=new Set('the a an and or but it is are was were to of in on for with this that these those they we you he she not no'.split(' '));
export function planPulseNarrative(captions:readonly string[]):NarrativeScene[]{
 const tokens=captions.map(narrativeTokens);const frequency=new Map<string,number>();
 for(const row of tokens)for(const w of new Set(row))if(w.length>2&&!generic.has(w))frequency.set(w,(frequency.get(w)??0)+1);
 return captions.map((caption,i)=>{
 const row=tokens[i];let relation:NarrativeRelation='statement',focusFrom=0;
 for(const [kind,re] of markers){const match=re.exec(caption);if(match){relation=kind;focusFrom=narrativeTokens(caption.slice(0,match.index+match[0].length)).length;break;}}
 const recurring=new Set(row.filter(w=>(frequency.get(w)??0)>1));
 if(relation==='statement'&&i>0&&row.some(w=>tokens[i-1].includes(w)&&recurring.has(w)))relation='continuation';
 const negated=new Set<number>();
 // Narrow scope: only explicit nominal negation, not arbitrary clause negation.
 for(let j=0;j<row.length-1;j++)if(row[j]==='no'||row[j]==='without'){let k=j+1;if(['a','an','the','any'].includes(row[k]))k++;if(k<row.length)negated.add(k);}
 return {relation,focusFrom,negated,recurring,role:i===0?'opening':i===captions.length-1?'closing':'development'};
 });
}
