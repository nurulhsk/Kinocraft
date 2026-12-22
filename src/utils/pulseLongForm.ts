import { narrativeTokens } from './pulseNarrative';
const stop=new Set('the and that this with from have will were been into they their there then when what which about because however also would could should these those more than very some only after before first next finally chapter section now'.split(' '));
export function planPulseChapters(captions:readonly string[]):number[]{
 const rows=captions.map(s=>new Set(narrativeTokens(s).filter(w=>w.length>3&&!stop.has(w))));
 let chapter=0,begin=0;return rows.map((row,i)=>{
 if(i>begin&&/^(?:chapter\s+\d+|next chapter|turning to|moving on to|a different topic)\b/i.test(captions[i].trim())){chapter++;begin=i;}
 else if(i-begin>=8&&i+1<rows.length&&row.size>=2&&rows[i+1].size>=2){
 const prior=new Set(rows.slice(Math.max(begin,i-4),i).flatMap(r=>[...r]));
 if([...row].every(w=>!prior.has(w))&&[...rows[i+1]].every(w=>!prior.has(w))&&[...row].some(w=>rows[i+1].has(w))){chapter++;begin=i;}
 }return chapter;
 });
}
export function recentVisualPenalty(last:number|undefined,scene:number):number{return last===undefined?0:Math.max(0,7-(scene-last)*2);}
