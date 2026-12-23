import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertGeneratedScenes,readBoundedImage} from './pulseGenerationSafety';
import type {Scene} from '../types/studio';
const scene=(id:string,duration:number,caption='text')=>({id,duration,caption,elements:[{id:'layer',type:'shape',shapeKind:'rect',x:0,y:0,width:100,height:100,opacity:1}]}) as Scene;
test('generated scene validation rejects empty and duplicate scenes',()=>{assert.throws(()=>assertGeneratedScenes([],1));assert.throws(()=>assertGeneratedScenes([scene('a',1),scene('a',1)],2));assert.doesNotThrow(()=>assertGeneratedScenes([scene('a',1)],1));});
test('locked subtitle timing must survive generation',()=>{const cues=[{startSec:.25,endSec:.8,text:'বাংলা'}];const valid={...scene('a',1,'বাংলা'),captionWindow:{startSec:.25,endSec:.8}};assert.doesNotThrow(()=>assertGeneratedScenes([valid],1,cues));assert.throws(()=>assertGeneratedScenes([{...valid,caption:'wrong'}],1,cues));assert.throws(()=>assertGeneratedScenes([valid],2,cues));});
test('online images enforce response and actual stream sizes',async()=>{const signal=new AbortController().signal;const image=(bytes:number,type='image/png')=>new Response(new Uint8Array(bytes),{headers:{'content-type':type}});assert.equal((await readBoundedImage(image(4),4,signal)).size,4);await assert.rejects(readBoundedImage(image(5),4,signal),/limit/);await assert.rejects(readBoundedImage(image(1,'text/html'),4,signal),/Unsupported/);});

test('plain narration rejects wrong duration and hidden or invalid content before commit',()=>{
 assert.throws(()=>assertGeneratedScenes([scene('a',1)],1.02),/voiceover/);
 const a=scene('a',1);a.elements[0].hidden=true;
 assert.throws(()=>assertGeneratedScenes([a],1),/visible/);
 a.elements[0].hidden=false;a.elements[0].width=0;
 assert.throws(()=>assertGeneratedScenes([a],1),/visible/);
 assert.doesNotThrow(()=>assertGeneratedScenes([scene('a',.317),scene('b',.683)],1));
});
