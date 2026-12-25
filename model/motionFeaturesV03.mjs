import {features,semantic,normalize} from './features.mjs';
import {editorialIsNegated,editorialWords} from '../src/utils/editorialLanguage.ts';
export const MOTION_LABELS=['still','reveal','action','compare','chart-grow','trace','camera-push','type-emphasis'];
const ROUTE_ALLOWED={
 illustration:['still','reveal','action'],mechanism:['still','reveal','trace','action'],
 comparison:['still','reveal','compare'],data:['still','reveal','chart-grow'],map:['still','reveal','trace'],
 documentary:['still','reveal','camera-push'],typography:['still','reveal','type-emphasis'],abstract:['still','reveal']
};
const CANDIDATE_ALLOWED={
 'native-rig':['still','reveal','action','trace'],'editable-vector':['still','reveal','action','compare'],
 'structured-chart':['still','chart-grow','compare','reveal'],'structured-map':['still','trace','reveal'],
 mechanism:['still','reveal','trace','action'],'authorized-photo':['still','camera-push','reveal'],typography:['still','reveal','type-emphasis']
};
export function allowedMotionLabels(route,candidateType){
 const routeAllowed=ROUTE_ALLOWED[route]??MOTION_LABELS;
 const candidateAllowed=CANDIDATE_ALLOWED[candidateType]??MOTION_LABELS;
 return routeAllowed.filter(l=>candidateAllowed.includes(l));
}
// These signs describe actual action and framing, not arbitrary movement.
const PHYSICAL=/\b(?:tip|tips|tipped|shake|shakes|shook|roll|rolls|rolled|turn|turns|turned|rotate|rotates|rotated|spin|spins|spun|lift|lifts|lifted|raise|raises|raised|lower|lowers|lowered|pull|pulls|pulled|push|pushes|pushed|fold|folds|folded|walk|walks|walked|run|runs|ran|catch|catches|caught|throw|throws|threw|press|presses|pressed|open|opens|opened|close|closes|closed|carry|carries|carried|place|places|placed|move|moves|moved|swing|swings|swung|slide|slides|slid|flip|flips|flipped|pour|pours|poured|drop|drops|dropped)\b|তুলল|তুলে|টান|ঠেল|ঢাল|ঝাঁক|ঘোর|ঘুর|দৌড়|হাঁট|নাড়|নেড়|ছাড়ল|ছাড়ে|ফেল|ধর|ওঠ|নাম|পাল্ট|পেরিয়ে|সরিয়ে|চলে|খুল|বন্ধ কর|পাক|गिर|धकेल|खींच|उठा|उठी|घुमा|घूम|मोड़|चल|दौड़|झुक|झटक|पकड़|छोड़|रख|डाल|खोल|बंद कर|पलट|हिल|फेंक/u;
const HOLD=/\b(?:hold|still|stationary|motionless|resting|rests?|remains?|stays?|fixed|frozen|quietly|pause|unchanged|no motion|no movement|do not move|without moving|sits?|stands?|stopped|settled|at rest|end position|no zoom)\b|স্থির|নিশ্চুপ|নড়ছে না|নড়েনি|থেমে|বসে|দাঁড়িয়ে|দাঁড়িয়|অপরিবর্তিত|রাখা আছে|ঝুলছে|কোনো গতি|নড়বে না|নড়াচড়া নয়|অপেক্ষা|स्थिर|रुका|रुकी|ठहर|चुप|बैठ|न हिल|नहीं हिल|रखा है|ज्यों का त्यों|अचल|बंद पड़ा/u;
const TRACE=/\b(?:through|along|across|flows?|passes?|travels?|circulat\w*|route|path|ray|beam|transfers?|from.*to|around|moves? toward|feeds?|carried through)\b|প্রবাহ|ভিতর দিয়ে|নলের|পথ|বরাবর|দিয়ে যায়|পৌঁছ|গিয়ে|থেকে.*দিকে|আলো|রশ্মি|बह|प्रवाह|गुजर|रास्त|मार्ग|पथ|किरण|से.*तक|दिशा|पहुंच|पहुच/u;
const REVEAL=/\b(?:cross.section|cutaway|reveal|uncover|inside|expose|open the cover|show.*inside|sectional|layer by layer|assemble|components?|hidden part)\b|ভেতরের|ভিতরের|ঢাকনা|স্তর|কেটে|আড়াল|ভেতরটা|ভিতরটা|খুলে দেখ|অংশ দেখ|भीतर दिख|अंदर दिख|अनुप्रस्थ|काट|ढक्कन|परत|खोलकर|छिपा|भाग दिख/u;
const DETAIL=/\b(?:detail|close-up|close photograph|closer|close enough|signature|seal|fine print|read|legible|magnify|examine|tiny mark|local zoom|detail crop)\b|খুঁটিনাটি|বিশদ|অক্ষর|লেখা|স্বাক্ষর|মোহর|কাছে|পড়া যায়|পড়া যায়|দাগ|छोटे अक्षर|हस्ताक्षर|मुहर|करीब|बारीक|पढ़|निशान/u;
const NO_PUSH=/\b(?:no zoom|do not zoom|never zoom|keep.*full frame|keep.*unchanged|don't crop|do not crop|no camera movement)\b|জুম নয়|জুম করো না|পুরো ছবিটা|ফ্রেম না বদল|ক্যামেরা স্থির|ज़ूम नहीं|ज़ूम मत|पूरा चित्र|फ्रेम न बदल|कैमरा स्थिर/u;
const DIRECTION=/\b(?:left|right|upward|downward|up|down|clockwise|counterclockwise|rotate|tilt|roll)\b|বামে|ডানে|উপরে|ওপরে|নিচে|নীচে|ঘোর|ঘুর|উঠ|নাম|बाएं|बाएँ|दाएं|दाएँ|ऊपर|नीचे|घूम|घुमा|मोड़/u;
const NO_MOTION=/\b(?:no motion|no movement|nothing moves|do not animate|do not move|stays completely still)\b|কোনো গতি নয়|নড়াচড়া নয়|কিছু নড়বে না|পুরো স্থির|कोई गति नहीं|मत हिलाओ|कुछ नहीं हिलता|पूरी तरह स्थिर/u;
function clauses(text){return String(text).split(/,(?=\s)|[;।!?]|\b(?:but|then|yet|however|while|rather than|instead)\b|কিন্তু|তারপর|বরং|অথচ|लेकिन|जबकि|फिर|बल्कि/giu).filter(c=>c.trim());}
export function motionSemantics(text,previous=''){
 const raw=normalize(text),parts=clauses(text),positive=parts.filter(c=>!editorialIsNegated(c)),negative=parts.filter(editorialIsNegated),yes=normalize(positive.join(' '));
 const context=semantic(text).contextCarry?normalize(previous):'';
 return {physical:PHYSICAL.test(yes),held:HOLD.test(raw),explicitNoMotion:NO_MOTION.test(raw),trace:TRACE.test(yes),reveal:REVEAL.test(yes),detail:DETAIL.test(yes),noPush:NO_PUSH.test(raw),direction:DIRECTION.test(yes),
  negativeOnly:negative.length>0&&!positive.length,mixed:negative.length>0&&positive.length>0,priorTrace:TRACE.test(context),priorReveal:REVEAL.test(context),priorDetail:DETAIL.test(context)};
}
export function strongMotionBaseline(text,{route,candidateType,previous=''}={}){
 const x=motionSemantics(text,previous);let m='reveal';
 if(x.explicitNoMotion||x.negativeOnly||x.held&&!x.physical&&!x.trace&&!x.reveal&&!x.detail)m='still';
 else if(route==='abstract')m='still';
 else if(route==='comparison')m='compare';
 else if(route==='data')m='chart-grow';
 else if(route==='map')m='trace';
 else if(route==='typography')m='type-emphasis';
 else if(route==='documentary')m=(x.detail||x.priorDetail)&&!x.noPush?'camera-push':'still';
 else if(route==='mechanism')m=x.reveal?'reveal':x.trace||x.priorTrace?'trace':x.physical?'action':x.priorReveal?'reveal':'reveal';
 else if(route==='illustration')m=x.physical?'action':x.held?'still':'reveal';
 const allowed=allowedMotionLabels(route,candidateType);
 return allowed.includes(m)?m:allowed.includes('still')?'still':allowed[0]??null;
}
export function motionFeatures(text,context={},duration=6){
 const out=features(text,context,duration),add=(k,v=1)=>out.set(k,(out.get(k)||0)+v);
 const x=motionSemantics(text,context.previous||'');
 for(const [key,val] of Object.entries(x))if(val)add('motion:'+key,2.5);
 if(context.route)add('route:'+context.route,3);
 if(context.candidateType)add('candidate:'+context.candidateType,2);
 const hint=strongMotionBaseline(text,context);if(hint)add('motionHint:'+hint,1.5);
 for(const [key,val] of Object.entries(x))if(val&&context.route)add('route:'+context.route+':'+key,1.5);
 return out;
}
