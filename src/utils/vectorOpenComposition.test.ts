import test from 'node:test';
import assert from 'node:assert/strict';
import {planOpenVectorComposition,critiqueOpenVectorDirection} from './vectorOpenComposition';
import {planVectorPrompt,generateOfflineVectorFromPrompt} from './vectorPromptPlanner';
import {vectorSvg} from './vectorForge';
import {diagramImagePlacement,drawDiagramImage} from './diagramImagePlacement';
import {critiqueVectorForgeBrain,vectorForgeBrainSubject} from './vectorForgeBrain';
import {planEnvironmentalScene,critiqueEnvironmentalScene,environmentalSceneElements} from './vectorEnvironmentalScene';
import {directPulseVectorGraphic,directPulseVectorScene,pulseVectorSceneElements,pulseVectorForgeElements} from './pulseVectorForgeProducer';
const examples=[
'A river laboratory composed of a teal vessel named core; two gold panels named wings on either side of core; blue dome above core',
'A botanical chronometer composed of a gold ring named rim; blue disc inside rim; two coral petals named ornaments on either side of rim',
'A kinetic conservatory composed of a navy terrace named base; mint dome above base; gold spire above dome; teal ribbon below base',
];
for(const p of examples)test('novel structural composition '+p.split(' composed')[0],()=>{
 const outcome=planOpenVectorComposition(p);
 if(!outcome.ok)throw Error(outcome.reason);
 assert.equal(outcome.ok,true);
 assert.deepEqual(critiqueOpenVectorDirection(outcome.blueprint,outcome.direction),[]);
 if(p.includes('disc inside rim')){const disc=outcome.blueprint.parts.find(x=>x.form==='disc')!;assert.equal(disc.relation,'inside');assert.equal(disc.count,1);}
 if(p.includes('two gold panels')){const panel=outcome.blueprint.parts.find(x=>x.form==='panel')!;assert.equal(panel.relation,'either-side');assert.equal(panel.count,2);}
 const doc=generateOfflineVectorFromPrompt(p);
 assert.equal(doc.graphic.title,outcome.blueprint.title);
 assert.ok(doc.graphic.paths.length>=15);
 assert.equal(new Set(doc.graphic.paths.map(x=>x.pathId)).size,doc.graphic.paths.length);
 assert.ok((doc.graphic.groups?.length??0)>=3);
 const production=directPulseVectorGraphic({caption:p,durationSec:5});
 assert.ok(production);
 assert.equal(production.manifest.length,outcome.direction.parts?.length);
 const native=pulseVectorForgeElements(production,{x:5,y:5,width:90,height:90},'novel',0);
 assert.equal(native.length,outcome.direction.parts?.length);
 assert.ok(native.every(x=>x.vectorGraphic&&x.imageUrl?.startsWith('data:image/svg+xml')));
});
test('bad open structural instruction abstains instead of silently choosing a known part',()=>{
 const p='A mysterious device composed of a blue dome; an unknown form above dome';
 assert.equal(planOpenVectorComposition(p).ok,false);
 assert.throws(()=>planVectorPrompt(p));
 assert.equal(directPulseVectorGraphic({caption:p,durationSec:4}),null);
 assert.equal(directPulseVectorScene({caption:p,durationSec:4}),null);
});
test('independent critic rejects hidden or absent requested geometry',()=>{
 const result=planOpenVectorComposition(examples[0]);
 assert.ok(result.ok);
 const direction=structuredClone(result.direction);
 const path=direction.commands.find(c=>c.kind==='path');
 assert.ok(path?.kind==='path');
 path.path.appearance={opacity:0};
 assert.ok(critiqueOpenVectorDirection(result.blueprint,direction).some(x=>/Invisible/i.test(x)));
 const empty={version:1 as const,title:'empty',commands:Array.from({length:7},(_,i)=>({kind:'path' as const,path:{name:'invisible '+i,nodes:[{x:500,y:880},{x:500,y:880}],closed:false,fill:'none',stroke:'none',width:0}}))};
 assert.equal(critiqueVectorForgeBrain(empty).ok,false);
});
const village='A village landscape: two houses, three trees, green land, a river and a canal at sunset';
test('native producer composes each named environmental object into separate editable scene layers',()=>{
 const direct=planEnvironmentalScene(village);
 assert.ok(direct);
 assert.deepEqual(direct.issues,[]);
 assert.deepEqual(direct.expected,{land:1,river:1,canal:1,house:2,tree:3,sky:1});
 const scene=directPulseVectorScene({caption:village,durationSec:6});
 assert.ok(scene?.environment);
 const native=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},'scene',0);
 assert.equal(native.length,9);
 assert.equal(new Set(native.map(x=>x.id)).size,9);
 // The PulseCut adapter's generated fill layers deliberately opt out of
 // SVG viewport letterboxing; ordinary environmental/manual export does not.
 for(const e of native){
  assert.ok(e.vectorGraphic&&e.vectorGraphic.paths.every(p=>p.pathId));
  const original=vectorSvg(e.vectorGraphic);
  const expected=e.diagramFit==='fill'?original.replace(/^<svg(?=\s)/u,'<svg preserveAspectRatio="none"'):original;
  assert.equal(e.imageUrl,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(expected));
 }
 const core=environmentalSceneElements(direct,{x:0,y:0,width:100,height:100},'ordinary',0);
 assert.ok(core.every(e=>e.vectorGraphic&&e.imageUrl===('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(vectorSvg(e.vectorGraphic)))));
 const prior=structuredClone(native);
 const moved=structuredClone(native);
 const house=moved.find(e=>/house \/ 1$/.test(e.label))!;
 house.width*=1.2;house.height*=1.2;house.x-=2;
 assert.equal(moved.filter((e,i)=>JSON.stringify(e)!==JSON.stringify(prior[i])).length,1);
 const hidden=structuredClone(direct);const asset=hidden.assets.find(a=>a.kind==='tree')!;
 for(const p of asset.graphic.paths)p.appearance={opacity:0};
 assert.ok(critiqueEnvironmentalScene(hidden).length>0);
 assert.throws(()=>environmentalSceneElements(hidden,{x:0,y:0,width:100,height:100},'scene',0));
});
test('explicit counts cannot silently take a preceding noun count or drop excess objects',()=>{
 const multi=planEnvironmentalScene('A rural village: দুই বাড়ি, ৩ গাছ, নদী ও জমি');
 assert.ok(multi);assert.equal(multi.expected.house,2);assert.equal(multi.expected.tree,3);assert.equal(multi.expected.river,1);
 const excess=planEnvironmentalScene('A village with 7 houses, two trees and a river');
 assert.ok(excess?.issues.length);assert.equal(excess.expected.house,7);
});
test('ordinary legacy catalog subject remains available',()=>{
 const legacy=generateOfflineVectorFromPrompt('A happy dog with a red collar');
 assert.ok(legacy.graphic.paths.length>=7);
 // Exact old planner already rejected this structural ambiguity. Don't replace it with a stock drawing.
 assert.throws(()=>generateOfflineVectorFromPrompt('A camera made of metal'),/Unsupported prompt detail/);
});

test('environmental scene keeps the narratively requested farmer as independent editable foreground',()=>{
 const scene=directPulseVectorScene({caption:'A farmer in a village landscape beside a river, house, land and tree',durationSec:6});
 assert.ok(scene?.environment);
 const native=pulseVectorSceneElements(scene,{x:0,y:0,width:100,height:100},'farmer-scene',0);
 assert.equal(native.filter(e=>/Vector Forge \/ Environment|Vector Forge \/ Background \/ Sky/.test(e.label)).length,5);
 assert.ok(native.some(e=>e.label==='Vector Forge / Head'));
 assert.ok(native.some(e=>e.label==='Vector Forge / Torso'));
 assert.ok(native.every(e=>e.vectorGraphic&&e.imageUrl?.startsWith('data:image/svg+xml')));
});

test('a single ring around a target is concentric and has a true surrounding opening',()=>{
 const result=planOpenVectorComposition('A watchful resonator with a blue disc named core; gold ring around core');
 assert.ok(result.ok);
 const ring=result.blueprint.parts.find(x=>x.form==='ring')!;
 assert.equal(ring.relation,'around');assert.equal(ring.count,1);
 assert.deepEqual(critiqueOpenVectorDirection(result.blueprint,result.direction),[]);
 const gfx=generateOfflineVectorFromPrompt('A watchful resonator with a blue disc named core; gold ring around core');
 assert.ok(gfx.graphic.paths.some(p=>p.fillRule==='evenodd'&&p.contours?.length));
});
test('original blueprint palette and individual identity are independently validated',()=>{
 const result=planOpenVectorComposition(examples[1]);assert.ok(result.ok);
 const change=structuredClone(result.direction);for(const cmd of change.commands)if(cmd.kind==='path'&&cmd.path.pathId?.startsWith('part-2-')){if(cmd.path.fill!=='none')cmd.path.fill='#000000';if(cmd.path.stroke!=='none')cmd.path.stroke='#000000';}
 assert.ok(critiqueOpenVectorDirection(result.blueprint,change).some(x=>/Requested part colour/.test(x)));
 const missing={...result.direction,parts:result.direction.parts?.map((p,i)=>i===1?{...p,id:'other-id'}:p)};
 assert.ok(critiqueOpenVectorDirection(result.blueprint,missing).some(x=>/Missing independent identity/.test(x)));
});
test('Bengali and Hindi structural counts and named relationships retain editable instances',()=>{
 const bn=planOpenVectorComposition('একটি নতুন যন্ত্র দিয়ে তৈরি নীল পাত্র নামে কেন্দ্র; ২ লাল প্যানেল নামে ডানা দুই পাশে কেন্দ্র; সোনালি গম্বুজ উপরে কেন্দ্র');
 assert.ok(bn.ok,JSON.stringify(bn));assert.equal(bn.blueprint.parts[1].count,2);assert.equal(bn.blueprint.parts[1].target,bn.blueprint.parts[0].id);
 const hi=planOpenVectorComposition('नया उपकरण से बना नीला पात्र नामक केंद्र; २ लाल पैनल नामक पंख दोनों ओर केंद्र; सुनहरा गुंबद ऊपर केंद्र');
 assert.ok(hi.ok,JSON.stringify(hi));assert.equal(hi.blueprint.parts[1].count,2);assert.equal(hi.blueprint.parts[1].target,hi.blueprint.parts[0].id);
});

const perspectiveBriefs=[
 'A tidal research relay composed of a navy terrace named deck; copper spire named antenna behind deck; gold vessel named instrument in front of deck; mint dome named shelter resting on deck',
 'একটি মেঘ পর্যবেক্ষণ কেন্দ্র দিয়ে তৈরি নীল ধাপ নামে মঞ্চ; সোনালি স্তম্ভ নামে মিনার পিছনে মঞ্চ; লাল পাত্র নামে সেন্সর সামনে মঞ্চ; সবুজ গম্বুজ নামে ছাউনি উপর বসানো মঞ্চ',
 'एक जल विज्ञान मंडप से बना नीला सीढ़ी नामक मंच; सुनहरा मीनार नामक खंभा पीछे मंच; लाल पात्र नामक यंत्र सामने मंच; हरा गुंबद नामक छत पर रखा मंच',
];
for(const prompt of perspectiveBriefs)test('held-out perspective composition '+prompt.slice(0,35),()=>{
 const result=planOpenVectorComposition(prompt);if(!result.ok)throw Error(result.reason);
 assert.deepEqual(critiqueOpenVectorDirection(result.blueprint,result.direction),[]);
 assert.equal(result.blueprint.parts[1].relation,'behind');
 assert.equal(result.blueprint.parts[2].relation,'in-front');
 assert.equal(result.blueprint.parts[3].relation,'resting-on');
 const parts=result.direction.parts!;
 assert.ok(parts.find(x=>x.id==='part-2-0')!.zIndex<parts.find(x=>x.id==='part-1-0')!.zIndex);
 assert.ok(parts.find(x=>x.id==='part-3-0')!.zIndex>parts.find(x=>x.id==='part-1-0')!.zIndex);
 const production=directPulseVectorGraphic({caption:prompt,durationSec:5});assert.ok(production);
 const native=pulseVectorForgeElements(production,{x:5,y:5,width:90,height:90},'perspective',0);
 assert.equal(native.length,4);
 assert.equal(native.filter(x=>x.vectorGraphic!.paths.length>=3).length,4);
 assert.ok(native.find(x=>x.id.endsWith('part-2-0'))!.zIndex!<native.find(x=>x.id.endsWith('part-1-0'))!.zIndex!);
 assert.ok(native.find(x=>x.id.endsWith('part-3-0'))!.zIndex!>native.find(x=>x.id.endsWith('part-1-0'))!.zIndex!);
 const changed=structuredClone(native);const element=changed.find(x=>x.id.endsWith('part-3-0'))!;
 element.x+=4;element.width*=1.16;element.height*=1.16;
 assert.equal(changed.filter((e,i)=>JSON.stringify(e)!==JSON.stringify(native[i])).length,1);
 const wrong=structuredClone(result.direction);const front=wrong.parts!.find(x=>x.id==='part-3-0')!;front.zIndex=-50;
 assert.ok(critiqueOpenVectorDirection(result.blueprint,wrong).includes('Depth paint order failed'));
});

test('tight native diagrams preserve the authored full coordinate mapping in preview/export instead of letterboxing',()=>{
 const result=directPulseVectorGraphic({caption:perspectiveBriefs[0],durationSec:5});assert.ok(result);
 const native=pulseVectorForgeElements(result,{x:5,y:5,width:90,height:90},'fit',0);
 assert.ok(native.every(e=>e.diagramFit==='fill'));
 const deck=native.find(e=>e.id.endsWith('part-1-0'))!;assert.ok(deck.width>deck.height*2);
 const w=deck.width*10,h=deck.height*10;
 assert.deepEqual(diagramImagePlacement(1000,1000,w,h,false,true),{sx:0,sy:0,sw:1000,sh:1000,dx:0,dy:0,dw:w,dh:h});
 const old=diagramImagePlacement(1000,1000,w,h,false)!;
 assert.ok(old.dw<w); // old contain path squeezed the independently normalized deck
 const calls:unknown[][]=[];
 const ctx={drawImage:(...args:unknown[])=>calls.push(args)} as unknown as CanvasRenderingContext2D;
 const img={naturalWidth:1000,naturalHeight:1000} as HTMLImageElement;
 assert.ok(drawDiagramImage(ctx,img,deck.x*10,deck.y*10,w,h,false,true));
 assert.deepEqual(calls[0],[img,0,0,1000,1000,deck.x*10,deck.y*10,w,h]);
 // Keep legacy contain and full-bleed cover behavior unchanged.
 assert.deepEqual(diagramImagePlacement(1000,1000,200,100,false),{sx:0,sy:0,sw:1000,sh:1000,dx:50,dy:0,dw:100,dh:100});
 assert.deepEqual(diagramImagePlacement(1000,1000,200,100,true,true),{sx:0,sy:250,sw:1000,sh:500,dx:0,dy:0,dw:200,dh:100});
});

const materialBriefs=[
 'A solar botanical observatory composed of a gold metal ring named rim; blue glass disc named lens inside rim; six green organic radial petals named leaves around rim; lighting: upper-right',
 'একটি রাতের জলঘড়ি দিয়ে তৈরি নীল কাচের পাত্র নামে জলাধার; সোনালি ধাতব বলয় নামে বলয় চারপাশে জলাধার; লাল মাটির গম্বুজ নামে ছাউনি উপরে জলাধার; আলো: উপর-ডান',
 'एक पर्वतीय प्रकाश मंडप से बना नीला कांच गुंबद नामक छत; सुनहरा धातु वलय नामक घेरा चारों ओर छत; ४ हरा जैविक रेडियल पंखुड़ी नामक पत्ते चारों ओर घेरा; रोशनी: ऊपर-बाएं',
];
for(const prompt of materialBriefs)test('held-out native material brief '+prompt.slice(0,35),()=>{
 const result=planOpenVectorComposition(prompt);if(!result.ok)throw Error(result.reason);
 assert.ok(result.blueprint.lighting);
 assert.deepEqual(critiqueOpenVectorDirection(result.blueprint,result.direction),[]);
 const doc=generateOfflineVectorFromPrompt(prompt);
 assert.ok(doc.graphic.paths.some(p=>p.gradient?.kind==='linear'&&p.gradient.stops.length>=4));
 const prod=directPulseVectorGraphic({caption:prompt,durationSec:6});assert.ok(prod);
 const native=pulseVectorForgeElements(prod,{x:5,y:5,width:90,height:90},'material',0);
 assert.equal(native.length,result.blueprint.parts.reduce((n,p)=>n+(p.count??1),0));
 assert.ok(native.every(e=>e.vectorGraphic!.paths.some(p=>p.gradient?.kind==='linear')));
 assert.ok(native.some(e=>e.vectorGraphic!.paths.some(p=>p.gradient?.kind==='linear'&&p.gradient.stops.some(s=>(s.opacity??1)<.8))));
 const corrupted=structuredClone(result.direction);
 const base=corrupted.commands.find(c=>c.kind==='path'&&c.path.gradient?.kind==='linear');
 assert.ok(base?.kind==='path');delete base.path.gradient;
 assert.ok(critiqueOpenVectorDirection(result.blueprint,corrupted).some(x=>x.includes('material/lighting')));
});
test('radially oriented organic forms use distinct editable local rotations across a genuine orbit',()=>{
 const result=planOpenVectorComposition(materialBriefs[0]);if(!result.ok)throw Error(result.reason);
 const p=result.blueprint.parts.find(x=>x.radial)!;assert.equal(p.count,6);assert.equal(p.form,'petal');
 const paths=result.direction.commands.flatMap(c=>c.kind==='path'?[c.path]:[]);
 const points=Array.from({length:6},(_,i)=>{
   const path=paths.find(x=>x.pathId?.startsWith(p.id+'-'+i+'-')&&x.name.endsWith('organic blade'))!;
   const a=path.nodes[0],b=path.nodes[2];return Math.round(Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI);
 });
 assert.equal(new Set(points).size,6);
});
test('unsupported lighting and nonsensical radial requests fail without fallback',()=>{
 assert.equal(planOpenVectorComposition('A device composed of blue dome; green petal above dome; lighting: magic').ok,false);
 assert.equal(planOpenVectorComposition('A device composed of blue dome; green radial petal above dome').ok,false);
});

test('descriptive part labels do not supply a contradictory form or paint',()=>{
 const r=planOpenVectorComposition('A sample composed of a blue dome named gold ring; green organic petal named red gear above gold ring');if(!r.ok)throw Error(r.reason);
 assert.equal(r.blueprint.parts[0].form,'dome');assert.equal(r.blueprint.parts[0].color,'#527fa8');
 assert.equal(r.blueprint.parts[1].form,'petal');assert.equal(r.blueprint.parts[1].color,'#5c967d');
});

test('independent critic rejects a plausible radial layer rotated against the requested orbit',()=>{
 const result=planOpenVectorComposition(materialBriefs[0]);if(!result.ok)throw Error(result.reason);
 const broken=structuredClone(result.direction), id='part-3-1-0';
 const row=broken.commands.find(c=>c.kind==='path'&&c.path.pathId===id);assert.ok(row?.kind==='path');
 const center=row.path.nodes.reduce((v,n)=>({x:v.x+n.x/row.path.nodes.length,y:v.y+n.y/row.path.nodes.length}),{x:0,y:0});
 const rot=(x:number,y:number):[number,number]=>[center.x-(y-center.y),center.y+(x-center.x)];
 row.path.nodes=row.path.nodes.map(n=>{const [x,y]=rot(n.x,n.y);return {x,y,...(n.in?{in:rot(...n.in)}:{}),...(n.out?{out:rot(...n.out)}:{})}});
 assert.ok(critiqueOpenVectorDirection(result.blueprint,broken).some(x=>x.includes('Radial orientation differs')));
});
