import {editorialIsNegated} from './editorialLanguage';
import {D} from './sentenceDraw';
import type {VectorPath} from './vectorForge';
import type {SemanticRole} from './oceanSceneContext';

export type PhysicalSourcePlan = {
 kind:'physical'; setting:string; subject:'rock'|'cart'|'earth-sun'|'moon'|'dry-river'|'ball';
 literal:string; action?:string; ground?:string; sunLiteral?:string; relation?:string; force?:string;
};
const rock=/\b(?:stone|rock)\b|পাথর|শিলা|पत्थर|चट्टान/iu;
const cart=/\bcart\b|ঠেলাগাড়ি|ঠেলাগাড়ি|ठेला/iu;
const earth=/\bearth\b|পৃথিবী|पृथ्वी/iu;
const sun=/\bsun\b|সূর্য|सूर्य/iu;
const ground=/\b(?:the )?ground\b|মাটি|জমি|ज़मीन|जमीन|धरती/iu;
const subjectInflected=(caption:string,rx:RegExp)=>{
 const m=caption.match(rx);if(!m||m.index===undefined)return '';
 let e=m.index+m[0].length;while(e<caption.length&&/[\p{L}\p{M}]/u.test(caption[e]))e++;
 return caption.slice(m.index,e);
};
const simpleEnd=/[.!।॥]$/u;
const figurative=/\b(?:like|as if|metaphor|symbol|rock star|rock music|rock band|rock solid|stone age|stone wall|stone cold|shopping cart|add to cart|online cart|golf cart|bullock cart|ox cart|hot dog cart|cartoon|globe|model of earth|toy|stand|hypothetical|if|imagine)\b|যেন|ধরুন|উপমা|খেলনা|कल्पना|जैसे|खिलौना/iu;
/** Only simple, literal physical propositions. Unresolved complex claims
 * stay with the general director rather than silently dropping other actors.
 * Negative actions may still name a real object, never positive motion. */
