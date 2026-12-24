import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateVectorGraphic,moveVectorPoint,vectorSvg,type VectorGraphic} from './vectorForge';

const art:VectorGraphic={title:'Curved vessel',paths:[{name:'Body',closed:true,fill:'#336688',stroke:'#112233',width:5,
  gradient:{from:'#5588aa',to:'#112244',angle:45},
  nodes:[{x:100,y:200,out:[200,20]},{x:900,y:200,in:[800,20]},{x:500,y:880}]}]};

test('editable cubic and gradient are serialized into one self-contained SVG',()=>{
 const svg=vectorSvg(art);
 assert.match(svg,/viewBox="0 0 1000 1000">/);
 assert.match(svg,/C 200 20 800 20 900 200/);
 assert.match(svg,/fill="url\(#g0\)"/);
 assert.match(svg,/stop-color="#112244"/);
 const next=moveVectorPoint(art,0,0,'out',310,60);
 assert.match(vectorSvg(next),/C 310 60 800 20 900 200/);
 assert.deepEqual(art.paths[0].nodes[0].out,[200,20]);
});

test('rejects executable paints, nonfinite coordinates and degenerate closed geometry',()=>{
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],fill:'url(https://example.com/a)'}]}));
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],nodes:[{x:NaN,y:1},{x:1,y:2},{x:3,y:4}]}]}));
 assert.throws(()=>validateVectorGraphic({...art,paths:[{...art.paths[0],nodes:art.paths[0].nodes.slice(0,2)}]}));
});

test('inserting an anchor subdivides the cubic without changing its silhouette',async()=>{
 const {splitVectorSegment}=await import('./vectorForge');
 const p=art.paths[0], original=p.nodes;
 const result=splitVectorSegment(p,0);
 assert.equal(result.nodes.length,4);
 assert.equal(original.length,3);
 assert.deepEqual(result.nodes[0].out,[150,110]);
 assert.deepEqual(result.nodes[1],{x:500,y:65,in:[325,65],out:[675,65]});
 assert.deepEqual(result.nodes[2].in,[850,110]);
 assert.equal(splitVectorSegment(p,-1),p);
 const closing=splitVectorSegment(p,2);
 assert.deepEqual(closing.nodes[3],{x:300,y:540});
});

test('layer stacking is stable and blank model output cannot be added',async()=>{
 const {moveVectorPath,readGeneratedDrawing}=await import('./vectorForge');
 const second={...art.paths[0],name:'Shadow'};
 const doc={...art,paths:[...art.paths,second]};
 assert.deepEqual(moveVectorPath(doc,0,1).paths.map(p=>p.name),['Shadow','Body']);
 assert.equal(moveVectorPath(doc,0,-1),doc);
 assert.throws(()=>readGeneratedDrawing(JSON.stringify({...art,paths:[{...art.paths[0],gradient:undefined,stroke:'none',fill:'none'}]})),/visible paint/);
 assert.equal(readGeneratedDrawing(JSON.stringify(art)).title,art.title);
});

test('a single-path revision leaves unrelated geometry, styling and sequence intact',async()=>{
 const {replaceVectorPath}=await import('./vectorForge');
 const mask={...art.paths[0],name:'Unchanged outline',fill:'none'};
 const before={...art,paths:[mask,art.paths[0]]};
 const changed={...art,paths:[{...art.paths[0],name:'Suggested name',stroke:'#4499aa',width:22}]};
 const after=replaceVectorPath(before,1,changed);
 assert.equal(after.title,before.title);assert.equal(after.paths[0],mask);
 assert.equal(after.paths[1].name,before.paths[1].name);assert.equal(after.paths[1].width,22);
 assert.equal(before.paths[1].width,5);
 assert.throws(()=>replaceVectorPath(before,1,before),/exactly the selected path/);
});

