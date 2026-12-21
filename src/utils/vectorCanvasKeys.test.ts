import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isVectorCanvasHelpKey,vectorCanvasHelp,vectorCanvasPathDirection,vectorCanvasRelativePath} from './vectorCanvasKeys';

test('question mark is intentionally opt-in and does not collide with modified or IME input',()=>{
 const base={key:'?',altKey:false,ctrlKey:false,metaKey:false,isComposing:false};
 assert.equal(isVectorCanvasHelpKey(base),true);
 for(const k of ['altKey','ctrlKey','metaKey','isComposing'] as const)assert.equal(isVectorCanvasHelpKey({...base,[k]:true}),false);
 for(const key of ['/','Enter','Escape','z'])assert.equal(isVectorCanvasHelpKey({...base,key}),false);
});
test('shortcut discovery follows the active tool and distinguishes Pen draft history and ruler increments',()=>{
 const ruler=vectorCanvasHelp('measure');
 assert.match(ruler.active.rows.map(row=>row.join(' ')).join('\n'),/Shift \+ Arrow keys Move the point by 10/);
 assert.ok(ruler.history.length);
 assert.deepEqual(vectorCanvasHelp('pen').history,[]);
 assert.ok(vectorCanvasHelp('pen').active.rows.some(row=>row[0]==='Backspace'));
 assert.ok(vectorCanvasHelp('anchorLasso').active.rows.some(row=>row[0]==='Alt / Option + lasso'&&row[1].includes('Subtract')));
});

test('normal Edit documents its own anchor increments, not shape or ruler movement',()=>{
 const edit=vectorCanvasHelp('edit').active.rows;
 assert.ok(edit.some(([key,action])=>key==='Arrow keys'&&action.includes('anchor and its handles by 1 artboard unit')));
 assert.ok(edit.some(([key,action])=>key==='Shift + Arrow keys'&&action.includes('anchor and its handles by 10 artboard units')));
 assert.ok(!edit.some(([key])=>key.includes('Ctrl')||key.includes('⌘')));
});

test('canvas path navigation rejects modified/IME input and moves through shown order',()=>{
 const base={altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,isComposing:false};
 assert.equal(vectorCanvasPathDirection({...base,key:'PageUp'}),-1);
 assert.equal(vectorCanvasPathDirection({...base,key:'PageDown'}),1);
 assert.equal(vectorCanvasPathDirection({...base,key:'PageDown',shiftKey:true}),undefined);
 assert.equal(vectorCanvasPathDirection({...base,key:'PageDown',isComposing:true}),undefined);
 assert.equal(vectorCanvasPathDirection({...base,key:'ArrowDown'}),undefined);
 assert.equal(vectorCanvasRelativePath([1,3,8],8,1),1);
 assert.equal(vectorCanvasRelativePath([1,3,8],3,-1),1);
 assert.equal(vectorCanvasRelativePath([1,3,8],2,-1),8);
 assert.equal(vectorCanvasRelativePath([],2,1),undefined);
});
