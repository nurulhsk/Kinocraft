import {MAX_VECTOR_PATHS} from './vectorLimits';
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
 assert.equal(importSvgToVectorGraphic(wrap('<rect width="10" height="10"/>'.repeat(MAX_VECTOR_PATHS))).paths.length,MAX_VECTOR_PATHS);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="10" height="10"/>'.repeat(MAX_VECTOR_PATHS+1))),new RegExp(String(MAX_VECTOR_PATHS)));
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

test('local use clones a reusable shape into independently editable geometry using use-site cascade and transform',()=>{
 const source=wrap('<defs><path id="petal" d="M1 1 H8 V8 H1 Z"><title>Petal</title></path></defs><use href="#petal" x="2px" y="3" transform="translate(10 20) scale(2)" fill="blue"><title>First petal</title></use><g fill="orange"><use href="#petal" x="40" style="stroke: #fff; stroke-width: 2"/></g>');
 const d=importSvgToVectorGraphic(source);
 assert.deepEqual(d.paths.map(p=>[p.name,p.fill,p.stroke]),[['First petal','#0000ff','none'],['Petal','#ffa500','#ffffff']]);
 assert.deepEqual(d.paths[0].nodes[0],{x:160,y:280});
 assert.deepEqual(d.paths[1].nodes[0],{x:410,y:10});
 const edited=moveVectorPoint(d,0,0,'node',200,300);
 assert.deepEqual(edited.paths[1],d.paths[1]);
 assert.doesNotMatch(vectorSvg(edited),/<use\b/);
});

test('visible and nested reusable groups retain per-shape color and clone-safe ID labels',()=>{
 const content='<g id="pair" fill="green"><circle id="ball" cx="10" cy="10" r="3"/><path id="outline" d="M15 10 H20 V15 Z" fill="red"/></g>'+
  '<defs><g id="nested"><use href="#pair" y="25"/></g></defs><use xlink:href="#nested" x="35" style="fill: blue; stroke: orange"/>';
 const d=importSvgToVectorGraphic(wrap(content,'xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"'));
 assert.deepEqual(d.paths.map(p=>p.name),['ball','outline','ball','outline']);
 assert.deepEqual(d.paths.map(p=>p.fill),['#008000','#ff0000','#008000','#ff0000']);
 assert.deepEqual(d.paths.map(p=>p.stroke),['none','none','#ffa500','#ffa500']);
 assert.deepEqual(d.paths[2].nodes[0],{x:480,y:350,in:[480,333.4314575050762],out:[480,366.5685424949238]});
});

test('local use references resolve forward, retain local gradient fills and cannot execute or load external SVG',()=>{
 const d=importSvgToVectorGraphic(wrap('<use href="#body" x="10" fill="url(#r)"/><defs><linearGradient id="r"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient><rect id="body" x="5" y="5" width="20" height="20"/></defs>'));
 assert.equal(d.paths.length,1);
 assert.equal(d.paths[0].gradient?.kind,'linear');
 for(const href of ['https://example.org/f.svg#shape','file:///tmp/secret#shape','//example.org/#shape','data:image/svg+xml;base64,YQ==','javascript:foo','#missing']) {
  assert.throws(()=>importSvgToVectorGraphic(wrap('<use href="'+href+'"/>')));
 }
 for(const xml of [
  '<defs><g id="cycle"><use href="#cycle"/></g></defs><use href="#cycle"/>',
  '<defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></defs><use href="#a"/>',
  '<defs><image id="a" href="https://example.org/"/></defs><use href="#a"/>',
  '<defs><rect id="a" width="10" height="10" onload="bad()"/></defs><use href="#a"/>',
  '<defs><rect id="a" width="10" height="10"/><rect id="a" width="20" height="20"/></defs><use href="#a"/>',
  '<defs><rect id="a" width="10" height="10"/></defs><use xlink:href="#a"/>',
  '<defs><rect id="a" width="10" height="10"/></defs><use href="#a" stroke="url(https://example.org/x)"/>',
  '<defs><rect id="a" width="10" height="10"/></defs>'+('<use href="#a"/>'.repeat(MAX_VECTOR_PATHS+1)),
 ])assert.throws(()=>importSvgToVectorGraphic(wrap(xml)));
});


