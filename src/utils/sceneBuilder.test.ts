import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, defaultParts, newPart, drawSceneParts } from './sceneBuilder';
import type { ScenePart } from './sceneBuilder';
function render(parts:ScenePart[],t:number){const log:unknown[][]=[];const ctx=new Proxy({globalAlpha:1},{get(o,k){return k in o?(o as any)[k]:(...a:unknown[])=>log.push([k,...a]);},set(o,k,v){(o as any)[k]=v;log.push([k,v]);return true;}}) as unknown as CanvasRenderingContext2D;drawSceneParts(ctx,parts,t);return JSON.stringify(log);}
test('every component renders, respects visibility and freezes at zero speed',()=>{for(const {kind} of PARTS){const p=newPart(kind,kind);const a=render([p],1);assert.notEqual(a,'[]');assert.equal(a,render([p],1));assert.equal(render([{...p,visible:false}],1),'[]');assert.equal(render([{...p,speed:0}],1),render([{...p,speed:0}],5));if(!['road','house'].includes(kind))assert.notEqual(a,render([p],5),kind);}});
test('independent component transforms and layer order affect render',()=>{const parts=defaultParts('sb-industry');const a=render(parts,1);assert.notEqual(a,render([...parts].reverse(),1));assert.notEqual(a,render(parts.map((p,i)=>i? p:{...p,x:20,rotation:45,opacity:.5}),1));assert.equal(a,render(JSON.parse(JSON.stringify(parts)),1));assert.equal(render([],1),'[]');});
