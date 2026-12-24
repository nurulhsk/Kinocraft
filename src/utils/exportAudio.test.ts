import test from 'node:test';
import assert from 'node:assert/strict';
import { foleyCueLatenessAction } from './exportAudio';

test('realtime export: late cue plays, stale drops, export never dies', () => {
  assert.equal(foleyCueLatenessAction(0), 'play');
  assert.equal(foleyCueLatenessAction(.3), 'play'); // old code threw here
  assert.equal(foleyCueLatenessAction(.6), 'play');
  assert.equal(foleyCueLatenessAction(.61), 'drop');
  assert.equal(foleyCueLatenessAction(5), 'drop');
});
