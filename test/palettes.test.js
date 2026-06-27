// test/palettes.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, getPalette } from '../src/palettes.js';

test('every palette has a bg and at least two colors', () => {
  for (const p of PALETTES) {
    assert.equal(typeof p.name, 'string');
    assert.equal(typeof p.bg, 'string');
    assert.ok(Array.isArray(p.colors) && p.colors.length >= 2);
  }
});

test('getPalette wraps negative and overflow indices', () => {
  const n = PALETTES.length;
  assert.equal(getPalette(0), PALETTES[0]);
  assert.equal(getPalette(n), PALETTES[0]);
  assert.equal(getPalette(-1), PALETTES[n - 1]);
  assert.equal(getPalette(n + 1), PALETTES[1]);
});
