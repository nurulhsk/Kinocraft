import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { fitNarratedMetricFontPx, metricFontAtScale, nativeLayerFontPx, applyLayerTextCase, layerCanvasFont, layerFontCss, layerLetterSpacing, layerLineHeight, layerTextCase, resolvedLayerLetterSpacing, resolvedLayerLineHeight, setCanvasLetterSpacing, supportsLayerFont, requireLayerFonts, showsLayerFontControl } from './layerFonts';
const original = '700 32px "Plus Jakarta Sans", sans-serif';
test('original font preserved when no override',()=>assert.equal(layerCanvasFont({type:'heading'},original),original));
test('custom family keeps existing weight and size',()=>assert.equal(layerCanvasFont({type:'heading',fontFamily:'serif'},original),'700 32px Georgia, "Times New Roman", serif'));
test('uploaded family resolves to same caption font ID',()=>assert.match(layerFontCss({type:'body',fontFamily:'custom-12345678-1234-1234-1234-123456789abc'})!,/Kinocraft-custom-12345678/));
test('nontext and independent graphics excluded',()=>{for(const type of ['image','shape','graphic-shape','pattern-visual','animated-graphic'] as const){assert.equal(supportsLayerFont(type),false);assert.equal(layerCanvasFont({type,fontFamily:'serif'},original),original);}});
test('ordinary text and data labels supported',()=>{for(const type of ['heading','body','metric','chart','callout'] as const)assert.equal(supportsLayerFont(type),true);});
test('built-in fonts need no database for export',async()=>{await requireLayerFonts({scenes:[]});});

test('font selector is restricted to dedicated text layers',()=>{for(const type of ['heading','body'] as const)assert.equal(showsLayerFontControl(type),true);for(const type of ['callout','metric','stat-pair','step-badge','chart','donut-chart','line-chart','funnel-chart','progress-bar','checklist','process-flow','comparison','vector-icon','graphic-shape','animated-graphic','pattern-visual','ui-toast','browser-card','chat-bubble','shape','image','device-frame'] as const)assert.equal(showsLayerFontControl(type),false);});
test('text case paints dress only, stored words untouched',()=>{assert.equal(applyLayerTextCase({type:'heading',textCase:'uppercase'},'Morning Ferry'),'MORNING FERRY');assert.equal(applyLayerTextCase({type:'body',textCase:'lowercase'},'River News'),'river news');assert.equal(applyLayerTextCase({type:'heading',textCase:'title'},'morning FERRY crossing'),'Morning Ferry Crossing');assert.equal(applyLayerTextCase({type:'heading'},'Morning Ferry'),'Morning Ferry');assert.equal(applyLayerTextCase({type:'image',textCase:'uppercase'},'boat'),'boat');assert.equal(layerTextCase({type:'heading',textCase:'wobbly' as never}),undefined);assert.equal(applyLayerTextCase({type:'heading',textCase:'uppercase'},'নদী ferry'),'নদী FERRY');});
test('weight override replaces canvas weight, family and size kept',()=>{assert.equal(layerCanvasFont({type:'heading',fontWeight:900},original),'900 32px "Plus Jakarta Sans", sans-serif');assert.equal(layerCanvasFont({type:'body',fontFamily:'serif',fontWeight:300},'400 20px "DM Sans", sans-serif'),'300 20px Georgia, "Times New Roman", serif');assert.equal(layerCanvasFont({type:'heading',fontWeight:1234},original),original);assert.equal(layerCanvasFont({type:'image',fontWeight:900},original),original);});
test('letter spacing resolves design tracking and paints in canvas px',()=>{assert.equal(resolvedLayerLetterSpacing({type:'heading'}),-0.025);assert.equal(resolvedLayerLetterSpacing({type:'body'}),0);assert.equal(resolvedLayerLetterSpacing({type:'heading',letterSpacing:0.1}),0.1);assert.equal(layerLetterSpacing({type:'heading',letterSpacing:0.31}),undefined);assert.equal(resolvedLayerLetterSpacing({type:'heading',letterSpacing:0.31}),-0.025);const ctx={letterSpacing:''} as CanvasRenderingContext2D;setCanvasLetterSpacing(ctx,{type:'body',letterSpacing:0.05},40);assert.equal(ctx.letterSpacing,'2px');setCanvasLetterSpacing(ctx,{type:'heading'},40);assert.equal(ctx.letterSpacing,'-1px');});
test('line height resolves design leading, broken override ignored',()=>{assert.equal(resolvedLayerLineHeight({type:'heading'}),1.15);assert.equal(resolvedLayerLineHeight({type:'body'}),1.4);assert.equal(resolvedLayerLineHeight({type:'heading',lineHeight:1.75}),1.75);assert.equal(layerLineHeight({type:'heading',lineHeight:2.1}),undefined);assert.equal(resolvedLayerLineHeight({type:'heading',lineHeight:2.1}),1.15);assert.equal(layerLineHeight({type:'image',lineHeight:1.5}),undefined);});

test('metric reference fit is invariant across editor panel zoom and export resolution',()=>{
 const ctx={font:'',letterSpacing:'0px',save(){},restore(){},measureText(this:{font:string},t:string){const px=Number(/([\d.]+)px/.exec(this.font)?.[1]??0);return {width:px*.62*t.length,actualBoundingBoxLeft:0,actualBoundingBoxRight:px*.62*t.length};}} as unknown as CanvasRenderingContext2D;
 const el={type:'heading' as const,label:'Narrated numeral',fontSize:111,fontWeight:800 as const};
 assert.equal(fitNarratedMetricFontPx(ctx,el,'30',128,150),120);
 const small=metricFontAtScale(ctx,el,'30',.20,30),large=metricFontAtScale(ctx,el,'30',1,150);
 assert.equal(small/ .20,large);
 assert.ok(Math.abs(nativeLayerFontPx(111,1920,1080)-111*1.15)<1e-9);
 assert.ok(Math.abs(nativeLayerFontPx(111,384,216)/.2-111*1.15)<1e-9);
 assert.equal(metricFontAtScale(ctx,{...el,label:'ordinary heading'},'30',1,10),128);
});
