import {test} from 'node:test';
import assert from 'node:assert/strict';
import {customFontCss,isCustomCaptionFont,validateFontFile,FONT_LIMIT} from './captionFonts';
test('custom font IDs use isolated CSS aliases',()=>{
 const id='custom-12345678-1234-1234-1234-123456789abc';assert.equal(isCustomCaptionFont(id),true);assert.equal(customFontCss(id),`"Kinocraft-${id}", system-ui, sans-serif`);assert.equal(isCustomCaptionFont('custom-";bad'),false);assert.equal(isCustomCaptionFont('serif'),false);
});
test('supported font container signatures pass preflight',()=>{
 for(const [name,magic] of [['a.ttf',0x00010000],['a.otf',0x4f54544f],['a.woff',0x774f4646],['a.woff2',0x774f4632]] as const){const b=new ArrayBuffer(12);new DataView(b).setUint32(0,magic);assert.doesNotThrow(()=>validateFontFile(name,b));}
});
test('invalid, oversized and unsupported files fail preflight',()=>{
 assert.throws(()=>validateFontFile('bad.ttf',new ArrayBuffer(12)));assert.throws(()=>validateFontFile('bad.exe',new ArrayBuffer(12)));assert.throws(()=>validateFontFile('big.ttf',new ArrayBuffer(FONT_LIMIT+1)));assert.throws(()=>validateFontFile('short.ttf',new ArrayBuffer(4)));
});
