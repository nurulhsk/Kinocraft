import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_VECTOR_PATHS,generateVectorGraphic,readGeneratedDrawing,vectorSvg,type VectorGraphic,type VectorPath} from './vectorForge';
import {generatedArtworkFootprint,VectorCompositionError} from './vectorComposition';

const p=(name:string,x:number,y:number,size:number,fill:string):VectorPath=>({
 name,closed:true,fill,stroke:'none',width:0,nodes:[{x,y},{x:x+size,y},{x:x+size,y:y+size},{x,y:y+size}],
});
const document=(...paths:VectorPath[]):VectorGraphic=>({title:'Editable vessel',paths});
const full=document(p('Main silhouette',100,180,500,'#773311'),p('Open detail',180,190,90,'#aa6622'));
const tinyWithDecoy=document(p('Tiny visible mark',260,250,2,'#ff7700'),p('Invisible construction',0,0,1000,'none'));

test('visible footprint rejects large invisible construction; visible geometry remains editable as authored',()=>{
 assert.deepEqual(generatedArtworkFootprint(tinyWithDecoy),{minX:260,minY:250,maxX:262,maxY:252});
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(tinyWithDecoy)),(e:unknown)=>e instanceof VectorCompositionError&&e.code==='tiny');
 const accepted=readGeneratedDrawing(JSON.stringify(full));
 assert.deepEqual(accepted.paths.map(path=>path.nodes),full.paths.map(path=>path.nodes));
 assert.match(vectorSvg(accepted),/Main silhouette/);
});
test('real cubic paint counts, not merely anchor distance, and fill-only collinear paths do not count',()=>{
 const curved={...p('Cubic loop',500,500,2,'#11aa33'),nodes:[
  {x:500,y:500,out:[430,280] as [number,number]},{x:502,y:500,in:[650,220] as [number,number]},{x:501,y:502},
 ]};
 assert.equal(readGeneratedDrawing(JSON.stringify(document(curved))).paths[0].name,'Cubic loop');
 const blank={...p('Diagonal construction',10,10,555,'#115577'),nodes:[{x:10,y:10},{x:200,y:200},{x:550,y:550}]};
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(document(blank))),(e:unknown)=>e instanceof VectorCompositionError&&e.code==='blank');
 assert.equal(readGeneratedDrawing(JSON.stringify(document({...blank,closed:false,fill:'none',stroke:'#776611',width:3}))).paths[0].name,'Diagonal construction');
});
test('fully transparent paints and offboard or degenerate clip intersections do not inflate footprint',()=>{
 const invisible={...p('Zero opacity',0,0,1000,'#228833'),appearance:{opacity:0}};
 assert.throws(()=>readGeneratedDrawing(JSON.stringify(document(invisible))),(e:unknown)=>e instanceof VectorCompositionError&&e.code==='blank');
 const clipped={...document(p('Receiver',100,100,700,'#558844'),p('Mask',140,140,2,'none')),clips:[{target:0,source:1,rule:'evenodd' as const}]};
 assert.deepEqual(generatedArtworkFootprint(clipped),{minX:140,minY:140,maxX:142,maxY:142});
});
test('actual local generation request uses hierarchy brief and bounded diagnosis only on its second attempt', async t=>{
 const requests:{url:string;body?:{messages:{role:string;content:string}[];format:{properties:{paths:{maxItems:number}}};stream:boolean}}[]=[];
 const stub=t.mock.method(globalThis,'fetch',async(input:URL|string,init?:RequestInit)=>{
  const url=String(input);
  if(url.endsWith('/api/tags')){
   requests.push({url});return new Response(JSON.stringify({models:[{name:'offline:latest',size:15000000}]}));
  }
  requests.push({url,body:JSON.parse(String(init?.body))});
  return new Response(JSON.stringify({message:{content:JSON.stringify(requests.length===2?tinyWithDecoy:full)}}));
 });
 const prompt='A Bengali জলপাত্র with one handle, no badge.';
 const result=await generateVectorGraphic(prompt,'offline',new AbortController().signal);
 assert.equal(stub.mock.callCount(),3);
 assert.deepEqual(requests.map(r=>r.url),['http://localhost:11434/api/tags','http://localhost:11434/api/chat','http://localhost:11434/api/chat']);
 assert.equal(result.title,full.title);
 const first=requests[1].body!,second=requests[2].body!;
 assert.equal(first.messages[1].content,prompt);assert.equal(second.messages[1].content,prompt);
 assert.match(first.messages[0].content,/large silhouette[\s\S]*negative space/);
 assert.match(first.messages[0].content,/paths back to front/);
 assert.doesNotMatch(first.messages[0].content,/Correction for this retry/);
 assert.match(second.messages[0].content,/Only the visible artwork was too small/);
 assert.equal(first.format.properties.paths.maxItems,MAX_VECTOR_PATHS);assert.equal(second.stream,false);
});
test('bounded revision stays path-local; malformed model content is not echoed to retry', async t=>{
 let system='',first='';
 let calls=0;
 t.mock.method(globalThis,'fetch',async(input:URL|string,init?:RequestInit)=>{
  if(String(input).endsWith('/api/tags'))return new Response(JSON.stringify({models:[{name:'offline:latest',size:15000000}]}));
  const params=JSON.parse(String(init?.body));
  assert.equal(params.format.properties.paths.maxItems,1);
  system=params.messages[0].content;
  if(++calls===1){first=system;return new Response(JSON.stringify({message:{content:'{DO NOT ECHO THIS PRIVATE TEXT'}}));}
  return new Response(JSON.stringify({message:{content:JSON.stringify(document(p('New part',260,250,2,'#ff7700')))}}));
 });
 const result=await generateVectorGraphic('Make only this trim smaller','offline',new AbortController().signal,{graphic:full,index:1});
 assert.equal(result.paths[0],full.paths[0]);assert.equal(result.paths[1].name,full.paths[1].name);
 assert.equal(calls,2);
 assert.match(first,/exactly one path/);assert.doesNotMatch(first,/thumbnail size/);
 assert.match(system,/exactly one valid JSON object/);
 assert.doesNotMatch(system,/DO NOT ECHO/);
});
