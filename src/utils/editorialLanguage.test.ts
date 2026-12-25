import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialIsNegated,editorialQuantities} from './editorialLanguage';
import {editorialContext,literalQuantities,offlineLayerEvidenceMatches} from './offlineIntelligence';
import {isNegated,keyVerbOf,quantitiesIn,relationToPrevious,affirmedPart} from '../optional/repoLinks/pulseBrain';
import type {CanvasElement,Scene} from '../types/studio';

test('positive Bengali and Hindi noun endings are not negation tokens in either real direction path',()=>{
 const positive=[
 'এই ঘটনা আজ ঘটল','পুরনো সোনা আজ জ্বলছে','রচনা সুন্দর হলো','তিনি নদীর পাশে দাঁড়ালেন','নতুন বাগান তৈরি হলো',
 'मन आज शांत है','जीवन नदी की तरह बहता है','वचन पूरा हुआ','नदी का पानी साफ है','सूरज चमकता है',
 'The leaves fall','No wonder the sky is blue','Not only the river but also the lake','No. 3 is open','No doubt it happened'];
 const negative=[
 'নৌকাটি আসেনি','সে গেল না','গাছ নেই','কাজ হয়নি','শিশুটি পারেনি',
 'नाव नहीं आई','वह नहीं चला','मत जाओ','वह बिना पानी के रहा','न जाओ',
 'No boat arrived','He did not walk','The train didn’t come','The dog never barked','They failed to arrive'];
 for(const line of positive){
  assert.equal(editorialContext(line).explicitNegation,false,line);
  assert.equal(isNegated(line),false,line);
  assert.ok(editorialContext(line).positiveClauses.length,line);
 }
 for(const line of negative){
  assert.equal(editorialIsNegated(line),true,line);
  assert.equal(editorialContext(line).explicitNegation,true,line);
  assert.equal(isNegated(line),true,line);
 }
});
test('Indian grouping is one exact quantity and cannot authorize fabricated numeric fragments',()=>{
 const caption='শহরে ১,২৩,৪৫৬ মানুষ';
 const scene:Scene={id:'s',title:'Population',caption,duration:4,backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]};
 const element=(v:number):CanvasElement=>({id:'chart',type:'image',label:'Population chart',x:20,y:20,width:60,height:50,color:'#FFFFFF',fontSize:16,opacity:1,animation:'none',delay:0,zIndex:1,dataMotion:{title:'Population',unit:'people',duration:4,labels:true,textColor:'#FFFFFF',csv:'Name,Value\nActual,'+v}});
 assert.deepEqual(literalQuantities(caption),['1,23,456']);
 assert.equal(offlineLayerEvidenceMatches(element(123456),scene),true);
 for(const fragment of [1.23,123,456,1,23]){
  assert.equal(offlineLayerEvidenceMatches(element(fragment),scene),false,String(fragment));
 }
 assert.deepEqual(quantitiesIn(caption),[{value:123456,unit:'',scale:1}]);
});
test('quantities preserve Bengali/Hindi percentages, units, grouped decimal and signed range meaning',()=>{
 assert.deepEqual(quantitiesIn('৪০%মানুষ, ৬০ শতাংশ').map(q=>[q.value,q.unit]),[[40,'%'],[60,'%']]);
 assert.deepEqual(quantitiesIn('४० प्रतिशत बच्चे और ६०% वयस्क').map(q=>[q.value,q.unit]),[[40,'%'],[60,'%']]);
 assert.deepEqual(editorialQuantities('১,২৩,৪৫৬.৫ কেজি 12,345 km -2.5 40-60').map(q=>q.value),[123456.5,12345,-2.5,40,60]);
 assert.deepEqual(editorialQuantities('ambiguous 1,23').map(q=>q.value),[]);
 assert.deepEqual(literalQuantities('সৌর ৪০%, पवन ६० प्रतिशत, wind 25%'),['40%','60 प्रतिशत','25%']);
});
test('common localized and irregular English actions are recognized without enacting negated clauses',()=>{
 const cases:[string,string|null][]=[
  ['কৃষক ঝুড়ি নিয়ে গেল','carry'],['वह नदी पार गया','cross'],['কৃষক হাঁটল','walk'],['वह दौड़ी','run'],
  ['The farmer carried the basket','carry'],['The leaves fall','fall'],['He leaves home','leave'],['The bridge was built','build'],
  ['The boat arrived','arrive'],['No boat arrived',null],['নৌকাটি আসেনি',null],['नाव नहीं आई',null],
  ['The boat did not arrive, but workers crossed the river','cross']];
 for(const [line,verb] of cases)assert.equal(keyVerbOf(line),verb,line);
});
test('explicit contrast and continuation use multilingual connectives; source text remains untouched',()=>{
 assert.equal(relationToPrevious('কিন্তু নদী শুকিয়ে গেল','আগে জল ছিল'),'contrasts');
 assert.equal(relationToPrevious('लेकिन नदी सूख गई','पहले पानी था'),'contrasts');
 assert.equal(relationToPrevious('তাই কৃষক চলে গেল','জমি শুকিয়ে গেল'),'causes');
 assert.equal(relationToPrevious('फिर नाव चली','पहले लोग आए'),'continues');
 assert.equal(affirmedPart('নৌকা নয়, বরং গাছ'),'গাছ');
 assert.equal(affirmedPart('नाव नहीं बल्कि पेड़'),'पेड़');
});
import {understandWholeAudio} from '../optional/repoLinks/pulseBrain';
test('real legacy whole-script decision metadata retains source language, literal number, action and contrast',()=>{
 const captions=['৪০ শতাংশ মানুষ নদীর পাশে থাকে','কৃষক ঝুড়ি নিয়ে গেল','কিন্তু নদী শুকিয়ে গেল'];
 const analysis=understandWholeAudio(captions);
 assert.equal(analysis.lines.length,3);
 assert.equal(analysis.lines[0].caption,captions[0]);
 assert.equal(analysis.lines[0].quantities[0].value,40);
 assert.equal(analysis.lines[1].keyVerb,'carry');
 assert.equal(analysis.lines[2].relation,'contrasts');
});
test('chemical identifiers and unit exponent digits are not fabricated quantity evidence',()=>{
 assert.deepEqual(editorialQuantities('CO2 and 100 m²; ratio 40-60').map(q=>q.value),[100,40,60]);
 assert.deepEqual(editorialQuantities('CO₂ and １００％').map(q=>q.value),[100]);
});
