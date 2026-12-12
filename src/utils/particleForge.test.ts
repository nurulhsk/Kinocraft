import test from 'node:test';import assert from 'node:assert/strict';import {particleFrame,normalizeParticles,PARTICLE_PRESETS,type ParticleSettings} from './particleForge';
const s:ParticleSettings={kind:'dust',count:80,speed:1,size:3,seed:1,color:'#ffffff'};
test('all presets generate finite deterministic frames',()=>{for(const kind of PARTICLE_PRESETS){const a=particleFrame({...s,kind},.7);assert.equal(a.length,80);assert.deepEqual(a,particleFrame({...s,kind},.7));assert.ok(a.every(p=>Object.values(p).every(Number.isFinite)));}});
test('time and seed alter frames',()=>{assert.notDeepEqual(particleFrame(s,0),particleFrame(s,1));assert.notDeepEqual(particleFrame(s,0),particleFrame({...s,seed:2},0));});
test('zero speed freezes',()=>assert.deepEqual(particleFrame({...s,speed:0},0),particleFrame({...s,speed:0},10)));
test('limits and defaults',()=>{assert.equal(normalizeParticles({...s,count:9999})?.count,300);assert.equal(normalizeParticles({...s,color:'invalid'})?.color,'#ffffff');assert.equal(normalizeParticles(),undefined);});
