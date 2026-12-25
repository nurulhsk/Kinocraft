import test from 'node:test';
import assert from 'node:assert/strict';
import {enhanceGeneratedScenes} from './pulseBridge';
import type {CanvasElement,Scene} from '../../types/studio';
const heading=(more:Partial<CanvasElement>={}):CanvasElement=>({id:'locked-user-heading',type:'heading',label:'My own title',text:'A long exact user supplied heading with seven words',x:1,y:2,width:95,height:10,color:'#FFFFFF',fontSize:31,opacity:1,animation:'none',delay:0,zIndex:20,...more});
const scene=(elements:CanvasElement[],id='s'):Scene=>({id,title:'Test',duration:4,caption:'A tree grows beside the river',backgroundType:'solid',backgroundColor:'#222222',transition:'cut',elements});
function freezeDeep<T>(o:T):T{
 if(o&&typeof o==='object'){Object.values(o).forEach(freezeDeep);Object.freeze(o)}
 return o;
}
test('locked heading survives final polishing and late timing correction, without mutating original',()=>{
 for(const delay of [0,12]){
  const h=heading({locked:true,delay});
  const input=freezeDeep(scene([h]));const original=structuredClone(input);
  const r=enhanceGeneratedScenes([input]);
  assert.deepEqual(input,original);
  assert.deepEqual(r.scenes[0].elements.find(e=>e.id===h.id),h);
  assert.notStrictEqual(r.scenes[0].elements.find(e=>e.id===h.id),h);
 }
});
test('hidden and manually added/edited headings cannot be truncated, dropped or moved',()=>{
 const elements=[heading({id:'hidden',label:'Hidden title',hidden:true}),heading({id:'added',label:'Added title',manualAdded:true,delay:1}),heading({id:'edited',label:'Edited title',manualEdit:true,manualFields:['text','x'],delay:1.5})];
 const input=freezeDeep(scene(elements));const original=structuredClone(input);
 const r=enhanceGeneratedScenes([input]);
 assert.deepEqual(input,original);
 for(const h of elements)assert.deepEqual(r.scenes[0].elements.find(e=>e.id===h.id),h);
});
test('protected generated-label IDs take precedence over new director layer and remain unique',()=>{
 const protectedHead=heading({id:'s-director-headline',label:'Director headline',manualEdit:true,delay:8,exitAnimation:'slide-down-out'});
 const protectedEyebrow=heading({id:'s-director-eyebrow',label:'Director eyebrow',type:'body',locked:true,delay:9,fontSize:40});
 const source=freezeDeep({...scene([protectedHead,protectedEyebrow]),caption:'Why does time pass slowly?'});
 const r=enhanceGeneratedScenes([source]);
 for(const original of source.elements){
  assert.equal(r.scenes[0].elements.filter(e=>e.id===original.id).length,1);
  assert.deepEqual(r.scenes[0].elements.find(e=>e.id===original.id),original);
 }
});
test('ordinary director generation remains editable, unique, and does not mutate input',()=>{
 const input=freezeDeep({...scene([heading({id:'draft',label:'Generated seed title',text:'A tree'})]),caption:'Why does time pass slowly?'});
 const original=structuredClone(input);const result=enhanceGeneratedScenes([input]);
 assert.deepEqual(input,original);
 const h=result.scenes[0].elements.find(e=>e.label==='Director headline');
 assert.ok(h);assert.ok(h.text!.split(/\s+/).length<=3);assert.ok(h.width<=82);
 assert.equal(new Set(result.scenes[0].elements.map(e=>e.id)).size,result.scenes[0].elements.length);
});
