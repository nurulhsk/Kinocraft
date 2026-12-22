import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listEngineCapabilities,getEngineCapability,resolveEngineId} from './engineCapabilityRegistry';
test('unique complete inventory with actual exported source entry points',()=>{
 const entries=listEngineCapabilities(); assert.equal(entries.length,11); assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
 // merge stage 1: every one of the original 19 survives as a sub-module
 const subs=entries.flatMap(e=>e.subModules); assert.equal(subs.length,19); assert.equal(new Set(subs.map(m=>m.id)).size,19);
 for(const e of entries){assert.ok(e.aliases.length&&e.subModules.length);
  for(const m of e.subModules){assert.ok(Object.values(m).every(Boolean));const source=readFileSync(new URL(`./${m.module}.ts`,import.meta.url),'utf8');assert.match(source,new RegExp(`export (?:async )?(?:function|const) ${m.entry}\\b`));}}
});
test('group filtering and defensive copies',()=>{assert.equal(listEngineCapabilities('audio').length,1);assert.equal(listEngineCapabilities('audio')[0].subModules.length,3);const e=getEngineCapability('asset-vault')!;e.name='changed';assert.equal(getEngineCapability('asset-vault')?.name,'AssetVault');assert.equal(getEngineCapability('unknown'),undefined);});
test('every engine is PulseCut-directed through the contract',()=>{for(const e of listEngineCapabilities())assert.ok(['integrated','partial'].includes(e.director),e.id);assert.equal(getEngineCapability('vector-forge')?.director,'integrated');});
test('pre-merge ids resolve as aliases to merged engines',()=>{
 assert.equal(getEngineCapability('editorial-studio')?.id,'documentary-studio');
 assert.equal(getEngineCapability('depth-motion')?.id,'camera-motion');
 assert.equal(getEngineCapability('vector-motion')?.id,'scene-template');
 assert.equal(getEngineCapability('scene-builder')?.id,'scene-template');
 assert.equal(getEngineCapability('data-motion')?.id,'evidence');
 assert.equal(getEngineCapability('geo-motion')?.id,'evidence');
 assert.deepEqual(resolveEngineId('geo-motion'),{engine:'evidence',subModule:'geo-motion'});
 assert.equal(getEngineCapability('physics-motion')?.id,'motion-forge');
 assert.equal(getEngineCapability('particle-forge')?.id,'motion-forge');
 assert.equal(getEngineCapability('motion-composer')?.id,'motion-forge');
 assert.equal(getEngineCapability('vox-score')?.id,'audio-engine');
 assert.equal(getEngineCapability('kineti-foley')?.id,'audio-engine');
 assert.equal(getEngineCapability('audio-master')?.id,'audio-engine');
 assert.deepEqual(resolveEngineId('evidence'),{engine:'evidence',subModule:'data-motion'});
 assert.equal(resolveEngineId('nope'),undefined);
});
