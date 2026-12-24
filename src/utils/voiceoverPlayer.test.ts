import assert from 'node:assert/strict';
import test from 'node:test';
import {createVoiceAudioElement, voiceUrlIsCrossOrigin} from './voiceoverPlayer.ts';

test('cross-origin voice element: crossOrigin set before src, else mix graph is silent', () => {
  // new Audio(url) starts a no-CORS load; a cross-origin voice loaded
  // that way is tainted and createMediaElementSource (PulseCut mix
  // graph) outputs silence — narration playing, nothing heard.
  const order: string[] = [];
  const fake = {} as HTMLAudioElement;
  for (const key of ['crossOrigin', 'preload', 'src'] as const) {
    Object.defineProperty(fake, key, {
      set(v: unknown) { order.push(`${key}=${String(v)}`); },
      get() { return undefined; },
    });
  }
  const url = 'https://cdn.example.com/voice/sea.mp3';
  assert.equal(createVoiceAudioElement(url, true, () => fake), fake);
  assert.deepEqual(order, ['crossOrigin=anonymous', 'preload=auto', `src=${url}`]);
});

test('direct voice playback stays no-CORS so hosts without CORS headers still play', () => {
  const order: string[] = [];
  const fake = {} as HTMLAudioElement;
  for (const key of ['crossOrigin', 'preload', 'src'] as const) {
    Object.defineProperty(fake, key, {
      set(v: unknown) { order.push(`${key}=${String(v)}`); },
      get() { return undefined; },
    });
  }
  const url = 'https://cdn.example.com/voice/sea.mp3';
  createVoiceAudioElement(url, false, () => fake);
  assert.deepEqual(order, ['preload=auto', `src=${url}`]);
});

test('only http(s) voice on another origin can taint the mix graph', () => {
  const origin = 'https://kinocraft.vercel.app';
  assert.equal(voiceUrlIsCrossOrigin('https://cdn.example.com/sea.mp3', origin), true);
  assert.equal(voiceUrlIsCrossOrigin('https://kinocraft.vercel.app/assets/vo.mp3', origin), false);
  assert.equal(voiceUrlIsCrossOrigin('/assets/aistudio/vo.mp3', origin), false);
  assert.equal(voiceUrlIsCrossOrigin('blob:https://kinocraft.vercel.app/9f2c', origin), false);
  assert.equal(voiceUrlIsCrossOrigin('data:audio/mpeg;base64,AAAA', origin), false);
});
