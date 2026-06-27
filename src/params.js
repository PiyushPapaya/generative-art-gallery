// src/params.js
// Pure module: no p5, no DOM. Importable in Node tests and the browser.

export const SEED = { key: 's', min: 0, max: 999999, default: 42, int: true };

export const PARAM_SCHEMA = {
  particleCount: { key: 'pc',  min: 500,   max: 8000, default: 2000,  int: true  },
  noiseScale:    { key: 'ns',  min: 0.001, max: 0.02, default: 0.006, int: false },
  stepSize:      { key: 'ss',  min: 1,     max: 8,    default: 2,     int: true  },
  trailOpacity:  { key: 'to',  min: 1,     max: 40,   default: 12,    int: true  },
  paletteId:     { key: 'pal', min: 0,     max: 9999, default: 0,     int: true  },
};

export function defaultParams() {
  const p = { seed: SEED.default };
  for (const name in PARAM_SCHEMA) p[name] = PARAM_SCHEMA[name].default;
  return p;
}

function clampOne(value, spec) {
  let v = Number(value);
  if (value === '' || !Number.isFinite(v)) v = spec.default;
  if (v < spec.min) v = spec.min;
  if (v > spec.max) v = spec.max;
  if (spec.int) v = Math.round(v);
  return v;
}

export function clampParams(p) {
  const out = { seed: clampOne(p.seed, SEED) };
  for (const name in PARAM_SCHEMA) out[name] = clampOne(p[name], PARAM_SCHEMA[name]);
  return out;
}

export function encodeParams(p) {
  const c = clampParams(p);
  const parts = [`${SEED.key}=${c.seed}`];
  for (const name in PARAM_SCHEMA) parts.push(`${PARAM_SCHEMA[name].key}=${c[name]}`);
  return '#' + parts.join('&');
}

export function decodeParams(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const map = {};
  for (const pair of raw.split('&')) {
    const [k, v] = pair.split('=');
    if (k) map[k] = v;
  }
  const merged = { seed: map[SEED.key] };
  for (const name in PARAM_SCHEMA) merged[name] = map[PARAM_SCHEMA[name].key];
  return clampParams(merged); // fills NaN/missing with defaults
}

export function randomSeedValue() {
  return Math.floor(Math.random() * (SEED.max + 1));
}
