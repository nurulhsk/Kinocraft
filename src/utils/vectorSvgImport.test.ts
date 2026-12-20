import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importSvgToVectorGraphic} from './vectorSvgImport';
import {moveVectorPoint,validateVectorGraphic,vectorSvg} from './vectorForge';

const wrap=(text:string,attrs='viewBox="0 0 100 100"')=>'<svg '+attrs+'>'+text+'</svg>';
test('imports straight, relative, repeated, and closed commands as editor nodes',()=>{
 const doc=importSvgToVectorGraphic(wrap('<path id="edge" d="M10 10 20 10 h30 v40 l-40 0 Z" fill="#abc"/>'));
 assert.equal(doc.paths[0].fill,'#aabbcc');
 assert.deepEqual(doc.paths[0].nodes,[{x:100,y:100},{x:200,y:100},{x:500,y:100},{x:500,y:500},{x:100,y:500}]);
 assert.equal(doc.paths[0].closed,true);
});
test('cubic and smooth cubic retain independently editable reflected handles',()=>{
 const d=importSvgToVectorGraphic(wrap('<path d="M10 10 C10 20 40 30 50 40 s20 10 30 20" fill="none" stroke="blue"/>'));
 const p=d.paths[0];assert.deepEqual(p.nodes[1],{x:500,y:400,in:[400,300],out:[600,500]});
 assert.match(vectorSvg(moveVectorPoint(d,0,1,'out',650,450)),/C 650 450 700 500 800 600/);
});
test('quadratic and smooth quadratic convert exactly to cubic',()=>{
 const p=importSvgToVectorGraphic(wrap('<path d="M10 10 Q25 25 40 10 T70 10" fill="none" stroke="red"/>')).paths[0];
 assert.deepEqual(p.nodes,[{x:100,y:100,out:[200,200]},{x:400,y:100,in:[300,200],out:[500,0]},{x:700,y:100,in:[600,0]}]);
});
test('converts SVG quarter-turn and radius-zero arcs into editable segments',()=>{
 const p=importSvgToVectorGraphic(wrap('<path d="M50 20 A30 30 0 0 1 80 50 a0 30 0 0 1 -5 0" fill="none" stroke="#f00"/>')).paths[0];
 assert.deepEqual(p.nodes.map(({x,y})=>[x,y]),[[500,200],[800,500],[750,500]]);
 assert.ok(Math.abs(p.nodes[0].out![0]-665.685)<.001);
 assert.ok(Math.abs(p.nodes[1].in![1]-334.315)<.001);
 assert.equal(p.nodes[2].in,undefined);
});
test('letterboxes shifted non-square viewBox, inherits paint, and supports basic shapes',()=>{
 const input='<g fill="rgb(1, 2, 3)" stroke="#fc0" stroke-width="2"><rect x="-10" y="4" width="10" height="10"/><circle cx="0" cy="10" r="5"/><ellipse cx="10" cy="10" rx="4" ry="2"/><line x1="-10" x2="25" y1="4" y2="4"/><polygon points="0,4 2,5 3,7"/></g>';
 const d=importSvgToVectorGraphic(wrap(input,'xmlns="http://www.w3.org/2000/svg" viewBox="-10 0 50 20"'),'Sketch');
 assert.equal(d.title,'Sketch');assert.equal(d.paths.length,5);
 assert.deepEqual(d.paths[0].nodes[0],{x:0,y:380});assert.equal(d.paths[0].fill,'#010203');assert.equal(d.paths[0].stroke,'#ffcc00');assert.equal(d.paths[0].width,40);
 assert.equal(d.paths[3].fill,'none');
});
test('rejects external references, event handlers, script, styles, entities and nested svg',()=>{
 for(const input of [
  '<script>bad()</script>','<image href="https://example.org/x"/>','<g onload="bad()"/>',
  '<path d="M1 1H5V5Z" fill="url(https://example.org/x)"/>','<path d="M1 1H5V5Z" style="filter:none"/>',
  '<foreignObject/>','<g id="&#x41;"/>','<svg xmlns="https://example.org"/>','</g>','<g id="a" id="b"/>',
 ])assert.throws(()=>importSvgToVectorGraphic(wrap(input)),/SVG import/);
 assert.throws(()=>importSvgToVectorGraphic('<!DOCTYPE svg SYSTEM "file:///etc/passwd">'+wrap('<rect width="5" height="5"/>')),/SVG import/);
});
test('fails closed on unsupported topology, clipping and oversized input',()=>{
 for(const d of ['M1 1 H50 V50 Z M2 2 H8 V8','M-1 5 H25 V50 Z','M1 1, H5 V5 Z','M1 1 Q2 2','M1 1 A5 5 0 2 0 9 9']){
  assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="'+d+'"/>')));
 }
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect transform="rotate(10)" width="10" height="10"/>')),/outside/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="10" height="10"/>'.repeat(41))),/40/);
 assert.throws(()=>importSvgToVectorGraphic(' '.repeat(250001)),/250 KB/);
});
test('preserves a two-anchor closed cubic loop with a De Casteljau split',()=>{
 const doc=importSvgToVectorGraphic('<?xml version="1.0"?>\n'+wrap('<!-- export note --><path d="M10 10 C10 40 50 40 50 10 C50 5 10 5 10 10 Z"/>'));
 const p=doc.paths[0];
 assert.equal(p.nodes.length,3);
 assert.deepEqual(p.nodes[1],{x:300,y:325,in:[200,325],out:[400,325]});
 assert.deepEqual(p.nodes[0].in,[100,50]);
 assert.deepEqual(p.nodes[2].out,[500,50]);
});

