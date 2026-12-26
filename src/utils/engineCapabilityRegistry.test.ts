import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {listEngineCapabilities,getEngineCapability,resolveEngineId} from './engineCapabilityRegistry';
import {PULSE_OPERATIONS} from './pulseOperationOwnership';
test('exact four owners retain all 19 native executable capabilities',()=>{
 const owners=listEngineCapabilities();assert.deepEqual(owners.map(e=>e.id),['pulsecut','vector-forge','vox-score','kineti-foley']);
 const subs=owners.flatMap(e=>e.subModules);assert.equal(subs.length,19);assert.equal(new Set(subs.map(m=>m.id)).size,19);
 assert.equal(owners[0].subModules.length,16);
 for(const e of owners){assert.ok(e.aliases.length&&e.subModules.length);for(const m of e.subModules){
  assert.ok(Object.values(m).every(Boolean));const source=readFileSync(new URL(`./${m.module}.ts`,import.meta.url),'utf8');assert.match(source,new RegExp(`export (?:async )?(?:function|const) ${m.entry}\\b`));
 }}
});
test('owner filtering and defensive copies',()=>{
 assert.deepEqual(listEngineCapabilities('audio').map(e=>e.id),['vox-score','kineti-foley']);
 const e=getEngineCapability('asset-vault')!;e.name='changed';assert.equal(getEngineCapability('asset-vault')?.name,'PulseCut');
 assert.equal(getEngineCapability('unknown'),undefined);
});
test('every old capability resolves to explicit owner and operation; no old identity remains public',()=>{
 const owners=listEngineCapabilities();
 for(const [operation,spec] of Object.entries(PULSE_OPERATIONS)){
  for(const id of [spec.legacy,...spec.modules]){
   const x=resolveEngineId(id)!;assert.equal(x.engine,spec.owner,id);assert.equal(x.operation,operation,id);
   assert.equal(getEngineCapability(id)?.id,spec.owner,id);
   assert.ok(owners.find(e=>e.id===spec.owner)?.subModules.some(s=>s.id===x.subModule));
  }
 }
 assert.equal(resolveEngineId('nope'),undefined);assert.equal(resolveEngineId('VoxCore')?.engine,'vox-score');
});
