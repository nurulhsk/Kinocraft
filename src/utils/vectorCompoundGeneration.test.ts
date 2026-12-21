import assert from 'node:assert/strict';
import test from 'node:test';
import {generateVectorGraphic,readGeneratedDrawing,validateVectorGraphic,vectorSvg} from './vectorForge';

const ring=(x:number,y:number,size:number)=>[{x,y},{x:x+size,y},{x:x+size,y:y+size},{x,y:y+size}];
const stops=[{offset:0,color:'#334455'},{offset:.46,color:'#aaccdd',opacity:.75},{offset:1,color:'#4a7080'}];
const hollow={name:'Editable washer',closed:true,fill:'#537188',stroke:'none',width:0,fillRule:'evenodd',
 nodes:ring(100,100,600),contours:[ring(250,250,300)],gradient:{kind:'linear',angle:32,stops}};
const radial={kind:'radial',centerX:28,centerY:37,radius:65,stops};
const art=(path:unknown=hollow)=>({title:'Washer with a real opening',paths:[path]});
const models=()=>Response.json({models:[{name:'offline:latest',size:20000000}]});
const answer=(drawable:unknown)=>Response.json({message:{content:JSON.stringify(drawable)}});

test('actual local request supports editable cutouts and linear gradient stops',async t=>{
 const posts:any[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return models();
  posts.push(JSON.parse(String(init?.body)));return answer(art());
 });
 const doc=await generateVectorGraphic('Draw a gradient washer with a transparent hole','offline',new AbortController().signal);
 const [{format,messages}]=posts;
 assert.equal(posts.length,1);
 const {properties}=format.properties.paths.items;
 assert.equal(properties.contours.maxItems,7);assert.equal(properties.contours.items.minItems,3);
 assert.equal(properties.gradient.anyOf[1].properties.stops.maxItems,12);
 assert.match(messages[0].content,/each inner loop in the contours array/);
 assert.match(messages[0].content,/do not simulate transparency/);
 assert.equal(doc.paths.length,1);assert.equal(doc.paths[0].contours?.[0].length,4);
 const svg=vectorSvg(doc);
 assert.match(svg,/M 100 100 .* Z M 250 250 .* Z/);
 assert.match(svg,/fill-rule="evenodd"/);
 assert.match(svg,/<stop offset="0.46" stop-color="#aaccdd" stop-opacity="0.75"/);
});

test('generated compound paths still go through native contour budget and topology checks',()=>{
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(art({...hollow,closed:false}))),/invalid vector geometry/);
 const nodes=[...Array(12)].flatMap(()=>ring(100,100,60));
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(art({...hollow,contours:Array(5).fill(nodes)}))),/invalid vector geometry/);
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(art({...hollow,gradient:{...hollow.gradient,stops:Array(13).fill(stops[0])}}))),/invalid vector geometry/);
});

test('radial structured output uses native editable stops and rejects an out of range radius',async t=>{
 const sent:any[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return models();
  sent.push(JSON.parse(String(init?.body)));
  return answer(art({...hollow,gradient:{...radial,radius:sent.length===1?201:65}}));
 });
 const result=await generateVectorGraphic('Give the cap a localized highlight','offline',new AbortController().signal);
 assert.equal(sent.length,2);
 const alternatives=sent[0].format.properties.paths.items.properties.gradient.anyOf;
 assert.equal(alternatives.length,3);
 assert.deepEqual(alternatives[2].required,['kind','centerX','centerY','radius','stops']);
 assert.equal(alternatives[2].properties.radius.maximum,200);
 assert.match(sent[0].messages[0].content,/radial gradient/);
 assert.match(sent[1].messages[0].content,/previous response had invalid vector geometry or paint in path 1/);
 assert.deepEqual(result.paths[0].gradient,radial);
 assert.match(vectorSvg(result),/<radialGradient[^>]*cx="28%" cy="37%" r="65%"/);
});

test('selected-path revision cannot add a compound even if the provider ignores its single-part schema',async t=>{
 const original=validateVectorGraphic(art({...hollow,contours:undefined,gradient:undefined}));
 const before=vectorSvg(original);const posts:any[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init?:RequestInit)=>{
  if(url.endsWith('/api/tags'))return models();
  posts.push(JSON.parse(String(init?.body)));return answer(art());
 });
 await assert.rejects(generateVectorGraphic('Make this path smoother','offline',new AbortController().signal,{graphic:original,index:0}),
  /did not return a visible, editable drawing/);
 assert.equal(posts.length,2);
 for(const post of posts){
  assert.equal(post.format.properties.paths.maxItems,1);
  assert.equal(post.format.properties.paths.items.properties.contours,undefined);
  assert.match(post.messages[0].content,/do not add contours/);
 }
 assert.equal(vectorSvg(original),before);
});
