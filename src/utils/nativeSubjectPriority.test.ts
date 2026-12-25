import test from 'node:test';import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';import {directOfflineEditorialScenes} from './offlineIntelligence';
import {detectSceneSubjectsForDirector} from './pulseVectorForgeProducer';
import type {Scene} from '../types/studio';
const inputs=[['A rabbit rests beside a tree.','Rabbit illustration'],['A train moves across a bridge.','Train illustration'],['শিয়াল মাঠে দাঁড়িয়ে আছে।','Fox illustration'],['एक हाथी जंगल में चलता है।','Elephant illustration'],['बच्चा गुब्बारा लेकर खड़ा है।','Child illustration'],['বিড়ালটি বসে আছে।','Cat illustration']];
test('concrete EN/BN/HI subjects use actual VectorForge geometry rather than unrelated abstract hero families',()=>{
 const scenes=inputs.map(([caption],i):Scene=>({id:'s'+i,title:'Original literal subject',caption,duration:5,captionWindow:{startSec:0,endSec:5},backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]}));
 const r=executePulsePlan([scenes,[],[],[],'16:9'],false,undefined,true),f=directOfflineEditorialScenes(r.scenes,'16:9');
 for(let i=0;i<inputs.length;i++){const [caption,title]=inputs[i],layers=f.scenes[i].elements.filter(e=>!e.hidden);assert.ok(layers.some(e=>e.vectorGraphic?.title?.toLowerCase().includes(title.toLowerCase())),caption+' actual '+title);assert.ok(!layers.some(e=>e.label.startsWith('Sentence illustration / abstract-')),caption);assert.equal(f.scenes[i].caption,caption);}
});
test('localized complete train noun wins over substring car; explicitly separate car remains valid',()=>{
 const names=detectSceneSubjectsForDirector('नदी के पुल से रेलगाड़ी गुजरती है।');assert.ok(names.includes('train'));assert.ok(!names.includes('car'));
 assert.ok(detectSceneSubjectsForDirector('A train passes a car.').includes('car'));
});