test('local SVG clips become editable invisible mask geometry and validated clip data',()=>{
 const svg=wrap('<defs><clipPath id="window"><rect x="25" y="25" width="50" height="50"/></clipPath></defs><rect x="10" y="10" width="80" height="80" fill="#f00" clip-path="url(#window)"/><path d="M10 70H90" stroke="blue" fill="none" clip-path="url(#window)"/>');
 const imported=importSvgToVectorGraphic(svg);
 assert.equal(imported.paths.length,3);
 assert.deepEqual(imported.clips,[{target:0,source:2,rule:'nonzero'},{target:1,source:2,rule:'nonzero'}]);
 assert.equal(imported.paths[2].fill,'none');
 assert.deepEqual(imported.paths[2].nodes[0],{x:250,y:250});
 const exported=vectorSvg(imported);
 assert.match(exported,/<clipPath id="forge-clip-0" clipPathUnits="userSpaceOnUse">/);
 assert.match(exported,/clip-path="url\(#forge-clip-0\)"/);
 assert.doesNotMatch(exported,/<title>Clip · window<\/title>/);
 const again=importSvgToVectorGraphic(exported);
 assert.deepEqual(again.paths.slice(2).map(p=>p.nodes),[imported.paths[2].nodes]);
 assert.deepEqual(again.clips,imported.clips);
 assert.equal(importSvgToVectorGraphic(vectorSvg(again)).paths.length,3);
});
test('keeps clip rule and cubic compound holes when a clip is declared forward',()=>{
 const svg=wrap('<rect clip-path="url(#ring)" x="5" y="5" width="90" height="90"/><defs><clipPath id="ring" clip-rule="nonzero"><path clip-rule="evenodd" d="M10 10 H90 V90 H10Z M30 35 C30 18 70 18 70 35 V65 H30Z"/></clipPath></defs>');
 const imported=importSvgToVectorGraphic(svg);
 assert.deepEqual(imported.clips,[{target:0,source:1,rule:'evenodd'}]);
 assert.equal(imported.paths[1].contours?.length,1);
 assert.deepEqual(imported.paths[1].contours![0][0].out,[300,180]);
 assert.match(vectorSvg(imported),/clip-rule="evenodd"/);
});
test('rejects unsupported clips instead of silently displaying unclipped art',()=>{
 for(const def of [
  '<clipPath id="a" clipPathUnits="objectBoundingBox"><rect width="1" height="1"/></clipPath>',
  '<clipPath id="a" transform="translate(1 2)"><rect width="10" height="10"/></clipPath>',
  '<clipPath id="a"><rect width="10" height="10" transform="scale(2)"/></clipPath>',
  '<clipPath id="a"><rect width="10" height="10"/><rect width="20" height="20"/></clipPath>',
  '<clipPath id="a"><g><rect width="10" height="10"/></g></clipPath>',
  '<clipPath id="a"><rect width="10" height="10" clip-path="url(#a)"/></clipPath>',
  '<clipPath id="a"><path d="M1 1H5V5"/></clipPath>','<clipPath id="a"/>','',
 ])assert.throws(()=>importSvgToVectorGraphic(wrap('<defs>'+def+'</defs><rect width="70" height="70" clip-path="url(#a)"/>')));
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="70" height="70" clip-path="url(https://unauthorized.example/a#b)"/>')));
 assert.throws(()=>importSvgToVectorGraphic(wrap('<defs><clipPath id="a"><rect width="40" height="40"/></clipPath></defs><g transform="translate(1 2)"><rect width="70" height="70" clip-path="url(#a)"/></g>')));
});

