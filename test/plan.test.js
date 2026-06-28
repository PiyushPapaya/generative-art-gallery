import test from 'node:test';
import assert from 'node:assert/strict';
import { planFrames, clampCaptureDim, MAX_GIF_FRAMES, MAX_GIF_DIM, MAX_ZIP_FRAMES } from '../src/capture/plan.js';

test('seekable loop shorter than the cap captures every frame', () => {
  const plan = planFrames({ seekable: true, loopFrames: 40, maxFrames: 60 });
  assert.deepEqual(plan.indices, Array.from({ length: 40 }, (_, i) => i));
});

test('seekable loop longer than the cap is evenly sampled down', () => {
  const plan = planFrames({ seekable: true, loopFrames: 280, maxFrames: 60 });
  assert.ok(plan.indices.length <= 60);
  assert.equal(plan.indices[0], 0);
  for (let i = 1; i < plan.indices.length; i++) {
    assert.ok(plan.indices[i] > plan.indices[i - 1]);
    assert.ok(plan.indices[i] < 280);
  }
});

test('non-seekable uses duration*fps capped at maxFrames', () => {
  const plan = planFrames({ seekable: false, durationMs: 5000, fps: 30, maxFrames: 60 });
  assert.equal(plan.indices.length, 60);
  assert.equal(plan.realtime, true);
});

test('clampCaptureDim scales the longest side down to the cap, preserving aspect', () => {
  assert.deepEqual(clampCaptureDim(3840, 2160, 720), { w: 720, h: 405 });
  assert.deepEqual(clampCaptureDim(400, 600, 720), { w: 400, h: 600 });
});

test('limit constants are sane', () => {
  assert.ok(MAX_GIF_FRAMES > 0 && MAX_GIF_DIM > 0 && MAX_ZIP_FRAMES > 0);
});
