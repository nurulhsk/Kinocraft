import test from 'node:test';
import assert from 'node:assert/strict';
import {createVectorHistory,vectorHistoryReducer as r,vectorHistoryKey as key,type VectorSnapshot} from './vectorHistory';
const s=(x:number,path=0,node=0):VectorSnapshot<{x:number}>=>({graphic:{x},selection:{path,node}});
test('a drag coalesces previews, and Undo/Redo restore drawing and selection together',()=>{
 let h=createVectorHistory(s(1,0,2));
 h=r(h,{type:'begin',token:'drag:5'});h=r(h,{type:'preview',token:'drag:5',snapshot:s(2)});
 h=r(h,{type:'preview',token:'drag:5',snapshot:s(3,1,1)});assert.equal(h.past.length,0);
 h=r(h,{type:'commit',token:'drag:5'});assert.equal(h.past.length,1);
 h=r(h,{type:'undo'});assert.deepEqual(h.now,s(1,0,2));
 h=r(h,{type:'redo'});assert.deepEqual(h.now,s(3,1,1));
});
test('Escape, stale tokens and exact-return gestures leave history untouched',()=>{
 let h=createVectorHistory(s(1));
 h=r(h,{type:'replace',snapshot:s(2)});h=r(h,{type:'undo'});
 h=r(h,{type:'begin',token:'number'});h=r(h,{type:'preview',token:'number',snapshot:s(5)});
 assert.equal(r(h,{type:'cancel',token:'old'}),h);
 assert.equal(r(h,{type:'update',token:'old',apply:()=>s(7)}),h);
 h=r(h,{type:'cancel',token:'number'});assert.deepEqual(h.now,s(1));assert.equal(h.future.length,1);
 h=r(h,{type:'begin',token:'number2'});h=r(h,{type:'commit',token:'number2'});assert.equal(h.future.length,1);
});
test('history caps snapshots, functional updates use freshest draft and divergence clears redo',()=>{
 let h=createVectorHistory(s(0),2);
 for(let i=0;i<4;i++)h=r(h,{type:'update',apply:before=>s(before.graphic.x+1)});
 assert.deepEqual(h.past.map(item=>item.graphic.x),[2,3]);
 h=r(h,{type:'undo'});assert.deepEqual(h.now,s(3));
 h=r(h,{type:'select',selection:{path:1,node:2}});assert.equal(h.future.length,1);
 h=r(h,{type:'replace',snapshot:s(50)});assert.equal(h.future.length,0);
 h=r(h,{type:'undo'});assert.deepEqual(h.now,s(3,1,2));
});
test('local shortcuts preserve native text editing and ignore inactive Escape',()=>{
 const base={key:'z',ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,isComposing:false};
 assert.equal(key(base,false,false),'undo');assert.equal(key(base,true,false),'block-outer');
 assert.equal(key({...base,shiftKey:true},false,false),'redo');
 assert.equal(key({...base,altKey:true},false,false),'ignore');
 assert.equal(key({...base,isComposing:true},false,false),'ignore');
 assert.equal(key({...base,key:'Escape'},false,true),'cancel');
 assert.equal(key({...base,key:'Escape'},false,false),'ignore');
});
test('queued path/node/contour changes do not overwrite one another, and contour restores on undo',()=>{
 let h=createVectorHistory({...s(0,0,1),selection:{path:0,node:1,contour:2}});
 h=r(h,{type:'replace',snapshot:s(1)});
 h=r(h,{type:'select',selection:{path:2,contour:4}});
 h=r(h,{type:'select',selection:{node:6}});
 assert.deepEqual(h.now.selection,{path:2,node:6,contour:4});
 h=r(h,{type:'undo'});
 assert.deepEqual(h.now.selection,{path:0,node:1,contour:2});
 h=r(h,{type:'redo'});
 assert.deepEqual(h.now.selection,{path:2,node:6,contour:4});
});
