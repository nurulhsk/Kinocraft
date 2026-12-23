import assert from 'node:assert/strict';
import test from 'node:test';
import { applyContentRichLayers, contentDomain, verifyContentRich, contentRichScore } from './contentRichLayers';
import type { Scene } from '../types/studio';
const scene=(caption:string,i:number):Scene=>({id:`s${i}`,title:caption,duration:8,backgroundType:'solid',backgroundColor:'#123',transition:'cut',caption,elements:[
 {id:`s${i}h`,type:'text',label:'Type Motion / headline',x:5,y:10,width:80,height:20,color:'#fff',fontSize:60,opacity:1,animation:'fade',delay:0,zIndex:1,text:caption},
 {id:`s${i}r`,type:'shape',label:'Story route / step 1',x:5,y:5,width:3,height:3,color:'#fff',fontSize:12,opacity:1,animation:'fade',delay:0,zIndex:2},
]} as Scene);
test('content world: layered subject/background/props, no empty typography, VF-free',()=>{
 const caps=['Mount Everest peak still underwater in the ocean trench','At 3,800 meters the Titanic rests in the dark','A village clinic receives 40,000 taka, patients rise to 340','Better maps of Mars than our ocean'];
 const {scenes,issues,score}=applyContentRichLayers(caps.map(scene));
 assert.deepEqual(issues,[]); assert.deepEqual(verifyContentRich(scenes),[]);
 for(const s of scenes){const vis=s.elements.filter(e=>!e.hidden);
  assert.equal(vis.filter(e=>e.label.startsWith('Content world /')).length,5);
  assert.ok(!vis.some(e=>/headline|Story route/.test(e.label)));
  assert.ok(!vis.some(e=>e.vectorForge));
  assert.ok(vis.filter(e=>e.label.startsWith('Content world /')).every(e=>e.imageUrl?.startsWith('data:image/svg+xml')));}
 assert.equal(contentDomain(caps[0]),'ocean'); assert.equal(contentDomain(caps[2]),'clinic');
 assert.ok(score>contentRichScore(caps.map(scene)));
});