export function planPhysicalSource(caption:string):PhysicalSourcePlan|null {
 const text=caption.trim().replace(simpleEnd,'');
 if(!text||text.length>180||/[?？]/u.test(caption)||figurative.test(text))return null;
 const negated=editorialIsNegated(text);
 const moonLiteral=subjectInflected(text,/\bmoon\b|চাঁদ|চন্দ্র|चाँद|चांद|चंद्रमा/iu);
 const moonBright=/^(?:(?:the )?moon\s+(?:is bright|shines|shines brightly|glows|is shining)|(?:চাঁদ|চন্দ্র)(?:টি)?\s+(?:উজ্জ্বল|আলো দিচ্ছে|জ্বলজ্বল করছে)|(?:चाँद|चांद|चंद्रमा)\s+(?:चमकता है|चमक रहा है|उज्ज्वल है))$/iu;
 if(!negated&&moonLiteral&&moonBright.test(text))return {kind:'physical',subject:'moon',literal:moonLiteral,setting:''};
 const riverLiteral=subjectInflected(text,/\briver\b|নদী|नदी/iu);
 const dryRiver=/^(?:(?:the )?river\s+(?:dries|dries up|is drying up|dried up)\s+because\s+(?:the )?rain\s+(?:stops|stopped|has stopped)|নদী\s+(?:শুকিয়ে যায়|শুকিয়ে যায়|শুকিয়ে যাচ্ছে|শুকিয়ে যাচ্ছে)\s+কারণ\s+বৃষ্টি\s+(?:থামে|বন্ধ হয়েছে|বন্ধ হয়েছে)|नदी\s+(?:सूखती है|सूख जाती है|सूख रही है)\s+क्योंकि\s+बारिश\s+(?:रुकती है|रुक जाती है|रुक गई है))$/iu;
 if(!negated&&riverLiteral&&dryRiver.test(text))return {kind:'physical',subject:'dry-river',literal:riverLiteral,setting:riverLiteral};
 const earthLiteral=subjectInflected(text,earth),sunLiteral=subjectInflected(text,sun);
 const orbitEn=/^(?:the )?earth\s+(?:orbits?|revolves? around|goes? around|travels? around)\s+(?:the )?sun$/iu;
 const orbitBn=/^(?:পৃথিবী\s+সূর্যের\s+(?:চারদিকে|চারপাশে)\s+(?:ঘোরে|ঘুরছে)|সূর্যের\s+(?:চারদিকে|চারপাশে)\s+পৃথিবী\s+(?:ঘোরে|ঘুরছে))$/u;
 const orbitHi=/^पृथ्वी\s+सूर्य\s+के\s+(?:चारों ओर|इर्द गिर्द)\s+(?:घूमती है|परिक्रमा करती है)$/u;
 // A true classification of the SAME celestial subject adds no new
 // object. Consume only that explicit precursor with its conjunction;
 // the remainder must still be the entire two-body orbit proposition.
 // Do not strip arbitrary clauses or discard distinct celestial actors.
 const starPrecursorEn=/^(?:the )?sun is a star(?:,?\s+and\s+|\.\s+(?:and\s+)?)/iu;
 const starPrecursorBn=/^সূর্য(?:টি)?\s+(?:একটি|একটা)\s+নক্ষত্র(?:,?\s+(?:এবং|ও)\s+|।\s+(?:(?:এবং|ও)\s+)?)/u;
 const starPrecursorHi=/^सूर्य\s+एक\s+तारा\s+है(?:,?\s+और\s+|।\s+(?:और\s+)?)/u;
 const precursor=[starPrecursorEn,starPrecursorBn,starPrecursorHi].find(rx=>rx.test(text));
 const orbitText=precursor?text.replace(precursor,''):text;
 if(!negated&&earthLiteral&&sunLiteral&&(orbitEn.test(orbitText)||orbitBn.test(orbitText)||orbitHi.test(orbitText)))return {kind:'physical',subject:'earth-sun',literal:earthLiteral,sunLiteral,relation:orbitText,setting:''};
 const cartLiteral=subjectInflected(text,cart);
 const cartEn=/^(?:a |the )?cart\s+(?:(?:is )?(?:rolling|moving)|rolls?|rolled|moves?|moved|stops?|stopped|rests?|stands?|will not roll|does not roll)(?:\s+(?:slowly|quickly|forward|backward|to the right|to the left|rightwards?|leftwards?))*$/iu;
 const cartBn=/^ঠেলাগাড়ি(?:টি|টা)?\s+(?:(?:ডানদিকে|ডান দিকে|বাঁদিকে|বামদিকে|সামনে)\s+)?(?:চলে|চলছে|গড়ায়|গড়ায়|গড়াচ্ছে|গড়াচ্ছে|থেমে আছে)$/u;
 const cartHi=/^(?:एक\s+)?ठेला\s+(?:(?:दाईं ओर|बाईं ओर|आगे)\s+)?(?:चलता है|चल रहा है|लुढ़कता है|रुकता है|रुका है)$/u;
 if(cartLiteral&&(cartEn.test(text)||cartBn.test(text)||cartHi.test(text))){
  const moving=!negated&&/\b(?:rolls?|rolled|rolling|moves?|moved|moving)\b|চলে|চলছে|গড়া|গড়া|चलता|चल रहा|लुढ़कता/u.test(text);
  return {kind:'physical',subject:'cart',literal:cartLiteral,action:moving?text:undefined,setting:''};
 }
 // A named simple ball with an explicit physical support and positive
 // bounce/fall is the existing circle primitive + native physics, not
 // abstract motion illustration. Unsupported/metaphoric ball stays out.
 const ballLiteral=subjectInflected(text,/\bball\b|বল|गेंद/iu);
 const floorRx=/\b(?:floor|ground)\b|মেঝে|মাটি|फ़र्श|फर्श|ज़मीन|जमीन/iu;
 const floorLiteral=subjectInflected(text,floorRx);
 const ballSource=/^(?:(?:a |the )?ball\s+(?:bounces?|bounced|is bouncing|falls?|fell|is falling)\s+(?:on|onto|toward|towards)\s+(?:the )?(?:floor|ground)|(?:বলটি|বলটা|বল)\s+(?:মেঝেতে|মাটিতে)\s+(?:লাফিয়ে ওঠে|পড়ে|পড়ছে)|(?:एक\s+)?गेंद\s+(?:फ़र्श|फर्श|ज़मीन|जमीन)\s+पर\s+(?:उछलती है|गिरती है|गिर रही है))$/iu;
 if(!negated&&ballLiteral&&floorLiteral&&ballSource.test(text))return {kind:'physical',subject:'ball',literal:ballLiteral,ground:floorLiteral,setting:floorLiteral,action:text};
 const rockLiteral=subjectInflected(text,rock),groundLiteral=subjectInflected(text,ground);
 if(!rockLiteral)return null;
 const forceEn=/^gravity\s+(?:pulls?|draws?|attracts?)\s+(?:a |the )?(?:stone|rock)\s+(?:toward(?:s)?|to)\s+(?:the )?ground$/iu;
 const forceBn=/^মাধ্যাকর্ষণ\s+পাথর(?:কে|টিকে)?\s+মাটির\s+দিকে\s+টানে$/u;
 const forceHi=/^गुरुत्वाकर्षण\s+पत्थर\s+को\s+(?:ज़मीन|जमीन|धरती)\s+की\s+ओर\s+खींचता है$/u;
 if(!negated&&groundLiteral&&(forceEn.test(text)||forceBn.test(text)||forceHi.test(text)))return {kind:'physical',subject:'rock',literal:rockLiteral,ground:groundLiteral,force:text,setting:groundLiteral};
 const rockEn=/^(?:a |the )?(?:stone|rock)\s+(?:(?:will not|does not|did not|won['’]t|doesn['’]t)\s+fall|falls?|fell|is falling|drops?|dropped|rests?|lies|is still|is motionless|does not move)(?:\s+(?:slowly|downward|down|onto the ground|on the ground|toward the ground|towards the ground))?$/iu;
 const rockBn=/^(?:পাথর|শিলা)(?:টি|টা)?\s+(?:মাটিতে\s+)?(?:পড়ে|পড়ে|পড়ছে|পড়ছে|পড়বে না|পড়বে না|স্থির থাকে|স্থির আছে)$/u;
 const rockHi=/^(?:एक\s+)?(?:पत्थर|चट्टान)\s+(?:(?:ज़मीन|जमीन|धरती)\s+पर\s+)?(?:गिरता है|गिरती है|गिर रहा है|गिरता नहीं है|नहीं गिरता|नहीं गिरेगा|स्थिर है)$/u;
 if(!rockEn.test(text)&&!rockBn.test(text)&&!rockHi.test(text))return null;
 const moving=!negated&&/\b(?:falls?|fell|falling|drops?|dropped)\b|পড়ে|পড়ে|পড়ছে|পড়ছে|गिरता|गिरती|गिर रहा/u.test(text);
 return {kind:'physical',subject:'rock',literal:rockLiteral,action:moving?text:undefined,ground:groundLiteral||undefined,setting:groundLiteral||''};
}
export interface PhysicalLayerSpec {
 name:string; paths?:VectorPath[]; reuse?:'cart'|'earth'|'sun';
 role:SemanticRole; sourceText:string;
 /** center and maximum size in frame fractions; aspect is retained */
 placement?:{x:number;y:number;width:number;height:number};
}
const d=D.absolute();
export function physicalSourceLayers(p:PhysicalSourcePlan):PhysicalLayerSpec[]{
 const out:PhysicalLayerSpec[]=[];
 const add=(name:string,paths:VectorPath[],role:SemanticRole,sourceText:string,placement?:PhysicalLayerSpec['placement'])=>out.push({name,paths,role,sourceText,placement});
 if(p.subject==='moon'){
  add('Moon',[
   d.ellipse('Moon lunar disc',.5,.5,.42,.42,'#d5d8d3'),
   d.ellipse('lunar maria north',.37,.37,.13,.12,'#a0a8a8'),
   d.ellipse('lunar maria southeast',.61,.57,.16,.13,'#abb2b0'),
   d.ellipse('crater rim upper',.62,.30,.066,.061,'#b9c0bd'),
   d.ellipse('crater floor upper',.62,.30,.043,.04,'#909c9e'),
   d.ellipse('crater rim lower',.35,.68,.08,.077,'#b6bfbc'),
   d.ellipse('crater floor lower',.35,.68,.050,.047,'#9da8a8'),
   d.ellipse('small crater',.57,.79,.035,.034,'#a5afae')
  ],'subject',p.literal,{x:.5,y:.47,width:.48,height:.57});return out;
 }
 if(p.subject==='dry-river'){
  add('dry river banks',[
   d.poly('dry land',[[0,0],[1,0],[1,1],[0,1]],'#bca27c'),
   d.blob('left dry bank',[[0,0],[.29,0],[.37,.22],[.24,.44],[.38,.67],[.22,1],[0,1]],'#a8895e'),
   d.blob('right dry bank',[[.75,0],[1,0],[1,1],[.60,1],[.76,.72],[.63,.48],[.80,.24]],'#ac8d63')
  ],'context',p.literal);
  // Exposed meandering channel, deliberately no blue water slab, boat,
  // rain effect or invented active precipitation after the narrated stop.
  add('dry river bed',[
   d.blob('exposed sediment channel',[[.29,0],[.75,0],[.80,.24],[.63,.48],[.76,.72],[.60,1],[.22,1],[.38,.67],[.24,.44],[.37,.22]],'#d5bd93'),
   d.line('eroded channel margin',[[.33,.03],[.42,.23],[.31,.43],[.44,.67],[.27,.96]],'#8c7556',.006),
   d.line('exposed channel cracks',[[.52,.2],[.49,.28],[.58,.35],[.53,.42]],'#8c7556',.008),
   d.line('dry sediment crack branch',[[.49,.28],[.43,.30],[.41,.36]],'#8c7556',.006),
   d.line('lower dry sediment crack',[[.50,.56],[.57,.63],[.52,.75],[.57,.81]],'#8c7556',.008),
   d.line('lower crack branch',[[.57,.63],[.64,.61]],'#8c7556',.006)
  ],'subject',p.literal);return out;
 }
 if(p.subject==='earth-sun'){
  add('orbital path (schematic)',[d.ellipse('Earth orbit guide',.37,.48,.36,.21,'none','#8099b3',.004)],'context',p.relation??'');
  out.push({name:'Sun',reuse:'sun',role:'subject',sourceText:p.sunLiteral!,placement:{x:.37,y:.48,width:.36,height:.46}});
  out.push({name:'Earth',reuse:'earth',role:'subject',sourceText:p.literal,placement:{x:.73,y:.48,width:.17,height:.23}});
  return out;
 }
 if(p.subject==='cart'||p.ground){
  add('ground plane',[d.poly('simple load-bearing ground',[[0,.75],[1,.75],[1,1],[0,1]],'#a8aa9d'),d.line('surface edge',[[0,.75],[1,.75]],'#84918b',.006)],'context',p.setting);
 }
 if(p.subject==='cart'){
  out.push({name:'cart',reuse:'cart',role:p.action?'action':'subject',sourceText:p.action??p.literal,placement:{x:.48,y:.60,width:.62,height:.30}});
  return out;
 }
 if(p.subject==='ball'){
  add('ball',[d.ellipse('ball circular body',.50,.50,.42,.42,'#d69a55'),
   d.ellipse('ball shaded surface',.61,.63,.22,.20,'#b67848'),
   d.ellipse('ball soft reflection',.36,.34,.12,.09,'#f3ce99')],'subject',p.literal,{x:.50,y:.60,width:.22,height:.22});
  return out;
 }
 // A true irregular, faceted, independently editable silhouette. Avoid
 // drawing a generic circle/icon/knot in place of a named physical stone.
 const paths=[d.poly('stone irregular silhouette',[[.08,.64],[.20,.27],[.52,.08],[.80,.22],[.94,.57],[.76,.87],[.37,.94],[.13,.83]],'#717b81'),
 d.poly('stone lit upper facet',[[.20,.27],[.52,.08],[.80,.22],[.67,.42],[.33,.49]],'#aeb9ba'),
 d.poly('stone shaded lower facet',[[.33,.49],[.67,.42],[.94,.57],[.76,.87],[.37,.94]],'#59676d'),
 d.poly('stone edge plane',[[.08,.64],[.20,.27],[.33,.49],[.37,.94],[.13,.83]],'#869496')];
 add('rock',paths,p.action?'action':'subject',p.action??p.literal,{x:.49,y:p.force ? .30 : p.ground&&!p.action ? .65 : .46,width:.34,height:.24});
 if(p.force)add('gravity force direction',[d.line('downward force shaft',[[.49,.44],[.49,.63]],'#395f72',.012),d.poly('downward force arrowhead',[[.465,.61],[.515,.61],[.49,.67]],'#395f72')],'evidence',p.force);
 return out;
}
