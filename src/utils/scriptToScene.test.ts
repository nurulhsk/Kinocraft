import test from 'node:test';
import assert from 'node:assert/strict';
import { splitScript, compileScriptScenes } from './scriptToScene.ts';
test('suggests literal topic, figure and comparison layouts',()=>{const beats=splitScript('Forests absorb carbon. Factories produce 25 million tonnes. Solar versus coal.');assert.equal(beats.length,3);assert.deepEqual(beats.map(b=>b.layout),['topic','figure','comparison']);for(const ratio of ['16:9','9:16','1:1','4:5'] as const){const scenes=compileScriptScenes(beats,'documentary',ratio);assert.equal(scenes.length,3);assert.equal(scenes[1].elements.find(e=>e.label==='Narrated figure')?.text,'25 million');assert.ok(scenes.every(s=>s.elements.every(e=>e.x+e.width<=100&&e.y+e.height<=100)));}});
test('segments Hindi and Bengali',()=>{assert.equal(splitScript('जंगल महत्वपूर्ण हैं। पानी आवश्यक है।',145,'hi').length,2);assert.equal(splitScript('গাছ আমাদের সম্পদ। নদী আমাদের জীবন।',145,'bn').length,2);});
test('preserves long narration',()=>{const long=Array.from({length:100},(_,i)=>`word${i}`).join(' ');assert.equal(splitScript(long).map(b=>b.text).join(' '),long);});
test('validates timing and text',()=>{assert.throws(()=>splitScript('hi',0));assert.throws(()=>compileScriptScenes([{text:'',duration:3,layout:'editorial'}],'data','16:9'));});
