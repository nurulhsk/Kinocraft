import test from 'node:test'; import assert from 'node:assert/strict';
import { VECTOR_FORGE_ENABLED } from './vectorForgeSwitch';
import { planPulseEngineInstructions } from './pulseEngineContract';
import { buildOfflinePlans, compileOfflineScenes } from './offlineDirector';
import { executePulsePlan } from './pulseExecution';
import { getBuiltInAssetCatalog } from '../data/assetCatalog';
const captions=['The rocket launches from Earth before dawn.','Revenue grew from 40 percent to 85 percent.','A quiet village morning beside the pond.','Upgrade today and finish the film tonight.'];
test('VectorForge OFF: PulseCut plan never instructs vector-forge',()=>{
 assert.equal(VECTOR_FORGE_ENABLED,false);
 const plan=planPulseEngineInstructions(captions,captions.map(()=>4));
 assert.equal(plan.instructions.some(i=>i.engine==='vector-forge'),false);
 assert.ok(plan.instructions.some(i=>i.role==='primary'));
});
test('VectorForge OFF: compiled+executed scenes carry no VectorForge layers',()=>{
 const bps=captions.map((caption,i)=>({index:i,caption,durationSec:4,sceneSeed:i,headline:caption})) as any;
 const compiled=compileOfflineScenes(bps,buildOfflinePlans(bps,'documentary'),'documentary',false,{aspectRatio:'16:9',deferIllustration:true});
 const r=executePulsePlan([compiled,getBuiltInAssetCatalog(),[],[],'16:9',[],{enabled:false,counts:{}}] as any,false);
 for(const s of r.scenes) for(const e of s.elements.filter(e=>!e.hidden)){
  assert.ok(!/^Vector Forge/.test(e.label) && !/^Sentence illustration/.test(e.label), e.label);
 }
 assert.ok(r.engineSelection.every(l=>l.notNeeded.some(n=>n.engine==='vector-forge')));
});
