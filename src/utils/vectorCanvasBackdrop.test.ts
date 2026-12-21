import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_VECTOR_CUSTOM_BACKDROP,vectorCanvasBackdropFill} from './vectorCanvasBackdrop';
test('editor default does not add any backdrop paint; view choices have bounded color',()=>{
 assert.equal(vectorCanvasBackdropFill('editor','#445566'),undefined);
 assert.equal(vectorCanvasBackdropFill('light',''),'#f8fafc');
 assert.equal(vectorCanvasBackdropFill('dark',''),'#222c3a');
 assert.equal(vectorCanvasBackdropFill('custom','#4080C0'),'#4080c0');
 for(const color of ['url(//external)','var(--color)','#123','#12345699','transparent',''])
  assert.equal(vectorCanvasBackdropFill('custom',color),DEFAULT_VECTOR_CUSTOM_BACKDROP);
});
