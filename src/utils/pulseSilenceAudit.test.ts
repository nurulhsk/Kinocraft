import test from 'node:test';
import assert from 'node:assert/strict';
import {captionIsAbsentOrNonEvent,requestsPulseSilence,suppressNewPulseEffects} from './pulseSilence';
import {pulseFoleyBudget} from './pulseAudioDirection';
import {eventSfxFor} from '../optional/repoLinks/director';
test('explicit multilingual silence suppresses newly planned effect metadata',()=>{
 for(const caption of ['A moment of silence','এক মুহূর্তের নীরবতা','সম্পূর্ণ নীরবতায়','নীরব শ্রদ্ধাঞ্জলি','एक क्षण का मौन','पूर्ण मौन','मौन रखें']){
  assert.equal(requestsPulseSilence(caption),true,caption);
  assert.equal(suppressNewPulseEffects(caption),true,caption);
  assert.equal(pulseFoleyBudget({caption,duration:4}),0,caption);
  assert.equal(eventSfxFor(caption),null,caption);
 }
});
test('later asserted real events rescue absence classification',()=>{
 for(const caption of [
 'The pump failed to stop and the tank overflowed',
 'The farmer failed to cut the rope but he shouted loudly',
 'The bell did not ring, then it exploded',
 'The bell did not ring and the dog never barked',
 ])assert.equal(captionIsAbsentOrNonEvent(caption),caption.includes('never barked'),caption);
});
test('ordinary, negated and speculative silence remains distinct',()=>{
 for(const caption of ['A quiet morning','Not a moment of silence','Could we observe silence?','শান্ত সকাল','হয়তো সম্পূর্ণ নীরবতায়','शायद पूर्ण मौन','पूर्ण मौन नहीं']){
  assert.equal(requestsPulseSilence(caption),false,caption);
 }
});
test('preserve prior owner-verdict absence cases',()=>{
 for(const caption of ['The ferry failed to arrive that morning.','The bell almost rang, but the rope snapped.','She dreamed the thunder cracked over the hills.','The rain nearly fell, then the clouds moved on.','The bridge was never built over the gorge.']){
  assert.equal(captionIsAbsentOrNonEvent(caption),true,caption);
 }
 for(const caption of ['No bridge crossed the wide river.','Prices nearly doubled in five years.','Almost every boat sank in the storm.','The bell did not ring, then it rang at dawn.','The ferry failed to arrive, so women rowed across the river.','No machinery starts','The boat did not sink that winter.']){
  assert.equal(captionIsAbsentOrNonEvent(caption),false,caption);
 }
});
