import {test} from 'node:test';import assert from 'node:assert/strict';import type {VideoProject} from '../types/studio';import type {VoxScoreReactionState} from './voxScoreEngine';import {createExportMixBus,EXPORT_MIX_LIMITER,masterGains,masterMusic,narrationActivity,normalizeAudioMaster,AUDIO_MASTER_PRESETS} from './audioMaster';
const p={audioVolume:.8,scenes:[],voiceover:{audioUrl:'voice',durationSec:10,waveform:[0,0,1,1,0,0]}} as unknown as VideoProject;
const active={...p,audioMaster:AUDIO_MASTER_PRESETS.Balanced};
const r={timeSec:5,targetGain:.4,duckReductionDb:-2} as VoxScoreReactionState;
test('disabled projects unchanged',()=>{assert.deepEqual(masterGains(p,5),{voice:.8,music:1,foley:.8,activity:0});assert.equal(masterMusic(p,r),r)});
test('speech reduces music and foley but not narration',()=>{const a=masterGains(active,5),b=masterGains(active,0);assert.ok(a.music<b.music&&a.foley<b.foley);assert.equal(a.voice,b.voice)});
test('no fabricated speech with missing voice',()=>assert.equal(narrationActivity({...p,voiceover:null},5),0));
test('no speech outside track',()=>assert.equal(narrationActivity(active,11),0));
test('voice only zeroes accompaniment',()=>{const a=masterGains({...p,audioMaster:AUDIO_MASTER_PRESETS['Voice only']},5);assert.equal(a.music,0);assert.equal(a.foley,0)});
test('invalid controls sanitized',()=>{const a=normalizeAudioMaster({music:4,voice:-2,foley:NaN});assert.equal(a.music,1);assert.equal(a.voice,0);assert.equal(a.foley,1)});
test('music adjustment does not mutate original reaction',()=>{const a=masterMusic(active,r);assert.ok(a.targetGain<r.targetGain);assert.equal(r.targetGain,.4)});
test('muted voice does not trigger extra duck',()=>assert.equal(masterGains({...active,audioMaster:{...active.audioMaster,voice:0}},5).activity,0));
test('existing strong VoxScore duck is not compounded',()=>{const r2={...r,duckReductionDb:-12};assert.ok(Math.abs(masterMusic(active,r2).targetGain-r2.targetGain*.65*.9)<1e-9)});
test('weak existing duck receives only residual attenuation',()=>{const r2={...r,duckReductionDb:-1};assert.ok(Math.abs(masterMusic(active,r2).targetGain-r2.targetGain*.65*.9*.65/Math.pow(10,-1/20))<1e-9)});
test('no existing duck uses full master target',()=>{assert.ok(Math.abs(masterMusic(active,{...r,duckReductionDb:0}).targetGain-r.targetGain*.65*.9*.65)<1e-9)});
test('zero music trim remains silent',()=>assert.equal(masterMusic({...active,audioMaster:{...active.audioMaster,music:0}},r).targetGain,0));
test('quiet narration does not add ducking',()=>assert.ok(Math.abs(masterMusic(active,{...r,timeSec:0}).targetGain-r.targetGain*.65*.9)<1e-9));

