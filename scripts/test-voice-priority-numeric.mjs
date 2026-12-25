// Pure non-musical PCM test signals (gated sine + continuous sine).
// Uses actual shared director/master gain, and a numerical approximation
// of AudioParam.setTargetAtTime. Not a browser or full WebAudio export test.
import assert from 'node:assert/strict';
import {masterMusic} from '../src/utils/audioMaster.ts';
import {computeVoxScoreReactionAtTime,createDefaultBackgroundMusicConfig,extractVoiceEnvelopeCurve} from '../src/utils/voxScoreEngine.ts';
const rate=48000,duration=8,voiceHz=1021,bedHz=223;
const active=t=>(t>=2&&t<3)||(t>=5&&t<6);
const p={id:'p',name:'synthetic fixture',category:'test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[{id:'s',title:'S',duration,backgroundType:'solid',backgroundColor:'#000',transition:'fade',caption:'',elements:[]}],voiceover:{name:'synthetic signal',audioUrl:'data:audio/wav,unused',durationSec:duration,waveform:Array.from({length:321},(_,i)=>active(i/40)?.9:.05),beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'documentary'},backgroundMusic:{...createDefaultBackgroundMusicConfig(null),enabled:true,source:'custom',baseVolume:1,fadeInSec:0,fadeOutSec:0}};
const envelope=extractVoiceEnvelopeCurve(p.voiceover,p.scenes);
const reaction=t=>computeVoxScoreReactionAtTime({config:p.backgroundMusic,envelope,timeSec:t,totalDurationSec:duration});
function render(hz,baseline=false){
 const bytes=Buffer.alloc(rate*duration*2),step=rate/hz;
 let g=0,r,alpha=0;
 for(let i=0;i<rate*duration;i++){
  const t=i/rate;
  if(i===0||Math.floor(i/step)!==Math.floor((i-1)/step)){
   // In exact 75ad1806 no directed mix + no manual master returned
   // raw reaction unchanged. New shared master is used unchanged here.
   const raw=reaction(t);r=baseline?raw:masterMusic(p,raw);
   alpha=1-Math.exp(-1/(rate*(r.phase==='speech-duck'?.025:.12)));
   if(i===0)g=r.targetGain;
  }
  g+=alpha*(r.targetGain-g);
  const sample=(active(t)?.18*Math.sin(2*Math.PI*voiceHz*t):0)+.85*g*Math.sin(2*Math.PI*bedHz*t);
  bytes.writeInt16LE(Math.round(Math.max(-1,Math.min(1,sample))*32767),i*2);
 }
 return Float64Array.from({length:bytes.length/2},(_,i)=>bytes.readInt16LE(i*2)/32767);
}
function mag(s,begin,end,hz){let a=0,b=0,n=0;for(let i=Math.round(begin*rate);i<Math.round(end*rate);i++){const t=i/rate;a+=s[i]*Math.sin(2*Math.PI*hz*t);b+=s[i]*Math.cos(2*Math.PI*hz*t);n++;}return 2*Math.hypot(a,b)/n;}
function stats(s){const voice=mag(s,2.35,2.75,voiceHz),bed=mag(s,2.35,2.75,bedHz);return {speechVoice:voice,speechBed:bed,voiceAboveBedDb:20*Math.log10(voice/bed),pauseBed:mag(s,1,1.5,bedHz),holdBed:mag(s,3.07,3.2,bedHz),releasedBed:mag(s,3.85,4.3,bedHz),peak:s.reduce((a,x)=>Math.max(a,Math.abs(x)),0)};}
const baseline=stats(render(20,true)),exportSchedule=stats(render(20)),previewSchedule=stats(render(60));
console.log(JSON.stringify({baseline,exportSchedule,previewSchedule,frames:rate*duration},null,2));
assert.ok(baseline.speechBed>baseline.speechVoice,'old bed masks voice');
for(const m of [exportSchedule,previewSchedule]){
 assert.ok(m.voiceAboveBedDb>18,'narration at least 18dB above bed');
 assert.ok(m.pauseBed>m.speechBed*2);
 assert.ok(m.holdBed<m.releasedBed);
 assert.ok(m.peak<.98);
 assert.ok(Math.abs(m.speechVoice-.18)<.002,'unchanged voice level');
}
assert.ok(Math.abs(exportSchedule.speechBed-previewSchedule.speechBed)<.002);
assert.ok(Math.abs(exportSchedule.speechVoice-previewSchedule.speechVoice)<.002);
console.log('PASS shared gain numerical PCM proof (20Hz export vs 60Hz preview schedules; not actual WebAudio).');
