import test from 'node:test';
import assert from 'node:assert/strict';
import {workerBudget,probeHardware} from './hardwareCapabilities.mjs';
test('worker budget conservative and bounded',()=>{assert.equal(workerBudget(32,16*1024**3),4);assert.equal(workerBudget(2,512*1024**2),1);assert.equal(workerBudget(NaN,0),1);assert.equal(workerBudget(8,2*1024**3),2);assert.equal(workerBudget(8,1536*1024**2),1);assert.equal(workerBudget(12,4*1024**3),4);});
test('advertised encoder is not necessarily usable',async()=>{const r=await probeHardware(async(cmd,args)=>{if(args.includes('-encoders'))return {stdout:' V..... h264_nvenc NVIDIA\n V..... libx264 software'};if(args.includes('libx264'))return {stdout:''};throw Error('unavailable');});assert.equal(r.encoders.find(x=>x.name==='h264_nvenc').status,'probe-failed');assert.equal(r.encoders.find(x=>x.name==='libx264').status,'usable');assert.equal(r.recommendedEncoder,'libx264');});
test('missing utilities do not prevent CPU report',async()=>{const r=await probeHardware(async()=>{throw Error('missing');});assert.equal(r.ffmpegAvailable,false);assert.equal(r.gpuInventoryKnown,false);assert.ok(r.cores>=1);});