test('global mute zeroes master buses and music reaction',()=>{const muted={...active,audioMuted:true};assert.deepEqual(masterGains(muted,5),{voice:0,music:0,foley:0,activity:0});assert.equal(masterMusic(muted,r).targetGain,0);});
test('invalid narration metadata never propagates invalid gains',()=>{for(const durationSec of [NaN,Infinity,0,-1]){const q={...active,voiceover:{...active.voiceover!,durationSec,waveform:[NaN,Infinity]}};assert.equal(narrationActivity(q,5),0);assert.ok(Number.isFinite(masterGains(q,5).music));}});
test('malformed music reaction gain is safely silent',()=>{const result=masterMusic(active,{...r,targetGain:NaN,duckReductionDb:NaN});assert.equal(result.targetGain,0);assert.ok(Number.isFinite(result.duckReductionDb));});
test('attached PulseCut mix keeps BGM and Foley audible under speech (owner 2026-12-24)',()=>{
 const mix={segmentIndex:0,musicLevel:.65,duckDepthDb:9,duckAttackMs:60,duckHoldMs:200,duckReleaseMs:500,duckLookaheadMs:90,foleyLevel:.65,foleyBudget:1,ambienceDb:-26,ambienceBed:'none',loudnessTargetLufs:-16,truePeakCeilingDbtp:-1,eqPocket:{freqHz:2200,gainDb:-5,q:1.4},voiceChain:{highPassHz:80,presenceGainDb:2.5,deEssDb:2,compThresholdDb:-18,compRatio:3,compAttackMs:10,compReleaseMs:220},transition:'none',transitionLevelDb:0,speechDensity:.6,silence:false,reasons:[]};
 const proj={...p,audioVolume:1,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:mix}]} as unknown as VideoProject;
 const g=masterGains(proj,5);
 assert.ok(g.activity>.5,'speech active in fixture');
 // Full SFX peak chain: cue volume .55 x foley master x playback
 // (no phase attenuation) x preset rendered peak (pro-soft-reveal
 // measured .491, pro-fast-air .526) must clear ~.14 peak under
 // voice — the old chain multiplied sqrt(music duck) and a .7
 // phase factor and landed near .05, inaudible to the owner.
 assert.ok(.55*g.foley*.491>=.14,`sfx peak chain ${.55*g.foley*.491}`);
 // VoxScore speech-ducked gain ~.18 x master factor must stay hearable.
 const music=masterMusic(proj,{timeSec:5,targetGain:.18,duckReductionDb:-9} as VoxScoreReactionState);
 assert.ok(music.targetGain>=.07,`music final ${music.targetGain}`);
});
test('deep speech duck preserves a nonzero bed without raising its requested gain (narration-priority contract)',()=>{
 const mix={segmentIndex:0,musicLevel:.55,duckDepthDb:9,duckAttackMs:60,duckHoldMs:200,duckReleaseMs:500,duckLookaheadMs:90,foleyLevel:.65,foleyBudget:1,ambienceDb:-26,ambienceBed:'none',loudnessTargetLufs:-16,truePeakCeilingDbtp:-1,eqPocket:{freqHz:2200,gainDb:-5,q:1.4},voiceChain:{highPassHz:80,presenceGainDb:2.5,deEssDb:2,compThresholdDb:-18,compRatio:3,compAttackMs:10,compReleaseMs:220},transition:'none',transitionLevelDb:0,speechDensity:.6,silence:false,reasons:[]};
 const proj={...p,audioVolume:1,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:mix}]} as unknown as VideoProject;
 // baseVolume .55 x duckFactor .22 = .12 from VoxScore, then master scaling.
 const music=masterMusic(proj,{timeSec:5,targetGain:.12,duckReductionDb:-13,phase:'speech-duck'} as VoxScoreReactionState);
 // The former .10 floor conflicts with the later narration-priority ceiling.
 // A bed already quiet must remain nonzero, but never be boosted.
 assert.ok(music.targetGain>0&&music.targetGain<=.12*.9*.55+1e-9,`bed gain ${music.targetGain}`);
 const selected={...proj,audioTrackId:'track-minimal-beat'} as VideoProject;
 const speech=masterMusic(selected,{timeSec:5,targetGain:.12,duckReductionDb:-13,phase:'speech-duck'} as VoxScoreReactionState);
 assert.ok(speech.targetGain>0&&speech.targetGain<=masterGains(selected,5).voice*.66*.018+1e-9,`actual bed speech ceiling ${speech.targetGain}`);
 assert.equal(masterMusic(selected,{timeSec:5,targetGain:0,duckReductionDb:-13,phase:'speech-duck'} as VoxScoreReactionState).targetGain,0);
 // Fade boundaries and intentional silence stay untouched.
 assert.ok(masterMusic(proj,{timeSec:5,targetGain:.02,duckReductionDb:-13,phase:'fade'} as VoxScoreReactionState).targetGain<.1);
 const silent={...proj,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:{...mix,silence:true}}]} as unknown as VideoProject;
 assert.equal(masterMusic(silent,{timeSec:5,targetGain:.12,duckReductionDb:-13,phase:'speech-duck'} as VoxScoreReactionState).targetGain,0);
});

test('music duck depth does not bury Foley transients (owner 2026-12-24)',()=>{
 const base={segmentIndex:0,musicLevel:.65,duckAttackMs:60,duckHoldMs:200,duckReleaseMs:500,duckLookaheadMs:90,foleyLevel:.65,foleyBudget:1,ambienceDb:-26,ambienceBed:'none',loudnessTargetLufs:-16,truePeakCeilingDbtp:-1,eqPocket:{freqHz:2200,gainDb:-5,q:1.4},voiceChain:{highPassHz:80,presenceGainDb:2.5,deEssDb:2,compThresholdDb:-18,compRatio:3,compAttackMs:10,compReleaseMs:220},transition:'none',transitionLevelDb:0,speechDensity:.6,silence:false,reasons:[]};
 const proj=(duckDepthDb:number)=>({...p,audioVolume:1,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:{...base,duckDepthDb}}]}) as unknown as VideoProject;
 assert.equal(masterGains(proj(15),5).foley,masterGains(proj(5),5).foley);
 assert.ok(masterGains(proj(15),5).music<masterGains(proj(5),5).music,'music still ducks');
 const silent={...p,audioVolume:1,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:{...base,duckDepthDb:9,silence:true}}]} as unknown as VideoProject;
 assert.equal(masterGains(silent,5).foley,0,'directed silence still zeroes foley');
});

