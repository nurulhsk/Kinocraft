import test from 'node:test';
import assert from 'node:assert/strict';
import {EDITORIAL_GRAPHICS,isEditorial,editorialUsesEntries} from './editorialStudio';
import {DOCUMENTARY_GRAPHICS,defaultDocumentary,drawDocumentary} from './documentaryStudio';
test('fourteen unique layouts extend original six',()=>{assert.equal(EDITORIAL_GRAPHICS.length,14);assert.equal(DOCUMENTARY_GRAPHICS.length,20);assert.equal(new Set(DOCUMENTARY_GRAPHICS.map(x=>x[0])).size,20);assert.equal(isEditorial('ds-headline'),false);});
test('entry templates match their controls',()=>{for(const [kind] of EDITORIAL_GRAPHICS){const d=defaultDocumentary(kind);assert.equal(!!d.entries,editorialUsesEntries(kind));assert.ok(d.source.includes('Add'));}});
for(const [kind] of EDITORIAL_GRAPHICS)test('draw '+kind,()=>{const commands:string[]=[];const mock={globalAlpha:1,save(){},restore(){this.globalAlpha=1;},fillRect(...v:number[]){assert.ok(v.every(Number.isFinite));},fillText(v:string){commands.push(v);},measureText(v:string){return {width:v.length*5};}};const ctx=mock as unknown as CanvasRenderingContext2D;const d=defaultDocumentary(kind);d.source='Test attribution';drawDocumentary(ctx,kind,3,{documentary:d});assert.ok(commands.includes('Test attribution'));assert.ok(commands.length>=4);});
