import test from 'node:test';
import assert from 'node:assert/strict';
import {executePulsePlan} from './pulseExecution';
import {prepareVisualEngineReviews,applyVisualEngineReview} from './visualEngineLocalReview';
import type {Scene,LibraryAsset,AspectRatio} from '../types/studio';
import type {LocalSceneDirection} from './localDirector';
import {approvedStructuredRoutes} from './pulseApprovedRoute';
const scene=(id:string,caption:string):Scene=>({id,title:id,caption,duration:5,captionWindow:{startSec:.1,endSec:4.9},backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[]});
const asset=(id:string,name:string,kind?:NonNullable<LibraryAsset['elementTemplate']['graphicKind']>):LibraryAsset=>({id,name,category:'Visuals',industry:'Education',tags:[name],description:'',elementTemplate:{type:kind?'animated-graphic':'pattern-visual',graphicKind:kind,patternKind:kind?undefined:'wave-mesh',label:name,width:40,height:30,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0}});
const catalog=[asset('fallback','Abstract'),asset('compare','Proportional bars','dm-compare'),asset('geo','Country spotlight','gm-highlight'),asset('rural','Rural settlement','sb-village')];
function actual(original:Scene,assets:LibraryAsset[]=catalog,aspectRatio:AspectRatio='16:9',direction?:LocalSceneDirection[]){
 const r=executePulsePlan([[original],assets,[],[],aspectRatio],false,direction);
 const final=r.scenes[0],input={originalScene:original,sceneIndex:0,assets,aspectRatio,appliedLog:r.appliedLog};
 return {final,input,requests:prepareVisualEngineReviews(final,input),r};
}
function apply(a:ReturnType<typeof actual>,req:ReturnType<typeof prepareVisualEngineReviews>[number],correction:unknown){
 return applyVisualEngineReview(a.final,req,{engine:req.engine,requestId:req.requestId,sceneId:req.sceneId,correction},a.input);
}
test('Qwen correction changes the actual approved routed DataMotion reveal, never literal data',()=>{
 const a=actual(scene('data','Solar: 40% versus Wind: 60%'));
 const req=a.requests.find(r=>r.engine==='evidence')!;
 assert.ok(req,JSON.stringify(a.final.elements.map(e=>({label:e.label,hidden:e.hidden,type:e.type}))));
 const data=a.final.elements.find(e=>e.dataMotion&&!e.hidden)!;
 assert.ok(data);assert.ok(!a.final.elements.some(e=>!e.hidden&&e.fullBleed));
 const changed=apply(a,req,{duration:1.25});
 assert.equal(changed.applied,true,changed.reason);const next=changed.scene.elements.find(e=>e.id===data.id)!;
 assert.equal(next.dataMotion?.duration,1.25);assert.equal(next.dataMotion?.csv,'label,value\nSolar,40\nWind,60');assert.equal(next.dataMotion?.unit,'%');
 assert.equal(apply(a,req,{duration:1.25,csv:'label,value\nSolar,99'}).scene,a.final);
 assert.equal(apply(a,req,{duration:100}).scene,a.final);
});
test('Qwen correction changes actual routed GeoMotion timing and keeps countries',()=>{
 const a=actual(scene('geo','Map of India and Japan'));
 const req=a.requests.find(r=>r.engine==='evidence')!;
 assert.ok(req,JSON.stringify(a.r.appliedLog));
 const changed=apply(a,req,{simultaneous:false,duration:1.5});
 assert.equal(changed.applied,true,changed.reason);const geo=changed.scene.elements.find(e=>e.geoMotion&&!e.hidden)!;
 assert.ok(geo);
 assert.equal(geo.geoMotion?.csv,'country\nIndia\nJapan');assert.equal(geo.geoMotion?.simultaneous,false);assert.equal(geo.geoMotion?.duration,1.5);
 assert.equal(apply(a,req,{duration:1.5,simultaneous:false,countries:['France']}).scene,a.final);
});
test('actual D3 renderer re-renders SVG using same literal figure data and dimensions',()=>{
 const a=actual(scene('d3','Sales grew from 10 million to 2 billion.'),[catalog[0]],'9:16');
 const req=a.requests.find(r=>(r.context as {kind:string}).kind==='d3-bar')!;
 assert.ok(req,JSON.stringify(a.r.appliedLog));
 const {accent}=req.allowedActions as {accent:string[]};const baseline=(req.context as {accent:string}).accent;
 const choice=accent.find(c=>c!==baseline)!;
 const changed=apply(a,req,{accent:choice});assert.equal(changed.applied,true,changed.reason);
 const old=a.final.elements.find(e=>e.label.startsWith('D3 data'))!,next=changed.scene.elements.find(e=>e.id===old.id)!;
 const svg=decodeURIComponent(next.imageUrl!.split(',')[1]);assert.match(svg,/viewBox="0 0 720 1280"/);assert.match(svg,/>10 million<\/text>/);assert.match(svg,/>2 billion<\/text>/);
 assert.notEqual(old.imageUrl,next.imageUrl);
 const widths=(xml:string)=>[...xml.matchAll(/<rect x="[^"]+" y="[^"]+" width="([^"]+)" height="[^"]+"/g)].map(m=>Number(m[1]));
 const before=widths(decodeURIComponent(old.imageUrl!.split(',')[1])),after=widths(svg);
 assert.equal(before.length,2);assert.deepEqual(after,before);assert.ok(Math.abs(after[0]/after[1]-.005)<1e-10);

 assert.equal(apply(a,req,{accent:'#ff0000',rows:[{value:99}]}).scene,a.final);
});
test('actual modular Scene Template output keeps all authored parts and changes one real animation parameter',()=>{
 const a=actual(scene('setting','A schematic rural settlement'));
 const req=a.requests.find(r=>(r.context as {kind:string}).kind==='modular-setting')!;
 assert.ok(req,JSON.stringify(a.final.elements.map(e=>({label:e.label,hidden:e.hidden,type:e.type}))));
 const old=a.final.elements.find(e=>e.sceneParts&&!e.hidden)!;
 assert.ok(old);
 const partId=(req.allowedActions as {partId:string[]}).partId[0];
 const changed=apply(a,req,{partId,speed:.7});
 assert.equal(changed.applied,true,changed.reason);const next=changed.scene.elements.find(e=>e.id===old.id)!;
 assert.deepEqual(next.sceneParts,old.sceneParts!.map(p=>p.id===partId?{...p,speed:.7}:p));
 assert.equal(apply(a,req,{partId:'invented',speed:1}).scene,a.final);
});
test('AssetVault exact relevant approved alternative modifies real generated icon, preserves geometry and originals',()=>{
 const icon=(id:string,name:string,icon:string):LibraryAsset=>({...asset(id,name),elementTemplate:{...asset(id,name).elementTemplate,type:'vector-icon',lucideIconName:icon,patternKind:undefined}});
 const assets=[icon('a','Sundial','Clock'),icon('b','Sundial','Clock4'),icon('c','Factory','Factory')];
 const direction:LocalSceneDirection[]=[{index:0,meaning:'Sundial',emotion:'calm',intention:'statement',subject:'Sundial',action:'',secondary:'',relation:'',setting:'',style:'typographic',camera:'locked',engines:{vector:null,template:{layout:'typographic'},asset:{icon:'Clock'},renderer:{kind:'typographic',reason:'literal asset'}}}];
 const a=actual(scene('asset','Sundial'),assets,'16:9',direction);
 const req=a.requests.find(r=>r.engine==='asset-vault')!;
 assert.ok(req,JSON.stringify(a.final.elements.map(e=>({label:e.label,hidden:e.hidden,type:e.type}))));
 const alternatives=(req.allowedActions as {assetId:string[]}).assetId;
 const changed=apply(a,req,{assetId:alternatives[0]});
 assert.equal(changed.applied,true,changed.reason);
 const old=a.final.elements.find(e=>e.label==='AssetVault · Sundial')!,next=changed.scene.elements.find(e=>e.id===old.id)!;
 assert.notEqual(next.lucideIconName,old.lucideIconName);
 assert.deepEqual([next.x,next.y,next.width,next.height,next.clipWindow],[old.x,old.y,old.width,old.height,old.clipWindow]);
 assert.equal(apply(a,req,{assetId:'c'}).scene,a.final);
 const userPhoto={...old,id:'user-photo',type:'image' as const,imageUrl:'data:image/png;base64,AAAA'};
 const original={...a.input.originalScene,elements:[userPhoto]};
 assert.equal(prepareVisualEngineReviews({...a.final,elements:[userPhoto,...a.final.elements]},{...a.input,originalScene:original}).filter(r=>r.engine==='asset-vault').length,0);
});
test('mismatched, stale, or user-owned corrections cannot modify actual output',()=>{
 const original=scene('data','Solar: 40% versus Wind: 60%'),a=actual(original);
 const req=a.requests[0]!;
 assert.equal(applyVisualEngineReview(a.final,req,{requestId:'wrong',engine:req.engine,sceneId:a.final.id,correction:{duration:1}},a.input).scene,a.final);
 const modified={...a.final,caption:'Unrelated narration'};
 assert.equal(applyVisualEngineReview(modified,req,{requestId:req.requestId,engine:req.engine,sceneId:a.final.id,correction:{duration:1}},a.input).scene,modified);
 const ownedByUser={...a.input,originalScene:{...original,elements:a.final.elements}};
 assert.equal(prepareVisualEngineReviews(a.final,ownedByUser).length,0);
});
test('actual selected Three.js renderer produces visible nonempty portrait geometry, not a dependency-only claim',()=>{
 const a=actual(scene('three','The planet Mars rotates in orbit.'),[catalog[0]],'9:16');
 const layer=a.final.elements.find(e=>!e.hidden&&e.label==='Three.js 3D / depth scene')!;
 assert.ok(layer,JSON.stringify(a.r.appliedLog));
 assert.equal(layer.type,'image');assert.equal(layer.diagram,true);assert.equal(layer.fullBleed,true);
 assert.ok(layer.imageUrl?.startsWith('data:image/svg+xml;utf8,'));
 const svg=decodeURIComponent(layer.imageUrl!.split(',')[1]);
 assert.match(svg,/viewBox="0 0 720 1280"/);assert.ok((svg.match(/<polygon/g)??[]).length>100);
 assert.doesNotMatch(svg,/NaN|Infinity/);assert.equal(layer.vectorForge,undefined);assert.equal(layer.vectorGraphic,undefined);
 assert.ok(a.r.appliedLog.some(s=>s.includes('renderer three3d')));
});

