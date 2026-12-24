import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultDocumentary,documentaryEntries,revealFraction,DOCUMENTARY_GRAPHICS} from './documentaryStudio';
test('documentary entries preserve supplied order and text, including multilingual text',()=>{assert.deepEqual(documentaryEntries('১৯৭১ | ঘটনা\n1945 | Event'),[{label:'১৯৭১',detail:'ঘটনা'},{label:'1945',detail:'Event'}]);});
test('documentary input bounds and empty data',()=>{assert.equal(documentaryEntries('a\nb\nc\nd\ne').length,4);assert.deepEqual(documentaryEntries(' \n'),[]);assert.equal(documentaryEntries('x'.repeat(300))[0].label.length,60);});
test('reveal clamps time and sequences cards independently',()=>{assert.equal(revealFraction(-1,3),0);assert.equal(revealFraction(100,3),1);assert.equal(revealFraction(1,4,1,4),0);assert.equal(revealFraction(1.5,4,1,4),.5);assert.ok(Number.isFinite(revealFraction(NaN,NaN)));});
test('defaults use placeholders and serialize independently',()=>{for(const [kind] of DOCUMENTARY_GRAPHICS){const d=defaultDocumentary(kind);assert.deepEqual(JSON.parse(JSON.stringify(d)),d);d.title='changed';assert.notEqual(defaultDocumentary(kind).title,d.title);}});
import {documentaryFadeAlpha,drawDocumentary} from './documentaryStudio';
test('documentary secondary fade waits for its window and lands soft',()=>{
 assert.equal(documentaryFadeAlpha(0,.7,.25),0);assert.equal(documentaryFadeAlpha(.7,.7,.25),0);
 assert.equal(documentaryFadeAlpha(.825,.7,.25),.5);assert.equal(documentaryFadeAlpha(.95,.7,.25),1);
 assert.equal(documentaryFadeAlpha(1,.7,.25),1);assert.equal(documentaryFadeAlpha(NaN,0,.2),0);
 const frame=1/180; // first 60fps frame of a 3s reveal: far below linear step
 assert.ok(documentaryFadeAlpha(frame,0,.2)<frame/.2*.1);
 let prev=0;for(let i=0;i<=60;i++){const a=documentaryFadeAlpha(i/60,.6,.3);assert.ok(a>=prev);prev=a;}
});
test('attribution and source are absent until the content has revealed',()=>{
 const drawn:{v:string;a:number}[]=[];const stack:number[]=[];
 const mock={globalAlpha:1,save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop()??1;},
  beginPath(){},rect(){},clip(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){},
  fillRect(){},fillText(v:string){drawn.push({v,a:this.globalAlpha});},
  measureText(v:string){return {width:v.length*5};}};
 const ctx=mock as unknown as CanvasRenderingContext2D;
 const d=defaultDocumentary('ds-quote');d.title='Speaker Name';d.source='Archive attribution';d.body='The quoted words themselves.';
 drawDocumentary(ctx,'ds-quote',0,{documentary:d});
 assert.ok(!drawn.some(x=>x.v==='Speaker Name'||x.v==='Archive attribution'||x.v==='“'));
 drawn.length=0;drawDocumentary(ctx,'ds-quote',1.5,{documentary:d}); // f=.5, quote revealing
 assert.ok(drawn.some(x=>x.v.includes('quoted'))); // content underway
 assert.ok(!drawn.some(x=>x.v==='Speaker Name'||x.v==='Archive attribution')); // attribution still waiting
 drawn.length=0;drawDocumentary(ctx,'ds-quote',3,{documentary:d});
 assert.ok(drawn.some(x=>x.v==='Speaker Name'&&x.a===1));
 assert.ok(drawn.some(x=>x.v==='Archive attribution'&&x.a===1));
 const s=defaultDocumentary('ds-source');s.title='Source Title';s.source='Publisher reference';s.body='Reference body';
 drawn.length=0;drawDocumentary(ctx,'ds-source',0,{documentary:s});
 assert.ok(!drawn.some(x=>x.v.includes('Publisher')||x.v==='Reference body'||x.v.startsWith('SOURCE')));
 drawn.length=0;drawDocumentary(ctx,'ds-source',3,{documentary:s});
 assert.ok(drawn.some(x=>x.v.includes('Publisher')&&x.a===1));
 assert.ok(drawn.some(x=>x.v==='Reference body'&&x.a===1));
});
