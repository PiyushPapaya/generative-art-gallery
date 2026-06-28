import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZE_PRESETS, clampSize, MIN_DIM, MAX_DIM } from '../src/export.js';

test('phase-1 presets include desktop, 4k, phone, square', () => {
  const ids = SIZE_PRESETS.map((s) => s.id);
  for (const id of ['desktop1080', '4k', 'phone', 'square']) {
    assert.ok(ids.includes(id), `missing preset ${id}`);
  }
});

test('clampSize rejects junk and clamps to bounds', () => {
  assert.deepEqual(clampSize('abc', -5), { w: MIN_DIM, h: MIN_DIM });
  assert.deepEqual(clampSize(99999, 99999), { w: MAX_DIM, h: MAX_DIM });
  assert.deepEqual(clampSize(1920, 1080), { w: 1920, h: 1080 });
});

test('phase-2 presets add ultrawide and tablet', () => {
  const byId = Object.fromEntries(SIZE_PRESETS.map((s) => [s.id, s]));
  assert.deepEqual([byId.ultrawide.w, byId.ultrawide.h], [3440, 1440]);
  assert.deepEqual([byId.tablet.w, byId.tablet.h], [2048, 2732]);
});
