import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERATORS, getGenerator } from '../src/generators/index.js';

test('every generator has a unique id and label', () => {
  const ids = new Set();
  for (const gen of GENERATORS) {
    assert.equal(typeof gen.id, 'string');
    assert.equal(typeof gen.label, 'string');
    assert.ok(!ids.has(gen.id), `duplicate id ${gen.id}`);
    ids.add(gen.id);
  }
});

test('getGenerator returns flow by default and falls back for unknown ids', () => {
  assert.equal(getGenerator('flow').id, 'flow');
  assert.equal(getGenerator('nope').id, 'flow');
});
