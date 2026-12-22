import { narrativeTokens } from './pulseNarrative';
// Explicit idioms only: do not infer metaphors from isolated ambiguous words.
const motifs = [
 {phrase:'at a crossroads',visuals:['crossroads','signpost','route']},
 {phrase:'a ray of hope',visuals:['sunrise','sun']},
 {phrase:'break the cycle',visuals:['unlink','link 2 off']},
 {phrase:'a ticking time bomb',visuals:['timer','clock']},
 {phrase:'the tip of the iceberg',visuals:['iceberg','mountain snow']},
 {phrase:'a double edged sword',visuals:['swords','sword']},
 {phrase:'light at the end of the tunnel',visuals:['sunrise','flashlight']},
 {phrase:'a domino effect',visuals:['domino','workflow']},
 {phrase:'an uphill battle',visuals:['mountain','mountain snow']},
 {phrase:'a vicious circle',visuals:['repeat','refresh cw']},
] as const;
export function pulseStoryMotifs(text:string,negated:ReadonlySet<number>){
 const tokens=narrativeTokens(text);
 const result:{at:number;phrase:string;visuals:readonly string[]}[]=[];
 for(const motif of motifs){const phrase=narrativeTokens(motif.phrase);for(let at=0;at<=tokens.length-phrase.length;at++){
 if(!phrase.every((w,i)=>tokens[at+i]===w))continue;
 if(tokens.slice(Math.max(0,at-3),at).some(w=>['no','not','never','without'].includes(w))||phrase.some((_,i)=>negated.has(at+i)))continue;
 result.push({...motif,at});break;
 }}
 return result.sort((a,b)=>a.at-b.at);
}
