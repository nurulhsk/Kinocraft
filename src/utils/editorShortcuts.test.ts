import test from 'node:test';
import assert from 'node:assert/strict';
import {shouldIgnoreEditorShortcut as ignore} from './editorShortcuts';
const event=(patch:Partial<KeyboardEvent>={})=>({defaultPrevented:false,isComposing:false,keyCode:0,target:null,code:'Space',key:' ',ctrlKey:false,metaKey:false,altKey:false,repeat:false,...patch});
const target=(selector:string)=>({closest:(query:string)=>query.split(',').includes(selector)?{}:null}) as unknown as EventTarget;
test('native controls retain space and arrow actions',()=>{for(const selector of ['button','a[href]','summary','input','[role="slider"]']){assert.equal(ignore(event({target:target(selector)})),true);assert.equal(ignore(event({target:target(selector),key:'ArrowLeft',code:'ArrowLeft'})),true);}});
test('IME and handled events never reach editor',()=>{for(const patch of [{isComposing:true},{keyCode:229},{defaultPrevented:true},{altKey:true}])assert.equal(ignore(event(patch)),true);});
test('space repeat and modified arrows are suppressed',()=>{assert.equal(ignore(event({repeat:true})),true);assert.equal(ignore(event({ctrlKey:true})),true);assert.equal(ignore(event({key:'ArrowLeft',code:'ArrowLeft',metaKey:true})),true);});
test('ordinary transport, layer nudges and undo remain available',()=>{assert.equal(ignore(event()),false);assert.equal(ignore(event({key:'ArrowRight',code:'ArrowRight'})),false);assert.equal(ignore(event({key:'z',code:'KeyZ',ctrlKey:true})),false);});
test('dialog and editable descendants retain keyboard input',()=>{for(const selector of ['[role="dialog"]','[role="textbox"]','[contenteditable="true"]'])assert.equal(ignore(event({target:target(selector)})),true);});

import {layerShortcutAction as act} from './editorShortcuts';
const key=(patch:Partial<KeyboardEvent>={})=>({key:'',code:'',ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...patch});
test('owner verdict: selected layer deletes, restacks and deselects from the keyboard',()=>{
  assert.deepEqual(act(key({key:'Delete',code:'Delete'})),{kind:'delete'});
  assert.deepEqual(act(key({key:'Backspace',code:'Backspace'})),{kind:'delete'});
  assert.deepEqual(act(key({key:']',code:'BracketRight'})),{kind:'bring-forward'});
  assert.deepEqual(act(key({key:'}',code:'BracketRight',shiftKey:true})),{kind:'bring-forward'});
  assert.deepEqual(act(key({key:'[',code:'BracketLeft'})),{kind:'send-back'});
  assert.deepEqual(act(key({key:'Escape',code:'Escape'})),{kind:'deselect'});
});
test('owner verdict: arrow nudge has fine, normal and coarse steps; modified combos stay native',()=>{
  assert.deepEqual(act(key({key:'ArrowRight',code:'ArrowRight'})),{kind:'nudge',dx:1,dy:0});
  assert.deepEqual(act(key({key:'ArrowUp',code:'ArrowUp',shiftKey:true})),{kind:'nudge',dx:0,dy:-3});
  assert.deepEqual(act(key({key:'ArrowLeft',code:'ArrowLeft',altKey:true})),{kind:'nudge',dx:-0.1,dy:0});
  assert.equal(act(key({key:'Delete',code:'Delete',ctrlKey:true})),null);
  assert.equal(act(key({key:']',code:'BracketRight',metaKey:true})),null);
  assert.equal(act(key({key:'a',code:'KeyA'})),null);
  // Alt+Arrow reaches the editor; other Alt combos stay native.
  assert.equal(ignore(event({key:'ArrowRight',code:'ArrowRight',altKey:true})),false);
  assert.equal(ignore(event({key:'d',code:'KeyD',altKey:true})),true);
});
