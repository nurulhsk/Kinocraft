export const LABELS = {
 route:['illustration','comparison','data','map','mechanism','documentary','typography','abstract'],
 motion:['still','reveal','action','compare','chart-grow','trace','camera-push','type-emphasis'],
 pace:['quiet','steady','energetic']
};
// Unicode script marks and numbers stay together; never edit actual source text.
export function normalize(s='') { return String(s).normalize('NFKC').toLowerCase().replace(/[\u200b-\u200d]/g,'').replace(/\s+/gu,' ').trim(); }
const cues = {
 negation:/\b(?:not|never|no|without|rather than|instead of)\b|নয়|নেই|না[ ।,;]|নাগ?া|नहीं|मत|बिना|न हो/u,
 compare:/\b(?:than|while|whereas|versus|unlike|compare|both|other)\b|তুলনা|চেয়ে|থেকে বেশি|অন্যটি|অপর|অন্য পদ্ধতি|একটি.*অন্য|जबकि|तुलना|दूसरा|दूसरी|पहला.*दूसरा/u,
 map:/\b(?:map|route|border|geograph\w*|coastline|journey|locate)\b|মানচিত্র|ভৌগোলিক|পথটা|নকশা|नक्श|मानचित्र|स्थान|रास्ते/u,
 documentary:/\b(?:photograph|photo|footage|archive|licensed|authorized|supplied|actual image|documented)\b|আসল ছবি|নিজেরা তোলা|অনুমতি|ফটোগ্রাফ|প্রকৃত ছবি|সংগ্রহ|तस्वीर|फोटो|फोटोग्राफ|वास्तविक|अनुमति|असली/u,
 typography:/\b(?:title|heading|chapter card|chapter heading|labeled)\b|শিরোনাম|অধ্যায়ের নাম|छोटा शीर्षक|शीर्षक|खंड का नाम|नाम रख/u,
 mechanism:/\b(?:through|flow|moves in|inside|transfer|absorbs?|condenses?|evaporates?|valve|energy|pressure|mechanism|internal|linked)\b|ভিতরে|ভিতর|প্রবাহ|সংকেত|সাহায্যে|চাপ|দাঁতওয়ালা|बेल्ट|जरिए|वाल्व|दबाव|ऊर्जा|भीतर|पहिया/u,
 metaphor:/\b(?:feel|forgotten|memory|doubt|peace|happiness|silence|meaning|fear|hope|promise|waiting|not always)\b|স্মৃতি|আশা|শান্তি|অপেক্ষা|ভয়|মনে হয়|সাফল্য|সুখ|खामोशी|याद|बेचैनी|संतोष|खुशी|आशंका|मन/u,
 action:/\b(?:waves?|throws?|starts?|puts?|pulls?|catches?|leaps?|returns?|moving|bends?|runner|worker)\b|ঢাল|তৈরি কর|ছুড়|লাফি|নেড়|ঘুরিয়ে|চালু|টান|নিয়ে|खींच|फेंक|चढ़|खोल|डाल|लगाती|कारीगर|मजदूर/u,
 quantity:/[%％]|\p{Nd}+/u,
 quiet:/\b(?:quiet|old|slow|wait|memory|fear|silence|archive|photo|doubt|peace)\b|শান্তি|স্মৃতি|অপেক্ষা|ভয়|পুরনো|খামোশ|पुरानी|खामोशी|मन|बेचैनी|संतोष/u,
 energy:/\b(?:leaps?|catches?|throws?|hits?|quick|urgent|runner|fast|starts?)\b|লাফ|ছুড়|দৌড়|तेज|फेंक|गिरती|खींच/u
};
export function semantic(s) {
 let n=normalize(s); const obj={}; for(const [k,re] of Object.entries(cues))obj[k]=re.test(n)?1:0;
 obj.twoNumbers=(n.match(/\p{Nd}+(?:[.,]\p{Nd}+)?/gu)||[]).length>=2?1:0;
 return obj;
}
export function features(text, context={}, duration=6) {
 const n=normalize(text); const out=new Map([['bias',1]]); const add=(k,v=1)=>out.set(k,(out.get(k)||0)+v);
 const s=semantic(n); for(const [k,v] of Object.entries(s))if(v)add('c:'+k,2);
 if(s.negation&&s.metaphor)add('c:negated-metaphor',2);
 const prev=semantic(context.previous||''); for(const [k,v] of Object.entries(prev))if(v)add('prev:'+k,.35);
 const words=n.match(/[\p{L}\p{M}\p{Nd}]+/gu)||[];
 for(const word of new Set(words)) {
  add('w:'+word,.8); const chars=Array.from('^'+word+'$');
  for(let size=3;size<=4;size++)for(let j=0;j+size<=chars.length;j++)add('g:'+chars.slice(j,j+size).join(''),.35);
 }
 if(/[\u0980-\u09ff]/u.test(n))add('script:bn',.2);
 if(/[\u0900-\u097f]/u.test(n))add('script:hi',.2);
 add(duration<=4?'length:short':duration>=8?'length:long':'length:medium',.5);
 return out;
}
export function baselineLabels(text, context={}, duration=6) {
 const x=semantic(text); let route='illustration';
 // Prioritized deterministic baseline: negative event + reflection, proven evidence,
 // explicit heading, literal data, named geography, comparison and mechanism.
 if(x.negation&&x.metaphor||x.metaphor&&!x.documentary&&!x.typography)route='abstract';
 else if(x.documentary)route='documentary';
 else if(x.typography)route='typography';
 else if(x.twoNumbers)route='data';
 else if(x.map)route='map';
 else if(x.compare)route='comparison';
 else if(x.mechanism)route='mechanism';
 if(context.availableRoutes && !context.availableRoutes.includes(route)) {
  route=context.availableRoutes.find(r=>r==='illustration'||r==='abstract')||context.availableRoutes.find(r=>LABELS.route.includes(r))||null;
 }
 const motion=({abstract:'still',documentary:'still',typography:'type-emphasis',data:'chart-grow',map:'trace',comparison:'compare',mechanism:'reveal',illustration:'action'})[route]||'still';
 const pace=x.quiet?'quiet':x.energy||duration<=4?'energetic':'steady';
 return {route,motion,pace};
}
