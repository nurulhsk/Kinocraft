import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectHistory,projectHistoryReducer as reduce,undoTarget,redoTarget} from './projectHistory';
import type {VideoProject} from '../types/studio';
const project=(id:string,name=id)=>({id,name,scenes:[]} as unknown as VideoProject);
const edit=(id:string,name:string,record=true)=>({type:'edit' as const,id,record,update:(p:VideoProject)=>({...p,name})});
test('batched edits preserve the latest state and atomic undo/redo',()=>{
 const initial=createProjectHistory([project('a'),project('b')]);
 const first=reduce(initial,edit('a','one')); const second=reduce(first,edit('a','two'));
 assert.equal(initial.projects[0].name,'a'); assert.equal(second.past.length,2);
 const undone=reduce(second,{type:'undo',id:'a'}); assert.equal(undone.projects[0].name,'one');
 const redone=reduce(undone,{type:'redo',id:'a'}); assert.equal(redone.projects[0].name,'two');
 assert.equal(redone.projects[1],initial.projects[1]);
 assert.deepEqual(reduce(initial,edit('a','one')),first);
});
test('undo cannot copy another project into active project',()=>{
 const edited=reduce(createProjectHistory([project('a'),project('b')]),edit('a','one'));
 assert.equal(reduce(edited,{type:'undo',id:'b'}),edited);
 const removed=reduce(edited,{type:'replace',update:[project('b')]});
 assert.equal(removed.past.length,0); assert.equal(reduce(removed,{type:'undo',id:'b'}),removed);
});
test('new recorded edit invalidates redo and history stays bounded',()=>{
 let s=createProjectHistory([project('a')]);
 for(let i=0;i<40;i++)s=reduce(s,edit('a',String(i)));
 assert.equal(s.past.length,25);
 s=reduce(s,{type:'undo',id:'a'});assert.equal(s.future.length,1);
 s=reduce(s,edit('a','new'));assert.equal(s.future.length,0);
 assert.equal(reduce(s,{type:'reset'}).past.length,0);
});
test('non-recorded edits do not create history entries and missing IDs are ignored',()=>{
 const s=createProjectHistory([project('a')]);
 assert.equal(reduce(s,edit('a','rename',false)).past.length,0);
 assert.equal(reduce(s,edit('missing','bad')),s);
 assert.equal(reduce(s,{type:'edit',id:'a',record:true,update:p=>p}),s);
});

test('interleaved edits and undo/redo stay isolated across project switches',()=>{
 let s=createProjectHistory([project('a'),project('b')]);
 s=reduce(s,edit('a','a1'));s=reduce(s,edit('b','b1'));s=reduce(s,edit('a','a2'));
 assert.equal(undoTarget(s,'b')?.name,'b');
 s=reduce(s,{type:'undo',id:'b'});s=reduce(s,{type:'undo',id:'a'});
 assert.deepEqual(s.projects.map(p=>p.name),['a1','b']);
 s=reduce(s,edit('a','a3'));assert.equal(redoTarget(s,'a'),undefined);assert.equal(redoTarget(s,'b')?.name,'b1');
 s=reduce(s,{type:'redo',id:'b'});assert.deepEqual(s.projects.map(p=>p.name),['a3','b1']);
});
test('rename survives undo and redo without adding a history entry',()=>{
 let s=createProjectHistory([project('a'),project('b')]);
 s=reduce(s,{type:'edit',id:'a',record:true,update:p=>({...p,scenes:[{id:'s'}] as VideoProject['scenes']})});
 s=reduce(s,{type:'undo',id:'a'});s=reduce(s,{type:'rename',id:'a',name:'New name'});
 assert.equal(s.past.length,0);assert.equal(s.future.length,1);
 s=reduce(s,{type:'redo',id:'a'});assert.equal(s.projects[0].name,'New name');assert.equal(s.projects[0].scenes.length,1);
 s=reduce(s,{type:'undo',id:'a'});assert.equal(s.projects[0].name,'New name');assert.equal(s.projects[0].scenes.length,0);assert.equal(s.projects[1].name,'b');
});
test('history remains globally bounded and deleted projects lose their snapshots',()=>{
 let s=createProjectHistory([project('a'),project('b')]);
 for(let i=0;i<100;i++)s=reduce(s,edit(i%2?'a':'b',String(i)));
 assert.equal(s.past.length,25);
 s=reduce(s,{type:'undo',id:'a'});s=reduce(s,{type:'undo',id:'b'});
 s=reduce(s,{type:'replace',update:s.projects.filter(p=>p.id==='a')});
 assert.ok([...s.past,...s.future].every(p=>p.id==='a'));
});
test('unrecorded content edits invalidate only the active project redo branch',()=>{
 let s=createProjectHistory([project('a'),project('b')]);s=reduce(s,edit('a','a1'));s=reduce(s,edit('b','b1'));s=reduce(s,{type:'undo',id:'a'});s=reduce(s,{type:'undo',id:'b'});
 s=reduce(s,edit('a','changed',false));assert.equal(redoTarget(s,'a'),undefined);assert.equal(redoTarget(s,'b')?.name,'b1');
});