test('round-trips output from the real Vector Forge serializer, including empty defs and round strokes',()=>{
 const stroke={name:'Line',closed:false,nodes:[{x:10,y:30},{x:900,y:800}],fill:'none',stroke:'#f0f0f0',width:8};
 const plain=importSvgToVectorGraphic(vectorSvg({title:'Plain',paths:[stroke]}));
 assert.deepEqual({...plain.paths[0],name:'Line'}, {...stroke,gradient:undefined,strokeStyle:{cap:'round',join:'round'}});
 const triangle={name:'Triangle',closed:true,nodes:[{x:0,y:0},{x:800,y:90},{x:900,y:800}],fill:'none',stroke:'#ffffff',width:3};
 const stops=[{offset:.05,color:'#000000'},{offset:.5,color:'#0000ff',opacity:.37},{offset:.5,color:'#117700'},{offset:1,color:'#ff995a'}];
 const linear={kind:'linear' as const,angle:227.125,stops};
 const radial={kind:'radial' as const,centerX:33.3,centerY:56,radius:140,stops};
 const original=vectorSvg({title:'Gradients',paths:[{...triangle,gradient:linear},{...triangle,gradient:radial}]});
 const result=importSvgToVectorGraphic(original);
 assert.deepEqual(result.paths.map(p=>p.gradient),[linear,radial]);
 assert.equal(vectorSvg(result),original); // full native markup round trip
});

test('supports safe forward local fragment fills, inheritance, percentages, and SVG stop ordering',()=>{
 const source=wrap('<g fill="url(#g_1)"><rect width="40" height="40"/></g><defs><linearGradient id="g_1"><stop offset="20%" stop-color="#144"/><stop offset="10%" stop-color="blue" stop-opacity="25%"/><stop offset="1" stop-color="#abc"/></linearGradient></defs>');
 assert.deepEqual(importSvgToVectorGraphic(source).paths[0].gradient,{kind:'linear',angle:0,stops:[
  {offset:.2,color:'#114444'},{offset:.2,color:'#0000ff',opacity:.25},{offset:1,color:'#aabbcc'},
 ]});
});

