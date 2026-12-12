import test from 'node:test';import assert from 'node:assert/strict';import {normalizeGrade,gradeFilter,effectiveGrade,COLOR_LOOKS,makePalette,drawGraded} from './chromaCraft';
test('disabled by default',()=>assert.equal(gradeFilter(), 'none'));
test('normalizes invalid inputs',()=>{const g=normalizeGrade({exposure:Infinity,contrast:999,saturation:-4});assert.equal(g.exposure,0);assert.equal(g.contrast,150);assert.equal(g.saturation,0)});
test('scene override can disable global grade',()=>assert.equal(effectiveGrade(COLOR_LOOKS.Cinema,normalizeGrade()).enabled,false));
test('scene inherits global grade',()=>assert.deepEqual(effectiveGrade(COLOR_LOOKS.Cinema),COLOR_LOOKS.Cinema));
test('all nine looks valid',()=>{assert.equal(Object.keys(COLOR_LOOKS).length,9);for(const c of Object.values(COLOR_LOOKS))assert.ok(!gradeFilter(c).includes('NaN'));});
test('palette deterministic and bounded',()=>{for(const k of ['analogous','complementary','triadic'] as const){assert.equal(makePalette(120,k).length,5);assert.deepEqual(makePalette(120,k),makePalette(120,k));}});
test('disabled rendering bypasses buffer',()=>{const ctx={} as CanvasRenderingContext2D;let called=false;drawGraded(ctx,100,100,undefined,c=>{assert.equal(c,ctx);called=true});assert.ok(called)});
