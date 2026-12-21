import test from 'node:test';
import assert from 'node:assert/strict';
import {previewVectorSwatchMap,vectorColorToOKLab} from './vectorRecolor';
import {MAX_VECTOR_HARMONY_SWATCHES,suggestVectorPalette,vectorHarmonyInitial} from './vectorPaletteHarmony';
import type {VectorGraphic,VectorPath} from './vectorForge';

const path:VectorPath={name:'Compound theme',closed:true,fill:'none',stroke:'none',width:0,fillRule:'evenodd',
 nodes:[{x:30,y:30},{x:400,y:30},{x:240,y:310}],contours:[[{x:150,y:100},{x:200,y:100},{x:180,y:170}]],
 glow:{mode:'outer',color:'#ce6655',radius:5,opacity:.4},
 paintStack:[
  {kind:'gradient',opacity:.7,gradient:{kind:'radial',centerX:45,centerY:70,radius:82,stops:[{offset:0,color:'#ce6655',opacity:.3},{offset:1,color:'#44bb99'}]}},
  {kind:'pattern',pattern:{type:'grid',size:42,angle:32,weight:26,foreground:'#ce6655',background:'none'}},
  {kind:'stroke',stroke:'#6277ee',width:10,strokeStyle:{opacity:.5,dash:[4,7]}},
 ]};
const art:VectorGraphic={title:'Harmony test',paths:[path]};
test('proposals are repeatable, perceptual-lightness-preserving and distinct across schemes',()=>{
 const sources=['#ce6655','#44bb99','#6277ee'];
 const analogous=suggestVectorPalette(sources,'#6e4ea1','analogous');
 const triadic=suggestVectorPalette(sources,'#6e4ea1','triadic');
 assert.deepEqual(analogous,suggestVectorPalette(sources,'#6e4ea1','analogous'));
 assert.notDeepEqual(analogous,triadic);
 assert.equal(new Set(triadic.map(pair=>pair.to)).size,3);
 for(const {from,to} of triadic)assert.ok(Math.abs(vectorColorToOKLab(from)[0]-vectorColorToOKLab(to)[0])<.006);
});
test('artwork suggestions start from real swatches; neutrals may be protected and color sets are bounded',()=>{
 const initial=vectorHarmonyInitial(art);
 assert.equal(initial.seed,'#ce6655');
 assert.ok(initial.selected.includes('#44bb99'));
 assert.ok(!initial.swatches.some(row=>row.color==='none'));
 assert.equal(suggestVectorPalette(['#999999'],'#224499','split',true)[0].to,'#999999');
 assert.notEqual(suggestVectorPalette(['#999999'],'#224499','split',false)[0].to,'#999999');
 assert.throws(()=>suggestVectorPalette(Array(MAX_VECTOR_HARMONY_SWATCHES+1).fill('#ce6655'),'#224499','split'),/1–6/);
 assert.throws(()=>suggestVectorPalette(['#ce6655','#CE6655'],'#224499','split'),/only once/);
});
test('one simultaneous palette replacement never cascades and preserves native shape, pattern fields, gradient alpha and lighting',()=>{
 const result=previewVectorSwatchMap(art,[{from:'#ce6655',to:'#44bb99'},{from:'#44bb99',to:'#6277ee'}]);
 assert.equal(result.changeCount,3);assert.equal(result.pathCount,1);
 const changed=result.artwork.paths[0];
 assert.equal(changed.nodes,path.nodes);assert.equal(changed.contours,path.contours);assert.equal(changed.glow,path.glow);
 assert.equal(changed.fillRule,'evenodd');
 const [gradient,pattern,stroke]=changed.paintStack!;
 assert.ok(gradient.kind==='gradient'&&gradient.gradient.kind==='radial');
 assert.deepEqual(gradient.gradient.stops,[{offset:0,color:'#44bb99',opacity:.3},{offset:1,color:'#6277ee'}]);
 assert.equal(gradient.gradient.centerX,45);assert.equal(gradient.opacity,.7);
 assert.ok(pattern.kind==='pattern');assert.deepEqual(pattern.pattern,{type:'grid',size:42,angle:32,weight:26,foreground:'#44bb99',background:'none'});
 assert.equal(stroke,path.paintStack![2]);
});
test('unchanged palette returns original by identity and malformed or duplicate maps fail',()=>{
 assert.equal(previewVectorSwatchMap(art,[{from:'#ce6655',to:'#CE6655'}]).artwork,art);
 assert.throws(()=>previewVectorSwatchMap(art,[{from:'#ce6655',to:'url(remote)'}]),/six-digit/);
 assert.throws(()=>previewVectorSwatchMap(art,[{from:'#ce6655',to:'#888888'},{from:'#CE6655',to:'#777777'}]),/only once/);
});

test('one palette commit preserves easing, midpoint, lighting, group identity and every locked/hidden path',()=>{
 const gradient=path.paintStack![0];
 if(gradient.kind!=='gradient'||gradient.gradient.kind!=='radial')throw Error('Missing fixture gradient.');
 const swatch={...gradient,
   gradient:{...gradient.gradient,stops:[{...gradient.gradient.stops[0],midpoint:.33,easing:'ease-out' as const},gradient.gradient.stops[1]]}};
 const live={...path,pathId:'colored',paintStack:[swatch,...path.paintStack!.slice(1)]};
 const locked={...path,pathId:'locked',locked:true,paintStack:undefined,fill:'#ce6655'};
 const hidden={...path,pathId:'hidden',hidden:true,paintStack:undefined,fill:'#ffee11'};
 const groups=[{id:'region',name:'Protected grouping',members:['colored','locked','hidden']}];
 const doc:VectorGraphic={title:'Protected harmony',paths:[live,locked,hidden],groups};
 assert.ok(!vectorHarmonyInitial(doc).swatches.some(s=>s.color==='#ffee11'));
 const result=previewVectorSwatchMap(doc,[{from:'#ce6655',to:'#3344ee'},{from:'#ffee11',to:'#003344'}]);
 assert.equal(result.pathCount,1);assert.equal(result.changeCount,2);
 assert.equal(result.artwork.groups,groups);
 assert.equal(result.artwork.paths[1],locked);assert.equal(result.artwork.paths[2],hidden);
 assert.equal(result.artwork.paths[0].glow,live.glow);
 const edited=result.artwork.paths[0].paintStack![0];
 assert.ok(edited.kind==='gradient'&&edited.gradient.kind==='radial');
 assert.deepEqual(edited.gradient.stops[0],{offset:0,color:'#3344ee',opacity:.3,midpoint:.33,easing:'ease-out'});
});
