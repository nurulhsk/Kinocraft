import test from 'node:test';
import assert from 'node:assert/strict';
import {orchestratePulse} from './pulseOrchestration';
import type {Scene} from '../types/studio';
const scene:Scene={id:'s',title:'s',caption:'Narration',duration:5,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[]};
test('dependencies execute before consumers',()=>{const r=orchestratePulse([scene],[{id:'b',after:['a'],run:s=>s},{id:'a',after:[],run:s=>s}]);assert.deepEqual(r.completed,['a','b']);});
test('invalid graph never executes stages',()=>{const run=()=>{throw Error('unexpected execution')};assert.throws(()=>orchestratePulse([scene],[{id:'a',after:['b'],run}]),/Missing/);assert.throws(()=>orchestratePulse([scene],[{id:'a',after:['a'],run}]),/Cyclic/);assert.throws(()=>orchestratePulse([scene],[{id:'a',after:[],run},{id:'a',after:[],run}]),/Duplicate/);});
test('rejects timing and identity changes',()=>{for(const patch of [{duration:6},{id:'other'},{caption:'changed'}])assert.throws(()=>orchestratePulse([scene],[{id:'a',after:[],run:s=>s.map(x=>({...x,...patch}))}]),/changed narration/);});