test('native full SVG preserves one visible painted mask, two clip rules, and all layer names on reimport',()=>{
 const square=(x:number,y:number,w:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+w},{x,y:y+w}];
 const doc={
  title:'Paint & local masks',
  paths:[
   {name:'Red target',closed:true,fill:'#aa2211',stroke:'none',width:0,nodes:square(100,100,780)},
   {name:'Blue target',closed:true,fill:'#1122aa',stroke:'none',width:0,nodes:square(200,200,700)},
   {name:'Visible & shared mask',closed:true,fill:'#ffaa00',stroke:'#884422',width:5,
    nodes:square(250,250,400),contours:[square(330,330,120)]},
  ],
  clips:[{target:0,source:2,rule:'evenodd' as const},{target:1,source:2,rule:'nonzero' as const}],
 };
 const exported=vectorSvg(doc);
 assert.equal((exported.match(/data-kinocraft-source="forge-clip-source-2"/g)??[]).length,2);
 assert.equal((exported.match(/<path id="forge-clip-source-2"/g)??[]).length,1);
 const imported=importSvgToVectorGraphic(exported);
 assert.deepEqual(imported.paths.map(p=>p.name),doc.paths.map(p=>p.name));
 assert.deepEqual(imported.clips,doc.clips);
 assert.equal(imported.paths[2].fill,'#ffaa00');
 assert.equal(imported.paths[2].stroke,'#884422');
 assert.equal(vectorSvg(imported),exported);
 const moved=moveVectorPoint(imported,2,0,'node',274,280);
 assert.notEqual(vectorSvg(moved),exported);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(moved)).clips,doc.clips);
});
test('rejects dangling, malformed or mismatched native clip source markers instead of selecting another layer',()=>{
 const clip='<defs><clipPath id="mask" data-kinocraft-source="forge-clip-source-1"><path d="M3 3 H20 V20 H3 Z"/></clipPath></defs>';
 const target='<rect x="0" y="0" width="80" height="80" clip-path="url(#mask)"/>';
 const source='<rect id="forge-clip-source-1" x="3" y="3" width="17" height="17" fill="none"/>';
 for(const xml of [clip+target,clip+target+source.replace('width="17"','width="18"'),
  clip.replace('forge-clip-source-1','https://unauthorized.example/clip')+target+source,
  clip+target+source+source,
  clip+target+source.replace('fill="none"','clip-path="url(#mask)"')]){
  assert.throws(()=>importSvgToVectorGraphic(wrap(xml)));
 }
 assert.deepEqual(importSvgToVectorGraphic(wrap(clip+target+source)).clips,[{target:0,source:1,rule:'nonzero'}]);
});

test('native SVG reimports a deliberately hidden shared authored mask and a clipped multi-paint target as editable data',()=>{
 const box=(x:number,y:number,w:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+w},{x,y:y+w}];
 const graphic={title:'Hidden shared native mask',paths:[
  {name:'Blue but hidden',nodes:box(250,250,450),contours:[box(380,380,120)],closed:true,fill:'#2266bb',stroke:'#002233',width:4,
   appearance:{opacity:0,blendMode:'multiply' as const}},
  {name:'Layered',nodes:box(70,90,850),closed:true,fill:'none',stroke:'none',width:0,paintStack:[
   {kind:'fill' as const,color:'#2255aa',opacity:.8},
   {kind:'gradient' as const,gradient:{kind:'radial' as const,centerX:48,centerY:46,radius:55,stops:[{color:'#ffee84',offset:0},{color:'#11aaee',offset:1,opacity:.31}]}},
   {kind:'stroke' as const,stroke:'#aa7733',width:6,strokeStyle:{dash:[8,3],dashOffset:-1}},
   {kind:'fill' as const,color:'#dd4422',enabled:false as const},
  ]},
  {name:'Other target',nodes:box(100,160,700),closed:true,fill:'#ee446b',stroke:'none',width:0},
 ],clips:[{source:0,target:1,rule:'evenodd' as const},{source:0,target:2,rule:'nonzero' as const}]};
 const svg=vectorSvg(graphic),round=importSvgToVectorGraphic(svg);
 assert.match(svg,/data-kinocraft-paint-stack=/);
 assert.match(svg,/id="forge-clip-source-0"[^>]*opacity="0"/);
 assert.deepEqual(round.paths[0].appearance,graphic.paths[0].appearance);
 assert.equal(round.paths[0].fill,'#2266bb');
 assert.deepEqual(round.paths[1].paintStack,graphic.paths[1].paintStack);
 assert.deepEqual(round.clips,graphic.clips);
 assert.equal(vectorSvg(round),svg);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('fill="#2255aa"','fill="#2255ab"')),/does not match its rendered layers/);
 assert.throws(()=>importSvgToVectorGraphic(svg.replace('data-kinocraft-paint-stack="','data-kinocraft-paint-stack="x')),/Invalid native SVG paint metadata/);
});
test('native paint/visibility markers cannot be reused as ordinary or arbitrary authored SVG data',()=>{
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="60" height="60" opacity="0"/>')),/Unsupported/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path data-kinocraft-stack-key="stack-0" d="M10 10H50V50Z"/>')),/Reserved/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path id="forge-clip-source-1" opacity="0" d="M10 10H50V50Z"/><rect width="20" height="20"/>')),/must be linked/);
});

