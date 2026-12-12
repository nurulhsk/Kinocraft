import test from 'node:test';
import assert from 'node:assert/strict';
import { pulseFoleyBudget, directPulseAudio } from './pulseAudioDirection';
import { createDefaultLayerSoundFx } from './kinetiFoley';
import type { Scene, CanvasElement } from '../types/studio';
const scene=(caption:string,duration=5):Scene=>({id:'s',title:'s',caption,duration,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[]});
test('silence and reflective narration suppress new effects',()=>{for(const text of ['A moment of silence','In grief','Quiet reflection',''])assert.equal(pulseFoleyBudget(scene(text)),0);});
test('ordinary narration uses one cue, explicit action may use two',()=>{assert.equal(pulseFoleyBudget(scene('The city grew')),1);assert.equal(pulseFoleyBudget(scene('The machinery starts')),2);assert.equal(pulseFoleyBudget(scene('The machinery starts',3)),1);assert.equal(pulseFoleyBudget(scene('No machinery starts')),1);});
test('existing cues survive silence without mutation',()=>{const s=scene('A moment of silence');s.elements=[{id:'e',soundFx:createDefaultLayerSoundFx('silk-whoosh'),hidden:true} as CanvasElement];assert.equal(directPulseAudio([s])[0],s);});
test('ordinary scene suppresses generic interface sounds',()=>{const s=scene('A city grows');s.elements=[{id:'e',type:'vector-icon',label:'City',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:0} as CanvasElement];const out=directPulseAudio([s]);assert.equal(out[0].elements[0].soundFx,undefined);assert.equal(s.elements[0].soundFx,undefined);});

test('matching physical event delegates to existing scorer',()=>{const s=scene('The train passes');s.elements=[{id:'e',type:'vector-icon',label:'Train',x:30,y:30,width:20,height:20,opacity:1,animation:'slide-up',animDuration:.2,delay:0} as CanvasElement];assert.equal(directPulseAudio([s])[0].elements[0].soundFx?.preset,'pro-train-roll');for(const caption of ['The train is expensive','No train passes','Could the train pass?','The rocket launches'])assert.equal(directPulseAudio([{...s,caption}])[0].elements[0].soundFx,undefined);});
