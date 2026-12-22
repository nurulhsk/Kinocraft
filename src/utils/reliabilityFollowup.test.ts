import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { localAiGuard } from '../../localAiGuard';
import { createManagedMediaUrl, protectDraftMedia, releaseUnusedProjectUrls, missingMediaReferences } from './projectStore';
import { exportJsonRequest } from './exportRequest';
import type { VideoProject } from '../types/studio';

test('UTF-8 stream encoding preserves Bengali, Hindi, and emoji across single-byte chunks',async()=>{
 const text=JSON.stringify({text:'বাংলা हिन्दी 🌱'});const stream=Readable.from([...Buffer.from(text)].map(b=>Buffer.from([b])));stream.setEncoding('utf8');let received='';for await(const chunk of stream)received+=chunk;assert.equal(received,text);
});
test('snapshot validation detects missing references including absent metadata keys',()=>{
 assert.deepEqual(missingMediaReferences([{a:'blob:present',b:'blob:missing',nested:{c:'blob:missing'}}],new Set(['blob:present']),['blob:listed']),['blob:listed','blob:missing']);
 assert.deepEqual(missingMediaReferences([{a:'blob:present',b:'/static/image.png'}],new Set(['blob:present'])),[]);
});
test('managed media cleanup protects draft, project and history references',async()=>{
 const draft=createManagedMediaUrl(new Blob(['draft'])),project=createManagedMediaUrl(new Blob(['project'])),history=createManagedMediaUrl(new Blob(['history'])),unused=createManagedMediaUrl(new Blob(['unused']));
 const unprotect=protectDraftMedia(()=>[draft]);
 const p=[{imageUrl:project}] as unknown as VideoProject[],h=[{imageUrl:history}] as unknown as VideoProject[];
 try{releaseUnusedProjectUrls(p,h);for(const url of [draft,project,history])assert.equal((await fetch(url)).ok,true);await assert.rejects(fetch(unused));unprotect();releaseUnusedProjectUrls([],[]);for(const url of [draft,project,history])await assert.rejects(fetch(url));}finally{unprotect();releaseUnusedProjectUrls([],[]);}
});
function mockRequest(peer='127.0.0.1',headers:Record<string,string>={host:'localhost:3000',origin:'http://localhost:3000','x-kinocraft-local':'1'}){
 return {socket:{remoteAddress:peer},get:(name:string)=>headers[name.toLowerCase()]} as any;
}
function mockResponse(){const response=new EventEmitter() as any;response.code=200;response.status=(n:number)=>{response.code=n;return response;};response.json=()=>{};return response;}
test('AI guard blocks remote, cross-origin and missing-header requests',()=>{
 const guard=localAiGuard();for(const req of [mockRequest('192.168.1.1'),mockRequest('127.0.0.1',{host:'localhost:3000',origin:'http://evil.invalid','x-kinocraft-local':'1'}),mockRequest('127.0.0.1',{host:'localhost:3000'}),mockRequest('127.0.0.1',{host:'evil.invalid','x-kinocraft-local':'1'})]){const res=mockResponse();guard(req,res,()=>assert.fail('unexpected access'));assert.equal(res.code,403);}
});
test('AI guard allows legitimate requests, limits concurrency, releases only once',()=>{
 const guard=localAiGuard(),req=mockRequest();let passed=0;const next=()=>{passed++;};const a=mockResponse(),b=mockResponse(),c=mockResponse(),d=mockResponse();guard(req,a,next);guard(req,b,next);guard(req,c,next);assert.equal(c.code,429);a.emit('finish');a.emit('close');guard(req,d,next);assert.equal(passed,3);const e=mockResponse();guard(req,e,next);assert.equal(e.code,429);b.emit('finish');d.emit('close');
});
test('AI guard limits burst of completed requests',()=>{const guard=localAiGuard(),req=mockRequest();let passed=0;for(let i=0;i<61;i++){const res=mockResponse();guard(req,res,()=>passed++);res.emit('finish');if(i===60)assert.equal(res.code,429);}assert.equal(passed,60);});
test('export request times out stalled operations and preserves user cancellation',async()=>{
 const original=globalThis.fetch;globalThis.fetch=(_url,init)=>new Promise((_resolve,reject)=>{const signal=init?.signal;if(signal?.aborted)reject(signal.reason);else signal?.addEventListener('abort',()=>reject(signal.reason),{once:true});});
 const keepAlive=setInterval(()=>{},1000);try{await assert.rejects(exportJsonRequest('/test',{},undefined,10),/timed out/);const controller=new AbortController();const pending=exportJsonRequest('/test',{},controller.signal,500);controller.abort();await assert.rejects(pending,{name:'AbortError'});}finally{clearInterval(keepAlive);globalThis.fetch=original;}
});
test('export request handles only a small JSON completion receipt',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({size:1000000000,downloadUrl:'/api/offline-export/test/download'}),{headers:{'Content-Type':'application/json'}});try{assert.deepEqual(await exportJsonRequest('/test/finish'),{size:1000000000,downloadUrl:'/api/offline-export/test/download'});}finally{globalThis.fetch=original;}
});