test('imports inherited and overridden standard fill opacity as editable paint without dimming stroke',()=>{
 const source=wrap('<g fill="#ff0000" fill-opacity="40%" stroke="#122233" stroke-width="1" stroke-opacity="80%"><rect x="12" y="12" width="24" height="24"/><rect x="45" y="12" width="20" height="20" fill-opacity=".8" style="fill-opacity: 0.25"/><rect x="75" y="12" width="12" height="12" fill-opacity="1"/></g>');
 const parsed=importSvgToVectorGraphic(source);
 assert.deepEqual(parsed.paths[0].paintStack?.map(p=>p.kind==='stroke'?[p.kind,p.strokeStyle?.opacity]:[p.kind,p.opacity]),[['fill',.4],['stroke',.8]]);
 assert.equal(parsed.paths[1].paintStack?.[0].kind,'fill');
 assert.equal(parsed.paths[1].paintStack?.[0].kind==='fill'&&parsed.paths[1].paintStack[0].opacity,.25);
 assert.equal(parsed.paths[2].paintStack,undefined);
 assert.equal(parsed.paths[2].fill,'#ff0000');
 const reopened=importSvgToVectorGraphic(vectorSvg(parsed));
 assert.deepEqual(reopened.paths.map(p=>p.paintStack),parsed.paths.map(p=>p.paintStack));
});
test('retains gradient stop alpha and zero fill with separately visible stroke; rejects invalid opacity',()=>{
 const source=wrap('<defs><linearGradient id="paint"><stop offset="0" stop-color="#550000" stop-opacity=".75"/><stop offset="1" stop-color="#ff9999"/></linearGradient></defs><rect x="10" y="12" width="25" height="20" fill="url(#paint)" fill-opacity="25%"/><rect x="46" y="12" width="20" height="20" fill="red" fill-opacity="0" stroke="blue" stroke-width="1"/>');
 const parsed=importSvgToVectorGraphic(source);
 const fill=parsed.paths[0].paintStack?.[0];
 assert.equal(fill?.kind,'gradient');
 assert.ok(fill?.kind==='gradient'&&fill.gradient.kind==='linear');
 assert.equal(fill.opacity,.25);assert.equal(fill.gradient.stops[0].opacity,.75);
 assert.equal(parsed.paths[1].paintStack?.[0].kind==='fill'&&parsed.paths[1].paintStack[0].opacity,0);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(parsed)).paths.map(p=>p.paintStack),parsed.paths.map(p=>p.paintStack));
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect width="10" height="10" fill-opacity="0"/>')),/no visible geometry/);
 for(const v of ['-0.1','101%','bad'])assert.throws(()=>importSvgToVectorGraphic(wrap(`<rect width="10" height="10" fill-opacity="${v}"/>`)));
});

