// test/presets.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/presets.js';
import { clampParams, defaultParams } from '../src/params.js';
import { PALETTES } from '../src/palettes.js';

test('there are exactly 12 presets, each with a title', () => {
  assert.equal(PRESETS.length, 12);
  for (const p of PRESETS) assert.ok(p.title && typeof p.title === 'string');
});

test('every preset is already within valid param ranges', () => {
  for (const p of PRESETS) {
    const full = { ...defaultParams(), seed: p.seed, ...p.params };
    // If a preset were out of range, clampParams would change it.
    assert.deepEqual(clampParams(full), full, `preset "${p.title}" is out of range`);
  }
});

test('every preset references a real palette index', () => {
  for (const p of PRESETS) {
    assert.ok(p.params.paletteId >= 0 && p.params.paletteId < PALETTES.length);
  }
});
