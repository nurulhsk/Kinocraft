import test from 'node:test';
import assert from 'node:assert/strict';
import {collectBlobReferences} from './mediaReferences';
test('collects current, undo, redo and draft references without duplicates',()=>{
 const shared={imageUrl:'blob:shared'};
 assert.deepEqual([...collectBlobReferences([{shared}], [{shared,a:'blob:undo'}], [{a:'blob:redo'}], ['blob:draft'])].sort(),['blob:draft','blob:redo','blob:shared','blob:undo']);
});
test('ignores binary media and ordinary strings; tolerates shared and cyclic records',()=>{
 const record:any={url:'blob:kept', bytes:new Uint8Array(100), text:'https://example.com'};record.self=record;
 assert.deepEqual([...collectBlobReferences(record,record,new Blob(['blob:ignored']))],['blob:kept']);
});
test('matches JSON traversal for plain project data',()=>{
 const root=[{a:'blob:a', nested:[null,undefined,{b:'blob:b'}]},'normal'];const expected=new Set<string>();
 JSON.stringify(root,(_,v)=>{if(typeof v==='string'&&v.startsWith('blob:'))expected.add(v);return v;});
 assert.deepEqual(collectBlobReferences(root),expected);
});
