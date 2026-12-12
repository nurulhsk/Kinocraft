import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultDocumentary,documentaryEntries,revealFraction,DOCUMENTARY_GRAPHICS} from './documentaryStudio';
test('documentary entries preserve supplied order and text, including multilingual text',()=>{assert.deepEqual(documentaryEntries('১৯৭১ | ঘটনা\n1945 | Event'),[{label:'১৯৭১',detail:'ঘটনা'},{label:'1945',detail:'Event'}]);});
test('documentary input bounds and empty data',()=>{assert.equal(documentaryEntries('a\nb\nc\nd\ne').length,4);assert.deepEqual(documentaryEntries(' \n'),[]);assert.equal(documentaryEntries('x'.repeat(300))[0].label.length,60);});
test('reveal clamps time and sequences cards independently',()=>{assert.equal(revealFraction(-1,3),0);assert.equal(revealFraction(100,3),1);assert.equal(revealFraction(1,4,1,4),0);assert.equal(revealFraction(1.5,4,1,4),.5);assert.ok(Number.isFinite(revealFraction(NaN,NaN)));});
test('defaults use placeholders and serialize independently',()=>{for(const [kind] of DOCUMENTARY_GRAPHICS){const d=defaultDocumentary(kind);assert.deepEqual(JSON.parse(JSON.stringify(d)),d);d.title='changed';assert.notEqual(defaultDocumentary(kind).title,d.title);}});