test('external fills and gradient inheritance, injected attributes, duplicate and missing IDs fail closed',()=>{
 for(const fill of ['url(http://evil.test/g.svg#foo)','url(//evil.test/g.svg#foo)','url(data:image/svg+xml,bad)','url(file:///etc/passwd)','url(#fake)','url(#g) red']){
  assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="40" height="40" fill="'+fill+'"/>')));
 }
 const stops='<stop offset="0" stop-color="orange"/><stop offset="1" stop-color="blue"/>';
 for(const attrs of ['href="#parent"','xlink:href="https://example.org"','gradientTransform="rotate(30)"','gradientUnits="userSpaceOnUse"','x2="20%"','onload="bad()"','spreadMethod="repeat"']){
  assert.throws(()=>importSvgToVectorGraphic(wrap('<defs><linearGradient id="g" '+attrs+'>'+stops+'</linearGradient></defs><rect width="40" height="40" fill="url(#g)"/>')));
 }
 assert.throws(()=>importSvgToVectorGraphic(wrap('<defs><radialGradient id="g" fx="40%">'+stops+'</radialGradient></defs><rect width="40" height="40" fill="url(#g)"/>')),/centered/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<defs><linearGradient id="g">'+stops+'</linearGradient></defs><rect id="g" width="40" height="40" fill="url(#g)"/>')),/Duplicate/);
});

test('bakes SVG transform order and nested matrices into cubic anchors and handles',()=>{
 const source=wrap('<g transform="translate(10 20) scale(2)"><path transform="matrix(1 0 0 1 5 1)" d="M2 3 C3 4 5 6 7 8" fill="none" stroke="red" stroke-width="2"/></g>');
 const path=importSvgToVectorGraphic(source).paths[0];
 assert.deepEqual(path.nodes,[{x:240,y:280,out:[260,300]},{x:340,y:380,in:[300,340]}]);
 assert.equal(path.width,40);
});
test('rotates about arbitrary center, applies skew to clean geometry and preserves similarity stroke',()=>{
 const rotated=importSvgToVectorGraphic(wrap('<rect x="40" y="30" width="20" height="10" transform="rotate(90, 50, 50)" stroke="#fff"/>')).paths[0];
 assert.ok(rotated.nodes.every((n,i)=>Math.hypot(n.x-[700,700,600,600][i],n.y-[400,600,600,400][i])<1e-9));
 assert.equal(rotated.width,10);
 const skew=importSvgToVectorGraphic(wrap('<rect x="10" y="20" width="10" height="10" transform="skewX(45)"/>')).paths[0];
 assert.ok(Math.abs(skew.nodes[0].x-300)<1e-9);
});
test('rejects unsupported transform expressions, singular matrices, and unrepresentable transformed paints',()=>{
 for(const value of ['matrix(1 0 0 0 10 20)','scale(0)','scale(1e100)','translate(calc(1), 2)','translate(1 2) url(#none)','translate(1)  ,','translate(1,,2)','skewX(90)','translate(5%)','translate(1 2)scale(2)']){
  assert.throws(()=>importSvgToVectorGraphic(wrap('<rect x="10" y="10" width="20" height="20" transform="'+value+'"/>')),/SVG import/);
 }
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect x="10" y="10" width="20" height="20" transform="scale(2,1)" stroke="red"/>')),/non-uniform stroke/);
 const gradientMarkup='<defs><linearGradient id="r"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>';
 assert.ok(importSvgToVectorGraphic(wrap(gradientMarkup+'<rect x="10" y="10" width="10" height="10" fill="url(#r)" transform="scale(2,1)"/>')).paths[0].gradient);
 assert.throws(()=>importSvgToVectorGraphic(wrap(gradientMarkup+'<rect x="10" y="10" width="10" height="10" fill="url(#r)" transform="rotate(10)"/>')),/cannot be preserved/);
});

test('round-trips native advanced stroke with cap, join, odd dash lengths, offset, miter and opacity',()=>{
 const shape={name:'Editable dash',closed:false,nodes:[{x:20,y:40},{x:500,y:50},{x:750,y:800}],
   fill:'none',stroke:'#f19233',width:9,strokeStyle:{cap:'square' as const,join:'miter' as const,dash:[40,7.5,18],dashOffset:-12.25,miterLimit:8.5,opacity:.42}};
 const markup=vectorSvg({title:'Advanced dash',paths:[shape]});
 const imported=importSvgToVectorGraphic(markup);
 assert.equal(vectorSvg(imported),markup);
 assert.deepEqual(imported.paths[0].strokeStyle,shape.strokeStyle);
});
test('inherits SVG strokes and multiplies dashes and dash offset by the geometry scale',()=>{
 const a=importSvgToVectorGraphic(wrap('<g transform="scale(2)" stroke="blue" stroke-width="1" stroke-dasharray="3px, 1.5px, 1px" stroke-dashoffset="-2px" stroke-opacity="45%" stroke-linecap="square" stroke-linejoin="bevel"><path fill="none" d="M5 5 L20 5 30 15"/><path fill="none" stroke-dasharray="none" stroke-opacity="1" d="M5 10 L20 15"/></g>'));
 assert.equal(a.paths[0].width,20);
 assert.deepEqual(a.paths[0].strokeStyle,{cap:'square',join:'bevel',dash:[60,30,20],dashOffset:-40,opacity:.45});
 assert.deepEqual(a.paths[1].strokeStyle,{cap:'square',join:'bevel',opacity:1});
 const plain=importSvgToVectorGraphic(wrap('<line x1="10" y1="10" x2="50" y2="75" stroke="red" stroke-miterlimit="6"/>'));
 assert.deepEqual(plain.paths[0].strokeStyle,{cap:'butt',join:'miter',miterLimit:6});
});
test('rejects stroke paint injection, unsupported stroke styles and nonvisible stroke-only drawings',()=>{
 for(const attrs of ['stroke-dasharray="url(https://example.org)"','stroke-dasharray="1 -2"','stroke-dasharray="10%"',
  'stroke-dashoffset="10%"','stroke-linecap="hack"','stroke-linejoin="hack"','stroke-opacity="110%"',
  'stroke-opacity="0"','stroke-miterlimit="9999"','opacity=".4"'])
  assert.throws(()=>importSvgToVectorGraphic(wrap('<path fill="none" d="M10 10L50 50" stroke="red" '+attrs+'/>')));
 const solid=importSvgToVectorGraphic(wrap('<path fill="none" d="M10 10L50 50" stroke="red" stroke-dasharray="0 0"/>'));
 assert.equal(solid.paths[0].strokeStyle?.dash,undefined);
});

test('round-trips Unicode document title, description, and stable layer labels as escaped text',()=>{
 const title='বাংলা & <Desk> "A"';
 const description='A real reference image.\nLiteral: &lt;script&gt; <script>alert(2)</script>';
 const d={title,description,paths:[
  {name:'পাতা <1> & বাসা',closed:true,nodes:[{x:90,y:90},{x:900,y:90},{x:900,y:900}],fill:'#11aaff',stroke:'none',width:0},
  {name:'Another "part"',closed:false,nodes:[{x:50,y:20},{x:850,y:820}],fill:'none',stroke:'#ff8800',width:4},
 ]};
 const svg=vectorSvg(d);
 assert.ok(svg.includes('<title>বাংলা &amp; &lt;Desk&gt; &quot;A&quot;</title>'));
 assert.ok(svg.includes('&amp;lt;script&amp;gt; &lt;script&gt;alert(2)&lt;/script&gt;'));
 assert.ok(!svg.includes('<script>'));
 const imported=importSvgToVectorGraphic(svg,'fallback-from-filename');
 assert.equal(imported.title,title);
 assert.equal(imported.description,description);
 assert.deepEqual(imported.paths.map(p=>p.name),d.paths.map(p=>p.name));
 assert.equal(vectorSvg(imported),svg);
});

test('element title wins over ID; missing layer names use collision-free friendly fallbacks',()=>{
 const svg=wrap('<rect width="5" height="5"><title>Rect 1</title></rect><rect width="5" height="5"/><line id="shield-edge" stroke="red" x2="20"/><rect id="my-rect" width="8" height="8"><title>Panel &apos;A&apos;</title></rect><rect width="5" height="5"/>');
 const imported=importSvgToVectorGraphic(svg,'fallback');
 assert.equal(imported.title,'fallback');
 assert.deepEqual(imported.paths.map(p=>p.name),['Rect 1','Rect 2','shield-edge',"Panel 'A'",'Rect 3']);
});

test('only bounded title and descriptor text is accepted; markup and entity expansion are rejected',()=>{
 for(const metadata of ['<title><script>alert(1)</script></title>','<title onmouseover="bad()">Name</title>',
  '<title>&unknown;</title>','<title>&#x41;</title>','<title>bad\u0000name</title>','<title>A</title><title>B</title>',
  '<desc>A</desc><desc>B</desc>','<desc>'+('x'.repeat(501))+'</desc>','<g><title>Unsupported group metadata</title></g>']){
  assert.throws(()=>importSvgToVectorGraphic(wrap(metadata+'<rect width="5" height="5"/>')));
 }
 const probe=importSvgToVectorGraphic(wrap('<title>&amp;lt;</title><rect width="5" height="5"/>'));
 assert.equal(probe.title,'&lt;');
});

test('one compound layer preserves same-direction even–odd holes and independent cubic editing',()=>{
 const svg=wrap('<g fill-rule="evenodd"><path d="M10 10H90V90H10Z M35 35 C40 20 55 20 60 35 V65 H35Z" fill="#aabbcc" stroke="#fedcba"/></g>');
 const doc=importSvgToVectorGraphic(svg);
 const p=doc.paths[0];
 assert.equal(doc.paths.length,1);
 assert.equal(p.contours?.length,1);
 assert.equal(p.fillRule,'evenodd');
 assert.deepEqual(p.contours?.[0][0].out,[400,200]);
 const moved=moveVectorPoint(doc,0,0,'node',360,370,1);
 assert.deepEqual(moved.paths[0].nodes,p.nodes);
 assert.deepEqual(moved.paths[0].contours?.[0][0],{x:360,y:370,in:undefined,out:[410,220]});
 const output=vectorSvg(moved);
 assert.match(output,/fill-rule="evenodd"/);
 assert.equal((output.match(/<path /g)??[]).length,1);
 assert.match(output,/Z M 360 370 C /);
 assert.deepEqual(importSvgToVectorGraphic(output),validateVectorGraphic(moved));
});
test('preserves nonzero winding and compound geometry caps, rejects mixed open/closed fills',()=>{
 const d='M2 2H90V90H2Z M30 30V70H70V30Z M40 40H60V60H40Z';
 const doc=importSvgToVectorGraphic(wrap('<path fill-rule="nonzero" d="'+d+'"/>'));
 assert.equal(doc.paths[0].fillRule,'nonzero');
 assert.deepEqual(doc.paths[0].contours?.[0].map(p=>[p.x,p.y]),[[300,300],[300,700],[700,700],[700,300]]);
 assert.equal(doc.paths[0].contours?.length,2);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="'+d+' M20 20H40V55"/>')),/explicitly closed/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="'+('M20 20H40V55Z '.repeat(9))+'"/>')),/8 editable contours/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path fill-rule="unknown" d="'+d+'"/>')),/fill rule/);
});

