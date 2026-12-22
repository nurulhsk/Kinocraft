import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {validateComposition,sampleTrack} from './contract.mjs';
const example=JSON.parse(readFileSync(new URL('./example.json',import.meta.url),'utf8'));
test('valid example',()=>assert.deepEqual(validateComposition(example),example));
test('reject invalid timing',()=>assert.throws(()=>validateComposition({...example,durationFrames:0})));
test('reject invalid motion',()=>{const s=structuredClone(example);s.layers[0].motion.scale[1].at=0;assert.throws(()=>validateComposition(s));});
test('deterministic seeking',()=>{const keys=example.layers[0].motion.scale;assert.equal(sampleTrack(keys,1,x=>x),1);assert.equal(sampleTrack(keys,0,x=>x),.1);assert.equal(sampleTrack(keys,.5,x=>x),.55);});
