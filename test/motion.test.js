import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_MODES, getMotion } from '../src/motion.js';

test('every motion mode has id, label, and a tick function', () => {
  const ids = new Set();
  for (const m of MOTION_MODES) {
    assert.equal(typeof m.id, 'string');
    assert.equal(typeof m.label, 'string');
    assert.equal(typeof m.tick, 'function');
    assert.ok(!ids.has(m.id), `duplicate ${m.id}`);
    ids.add(m.id);
  }
});

test('still is the default fallback', () => {
  assert.equal(getMotion('nope').id, 'still');
  assert.equal(getMotion('still').id, 'still');
});

test('seekable flag is set only on replay and breathe', () => {
  const seekable = MOTION_MODES.filter((m) => m.seekable).map((m) => m.id).sort();
  assert.deepEqual(seekable, ['breathe', 'replay']);
});