test('allowlisted CSS overrides SVG presentation attributes, inherits through groups, and preserves editable paint',()=>{
 const source=wrap('<g fill="#ff0000" stroke="#ffffff" style="FILL: rgb(0, 12, 20); stroke: #f00; stroke-width: 2; stroke-linecap: square; stroke-opacity: 40%;"><rect width="20" height="20" fill="blue" stroke-opacity="50%" style="fill: #abc; stroke-opacity: .75; fill: #234567"/><rect x="40" width="20" height="20"/></g>');
 const d=importSvgToVectorGraphic(source);
 assert.deepEqual(d.paths.map(p=>[p.fill,p.stroke,p.width,p.strokeStyle?.cap,p.strokeStyle?.opacity]),[
  ['#234567','#ff0000',20,'square',.75],['#000c14','#ff0000',20,'square',.4],
 ]);
 assert.doesNotMatch(vectorSvg(d),/style=/);
});

test('allowlisted inline paint can style gradient stops and preserve SVG winding',()=>{
 const d=importSvgToVectorGraphic(wrap('<defs><linearGradient id="gr"><stop offset="0" stop-color="red" style="stop-color: rgb(0, 0, 255); stop-opacity: 60%;"/><stop offset="1" style="stop-color: #f00"/></linearGradient></defs><path style="fill-rule: evenodd" fill="url(#gr)" d="M10 10H90V90H10Z M30 30H70V70H30Z"/>'));
 assert.equal(d.paths[0].fillRule,'evenodd');
 assert.equal(d.paths[0].contours?.length,1);
 assert.deepEqual(d.paths[0].gradient,{kind:'linear',angle:0,stops:[{color:'#0000ff',offset:0,opacity:.6},{color:'#ff0000',offset:1}]});
});

