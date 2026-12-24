import test from 'node:test';
import assert from 'node:assert/strict';
import {EDITORIAL_GRAPHICS,isEditorial,editorialUsesEntries} from './editorialStudio';
import {DOCUMENTARY_GRAPHICS,defaultDocumentary,drawDocumentary} from './documentaryStudio';
test('fourteen unique layouts extend original six',()=>{assert.equal(EDITORIAL_GRAPHICS.length,14);assert.equal(DOCUMENTARY_GRAPHICS.length,20);assert.equal(new Set(DOCUMENTARY_GRAPHICS.map(x=>x[0])).size,20);assert.equal(isEditorial('ds-headline'),false);});
test('entry templates match their controls',()=>{for(const [kind] of EDITORIAL_GRAPHICS){const d=defaultDocumentary(kind);assert.equal(!!d.entries,editorialUsesEntries(kind));assert.ok(d.source.includes('Add'));}});
for(const [kind] of EDITORIAL_GRAPHICS)test('draw '+kind,()=>{const commands:string[]=[];const mock={globalAlpha:1,save(){},restore(){this.globalAlpha=1;},fillRect(...v:number[]){assert.ok(v.every(Number.isFinite));},fillText(v:string){commands.push(v);},measureText(v:string){return {width:v.length*5};}};const ctx=mock as unknown as CanvasRenderingContext2D;const d=defaultDocumentary(kind);d.source='Test attribution';drawDocumentary(ctx,kind,3,{documentary:d});assert.ok(commands.includes('Test attribution'));assert.ok(commands.length>=4);});
import {editorialRevealAlpha} from './editorialStudio';
test('editorial reveal alpha lands soft at both ends, endpoints exact',()=>{
 assert.equal(editorialRevealAlpha(0),0);assert.equal(editorialRevealAlpha(1),1);assert.equal(editorialRevealAlpha(.5),.5);
 assert.equal(editorialRevealAlpha(-1),0);assert.equal(editorialRevealAlpha(2),1);assert.equal(editorialRevealAlpha(NaN),0);
 // slope in first/last 60fps frame of a 3s reveal is far below linear 1/180
 const frame=1/180;assert.ok(editorialRevealAlpha(frame)<frame*.1);
 assert.ok(1-editorialRevealAlpha(1-frame)<frame*.1);
 let prev=0;for(let i=1;i<=60;i++){const a=editorialRevealAlpha(i/60);assert.ok(a>=prev);prev=a;}
});
test('editorial painter uses softened alpha and bar width',()=>{
 const alphas:number[]=[];const rects:number[][]=[];const stack:number[]=[];
 const mock={globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
  fillRect(...v:number[]){rects.push(v);},fillText(){alphas.push(this.globalAlpha);},
  measureText(v:string){return {width:v.length*5};}};
 const ctx=mock as unknown as CanvasRenderingContext2D;
 const d=defaultDocumentary('ds-brief');d.duration=3;
 drawDocumentary(ctx,'ds-brief',.3,{documentary:d}); // f=.1
 const bar=rects.find(r=>r[1]===35);assert.ok(bar);
 assert.ok(Math.abs(bar[2]-216*editorialRevealAlpha(.1))<1e-9);
 assert.ok(bar[2]<216*.1); // linear would be 21.6
 assert.ok(alphas.some(a=>Math.abs(a-editorialRevealAlpha(.1))<1e-9));
 drawDocumentary(ctx,'ds-brief',3,{documentary:d});
 assert.ok(rects.some(r=>r[1]===35&&Math.abs(r[2]-216)<1e-9));
});
