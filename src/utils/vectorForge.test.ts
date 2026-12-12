import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newVector,validateVector,vectorSvg,vectorUrl,VECTOR_SHAPES} from './vectorForge';
test('all nine shape paths serialize',()=>{for(const d of Object.values(VECTOR_SHAPES)){const doc=newVector();doc.paths[0].d=d;assert.match(vectorSvg(doc),/<path d=/);}});
test('transparent fill and stroke retained',()=>{const doc=newVector();doc.paths[0]={d:'M 0 0 L 50 50',fill:'none',stroke:'#123456',strokeWidth:3,opacity:.5};assert.match(vectorSvg(doc),/fill="none" stroke="#123456" stroke-width="3" opacity="0.5"/);});
test('SVG data URI decodes losslessly',()=>{const doc=newVector();assert.equal(decodeURIComponent(vectorUrl(doc).split(',')[1]),vectorSvg(doc));});
test('attribute injection rejected',()=>{const doc=newVector();doc.paths[0].d='M 0 0" onload="alert(1)';assert.throws(()=>validateVector(doc));});
test('external references rejected',()=>{const doc=newVector();doc.paths[0].fill='url(https://example.com)';assert.throws(()=>validateVector(doc));});
test('invalid bounds and opacity rejected',()=>{const doc=newVector();doc.viewBox[2]=0;assert.throws(()=>validateVector(doc));doc.viewBox[2]=100;doc.paths[0].opacity=2;assert.throws(()=>validateVector(doc));});
test('limits enforced',()=>{const doc=newVector();doc.paths=Array.from({length:101},()=>({...doc.paths[0]}));assert.throws(()=>validateVector(doc));});

import {ILLUSTRATIONS,ILLUSTRATION_PALETTES,createIllustration,type IllustrationPalette} from './vectorForge';
test('all illustrations and palettes serialize as safe editable paths',()=>{for(const p of ILLUSTRATIONS)for(const palette of Object.keys(ILLUSTRATION_PALETTES) as IllustrationPalette[]){const doc=createIllustration(p.id,palette);validateVector(doc);assert.ok(doc.paths.length>1);assert.match(vectorSvg(doc),/<path d=/);}});
test('illustration instances are independent and palettes change colors',()=>{const a=createIllustration('factory');const b=createIllustration('factory');a.paths[0].fill='#FFFFFF';assert.notEqual(a.paths[0].fill,b.paths[0].fill);assert.notEqual(b.paths[0].fill,createIllustration('factory','earth').paths[0].fill);});
test('unknown illustration rejected',()=>assert.throws(()=>createIllustration('unknown')));
import {PROCEDURAL_ILLUSTRATIONS,createProceduralIllustration} from './vectorForge';
test('all procedural configurations validate and vary geometry',()=>{for(const p of PROCEDURAL_ILLUSTRATIONS)for(const palette of Object.keys(ILLUSTRATION_PALETTES) as IllustrationPalette[]){const a=createProceduralIllustration(p.id,2,palette);for(let n=2;n<=8;n++)validateVector(createProceduralIllustration(p.id,n,palette));assert.notEqual(vectorSvg(a),vectorSvg(createProceduralIllustration(p.id,8,palette)));assert.deepEqual(createIllustration(p.id,palette),createProceduralIllustration(p.id,4,palette));}});
test('invalid procedural inputs rejected',()=>{for(const n of [0,9,2.5,NaN])assert.throws(()=>createProceduralIllustration('wetland',n));assert.throws(()=>createProceduralIllustration('unknown'));});
