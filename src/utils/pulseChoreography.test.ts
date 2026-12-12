import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choreographPulsePair} from './pulseChoreography';
import type {CanvasElement} from '../types/studio';
const pair=()=>['City','Forest'].map((name,i)=>({label:`AssetVault · ${name}`,type:'vector-icon',width:30,height:30,clipWindow:{start:i,end:5},animDuration:.24} as CanvasElement));
test('opposing subjects share an absolute choreography window without changing clips',()=>{const e=pair(),before=e.map(x=>({...x.clipWindow}));assert.ok(choreographPulsePair('City expands while forest shrinks',e,false));assert.deepEqual(e.map(x=>x.clipWindow),before);assert.equal(e[0].motionTracks!.scale!.at(-1)!.value,1);assert.equal(e[1].motionTracks!.scale!.at(-1)!.value,.82);assert.ok(Math.abs(e[0].motionTracks!.scale![1].at*5-(1+e[1].motionTracks!.scale![1].at*4))<1e-9);});
test('rejects uncertainty, mismatched subjects, same direction, routed and short scenes',()=>{for(const text of ['City may expand while forest shrinks','City expands while river shrinks','City expands while forest grows'])assert.equal(choreographPulsePair(text,pair(),false),false);assert.equal(choreographPulsePair('City expands while forest shrinks',pair(),true),false);const e=pair();e[1].clipWindow!.end=1.5;assert.equal(choreographPulsePair('City expands while forest shrinks',e,false),false);});
