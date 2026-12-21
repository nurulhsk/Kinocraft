import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {VectorPath} from '../utils/vectorForge';
import {VectorPointInspector} from './VectorPointInspector';
const path:VectorPath={name:'Line',closed:false,fill:'none',stroke:'#ffffff',width:1,nodes:[{x:100,y:200,out:[105,210]},{x:300,y:400}]};
test('locked inspector exposes coordinates without apply controls and inaccessible endpoint handle is read only',()=>{
  const props={path,index:0,onCommit:()=>{}};
  const locked=renderToStaticMarkup(createElement(VectorPointInspector,{...props,locked:true}));
  assert.match(locked,/Locked path/);
  assert.equal((locked.match(/readonly=""/gi)??[]).length,6);
  assert.doesNotMatch(locked,/Apply coordinates/);
  const editable=renderToStaticMarkup(createElement(VectorPointInspector,props));
  assert.equal((editable.match(/readonly=""/gi)??[]).length,2);
  assert.match(editable,/Apply coordinates/);
  assert.match(editable,/Incoming ΔX/);
});
