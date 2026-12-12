import test from 'node:test';
import assert from 'node:assert/strict';
import { TransportClock } from './transportClock';

test('transport preserves elapsed wall time across slow frames', () => {
  const clock = new TransportClock();
  clock.seek(3, 1000);
  assert.equal(clock.time(1100), 3.1);
  assert.equal(clock.time(6000), 8);
});
test('seeking rebases playback to the selected time', () => {
  const clock = new TransportClock();
  clock.seek(10, 1000);
  clock.seek(2, 1500);
  assert.equal(clock.time(1500), 2);
  assert.equal(clock.time(1750), 2.25);
});
test('negative offsets and backwards timestamps do not create negative playback', () => {
  const clock = new TransportClock();
  clock.seek(-5, 1000);
  assert.equal(clock.time(500), 0);
});