// --- Branch-preserved vector document model (vectorDocument.ts) ---
import {newVector,validateVector,vectorSvg as vectorDocumentSvg,vectorUrl,VECTOR_SHAPES} from './vectorDocument';
test('all nine shape paths serialize',()=>{for(const d of Object.values(VECTOR_SHAPES)){const doc=newVector();doc.paths[0].d=d;assert.match(vectorDocumentSvg(doc),/<path d=/);}});
test('transparent fill and stroke retained',()=>{const doc=newVector();doc.paths[0]={d:'M 0 0 L 50 50',fill:'none',stroke:'#123456',strokeWidth:3,opacity:.5};assert.match(vectorDocumentSvg(doc),/fill="none" stroke="#123456" stroke-width="3" opacity="0.5"/);});
test('SVG data URI decodes losslessly',()=>{const doc=newVector();assert.equal(decodeURIComponent(vectorUrl(doc).split(',')[1]),vectorDocumentSvg(doc));});
test('attribute injection rejected',()=>{const doc=newVector();doc.paths[0].d='M 0 0" onload="alert(1)';assert.throws(()=>validateVector(doc));});
test('external references rejected',()=>{const doc=newVector();doc.paths[0].fill='url(https://example.com)';assert.throws(()=>validateVector(doc));});
test('invalid bounds and opacity rejected',()=>{const doc=newVector();doc.viewBox[2]=0;assert.throws(()=>validateVector(doc));doc.viewBox[2]=100;doc.paths[0].opacity=2;assert.throws(()=>validateVector(doc));});
test('limits enforced',()=>{const doc=newVector();doc.paths=Array.from({length:101},()=>({...doc.paths[0]}));assert.throws(()=>validateVector(doc));});

import {ILLUSTRATIONS,ILLUSTRATION_PALETTES,createIllustration,type IllustrationPalette} from './vectorDocument';
test('all illustrations and palettes serialize as safe editable paths',()=>{for(const p of ILLUSTRATIONS)for(const palette of Object.keys(ILLUSTRATION_PALETTES) as IllustrationPalette[]){const doc=createIllustration(p.id,palette);validateVector(doc);assert.ok(doc.paths.length>1);assert.match(vectorDocumentSvg(doc),/<path d=/);}});
test('illustration instances are independent and palettes change colors',()=>{const a=createIllustration('factory');const b=createIllustration('factory');a.paths[0].fill='#FFFFFF';assert.notEqual(a.paths[0].fill,b.paths[0].fill);assert.notEqual(b.paths[0].fill,createIllustration('factory','earth').paths[0].fill);});
test('unknown illustration rejected',()=>assert.throws(()=>createIllustration('unknown')));
import {PROCEDURAL_ILLUSTRATIONS,createProceduralIllustration} from './vectorDocument';
test('all procedural configurations validate and vary geometry',()=>{for(const p of PROCEDURAL_ILLUSTRATIONS)for(const palette of Object.keys(ILLUSTRATION_PALETTES) as IllustrationPalette[]){const a=createProceduralIllustration(p.id,2,palette);for(let n=2;n<=8;n++)validateVector(createProceduralIllustration(p.id,n,palette));assert.notEqual(vectorDocumentSvg(a),vectorDocumentSvg(createProceduralIllustration(p.id,8,palette)));assert.deepEqual(createIllustration(p.id,palette),createProceduralIllustration(p.id,4,palette));}});
test('invalid procedural inputs rejected',()=>{for(const n of [0,9,2.5,NaN])assert.throws(()=>createProceduralIllustration('wetland',n));assert.throws(()=>createProceduralIllustration('unknown'));});

test('shared Qwen illustration calls declare loopback for Chrome local-network Allow',async()=>{
  // PulseCut's qwenModel fetches already declare targetAddressSpace;
  // VectorForge's own tags/chat calls to the same shared model must
  // too, or Chrome can block them before the Allow prompt on her
  // machine even with Ollama running and the model pulled.
  const {generateVectorGraphic}=await import('./vectorForge');
  const inits:Record<string,unknown>[]=[];
  const realFetch=globalThis.fetch;
  globalThis.fetch=(async(url:string,init:Record<string,unknown>)=>{
    inits.push(init);
    const body=String(url).endsWith('/api/tags')
      ?{models:[{name:'qwen3:4b',size:2_500_000_000}]}
      :{message:{content:'not a drawing'}};
    return {ok:true,json:async()=>body} as Response;
  }) as typeof fetch;
  try{
    await assert.rejects(
      generateVectorGraphic('a dog','qwen3:4b',new AbortController().signal),
      /did not return a visible, editable drawing/);
  }finally{globalThis.fetch=realFetch;}
  assert.equal(inits.length,3); // tags + drawing attempt + correction retry
  for(const init of inits)assert.equal(init.targetAddressSpace,'loopback');
});
