// Independent post-fit challenge. Authored after model weights were frozen.
// Not read by train.mjs; never used to choose hyperparameters.
import {predict,baselinePredict} from './editorialRanker.mjs';
const cases=[
 ['en','sundial','A shadow rotates across the stone dial as the Sun appears to move across the sky.',7,'mechanism','steady'],
 ['en','cloth','The cotton cloth drinks up water faster, while the waxed cloth barely absorbs it.',6,'comparison','steady'],
 ['en','archive','Our licensed archive image of the old library entrance belongs here, unchanged.',5,'documentary','steady'],
 ['en','survey','At dawn 14 birds were counted, at noon 21, and in the evening 8.',6,'data','steady'],
 ['en','journey','The courier travels from Nairobi to Mombasa before crossing to Lamu.',8,'map','steady'],
 ['en','memory','What if the empty room is only an echo of a friendship that vanished?',8,'abstract','quiet'],
 ['en','launch','Opening headline: The Hidden World of Seeds.',3,'typography','energetic'],
 ['en','pottery','The potter lifts the clay cup from the spinning wheel and sets it beside the others.',5,'illustration','steady'],
 ['bn','loom','তাঁতের শাটল সুতো নিয়ে এপার থেকে ওপার যায়, তারপর নতুন বোনা সারি তৈরি হয়।',7,'mechanism','steady'],
 ['bn','materials','ভেজা কাগজ সহজে ছিঁড়ে যায় কিন্তু শুকনো কাগজ তুলনায় শক্ত থাকে।',6,'comparison','steady'],
 ['bn','family','আমাদের অনুমোদিত পারিবারিক পুরোনো ছবিটি এখানে দেখাও, ছবির কোনও পরিবর্তন নয়।',5,'documentary','steady'],
 ['bn','orchard','সোমবার ১৯টি আম, মঙ্গলবার ২৭টি এবং বুধবার ১৩টি আম গোনা হল।',6,'data','steady'],
 ['bn','journey-bn','নৌকাটি শিলিগুড়ি নয়, কলকাতা থেকে হলদিয়া হয়ে সাগরদ্বীপের দিকে যায়।',8,'map','steady'],
 ['bn','reflection','হারিয়ে যাওয়া দিনের স্মৃতিগুলো যেন ধীরে ধীরে জানালার বাইরে মিলিয়ে যাচ্ছে।',8,'abstract','quiet'],
 ['bn','headline','শুরুর শিরোনাম: ছোট্ট বীজের বিশাল পৃথিবী।',3,'typography','energetic'],
 ['bn','craft','মেয়েটি ঝুড়িটা তুলে বাঁশের বেড়ার পাশে রেখে দিল।',5,'illustration','steady'],
 ['hi','gear','पहला दाँतेदार पहिया घूमता है, और उसके दाँत दूसरे पहिये को विपरीत दिशा में चलाते हैं।',7,'mechanism','steady'],
 ['hi','surface','काँच की सतह चिकनी है लेकिन खुरदरी लकड़ी में अधिक घर्षण होता है।',6,'comparison','steady'],
 ['hi','archive-hi','हमारे प्रोजेक्ट में अनुमति प्राप्त पुराने पुल की तस्वीर यहाँ दिखाएँ, कोई नई तस्वीर नहीं।',5,'documentary','steady'],
 ['hi','orchard-hi','सुबह १३ सेब, दोपहर में २६ और शाम को ९ सेब गिने गए।',6,'data','steady'],
 ['hi','journey-hi','यात्रा जयपुर से शुरू होकर अजमेर के रास्ते उदयपुर तक जाती है।',8,'map','steady'],
 ['hi','reflection-hi','बीता हुआ समय जैसे एक ऐसी परछाई है जिसे पकड़ने पर भी वह नहीं मिलता।',8,'abstract','quiet'],
 ['hi','headline-hi','प्रारंभ शीर्षक: बीजों की अनदेखी दुनिया।',3,'typography','energetic'],
 ['hi','craft-hi','बढ़ई लकड़ी के टुकड़े को उठाकर खिड़की के पास रखता है।',5,'illustration','steady']
];
const rows=cases.map(([language,group,text,duration,route,pace])=>{
 const p=predict(text,{},duration),b=baselinePredict(text,{},duration);
 return {language,group,text,duration,expected:{route,pace},predicted:{route:p.route.label,pace:p.pace.label},accepted:{route:p.route.accepted,pace:p.pace.accepted},baseline:{route:b.route.label,pace:b.pace.label}};
});
const metrics={};
for (const axis of ['route','pace']){
 const accepted=rows.filter(r=>r.accepted[axis]);metrics[axis]={n:rows.length,raw:rows.filter(r=>r.predicted[axis]===r.expected[axis]).length,baseline:rows.filter(r=>r.baseline[axis]===r.expected[axis]).length,accepted:accepted.length,acceptedCorrect:accepted.filter(r=>r.predicted[axis]===r.expected[axis]).length,byLanguage:Object.fromEntries(['en','bn','hi'].map(lang=>{const subset=rows.filter(r=>r.language===lang);return [lang,{n:subset.length,raw:subset.filter(r=>r.predicted[axis]===r.expected[axis]).length,baseline:subset.filter(r=>r.baseline[axis]===r.expected[axis]).length}]}))};
}
console.log(JSON.stringify({frozenModel:true,provenance:'original independent post-fit challenge, single annotator, not training data',metrics,rows},null,2));
