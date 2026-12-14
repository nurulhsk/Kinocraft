import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchVisualTopic,energySubject} from './pulseVisualTopics';
test('unrelated substrings never select an illustration',()=>{
 for(const text of ['Capacity increased.','A serverless architecture','A hearty meal','A window opens']) {
  assert.equal(matchVisualTopic(text),undefined,text);
 }
 assert.equal(matchVisualTopic('Submarine exploration'),undefined);
});
test('explicit subjects outrank broad contextual words',()=>{
 assert.equal(matchVisualTopic('Digital agriculture supports communities.'),'agriculture');
 assert.equal(matchVisualTopic('Urban water treatment removes contaminants.'),'water');
 assert.equal(matchVisualTopic('A city hospital treats patients.'),'health');
 assert.equal(matchVisualTopic('Groundwater extraction causes cities to sink.'),'subsidence');
});
test('plural and multilingual subject matching preserves combining marks',()=>{
 for(const [text,topic] of [['Forests are declining.','forest'],['Factories manufacture products.','industry'],['ভূগর্ভস্থ জল','subsidence'],['सौर ऊर्जा','energy'],['সৌর শক্তি','energy'],['মাটি ক্ষয়','soil']] as const)assert.equal(matchVisualTopic(text),topic);
});
test('energy illustrations distinguish wind solar and grid',()=>{
 assert.equal(energySubject('Wind turbines generate power.'),'wind');
 assert.equal(matchVisualTopic('Wind farms produce electricity.'),'energy');
 assert.equal(matchVisualTopic('पवन ऊर्जा'),'energy');
 assert.equal(energySubject('पवन ऊर्जा'),'wind');
 assert.equal(energySubject('सौर ऊर्जा'),'solar');
 assert.equal(energySubject('সৌর শক্তি'),'solar');
 assert.equal(energySubject('Renewable power grid with a window'),'grid');
});
