import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listEngineCapabilities,getEngineCapability} from './engineCapabilityRegistry';
test('unique complete inventory with actual exported source entry points',()=>{
 const entries=listEngineCapabilities(); assert.equal(entries.length,19); assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
 for(const e of entries){assert.ok(Object.values(e).every(Boolean));const source=readFileSync(new URL(`./${e.module}.ts`,import.meta.url),'utf8');assert.match(source,new RegExp(`export (?:async )?(?:function|const) ${e.entry}\\b`));}
});
test('group filtering and defensive copies',()=>{assert.equal(listEngineCapabilities('audio').length,3);const e=getEngineCapability('asset-vault')!;e.name='changed';assert.equal(getEngineCapability('asset-vault')?.name,'AssetVault');assert.equal(getEngineCapability('unknown'),undefined);});
test('director access does not imply full routing',()=>{assert.equal(getEngineCapability('data-motion')?.director,'narrow');assert.equal(getEngineCapability('motion-composer')?.director,'partial');assert.equal(getEngineCapability('kineti-foley')?.director,'integrated');});