test('rejects CSS URLs even in overridden declarations or as local references; no general stylesheets',()=>{
 for(const css of [
  'fill: url(https://bad.test/a); fill: red',
  'fill: url(#safe)',
  'fill: u\\72l(https://bad.test)',
  'fill: u/**/rl(#safe)',
  'fill: var(--brand)',
  'fill: red!important',
  'stroke: rgba(1,2,3,.5)',
  'stroke-width: calc(2px + 1px)',
  'font-family: local',
  'stroke: #abc; background: red',
  '@import "https://bad.test"',
  'fill: red; unknown: x; fill: red',
  'fill-Rule: invalid',
  'stop-color: red',
 ])assert.throws(()=>importSvgToVectorGraphic(wrap("<rect width='20' height='20' style='"+css+"'/>")));
 assert.throws(()=>importSvgToVectorGraphic(wrap('<style>path{fill:red}</style><path d="M10 10 H20 V20 Z"/>')));
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect style="fill:red" style="fill:blue" width="10" height="10"/>')),/duplicate/);
});

test('physical SVG viewport and viewBox preserve meet alignment without stretching the editable shapes',()=>{
 const rect='<rect x="10" y="20" width="20" height="15"/>';
 const options='width="200px" height="100" viewBox="0 0 100 100"';
 const a=importSvgToVectorGraphic(wrap(rect,options));
 const b=importSvgToVectorGraphic(wrap(rect,options+' preserveAspectRatio="xMaxYMin meet"'));
 const c=importSvgToVectorGraphic(wrap(rect,options+' preserveAspectRatio="xMinYMax"'));
 assert.deepEqual(a.paths[0].nodes[0],{x:300,y:350});
 assert.deepEqual(a.paths[0].nodes[2],{x:400,y:425});
 assert.deepEqual(b.paths[0].nodes[0],{x:550,y:350});
 assert.deepEqual(c.paths[0].nodes[0],{x:50,y:350});
 const intrinsic=importSvgToVectorGraphic(wrap(rect,'width="200" viewBox="0 0 100 100"'));
 assert.deepEqual(intrinsic.paths[0].nodes[0],{x:100,y:200});
});

