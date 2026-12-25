// Local, deterministic whole-story planning. Token indices match the layer director.
export const narrativeTokens=(s:string): string[]=>s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu)??[];
export type NarrativeRelation='contrast'|'cause'|'example'|'conclusion'|'continuation'|'statement';
export interface NarrativeScene { relation:NarrativeRelation; focusFrom:number; negated:Set<number>; recurring:Set<string>; role:'opening'|'development'|'closing'; }
// Token matches preserve exact source offsets in all three languages.
const markers: readonly [NarrativeRelation,readonly string[]][]=[
 ['contrast',['but','however','yet','instead','whereas','কিন্তু','বরং','অথচ','যদিও','लेकिन','बल्कि','जबकि','मगर']],
 ['cause',['because','therefore','consequently','as a result','কারণ','তাই','ফলে','কেননা','क्योंकि','इसलिए','फलस्वरूप']],
 ['example',['for example','for instance','যেমন','উদাহরণস্বরূপ','उदाहरण के लिए','जैसे']],
 ['conclusion',['in conclusion','ultimately','in summary','শেষ পর্যন্ত','সবশেষে','अंत में','आखिरकार']],
];
const generic=new Set(narrativeTokens('the a an and or but it is are was were to of in on for with this that these those they we you he she not no can could may might must should would will shall have has had do does did been being get gets also very more most just then there here some many all from into about than when where how what which who why one two three after before over under through সেই এই ওই এটি সেটা তা তার তারা তিনি সে আমরা তুমি তোমরা এবং আর বা কিন্তু করা করে হয় হলো আছে ছিল হবে পারে পাবে যায় গেল গেছে থেকে দিকে মধ্যে সঙ্গে জন্য একটি একটা যে যার যা তারপর ऐसा यह वह ये वे है हैं था थे थी का की के और या तथा लेकिन भी से में पर को लिए कर सकता सकती सकते गया गई हुए होना होगा करता करती किया फिर जो जिस तक एक दो'));
function matchMarker(row:readonly string[],phrase:string):number {
 const tokens=narrativeTokens(phrase);
 return row.findIndex((_,i)=>tokens.every((t,j)=>row[i+j]===t));
}
export function planPulseNarrative(captions:readonly string[]):NarrativeScene[]{
 const tokens=captions.map(narrativeTokens);const frequency=new Map<string,number>();
 for(const row of tokens)for(const w of new Set(row))if(w.length>2&&!generic.has(w))frequency.set(w,(frequency.get(w)??0)+1);
 return captions.map((caption,i)=>{
 const row=tokens[i];let relation:NarrativeRelation='statement',focusFrom=0;
 for(const [kind,phrases] of markers){const matches=phrases.map(p=>({i:matchMarker(row,p),n:narrativeTokens(p).length})).filter(m=>m.i>=0).sort((a,b)=>a.i-b.i||b.n-a.n);if(matches.length){relation=kind;focusFrom=matches[0].i+matches[0].n;break;}}
 const recurring=new Set(row.filter(w=>(frequency.get(w)??0)>1));
 if(relation==='statement'&&i>0&&row.some(w=>tokens[i-1].includes(w)&&recurring.has(w)))relation='continuation';
 const negated=new Set<number>();
 // Narrow scope: only explicit nominal negation, not arbitrary clause negation.
 for(let j=0;j<row.length-1;j++)if(row[j]==='no'||row[j]==='without'){if(['doubt','wonder'].includes(row[j+1])||/^\d+$/.test(row[j+1]))continue;let k=j+1;if(['a','an','the','any'].includes(row[k]))k++;if(k<row.length)negated.add(k);}
 return {relation,focusFrom,negated,recurring,role:i===0?'opening':i===captions.length-1?'closing':'development'};
 });
}