test('route ownership rejects forged labels, changed literal data and absent approved assets',()=>{
 const original=scene('protected','Solar: 40% versus Wind: 60%'),a=actual(original);
 const active=a.final.elements.find(e=>!e.hidden&&e.dataMotion)!;
 assert.equal(approvedStructuredRoutes(a.final,original.caption,catalog).has(active.id),true);
 const tampered={...a.final,elements:a.final.elements.map(e=>e.id===active.id?{...e,dataMotion:{...e.dataMotion!,csv:'label,value\nSolar,90\nWind,10'}}:e)};
 assert.equal(approvedStructuredRoutes(tampered,original.caption,catalog).size,0);
 assert.equal(approvedStructuredRoutes(a.final,original.caption,[]).size,0);
 const forged={...a.final,elements:a.final.elements.map(e=>e.id===active.id?{...e,id:'user-owned'}:e)};
 assert.equal(approvedStructuredRoutes(forged,original.caption,catalog).size,0);
});
test('actual approved geographic data keeps all narrated country values during Qwen correction',()=>{
 const a=actual(scene('geodata','Country data: India: 40%, Japan: 60%'),[...catalog,asset('geo-data','Country data comparison','gm-choropleth')]);
 const req=a.requests.find(r=>(r.context as {kind:string}).kind==='geo-choropleth')!;
 assert.ok(req,JSON.stringify(a.r.appliedLog));
 const changed=apply(a,req,{duration:1.25});assert.equal(changed.applied,true,changed.reason);
 const geo=changed.scene.elements.find(e=>!e.hidden&&e.geoMotion)!;
 assert.equal(geo.geoMotion?.csv,'country,value\nIndia,40\nJapan,60');assert.equal(geo.geoMotion?.unit,'%');assert.equal(geo.geoMotion?.duration,1.25);
 assert.equal(apply(a,req,{duration:1.25,csv:'country,value\nIndia,90'}).scene,a.final);
});