test('normalized display waveform never attenuates the voice (owner 2026-12-24: voiceover faded)',()=>{
 // Stored waveform = normalized bars (localPeak/peakRms, mean ~.6),
 // not absolute peaks. Reading them as loudness gave ~-6.5 LUFS and
 // a ~9.5dB trim: voice master ~0.30. Voice must stay at user
 // volume x headroom regardless of bar height.
 const mix={segmentIndex:0,musicLevel:.65,duckDepthDb:9,duckAttackMs:60,duckHoldMs:200,duckReleaseMs:500,duckLookaheadMs:90,foleyLevel:.65,foleyBudget:1,ambienceDb:-26,ambienceBed:'none',loudnessTargetLufs:-16,truePeakCeilingDbtp:-1,eqPocket:{freqHz:2200,gainDb:-5,q:1.4},voiceChain:{highPassHz:80,presenceGainDb:2.5,deEssDb:2,compThresholdDb:-18,compRatio:3,compAttackMs:10,compReleaseMs:220},transition:'none',transitionLevelDb:0,speechDensity:.6,silence:false,reasons:[]};
 const bars=Array.from({length:120},(_,i)=>Math.max(.05,Math.min(1,.62+.3*Math.sin(i*1.7)+.12*Math.sin(i*.43))));
 const proj={...p,audioVolume:1,voiceover:{audioUrl:'voice',durationSec:74,waveform:bars},scenes:[{id:'s',duration:74,caption:'line',pulseAudioMix:mix}]} as unknown as VideoProject;
 const g=masterGains(proj,30);
 assert.ok(g.voice>=.85,`voice master ${g.voice} must stay loud/clear`);
 // BGM/SFX remain under the voice, not over it.
 assert.ok(g.music<g.voice&&g.foley<g.voice,`music ${g.music} foley ${g.foley} under voice ${g.voice}`);
});

test('export mix bus is a peak limiter, never a voice compressor (owner 2026-12-24: voiceover faded)',()=>{
 // Old bus: -3dB threshold, 12:1, knee 5, default .25s release.
 // Her sea voice peaks ~-0.45dBTP, so export applied ~2.4dB gain
 // reduction on speech peaks (pumping, quieter than preview) and
 // BGM/SFX peaks pushed the voice down too. The limiter ceiling
 // must sit at the mix plan's -1dBTP so speech peaks see only
 // momentary ~0.5dB reduction, while coincident peaks still
 // cannot hard-clip the int16 conversion.
 const gr=(peakDb:number,thresholdDb:number,ratio:number)=>
  Math.max(0,peakDb-thresholdDb)*(1-1/ratio);
 assert.ok(gr(-.45,EXPORT_MIX_LIMITER.thresholdDb,EXPORT_MIX_LIMITER.ratio)<=.6,
  'speech peak gain reduction stays momentary');
 assert.ok(gr(-.45,-3,12)>2,'old bus really did pump the voice (regression reference)');
 assert.equal(EXPORT_MIX_LIMITER.kneeDb,0);
 assert.ok(EXPORT_MIX_LIMITER.attackSec<=.002&&EXPORT_MIX_LIMITER.releaseSec<=.15);
 // Wiring: the factory applies exactly that config and connects.
 const param=()=>({value:0});
 const node={threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),
  connectedTo:null as unknown,connect(to:unknown){this.connectedTo=to;}};
 const ctx={createDynamicsCompressor:()=>node} as unknown as BaseAudioContext;
 const out={} as AudioNode;
 assert.equal(createExportMixBus(ctx,out),node as unknown);
 assert.equal(node.threshold.value,-1);assert.equal(node.ratio.value,20);
 assert.equal(node.connectedTo,out);
});

test('owner verdict: manual AudioMaster does not resurrect music/foley over directed silence',()=>{
 const mix={segmentIndex:0,musicLevel:.65,duckDepthDb:9,duckAttackMs:60,duckHoldMs:200,duckReleaseMs:500,duckLookaheadMs:90,foleyLevel:.65,foleyBudget:1,ambienceDb:-26,ambienceBed:'none',loudnessTargetLufs:-16,truePeakCeilingDbtp:-1,eqPocket:{freqHz:2200,gainDb:-5,q:1.4},voiceChain:{highPassHz:80,presenceGainDb:2.5,deEssDb:2,compThresholdDb:-18,compRatio:3,compAttackMs:10,compReleaseMs:220},transition:'none',transitionLevelDb:0,speechDensity:.6,silence:true,reasons:[]};
 const silent={...p,audioVolume:1,audioMaster:AUDIO_MASTER_PRESETS.Balanced,scenes:[{id:'s',duration:10,caption:'a moment of silence',pulseAudioMix:mix}]} as unknown as VideoProject;
 const g=masterGains(silent,5);
 assert.equal(g.music,0,'manual master keeps directed silence silent (music)');
 assert.equal(g.foley,0,'manual master keeps directed silence silent (foley)');
 assert.ok(g.voice>0,'voice itself is never silenced');
 assert.equal(masterMusic(silent,{timeSec:5,targetGain:.3,duckReductionDb:-2} as VoxScoreReactionState).targetGain,0,'royalty bed stays out of the silence scene');
 // Neighbouring non-silent scene still gets her manual levels.
 const sounding={...silent,scenes:[{id:'s',duration:10,caption:'line',pulseAudioMix:{...mix,silence:false}}]} as unknown as VideoProject;
 assert.ok(masterGains(sounding,5).music>0&&masterGains(sounding,5).foley>0,'manual levels still apply outside silence');
});
