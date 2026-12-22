import http from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';

const digest=value=>createHash('sha256').update(value).digest();
const hop=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','proxy-connection']);
function cleanHeaders(headers){
 const blocked=new Set([...hop,...String(headers.connection??'').toLowerCase().split(',').map(x=>x.trim())]);
 return Object.fromEntries(Object.entries(headers).filter(([key])=>!blocked.has(key.toLowerCase())));
}
export function createPrivateGateway({publicOrigin,password,upstreamPort,username='kinocraft'}){
 let origin;
 try{origin=new URL(publicOrigin);}catch{throw Error('KINOCRAFT_CLOUD_ORIGIN must be the exact HTTPS origin; configure the hosting domain before starting the gateway');}
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('KINOCRAFT_CLOUD_ORIGIN must be an HTTPS origin without a path');
 if(typeof password!=='string'||password.length<32||password.length>256||!/^[-_A-Za-z0-9]+$/.test(password))throw Error('Set a random 32+ character URL-safe KINOCRAFT_CLOUD_PASSWORD');
 if(!Number.isInteger(upstreamPort)||upstreamPort<1||upstreamPort>65535)throw Error('Invalid upstream port');
 const expected=digest('Basic '+Buffer.from(username+':'+password).toString('base64'));
 const localHost='127.0.0.1:'+upstreamPort;
 const localOrigin='http://'+localHost;
 const gateway=http.createServer((req,res)=>{
  const reply=(code,message)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(message);};
  // Only a minimal readiness signal is public; the editor and all real APIs require authentication.
  if(req.method==='GET'&&req.url==='/healthz'){
   const probe=http.get({hostname:'127.0.0.1',port:upstreamPort,path:'/api/health',headers:{host:localHost}},up=>{up.resume();reply(up.statusCode===200?200:503,up.statusCode===200?'ready':'not ready');});
   probe.setTimeout(2000,()=>probe.destroy());probe.on('error',()=>{if(!res.headersSent)reply(503,'not ready');});return;
  }
  if(req.headers.host!==origin.host)return reply(403,'Host not allowed');
  if(!['GET','HEAD','POST','PUT','DELETE','PATCH'].includes(req.method??'')||!req.url?.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\'))return reply(400,'Invalid request');
  const safe=req.method==='GET'||req.method==='HEAD';
  const requestOrigin=req.headers.origin;
  // Browser mutations must carry the configured public origin; do not trust forwarded headers.
  if((requestOrigin!==undefined&&requestOrigin!==origin.origin)||(!safe&&requestOrigin!==origin.origin))return reply(403,'Origin not allowed');
  if(req.headers['sec-fetch-site']==='cross-site'&&(!safe||req.url.startsWith('/api')))return reply(403,'Cross-site request denied');
  if(!timingSafeEqual(expected,digest(String(req.headers.authorization??'')))){
   res.setHeader('WWW-Authenticate','Basic realm="Kinocraft private editor", charset="UTF-8"');return reply(401,'Authentication required');
  }
  const headers=cleanHeaders(req.headers);
  for(const key of Object.keys(headers))if(key==='authorization'||key==='cookie'||key==='forwarded'||key.startsWith('x-forwarded-')||key==='sec-fetch-site')delete headers[key];
  headers.host=localHost;
  if(requestOrigin)headers.origin=localOrigin;
  // Fixed loopback upstream, streaming both directions; existing per-route limits remain in force.
  const upstream=http.request({hostname:'127.0.0.1',port:upstreamPort,path:req.url,method:req.method,headers},up=>{
   const outgoing=cleanHeaders(up.headers);
   delete outgoing['set-cookie'];
   outgoing['cache-control']='no-store';
   outgoing['x-content-type-options']='nosniff';
   outgoing['referrer-policy']='no-referrer';
   outgoing['x-frame-options']='DENY';
   res.writeHead(up.statusCode??502,outgoing);
   up.on('error',()=>res.destroy());up.pipe(res);
  });
  upstream.setTimeout(15*60*1000,()=>upstream.destroy());
  upstream.on('error',()=>{if(!res.headersSent)reply(502,'Rendering editor unavailable');else res.destroy();});
  req.on('aborted',()=>upstream.destroy());req.on('error',()=>upstream.destroy());
  res.on('close',()=>{if(!res.writableFinished)upstream.destroy();});
  req.pipe(upstream);
 });
 gateway.on('upgrade',(_req,socket)=>socket.destroy());
 gateway.on('connect',(_req,socket)=>socket.destroy());
 gateway.requestTimeout=300000;
 gateway.headersTimeout=15000;
 gateway.maxHeadersCount=80;
 return gateway;
}
