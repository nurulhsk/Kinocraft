import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOfflinePlans,compileOfflineScenes} from './offlineDirector';
import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {assertPulseVisualIntent,hasMeaningfulPulseVisual} from './pulseVisualIntent';
import type {SceneSegmentBlueprint} from './voiceoverEngine';
import type {LocalSceneDirection} from './localDirector';
import type {Scene} from '../types/studio';
const captions=[
'আমরা ছোটবেলা থেকে এই কথাটাই শুনে বড় হয়েছি।','একদিন একটা ছোট্ট মেয়ে গ্রামের পথ দিয়ে হাঁটছিল।','সে দেখল পুকুরের পাশে একটা কুকুর বসে আছে।','তারপর হঠাৎ আকাশ কালো হয়ে গেল।','কিন্তু সেই মুহূর্তে কী ঘটেছিল কেউ জানত না।','পরের দিন সকালে সব বদলে গেল।','যখন মানুষ কোনো সিদ্ধান্ত নেয়, তখন তার মস্তিষ্কে বহু ঘটনা ঘটে।','মানুষ কেন মৃত্যুকে ভয় পায়?','জল আমাদের জীবন।',
'वह बचपन से एक छोटे से गाँव में रहता था।','एक दिन उसने सड़क पर एक घायल पक्षी देखा।','उसने पक्षी को उठाया और घर ले गया।','लेकिन अगले दिन कुछ ऐसा हुआ जिसकी किसी ने कल्पना नहीं की थी।','हम अक्सर सोचते हैं कि हम सही हैं।','जब कोई इंसान फैसला करता है तो उसके दिमाग में कई प्रक्रियाएँ चलती हैं।','उसके बाद वह चुपचाप बैठ गया।',
'The farmer walks beside the river at dawn.','The story began many years ago.','Everything had changed by morning.','Map of India and Japan','Sales grew from 10 million to 2 billion.'
];
const bps=captions.map((caption,index)=>({index,caption,durationSec:5,startSec:index*5,endSec:index*5+5,sceneSeed:index+1,headline:caption}) as SceneSegmentBlueprint);
const make=()=>compileOfflineScenes(bps,buildOfflinePlans(bps,'documentary'),'documentary',false,{aspectRatio:'9:16',deferIllustration:true});
const model=(kind:'null'|'invalid'|'valid'):LocalSceneDirection[]=>captions.map((caption,index)=>({index,meaning:caption,subject:caption,action:'',secondary:'',relation:'',setting:'',emotion:'neutral',intention:'statement',style:'documentary',camera:'locked',engines:kind==='null'?{vector:null,renderer:null,template:null,type:null}:kind==='invalid'?{vector:null,renderer:{kind:'d3-data',reason:'injected invalid choice'},template:null,type:null}:index===7?{vector:null,renderer:{kind:'typographic',reason:'inappropriate narration-only text'},template:{layout:'typographic'},type:{headline:caption,effect:'rise'}}:{vector:{draw:caption,avoid:'',background:'place'},renderer:{kind:'vector',reason:'injected narrative visual'}}}));
test('realistic audio transcript has actual meaningful non-caption artwork with rule, nullable, invalid and valid model decisions',()=>{
 const catalog=getBuiltInAssetCatalog();
 for(const direction of [undefined,model('null'),model('invalid'),model('valid')]){
  const original=make();
  original.forEach(s=>{s.captionWindow={startSec:.1,endSec:4.9};});
  const snapshot=JSON.stringify(original);
  const result=executePulsePlan([original,catalog,[],[],'9:16'],false,direction);
  assert.equal(JSON.stringify(original),snapshot);
  assertPulseVisualIntent(result.scenes,result.visualRequirements);
  assert.equal(result.scenes.length,captions.length);
  result.scenes.forEach((s,i)=>{
   assert.equal(s.caption,captions[i]);assert.equal(s.duration,5);assert.deepEqual(s.captionWindow,original[i].captionWindow);
   assert.equal(result.visualRequirements[i].kind,'visual');
   assert.ok(hasMeaningfulPulseVisual(s),captions[i]);
   assert.ok(!s.elements.some(e=>!e.hidden&&e.label==='PulseCut kinetic headline'&&e.text===s.caption));
  });
  const paths=(i:number)=>result.scenes[i].elements.filter(e=>!e.hidden).flatMap(e=>e.vectorGraphic?.paths.map(p=>p.name)??[]);
  assert.ok(paths(1).some(p=>/Narrated person/i.test(p)),'girl should produce actual human vector artwork');
  assert.ok(paths(2).some(p=>/Dog head/i.test(p))&&paths(2).some(p=>/Dog front leg/i.test(p)),'dog gaze scene has actual dog anatomy');
  assert.ok(paths(3).some(p=>/Dark approaching cloud/i.test(p)),'dark sky is real clouds, not an unrelated symbol');
  assert.ok(result.scenes[10].elements.some(e=>!e.hidden&&/Hero bird/.test(e.label)),'injured bird narration retains bird');
  assert.ok(result.scenes[14].elements.some(e=>!e.hidden&&/brain-mind/.test(e.label)),'brain decision scene is not a house or unrelated icon');
  assert.ok(result.scenes[19].elements.some(e=>!e.hidden&&e.geoMotion?.csv==='country\nIndia\nJapan'));
  assert.ok(result.scenes[20].elements.some(e=>!e.hidden&&e.label.startsWith('D3 data /')));
 }
});
test('visual gate rejects caption-only green page, arbitrary icon and background-only fallback before publication',()=>{
 const base:Scene={id:'fake',title:'fake',caption:'Narration',duration:5,backgroundType:'solid',backgroundColor:'#22ff44',transition:'cut',elements:[]};
 const common={id:'caption',type:'heading' as const,label:'Narration',x:10,y:20,width:80,height:50,color:'#fff',fontSize:40,opacity:1,animation:'fade' as const,delay:0,zIndex:1};
 for(const elements of [[{...common,text:'Narration'}],[{...common,type:'vector-icon' as const,lucideIconName:'TreePine'}],[{...common,type:'pattern-visual' as const,patternKind:'wave-mesh' as const}]]){
  assert.throws(()=>assertPulseVisualIntent([{...base,elements}],[{sceneId:'fake',kind:'visual'}]),/Existing timeline was not changed/);
 }
 assert.throws(()=>assertPulseVisualIntent([{...base,elements:[{...common,text:'Narration'}]}],[{sceneId:'fake',kind:'designed-typography'}]),/visual review/);
});
