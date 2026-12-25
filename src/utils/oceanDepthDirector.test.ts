import test from 'node:test';import assert from 'node:assert/strict';
import type {Scene,CanvasElement} from '../types/studio';
import {analyzeOceanDepthJourney,directOceanDepthScene} from './oceanDepthDirector';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {cueSceneSpans} from './subtitles';
const captions=['A mountain is shown against the deepest ocean.','At 20 meters, red light fades.','The drop would look green.','At 250 meters, a diver carries a tank.', 'At 1200 meters, sunlight is gone.','The creatures make their own light.','At 4,000 meters, a shipwreck rests in darkness.','Keep going.','At 6500 meters, the abyss.','A submarine would be crushed by the pressure.','A snailfish swims past.','At 10500 meters, the trench floor.','The weight of a car on every thumbnail.','Maps of Mars are clearer than maps of the ocean floor.'];
const expected=['depth','red-light','depth','diver','darkness','glowfish','titanic','depth','abyss','submarine','snailfish','trench','pressure','mars-comparison'];
const scene=(caption:string,i:number):Scene=>({id:'fixture-'+i,title:'Original silent test',caption,duration:3,captionWindow:{startSec:0,endSec:3},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]});
test('generalized measured ocean journey tracks explicit current depth and source subject; no future subject carry or generic scenery',()=>{
 const p=analyzeOceanDepthJourney(captions);assert.ok(p);assert.deepEqual(p.map(x=>x.kind),expected);assert.equal(p[0].depthM,0);assert.equal(p[4].depthM,1200);assert.equal(p[7].depthM,4000);assert.equal(p[10].depthM,6500);assert.equal(p[13].depthM,10500);assert.equal(p[7].literalDepth,undefined);
 assert.equal(analyzeOceanDepthJourney(['I visited the ocean.','At 30 meters there is a tree.']),undefined);
 assert.equal(analyzeOceanDepthJourney(['Hill path.','At 100 meters.','At 600 meters.','At 1200 meters.']),undefined);
});
test('split cue continuity uses preceding subject only when referent is an explicit continuation, no invented later depth',()=>{
 const lines=['If a mountain reaches the ocean,','its peak would be below the surface.','At 30 meters, light.','At 300 meters, somebody carries a diving tank on','their back.','At 1000 meters, sunlight is gone.','A snailfish passes','you.','At 8000 meters, the trench floor.'];
 const p=analyzeOceanDepthJourney(lines)!;assert.ok(p);assert.equal(p[3].kind,'diver');assert.equal(p[4].kind,'diver');assert.equal(p[4].continued,true);assert.equal(p[7].kind,'snailfish');assert.equal(p[0].depthM,0);assert.equal(p[7].depthM,1000);
});
test('actual offline production path and final adapter preserve exact SRT timestamps and trailing audio metadata, visual subjects bound to source',()=>{
 const cues=captions.map((text,i)=>({startSec:i*3,endSec:(i+1)*3,text})),duration=captions.length*3+.66;
 const spans=cueSceneSpans(cues,duration),scenes=spans.map((x,i)=>({...scene(x.caption,i),duration:x.durationSec,captionWindow:x.captionWindow}));
 const result=executePulsePlan([scenes,[],[],[],'16:9',cues],false,undefined,true);
 const final=directOfflineEditorialScenes(result.scenes,'16:9');assert.equal(final.quality.ok,true,final.quality.issues.join(';'));
 assertGeneratedScenes(final.scenes,duration,cues);
 for(let i=0;i<scenes.length;i++){const row=final.scenes[i];assert.equal(row.caption,scenes[i].caption);assert.equal(row.id,scenes[i].id);assert.deepEqual(row.captionWindow,scenes[i].captionWindow);assert.equal(row.duration,scenes[i].duration);assert.equal(row.cameraMotion,undefined);assert.ok(row.elements.some(e=>!e.hidden&&e.label.startsWith('PulseCut ocean · ')));assert.ok(!row.elements.some(e=>!e.hidden&&e.label.startsWith('Sentence illustration /')));assert.ok(row.elements.filter(e=>!e.hidden&&e.label.startsWith('PulseCut ocean · ')).every(e=>!e.fullBleed));}
 assert.ok(final.scenes[6].elements.some(e=>!e.hidden&&e.label==='PulseCut ocean · Titanic shipwreck'));
 assert.ok(final.scenes[10].elements.some(e=>!e.hidden&&e.label==='PulseCut ocean · pale snailfish'));
 const literal=final.scenes[6].elements.find(e=>e.label.endsWith('literal depth annotation'));assert.equal(literal?.text,'4,000 meters');
 assert.equal(final.scenes[7].elements.some(e=>!e.hidden&&e.label.endsWith('literal depth annotation')),false);
});
test('manual layer/background/camera preserved exactly; auto scene content hidden not deleted; independent pressure and map objects',()=>{
 const e:CanvasElement={id:'manual',label:'User illustration',type:'shape',x:5,y:5,width:10,height:10,color:'#ffffff',fontSize:20,opacity:1,animation:'none',delay:0,zIndex:2,manualEdit:true};
 const auto={...e,id:'old',label:'Sentence illustration / unrelated',manualEdit:false};
 const s={...scene('Weight of a car on a thumbnail.',0),elements:[e,auto],manualFields:['backgroundColor']};
 const result=directOceanDepthScene(s,{kind:'pressure',depthM:9000,continued:false},'16:9',0);
 assert.deepEqual(result.elements[0],e);assert.equal(result.elements[1].hidden,true);assert.equal(result.backgroundColor,s.backgroundColor);
 assert.ok(result.elements.some(e=>e.label.includes('car weight analogy'))&&result.elements.some(e=>e.label.includes('thumbnail symbolic surface')));
 const map=directOceanDepthScene(scene('Mars maps compared with ocean floor.',0),{kind:'mars-comparison',depthM:9000,continued:false},'16:9',0);
 assert.equal(map.elements.filter(e=>e.vectorForge).length,2);assert.ok(map.elements.every(e=>!e.fullBleed));
});
test('comparison props are not borrowed from the next subtitle cue; source-bound transparent editorial art rasterizes without rectangular backdrop',async()=>{
 const a=directOceanDepthScene(scene('The pressure would crush a submarine like',0),{kind:'submarine',depthM:6000,continued:false,analogyCan:false},'16:9',0);
 const b=directOceanDepthScene(scene('a soda can.',1),{kind:'submarine',depthM:6000,continued:true,analogyCan:true},'16:9',1);
 assert.ok(!a.elements.some(e=>e.label.includes('soda can')));assert.ok(b.elements.some(e=>e.label.includes('soda can')));
 const {default:sharp}=await import('sharp');
 for(const kind of ['diver','glowfish','titanic','snailfish'] as const){
 const result=directOceanDepthScene(scene(kind,0),{kind,depthM:6000,continued:false},'16:9',0);
 const img=result.elements.find(e=>e.imageUrl)!;assert.ok(img?.imageUrl);const svg=decodeURIComponent(img.imageUrl!.split(',')[1]);
 assert.ok(!svg.includes('<animate'),'no embedded animation or arbitrary extra fish');
 const {data,info}=await sharp(Buffer.from(svg)).resize(192,120).ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.channels,4);assert.equal(data[3],0);assert.equal(data[(192*120-1)*4+3],0);
 let painted=0;for(let i=3;i<data.length;i+=4)if(data[i]>20)painted++;assert.ok(painted>400&&painted<17000,kind+' transparent subject geometry');
 }
});