test('none and visible slice map correctly; clip-dependent shapes and nonuniform stroke fail closed',()=>{
 const viewport='width="200" height="100" viewBox="0 0 100 100"';
 const rect='<rect x="10" y="30" width="20" height="30"/>';
 const none=importSvgToVectorGraphic(wrap(rect,viewport+' preserveAspectRatio="none"'));
 const slice=importSvgToVectorGraphic(wrap(rect,viewport+' preserveAspectRatio="xMidYMid slice"'));
 assert.deepEqual(none.paths[0].nodes[0],{x:100,y:400});
 assert.deepEqual(none.paths[0].nodes[2],{x:300,y:550});
 assert.deepEqual(slice.paths[0].nodes[0],{x:100,y:300});
 assert.deepEqual(slice.paths[0].nodes[2],{x:300,y:600});
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect x="10" y="20" width="20" height="30"/>',viewport+' preserveAspectRatio="xMidYMid slice"')),/needs clipping/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="M10 30 C10 15 30 15 30 30 H40 V50 H10Z"/>',viewport+' preserveAspectRatio="xMidYMid slice"')),/needs clipping/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect x="10" y="30" width="20" height="30" stroke="#fff"/>',viewport+' preserveAspectRatio="none"')),/non-uniform stroke/);
});

test('rejects invalid viewport settings, accepts hidden exported overflow, and honors alternate control origin',()=>{
 const rect='<rect x="5" y="10" width="20" height="30"/>';
 const good=importSvgToVectorGraphic(wrap(rect,'width="200" height="100" viewBox="-5 -10 100 100" overflow="hidden" preserveAspectRatio="xMinYMin meet"'));
 assert.deepEqual(good.paths[0].nodes[0],{x:50,y:350});
 for(const attrs of ['width="0" height="100"','width="100%" height="100"','viewBox="0 0 -10 20"','viewBox=""',
  'viewBox="0 0 100 100" preserveAspectRatio="fit"','viewBox="0 0 100 100" preserveAspectRatio="xMidYMid crop"','overflow="visible"'])
  assert.throws(()=>importSvgToVectorGraphic(wrap(rect,attrs)));
});
