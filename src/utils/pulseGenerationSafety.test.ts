import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertGeneratedScenes,readBoundedImage} from './pulseGenerationSafety';
import type {Scene} from '../types/studio';
const scene=(id:string,duration:number,caption='text')=>({id,duration,caption,elements:[{id:'layer',type:'shape',label:'test visual',x:10,y:10,width:20,height:20,opacity:1,animation:'none',delay:0}]}) as Scene;
test('generated scene validation rejects empty and duplicate scenes',()=>{assert.throws(()=>assertGeneratedScenes([],1));assert.throws(()=>assertGeneratedScenes([scene('a',1),scene('a',1)],2));assert.doesNotThrow(()=>assertGeneratedScenes([scene('a',1)],1));});
test('locked subtitle timing must survive generation',()=>{const cues=[{startSec:.25,endSec:.8,text:'বাংলা'}];const valid={...scene('a',1,'বাংলা'),captionWindow:{startSec:.25,endSec:.8}};assert.doesNotThrow(()=>assertGeneratedScenes([valid],1,cues));assert.throws(()=>assertGeneratedScenes([{...valid,caption:'wrong'}],1,cues));assert.throws(()=>assertGeneratedScenes([valid],2,cues));});
test('online images enforce response and actual stream sizes',async()=>{const signal=new AbortController().signal;const image=(bytes:number,type='image/png')=>new Response(new Uint8Array(bytes),{headers:{'content-type':type}});assert.equal((await readBoundedImage(image(4),4,signal)).size,4);await assert.rejects(readBoundedImage(image(5),4,signal),/limit/);await assert.rejects(readBoundedImage(image(1,'text/html'),4,signal),/Unsupported/);});
