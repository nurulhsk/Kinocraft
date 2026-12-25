import {editorialClauses,editorialIsNegated,editorialQuantities,editorialWords} from '../src/utils/editorialLanguage.ts';
export const LABELS={
 route:['illustration','comparison','data','map','mechanism','documentary','typography','abstract'],
 motion:['still','reveal','action','compare','chart-grow','trace','camera-push','type-emphasis'],
 pace:['quiet','steady','energetic']
};
// Lexical matching uses the original multilingual source through shared
// exact number/negation guards. Normalization is only for model features.
export function normalize(s=''){return String(s).normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d]/g,'').replace(/\s+/gu,' ').trim();}
const cues={
 compare:/\b(?:than|whereas|versus|unlike|compar\w*|both|difference|different|the first|the second|other|while)\b|তুলনা|চেয়ে|বেশি|কম|অন্যটি|অন্যটির|প্রথমটি|দ্বিতীয়|পার্থক্য|जबकि|तुलना|दूसरा|दूसरी|पहला|दूसरे|अंतर|अधिक|कम/u,
 compareStrong:/\b(?:than|versus|compar\w*|difference|different|whereas|more|less|faster|slower|the first|the second)\b|তুলনা|চেয়ে|বেশি|কম|দ্বিতীয়|পার্থক্য|तुलना|दूसरा|दूसरी|पहला|अंतर|अधिक|कम/u,
 map:/\b(?:map|route|border|geograph\w*|coastline|journey|locate|district|embankment|headland|peninsula|port|cape|coastal|north|south|east|west|inland)\b|মানচিত্র|ভৌগোলিক|যাত্রাপথ|পথটা|দিকের|পূর্ব|পশ্চিম|উত্তর|দক্ষিণ|नक्श|मानचित्र|स्थान|रास्ते|यात्रा|दिशा|पूर्व|पश्चिम|उत्तर|दक्षिण/u,
 documentary:/\b(?:photograph|photo|footage|archive|licensed|authorized|supplied|rights-cleared|actual image|documented|inspection image|permitted)\b|আসল ছবি|ছবিটা|ফটোগ্রাফ|প্রকৃত ছবি|অনুমতি|অনুমোদিত|নিজেরা তোলা|সরকারি সংগ্রহ|तस्वीर|फोटो|फोटोग्राफ|वास्तविक|अनुमति|असली|अभिलेख/u,
 typography:/\b(?:title|heading|chapter card|chapter heading|labeled|opening card|words.*card)\b|শিরোনাম|অধ্যায়ের নাম|অংশের নাম|छोटा शीर्षक|शीर्षक|खंड का नाम|नाम रख/u,
 mechanism:/\b(?:through|flow\w*|inside|transfer\w*|absorb\w*|condens\w*|evaporat\w*|valves?|energy|pressure|mechanism|internal|linked|gears?|piston|chamber|releases?|unlatches|flap|opens?|rotates?|transmits?|filter)\b|ভিতরে|ভিতর|প্রবাহ|সংকেত|সাহায্যে|চাপ|দাঁতওয়ালা|ভাল্‌ভ|ভালভ|যন্ত্রের|দাঁত|ঘোরার ফলে|নলের|बेल्ट|जरिए|वाल्व|दबाव|ऊर्जा|भीतर|पहिया|यंत्र|अंदर|प्रवाह|पिस्टन/u,
 flow:/\b(?:through|flow\w*|passes?|enters?|exits?|carries?|transfers?|travels?|moves?|returns?|circulat\w*|releases?)\b|প্রবাহ|দিয়ে|ভিতর দিয়ে|বেরিয়ে|উঠে|পৌঁছ|পথ বদলে|बहता|प्रवाह|जरिए|गुजर|भीतर|बाहर|ले जाता/u,
 causal:/\b(?:causes?|because|makes?|as a result|when.*then|causing|thereby|which then|results?|forces?|keeps?|so that)\b|ফলে|তাই|কারণ|এটাই|এই জন্য|এর ফলে|হতেই|দেয়|इसलिए|क्योंकि|फलस्वरूप|कारण|जिससे|इसके कारण/u,
 metaphor:/\b(?:feel\w*|forgotten|memory|doubt|peace|happiness|meaning|fear|hope|promise|waiting|expectation|friendship|reflection|regret|loneliness|as if|can feel|sometimes)\b|স্মৃতি|আশা|শান্তি|অপেক্ষা|ভয়|মনে হয়|মনে পড়|সাফল্য|সুখ|ভাবনা|কখনও|রূপক|খুব মনে|याद|बेचैनी|संतोष|खुशी|आशंका|मन|महसूस|उम्मीद|डर|कभी|खामोशी/u,
 action:/\b(?:waves?|throws?|starts?|puts?|pulls?|catches?|leaps?|returns?|moving|bends?|runs?|ran|walks?|walked|lifts?|lifted|slides?|slid|grabs?|grabbed|ties?|tied|opens?|opened|closes?|closed|carries|carried|falls?|fell|wipes?|wiped|brushes?|brushed|sets?|placed|picks?|picked|steadies| steadied|turns?|turned|rolls?|rolled)\b|ঢাল|তৈরি কর|ছুড়|লাফ|নেড়|ঘুরিয়ে|চালু|টান|নিয়ে|তুলে|রাখল|হাঁট|দৌড়|খুলল|মুছে|টানল|ধরে ফেল|সামলে|সরিয়ে|खींच|फेंक|चढ़|खोल|डाल|लगाती|उठा|रख|चल|दौड़|पकड़|लपक|गिर|मोड/u,
 stationary:/\b(?:still|stands?|stood|rests?|resting|remains?|remain|stationary|unmoving|motionless|hangs?|waits?|sits?|quietly|unchanged|hold|frozen|nothing moves)\b|স্থির|নিশ্চুপ|চুপচাপ|পড়ে আছে|পড়ে আছে|রাখা আছে|থেমে|নড়ছে না|ঝুলছে|ধরে রাখা|বসে আছে|দাঁড়িয়ে|নড়েনি|स्थिर|रुका|ठहरा|चुप|शांत|रखा है|बैठा|खड़ा|ज्यों का त्यों/u,
 measure:/\b(?:count\w*|record\w*|survey|inventory|statistics|measure\w*|data|figures?|total|log|notes|yield\w*|per day|per week|monday|tuesday|wednesday|morning.*evening|first.*second.*third)\b|পরিমাপ|তালিকা|নথি|খাতায়|নথিভুক্ত|গোনা|সংখ্যা|কতজন|শতাংশ|আগের বছর|প্রথম.*দ্বিতীয়.*তৃতীয়|आंकड़|आँकड़|मापा|गिने|गिनती|दर्ज|लिखे|प्रतिशत|सर्वेक्षण|पहला.*दूसरा.*तीसरा/u,
 quiet:/\b(?:quiet|slow|wait\w*|memory|doubt|peace|still|silence|silent|unmoving|calm|reflect\w*|pauses?|soft daylight)\b|শান্তি|স্মৃতি|অপেক্ষা|ভয়|নীরব|নিশ্চুপ|স্থির|চুপচাপ|खामोशी|शांत|ठहरा|याद|चुप|स्थिर/u,
 urgent:/\b(?:leaps?|catches?|throws?|hits?|quick\w*|urgent|runner|fast|sudden\w*|sprints?|grabs?|collapses?|knocks?|tips?|tipping|rescues?)\b|লাফ|ছুড়|দৌড়|হঠাৎ|দ্রুত|তাড়াতাড়ি|ধরে ফেল|ঝোড়ো|तेज|फेंक|गिरती|खींच|अचानक|दौड़|झट|तुरंत|फौरन|लपक/u,
 opening:/\b(?:opening|intro|start(?:ing)? title|hook)\b|শুরুর শিরোনাম|সূচনা|প্রথম শিরোনাম|प्रारंभ|शुरुआत|प्रस्तावना/u,
 detail:/\b(?:close|detail|close-up|zoom|fine weave|examine)\b|স্পষ্ট|খুঁটিনাটি|অংশটি|বিস্তারিত|नजदीक|बारीक|विवरण|करीब/u
};
function flags(text){const obj={};for(const [key,re] of Object.entries(cues))obj[key]=re.test(text)?1:0;return obj;}
export function semantic(text=''){
 const raw=String(text),n=normalize(raw);
 // Only affirmed clauses supply action/evidence/route keywords. Negative
 // clause still contributes explicit safety state and contemplative mood.
 const clauses=editorialClauses(raw),negative=clauses.filter(editorialIsNegated),positive=clauses.filter(x=>!editorialIsNegated(x));
 const asserted=normalize(positive.join(' '));
 const all=flags(n),yes=flags(asserted);
 const out={...yes,negation:negative.length>0?1:0,negativeOnly:negative.length>0&&!positive.length?1:0,mixedNegation:negative.length>0&&positive.length>0?1:0,
  quiet:all.quiet,metaphor:all.metaphor,stationary:all.stationary||(!positive.length&&negative.length)?1:0};
 const quantities=editorialQuantities(raw),literal=editorialQuantities(positive.join(' '));
 out.quantity=quantities.length>0?1:0;out.twoNumbers=literal.length>=2?1:0;
 out.literalData=out.twoNumbers&&(yes.measure||literal.some(q=>q.unit&&q.unit!=='times'&&q.unit!=='গুণ'&&q.unit!=='गुना'))?1:0;
 out.contextCarry=/^(?:it|its|this|that|they|them|then|the second|the first|same|there|he|she)\b|^(?:এটা|ওটা|সেটা|এটাই|ওটাই|এই|সেই|তারপর|এরপর|দ্বিতীয়|প্রথম|তার|এর|সে|ওরা|এদের|यह|वह|यही|वही|इसके|उसके|फिर|तब|दूसर|पहल)/u.test(n)?1:0;
 out.negativeAction=negative.length>0&&all.action&&!yes.action?1:0;
 return out;
}
function rawRoute(x){
 if(x.metaphor&&!x.documentary&&!x.typography)return 'abstract';
 if(x.documentary)return 'documentary';
 if(x.typography)return 'typography';
 if(x.literalData)return 'data';
 if(x.map)return 'map';
 if(x.compareStrong)return 'comparison';
 if(x.mechanism&&(x.causal||x.flow||!x.action))return 'mechanism';
 if(x.compare&&!x.action)return 'comparison';
 return 'illustration';
}
function contextualRoute(x,prev){
 const route=rawRoute(x),old=rawRoute(prev);
 // Current explicit visual request, concrete action, literal data or
 // reflection wins. An elliptical line may instead keep the prior
 // structured evidence/mechanism/comparison when no replacement is asserted.
 if(route==='illustration'&&x.contextCarry&&!x.action&&!x.negativeOnly&&!x.stationary&&!x.metaphor&&['map','mechanism','comparison','documentary','data'].includes(old))return old;
 if(route==='illustration'&&x.contextCarry&&!x.action&&x.stationary&&old==='documentary'&&!x.negation)return old;
 return route;
}
function preferredMotion(x,route){
 if(x.negativeOnly||x.negativeAction)return 'still';
 if(route==='data')return 'chart-grow';
 if(route==='map')return 'trace';
 if(route==='comparison')return 'compare';
 if(route==='mechanism')return x.flow?'trace':'reveal';
 if(route==='typography')return 'type-emphasis';
 if(route==='documentary')return x.detail&&!x.stationary&&!x.quiet?'camera-push':'still';
 if(route==='abstract'||x.stationary)return 'still';
 return x.action?'action':'reveal';
}
function preferredPace(x,duration){return x.quiet&&!x.urgent?'quiet':x.urgent||x.opening&&duration<=4?'energetic':'steady';}
export function features(text,context={},duration=6){
 const n=normalize(text),out=new Map([['bias',1]]),add=(k,v=1)=>out.set(k,(out.get(k)||0)+v);
 const x=semantic(text),prev=semantic(context.previous||'');
 for(const [k,v] of Object.entries(x))if(v)add('c:'+k,2);
 if(x.negation&&x.metaphor)add('c:negated-metaphor',2);
 const route=contextualRoute(x,prev);add('hint:route:'+route,1.5);
 add('hint:motion:'+preferredMotion(x,route),1.5);add('hint:pace:'+preferredPace(x,duration),1.5);
 if(context.previous){
  for(const [k,v] of Object.entries(prev))if(v)add('prev:'+k,x.contextCarry?1.4:.2);
  if(x.contextCarry){add('carry:'+rawRoute(prev),2);add('carry:route:'+route,1.5);}
 }
 const words=editorialWords(n);
 for(const word of new Set(words)){
  add('w:'+word,.8);const chars=Array.from('^'+word+'$');
  for(let size=3;size<=4;size++)for(let j=0;j+size<=chars.length;j++)add('g:'+chars.slice(j,j+size).join(''),.35);
 }
 if(/[\u0980-\u09ff]/u.test(n))add('script:bn',.2);
 if(/[\u0900-\u097f]/u.test(n))add('script:hi',.2);
 add(duration<=4?'length:short':duration>=8?'length:long':'length:medium',.5);
 return out;
}
export function baselineLabels(text,context={},duration=6){
 const x=semantic(text),prev=semantic(context.previous||'');
 let route=contextualRoute(x,prev);
 if(context.availableRoutes&&!context.availableRoutes.includes(route)){
  route=context.availableRoutes.find(r=>r==='illustration'||r==='abstract')||context.availableRoutes.find(r=>LABELS.route.includes(r))||null;
 }
 return {route,motion:preferredMotion(x,route),pace:preferredPace(x,duration)};
}
