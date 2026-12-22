// Curated, directional concept graph. Related edges are not transitive synonyms.
export type PulseConcept = {id:string; aliases:readonly string[]; representations:readonly string[]; related:readonly string[]};
export const pulseKnowledge:readonly PulseConcept[] = [
 {id:'financial-bank',aliases:['bank'],representations:['banknote','landmark','wallet'],related:['money','loan','deposit','interest','account','finance','credit']},
 {id:'river-bank',aliases:['bank'],representations:['river','waves','shore'],related:['river','water','shore','flood','stream','erosion']},
 {id:'computer-mouse',aliases:['mouse'],representations:['mouse','computer mouse'],related:['computer','cursor','keyboard','click','screen']},
 {id:'animal-mouse',aliases:['mouse'],representations:['rat','rodent'],related:['animal','cheese','cat','rodent','nest']},
 {id:'electrical-current',aliases:['current'],representations:['zap','electricity','circuit'],related:['electricity','voltage','wire','circuit','ampere']},
 {id:'water-current',aliases:['current'],representations:['waves','river'],related:['water','ocean','river','stream','tide']},
 {id:'deforestation',aliases:['deforestation','forest loss','tree clearing'],representations:['tree deciduous','trees','tree'],related:['forest','logging','habitat']},
 {id:'drought',aliases:['drought','water scarcity'],representations:['sun','droplet off','thermometer sun'],related:['water','rain','crop','dry']},
 {id:'inflation',aliases:['inflation','rising prices'],representations:['trending up','chart no axes combined','coins'],related:['price','money','economy']},
 {id:'migration',aliases:['migration','human migration'],representations:['footprints','map pin','route'],related:['people','border','travel']},
 {id:'photosynthesis',aliases:['photosynthesis'],representations:['leaf','sprout','sun'],related:['plant','light','carbon']},
 {id:'financial-interest',aliases:['interest'],representations:['percent','coins'],related:['loan','bank','deposit','rate','debt']},
 {id:'personal-interest',aliases:['interest'],representations:['heart','book open'],related:['hobby','curiosity','passion','learning']},
 {id:'biological-cell',aliases:['cell'],representations:['microscope','dna'],related:['biology','organism','membrane','nucleus','tissue']},
 {id:'battery-cell',aliases:['cell'],representations:['battery','battery charging'],related:['battery','voltage','electrode','charge']},
 {id:'unemployment',aliases:['unemployment','job loss'],representations:['briefcase business','briefcase'],related:['job','work','economy']},
 {id:'financial-bank',aliases:['ব্যাংক','बैंक'],representations:['banknote','landmark','wallet'],related:['টাকা','ঋণ','সুদ','জমা','पैसा','ऋण','कर्ज','जमा','ब्याज']},
 {id:'river-bank',aliases:['তীর','किनारा'],representations:['river','waves','shore'],related:['নদী','জল','পানি','नदी','पानी','जल']},
 {id:'biological-cell',aliases:['কোষ','कोशिका'],representations:['microscope','dna'],related:[]},
 {id:'inflation',aliases:['মুদ্রাস্ফীতি','महंगाई','मुद्रास्फीति'],representations:['trending up','coins'],related:[]},
 {id:'deforestation',aliases:['বন উজাড়','वनों की कटाई'],representations:['tree deciduous','trees','tree'],related:[]},
 {id:'photosynthesis',aliases:['সালোকসংশ্লেষ','প্রকাশ সংশ্লেষণ','प्रकाश संश्लेषण'],representations:['leaf','sprout','sun'],related:[]},
 {id:'drought',aliases:['খরা','सूखा'],representations:['sun','droplet off'],related:[]},
 {id:'unemployment',aliases:['বেকারত্ব','बेरोजगारी'],representations:['briefcase business','briefcase'],related:[]},
 {id:'memory-cognition',aliases:['working memory','স্মৃতি','स्मृति'],representations:['brain','brain circuit'],related:[]},
 {id:'gravity',aliases:['gravity','মাধ্যাকর্ষণ','गुरुत्वाकर्षण'],representations:['orbit','earth'],related:[]},
 {id:'social-isolation',aliases:['social isolation','সামাজিক বিচ্ছিন্নতা','सामाजिक अलगाव'],representations:['user round','user'],related:[]},
 {id:'supply-chain',aliases:['supply chain','সরবরাহ শৃঙ্খল','आपूर्ति श्रृंखला'],representations:['truck','package','route'],related:[]},
];
const aliasesByFirst = new Map<string, {concept:PulseConcept;length:number;alias:string}[]>();
for(const concept of pulseKnowledge) for(const alias of concept.aliases){
 const parts=alias.split(" "); const key=parts[0]; const entries=aliasesByFirst.get(key)??[];
 entries.push({concept,length:parts.length,alias}); aliasesByFirst.set(key,entries);
}
export function resolvePulseConcept(tokens:readonly string[],at:number, bounds?:readonly [number,number]):{concept:PulseConcept;length:number}|undefined {
 if(!Number.isInteger(at)||at<0||at>=tokens.length||at<(bounds?.[0]??0)||at>=(bounds?.[1]??tokens.length))return;
 const matches=(aliasesByFirst.get(tokens[at])??[]).filter(m=>at+m.length<=(bounds?.[1]??tokens.length)&&tokens.slice(at,at+m.length).join(' ')===m.alias);
 if(!matches.length)return;
 const longest=Math.max(...matches.map(m=>m.length));
 const candidates=matches.filter(m=>m.length===longest);
 if(candidates.length===1)return candidates[0];
 const lo=Math.max(bounds?.[0]??0,at-6),hi=Math.min(bounds?.[1]??tokens.length,at+longest+6);
 const ranked=candidates.map(m=>({...m,score:m.concept.related.reduce((sum,w)=>{let best=0;for(let i=lo;i<hi;i++)if(tokens[i]===w&&(i<at||i>=at+longest))best=Math.max(best,7-Math.min(6,Math.abs(i-at)));return sum+best;},0)})).sort((a,b)=>b.score-a.score);
 return ranked[0].score>0&&ranked[0].score>ranked[1].score?ranked[0]:undefined;
}
