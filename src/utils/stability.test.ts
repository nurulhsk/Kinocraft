import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPatchLayer } from './stability';

test('locked layer blocks edits but allows lock and visibility controls', () => {
  const locked = {locked:true};
  assert.equal(canPatchLayer(locked,{x:10}),false);
  assert.equal(canPatchLayer(locked,{clipWindow:{start:0,end:1}}),false);
  assert.equal(canPatchLayer(locked,{locked:false,x:10}),false);
  assert.equal(canPatchLayer(locked,{locked:false}),true);
  assert.equal(canPatchLayer(locked,{hidden:true}),true);
  assert.equal(canPatchLayer({locked:false},{x:10}),true);
});

import { voiceoverPlayer } from './voiceoverPlayer';
test('voiceover master clock follows playing audio and ignores paused or ended audio', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
  class FakeAudio {
    paused = true; ended = false; error = null; currentTime = 0; volume = 1; muted = false; preload = ''; src: string;
    constructor(url: string) { this.src = url; }
    async play() { this.paused = false; }
    pause() { this.paused = true; }
  }
  Object.defineProperty(globalThis,'window',{value:{}, configurable:true});
  Object.defineProperty(globalThis,'Audio',{value:FakeAudio, configurable:true});
  try {
    await voiceoverPlayer.play('test:voice', 2, .5);
    assert.equal(voiceoverPlayer.getMasterTime('test:voice'),2);
    voiceoverPlayer.seek(4.5);
    assert.equal(voiceoverPlayer.getMasterTime('test:voice'),4.5);
    assert.equal(voiceoverPlayer.getMasterTime('test:other'),null);
    voiceoverPlayer.pause();
    assert.equal(voiceoverPlayer.getMasterTime('test:voice'),null);
  } finally {
    voiceoverPlayer.stop();
    if(oldWindow) Object.defineProperty(globalThis,'window',oldWindow); else Reflect.deleteProperty(globalThis,'window');
    if(oldAudio) Object.defineProperty(globalThis,'Audio',oldAudio); else Reflect.deleteProperty(globalThis,'Audio');
  }
});