test('preserves inherited and inline stroke-first paint order with independent alpha',()=>{
 const svg=wrap('<defs><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs><g paint-order="stroke" fill-opacity=".5" stroke="#111111" stroke-width="1"><rect x="12" y="12" width="15" height="15" fill="url(#g)"/><rect x="40" y="12" width="15" height="15" fill="red" paint-order="fill stroke markers" style="paint-order: markers stroke"/><rect x="68" y="12" width="15" height="15" fill="red" paint-order="normal"/></g>');
 const doc=importSvgToVectorGraphic(svg);
 assert.deepEqual(doc.paths.map(p=>p.paintStack?.map(paint=>paint.kind)),[['stroke','gradient'],['stroke','fill'],['fill','stroke']]);
 assert.ok(doc.paths[0].paintStack?.[1].kind==='gradient');assert.equal(doc.paths[0].paintStack[1].opacity,.5);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(doc)),doc);
});
test('paint-order does not weaken unsupported SVG markers or nonuniform strokes',()=>{
 for(const bad of ['stroke stroke','foo','normal fill','stroke, fill',''])assert.throws(()=>importSvgToVectorGraphic(wrap(`<rect width="10" height="10" paint-order="${bad}"/>`)),/paint-order/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<path d="M10 10 H30 V40 Z" stroke="blue" marker-start="url(#a)" paint-order="stroke"/>')),/marker-start/);
 assert.throws(()=>importSvgToVectorGraphic(wrap('<rect x="10" y="20" width="20" height="20" transform="scale(2 1)" stroke="blue" paint-order="stroke"/>')),/non-uniform stroke/);
});
test('resolves inherited currentColor for editable fill and stroke with inline overrides',()=>{
 const svg=wrap('<g color="#2663a5" fill="currentColor" stroke="currentColor" stroke-width="1"><rect x="10" y="12" width="15" height="15"/><rect x="40" y="12" width="15" height="15" color="orange" style="color: rgb(50, 200, 90); fill: inherit"/><rect x="68" y="12" width="15" height="15" color="currentColor" fill="red"/></g>');
 const parsed=importSvgToVectorGraphic(svg);
 assert.deepEqual(parsed.paths.map(p=>[p.fill,p.stroke]),[['#2663a5','#2663a5'],['#32c85a','#32c85a'],['#ff0000','#2663a5']]);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(parsed)),parsed);
});
test('currentColor on a gradient stop resolves at its definition, not the stroke/fill consumer',()=>{
 const svg=wrap('<defs color="#23568a"><linearGradient id="g" style="color: inherit"><stop stop-color="currentColor" stop-opacity=".4"/><stop offset="1" style="color: #cc8800; stop-color: currentColor"/></linearGradient></defs><rect x="10" y="10" width="60" height="35" color="orange" fill="url(#g)"/>','viewBox="0 0 100 100" color="#113355"');
 const p=importSvgToVectorGraphic(svg).paths[0];
 assert.ok(p.gradient?.kind==='linear');
 assert.deepEqual(p.gradient.stops,[{offset:0,color:'#23568a',opacity:.4},{offset:1,color:'#cc8800'}]);
 for(const illegal of ['none','var(--theme)','url(#swatch)','#1234'])assert.throws(()=>importSvgToVectorGraphic(wrap(`<rect width="20" height="20" color="${illegal}" fill="currentColor"/>`)));
});
test('independent local use clones resolve use-site currentColor',()=>{
 const svg=wrap('<defs><rect id="tile" x="10" y="10" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="1"/></defs><use href="#tile" color="#1255aa"/><use href="#tile" x="35" style="color: #cc8800"/>');
 assert.deepEqual(importSvgToVectorGraphic(svg).paths.map(p=>[p.fill,p.stroke]),[['#1255aa','#1255aa'],['#cc8800','#cc8800']]);
});
test('resolves inherited absolute stroke/dash units and mixed inline units across similarity scaling',()=>{
 const svg=wrap('<g transform="translate(150 0) scale(2)" stroke="#cc4422" fill="none" stroke-width="9pt" stroke-dasharray=".125in, 0.635cm 25.4Q 1pc" stroke-dashoffset="-6PT"><path d="M100 200 H250"/><path d="M100 300 H250" style="stroke-width: 2.54mm; stroke-dashoffset: -.125in"/></g>','viewBox="0 0 1000 1000"');
 const doc=importSvgToVectorGraphic(svg),[a,b]=doc.paths;
 const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-10);
 near(a.width,24);near(b.width,19.2);
 a.strokeStyle?.dash?.forEach((length,i)=>near(length,[24,48,48,32][i]));
 near(a.strokeStyle!.dashOffset!,-16);near(b.strokeStyle!.dashOffset!,-24);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(doc)),doc);
});
test('stroke lengths reject viewport- or font-relative values, malformed lists and negative width',()=>{
 for(const attribute of ['stroke-width="5%"','stroke-width="1em"','stroke-width="10vh"','stroke-width="-1mm"',
  'stroke-dasharray="5mm, ,3pt"','stroke-dasharray="1cm2px"','stroke-dasharray="1pt -2pt"','stroke-dashoffset="5%"']){
  assert.throws(()=>importSvgToVectorGraphic(wrap(`<path d="M10 10 H50" fill="none" stroke="red" ${attribute}/>`)));
 }
});

