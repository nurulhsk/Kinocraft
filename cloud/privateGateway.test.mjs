import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createPrivateGateway} from './privateGateway.mjs';
const password='test_only_not_a_real_password_1234567890',publicOrigin='https://editor.example.com';
const auth='Basic '+Buffer.from('kinocraft:'+password).toString('base64');
test('gateway rejects missing secrets and non-HTTPS origin',()=>{
 assert.throws(()=>createPrivateGateway({publicOrigin,password:'short',upstreamPort:3001}));
 assert.throws(()=>createPrivateGateway({publicOrigin:'http://editor.example.com',password,upstreamPort:3001}));
 assert.throws(()=>createPrivateGateway({publicOrigin:'https://',password,upstreamPort:3001}),/configure the hosting domain/);
});
test('gateway authenticates, protects origin, rewrites only to loopback, streams bytes',async()=>{
 const seen=[];
 const upstream=http.createServer((req,res)=>{seen.push({url:req.url,headers:req.headers});if(req.url==='/api/health'){res.end('ok');return;}res.setHeader('content-type','application/octet-stream');req.pipe(res);});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const port=upstream.address().port;
 const gateway=createPrivateGateway({publicOrigin,password,upstreamPort:port});
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
 const request=(path,headers={},method='GET',body)=>new Promise((resolve,reject)=>{
  const r=http.request({hostname:'127.0.0.1',port:gateway.address().port,path,method,headers:{host:'editor.example.com',...headers}},res=>{const data=[];res.on('data',c=>data.push(c));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(data),headers:res.headers}));});r.on('error',reject);r.end(body);
 });
 try{
  assert.equal((await request('/healthz')).status,200);
  assert.equal((await request('/')).status,401);
  assert.equal((await request('/api/offline-export',{authorization:auth},'POST')).status,403);
  assert.equal((await request('/api/offline-export',{authorization:auth,origin:'https://evil.example'},'POST')).status,403);
  assert.equal((await request('/api/offline-export',{authorization:auth,'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await request('/',{authorization:auth,host:'evil.example'})).status,403);
  const bytes=Buffer.alloc(1024*1024,42);
  const result=await request('/api/offline-export/id/audio',{authorization:auth,origin:publicOrigin,'x-export-token':'test-token','content-type':'application/octet-stream','content-length':bytes.length},'PUT',bytes);
  assert.equal(result.status,200);assert.deepEqual(result.body,bytes);
  const last=seen.at(-1);assert.equal(last.headers.host,'127.0.0.1:'+port);assert.equal(last.headers.origin,'http://127.0.0.1:'+port);assert.equal(last.headers.authorization,undefined);assert.equal(last.headers['x-export-token'],'test-token');assert.equal(result.headers['cache-control'],'no-store');
 }finally{gateway.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>gateway.close(r)),new Promise(r=>upstream.close(r))]);}
});
