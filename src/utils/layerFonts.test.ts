import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { layerCanvasFont, layerFontCss, supportsLayerFont, requireLayerFonts, showsLayerFontControl } from './layerFonts';
const original = '700 32px "Plus Jakarta Sans", sans-serif';
test('original font preserved when no override',()=>assert.equal(layerCanvasFont({type:'heading'},original),original));
test('custom family keeps existing weight and size',()=>assert.equal(layerCanvasFont({type:'heading',fontFamily:'serif'},original),'700 32px Georgia, "Times New Roman", serif'));
test('uploaded family resolves to same caption font ID',()=>assert.match(layerFontCss({type:'body',fontFamily:'custom-12345678-1234-1234-1234-123456789abc'})!,/Kinocraft-custom-12345678/));
test('nontext and independent graphics excluded',()=>{for(const type of ['image','shape','graphic-shape','pattern-visual','animated-graphic'] as const){assert.equal(supportsLayerFont(type),false);assert.equal(layerCanvasFont({type,fontFamily:'serif'},original),original);}});
test('ordinary text and data labels supported',()=>{for(const type of ['heading','body','metric','chart','callout'] as const)assert.equal(supportsLayerFont(type),true);});
test('built-in fonts need no database for export',async()=>{await requireLayerFonts({scenes:[]});});

test('font selector is restricted to dedicated text layers',()=>{for(const type of ['heading','body'] as const)assert.equal(showsLayerFontControl(type),true);for(const type of ['callout','metric','stat-pair','step-badge','chart','donut-chart','line-chart','funnel-chart','progress-bar','checklist','process-flow','comparison','vector-icon','graphic-shape','animated-graphic','pattern-visual','ui-toast','browser-card','chat-bubble','shape','image','device-frame'] as const)assert.equal(showsLayerFontControl(type),false);});
