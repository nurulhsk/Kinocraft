import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RENDER_FPS, renderFrameCount } from './frameExactExporter';

// Owner 2026-12-24: rendering must be 60fps by default in every path.
test('frame-exact rendering defaults to 60fps', () => {
  assert.equal(RENDER_FPS, 60);
  assert.equal(renderFrameCount(2), 120);
  assert.equal(renderFrameCount(1), 60);
  assert.equal(renderFrameCount(0.5), 30);
  // A duration landing exactly on a frame boundary must not add a frame.
  assert.equal(renderFrameCount(73.9), Math.ceil(73.9 * 60 - 1e-8));
  assert.equal(renderFrameCount(0), 1);
});

test('long-export size estimate drives OPFS streaming decision', async () => {
  const { estimateExportBytes } = await import('./frameExactExporter');
  // 20 min at 8 Mbps video + 160 kbps audio ≈ 1.23GB — must stream, not RAM.
  const bytes = estimateExportBytes(20 * 60, 8_000_000);
  assert.ok(bytes > 1.1e9 && bytes < 1.4e9, `20min estimate ${bytes}`);
  assert.ok(estimateExportBytes(60, 8_000_000) < 70e6);
});
