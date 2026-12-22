import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PreviewPacer, parsePreviewProfile } from './previewPerformance';
test('invalid preferences preserve original mode',()=>{assert.equal(parsePreviewProfile('constructor'),'original');assert.equal(parsePreviewProfile(null),'original');assert.equal(parsePreviewProfile('economy'),'economy');});
test('manual profiles reduce commits without quantizing timestamps',()=>{const counts=['original','balanced','economy'].map(profile=>{const p=new PreviewPacer();return Array.from({length:60},(_,i)=>p.shouldCommit(i*1000/60,parsePreviewProfile(profile))).filter(Boolean).length;});assert.deepEqual(counts,[60,30,20]);});
test('scene boundary forces immediate sample',()=>{const p=new PreviewPacer();assert.equal(p.shouldCommit(0,'economy'),true);assert.equal(p.shouldCommit(5,'economy'),false);assert.equal(p.shouldCommit(6,'economy',true),true);});
test('profile changes take effect immediately',()=>{const p=new PreviewPacer();p.shouldCommit(0,'economy');assert.equal(p.shouldCommit(1,'original'),true);});
test('adaptive backs off during slow callbacks and recovers',()=>{const p=new PreviewPacer();let t=0;for(let i=0;i<50;i++){p.shouldCommit(t,'adaptive');t+=28;}let slow=0;for(let i=0;i<40;i++){if(p.shouldCommit(t,'adaptive'))slow++;t+=28;}assert.equal(slow,20);for(let i=0;i<60;i++){t+=16.67;p.shouldCommit(t,'adaptive');}let recovered=0;for(let i=0;i<30;i++){t+=16.67;if(p.shouldCommit(t,'adaptive'))recovered++;}assert.equal(recovered,30);});
