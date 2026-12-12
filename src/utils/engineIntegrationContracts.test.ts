import test from 'node:test';
import assert from 'node:assert/strict';
import {listIntegrationContracts,validateEnginePlan} from './engineIntegrationContracts';
test('all 19 entries have explicit access or no route',()=>{const c=listIntegrationContracts();assert.equal(c.length,19);assert.equal(c.filter(e=>e.route!==null).length,9);assert.equal(c.find(e=>e.id==='editorial-studio')?.route,null);});
test('known current access and empty fallback',()=>{assert.equal(validateEnginePlan([]).ok,true);assert.equal(validateEnginePlan([{engine:'data-motion',mode:'template'},{engine:'kineti-foley',mode:'foley'}]).ok,true);});
test('reject unsupported, malformed and inherited keys',()=>{for(const p of [null,[null],[{engine:'physics-motion',mode:'motion'}],[{engine:'constructor',mode:'template'}],[{engine:'vox-score',mode:'foley'}]])assert.equal(validateEnginePlan(p).ok,false);});
test('reject duplicates and excessive template routes',()=>{assert.equal(validateEnginePlan([{engine:'asset-vault',mode:'asset'},{engine:'asset-vault',mode:'asset'}]).ok,false);assert.equal(validateEnginePlan(['data-motion','geo-motion','scene-builder'].map(engine=>({engine,mode:'template'}))).ok,false);});
