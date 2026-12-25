import test from 'node:test';import assert from 'node:assert/strict';
import {planVisualCueSpans} from './semanticVisualBeats';
import {analyzeOceanDepthJourney} from './oceanDepthDirector';
const c=(text:string,startSec:number,endSec:number)=>({text,startSec,endSec});
test('nonvisual bridge and exact measurement label form one real topic beat, not 3 pictures',()=>{
 const cues=[c('A boat waits.',0,2),c('Keep going.',2,3),c('6,000 meters.',3,4.4),c('The abyss.',4.4,5.5),c('A fish swims past.',5.5,7)];
 const spans=planVisualCueSpans(cues,7.5,[]);
 assert.equal(spans.length,3);assert.equal(spans[1].captionRows.length,3);assert.equal(spans[1].caption,'Keep going. 6,000 meters. The abyss.');
 assert.deepEqual(spans.flatMap(s=>s.captionRows.map(r=>r.text)),cues.map(x=>x.text));
});
test('short discourse teaser attaches forward, but real foreground subject does not merge across separate scenes',()=>{
 const fixtures=[['Now for the important part.','The battery heats up.'],["And here's the craziest part.",'The moon reflects sunlight.'],['এবার আসল কথায় আসি।','নদীতে জল কমছে।'],['अब असली बात।','पेड़ की जड़ें बढ़ती हैं।']];
 for(const [prefix,next] of fixtures){const spans=planVisualCueSpans([c('A farmer walks.',0,2),c(prefix,2,3.4),c(next,3.4,6)],6,[]);assert.equal(spans.length,2,prefix);assert.equal(spans[1].captionRows.length,2);}
 assert.equal(planVisualCueSpans([c('A cart rolls.',0,2),c('A train stops.',2,4)],4,[]).length,2);
});
test('long silence is a deliberate visual boundary even during bridge',()=>{
 assert.equal(planVisualCueSpans([c('Keep going.',0,1),c('The train stops.',2.2,4)],4,[]).length,2);
});
test('depth director still reads the literal measurement after a grouped discourse prefix',()=>{
 const plan=analyzeOceanDepthJourney(['We sink into the ocean.','At 30 meters, red light fades.','At 1000 meters, sunlight is gone.','Keep going. 6,000 meters. The abyss.','At 8,300 meters, a fish appears.']);
 assert.ok(plan);assert.equal(plan[3].kind,'abyss');assert.equal(plan[3].depthM,6000);assert.equal(plan[3].literalDepth,'6,000 meters');
});