test('rounded rectangle produces editable quarter cubics in SVG dash order and roundtrips',()=>{
 const doc=importSvgToVectorGraphic(wrap('<rect x="120" y="180" width="300" height="220" rx="30" ry="55" fill="#12498a" stroke="#117799" stroke-width="4" stroke-dasharray="18 10" stroke-dashoffset="-3"/>','viewBox="0 0 1000 1000"'));
 const p=doc.paths[0],k=4/3*Math.tan(Math.PI/8);
 assert.deepEqual(p.nodes.map(n=>[n.x,n.y]),[[150,180],[390,180],[420,235],[420,345],[390,400],[150,400],[120,345],[120,235]]);
 assert.deepEqual(p.nodes[1].out,[390+30*k,180]);assert.equal(p.nodes[2].in?.[0],420);assert.ok(Math.abs(p.nodes[2].in![1]-(235-55*k))<1e-10);
 assert.equal(p.strokeStyle?.dashOffset,-3);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(doc)),doc);
});
test('uses radius fallback, absolute units, independent half-extent clamping, without duplicate tangents',()=>{
 const doc=importSvgToVectorGraphic(wrap('<rect x="50" y="80" width="200" height="60" rx="40px"/><rect x="380" y="240" width="120" height="160" rx="100" ry="100"/><rect x="600" y="600" width="100" height="50" ry="6pt" rx="auto"/><rect x="700" y="700" width="100" height="50" rx="18" ry="0"/>','viewBox="0 0 1000 1000"'));
 const [capsule,ellipse,fallback,flat]=doc.paths;
 assert.equal(capsule.nodes.length,6);assert.equal(ellipse.nodes.length,4);
 assert.equal(ellipse.nodes.filter(n=>n.in&&n.out).length,4);assert.equal(new Set(ellipse.nodes.map(n=>n.x+':'+n.y)).size,4);
 assert.deepEqual([fallback.nodes[0].x,fallback.nodes[2].y],[608,608]);
 assert.ok(flat.nodes.every(n=>!n.in&&!n.out));
 for(const raw of ['-10','20%','2em'])assert.throws(()=>importSvgToVectorGraphic(wrap(`<rect x="10" y="10" width="40" height="30" rx="${raw}"/>`)),/radius|radii/);
});

test('physical SVG shape dimensions produce editable geometry in CSS pixel units',()=>{
 const doc=importSvgToVectorGraphic(wrap('<rect x="1in" y="25.4mm" width="2in" height="72pt" rx="6pc" ry="10mm"/><circle cx="5in" cy="5.08cm" r="12.7mm"/><ellipse cx="6in" cy="2in" rx="1in" ry="36pt"/><line x1="1in" y1="288pt" x2="76.2mm" y2="4in" stroke="black"/>','viewBox="0 0 1000 1000"'));
 const [rect,circle,ellipse,line]=doc.paths;
 assert.ok(Math.abs(rect.nodes[0].x-192)<1e-9);assert.ok(Math.abs(rect.nodes[0].y-96)<1e-9);
 assert.ok(Math.abs(circle.nodes[0].x-528)<1e-9);assert.ok(Math.abs(circle.nodes[0].y-192)<1e-9);
 assert.ok(Math.abs(ellipse.nodes[0].x-672)<1e-9);assert.ok(Math.abs(ellipse.nodes[1].y-240)<1e-9);
 assert.ok(Math.abs(line.nodes[0].x-96)<1e-9);assert.ok(Math.abs(line.nodes[0].y-384)<1e-9);assert.ok(Math.abs(line.nodes[1].x-288)<1e-9);assert.ok(Math.abs(line.nodes[1].y-384)<1e-9);
 assert.deepEqual(importSvgToVectorGraphic(vectorSvg(doc)),doc);
});
test('physical dimensions support safe affine transforms and reject unsupported relative or invalid dimensions',()=>{
 const doc=importSvgToVectorGraphic(wrap('<g transform="translate(50 50) scale(2)"><rect x="1in" y="6pt" width="12pt" height="1pc"/><circle cx="100Q" cy="100Q" r="4Q"/></g>','viewBox="0 0 1000 1000"'));
 assert.deepEqual([doc.paths[0].nodes[0].x,doc.paths[0].nodes[0].y],[242,66]);
 assert.ok(Math.abs(doc.paths[1].nodes[0].x-(50+2*(104*96/101.6)))<1e-8);
 for(const raw of ['20%','2em','-1mm','1e100in','2in foo']) assert.throws(()=>importSvgToVectorGraphic(wrap(`<rect x="10" y="10" width="${raw}" height="30"/>`)),/length|dimensions|number|range/);
});

test('physical SVG artboard dimensions preserve the same viewport and clipping rules as CSS pixels',()=>{
 const art='<rect x="10" y="20" width="30" height="40"/>';
 const physical=importSvgToVectorGraphic(wrap(art,'width="2in" height="25.4mm" viewBox="0 0 100 100"'));
 const pixels=importSvgToVectorGraphic(wrap(art,'width="192" height="96" viewBox="0 0 100 100"'));
 assert.deepEqual(physical,pixels);
 const implied=importSvgToVectorGraphic(wrap('<rect x="24pt" y="0" width="1in" height="25.4mm"/>','width="2in" height="1in"'));
 assert.ok(Math.abs(implied.paths[0].nodes[0].x-1000/6)<1e-8);
 for(const width of ['50%','2em','-1in','0mm','1e100cm'])assert.throws(()=>importSvgToVectorGraphic(wrap(art,`width="${width}" height="1in"`)),/viewport|length/);
});
