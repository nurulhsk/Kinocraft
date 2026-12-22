import test from 'node:test';
import assert from 'node:assert/strict';
import {renderWorkerLimit,createDisposalGate} from './renderResourceBudget.mjs';
const base={cores:16,freeBytes:5*1024**3,width:1920,height:1080};
test('bounded workers on ample memory',()=>assert.equal(renderWorkerLimit(base),4));
test('low memory preserves serial fallback',()=>assert.equal(renderWorkerLimit({...base,freeBytes:512*1024**2}),1));
test('large payload and resolution reduce worker count',()=>assert.ok(renderWorkerLimit({...base,width:4096,height:4096,payloadBytes:128*1024**2})<4));
test('invalid inputs fall back',()=>assert.equal(renderWorkerLimit({...base,width:NaN}),1));
test('gate holds until cleanup resolves and releases on error',async()=>{const g=createDisposalGate();let release;const p=g.run(()=>new Promise(r=>release=r));assert.equal(g.busy,true);await assert.rejects(g.run(async()=>{throw Error('failure')}));assert.equal(g.busy,true);release();await p;assert.equal(g.busy,false);});
