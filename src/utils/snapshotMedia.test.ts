import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectSnapshotMedia,missingMediaReferences} from './snapshotMedia';

test('complete legacy snapshot restores shared media without duplicate keys',()=>{
 const blob=new Blob(['voice']);
 const p={scenes:[{image:'blob:one'}],voiceover:{audioUrl:'blob:one'}};
 const result=inspectSnapshotMedia(p,[['blob:one',blob]]);
 assert.deepEqual(result.missing,[]);assert.equal(result.available.size,1);assert.equal(result.available.get('blob:one'),blob);
});
test('legacy snapshot with an expired media reference is incomplete',()=>{
 const result=inspectSnapshotMedia({image:'blob:missing'},[]);
 assert.deepEqual(result.missing,['blob:missing']);
});
test('corrupt v2 media values and explicit missing keys are reported once',()=>{
 const result=inspectSnapshotMedia({a:'blob:a',b:'blob:b'},[['blob:a','not binary'],['blob:b',new Blob(['ok'])]],['blob:a']);
 assert.deepEqual(result.missing,['blob:a']);assert.equal(result.available.has('blob:a'),false);
});
test('missing manifest entries are detected even if the manifest omits them',()=>{
 assert.deepEqual(missingMediaReferences({nested:[{image:'blob:lost'},{audio:'blob:lost'}]},new Set()),['blob:lost']);
});
test('external media URLs are not falsely reported as missing local blobs',()=>{
 assert.deepEqual(inspectSnapshotMedia({image:'https://example.org/image.png'},[]).missing,[]);
});
