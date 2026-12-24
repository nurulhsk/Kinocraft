import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GenProgressBar } from './GenProgressBar';
import { nextGenProgress } from '../utils/genProgress';

test('owner verdict: progress bar ticks on its own, Stop only before final stage', () => {
  const t0 = Date.now();
  // Planning: bar above panels, percent + count + ticking
  // clock, Stop offered while the model can still be aborted.
  const planning = nextGenProgress(null, 'Qwen3 4B planning… 3/12 lines done — still thinking', 3, 12, t0);
  const markup = renderToStaticMarkup(createElement(GenProgressBar, { progress: planning, onStop: () => {} }));
  assert.match(markup, /z-\[300\]/);
  assert.match(markup, /role="progressbar"/);
  assert.match(markup, /Stop build/);
  assert.match(markup, /3 \/ 12/);
  assert.match(markup, /elapsed 0:0/);
  // Final commit stage: no Stop — it cannot honestly promise
  // an untouched timeline once scenes are landing.
  const landing = nextGenProgress(planning, 'Scenes composed — directing sound and landing them on the timeline…', 12, 12, t0 + 1000);
  const finalMarkup = renderToStaticMarkup(createElement(GenProgressBar, { progress: landing, onStop: () => {} }));
  assert.doesNotMatch(finalMarkup, /Stop build/);
  assert.match(finalMarkup, /97%/);
});
