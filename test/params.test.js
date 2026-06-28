// test/params.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultParams, clampParams, encodeParams, decodeParams, randomSeedValue,
} from '../src/params.js';

test('round-trips default params through encode/decode', () => {
  const p = defaultParams();
  assert.deepEqual(decodeParams(encodeParams(p)), p);
});

test('decode of empty hash yields defaults', () => {
  assert.deepEqual(decodeParams(''), defaultParams());
});

test('clamps out-of-range values and rounds integer params', () => {
  const c = clampParams({
    seed: 5, particleCount: 999999, noiseScale: 0.5,
    stepSize: 2.7, trailOpacity: -3, paletteId: 1,
  });
  assert.equal(c.particleCount, 8000);
  assert.equal(c.noiseScale, 0.02);
  assert.equal(c.stepSize, 3);
  assert.equal(c.trailOpacity, 1);
  assert.equal(c.seed, 5);
});

test('invalid / missing values fall back to defaults', () => {
  const c = decodeParams('#s=abc&pc=&ns=xyz');
  const d = defaultParams();
  assert.equal(c.seed, d.seed);
  assert.equal(c.particleCount, d.particleCount);
  assert.equal(c.noiseScale, d.noiseScale);
});

test('randomSeedValue returns an integer in range', () => {
  for (let i = 0; i < 50; i++) {
    const s = randomSeedValue();
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 999999);
  }
});

test('new motion/generator params round-trip through encode/decode', () => {
  const p = { ...defaultParams(), motion: 'breathe', generator: 'flow', fadeAmount: 20, breatheSpeed: 0.01 };
  const out = decodeParams(encodeParams(p));
  assert.equal(out.motion, 'breathe');
  assert.equal(out.generator, 'flow');
  assert.equal(out.fadeAmount, 20);
  assert.equal(out.breatheSpeed, 0.01);
});

test('old URL without m/g decodes to still/flow defaults', () => {
  const legacy = '#s=42&pc=2000&ns=0.006&ss=2&to=12&pal=0';
  const out = decodeParams(legacy);
  assert.equal(out.motion, 'still');
  assert.equal(out.generator, 'flow');
});

test('motion clamps unknown values to still', () => {
  const out = decodeParams('#s=42&m=nonsense');
  assert.equal(out.motion, 'still');
});
